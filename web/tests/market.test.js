import { beforeEach, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => ({
  getLogs: vi.fn(), getBlock: vi.fn(), getBlockNumber: vi.fn(), readContract: vi.fn()
}));
vi.mock('viem', async importOriginal => ({ ...await importOriginal(), createPublicClient: () => rpc }));

import { candlesFromTrades, marketSummary, readRecentMarket, readSwapWindow, spotPrice, volumeSeries } from '../src/market.js';

const poolId = '0x' + 'aa'.repeat(32);
const hash = '0x' + 'bb'.repeat(32);
const q96 = 1n << 96n;
const log = (blockNumber, logIndex, amount0 = 2n * 10n**18n, amount1 = -4_000_000_000n, sqrtPriceX96 = q96 / 32768n) => ({
  blockNumber, logIndex, transactionHash: hash,
  args: { amount0, amount1, sqrtPriceX96 }
});

beforeEach(() => {
  vi.resetAllMocks();
  rpc.getBlock.mockImplementation(async ({ blockNumber }) => ({ number: blockNumber, timestamp: blockNumber + 100n }));
});

it('uses exact UTC buckets, preceding closes and measured quote volume', () => {
  const trades = [{time: 101, spot: 12, volume: 5}, {time: 102, spot: 8, volume: 4}, {time: 111, spot: 11, volume: 7}];
  expect(candlesFromTrades(trades, 5, 10)).toEqual([
    { time: 100, open: 10, high: 12, low: 8, close: 8, volume: 9 },
    { time: 110, open: 8, high: 11, low: 8, close: 11, volume: 7 }
  ]);
  expect(candlesFromTrades(trades, 1)[0]).toEqual({ time: 101, open: 12, high: 12, low: 12, close: 12, volume: 5 });
  expect(candlesFromTrades([], 60)).toEqual([]);
});

it('sorts decoded swaps by block and log index, and skips events with no exchange', async () => {
  rpc.getLogs.mockResolvedValue([log(12n, 3), log(12n, 1, -(10n**18n), 2_000_000_000n), log(11n, 4), log(13n, 0, 0n), log(13n, 1, 1n, 0n)]);
  const trades = await readSwapWindow(poolId, true, 10n, 15n);
  expect(rpc.getLogs).toHaveBeenCalledWith(expect.objectContaining({ args: { id: poolId }, strict: true }));
  expect(rpc.getBlock).toHaveBeenCalledTimes(3);
  expect(trades.map(t => [t.time, t.index, t.side])).toEqual([[111,4,'Buy'], [112,1,'Sell'], [112,3,'Buy']]);
  expect(trades[0]).toMatchObject({ hash, execution: 2000, volume: 4000, spot: spotPrice(q96 / 32768n, true) });
});

it('paginates the latest 1,800 blocks and observes the spot in the same block', async () => {
  rpc.getBlockNumber.mockResolvedValue(2000n);
  rpc.getLogs.mockResolvedValueOnce([log(250n, 1, -4_000_000_000n, 2n * 10n**18n, q96 * 32768n)]).mockResolvedValueOnce([]);
  rpc.readContract.mockResolvedValue([q96 * 32768n]);
  const data = await readRecentMarket(poolId, false);
  expect(rpc.getLogs).toHaveBeenNthCalledWith(1, expect.objectContaining({ fromBlock: 201n, toBlock: 1200n }));
  expect(rpc.getLogs).toHaveBeenNthCalledWith(2, expect.objectContaining({ fromBlock: 1201n, toBlock: 2000n }));
  expect(rpc.readContract).toHaveBeenCalledWith(expect.objectContaining({ blockNumber: 2000n, args: [poolId] }));
  expect(data.trades[0]).toMatchObject({ time: 350, side: 'Buy', execution: 2000, volume: 4000 });
  expect(data.spot).toBe(spotPrice(q96 / 32768n, true));
});

it('starts at genesis when needed and handles a pool whose price is not initialized', async () => {
  rpc.getBlockNumber.mockResolvedValue(5n);
  rpc.getLogs.mockResolvedValue([]);
  rpc.readContract.mockResolvedValue([0n]);
  expect(await readRecentMarket(poolId, false)).toEqual({ spot: null, trades: [] });
  expect(rpc.getLogs).toHaveBeenCalledWith(expect.objectContaining({ fromBlock: 0n, toBlock: 5n }));
});

it('keeps blank intervals between bars and compresses long gaps without fake volume', () => {
  const bars = [
    { time: 10, open: 10, close: 10, volume: 4 },
    { time: 12, open: 10, close: 8, volume: 7 },
    { time: 100, open: 8, close: 9, volume: 2 }
  ];
  const points = volumeSeries(bars, 1);
  expect(points.slice(0, 4).map(p => p.time)).toEqual([10, 11, 12, 92]);
  expect(points.filter(p => 'value' in p).map(p => p.value)).toEqual([4, 7, 2]);
  expect(points[1]).toEqual({ time: 11 });
});

it('summarizes highs, lows and measured volume from the current market window', () => {
  const trades = [{ spot: 14, volume: 7 }, { spot: 12, volume: 3 }];
  expect(marketSummary(trades, 10, 12)).toEqual({ change: .2, high: 14, low: 10, volume: 10 });
  expect(marketSummary(trades, undefined, null)).toEqual({ change: null, high: 14, low: 12, volume: 10 });
  expect(marketSummary([], undefined, 12)).toEqual({ change: null, high: null, low: null, volume: 0 });
});

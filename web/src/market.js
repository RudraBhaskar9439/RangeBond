import { createPublicClient, http, parseAbiItem } from 'viem';
import { CONFIG } from './network.js';

export const RECENT_BLOCKS = 1_800n;
export const INTERVALS = [1, 5, 15, 60];
const logPageSize = 1_000n;
const Q96 = 2 ** 96;
const decimalScale = 10 ** 12;
const client = createPublicClient({ transport: http('https://sepolia.unichain.org', { timeout: 12_000, batch: true }) });
const swapEvent = parseAbiItem('event Swap(bytes32 indexed id,address indexed sender,int128 amount0,int128 amount1,uint160 sqrtPriceX96,uint128 liquidity,int24 tick,uint24 fee)');
const slotView = [parseAbiItem('function getSlot0(bytes32 poolId) view returns (uint160,int24,uint24,uint24)')];

export function spotPrice(sqrtPriceX96, wethIs0) {
  const token1PerToken0 = (Number(sqrtPriceX96) / Q96) ** 2;
  if (token1PerToken0 === 0) return null;
  return decimalScale * (wethIs0 ? token1PerToken0 : 1 / token1PerToken0);
}

function toTrade(log, time, wethIs0) {
  const { amount0, amount1, sqrtPriceX96 } = log.args;
  const [weth, usdc] = wethIs0 ? [amount0, amount1] : [amount1, amount0];
  if (weth === 0n || usdc === 0n) return null;

  const volume = Math.abs(Number(usdc)) / 1e6;
  return {
    time,
    hash: log.transactionHash,
    index: log.logIndex,
    side: weth > 0n ? 'Buy' : 'Sell',
    spot: spotPrice(sqrtPriceX96, wethIs0),
    execution: volume / (Math.abs(Number(weth)) / 1e18),
    volume
  };
}

function byChainOrder(a, b) {
  if (a.blockNumber === b.blockNumber) return a.logIndex - b.logIndex;
  return a.blockNumber < b.blockNumber ? -1 : 1;
}

export async function readSwapWindow(poolId, wethIs0, fromBlock, toBlock) {
  // The public RPC accepts at most 1,000 blocks per log query.
  const pages = [];
  for (let start = fromBlock; start <= toBlock; start += logPageSize) {
    const end = start + logPageSize - 1n;
    pages.push(client.getLogs({
      address: CONFIG.manager, event: swapEvent, args: { id: poolId },
      fromBlock: start, toBlock: end < toBlock ? end : toBlock, strict: true
    }));
  }
  const logs = (await Promise.all(pages)).flat();
  const blockNumbers = [...new Set(logs.map(log => log.blockNumber))];
  const blocks = await Promise.all(blockNumbers.map(blockNumber => client.getBlock({ blockNumber })));
  const times = new Map(blocks.map(block => [block.number, Number(block.timestamp)]));
  return logs.sort(byChainOrder).map(log => toTrade(log, times.get(log.blockNumber), wethIs0)).filter(Boolean);
}

export async function readRecentMarket(poolId, wethIs0) {
  const toBlock = await client.getBlockNumber();
  const fromBlock = toBlock + 1n > RECENT_BLOCKS ? toBlock + 1n - RECENT_BLOCKS : 0n;
  const [trades, [sqrtPriceX96]] = await Promise.all([
    readSwapWindow(poolId, wethIs0, fromBlock, toBlock),
    client.readContract({ address: CONFIG.stateView, abi: slotView, functionName: 'getSlot0', args: [poolId], blockNumber: toBlock })
  ]);
  return { spot: spotPrice(sqrtPriceX96, wethIs0), trades };
}

export function candlesFromTrades(trades, seconds, openingPrice) {
  const bars = [];
  let previousClose = openingPrice;
  for (const { time, spot, volume } of trades) {
    const start = time - time % seconds;
    const last = bars.at(-1);
    if (last?.time === start) {
      last.high = Math.max(last.high, spot);
      last.low = Math.min(last.low, spot);
      last.close = spot;
      last.volume += volume;
    } else {
      const open = previousClose ?? spot;
      bars.push({ time: start, open, high: Math.max(open, spot), low: Math.min(open, spot), close: spot, volume });
    }
    previousClose = spot;
  }
  return bars;
}

export function volumeSeries(bars, seconds) {
  const points = [];
  for (const bar of bars) {
    const previous = points.at(-1);
    if (previous) {
      // Keep short idle intervals visible and compress long stretches without swaps.
      const firstEmpty = Math.max(previous.time + seconds, bar.time - 8 * seconds);
      for (let time = firstEmpty; time < bar.time; time += seconds) points.push({ time });
    }
    points.push({ time: bar.time, value: bar.volume, color: bar.close >= bar.open ? '#55d8aa65' : '#f6758765' });
  }
  return points;
}

export function marketSummary(trades, openingPrice, spot) {
  const open = openingPrice ?? trades[0]?.spot ?? null;
  let high = open;
  let low = open;
  let volume = 0;
  for (const trade of trades) {
    high = Math.max(high, trade.spot);
    low = Math.min(low, trade.spot);
    volume += trade.volume;
  }
  const change = open === null || spot === null ? null : (spot - open) / open;
  return { change, high, low, volume };
}

// Regenerate the recorded trade fixtures from public Unichain Sepolia receipts.
// Run from the repository root with node web/tests/export-market.mjs.
import { createPublicClient, http, parseAbiItem } from 'viem';
import { readFile, writeFile } from 'node:fs/promises';
import { CONFIG, readRound } from '../src/network.js';
import { readSwapWindow, spotPrice } from '../src/market.js';

const client = createPublicClient({ transport: http('https://sepolia.unichain.org', { batch: true }) });
const slotView = [parseAbiItem('function getSlot0(bytes32 poolId) view returns (uint160,int24,uint24,uint24)')];
const proof = JSON.parse(await readFile(new URL('../src/proof.json', import.meta.url)));
const reports = await Promise.all([...proof.rounds, proof.factory_trial].map(async (fixture, index) => {
  const [round, start, end] = await Promise.all([
    readRound(fixture.vault, index < 2),
    client.getTransactionReceipt({ hash: fixture.rebalance }),
    client.getTransactionReceipt({ hash: fixture.settlement })
  ]);
  const [trades, [sqrtPrice]] = await Promise.all([
    readSwapWindow(round.poolId, round.wethIs0, start.blockNumber, end.blockNumber),
    client.readContract({
      address: CONFIG.stateView, abi: slotView, functionName: 'getSlot0',
      args: [round.poolId], blockNumber: start.blockNumber - 1n
    })
  ]);
  if (!trades.length) throw Error('No verified swaps found for ' + fixture.vault);
  const openingPrice = spotPrice(sqrtPrice, round.wethIs0);
  console.log(fixture.vault, trades.length, 'verified swaps, opening pool price', openingPrice.toFixed(2));
  return [fixture.vault.toLowerCase(), {
    poolId: round.poolId, fromBlock: Number(start.blockNumber), toBlock: Number(end.blockNumber),
    openingPrice, spot: trades.at(-1).spot, trades
  }];
}));
await writeFile(new URL('../src/market-archive.json', import.meta.url), JSON.stringify(Object.fromEntries(reports), null, 2) + '\n');

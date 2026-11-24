// Run against a disposable local Anvil fork of Unichain Sepolia.
import assert from 'node:assert/strict';
import { parseAbi, createPublicClient, http } from 'viem';
import { targetTick, actionsFor } from '../src/model.js';

const fork = 'http://127.0.0.1:18556';
const sepolia = 'https://sepolia.unichain.org';
const fetchRpc = globalThis.fetch;
let id = 0;

async function rpc(method, params = []) {
  const response = await fetchRpc(fork, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })
  });
  const { result, error } = await response.json();
  if (error) throw Object.assign(Error(error.message), error);
  return result;
}

assert.ok((await rpc('web3_clientVersion')).toLowerCase().includes('anvil'), 'Start a disposable Anvil fork on port 18556');
assert.equal(await rpc('eth_chainId'), '0x515');
const [treasury, curator, observer] = await rpc('eth_accounts');
assert.ok(treasury && curator && observer);
assert.notEqual(treasury, curator);

// Every app RPC call is redirected to the loopback fork in this test process.
globalThis.fetch = (input, options) => {
  assert.ok([fork, sepolia].includes(new URL(input).origin), 'Unexpected RPC destination');
  return fetchRpc(fork, options);
};
const { CONFIG, blockTime, connect, createTrial, performAction, readRound } = await import('../src/network.js');
assert.notEqual(await rpc('eth_getCode', [CONFIG.factory, 'latest']), '0x', 'The fork must include the deployed trial factory');

function provider(account) {
  return {
    async request({ method, params }) {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account];
      if (method === 'eth_chainId') return rpc(method);
      if (method === 'eth_sendTransaction' || method === 'wallet_sendTransaction') {
        assert.equal(params[0].from.toLowerCase(), account.toLowerCase());
        return rpc('eth_sendTransaction', params);
      }
      throw Error('Unexpected wallet method ' + method);
    }
  };
}

const [treasuryWallet, curatorWallet, observerWallet] = await Promise.all(
  [treasury, curator, observer].map(account => connect(provider(account)))
);
const client = createPublicClient({ transport: http(fork) });
const stateAbi = parseAbi(['function getSlot0(bytes32) view returns (uint160,int24,uint24,uint24)']);
const poolTick = async poolId => (await client.readContract({
  address: CONFIG.stateView, abi: stateAbi, functionName: 'getSlot0', args: [poolId]
}))[1];

const announce = (label, hash) => { if (hash) console.log(label.split(' · ')[0], hash); };
const act = (name, round, wallet) => performAction(name, round, wallet, announce, targetTick);

async function create() {
  const address = await createTrial(treasuryWallet, curator, announce);
  const round = await readRound(address);
  assert.equal(round.phase, 0);
  assert.equal(round.treasury.toLowerCase(), treasury.toLowerCase());
  assert.equal(round.curator.toLowerCase(), curator.toLowerCase());
  assert.deepEqual(actionsFor(round, observer, await blockTime()), []);
  return round;
}

async function openLiveRound() {
  const round = await create();
  await act('fundTreasury', round, treasuryWallet);
  const funded = await readRound(round.address);
  assert.equal(funded.treasuryFunded, true);
  await act('fundBond', funded, curatorWallet);
  const ready = await readRound(round.address);
  assert.equal(ready.phase, 1);
  await act('start', ready, curatorWallet);
  const live = await readRound(round.address);
  assert.equal(live.phase, 2);
  return live;
}

async function claimBoth(round) {
  assert.ok(round.treasuryCredit > 0n && round.curatorCredit > 0n);
  await act('claim', round, treasuryWallet);
  await act('claim', round, curatorWallet);
  const closed = await readRound(round.address);
  assert.equal(closed.treasuryCredit, 0n);
  assert.equal(closed.curatorCredit, 0n);
}

const live = await openLiveRound();
const tickBefore = await poolTick(live.poolId);
await act('tradeUp', live, observerWallet);
const tickAfterUp = await poolTick(live.poolId);
assert.ok(live.wethIs0 ? tickAfterUp > tickBefore : tickAfterUp < tickBefore);
await act('tradeDown', live, observerWallet);
const tickAfterDown = await poolTick(live.poolId);
assert.ok(live.wethIs0 ? tickAfterDown < tickAfterUp : tickAfterDown > tickAfterUp);
await act('refreshQuote', live, observerWallet);
await rpc('evm_setNextBlockTimestamp', [Math.max(live.maturity + 1, (await blockTime()) + 61)]);
await rpc('evm_mine');
await act('settle', live, observerWallet);
const settled = await readRound(live.address);
assert.equal(settled.phase, 3);
assert.ok(settled.trialValue > 0n && settled.benchmarkValue > 0n);
await claimBoth(settled);
console.log('Settled with independent wallets. Both demo swaps moved WETH in the labeled direction and both claims cleared.');

const cancellable = await create();
await act('fundBond', cancellable, curatorWallet);
await act('cancel', cancellable, treasuryWallet);
const cancelled = await readRound(cancellable.address);
assert.equal(cancelled.phase, 4);
assert.equal(cancelled.curatorCredit, cancelled.terms[6]);
await act('claim', cancelled, curatorWallet);
assert.equal((await readRound(cancelled.address)).curatorCredit, 0n);
console.log('Cancellation returned the curator escrow.');

const expiring = await openLiveRound();
await rpc('evm_setNextBlockTimestamp', [expiring.deadline]);
await rpc('evm_mine');
await act('expire', expiring, observerWallet);
const expired = await readRound(expiring.address);
assert.equal(expired.phase, 5);
assert.equal(expired.payment, 0n);
await claimBoth(expired);
console.log('Permissionless expiry returned both balances and cleared claims.');

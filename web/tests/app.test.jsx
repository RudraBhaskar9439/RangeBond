// @vitest-environment jsdom
import { act } from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import proof from '../src/proof.json';

const rpc = vi.hoisted(() => ({
  readRound: vi.fn(),
  blockTime: vi.fn(),
  connect: vi.fn(),
  createTrial: vi.fn(),
  performAction: vi.fn(),
  roots: []
}));

vi.mock('../src/network.js', async importOriginal => ({
  ...await importOriginal(),
  readRound: rpc.readRound,
  blockTime: rpc.blockTime,
  connect: rpc.connect,
  createTrial: rpc.createTrial,
  performAction: rpc.performAction
}));

vi.mock('react-dom/client', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, createRoot(element) {
    const root = actual.createRoot(element);
    rpc.roots.push(root);
    return root;
  } };
});

const treasury = '0x0000000000000000000000000000000000000011';
const curator = '0x0000000000000000000000000000000000000022';
const vault = '0x0000000000000000000000000000000000000033';
const other = '0x0000000000000000000000000000000000000044';
const now = 1_795_500_000;
const tx = '0x' + '01'.repeat(32);
const makeRound = (address, fields) => ({
  address, treasury, curator, phase: 0, treasuryFunded: false, bondFunded: false,
  treasuryCredit: 0n, curatorCredit: 0n, maturity: 0, deadline: 0, ...fields
});
const query = text => [...document.querySelectorAll('button')].find(button => button.textContent.trim().startsWith(text));
const shown = text => expect(document.body.textContent).toContain(text);
const click = async text => {
  const button = query(text);
  expect(button, text).toBeTruthy();
  await act(async () => button.click());
};
const fill = async (id, value) => {
  const input = document.getElementById(id);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const submit = async id => {
  const form = document.getElementById(id).form;
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
};
const start = async path => {
  window.history.replaceState(null, '', path || '/');
  await act(async () => { await import('../src/main.jsx'); });
};

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
  vi.stubGlobal('localStorage', globalThis.jsdom.window.localStorage);
  localStorage.clear();
  delete window.ethereum;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  rpc.blockTime.mockResolvedValue(now);
  rpc.readRound.mockImplementation(async address => makeRound(address));
});

afterEach(async () => {
  await act(async () => rpc.roots.splice(0).forEach(root => root.unmount()));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

it('presents both verifiable demo results, using archive data during a Sepolia outage', async () => {
  rpc.readRound.mockRejectedValue(Error('RPC unavailable'));
  await start('/');
  shown('Treasury claims');
  shown('15.71');
  shown('Paid to the treasury');
  shown('Payout claimed');
  expect(document.querySelector('a[href$="' + proof.rounds[1].settlement + '"]')).toBeTruthy();
  await click('Curator earns');
  shown('12.94');
  shown('Paid to the curator');
  shown('Trading fees');
  expect(new URL(window.location.href).searchParams.get('round')).toBe(proof.addresses.WIN_ROUND);
  await click('New trial');
  shown('Create a bonded trial');
  await click('Back to rounds');
  shown('Range performance');
  await click('New trial');
  await click('Rounds');
  shown('Range performance');
});

it('loads a shared vault and surfaces invalid addresses, pending reads, and registry errors', async () => {
  let reject;
  rpc.readRound.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  await start('/?round=' + vault);
  shown('Reading the vault');
  await act(async () => reject(Error('Vault is not registered')));
  shown('Unavailable');
  shown('Vault is not registered');
  await fill('open-address', 'invalid');
  await submit('open-address');
  shown('Enter a valid vault address.');
  await fill('open-address', other);
  await submit('open-address');
  shown('Funding');
  shown('Connect to manage trial');
  expect(new URL(window.location.href).searchParams.get('round')).toBe(other);
  rpc.connect.mockRejectedValue(Error('Wallet not found'));
  await click('Connect to manage trial');
  expect(rpc.connect).toHaveBeenCalledWith(undefined);
  shown('Wallet not found');
});

it('creates a round from separate wallets and retains its link and transaction receipt', async () => {
  const callback = {};
  const provider = {
    isMetaMask: true,
    on: vi.fn((event, handler) => { callback[event] = handler; }),
    removeListener: vi.fn()
  };
  window.ethereum = { providers: [{ isMetaMask: false }, provider] };
  rpc.connect.mockResolvedValue({ account: treasury, provider });
  rpc.createTrial.mockImplementation(async (_, __, progress) => {
    progress('Finding a hook');
    progress('Confirming', tx);
    return vault;
  });
  await start();
  await click('Create trial');
  await fill('curator', '0x0000000000000000000000000000000000000000');
  await submit('curator');
  shown('Enter a valid curator address.');
  await fill('curator', treasury);
  await submit('curator');
  shown('The curator must use a different wallet.');
  expect(rpc.connect).toHaveBeenCalledWith(provider);
  await fill('curator', curator);
  await submit('curator');
  expect(rpc.createTrial).toHaveBeenCalledWith({ account: treasury, provider }, curator, expect.any(Function));
  shown('Trial created.');
  shown('Fund treasury');
  shown('Cancel trial');
  expect(document.querySelector('a[href$="' + tx + '"]')).toBeTruthy();
  expect(JSON.parse(localStorage.getItem('rebalance-warranty-trials'))).toEqual([vault]);
  expect(new URL(window.location.href).searchParams.get('round')).toBe(vault);
  await click('0x0000…0033');
  expect(document.querySelector('a[href$="' + tx + '"]')).toBeNull();
  await act(async () => callback.accountsChanged());
  shown('Wallet changed. Connect again to continue.');
  expect(provider.removeListener).toHaveBeenCalledWith('accountsChanged', callback.accountsChanged);
});

it('handles wallet rejection and storage write failure without losing the created trial', async () => {
  localStorage.setItem('rebalance-warranty-trials', '{malformed');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('Storage disabled'); });
  const provider = { on: vi.fn() };
  window.ethereum = provider;
  rpc.connect.mockRejectedValueOnce(Error('Connection declined')).mockResolvedValue({ account: treasury, provider });
  rpc.createTrial.mockResolvedValue(vault);
  await start();
  await click('New trial');
  await fill('curator', 'not-an-address');
  await submit('curator');
  shown('Enter a valid curator address.');
  await fill('curator', curator);
  await submit('curator');
  shown('Connection declined');
  expect(rpc.createTrial).not.toHaveBeenCalled();
  await submit('curator');
  shown('Trial created.');
  expect(new URL(window.location.href).searchParams.get('round')).toBe(vault);
  await click('0x0000…0011');
  shown('Connect wallet');
});

it('polls live phases and writes wallet actions, including a failed transaction retry', async () => {
  vi.useFakeTimers();
  localStorage.setItem('rebalance-warranty-trials', JSON.stringify([other, vault]));
  const provider = {};
  window.ethereum = provider;
  rpc.connect.mockResolvedValue({ account: curator, provider });
  let round = makeRound(vault, { treasuryFunded: true });
  rpc.readRound.mockImplementation(async () => round);
  rpc.performAction.mockRejectedValueOnce(Error('User declined transaction')).mockImplementation(async (action, _, __, progress) => {
    progress('Confirming ' + action, tx);
    if (action === 'fundBond') round = { ...round, phase: 1, bondFunded: true };
    if (action === 'start') round = { ...round, phase: 2, maturity: now + 60, deadline: now + 1800 };
    if (action === 'settle') round = { ...round, phase: 3, trialValue: 98_000n, benchmarkValue: 120_000n, curatorEarns: false, payment: 4400n, curatorCredit: 5n };
    if (action === 'claim') round = { ...round, curatorCredit: 0n };
  });
  await start('/?round=' + vault);
  await click('Connect wallet');
  await click('Post curator bond');
  shown('User declined transaction');
  await click('Post curator bond');
  shown('Ready');
  await click('Move trial range');
  shown('Settlement opens at');
  await click('Trade price up');
  shown('Trade price up confirmed.');
  expect(query('Settle trial')).toBeUndefined();
  rpc.blockTime.mockResolvedValue(now + 60);
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  await click('Settle trial');
  shown('Credited to the treasury');
  await click('Claim funds');
  expect(query('Claim funds')).toBeUndefined();
  expect(rpc.performAction.mock.calls.map(([action]) => action)).toEqual(['fundBond','fundBond','start','tradeUp','settle','claim']);
});

it('renders a zero-payment comparison and ignores responses from a previously selected vault', async () => {
  let resolve, reject;
  rpc.readRound.mockImplementationOnce(() => new Promise(done => { resolve = done; }))
    .mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }))
    .mockResolvedValue(makeRound(other, { phase: 3, trialValue: 0n, benchmarkValue: 0n, payment: 0n }));
  await start('/?round=' + vault);
  await click('Treasury claims');
  await fill('open-address', other);
  await submit('open-address');
  await act(async () => {
    resolve(makeRound(vault));
    reject(Error('Old request'));
  });
  shown('No performance payment');
  expect(document.body.textContent).not.toContain('Old request');
  expect(document.querySelector('.trial-bar').style.width).toBe('0%');
});

// @vitest-environment jsdom
import { act } from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import proof from '../src/proof.json';

vi.mock('lightweight-charts', () => ({
  CandlestickSeries: 'candles',
  HistogramSeries: 'volume',
  LineSeries: 'line',
  createChart: () => ({
    addSeries: () => ({ setData() {}, priceScale: () => ({ applyOptions() {} }) }),
    subscribeCrosshairMove() {},
    timeScale: () => ({ fitContent() {} }),
    remove() {}
  })
}));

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
  window.history.replaceState(null, '', path || '/?view=terminal');
  document.title = 'RangeBond · Bonded Uniswap v4 trials';
  await act(async () => { await import('../src/entry.js'); });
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
  delete navigator.clipboard;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

it('starts on the landing page with both verified results and directs visitors to their trials', async () => {
  await start('/');
  shown('Prove a better');
  shown('How a trial works');
  shown('Frequently asked questions');
  expect(document.querySelector('a.home-button-primary').getAttribute('href')).toBe('./?view=terminal');
  expect(rpc.readRound).not.toHaveBeenCalled();
  expect(document.querySelector('nav a[href="#protocol"]').hash).toBe('#protocol');
  expect(document.querySelector('nav a[href="#results"]').hash).toBe('#results');
  expect(document.querySelector('nav a[href="#faq"]').hash).toBe('#faq');
  expect(document.querySelector('nav a[href="./?view=docs"]').textContent).toBe('Docs');
  const reports = document.querySelectorAll('.result-card');
  expect(reports).toHaveLength(2);
  for (const [i, round] of proof.rounds.entries()) {
    expect(reports[i].querySelector('a').search).toBe('?round=' + round.vault);
    expect(reports[i].querySelector('a[target="_blank"]').href).toBe('https://sepolia.uniscan.xyz/tx/' + round.settlement);
  }
  const preview = document.querySelector('.hero-receipt');
  expect(preview.querySelector('a').search).toBe('?round=' + proof.addresses.LOSS_ROUND);
  expect(preview.textContent).toContain('6 recorded Uniswap v4 swaps');
  expect(preview.querySelector('.preview-price .negative').textContent).toBe('-5.26%');
  await click('curator');
  expect(query('curator').getAttribute('aria-pressed')).toBe('true');
  expect(preview.querySelector('a').search).toBe('?round=' + proof.addresses.WIN_ROUND);
  expect(preview.textContent).toContain('17 recorded Uniswap v4 swaps');
  expect(preview.textContent).toContain('Paid to curator');
  await click('treasury');
  expect(preview.textContent).toContain('Paid to treasury');
  expect(document.querySelector('.home-footer a[href*="/address/"]').href).toBe('https://sepolia.uniscan.xyz/address/' + proof.factory_trial.factory);
  const faq = document.querySelector('details');
  await act(async () => faq.querySelector('summary').click());
  expect(faq.open).toBe(true);
  shown('RangeBond runs on Unichain Sepolia');
});

it('opens the dedicated docs, connects every section, and links to verifiable trial evidence', async () => {
  await start('/?view=docs');
  expect(document.title).toBe('RangeBond Docs · Architecture and trial guide');
  shown('RangeBond documentation');
  shown('Uniswap v4 PoolManager');
  shown('Uniswap v3 price adapter');
  shown('payment = min(20%');
  expect(document.querySelector('figure[aria-label="RangeBond contract architecture"]')).toBeTruthy();
  for (const link of document.querySelectorAll('nav[aria-label="On this page"] a')) {
    expect(document.getElementById(link.hash.slice(1))).toBeTruthy();
  }
  expect(document.querySelectorAll('#lifecycle tbody tr')).toHaveLength(6);
  expect(document.querySelector('#quickstart a').search).toBe('?round=' + proof.addresses.LOSS_ROUND);
  expect(document.querySelectorAll('.docs-receipts a[target="_blank"]')).toHaveLength(3);
  expect(document.querySelector(`.docs-receipts a[href$="${proof.factory_trial.settlement}"]`)).toBeTruthy();
  expect(rpc.readRound).not.toHaveBeenCalled();
});

it('scrolls to the architecture when it is opened through a shared section link', async () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    await start('/?view=docs#architecture');
    expect(scroll.mock.instances[0].id).toBe('architecture');
  } finally {
    delete HTMLElement.prototype.scrollIntoView;
  }
});

it('presents both verifiable demo results, using archive data during a Sepolia outage', async () => {
  rpc.readRound.mockRejectedValue(Error('RPC unavailable'));
  await start('/?view=terminal');
  expect(document.title).toBe('RangeBond Terminal · Unichain Sepolia');
  shown('Treasury claims');
  shown('15.71');
  shown('Paid to the treasury');
  shown('Payout claimed');
  shown('Showing the recorded on-chain result');
  shown('This demo is already settled.');
  expect(query('Settle trial').disabled).toBe(true);
  expect(query('Settle trial').closest('section').getAttribute('aria-labelledby')).toBe('trial-actions-title');
  expect(document.querySelector('.trial-actions').compareDocumentPosition(document.querySelector('.market-chart'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(document.querySelectorAll('.trial-progress li.complete')).toHaveLength(4);
  expect(document.querySelector('a[href$="' + proof.rounds[1].settlement + '"]')).toBeTruthy();
  expect(document.querySelector('a[aria-label="RangeBond home"]').getAttribute('href')).toBe('./');
  expect(document.querySelector('nav a').search).toBe('?view=docs');
  for (const hash of [proof.rounds[1].rebalance, proof.rounds[1].settlement, proof.rounds[1].payee_claim]) {
    expect(document.querySelector('.activity a[href$="' + hash + '"]')).toBeTruthy();
  }
  await click('Curator earns');
  shown('12.94');
  shown('Paid to the curator');
  shown('Trading fees');
  expect(document.querySelectorAll('.market-chart')).toHaveLength(1);
  expect(document.querySelectorAll('.positions-dock')).toHaveLength(1);
  expect(new URL(window.location.href).searchParams.get('round')).toBe(proof.addresses.WIN_ROUND);
  await click('New trial');
  shown('Create a bonded trial');
  await click('Back to rounds');
  shown('Range performance');
  await click('New trial');
  await click('Terminal');
  shown('Range performance');
  await click('On-chain history');
  expect(document.querySelector('.activity').parentElement.hidden).toBe(false);
  expect(document.querySelector('.compare').parentElement.hidden).toBe(true);
  await click('Positions');
  expect(document.querySelector('.compare').parentElement.hidden).toBe(false);
});

it('loads a shared vault and surfaces invalid addresses, pending reads, and registry errors', async () => {
  let reject;
  rpc.readRound.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  await start('/?round=' + vault);
  shown('Reading the vault');
  shown('Waiting for the vault to load.');
  await act(async () => reject(Error('Vault is not registered')));
  shown('Unavailable');
  shown('Vault is not registered');
  shown('Refresh the round to check settlement.');
  await fill('open-address', 'invalid');
  await submit('open-address');
  shown('Enter a valid vault address.');
  await fill('open-address', other);
  await submit('open-address');
  shown('Funding');
  shown('Fund the treasury and post the curator bond');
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
  shown('The curator must post the bond');
  await click('Connect wallet');
  await click('Post curator bond');
  shown('User declined transaction');
  await click('Post curator bond');
  shown('Ready');
  shown('The curator must move the range to start the 60-second trial.');
  await click('Move trial range');
  shown('Settlement opens at');
  await click('Push WETH price up');
  shown('Push WETH price up confirmed.');
  await click('Push WETH price down');
  shown('Push WETH price down confirmed.');
  await click('Refresh reference price');
  shown('Refresh reference price confirmed.');
  expect(query('Settle trial').disabled).toBe(true);
  rpc.blockTime.mockResolvedValue(now + 60);
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  expect(query('Settle trial').disabled).toBe(false);
  shown('The settlement window is open.');
  await click('Settle trial');
  shown('Credited to the treasury');
  shown('This trial has settled.');
  expect(query('Settle trial').disabled).toBe(true);
  await click('Claim funds');
  expect(query('Claim funds')).toBeUndefined();
  expect(rpc.performAction.mock.calls.map(([action]) => action)).toEqual(['fundBond','fundBond','start','tradeUp','tradeDown','refreshQuote','settle','claim']);
});

it('reads and recovers a stale vault, then funds, cancels and returns credit to the treasury', async () => {
  const provider = {};
  window.ethereum = provider;
  rpc.connect.mockResolvedValue({ account: treasury, provider });
  let round = makeRound(vault);
  rpc.readRound.mockImplementation(async () => round);
  rpc.performAction.mockImplementation(async action => {
    if (action === 'fundTreasury') round = { ...round, treasuryFunded: true };
    if (action === 'cancel') round = { ...round, phase: 4, treasuryCredit: 50n };
    if (action === 'claim') round = { ...round, treasuryCredit: 0n };
  });
  await start('/?round=' + vault);
  expect(document.querySelector('.imported-round').tagName).toBe('SPAN');
  await click('Connect to manage trial');
  rpc.readRound.mockRejectedValueOnce(Error('RPC unavailable'));
  await click('Refresh round');
  shown('Refresh the round to re-enable wallet actions.');
  expect(query('Fund treasury')).toBeUndefined();
  await click('Refresh round');
  await click('Fund treasury');
  shown('Fund treasury confirmed.');
  expect(query('Fund treasury')).toBeUndefined();
  await click('Cancel trial');
  shown('Cancelled');
  shown('This trial was cancelled.');
  await click('Claim funds');
  expect(query('Claim funds')).toBeUndefined();
  expect(rpc.performAction.mock.calls.map(([action]) => action)).toEqual(['fundTreasury','cancel','claim']);
});

it('gives a connected independent caller only the expiry action after the deadline', async () => {
  const provider = {};
  window.ethereum = provider;
  rpc.connect.mockResolvedValue({ account: other, provider });
  let round = makeRound(vault, { phase: 2, maturity: now - 1800, deadline: now });
  rpc.readRound.mockImplementation(async () => round);
  rpc.performAction.mockImplementation(async () => { round = { ...round, phase: 5 }; });
  await start('/?round=' + vault);
  shown('Connect a wallet to close the expired trial.');
  await click('Connect wallet');
  for (const name of ['Claim funds', 'Move trial range', 'Push WETH price up']) {
    expect(query(name)).toBeUndefined();
  }
  expect(query('Settle trial').disabled).toBe(true);
  shown('The settlement window has closed.');
  await click('Close expired trial');
  shown('Expired');
  shown('This trial expired.');
  expect(rpc.performAction).toHaveBeenCalledWith('expire', expect.objectContaining({ address: vault }), { account: other, provider }, expect.any(Function), expect.any(Function));
});

it('opens the latest saved trial and lets an independent wallet settle when the window opens', async () => {
  vi.useFakeTimers();
  localStorage.setItem('rebalance-warranty-trials', JSON.stringify([vault, other]));
  const provider = {};
  window.ethereum = provider;
  rpc.connect.mockResolvedValue({ account: other, provider });
  let round = makeRound(vault, { bondFunded: true });
  rpc.readRound.mockImplementation(async () => round);
  await start('/?view=terminal');
  expect(document.querySelector('[aria-label="Saved trials"] [aria-pressed="true"]').textContent).toBe('0x0000…0033');
  shown('Fund the treasury before the curator can move the range.');
  expect(query('Settle trial').disabled).toBe(true);
  round = { ...round, phase: 2, treasuryFunded: true, maturity: now, deadline: now + 60 };
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  shown('Any wallet can submit settlement.');
  expect(query('Settle trial').disabled).toBe(true);
  await click('Connect to manage trial');
  expect(query('Settle trial').disabled).toBe(false);
  await click('Settle trial');
  expect(rpc.performAction).toHaveBeenCalledWith('settle', round, { account: other, provider }, expect.any(Function), expect.any(Function));
});

it('copies a canonical link and exposes a selectable fallback when the clipboard is unavailable', async () => {
  const clipboard = { writeText: vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(Error('Clipboard denied')) };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  localStorage.setItem('rebalance-warranty-trials', '{"not":"an array"}');
  await start('/?round=' + vault + '&noise=discard');
  await click('Copy trial link');
  const expected = window.location.origin + '/?round=' + vault;
  expect(clipboard.writeText).toHaveBeenCalledWith(expected);
  shown('Trial link copied.');
  await click('Copy trial link');
  shown('Copy the trial link from the address field below.');
  const link = document.querySelector('input[aria-label="Trial link"]');
  expect(link.value).toBe(expected);
  await act(async () => link.focus());
  expect([link.selectionStart, link.selectionEnd]).toEqual([0, expected.length]);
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

// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import archive from '../src/market-archive.json';

const mock = vi.hoisted(() => ({ recent: vi.fn(), chart: vi.fn(), charts: [] }));
vi.mock('../src/market.js', async original => ({ ...await original(), readRecentMarket: mock.recent }));
vi.mock('lightweight-charts', () => ({
  CandlestickSeries: 'candle',
  HistogramSeries: 'histogram',
  LineSeries: 'line',
  createChart: mock.chart
}));

import { MarketWorkspace } from '../src/terminal.jsx';

const [recordedAddress, recordedLoss, recordedFactory] = Object.keys(archive);
const vault = '0x0000000000000000000000000000000000000101';
const alternate = '0x0000000000000000000000000000000000000202';
const round = { poolId: 'pool', wethIs0: false };
let root;

const button = name => [...document.querySelectorAll('button')].find(item => item.textContent.trim() === name);
const click = async name => act(async () => button(name).click());
const show = text => expect(document.body.textContent).toContain(text);
const open = async (address, state, revision = 0) => act(async () => {
  root.render(<MarketWorkspace address={address} round={state} revision={revision}
    comparison={<p>Position results</p>} settlement={<p>Fund or settle</p>} loading={!state} />);
});

beforeEach(() => {
  vi.resetAllMocks();
  mock.charts.length = 0;
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.querySelector('#root'));
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mock.chart.mockImplementation(() => {
    const chart = { byType: {}, remove: vi.fn(), fit: vi.fn() };
    chart.addSeries = type => (chart.byType[type] = {
      setData: vi.fn(), priceScale: () => ({ applyOptions: vi.fn() })
    });
    chart.timeScale = () => ({ fitContent: chart.fit });
    chart.subscribeCrosshairMove = listener => { chart.hover = listener; };
    mock.charts.push(chart);
    return chart;
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  vi.useRealTimers();
});

it('shows recorded swaps, changes intervals and display mode, and updates the OHLC legend on hover', async () => {
  await open(recordedAddress);
  show('Recorded trial');
  show('17 swaps in feed');
  show('Position results');
  show('Fund or settle');
  expect(mock.recent).not.toHaveBeenCalled();
  expect(document.querySelectorAll('.trade-tape tbody tr')).toHaveLength(12);
  const stats = [...document.querySelectorAll('.market-metrics dd')].map(item => item.textContent);
  expect(stats.slice(0, 4)).toEqual(['2,006.25', '0.00%', '2,018.32', '1,994.25']);

  const first = mock.charts[0];
  const bars = first.byType.candle.setData.mock.lastCall[0];
  expect(bars).toHaveLength(17);
  expect(first.byType.histogram.setData.mock.lastCall[0][0].value).toBe(bars[0].volume);
  expect(first.fit).toHaveBeenCalledOnce();
  const legend = document.querySelector('.chart-legend');
  const latestValues = legend.textContent;
  await act(async () => first.hover({ time: bars[0].time }));
  expect(legend.textContent).not.toBe(latestValues);
  await act(async () => first.hover({ time: undefined }));
  expect(legend.textContent).toBe(latestValues);

  await click('5s');
  expect(button('5s').getAttribute('aria-pressed')).toBe('true');
  expect(first.remove).toHaveBeenCalledOnce();
  expect(mock.charts.at(-1).byType.candle.setData.mock.lastCall[0].length).toBeLessThan(17);
  await click('Line');
  expect(mock.charts.at(-1).byType.line.setData.mock.lastCall[0][0]).toHaveProperty('value');
  await click('1m');
  expect(button('1m').getAttribute('aria-pressed')).toBe('true');
  await click('Candles');
  expect(mock.charts.at(-1).byType.candle).toBeDefined();
  await open(recordedLoss);
  show('6 swaps in feed');
  expect(document.querySelector('[data-direction="-1"] dd').textContent).toMatch(/^-/);
  await open(recordedFactory);
  show('1 swap in feed');
});

it('polls a live round, preserves user zoom on new data and exposes feed errors', async () => {
  vi.useFakeTimers();
  const sample = archive[recordedAddress];
  mock.recent.mockResolvedValueOnce({ spot: 2000, trades: [] })
    .mockResolvedValueOnce({ spot: sample.spot, trades: sample.trades.slice(0, 2) })
    .mockResolvedValueOnce(sample).mockRejectedValueOnce(Error('RPC down'))
    .mockResolvedValueOnce({ spot: null, trades: [] });

  await open(vault);
  show('Waiting for pool data');
  await open(vault, round);
  show('No swaps in this window');
  show('2,000.00');
  expect(mock.recent.mock.lastCall).toEqual(['pool', false]);

  await act(async () => vi.advanceTimersByTimeAsync(15000));
  show('2 swaps in feed');
  const chart = mock.charts.at(-1);
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  show('17 swaps in feed');
  expect(mock.charts.at(-1)).toBe(chart);
  expect(chart.fit).toHaveBeenCalledOnce();
  expect(chart.byType.candle.setData).toHaveBeenCalledTimes(2);

  await open(vault, round, 1);
  show('Swap feed unavailable. RPC down');
  show('17 swaps in feed');
  await open(vault, round, 2);
  show('No swaps in this window');
  expect(document.querySelector('.market-warning')).toBeNull();
});

it('ignores completion and failure from a different vault and reports errors when the new feed is unavailable', async () => {
  let settleOld, rejectOld;
  mock.recent.mockImplementationOnce(() => new Promise(resolve => { settleOld = resolve; }))
    .mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }))
    .mockRejectedValueOnce(Error('New feed unavailable'));
  await open(vault, round);
  await open(alternate, round);
  await act(async () => settleOld(archive[recordedAddress]));
  show('Waiting for pool data');
  await open(vault, round, 1);
  await act(async () => rejectOld(Error('Old feed unavailable')));
  show('New feed unavailable');
  expect(document.body.textContent).not.toContain('Old feed unavailable');
  expect(mock.charts).toHaveLength(0);
});

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickSeries, HistogramSeries, LineSeries, createChart } from 'lightweight-charts';
import { candlesFromTrades, INTERVALS, marketSummary, readRecentMarket, volumeSeries } from './market.js';
import { errorMessage } from './model.js';
import { EXPLORER } from './network.js';
import archive from './market-archive.json';

const emptyTrades = [];
const chartPrice = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero'
});
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
const money = n => chartPrice.format(n);

function InstrumentBar({ data, recorded }) {
  const trades = data?.trades ?? emptyTrades;
  const spot = data?.spot ?? null;
  const { change, high, low, volume } = marketSummary(trades, data?.openingPrice, spot);
  const drift = change === null ? null : percent.format(change);
  const metrics = [
    ['Pool price', spot, 'market-quote'],
    ['Window change', drift, undefined, Math.sign(change)],
    ['Window high', high],
    ['Window low', low],
    ['Volume (USDC)', data ? volume : null]
  ];

  return <section className="instrument panel" aria-label="Pool market data">
    <div className="instrument-pair">
      <span className="pair-icons" aria-hidden="true"><i>♦</i><i>$</i></span>
      <div><h1>WETH<span>/</span>USDC</h1><p>{recorded ? 'Recorded trial' : 'Recent pool activity'} · Uniswap v4</p></div>
    </div>
    <dl className="market-metrics">
      {metrics.map(([label, number, theme, direction]) => <div key={label} className={theme} data-direction={direction}>
        <dt>{label}</dt><dd>{number === null ? '—' : typeof number === 'number' ? money(number) : number}</dd>
      </div>)}
    </dl>
  </section>;
}

function useMarket(address, round, revision) {
  const [last, setLast] = useState(null);
  const recorded = archive[address.toLowerCase()];
  const { poolId, wethIs0 } = round ?? {};

  useEffect(() => {
    if (recorded || !poolId) return;
    let current = true;
    async function refresh() {
      try {
        const data = await readRecentMarket(poolId, wethIs0);
        if (current) setLast({ address, data, error: '' });
      } catch (error) {
        if (current) setLast(previous => ({
          address, data: previous?.address === address ? previous.data : null, error: errorMessage(error)
        }));
      }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { current = false; clearInterval(timer); };
  }, [address, poolId, wethIs0, recorded, revision]);

  const snapshot = last?.address === address ? last : null;
  return { data: recorded || snapshot?.data, recorded: Boolean(recorded), error: snapshot?.error };
}

function ChartCanvas({ bars, mode, seconds, onHover }) {
  const host = useRef(null);
  const series = useRef(null);
  const fitted = useRef(false);
  useEffect(() => {
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { color: '#0e141b' }, textColor: '#a5b1c5', attributionLogo: true },
      grid: { vertLines: { color: '#202a35' }, horzLines: { color: '#202a35' } },
      rightPriceScale: { borderColor: '#2c3643', scaleMargins: { top: .12, bottom: .23 } },
      timeScale: {
        borderColor: '#2c3643', timeVisible: true, secondsVisible: true, fixLeftEdge: true,
        rightOffset: 1, maxBarSpacing: 92
      },
      handleScroll: { vertTouchDrag: false },
      localization: { locale: 'en-US' }
    });
    const price = mode === 'Candles' ? chart.addSeries(CandlestickSeries, {
      upColor: '#55d8aa', downColor: '#f67587', borderVisible: false,
      wickUpColor: '#83e6c2', wickDownColor: '#f79aaa', priceLineColor: '#a6b7d3'
    }) : chart.addSeries(LineSeries, { color: '#f5a862', lineWidth: 2, priceLineColor: '#a6b7d3' });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: .75, bottom: .04 } });
    chart.subscribeCrosshairMove(({ time }) => onHover(time));
    series.current = { chart, price, volume };
    fitted.current = false;
    return () => chart.remove();
  }, [mode, onHover]);

  useEffect(() => {
    const { chart, price, volume } = series.current;
    price.setData(mode === 'Candles' ? bars : bars.map(({ time, close }) => ({ time, value: close })));
    volume.setData(volumeSeries(bars, seconds));
    if (!fitted.current) {
      chart.timeScale().fitContent();
      fitted.current = true;
    }
  }, [bars, mode, seconds]);

  return <div className="chart-host" ref={host} role="img" aria-label="WETH price and swap volume. Pricing and size of individual swaps are shown in recent trades." />;
}

function MarketChart({ data, error, address }) {
  const [seconds, setSeconds] = useState(1);
  const [mode, setMode] = useState('Candles');
  const [focusTime, setFocusTime] = useState(null);
  const trades = data?.trades ?? emptyTrades;
  const openingPrice = data?.openingPrice;
  const bars = useMemo(() => candlesFromTrades(trades, seconds, openingPrice), [trades, seconds, openingPrice]);
  const focus = bars.find(bar => bar.time === focusTime) ?? bars.at(-1);

  return <section className="panel market-chart" aria-labelledby="market-chart-title">
    <div className="market-chart-head">
      <h2 id="market-chart-title">Market chart</h2>
      <div className="chart-controls">
        <div className="chart-toggle" role="group" aria-label="Candle interval">
          {INTERVALS.map(interval => <button key={interval} type="button" aria-pressed={seconds === interval} onClick={() => setSeconds(interval)}>
            {interval === 60 ? '1m' : `${interval}s`}
          </button>)}
        </div>
        <div className="chart-toggle" role="group" aria-label="Price display">
          {['Candles', 'Line'].map(display => <button key={display} type="button" aria-pressed={mode === display} onClick={() => setMode(display)}>{display}</button>)}
        </div>
      </div>
    </div>
    {error && <p className="market-warning" role="status">Swap feed unavailable. {error}</p>}
    {focus ? <>
      <dl className="chart-legend" aria-label="Selected candle values">
        {[[ 'Open', focus.open ], [ 'High', focus.high ], [ 'Low', focus.low ], [ 'Close', focus.close ]].map(([label, amount]) =>
          <div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>)}
        <div><dt>Volume</dt><dd>{money(focus.volume)}</dd></div>
      </dl>
      <ChartCanvas key={`${address}:${seconds}`} bars={bars} mode={mode} seconds={seconds} onHover={setFocusTime} />
    </> : <div className="chart-empty"><strong>{data ? 'No swaps in this window' : 'Waiting for pool data'}</strong>
      <p>{data ? 'This chart updates when the pool has a trade.' : 'Open a registered trial to load its pool.'}</p></div>}
    <div className="chart-caption"><span>Pool price and swap volume · demo USDC</span><span>UTC</span></div>
  </section>;
}

function TradeTape({ trades }) {
  return <section className="panel trade-tape" aria-labelledby="trade-tape-title">
    <div className="tape-heading"><h2 id="trade-tape-title">Recent trades</h2><span>{trades.length} {trades.length === 1 ? 'swap' : 'swaps'} in feed</span></div>
    {trades.length > 0 ? <div className="tape-scroll" tabIndex={0} role="region" aria-label="Recent trade table">
      <table>
        <thead><tr><th scope="col">Time (UTC)</th><th scope="col">Side</th><th scope="col">Price</th><th scope="col">USDC</th></tr></thead>
        <tbody>{trades.slice(-12).reverse().map(trade => <tr key={`${trade.hash}:${trade.index}`}>
          <td><a href={`${EXPLORER}/tx/${trade.hash}`} target="_blank" rel="noreferrer" aria-label={`View swap at ${clock.format(trade.time * 1000)} UTC`}>
            {clock.format(trade.time * 1000)} <span aria-hidden="true">↗</span></a></td>
          <td className={trade.side.toLowerCase()}>{trade.side}</td><td>{money(trade.execution)}</td><td>{money(trade.volume)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="tape-empty">Swaps for this trial will appear here.</p>}
  </section>;
}

function PositionsDock({ comparison, history }) {
  const [showHistory, setShowHistory] = useState(false);
  return <div className="positions-dock panel">
    {history && <div className="dock-tabs" role="group" aria-label="Trial details">
      <button type="button" aria-pressed={!showHistory} onClick={() => setShowHistory(false)}>Positions</button>
      <button type="button" aria-pressed={showHistory} onClick={() => setShowHistory(true)}>On-chain history</button>
    </div>}
    <div hidden={showHistory}>{comparison}</div>
    {history && <div hidden={!showHistory}>{history}</div>}
  </div>;
}

export function MarketWorkspace({ address, round, revision, controls, comparison, settlement, history, loading }) {
  const { data, recorded, error } = useMarket(address, round, revision);
  return <div className="market-workspace" aria-busy={loading}>
    <InstrumentBar data={data} recorded={recorded} />
    {controls}
    <div className="terminal-dashboard">
      <div className="terminal-primary">
        <MarketChart key={`chart:${address}`} data={data} error={error} address={address} />
        <PositionsDock key={`positions:${address}`} comparison={comparison} history={history} />
      </div>
      <aside className="terminal-sidebar" aria-label="Settlement and trade activity">
        {settlement}
        <TradeTape trades={data?.trades ?? emptyTrades} />
      </aside>
    </div>
  </div>;
}

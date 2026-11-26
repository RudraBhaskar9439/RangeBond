import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand, DOCS } from './branding.jsx';
import archive from './market-archive.json';
import proof from './proof.json';
import './style.css';
import './home.css';

const terminal = './?view=terminal';
const explorer = 'https://sepolia.uniscan.xyz';
const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const priceAxis = new Intl.NumberFormat('en-US');
const marketTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
const change = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const scenarios = [
  { result: proof.rounds[0], title: 'Curator earns', recipient: 'curator', sign: '+', tone: 'positive' },
  { result: proof.rounds[1], title: 'Treasury claims', recipient: 'treasury', sign: '−', tone: 'negative' }
];
const steps = [
  { role: 'Treasury', title: 'Fund two positions', detail: 'Start both positions with equal token budgets and the same range. The curator posts a bond before the trial can start.' },
  { role: 'Curator', title: 'Move one range', detail: 'The curator moves the trial position once. The benchmark stays in the original range and continues earning fees in the same pool.' },
  { role: 'Any wallet', title: 'Settle the result', detail: 'After maturity, close both positions and value them at the same Uniswap v3 reference price. The result determines whether the curator earns a reward or the treasury receives a bond payment.' }
];
const questions = [
  ['Can I use this with real funds?', 'RangeBond runs on Unichain Sepolia with demo WETH and USDC. The terminal uses testnet ETH for transaction gas.'],
  ['Who needs to connect a wallet?', 'Anyone can open a recorded trial and inspect its receipts. Starting a trial requires separate treasury and curator wallets. Any connected wallet can submit settlement after maturity.'],
  ['How is the performance payment calculated?', 'The demo pays 20% of the difference in final marked value, capped at 100 demo USDC. The treasury reserve pays for outperformance and the curator bond pays for underperformance.'],
  ['What goes into the comparison?', 'Both closing values include tokens withdrawn from the pool, accrued swap fees and unused inventory. The same Uniswap v3 time-weighted price is used for both positions.']
];
const delta = result => amount.format(Math.abs(Number(result.trial_value_usdc) - Number(result.benchmark_value_usdc)));

function HomeNav() {
  return <header className="home-header">
    <div className="home-wrap home-nav">
      <Brand />
      <nav aria-label="Main navigation">
        <a href="#protocol">How it works</a><a href="#results">Trial results</a><a href="#faq">FAQ</a>
        <a href={DOCS} target="_blank" rel="noreferrer">Docs <span aria-hidden="true">↗</span></a>
      </nav>
      <a className="home-button home-button-dark" href={terminal}>Open terminal <span aria-hidden="true">↗</span></a>
    </div>
  </header>;
}

function RecordedChart({ data }) {
  const first = data.trades[0].time;
  const last = data.trades.at(-1).time;
  const prices = [data.openingPrice, ...data.trades.map(trade => trade.spot)];
  const low = Math.floor(Math.min(...prices) / 50) * 50;
  const high = Math.ceil(Math.max(...prices) / 50) * 50;
  const levels = Array.from({ length: 1 + (high - low) / 50 }, (_, index) => high - 50 * index);
  const points = data.trades.map(({ time, spot }) => ({
    left: `${2 + 96 * (time - first) / (last - first)}%`,
    top: `${100 * (high - spot) / (high - low)}%`
  }));
  const upper = points.map(({ left, top }) => `${left} ${top}`).join(', ');
  const lower = [...points].reverse().map(({ left, top }) => `${left} calc(${top} + 2px)`).join(', ');

  return <figure className="preview-chart" aria-label="Recorded WETH pool price after each swap">
    <div className="preview-chart-area" aria-hidden="true">
      <div className="preview-gridlines">{levels.map(level => <span key={level} />)}</div>
      <div className="preview-chart-fill" style={{ clipPath: `polygon(${upper}, 98% 100%, 2% 100%)` }} />
      <div className="preview-chart-line" style={{ clipPath: `polygon(${upper}, ${lower})` }} />
      {points.map((point, index) => <i key={index} style={point} />)}
    </div>
    <div className="preview-price-axis" aria-hidden="true">{levels.map(level => <span key={level}>{priceAxis.format(level)}</span>)}</div>
    <div className="preview-time-axis" aria-hidden="true"><span>{marketTime.format(first * 1000)}</span><span>{marketTime.format(last * 1000)} UTC</span></div>
    <figcaption>{data.trades.length} recorded Uniswap v4 swaps<span className="sr-only">. First observed price {amount.format(data.trades[0].spot)} and final observed price {amount.format(data.spot)} demo USDC per WETH.</span></figcaption>
  </figure>;
}

function TrialPreview() {
  const [index, select] = useState(1);
  const { result, recipient, sign, tone } = scenarios[index];
  const data = archive[result.vault.toLowerCase()];
  const priceChange = (data.spot - data.openingPrice) / data.openingPrice;

  return <aside className="hero-receipt" aria-label="Recorded trial preview">
    <div className="preview-header">
      <div className="preview-instrument">
        <span className="pair-icons" aria-hidden="true"><i>♦</i><i>$</i></span>
        <div><strong>WETH / USDC</strong><span>Recorded market</span></div>
      </div>
      <span className="home-settled"><i aria-hidden="true" /> Settled</span>
    </div>
    <div className="preview-body">
      <div className="preview-overview">
        <div className="preview-price">
          <strong>{amount.format(data.spot)}</strong><span className={priceChange < 0 ? 'negative' : 'neutral'}>{change.format(priceChange)}</span>
          <small>Closing pool price · demo USDC</small>
        </div>
        <div className="preview-tabs" role="group" aria-label="Recorded trials">
          {scenarios.map(({ recipient: role }, i) => <button key={role} type="button" aria-pressed={index === i} onClick={() => select(i)}>{role}</button>)}
        </div>
      </div>
      <RecordedChart data={data} />
    </div>
    <div className="preview-footer">
      <dl aria-live="polite">
        <div><dt>Vs. original range</dt><dd className={tone}>{sign}{delta(result)} <small>USDC</small></dd></div>
        <div><dt>Paid to {recipient}</dt><dd>{amount.format(Number(result.payment_usdc))} <small>USDC</small></dd></div>
      </dl>
      <a href={`./?round=${result.vault}`}>Open recorded trial <span aria-hidden="true">↗</span></a>
    </div>
  </aside>;
}

function Hero() {
  return <section className="home-hero" aria-labelledby="home-title">
    <div className="home-wrap hero-grid">
      <div className="hero-copy">
        <span className="home-network"><span aria-hidden="true" /> Uniswap v4 · Unichain Sepolia</span>
        <h1 id="home-title">Prove a better<br /><em>liquidity range.</em></h1>
        <p>Run a bonded rebalance against the range it replaces. Compare both positions at the same price and settle the performance payment on-chain.</p>
        <div className="home-cta">
          <a className="home-button home-button-primary" href={terminal}>Launch terminal <span aria-hidden="true">↗</span></a>
          <a className="home-button home-button-outline" href="#results">Explore trial results <span aria-hidden="true">↓</span></a>
        </div>
        <p className="wallet-note">Open a recorded trial without connecting a wallet.</p>
      </div>
      <TrialPreview />
    </div>
  </section>;
}

function Protocol() {
  return <>
    <div className="home-specs">
      <dl className="home-wrap">
        <div><dt>Liquidity pool</dt><dd>Uniswap v4</dd></div>
        <div><dt>Settlement price</dt><dd>Uniswap v3 TWAP</dd></div>
        <div><dt>Demo trial duration</dt><dd>60 seconds</dd></div>
        <div><dt>Performance share</dt><dd>20% of the difference</dd></div>
      </dl>
    </div>
    <section className="home-wrap home-section" id="protocol" aria-labelledby="protocol-title">
      <div className="section-intro">
        <h2 id="protocol-title">How a trial works</h2>
        <p>A Uniswap v4 hook keeps the two positions in the same pool. Their closing value determines who gets paid.</p>
      </div>
      <ol className="protocol-steps">
        {steps.map(({ role, title, detail }, i) => <li key={role}>
          <div className="step-number" aria-hidden="true">0{i + 1}</div>
          <span>{role}</span><h3>{title}</h3><p>{detail}</p>
        </li>)}
      </ol>
    </section>
  </>;
}

function Results() {
  return <section className="home-results" id="results" aria-labelledby="results-title">
    <div className="home-wrap home-section">
      <div className="section-intro">
        <h2 id="results-title">Two trials. Both outcomes.</h2>
        <p>In the treasury-win trial, the moved range earned more fees and still finished behind on total marked value. Both settlements can be verified on Unichain Sepolia.</p>
      </div>
      <div className="result-grid">
        {scenarios.map(({ result, title, recipient, sign, tone }) => <article key={result.vault} className={`result-card ${tone}`}>
          <header><h3>{title}</h3><span className="home-settled"><i aria-hidden="true" /> Settled</span></header>
          <dl className="result-summary">
            <div><dt>Trial vs. original range</dt><dd className={tone}>{sign}{delta(result)}</dd></div>
            <div><dt>Paid to {recipient}</dt><dd>{amount.format(Number(result.payment_usdc))}</dd></div>
          </dl>
          <table>
            <caption>Position breakdown in demo USDC</caption>
            <thead><tr><th scope="col">Closing metrics</th><th scope="col">Trial</th><th scope="col">Original</th></tr></thead>
            <tbody>
              <tr><th scope="row">Marked value</th><td>{amount.format(Number(result.trial_value_usdc))}</td><td>{amount.format(Number(result.benchmark_value_usdc))}</td></tr>
              <tr><th scope="row">Swap fees</th><td>{amount.format(Number(result.trial_fees_usdc))}</td><td>{amount.format(Number(result.benchmark_fees_usdc))}</td></tr>
            </tbody>
          </table>
          <footer><a href={`./?round=${result.vault}`}>Open trial <span aria-hidden="true">→</span></a>
            <a href={`${explorer}/tx/${result.settlement}`} target="_blank" rel="noreferrer">Settlement receipt <span aria-hidden="true">↗</span></a></footer>
        </article>)}
      </div>
    </div>
  </section>;
}

function FAQ() {
  return <section className="home-wrap home-section home-faq" id="faq" aria-labelledby="faq-title">
    <div className="section-intro"><h2 id="faq-title">Frequently asked questions</h2></div>
    <div className="question-list">
      {questions.map(([question, answer]) => <details key={question}>
        <summary>{question}<span aria-hidden="true" /></summary><p>{answer}</p>
      </details>)}
    </div>
  </section>;
}

function TerminalCallout() {
  return <section className="home-wrap terminal-callout" aria-labelledby="terminal-callout-title">
    <div>
      <h2 id="terminal-callout-title">Open the RangeBond terminal</h2>
      <p>Inspect a settlement or create a trial on Unichain Sepolia.</p>
      <a className="home-button home-button-light" href={terminal}>Launch terminal <span aria-hidden="true">↗</span></a>
    </div>
  </section>;
}

function Home() {
  return <div className="home">
    <a className="home-skip" href="#main">Skip to content</a>
    <HomeNav />
    <main id="main"><Hero /><Protocol /><Results /><FAQ /><TerminalCallout /></main>
    <footer className="home-footer">
      <div className="home-wrap">
        <div className="home-footer-brand"><Brand /><p>Uniswap v4 testnet deployment</p></div>
        <div className="home-footer-links">
          <a href={DOCS} target="_blank" rel="noreferrer">Developer docs <span aria-hidden="true">↗</span></a>
          <a href={`${explorer}/address/${proof.factory_trial.factory}`} target="_blank" rel="noreferrer">Factory contract <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<Home />);

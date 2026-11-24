import React from 'react';
import { createRoot } from 'react-dom/client';
import { Brand, DOCS } from './branding.jsx';
import dragon from './dragon-terminal.jpg';
import proof from './proof.json';
import './style.css';
import './home.css';

const terminal = './?view=terminal';
const explorer = 'https://sepolia.uniscan.xyz';
const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
        <a href="#protocol">Protocol</a><a href="#results">Results</a><a href="#faq">FAQ</a>
        <a href={DOCS} target="_blank" rel="noreferrer">Docs <span aria-hidden="true">↗</span></a>
      </nav>
      <a className="home-button home-button-outline" href={terminal}>Open terminal <span aria-hidden="true">↗</span></a>
    </div>
  </header>;
}

function Hero() {
  const { result, sign, tone } = scenarios[1];
  return <section className="home-hero" aria-labelledby="home-title">
    <div className="home-wrap hero-grid">
      <img className="hero-art" src={dragon} alt="" fetchPriority="high" width="1280" height="853" />
      <div className="hero-copy">
        <span className="home-network"><span aria-hidden="true" /> Uniswap v4 on Unichain Sepolia</span>
        <h1 id="home-title">Prove the range.<br /><em>Settle on-chain.</em></h1>
        <p>Test a curator’s rebalance against the original liquidity position. Measure both at the same price, with the curator’s bond on the line.</p>
        <div className="home-cta">
          <a className="home-button home-button-primary" href={terminal}>Launch terminal <span aria-hidden="true">↗</span></a>
          <a className="home-button home-button-outline" href="#results">See settled trials <span aria-hidden="true">↓</span></a>
        </div>
      </div>
      <aside className="hero-receipt" aria-label="Recorded treasury trial">
        <div className="hero-receipt-head"><span>WETH / USDC</span><span className="home-settled"><i aria-hidden="true" /> Settled</span></div>
        <dl>
          <div><dt>Range vs. benchmark</dt><dd className={tone}>{sign}{delta(result)}</dd></div>
          <div><dt>Paid to treasury</dt><dd>{amount.format(Number(result.payment_usdc))}</dd></div>
        </dl>
        <a href={`./?round=${result.vault}`}>Open recorded trial <span aria-hidden="true">↗</span></a>
        <span className="hero-units">Demo USDC</span>
      </aside>
    </div>
  </section>;
}

function Protocol() {
  return <>
    <div className="home-specs">
      <dl className="home-wrap">
        <div><dt>Live positions per trial</dt><dd>2 positions</dd></div>
        <div><dt>Demo trial duration</dt><dd>60 seconds</dd></div>
        <div><dt>Performance share</dt><dd>20%</dd></div>
        <div><dt>Performance payment cap</dt><dd>100 demo USDC</dd></div>
      </dl>
    </div>
    <section className="home-wrap home-section" id="protocol" aria-labelledby="protocol-title">
      <div className="section-intro">
        <h2 id="protocol-title">How a trial works</h2>
        <p>A Uniswap v4 hook keeps the two positions in the same pool. Their closing value determines who gets paid.</p>
      </div>
      <ol className="protocol-steps">
        {steps.map(({ role, title, detail }) => <li key={role}>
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

function Home() {
  return <div className="home">
    <a className="home-skip" href="#main">Skip to content</a>
    <HomeNav />
    <main id="main"><Hero /><Protocol /><Results /><FAQ /></main>
    <footer className="home-footer">
      <div className="home-wrap">
        <div className="home-footer-brand"><Brand /><p>Uniswap v4 testnet deployment</p></div>
        <div className="home-footer-links">
          <a href={DOCS} target="_blank" rel="noreferrer">Developer docs <span aria-hidden="true">↗</span></a>
          <a href={`${explorer}/address/${proof.factory_trial.factory}`} target="_blank" rel="noreferrer">Factory contract <span aria-hidden="true">↗</span></a>
          <a className="home-button home-button-primary" href={terminal}>Launch terminal <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<Home />);

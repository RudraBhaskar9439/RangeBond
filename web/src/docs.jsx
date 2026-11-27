import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand, DOCS, REPO } from './branding.jsx';
import proof from './proof.json';
import './style.css';
import './home.css';
import './docs.css';

const terminal = './?view=terminal';
const explorer = 'https://sepolia.uniscan.xyz';
const sections = [
  ['quickstart', 'Quickstart'],
  ['architecture', 'Architecture'],
  ['lifecycle', 'Trial lifecycle'],
  ['economics', 'Settlement math'],
  ['verification', 'Deployments and verification']
];
const contracts = [
  ['TrialFactory', 'Validates the predicted hook address flags, deploys the vault and hook, binds them, and initializes the v4 pool.'],
  ['RoundVault', 'Holds the treasury reserve and curator bond. Owns both v4 positions, accounts for inventory, and records each wallet’s claim credit.'],
  ['WarrantyHook', 'Checks the bound pool and the exact vault-authorized liquidity change. Donations revert and ordinary swaps and independent liquidity remain available.'],
  ['UniswapReferencePrice', 'Reads a 60-second time-weighted price from a separate v3 pool. Checks observation age, history, and liquidity.'],
  ['SettlementMath', 'Splits the marked-value difference at the configured share and cap. A zero difference or a result below one base unit pays zero.']
];
const phases = [
  ['Funding', 'Treasury and curator', 'The treasury funds two identical positions and a reward reserve. The curator posts a USDC bond.'],
  ['Ready', 'Curator moves the range', 'The vault atomically removes and remints the trial position. The original range stays in the same pool as the benchmark.'],
  ['Live', 'Wait for maturity', 'Both positions accrue their own swap fees. The demo matures 60 seconds after the move.'],
  ['Settled', 'Any wallet settles', 'During the 30-minute window after maturity, the vault closes both positions, compares their values, and records claim credits.'],
  ['Cancelled', 'Either role cancels', 'Before the range move, the vault returns available inventory and escrows through claim credits.'],
  ['Expired', 'Any wallet closes the trial', 'After the deadline, the vault closes both positions and releases their balances. The performance payment is zero.']
];
const demoCases = [
  ['Curator earns', proof.rounds[0]],
  ['Treasury claims', proof.rounds[1]],
  ['Factory-created trial', { vault: proof.factory_trial.vault, settlement: proof.factory_trial.settlement }]
];

function ExternalLink({ href, children }) {
  return <a href={href} target="_blank" rel="noreferrer">{children} <span aria-hidden="true">↗</span></a>;
}

function ArchitectureDiagram() {
  return <figure className="docs-diagram" aria-label="RangeBond contract architecture">
    <div className="diagram-vertical">
      <div className="diagram-node"><strong>TrialFactory</strong><span>Creates the vault, binds the hook and initializes the pool</span></div>
      <span className="diagram-connector" aria-hidden="true">↓</span>
    </div>
    <div className="diagram-row">
      <div className="diagram-node"><strong>Treasury and curator</strong><span>Fund positions, post bond, move and claim</span></div>
      <span className="diagram-connector diagram-direction" aria-hidden="true" />
      <div className="diagram-node diagram-vault"><strong>RoundVault</strong><span>Holds escrows, manages both positions, records claim credits</span></div>
      <span className="diagram-connector diagram-direction" aria-hidden="true" />
      <div className="diagram-node"><strong>Uniswap v4 PoolManager</strong><span>Updates both positions. Calls WarrantyHook to validate vault mutations.</span></div>
    </div>
    <div className="diagram-vertical diagram-pricing">
      <span className="diagram-connector" aria-hidden="true">↑</span>
      <div className="diagram-node"><strong>Uniswap v3 price adapter</strong><span>Supplies the vault with one 60-second TWAP for both positions</span></div>
    </div>
    <figcaption>The vault changes liquidity through v4 unlocks. At settlement it closes both positions and marks their recovered inventory at the v3 reference price.</figcaption>
  </figure>;
}

function Documentation() {
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  return <div className="home docs">
    <a className="home-skip" href="#docs-content">Skip to content</a>
    <header className="home-header">
      <div className="home-wrap home-nav">
        <Brand />
        <nav aria-label="Main navigation"><a href="./">Home</a><a href={DOCS} aria-current="page">Docs</a></nav>
        <a className="home-button home-button-dark" href={terminal}>Open terminal <span aria-hidden="true">↗</span></a>
      </div>
    </header>
    <div className="docs-intro">
      <div className="home-wrap">
        <span className="home-network"><span aria-hidden="true" /> Uniswap v4 · Unichain Sepolia</span>
        <h1>RangeBond documentation</h1>
        <p>Follow a bonded liquidity trial from the treasury deposit and curator range move through comparison, settlement, and claims.</p>
      </div>
    </div>
    <div className="home-wrap docs-layout">
      <aside className="docs-contents">
        <nav aria-label="On this page">
          <strong>On this page</strong>
          {sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>
      </aside>
      <main id="docs-content" className="docs-content">
        <section id="quickstart" aria-labelledby="quickstart-title">
          <h2 id="quickstart-title">Quickstart</h2>
          <ol className="docs-steps">
            <li><strong>Open a recorded trial.</strong> Compare the original and moved ranges in <b>Positions</b>. Use <b>On-chain history</b> for the move, settlement, and claim receipts.</li>
            <li><strong>Create a trial.</strong> Connect a treasury wallet in the terminal, select <b>New trial</b>, enter a separate curator address, and select <b>Create on Unichain</b>. Share the new vault link with the curator.</li>
            <li><strong>Fund and run the trial.</strong> Both wallets need Unichain Sepolia ETH for gas. The app prompts for the demo token mints and approvals needed for funding and the bond.</li>
          </ol>
          <a className="home-button home-button-outline" href={`./?round=${proof.addresses.LOSS_ROUND}`}>Open a recorded trial <span aria-hidden="true">↗</span></a>
        </section>
        <section id="architecture" aria-labelledby="architecture-title">
          <h2 id="architecture-title">Architecture</h2>
          <p>The two positions start with the same tick range and token budget. Distinct salts let Uniswap v4 keep their position and fee accounting separate within the same pool.</p>
          <ArchitectureDiagram />
          <dl className="docs-contracts">
            {contracts.map(([contract, purpose]) => <div key={contract}>
              <dt><ExternalLink href={`${REPO}/blob/main/src/${contract}.sol`}>{contract}</ExternalLink></dt>
              <dd>{purpose}</dd>
            </div>)}
          </dl>
        </section>
        <section id="lifecycle" aria-labelledby="lifecycle-title">
          <h2 id="lifecycle-title">Trial lifecycle</h2>
          <p>Use <b>Trial actions</b> above the market chart to check the vault’s phase and available actions. Each wallet selects <b>Claim funds</b> when it has a credit.</p>
          <div className="docs-table-frame" role="region" aria-label="Trial phase reference" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Phase</th><th scope="col">Who or what advances it</th><th scope="col">What happens</th></tr></thead>
              <tbody>{phases.map(([phase, trigger, purpose]) => <tr key={phase}><th scope="row">{phase}</th><td>{trigger}</td><td>{purpose}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="docs-note"><strong>Stale reference price.</strong> Use <b>Refresh reference price</b> in the terminal and allow a full 60-second observation window before settling. Settle before the deadline shown by the vault.</p>
        </section>
        <section id="economics" aria-labelledby="economics-title">
          <h2 id="economics-title">Settlement math</h2>
          <p>For each position, the vault accounts for the tokens returned by v4, including fees, along with unused inventory. It values WETH at the same v3 reference price and compares the two totals in demo USDC.</p>
          <div className="docs-formula" aria-label="Performance payment formula">
            <code>difference = trial value − benchmark value</code>
            <code>payment = min(20% × |difference|, 100 demo USDC)</code>
          </div>
          <p>Positive difference pays the curator from the treasury reserve. Negative difference pays the treasury from the curator bond. The contract rounds the transfer down to the smallest USDC unit.</p>
        </section>
        <section id="verification" aria-labelledby="verification-title">
          <h2 id="verification-title">Deployments and verification</h2>
          <p>These examples use test assets on Unichain Sepolia, chain ID 1301. Each settlement can be inspected independently on Uniscan.</p>
          <ul className="docs-receipts">
            {demoCases.map(([title, item]) => <li key={item.vault}>
              <strong>{title}</strong><a href={`./?round=${item.vault}`}>Open vault</a><ExternalLink href={`${explorer}/tx/${item.settlement}`}>Settlement receipt</ExternalLink>
            </li>)}
          </ul>
          <div className="docs-resources">
            <ExternalLink href={`${explorer}/address/${proof.factory_trial.factory}`}>Factory contract</ExternalLink>
            <ExternalLink href={`${REPO}/blob/main/Uniswap.md`}>Uniswap integration</ExternalLink>
            <ExternalLink href={`${REPO}/blob/main/docs/verification.md`}>Test and deployment guide</ExternalLink>
            <ExternalLink href={`${REPO}/actions/workflows/ci.yml`}>Coverage checks</ExternalLink>
          </div>
        </section>
      </main>
    </div>
    <footer className="home-footer"><div className="home-wrap">
      <Brand /><div className="home-footer-links"><a href={terminal}>Terminal</a><ExternalLink href={REPO}>Source repository</ExternalLink></div>
    </div></footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<Documentation />);

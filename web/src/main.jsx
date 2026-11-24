import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { actionsFor, addressOf, dollars, errorMessage, shortAddress, targetTick } from './model.js';
import { blockTime, connect, createTrial, EXPLORER, labels, performAction, readRound } from './network.js';
import { MarketWorkspace } from './terminal.jsx';
import { TrialActions } from './trial-actions.jsx';
import proof from './proof.json';
import './style.css';

const walletName = 'rebalance-warranty-trials'; // Preserve trials saved before the rename.
const demoVaults = [proof.addresses.WIN_ROUND, proof.addresses.LOSS_ROUND];
const demoLabels = ['Curator earns', 'Treasury claims'];
const value = amount => BigInt(amount.replace('.', ''));
const previews = proof.rounds.map((item, index) => ({
  address: demoVaults[index], phase: 3, treasury: '0xE711e03bD851fe2A9fa52Fb4b3F0c9585380381a',
  curator: proof.addresses.DEMO_CURATOR, treasuryFunded: true, bondFunded: true,
  trialValue: value(item.trial_value_usdc), benchmarkValue: value(item.benchmark_value_usdc),
  curatorEarns: index === 0, payment: value(item.payment_usdc), treasuryCredit: 0n, curatorCredit: 0n
}));

function readLocalTrials() {
  try {
    const stored = JSON.parse(localStorage.getItem(walletName) || '[]');
    return Array.isArray(stored) ? stored.map(addressOf).filter(Boolean) : [];
  } catch { return []; }
}

function recordTrial(address) {
  const trials = [...new Set([address, ...readLocalTrials()])];
  try { localStorage.setItem(walletName, JSON.stringify(trials)); } catch { /* The URL still opens the trial. */ }
  return trials;
}

function initialAddress() {
  return addressOf(new URLSearchParams(window.location.search).get('round') || '') || readLocalTrials()[0] || demoVaults[1];
}

function IconArrow({ diagonal = false }) {
  return <span aria-hidden="true">{diagonal ? '↗' : '→'}</span>;
}

function Explorer({ type, value: item, children }) {
  return <a href={`${EXPLORER}/${type}/${item}`} target="_blank" rel="noreferrer">{children} <IconArrow diagonal /></a>;
}

function Brand() {
  return <a href="./" className="brand" aria-label="RangeBond home">
    <span className="brand-mark" aria-hidden="true" /> <span>RangeBond</span>
  </a>;
}

function App() {
  const [selected, setSelected] = useState(initialAddress);
  const [mode, setMode] = useState('rounds');
  const [session, setSession] = useState(null);
  const [loaded, setLoaded] = useState(null);
  const [time, setTime] = useState(() => Math.floor(Date.now() / 1000));
  const [walletError, setWalletError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [progress, setProgress] = useState('');
  const [hash, setHash] = useState('');
  const [busy, setBusy] = useState(false);
  const [curatorInput, setCuratorInput] = useState('');
  const [roundInput, setRoundInput] = useState('');
  const [localTrials, setLocalTrials] = useState(readLocalTrials);
  const [updated, setUpdated] = useState(0);
  const [shareStatus, setShareStatus] = useState('');

  const demoIndex = demoVaults.findIndex(a => a.toLowerCase() === selected.toLowerCase());
  const liveRound = loaded?.address === selected ? loaded : null;
  const round = liveRound || previews[demoIndex];
  const receipt = demoIndex >= 0 ? proof.rounds[demoIndex] : null;
  const roundLink = new URL('./', window.location.href);
  roundLink.searchParams.set('round', selected);

  useEffect(() => {
    let current = true;
    async function refresh() {
      try {
        const [next, timestamp] = await Promise.all([readRound(selected, demoIndex >= 0), blockTime()]);
        if (current) {
          setLoaded(next);
          setTime(timestamp);
          setLoadError('');
        }
      } catch (error) {
        if (current) setLoadError(errorMessage(error));
      }
    }
    refresh();
    const interval = setInterval(refresh, 15000);
    return () => { current = false; clearInterval(interval); };
  }, [selected, demoIndex, updated]);

  useEffect(() => {
    if (!session?.provider.on) return;
    const reset = () => {
      setSession(null);
      setWalletError('Wallet changed. Connect again to continue.');
    };
    session.provider.on('accountsChanged', reset);
    session.provider.on('chainChanged', reset);
    return () => {
      session.provider.removeListener?.('accountsChanged', reset);
      session.provider.removeListener?.('chainChanged', reset);
    };
  }, [session]);

  function navigate(address, keepTransaction = false) {
    if (address !== selected) {
      setLoaded(null);
      setLoadError('');
    }
    setSelected(address);
    setMode('rounds');
    const link = new URL(window.location.href);
    link.searchParams.set('round', address);
    window.history.replaceState(null, '', link);
    setProgress('');
    if (!keepTransaction) setHash('');
    setWalletError('');
    setShareStatus('');
  }

  async function openWallet() {
    if (session) {
      setSession(null);
      return null;
    }
    setWalletError('');
    try {
      const injected = window.ethereum?.providers?.find(item => item.isMetaMask) || window.ethereum;
      const next = await connect(injected);
      setSession(next);
      return next;
    } catch (error) {
      setWalletError(errorMessage(error));
      return null;
    }
  }

  const announce = (message, tx) => {
    setProgress(message);
    if (tx) setHash(tx);
  };

  async function execute(job, success) {
    setBusy(true);
    setWalletError('');
    setHash('');
    try {
      const effectiveSession = session || await openWallet();
      if (!effectiveSession) return;
      await job(effectiveSession);
      setProgress(success);
      setUpdated(n => n + 1);
    } catch (error) {
      setWalletError(errorMessage(error));
      setProgress('');
    } finally {
      setBusy(false);
    }
  }

  async function submitTrial(event) {
    event.preventDefault();
    const curator = addressOf(curatorInput.trim());
    if (!curator || curator === '0x0000000000000000000000000000000000000000') {
      setWalletError('Enter a valid curator address.');
      return;
    }
    await execute(async account => {
      if (curator.toLowerCase() === account.account.toLowerCase()) throw Error('The curator must use a different wallet.');
      const created = await createTrial(account, curator, announce);
      setLocalTrials(recordTrial(created));
      navigate(created, true);
    }, 'Trial created. The treasury and curator can fund it now.');
  }

  function openRound(event) {
    event.preventDefault();
    const address = addressOf(roundInput.trim());
    if (!address) {
      setWalletError('Enter a valid vault address.');
      return;
    }
    navigate(address);
    setRoundInput('');
  }

  async function shareRound() {
    try {
      await navigator.clipboard.writeText(roundLink.href);
      setShareStatus('Trial link copied.');
    } catch {
      setShareStatus('Copy the trial link from the address field below.');
    }
  }

  const available = liveRound && !loadError ? actionsFor(liveRound, session?.account, time) : [];
  const poolActions = available.filter(action => ['cancel', 'tradeUp', 'tradeDown'].includes(action));
  const hashLink = hash ? <Explorer type="tx" value={hash}>View submitted transaction</Explorer> : null;

  function runAction(action) {
    return execute(account => performAction(action, round, account, announce, targetTick), `${labels[action]} confirmed.`);
  }

  return <>
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <nav aria-label="Main navigation">
          <button aria-current={mode === 'rounds' || undefined} onClick={() => setMode('rounds')}>Terminal</button>
          <button aria-current={mode === 'create' || undefined} onClick={() => setMode('create')}>New trial</button>
          <a href="https://github.com/RudraBhaskar9439/rangebond#reviewer-guide" target="_blank" rel="noreferrer">Docs <IconArrow diagonal /></a>
        </nav>
        <div className="header-controls">
          <span className="network-tag"><i />Unichain Sepolia</span>
          <button className="wallet-button" onClick={openWallet} disabled={busy} title={session ? 'Disconnect wallet' : ''}>
            <span className="wallet-icon" aria-hidden="true" />{session ? shortAddress(session.account) : 'Connect wallet'}
          </button>
        </div>
      </div>
    </header>

    <main className="shell">
      {(progress || walletError) && <div role={walletError ? 'alert' : 'status'} className={walletError ? 'notice error' : 'notice'}>
        <span>{walletError || progress}</span>{hashLink}
      </div>}

      {mode === 'create' ? <section className="panel create-panel" aria-labelledby="create-title">
        <div className="create-intro">
          <span className="section-label">New round</span>
          <h1 id="create-title">Create a bonded trial</h1>
          <p>Your wallet becomes the treasury. The curator uses their own wallet to post a bond and move one position.</p>
          <div className="create-details">
            <div><strong>15 WETH + 50,000 USDC</strong><span>Demo budget per position</span></div>
            <div><strong>100 demo USDC</strong><span>Bond and reward reserve, each</span></div>
            <div><strong>60 seconds</strong><span>Trial duration after the range moves</span></div>
          </div>
        </div>
        <form onSubmit={submitTrial}>
          <label htmlFor="treasury-wallet">Treasury wallet</label>
          <div className="readonly" id="treasury-wallet">{session ? session.account : 'Connect wallet on Sepolia'}</div>
          <label htmlFor="curator">Curator address</label>
          <input id="curator" placeholder="0x…" value={curatorInput} onChange={e => setCuratorInput(e.target.value)} required autoComplete="off"/>
          <p className="helper">Create the round first, then fund both positions with demo tokens. Each wallet needs Unichain Sepolia ETH for gas.</p>
          <button className="primary" disabled={busy} type="submit">Create on Unichain <IconArrow /></button>
          <button className="link-button" type="button" onClick={() => setMode('rounds')}>Back to rounds</button>
        </form>
      </section> :
        <MarketWorkspace address={selected} round={liveRound} revision={updated} loading={!round && !loadError}
          controls={<>
            <div className="round-toolbar panel">
              <div className="vault-picker">
                <div className="round-tabs" role="group" aria-label="Demo examples">
                  <span className="round-group-label">Demo examples</span>
                  {demoVaults.map((address, i) => <button key={address} aria-pressed={demoIndex === i} onClick={() => navigate(address)}>
                    <span className={i === 0 ? 'tab-dot pos' : 'tab-dot neg'} />{demoLabels[i]}
                  </button>)}
                </div>
                {localTrials.length > 0 && <div className="round-tabs" role="group" aria-label="Saved trials">
                  <span className="round-group-label">Saved trials</span>
                  {localTrials.map(address => <button key={address} aria-pressed={selected === address} onClick={() => navigate(address)}>{shortAddress(address)}</button>)}
                </div>}
                {demoIndex < 0 && !localTrials.includes(selected) && <span aria-current="location" className="imported-round">Open vault {shortAddress(selected)}</span>}
              </div>
              <div className="round-tools">
                <form className="open-form" onSubmit={openRound}>
                  <label htmlFor="open-address" className="sr-only">Open vault address</label>
                  <input id="open-address" placeholder="Open vault address" value={roundInput} onChange={e => setRoundInput(e.target.value)}/>
                  <button className="secondary" type="submit">Open <IconArrow diagonal /></button>
                </form>
                <button type="button" className="secondary" disabled={busy} onClick={() => setUpdated(n => n + 1)}>Refresh round</button>
                <button type="button" className="primary" disabled={busy} onClick={() => {setMode('create'); setWalletError('');}}>Create trial <IconArrow /></button>
              </div>
            </div>
            {loadError && round && <p className="source-warning" role="status">
              {receipt ? 'Showing the recorded on-chain result while the RPC is unavailable.' : 'The last result is visible. Refresh the round to re-enable wallet actions.'}
            </p>}
            <TrialActions round={round} time={time} demo={Boolean(receipt)} failed={Boolean(loadError)}
              connected={Boolean(session)} busy={busy} available={available} onConnect={openWallet} onAction={runAction} />
          </>}
          comparison={<section className="compare" aria-labelledby="comparison-title">
            <div className="panel-head"><div>
              <span className="section-label">{receipt ? 'Completed demo' : 'Vault comparison'}</span>
              <h2 id="comparison-title">Range performance</h2>
            </div></div>
            {round?.phase === 3 ? <Comparison round={round} receipt={receipt} /> : <RoundSetup round={round} error={loadError} />}
            <div className="panel-foot">
              <Explorer type="address" value={selected}>Vault {shortAddress(selected)}</Explorer>
              {round && <button type="button" className="link-button" onClick={shareRound}>Copy trial link</button>}
            </div>
            {shareStatus && <div className="share-result"><p role="status">{shareStatus}</p><input aria-label="Trial link" value={roundLink.href} readOnly onFocus={event => event.currentTarget.select()}/></div>}
          </section>}
          settlement={<section className="panel settlement" aria-labelledby="settlement-title">
            <div className="ticket-title"><h2 id="settlement-title">Settlement details</h2></div>
            {round?.phase === 3 ? <>
              <div className="payout"><strong>{dollars(round.payment)}</strong><span>demo USDC</span></div>
              <p className="payout-label">{round.payment === 0n ? 'No performance payment' : `${receipt ? 'Paid' : 'Credited'} to the ${round.curatorEarns ? 'curator' : 'treasury'}`}</p>
            </> : <p className="payout-label">The contract compares both positions at the same Uniswap price when the trial closes.</p>}
            <dl className="specs"><div><dt>Performance share</dt><dd>20%</dd></div><div><dt>Payment cap</dt><dd>100 demo USDC</dd></div></dl>
            {receipt ? <Explorer type="tx" value={receipt.settlement}>View settlement receipt</Explorer> : null}
            {poolActions.length > 0 && <div className="actions">
              {poolActions.map(action => <button key={action} className="secondary" disabled={busy}
                onClick={() => runAction(action)}>{labels[action]} <IconArrow /></button>)}
            </div>}
          </section>}
          history={receipt && <section className="activity" aria-labelledby="activity-title">
            <div className="activity-heading"><h2 id="activity-title">On-chain activity</h2><span>Unichain Sepolia</span></div>
            {[[receipt.rebalance,'Range moved'],[receipt.settlement,'Round settled'],[receipt.payee_claim,'Payout claimed']].map(([tx,label]) =>
              <div className="activity-row" key={tx}>
                <div><span className="activity-check" aria-hidden="true">✓</span><strong>{label}</strong></div>
                <code>{shortAddress(tx)}</code>
                <Explorer type="tx" value={tx}>View transaction</Explorer>
              </div>
            )}
          </section>}
        />}
    </main>
    <footer className="site-footer">
      <span>RangeBond · Uniswap v4 testnet</span>
      <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™ · Copyright © 2025 TradingView, Inc.</a>
    </footer>
  </>;
}

function Comparison({ round, receipt }) {
  const ahead = round.trialValue - round.benchmarkValue;
  const sign = ahead < 0n ? '−' : '+';
  const abs = ahead < 0n ? -ahead : ahead;
  const max = round.trialValue > round.benchmarkValue ? round.trialValue : round.benchmarkValue;
  return <>
    <figure className="value-chart">
      <figcaption className="compare-meta"><strong>Final position value</strong><span className={ahead < 0n ? 'delta neg' : 'delta pos'}>{sign}{dollars(abs)} USDC vs. benchmark</span></figcaption>
      <div className="bars">
        {[[round.trialValue, 'Trial range', 'trial-bar'],[round.benchmarkValue, 'Original range', 'base-bar']].map(([amount, label, theme]) =>
          <div className="bar-row" key={label}><span>{label}</span><div className="bar-track"><div className={theme} style={{width: `${max > 0 ? Number(amount * 10000n / max) / 100 : 0}%`}} /></div><strong>{dollars(amount)}</strong></div>
        )}
        <div className="chart-axis" aria-hidden="true"><span>0</span><span>{dollars(max)} demo USDC</span></div>
      </div>
    </figure>
    {receipt && <div className="fee-note"><strong>Trading fees</strong><span>Trial <b>{dollars(value(receipt.trial_fees_usdc))}</b></span><span>Original <b>{dollars(value(receipt.benchmark_fees_usdc))}</b></span></div>}
  </>;
}

function RoundSetup({ round, error }) {
  if (!round) return <p className="empty">{error || 'Reading the vault on Unichain Sepolia…'}</p>;
  return <div className="steps">
    {[
      ['Treasury funding', round.treasuryFunded, round.treasury],
      ['Curator bond', round.bondFunded, round.curator],
      ['Trial range change', round.phase >= 2 && round.maturity > 0, round.curator]
    ].map(([label, done, address]) => <div key={label}>
      <span className={done ? 'step-icon done' : 'step-icon'}>{done ? '✓' : '○'}</span>
      <strong>{label}</strong>
      <Explorer type="address" value={address}>{shortAddress(address)}</Explorer>
    </div>)}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);

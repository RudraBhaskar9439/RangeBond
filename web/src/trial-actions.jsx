import React from 'react';
import { PHASES } from './model.js';
import { labels } from './network.js';

function settlementHelp(round, time, demo, failed, connected) {
  if (demo) return 'This demo is already settled. Open a trial vault or create a trial to continue.';
  if (failed) return 'Refresh the round to check settlement.';
  if (!round) return 'Waiting for the vault to load.';
  if (round.phase === 0) {
    if (round.treasuryFunded) return 'The curator must post the bond before moving the range.';
    if (round.bondFunded) return 'Fund the treasury before the curator can move the range.';
    return 'Fund the treasury and post the curator bond before moving the range.';
  }
  if (round.phase === 1) return 'The curator must move the range to start the 60-second trial.';
  if (round.phase === 3) return 'This trial has settled. Claim funds if a balance is available.';
  if (round.phase === 4) return 'This trial was cancelled.';
  if (round.phase === 5) return 'This trial expired.';
  if (time >= round.deadline) return connected ? 'The settlement window has closed. Use Close expired trial.' : 'Connect a wallet to close the expired trial.';
  if (time < round.maturity) return `Settlement opens at ${new Date(round.maturity * 1000).toLocaleTimeString()} your time.`;
  return connected ? 'The settlement window is open.' : 'Connect a wallet to settle. Any wallet can submit settlement.';
}

export function TrialActions({ round, time, demo, failed, connected, busy, available, onConnect, onAction }) {
  const phase = round?.phase;
  const steps = [
    ['Treasury funded', round?.treasuryFunded],
    ['Curator bonded', round?.bondFunded],
    ['Range moved', phase === 3 || round?.maturity > 0],
    ['Settled', phase === 3]
  ];
  const status = demo ? 'Completed demo' : PHASES[phase] || (failed ? 'Unavailable' : 'Loading');
  const managementActions = available.filter(action => ['fundTreasury', 'fundBond', 'start', 'expire', 'claim', 'refreshQuote'].includes(action));

  return <section className="panel trial-actions" aria-labelledby="trial-actions-title">
    <div className="trial-heading">
      <h2 id="trial-actions-title">Trial actions</h2>
      <span className="status-chip" data-phase={phase}><i aria-hidden="true" />{status}</span>
    </div>
    <ul className="trial-progress" aria-label="Trial progress">
      {steps.map(([label, complete]) => <li key={label} className={complete ? 'complete' : ''}>
        <span aria-hidden="true">{complete ? '✓' : '○'}</span>
        {label}<span className="sr-only">{complete ? ' complete' : ' incomplete'}</span>
      </li>)}
    </ul>
    <div className="trial-controls">
      <p id="settlement-help" role="status">{settlementHelp(round, time, demo, failed, connected)}</p>
      <div className="trial-buttons">
        <button type="button" className="primary settle-action" disabled={busy || !available.includes('settle')}
          aria-describedby="settlement-help" onClick={() => onAction('settle')}>{labels.settle} <span aria-hidden="true">→</span></button>
        {managementActions.map(action => <button key={action} type="button" disabled={busy}
          className={action === 'refreshQuote' ? 'secondary' : 'primary'}
          onClick={() => onAction(action)}>{labels[action]} <span aria-hidden="true">→</span></button>)}
        {!connected && !demo && <button type="button" className="secondary" onClick={onConnect} disabled={busy}>Connect to manage trial <span aria-hidden="true">→</span></button>}
      </div>
      {available.includes('refreshQuote') && <p className="helper">If the reference quote is stale, refresh the v3 market. Its price uses a 60-second observation window.</p>}
    </div>
  </section>;
}

import { formatUnits, getAddress, isAddress } from 'viem';

export const PHASES = ['Funding', 'Ready', 'Live', 'Settled', 'Cancelled', 'Expired'];

export function addressOf(value) {
  return isAddress(value, { strict: false }) ? getAddress(value.toLowerCase()) : null;
}

export function dollars(value, precision = 2) {
  return Number(formatUnits(value, 6)).toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision
  });
}

export function shortAddress(address) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function actionsFor(round, account, now) {
  if (!account) return [];
  const treasury = account.toLowerCase() === round.treasury.toLowerCase();
  const curator = account.toLowerCase() === round.curator.toLowerCase();
  if (round.phase === 0) {
    return [
      ...(treasury && !round.treasuryFunded ? ['fundTreasury'] : []),
      ...(curator && !round.bondFunded ? ['fundBond'] : []),
      ...(treasury || curator ? ['cancel'] : [])
    ];
  }
  if (round.phase === 1) {
    return [...(curator ? ['start'] : []), ...(treasury || curator ? ['cancel'] : [])];
  }
  if (round.phase === 2) {
    if (now >= round.deadline) return ['expire'];
    if (now >= round.maturity) return ['settle', 'refreshQuote'];
    return ['tradeUp', 'tradeDown', 'refreshQuote'];
  }
  return (treasury && round.treasuryCredit > 0n) || (curator && round.curatorCredit > 0n) ? ['claim'] : [];
}

export function targetTick(current, center, direction) {
  return direction === 'up' ? Math.min(current + 60, center + 540) : Math.max(current - 60, center - 540);
}

export function errorMessage(error) {
  return error.shortMessage || error.message || 'The request failed.';
}

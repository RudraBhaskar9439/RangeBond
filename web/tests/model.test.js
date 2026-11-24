import { describe, expect, it } from 'vitest';
import { actionsFor, addressOf, dollars, errorMessage, shortAddress, targetTick } from '../src/model.js';

const treasury = '0x0000000000000000000000000000000000000011';
const curator = '0x0000000000000000000000000000000000000022';
const visitor = '0x0000000000000000000000000000000000000033';
const funding = { phase: 0, treasury, curator, treasuryFunded: false, bondFunded: false, maturity: 60, deadline: 100, treasuryCredit: 0n, curatorCredit: 0n };

describe('round actions', () => {
  it('shows funding actions for their respective wallets', () => {
    expect(actionsFor(funding, treasury, 0)).toEqual(['fundTreasury','cancel']);
    expect(actionsFor(funding, curator, 0)).toEqual(['fundBond','cancel']);
    expect(actionsFor(funding, visitor, 0)).toEqual([]);
    expect(actionsFor(funding, null, 0)).toEqual([]);
    expect(actionsFor({ ...funding, treasuryFunded: true }, treasury, 0)).toEqual(['cancel']);
    expect(actionsFor({ ...funding, bondFunded: true }, curator, 0)).toEqual(['cancel']);
  });
  it('allows only the curator to rerange and both parties to cancel', () => {
    const ready = { ...funding, phase: 1 };
    expect(actionsFor(ready, treasury, 0)).toEqual(['cancel']);
    expect(actionsFor(ready, curator, 0)).toEqual(['start', 'cancel']);
    expect(actionsFor(ready, visitor, 0)).toEqual([]);
  });
  it('switches from trading to settlement and expiry at the recorded times', () => {
    const live = { ...funding, phase: 2 };
    expect(actionsFor(live, visitor, 59)).toEqual(['tradeUp','tradeDown','refreshQuote']);
    expect(actionsFor(live, visitor, 60)).toEqual(['settle','refreshQuote']);
    expect(actionsFor(live, visitor, 100)).toEqual(['expire']);
  });
  it('shows the claim only to roles with a credit', () => {
    const closed = { ...funding, phase: 3, treasuryCredit: 2n, curatorCredit: 1n };
    expect(actionsFor(closed, treasury, 100)).toEqual(['claim']);
    expect(actionsFor(closed, curator, 100)).toEqual(['claim']);
    expect(actionsFor(closed, visitor, 100)).toEqual([]);
    expect(actionsFor({ ...closed, curatorCredit: 0n }, curator, 100)).toEqual([]);
  });
});

it('validates input and formats real balances and addresses', () => {
  expect(addressOf(treasury)).toBe(treasury);
  expect(addressOf('bad address')).toBeNull();
  expect(shortAddress(treasury)).toBe('0x0000…0011');
  expect(dollars(80223126323n)).toBe('80,223.13');
  expect(dollars(15712128n, 6)).toBe('15.712128');
});

it('clamps trading in either direction to the demo range', () => {
  expect(targetTick(0, 0, 'up')).toBe(60);
  expect(targetTick(0, 0, 'down')).toBe(-60);
  expect(targetTick(532, 0, 'up')).toBe(540);
  expect(targetTick(-532, 0, 'down')).toBe(-540);
});

it('reports the most meaningful wallet error message', () => {
  expect(errorMessage({ shortMessage:'Denied', message:'Long' })).toBe('Denied');
  expect(errorMessage(new Error('Connection failed'))).toBe('Connection failed');
  expect(errorMessage({})).toBe('The request failed.');
});

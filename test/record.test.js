import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRecordedDeal, validateGraceHours } from '../src/validate.js';

const CLIENT = 'G' + 'A'.repeat(55);
const FREELANCER = 'G' + 'B'.repeat(55);
const future = () => new Date(Date.now() + 86400000).toISOString();

function deal(overrides = {}) {
  return {
    client: CLIENT,
    freelancer: FREELANCER,
    milestones: [
      {
        title: 'Landing page',
        amount: 20,
        dueDate: future(),
        lockTx: 'a'.repeat(64),
        balanceId: 'b'.repeat(72),
      },
    ],
    ...overrides,
  };
}

test('accepts a wallet-signed deal', () => {
  assert.deepEqual(validateRecordedDeal(deal()), []);
});

test('rejects a bad transaction hash', () => {
  const body = deal();
  body.milestones[0].lockTx = 'not-a-hash';
  assert.ok(validateRecordedDeal(body).some((e) => e.includes('transaction hash')));
});

test('rejects a bad balance id', () => {
  const body = deal();
  body.milestones[0].balanceId = 'xyz';
  assert.ok(validateRecordedDeal(body).some((e) => e.includes('claimable balance id')));
});

test('grace window is bounded', () => {
  assert.equal(validateGraceHours(24).ok, true);
  assert.equal(validateGraceHours(0).ok, false);
  assert.equal(validateGraceHours(500).ok, false);
});

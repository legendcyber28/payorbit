import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDealInput } from '../src/validate.js';
import { reclaimPredicate } from '../src/stellar.js';

const GOOD_KEY = 'G' + 'A'.repeat(55);

test('accepts a well formed deal', () => {
  const errors = validateDealInput({
    freelancer: GOOD_KEY,
    milestones: [{ title: 'Landing page', amount: 25, dueDate: new Date(Date.now() + 86400000).toISOString() }],
  });
  assert.deepEqual(errors, []);
});

test('rejects a bad public key', () => {
  const errors = validateDealInput({
    freelancer: 'not-a-key',
    milestones: [{ title: 'Design', amount: 10, dueDate: new Date(Date.now() + 86400000).toISOString() }],
  });
  assert.ok(errors.some((e) => e.includes('public key')));
});

test('rejects past due dates and negative amounts', () => {
  const errors = validateDealInput({
    freelancer: GOOD_KEY,
    milestones: [{ title: 'Design', amount: -5, dueDate: '2020-01-01T00:00:00.000Z' }],
  });
  assert.ok(errors.some((e) => e.includes('positive')));
  assert.ok(errors.some((e) => e.includes('future')));
});

test('caps the number of milestones', () => {
  const milestones = Array.from({ length: 11 }, () => ({
    title: 'Step',
    amount: 1,
    dueDate: new Date(Date.now() + 86400000).toISOString(),
  }));
  const errors = validateDealInput({ freelancer: GOOD_KEY, milestones });
  assert.ok(errors.some((e) => e.includes('at most 10')));
});

test('reclaim predicate waits for the due date plus grace', () => {
  const due = '2027-01-01T00:00:00.000Z';
  const predicate = reclaimPredicate(due, 24);
  const wire = JSON.parse(JSON.stringify(predicate));
  const expected = String(Math.floor(new Date('2027-01-02T00:00:00.000Z').getTime() / 1000));
  assert.equal(wire.not.before_absolute_time, expected);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { currentGrant } from '../src/access.js';

test('currentGrant picks the grant that runs longest and ignores ended ones', () => {
  const now = Date.parse('2027-06-15T12:00:00Z');
  assert.equal(currentGrant([], now), undefined);
  assert.equal(currentGrant([{ ends_on: '2027-06-14' }], now), undefined);
  assert.equal(currentGrant([{ ends_on: '2027-06-15' }], now), '2027-06-15', 'valid until the end of its last day');
  assert.equal(currentGrant([{ ends_on: '2027-07-01' }, { ends_on: '2028-06-30' }, { ends_on: '2026-01-01' }], now), '2028-06-30');
  assert.equal(currentGrant([{ ends_on: '2027-07-01' }, { ends_on: null }], now), null, 'no end date wins');
  assert.equal(currentGrant([{ ends_on: 'not a date' }], now), undefined);
});

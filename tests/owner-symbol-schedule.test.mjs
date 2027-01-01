import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
const scheduleSource = tracker.match(/function scheduledPrioritySymbol\(at=new Date\(\)\)\{[\s\S]*?\n\}/)?.[0];

assert.ok(scheduleSource, 'owner tracker must define the Jakarta priority-symbol schedule');
const scheduledPrioritySymbol = new Function(`${scheduleSource}; return scheduledPrioritySymbol;`)();

test('XAUUSD remains the only priority symbol on Jakarta weekdays', () => {
  for (const date of [
    '2026-12-31T17:00:00.000Z', // Friday 00:00 WIB
    '2027-01-01T16:59:59.999Z', // Friday 23:59:59 WIB
    '2027-01-04T00:00:00.000Z', // Monday 07:00 WIB
    '2027-01-05T00:00:00.000Z'  // Tuesday 07:00 WIB
  ]) {
    assert.equal(scheduledPrioritySymbol(new Date(date)), 'XAUUSD', date);
  }
});

test('BTCUSD is the only priority symbol on Jakarta weekends', () => {
  for (const date of [
    '2027-01-01T17:00:00.000Z', // Saturday 00:00 WIB
    '2027-01-02T00:00:00.000Z', // Saturday 07:00 WIB
    '2027-01-03T16:59:59.999Z'  // Sunday 23:59:59 WIB
  ]) {
    assert.equal(scheduledPrioritySymbol(new Date(date)), 'BTCUSD', date);
  }
});

test('the schedule switches at Jakarta midnight, not UTC midnight', () => {
  assert.equal(scheduledPrioritySymbol(new Date('2027-01-01T16:59:59.999Z')), 'XAUUSD');
  assert.equal(scheduledPrioritySymbol(new Date('2027-01-01T17:00:00.000Z')), 'BTCUSD');
  assert.equal(scheduledPrioritySymbol(new Date('2027-01-03T16:59:59.999Z')), 'BTCUSD');
  assert.equal(scheduledPrioritySymbol(new Date('2027-01-03T17:00:00.000Z')), 'XAUUSD');
});

test('the scan action uses the calendar-selected symbol rather than scanning both', () => {
  assert.match(tracker, /const scanSymbols=\[scheduledPrioritySymbol\(\)\]/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
const scheduleSource = tracker.match(/function scheduledPrioritySymbol\(at=new Date\(\)\)\{[\s\S]*?\n\}/)?.[0];

assert.ok(scheduleSource, 'owner tracker must define the Jakarta priority-symbol schedule');
const scheduledPrioritySymbol = new Function(`${scheduleSource}; return scheduledPrioritySymbol;`)();

test('XAUUSD remains the only priority symbol on Jakarta weekdays', () => {
  for (const date of [
    '2027-01-01T00:00:00.000Z', // Friday WIB
    '2027-01-04T00:00:00.000Z', // Monday WIB
    '2027-01-05T00:00:00.000Z'  // Tuesday WIB
  ]) {
    assert.equal(scheduledPrioritySymbol(new Date(date)), 'XAUUSD', date);
  }
});

test('BTCUSD is the only priority symbol on Jakarta weekends', () => {
  for (const date of [
    '2027-01-02T00:00:00.000Z', // Saturday WIB
    '2027-01-03T00:00:00.000Z'  // Sunday WIB
  ]) {
    assert.equal(scheduledPrioritySymbol(new Date(date)), 'BTCUSD', date);
  }
});

test('the scan action uses the calendar-selected symbol rather than scanning both', () => {
  assert.match(tracker, /const scanSymbols=\[scheduledPrioritySymbol\(\)\]/);
});

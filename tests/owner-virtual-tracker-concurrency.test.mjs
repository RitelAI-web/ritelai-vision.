import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const tracker = fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');

test('Zero Floating signal refresh tolerates a concurrent candidate deletion', () => {
  assert.match(tracker, /update\(patch\)\.eq\("id",retained\.id\)\.eq\("user_id",userId\)\.select\("\*"\)\.maybeSingle\(\)/);
  assert.match(tracker, /if\(!updatedSignal\)continue/);
  assert.doesNotMatch(tracker, /update\(patch\)\.eq\("id",retained\.id\)\.eq\("user_id",userId\)\.select\("\*"\)\.single\(\)/);
});


test('Zero Floating terminal signal states are retained for auditable history', () => {
  assert.match(tracker, /status:"EXPIRED",validated_at:nowIso/);
  assert.match(tracker, /terminalStatus=targetReached\?"COMPLETED":expired\?"EXPIRED":"INVALID"/);
  assert.match(tracker, /status:"COMPLETED",validated_at:new Date\(\)\.toISOString\(\)/);
  assert.match(tracker, /status:"INVALID",validated_at:new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(tracker, /from\("owner_virtual_signals"\)\.delete/);
  assert.match(tracker, /Only active WATCH\/READY\/FRESH rows/);
});

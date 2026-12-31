import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('owner live tracker rejects future-dated and stale broker quotes', async () => {
  const source = await readFile(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/Number\.isFinite\(age\)&&age>=0&&age<=300/g) || []).length, 2,
    'both scan paths must require quote age between 0 and 300 seconds');
  assert.match(source, /!Number\.isFinite\(quoteAge\)\|\|quoteAge<0\|\|quoteAge>300/,
    'position snapshots must retain last known P/L for invalid future/stale quotes');
});


test('Zero Floating FRESH is blocked by opposing higher-timeframe bias', async () => {
  const source = await readFile(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('const higherConflictFree=higherOpposingRows.length===0'),
    'higher-timeframe conflict must be evaluated explicitly');
  assert.ok(source.includes('inEntry&&hasHigherContext&&higherConflictFree&&(structureTf||sweepTf)&&(fvgConfluence||obConfluence)&&strongMomentum&&scoreTf>=55'),
    'FRESH must require conflict-free higher timeframes and impulsive momentum');
  assert.ok(source.includes('HTF berlawanan terdeteksi; FRESH diblokir'),
    'the owner must be told why a touching setup did not become FRESH');
});

test('Zero Floating candidate carries its stop-loss target into the persistence scope', async () => {
  const source = await readFile(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.match(source, /candidates\.push\(\{tf,sideTf,loTf,hiTf,entryTf,atrTf,riskTf,slTarget,tp1Target/);
  assert.match(source, /const \{tf,sideTf,loTf,hiTf,entryTf,atrTf,riskTf,slTarget,tp1Target/);
});

test('concurrent owner snapshots use a compare-and-set status transition before emitting TP alerts', async () => {
  const source = await readFile(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  const start = source.indexOf('const {data:transitioned,error:up}=await db.from("owner_virtual_positions").update(patch)');
  const end = source.indexOf('updated.push({...p,...patch,feed_status:quote.status', start);
  assert.ok(start >= 0 && end > start, 'position lifecycle update must use the guarded transition');
  const transition = source.slice(start, end);
  assert.match(transition, /\.eq\("status",String\(p\.status\)\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(transition, /if\(transitioned\)\{/);
  assert.ok(transition.indexOf('if(transitioned)') < transition.indexOf('targetAlerts.push'),
    'target notifications must only be queued after a successful status transition');
});


test('Zero Floating removes expired WATCH, READY and FRESH signals during scan and snapshot', async () => {
  const source = await readFile(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.match(source, /async function purgeExpiredSignals\(userId:string\)/);
  assert.match(source, /\.in\("status",\["WATCH","READY","FRESH"\]\)\.lte\("expires_at",nowIso\)/);
  assert.match(source, /if\(action==="scan"\)[\s\S]*?await purgeExpiredSignals\(userId\)/);
  assert.match(source, /if\(action==="snapshot"\)[\s\S]*?await purgeExpiredSignals\(userId\)/);
});

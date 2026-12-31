import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Zero Floating history keeps previously grouped cards when new raw cards arrive', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(
    html,
    /querySelectorAll\(['"]:\s*scope\s*>\s*article,\s*:\s*scope\s*>\s*\.ozf-outcome-group\s+\.ozf-outcome-items\s*>\s*article['"]\)/,
    'history regrouping must collect both newly rendered cards and cards already inside outcome groups'
  );
});

test('Zero Floating history clears stale grouped outcomes when the source list becomes empty', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(
    html,
    /if\(!cards\.length\)\{[\s\S]*?Array\.from\(host\.children\)[\s\S]*?node\.matches\?\.\(['"]\.ozf-outcome-group['"]\)\)[\s\S]*?group\.remove\(\)/
  );
  assert.doesNotMatch(
    html,
    /if\(!cards\.length\)\{[\s\S]*?host\.replaceChildren\(\)/
  );
  assert.match(html, /host\.dataset\.v19Arranged='1'/);
});

test('Zero Floating history regroups when the source renderer removes the last grouped card', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes("const removedCard=(records||[]).some(record=>record.type==='childList'"));
  assert.ok(html.includes("return removed.some(card=>!host.contains(card))"));
  assert.ok(html.includes("if(fresh||cardChanged||removedCard)"));
});

test('Zero Floating closed-position cards expose structured lifecycle outcomes', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<article data-outcome="'\+escapeHtml\(outcome\)\+'" class="rounded-xl border/);
  assert.match(html, /c=>String\(c\.dataset\.outcome\|\|''\)\.toUpperCase\(\)==='WIN'/);
  assert.match(html, /c=>String\(c\.dataset\.outcome\|\|''\)\.toUpperCase\(\)==='LOSS'/);
  assert.match(html, /c=>String\(c\.dataset\.outcome\|\|''\)\.toUpperCase\(\)==='VOID'/);
});

test('Zero Floating history groups structured outcomes before legacy label matching', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /const structured=String\(card\.dataset\.outcome\|\|''\)\.trim\(\)\.toUpperCase\(\)/);
  assert.match(html, /x=>structured\?x\.g\.key===structured:x\.g\.match\(t\)/);
});

test('Zero Floating history sends unknown structured outcomes to REVIEW instead of a trading result', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(
    html,
    /const b=buckets\.find\(x=>structured\?x\.g\.key===structured:x\.g\.match\(t\)\);[\s\S]*?if\(b\)b\.items\.push\(card\);else buckets\.find\(x=>x\.g\.key==='REVIEW'\)\.items\.push\(card\)/
  );
});

test('Zero Floating scanner keeps the WIB weekday/weekend symbol schedule locked', () => {
  const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.match(tracker, /timeZone:\s*["']Asia\/Jakarta["']/);
  assert.match(tracker, /weekday===["']Sat["']\|\|weekday===["']Sun["']\?"BTCUSD":"XAUUSD"/);
  assert.match(tracker, /const scanSymbols=\[scheduledPrioritySymbol\(\)\]/);
  assert.match(tracker, /scan_scope:\s*["']WIB_PRIORITY["']/);
});

test('Zero Floating never promotes stale, future-dated, or offline quotes to FRESH', () => {
  const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.match(
    tracker,
    /quote\.status===\"LIVE\"&&live>0&&Number\.isFinite\(age\)&&age>=0&&age<=300/,
    'FRESH eligibility must require a positive live quote no older than five minutes and reject future timestamps'
  );
  assert.match(
    tracker,
    /const freshQualified=inEntry&&hasHigherContext&&higherConflictFree&&\(structureTf\|\|sweepTf\)&&\(fvgConfluence\|\|obConfluence\)&&strongMomentum&&scoreTf>=55/
  );
  assert.match(
    tracker,
    /const stageTf=freshQualified\?"FRESH":\(zoneDistance>atrTf\*2\.5\?"WATCH":"READY"\)/,
    'qualified candidates are FRESH; other candidates must remain WATCH or READY, never be promoted'
  );
});

test('Zero Floating closed history retains WIN, LOSS and VOID records across both scheduled symbols', () => {
  const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  assert.match(
    tracker,
    /from\(["']owner_virtual_positions["']\)\.select\(["']\*["']\)\.eq\(["']user_id["'],userId\)\.in\(["']symbol["'],PRIORITY_SYMBOLS\)\.in\(["']status["'],\["SL","TP3","CLOSED_INVALID"\]\)/,
    'closed history must include both scheduled instruments, not only the currently active symbol'
  );
  assert.match(tracker, /p\.status==="TP3"\?"WIN":p\.status==="SL"\?"LOSS":"VOID"/);
});

test('Zero Floating outcome tiles track native accordion toggles for accessibility', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /document\.addEventListener\('toggle',function\(event\)/);
  assert.match(html, /target===validHost\.closest\('details'\)/);
  assert.match(html, /const group=target\.closest\?\.\('\.ozf-outcome-group'\)/);
  assert.match(html, /button\.setAttribute\('aria-expanded',String\(target\.open\)\)/);
  assert.match(html, /dash\.dataset\.ariaToggleBound='1'/);
});

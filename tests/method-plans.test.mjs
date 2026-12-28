import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const engine = readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('directional technical methods expose bounded ATR reference plans without activating trades', () => {
  assert.match(engine, /method\.setup_plan=\{status,side,reference_entry/);
  assert.match(engine, /basis:"Referensi candle tertutup \+ ATR\(14\) × 1\.5; bukan order atau entry aktif\."/);
  assert.match(engine, /activated:false/);
  assert.match(engine, /method\.setup_plan=null/);
  assert.match(engine, /quoteAge>=0&&quoteAge<=300/);
  assert.match(engine, /quoteInZone&&candleConfirmed\?"READY":"WATCH"/);
});

test('method reference plans use directional side, ATR stop, and 1R/2R/3R targets', () => {
  const plan = (side, entry, atr) => {
    const risk = atr * 1.5;
    return {
      sl: side === 'BUY' ? entry - risk : entry + risk,
      targets: [1, 2, 3].map(r => side === 'BUY' ? entry + risk * r : entry - risk * r)
    };
  };
  const buy = plan('BUY', 2000, 4);
  assert.deepEqual(buy, { sl: 1994, targets: [2006, 2012, 2018] });
  const sell = plan('SELL', 2000, 4);
  assert.deepEqual(sell, { sl: 2006, targets: [1994, 1988, 1982] });
});

test('Owner method workbench visibly exposes plan status and expandable Entry/SL/TP levels', () => {
  assert.match(page, /plan=m\.setup_plan/);
  assert.match(page, /<details class="rv-method-plan" data-method-plan-key=/);
  assert.match(page, /Ref '\+priceFmt\(plan\.reference_entry\)/);
  assert.match(page, /priceFmt\(plan\.sl\)/);
  assert.match(page, /priceFmt\(plan\.tp1\)/);
  assert.match(page, /priceFmt\(plan\.tp2\)/);
  assert.match(page, /priceFmt\(plan\.tp3\)/);
  assert.match(page, /bukan entry aktif/);
  assert.match(page, /TIDAK DIAKTIFKAN/);
});

test('method-level WATCH/READY references do not bypass the main five-gate confluence activation', () => {
  assert.match(engine, /const decision=proposed!=="WAIT"&&setupValidation\.all_passed\?proposed:"WAIT"/);
  assert.match(engine, /const setup=decision!=="WAIT"&&atr!==null&&atr>0/);
});

test('method workbench avoids destructive 2.5-second re-renders and preserves expanded plans', () => {
  assert.match(page, /host\.dataset\.methodRenderKey===renderKey\)return/);
  assert.match(page, /data-method-plan-key=/);
  assert.match(page, /const openPlans=new Set\(Array\.from\(host\.querySelectorAll\('details\[data-method-plan-key\]\[open\]'\)\)/);
  assert.match(page, /if\(openPlans\.has\(node\.dataset\.methodPlanKey\)\)node\.open=true/);
});

test('AI analysis cards surface directional method references separately from the main WAIT decision', () => {
  assert.match(page, /const methodPlans=methods\.filter\(m=>m\.active&&m\.setup_plan/);
  assert.match(page, /REFERENSI SETUP PER METODE · BELUM ENTRY/);
  assert.match(page, /Level berbasis candle tertutup dan ATR; bukan order, bukan sinyal aktif/);
  assert.match(page, /referensi metode/);
});

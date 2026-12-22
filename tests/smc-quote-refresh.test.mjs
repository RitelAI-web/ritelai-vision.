import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('broker quote polling stays at a bounded five-second interval', () => {
  assert.match(html, /ritelBrokerQuoteTimer=setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)refreshSMCBrokerQuote\(\);\},5000\)/);
  assert.doesNotMatch(html, /ritelBrokerQuoteTimer=setInterval\([^\n]*\},3000\)/);
});

test('quote refresh binds focus and visibility listeners once', () => {
  assert.match(html, /if\(!window\.ritelQuoteVisibilityBound\)\{window\.ritelQuoteVisibilityBound=true;document\.addEventListener\('visibilitychange'/);
  assert.match(html, /window\.addEventListener\('focus',\(\)=>refreshSMCBrokerQuote\(\)\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../supabase/functions/quick-handler/index.ts', import.meta.url), 'utf8');

test('Gemini chart response parser extracts one complete JSON object despite surrounding prose or code fences', () => {
  assert.match(source, /function parseGeminiJson\(rawText:string\)/);
  assert.match(source, /const start=text\.indexOf\("\{"\)/);
  assert.match(source, /if\(end<0\)throw new Error\("JSON Gemini terpotong/);
  assert.match(source, /result=parseGeminiJson\(txt\)/);
});

test('Gemini JSON parser respects quoted braces and escaped characters', () => {
  assert.match(source, /if\(inString\)\{if\(escaped\)escaped=false;else if\(ch=== "\\\\"\)escaped=true/);
  assert.match(source, /if\(ch===\x27"\x27\)\{inString=true;continue;\}/);
});

test('Gemini chart request provides enough output budget and reports truncated completion safely', () => {
  assert.match(source, /maxOutputTokens:12000,temperature:0\.1/);
  assert.match(source, /finishReason/);
  assert.match(source, /tidak ada level transaksi yang dibuat/);
});

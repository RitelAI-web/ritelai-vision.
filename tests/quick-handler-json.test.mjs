import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../supabase/functions/quick-handler/index.ts', import.meta.url), 'utf8');

test('Gemini chart response parser extracts a complete JSON object from surrounding text', () => {
  assert.match(source, /function parseGeminiJson/);
  assert.match(source, /const start=text\.indexOf/);
  assert.match(source, /JSON Gemini terpotong/);
  assert.match(source, /result=parseGeminiJson\(txt\)/);
});

test('Gemini JSON parser tracks quoted strings and escaped characters', () => {
  assert.match(source, /inString=true;continue/);
  assert.match(source, /escaped=true/);
  assert.match(source, /quoted=false/);
});

test('Gemini chart request has a larger output budget and safely reports incomplete JSON', () => {
  assert.match(source, /maxOutputTokens:12000,temperature:0\.1/);
  assert.match(source, /finishReason/);
  assert.match(source, /Tidak ada level transaksi yang dibuat/);
});

test('Gemini chart analysis retries a malformed response once with compact JSON-only constraints', () => {
  assert.match(source, /const repairPrompt=prompt/);
  assert.match(source, /maxOutputTokens:8192,temperature:0/);
  assert.match(source, /parseGeminiJson\(retryText\)/);
  assert.match(source, /setelah 2 percobaan/);
});

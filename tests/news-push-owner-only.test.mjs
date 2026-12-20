import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../supabase/functions/news-push/index.ts', import.meta.url), 'utf8');

test('scheduled market reminders are sent only to owner subscriptions', () => {
  assert.match(source, /const ownerSubs=\(subs\|\|\)\.filter\(\(s:any\)=>ownerIds\.has\(String\(s\.user_id\)\)\)/);
  assert.match(source, /All scheduled reminders are Owner-only/);
  assert.match(source, /for\(const sub of ownerSubs\)\{[\s\S]*?tag:"ritelai-"\+key/);
  assert.doesNotMatch(source, /for\(const sub of subs\|\|\)\{[\s\S]*?tag:"ritelai-"\+key/);
});

test('push subscriptions and actual-release delivery remain user/owner scoped', () => {
  assert.match(source, /\.eq\("user_id",data\.user\.id\)/);
  assert.match(source, /Actual-release alerts are OWNER-only/);
  assert.match(source, /for\(const sub of ownerSubs\)\{/);
});

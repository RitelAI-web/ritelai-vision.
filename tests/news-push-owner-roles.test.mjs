import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('actual macro-release push targets authorized Owner and Super Admin profiles only', async () => {
  const source = await readFile(new URL('../supabase/functions/news-push/index.ts', import.meta.url), 'utf8');
  assert.match(source, /from\(["']profiles["']\)\.select\(["']id["']\)\.in\(["']role["'],\s*\[["']owner["'],\s*["']super_admin["']\]\)/,
    'actual-release notifications must include both authorized roles');
  assert.match(source, /const ownerIds=new Set\(\(ownerProfiles\|\|\[\]\)\.map\(\(p:any\)=>String\(p\.id\)\)\)/,
    'push recipients must be derived from authorized profile IDs');
  assert.match(source, /const ownerSubs=\(subs\|\|\[\]\)\.filter\(\(s:any\)=>ownerIds\.has\(String\(s\.user_id\)\)\)/,
    'customer subscriptions must not receive actual-release owner alerts');
});

import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const apk = process.argv[2] || 'android/app/build/outputs/apk/debug/app-debug.apk';
const source = fs.readFileSync('www/index.html');
const sourceIcon = fs.readFileSync('www/assets/ritelai-app-icon.png');
if (!fs.existsSync(apk)) throw new Error(`APK not found: ${apk}`);

function unzipEntry(entry) {
  const result = spawnSync('unzip', ['-p', apk, entry], { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0 || !result.stdout?.length) throw new Error(`Missing or unreadable APK entry: ${entry}`);
  return result.stdout;
}

const packagedHtml = unzipEntry('assets/public/index.html');
const icon = unzipEntry('assets/public/assets/ritelai-app-icon.png');
const packagedSvg = unzipEntry('assets/public/assets/ritelai-app-icon.svg');
unzipEntry('AndroidManifest.xml');
unzipEntry('res/mipmap-xxxhdpi-v4/ic_launcher.png');

const sha = value => crypto.createHash('sha256').update(value).digest('hex');
if (sha(source) !== sha(packagedHtml)) {
  throw new Error('Packaged index.html differs from repository index.html; APK may contain stale or altered app content.');
}

const html = packagedHtml.toString('utf8');

// Parse every non-empty inline JavaScript block from the packaged website.
// This catches syntax regressions before an APK artifact is published.
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs, code]) => !/\bsrc\s*=/.test(attrs) && code.trim().length > 0);
if (inlineScripts.length === 0) throw new Error('No inline application scripts found in packaged HTML.');
for (let index = 0; index < inlineScripts.length; index++) {
  const [, , code] = inlineScripts[index];
  const check = spawnSync(process.execPath, ['--check', '-'], {
    input: code,
    encoding: 'utf8',
    maxBuffer: 2 * 1024 * 1024
  });
  if (check.status !== 0) {
    throw new Error(`Inline JavaScript block ${index + 1} failed syntax validation: ${check.stderr || check.stdout}`);
  }
}
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
const uniqueIds = new Set(ids);
if (uniqueIds.size < 300) throw new Error(`Unexpectedly low UI ID count: ${uniqueIds.size}`);

const requiredMarkers = [
  'XAUUSD', 'BTCUSD', 'Supabase', 'FVG', 'CHOCH', 'BOS',
  'Zero Floating', 'payment', 'history', 'simulator'
];
const missing = requiredMarkers.filter(marker => !html.toLowerCase().includes(marker.toLowerCase()));
if (missing.length) throw new Error(`Required feature markers missing from packaged HTML: ${missing.join(', ')}`);
if (icon.length < 1000) throw new Error('Packaged app icon is unexpectedly small or empty.');
if (sha(icon) !== sha(sourceIcon)) throw new Error('APK launcher icon asset differs from the generated branded website icon.');
if (!packagedSvg.toString('utf8').includes('id="signal"') || !packagedSvg.toString('utf8').includes('aria-label="RitelAI Chart Vision"')) throw new Error('APK does not contain the new RitelAI chart-signal SVG identity.');
if (!html.includes('RitelAI chart signal mark') || (!html.includes('--rv-accent:#54e6dc') && !html.includes('RitelAI Light Studio'))) throw new Error('Packaged app is missing the new brand identity or a recognized RitelAI visual refresh.');

console.log(JSON.stringify({
  result: 'PASS',
  apk,
  packagedHtmlSha256: sha(packagedHtml),
  uniqueUiIds: uniqueIds.size,
  iconBytes: icon.length,
  requiredFeatureMarkers: requiredMarkers.length,
  inlineScriptsSyntaxChecked: inlineScripts.length,
  note: 'Static packaging regression check only; this does not prove runtime feature behavior or device compatibility.'
}, null, 2));

import fs from 'node:fs';
import crypto from 'node:crypto';

const required = [
  'rv-native-bottom', 'data-rv-nav="market"', 'data-rv-nav="profile"',
  'tab-analyze', 'tab-news', 'tab-guide', 'tab-simulator', 'tab-zero-floating',
  'Zero Floating', 'economicCalendar', 'journal', 'history', 'payment',
  'plansModal', 'Supabase', 'TradingView', 'order block', 'FVG', 'BOS', 'CHOCH'
];
const source = fs.readFileSync('index.html');
const bundle = fs.readFileSync('www/index.html');
const html = bundle.toString('utf8');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
if (hash(source) !== hash(bundle)) {
  throw new Error('Android web bundle is not byte-for-byte identical to the canonical website index.html.');
}
const missing = required.filter(marker => !html.toLowerCase().includes(marker.toLowerCase()));
if (missing.length) throw new Error('Canonical website bundle is missing required feature markers: ' + missing.join(', '));
const svg = fs.readFileSync('www/assets/ritelai-app-icon.svg', 'utf8');
if (!svg.includes('RitelAI Chart Vision') || !svg.includes('id="signal"')) throw new Error('New RitelAI chart-signal app icon is missing from web bundle.');
if (!html.includes('RitelAI chart signal mark') || !html.includes('--rv-accent:#54e6dc') && html.includes('reference-inspired professional trading terminal')) {
  throw new Error('New RitelAI brand mark / premium mobile visual refresh is not in the web bundle.');
}
for (const p of ['www/manifest.webmanifest','www/sw.js','www/assets/ritelai-app-icon.png']) {
  if (!fs.existsSync(p) || fs.statSync(p).size === 0) throw new Error('Required Android web asset missing or empty: ' + p);
}
console.log(JSON.stringify({
  result: 'PASS',
  canonicalWebsiteSha256: hash(source),
  bundledWebsiteSha256: hash(bundle),
  preservedFeatureMarkers: required.length,
  chartSignalBrandMark: true,
  premiumMobileVisualRefresh: true
}, null, 2));

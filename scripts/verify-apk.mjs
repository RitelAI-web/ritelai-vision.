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
const shellJs = unzipEntry('assets/public/public/ritelai-shell-v2.js').toString('utf8');
const shellCss = unzipEntry('assets/public/public/ritelai-shell-v2.css').toString('utf8');
if (!htmlHasShellReference()) throw new Error('Packaged HTML does not reference the mobile shell controller.');
function htmlHasShellReference(){ return packagedHtml.toString('utf8').includes('./public/ritelai-shell-v2.js') && packagedHtml.toString('utf8').includes('./public/ritelai-shell-v2.css'); }
if (!shellJs.includes('window.toggleMainNav=toggle') || !shellCss.includes('#mainNavMenu:not(.hidden)')) throw new Error('Packaged APK is missing the functional mobile drawer controller or styles.');
unzipEntry('AndroidManifest.xml');
unzipEntry('res/mipmap-xxxhdpi-v4/ic_launcher.png');

const sha = value => crypto.createHash('sha256').update(value).digest('hex');
if (sha(source) !== sha(packagedHtml)) throw new Error('Packaged index.html differs from repository index.html.');
const html = packagedHtml.toString('utf8');
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs, code]) => !/\bsrc\s*=/.test(attrs) && code.trim().length > 0);
if (inlineScripts.length === 0) throw new Error('No inline application scripts found.');
for (let index = 0; index < inlineScripts.length; index++) {
  const check = spawnSync(process.execPath, ['--check', '-'], { input: inlineScripts[index][2], encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
  if (check.status !== 0) throw new Error(`Inline JavaScript block ${index + 1} failed syntax validation: ${check.stderr || check.stdout}`);
}
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
const uniqueIds = new Set(ids);
if (uniqueIds.size < 300) throw new Error(`Unexpectedly low UI ID count: ${uniqueIds.size}`);
const requiredMarkers = ['XAUUSD','BTCUSD','Supabase','FVG','CHOCH','BOS','Zero Floating','payment','history','simulator'];
const missing = requiredMarkers.filter(marker => !html.toLowerCase().includes(marker.toLowerCase()));
if (missing.length) throw new Error(`Required feature markers missing: ${missing.join(', ')}`);
if (icon.length < 1000 || sha(icon) !== sha(sourceIcon)) throw new Error('APK launcher icon differs from generated branded PNG.');
const svgText = packagedSvg.toString('utf8');
if (!svgText.includes('aria-label="RitelAI Chart Vision"') || !svgText.includes('id="emerald"') || !svgText.includes('id="graphite"')) throw new Error('APK does not contain refreshed graphite/emerald RitelAI identity.');
if (!html.includes('Logo geometris RitelAI Chart Vision') || !html.includes('RitelAI Light Studio')) throw new Error('Packaged app missing geometric identity or light-first visual refresh.');
console.log(JSON.stringify({result:'PASS',apk,packagedHtmlSha256:sha(packagedHtml),uniqueUiIds:uniqueIds.size,iconBytes:icon.length,requiredFeatureMarkers:requiredMarkers.length,inlineScriptsSyntaxChecked:inlineScripts.length,note:'Static packaging check only; not proof of runtime/device behavior.'},null,2));

import fs from 'node:fs/promises';
import sharp from 'sharp';

const svg = await fs.readFile('assets/ritelai-app-icon.svg');
await sharp(svg).resize(1024, 1024).png().toFile('assets/icon-only.png');
await sharp({ create: { width: 2732, height: 2732, channels: 4, background: '#ffffff' } })
  .composite([{ input: await sharp(svg).resize(980, 980).png().toBuffer(), gravity: 'centre' }])
  .png().toFile('assets/splash.png');
await sharp(svg).resize(512, 512).png().toFile('assets/ritelai-app-icon.png');
console.log('RitelAI icon, splash and PWA PNG generated.');

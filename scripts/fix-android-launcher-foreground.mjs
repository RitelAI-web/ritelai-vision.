import fs from 'node:fs/promises';
import sharp from 'sharp';

// Capacitor's generated adaptive-icon foreground can retain its starter mark.
// Replace every Android foreground density with the RitelAI brand artwork.
const source = await fs.readFile('assets/icon-only.png');
const densities = {
  hdpi: 162,
  mdpi: 108,
  xhdpi: 216,
  xxhdpi: 324,
  xxxhdpi: 432,
};
for (const [density, size] of Object.entries(densities)) {
  const target = `android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`;
  // capacitor-assets already creates the unqualified density folder. Write into
  // that same resource directory: parallel -v4 folders define the same Android
  // resource name and make aapt2 fail with duplicate-resource errors.
  await fs.mkdir(`android/app/src/main/res/mipmap-${density}`, { recursive: true });
  await sharp(source).resize(size, size, { fit: 'contain' }).png().toFile(target);
}
console.log('Android adaptive launcher foreground replaced with RitelAI artwork at every density.');

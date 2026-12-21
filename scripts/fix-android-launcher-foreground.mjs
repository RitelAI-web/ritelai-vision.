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
  const target = `android/app/src/main/res/mipmap-${density}-v4/ic_launcher_foreground.png`;
  // capacitor-assets versions differ in whether they create Android's optional
  // -v4 resource qualifier. Create the canonical qualified folder ourselves;
  // Android resource resolution accepts this qualifier on supported API levels.
  await fs.mkdir(`android/app/src/main/res/mipmap-${density}-v4`, { recursive: true });
  await sharp(source).resize(size, size, { fit: 'contain' }).png().toFile(target);
}
console.log('Android adaptive launcher foreground replaced with RitelAI artwork at every density.');

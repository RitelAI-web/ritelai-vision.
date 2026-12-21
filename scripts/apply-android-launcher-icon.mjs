import fs from 'node:fs/promises';
import sharp from 'sharp';

const source = await fs.readFile('assets/icon-only.png');
const densities = {
  ldpi: 36,
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
};

for (const [density, size] of Object.entries(densities)) {
  const dir = `android/app/src/main/res/mipmap-${density}`;
  await fs.mkdir(dir, { recursive: true });
  const png = await sharp(source).resize(size, size, { fit: 'contain' }).png().toBuffer();
  // Explicitly replace legacy, round, and adaptive foreground resources.
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    await fs.writeFile(`${dir}/${name}`, png);
  }
}
console.log('Applied RitelAI launcher artwork to every Android density.');

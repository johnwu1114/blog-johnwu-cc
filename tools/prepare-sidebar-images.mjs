import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = yaml.load(fs.readFileSync(path.join(root, '_config.links.yml'), 'utf8'));
const listOnly = process.argv.includes('--list-avif-inputs');
for (const award of config.awards_certs || []) {
  if (!award.image || !Number.isFinite(award.width) || award.width <= 0) continue;
  if (!/^\/images\/[^?#]+\.(png|jpe?g)$/i.test(award.image)) throw new Error(`獎項縮圖需要本機 PNG/JPEG：${award.image}`);
  const input = path.join(root, 'source', award.image);
  const width = award.width * 2;
  const output = path.join(root, 'source/images/awards', `${path.basename(award.image, path.extname(award.image))}-${width}.png`);
  const original = await sharp(input).metadata();
  if (original.width <= width) {
    // 原圖已足夠；移除舊版曾放大的產物，避免它們繼續被發佈。
    if (!listOnly) for (const stale of [output, output.replace(/\.png$/, '.avif')]) {
      if (fs.existsSync(stale)) {
        fs.unlinkSync(stale);
        console.log(`已移除放大圖 ${path.relative(root, stale)}`);
      }
    }
    if (listOnly) process.stdout.write(input + '\0');
    continue;
  }
  if (listOnly) {
    process.stdout.write(output + '\0');
    continue;
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  if (fs.existsSync(output) && fs.statSync(output).mtimeMs >= Math.max(fs.statSync(input).mtimeMs, fs.statSync(fileURLToPath(import.meta.url)).mtimeMs)) {
    const existing = await sharp(output).metadata();
    if (existing.width === width && existing.height <= original.height) continue;
  }
  await sharp(input).resize({ width, withoutEnlargement: true }).png().toFile(output);
  console.log(`已產生 ${path.relative(root, output)}`);
}

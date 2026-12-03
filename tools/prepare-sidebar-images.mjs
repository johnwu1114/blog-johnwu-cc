import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 檔案為空或只有註解時 yaml.load 回傳 undefined／null，視為沒有獎項。
const config = yaml.load(fs.readFileSync(path.join(root, '_config.links.yml'), 'utf8')) || {};
const listOnly = process.argv.includes('--list-avif-inputs');
if (listOnly) {
  // 頭像取自 _config.yml 的 avatar，與 about 樣板及 image_info 的解析方式一致。
  const { avatar } = yaml.load(fs.readFileSync(path.join(root, '_config.yml'), 'utf8')) || {};
  if (avatar && !/^(?![a-z][a-z0-9+.-]*:|\/\/)[^?#]+\.(png|jpe?g)$/i.test(avatar)) console.warn(`警告：頭像不是站內 PNG/JPEG，略過 AVIF：${avatar}`);
  else if (avatar) {
    const input = path.join(root, 'source', decodeURIComponent(avatar).replace(/^\/+/, ''));
    if (!fs.existsSync(input)) throw new Error(`找不到頭像原圖：${path.relative(root, input)}`);
    process.stdout.write(input + '\0');
  }
}
for (const award of config.awards_certs || []) {
  if (!award.image || !Number.isFinite(award.width) || award.width <= 0) continue;
  // 與 award_thumbnail 一致：外部網址或非 PNG/JPEG 的獎項圖直接用原圖，不產縮圖也不產 AVIF。
  if (!/^\/images\/[^?#]+\.(png|jpe?g)$/i.test(award.image)) {
    console.warn(`警告：獎項圖不是本機 PNG/JPEG，略過縮圖與 AVIF：${award.image}`);
    continue;
  }
  const input = path.join(root, 'source', award.image);
  if (!fs.existsSync(input)) throw new Error(`找不到獎項原圖：${path.relative(root, input)}`);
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
    // 單獨跑 optimize-images.sh 時縮圖可能還沒產生；直接說明，不讓 avifenc 報低階的讀檔錯誤。
    if (!fs.existsSync(output)) throw new Error(`找不到獎項縮圖：${path.relative(root, output)}（請先執行 node tools/prepare-sidebar-images.mjs 或 npm run images）`);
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

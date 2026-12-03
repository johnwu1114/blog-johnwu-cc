import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import yaml from 'js-yaml';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'tools/fonts');
const output = path.join(root, 'themes/material-flow/source');
const manifestPath = path.join(source, 'fontawesome-subset.json');
const original = fs.readFileSync(path.join(source, 'font-awesome-4.7.css'), 'utf8');
const rules = [...original.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
const icons = new Map();
for (const [, selectors, body] of rules) {
  const code = /content:"\\(f[0-9a-f]{3})"/.exec(body);
  if (code) for (const name of selectors.matchAll(/\.(fa-[\w-]+):before/g)) icons.set(name[1], code[1]);
}
// 非 fa- 開頭的 FA 工具類別：盤點時用到才保留，--check 也會檢查。
const utilities = new Set(['pull-left', 'pull-right', 'sr-only', 'sr-only-focusable']);
// 巢狀的 @keyframes 無法用上面的單層規則解析，另外記下位置，被保留的規則引用到才輸出。
const keyframes = [...original.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g)];
const modifiers = new Set(['fa-lg', 'fa-2x', 'fa-3x', 'fa-4x', 'fa-5x', 'fa-fw', 'fa-ul', 'fa-li', 'fa-border', 'fa-pull-left', 'fa-pull-right', 'fa-spin', 'fa-pulse', 'fa-rotate-90', 'fa-rotate-180', 'fa-rotate-270', 'fa-flip-horizontal', 'fa-flip-vertical', 'fa-stack', 'fa-stack-1x', 'fa-stack-2x', 'fa-inverse']);
function files(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? files(filename) : [filename];
  });
}
// 前後都不能接字元或 -：.non-fa-icon、--fa-border-color、data-fa-x 不是圖示。
function classes(text) {
  return [...text.matchAll(/(?<![\w-])(?:fa-[a-z0-9]+(?:-[a-z0-9]+)*|pull-(?:left|right)|sr-only(?:-focusable)?)(?![\w-])/g)].map(match => match[0]);
}
// 內嵌的 <style> 與 <script> 不代表頁面用到的類別；產站後的 HTML 會內嵌子集 CSS，必須先剔除。
// 標籤名後必須接空白、/ 或 >：<script-loader>、<style-guide> 不是 script／style；結尾容許 </script >。
const scriptBlock = String.raw`<script(?=[\s/>])[^>]*>[\s\S]*?<\/script\s*>`;
const styleBlock = String.raw`<style(?=[\s/>])[^>]*>[\s\S]*?<\/style\s*>`;
function withoutEmbedded(text) {
  return text.replace(new RegExp(scriptBlock, 'gi'), '').replace(new RegExp(styleBlock, 'gi'), '');
}
if (process.argv[2] === '--check') {
  const directory = process.argv[3];
  if (!directory) throw new Error('用法：npm run fonts:check -- <產出 HTML 目錄>');
  const manifest = JSON.parse(fs.readFileSync(manifestPath));
  const allowed = new Set([...Object.keys(manifest.icons), ...manifest.modifiers]);
  const missing = new Map();
  const htmlFiles = files(path.resolve(directory)).filter(filename => filename.endsWith('.html'));
  if (!htmlFiles.length) throw new Error('找不到 HTML，拒絕空檢查');
  for (const filename of htmlFiles) {
    // 註解、script、style 依出現順序一次剔除，避免 script 內的 "<!--" 之類字串吃掉後面的標籤。
    const text = fs.readFileSync(filename, 'utf8').replace(new RegExp(String.raw`<!--[\s\S]*?-->|${scriptBlock}|${styleBlock}`, 'gi'), '');
    for (const [tag] of text.matchAll(/<[a-z][a-z0-9:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
      // 依序消費每個屬性，只看屬性名是 class 的值；跳脫過的程式碼範例與其他屬性值內的「class=」不算。
      const attrs = tag.slice(tag.search(/[\s\/>]/), -1);
      for (const [, name, double, single, bare] of attrs.matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
        if (name.toLowerCase() !== 'class') continue;
        // 依 HTML ASCII 空白切成 token，只檢查整個 token 是 fa-…（不分大小寫）或 FA 工具類別者：
        // 拼錯的 fa-user_circle、fa-GitHub、fa--spin 會被報出，hover:fa-spin 這類其他框架的類別不檢查。
        for (const value of (double ?? single ?? bare ?? '').split(/[\t\n\f\r ]+/)) {
          if (!/^fa-/i.test(value) && !utilities.has(value)) continue;
          if (!allowed.has(value)) missing.set(value, path.relative(root, filename));
        }
      }
    }
  }
  if (missing.size) {
    const known = name => icons.has(name) || modifiers.has(name) || utilities.has(name);
    const list = entries => entries.map(([name, file]) => `${name}: ${file}`).join('\n');
    const unselected = [...missing].filter(([name]) => known(name));
    const foreign = [...missing].filter(([name]) => !known(name));
    if (unselected.length) console.error('FontAwesome 4.7 有、但子集沒收的類別（跑 npm run fonts 重產子集後再產站）：\n' + list(unselected));
    if (foreign.length) console.error('不屬於 FontAwesome 4.7 的類別（改用 4.7 的類別名稱）：\n' + list(foreign));
    process.exitCode = 1;
  } else console.log(`PASS：${htmlFiles.length} 個 HTML，沒有缺少的 fa-* 與 FA 工具類別`);
} else {
  const used = new Map();
  const direct = new Set();
  const inputs = ['themes/material-flow/layout', 'themes/material-flow/source/less', 'themes/material-flow/source/css', 'themes/material-flow/source/js', 'source/_posts', 'source/_drafts', 'docs'].flatMap(dir => files(path.join(root, dir)))
    .filter(filename => /\.(html|ejs|md|less|css|js)$/.test(filename))
    .filter(filename => !['font-awesome.min.css', 'bundle.js'].includes(path.basename(filename)))
    .filter(filename => !filename.startsWith(path.join(root, 'docs') + path.sep) || filename.endsWith('.html'));
  inputs.push(...fs.readdirSync(root).filter(name => /^_config.*\.yml$/.test(name)).map(name => path.join(root, name)));
  for (const filename of inputs.sort()) {
    const raw = fs.readFileSync(filename, 'utf8');
    const text = filename.endsWith('.html') ? withoutEmbedded(raw) : raw;
    for (const name of classes(text)) {
      if (!used.has(name)) used.set(name, []);
      used.get(name).push(path.relative(root, filename));
    }
    if (/\.(less|css)$/.test(filename)) for (const code of text.matchAll(/\\(f[0-9a-f]{3})\b/gi)) direct.add(code[1].toLowerCase());
  }
  // 樣板會由設定的 slug 組出 fa-*，因此不能只靠靜態文字盤點。
  for (const filename of inputs.filter(filename => /^_config.*\.yml$/.test(path.basename(filename)))) {
    const config = yaml.load(fs.readFileSync(filename, 'utf8'));
    for (const item of config?.social || []) if (item.url && item.slug) used.set(`fa-${item.slug}`, [path.relative(root, filename)]);
  }
  // 文章與 docs 可能提到其他版本的類別（例如 fa-solid），只警告並略過；樣板、樣式與設定出現未知類別仍要失敗。
  const content = file => /^(?:source\/_posts|source\/_drafts|docs)\//.test(file);
  const unknown = [...used.keys()].filter(name => !icons.has(name) && !modifiers.has(name) && !utilities.has(name));
  const fatal = unknown.filter(name => !used.get(name).every(content));
  if (fatal.length) throw new Error('未知 FontAwesome 類別：' + fatal.map(name => `${name}（${[...new Set(used.get(name))].filter(file => !content(file)).join('、')}）`).join(', '));
  for (const name of unknown) {
    const files = [...new Set(used.get(name).map(file => file.startsWith('docs/') ? 'docs/**/*.html' : file))];
    console.warn(`警告：略過不屬於 FontAwesome 4.7 的 ${name}（${files.join('、')}）`);
    used.delete(name);
  }
  const selected = [...used.keys()].filter(name => icons.has(name)).sort();
  const selectedModifiers = [...used.keys()].filter(name => modifiers.has(name) || utilities.has(name)).sort();
  const codes = [...new Set([...selected.map(name => icons.get(name)), ...direct])].sort();
  // .fa 也用在帶文字的標題；原字型的空白寬度必須保留，避免 fallback 改變字距。
  const text = ' ' + codes.map(code => String.fromCodePoint(parseInt(code, 16))).join('');
  for (const format of ['woff2', 'woff']) {
    const buffer = await subsetFont(fs.readFileSync(path.join(source, 'fontawesome-webfont.ttf')), text, { targetFormat: format });
    fs.writeFileSync(path.join(output, `fonts/fontawesome-subset.${format}`), buffer);
    console.log(`${format}: ${buffer.length} bytes`);
  }
  const license = original.slice(0, original.indexOf('*/') + 2);
  const face = "@font-face{font-display:swap;font-family:'FontAwesome';src:url('../fonts/fontawesome-subset.woff2') format('woff2'),url('../fonts/fontawesome-subset.woff') format('woff');font-weight:normal;font-style:normal}";
  const kept = rules.filter(([, selector, body]) => !/content:/.test(body) && !selector.includes('@font-face') && (/^\.fa$/.test(selector) || [...selector.matchAll(/\.((?:fa-|pull-|sr-only)[\w-]*)/g)].some(match => selectedModifiers.includes(match[1]))));
  const animations = new Set(kept.flatMap(([, , body]) => [...body.matchAll(/(?:^|;)\s*(?:-webkit-)?animation(?:-name)?\s*:([^;]*)/g)].flatMap(match => match[1].trim().split(/[\s,]+/))));
  const base = [...kept, ...keyframes.filter(([, name]) => animations.has(name))].sort((a, b) => a.index - b.index).map(match => match.length === 3 ? `${match[1]}{${match[2]}}` : match[0]).join('');
  const css = selected.map(name => `.${name}:before{content:"\\${icons.get(name)}"}`).join('');
  fs.writeFileSync(path.join(output, 'css/font-awesome.min.css'), license + '\n' + face + base + css + '\n');
  const manifest = { icons: Object.fromEntries(selected.map(name => [name, `U+${icons.get(name).toUpperCase()}`])), spacing: ['U+0020'], modifiers: selectedModifiers, direct: [...direct].sort(), sources: Object.fromEntries([...used].sort(([a], [b]) => a.localeCompare(b)).map(([name, paths]) => [name, [...new Set(paths.map(file => file.startsWith('docs/') ? 'docs/**/*.html' : file))]])) };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${selected.length} 圖示、${codes.length} 碼位、${selectedModifiers.length} 修飾類別`);
}

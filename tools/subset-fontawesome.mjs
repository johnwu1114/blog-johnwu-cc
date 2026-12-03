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
const modifiers = new Set(['fa-lg', 'fa-2x', 'fa-3x', 'fa-4x', 'fa-5x', 'fa-fw', 'fa-ul', 'fa-li', 'fa-border', 'fa-pull-left', 'fa-pull-right', 'fa-spin', 'fa-pulse', 'fa-rotate-90', 'fa-rotate-180', 'fa-rotate-270', 'fa-flip-horizontal', 'fa-flip-vertical', 'fa-stack', 'fa-stack-1x', 'fa-stack-2x', 'fa-inverse']);
function files(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? files(filename) : [filename];
  });
}
function classes(text) {
  return [...text.matchAll(/\bfa-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map(match => match[0]);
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
    // 只檢查標籤的 class；文章內的程式碼範例不會被誤判為圖示。
    const text = fs.readFileSync(filename, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
    for (const attr of text.matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      for (const name of classes(attr[1] || attr[2] || attr[3])) {
        if (!allowed.has(name)) missing.set(name, path.relative(root, filename));
      }
    }
  }
  if (missing.size) {
    console.error('子集缺少類別：\n' + [...missing].map(([name, file]) => `${name}: ${file}`).join('\n'));
    process.exitCode = 1;
  } else console.log(`PASS：${htmlFiles.length} 個 HTML，沒有缺少的 fa-* 類別`);
} else {
  const used = new Map();
  const direct = new Set();
  const inputs = ['themes/material-flow/layout', 'themes/material-flow/source/less', 'themes/material-flow/source/css', 'themes/material-flow/source/js', 'source/_posts', 'source/_drafts', 'docs'].flatMap(dir => files(path.join(root, dir)))
    .filter(filename => /\.(html|ejs|md|less|css|js)$/.test(filename))
    .filter(filename => !['font-awesome.min.css', 'bundle.js'].includes(path.basename(filename)))
    .filter(filename => !filename.startsWith(path.join(root, 'docs') + path.sep) || filename.endsWith('.html'));
  inputs.push(...fs.readdirSync(root).filter(name => /^_config.*\.yml$/.test(name)).map(name => path.join(root, name)));
  for (const filename of inputs.sort()) {
    const text = fs.readFileSync(filename, 'utf8');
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
  const unknown = [...used.keys()].filter(name => !icons.has(name) && !modifiers.has(name));
  if (unknown.length) throw new Error('未知 FontAwesome 類別：' + unknown.join(', '));
  const selected = [...used.keys()].filter(name => icons.has(name)).sort();
  const selectedModifiers = [...used.keys()].filter(name => modifiers.has(name)).sort();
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
  const base = rules.filter(([, selector, body]) => !/content:/.test(body) && !selector.includes('@font-face') && (/^\.fa$/.test(selector) || [...selector.matchAll(/\.(fa-[\w-]+)/g)].some(match => selectedModifiers.includes(match[1])))).map(([, selector, body]) => `${selector}{${body}}`).join('');
  const css = selected.map(name => `.${name}:before{content:"\\${icons.get(name)}"}`).join('');
  fs.writeFileSync(path.join(output, 'css/font-awesome.min.css'), license + '\n' + face + base + css + '\n');
  const manifest = { icons: Object.fromEntries(selected.map(name => [name, `U+${icons.get(name).toUpperCase()}`])), spacing: ['U+0020'], modifiers: selectedModifiers, direct: [...direct].sort(), sources: Object.fromEntries([...used].sort(([a], [b]) => a.localeCompare(b)).map(([name, paths]) => [name, [...new Set(paths.map(file => file.startsWith('docs/') ? 'docs/**/*.html' : file))]])) };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${selected.length} 圖示、${codes.length} 碼位、${selectedModifiers.length} 修飾類別`);
}

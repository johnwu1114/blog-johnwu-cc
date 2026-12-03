'use strict';

// 完整樣式在 HTML 解析時生效。保留 hover、開啟狀態與文章樣式，避免抽取漏掉動態選擇器。
// critical_css: false 可保留外連基準，供效能量測使用。
hexo.extend.filter.register('after_generate', async function () {
  if (hexo.config.critical_css === false) return;
  const cssRoute = 'css/bundle.css';
  if (!hexo.route.list().includes(cssRoute)) throw new Error('找不到 css/bundle.css，無法內嵌樣式');
  const read = async route => {
    const chunks = [];
    for await (const chunk of hexo.route.get(route)) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8');
  };
  const root = hexo.config.root || '/';
  const css = (await read(cssRoute)).replace(/url\((['"]?)\.\.\//g, `url($1${root}`);
  if (/<\/style/i.test(css)) throw new Error('CSS 包含無法安全內嵌的 </style');
  for (const route of hexo.route.list().filter(route => route.endsWith('.html'))) {
    const originalHtml = await read(route);
    const html = originalHtml.replace(/<link data-priority-image\b[^>]*>/gi, '');
    let preload = '';
    // 內嵌樣式讓字型更早被發現；同步提前既有 high 圖片，避免它排在字型之後。
    // 只沿用樣板已標記的圖片，picture 使用同一個 AVIF URL，瀏覽器會合併請求。
    if (hexo.config.critical_css_image_preload !== false) {
      const images = html.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>|<img\b[^>]*>/gi);
      for (const [markup] of images) {
        if (!/\bfetchpriority=["']high["']/i.test(markup)) continue;
        const avif = /<source\b[^>]*\bsrcset=["']([^"']+)["'][^>]*\btype=["']image\/avif["']/i.exec(markup);
        const fallback = /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(markup);
        const url = (avif || fallback || [])[1];
        if (url && /^\/(?!\/)/.test(url)) preload = `<link data-priority-image rel="preload" as="image" href="${url}"${avif ? ' type="image/avif"' : ''} fetchpriority="high">`;
        break;
      }
    }
    const style = `<style data-site-css>${css}</style>`;
    const updated = html
      .replace(/<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["'][^"']*\/css\/bundle\.css(?:\?[^"']*)?["'])[^>]*>/i, () => style)
      .replace(/<style data-site-css>[\s\S]*?<\/style>/i, () => style);
    const prioritized = preload ? updated.replace('<style data-site-css>', () => preload + '<style data-site-css>') : updated;
    // 每次產生都更新，包括 hexo server 的增量重建。
    if (prioritized !== originalHtml) hexo.route.set(route, prioritized);
  }
}, 30);

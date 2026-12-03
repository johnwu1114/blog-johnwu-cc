'use strict';

// 完整樣式在 HTML 解析時生效。保留 hover、開啟狀態與文章樣式，避免抽取漏掉動態選擇器。
// critical_css: false 可保留外連基準，供效能量測使用。
hexo.extend.filter.register('after_generate', async function () {
  if (hexo.config.critical_css === false) return;
  // 只在產站與部署時內嵌（alias 涵蓋 hexo g、hexo d 等縮寫）。hexo server 與 hexo g -w 每次增量重建都要
  // 算繪全站，期間存檔會被略過；hexo list 等指令載入時也會跑 after_generate，不必為它們算繪全站。
  // 與 Hexo 的 console.get() 相同先轉小寫，hexo G 也算產站。
  const cmd = hexo.extend.console.alias[String(hexo.env.cmd || '').toLowerCase()];
  const args = hexo.env.args || {};
  if ((cmd !== 'generate' && cmd !== 'deploy') || args.w || args.watch) return;
  const cssRoute = 'css/bundle.css';
  if (!hexo.route.list().includes(cssRoute)) throw new Error('找不到 css/bundle.css，無法內嵌樣式');
  const read = async route => {
    const chunks = [];
    for await (const chunk of hexo.route.get(route)) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8');
  };
  const root = (hexo.config.root || '/').replace(/\/?$/, '/');
  // 內嵌後 url() 改以頁面為基準解析：相對路徑照瀏覽器規則以 css/ 為基準換成站內絕對路徑。
  // 解析到其他 origin（外部網址、data:）或無法解析的值都原樣保留。
  const base = new URL(root + cssRoute, 'http://hexo.invalid');
  const absolute = url => {
    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('/')) return url;
    try {
      const resolved = new URL(trimmed, base);
      return resolved.origin === base.origin ? resolved.pathname + resolved.search + resolved.hash : url;
    } catch (error) {
      return url;
    }
  };
  const css = (await read(cssRoute)).replace(/(url\(\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'()]*))(\s*\))/gi, (match, open, double, single, bare, close) => {
    const quote = double !== undefined ? '"' : single !== undefined ? "'" : '';
    return open + quote + absolute(double !== undefined ? double : single !== undefined ? single : bare) + quote + close;
  });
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
        const url = ((avif || fallback || [])[1] || '').trim();
        // relative_link 開啟時圖片網址沒有前導 /，一樣可以 preload；空值、頁內 #、外部網址與 data: 不提前。
        if (url && !url.startsWith('#') && !/^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(url)) preload = `<link data-priority-image rel="preload" as="image" href="${url}"${avif ? ' type="image/avif"' : ''} fetchpriority="high">`;
        break;
      }
    }
    const style = `<style data-site-css>${css}</style>`;
    // relative_link: true 時根目錄頁的 href 是 css/bundle.css，前面沒有 /；外部網址的同名樣式表不換。
    // href 前導空白照 HTML 規則略過，且 \s* 後不能再接空白，避免回溯少吃空白繞過外部網址判斷。
    const updated = html
      .replace(/<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["']\s*(?![\s"']|[a-z][a-z0-9+.-]*:|[\\/]{2})(?:[^"']*\/)?css\/bundle\.css(?:\?[^"']*)?["'])[^>]*>/i, () => style)
      .replace(/<style data-site-css>[\s\S]*?<\/style>/i, () => style);
    const prioritized = preload ? updated.replace('<style data-site-css>', () => preload + '<style data-site-css>') : updated;
    if (prioritized !== originalHtml) hexo.route.set(route, prioritized);
  }
}, 30);

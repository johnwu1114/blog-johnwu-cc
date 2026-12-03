'use strict';

const path = require('path');

hexo.extend.helper.register('award_thumbnail', function (award) {
  const width = Number(award.width);
  if (!Number.isFinite(width) || width <= 0 || !/^\/images\/[^?#]+\.(png|jpe?g)$/i.test(award.image || '')) return award.image;
  const original = this.image_info(award.image);
  if (!original || original.width <= width * 2) return award.image;
  const thumbnail = `/images/awards/${path.basename(award.image, path.extname(award.image))}-${width * 2}.png`;
  const image = this.image_info(thumbnail);
  return image && image.width === width * 2 && image.height <= original.height ? thumbnail : award.image;
});

// url 傳站內原始路徑（例如 config.avatar）：image_info 以 source/ 為根解析，輸出時才套 url_for 帶上 root。
hexo.extend.helper.register('widget_image', function (url, attributes = {}) {
  const image = this.image_info(url);
  const escape = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const attrs = Object.assign({}, image ? { width: image.width, height: image.height } : {}, attributes, {
    src: this.url_for(url), loading: 'lazy', decoding: 'async'
  });
  // Waves 會把 img 包進 i；把效果掛在 picture，讓 img 保持為 picture 的直接子元素。
  const pictureWaves = image && image.avif && /\bwaves-image\b/.test(attrs.class || '');
  if (pictureWaves) attrs.class = attrs.class.replace(/\bwaves-image\b/g, '').trim();
  const img = '<img ' + Object.entries(attrs).map(([key, value]) => `${key}="${escape(value)}"`).join(' ') + '>';
  const picture = image && image.avif ? `<picture${pictureWaves ? ' class="waves-image"' : ''}><source srcset="${escape(this.url_for(image.avif))}" type="image/avif">${img}</picture>` : img;
  // 側欄在手機位於正文後，頭像則隱藏。解析時即檢查實際位置，首屏圖在繪製前改 eager。
  // 不設 src 的替身或 resize 監聽，保留原本版面與原生 lazy 行為。
  return picture + '<script>(function(s){var e=s.previousElementSibling;if(e.tagName==="PICTURE")e=e.querySelector("img");var r=e.getBoundingClientRect();if(r.width&&r.height&&r.top<innerHeight&&r.bottom>0)e.loading="eager";})(document.currentScript);</script>';
});

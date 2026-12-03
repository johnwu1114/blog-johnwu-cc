"use strict";

const fs = require("fs");
const path = require("path");
const cache = new Map();

function dimensions(data) {
  if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      data.toString("ascii", 12, 16) === "IHDR") {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data.length >= 10 && /^GIF8[79]a$/.test(data.toString("ascii", 0, 6))) {
    return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  }
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return null;
  const sof = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];
  let offset = 2;
  while (offset < data.length) {
    if (data[offset++] !== 0xff) return null;
    while (data[offset] === 0xff) offset++;
    const marker = data[offset++];
    if (marker === 0xda || marker === 0xd9) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > data.length) return null;
    const length = data.readUInt16BE(offset);
    if (length < 2 || offset + length > data.length) return null;
    if (sof.includes(marker)) {
      if (length < 8) return null;
      return { width: data.readUInt16BE(offset + 5), height: data.readUInt16BE(offset + 3) };
    }
    offset += length;
  }
  return null;
}

// 檢查檔案版本，讓預覽期間換圖或新增／刪除 AVIF 時能更新快取。
function fileVersion(filename) {
  try {
    const stat = fs.statSync(filename);
    return stat.isFile() ? [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":") : null;
  } catch (error) {
    return null;
  }
}

// 只讀取 source 內的圖片。外部網址、缺檔或無法解析的檔案一律回傳 null。
function imageInfo(url) {
  if (typeof url !== "string" || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return null;
  let cacheKey;
  let result = null;
  try {
    const sourceDir = path.resolve(hexo.source_dir);
    const localPath = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\/+/, "");
    const filename = path.resolve(sourceDir, localPath);
    if (!filename.startsWith(sourceDir + path.sep)) return null;
    cacheKey = filename + "\n" + url;
    const sourceVersion = fileVersion(filename);
    if (!sourceVersion) {
      cache.delete(cacheKey);
      return null;
    }
    const avifFile = filename.replace(/\.(png|jpe?g)$/i, ".avif");
    const avifVersion = avifFile !== filename ? fileVersion(avifFile) : null;
    const version = sourceVersion + "|" + avifVersion;
    const cached = cache.get(cacheKey);
    if (cached && cached.version === version) return cached.result;
    cache.delete(cacheKey);
    const size = dimensions(fs.readFileSync(filename));
    if (size && size.width > 0 && size.height > 0) {
      result = Object.assign({}, size, {
        avif: avifVersion
          ? url.split(/[?#]/)[0].replace(/\.(png|jpe?g)$/i, ".avif") : null
      });
    }
    cache.set(cacheKey, { version, result });
  } catch (error) {
    if (cacheKey) cache.delete(cacheKey);
    // 圖片不是必要依賴；保留原始 img，避免中斷整站產生。
  }
  return result;
}

hexo.extend.helper.register("image_info", imageInfo);

// 逐一讀取屬性，保留原始字串；遇到重複或無法解析的屬性就保留整個標籤。
function imageAttributes(tag) {
  const end = /\s*\/?\s*>$/.exec(tag);
  if (!end) return null;
  const attributes = new Map();
  const pattern = /\s+([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;
  let offset = 4;
  while (offset < end.index) {
    pattern.lastIndex = offset;
    const match = pattern.exec(tag);
    if (!match || pattern.lastIndex > end.index) return null;
    const name = match[1].toLowerCase();
    if (attributes.has(name)) return null;
    attributes.set(name, {
      value: match[2] !== undefined ? match[2] : match[3] !== undefined ? match[3] : match[4],
      start: offset,
      end: pattern.lastIndex
    });
    offset = pattern.lastIndex;
  }
  return { attributes, end: end.index };
}

function escapeAttribute(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

// 僅在樣板輸出時轉換，不改寫文章資料，避免影響 feed 與 sitemap。
hexo.extend.helper.register("optimize_images", function (html, options = {}) {
  if (typeof html !== "string") return html;
  let pictureDepth = 0;
  let imageIndex = 0;
  // 略過註解與原始文字元素，避免把範例字串誤判為圖片。
  const tokens = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<\/?[a-z][a-z0-9:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  return html.replace(tokens, function (tag) {
    if (/^<\/picture\s*>$/i.test(tag)) {
      pictureDepth = Math.max(0, pictureDepth - 1);
      return tag;
    }
    if (/^<picture(?:\s|>)/i.test(tag)) {
      pictureDepth++;
      return tag;
    }
    if (!/^<img(?:\s|\/?>)/i.test(tag)) return tag;
    const eager = Boolean(options && options.eagerFirst) && imageIndex === 0;
    imageIndex++;
    try {
      const parsed = imageAttributes(tag);
      if (!parsed) return tag;
      const attrs = parsed.attributes;
      const src = attrs.get("src");
      if (!src || !/^\/(?!\/)/.test(src.value || "")) return tag;
      const image = imageInfo(src.value);
      let extra = "";
      if (image && !attrs.has("width") && !attrs.has("height")) {
        extra += ` width="${image.width}" height="${image.height}"`;
      }
      if (eager) {
        const priority = attrs.get("fetchpriority");
        if (priority) {
          tag = tag.slice(0, priority.start) + ' fetchpriority="high"' + tag.slice(priority.end);
        } else {
          extra += ' fetchpriority="high"';
        }
      } else {
        if (!attrs.has("loading")) extra += ' loading="lazy"';
        if (!attrs.has("decoding")) extra += ' decoding="async"';
      }
      tag = tag.replace(/\s*\/?\s*>$/, ending => extra + ending);
      if (image && image.avif && pictureDepth === 0) {
        return `<picture><source srcset="${escapeAttribute(image.avif)}" type="image/avif">${tag}</picture>`;
      }
      return tag;
    } catch (error) {
      // 無法解析的圖片保留原文，避免中斷頁面產生。
      return tag;
    }
  });
});

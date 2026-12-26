/*
 * 種子隨機數與共用數學／顏色工具
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function invLerp(a, b, v) {
    return a === b ? 0 : clamp((v - a) / (b - a), 0, 1);
  }

  function smoothstep(a, b, v) {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // 將任意字串或數字轉成 32 位元種子
  function seedFromString(str) {
    const s = String(str);
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      if (Number.isSafeInteger(n) && n >= 0) return (n >>> 0) || 1;
    }
    if (/^0x[0-9a-f]+$/i.test(s)) {
      return (parseInt(s, 16) >>> 0) || 1;
    }
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    // 再攪拌一次，避免相近字串得到相近結果
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) || 1;
  }

  function randomSeed() {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        const arr = new Uint32Array(1);
        window.crypto.getRandomValues(arr);
        return (arr[0] >>> 0) || 1;
      }
    } catch (err) { /* 忽略，退回時間種子 */ }
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  }

  // mulberry32：快速、可重現的 32 位元 PRNG
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const rng = {
      next,
      range(lo, hi) { return lo + (hi - lo) * next(); },
      int(lo, hi) { return Math.floor(lo + (hi - lo + 1) * next()); },
      chance(p) { return next() < p; },
      pick(arr) { return arr[Math.floor(next() * arr.length)]; },
      sign() { return next() < 0.5 ? -1 : 1; }
    };
    return rng;
  }

  function hexToRgb(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbStr(r, g, b, a) {
    const rr = Math.round(clamp(r, 0, 255));
    const gg = Math.round(clamp(g, 0, 255));
    const bb = Math.round(clamp(b, 0, 255));
    if (a === undefined) return 'rgb(' + rr + ',' + gg + ',' + bb + ')';
    return 'rgba(' + rr + ',' + gg + ',' + bb + ',' + a + ')';
  }

  // 混合兩個 #rrggbb 顏色，回傳 #rrggbb（可繼續參與混合）
  function mixHex(a, b, t) {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    function c(v) { const n = Math.round(clamp(v, 0, 255)); return (n < 16 ? '0' : '') + n.toString(16); }
    return '#' + c(lerp(A.r, B.r, t)) + c(lerp(A.g, B.g, t)) + c(lerp(A.b, B.b, t));
  }

  // 將 #rrggbb 轉成帶透明度的 rgba()
  function rgba(hex, alpha) {
    const c = hexToRgb(hex);
    return rgbStr(c.r, c.g, c.b, alpha);
  }

  // 可接受 #rrggbb、rgb(...)、rgba(...)，回傳加上指定透明度的顏色字串
  function alpha(color, a) {
    const c = String(color).trim();
    if (c.charAt(0) === '#') return rgba(c, a);
    if (c.indexOf('rgba(') === 0) {
      const parts = c.slice(5, -1).split(',');
      return 'rgba(' + parts[0] + ',' + parts[1] + ',' + parts[2] + ',' + a + ')';
    }
    if (c.indexOf('rgb(') === 0) {
      return 'rgba(' + c.slice(4, -1) + ',' + a + ')';
    }
    return c;
  }

  // 在顏色之間來回混合（b 可為 null）
  function mixPalette(pals, p) {
    const n = pals.length;
    const f = clamp(p, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    const A = pals[i];
    const B = pals[i + 1];
    const out = {
      index: t < 0.5 ? i : i + 1,
      zone: t < 0.5 ? A.zone : B.zone,
      subtitle: t < 0.5 ? A.subtitle : B.subtitle
    };
    Object.keys(A).forEach(function (k) {
      if (k === 'id' || k === 'zone' || k === 'subtitle') return;
      out[k] = mixHex(A[k], B[k], t);
    });
    // 保留原始色票供需要 alpha 的地方使用
    out.A = A;
    out.B = B;
    out.t = t;
    return out;
  }

  // 不用 ctx.filter 的效能友善模糊：透過多重透明度橢圓模擬
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  JC.clamp = clamp;
  JC.lerp = lerp;
  JC.invLerp = invLerp;
  JC.smoothstep = smoothstep;
  JC.seedFromString = seedFromString;
  JC.randomSeed = randomSeed;
  JC.seedLabel = function (seed) {
    return '#' + (seed >>> 0).toString(16).toUpperCase().padStart(8, '0');
  };
  JC.makeRng = makeRng;
  JC.hexToRgb = hexToRgb;
  JC.mixHex = mixHex;
  JC.rgba = rgba;
  JC.alpha = alpha;
  JC.mixPalette = mixPalette;
  JC.formatTime = formatTime;
})();

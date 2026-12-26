/*
 * Canvas 2D 渲染器：天空、山景、塔壁、平台、角色、粒子與所有場景內提示
 * 全部以程式繪製，不使用外部圖片。
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const C = JC.CONFIG;
  const V = C.view;
  const W = V.width;
  const H = V.height;
  const PHY = C.physics;
  const RUNCFG = C.run;
  const TAU = Math.PI * 2;

  function wrap(v, lo, hi) {
    const span = hi - lo;
    return ((v - lo) % span + span) % span + lo;
  }

  function hash01(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function seeded(seed, i) {
    return hash01((seed % 100000) * 0.0173 + i * 1.6180339 + 0.37);
  }

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function starPath(ctx, cx, cy, points, outer, inner, rot) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (rot || 0) + i * Math.PI / points - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scaleX = 1;
    this.scaleY = 1;
    this.viewW = W;   // 目前可視的邏輯寬度（寬螢幕時 > 960，左右延伸背景與塔壁）
    this.offX = 0;    // 遊戲世界在寬螢幕中置中的水平位移
    this.stars = [];
    this.clouds = [];
    this.motes = [];
    this.snow = [];
    this.embers = [];
    this.rain = [];
    this.leaves = [];
    this.actWeights = [1, 0, 0, 0, 0, 0, 0];
    this.initDecor();
  }

  // 依進度回傳 7 幕各自的混合權重：每幕中心為單一主題，交界處才混合
  Renderer.prototype.weightsFor = function (p) {
    const n = JC.PALETTES.length;
    const f = JC.clamp(p * n - 0.5, 0, n - 1);
    const out = [];
    for (let i = 0; i < n; i++) out.push(JC.clamp(1 - Math.abs(f - i), 0, 1));
    return out;
  };

  Renderer.prototype.initDecor = function () {
    const rng = JC.makeRng(0xC0FFEE);
    for (let i = 0; i < 115; i++) {
      this.stars.push({
        x: rng.range(0, W), y: rng.range(0, 410),
        size: rng.range(0.65, 2.15), phase: rng.range(0, TAU),
        tw: rng.range(0.6, 2.4), bright: rng.range(0.3, 1), cross: rng.chance(0.12)
      });
    }
    for (let i = 0; i < 11; i++) {
      this.clouds.push({
        x: rng.range(0, 1400), y: rng.range(70, 400), scale: rng.range(0.65, 1.45),
        speed: rng.range(3, 11), phase: rng.range(0, TAU), alpha: rng.range(0.10, 0.24),
        layer: i % 2, parallax: rng.range(-140, 140)
      });
    }
    for (let i = 0; i < 30; i++) {
      this.motes.push({
        x: rng.range(0, W), y: rng.range(0, H), size: rng.range(1.1, 3.1),
        vy: rng.range(8, 24), vx: rng.range(-10, 14), amp: rng.range(12, 40),
        ampY: rng.range(10, 30), phase: rng.range(0, TAU), tw: rng.range(0.6, 1.8),
        star: rng.chance(0.3)
      });
    }
    for (let i = 0; i < 46; i++) {
      this.snow.push({
        x: rng.range(0, W), y: rng.range(0, H), size: rng.range(0.9, 2.4),
        speed: rng.range(26, 62), drift: rng.range(10, 34), phase: rng.range(0, TAU),
        alpha: rng.range(0.45, 0.95)
      });
    }
    for (let i = 0; i < 38; i++) {
      this.embers.push({
        x: rng.range(0, W), y: rng.range(0, H), size: rng.range(1.2, 3.1),
        speed: rng.range(32, 82), drift: rng.range(-20, 24), amp: rng.range(8, 26),
        phase: rng.range(0, TAU), tw: rng.range(2, 5), hot: rng.chance(0.55)
      });
    }
    for (let i = 0; i < 52; i++) {
      this.rain.push({
        x: rng.range(0, W + 80), y: rng.range(0, H), len: rng.range(11, 22),
        speed: rng.range(520, 780), alpha: rng.range(0.45, 0.95)
      });
    }
    for (let i = 0; i < 26; i++) {
      this.leaves.push({
        x: rng.range(0, W), y: rng.range(0, H), size: rng.range(2.4, 5.2),
        vy: rng.range(18, 42), vx: rng.range(14, 46), phase: rng.range(0, TAU),
        spin: rng.range(1.2, 3.2), warm: rng.chance(0.5)
      });
    }
  };

  Renderer.prototype.resize = function () {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const bw = Math.max(320, Math.round(cssW * dpr));
    const bh = Math.max(200, Math.round(cssH * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    // 等比縮放：16:10 時 = 原本比例；手機全螢幕（更寬）時保持高度比例，
    // 以更寬的邏輯視口 (viewW) 呈現，遊戲世界維持 960 寬置中、兩側延伸塔壁與背景。
    const scaleY = bh / H;
    const wideW = bw / scaleY;
    if (wideW >= W) {
      this.scaleX = scaleY;
      this.scaleY = scaleY;
      this.viewW = wideW;
      this.offX = (wideW - W) / 2;
    } else {
      this.scaleX = bw / W;
      this.scaleY = this.scaleX;
      this.viewW = W;
      this.offX = 0;
    }
  };

  Renderer.prototype.draw = function (game, time) {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const run = game.run;
    const vw = this.viewW;
    if (!run) {
      ctx.fillStyle = '#080b14';
      ctx.fillRect(0, 0, vw, H);
      return;
    }

    const cam = game.cam;
    const maxCam = run.tower.worldH - H;
    const p = JC.clamp((maxCam - cam.y) / maxCam, 0, 1);
    const nPal = JC.PALETTES.length;
    const fPal = JC.clamp(p * nPal - 0.5, 0, nPal - 1);
    const pal = JC.mixPalette(JC.PALETTES, nPal > 1 ? fPal / (nPal - 1) : 0);
    this.pal = pal;
    this.progress = p;
    this.weights = this.weightsFor(p);

    this.drawSky(ctx, time, p, pal);

    const shX = cam.shake > 0.03 ? Math.sin(time * 93) * cam.shake : 0;
    const shY = cam.shake > 0.03 ? Math.cos(time * 117) * cam.shake * 0.8 : 0;

    ctx.save();
    ctx.translate(shX + this.offX, -cam.y + shY);

    this.drawTowerWalls(ctx, cam.y, pal);
    this.drawPlatforms(ctx, run, time, cam.y, pal);
    this.drawCoins(ctx, run, time, cam.y);
    this.drawEjecta(ctx, run, time, cam.y, pal);
    this.drawCampfires(ctx, run, time, cam.y, pal);
    this.drawGoal(ctx, run, time, cam.y, pal);
    const activeMods = JC.getMods(run, run.player.mode === 'onfoot');
    if (run.player.charging && activeMods.eagle) {
      this.drawTrajectory(ctx, game, run, pal);
    }
    this.drawPlayer(ctx, run, time, pal, game);
    this.drawParticles(ctx, run, cam.y);
    ctx.restore();

    this.drawAmbient(ctx, time, p, pal);
    this.drawVignette(ctx, game, time, run);
    this.drawChargeGauge(ctx, game, run, time, pal, cam, shX, shY);
  };

  // ── 天空與遠景 ────────────────────────────────────────────────
  Renderer.prototype.drawSky = function (ctx, time, p, pal) {
    const vw = this.viewW;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, JC.mixHex(pal.skyTop, pal.skyBottom, 0.58));
    sky.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, vw, H);

    // 星星（雪夜、雷雲、極光時最明顯；苔庭、熔岩、晨曦時較淡）
    const w = this.weights || [1, 0, 0, 0, 0, 0, 0];
    const starAlpha = 0.10 + 0.82 * JC.clamp(w[2] + w[4] + w[5], 0, 1);
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const tw = 0.55 + 0.45 * Math.sin(time * s.tw + s.phase);
      const a = starAlpha * s.bright * tw;
      if (a < 0.025) continue;
      const sx = s.x * (vw / W);
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = '#f4f8ff';
      if (s.cross) {
        ctx.save();
        ctx.translate(sx, s.y);
        ctx.fillRect(-s.size * 2.6, -0.6, s.size * 5.2, 1.2);
        ctx.fillRect(-0.6, -s.size * 2.6, 1.2, s.size * 5.2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(sx, s.y, s.size, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 天體（太陽／月亮）
    const sunX = vw * 0.757;
    const sunY = 432 - 306 * JC.smoothstep(0.02, 1, p);
    const sunR = 43;
    const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 225);
    glow.addColorStop(0, JC.alpha(pal.glow, 0.58));
    glow.addColorStop(0.3, JC.alpha(pal.glow, 0.22));
    glow.addColorStop(1, JC.alpha(pal.glow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 230, sunY - 230, 460, 460);
    const disc = ctx.createRadialGradient(sunX - 12, sunY - 14, 4, sunX, sunY, sunR);
    disc.addColorStop(0, '#ffffff');
    disc.addColorStop(0.38, pal.sun);
    disc.addColorStop(1, JC.mixHex(pal.sun, pal.glow, 0.6));
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, TAU);
    ctx.fill();

    // 極光冰原：極光光幕
    if (w[5] > 0.02) this.drawAurora(ctx, time, w[5]);

    this.drawClouds(ctx, time, p, pal, 0);
    this.drawMountains(ctx, time, p, pal);

    // 山腰霧氣
    const fog = ctx.createLinearGradient(0, 280, 0, H);
    fog.addColorStop(0, JC.alpha(pal.fog, 0));
    fog.addColorStop(0.58, JC.alpha(pal.fog, 0.10));
    fog.addColorStop(1, JC.alpha(pal.fog, 0.23));
    ctx.fillStyle = fog;
    ctx.fillRect(0, 280, vw, H - 280);

    this.drawClouds(ctx, time, p, pal, 1);

    // 雷雲渦流：閃電閃光
    if (w[4] > 0.03) {
      const cyc = (time * 0.21 + 0.13) % 1;
      let flash = 0;
      if (cyc < 0.03) flash = Math.sin(cyc / 0.03 * Math.PI);
      else if (cyc > 0.07 && cyc < 0.085) flash = 0.55 * Math.sin((cyc - 0.07) / 0.015 * Math.PI);
      if (flash > 0.02) {
        ctx.save();
        ctx.fillStyle = 'rgba(205,224,255,' + (flash * 0.34 * w[4]).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, H);
        ctx.restore();
      }
    }
  };

  Renderer.prototype.drawAurora = function (ctx, time, weight) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cols = ['#55f2c8', '#7c8cff', '#5ad8ff'];
    for (let k = 0; k < 3; k++) {
      const top = [];
      const baseY = 78 + k * 30;
      for (let x = -20; x <= this.viewW + 20; x += 20) {
        const y = baseY + Math.sin(x * 0.0075 + time * 0.28 + k * 1.5) * 26 +
          Math.sin(x * 0.018 + time * 0.22 + k * 2.1) * 11;
        top.push([x, y]);
      }
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
      for (let i = top.length - 1; i >= 0; i--) {
        const x = top[i][0];
        const hh = 76 + Math.sin(x * 0.011 + time * 0.3 + k) * 16;
        ctx.lineTo(x, top[i][1] + hh);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, baseY - 35, 0, baseY + 100);
      g.addColorStop(0, JC.alpha(cols[k], 0.30 * weight));
      g.addColorStop(0.4, JC.alpha(cols[(k + 1) % 3], 0.16 * weight));
      g.addColorStop(1, JC.alpha(cols[k], 0));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = JC.alpha(cols[k], 0.34 * weight);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
      ctx.stroke();
    }
    ctx.restore();
  };

  Renderer.prototype.drawClouds = function (ctx, time, p, pal, layer) {
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (c.layer !== layer) continue;
      const x = wrap(c.x + time * c.speed + p * c.parallax, -260, this.viewW + 380) - 260;
      const y = c.y - p * 46 + Math.sin(time * 0.07 + c.phase) * 5;
      if (y < -80 || y > H + 60) continue;
      const bob = 0.8 + 0.2 * Math.sin(time * 0.12 + c.phase);
      ctx.save();
      ctx.globalAlpha = c.alpha * bob;
      ctx.fillStyle = layer === 0 ? JC.mixHex(pal.fog, pal.skyBottom, 0.35) : pal.fog;
      ctx.translate(x, y);
      ctx.scale(c.scale, c.scale);
      ctx.beginPath();
      ctx.ellipse(-62, 6, 70, 20, 0, 0, TAU);
      ctx.ellipse(-16, -6, 58, 27, 0, 0, TAU);
      ctx.ellipse(36, 2, 64, 23, 0, 0, TAU);
      ctx.ellipse(88, 9, 54, 15, 0, 0, TAU);
      ctx.ellipse(4, 13, 105, 18, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  };

  Renderer.prototype.drawMountains = function (ctx, time, p, pal) {
    const layers = [
      {
        base: 508 + p * 8, amp: 96, freq: 0.0042, seed: 1.35, shift: 95, steps: 0.50, stride: 0.40,
        color: JC.mixHex(JC.mixHex(pal.skyBottom, pal.fog, 0.45), pal.far, 0.68), rim: JC.alpha(pal.fog, 0.22)
      },
      {
        base: 570 + p * 10, amp: 128, freq: 0.0035, seed: 4.1, shift: 150, steps: 0.62, stride: 0.55,
        color: JC.mixHex(pal.far, pal.mid, 0.72), rim: JC.alpha(pal.fog, 0.16)
      },
      {
        base: 656, amp: 154, freq: 0.0031, seed: 7.7, shift: 195, steps: 0.54, stride: 0.62,
        color: JC.mixHex(pal.mid, pal.near, 0.72), rim: JC.alpha(pal.accent, 0.10)
      }
    ];

    for (let li = 0; li < layers.length; li++) {
      const L = layers[li];
      const shift = p * L.shift + time * (li * 0.35);
      const vw = this.viewW;
      ctx.beginPath();
      ctx.moveTo(-30, H + 20);
      let firstX = -30, firstY = 0;
      for (let x = -30; x <= vw + 30; x += 14) {
        const peaks = Math.abs(Math.sin((x + shift) * L.freq + L.seed));
        const peaks2 = Math.abs(Math.sin((x + shift) * L.freq * 2.43 + L.seed * 1.7));
        const gentle = Math.sin((x + shift) * L.freq * 0.52 + L.seed * 0.6);
        const ridge = L.base - L.amp * (0.30 + L.steps * peaks + 0.18 * peaks2 + 0.10 * gentle);
        if (x === -30) { firstY = ridge; }
        ctx.lineTo(x, ridge);
      }
      ctx.lineTo(vw + 30, H + 20);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, L.base - L.amp, 0, H);
      g.addColorStop(0, L.color);
      g.addColorStop(1, JC.mixHex(L.color, pal.near, 0.55));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = L.rim;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  };

  // ── 塔壁 ──────────────────────────────────────────────────────
  Renderer.prototype.drawTowerWalls = function (ctx, camY, pal) {
    const top = camY - 30;
    const height = H + 80;
    const rowH = 56;
    // 寬螢幕（手機全螢幕）時把左右塔壁往螢幕邊緣延伸，中央遊玩區域維持 960 邏輯寬
    const ext = this.offX || 0;
    const leftX = -ext - 16;
    const rightX = W + ext + 16;

    // 左壁
    let g = ctx.createLinearGradient(leftX, 0, V.wallLeft, 0);
    g.addColorStop(0, JC.mixHex(pal.platformDark, '#05070d', 0.65));
    g.addColorStop(0.6, JC.mixHex(pal.platformDark, pal.platformSide, 0.22));
    g.addColorStop(1, JC.mixHex(pal.platformSide, '#0b0e17', 0.25));
    ctx.fillStyle = g;
    ctx.fillRect(leftX, top, V.wallLeft - leftX, height);

    // 右壁
    g = ctx.createLinearGradient(V.wallRight, 0, rightX, 0);
    g.addColorStop(0, JC.mixHex(pal.platformSide, '#0b0e17', 0.25));
    g.addColorStop(0.4, JC.mixHex(pal.platformDark, pal.platformSide, 0.22));
    g.addColorStop(1, JC.mixHex(pal.platformDark, '#05070d', 0.65));
    ctx.fillStyle = g;
    ctx.fillRect(V.wallRight, top, rightX - V.wallRight, height);

    // 磚縫
    ctx.save();
    ctx.lineWidth = 1.4;
    const rowStart = Math.floor((top - 20) / rowH);
    const rowEnd = Math.ceil((top + height + 20) / rowH);
    for (let r = rowStart; r <= rowEnd; r++) {
      const y = r * rowH + 0.5;
      ctx.strokeStyle = JC.alpha(pal.platformEdge, 0.075);
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(V.wallLeft - 1, y);
      ctx.moveTo(V.wallRight + 1, y);
      ctx.lineTo(rightX, y);
      if (ext > 2) {
        const step = 72;
        const offL = (r % 2 === 0 ? 0.28 : 0.72) * step;
        for (let sx = leftX + offL; sx < V.wallLeft - 6; sx += step) {
          ctx.moveTo(sx, y);
          ctx.lineTo(sx, y + rowH);
        }
        const offR = (r % 2 === 0 ? 0.34 : 0.78) * step;
        for (let sx = V.wallRight + offR; sx < rightX - 4; sx += step) {
          ctx.moveTo(sx, y);
          ctx.lineTo(sx, y + rowH);
        }
      }
      ctx.stroke();

      const seamL = -16 + (0.28 + 0.44 * hash01(r * 1.7 + 0.3)) * 42;
      const seamR = V.wallRight + (0.28 + 0.44 * hash01(r * 2.3 + 5.1)) * 42;
      ctx.beginPath();
      ctx.moveTo(seamL, y);
      ctx.lineTo(seamL, y + rowH);
      ctx.moveTo(seamR, y);
      ctx.lineTo(seamR, y + rowH);
      ctx.stroke();
    }
    // 內側邊緣光
    ctx.strokeStyle = JC.alpha(pal.platformEdge, 0.22);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(V.wallLeft, top);
    ctx.lineTo(V.wallLeft, top + height);
    ctx.moveTo(V.wallRight, top);
    ctx.lineTo(V.wallRight, top + height);
    ctx.stroke();
    ctx.restore();
  };

  // ── 平台 ──────────────────────────────────────────────────────
  Renderer.prototype.drawPlatforms = function (ctx, run, time, camY, pal) {
    for (let i = 0; i < run.platforms.length; i++) {
      const pl = run.platforms[i];
      if (pl.kind === 'ground') continue;
      if (pl.y - camY < -110 || pl.y - camY > H + 90) continue;
      if (pl.broken) continue;
      if (pl.type === 'crumble' && pl.standTimer > 0) {
        const ratio = JC.clamp(pl.standTimer / RUNCFG.crumbleDelay, 0, 1);
        ctx.save();
        ctx.translate(Math.sin(time * 58 + pl.seed) * 2.6 * ratio, 0);
        this.drawFloatingPlatform(ctx, pl, time, pal);
        ctx.restore();
      } else {
        this.drawFloatingPlatform(ctx, pl, time, pal);
      }
      if (pl.thorns) this.drawThorns(ctx, pl, pal);
    }
    // 山腳地面
    this.drawGround(ctx, run.ground, camY, pal);
  };

  Renderer.prototype.drawFloatingPlatform = function (ctx, pl, time, pal) {
    const w = pl.w;
    const centerX = pl.x;
    const x = centerX - w / 2;
    const y = pl.y;
    const isCamp = pl.kind === 'camp';
    const isGoal = pl.kind === 'goal';
    const h = isGoal ? 34 : isCamp ? 30 : 24;
    let alpha = 1;
    if (pl.appear > 0) alpha = 1 - JC.clamp(pl.appear, 0, 1) * 0.8;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 柔和投影
    ctx.fillStyle = 'rgba(4,7,18,0.25)';
    ctx.beginPath();
    ctx.ellipse(centerX, y + h + 7, w * 0.43, 6, 0, 0, TAU);
    ctx.fill();

    let sideCol = pal.platformSide;
    let darkCol = pal.platformDark;
    let topCol = pal.platformTop;
    let edgeCol = pal.platformEdge;

    if (pl.type === 'crumble') {
      sideCol = JC.mixHex(pal.platformSide, '#7a4c3d', 0.52);
      darkCol = JC.mixHex(pal.platformDark, '#3d211c', 0.5);
      topCol = JC.mixHex(pal.platformTop, '#e9b58d', 0.55);
      const ratio = JC.clamp(pl.standTimer / RUNCFG.crumbleDelay, 0, 1);
      if (ratio > 0) topCol = JC.mixHex(topCol, '#ff7a6b', ratio * 0.35);
    } else if (isCamp) {
      sideCol = JC.mixHex(pal.platformSide, '#6b4b3a', 0.42);
      darkCol = JC.mixHex(pal.platformDark, '#2a1b16', 0.4);
      topCol = JC.mixHex(pal.platformTop, '#f1cf9d', 0.5);
      edgeCol = JC.mixHex(pal.accent, '#ffffff', 0.25);
    } else if (isGoal) {
      sideCol = JC.mixHex(pal.platformSide, '#8d6a2f', 0.55);
      darkCol = JC.mixHex(pal.platformDark, '#3c2a12', 0.5);
      topCol = JC.mixHex(pal.platformTop, '#f8d487', 0.65);
      edgeCol = '#fff0bf';
    } else if (pl.type === 'moving') {
      sideCol = JC.mixHex(pal.platformSide, '#2f6b8f', 0.45);
      darkCol = JC.mixHex(pal.platformDark, '#162b45', 0.45);
      topCol = JC.mixHex(pal.platformTop, '#9bd3ee', 0.42);
    }

    // 平台本體
    rr(ctx, x, y, w, h, isCamp || isGoal ? 11 : 8);
    const body = ctx.createLinearGradient(0, y, 0, y + h);
    body.addColorStop(0, sideCol);
    body.addColorStop(1, darkCol);
    ctx.fillStyle = body;
    ctx.fill();

    // 頂面
    ctx.save();
    rr(ctx, x, y, w, h, isCamp || isGoal ? 11 : 8);
    ctx.clip();
    const topG = ctx.createLinearGradient(0, y, 0, y + 10);
    topG.addColorStop(0, edgeCol);
    topG.addColorStop(0.32, topCol);
    topG.addColorStop(1, JC.mixHex(topCol, sideCol, 0.6));
    ctx.fillStyle = topG;
    ctx.fillRect(x, y, w, 9);
    ctx.fillStyle = JC.alpha(edgeCol, 0.28);
    ctx.fillRect(x, y + 9, w, 1.4);
    // 底部暗邊
    ctx.fillStyle = 'rgba(5,7,16,0.30)';
    ctx.fillRect(x, y + h - 4, w, 4);
    ctx.restore();

    // 外框
    rr(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, isCamp || isGoal ? 10 : 7.5);
    ctx.strokeStyle = 'rgba(10,12,24,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (pl.type === 'crumble') {
      // 裂痕
      const cracks = 3;
      ctx.strokeStyle = 'rgba(40,22,22,0.65)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let i = 0; i < cracks; i++) {
        const sx = x + w * (0.2 + 0.28 * i) + (seeded(pl.seed, i) - 0.5) * 14;
        const sy = y + 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (seeded(pl.seed, i + 9) - 0.5) * 14, y + 8 + seeded(pl.seed, i + 3) * 6);
        ctx.lineTo(sx + (seeded(pl.seed, i + 5) - 0.5) * 18, y + 15 + seeded(pl.seed, i + 7) * 7);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    } else if (pl.type === 'moving') {
      // 發光符文
      const cx = x + w / 2;
      const cy = y + h / 2 + 1.5;
      ctx.save();
      ctx.strokeStyle = edgeCol;
      ctx.fillStyle = edgeCol;
      ctx.shadowColor = edgeCol;
      ctx.shadowBlur = 9;
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = alpha * (0.72 + 0.22 * Math.sin(time * 3.4 + pl.seed));
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 6);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 1.8, 0, TAU);
      ctx.fill();
      // 兩側小翼
      ctx.beginPath();
      ctx.moveTo(x + 7, y + h / 2 + 1);
      ctx.lineTo(x + 18, y + h / 2 + 1);
      ctx.moveTo(x + w - 7, y + h / 2 + 1);
      ctx.lineTo(x + w - 18, y + h / 2 + 1);
      ctx.stroke();
      ctx.restore();
    } else if (isCamp) {
      this.drawPlatformTrim(ctx, x, y, w, h, edgeCol, true);
    } else if (isGoal) {
      this.drawPlatformTrim(ctx, x, y, w, h, edgeCol, false);
    } else {
      // 普通平台：青苔與小裝飾
      const mossN = 2 + Math.floor(seeded(pl.seed, 0) * 2.2);
      ctx.fillStyle = pal.moss;
      for (let i = 0; i < mossN; i++) {
        const mx = x + 12 + seeded(pl.seed, i + 1) * (w - 24);
        const mw = 9 + seeded(pl.seed, i + 5) * 13;
        ctx.globalAlpha = alpha * 0.86;
        ctx.beginPath();
        ctx.ellipse(mx, y + 0.6, mw / 2, 3.4 + seeded(pl.seed, i + 8) * 1.8, 0, Math.PI, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      // 小石紋
      ctx.strokeStyle = JC.alpha(pal.platformEdge, 0.16);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 2; i++) {
        const lx = x + 14 + seeded(pl.seed, i + 21) * (w - 28);
        ctx.beginPath();
        ctx.moveTo(lx, y + 13);
        ctx.lineTo(lx + 7 + seeded(pl.seed, i + 23) * 7, y + 13);
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  Renderer.prototype.drawPlatformTrim = function (ctx, x, y, w, h, color, isCamp) {
    ctx.save();
    ctx.strokeStyle = JC.alpha(color, 0.82);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 13, y + 4.5);
    ctx.lineTo(x + w - 13, y + 4.5);
    ctx.stroke();
    ctx.fillStyle = JC.alpha(color, 0.72);
    if (isCamp) {
      // 營火平台：兩端小菱形
      for (let s = 0; s < 2; s++) {
        const cx = s === 0 ? x + 14 : x + w - 14;
        ctx.beginPath();
        ctx.moveTo(cx, y + 11);
        ctx.lineTo(cx + 4, y + 15.5);
        ctx.lineTo(cx, y + 20);
        ctx.lineTo(cx - 4, y + 15.5);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // 王座平台：中央一排金色刻紋
      for (let i = -2; i <= 2; i++) {
        const cx = x + w / 2 + i * 22;
        ctx.beginPath();
        ctx.arc(cx, y + 15, 2.4, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = JC.alpha(color, 0.5);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 58, y + 24);
      ctx.lineTo(x + w / 2 + 58, y + 24);
      ctx.stroke();
    }
    ctx.restore();
  };

  Renderer.prototype.drawThorns = function (ctx, pl, pal) {
    const th = pl.thorns;
    const x1 = th.x1, x2 = th.x2, y = pl.y;
    const n = Math.max(3, Math.floor((x2 - x1) / 9));
    const step = (x2 - x1) / n;
    ctx.save();
    // 藤蔓底
    ctx.strokeStyle = '#3a1527';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y - 1);
    for (let i = 0; i < n; i++) {
      ctx.quadraticCurveTo(x1 + (i + 0.5) * step, y - 5.5, x1 + (i + 1) * step, y - 1);
    }
    ctx.stroke();

    for (let i = 0; i < n; i++) {
      const bx = x1 + i * step + 1.5;
      const bw = step - 3;
      const hgt = 11 + seeded(pl.seed + 17, i) * 6;
      const lean = (seeded(pl.seed + 31, i) - 0.5) * 4;
      const g = ctx.createLinearGradient(0, y, 0, y - hgt);
      g.addColorStop(0, '#43152a');
      g.addColorStop(0.55, '#8d2747');
      g.addColorStop(1, pal.hazard);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + bw / 2 + lean, y - hgt);
      ctx.lineTo(bx + bw, y);
      ctx.closePath();
      ctx.fill();
      // 刺尖亮點
      ctx.fillStyle = '#ffd6dc';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(bx + bw / 2 + lean, y - hgt + 2.4, 1.2, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 底部危險紅光
    ctx.fillStyle = JC.alpha(pal.hazard, 0.2);
    ctx.fillRect(x1, y - 1.5, x2 - x1, 3);
    ctx.restore();
  };

  Renderer.prototype.drawGround = function (ctx, pl, camY, pal) {
    const top = pl.y;
    const w = pl.w;
    const x = pl.x - w / 2;
    const bottom = camY + H + 30;
    const bodyH = Math.max(60, bottom - top);

    const g = ctx.createLinearGradient(0, top, 0, top + 190);
    g.addColorStop(0, pal.platformSide);
    g.addColorStop(0.5, JC.mixHex(pal.platformSide, pal.platformDark, 0.6));
    g.addColorStop(1, pal.platformDark);
    ctx.fillStyle = g;
    ctx.fillRect(x, top, w, bodyH);

    // 地層線與石磚
    ctx.save();
    for (let r = 0; r < 6; r++) {
      const yy = top + 30 + r * 38;
      if (yy > bottom) break;
      ctx.strokeStyle = JC.alpha(pal.platformEdge, 0.07);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
      ctx.stroke();
      const off = (r % 2) * 46;
      for (let bx = x + 34 + off; bx < x + w; bx += 92) {
        ctx.beginPath();
        ctx.moveTo(bx, yy);
        ctx.lineTo(bx, yy + 38);
        ctx.stroke();
      }
    }
    // 頂部草皮
    const topG = ctx.createLinearGradient(0, top, 0, top + 14);
    topG.addColorStop(0, pal.platformEdge);
    topG.addColorStop(0.35, pal.platformTop);
    topG.addColorStop(1, JC.mixHex(pal.platformTop, pal.moss, 0.45));
    ctx.fillStyle = topG;
    ctx.fillRect(x, top, w, 12);
    // 青苔絨毛
    ctx.fillStyle = pal.moss;
    for (let i = 0; i < 26; i++) {
      const mx = x + 16 + seeded(521, i) * (w - 32);
      const mw = 10 + seeded(522, i) * 20;
      ctx.beginPath();
      ctx.ellipse(mx, top + 1, mw / 2, 3 + seeded(523, i) * 3.5, 0, Math.PI, TAU);
      ctx.fill();
    }
    ctx.restore();
  };

  // ── 星塵、營火、王冠 ──────────────────────────────────────────
  Renderer.prototype.drawCoins = function (ctx, run, time, camY) {
    for (let i = 0; i < run.coins.length; i++) {
      const c = run.coins[i];
      if (c.taken) continue;
      const sy = c.y - camY;
      if (sy < -40 || sy > H + 40) continue;
      const bob = Math.sin(time * 2.6 * c.bob + c.phase) * 3.2;
      const cx = c.x;
      const cy = c.y + bob;
      const tw = 0.82 + 0.18 * Math.sin(time * 4 + c.phase);
      ctx.save();
      const aura = ctx.createRadialGradient(cx, cy, 1, cx, cy, 17);
      aura.addColorStop(0, 'rgba(255,229,145,' + (0.42 * tw).toFixed(3) + ')');
      aura.addColorStop(1, 'rgba(255,229,145,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(cx - 18, cy - 18, 36, 36);
      ctx.translate(cx, cy);
      ctx.rotate(Math.sin(time * 1.6 + c.phase) * 0.25);
      ctx.shadowColor = '#ffe089';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffe27a';
      starPath(ctx, 0, 0, 4, 9.2, 3.6, 0);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff7d9';
      starPath(ctx, 0, 0, 4, 4.8, 1.9, 0);
      ctx.fill();
      ctx.restore();
    }
  };

  // 瓶身破裂時噴出的能力膠囊與空瓶（可撿回）
  Renderer.prototype.drawEjecta = function (ctx, run, time, camY, pal) {
    const list = run.ejecta;
    if (!list || !list.length) return;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const sy = e.y - camY;
      if (sy < -80 || sy > H + 80) continue;
      const bob = e.landed ? Math.sin(time * 3.1 + e.phase) * 3 : 0;
      const cy = e.y - 18 + bob;
      const isBottle = e.type === 'bottle';
      const info = isBottle ? null : JC.BOONS[e.boonId];
      const col = isBottle ? '#9fe9ff' : (info && info.rarity === 'rare' ? '#ffd37a' : '#8fe3c0');
      const pulse = 0.72 + 0.28 * Math.sin(time * 4 + e.phase);

      ctx.save();
      // 光暈
      const aura = ctx.createRadialGradient(e.x, cy, 2, e.x, cy, isBottle ? 38 : 28);
      aura.addColorStop(0, JC.alpha(col, (isBottle ? 0.5 : 0.4) * pulse));
      aura.addColorStop(1, JC.alpha(col, 0));
      ctx.fillStyle = aura;
      ctx.fillRect(e.x - 42, cy - 42, 84, 84);

      ctx.translate(e.x, cy);
      ctx.rotate(e.landed ? Math.sin(time * 2.2 + e.phase) * 0.10 : (e.rot || 0));
      if (isBottle) {
        // 空瓶
        ctx.shadowColor = '#9fe9ff';
        ctx.shadowBlur = 12;
        ctx.fillStyle = 'rgba(160,230,250,0.5)';
        ctx.strokeStyle = '#e9fbff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-9, -15, 18, 27, 5); else ctx.rect(-9, -15, 18, 27);
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(160,230,250,0.62)';
        ctx.fillRect(-4.5, -23, 9, 9);
        ctx.strokeRect(-4.5, -23, 9, 9);
        ctx.fillStyle = '#f2645a';
        rr(ctx, -6, -28, 12, 5, 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-4.5, -10); ctx.lineTo(-4.5, 5);
        ctx.stroke();
        // 星芒
        ctx.fillStyle = '#ffffff';
        starPath(ctx, 14, -17, 4, 4.5 + Math.sin(time * 6 + i) * 1.2, 1.5, time * 1.3);
        ctx.fill();
      } else {
        // 能力膠囊
        ctx.shadowColor = col;
        ctx.shadowBlur = 11;
        const g = ctx.createLinearGradient(0, -15, 0, 15);
        g.addColorStop(0, JC.alpha(col, 0.96));
        g.addColorStop(1, JC.alpha(JC.mixHex(col, '#1c1d3a', 0.55), 0.97));
        ctx.fillStyle = g;
        rr(ctx, -15, -15, 30, 30, 10);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#fff7e3';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = JC.alpha('#ffffff', 0.4);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-10, -9); ctx.lineTo(4, -9); ctx.stroke();
        ctx.font = '16px "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1a1426';
        ctx.fillText(info ? info.icon : '★', 0, 1.5);
      }
      ctx.restore();

      // 標籤
      if (isBottle) {
        ctx.save();
        ctx.font = '800 10.5px "Microsoft JhengHei", "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(12,10,24,0.78)';
        ctx.strokeText('空瓶・撿回重組', e.x, cy - 35);
        ctx.fillStyle = '#d8f6ff';
        ctx.fillText('空瓶・撿回重組', e.x, cy - 35);
        ctx.restore();
      }
    }
  };

  Renderer.prototype.drawCampfires = function (ctx, run, time, camY, pal) {
    for (let i = 0; i < run.camps.length; i++) {
      const c = run.camps[i];
      if (c.y - camY < -110 || c.y - camY > H + 90) continue;
      this.drawCampfire(ctx, c.x, c.y, time, pal, c.seed, c.activated, false);
    }
    // 山腳的起始營火（在起點左側，避免與角色重疊）
    this.drawCampfire(ctx, 310, run.ground.y, time, pal, 777, true, true);
  };

  Renderer.prototype.drawCampfire = function (ctx, x, y, time, pal, seed, activated, isBase) {
    const fl = 1 + Math.sin(time * 8.5 + seed) * 0.06 + Math.sin(time * 15.3 + seed * 0.7) * 0.035;
    const scale = isBase ? 1.08 : 1;
    ctx.save();
    ctx.translate(x, y);

    // 暖光
    const glow = ctx.createRadialGradient(0, -24 * scale, 4, 0, -24 * scale, 104);
    glow.addColorStop(0, JC.alpha(pal.glow, activated ? 0.42 : 0.26));
    glow.addColorStop(0.45, JC.alpha(pal.glow, activated ? 0.16 : 0.08));
    glow.addColorStop(1, JC.alpha(pal.glow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-108, -130 * scale, 216, 180);

    ctx.scale(scale, scale);

    // 底石
    ctx.fillStyle = 'rgba(20,16,28,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, -1, 27, 6, 0, 0, TAU);
    ctx.fill();

    // 木柴
    ctx.save();
    ctx.translate(0, -6);
    ctx.rotate(-0.34);
    rr(ctx, -21, -4, 42, 8, 4);
    ctx.fillStyle = '#5b3a2a';
    ctx.fill();
    ctx.strokeStyle = '#2e1c18';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.rotate(0.68);
    rr(ctx, -21, -4, 42, 8, 4);
    ctx.fillStyle = '#6c4631';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 火焰
    ctx.save();
    ctx.translate(0, -10);
    ctx.scale(1, fl);
    ctx.fillStyle = '#ff8136';
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.quadraticCurveTo(-21, -19, -8, -27);
    ctx.quadraticCurveTo(-9, -40, 1, -51);
    ctx.quadraticCurveTo(5, -36, 10, -31);
    ctx.quadraticCurveTo(20, -18, 13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffbd4a';
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.quadraticCurveTo(-13, -14, -4, -21);
    ctx.quadraticCurveTo(-2, -32, 2, -38);
    ctx.quadraticCurveTo(5, -25, 8, -20);
    ctx.quadraticCurveTo(12, -11, 8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff2c0';
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(-6, -9, 0, -14);
    ctx.quadraticCurveTo(2, -20, 3, -25);
    ctx.quadraticCurveTo(7, -12, 5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 火星
    for (let i = 0; i < 5; i++) {
      const t = (time * (0.34 + i * 0.035) + seeded(seed, i)) % 1;
      const ex = Math.sin((seed + i * 3.1) + time * 2.2 + i) * (8 + i * 2) + Math.sin(t * 9 + i) * 5;
      const ey = -34 - t * (42 + i * 6);
      ctx.globalAlpha = (1 - t) * (activated ? 0.85 : 0.5);
      ctx.fillStyle = i % 2 === 0 ? '#ffd27a' : '#ff985e';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.3 + (i % 3) * 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 已休息：金色光環
    if (activated && !isBase) {
      ctx.strokeStyle = JC.alpha(pal.accent, 0.45 + 0.2 * Math.sin(time * 3 + seed));
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -2, 34, 8, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  };

  Renderer.prototype.drawGoal = function (ctx, run, time, camY, pal) {
    const goal = run.goal;
    if (!goal) return;
    if (goal.y - camY < -190 || goal.y - camY > H + 110) return;
    const cx = goal.x;
    const topY = goal.y - 94 + Math.sin(time * 2.1) * 5.5;

    ctx.save();
    // 光柱
    const beam = ctx.createLinearGradient(0, topY - 220, 0, topY + 40);
    beam.addColorStop(0, JC.alpha(pal.glow, 0));
    beam.addColorStop(0.65, JC.alpha(pal.glow, 0.09));
    beam.addColorStop(1, JC.alpha(pal.glow, 0.2));
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx - 38, topY + 26);
    ctx.lineTo(cx - 108, topY - 228);
    ctx.lineTo(cx + 108, topY - 228);
    ctx.lineTo(cx + 38, topY + 26);
    ctx.closePath();
    ctx.fill();

    // 光暈
    const halo = ctx.createRadialGradient(cx, topY, 4, cx, topY, 112);
    halo.addColorStop(0, 'rgba(255,238,170,0.46)');
    halo.addColorStop(0.45, 'rgba(255,215,120,0.15)');
    halo.addColorStop(1, 'rgba(255,215,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - 118, topY - 118, 236, 236);

    // 王冠
    ctx.save();
    ctx.translate(cx, topY);
    ctx.rotate(Math.sin(time * 0.9) * 0.055);
    ctx.shadowColor = 'rgba(255,218,110,0.8)';
    ctx.shadowBlur = 18;
    const gold = ctx.createLinearGradient(-30, -28, 30, 24);
    gold.addColorStop(0, '#fff0a8');
    gold.addColorStop(0.45, '#ffd257');
    gold.addColorStop(1, '#e8982e');
    ctx.fillStyle = gold;
    ctx.strokeStyle = '#7d4c17';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-27, 12);
    ctx.lineTo(-32, -16);
    ctx.lineTo(-15, -2);
    ctx.lineTo(-11, -28);
    ctx.lineTo(0, -10);
    ctx.lineTo(11, -28);
    ctx.lineTo(15, -2);
    ctx.lineTo(32, -16);
    ctx.lineTo(27, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    rr(ctx, -29, 10, 58, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    // 寶石
    const gems = [
      { x: -31.5, y: -17, r: 4.2, c: '#8ee7ff' },
      { x: -11, y: -28.5, r: 3.6, c: '#ff9aac' },
      { x: 11, y: -28.5, r: 3.6, c: '#b8f0d0' },
      { x: 31.5, y: -17, r: 4.2, c: '#8ee7ff' },
      { x: 0, y: 15.5, r: 4.6, c: '#ff6f86' }
    ];
    for (let i = 0; i < gems.length; i++) {
      const gm = gems[i];
      ctx.fillStyle = gm.c;
      ctx.beginPath();
      ctx.arc(gm.x, gm.y, gm.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,28,25,0.55)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(gm.x - gm.r * 0.3, gm.y - gm.r * 0.35, gm.r * 0.28, 0, TAU);
      ctx.fill();
    }
    // 高光
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-26, -7);
    ctx.stroke();
    ctx.restore();

    // 環繞星芒
    for (let i = 0; i < 6; i++) {
      const a = time * (0.7 + i * 0.06) + i * 1.047;
      const rx = 66 + Math.sin(time * 1.3 + i) * 8;
      const ry = 26 + Math.cos(time * 1.1 + i * 2) * 5;
      const sx = cx + Math.cos(a) * rx;
      const sy = topY + 2 + Math.sin(a) * ry;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 2.4 + i * 1.7));
      ctx.globalAlpha = tw;
      ctx.fillStyle = i % 2 === 0 ? '#fff4c4' : pal.accent;
      starPath(ctx, sx, sy, 4, 5.5, 1.8, a);
      ctx.fill();
    }
    ctx.restore();
  };

  // ── 跳躍軌跡預覽（鷹眼）───────────────────────────────────────
  Renderer.prototype.drawTrajectory = function (ctx, game, run, pal) {
    const p = run.player;
    const mods = JC.getMods(run, p.mode === 'onfoot');
    const dir = game.currentDir();
    const low = p.mode === 'bottle' && dir !== 0 && game.isDownHeld();
    const angleT = dir !== 0 ? JC.clamp(p.angleProgress || 0, 0, 1) : 0;
    let vFactor = 1, hFactor = 1;
    if (dir !== 0) {
      if (low) {
        vFactor = PHY.lowAngleVerticalFactor;
        hFactor = PHY.lowAngleHorizontalFactor;
      } else {
        vFactor = JC.lerp(PHY.steepVerticalFactor, PHY.shallowVerticalFactor, angleT);
        hFactor = JC.lerp(PHY.steepHorizontalFactor, PHY.shallowHorizontalFactor, angleT);
      }
    }
    let v0 = (PHY.minJumpSpeed + (mods.maxJump - PHY.minJumpSpeed) * p.charge) * vFactor;
    let hv = (mods.hMin + (mods.hMax - mods.hMin) * p.charge) * hFactor;
    const dt = 0.045;
    let x = p.x, y = p.y, vx = dir * hv, vy = -v0;
    const maxSpd = mods.hMax * Math.max(PHY.airMaxFactor, dir !== 0 ? hFactor : 1);
    const minX = V.wallLeft + PHY.wallTouchHalfWidth;
    const maxX = V.wallRight - PHY.wallTouchHalfWidth;
    const dots = [];

    for (let i = 0; i < 22; i++) {
      if (dir !== 0) {
        vx += dir * mods.airAccel * dt;
        vx = JC.clamp(vx, -maxSpd, maxSpd);
      }
      vy = Math.min(PHY.maxFallSpeed, vy + PHY.gravity * dt);
      const prevFeet = y;
      x += vx * dt;
      y += vy * dt;
      let hitWall = false;
      if (x < minX) { x = minX; hitWall = true; }
      if (x > maxX) { x = maxX; hitWall = true; }
      let landed = false;
      if (vy >= 0) {
        for (let k = 0; k < run.platforms.length; k++) {
          const pl = run.platforms[k];
          if (pl.broken) continue;
          if (prevFeet <= pl.y + 0.01 && y >= pl.y &&
              x + PHY.footHalfWidth > pl.x - pl.w / 2 + 2 && x - PHY.footHalfWidth < pl.x + pl.w / 2 - 2) {
            landed = true;
            y = pl.y;
            break;
          }
        }
      }
      dots.push({ x: x, y: y, landed: landed });
      if (hitWall || landed) break;
    }

    ctx.save();
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const t = i / Math.max(1, dots.length - 1);
      const alpha = 0.82 * (1 - t * 0.68);
      const r = 3.1 - t * 1.25;
      ctx.fillStyle = low ? JC.alpha('#9fe9ff', alpha) : JC.alpha(pal.accent, alpha);
      ctx.beginPath();
      ctx.arc(d.x, d.y, r, 0, TAU);
      ctx.fill();
      if (d.landed) {
        ctx.strokeStyle = JC.alpha('#ffffff', 0.8);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y - 1, 11, 3.2, 0, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  // ── 角色 ──────────────────────────────────────────────────────
  // ── 角色：寶特瓶火箭（預設）／第一版兜帽人物（徒步模式）──────────
  // 徒步模式使用的第一版人物本體；呼叫端已 translate 至腳底並套用面向與擠壓。
  Renderer.prototype.drawPilotBody = function (ctx, p, run, time) {
    const OUT = '#2b2133';
    const HOOD = '#f2645a';
    const HOOD_DARK = '#d84e4b';
    const CREAM = '#ffe7c2';
    const FACE = '#ffe9cf';
    const SCARF = '#2fc4ae';

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 圍巾尾（在身後飄動）
    const wave = Math.sin(time * 7.5 + (run.clock || 0) * 2) * 2.2 + JC.clamp(p.vx / 90, -8, 8);
    ctx.fillStyle = SCARF;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, -25);
    ctx.quadraticCurveTo(-15, -27 + wave * 0.5, -25, -21 - wave);
    ctx.quadraticCurveTo(-30, -18 - wave, -29, -14 - wave * 0.6);
    ctx.quadraticCurveTo(-21, -15 - wave * 0.3, -16, -17 + wave * 0.3);
    ctx.quadraticCurveTo(-9, -18, -4, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 兜帽尖角
    ctx.fillStyle = HOOD_DARK;
    ctx.beginPath();
    ctx.moveTo(-7, -43);
    ctx.quadraticCurveTo(-16, -52, -22, -43);
    ctx.quadraticCurveTo(-15, -43, -11, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 靴子
    ctx.fillStyle = '#77543f';
    rr(ctx, -11.5, -7.5, 10.5, 7.5, 3.2);
    ctx.fill();
    ctx.stroke();
    rr(ctx, 1, -7.5, 10.5, 7.5, 3.2);
    ctx.fill();
    ctx.stroke();

    // 身體（斗篷內襯）
    ctx.fillStyle = CREAM;
    rr(ctx, -11, -27, 22, 21, 9);
    ctx.fill();
    ctx.stroke();

    // 小手臂
    ctx.fillStyle = HOOD;
    ctx.beginPath();
    ctx.arc(-10.5, -16, 4.6, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(10.5, -16, 4.6, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 兜帽
    ctx.fillStyle = HOOD;
    ctx.beginPath();
    ctx.arc(0, -33.5, 13.6, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 兜帽高光
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -33.5, 9.6, -2.42, -1.62);
    ctx.stroke();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;

    // 臉
    ctx.fillStyle = FACE;
    ctx.beginPath();
    ctx.ellipse(4, -31, 8.5, 8.1, 0, 0, TAU);
    ctx.fill();

    // 腮紅
    ctx.fillStyle = 'rgba(255,138,138,0.55)';
    ctx.beginPath();
    ctx.ellipse(9.2, -27.6, 1.9, 1.3, 0, 0, TAU);
    ctx.fill();

    // 眼睛
    const blinking = ((time + p.blinkOffset) % 3.7) < 0.12;
    ctx.fillStyle = OUT;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.6;
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(0.8, -32.2);
      ctx.lineTo(3.6, -32.2);
      ctx.moveTo(6.6, -32.2);
      ctx.lineTo(9.4, -32.2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(2.3, -32.2, 1.65, 2.85, 0, 0, TAU);
      ctx.ellipse(7.8, -32.2, 1.65, 2.85, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(2.9, -33.2, 0.62, 0, TAU);
      ctx.arc(8.4, -33.2, 0.62, 0, TAU);
      ctx.fill();
      ctx.fillStyle = OUT;
    }

    // 嘴巴
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(43,33,51,0.6)';
    ctx.beginPath();
    ctx.arc(5.0, -28.5, 2.1, 0.2 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();

    // 圍巾本體
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;
    ctx.fillStyle = SCARF;
    rr(ctx, -10.5, -24.5, 21, 6.2, 3.1);
    ctx.fill();
    ctx.stroke();
  };

  Renderer.prototype.drawPlayer = function (ctx, run, time, pal, game) {
    const p = run.player;
    const onFoot = p.mode === 'onfoot';
    const front = !p.grounded && p.vy > 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    // 影子
    if (p.grounded) {
      ctx.fillStyle = 'rgba(4,7,18,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, onFoot ? 2.5 : 2.0, onFoot ? 16 : 19, onFoot ? 4.2 : 4.6, 0, 0, TAU);
      ctx.fill();
    }

    // 蓄力光環
    if (p.charging) {
      const c = p.charge;
      const rad = 30 + c * 14;
      const aura = ctx.createRadialGradient(0, -4, 2, 0, -4, rad);
      aura.addColorStop(0, JC.alpha(p.lowAim ? '#9fe9ff' : pal.accent, 0.30 + 0.22 * c));
      aura.addColorStop(1, JC.alpha(p.lowAim ? '#9fe9ff' : pal.accent, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.ellipse(0, -4, rad, rad * 0.45, 0, 0, TAU);
      ctx.fill();
    }

    // 高速下墜／俯衝時的速度線（依摔落高度增加）
    if (!p.grounded) {
      const fallH = p.airPeakY == null ? 0 : Math.max(0, p.y - p.airPeakY);
      if ((fallH > 110 && p.vy > 640) || p.diving) {
        const inten = JC.clamp((fallH - 70) / 760, 0.14, 1) * JC.clamp(p.vy / 1400, 0.25, 1);
        const n = 5 + Math.round(inten * 8) + (p.diving ? 3 : 0);
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * (onFoot ? 6.4 : 8.2) + Math.sin(i * 7.3 + (p.blinkOffset || 0)) * 4;
          const top = -64 - ((i * 37) % 62);
          const len = 22 + inten * 48 + (i % 3) * 10;
          ctx.strokeStyle = (p.diving ? 'rgba(160,232,255,' : 'rgba(255,230,190,') + (0.14 + 0.24 * inten).toFixed(3) + ')';
          ctx.lineWidth = 1.4 + (i % 3) * 0.5;
          ctx.beginPath();
          ctx.moveTo(off, top);
          ctx.lineTo(off, top + len);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    const flicker = p.invuln > 0 ? 0.66 + 0.34 * Math.sin(time * 34) : 1;
    ctx.globalAlpha *= flicker;

    let sy = 1, sx = 1;
    if (p.charging) {
      const c = p.charge;
      if (onFoot) { sy = 1 - 0.24 * c; sx = 1 + 0.11 * c; }
      else { sy = 1 - 0.09 * c; sx = 1 + 0.045 * c; }
    } else if (!p.grounded) {
      const st = JC.clamp(Math.abs(p.vy) / 1400, 0, 1);
      if (onFoot) { sy = 1 + 0.11 * st; sx = 1 - 0.05 * st; }
      else { sy = 1 + 0.05 * st; sx = 1 - 0.025 * st; }
    }
    sy -= (onFoot ? 0.22 : 0.10) * p.squash;
    sx += (onFoot ? 0.11 : 0.05) * p.squash;

    const tremble = (p.charging && p.charge >= 0.995) ? Math.sin(time * 78) * 0.9 : 0;
    ctx.translate(tremble, 0);
    ctx.scale(p.facing * sx, sy);

    if (onFoot) {
      this.drawPilotBody(ctx, p, run, time);
    } else {
      let tilt = 0;
      if (p.charging) {
        const aimingDir = game && game.currentDir && game.currentDir() !== 0;
        tilt = p.lowAim ? 0.30 : (aimingDir ? 0.04 + 0.22 * JC.clamp(p.angleProgress || 0, 0, 1) : 0.02);
      } else if (!p.grounded) {
        tilt = p.facing * JC.clamp(p.vx / 2400, -0.22, 0.22);
        if (p.lowLaunch) tilt += 0.24;
        else tilt += (p.launchAngleT || 0) * 0.06;
      }
      ctx.rotate(tilt);
      const look = JC.resolveLook(p.bottleLook);
      let thrust;
      if (p.charging) thrust = 0.12 + 0.60 * p.charge + (p.lowAim ? 0.16 : 0);
      else if (!p.grounded) thrust = p.vy < 0 ? 0.58 : (p.diving ? 0.56 : 0.16);
      else thrust = 0.07 + 0.03 * Math.sin(time * 5 + (p.blinkOffset || 0));
      const ratio = run.maxIntegrity > 0 ? (run.bottle.integrity / run.maxIntegrity) : 1;
      JC.BottleArt.draw(ctx, look, {
        time: time,
        thrust: thrust,
        charge: p.charging ? p.charge : 0,
        integrityRatio: ratio,
        blinkOffset: p.blinkOffset || 0,
        phase: (run.clock || 0) * 1.8,
        vx: p.vx,
        diving: p.diving,
        forceFlame: p.charging
      });
    }

    ctx.restore();

    // 無敵金環
    if (p.invuln > 1.0) {
      ctx.save();
      ctx.strokeStyle = JC.alpha(pal.accent, 0.45 + 0.25 * Math.sin(time * 9));
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - (onFoot ? 24 : 34), onFoot ? 29 + Math.sin(time * 6) * 2 : 34 + Math.sin(time * 6) * 2,
        onFoot ? 31 : 38, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  };

  Renderer.prototype.drawParticles = function (ctx, run, camY) {
    const parts = run.particles;
    if (!parts || !parts.length) return;
    ctx.save();
    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      if (pt.life <= 0) continue;
      const sy = pt.y - camY;
      if (sy < -80 || sy > H + 80) continue;
      const k = JC.clamp(pt.life / pt.maxLife, 0, 1);
      const a = (pt.alpha === undefined ? 1 : pt.alpha) * k;
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      if (pt.type === 'text') {
        ctx.font = '800 ' + pt.size + 'px "Microsoft JhengHei", "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(20,16,32,0.75)';
        ctx.strokeText(pt.text, pt.x, sy);
        ctx.fillStyle = pt.color;
        ctx.fillText(pt.text, pt.x, sy);
      } else if (pt.type === 'ring') {
        const prog = 1 - k;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(0.8, 3 * k);
        ctx.beginPath();
        ctx.arc(pt.x, sy, pt.size + prog * pt.grow, 0, TAU);
        ctx.stroke();
      } else if (pt.type === 'star') {
        ctx.fillStyle = pt.color;
        starPath(ctx, pt.x, sy, 4, pt.size * (0.55 + 0.45 * k), pt.size * 0.36 * (0.55 + 0.45 * k), (1 - k) * 2 + (pt.rot || 0));
        ctx.fill();
      } else if (pt.type === 'spark') {
        const sp = Math.hypot(pt.vx, pt.vy) || 1;
        const len = Math.min(14, pt.size * 2.4 + sp * 0.012);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1, pt.size * 0.55);
        ctx.beginPath();
        ctx.moveTo(pt.x, sy);
        ctx.lineTo(pt.x - pt.vx / sp * len, sy - pt.vy / sp * len);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, sy, Math.max(0.4, pt.size * (0.35 + 0.65 * k)), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  // ── 螢幕空間氛圍粒子 ──────────────────────────────────────────
  // ── 螢幕空間氛圍粒子（依七幕切換天氣：落葉、雪、火星、雨、極光冰晶、金塵）──
  Renderer.prototype.drawAmbient = function (ctx, time, p, pal) {
    const w = this.weights || this.weightsFor(p);
    const vw = this.viewW;
    const xs = vw / W;
    ctx.save();

    // 共通飄浮光點
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const x = wrap(m.x * xs + time * m.vx + Math.sin(time * 0.5 + m.phase) * m.amp, -20, vw + 20);
      const y = wrap(m.y - p * 240 - time * m.vy * (0.35 + i * 0.012) + Math.sin(time * 0.7 + m.phase * 1.7) * m.ampY, -20, H + 20);
      const a = 0.15 + 0.24 * (0.5 + 0.5 * Math.sin(time * m.tw + m.phase));
      ctx.globalAlpha = a;
      ctx.fillStyle = pal.ambient;
      if (m.star) {
        starPath(ctx, x, y, 4, m.size * 1.7, m.size * 0.55, time * 0.3 + m.phase);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, m.size, 0, TAU);
        ctx.fill();
      }
    }

    // 苔庭／暮色：飄落的葉片與花瓣
    const leafW = (w[0] || 0) + (w[1] || 0);
    if (leafW > 0.03) {
      for (let i = 0; i < this.leaves.length; i++) {
        const l = this.leaves[i];
        const x = wrap(l.x * xs + time * l.vx + Math.sin(time * 0.7 + l.phase) * 24, -24, vw + 24);
        const y = wrap(l.y + time * l.vy, -24, H + 24);
        const rot = time * l.spin + l.phase;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.globalAlpha = 0.5 * leafW * (0.65 + 0.35 * Math.sin(time * 1.3 + l.phase));
        ctx.fillStyle = l.warm ? '#ffb88a' : (w[0] > w[1] ? '#d7e6a8' : '#ffc7a0');
        ctx.beginPath();
        ctx.ellipse(0, 0, l.size * 1.45, l.size * 0.62, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    // 雪夜／極光／雷雲：雪與冰晶
    const snowW = (w[2] || 0) + (w[5] || 0) * 0.4 + (w[4] || 0) * 0.08;
    if (snowW > 0.015) {
      ctx.fillStyle = w[5] > w[2] ? '#c9fff2' : '#f2f8ff';
      for (let i = 0; i < this.snow.length; i++) {
        const s = this.snow[i];
        const y = wrap(s.y + time * s.speed, -15, H + 15);
        const x = wrap(s.x * xs + Math.sin(time * 0.55 + s.phase) * s.drift, -15, vw + 15);
        ctx.globalAlpha = Math.min(1, snowW * 0.62 * s.alpha);
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, TAU);
        ctx.fill();
      }
    }

    // 熔岩熔爐：向上飄升的火星與餘燼
    const emberW = w[3] || 0;
    if (emberW > 0.03) {
      ctx.lineCap = 'round';
      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        const x = wrap(e.x * xs + Math.sin(time * 0.9 + e.phase) * e.amp, -20, vw + 20);
        const y = wrap(e.y - time * e.speed, -20, H + 20);
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * e.tw + e.phase));
        const a = 0.72 * emberW * tw;
        ctx.globalAlpha = a;
        ctx.fillStyle = e.hot ? '#ffb347' : '#ff7a45';
        const r = e.size * (0.7 + 0.3 * tw);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,140,70,' + (a * 0.5).toFixed(3) + ')';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y + r);
        ctx.lineTo(x - e.drift * 0.05, y + r + 5 + e.size * 2);
        ctx.stroke();
      }
    }

    // 雷雲渦流：斜雨
    const rainW = w[4] || 0;
    if (rainW > 0.03) {
      ctx.lineCap = 'round';
      for (let i = 0; i < this.rain.length; i++) {
        const r = this.rain[i];
        const x = wrap(r.x * xs - time * 130, -50, vw + 70);
        const y = wrap(r.y + time * r.speed, -40, H + 40);
        ctx.globalAlpha = 0.34 * rainW * r.alpha;
        ctx.strokeStyle = '#bcd2ff';
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4.5, y + r.len);
        ctx.stroke();
      }
    }

    // 晨曦王座：金色星塵緩緩飄落
    const goldW = w[6] || 0;
    if (goldW > 0.03) {
      for (let i = 0; i < this.leaves.length; i += 1) {
        const l = this.leaves[i];
        const x = wrap(l.x * xs * 1.03 + Math.sin(time * 0.45 + l.phase) * 30 + time * 6, -20, vw + 20);
        const y = wrap(l.y * 0.9 + time * l.vy * 0.55, -20, H + 20);
        ctx.globalAlpha = 0.42 * goldW * (0.55 + 0.45 * Math.sin(time * 1.5 + l.phase));
        ctx.fillStyle = '#ffe793';
        starPath(ctx, x, y, 4, l.size * 1.5, l.size * 0.48, time * 0.4 + l.phase);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  Renderer.prototype.drawVignette = function (ctx, game, time, run) {
    const vw = this.viewW;
    const cx = vw / 2;
    const cy = H / 2;
    const outer = Math.max(640, Math.hypot(vw / 2, H / 2) * 1.04);
    const g = ctx.createRadialGradient(cx, cy - 10, 190, cx, cy, outer);
    g.addColorStop(0, 'rgba(5,7,18,0)');
    g.addColorStop(0.7, 'rgba(5,7,18,0.16)');
    g.addColorStop(1, 'rgba(4,5,15,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, H);

    // 低生命警示
    if (run.hp === 1 && game.state === 'playing') {
      const a = 0.11 + 0.07 * Math.sin(time * 4.2);
      const low = ctx.createRadialGradient(cx, cy, 230, cx, cy, outer);
      low.addColorStop(0, 'rgba(180,20,50,0)');
      low.addColorStop(1, 'rgba(180,20,50,' + a.toFixed(3) + ')');
      ctx.fillStyle = low;
      ctx.fillRect(0, 0, vw, H);
    }

    // 受傷紅光
    if (game.hurtFlash > 0.01) {
      ctx.fillStyle = 'rgba(206,36,66,' + (Math.min(1, game.hurtFlash) * 0.26).toFixed(3) + ')';
      ctx.fillRect(0, 0, vw, H);
    }

    // 瓶身耐久偏低：邊緣泛紅提醒
    if (run.player.mode === 'bottle' && run.maxIntegrity > 0 && game.state === 'playing') {
      const ratio = run.bottle.integrity / run.maxIntegrity;
      if (ratio < 0.35) {
        const a = (0.35 - ratio) / 0.35 * (0.13 + 0.06 * Math.sin(time * 5.2));
        const warn = ctx.createRadialGradient(cx, cy, 215, cx, cy, outer);
        warn.addColorStop(0, 'rgba(255,120,60,0)');
        warn.addColorStop(1, 'rgba(255,110,70,' + Math.max(0, a).toFixed(3) + ')');
        ctx.fillStyle = warn;
        ctx.fillRect(0, 0, vw, H);
      }
    }

    // 重摔落地的塵土閃光（越高的摔落分級越明顯）
    if (game.landFlash > 0.01) {
      const a = Math.min(1, game.landFlash);
      ctx.fillStyle = 'rgba(255,235,205,' + (a * 0.10).toFixed(3) + ')';
      ctx.fillRect(0, 0, vw, H);
      const dust = ctx.createLinearGradient(0, H - 170, 0, H);
      dust.addColorStop(0, 'rgba(255,225,190,0)');
      dust.addColorStop(1, 'rgba(255,220,185,' + (a * 0.30).toFixed(3) + ')');
      ctx.fillStyle = dust;
      ctx.fillRect(0, H - 170, vw, 170);
    }
  };

  // ── 蓄力條（螢幕空間，跟隨角色）───────────────────────────────
  Renderer.prototype.drawChargeGauge = function (ctx, game, run, time, pal, cam, shX, shY) {
    const p = run.player;
    if (!p.charging) return;
    const c = JC.clamp(p.charge, 0, 1);
    const w = 68, h = 10;
    const lowAim = !!p.lowAim;
    let gx = this.offX + p.x + shX;
    let gy = p.y - cam.y + shY - (p.mode === 'onfoot' ? 72 : 98);
    gx = JC.clamp(gx, 48, this.viewW - 48);
    gy = JC.clamp(gy, 92, H - 70);
    const x = gx - w / 2;
    const y = gy;

    ctx.save();
    // 底框
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    rr(ctx, x - 2, y - 2, w + 4, h + 4, 7);
    ctx.fillStyle = 'rgba(14,15,28,0.82)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = lowAim ? 'rgba(159,233,255,0.85)' : JC.alpha(pal.platformEdge, 0.55);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const innerW = w - 4;
    const fillW = innerW * c;
    if (fillW > 0.5) {
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      if (lowAim) {
        grad.addColorStop(0, '#b5f4ff');
        grad.addColorStop(0.55, '#58bcff');
        grad.addColorStop(1, '#7a6dff');
      } else {
        grad.addColorStop(0, '#7fe2a4');
        grad.addColorStop(0.55, '#ffe27a');
        grad.addColorStop(1, '#ff7c5e');
      }
      ctx.save();
      rr(ctx, x, y, w, h, 5);
      ctx.clip();
      if (c >= 0.995) {
        ctx.shadowColor = '#fff0b0';
        ctx.shadowBlur = 14 + 5 * Math.sin(time * 18);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x + 2, y + 2, fillW, h - 4);
      // 頂部反光
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x + 2, y + 2, fillW, 2.2);
      ctx.restore();
    }

    // 滿蓄力標記
    if (c >= 0.995) {
      ctx.fillStyle = '#fff6d5';
      starPath(ctx, x + w + 10, y + h / 2, 4, 6.5 + Math.sin(time * 16) * 1.2, 2.4, time * 1.5);
      ctx.fill();
    }
    ctx.restore();
  };

  JC.Renderer = Renderer;
  JC.rr = rr;
  JC.starPath = starPath;
})();

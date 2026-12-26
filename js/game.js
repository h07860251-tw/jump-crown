/*
 * 遊戲主控：狀態機、輸入、物理、戰鬥（荊棘）、營火抽選、HUD 與存檔
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const C = JC.CONFIG;
  const P = C.physics;
  const R = C.run;
  const T = C.tower;
  const V = C.view;
  const PALETTES = JC.PALETTES;
  const SAVE_KEY = 'jumpCrownSaveV1';
  const JUMP_CODES = ['Space', 'KeyW', 'ArrowUp'];
  const LEFT_CODES = ['KeyA', 'ArrowLeft'];
  const RIGHT_CODES = ['KeyD', 'ArrowRight'];
  const DOWN_CODES = ['KeyS', 'ArrowDown'];
  const TITLE_SEED = 0x51A7C0DE;
  const TAU = Math.PI * 2;

  function clamp(v, lo, hi) { return JC.clamp(v, lo, hi); }
  function rnd(a, b) { return a + (b - a) * Math.random(); }

  function defaultSave() {
    return { runs: 0, wins: 0, bestHeight: 0, bestTime: null, totalDust: 0, muted: false };
  }

  function Game(canvas, workshop) {
    this.canvas = canvas;
    this.workshop = workshop || null;
    this.renderer = new JC.Renderer(canvas);
    this.audio = new JC.Sound();

    this.state = 'title';
    this.run = null;
    this.acc = 0;
    this.lastTs = performance.now();
    this.visualTime = 0;
    this.hurtFlash = 0;
    this.landFlash = 0;
    this.cam = { y: 0, shake: 0 };
    this.input = {
      leftCodes: new Set(), rightCodes: new Set(), jumpCodes: new Set(), downCodes: new Set(),
      jumpHeld: false
    };
    this.jumpEvents = [];
    this.pointerMap = new Map();
    this.stickPointer = null;   // 虛擬搖桿目前按住的 pointerId
    this.stickDir = 0;          // 搖桿方向 -1/0/1
    this.codexOpen = false;
    this.helpOpen = false;
    this.toastTimer = null;
    this.hudCache = {};
    this.touchMode = false;

    this.save = this.loadSave();
    this.dom = this.cacheDom();
    this.audio.setMuted(!!this.save.muted);

    try {
      this.touchMode = window.matchMedia('(hover: none), (pointer: coarse)').matches;
    } catch (err) { this.touchMode = false; }

    this.initStaticDom();
    this.bindUI();
    this.bindTouch();
    this.bindInput();
    this.bindResize();
    this.updateMuteUI();
    this.renderCodex();
    this.showTitle(false);
    this.lastTs = performance.now();
    this._frame = this.frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  // ── 存檔 ──────────────────────────────────────────────────────
  Game.prototype.loadSave = function () {
    const base = defaultSave();
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return base;
      base.runs = Number.isFinite(obj.runs) ? Math.max(0, Math.floor(obj.runs)) : 0;
      base.wins = Number.isFinite(obj.wins) ? Math.max(0, Math.floor(obj.wins)) : 0;
      base.bestHeight = Number.isFinite(obj.bestHeight) ? clamp(Math.floor(obj.bestHeight), 0, JC.MAX_METERS) : 0;
      base.bestTime = Number.isFinite(obj.bestTime) && obj.bestTime > 0 ? obj.bestTime : null;
      base.totalDust = Number.isFinite(obj.totalDust) ? Math.max(0, Math.floor(obj.totalDust)) : 0;
      base.muted = !!obj.muted;
    } catch (err) { /* 存檔損壞時回到預設 */ }
    return base;
  };

  Game.prototype.writeSave = function () {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch (err) { /* 無痕模式等情況忽略 */ }
  };

  // ── DOM 快取與事件 ────────────────────────────────────────────
  Game.prototype.cacheDom = function () {
    const $ = function (id) { return document.getElementById(id); };
    return {
      stage: $('stage'),
      hud: $('hud'),
      hearts: $('hearts'),
      boonChips: $('boon-chips'),
      zoneName: $('zone-name'),
      zoneSub: $('zone-sub'),
      heightText: $('height-text'),
      progressFill: $('progress-fill'),
      progressTrack: $('progress-track'),
      dustText: $('dust-text'),
      timerText: $('timer-text'),
      btnMute: $('btn-mute'),
      btnPause: $('btn-pause'),
      hint: $('hint'),
      hintText: $('hint-text'),
      angleMeter: $('angle-meter'),
      angleMarker: $('angle-marker'),
      angleLabel: $('angle-label'),
      toast: $('toast'),
      touchControls: $('touch-controls'),
      touchJoystick: $('touch-joystick'),
      stickKnob: $('stick-knob'),
      integrity: $('integrity'),
      integrityFill: $('integrity-fill'),
      integrityText: $('integrity-text'),
      modeLine: $('mode-line'),
      progressMarks: $('progress-marks'),

      screenTitle: $('screen-title'),
      screenBoon: $('screen-boon'),
      screenPause: $('screen-pause'),
      screenResult: $('screen-result'),
      screenCodex: $('screen-codex'),
      screenHelp: $('screen-help'),
      screenShop: $('screen-shop'),
      shopDust: $('shop-dust'),
      shopItems: $('shop-items'),
      shopSub: $('shop-sub'),
      shopMsg: $('shop-msg'),
      shopKicker: $('shop-kicker'),
      btnShopContinue: $('btn-shop-continue'),
      codexIntro: $('codex-intro'),

      titleRuns: $('title-runs'),
      titleWins: $('title-wins'),
      titleBest: $('title-best'),
      titleBestTime: $('title-best-time'),
      btnStart: $('btn-start'),
      btnCodex: $('btn-codex'),
      btnHelp: $('btn-help'),
      btnMuteTitle: $('btn-mute-title'),

      boonKicker: $('boon-kicker'),
      boonSub: $('boon-sub'),
      boonCards: $('boon-cards'),
      boonFoot: $('boon-foot'),

      pauseSummary: $('pause-summary'),
      btnResume: $('btn-resume'),
      btnPauseRestart: $('btn-pause-restart'),
      btnPauseTitle: $('btn-pause-title'),

      resultPanel: $('result-panel'),
      resultKicker: $('result-kicker'),
      resultTitle: $('result-title'),
      resultFlavor: $('result-flavor'),
      resultStats: $('result-stats'),
      resultBoons: $('result-boons'),
      resultSeed: $('result-seed'),
      btnResultPrimary: $('btn-result-primary'),
      btnResultTitle: $('btn-result-title'),

      codexGrid: $('codex-grid'),
      btnCodexClose: $('btn-codex-close'),
      btnHelpClose: $('btn-help-close')
    };
  };

  // 依 CONFIG 填入靜態文字與動態進度刻度，避免各處硬編碼
  Game.prototype.initStaticDom = function () {
    const d = this.dom;
    if (d.progressTrack) d.progressTrack.setAttribute('aria-valuemax', String(JC.MAX_METERS));
    if (d.progressMarks) {
      let marks = '';
      for (let i = 1; i < T.acts; i++) {
        marks += '<i class="progress-mark" style="left:' + (i / T.acts * 100).toFixed(2) + '%"></i>';
      }
      d.progressMarks.innerHTML = marks;
    }
    if (d.heightText) d.heightText.textContent = '高度 0 / ' + JC.MAX_METERS + ' m';
    if (d.codexIntro) {
      const counts = { common: 0, rare: 0, super: 0 };
      JC.BOON_ORDER.forEach(function (id) { counts[JC.BOONS[id].rarity] = (counts[JC.BOONS[id].rarity] || 0) + 1; });
      d.codexIntro.textContent = JC.BOON_ORDER.length + ' 項祝福（一般 ' + counts.common + '、稀有 ' + counts.rare +
        '、超強力 ' + counts.super + '）。每次營火隨機抽出 3 項（幸運星改為 4 項），同一局可疊加至上限；只有超強力能力帶有副作用。';
    }
    const maxMeterEls = document.querySelectorAll('[data-max-meters]');
    for (let i = 0; i < maxMeterEls.length; i++) maxMeterEls[i].textContent = String(JC.MAX_METERS);
    const actCountEls = document.querySelectorAll('[data-act-count]');
    for (let i = 0; i < actCountEls.length; i++) actCountEls[i].textContent = String(T.acts);
    const campCountEls = document.querySelectorAll('[data-camp-count]');
    for (let i = 0; i < campCountEls.length; i++) campCountEls[i].textContent = String(T.acts - 1);
    const boonCountEls = document.querySelectorAll('[data-boon-count]');
    for (let i = 0; i < boonCountEls.length; i++) boonCountEls[i].textContent = String(JC.BOON_ORDER.length);
  };

  Game.prototype.bindUI = function () {
    const self = this;
    const d = this.dom;
    function on(el, evt, fn) {
      if (!el) return;
      el.addEventListener(evt, function (e) { fn(e); });
    }

    on(d.btnStart, 'click', function () { self.startNewRun(); });
    on(d.btnCodex, 'click', function () { self.openCodex(); });
    on(d.btnHelp, 'click', function () { self.openHelp(); });
    on(d.btnMuteTitle, 'click', function () { self.audio.ensure(); self.toggleMute(); });
    on(d.btnCodexClose, 'click', function () { self.closeCodex(); });
    on(d.btnHelpClose, 'click', function () { self.closeHelp(); });

    on(d.btnMute, 'click', function () { self.audio.ensure(); self.toggleMute(); self.blurActive(); });
    on(d.btnPause, 'click', function () { self.blurActive(); self.pause(); });

    on(d.boonCards, 'click', function (e) {
      const btn = e.target && e.target.closest ? e.target.closest('button[data-index]') : null;
      if (!btn) return;
      self.chooseBoon(Number(btn.dataset.index));
    });
    on(d.shopItems, 'click', function (e) {
      const btn = e.target && e.target.closest ? e.target.closest('button[data-buy]') : null;
      if (!btn) return;
      self.buyShopOffer(Number(btn.dataset.buy));
    });
    on(d.btnShopContinue, 'click', function () { self.audio.ensure(); self.closeShop(); });

    on(d.btnResume, 'click', function () { self.audio.ensure(); self.resume(); });
    on(d.btnPauseRestart, 'click', function () { self.audio.ensure(); self.startNewRun(); });
    on(d.btnPauseTitle, 'click', function () { self.audio.ensure(); self.audio.click(); self.showTitle(true); });
    on(d.btnResultPrimary, 'click', function () { self.startNewRun(); });
    on(d.btnResultTitle, 'click', function () { self.audio.ensure(); self.audio.click(); self.showTitle(true); });

    // 點擊遮罩空白處不做事；避免點擊穿透到 canvas
    ['screenBoon', 'screenPause', 'screenResult', 'screenShop'].forEach(function (key) {
      on(d[key], 'pointerdown', function (e) { if (e.target === d[key]) e.preventDefault(); });
    });
  };

  Game.prototype.bindTouch = function () {
    const self = this;
    if (!this.dom.touchControls) return;
    const buttons = this.dom.touchControls.querySelectorAll('[data-action]');
    buttons.forEach(function (btn) {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        if (self.state !== 'playing') return;
        btn.classList.add('pressed');
        self.virtualDown(action, e.pointerId);
      });
      const end = function (e) {
        btn.classList.remove('pressed');
        self.virtualUp(e.pointerId);
      };
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('lostpointercapture', end);
      btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    });

    // 左側圓形虛擬搖桿：按住拖曳 → 左右方向（空中也能操控）；放開回正
    const stick = this.dom.touchJoystick;
    if (!stick) return;
    const handleMove = function (e) {
      if (self.stickPointer !== e.pointerId) return;
      e.preventDefault();
      const rect = stick.getBoundingClientRect();
      const radius = Math.max(1, rect.width / 2);
      const travel = radius * 0.62;
      const dead = radius * 0.18;
      let dx = e.clientX - (rect.left + radius);
      let dy = e.clientY - (rect.top + radius);
      const len = Math.hypot(dx, dy);
      if (len > travel && len > 0) {
        dx = dx / len * travel;
        dy = dy / len * travel;
      }
      stick.style.setProperty('--jx', dx.toFixed(1) + 'px');
      stick.style.setProperty('--jy', dy.toFixed(1) + 'px');
      self.setStickDirection(dx > dead ? 1 : (dx < -dead ? -1 : 0));
    };
    const handleEnd = function (e) {
      if (self.stickPointer !== e.pointerId) return;
      self.clearStick();
    };
    stick.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (self.state !== 'playing' || self.stickPointer !== null) return;
      self.audio.ensure();
      self.stickPointer = e.pointerId;
      try { stick.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      stick.classList.add('active');
      handleMove(e);
    });
    stick.addEventListener('pointermove', handleMove);
    stick.addEventListener('pointerup', handleEnd);
    stick.addEventListener('pointercancel', handleEnd);
    stick.addEventListener('lostpointercapture', handleEnd);
    stick.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  Game.prototype.setStickDirection = function (dir) {
    const next = dir > 0 ? 1 : (dir < 0 ? -1 : 0);
    if (this.stickDir === next) return;
    this.stickDir = next;
    this.input.leftCodes.delete('V_STICK_L');
    this.input.rightCodes.delete('V_STICK_R');
    if (next < 0) this.input.leftCodes.add('V_STICK_L');
    else if (next > 0) this.input.rightCodes.add('V_STICK_R');
    const stick = this.dom && this.dom.touchJoystick;
    if (stick) {
      stick.dataset.dir = next < 0 ? 'left' : (next > 0 ? 'right' : 'center');
      stick.setAttribute('aria-valuenow', String(next));
    }
  };

  Game.prototype.clearStick = function () {
    const stick = this.dom && this.dom.touchJoystick;
    if (stick && this.stickPointer !== null) {
      try {
        if (stick.hasPointerCapture && stick.hasPointerCapture(this.stickPointer)) {
          stick.releasePointerCapture(this.stickPointer);
        }
      } catch (err) { /* 忽略 */ }
    }
    this.stickPointer = null;
    this.stickDir = 0;
    this.input.leftCodes.delete('V_STICK_L');
    this.input.rightCodes.delete('V_STICK_R');
    if (stick) {
      stick.classList.remove('active');
      stick.style.setProperty('--jx', '0px');
      stick.style.setProperty('--jy', '0px');
      stick.dataset.dir = 'center';
      stick.setAttribute('aria-valuenow', '0');
    }
  };

  Game.prototype.virtualDown = function (action, pointerId) {
    if (this.state !== 'playing') return;
    this.audio.ensure();
    if (this.pointerMap.has(pointerId)) return;
    const code = 'V_' + action + '_' + pointerId;
    this.pointerMap.set(pointerId, { action: action, code: code });
    if (action === 'jump') {
      const wasEmpty = this.input.jumpCodes.size === 0;
      this.input.jumpCodes.add(code);
      if (wasEmpty) {
        this.input.jumpHeld = true;
        this.jumpEvents.push({ type: 'down' });
      }
    } else if (action === 'left') {
      this.input.leftCodes.add(code);
    } else if (action === 'right') {
      this.input.rightCodes.add(code);
    } else if (action === 'down') {
      this.input.downCodes.add(code);
    }
  };

  Game.prototype.virtualUp = function (pointerId) {
    const rec = this.pointerMap.get(pointerId);
    if (!rec) return;
    this.pointerMap.delete(pointerId);
    if (rec.action === 'jump') {
      if (this.input.jumpCodes.delete(rec.code) && this.input.jumpCodes.size === 0) {
        this.input.jumpHeld = false;
        if (this.state === 'playing') this.jumpEvents.push({ type: 'up' });
      }
    } else if (rec.action === 'left') {
      this.input.leftCodes.delete(rec.code);
    } else if (rec.action === 'right') {
      this.input.rightCodes.delete(rec.code);
    } else if (rec.action === 'down') {
      this.input.downCodes.delete(rec.code);
    }
  };

  Game.prototype.bindInput = function () {
    const self = this;
    window.addEventListener('keydown', function (e) { self.onKeyDown(e); });
    window.addEventListener('keyup', function (e) { self.onKeyUp(e); });
    window.addEventListener('blur', function () {
      if (self.state === 'playing') self.pause();
      else self.releaseAllInput();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && self.state === 'playing') self.pause();
    });
  };

  Game.prototype.bindResize = function () {
    const self = this;
    function update() {
      const w = self.dom.stage.clientWidth || 960;
      const h = self.dom.stage.clientHeight || 600;
      // 以較小的比例縮放 UI：寬螢幕全螢幕時仍確保所有面板在高度內完整顯示
      const k = Math.min(w / 960, h / 600);
      self.dom.stage.style.fontSize = (k * 16) + 'px';
      self.renderer.resize();
    }
    window.addEventListener('resize', update);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(update);
      ro.observe(self.dom.stage);
    }
    update();
  };

  Game.prototype.onKeyDown = function (e) {
    const code = e.code;

    if (code === 'KeyM' && !e.repeat) {
      this.audio.ensure();
      this.toggleMute();
      e.preventDefault();
      return;
    }

    if (this.codexOpen || this.helpOpen) {
      if (code === 'Escape' || code === 'Enter' || code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.codexOpen) this.closeCodex(); else this.closeHelp();
      }
      return;
    }

    if (this.state === 'shop') {
      if (/^(Digit|Numpad)[1-9]$/.test(code)) {
        e.preventDefault();
        if (!e.repeat) this.buyShopOffer(parseInt(code.charAt(code.length - 1), 10) - 1);
        return;
      }
      if (code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) this.closeShop();
        return;
      }
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        const aeShop = document.activeElement;
        if (aeShop && aeShop.tagName === 'BUTTON') return;
        e.preventDefault();
        if (!e.repeat) this.closeShop();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'playing') { e.preventDefault(); this.pause(); }
      else if (this.state === 'paused') { e.preventDefault(); this.resume(); }
      return;
    }

    if (this.state === 'boon') {
      if (/^(Digit|Numpad)[1-9]$/.test(code)) {
        e.preventDefault();
        this.chooseBoon(parseInt(code.charAt(code.length - 1), 10) - 1);
      }
      return;
    }

    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      // 若焦點在按鈕上，交給瀏覽原生的按鈕啟動（Tab 到「返回標題」按 Enter 才不會誤觸）
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'BUTTON' || ae.tagName === 'A' || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
      if (this.state === 'title') { e.preventDefault(); if (e.repeat) return; this.startNewRun(); return; }
      if (this.state === 'paused') { e.preventDefault(); if (e.repeat) return; this.resume(); return; }
      if (this.state === 'gameover' || this.state === 'victory') { e.preventDefault(); if (e.repeat) return; this.startNewRun(); return; }
    }

    if (this.state !== 'playing') return;

    const isJump = JUMP_CODES.indexOf(code) !== -1;
    const isLeft = LEFT_CODES.indexOf(code) !== -1;
    const isRight = RIGHT_CODES.indexOf(code) !== -1;
    const isDown = DOWN_CODES.indexOf(code) !== -1;
    if (!isJump && !isLeft && !isRight && !isDown) return;

    e.preventDefault();
    this.audio.ensure();
    if (e.repeat) return;

    if (isJump) {
      const wasEmpty = this.input.jumpCodes.size === 0;
      this.input.jumpCodes.add(code);
      if (wasEmpty) {
        this.input.jumpHeld = true;
        this.jumpEvents.push({ type: 'down' });
      }
    } else if (isLeft) {
      this.input.leftCodes.add(code);
    } else if (isRight) {
      this.input.rightCodes.add(code);
    } else {
      this.input.downCodes.add(code);
    }
  };

  Game.prototype.onKeyUp = function (e) {
    const code = e.code;
    const isJump = JUMP_CODES.indexOf(code) !== -1;
    const isLeft = LEFT_CODES.indexOf(code) !== -1;
    const isRight = RIGHT_CODES.indexOf(code) !== -1;
    const isDown = DOWN_CODES.indexOf(code) !== -1;
    if (!isJump && !isLeft && !isRight && !isDown) return;

    if (isJump) {
      const had = this.input.jumpCodes.delete(code);
      if (had && this.input.jumpCodes.size === 0) {
        this.input.jumpHeld = false;
        if (this.state === 'playing') this.jumpEvents.push({ type: 'up' });
      }
    } else if (isLeft) {
      this.input.leftCodes.delete(code);
    } else if (isRight) {
      this.input.rightCodes.delete(code);
    } else {
      this.input.downCodes.delete(code);
    }
  };

  Game.prototype.releaseAllInput = function () {
    this.input.leftCodes.clear();
    this.input.rightCodes.clear();
    this.input.downCodes.clear();
    this.input.jumpCodes.clear();
    this.input.jumpHeld = false;
    this.jumpEvents.length = 0;
    this.pointerMap.clear();
    this.clearStick();
    if (this.dom && this.dom.touchControls) {
      const held = this.dom.touchControls.querySelectorAll('.touch-btn.pressed');
      for (let i = 0; i < held.length; i++) held[i].classList.remove('pressed');
    }
  };

  // 清除輸入並取消任何蓄力（切換畫面、開啟 overlay 時呼叫）
  Game.prototype.clearInput = function () {
    this.releaseAllInput();
    if (this.run && this.run.player) this.cancelCharge(true);
  };

  Game.prototype.currentDir = function () {
    const l = this.input.leftCodes.size > 0;
    const r = this.input.rightCodes.size > 0;
    return (r ? 1 : 0) - (l ? 1 : 0);
  };

  Game.prototype.isDownHeld = function () {
    return this.input.downCodes.size > 0;
  };

  // 取得目前模式（騎乘／徒步）適用的修正值
  Game.prototype.getMods = function () {
    return JC.getMods(this.run, this.run && this.run.player && this.run.player.mode === 'onfoot');
  };

  Game.prototype.blurActive = function () {
    const ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function') {
      try { ae.blur(); } catch (err) { /* 忽略 */ }
    }
  };

  // ── 畫面狀態與 overlay ────────────────────────────────────────
  Game.prototype.applyState = function (state) {
    this.state = state;
    this.dom.stage.dataset.state = state;
    // 選能力與結算時把 HUD 收起來，避免隔著半透明遮罩干擾閱讀
    this.dom.hud.classList.toggle('hidden', state === 'title' || state === 'boon' || state === 'shop' || state === 'result' || state === 'victory' || state === 'gameover');
    this.dom.hint.classList.toggle('hidden', state !== 'playing');
    this.dom.touchControls.classList.toggle('hidden', state !== 'playing');
  };

  Game.prototype.setMainOverlay = function (name) {
    const map = {
      title: this.dom.screenTitle,
      boon: this.dom.screenBoon,
      shop: this.dom.screenShop,
      pause: this.dom.screenPause,
      result: this.dom.screenResult
    };
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      map[keys[i]].classList.toggle('show', keys[i] === name);
    }
  };

  Game.prototype.showTitle = function (focusStart) {
    this.closeCodex(true);
    this.closeHelp(true);
    this.audio.stopCharge();
    this.clearInput();
    this.setMainOverlay('title');
    const preview = JC.buildRun(TITLE_SEED, this.workshop);
    preview.particles = [];
    this.run = preview;
    // 標題背景稍微往上取景，避開起點角色，展示中段平台與天空
    const previewMax = Math.max(0, preview.tower.worldH - V.height);
    this.cam = { y: Math.max(0, previewMax - 720), shake: 0 };
    this.acc = 0;
    this.hurtFlash = 0;
    this.landFlash = 0;
    this.hudCache = {};
    this.clearToast();
    this.applyState('title');
    this.refreshTitleStats();
    if (focusStart) {
      const self = this;
      window.setTimeout(function () {
        if (self.state === 'title' && !self.codexOpen && !self.helpOpen) {
          try { self.dom.btnStart.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
        }
      }, 40);
    }
  };

  Game.prototype.startNewRun = function (seedInput) {
    this.audio.ensure();
    this.closeCodex(true);
    this.closeHelp(true);

    let seed;
    if (typeof seedInput === 'number' && seedInput > 0) seed = (seedInput >>> 0) || 1;
    else if (typeof seedInput === 'string' && seedInput.length > 0) seed = JC.seedFromString(seedInput);
    else seed = JC.randomSeed();

    this.audio.stopCharge();
    this.clearInput();
    const run = JC.buildRun(seed, this.workshop);
    run.particles = [];
    this.run = run;
    this.cam = { y: Math.max(0, run.tower.worldH - V.height), shake: 0 };
    this.acc = 0;
    this.hurtFlash = 0;
    this.landFlash = 0;
    this.hudCache = {};

    this.save.runs = (this.save.runs || 0) + 1;
    this.writeSave();

    this.setMainOverlay(null);
    this.clearToast();
    this.applyState('playing');
    this.blurActive();
    this.audio.click();
    this.renderHud(true);
    this.showToast('種子 ' + run.seedLabel + '　按住跳躍鍵蓄力，放開起跳！', 3600);
  };

  // 工坊改裝／實驗室強化變更時：只有還留在標題畫面才重建預覽
  Game.prototype.onWorkshopChanged = function () {
    if (this.state === 'title') {
      this.showTitle(false);
    }
  };

  Game.prototype.pause = function () {
    if (this.state !== 'playing') return;
    this.acc = 0;
    this.clearInput();
    this.setMainOverlay('pause');
    this.applyState('paused');
    this.renderPause();
    this.audio.click();
    try { this.dom.btnResume.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
  };

  Game.prototype.resume = function () {
    if (this.state !== 'paused') return;
    this.clearInput();
    this.acc = 0;
    this.setMainOverlay(null);
    this.applyState('playing');
    this.blurActive();
    this.audio.click();
  };

  Game.prototype.toggleMute = function () {
    this.save.muted = !this.save.muted;
    this.audio.setMuted(this.save.muted);
    this.writeSave();
    this.updateMuteUI();
    if (!this.save.muted && this.audio.ctx) this.audio.click();
  };

  Game.prototype.updateMuteUI = function () {
    const muted = !!this.save.muted;
    const icon = muted ? '🔇' : '🔊';
    [this.dom.btnMute, this.dom.btnMuteTitle].forEach(function (btn) {
      if (!btn) return;
      btn.textContent = icon;
      btn.setAttribute('aria-label', muted ? '開啟音效' : '關閉音效');
      btn.title = muted ? '開啟音效 (M)' : '關閉音效 (M)';
    });
  };

  // ── 提示訊息 ──────────────────────────────────────────────────
  Game.prototype.showToast = function (text, ms) {
    const self = this;
    if (!this.dom.toast) return;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.dom.toast.textContent = text;
    this.dom.toast.classList.add('show');
    this.toastTimer = window.setTimeout(function () {
      self.dom.toast.classList.remove('show');
      self.toastTimer = null;
    }, ms || 2200);
  };

  Game.prototype.clearToast = function () {
    if (this.toastTimer) { window.clearTimeout(this.toastTimer); this.toastTimer = null; }
    if (this.dom.toast) this.dom.toast.classList.remove('show');
  };

  // ── 標題、圖鑑、說明 ──────────────────────────────────────────
  Game.prototype.refreshTitleStats = function () {
    const d = this.dom;
    if (d.titleRuns) d.titleRuns.textContent = String(this.save.runs || 0);
    if (d.titleWins) d.titleWins.textContent = String(this.save.wins || 0);
    if (d.titleBest) d.titleBest.textContent = (this.save.bestHeight || 0) + ' m';
    if (d.titleBestTime) d.titleBestTime.textContent = this.save.bestTime != null ? JC.formatTime(this.save.bestTime) : '—';
  };

  Game.prototype.renderCodex = function () {
    if (!this.dom.codexGrid) return;
    const html = JC.BOON_ORDER.map(function (id) {
      const b = JC.BOONS[id];
      const pips = [];
      for (let i = 0; i < b.max; i++) pips.push('<i class="on"></i>');
      return '<div class="codex-card rarity-' + b.rarity + (b.tradeoff ? ' tradeoff' : '') + '">' +
        '<div class="codex-head">' +
          '<span class="boon-icon small">' + b.icon + '</span>' +
          '<div class="codex-name-wrap">' +
            '<div class="codex-name">' + b.name + '</div>' +
            '<div class="codex-meta">' + JC.RARITY_LABEL[b.rarity] + '・上限 Lv.' + b.max +
              '<span class="pips">' + pips.join('') + '</span></div>' +
          '</div>' +
        '</div>' +
        '<p class="codex-desc">' + b.desc(b.max) + '</p>' +
        '<p class="codex-tag">' + b.tagline + '</p>' +
      '</div>';
    }).join('');
    this.dom.codexGrid.innerHTML = html;
  };

  Game.prototype.openCodex = function () {
    if (this.state !== 'title') return;
    this.audio.ensure();
    this.audio.click();
    this.codexOpen = true;
    this.dom.screenCodex.classList.add('show');
    try { this.dom.btnCodexClose.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
  };

  Game.prototype.closeCodex = function (silent) {
    this.codexOpen = false;
    if (this.dom.screenCodex) this.dom.screenCodex.classList.remove('show');
    if (!silent && this.state === 'title') {
      try { this.dom.btnCodex.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
    }
  };

  Game.prototype.openHelp = function () {
    if (this.state !== 'title') return;
    this.audio.ensure();
    this.audio.click();
    this.helpOpen = true;
    this.dom.screenHelp.classList.add('show');
    try { this.dom.btnHelpClose.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
  };

  Game.prototype.closeHelp = function (silent) {
    this.helpOpen = false;
    if (this.dom.screenHelp) this.dom.screenHelp.classList.remove('show');
    if (!silent && this.state === 'title') {
      try { this.dom.btnHelp.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
    }
  };

  // ── 營火：休整 → 三選一 → 補給站 ──────────────────────────────
  Game.prototype.activateCamp = function (pl) {
    const run = this.run;
    const p = run.player;
    const wasOnFoot = p.mode === 'onfoot';
    pl.activated = true;
    run.campsRested++;

    // 步行狀態抵達營火：先免費重組寶特瓶；騎乘狀態則修復瓶身
    let mods;
    if (wasOnFoot) {
      this.rebuildBottle(true, true);
      mods = this.getMods();
    } else {
      mods = this.getMods();
      this.repairBottle(mods.campRepair, true);
    }

    const before = run.hp;
    run.maxHp = Math.max(run.maxHp, mods.maxHp);
    run.hp = Math.min(run.maxHp, run.hp + mods.campHeal);
    const healed = run.hp - before;
    run.pendingCamp = pl;

    // 休整後若剛好壓在營火正中央，往旁邊挪一點，避免火焰穿過角色
    if (Math.abs(p.x - pl.x) < 40) {
      p.x = pl.x + (p.x < pl.x ? -1 : 1) * 48;
      p.x = clamp(p.x, V.wallLeft + P.wallTouchHalfWidth, V.wallRight - P.wallTouchHalfWidth);
    }
    this.spawnCampBurst(pl.x, pl.y - 26, this.getPalette(), 22);
    this.audio.camp();
    run.currentOffers = JC.generateOffers(run, run.draftRng);
    this.openBoon(healed, pl, wasOnFoot);
  };

  Game.prototype.openBoon = function (healed, pl, rebuiltBottle) {
    this.clearInput();
    this.clearToast();
    this.audio.stopCharge();
    this.acc = 0;
    this.setMainOverlay('boon');
    this.applyState('boon');
    const actRoman = JC.ROMAN[clamp(pl.act + 1, 1, 10)];
    this.dom.boonKicker.textContent = '營火休整 · 第' + actRoman + '幕';
    const healText = healed > 0
      ? '營火回復了 ' + healed + ' 點生命'
      : (this.run.hp >= this.run.maxHp ? '生命已滿' : '火光溫暖了手腳');
    const extra = rebuiltBottle ? '，並修好了瓶身' : '';
    this.dom.boonSub.textContent = healText + extra + '　選擇一項能力';
    this.renderBoonCards(this.run.currentOffers);
    this.hudCache = {};
    this.renderHud(true);
  };

  Game.prototype.renderBoonCards = function (offers) {
    const run = this.run;
    const html = offers.map(function (o, i) {
      const b = JC.BOONS[o.id];
      const cur = JC.getBoonLevel(run, o.id);
      const next = o.level;
      const pips = [];
      for (let k = 0; k < b.max; k++) pips.push('<i class="' + (k < next ? 'on' : '') + '"></i>');
      const levelText = cur > 0 ? ('Lv.' + cur + ' → Lv.' + next) : ('新能力 · Lv.' + next);
      const tradeoff = !!b.tradeoff;
      return '<button type="button" class="boon-card rarity-' + b.rarity + (tradeoff ? ' tradeoff' : '') + '" data-index="' + i + '" ' +
        'aria-label="選擇 ' + b.name + '：' + b.desc(next) + '">' +
        '<span class="card-shine" aria-hidden="true"></span>' +
        '<span class="card-top">' +
          '<span class="boon-icon">' + b.icon + '</span>' +
          '<span class="card-badges">' +
            (tradeoff ? '<span class="card-tradeoff">有副作用</span>' : '') +
            '<span class="card-rarity">' + JC.RARITY_LABEL[b.rarity] + '</span>' +
          '</span>' +
        '</span>' +
        '<span class="card-name">' + b.name + '</span>' +
        '<span class="card-level">' + levelText + '<span class="pips">' + pips.join('') + '</span></span>' +
        '<span class="card-desc">' + b.desc(next) + '</span>' +
        '<span class="card-tag">' + b.tagline + '</span>' +
        '<span class="card-key" aria-hidden="true">' + (i + 1) + '</span>' +
      '</button>';
    }).join('');
    this.dom.boonCards.innerHTML = html;
    this.dom.boonFoot.textContent = '點擊卡片，或按 1 – ' + offers.length + ' 選擇（選完後可逛補給站）';
  };

  Game.prototype.chooseBoon = function (index) {
    if (this.state !== 'boon') return;
    const run = this.run;
    const offer = run.currentOffers && run.currentOffers[index];
    if (!offer) return;
    const info = JC.BOONS[offer.id];
    if (!info) return;
    const cur = JC.getBoonLevel(run, offer.id);
    if (cur >= info.max) return;

    const camp = run.pendingCamp;
    run.boons[offer.id] = cur + 1;
    const mods = this.getMods();
    run.maxHp = mods.maxHp;
    run.maxIntegrity = mods.maxIntegrity;
    if (offer.id === 'iron_heart') run.hp = Math.min(run.maxHp, run.hp + 1);
    if (offer.id === 'bottle_saver') {
      run.bottle.integrity = Math.min(run.maxIntegrity, run.bottle.integrity + 15);
    }
    run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
    if (run.player.mode === 'bottle') {
      run.bottle.integrity = clamp(run.bottle.integrity, 0, run.maxIntegrity);
    }

    run.currentOffers = [];
    run.pendingCamp = null;
    this.audio.select();
    this.spawnCampBurst(run.player.x, run.player.y - 34, this.getPalette(), 12);
    this.blurActive();
    this.clearInput();
    this.acc = 0;
    this.hudCache = {};
    this.renderHud(true);
    this.openShop(camp);
  };

  // ── 中途補給站（商店）─────────────────────────────────────────
  Game.prototype.openShop = function (camp) {
    const run = this.run;
    if (!camp) {
      this.setMainOverlay(null);
      this.applyState('playing');
      this.blurActive();
      this.acc = 0;
      this.clearInput();
      this.hudCache = {};
      this.renderHud(true);
      return;
    }
    this.clearInput();
    this.clearToast();
    this.audio.stopCharge();
    this.acc = 0;
    const act = camp.act || 0;
    run.currentShop = JC.generateShopOffers(run, run.draftRng, act);
    this.setMainOverlay('shop');
    this.applyState('shop');
    this.dom.shopKicker.textContent = '補給站 · 第' + JC.ROMAN[clamp(act + 1, 1, 10)] + '幕營火';
    this.dom.shopMsg.textContent = '';
    this.dom.shopMsg.className = 'shop-msg';
    this.renderShop();
    this.hudCache = {};
    this.renderHud(true);
    try { this.dom.btnShopContinue.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
  };

  Game.prototype.renderShop = function () {
    const run = this.run;
    const offers = run.currentShop || [];
    const p = run.player;
    const mods = this.getMods();
    this.dom.shopDust.textContent = String(run.dust);
    const status = p.mode === 'bottle'
      ? '瓶身 ' + Math.ceil(run.bottle.integrity) + ' / ' + run.maxIntegrity + '　生命 ' + run.hp + ' / ' + run.maxHp
      : '步行模式　生命 ' + run.hp + ' / ' + run.maxHp;
    this.dom.shopSub.textContent = status + '　用星塵選購本局升級，或直接繼續攀登。';
    this.dom.shopItems.innerHTML = offers.map(function (o, i) {
      const def = JC.findShopItem(o.id);
      if (!def) return '';
      const sold = o.bought >= o.stock;
      const afford = run.dust >= o.price;
      const disabled = sold || !afford;
      const stateText = sold ? '已售完' : (afford ? '購買' : '星塵不足');
      const left = o.stock - o.bought;
      return '<button type="button" class="shop-card' + (def.tradeoff ? ' tradeoff' : '') +
        (sold ? ' sold' : '') + (!sold && !afford ? ' cant' : '') + '" data-buy="' + i + '"' +
        (disabled ? ' disabled' : '') + ' aria-label="' + def.name + '：' + def.desc + '，價格 ' + o.price + ' 星塵">' +
        '<span class="shop-card-top">' +
          '<span class="shop-icon">' + def.icon + '</span>' +
          '<span class="shop-badges">' + (def.tradeoff ? '<span class="card-tradeoff">有副作用</span>' : '') +
            '<span class="shop-stock">剩 ' + left + ' / ' + o.stock + '</span></span>' +
        '</span>' +
        '<span class="shop-name">' + def.name + '</span>' +
        '<span class="shop-desc">' + def.desc + '</span>' +
        '<span class="shop-card-foot"><span class="shop-price">✦ ' + o.price + '</span>' +
          '<span class="shop-buy">' + stateText + '</span></span>' +
        '<span class="card-key" aria-hidden="true">' + (i + 1) + '</span>' +
      '</button>';
    }).join('');
  };

  Game.prototype.shopFeedback = function (text, kind) {
    if (!this.dom.shopMsg) return;
    this.dom.shopMsg.textContent = text;
    this.dom.shopMsg.className = 'shop-msg show ' + (kind || '');
  };

  Game.prototype.buyShopOffer = function (index) {
    if (this.state !== 'shop') return;
    const run = this.run;
    const offer = run.currentShop && run.currentShop[index];
    if (!offer) return;
    const def = JC.findShopItem(offer.id);
    if (!def) return;
    if (offer.bought >= offer.stock) {
      this.shopFeedback('「' + def.name + '」已售完。', 'warn');
      this.audio.uiDeny();
      return;
    }
    if (def.id === 'tape' && run.player.mode === 'bottle' && run.bottle.integrity >= run.maxIntegrity - 0.01) {
      this.shopFeedback('瓶身耐久已滿，不需要膠帶。', 'warn');
      this.audio.uiDeny();
      return;
    }
    if (run.dust < offer.price) {
      this.shopFeedback('星塵不足，還差 ' + (offer.price - run.dust) + ' 顆星塵。', 'warn');
      this.audio.uiDeny();
      return;
    }
    run.dust -= offer.price;
    run.shopSpent += offer.price;
    offer.bought++;
    const gained = this.applyShopItem(def.id, run);
    this.audio.coin();
    this.shopFeedback('已購買「' + def.name + '」' + (gained > 0 ? '，修復瓶身 +' + gained : '') + '。', 'good');
    this.hudCache = {};
    this.renderHud(true);
    this.renderShop();
  };

  Game.prototype.applyShopItem = function (id, run) {
    const p = run.player;
    const sm = run.shopMods;
    let gained = 0;
    if (id === 'tape') {
      gained = this.repairBottle(35, true);
    } else if (id === 'liner') {
      sm.maxIntegrityFlat += 25;
      this.syncStatsFromMods();
      if (p.mode === 'bottle') {
        run.bottle.integrity = Math.min(run.maxIntegrity, run.bottle.integrity + 25);
      }
    } else if (id === 'energy') {
      sm.maxHpFlat += 1;
      this.syncStatsFromMods();
      run.hp = Math.min(run.maxHp, run.hp + 1);
    } else if (id === 'nozzle') {
      sm.maxJumpMult *= 1.06;
      this.syncStatsFromMods();
    } else if (id === 'sticker') {
      sm.dustMult *= 1.20;
      this.syncStatsFromMods();
    } else if (id === 'weight') {
      sm.landStunMult *= 0.85;
      this.syncStatsFromMods();
    }
    return gained;
  };

  Game.prototype.syncStatsFromMods = function () {
    const run = this.run;
    const mods = this.getMods();
    run.maxHp = mods.maxHp;
    run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
    run.maxIntegrity = mods.maxIntegrity;
    if (run.player.mode === 'bottle') {
      run.bottle.integrity = clamp(run.bottle.integrity, 0, run.maxIntegrity);
    }
  };

  Game.prototype.closeShop = function () {
    if (this.state !== 'shop') return;
    this.run.currentShop = null;
    this.setMainOverlay(null);
    this.applyState('playing');
    this.blurActive();
    this.acc = 0;
    this.clearInput();
    this.hudCache = {};
    this.renderHud(true);
    this.audio.click();
  };

  // ── 暫停與結算畫面 ────────────────────────────────────────────
  Game.prototype.renderPause = function () {
    const run = this.run;
    if (!run) return;
    const elev = JC.elevationOf(run);
    const hm = JC.heightMeters(elev);
    const zi = JC.zoneIndex(elev);
    const boons = JC.boonSummary(run);
    const boonText = boons.length
      ? boons.map(function (b) { return b.icon + ' ' + b.name + ' ×' + b.level; }).join('　')
      : '尚未獲得能力';
    const p = run.player;
    const bodyText = p.mode === 'bottle'
      ? '騎乘中・瓶身 ' + Math.ceil(run.bottle.integrity) + ' / ' + run.maxIntegrity + '・生命 ' + run.hp + ' / ' + run.maxHp
      : '步行模式（瓶身破裂）・生命 ' + run.hp + ' / ' + run.maxHp;
    this.dom.pauseSummary.innerHTML =
      '<div class="pause-row"><span>所在</span><b>第' + JC.ROMAN[zi + 1] + '幕・' + PALETTES[zi].zone + '</b></div>' +
      '<div class="pause-row"><span>進度</span><b>' + hm + ' / ' + JC.MAX_METERS + ' m・已用 ' + JC.formatTime(run.elapsed) + '</b></div>' +
      '<div class="pause-row"><span>狀態</span><b>' + bodyText + '</b></div>' +
      '<div class="pause-row"><span>星塵</span><b>' + run.dust + '（已撿 ' + run.dustCollected + ' 顆・商店花費 ' + run.shopSpent + '）</b></div>' +
      '<div class="pause-row"><span>能力</span><b class="pause-boons">' + boonText + '</b></div>' +
      '<div class="pause-row"><span>種子</span><b>' + run.seedLabel + '</b></div>';
  };

  function deathFlavor(heightM, zone) {
    if (heightM < 30) return '山腳的苔蘚還沒記住你的名字——再跳一次吧。';
    if (heightM < 75) return '暮色與星霜替你記住了這次攀登，但星冠還在更高處。';
    if (heightM < 130) return '熔岩與雷鳴都沒能留住你——越過它們，就能看見極光。';
    if (heightM < 175) return '極光之下，晨曦的王座已近在眼前，只差最後一口氣。';
    return '星冠近在咫尺……就差最後一摔。';
  }

  Game.prototype.finishRun = function (kind) {
    const run = this.run;
    if (!run || run.finished) return;
    run.finished = true;
    run.result = kind;
    this.audio.stopCharge();
    this.clearInput();
    this.acc = 0;
    this.hurtFlash = 0;
    this.landFlash = 0;
    this.cam.shake = 0;

    const finalElev = clamp(Math.max(run.maxElevation, JC.elevationOf(run)), 0, JC.MAX_ELEVATION);
    run.maxElevation = finalElev;
    const heightM = JC.heightMeters(finalElev);
    run.finalHeightM = heightM;

    const save = this.save;
    save.totalDust = (save.totalDust || 0) + run.dust;
    save.bestHeight = Math.max(save.bestHeight || 0, heightM);
    if (kind === 'victory') {
      save.wins = (save.wins || 0) + 1;
      if (save.bestTime == null || run.elapsed < save.bestTime) save.bestTime = run.elapsed;
    }
    this.writeSave();

    this.clearToast();
    this.renderResult(kind, heightM);
    this.setMainOverlay('result');
    this.applyState(kind === 'victory' ? 'victory' : 'gameover');
    this.hudCache = {};
    this.renderHud(true);
    if (kind === 'victory') this.audio.victory(); else this.audio.death();

    const self = this;
    window.setTimeout(function () {
      if (self.state === 'victory' || self.state === 'gameover') {
        try { self.dom.btnResultPrimary.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
      }
    }, 60);
  };

  Game.prototype.renderResult = function (kind, heightM) {
    const run = this.run;
    const d = this.dom;
    const victory = kind === 'victory';
    const elev = clamp(run.maxElevation, 0, JC.MAX_ELEVATION);
    const zi = victory ? PALETTES.length - 1 : JC.zoneIndex(elev);

    d.resultPanel.dataset.result = victory ? 'victory' : 'dead';
    d.resultKicker.textContent = victory
      ? '星冠加冕 · 晨曦王座'
      : '第' + JC.ROMAN[zi + 1] + '幕・' + PALETTES[zi].zone + ' · 高度 ' + heightM + ' m';
    d.resultTitle.textContent = victory ? '登頂成功！' : '試煉止步';
    d.resultFlavor.textContent = victory
      ? (run.hp === 1 ? '帶著最後一滴勇氣，你將星冠高高舉起。' : '晨光越過塔頂，星冠終於落在你的頭上。')
      : deathFlavor(heightM, zi);

    const boons = JC.boonSummary(run);
    const stats = [
      { label: '抵達高度', value: heightM + ' m', sub: victory ? '星塔之巔' : '/ ' + JC.MAX_METERS + ' m' },
      { label: '用時', value: JC.formatTime(run.elapsed), sub: victory ? '最快 ' + (this.save.bestTime != null ? JC.formatTime(this.save.bestTime) : '—') : '冒險時間' },
      { label: '星塵', value: String(run.dust), sub: run.dustCollected + ' 顆' },
      { label: '跳躍', value: String(run.jumps), sub: '次起跳・瓶破 ' + run.breakCount + ' 次' },
      { label: '營火', value: run.campsRested + ' / ' + run.camps.length, sub: '已休整' },
      { label: '能力', value: String(boons.length), sub: '項祝福' }
    ];
    d.resultStats.innerHTML = stats.map(function (s) {
      return '<div class="result-stat"><span class="rs-label">' + s.label + '</span>' +
        '<span class="rs-value">' + s.value + '</span><span class="rs-sub">' + s.sub + '</span></div>';
    }).join('');

    if (boons.length) {
      d.resultBoons.innerHTML = '<span class="result-boons-label">帶走的能力</span>' + boons.map(function (b) {
        const info = JC.BOONS[b.id];
        return '<span class="result-boon rarity-' + b.rarity + '" title="' + info.desc(b.level) + '">' +
          '<span class="rb-icon">' + b.icon + '</span>' + b.name + '<em>Lv.' + b.level + '</em></span>';
      }).join('');
    } else {
      d.resultBoons.innerHTML = '<span class="result-boons-label">帶走的能力</span><span class="result-no-boon">這次沒有帶走任何能力</span>';
    }

    d.resultSeed.textContent = '種子 ' + run.seedLabel + '　瓶破 ' + run.breakCount + ' 次・重組 ' + run.rebuildCount +
      ' 次・商店花費 ' + run.shopSpent + '　冒險次數 #' + (this.save.runs || 0);
    d.btnResultPrimary.textContent = victory ? '再次攀登' : '再次挑戰';
  };

  // ── HUD ───────────────────────────────────────────────────────
  // ── HUD ───────────────────────────────────────────────────────
  Game.prototype.renderHud = function (force) {
    const run = this.run;
    if (!run || !this.dom.hud) return;
    if (force) this.hudCache = {};
    const c = this.hudCache;
    const d = this.dom;
    const p = run.player;

    const hpSig = run.hp + '/' + run.maxHp;
    if (c.hpSig !== hpSig) {
      c.hpSig = hpSig;
      let h = '';
      for (let i = 0; i < run.maxHp; i++) {
        h += '<span class="heart ' + (i < run.hp ? 'full' : 'empty') + '" aria-hidden="true">' + (i < run.hp ? '♥' : '♡') + '</span>';
      }
      d.hearts.innerHTML = h;
      d.hearts.setAttribute('aria-label', '生命 ' + run.hp + ' / ' + run.maxHp);
    }

    const boonSig = JC.BOON_ORDER.map(function (id) { return run.boons[id] || 0; }).join(',');
    if (c.boonSig !== boonSig) {
      c.boonSig = boonSig;
      const boons = JC.boonSummary(run);
      if (!boons.length) {
        d.boonChips.innerHTML = '<span class="boon-empty">尚未獲得能力</span>';
      } else {
        d.boonChips.innerHTML = boons.map(function (b) {
          return '<span class="boon-chip rarity-' + b.rarity + '" title="' + b.name + ' Lv.' + b.level + '：' + JC.BOONS[b.id].desc(b.level) + '">' +
            '<span class="chip-icon">' + b.icon + '</span><span class="chip-lv">×' + b.level + '</span></span>';
        }).join('');
      }
    }

    // 寶特瓶耐久／步行模式
    const intKey = p.mode + '|' + Math.ceil(run.bottle.integrity) + '|' + run.maxIntegrity;
    if (c.intKey !== intKey) {
      c.intKey = intKey;
      const onFoot = p.mode === 'onfoot';
      if (d.integrity) d.integrity.classList.toggle('onfoot', onFoot);
      if (onFoot) {
        if (d.modeLine) d.modeLine.classList.remove('hidden');
        if (d.integrityFill) d.integrityFill.style.width = '0%';
        if (d.integrityText) d.integrityText.textContent = '步行模式';
        if (d.integrity) {
          d.integrity.classList.remove('warn', 'danger');
          d.integrity.setAttribute('aria-label', '瓶身已破裂，步行模式');
        }
      } else {
        if (d.modeLine) d.modeLine.classList.add('hidden');
        const ratio = clamp(run.bottle.integrity / Math.max(1, run.maxIntegrity), 0, 1);
        if (d.integrityFill) d.integrityFill.style.width = (ratio * 100).toFixed(1) + '%';
        if (d.integrityText) d.integrityText.textContent = Math.ceil(run.bottle.integrity) + ' / ' + run.maxIntegrity;
        if (d.integrity) {
          d.integrity.classList.toggle('warn', ratio < 0.45 && ratio >= 0.22);
          d.integrity.classList.toggle('danger', ratio < 0.22);
          d.integrity.setAttribute('aria-label', '瓶身耐久 ' + Math.ceil(run.bottle.integrity) + ' / ' + run.maxIntegrity);
        }
      }
    }

    const elev = JC.elevationOf(run);
    const hm = JC.heightMeters(elev);
    if (c.height !== hm) {
      c.height = hm;
      d.heightText.textContent = '高度 ' + hm + ' / ' + JC.MAX_METERS + ' m';
    }
    const prog = clamp(elev / JC.MAX_ELEVATION, 0, 1);
    const progKey = Math.round(prog * 1000);
    if (c.prog !== progKey) {
      c.prog = progKey;
      d.progressFill.style.width = (prog * 100).toFixed(1) + '%';
      d.progressTrack.setAttribute('aria-valuenow', String(hm));
    }

    const zi = JC.zoneIndex(elev);
    if (c.zone !== zi) {
      c.zone = zi;
      d.zoneName.textContent = '第' + JC.ROMAN[zi + 1] + '幕・' + PALETTES[zi].zone;
      d.zoneSub.textContent = PALETTES[zi].subtitle;
      d.stage.dataset.act = String(zi);
    }

    if (c.dust !== run.dust) {
      c.dust = run.dust;
      d.dustText.textContent = String(run.dust);
    }
    const timer = JC.formatTime(run.elapsed);
    if (c.time !== timer) {
      c.time = timer;
      d.timerText.textContent = timer;
    }

    const onFoot = p.mode === 'onfoot';
    const down = this.isDownHeld();
    const dir = this.currentDir();
    const aiming = p.charging && dir !== 0;
    const angle = aiming ? this.getAngleState(p) : null;

    // 起跳角度指示器（只在蓄力＋按住方向時出現）
    const angleKey = p.charging ? (aiming ? (angle.mode + '|' + Math.round(angle.pct)) : 'nodir') : 'off';
    if (c.angleKey !== angleKey) {
      c.angleKey = angleKey;
      if (d.angleMeter) {
        d.angleMeter.classList.toggle('hidden', !aiming);
        if (aiming) {
          d.angleMeter.dataset.mode = angle.mode;
          if (d.angleMarker) d.angleMarker.style.left = clamp(angle.pct, 0, 100).toFixed(1) + '%';
          if (d.angleLabel) d.angleLabel.textContent = angle.label;
        }
      }
    }

    let hint;
    if (onFoot) {
      hint = this.touchMode
        ? '步行模式：找回空瓶重組　按住「跳」蓄力・放開起跳　左搖桿控制方向'
        : '步行模式：找回空瓶重組（或到營火求助）　按住空白鍵蓄力・放開起跳';
    } else if (p.charging) {
      if (aiming && down) hint = this.touchMode ? '低角度衝刺！放開「跳」起跳' : '低角度衝刺！放開跳躍鍵起跳';
      else if (aiming) hint = angle.label + (this.touchMode ? '！放開「跳」起跳　（搖桿按住方向越久越平）' : '！放開跳躍鍵起跳　（方向鍵按住越久越平）');
      else hint = this.touchMode ? '放開「跳」起跳　·　左搖桿左右拖曳選方向（按住越久越平）' : '放開跳躍鍵起跳　·　按住方向鍵越久，角度越平';
    } else if (!p.grounded && p.diving) {
      hint = '俯衝中！小心摔落傷害';
    } else if (this.touchMode) {
      hint = '按住「跳」蓄力・放開起跳　左搖桿左右拖曳方向（按住越久越平）　▼ 俯衝';
    } else {
      hint = '按住 空白鍵 / W / ↑ 蓄力，放開起跳　A D 按住越久角度越平　S 低角度／俯衝';
    }
    if (c.hint !== hint) {
      c.hint = hint;
      d.hintText.textContent = hint;
    }
  };

  Game.prototype.startCharging = function (mods) {
    const p = this.run.player;
    const run = this.run;
    const quick = mods.cat > 0 && (run.clock - p.landedAt) <= mods.fastChargeWindow;
    p.charging = true;
    p.charge = 0;
    p.fullChargeNotified = false;
    p.chargeSparkle = 0;
    p.steerHold = 0;
    p.steerDir = 0;
    p.angleProgress = 0;
    p.chargeMult = mods.chargeRateBase * (quick ? (1 + mods.fastChargeBonus) : 1);
    this.audio.chargeStart();
  };

  Game.prototype.cancelCharge = function (silent) {
    const p = this.run && this.run.player;
    if (p) {
      p.charging = false;
      p.charge = 0;
      p.chargeMult = 1;
      p.fullChargeNotified = false;
      p.chargeSparkle = 0;
      p.steerHold = 0;
      p.steerDir = 0;
      p.angleProgress = 0;
      p.lowAim = false;
    }
    this.audio.stopCharge();
  };

  // 起跳角度：蓄力期間方向鍵按得越久，角度越平；放開方向鍵會快速回復，換方向則重新計算
  Game.prototype.updateSteerHold = function (p, dir, dt) {
    if (!p.charging) {
      p.steerHold = 0;
      p.steerDir = 0;
      p.angleProgress = 0;
      return;
    }
    if (dir === 0) {
      const recover = dt * P.angleHoldTime * P.angleHoldRecover;
      p.steerHold = Math.max(0, (p.steerHold || 0) - recover);
      if (p.steerHold <= 0) p.steerDir = 0;
    } else {
      if (p.steerDir !== dir) {
        p.steerDir = dir;
        p.steerHold = 0;
      }
      p.steerHold = Math.min(P.angleHoldTime, (p.steerHold || 0) + dt);
    }
    p.angleProgress = P.angleHoldTime > 0 ? clamp(p.steerHold / P.angleHoldTime, 0, 1) : 1;
  };

  Game.prototype.getAngleState = function (p) {
    if (p.lowAim) return { mode: 'low', label: '低角度衝刺', pct: 100 };
    const t = clamp(p.angleProgress || 0, 0, 1);
    if (t < 1 / 3) return { mode: 'steep', label: '陡跳', pct: t * 100 };
    if (t < 2 / 3) return { mode: 'mid', label: '標準', pct: t * 100 };
    return { mode: 'flat', label: '低平', pct: t * 100 };
  };

  Game.prototype.onJumpDown = function (mods) {
    const run = this.run;
    const p = run.player;
    if (p.grounded) {
      if (p.landStun <= 0 && !p.charging) this.startCharging(mods);
      return;
    }
    // 蹬牆：需裝備蹬牆術、貼牆、朝牆推、且這次觸牆尚未用過
    if (mods.wallLeap && p.touchingWall !== 0 && p.wallJumpLockedWall !== p.touchingWall &&
        this.currentDir() === p.touchingWall) {
      this.doWallJump(mods);
      return;
    }
    // 二段跳
    if (p.airJumpsLeft > 0) {
      p.airJumpsLeft--;
      this.doAirJump(mods);
    }
  };

  Game.prototype.onJumpUp = function (mods) {
    const p = this.run.player;
    if (p.charging) this.launchFromCharge(mods);
  };

  Game.prototype.launchFromCharge = function (mods) {
    const run = this.run;
    const p = run.player;
    const power = clamp(p.charge, 0, 1);
    const dir = this.currentDir();
    const low = p.mode === 'bottle' && dir !== 0 && this.isDownHeld();
    const angleT = dir !== 0 ? clamp(p.angleProgress || 0, 0, 1) : 0;
    let vFactor = 1, hFactor = 1;
    if (dir !== 0) {
      if (low) {
        vFactor = P.lowAngleVerticalFactor;
        hFactor = P.lowAngleHorizontalFactor;
      } else {
        vFactor = JC.lerp(P.steepVerticalFactor, P.shallowVerticalFactor, angleT);
        hFactor = JC.lerp(P.steepHorizontalFactor, P.shallowHorizontalFactor, angleT);
      }
    }
    let v0 = (P.minJumpSpeed + (mods.maxJump - P.minJumpSpeed) * power) * vFactor;
    let hv = (mods.hMin + (mods.hMax - mods.hMin) * power) * hFactor;

    p.vx = dir * hv;
    p.vy = -v0;
    p.grounded = false;
    p.platform = null;
    p.touchingWall = 0;
    p.wallJumpLockedWall = 0;
    p.airJumpsLeft = mods.doubleJumps;
    p.bounceReady = true;
    p.landStun = 0;
    p.squash = 0;
    p.lastJumpPower = power;
    p.airPeakY = p.y;
    p.diving = false;
    p.lowLaunch = low;
    p.launchAngleT = angleT;
    p.launchHFactor = dir !== 0 ? hFactor : 1;
    p.launchVFactor = vFactor;
    p.lowAim = false;
    if (dir !== 0) p.facing = dir;
    run.jumps++;

    this.cancelCharge();
    this.audio.jump(power);
    this.spawnJumpDust(p.x, p.y, dir, power, this.getPalette());
    if (low) {
      // 低角度衝刺的額外噴射火花
      this.makeBurst(p.x - dir * 12, p.y - 8, 10, {
        type: 'spark', jitterX: 4, jitterY: 6,
        angle: dir > 0 ? Math.PI : 0, spread: 0.8,
        speedMin: 70, speedMax: 200, gravity: 60, drag: 1.2,
        lifeMin: 0.22, lifeMax: 0.45, sizeMin: 2.4, sizeMax: 4.2,
        colors: ['#9fe9ff', '#d9fbff', '#58bcff'], alpha: 0.9
      });
    }
  };

  Game.prototype.doAirJump = function (mods) {
    const run = this.run;
    const p = run.player;
    const dir = this.currentDir();
    p.vx = dir * mods.hMax * P.airJumpPower;
    p.vy = -mods.maxJump * P.airJumpPower;
    if (dir !== 0) p.facing = dir;
    p.landStun = 0;
    p.squash = 0;
    p.diving = false;
    p.lowLaunch = false;
    p.launchAngleT = 0;
    p.launchHFactor = 1;
    if (p.airPeakY == null || p.y < p.airPeakY) p.airPeakY = p.y;
    run.jumps++;
    this.audio.doubleJump();
    this.spawnRiseRing(p.x, p.y - 8, this.getPalette().accent, 12, 30);
  };

  Game.prototype.doWallJump = function (mods) {
    const run = this.run;
    const p = run.player;
    const wall = p.touchingWall;
    const away = -wall;
    p.vx = away * P.wallJumpSpeedX;
    p.vy = -P.wallJumpSpeedY;
    p.facing = away;
    p.wallJumpLockedWall = wall;
    p.touchingWall = 0;
    p.bounceReady = true;
    p.landStun = 0;
    p.squash = 0;
    p.diving = false;
    p.lowLaunch = false;
    p.launchAngleT = 0;
    p.launchHFactor = 1;
    if (p.airPeakY == null || p.y < p.airPeakY) p.airPeakY = p.y;
    run.jumps++;
    this.audio.wallJump();
    const pal = this.getPalette();
    const wx = wall < 0 ? V.wallLeft + 2 : V.wallRight - 2;
    this.makeBurst(wx, p.y - 20, 7, {
      type: 'dot', speedMin: 30, speedMax: 120, lifeMin: 0.22, lifeMax: 0.45,
      sizeMin: 1.8, sizeMax: 4, colors: [pal.platformEdge, pal.accent],
      gravity: 160, angle: away > 0 ? -0.9 : Math.PI + 0.9, spread: 1.2, alpha: 0.75
    });
  };

  Game.prototype.updateAir = function (p, run, mods, dt) {
    const dir = this.currentDir();
    const maxSpd = mods.hMax * Math.max(P.airMaxFactor, p.launchHFactor || 1);
    if (dir !== 0) {
      // 逆向噴射：按住與當前速度相反的方向時，加速更強（更容易煞停／回頭）
      const reversing = p.vx * dir < -15;
      const acc = mods.airAccel * (reversing ? P.reverseThrustFactor : 1);
      p.vx = clamp(p.vx + dir * acc * dt, -maxSpd, maxSpd);
      p.facing = dir;
    }

    if (p.airPeakY == null) p.airPeakY = p.y;

    // 寶特瓶限定：按住 S／↓ 俯衝
    // 一般跳躍：離地後一按就俯衝（回饋更即時）；低角度衝刺則保留門檻，避免按住 S 起跳時馬上被俯衝吃掉
    const wantDive = p.mode === 'bottle' && this.isDownHeld() && (p.vy > -140 || !p.lowLaunch);
    if (wantDive) {
      p.diving = true;
      p.vy = Math.min(P.diveMaxFallSpeed, p.vy + P.diveAccel * dt);
    } else {
      p.diving = false;
      let g = P.gravity;
      if (p.vy > 0 && this.input.jumpHeld && mods.glideReduction > 0) {
        g *= (1 - mods.glideReduction);
      }
      p.vy = Math.min(P.maxFallSpeed, p.vy + g * dt);
    }
    if (p.diving) {
      p.diveTrail -= dt;
      if (p.diveTrail <= 0) {
        p.diveTrail = 0.035;
        this.spawnDiveSpark(p);
      }
    }

    const prevFeet = p.y;
    const halfW = P.wallTouchHalfWidth;
    const minX = V.wallLeft + halfW;
    const maxX = V.wallRight - halfW;

    p.x += p.vx * dt;
    let touch = 0;
    if (p.x <= minX) {
      p.x = minX;
      if (p.vx < 0) p.vx = 0;
      touch = -1;
    } else if (p.x >= maxX) {
      p.x = maxX;
      if (p.vx > 0) p.vx = 0;
      touch = 1;
    }
    p.touchingWall = touch;
    if (touch === 0) p.wallJumpLockedWall = 0;

    p.y += p.vy * dt;
    if (p.y < p.airPeakY) p.airPeakY = p.y;

    if (p.vy >= 0) {
      let land = null;
      const platforms = run.platforms;
      for (let i = 0; i < platforms.length; i++) {
        const pl = platforms[i];
        if (pl.broken) continue;
        if (prevFeet <= pl.y + 0.001 && p.y >= pl.y) {
          if (p.x + P.footHalfWidth > pl.x - pl.w / 2 + 2 && p.x - P.footHalfWidth < pl.x + pl.w / 2 - 2) {
            if (!land || pl.y < land.y) land = pl;
          }
        }
      }
      if (land) this.onLand(land, run, mods, p.vy);
    }
  };

  Game.prototype.isSupported = function (p, g) {
    if (!g || g.broken) return false;
    return p.x + P.footHalfWidth > g.x - g.w / 2 + 2 && p.x - P.footHalfWidth < g.x + g.w / 2 - 2;
  };

  Game.prototype.onThorns = function (pl, x) {
    const th = pl.thorns;
    if (!th) return false;
    return x + P.footHalfWidth * 0.55 > th.x1 && x - P.footHalfWidth * 0.55 < th.x2;
  };

  Game.prototype.onLand = function (pl, run, mods, impact) {
    const p = run.player;
    const pal = this.getPalette();
    const peakY = p.airPeakY == null ? p.y : p.airPeakY;
    const fallDist = Math.max(0, pl.y - peakY);
    const wasDiving = !!p.diving;
    p.lastFall = fallDist;

    p.y = pl.y;
    p.vy = 0;
    p.grounded = true;
    p.platform = pl;
    p.touchingWall = 0;
    p.wallJumpLockedWall = 0;
    p.airJumpsLeft = mods.doubleJumps;
    p.diving = false;
    p.lowLaunch = false;
    p.lowAim = false;
    p.launchAngleT = 0;
    p.launchHFactor = 1;
    p.steerHold = 0;
    p.steerDir = 0;
    p.angleProgress = 0;
    if (p.charging) this.cancelCharge();

    // 荊棘：無敵時可安全穿過
    if (pl.thorns && p.invuln <= 0 && this.onThorns(pl, p.x)) {
      p.airPeakY = null;
      this.hitThorns(pl, run, mods);
      return;
    }

    // 彈簧鞋：從高處重摔時自動反彈（每次離地一次）
    if (mods.bouncy && p.bounceReady && impact >= P.bouncyMinImpact) {
      const effFall = fallDist + (wasDiving ? R.diveFallBonus : 0);
      const bTier = JC.fallTier(effFall);
      const bounceSpeed = clamp(impact * P.bouncyRestitution, P.bouncyMinSpeed, mods.maxJump);
      p.grounded = false;
      p.platform = null;
      p.vy = -bounceSpeed;
      p.vx *= P.bouncyHorizKeep;
      p.bounceReady = false;
      p.landStun = 0;
      p.airJumpsLeft = mods.doubleJumps;
      p.squash = 1;
      p.airPeakY = p.y;
      this.audio.bounce();
      if (bTier.level >= 2) {
        this.audio.land(impact, bTier.level);
        this.spawnFallEffects(p.x, p.y, effFall, impact, bTier, pal, wasDiving);
        this.landFlash = Math.max(this.landFlash, bTier.level >= 3 ? 0.3 + 0.1 * bTier.level : 0);
      } else {
        this.spawnBounce(p.x, p.y, pal);
      }
      this.cam.shake = Math.max(this.cam.shake, Math.max(4.5, bTier.shake));
      return;
    }

    // 正常落地：依摔落高度分級，觸發不同特效、鏡頭震動與瓶身損傷
    p.bounceReady = true;
    const effFall = fallDist + (wasDiving ? R.diveFallBonus : 0);
    const tier = JC.fallTier(effFall);
    const rawStun = clamp((impact - P.landStunMinImpact) * P.landStunPerSpeed, 0, P.landStunMax);
    p.landStun = rawStun * mods.landStunMult;
    p.landedAt = run.clock;
    p.squash = clamp(0.22 + impact / 2300 + tier.level * 0.05, 0.22, 1);
    p.lastImpact = impact;
    p.airPeakY = null;

    this.audio.land(impact, tier.level);
    this.spawnFallEffects(p.x, p.y, effFall, impact, tier, pal, wasDiving);
    this.cam.shake = Math.max(this.cam.shake, tier.shake);
    if (tier.level >= 3) this.landFlash = Math.max(this.landFlash, 0.28 + 0.13 * tier.level + (wasDiving ? 0.12 : 0));

    let bottleBroke = false;
    if (p.mode === 'bottle' && tier.dmg > 0) {
      const dmg = Math.round(tier.dmg * mods.fallDamageMult * mods.bottleDamageMult);
      if (dmg > 0) bottleBroke = this.damageBottle(dmg, 'fall');
      if (run.finished) return;
    }

    if (pl.kind === 'ground' && impact > 950 && run.maxElevation > 700 && !bottleBroke) {
      this.showToast('掉回山腳了……調整蓄力，再爬一次！', 1900);
    }

    if (pl.kind === 'camp' && !pl.activated) {
      this.activateCamp(pl);
      return;
    }
    if (pl.kind === 'goal') {
      this.finishRun('victory');
    }
  };

  // 落地特效依摔落分級（0～5）逐級增強
  Game.prototype.spawnFallEffects = function (x, y, fallDist, impact, tier, pal, diving) {
    const lv = tier.level;
    // 基本塵土：越高越多、越快
    this.makeBurst(x, y - 1, 3 + lv * 4 + Math.min(5, Math.floor(impact / 420)), {
      type: 'dot', jitterX: 10 + lv * 2, jitterY: 1,
      angle: -Math.PI / 2, spread: Math.PI * 1.08,
      speedMin: 22, speedMax: 70 + lv * 36,
      lifeMin: 0.2, lifeMax: 0.44 + lv * 0.05,
      sizeMin: 1.8, sizeMax: 4.2 + lv * 0.35,
      colors: diving
        ? ['#bfefff', pal.platformEdge, pal.accent]
        : [pal.platformEdge, pal.platformTop, pal.platformSide, pal.accent],
      gravity: 130 + lv * 24, drag: 1.6, alpha: 0.58
    });
    // 衝擊波圓環：Lv.1 起出現
    if (lv >= 1) {
      this.addParticle({
        type: 'ring', x: x, y: y - 4, vx: 0, vy: 0, gravity: 0,
        life: 0.26 + lv * 0.035, maxLife: 0.26 + lv * 0.035,
        size: 9 + lv * 3.5, grow: 22 + lv * 22,
        color: lv >= 3 ? pal.accent : pal.platformEdge,
        alpha: 0.55 + lv * 0.07
      });
      if (diving) {
        this.addParticle({
          type: 'ring', x: x, y: y - 4, vx: 0, vy: 0, gravity: 0,
          life: 0.3, maxLife: 0.3, size: 8, grow: 46, color: '#9fe9ff', alpha: 0.85
        });
      }
    }
    // Lv.2 以上：水平衝擊火花 + 浮動字（重摔！）
    if (lv >= 2) {
      this.makeBurst(x, y - 4, 5 + lv * 2, {
        type: 'spark', jitterX: 6, jitterY: 2,
        angle: -Math.PI / 2, spread: Math.PI * 1.35,
        speedMin: 90 + lv * 16, speedMax: 190 + lv * 32,
        gravity: 420, drag: 0.8,
        lifeMin: 0.22, lifeMax: 0.42 + lv * 0.03,
        sizeMin: 2.2, sizeMax: 4.4,
        colors: lv >= 4 ? ['#ff9b7a', '#ffd27a', '#fff0c8'] : [pal.accent, pal.platformEdge, '#ffffff'],
        alpha: 0.9
      });
      this.addParticle({
        type: 'text', x: x, y: y - 52 - lv * 3, vx: 0, vy: -34, gravity: 0, drag: 0.8,
        life: 0.9, maxLife: 0.9, size: 15 + lv * 1.5,
        color: lv >= 4 ? '#ff9c84' : (lv === 3 ? '#ffc46b' : '#ffe28a'),
        alpha: 1, text: tier.label
      });
    }
    // Lv.3 以上：星芒與第二道衝擊環
    if (lv >= 3) {
      this.addParticle({
        type: 'ring', x: x, y: y - 6, vx: 0, vy: 0, gravity: 0,
        life: 0.42 + lv * 0.03, maxLife: 0.42 + lv * 0.03,
        size: 16 + lv * 2, grow: 78 + lv * 22, color: lv >= 4 ? '#ffb36b' : pal.accent, alpha: 0.72
      });
      this.makeBurst(x, y - 8, 7 + lv * 2, {
        type: 'star', jitterX: 14, jitterY: 4,
        angle: -Math.PI / 2, spread: Math.PI * 1.3,
        speedMin: 70, speedMax: 180 + lv * 24, gravity: 330, drag: 0.7,
        lifeMin: 0.35, lifeMax: 0.72, sizeMin: 2.8, sizeMax: 5.2 + lv * 0.3,
        colors: lv >= 4 ? ['#ffb36b', '#ffe08a', '#fff6d8'] : [pal.accent, '#fff3cf', pal.platformEdge],
        alpha: 0.92, rotSpeed: 3
      });
    }
    // Lv.4 以上：更大範圍的塵爆（天崩地裂）
    if (lv >= 4) {
      this.makeBurst(x, y - 6, 14 + lv * 2, {
        type: 'dot', jitterX: 20, jitterY: 4,
        angle: -Math.PI / 2, spread: Math.PI * 1.5,
        speedMin: 60, speedMax: 160 + lv * 28, gravity: 240, drag: 1.1,
        lifeMin: 0.35, lifeMax: 0.7, sizeMin: 2.4, sizeMax: 5.6,
        colors: diving ? ['#bfefff', '#8fdcf5', '#ffffff'] : [pal.platformEdge, pal.accent, '#ffd6a0'],
        alpha: 0.7
      });
    }
  };

  Game.prototype.spawnDiveSpark = function (p) {
    this.makeBurst(p.x, p.y - 30, 1, {
      type: 'spark', jitterX: 11, jitterY: 16,
      angle: -Math.PI / 2, spread: 1.7,
      speedMin: 40, speedMax: 115, gravity: -40, drag: 1.2,
      lifeMin: 0.18, lifeMax: 0.32, sizeMin: 2.2, sizeMax: 3.8,
      colors: ['#9fe9ff', '#d9fbff', '#58bcff'], alpha: 0.85
    });
    this.makeBurst(p.x, p.y - 20, 1, {
      type: 'dot', jitterX: 8, jitterY: 6,
      angle: -Math.PI / 2, spread: 1.2,
      speedMin: 10, speedMax: 50, gravity: -30,
      lifeMin: 0.18, lifeMax: 0.3, sizeMin: 1.5, sizeMax: 3,
      colors: ['#9fe9ff', '#e6fcff'], alpha: 0.75
    });
  };

  // 瓶身受到傷害；歸零時破裂。回傳「這次是否剛好破裂」
  Game.prototype.damageBottle = function (amount, source) {
    const run = this.run;
    const p = run.player;
    if (!run || run.finished || p.mode !== 'bottle' || amount <= 0) return false;
    run.bottle.integrity = Math.max(0, run.bottle.integrity - amount);
    this.addParticle({
      type: 'text', x: p.x + rnd(-8, 8), y: p.y - 62, vx: 0, vy: -42, gravity: 0, drag: 0.8,
      life: 0.85, maxLife: 0.85, size: 14, color: '#ffb0a0', alpha: 0.95,
      text: '-' + amount + ' 瓶身'
    });
    this.makeBurst(p.x, p.y - 30, 4, {
      type: 'spark', jitterX: 8, jitterY: 12,
      speedMin: 30, speedMax: 110, gravity: 240, drag: 0.8,
      lifeMin: 0.2, lifeMax: 0.42, sizeMin: 2, sizeMax: 3.6,
      colors: ['#9fe9ff', '#ffffff'], alpha: 0.85
    });
    this.hudCache = {};
    if (run.bottle.integrity <= 0) {
      this.breakBottle(source || 'impact');
      return true;
    }
    this.renderHud(true);
    return false;
  };

  // 瓶身破裂：駕駛員掉出來變成第一版人物，能力膠囊與空瓶噴出，可撿回
  Game.prototype.breakBottle = function (cause) {
    const run = this.run;
    const p = run.player;
    if (!run || run.finished || p.mode !== 'bottle') return;
    const rng = run.draftRng || JC.makeRng(run.seed || 1);

    p.mode = 'onfoot';
    p.diving = false;
    p.lowLaunch = false;
    p.lowAim = false;
    p.charging = false;
    p.charge = 0;
    p.chargeMult = 1;
    p.fullChargeNotified = false;
    if (p.airPeakY == null) p.airPeakY = p.y;
    this.audio.stopCharge();

    run.breakCount++;
    run.bottle.integrity = 0;

    // 把目前所有能力變成膠囊噴出（能力立刻失效，撿回後才恢復）
    const boons = JC.boonSummary(run);
    for (let k = 0; k < JC.BOON_ORDER.length; k++) run.boons[JC.BOON_ORDER[k]] = 0;
    boons.forEach(function (b, i) {
      const dir = (i % 2 === 0) ? -1 : 1;
      run.ejecta.push({
        type: 'boon', boonId: b.id, level: b.level, rarity: b.rarity,
        x: p.x + rng.range(-8, 8), y: p.y - 34,
        vx: dir * rng.range(70, 185), vy: -rng.range(330, 560),
        rot: rng.range(-0.5, 0.5), rotSpeed: rng.range(-2.5, 2.5),
        landed: false, platformIndex: -1, phase: rng.range(0, TAU),
        pickupDelay: R.ejectaPickupDelay
      });
    });
    // 空瓶往遠離最近塔壁的方向噴出，確保需要離開原地去撿，不會立刻自動重組
    const awayWall = p.x >= V.width / 2 ? -1 : 1;
    run.ejecta.push({
      type: 'bottle',
      x: p.x + rng.range(-8, 8), y: p.y - 46,
      vx: awayWall * rng.range(155, 235), vy: -rng.range(430, 540),
      rot: rng.range(-0.4, 0.4), rotSpeed: rng.range(-2.2, 2.2),
      landed: false, platformIndex: -1, phase: rng.range(0, TAU),
      pickupDelay: R.ejectaPickupDelay
    });

    const mods = this.getMods();
    run.maxHp = mods.maxHp;
    if (run.hp > run.maxHp) run.hp = run.maxHp;
    if (run.hp < 1) run.hp = 1;
    run.maxIntegrity = mods.maxIntegrity;

    const pal = this.getPalette();
    this.addParticle({
      type: 'ring', x: p.x, y: p.y - 28, vx: 0, vy: 0, gravity: 0,
      life: 0.58, maxLife: 0.58, size: 18, grow: 118, color: '#bff4ff', alpha: 0.95
    });
    this.addParticle({
      type: 'ring', x: p.x, y: p.y - 28, vx: 0, vy: 0, gravity: 0,
      life: 0.42, maxLife: 0.42, size: 8, grow: 66, color: '#ffffff', alpha: 0.9
    });
    this.makeBurst(p.x, p.y - 28, 26, {
      type: 'spark', jitterX: 12, jitterY: 16,
      speedMin: 70, speedMax: 300, gravity: 520, drag: 0.6,
      lifeMin: 0.35, lifeMax: 0.82, sizeMin: 2.5, sizeMax: 5.2,
      colors: ['#bff4ff', '#8fe3f5', '#ffffff', '#ffd37a'], alpha: 0.95
    });
    this.makeBurst(p.x, p.y - 26, 12, {
      type: 'star', jitterX: 10, jitterY: 14,
      speedMin: 50, speedMax: 190, gravity: 160, drag: 1,
      lifeMin: 0.4, lifeMax: 0.82, sizeMin: 3, sizeMax: 6,
      colors: ['#bff4ff', '#e9fbff', '#ffd37a'], alpha: 0.95, rotSpeed: 4
    });
    this.cam.shake = Math.max(this.cam.shake, 7.5);
    this.hurtFlash = Math.max(this.hurtFlash, 0.32);
    if (typeof this.audio.bottleBreak === 'function') this.audio.bottleBreak(); else this.audio.crumble();
    this.showToast('💥 瓶身破裂！人物掉了出來——撿回空瓶重組，或到營火求助', 3800);
    this.hudCache = {};
    this.renderHud(true);
  };

  // 撿回空瓶或營火求助時重組寶特瓶
  Game.prototype.rebuildBottle = function (atCamp, silent) {
    const run = this.run;
    const p = run.player;
    if (!run || run.finished || p.mode === 'bottle') return;
    p.mode = 'bottle';
    p.diving = false;
    p.lowLaunch = false;
    p.lowAim = false;
    p.charging = false;
    p.charge = 0;
    p.airPeakY = null;
    const mods = this.getMods();
    run.maxHp = mods.maxHp;
    run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
    run.maxIntegrity = mods.maxIntegrity;
    const ratio = atCamp ? Math.max(mods.rebuildRatio, R.bottleRebuildRatio) : mods.rebuildRatio;
    run.bottle.integrity = clamp(Math.round(run.maxIntegrity * ratio), 1, run.maxIntegrity);
    run.rebuildCount++;
    p.airJumpsLeft = mods.doubleJumps;
    p.bounceReady = true;
    p.invuln = Math.max(p.invuln, 0.9);
    p.landStun = 0;

    this.addParticle({
      type: 'ring', x: p.x, y: p.y - 30, vx: 0, vy: 0, gravity: 0,
      life: 0.5, maxLife: 0.5, size: 14, grow: 78, color: '#9fe9ff', alpha: 0.95
    });
    this.makeBurst(p.x, p.y - 28, 12, {
      type: 'star', jitterX: 12, jitterY: 16,
      speedMin: 40, speedMax: 140, gravity: 60, drag: 1,
      lifeMin: 0.35, lifeMax: 0.65, sizeMin: 2.8, sizeMax: 5.4,
      colors: ['#bff4ff', '#ffe58a', '#ffffff'], alpha: 0.95, rotSpeed: 3
    });
    this.audio.bounce();
    if (!silent) {
      this.showToast('🧴 寶特瓶重組完成！耐久 ' + run.bottle.integrity + ' / ' + run.maxIntegrity + '　已撿回的能力恢復生效', 3000);
    }
    this.hudCache = {};
    this.renderHud(true);
  };

  Game.prototype.repairBottle = function (amount, silent) {
    const run = this.run;
    const p = run.player;
    if (!run || p.mode !== 'bottle' || amount <= 0) return 0;
    const before = run.bottle.integrity;
    run.bottle.integrity = clamp(before + amount, 0, run.maxIntegrity);
    const gained = Math.round(run.bottle.integrity - before);
    if (gained > 0) {
      this.addParticle({
        type: 'text', x: p.x + rnd(-6, 6), y: p.y - 64, vx: 0, vy: -40, gravity: 0, drag: 0.8,
        life: 0.85, maxLife: 0.85, size: 14, color: '#9ff0d0', alpha: 0.95, text: '+' + gained + ' 瓶身'
      });
      this.hudCache = {};
      if (!silent) this.renderHud(true);
    }
    return gained;
  };

  Game.prototype.hitThorns = function (pl, run, mods) {
    const p = run.player;
    const th = pl.thorns;
    const away = th.side === -1 ? 1 : -1;
    p.grounded = false;
    p.platform = null;
    p.vy = -P.thornKnockUp;
    p.vx = away * P.thornKnockSide;
    p.facing = away;
    p.airJumpsLeft = mods.doubleJumps;
    p.bounceReady = true;
    p.landStun = 0;
    p.squash = 0;
    p.diving = false;
    p.lowLaunch = false;
    p.lowAim = false;
    p.launchAngleT = 0;
    p.launchHFactor = 1;
    p.y -= 1.5;
    p.airPeakY = p.y;
    this.spawnThornBurst(p.x, p.y - 2, this.getPalette());
    this.damagePlayer(1, 'thorn');
  };

  Game.prototype.damagePlayer = function (amount, source) {
    const run = this.run;
    if (!run || run.finished) return false;
    const p = run.player;
    if (p.invuln > 0) return false;
    const mods = this.getMods();

    run.hp = Math.max(0, run.hp - amount);
    p.hitsTaken += amount;
    p.invuln = P.thornInvulnTime;
    this.hurtFlash = 1;
    this.cam.shake = Math.max(this.cam.shake, 5.5);
    this.cancelCharge();
    this.audio.hurt();
    this.spawnHurtParticles(p.x, p.y - 22, this.getPalette());

    // 荊棘同時損傷瓶身
    let bottleDmg = 0;
    if (source === 'thorn' && p.mode === 'bottle') {
      bottleDmg = Math.max(1, Math.round(R.thornBottleDamage * mods.bottleDamageMult));
      run.bottle.integrity = Math.max(0, run.bottle.integrity - bottleDmg);
    }

    if (run.hp <= 0) {
      if (mods.phoenix && !run.phoenixUsed) {
        run.phoenixUsed = true;
        run.hp = 1;
        p.invuln = P.phoenixInvulnTime;
        p.grounded = false;
        p.platform = null;
        p.vy = -P.phoenixLaunch;
        p.vx = 0;
        p.charging = false;
        p.charge = 0;
        p.bounceReady = true;
        p.airJumpsLeft = mods.doubleJumps;
        p.landStun = 0;
        p.diving = false;
        p.lowLaunch = false;
        p.airPeakY = p.y;
        this.audio.phoenix();
        this.spawnPhoenixBurst(p.x, p.y - 22, this.getPalette());
        this.cam.shake = 8;
        this.showToast('🔥 不死鳥之心發動！以 1 點生命重生', 2600);
        if (bottleDmg > 0 && run.bottle.integrity <= 0 && p.mode === 'bottle') this.breakBottle('thorn');
        this.hudCache = {};
        this.renderHud(true);
        return true;
      }
      run.hp = 0;
      this.hudCache = {};
      this.renderHud(true);
      this.finishRun('dead');
      return true;
    }

    if (bottleDmg > 0) {
      if (run.bottle.integrity <= 0 && p.mode === 'bottle') {
        this.breakBottle('thorn');
      } else {
        this.addParticle({
          type: 'text', x: p.x + rnd(-8, 8), y: p.y - 66, vx: 0, vy: -42, gravity: 0, drag: 0.8,
          life: 0.85, maxLife: 0.85, size: 14, color: '#ffb0a0', alpha: 0.95,
          text: '-' + bottleDmg + ' 瓶身'
        });
      }
    }
    this.hudCache = {};
    this.renderHud(true);
    return true;
  };

  // 噴出物（能力膠囊／空瓶）的簡易物理：拋出、落地、可被撿回
  Game.prototype.updateEjecta = function (run, dt) {
    const list = run.ejecta;
    if (!list || !list.length) return;
    const platforms = run.platforms;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.pickupDelay > 0) e.pickupDelay = Math.max(0, e.pickupDelay - dt);
      if (e.landed) {
        const pl = platforms[e.platformIndex];
        if (!pl || pl.broken) {
          e.landed = false; e.platformIndex = -1; e.vy = 0;
        } else {
          if (pl.type === 'moving') {
            const dx = pl.x - (pl.prevX === undefined ? pl.x : pl.prevX);
            e.x += dx;
            if (Math.abs(e.x - pl.x) > pl.w / 2 - 4) { e.landed = false; e.platformIndex = -1; e.vy = 0; }
          }
          continue;
        }
      }
      const prevY = e.y;
      e.vy = Math.min(1500, (e.vy || 0) + R.ejectaGravity * dt);
      e.x += (e.vx || 0) * dt;
      e.y += e.vy * dt;
      e.rot = (e.rot || 0) + (e.rotSpeed || 0) * dt;
      const minX = V.wallLeft + 22, maxX = V.wallRight - 22;
      if (e.x < minX) { e.x = minX; e.vx = Math.abs(e.vx) * 0.45; }
      else if (e.x > maxX) { e.x = maxX; e.vx = -Math.abs(e.vx) * 0.45; }
      if (e.vy > 0) {
        let landIdx = -1;
        let bestY = Infinity;
        for (let k = 0; k < platforms.length; k++) {
          const pl = platforms[k];
          if (pl.broken) continue;
          if (prevY <= pl.y + 0.01 && e.y >= pl.y &&
              e.x > pl.x - pl.w / 2 + 8 && e.x < pl.x + pl.w / 2 - 8) {
            if (pl.y < bestY) { bestY = pl.y; landIdx = k; }
          }
        }
        if (landIdx >= 0) {
          const pl = platforms[landIdx];
          e.y = pl.y; e.vy = 0; e.vx = 0; e.rot = 0;
          e.landed = true; e.platformIndex = landIdx;
        }
      }
    }
  };

  Game.prototype.collectEjecta = function (run, mods) {
    const list = run.ejecta;
    if (!list || !list.length) return;
    const p = run.player;
    const cx = p.x, cy = p.y - 24;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.pickupDelay > 0) continue;
      const radius = mods.ejectaPickupRadius + (e.type === 'bottle' ? 10 : 0);
      const dx = e.x - cx;
      const dy = (e.y - 18) - cy;
      if (dx * dx + dy * dy > radius * radius) continue;

      if (e.type === 'bottle') {
        list.splice(i, 1);
        this.rebuildBottle(false, false);
        if (this.state !== 'playing') return;
        continue;
      }

      const bId = e.boonId;
      const lvl = e.level;
      const info = JC.BOONS[bId];
      list.splice(i, 1);
      if (!info) continue;
      const cur = run.boons[bId] || 0;
      if (lvl <= cur) continue;
      run.boons[bId] = lvl;
      const m2 = this.getMods();
      if (bId === 'iron_heart') {
        run.maxHp = m2.maxHp;
        run.hp = Math.min(run.maxHp, run.hp + (lvl - cur));
      }
      run.maxHp = m2.maxHp;
      run.maxIntegrity = m2.maxIntegrity;
      run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
      if (p.mode === 'bottle') {
        if (bId === 'bottle_saver') run.bottle.integrity += 15 * (lvl - cur);
        run.bottle.integrity = clamp(run.bottle.integrity + m2.capsuleRepair, 0, run.maxIntegrity);
      }
      run.dust += m2.capsuleDust;
      run.capsulesRecovered++;

      const col = info.rarity === 'rare' ? '#ffd37a' : '#8fe3c0';
      this.addParticle({
        type: 'ring', x: e.x, y: e.y - 18, vx: 0, vy: 0, gravity: 0,
        life: 0.34, maxLife: 0.34, size: 10, grow: 34, color: col, alpha: 0.9
      });
      this.makeBurst(e.x, e.y - 18, 8, {
        type: 'star', jitterX: 4, jitterY: 4,
        speedMin: 40, speedMax: 140, gravity: -30, drag: 1,
        lifeMin: 0.35, lifeMax: 0.65, sizeMin: 2.5, sizeMax: 5,
        colors: [col, '#fff3d6', this.getPalette().accent], alpha: 0.95, rotSpeed: 3
      });
      this.audio.coin();
      this.showToast('取回能力：' + info.icon + ' ' + info.name + ' Lv.' + lvl +
        (m2.capsuleDust > 0 ? '（+' + m2.capsuleDust + ' 星塵）' : ''), 2000);
      this.hudCache = {};
      this.renderHud(true);
    }
  };

  // ── 模擬主步進 ────────────────────────────────────────────────
  Game.prototype.step = function (dt) {
    const run = this.run;
    if (!run) return;
    this.advance(dt);
    if (!this.run) return;
    const p = run.player;
    const maxCam = Math.max(0, run.tower.worldH - V.height);
    const target = clamp(p.y - V.height * 0.60, 0, maxCam);
    this.cam.y += (target - this.cam.y) * (1 - Math.exp(-7.5 * dt));
    this.cam.y = clamp(this.cam.y, 0, maxCam);
    this.cam.shake = Math.max(0, this.cam.shake - dt * (8 + this.cam.shake * 7));
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    this.landFlash = Math.max(0, this.landFlash - dt * 3.2);
  };

  Game.prototype.advance = function (dt) {
    const run = this.run;
    const p = run.player;
    if (run.finished) return;

    run.clock += dt;
    run.elapsed += dt;
    this.updateParticles(dt);

    let mods = this.getMods();
    const platforms = run.platforms;

    // 1. 移動平台
    for (let i = 0; i < platforms.length; i++) {
      const pl = platforms[i];
      if (pl.type !== 'moving') continue;
      pl.prevX = pl.x;
      pl.x = pl.baseX + Math.sin(pl.movePhase + run.clock * pl.moveSpeed) * pl.moveRange;
      const dx = pl.x - pl.prevX;
      if (p.grounded && p.platform === pl) {
        p.x = clamp(p.x + dx, V.wallLeft + P.wallTouchHalfWidth, V.wallRight - P.wallTouchHalfWidth);
      }
    }

    // 2. 碎裂平台
    for (let i = 0; i < platforms.length; i++) {
      const pl = platforms[i];
      if (pl.type !== 'crumble') continue;
      if (pl.appear > 0) pl.appear = Math.max(0, pl.appear - dt * 2.4);
      if (pl.broken) {
        pl.respawnTimer -= dt;
        if (pl.respawnTimer <= 0) {
          pl.broken = false;
          pl.standTimer = 0;
          pl.appear = 1;
        }
      } else if (p.grounded && p.platform === pl && this.isSupported(p, pl)) {
        pl.standTimer += dt;
        if (pl.standTimer >= R.crumbleDelay) {
          pl.broken = true;
          pl.standTimer = 0;
          pl.respawnTimer = R.crumbleRespawn;
          pl.appear = 0;
          if (p.grounded && p.platform === pl) {
            p.grounded = false;
            p.platform = null;
            p.vx = 0;
            p.vy = 0;
            p.airPeakY = p.y;
            p.diving = false;
            this.cancelCharge();
          }
          this.audio.crumble();
          this.cam.shake = Math.max(this.cam.shake, 5);
          this.spawnCrumbleDebris(pl, this.getPalette());
        }
      } else {
        pl.standTimer = Math.max(0, pl.standTimer - dt * 2.2);
      }
    }

    // 2.5 噴出物（能力膠囊與空瓶）的拋物線與落地
    this.updateEjecta(run, dt);

    // 3. 計時器
    p.invuln = Math.max(0, p.invuln - dt);
    p.squash = Math.max(0, p.squash - dt * 6.5);
    if (p.landStun > 0) p.landStun = Math.max(0, p.landStun - dt);

    // 3.5 起跳角度：蓄力時方向鍵按得越久，角度越平
    if (p.grounded && p.charging) this.updateSteerHold(p, this.currentDir(), dt);

    // 4. 跳躍事件佇列（維持按下 → 放開的順序）
    const events = this.jumpEvents;
    this.jumpEvents = [];
    for (let i = 0; i < events.length; i++) {
      if (this.state !== 'playing' || run.finished) break;
      if (events[i].type === 'down') this.onJumpDown(mods);
      else this.onJumpUp(mods);
    }
    if (this.state !== 'playing' || run.finished) return;

    // 5. 站穩／支撐檢查、自動蓄力
    if (p.grounded) {
      const g = p.platform;
      if (!g || g.broken || !this.isSupported(p, g)) {
        p.grounded = false;
        p.platform = null;
        p.vx = 0;
        p.vy = 0;
        p.airPeakY = p.y;
        p.diving = false;
        if (p.charging) this.cancelCharge();
      } else {
        p.y = g.y;
        if (!p.charging && p.landStun <= 0 && this.input.jumpHeld) {
          mods = this.getMods();
          this.startCharging(mods);
        }
      }
    }

    // 5.5 站在荊棘上：無敵結束後若還沒離開，會再次受傷
    if (p.grounded && p.platform && p.platform.thorns && p.invuln <= 0 && this.onThorns(p.platform, p.x)) {
      this.hitThorns(p.platform, run, mods);
      if (this.state !== 'playing' || run.finished) return;
    }

    // 6. 蓄力更新或空中運動
    if (p.grounded) {
      const dir = this.currentDir();
      if (dir !== 0) p.facing = dir;
      p.vx = 0;
      p.vy = 0;
      p.diving = false;
      p.lowAim = p.charging && p.mode === 'bottle' && dir !== 0 && this.isDownHeld();
      if (p.charging && this.input.jumpHeld) {
        const rate = p.chargeMult / P.chargeTime;
        const before = p.charge;
        p.charge = Math.min(1, p.charge + dt * rate);
        this.audio.setCharge(p.charge);
        if (before < 1 && p.charge >= 1 && !p.fullChargeNotified) {
          p.fullChargeNotified = true;
          this.audio.fullCharge();
        }
        if (p.charge >= 0.995) {
          p.chargeSparkle -= dt;
          if (p.chargeSparkle <= 0) {
            p.chargeSparkle = 0.065;
            this.spawnChargeSparkle(p, this.getPalette());
          }
        }
      }
    } else {
      p.lowAim = false;
      this.updateAir(p, run, mods, dt);
      if (this.state !== 'playing' || run.finished) return;
    }

    // 7. 星塵與噴出物拾取
    mods = this.getMods();
    this.collectCoins(run, mods);
    this.collectEjecta(run, mods);
    if (this.state !== 'playing' || run.finished) return;

    // 8. 最高高度
    const elev = JC.elevationOf(run);
    if (elev > run.maxElevation) run.maxElevation = elev;
  };

  Game.prototype.collectCoins = function (run, mods) {
    const p = run.player;
    const cx = p.x;
    const cy = p.y - P.playerHeight * 0.5;
    const radius = mods.pickupRadius;
    const r2 = radius * radius;
    for (let i = 0; i < run.coins.length; i++) {
      const c = run.coins[i];
      if (c.taken) continue;
      const dx = c.x - cx;
      const dy = c.y - cy;
      if (dx * dx + dy * dy <= r2) {
        c.taken = true;
        run.dust += mods.dustValue;
        run.dustCollected++;
        this.audio.coin();
        this.spawnCoinSparkle(c, mods.dustValue, this.getPalette());
      }
    }
  };

  Game.prototype.updateParticles = function (dt) {
    const arr = this.run && this.run.particles;
    if (!arr) return;
    for (let i = arr.length - 1; i >= 0; i--) {
      const pt = arr[i];
      pt.life -= dt;
      if (pt.life <= 0) { arr.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += (pt.gravity || 0) * dt;
      if (pt.drag) {
        const d = Math.max(0, 1 - pt.drag * dt);
        pt.vx *= d;
        pt.vy *= d;
      }
      if (pt.rotSpeed) pt.rot = (pt.rot || 0) + pt.rotSpeed * dt;
    }
  };

  // ── 粒子工廠 ──────────────────────────────────────────────────
  Game.prototype.addParticle = function (pt) {
    const arr = this.run && this.run.particles;
    if (!arr) return;
    if (arr.length >= R.maxParticles) arr.shift();
    arr.push(pt);
  };

  Game.prototype.makeBurst = function (x, y, count, opt) {
    const baseAngle = opt.angle === undefined ? 0 : opt.angle;
    const spread = opt.spread === undefined ? Math.PI * 2 : opt.spread;
    const colors = opt.colors || ['#ffffff'];
    for (let i = 0; i < count; i++) {
      const ang = spread >= Math.PI * 1.99 ? Math.random() * Math.PI * 2 : baseAngle + rnd(-spread / 2, spread / 2);
      const speed = rnd(opt.speedMin || 20, opt.speedMax || 100);
      const life = rnd(opt.lifeMin || 0.25, opt.lifeMax || 0.55);
      this.addParticle({
        type: opt.type || 'dot',
        x: x + rnd(-(opt.jitterX || 0), opt.jitterX || 0),
        y: y + rnd(-(opt.jitterY || 0), opt.jitterY || 0),
        vx: Math.cos(ang) * speed + (opt.vx || 0),
        vy: Math.sin(ang) * speed + (opt.vy || 0),
        gravity: opt.gravity || 0,
        drag: opt.drag || 0,
        life: life, maxLife: life,
        size: rnd(opt.sizeMin || 2, opt.sizeMax || 4),
        color: colors[i % colors.length],
        alpha: opt.alpha === undefined ? 0.85 : opt.alpha,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: opt.rotSpeed || 0
      });
    }
  };

  Game.prototype.spawnJumpDust = function (x, y, dir, charge, pal) {
    const side = dir === 0 ? (Math.random() < 0.5 ? -1 : 1) : dir;
    this.makeBurst(x, y - 1, 4 + Math.round(charge * 4), {
      type: 'dot', jitterX: 8, jitterY: 1,
      angle: -Math.PI / 2 - side * 0.55, spread: 1.5,
      speedMin: 25, speedMax: 95 + charge * 55,
      lifeMin: 0.24, lifeMax: 0.52, sizeMin: 1.8, sizeMax: 4.6,
      colors: [pal.platformEdge, pal.accent, pal.platformTop],
      gravity: 120, drag: 1.4, alpha: 0.62
    });
    if (charge > 0.82) {
      this.makeBurst(x, y - 8, 4, {
        type: 'star', jitterX: 12, jitterY: 14,
        speedMin: 15, speedMax: 50, gravity: -30, drag: 1,
        lifeMin: 0.25, lifeMax: 0.45, sizeMin: 3, sizeMax: 5.5,
        colors: [pal.accent, '#ffffff'], alpha: 0.8, rotSpeed: 3
      });
    }
  };

  Game.prototype.spawnLandDust = function (x, y, impact, pal) {
    const n = 3 + Math.min(6, Math.floor(impact / 240));
    this.makeBurst(x, y - 1, n, {
      type: 'dot', jitterX: 11, jitterY: 1,
      angle: -Math.PI / 2, spread: Math.PI * 1.12,
      speedMin: 22, speedMax: 70 + Math.min(70, impact / 14),
      lifeMin: 0.22, lifeMax: 0.5, sizeMin: 1.8, sizeMax: 4.6,
      colors: [pal.platformEdge, pal.platformTop, pal.platformSide],
      gravity: 130, drag: 1.7, alpha: 0.55
    });
  };

  Game.prototype.spawnCrumbleDebris = function (pl, pal) {
    const cx = pl.x;
    const cy = pl.y + 12;
    this.makeBurst(cx, cy, 16, {
      type: 'dot', jitterX: pl.w * 0.38, jitterY: 5,
      speedMin: 35, speedMax: 160, angle: -Math.PI / 2, spread: Math.PI * 1.4,
      lifeMin: 0.45, lifeMax: 0.85, sizeMin: 2.2, sizeMax: 5.2,
      colors: [JC.mixHex(pal.platformSide, '#8a5a44', 0.6), JC.mixHex(pal.platformTop, '#d8a27e', 0.5), pal.platformDark],
      gravity: 820, drag: 0.25, alpha: 0.9, rotSpeed: 4
    });
  };

  Game.prototype.spawnHurtParticles = function (x, y, pal) {
    this.makeBurst(x, y, 11, {
      type: 'star', jitterX: 8, jitterY: 10,
      speedMin: 60, speedMax: 220, gravity: 460, drag: 0.7,
      lifeMin: 0.3, lifeMax: 0.6, sizeMin: 3, sizeMax: 6.2,
      colors: ['#ff5b74', '#ff9a8b', pal.accent], alpha: 0.95, rotSpeed: 5
    });
    this.addParticle({
      type: 'ring', x: x, y: y, vx: 0, vy: 0, gravity: 0,
      life: 0.34, maxLife: 0.34, size: 10, grow: 44, color: '#ff6b82', alpha: 0.85
    });
  };

  Game.prototype.spawnThornBurst = function (x, y, pal) {
    this.makeBurst(x, y, 9, {
      type: 'spark', jitterX: 4, jitterY: 2,
      speedMin: 80, speedMax: 240, angle: -Math.PI / 2, spread: Math.PI * 1.3,
      gravity: 640, lifeMin: 0.25, lifeMax: 0.5, sizeMin: 2.5, sizeMax: 4.5,
      colors: ['#ff6b82', '#c23a5e', pal.accent], alpha: 0.9
    });
  };

  Game.prototype.spawnCoinSparkle = function (c, value, pal) {
    this.makeBurst(c.x, c.y, 5, {
      type: 'star', jitterX: 3, jitterY: 3,
      speedMin: 20, speedMax: 95, gravity: -20, drag: 1,
      lifeMin: 0.32, lifeMax: 0.58, sizeMin: 2.6, sizeMax: 5.2,
      colors: ['#ffe58f', '#fff6d4', pal.accent], alpha: 0.95, rotSpeed: 3
    });
    this.addParticle({
      type: 'text', x: c.x, y: c.y - 14, vx: rnd(-8, 8), vy: -40, gravity: 0, drag: 0.6,
      life: 0.8, maxLife: 0.8, size: 15, color: '#ffe9a3', alpha: 1, text: '+' + value
    });
  };

  Game.prototype.spawnBounce = function (x, y, pal) {
    this.addParticle({
      type: 'ring', x: x, y: y - 16, vx: 0, vy: 0, gravity: 0,
      life: 0.36, maxLife: 0.36, size: 14, grow: 60, color: pal.accent, alpha: 0.9
    });
    this.addParticle({
      type: 'ring', x: x, y: y - 16, vx: 0, vy: 0, gravity: 0,
      life: 0.28, maxLife: 0.28, size: 8, grow: 34, color: '#ffffff', alpha: 0.7
    });
    this.makeBurst(x, y - 2, 10, {
      type: 'dot', jitterX: 10, jitterY: 2,
      angle: -Math.PI / 2, spread: Math.PI * 1.3,
      speedMin: 40, speedMax: 140, gravity: 140, drag: 1.3,
      lifeMin: 0.25, lifeMax: 0.5, sizeMin: 2, sizeMax: 4.5,
      colors: [pal.accent, pal.platformEdge], alpha: 0.75
    });
  };

  Game.prototype.spawnRiseRing = function (x, y, color, size, grow) {
    this.addParticle({
      type: 'ring', x: x, y: y, vx: 0, vy: 0, gravity: 0,
      life: 0.3, maxLife: 0.3, size: size, grow: grow, color: color, alpha: 0.8
    });
  };

  Game.prototype.spawnCampBurst = function (x, y, pal, count) {
    const n = count || 18;
    this.addParticle({
      type: 'ring', x: x, y: y, vx: 0, vy: 0, gravity: 0,
      life: 0.55, maxLife: 0.55, size: 16, grow: 82, color: pal.accent, alpha: 0.85
    });
    this.makeBurst(x, y, n, {
      type: 'star', jitterX: 16, jitterY: 14,
      speedMin: 40, speedMax: 150, angle: -Math.PI / 2, spread: Math.PI * 1.25,
      gravity: 80, drag: 0.9,
      lifeMin: 0.55, lifeMax: 1.1, sizeMin: 2.8, sizeMax: 6.2,
      colors: ['#ffe58f', '#ffb85c', '#fff3cf', pal.accent], alpha: 0.95, rotSpeed: 2.5
    });
  };

  Game.prototype.spawnPhoenixBurst = function (x, y, pal) {
    this.addParticle({
      type: 'ring', x: x, y: y, vx: 0, vy: 0, gravity: 0,
      life: 0.7, maxLife: 0.7, size: 18, grow: 120, color: '#ffd27a', alpha: 0.95
    });
    this.addParticle({
      type: 'ring', x: x, y: y, vx: 0, vy: 0, gravity: 0,
      life: 0.55, maxLife: 0.55, size: 10, grow: 76, color: '#ff7a4d', alpha: 0.85
    });
    this.makeBurst(x, y, 30, {
      type: 'star', jitterX: 12, jitterY: 18,
      speedMin: 80, speedMax: 290, angle: -Math.PI / 2, spread: Math.PI * 1.6,
      gravity: 90, drag: 0.9,
      lifeMin: 0.55, lifeMax: 1.15, sizeMin: 3, sizeMax: 7,
      colors: ['#ffd27a', '#ff8a4c', '#ff5a4f', '#fff3cf'], alpha: 1, rotSpeed: 4
    });
  };

  Game.prototype.spawnChargeSparkle = function (p, pal) {
    const a = Math.random() * Math.PI * 2;
    const r = rnd(10, 22);
    this.addParticle({
      type: Math.random() < 0.45 ? 'star' : 'dot',
      x: p.x + Math.cos(a) * r,
      y: p.y - rnd(2, 12),
      vx: -Math.cos(a) * rnd(8, 26),
      vy: -rnd(40, 95),
      gravity: -20, drag: 0.6,
      life: rnd(0.28, 0.48), maxLife: 0.48,
      size: rnd(1.8, 4.2), color: Math.random() < 0.5 ? pal.accent : '#fff6d8',
      alpha: 0.9, rot: Math.random() * 6, rotSpeed: 4
    });
  };

  Game.prototype.getPalette = function () {
    const run = this.run;
    if (!run) return PALETTES[0];
    const maxCam = Math.max(1, run.tower.worldH - V.height);
    const prog = clamp((maxCam - this.cam.y) / maxCam, 0, 1);
    const n = PALETTES.length;
    const f = clamp(prog * n - 0.5, 0, n - 1);
    return JC.mixPalette(PALETTES, n > 1 ? f / (n - 1) : 0);
  };

  // ── 主迴圈 ────────────────────────────────────────────────────
  Game.prototype.frame = function (ts) {
    requestAnimationFrame(this._frame);
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    this.visualTime += dt;

    if (this.state === 'playing') {
      this.acc += dt;
      const stepDt = P.fixedDt;
      let guard = 0;
      while (this.acc >= stepDt && guard < 8 && this.state === 'playing') {
        this.acc -= stepDt;
        this.step(stepDt);
        guard++;
        if (this.state !== 'playing') { this.acc = 0; break; }
      }
      if (guard >= 8) this.acc = 0;
    }

    this.renderHud(false);
    this.renderer.draw(this, this.visualTime);
  };

  JC.Game = Game;
})();

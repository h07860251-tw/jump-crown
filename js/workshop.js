/*
 * 瓶造工坊：頁面下方的生產模擬＋寶特瓶改裝＋實驗室永久強化
 * - 生產線（回收站／打氣站／零件工坊／組裝線）即時運轉，離線時也會累積（上限 4 小時）
 * - 生產出的資源可用於解鎖、換裝寶特瓶配件，或購買永久強化（全部皆為純強化）
 * - 所有改裝會在「下一局」套用；工坊會即時預覽目前裝備的寶特瓶外觀
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const SAVE_KEY = 'jumpCrownWorkshopV1';
  const RES_KEYS = ['plastic', 'gas', 'parts', 'cores'];
  const RES_INFO = {
    plastic: { name: '塑膠', icon: '♻', unit: '塑膠' },
    gas: { name: '氣體', icon: '💨', unit: '氣體' },
    parts: { name: '零件', icon: '⚙️', unit: '零件' },
    cores: { name: '瓶胚', icon: '🧪', unit: '瓶胚' }
  };
  const COST_ICONS = { plastic: '♻', gas: '💨', parts: '⚙️', cores: '🧪' };
  const OFFLINE_CAP = 4 * 3600;

  const MACHINES = {
    collector: {
      name: '回收站', icon: '♻️', max: 8,
      blurb: '把街角回收來的寶特瓶拆成塑膠粒。',
      rate: function (lv) { return 1.6 + 0.9 * (lv - 1); },
      unit: '塑膠 / 秒',
      cost: function (lv) {
        return { plastic: Math.round(22 * Math.pow(1.55, lv - 1)), parts: 2 * lv };
      }
    },
    compressor: {
      name: '打氣站', icon: '💨', max: 8,
      blurb: '把空氣壓進鋼瓶，供應噴射測試。',
      rate: function (lv) { return 1.0 + 0.6 * (lv - 1); },
      unit: '氣體 / 秒',
      cost: function (lv) {
        return { gas: Math.round(14 * Math.pow(1.55, lv - 1)), parts: 2 * lv };
      }
    },
    forge: {
      name: '零件工坊', icon: '⚙️', max: 8,
      blurb: '把回收料熔成瓶蓋、噴嘴與小零件。',
      rate: function (lv) { return 0.16 + 0.09 * (lv - 1); },
      unit: '零件 / 秒',
      cost: function (lv) {
        return { plastic: Math.round(24 * Math.pow(1.55, lv - 1)), gas: Math.round(12 * Math.pow(1.55, lv - 1)) };
      }
    },
    assembly: {
      name: '組裝線', icon: '🧪', max: 8,
      blurb: '消耗塑膠、氣體與零件，生產高階「瓶胚」。',
      rate: function (lv) { return 0.03 * lv; },
      unit: '瓶胚 / 秒（滿載）',
      cost: function (lv) {
        return { parts: 3 + 2 * lv, cores: Math.max(1, Math.floor(lv / 2)) };
      }
    }
  };
  const MACHINE_ORDER = ['collector', 'compressor', 'forge', 'assembly'];

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function freshData() {
    return {
      v: 1,
      res: { plastic: 28, gas: 14, parts: 3, cores: 0 },
      machines: { collector: 1, compressor: 1, forge: 1, assembly: 1 },
      owned: JC.ownedDefaults(),
      equipped: JC.defaultLookIds(),
      lab: { thick_wall: 0, light_frame: 0, high_pressure: 0, salvage_arm: 0, auto_repair: 0 },
      lastTick: Date.now()
    };
  }

  function validCost(cost) {
    if (!cost) return true;
    return RES_KEYS.every(function (k) { return Number.isFinite(cost[k]) && cost[k] >= 0; });
  }

  function loadData() {
    const base = freshData();
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return base;
      RES_KEYS.forEach(function (k) {
        if (obj.res && Number.isFinite(obj.res[k]) && obj.res[k] >= 0) base.res[k] = obj.res[k];
      });
      MACHINE_ORDER.forEach(function (k) {
        if (obj.machines && Number.isFinite(obj.machines[k])) base.machines[k] = clamp(Math.floor(obj.machines[k]), 1, MACHINES[k].max);
      });
      JC.PART_SLOTS.forEach(function (s) {
        const validIds = JC.PARTS[s.key].map(function (p) { return p.id; });
        const owned = (obj.owned && Array.isArray(obj.owned[s.key]) ? obj.owned[s.key] : []).filter(function (id) { return validIds.indexOf(id) !== -1; });
        validIds.forEach(function (id) { if (id === JC.PARTS[s.key][0].id || owned.indexOf(id) !== -1) { if (owned.indexOf(id) === -1) owned.push(id); } });
        base.owned[s.key] = owned;
        const eq = obj.equipped && obj.equipped[s.key];
        base.equipped[s.key] = (eq && owned.indexOf(eq) !== -1) ? eq : JC.PARTS[s.key][0].id;
      });
      JC.LAB_UPGRADES.forEach(function (lab) {
        if (obj.lab && Number.isFinite(obj.lab[lab.id])) base.lab[lab.id] = clamp(Math.floor(obj.lab[lab.id]), 0, lab.max);
      });
      if (Number.isFinite(obj.lastTick) && obj.lastTick > 0) base.lastTick = obj.lastTick;
    } catch (err) { /* 損壞時使用預設 */ }
    return base;
  }

  function fmtCost(cost) {
    if (!cost) return '';
    const parts = [];
    RES_KEYS.forEach(function (k) {
      const v = Math.round(cost[k] || 0);
      if (v > 0) parts.push(COST_ICONS[k] + ' ' + v);
    });
    return parts.join('  ');
  }

  function fmtNum(n, digits) {
    const v = Math.floor(n + 1e-9);
    return String(v);
  }

  function signed(n, digits) {
    const v = n.toFixed(digits === undefined ? 2 : digits);
    return (n >= 0 ? '+' : '') + v;
  }

  function Workshop(root, options) {
    this.root = root;
    this.options = options || {};
    this.onChange = this.options.onChange || function () {};
    this.data = loadData();
    this.lastMs = Date.now();
    this.saveAcc = 0;
    this.uiAcc = 0;
    this.previewAcc = 0;
    this.lastRatio = 1;
    this.collectReadyAt = 0;
    this.msgTimer = null;
    this.loop = this.loop.bind(this);
    this._raf = null;

    // 離線期間的生產（最多 4 小時）
    const now = Date.now();
    const offline = clamp((now - (this.data.lastTick || now)) / 1000, 0, OFFLINE_CAP);
    if (offline > 1) this.advance(offline);
    this.data.lastTick = now;

    this.buildShell();
    this.bind();
    this.renderMachines();
    this.renderParts();
    this.renderLab();
    this.refresh();
    this.resizePreview();
    this.lastMs = Date.now();
    if (offline > 8) {
      this.setMsg('離線期間生產線持續運轉了 ' + this.formatDuration(offline) + '，資源已補發。', 'good', 6000);
    }
    this._raf = requestAnimationFrame(this.loop);
  }

  Workshop.prototype.formatDuration = function (sec) {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return s + ' 秒';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' 分鐘';
    return Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分';
  };

  // ── 資料與生產 ────────────────────────────────────────────────
  Workshop.prototype.getRates = function () {
    const m = this.data.machines;
    const base = {
      plastic: MACHINES.collector.rate(m.collector),
      gas: MACHINES.compressor.rate(m.compressor),
      parts: MACHINES.forge.rate(m.forge),
      consumePlastic: 0.8 * m.assembly,
      consumeGas: 0.5 * m.assembly,
      consumeParts: 0.08 * m.assembly,
      cores: MACHINES.assembly.rate(m.assembly)
    };
    return base;
  };

  Workshop.prototype.simulate = function (dt) {
    if (dt <= 0) return;
    const r = this.getRates();
    const res = this.data.res;
    res.plastic += r.plastic * dt;
    res.gas += r.gas * dt;
    res.parts += r.parts * dt;
    const needP = r.consumePlastic * dt, needG = r.consumeGas * dt, needParts = r.consumeParts * dt;
    let ratio = 1;
    if (needP > 0) ratio = Math.min(ratio, res.plastic / needP);
    if (needG > 0) ratio = Math.min(ratio, res.gas / needG);
    if (needParts > 0) ratio = Math.min(ratio, res.parts / needParts);
    ratio = clamp(ratio, 0, 1);
    if (ratio > 0) {
      res.plastic -= needP * ratio;
      res.gas -= needG * ratio;
      res.parts -= needParts * ratio;
      res.cores += r.cores * dt * ratio;
    }
    // 避免浮點誤差變成負數
    RES_KEYS.forEach(function (k) { if (res[k] < 0 && res[k] > -1e-6) res[k] = 0; });
    this.lastRatio = ratio;
  };

  Workshop.prototype.advance = function (seconds) {
    let s = Math.max(0, Math.min(seconds, OFFLINE_CAP));
    let guard = 0;
    while (s > 1e-4 && guard < 20000) {
      const step = Math.min(1, s);
      this.simulate(step);
      s -= step;
      guard++;
    }
  };

  Workshop.prototype.getNetRates = function () {
    const r = this.getRates();
    const ratio = this.lastRatio;
    return {
      plastic: r.plastic - r.consumePlastic * ratio,
      gas: r.gas - r.consumeGas * ratio,
      parts: r.parts - r.consumeParts * ratio,
      cores: r.cores * ratio
    };
  };

  Workshop.prototype.save = function () {
    try {
      this.data.lastTick = Date.now();
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (err) { /* 無痕模式等忽略 */ }
  };

  Workshop.prototype.canAfford = function (cost) {
    if (!cost) return true;
    return RES_KEYS.every(function (k) { return this.data.res[k] + 1e-9 >= (cost[k] || 0); }, this);
  };

  Workshop.prototype.pay = function (cost) {
    if (!this.canAfford(cost)) return false;
    RES_KEYS.forEach(function (k) { if (cost[k]) this.data.res[k] = Math.max(0, this.data.res[k] - cost[k]); }, this);
    return true;
  };

  Workshop.prototype.shortfallText = function (cost) {
    const need = [];
    RES_KEYS.forEach(function (k) {
      const d = (cost[k] || 0) - this.data.res[k];
      if (d > 1e-6) need.push(RES_INFO[k].icon + ' ' + Math.ceil(d) + ' ' + RES_INFO[k].name);
    }, this);
    return need.join('、');
  };

  // ── 介面骨架 ──────────────────────────────────────────────────
  Workshop.prototype.buildShell = function () {
    this.root.innerHTML =
      '<div class="ws-head">' +
        '<div class="ws-headline">' +
          '<div class="ws-kicker">BOTTLE WORKSHOP · 生產線自動運轉中</div>' +
          '<h2>瓶造工坊</h2>' +
          '<p class="ws-lead">這裡是寶特瓶的補給基地。生產線在背景持續產出資源；用它們解鎖配件、換裝寶特瓶，或購買永久強化。工坊的改裝會在下一局冒險生效，生產則不中斷。</p>' +
        '</div>' +
        '<div class="ws-res" id="ws-res"></div>' +
      '</div>' +
      '<div id="ws-msg" class="ws-msg" role="status" aria-live="polite"></div>' +
      '<div class="ws-grid">' +
        '<section class="ws-panel ws-prod">' +
          '<div class="ws-panel-head"><h3><span>①</span> 生產線</h3><button id="ws-collect" class="ws-btn ghost" type="button">♻ 手動回收 +3 塑膠</button></div>' +
          '<div id="ws-machines" class="ws-machines"></div>' +
        '</section>' +
        '<section class="ws-panel ws-custom">' +
          '<div class="ws-panel-head"><h3><span>②</span> 寶特瓶改裝</h3><span class="ws-pill">點已擁有配件換裝・點未解鎖配件花資源解鎖</span></div>' +
          '<div class="ws-custom-body">' +
            '<div class="ws-preview-wrap"><canvas id="ws-preview" width="880" height="720" aria-label="寶特瓶改裝預覽"></canvas><div class="ws-preview-tag">即時預覽</div></div>' +
            '<div id="ws-slots" class="ws-slots"></div>' +
          '</div>' +
          '<div id="ws-part-info" class="ws-part-info">把滑鼠移到配件上，或點一下，查看效果與費用。</div>' +
        '</section>' +
        '<section class="ws-panel ws-lab-panel">' +
          '<div class="ws-panel-head"><h3><span>③</span> 實驗室強化</h3><span class="ws-pill">永久生效・都是純強化</span></div>' +
          '<div id="ws-lab" class="ws-lab-list"></div>' +
        '</section>' +
      '</div>' +
      '<div class="ws-foot">' +
        '<div id="ws-summary" class="ws-summary"></div>' +
        '<button id="ws-reset" class="ws-btn tiny danger" type="button">重置工坊存檔</button>' +
      '</div>';

    this.els = {
      res: this.root.querySelector('#ws-res'),
      msg: this.root.querySelector('#ws-msg'),
      machines: this.root.querySelector('#ws-machines'),
      slots: this.root.querySelector('#ws-slots'),
      lab: this.root.querySelector('#ws-lab'),
      summary: this.root.querySelector('#ws-summary'),
      partInfo: this.root.querySelector('#ws-part-info'),
      collect: this.root.querySelector('#ws-collect'),
      reset: this.root.querySelector('#ws-reset'),
      preview: this.root.querySelector('#ws-preview')
    };

    this.els.res.innerHTML = RES_KEYS.map(function (k) {
      return '<div class="res-item res-' + k + '" data-res="' + k + '">' +
        '<span class="res-ico">' + RES_INFO[k].icon + '</span>' +
        '<div class="res-body"><span class="res-name">' + RES_INFO[k].name + '</span>' +
        '<b class="res-val" data-res-val="' + k + '">0</b></div>' +
        '<em class="res-rate" data-res-rate="' + k + '">+0.00/s</em>' +
      '</div>';
    }).join('');
  };

  Workshop.prototype.bind = function () {
    const self = this;
    const playClick = function () {
      const g = window.__jumpCrown;
      if (g && g.audio && g.audio.ensure) { g.audio.ensure(); g.audio.click(); }
    };

    this.els.machines.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('button[data-machine]') : null;
      if (!btn) return;
      self.upgradeMachine(btn.dataset.machine, playClick);
    });

    this.els.collect.addEventListener('click', function () {
      if (Date.now() < self.collectReadyAt) return;
      self.data.res.plastic += 3;
      self.collectReadyAt = Date.now() + 750;
      playClick();
      self.refresh();
      self.save();
    });

    this.els.slots.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('button[data-slot]') : null;
      if (!btn) return;
      self.onPartClick(btn.dataset.slot, btn.dataset.part, playClick);
    });
    this.els.slots.addEventListener('mouseover', function (e) {
      const btn = e.target.closest ? e.target.closest('button[data-slot]') : null;
      if (btn) self.showPartInfo(btn.dataset.slot, btn.dataset.part);
    });
    this.els.slots.addEventListener('focusin', function (e) {
      const btn = e.target.closest ? e.target.closest('button[data-slot]') : null;
      if (btn) self.showPartInfo(btn.dataset.slot, btn.dataset.part);
    });

    this.els.lab.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('button[data-lab]') : null;
      if (!btn) return;
      self.upgradeLab(btn.dataset.lab, playClick);
    });

    this.els.reset.addEventListener('click', function () {
      if (!window.confirm || window.confirm('確定要清除工坊存檔嗎？所有資源、配件與實驗室強化都會回到初始狀態。')) {
        self.resetAll();
      }
    });

    window.addEventListener('pagehide', function () { self.save(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) self.save();
    });
  };

  // ── 生產線 ────────────────────────────────────────────────────
  Workshop.prototype.renderMachines = function () {
    const self = this;
    this.els.machines.innerHTML = MACHINE_ORDER.map(function (key) {
      const def = MACHINES[key];
      const lv = self.data.machines[key];
      const isAssembly = key === 'assembly';
      const extra = isAssembly
        ? '<div class="ws-card-extra" data-assembly-status>運轉率 100%｜每秒消耗 ♻0.8 💨0.5 ⚙0.08 → 🧪0.03</div>'
        : '';
      return '<article class="ws-card" data-machine-card="' + key + '">' +
        '<div class="ws-card-top">' +
          '<span class="ws-card-ico">' + def.icon + '</span>' +
          '<div class="ws-card-title"><b>' + def.name + '</b><span class="ws-card-lvl" data-m-lvl="' + key + '">Lv.1</span></div>' +
        '</div>' +
        '<div class="ws-card-rate" data-m-rate="' + key + '"></div>' +
        '<p class="ws-card-blurb">' + def.blurb + '</p>' +
        extra +
        '<div class="ws-card-foot">' +
          '<span class="ws-cost" data-m-cost="' + key + '"></span>' +
          '<button class="ws-btn" type="button" data-machine="' + key + '">升級</button>' +
        '</div>' +
      '</article>';
    }).join('');
  };

  Workshop.prototype.refreshMachines = function () {
    const self = this;
    MACHINE_ORDER.forEach(function (key) {
      const def = MACHINES[key];
      const lv = self.data.machines[key];
      const card = self.els.machines.querySelector('[data-machine-card="' + key + '"]');
      if (!card) return;
      const lvlEl = card.querySelector('[data-m-lvl]');
      const rateEl = card.querySelector('[data-m-rate]');
      const costEl = card.querySelector('[data-m-cost]');
      const btn = card.querySelector('button[data-machine]');
      if (lvlEl) lvlEl.textContent = 'Lv.' + lv + ' / ' + def.max;
      if (rateEl) {
        if (key === 'assembly') rateEl.textContent = '產出上限 ' + def.rate(lv).toFixed(2) + ' 瓶胚/秒';
        else rateEl.textContent = '+' + def.rate(lv).toFixed(2) + ' ' + def.unit.replace(' / ', '/');
      }
      if (key === 'assembly') {
        const extra = card.querySelector('[data-assembly-status]');
        if (extra) {
          extra.textContent = '運轉率 ' + Math.round(self.lastRatio * 100) + '%｜每秒消耗 ♻' + (0.8 * lv).toFixed(1) +
            ' 💨' + (0.5 * lv).toFixed(1) + ' ⚙' + (0.08 * lv).toFixed(2) + ' → 產出 🧪' + (0.03 * lv).toFixed(2);
        }
      }
      if (lv >= def.max) {
        btn.textContent = '已滿級';
        btn.disabled = true;
        if (costEl) costEl.textContent = '';
      } else {
        const cost = def.cost(lv);
        const ok = self.canAfford(cost);
        btn.textContent = '升級';
        btn.disabled = !ok;
        if (costEl) {
          costEl.innerHTML = '<span class="cost-label">升級費用</span> ' + fmtCost(cost);
          costEl.classList.toggle('short', !ok);
        }
      }
    });
  };

  Workshop.prototype.upgradeMachine = function (key, playClick) {
    const def = MACHINES[key];
    if (!def) return;
    const lv = this.data.machines[key];
    if (lv >= def.max) {
      this.setMsg(def.name + ' 已達最高等級。', 'warn');
      return;
    }
    const cost = def.cost(lv);
    if (!this.pay(cost)) {
      this.setMsg('資源不足，還缺 ' + this.shortfallText(cost) + '。', 'warn');
      return;
    }
    this.data.machines[key] = lv + 1;
    this.setMsg(def.name + ' 升級為 Lv.' + (lv + 1) + '！', 'good');
    if (playClick) playClick();
    this.renderMachines();
    this.refresh();
    this.save();
  };

  // ── 改裝 ──────────────────────────────────────────────────────
  Workshop.prototype.renderParts = function () {
    const self = this;
    this.els.slots.innerHTML = JC.PART_SLOTS.map(function (slot) {
      const owned = self.data.owned[slot.key] || [];
      const equipped = self.data.equipped[slot.key];
      const chips = JC.PARTS[slot.key].map(function (part) {
        const isOwned = owned.indexOf(part.id) !== -1;
        const isEq = equipped === part.id;
        const sub = isEq ? '裝備中' : (isOwned ? part.short : fmtCost(part.cost));
        return '<button type="button" class="ws-part' + (isOwned ? ' owned' : ' locked') + (isEq ? ' equipped' : '') +
          '" data-slot="' + slot.key + '" data-part="' + part.id + '" title="' + part.desc + '">' +
          '<span class="ws-part-name">' + part.name + (isEq ? ' ✓' : (isOwned ? '' : ' 🔒')) + '</span>' +
          '<span class="ws-part-sub">' + sub + '</span>' +
        '</button>';
      }).join('');
      return '<div class="ws-slot-row"><div class="ws-slot-label"><span>' + slot.icon + '</span><b>' + slot.label + '</b></div>' +
        '<div class="ws-slot-chips">' + chips + '</div></div>';
    }).join('');
  };

  Workshop.prototype.showPartInfo = function (slotKey, partId) {
    const part = JC.findPart(slotKey, partId);
    const slot = JC.PART_SLOTS.filter(function (s) { return s.key === slotKey; })[0];
    const owned = (this.data.owned[slotKey] || []).indexOf(partId) !== -1;
    const cost = part.cost ? ('解鎖費用：' + fmtCost(part.cost)) : '預設配件';
    this.els.partInfo.innerHTML = '<b>' + slot.label + '｜' + part.name + '</b>　' + part.desc +
      ' <span class="' + (owned ? 'info-ok' : 'info-lock') + '">' + (owned ? '已擁有，點擊裝備' : '尚未解鎖・' + cost) + '</span>';
  };

  Workshop.prototype.onPartClick = function (slotKey, partId, playClick) {
    const list = JC.PARTS[slotKey] || [];
    const part = list.filter(function (p) { return p.id === partId; })[0];
    if (!part) return;
    const owned = this.data.owned[slotKey] || (this.data.owned[slotKey] = []);
    const isOwned = owned.indexOf(partId) !== -1;
    if (isOwned) {
      if (this.data.equipped[slotKey] !== partId) {
        this.data.equipped[slotKey] = partId;
        this.setMsg('已換上「' + part.name + '」，下一局冒險生效。', 'good');
        if (playClick) playClick();
        this.renderParts();
        this.showPartInfo(slotKey, partId);
        this.refresh();
        this.notifyGame();
        this.save();
      } else {
        this.showPartInfo(slotKey, partId);
      }
      return;
    }
    if (!part.cost) return;
    if (!this.pay(part.cost)) {
      this.setMsg('資源不足，解鎖「' + part.name + '」還缺 ' + this.shortfallText(part.cost) + '。', 'warn');
      return;
    }
    owned.push(partId);
    this.data.equipped[slotKey] = partId;
    this.setMsg('解鎖並換上「' + part.name + '」！下一局冒險生效。', 'good');
    if (playClick) playClick();
    this.renderParts();
    this.showPartInfo(slotKey, partId);
    this.refresh();
    this.notifyGame();
    this.save();
  };

  // ── 實驗室 ────────────────────────────────────────────────────
  Workshop.prototype.renderLab = function () {
    const self = this;
    this.els.lab.innerHTML = JC.LAB_UPGRADES.map(function (lab) {
      const lv = self.data.lab[lab.id] || 0;
      const pips = [];
      for (let i = 0; i < lab.max; i++) pips.push('<i class="' + (i < lv ? 'on' : '') + '"></i>');
      return '<article class="ws-lab-item" data-lab-card="' + lab.id + '">' +
        '<div class="ws-lab-top"><span class="ws-lab-ico">' + lab.icon + '</span>' +
          '<div class="ws-lab-name"><b>' + lab.name + '</b><span class="ws-lab-lv">Lv.' + lv + ' / ' + lab.max + '</span></div>' +
          '<span class="ws-lab-pips">' + pips.join('') + '</span></div>' +
        '<p class="ws-lab-desc">' + lab.desc + '</p>' +
        '<div class="ws-lab-foot"><span class="ws-cost" data-lab-cost="' + lab.id + '"></span>' +
          '<button class="ws-btn" type="button" data-lab="' + lab.id + '">強化</button></div>' +
      '</article>';
    }).join('');
  };

  Workshop.prototype.refreshLabButtons = function () {
    const self = this;
    JC.LAB_UPGRADES.forEach(function (lab) {
      const card = self.els.lab.querySelector('[data-lab-card="' + lab.id + '"]');
      if (!card) return;
      const lv = self.data.lab[lab.id] || 0;
      const btn = card.querySelector('button[data-lab]');
      const costEl = card.querySelector('[data-lab-cost]');
      if (lv >= lab.max) {
        btn.textContent = '已滿級';
        btn.disabled = true;
        if (costEl) costEl.textContent = '';
      } else {
        const cost = lab.cost(lv);
        const ok = self.canAfford(cost);
        btn.textContent = '強化';
        btn.disabled = !ok;
        if (costEl) {
          costEl.innerHTML = '<span class="cost-label">下一級費用</span> ' + fmtCost(cost);
          costEl.classList.toggle('short', !ok);
        }
      }
    });
  };

  Workshop.prototype.upgradeLab = function (id, playClick) {
    const lab = JC.LAB_UPGRADES.filter(function (l) { return l.id === id; })[0];
    if (!lab) return;
    const lv = this.data.lab[id] || 0;
    if (lv >= lab.max) {
      this.setMsg(lab.name + ' 已達最高等級。', 'warn');
      return;
    }
    const cost = lab.cost(lv);
    if (!this.pay(cost)) {
      this.setMsg('資源不足，還缺 ' + this.shortfallText(cost) + '。', 'warn');
      return;
    }
    this.data.lab[id] = lv + 1;
    this.setMsg(lab.name + ' 提升為 Lv.' + (lv + 1) + '，下一局冒險生效。', 'good');
    if (playClick) playClick();
    this.renderLab();
    this.refresh();
    this.notifyGame();
    this.save();
  };

  // ── 縮放、摘要、提示 ──────────────────────────────────────────
  Workshop.prototype.resizePreview = function () {
    const canvas = this.els.preview;
    if (!canvas) return;
    // 固定邏輯 440 × 360，實際像素依 CSS 尺寸與 DPR 調整
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(220, Math.round((rect.width || 420) * dpr));
    const h = Math.round(w * 360 / 440);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    this.previewScaleX = w / 440;
    this.previewScaleY = h / 360;
  };

  Workshop.prototype.drawPreview = function (time) {
    const canvas = this.els.preview;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    this.resizePreview();
    ctx.setTransform(this.previewScaleX || 1, 0, 0, this.previewScaleY || 1, 0, 0);
    ctx.clearRect(0, 0, 440, 360);
    // 背景
    const bg = ctx.createLinearGradient(0, 0, 0, 360);
    bg.addColorStop(0, '#141a36');
    bg.addColorStop(0.55, '#20264c');
    bg.addColorStop(1, '#0c1024');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 440, 360);
    const halo = ctx.createRadialGradient(220, 185, 10, 220, 185, 210);
    halo.addColorStop(0, 'rgba(255,214,130,0.25)');
    halo.addColorStop(0.55, 'rgba(127,200,255,0.11)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 440, 360);
    // 小星點
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 24; i++) {
      const x = (i * 97.3 + 41) % 440, y = (i * 53.7 + 23) % 235;
      const a = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(time * 1.3 + i));
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(x, y, 1 + (i % 3) * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 平台
    const pgrad = ctx.createLinearGradient(0, 292, 0, 314);
    pgrad.addColorStop(0, '#4a5f8c');
    pgrad.addColorStop(1, '#18203d');
    ctx.fillStyle = pgrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(58, 292, 324, 22, 11); else ctx.rect(58, 292, 324, 22);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    ctx.fillRect(78, 293.5, 284, 2.2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(220, 318, 112, 10, 0, 0, Math.PI * 2); ctx.fill();

    // 寶特瓶火箭
    const look = JC.resolveLook(this.data.equipped);
    ctx.save();
    ctx.translate(220, 292);
    ctx.rotate(Math.sin(time * 0.8) * 0.035);
    ctx.scale(3.25, 3.25);
    JC.BottleArt.draw(ctx, look, {
      time: time,
      thrust: 0.28 + 0.06 * Math.sin(time * 3.4),
      charge: 0.08 + 0.03 * Math.sin(time * 2.2),
      integrityRatio: 1,
      blinkOffset: 1.3,
      phase: time * 1.6,
      vx: 0,
      forceFlame: true
    });
    ctx.restore();
    // 底部文字
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '700 12.5px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('目前裝備：' + look.skin.name + ' ／ ' + look.fins.name + ' ／ ' + look.nozzle.name, 220, 20);
  };

  Workshop.prototype.refreshSummary = function () {
    const gear = this.getGearMods();
    const bits = [];
    function pct(mult) { return '×' + mult.toFixed(2); }
    if (Math.abs(gear.maxJumpMult - 1) > 0.005) bits.push('跳躍 ' + pct(gear.maxJumpMult));
    if (Math.abs(gear.hMult - 1) > 0.005) bits.push('水平 ' + pct(gear.hMult));
    if (Math.abs(gear.airAccelMult - 1) > 0.005) bits.push('操控 ' + pct(gear.airAccelMult));
    if (Math.abs(gear.chargeRateMult - 1) > 0.005) bits.push('蓄力 ' + pct(gear.chargeRateMult));
    if (Math.abs(gear.landStunMult - 1) > 0.005) bits.push('落地硬直 ' + pct(gear.landStunMult));
    if (Math.abs(gear.dustMult - 1) > 0.005) bits.push('星塵 ' + pct(gear.dustMult));
    if (Math.abs(gear.fallDamageMult - 1) > 0.005) bits.push('摔落傷害 ' + pct(gear.fallDamageMult));
    if (Math.abs(gear.bottleDamageMult - 1) > 0.005) bits.push('瓶身傷害 ' + pct(gear.bottleDamageMult));
    if (gear.maxIntegrityFlat !== 0) bits.push('耐久上限 ' + signed(gear.maxIntegrityFlat, 0));
    if (gear.maxHpFlat !== 0) bits.push('生命上限 ' + signed(gear.maxHpFlat, 0));
    if (Math.abs(gear.ejectaPickupRadiusMult - 1) > 0.005) bits.push('噴出物拾取 ' + pct(gear.ejectaPickupRadiusMult));
    if (gear.capsuleRepair !== 0) bits.push('拾回膠囊修復 +' + Math.round(gear.capsuleRepair));
    if (Math.abs(gear.campRepairBonus) > 0.005) bits.push('營火修復 +' + Math.round(gear.campRepairBonus));
    if (Math.abs(gear.rebuildRatioBonus) > 0.005) bits.push('重組耐久 +' + Math.round(gear.rebuildRatioBonus * 100) + '%');
    this.els.summary.innerHTML = '<b>目前工坊加成（下一局生效）</b>' +
      (bits.length ? bits.map(function (b) { return '<span>' + b + '</span>'; }).join('') : '<span class="ws-summary-empty">尚無加成：解鎖配件或實驗室強化，讓寶特瓶更強吧。</span>');
  };

  Workshop.prototype.refresh = function () {
    const self = this;
    const net = this.getNetRates();
    RES_KEYS.forEach(function (k) {
      const valEl = self.els.res.querySelector('[data-res-val="' + k + '"]');
      const rateEl = self.els.res.querySelector('[data-res-rate="' + k + '"]');
      if (valEl) valEl.textContent = fmtNum(self.data.res[k]);
      if (rateEl) {
        rateEl.textContent = signed(net[k], 2) + '/s';
        rateEl.classList.toggle('neg', net[k] < -0.005);
      }
    });
    this.refreshMachines();
    this.refreshLabButtons();
    this.refreshSummary();
    if (this.els.collect) {
      const remain = this.collectReadyAt - Date.now();
      if (remain > 0) {
        this.els.collect.disabled = true;
        this.els.collect.textContent = '♻ 回收中… ' + (remain / 1000).toFixed(1) + 's';
      } else {
        this.els.collect.disabled = false;
        this.els.collect.textContent = '♻ 手動回收 +3 塑膠';
      }
    }
  };

  Workshop.prototype.setMsg = function (text, kind, ms) {
    if (!this.els.msg) return;
    this.els.msg.textContent = text;
    this.els.msg.className = 'ws-msg show ' + (kind || '');
    if (this.msgTimer) window.clearTimeout(this.msgTimer);
    const self = this;
    this.msgTimer = window.setTimeout(function () {
      self.els.msg.className = 'ws-msg';
      self.msgTimer = null;
    }, ms || 3200);
  };

  // ── 對外提供的裝備資料 ────────────────────────────────────────
  Workshop.prototype.getLookIds = function () {
    const out = {};
    JC.PART_SLOTS.forEach(function (s) { out[s.key] = this.data.equipped[s.key]; }, this);
    return out;
  };

  Workshop.prototype.getGearMods = function () {
    return JC.gearFromLoadout(this.data.equipped, this.data.lab);
  };

  Workshop.prototype.notifyGame = function () {
    this.refreshSummary();
    try { this.onChange(); } catch (err) { /* 忽略 */ }
  };

  Workshop.prototype.resetAll = function () {
    this.data = freshData();
    this.data.lastTick = Date.now();
    this.lastRatio = 1;
    this.collectReadyAt = 0;
    this.renderMachines();
    this.renderParts();
    this.renderLab();
    this.refresh();
    this.showPartInfo('skin', 'clear');
    this.setMsg('工坊已重置回初始狀態。', 'good');
    this.notifyGame();
    this.save();
  };

  // ── 主迴圈：以實際時間生產（含分頁休眠期間）─────────────────────
  Workshop.prototype.loop = function () {
    this._raf = requestAnimationFrame(this.loop);
    const nowMs = Date.now();
    const dt = Math.max(0, (nowMs - this.lastMs) / 1000);
    this.lastMs = nowMs;
    if (dt > 0) this.advance(dt);
    this.previewAcc += dt;
    this.uiAcc += dt;
    this.saveAcc += dt;
    this.drawPreview(performance.now() / 1000);
    if (this.uiAcc >= 0.2) {
      this.uiAcc = 0;
      this.refresh();
    }
    if (this.saveAcc >= 3) {
      this.saveAcc = 0;
      this.save();
    }
  };

  Workshop.MACHINES = MACHINES;
  JC.Workshop = Workshop;
})();

/*
 * 寶特瓶火箭：自訂配件、實驗室強化資料，以及共用繪製函式
 * （主遊戲角色與下方工坊預覽都使用 JC.BottleArt.draw）
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const TAU = Math.PI * 2;
  const OUT = '#271d30';

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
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
  function star(ctx, cx, cy, points, outer, inner, rot) {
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

  const PART_SLOTS = [
    { key: 'skin', label: '瓶身', icon: '🧴' },
    { key: 'cap', label: '瓶蓋', icon: '👑' },
    { key: 'fins', label: '尾翼', icon: '🪽' },
    { key: 'nozzle', label: '噴嘴', icon: '🔥' },
    { key: 'label', label: '貼紙', icon: '🏷️' }
  ];

  // 配件：cost 為 null 代表預設擁有；mods 套用至裝備加成
  const PARTS = {
    skin: [
      {
        id: 'clear', name: '透明原味', short: '無加成', desc: '經典透明瓶身，無特殊效果。',
        cost: null, mods: {},
        tint: '#8fe3f5', tint2: '#e3f9ff', labelBg: '#ffe9a8', labelInk: '#5a3828', stripe: '#ff9a6b'
      },
      {
        id: 'matcha', name: '抹茶拿鐵', short: '跳躍 +3%', desc: '瓶身輕盈：跳躍初速 +3%。',
        cost: { plastic: 36, cores: 1 }, mods: { maxJump: 0.03 },
        tint: '#a7d69c', tint2: '#eef9df', labelBg: '#2f6b4f', labelInk: '#fff3d0', stripe: '#ffe9a8'
      },
      {
        id: 'cola', name: '深夜可樂', short: '耐久上限 +12', desc: '瓶身厚實：瓶身耐久上限 +12。',
        cost: { plastic: 55, gas: 25, parts: 4 }, mods: { maxIntegrity: 12 },
        tint: '#9a6b55', tint2: '#e6bb9d', labelBg: '#b3262b', labelInk: '#fff3e0', stripe: '#ffe9c9'
      },
      {
        id: 'grape', name: '葡萄氣泡', short: '星塵 +15%', desc: '星塵價值 +15%。',
        cost: { plastic: 65, parts: 6, cores: 2 }, mods: { dustMult: 0.15 },
        tint: '#b18ae8', tint2: '#ebdeff', labelBg: '#4b2a8a', labelInk: '#ffe9ff', stripe: '#ffd6f2'
      }
    ],
    cap: [
      {
        id: 'classic', name: '原廠瓶蓋', short: '無加成', desc: '經典紅色瓶蓋，無特殊效果。',
        cost: null, mods: {}, color: '#f2645a', rim: '#ffd9a8'
      },
      {
        id: 'crown', name: '皇冠瓶蓋', short: '星塵 +10%', desc: '星塵價值 +10%。',
        cost: { plastic: 30, gas: 20, parts: 3 }, mods: { dustMult: 0.10 },
        color: '#ffd257', rim: '#fff3b0'
      },
      {
        id: 'sport', name: '運動吸嘴', short: '操控 +12%', desc: '空中操控 +12%。',
        cost: { plastic: 35, parts: 4 }, mods: { airAccel: 0.12 },
        color: '#4d8df0', rim: '#d8ecff'
      },
      {
        id: 'straw', name: '吸管潛望鏡', short: '蓄力 +8%', desc: '蓄力速度 +8%，視野更清楚。',
        cost: { plastic: 45, gas: 25, cores: 1 }, mods: { chargeRate: 0.08 },
        color: '#2fc4ae', rim: '#d3fff5'
      }
    ],
    fins: [
      {
        id: 'classic', name: '經典雙翼', short: '無加成', desc: '標準的紅白尾翼，無特殊效果。',
        cost: null, mods: {}, color: '#f2645a', accent: '#ffe0ad'
      },
      {
        id: 'delta', name: '三角加速翼', short: '水平 +8%', desc: '水平起跳初速 +8%。',
        cost: { plastic: 40, parts: 4 }, mods: { hMult: 0.08 },
        color: '#ffb347', accent: '#fff0c4'
      },
      {
        id: 'bubble', name: '泡泡穩定翼', short: '操控 +12%／耐久 +5', desc: '空中操控 +12%、瓶身耐久上限 +5。',
        cost: { plastic: 45, gas: 25, cores: 1 }, mods: { airAccel: 0.12, maxIntegrity: 5 },
        color: '#6fc9f2', accent: '#dff7ff'
      },
      {
        id: 'none', name: '無尾翼', short: '跳躍 +4%', desc: '減輕重量：跳躍初速 +4%。',
        cost: { plastic: 25, parts: 2 }, mods: { maxJump: 0.04 },
        color: '#8a93a6', accent: '#d7dceb'
      }
    ],
    nozzle: [
      {
        id: 'standard', name: '標準噴嘴', short: '無加成', desc: '普通塑膠瓶口，無特殊效果。',
        cost: null, mods: {}, metal: '#5c6988', ring: '#aab7d6', flame: ['#fff3c4', '#ffb347', '#ff5a36']
      },
      {
        id: 'wide', name: '廣角噴嘴', short: '操控 +14%', desc: '空中操控 +14%。',
        cost: { plastic: 35, gas: 25 }, mods: { airAccel: 0.14 },
        metal: '#4f86c6', ring: '#bfe0ff', flame: ['#e6fbff', '#63c7ff', '#2a7fff']
      },
      {
        id: 'jet', name: '高速噴嘴', short: '跳躍 +5%', desc: '跳躍初速 +5%。',
        cost: { plastic: 45, gas: 30, parts: 4 }, mods: { maxJump: 0.05 },
        metal: '#6b5b95', ring: '#d8c9ff', flame: ['#fff6c7', '#ffb347', '#ff4d7a']
      },
      {
        id: 'silent', name: '靜音噴嘴', short: '蓄力 +9%', desc: '蓄力速度 +9%。',
        cost: { plastic: 35, gas: 20, parts: 3, cores: 1 }, mods: { chargeRate: 0.09 },
        metal: '#4c5361', ring: '#9aa4b5', flame: ['#effffc', '#7fe6d8', '#3aa8b8']
      }
    ],
    label: [
      { id: 'star', name: '星星貼紙', short: '無加成', desc: '經典星星，無特殊效果。', cost: null, mods: {}, icon: 'star', color: '#ffe27a' },
      { id: 'flame', name: '火焰貼紙', short: '星塵 +6%', desc: '星塵價值 +6%。', cost: { plastic: 25, parts: 2 }, mods: { dustMult: 0.06 }, icon: 'flame', color: '#ff8a4c' },
      { id: 'bolt', name: '閃電貼紙', short: '耐久 +6', desc: '瓶身耐久上限 +6。', cost: { plastic: 25, gas: 15 }, mods: { maxIntegrity: 6 }, icon: 'bolt', color: '#8fd3ff' },
      { id: 'smile', name: '笑臉貼紙', short: '操控 +5%', desc: '空中操控 +5%。', cost: { plastic: 25, gas: 15, parts: 2 }, mods: { airAccel: 0.05 }, icon: 'smile', color: '#ffd0e0' }
    ]
  };

  // 實驗室永久強化（皆為純強化；lvl 為購買前等級，回傳下一個等級的費用）
  const LAB_UPGRADES = [
    {
      id: 'thick_wall', name: '加厚瓶壁', icon: '🧱', max: 5,
      per: { maxIntegrity: 18 },
      desc: '瓶身耐久上限 +18／級。',
      cost: function (lvl) { return { plastic: 40 + 25 * lvl, parts: 2 + lvl }; }
    },
    {
      id: 'light_frame', name: '輕量骨架', icon: '🪶', max: 4,
      per: { maxJump: 0.03, chargeRate: 0.05 },
      desc: '跳躍初速 +3%、蓄力速度 +5%／級。',
      cost: function (lvl) { return { plastic: 50 + 25 * lvl, gas: 20 + 12 * lvl }; }
    },
    {
      id: 'high_pressure', name: '高壓充填', icon: '🌡️', max: 4,
      per: { chargeRate: 0.08, maxJump: 0.02 },
      desc: '蓄力速度 +8%、跳躍初速 +2%／級。',
      cost: function (lvl) { return { gas: 28 + 16 * lvl, cores: 1 + Math.floor(lvl / 2) }; }
    },
    {
      id: 'salvage_arm', name: '回收機械臂', icon: '🦾', max: 3,
      per: { ejectaPickup: 0.45, capsuleRepair: 5, capsuleDust: 4, dustMult: 0.04 },
      desc: '噴出物拾取範圍 +45%、星塵價值 +4%／級；每撿回膠囊額外修復瓶身 5 點、獲得 4 星塵。',
      cost: function (lvl) { return { plastic: 30 + 18 * lvl, parts: 3 + 2 * lvl }; }
    },
    {
      id: 'auto_repair', name: '緊急修補', icon: '🧰', max: 3,
      per: { campRepair: 10, rebuildRatio: 0.05 },
      desc: '營火對瓶身的修復 +10／級；撿回空瓶重組時的耐久比例 +5%／級。',
      cost: function (lvl) { return { parts: 4 + 2 * lvl, gas: 20 + 12 * lvl, cores: 1 + lvl }; }
    }
  ];

  function defaultLookIds() {
    return { skin: 'clear', cap: 'classic', fins: 'classic', nozzle: 'standard', label: 'star' };
  }

  function findPart(slot, id) {
    const list = PARTS[slot] || [];
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function resolveLook(lookIds) {
    const ids = lookIds || defaultLookIds();
    const out = {};
    PART_SLOTS.forEach(function (s) { out[s.key] = findPart(s.key, ids[s.key]); });
    return out;
  }

  function ownedDefaults() {
    const out = {};
    PART_SLOTS.forEach(function (s) { out[s.key] = [PARTS[s.key][0].id]; });
    return out;
  }

  function emptyGearMods() {
    return {
      maxJumpMult: 1, hMult: 1, airAccelMult: 1, chargeRateMult: 1, landStunMult: 1,
      dustMult: 1, pickupRadiusMult: 1, ejectaPickupRadiusMult: 1,
      fallDamageMult: 1, bottleDamageMult: 1,
      maxIntegrityFlat: 0, maxHpFlat: 0, capsuleRepair: 0, capsuleDust: 0,
      campRepairBonus: 0, rebuildRatioBonus: 0
    };
  }

  // 把配件／實驗室的 mods 累加到 gear 結構；amount 可為等級倍率（實驗室用 lvl）
  function applyMods(gear, mods, amount) {
    if (!mods) return gear;
    const k = amount === undefined ? 1 : amount;
    if (!k) return gear;
    Object.keys(mods).forEach(function (key) {
      const val = mods[key] * k;
      switch (key) {
        case 'maxJump': gear.maxJumpMult *= (1 + val); break;
        case 'hMult': gear.hMult *= (1 + val); break;
        case 'airAccel': gear.airAccelMult *= (1 + val); break;
        case 'chargeRate': gear.chargeRateMult *= (1 + val); break;
        case 'landStun': gear.landStunMult *= (1 + val); break;
        case 'dustMult': gear.dustMult *= (1 + val); break;
        case 'pickupRadius': gear.pickupRadiusMult *= (1 + val); break;
        case 'ejectaPickup': gear.ejectaPickupRadiusMult *= (1 + val); break;
        case 'fallDamage': gear.fallDamageMult *= (1 + val); break;
        case 'bottleDamage': gear.bottleDamageMult *= (1 + val); break;
        case 'maxIntegrity': gear.maxIntegrityFlat += val; break;
        case 'maxHp': gear.maxHpFlat += val; break;
        case 'capsuleRepair': gear.capsuleRepair += val; break;
        case 'capsuleDust': gear.capsuleDust += val; break;
        case 'campRepair': gear.campRepairBonus += val; break;
        case 'rebuildRatio': gear.rebuildRatioBonus += val; break;
        default: break;
      }
    });
    return gear;
  }

  // 由工坊狀態取得已裝備配件與實驗室等級的總加成
  function gearFromLoadout(lookIds, labLevels) {
    const gear = emptyGearMods();
    const look = resolveLook(lookIds);
    PART_SLOTS.forEach(function (s) { applyMods(gear, look[s.key].mods, 1); });
    const labs = labLevels || {};
    LAB_UPGRADES.forEach(function (lab) {
      const lv = labs[lab.id] || 0;
      if (lv > 0) applyMods(gear, lab.per, lv);
    });
    gear.maxJumpMult = clamp(gear.maxJumpMult, 0.35, 2.5);
    gear.hMult = clamp(gear.hMult, 0.35, 2.5);
    gear.airAccelMult = clamp(gear.airAccelMult, 0.3, 3);
    gear.chargeRateMult = clamp(gear.chargeRateMult, 0.3, 3);
    gear.landStunMult = clamp(gear.landStunMult, 0.2, 2.5);
    gear.dustMult = clamp(gear.dustMult, 0.2, 4);
    gear.fallDamageMult = clamp(gear.fallDamageMult, 0.2, 3);
    gear.bottleDamageMult = clamp(gear.bottleDamageMult, 0.3, 3);
    gear.ejectaPickupRadiusMult = clamp(gear.ejectaPickupRadiusMult, 0.3, 4);
    return gear;
  }

  // ── 繪製 ───────────────────────────────────────────────────────
  function drawFins(ctx, fin) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = OUT;
    if (fin.id === 'none') {
      // 無尾翼：兩側小小的噴射穩定片
      ctx.fillStyle = fin.color;
      rr(ctx, -20, -8, 5, 7, 2); ctx.fill(); ctx.stroke();
      rr(ctx, 15, -8, 5, 7, 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      return;
    }
    if (fin.id === 'bubble') {
      [-1, 1].forEach(function (side) {
        ctx.save();
        ctx.translate(side * 21, -13);
        ctx.rotate(side * 0.22);
        ctx.fillStyle = fin.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.8, 11.2, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(-2 * side, -3.2, 2.2, 3.2, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      });
    } else if (fin.id === 'delta') {
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(side * 14, -7);
        ctx.lineTo(side * 29, -1);
        ctx.lineTo(side * 20, -23);
        ctx.lineTo(side * 14, -21);
        ctx.closePath();
        ctx.fillStyle = fin.color;
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = fin.accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(side * 17, -8);
        ctx.lineTo(side * 23, -5.5);
        ctx.stroke();
        ctx.strokeStyle = OUT;
        ctx.lineWidth = 2.2;
      });
    } else {
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(side * 14, -8);
        ctx.lineTo(side * 26, -1.5);
        ctx.lineTo(side * 23.5, -19);
        ctx.lineTo(side * 15, -17);
        ctx.closePath();
        ctx.fillStyle = fin.color;
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = fin.accent;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(side * 17, -9.5);
        ctx.lineTo(side * 23, -4.2);
        ctx.stroke();
        ctx.strokeStyle = OUT;
        ctx.lineWidth = 2.2;
      });
    }
    ctx.restore();
  }

  function drawCap(ctx, cap) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = OUT;
    if (cap.id === 'crown') {
      // 皇冠造型瓶蓋：戴在瓶口後方
      const g = ctx.createLinearGradient(0, -57, 0, -43);
      g.addColorStop(0, '#fff2a8'); g.addColorStop(0.5, '#ffd257'); g.addColorStop(1, '#e39a2a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-13, -46);
      ctx.lineTo(-17, -59);
      ctx.lineTo(-8, -52);
      ctx.lineTo(-4, -63);
      ctx.lineTo(0, -53);
      ctx.lineTo(4, -63);
      ctx.lineTo(8, -52);
      ctx.lineTo(17, -59);
      ctx.lineTo(13, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cap.rim;
      ctx.beginPath(); ctx.arc(-16, -58, 2.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(16, -58, 2.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff6f86';
      ctx.beginPath(); ctx.arc(0, -49.5, 2.1, 0, TAU); ctx.fill();
    } else if (cap.id === 'straw') {
      // 潛望鏡吸管
      ctx.lineCap = 'round';
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(8, -46);
      ctx.lineTo(11, -62);
      ctx.lineTo(21, -66);
      ctx.stroke();
      ctx.strokeStyle = cap.color;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(8, -46);
      ctx.lineTo(11, -62);
      ctx.lineTo(21, -66);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(9.5, -47);
      ctx.lineTo(12.2, -61);
      ctx.stroke();
    } else {
      // 瓶口環／運動吸嘴
      ctx.fillStyle = cap.color;
      rr(ctx, -13, -52, 26, 6.2, 3.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cap.rim;
      rr(ctx, -10.5, -51, 21, 2, 1);
      ctx.fill();
      if (cap.id === 'sport') {
        ctx.fillStyle = cap.color;
        rr(ctx, 8, -58, 5.5, 8, 2.2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPilotInside(ctx, opts) {
    const t = opts.time || 0;
    const HOOD = '#f2645a', HOOD_DARK = '#d84e4b', CREAM = '#ffe7c2', FACE = '#ffe9cf', SCARF = '#2fc4ae';
    ctx.save();
    ctx.translate(0, -29);
    ctx.scale(0.86, 0.86);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2.2;

    // 圍巾尾
    const wave = Math.sin(t * 7.5 + (opts.phase || 0)) * 2.3 + clamp((opts.vx || 0) / 90, -8, 8);
    ctx.fillStyle = SCARF;
    ctx.beginPath();
    ctx.moveTo(-5, -25);
    ctx.quadraticCurveTo(-16, -27 + wave * 0.5, -27, -21 - wave);
    ctx.quadraticCurveTo(-32, -18 - wave, -31, -13 - wave * 0.6);
    ctx.quadraticCurveTo(-22, -15 - wave * 0.3, -16, -17 + wave * 0.3);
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

    // 身體
    ctx.fillStyle = CREAM;
    rr(ctx, -11, -27, 22, 22, 9);
    ctx.fill();
    ctx.stroke();

    // 手臂
    ctx.fillStyle = HOOD;
    ctx.beginPath(); ctx.arc(-10.5, -16, 4.6, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(10.5, -16, 4.6, 0, TAU); ctx.fill(); ctx.stroke();

    // 兜帽
    ctx.fillStyle = HOOD;
    ctx.beginPath(); ctx.arc(0, -33.5, 13.6, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -33.5, 9.6, -2.42, -1.62); ctx.stroke();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;

    // 臉
    ctx.fillStyle = FACE;
    ctx.beginPath(); ctx.ellipse(4, -31, 8.5, 8.1, 0, 0, TAU); ctx.fill();

    // 腮紅
    ctx.fillStyle = 'rgba(255,138,138,0.55)';
    ctx.beginPath(); ctx.ellipse(9.2, -27.6, 1.9, 1.3, 0, 0, TAU); ctx.fill();

    // 眼睛
    const blinking = ((t + (opts.blinkOffset || 0)) % 3.7) < 0.12;
    ctx.fillStyle = OUT;
    if (blinking) {
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0.8, -32.2); ctx.lineTo(3.6, -32.2);
      ctx.moveTo(6.6, -32.2); ctx.lineTo(9.4, -32.2);
      ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(2.3, -32.2, 1.65, 2.85, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(7.8, -32.2, 1.65, 2.85, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(2.9, -33.2, 0.62, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(8.4, -33.2, 0.62, 0, TAU); ctx.fill();
    }
    // 嘴巴
    ctx.strokeStyle = 'rgba(43,33,51,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(5, -28.5, 2.1, 0.2 * Math.PI, 0.82 * Math.PI); ctx.stroke();

    // 圍巾本體
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;
    ctx.fillStyle = SCARF;
    rr(ctx, -10.5, -24.5, 21, 6.2, 3.1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBody(ctx, skin) {
    ctx.save();
    const g = ctx.createLinearGradient(0, -52, 0, -6);
    g.addColorStop(0, skin.tint2);
    g.addColorStop(0.45, skin.tint);
    g.addColorStop(1, skin.tint);
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-12.5, -7);
    ctx.lineTo(12.5, -7);
    ctx.quadraticCurveTo(17, -7, 17, -13.5);
    ctx.lineTo(17, -40);
    ctx.quadraticCurveTo(17, -46.5, 10.5, -48.5);
    ctx.lineTo(8.5, -50);
    ctx.lineTo(8.5, -52.5);
    ctx.lineTo(-8.5, -52.5);
    ctx.lineTo(-8.5, -50);
    ctx.lineTo(-10.5, -48.5);
    ctx.quadraticCurveTo(-17, -46.5, -17, -40);
    ctx.lineTo(-17, -13.5);
    ctx.quadraticCurveTo(-17, -7, -12.5, -7);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2.3;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 瓶身反光
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11.5, -42);
    ctx.lineTo(-11.5, -17);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(12.5, -41);
    ctx.lineTo(12.5, -20);
    ctx.stroke();

    // 保特瓶橫向壓紋
    ctx.strokeStyle = 'rgba(20,30,50,0.22)';
    ctx.lineWidth = 1.2;
    [-43, -15.5, -11.5].forEach(function (yy) {
      ctx.beginPath();
      ctx.moveTo(-14.5, yy);
      ctx.quadraticCurveTo(0, yy + 1.8, 14.5, yy);
      ctx.stroke();
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    [-42, -14.5, -10.5].forEach(function (yy) {
      ctx.beginPath();
      ctx.moveTo(-13.5, yy + 1);
      ctx.quadraticCurveTo(0, yy + 2.6, 13.5, yy + 1);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawSticker(ctx, label, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = label.color;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    if (label.icon === 'star') {
      star(ctx, 0, 0, 5, r, r * 0.45, 0.12);
      ctx.fill(); ctx.stroke();
    } else if (label.icon === 'flame') {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.15, r * 0.55, r * 0.55);
      ctx.quadraticCurveTo(0, r * 1.1, -r * 0.65, r * 0.5);
      ctx.quadraticCurveTo(-r * 0.95, -r * 0.1, -r * 0.2, -r * 0.3);
      ctx.quadraticCurveTo(-r * 0.2, -r * 0.7, 0, -r * 1.05);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff1b8';
      ctx.beginPath(); ctx.ellipse(0, r * 0.35, r * 0.32, r * 0.42, 0, 0, TAU); ctx.fill();
    } else if (label.icon === 'bolt') {
      ctx.beginPath();
      ctx.moveTo(r * 0.2, -r * 1.05);
      ctx.lineTo(-r * 0.6, r * 0.12);
      ctx.lineTo(-r * 0.05, r * 0.12);
      ctx.lineTo(-r * 0.25, r * 1.05);
      ctx.lineTo(r * 0.65, -r * 0.2);
      ctx.lineTo(r * 0.1, -r * 0.2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.2, r * 0.14, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.2, r * 0.14, 0, TAU); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.5, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
    }
    ctx.restore();
  }

  function drawLabel(ctx, skin, label) {
    ctx.save();
    // 環繞瓶身的貼紙帶
    rr(ctx, -16.5, -39, 33, 20, 5.5);
    ctx.fillStyle = skin.labelBg;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(35,24,40,0.45)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // 兩側斜紋
    ctx.save();
    rr(ctx, -16.5, -39, 33, 20, 5.5);
    ctx.clip();
    ctx.fillStyle = skin.stripe || '#ffffff';
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(-17, -39); ctx.lineTo(-11, -39); ctx.lineTo(-17, -25); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(17, -22); ctx.lineTo(11, -19); ctx.lineTo(17, -13); ctx.closePath(); ctx.fill();
    ctx.restore();
    // 貼紙
    drawSticker(ctx, label, 0, -29, 6.2);
    ctx.restore();
  }

  function drawCracks(ctx, ratio) {
    if (ratio >= 0.55) return;
    const sev = clamp(1 - ratio / 0.55, 0, 1);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(38,26,46,' + (0.55 + 0.35 * sev).toFixed(3) + ')';
    ctx.lineWidth = 1.5;
    const cracks = [
      [[-10, -45], [-4, -38], [-8, -32], [0, -26]],
      [[10, -44], [5, -36], [9, -31], [3, -25]],
      [[-13, -16], [-8, -20], [-11, -24]]
    ];
    const n = sev > 0.6 ? 3 : sev > 0.25 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const pts = cracks[i];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-9, -44); ctx.lineTo(-4, -38); ctx.stroke();
    ctx.restore();
  }

  function drawNozzle(ctx, nozzle) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2.2;
    const g = ctx.createLinearGradient(-10, 0, 10, 0);
    g.addColorStop(0, '#2e3448');
    g.addColorStop(0.45, nozzle.metal);
    g.addColorStop(1, '#1f2434');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (nozzle.id === 'wide') {
      ctx.moveTo(-6.5, -6); ctx.lineTo(6.5, -6); ctx.lineTo(12.5, 0.5); ctx.lineTo(-12.5, 0.5);
    } else if (nozzle.id === 'jet') {
      ctx.moveTo(-5, -6); ctx.lineTo(5, -6); ctx.lineTo(8, 0.5); ctx.lineTo(-8, 0.5);
    } else if (nozzle.id === 'silent') {
      ctx.moveTo(-6.5, -6); ctx.lineTo(6.5, -6); ctx.lineTo(8, -1); ctx.quadraticCurveTo(8, 0.5, 6.5, 0.5);
      ctx.lineTo(-6.5, 0.5); ctx.quadraticCurveTo(-8, 0.5, -8, -1);
    } else {
      ctx.moveTo(-6, -6); ctx.lineTo(6, -6); ctx.lineTo(9.5, 0.5); ctx.lineTo(-9.5, 0.5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 噴嘴環
    ctx.fillStyle = nozzle.ring;
    rr(ctx, -7, -5.2, 14, 2.6, 1.3);
    ctx.fill();
    if (nozzle.id === 'silent') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-4.5, -1); ctx.lineTo(-6.5, 0); ctx.moveTo(4.5, -1); ctx.lineTo(6.5, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFlames(ctx, nozzle, opts) {
    const thrust = clamp(opts.thrust || 0, 0, 1.6);
    const charge = clamp(opts.charge || 0, 0, 1);
    const power = thrust + charge * 0.85;
    if (power <= 0.03 && !opts.forceFlame) return;
    const t = opts.time || 0;
    const colors = nozzle.flame;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(0, 1);
    const flick = 1 + Math.sin(t * 31) * 0.08 + Math.sin(t * 53 + 1.1) * 0.05;
    const len = (9 + thrust * 34 + charge * 12) * flick;
    const sway = Math.sin(t * 23) * (1.4 + thrust * 2.2);
    function flame(width, length, color, alpha) {
      ctx.globalAlpha = alpha;
      const g = ctx.createLinearGradient(0, -2, 0, length);
      g.addColorStop(0, color);
      g.addColorStop(0.55, color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-width, 0);
      ctx.quadraticCurveTo(-width * 0.95, length * 0.5, sway, length);
      ctx.quadraticCurveTo(width * 0.95, length * 0.5, width, 0);
      ctx.closePath();
      ctx.fill();
    }
    flame(9.5, len, colors[2], 0.8);
    flame(6.4, len * 0.78, colors[1], 0.9);
    flame(3.3, len * 0.5, colors[0], 0.95);
    // 側邊小火焰
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = colors[1];
    ctx.beginPath();
    ctx.moveTo(-7.5, 1);
    ctx.quadraticCurveTo(-11 - Math.sin(t * 20) * 1.5, 8, -5.5, 10 + thrust * 4);
    ctx.quadraticCurveTo(-5.8, 5, -4.5, 1);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(7.5, 1);
    ctx.quadraticCurveTo(11 + Math.sin(t * 22 + 0.8) * 1.5, 8, 5.5, 10 + thrust * 4);
    ctx.quadraticCurveTo(5.8, 5, 4.5, 1);
    ctx.closePath(); ctx.fill();
    // 俯衝時從尾翼旁向下噴射
    if (opts.diving) {
      ctx.globalAlpha = 0.7;
      flame(4.2, 20 + Math.sin(t * 26) * 3, colors[1], 0.8);
    }
    ctx.restore();
  }

  /**
   * 以「瓶底中心（腳底）」為原點繪製寶特瓶火箭與坐在裡面的駕駛員。
   * 呼叫端負責 translate / scale / rotate / 面向鏡像。
   */
  function drawBottle(ctx, look, opts) {
    opts = opts || {};
    drawFins(ctx, look.fins);
    drawCap(ctx, look.cap);
    drawPilotInside(ctx, opts);
    drawBody(ctx, look.skin);
    drawLabel(ctx, look.skin, look.label);
    const ratio = opts.integrityRatio === undefined ? 1 : clamp(opts.integrityRatio, 0, 1);
    drawCracks(ctx, ratio);
    drawNozzle(ctx, look.nozzle);
    drawFlames(ctx, look.nozzle, opts);
  }

  JC.PART_SLOTS = PART_SLOTS;
  JC.PARTS = PARTS;
  JC.LAB_UPGRADES = LAB_UPGRADES;
  JC.defaultLookIds = defaultLookIds;
  JC.resolveLook = resolveLook;
  JC.findPart = findPart;
  JC.ownedDefaults = ownedDefaults;
  JC.emptyGearMods = emptyGearMods;
  JC.applyPartMods = applyMods;
  JC.gearFromLoadout = gearFromLoadout;
  JC.BottleArt = { draw: drawBottle };
})();

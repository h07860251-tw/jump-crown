/*
 * 能力（祝福）定義、數值結算與抽選
 * v0.2：擴充至 20 項（一般 8、稀有 8、超強力 4）。
 * 只有「超強力」稀有度才帶負面效果（取捨型）；一般與稀有皆為純正向。
 * 所有能力都圍繞「蓄力跳躍」與「寶特瓶火箭」的核心玩法。
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const RARITY_LABEL = { common: '一般', rare: '稀有', super: '超強力' };
  // 超強力最稀有：只有這一階的能力才帶負面效果（超強力＝高回報＋明確代價）
  const RARITY_WEIGHT = { common: 58, rare: 30, super: 12 };

  const BOONS = {
    // ── 一般 ─────────────────────────────────────────────────────
    spring_legs: {
      name: '彈簧腿', icon: '🦵', rarity: 'common', max: 3,
      tagline: '蓄得更快、跳得更高',
      desc: function (lv) { return '跳躍初速 +' + (5 * lv) + '%、蓄力速度 +' + (15 * lv) + '%。'; }
    },
    featherfall: {
      name: '羽落', icon: '🪶', rarity: 'common', max: 2,
      tagline: '下墜時按住跳躍，乘風緩降',
      desc: function (lv) { return '下墜時按住跳躍鍵，重力減少 ' + (25 * lv) + '%。'; }
    },
    cat_step: {
      name: '貓足', icon: '🐾', rarity: 'common', max: 2,
      tagline: '落地更穩，接連起跳更順',
      desc: function (lv) {
        return '落地硬直 -' + (25 * lv) + '%；落地後 ' + JC.CONFIG.run.catFastChargeWindow + ' 秒內開始蓄力，蓄力速度 +' + (25 * lv) + '%。';
      }
    },
    gale_boots: {
      name: '疾風靴', icon: '💨', rarity: 'common', max: 3,
      tagline: '橫向跳得更遠、空中更好操控',
      desc: function (lv) { return '水平起跳速度 +' + (12 * lv) + '%、空中操控 +' + (20 * lv) + '%。'; }
    },
    magnet: {
      name: '星塵磁鐵', icon: '🧲', rarity: 'common', max: 2,
      tagline: '把星塵與財富一起吸過來',
      desc: function (lv) { return '星塵拾取範圍 +' + (90 * lv) + '%、每顆星塵價值 +' + (20 * lv) + '%。'; }
    },
    heavy_cap: {
      name: '鉛錘瓶蓋', icon: '🔩', rarity: 'super', max: 2, tradeoff: true,
      tagline: '超強力：又沉又猛，落地也更硬',
      desc: function (lv) {
        return '蓄力速度 +' + (25 * lv) + '%、跳躍初速 +' + (6 * lv) + '%，但落地硬直 +' + (25 * lv) + '%。';
      }
    },
    leak_valve: {
      name: '洩壓閥', icon: '🌬️', rarity: 'super', max: 2, tradeoff: true,
      tagline: '超強力：噴得更靈活，但星塵從縫隙溜走',
      desc: function (lv) {
        return '蓄力速度 +' + (30 * lv) + '%、空中操控 +' + (25 * lv) + '%，但星塵價值 -' + (15 * lv) + '%。';
      }
    },
    recycler: {
      name: '回收達人', icon: '♻️', rarity: 'common', max: 2,
      tagline: '噴出去的，再撿回來就好',
      desc: function (lv) {
        return '噴出物拾取範圍 +' + (90 * lv) + '%；每撿回一個膠囊獲得 ' + (8 * lv) + ' 星塵，若已騎回瓶身則再修復 ' + (10 * lv) + ' 點耐久。';
      }
    },
    steady_fins: {
      name: '穩定尾翼', icon: '🪂', rarity: 'common', max: 2,
      tagline: '空中更穩、落地更順，沒有代價',
      desc: function (lv) {
        return '空中操控 +' + (20 * lv) + '%、落地硬直 -' + (15 * lv) + '%。';
      }
    },
    lucky_charm: {
      name: '招財護符', icon: '🍀', rarity: 'common', max: 2,
      tagline: '星塵滾滾來，招財又聚寶',
      desc: function (lv) {
        return '星塵價值 +' + (30 * lv) + '%、星塵拾取半徑 +' + (40 * lv) + '%。';
      }
    },

    // ── 稀有 ─────────────────────────────────────────────────────
    iron_heart: {
      name: '鐵膽', icon: '❤️', rarity: 'rare', max: 2,
      tagline: '多一顆心，多一次機會',
      desc: function (lv) { return '生命上限 +' + lv + '，並立刻回復 ' + lv + ' 點生命。'; }
    },
    double_jump: {
      name: '二段跳', icon: '🕊️', rarity: 'rare', max: 2,
      tagline: '在空中再蹬一次，挽回失足',
      desc: function (lv) {
        return '空中可再跳 ' + lv + ' 次，威力為最大跳躍的 ' + Math.round(JC.CONFIG.physics.airJumpPower * 100) + '%。每次起跳或落地時重置。';
      }
    },
    bouncy_sole: {
      name: '彈簧鞋', icon: '🥾', rarity: 'rare', max: 1,
      tagline: '從高處重摔時，自動彈回來',
      desc: function () {
        const p = JC.CONFIG.physics;
        return '從高處重摔落地（墜落速度 ≥ ' + p.bouncyMinImpact + '）時自動彈起，保留 ' +
          Math.round(p.bouncyHorizKeep * 100) + '% 水平速度；每次離地僅觸發一次。';
      }
    },
    wall_leap: {
      name: '蹬牆術', icon: '🧗', rarity: 'rare', max: 1,
      tagline: '把塔壁當成你的墊腳石',
      desc: function () {
        return '在空中貼住塔壁並朝牆推時，按跳躍可蹬牆躍起，不消耗二段跳；每次觸壁限一次。';
      }
    },
    eagle_eye: {
      name: '鷹眼', icon: '👁️', rarity: 'rare', max: 1,
      tagline: '看清每一道跳躍弧線',
      desc: function () { return '蓄力時顯示跳躍軌跡預覽，蓄力速度 +10%。'; }
    },
    phoenix_heart: {
      name: '不死鳥之心', icon: '🔥', rarity: 'rare', max: 1,
      tagline: '每次冒險，向死亡借一次機會',
      desc: function () {
        return '每次冒險免疫一次致命傷害：以 1 點生命復活、向上彈起，並獲得 ' +
          JC.CONFIG.physics.phoenixInvulnTime + ' 秒無敵。';
      }
    },
    lucky_star: {
      name: '幸運星', icon: '🌠', rarity: 'rare', max: 1,
      tagline: '營火更旺、選擇更多',
      desc: function () { return '營火的能力選項 +1（改為 4 選 1），營火回復量 +1。'; }
    },
    glass_body: {
      name: '玻璃瓶身', icon: '🔮', rarity: 'super', max: 1, tradeoff: true,
      tagline: '超強力：又輕又脆，飛得更遠但一摔就碎',
      desc: function () { return '跳躍初速 +12%、水平初速 +10%，但瓶身耐久上限 -30。'; }
    },
    overclock: {
      name: '超頻閥', icon: '⚡', rarity: 'super', max: 1, tradeoff: true,
      tagline: '超強力：火力全開，瓶身也哀號',
      desc: function () { return '蓄力速度 +15%、星塵價值 +30%，但瓶身受到的傷害 +35%。'; }
    },
    bottle_saver: {
      name: '防爆內襯', icon: '🛡️', rarity: 'rare', max: 1,
      tagline: '多一層緩衝，摔落時少痛一點',
      desc: function () { return '瓶身耐久上限 +15；瓶身受到的摔落傷害 -35%。'; }
    }
  };

  // 依稀有度分組排序：一般 8 → 超強力 4 → 稀有 8
  const BOON_ORDER = [
    'spring_legs', 'featherfall', 'cat_step', 'gale_boots', 'magnet',
    'recycler', 'steady_fins', 'lucky_charm',
    'heavy_cap', 'leak_valve', 'glass_body', 'overclock',
    'iron_heart', 'double_jump', 'bouncy_sole', 'wall_leap', 'eagle_eye',
    'phoenix_heart', 'lucky_star', 'bottle_saver'
  ];

  function levelOf(run, id) {
    return (run && run.boons && run.boons[id]) || 0;
  }

  // 把配件／商店的 gear 型加成疊進乘數與加總。
  // 徒步（onFoot）時只保留移動以外的加成（耐久、撿回範圍、修復、星塵等），讓跳躍手感回歸第一版。
  function mergeLoadout(acc, m, includeMovement) {
    if (!m) return;
    if (includeMovement) {
      acc.maxJumpMult *= m.maxJumpMult === undefined ? 1 : m.maxJumpMult;
      acc.hMult *= m.hMult === undefined ? 1 : m.hMult;
      acc.airAccelMult *= m.airAccelMult === undefined ? 1 : m.airAccelMult;
      acc.chargeRateMult *= m.chargeRateMult === undefined ? 1 : m.chargeRateMult;
      acc.landStunMult *= m.landStunMult === undefined ? 1 : m.landStunMult;
    }
    acc.maxHpFlat += m.maxHpFlat || 0;
    acc.maxIntegrityFlat += m.maxIntegrityFlat || 0;
    acc.dustMult *= m.dustMult === undefined ? 1 : m.dustMult;
    acc.pickupRadiusMult *= m.pickupRadiusMult === undefined ? 1 : m.pickupRadiusMult;
    acc.ejectaPickupRadiusMult *= m.ejectaPickupRadiusMult === undefined ? 1 : m.ejectaPickupRadiusMult;
    acc.fallDamageMult *= m.fallDamageMult === undefined ? 1 : m.fallDamageMult;
    acc.bottleDamageMult *= m.bottleDamageMult === undefined ? 1 : m.bottleDamageMult;
    acc.capsuleRepair += m.capsuleRepair || 0;
    acc.capsuleDust += m.capsuleDust || 0;
    acc.campRepairBonus += m.campRepairBonus || 0;
    acc.rebuildRatioBonus += m.rebuildRatioBonus || 0;
  }

  /**
   * 將能力、已裝備配件（run.gearMods）與本局商店升級（run.shopMods）結算成修正值。
   * onFoot = true 時（瓶身破裂、徒步狀態）跳過配件與商店的「移動」加成（跳躍、水平、操控、蓄力、落地硬直），
   * 讓徒步模式回歸第一版的基礎跳躍手感；但保留能力（撿回膠囊後生效）與非移動類加成
   * （耐久、星塵、噴出物拾取、修復、生命上限），避免撿回空瓶的過程變得更加困難。
   */
  function getMods(run, onFoot) {
    const cfg = JC.CONFIG;
    const P = cfg.physics;
    const R = cfg.run;
    const L = function (id) { return levelOf(run, id); };

    const spring = L('spring_legs'), feather = L('featherfall'), cat = L('cat_step');
    const gale = L('gale_boots'), magnet = L('magnet');
    const heavy = L('heavy_cap'), leak = L('leak_valve'), recycler = L('recycler');
    const steady = L('steady_fins'), charm = L('lucky_charm');
    const iron = L('iron_heart'), dj = L('double_jump');
    const bouncy = L('bouncy_sole'), wall = L('wall_leap'), eagle = L('eagle_eye');
    const phoenix = L('phoenix_heart'), lucky = L('lucky_star');
    const glass = L('glass_body'), over = L('overclock'), saver = L('bottle_saver');

    const acc = {
      maxHpFlat: 0,
      maxJumpMult: 1 + 0.05 * spring + 0.06 * heavy + 0.12 * glass,
      hMult: 1 + 0.12 * gale + 0.10 * glass,
      airAccelMult: 1 + 0.20 * gale + 0.25 * leak + 0.20 * steady,
      chargeRateMult: 1 + 0.15 * spring + 0.10 * eagle + 0.25 * heavy + 0.30 * leak + 0.15 * over,
      landStunMult: 1 - 0.25 * cat + 0.25 * heavy - 0.15 * steady,
      dustMult: (1 + 0.20 * magnet + 0.30 * over + 0.30 * charm) * Math.max(0.25, 1 - 0.15 * leak),
      pickupRadiusMult: 1 + 0.90 * magnet + 0.40 * charm,
      ejectaPickupRadiusMult: 1 + 0.90 * recycler,
      fallDamageMult: 1 - 0.35 * saver,
      bottleDamageMult: 1 + 0.35 * over,
      maxIntegrityFlat: 15 * saver - 30 * glass,
      capsuleRepair: 10 * recycler,
      capsuleDust: 8 * recycler,
      campRepairBonus: 0,
      rebuildRatioBonus: 0
    };

    const includeMovement = !onFoot;
    if (run && run.gearMods) mergeLoadout(acc, run.gearMods, includeMovement);
    if (run && run.shopMods) mergeLoadout(acc, run.shopMods, includeMovement);

    const maxHp = Math.max(1, Math.round(R.maxHp + iron + acc.maxHpFlat));
    const maxIntegrity = Math.max(30, Math.round(R.bottleMaxIntegrity + acc.maxIntegrityFlat));
    const chargeRateBase = Math.max(0.25, Math.min(3, acc.chargeRateMult));
    const landStunMult = Math.max(0.25, Math.min(2.2, acc.landStunMult));
    const dustMult = Math.max(0.1, acc.dustMult);
    const ejectaPickupRadiusMult = Math.max(0.3, acc.ejectaPickupRadiusMult);

    return {
      onFoot: !!onFoot,
      spring: spring, feather: feather, cat: cat, gale: gale, magnet: magnet,
      heavyCap: heavy, leakValve: leak, recycler: recycler, steadyFins: steady, luckyCharm: charm,
      iron: iron, doubleJumps: dj, bouncy: bouncy > 0, wallLeap: wall > 0,
      eagle: eagle > 0, phoenix: phoenix > 0, lucky: lucky,
      glassBody: glass, overclock: over, bottleSaver: saver,

      maxHp: maxHp,
      maxIntegrity: maxIntegrity,
      maxJump: P.maxJumpSpeed * Math.max(0.35, Math.min(2.5, acc.maxJumpMult)),
      chargeRateBase: chargeRateBase,
      fastChargeBonus: 0.25 * cat,
      fastChargeWindow: R.catFastChargeWindow,
      hMin: P.horizontalMin * Math.max(0.35, Math.min(2.5, acc.hMult)),
      hMax: P.horizontalMax * Math.max(0.35, Math.min(2.5, acc.hMult)),
      airAccel: P.airAccel * Math.max(0.25, Math.min(3, acc.airAccelMult)),
      landStunMult: landStunMult,
      glideReduction: 0.25 * feather,
      pickupRadius: R.dustPickupRadius * Math.max(0.3, acc.pickupRadiusMult),
      ejectaPickupRadius: R.ejectaPickupRadius * ejectaPickupRadiusMult,
      dustValue: Math.max(1, Math.round(R.dustBaseValue * dustMult)),
      dustMult: dustMult,
      capsuleRepair: acc.capsuleRepair,
      capsuleDust: acc.capsuleDust,
      campHeal: R.campHeal + lucky,
      boonChoices: R.boonChoices + lucky,
      campRepair: Math.max(0, R.bottleCampRepair + acc.campRepairBonus),
      rebuildRatio: Math.max(0.2, Math.min(1, R.bottleRebuildRatio + acc.rebuildRatioBonus)),
      fallDamageMult: Math.max(0.2, acc.fallDamageMult),
      bottleDamageMult: Math.max(0.3, acc.bottleDamageMult),
      maxHpFlat: acc.maxHpFlat
    };
  }

  // 依稀有度加權抽選，不重複；已滿級的能力不再出現
  function generateOffers(run, rng) {
    const count = getMods(run).boonChoices;
    const pool = BOON_ORDER
      .filter(function (id) { return levelOf(run, id) < BOONS[id].max; })
      .map(function (id) { return { id: id, weight: RARITY_WEIGHT[BOONS[id].rarity] }; });

    const offers = [];
    while (offers.length < count && pool.length > 0) {
      let total = 0;
      for (let i = 0; i < pool.length; i++) total += pool[i].weight;
      let roll = rng.next() * total;
      let picked = pool.length - 1;
      for (let i = 0; i < pool.length; i++) {
        roll -= pool[i].weight;
        if (roll <= 0) { picked = i; break; }
      }
      const item = pool.splice(picked, 1)[0];
      offers.push({ id: item.id, level: levelOf(run, item.id) + 1 });
    }
    return offers;
  }

  function boonSummary(run) {
    const out = [];
    BOON_ORDER.forEach(function (id) {
      const lv = levelOf(run, id);
      if (lv > 0) out.push({ id: id, level: lv, name: BOONS[id].name, icon: BOONS[id].icon, rarity: BOONS[id].rarity });
    });
    return out;
  }

  JC.BOONS = BOONS;
  JC.BOON_ORDER = BOON_ORDER;
  JC.RARITY_LABEL = RARITY_LABEL;
  JC.RARITY_WEIGHT = RARITY_WEIGHT;
  JC.getBoonLevel = levelOf;
  JC.getMods = getMods;
  JC.generateOffers = generateOffers;
  JC.boonSummary = boonSummary;
})();

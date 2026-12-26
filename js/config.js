/*
 * 躍冠：星塔試煉 — 核心設定檔（v0.2 寶特瓶火箭／七幕／摔落特效／工坊）
 * 所有影響手感、難度與節奏的主要參數都集中在這裡，方便調整。
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const TAU = Math.PI * 2;

  const CONFIG = {
    version: '0.2.0',

    // ── 畫面與塔的尺寸（邏輯座標 960 × 600）─────────────────────────
    view: {
      width: 960,
      height: 600,
      wallLeft: 26,   // 左塔壁內側
      wallRight: 934  // 右塔壁內側
    },

    tower: {
      acts: 7,              // 七幕：苔庭 → 暮色 → 星霜 → 熔岩 → 雷雲 → 極光 → 晨曦
      bands: 21,            // 整個塔 21 個「層帶」＝ 210 公尺
      bandsPerAct: 3,       // 每幕 3 層帶（30 公尺）
      bandHeight: 520,      // 每層帶高度（像素）
      stepsPerBand: 3,      // 每層帶 3 次跳躍（總共 63 跳）
      metersPerBand: 10,    // 每層帶換算 10 公尺
      topMargin: 280,       // 山頂上方保留的空間（讓星冠不被 HUD 遮住）
      bottomMargin: 120,    // 山腳下方保留的空間

      // 生成平台時的尺寸與距離
      campWidth: 196,
      goalWidth: 256,
      minDx: 84,            // 平台中心最小水平位移
      maxDx: 184,           // 一般跳躍最大水平位移（中心到中心）
      maxDxMoving: 146,     // 含移動平台時的最大水平位移
      crumbleChance: 0.14,  // 候選平台成為碎裂平台的機率（每幕再 + hazardRampPerAct × 幕數）
      movingChance: 0.14,   // 候選平台成為移動平台的機率
      thornChance: 0.28,    // 候選普通平台長荊棘的機率
      hazardRampPerAct: 0.015, // 越後面的幕，碎裂／移動／荊棘略微增加
      maxCrumblePerAct: 2,  // 每幕碎裂平台上限
      maxMovingPerAct: 2,   // 每幕移動平台上限
      movingRangeMin: 26,   // 移動平台水平擺盪半徑（像素）
      movingRangeMax: 38,
      movingSpeedMin: 0.85, // 擺盪角速度（rad/s）
      movingSpeedMax: 1.3,

      // 星塵（商店貨幣）配置
      coinChance: 0.78,     // 每次跳躍路徑出現星塵的機率
      extraCoinChance: 0.28 // 已出現時多一顆的機率
    },

    // ── 跳躍與移動手感（也是「步行模式」的第一版基準）────────────────
    physics: {
      fixedDt: 1 / 120,        // 固定物理步長（秒）
      gravity: 1900,           // 重力（px/s²）
      maxFallSpeed: 1400,      // 最大下墜速度（px/s）
      minJumpSpeed: 330,       // 蓄力 0 的起跳初速（px/s）
      maxJumpSpeed: 935,       // 蓄力 100% 的起跳初速（px/s）
      chargeTime: 0.62,        // 集滿蓄力所需秒數
      horizontalMin: 150,      // 蓄力 0 的水平起跳速度
      horizontalMax: 300,      // 蓄力 100% 的水平起跳速度
      airAccel: 190,           // 空中水平操控加速度（px/s²）
      airMaxFactor: 1.08,      // 空中水平速度上限 = hMax × 此值
      reverseThrustFactor: 2.0,// 按住與當前速度相反的方向時，空中加速度倍率（強化煞停／轉向）

      // 起跳角度隨「蓄力期間按住方向鍵的時間」改變：短按＝陡跳，按住越久＝越低平
      angleHoldTime: 0.38,          // 方向鍵按住多久達到最平角度（秒）
      angleHoldRecover: 2.5,        // 放開方向鍵後角度回復速度（× angleHoldTime 每秒）
      steepVerticalFactor: 1.08,    // 陡跳（方向鍵剛按）垂直初速倍率
      steepHorizontalFactor: 0.72,  // 陡跳水平初速倍率
      shallowVerticalFactor: 0.97,  // 最平（方向鍵按滿 angleHoldTime）垂直初速倍率
      shallowHorizontalFactor: 1.20,// 最平水平初速倍率

      // 寶特瓶專屬行進方向：低角度衝刺（蓄力時按住 S/↓＋方向）與俯衝（空中按住 S/↓）
      lowAngleVerticalFactor: 0.82,   // 低角度衝刺：垂直初速倍率
      lowAngleHorizontalFactor: 1.28, // 低角度衝刺：水平初速倍率
      diveAccel: 3400,                // 俯衝時額外下墜加速度（px/s²）
      diveMaxFallSpeed: 1650,         // 俯衝最高下墜速度

      landStunMinImpact: 300,  // 低於此落地速度不計硬直
      landStunPerSpeed: 1 / 5200,
      landStunMax: 0.16,       // 落地硬直上限（秒）

      playerWidth: 26,
      playerHeight: 44,
      footHalfWidth: 10,       // 腳掌判定半寬（平台邊緣容忍度）
      wallTouchHalfWidth: 13,

      // 二段跳／蹬牆
      airJumpPower: 0.82,      // 二段跳威力相對於最大跳躍
      wallJumpSpeedX: 290,
      wallJumpSpeedY: 790,

      // 彈簧鞋（落地自動反彈）
      bouncyMinImpact: 1000,   // 觸發反彈的最小落地速度
      bouncyRestitution: 0.82, // 反彈速度 = 落地速度 × 此值
      bouncyMinSpeed: 660,     // 反彈速度下限
      bouncyHorizKeep: 0.65,   // 反彈保留的水平速度比例

      // 荊棘與不死鳥
      thornInvulnTime: 1.3,    // 荊棘受傷後的無敵時間
      thornKnockUp: 560,       // 荊棘彈起速度
      thornKnockSide: 235,     // 荊棘水平擊退速度
      phoenixInvulnTime: 2.4,
      phoenixLaunch: 650
    },

    // ── 肉鴿流程、寶特瓶耐久、摔落分級與商店 ─────────────────────────
    run: {
      maxHp: 3,                  // 駕駛員初始生命
      campHeal: 1,               // 每次營火回復駕駛員生命
      boonChoices: 3,            // 每次營火的能力選項數

      // 寶特瓶火箭
      bottleMaxIntegrity: 100,   // 瓶身基礎耐久
      bottleCampRepair: 15,      // 騎乘時抵達營火的瓶身修復量
      bottleRebuildRatio: 0.45,  // 撿回空瓶重組後的耐久比例（步行時抵達營火會免費重組）
      thornBottleDamage: 18,     // 荊棘對瓶身的基礎傷害
      ejectaGravity: 1300,       // 噴出物落下的重力
      ejectaPickupRadius: 44,    // 噴出物基本拾取半徑
      ejectaPickupDelay: 0.9,    // 噴出後多久才能撿回（秒）
      diveFallBonus: 180,        // 俯衝落地時相當於額外增加的摔落高度（用於分級／傷害）

      // 摔落分級（依頂點到落點的高度差，px）：min 門檻、label 浮動字、dmg 瓶身傷害、shake 震動、ring 特效半徑倍率
      fallTiers: [
        { min: 0,    label: '',         dmg: 0,  shake: 0.8, ring: 0.0 },
        { min: 130,  label: '',         dmg: 0,  shake: 1.5, ring: 0.35 },
        { min: 340,  label: '重摔！',   dmg: 6,  shake: 2.8, ring: 0.6 },
        { min: 650,  label: '大摔落！', dmg: 14, shake: 4.2, ring: 0.85 },
        { min: 1050, label: '慘摔！！', dmg: 24, shake: 6.2, ring: 1.0 },
        { min: 1550, label: '天崩地裂！', dmg: 36, shake: 8.5, ring: 1.25 }
      ],

      // 平台與經濟
      crumbleDelay: 0.65,        // 站在碎裂平台上多久會崩落（秒）
      crumbleRespawn: 3.4,       // 碎裂平台重生時間（秒）
      dustBaseValue: 5,          // 每顆星塵的基本價值
      dustPickupRadius: 34,      // 基本星塵拾取半徑（像素）
      catFastChargeWindow: 0.35, // 貓足：落地後快速蓄力的判定窗（秒）
      shopPriceActRamp: 3,       // 商店商品每往後一幕加價
      maxParticles: 380
    }
  };

  // ── 七幕主題配色（依攀登進度平滑混合）────────────────────────────
  const PALETTES = [
    {
      id: 'moss', zone: '苔庭遺跡', subtitle: '晨霧與苔石',
      skyTop: '#153a55', skyBottom: '#f2c78d', sun: '#fff2c4', glow: '#ffd07a',
      far: '#7aa7a1', mid: '#4b7f77', near: '#2c5a56', fog: '#f8dfb4', accent: '#ffe58f',
      platformTop: '#abbda8', platformSide: '#425760', platformDark: '#2a3a44',
      platformEdge: '#dce8d3', moss: '#7aa96f', ambient: '#ffe9a8', hazard: '#ff6b7d'
    },
    {
      id: 'dusk', zone: '暮色斷崖', subtitle: '燃燒的黃昏',
      skyTop: '#2a2258', skyBottom: '#ef8c6c', sun: '#ffd592', glow: '#ff8d69',
      far: '#916795', mid: '#60477f', near: '#392e5f', fog: '#ffb594', accent: '#ffc27c',
      platformTop: '#b8a2aa', platformSide: '#4d3f61', platformDark: '#332843',
      platformEdge: '#ffe2d2', moss: '#c08a86', ambient: '#ffc680', hazard: '#ff6b7d'
    },
    {
      id: 'frost', zone: '星霜迴廊', subtitle: '雪落無聲',
      skyTop: '#07122e', skyBottom: '#284b7f', sun: '#eaf5ff', glow: '#9cc9ff',
      far: '#4f6d9f', mid: '#2b4274', near: '#16274d', fog: '#a9c7f0', accent: '#c4e6ff',
      platformTop: '#a2b9d9', platformSide: '#2c3b5c', platformDark: '#1b2742',
      platformEdge: '#e8f4ff', moss: '#7f9cc4', ambient: '#e3f2ff', hazard: '#ff6b7d'
    },
    {
      id: 'volcano', zone: '熔岩熔爐', subtitle: '熾熱的鼓動',
      skyTop: '#190b14', skyBottom: '#a53a2e', sun: '#ffd27a', glow: '#ff6a3d',
      far: '#6b2b36', mid: '#4a1d2c', near: '#2a1120', fog: '#ff8a5a', accent: '#ffb347',
      platformTop: '#9a7068', platformSide: '#48272b', platformDark: '#28141c',
      platformEdge: '#ffd2a8', moss: '#ff7a45', ambient: '#ffb347', hazard: '#ff5b5b'
    },
    {
      id: 'storm', zone: '雷雲渦流', subtitle: '轟鳴的蒼穹',
      skyTop: '#080d26', skyBottom: '#3b4b86', sun: '#dfe8ff', glow: '#8ea8ff',
      far: '#49598f', mid: '#2d386b', near: '#161c45', fog: '#a9b8f2', accent: '#a9c8ff',
      platformTop: '#8f9bc4', platformSide: '#30355f', platformDark: '#1b1e42',
      platformEdge: '#dfe6ff', moss: '#6f86d9', ambient: '#c7d5ff', hazard: '#ff6b7d'
    },
    {
      id: 'aurora', zone: '極光冰原', subtitle: '寂靜的極光',
      skyTop: '#031323', skyBottom: '#0f5c63', sun: '#e6fff8', glow: '#55e8bf',
      far: '#2c7d8a', mid: '#1b536e', near: '#0d304e', fog: '#9df0da', accent: '#7ff5d1',
      platformTop: '#9dd0cd', platformSide: '#214c64', platformDark: '#112b46',
      platformEdge: '#d9fff6', moss: '#66d9c0', ambient: '#aefce8', hazard: '#ff6b7d'
    },
    {
      id: 'dawn', zone: '晨曦王座', subtitle: '星冠在望',
      skyTop: '#3d3272', skyBottom: '#ffb56f', sun: '#fff3c3', glow: '#ffd98c',
      far: '#c58fa2', mid: '#8d6292', near: '#4e3c70', fog: '#ffd4a6', accent: '#ffe793',
      platformTop: '#e3c5aa', platformSide: '#5a455d', platformDark: '#3b2d42',
      platformEdge: '#fff3d4', moss: '#d3a582', ambient: '#ffe79b', hazard: '#ff6b7d'
    }
  ];

  const ROMAN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  // 依摔落高度回傳分级資料（附带 level 0..5）
  function fallTier(dist) {
    const tiers = CONFIG.run.fallTiers;
    let found = tiers[0];
    for (let i = 0; i < tiers.length; i++) {
      if (dist >= tiers[i].min) found = tiers[i];
    }
    return {
      level: tiers.indexOf(found), min: found.min, label: found.label,
      dmg: found.dmg, shake: found.shake, ring: found.ring
    };
  }

  JC.CONFIG = CONFIG;
  JC.PALETTES = PALETTES;
  JC.ROMAN = ROMAN;
  JC.TAU = TAU;
  JC.fallTier = fallTier;
})();

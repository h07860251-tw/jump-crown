/*
 * 星塔程序化生成
 * 每次冒險依種子產生 7 幕 × 3 層帶 × 3 跳（63 跳、210 公尺）的平台路線，
 * 每幕終點是營火（最後一幕是王座），沿途穿插碎裂平台、移動平台、荊棘與星塵。
 * 越後面的幕，特殊平台與荊棘的機率略微上升。
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const C = JC.CONFIG;
  const T = C.tower;
  const V = C.view;
  const P = C.physics;
  const TAU = Math.PI * 2;

  // 快取不同高度差下，全力起跳（含空中操控）能飛多遠
  const rangeCache = new Map();
  function fullChargeRange(dy) {
    const key = Math.round(dy * 4) / 4;
    if (rangeCache.has(key)) return rangeCache.get(key);
    const dt = 1 / 480;
    let x = 0, y = 0, vy = -P.maxJumpSpeed, vx = P.horizontalMax;
    let result = 0;
    for (let i = 0; i < 3000; i++) {
      vx = Math.min(P.horizontalMax * P.airMaxFactor, vx + P.airAccel * dt);
      vy = Math.min(P.maxFallSpeed, vy + P.gravity * dt);
      const prevY = y;
      x += vx * dt;
      y += vy * dt;
      if (vy > 0 && prevY < key && y >= key) { result = x; break; }
      if (y > key + 40) { result = x; break; }
    }
    rangeCache.set(key, result);
    return result;
  }

  function bandDys(rng) {
    for (let tries = 0; tries < 60; tries++) {
      const a = rng.range(150, 190);
      const b = rng.range(150, 190);
      const c = T.bandHeight - a - b;
      if (c >= 146 && c <= 204) return [a, b, c];
    }
    return [173.34, 173.33, 173.33];
  }

  function makePlatform(id, kind, type, x, y, w, elevation, band, act, rng) {
    return {
      id: id, kind: kind, type: type,
      x: x, baseX: x, prevX: x, y: y, w: w, h: kind === 'ground' ? 120 : 26,
      elevation: elevation, band: band, act: act,
      seed: rng.int(1, 0x7fffffff),
      moveRange: 0, moveSpeed: 0, movePhase: 0,
      thorns: null,
      broken: false, standTimer: 0, respawnTimer: 0, appear: 0,
      activated: false
    };
  }

  function generateTower(seed) {
    const rng = JC.makeRng((seed ^ 0x9e3779b9) >>> 0);
    const groundY = T.topMargin + T.bands * T.bandHeight;
    const worldH = groundY + T.bottomMargin;

    const ground = makePlatform(0, 'ground', 'ground', V.width / 2, groundY,
      V.wallRight - V.wallLeft, 0, -1, -1, rng);
    ground.h = T.bottomMargin;

    const platforms = [ground];
    const camps = [];
    const coins = [];
    const warnings = [];
    let goal = null;

    let prev = ground;
    let prevX = V.width / 2;
    let trend = rng.sign();
    let nextId = 1;

    function addCoins(prevP, nextP) {
      let count = rng.chance(T.coinChance) ? 1 : 0;
      if (count > 0 && rng.chance(T.extraCoinChance)) count = 2;
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? rng.range(0.38, 0.62) : (i === 0 ? rng.range(0.27, 0.41) : rng.range(0.59, 0.73));
        let cx = JC.lerp(prevP.x, nextP.x, t) + rng.range(-8, 8);
        const cy = Math.min(prevP.y, nextP.y) - rng.range(24, 46);
        if (nextP.thorns && cx > nextP.thorns.x1 - 12 && cx < nextP.thorns.x2 + 12) {
          cx = nextP.thorns.side === -1
            ? Math.max(cx, nextP.thorns.x2 + 22)
            : Math.min(cx, nextP.thorns.x1 - 22);
        }
        cx = JC.clamp(cx, V.wallLeft + 26, V.wallRight - 26);
        coins.push({ x: cx, y: cy, phase: rng.range(0, TAU), taken: false, value: 1, bob: rng.range(0.7, 1.3) });
      }
    }

    function validate(prevP, nextP) {
      const dy = prevP.y - nextP.y;
      const dx = Math.abs(nextP.x - prevP.x) + (prevP.moveRange || 0) + (nextP.moveRange || 0);
      const needed = Math.max(0, dx - prevP.w / 2 - nextP.w / 2 + 8);
      const reach = fullChargeRange(dy);
      if (needed > reach * 0.88) {
        warnings.push({
          prev: prevP.id, next: nextP.id, dy: Math.round(dy * 10) / 10,
          needed: Math.round(needed), reach: Math.round(reach)
        });
      }
      return dy;
    }

    for (let act = 0; act < T.acts; act++) {
      let actCrumble = 0;
      let actMoving = 0;
      const ramp = act * (T.hazardRampPerAct || 0);

      for (let bandInAct = 0; bandInAct < T.bandsPerAct; bandInAct++) {
        const band = act * T.bandsPerAct + bandInAct;
        const bandStartE = band * T.bandHeight;
        const dys = bandDys(rng);
        let cum = 0;

        for (let step = 0; step < T.stepsPerBand; step++) {
          cum += dys[step];
          const elev = bandStartE + cum;
          const y = groundY - elev;
          const isEndpoint = bandInAct === T.bandsPerAct - 1 && step === T.stepsPerBand - 1;
          let node;

          if (isEndpoint) {
            const kind = act < T.acts - 1 ? 'camp' : 'goal';
            const w = kind === 'camp' ? T.campWidth : T.goalWidth;
            node = makePlatform(nextId++, kind, kind, V.width / 2, y, w, elev, band, act, rng);
            if (kind === 'camp') camps.push(node); else goal = node;
          } else {
            const candidate = !(bandInAct === 0 && step === 0) && step < T.stepsPerBand - 1;
            let type = 'normal';
            if (candidate) {
              const roll = rng.next();
              if (roll < T.crumbleChance + ramp && actCrumble < T.maxCrumblePerAct) {
                type = 'crumble'; actCrumble++;
              } else if (roll < T.crumbleChance + ramp + T.movingChance + ramp && actMoving < T.maxMovingPerAct) {
                type = 'moving'; actMoving++;
              }
            }

            let w;
            if (type === 'moving') w = rng.range(90, 118);
            else if (type === 'crumble') w = rng.range(98, 132);
            else w = rng.range(98, 146);

            let moveRange = 0, moveSpeed = 0, movePhase = 0;
            if (type === 'moving') {
              moveRange = rng.range(T.movingRangeMin, T.movingRangeMax);
              moveSpeed = rng.range(T.movingSpeedMin, T.movingSpeedMax);
              movePhase = rng.range(0, TAU);
            }

            let lo = V.wallLeft + 18 + w / 2 + moveRange + 4;
            let hi = V.wallRight - 18 - w / 2 - moveRange - 4;

            if (bandInAct === T.bandsPerAct - 1) {
              const lim = step === 0 ? 178 : 162;
              lo = Math.max(lo, V.width / 2 - lim);
              hi = Math.min(hi, V.width / 2 + lim);
            }

            const dxMax = (type === 'moving' || prev.type === 'moving') ? T.maxDxMoving : T.maxDx;
            const dxMag = rng.range(T.minDx, dxMax);
            if (rng.chance(0.28)) trend = -trend;

            let x = prevX + trend * dxMag;
            if (x < lo || x > hi) {
              x = JC.clamp(prevX - trend * dxMag, lo, hi);
              trend = -trend;
            }
            x = JC.clamp(x, lo, hi);
            if (Math.abs(x - prevX) > dxMax) {
              x = JC.clamp(prevX + Math.sign(x - prevX) * dxMax, lo, hi);
            }
            if (Math.abs(x - prevX) < Math.min(62, T.minDx * 0.72)) {
              const dir = (hi - prevX) >= (prevX - lo) ? 1 : -1;
              x = JC.clamp(prevX + dir * dxMag, lo, hi);
              trend = dir;
            }

            node = makePlatform(nextId++, 'step', type, x, y, w, elev, band, act, rng);
            if (type === 'moving') {
              node.moveRange = moveRange;
              node.moveSpeed = moveSpeed;
              node.movePhase = movePhase;
            }

            const thornChance = Math.min(0.6, T.thornChance + ramp * 0.5);
            if (type === 'normal' && candidate && w >= 104 && rng.chance(thornChance)) {
              const frac = rng.range(0.24, 0.34);
              const side = rng.sign();
              const half = w / 2;
              const tx1 = side === -1 ? node.x - half : node.x + half - w * frac;
              node.thorns = { x1: tx1, x2: tx1 + w * frac, side: side };
            }
          }

          validate(prev, node);
          platforms.push(node);
          addCoins(prev, node);
          prev = node;
          prevX = node.x;
        }
      }
    }

    return {
      platforms: platforms, ground: ground, camps: camps, goal: goal, coins: coins,
      groundY: groundY, worldH: worldH, warnings: warnings
    };
  }

  /**
   * 建立新的一局。workshop 可為空（預設配件與無實驗室加成）；
   * 若提供（需有 getGearMods() 與 getLookIds()），則把裝備與實驗室加成快照進本局。
   */
  function buildRun(seed, workshop) {
    const startSeed = (seed >>> 0) || 1;
    const tower = generateTower(startSeed);
    const ground = tower.ground;

    const gearMods = workshop && typeof workshop.getGearMods === 'function'
      ? workshop.getGearMods() : JC.emptyGearMods();
    const lookIds = workshop && typeof workshop.getLookIds === 'function'
      ? workshop.getLookIds() : JC.defaultLookIds();

    const player = {
      x: V.width / 2, y: ground.y,
      vx: 0, vy: 0,
      grounded: true, platform: ground,
      mode: 'bottle',            // 'bottle' 騎乘寶特瓶；'onfoot' 瓶身破裂、第一版人物徒步
      facing: 1,
      charging: false, charge: 0, chargeMult: 1, fullChargeNotified: false,
      landStun: 0, landedAt: -10,
      squash: 0,
      invuln: 0,
      airJumpsLeft: 0, bounceReady: true,
      wallJumpLockedWall: 0, touchingWall: 0,
      blinkOffset: 1.6, chargeSparkle: 0,
      hitsTaken: 0, lastImpact: 0,
      // v0.2 新增
      airPeakY: null,            // 本次離地最高點（y 最小），用來計算摔落高度
      diving: false,             // 是否正在俯衝
      lowLaunch: false,          // 本次起跳是否為低角度衝刺（S/↓）
      lowAim: false,             // 蓄力時是否按住 S/↓＋方向（給 HUD／繪製用）
      steerHold: 0,              // 蓄力期間方向鍵已按住多久（秒）
      steerDir: 0,               // 目前計算中的方向
      angleProgress: 0,          // 方向鍵按住進度 0..1（1＝最平）
      launchAngleT: 0,           // 起跳時套用的角度進度（0..1）
      launchHFactor: 1,          // 起跳水平初速倍率（空中速度上限用）
      launchVFactor: 1,          // 起跳垂直初速倍率（除錯／測試用）
      diveTrail: 0,
      bottleLook: lookIds,       // 目前寶特瓶配件（id）
      lastFall: 0                // 最近一次落地的摔落高度（給介面／測試用）
    };

    const run = {
      seed: startSeed,
      seedLabel: JC.seedLabel(startSeed),
      draftRng: JC.makeRng((startSeed ^ 0x85ebca6b) >>> 0),
      tower: tower,
      platforms: tower.platforms,
      ground: tower.ground,
      camps: tower.camps,
      goal: tower.goal,
      coins: tower.coins,
      player: player,
      boons: {},
      gearMods: gearMods,
      shopMods: JC.emptyGearMods(),
      hp: C.run.maxHp,
      maxHp: C.run.maxHp,
      maxIntegrity: C.run.bottleMaxIntegrity,
      bottle: { integrity: C.run.bottleMaxIntegrity },
      ejecta: [],
      clock: 0,
      elapsed: 0,
      jumps: 0,
      dust: 0,
      dustCollected: 0,
      maxElevation: 0,
      phoenixUsed: false,
      campsRested: 0,
      breakCount: 0,
      rebuildCount: 0,
      capsulesRecovered: 0,
      shopSpent: 0,
      pendingCamp: null,
      currentOffers: [],
      currentShop: null,
      finished: false,
      result: null
    };

    const mods = JC.getMods(run, false);
    run.maxHp = mods.maxHp;
    run.hp = mods.maxHp;
    run.maxIntegrity = mods.maxIntegrity;
    run.bottle.integrity = mods.maxIntegrity;
    return run;
  }

  function elevationOf(run) {
    return JC.clamp(run.ground.y - run.player.y, 0, T.bands * T.bandHeight);
  }

  function heightMeters(elev) {
    return JC.clamp(Math.floor(elev / T.bandHeight * T.metersPerBand), 0, T.bands * T.metersPerBand);
  }

  function zoneIndex(elev) {
    const idx = Math.floor(elev / (T.bandsPerAct * T.bandHeight));
    return JC.clamp(idx, 0, T.acts - 1);
  }

  JC.makeTower = generateTower;
  JC.buildRun = buildRun;
  JC.fullChargeRange = fullChargeRange;
  JC.elevationOf = elevationOf;
  JC.heightMeters = heightMeters;
  JC.zoneIndex = zoneIndex;
  JC.MAX_ELEVATION = T.bands * T.bandHeight;
  JC.MAX_METERS = T.bands * T.metersPerBand;
})();

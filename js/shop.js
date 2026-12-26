/*
 * 中途補給站（商店）：使用本局星塵購買修復、耐久與純正向的升級
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  const SHOP_POOL = [
    {
      id: 'tape', name: '強力膠帶', icon: '🩹', basePrice: 15, stock: 2, tradeoff: false,
      desc: '立刻修復瓶身耐久 +35。'
    },
    {
      id: 'liner', name: '防爆內襯', icon: '🛡️', basePrice: 35, stock: 1, tradeoff: false,
      desc: '本局瓶身耐久上限 +25，並立刻修復 25 點耐久。'
    },
    {
      id: 'energy', name: '能量飲料', icon: '🥤', basePrice: 35, stock: 1, tradeoff: false,
      desc: '生命上限 +1，並立刻回復 1 點生命。'
    },
    {
      id: 'nozzle', name: '氮氣噴嘴', icon: '🚀', basePrice: 40, stock: 1, tradeoff: false,
      desc: '本局跳躍初速 +6%。'
    },
    {
      id: 'sticker', name: '開運貼紙', icon: '🍀', basePrice: 30, stock: 1, tradeoff: false,
      desc: '本局星塵價值 +20%。'
    },
    {
      id: 'weight', name: '平衡配重', icon: '⚖️', basePrice: 30, stock: 1, tradeoff: false,
      desc: '本局落地硬直 -15%。'
    }
  ];

  function findShopItem(id) {
    for (let i = 0; i < SHOP_POOL.length; i++) if (SHOP_POOL[i].id === id) return SHOP_POOL[i];
    return null;
  }

  // 每次開店：固定 2 份膠帶 + 5 選 3 的隨機商品，依幕數加價
  function generateShopOffers(run, rng, act) {
    const ramp = JC.CONFIG.run.shopPriceActRamp;
    const priceOf = function (def) { return Math.round(def.basePrice + act * ramp); };
    const pool = SHOP_POOL.filter(function (d) { return d.id !== 'tape'; });
    const picks = [];
    while (picks.length < 3 && pool.length > 0) {
      const idx = Math.floor(rng.next() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }
    const tape = findShopItem('tape');
    picks.push(tape);
    // 洗牌，讓「膠帶」不一定永遠排第一
    for (let i = picks.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = picks[i]; picks[i] = picks[j]; picks[j] = tmp;
    }
    return picks.map(function (def) {
      return { id: def.id, price: priceOf(def), stock: def.stock, bought: 0 };
    });
  }

  JC.SHOP_POOL = SHOP_POOL;
  JC.findShopItem = findShopItem;
  JC.generateShopOffers = generateShopOffers;
})();

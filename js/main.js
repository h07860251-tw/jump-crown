/*
 * 進入點：先建立下方工坊，再建立遊戲並把工坊注入（供標題預覽與新局載入裝備）。
 * 網址種子參數：?seed=20260214 或 ?seed=hello 可直接開始同一座塔。
 */
(function () {
  'use strict';

  function boot() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas || !window.JC || !JC.Game) {
      const stage = document.getElementById('stage');
      if (stage) {
        stage.innerHTML = '<div style="color:#fff;padding:2em;font-family:sans-serif">遊戲載入失敗，請確認 js 資料夾中的檔案完整。</div>';
      }
      return;
    }

    let game = null;

    function loadError(err) {
      console.error('[躍冠] 初始化失敗', err);
      const stage = document.getElementById('stage');
      if (stage) {
        stage.innerHTML = '<div style="color:#fff;padding:2em;font-family:sans-serif">遊戲初始化失敗：' +
          String(err && err.message ? err.message : err) + '</div>';
      }
    }

    let workshop = null;
    const mount = document.getElementById('workshop');
    try {
      if (mount && JC.Workshop) {
        workshop = new JC.Workshop(mount, {
          onChange: function () { if (game && typeof game.onWorkshopChanged === 'function') game.onWorkshopChanged(); }
        });
        window.__workshop = workshop;
      }
    } catch (err) {
      console.error('[躍冠] 工坊初始化失敗', err);
      workshop = null;
      if (mount) mount.innerHTML = '<div class="ws-error">工坊載入失敗，但遊戲仍可遊玩。</div>';
    }

    try {
      game = new JC.Game(canvas, workshop);
    } catch (err) {
      loadError(err);
      return;
    }
    window.__jumpCrown = game;

    let param = null;
    try { param = new URLSearchParams(window.location.search).get('seed'); } catch (err) { param = null; }
    if (param) game.startNewRun(param);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

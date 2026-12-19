'use strict';
/* ================= 離線（網頁 App）與版本更新 =================
   1. 第一次打開時，service worker 把遊戲檔案存在平板裡，之後沒網路也能玩。
   2. 有新版本時不會打斷遊戲：首頁會多出「🆕 更新到新版本」，由大人決定什麼時候更新。 */
let swWaiting = null;
function markUpdate(w) { swWaiting = w; const b = document.getElementById('updBtn'); if (b) b.hidden = false; }
function applyUpdate() { if (!swWaiting) { location.reload(); return; } swWaiting.postMessage('skipWaiting'); }
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(reg => {
      if (reg.waiting && navigator.serviceWorker.controller) markUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing; if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) markUpdate(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    }).catch(() => {});
  });
}
/* 請瀏覽器盡量不要清掉存檔（支援的瀏覽器才有效） */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

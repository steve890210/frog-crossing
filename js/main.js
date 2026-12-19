'use strict';
/* ================= 遊戲流程、按鈕、存檔 ================= */
const TEST_UNLOCK_ALL = true;           // 測試版：每一關都可以直接選；上線版改成 false（要過前一關才能玩下一關）
const SAVE_KEY = 'frog-crossing-save';
const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 存檔（放在這台平板的瀏覽器裡） ---------- */
function freshSave() { return { v: 1, mode: 'free', cleared: {}, best: { free: {}, limit: {} }, current: null, savedAt: 0 }; }
let Save = (() => { try { return Object.assign(freshSave(), JSON.parse(localStorage.getItem(SAVE_KEY))); } catch (e) { return freshSave(); } })();
function writeSave(upload) {
  Save.current = G && (G.phase === 'lily' || G.phase === 'frog') ? JSON.parse(JSON.stringify(G)) : null;
  Save.savedAt = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(Save)); } catch (e) {}
  if (upload) Cloud.autoUpload(Save);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) writeSave(true); });

/* ---------- 狀態 ---------- */
let G = null;            // 現在這一關
let busy = false;        // 動畫播放中，先不能按
let anchor = { c: 3, r: 4 };
let screen = 'title';

/* ---------- 對話框 ---------- */
function dialog(title, text, buttons, extra = '') {
  return new Promise(res => {
    const w = $('#dlg'); w.hidden = false;
    w.querySelector('.dlg').innerHTML = `<h2>${title}</h2>${text ? `<p>${text.replace(/\n/g, '<br>')}</p>` : ''}${extra}<div class="btns"></div>`;
    const box = w.querySelector('.btns');
    buttons.forEach((b, i) => {
      const el = document.createElement('button'); el.className = 'btn' + (i === 0 ? ' main' : '');
      el.innerHTML = b; el.onclick = () => { Sound.click(); w.hidden = true; res(i); }; box.appendChild(el);
    });
  });
}
function banner(text, cls) {
  const b = $('#banner'); b.textContent = text; b.className = 'banner show ' + (cls || '');
  clearTimeout(banner.t); banner.t = setTimeout(() => b.className = 'banner', 1300);
}

/* ---------- 畫面切換 ---------- */
function show(name) {
  screen = name;
  $('#title').hidden = name !== 'title';
  $('#levels').hidden = name !== 'levels';
  $('#hud').hidden = name !== 'game';
  if (name === 'title') renderTitle();
  if (name === 'levels') renderLevels();
}

function renderTitle() {
  const cont = $('#contBtn');
  if (Save.current) {
    cont.hidden = false;
    cont.innerHTML = `⏩ 繼續玩<small>第 ${Save.current.level} 關・第 ${Save.current.round} 回合</small>`;
  } else cont.hidden = true;
  for (const b of document.querySelectorAll('.modeBtn')) b.classList.toggle('on', b.dataset.mode === Save.mode);
  $('#ver').textContent = (TEST_UNLOCK_ALL ? '測試版 ' : '版本 ') + GAME_VERSION;
}

function renderLevels() {
  const box = $('#levelList'); box.innerHTML = '';
  $('#levelsMode').textContent = Save.mode === 'limit' ? '⏳ 有回合限制' : '♾️ 不限回合';
  Logic.LEVELS.forEach((L, i) => {
    const n = i + 1, open = TEST_UNLOCK_ALL || n === 1 || Save.cleared[n - 1];
    const best = Save.best[Save.mode][n];
    const el = document.createElement('button'); el.className = 'lvBtn' + (Save.cleared[n] ? ' done' : '') + (open ? '' : ' locked');
    el.innerHTML = `<b>${n}</b><span>${L.name}</span><i>${open ? (Save.cleared[n] ? '⭐' : '') : '🔒'}</i>` +
      `<small>${L.stones ? `🪨×${L.stones}` : ''}${L.bigFish ? ' 🐟大魚' : ''}${best ? `<br>最少 ${best} 回合` : ''}</small>`;
    el.onclick = () => { if (!open) { Sound.error(); return; } Sound.click(); startLevel(n); };
    box.appendChild(el);
  });
}

/* ---------- 開始 / 繼續一關 ---------- */
function startLevel(n, fromSave) {
  G = fromSave || Logic.newGame(n, Save.mode);
  if (G.dice && !G.steps) { G.dice = null; G.walked = []; }   // 舊版存檔：重新擲骰
  busy = false;
  s3Build(G);
  smartAnchor();
  show('game');
  writeSave();
  updateHud();
  banner(`第 ${G.level} 關・${Logic.LEVELS[G.level - 1].name}`, 'lv');
  setTimeout(() => turnBanner(), 1400);
}

function turnBanner() {
  if (!G) return;
  if (G.phase === 'lily') { banner('🍃 荷葉的回合！', 'lily'); Sound.turn(); }
  if (G.phase === 'frog') { banner('🐸 青蛙的回合！', 'frog'); Sound.turn(); }
}

/* ---------- 狀態列和按鈕 ---------- */
function miniPiece(type) {
  const cells = Logic.shapeCells(type, 0), [w, h] = Logic.shapeSize(cells);
  const set = new Set(cells.map(([x, y]) => x + ',' + y));
  let html = `<div class="mp" style="grid-template-columns:repeat(${w},1fr)">`;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) html += `<i class="${set.has(x + ',' + y) ? 'on' : ''}"></i>`;
  return html + '</div>';
}

function updateHud() {
  if (!G) return;
  const L = Logic.LEVELS[G.level - 1];
  $('#lvName').textContent = `第 ${G.level} 關・${L.name}`;
  $('#rd').textContent = G.round;
  $('#rdMax').textContent = G.limit ? ` / ${G.limit}` : '';
  $('#rdBox').classList.toggle('warn', !!G.limit && G.limit - G.round < 3);
  const t = $('#turn');
  t.className = 'turn ' + G.phase;
  t.textContent = G.phase === 'lily' ? (G.round <= 2 ? `🍃 荷葉的回合（先放 ${3 - G.round} 塊）` : '🍃 荷葉的回合') : G.phase === 'frog' ? '🐸 青蛙的回合' : '';
  $('#curPiece').innerHTML = miniPiece(G.piece);
  $('#nextPiece').innerHTML = miniPiece(G.next);
  $('#pieces').hidden = G.phase !== 'lily';

  const ctrl = $('#ctrl'); ctrl.innerHTML = '';
  const btn = (html, cls, fn) => { const b = document.createElement('button'); b.className = 'btn big ' + cls; b.innerHTML = html; b.onclick = () => { if (busy) return; Sound.unlock(); fn(); }; ctrl.appendChild(b); return b; };

  if (G.phase === 'lily') {
    $('#hint').textContent = '用手指點河面，選荷葉要放的地方';
    btn('🔄<span>轉一轉</span>', 'rot', rotatePiece);
    btn('✅<span>放在這裡</span>', 'ok', placeNow);
    refreshGhost();
    s3Targets(null);
    $('#dice').hidden = true;
  } else if (G.phase === 'frog') {
    s3Ghost(null);
    if (!G.dice) {
      $('#hint').textContent = '按骰子，看青蛙可以跳幾格';
      btn('🎲<span>擲骰子</span>', 'roll', doRoll);
      $('#dice').hidden = true;
      s3Targets(null);
    } else {
      const ts = Logic.frogTargets(G);
      s3Targets(ts);
      $('#dice').hidden = false; diceFace(G.dice);
      if (ts.length) $('#hint').textContent = G.steps === G.dice ? `骰到 ${G.dice}！點亮亮的圈圈，青蛙一步一步走（還有 ${G.steps} 步）` : `還有 ${G.steps} 步，再點下一格`;
      else { $('#hint').textContent = `骰到 ${G.dice}，可是旁邊沒有荷葉可以走…`; btn('😴<span>休息一下</span>', 'rest', doRest); }
    }
  } else { s3Ghost(null); s3Targets(null); $('#hint').textContent = ''; $('#dice').hidden = true; }
}

/* ---------- 荷葉 ---------- */
/* 預設位置：青蛙前面、而且放得下的地方 */
function smartAnchor() {
  const pc = Math.min(Logic.COLS - 1, Math.max(1, G.frog.c + 3)), pr = G.frog.r;
  let best = null, bd = 1e9;
  for (let r = 0; r < Logic.ROWS; r++) for (let c = 0; c < Logic.COLS; c++) {
    const d = (c - pc) ** 2 + (r - pr) ** 2;
    if (d < bd && Logic.canPlace(G, Logic.placementAt(G, c, r))) { bd = d; best = { c, r }; }
  }
  anchor = best || { c: pc, r: pr };
}
function refreshGhost() {
  if (!G || G.phase !== 'lily') return;
  const cells = Logic.placementAt(G, anchor.c, anchor.r);
  const ok = Logic.canPlace(G, cells);
  s3Ghost(cells, ok);
  const okBtn = document.querySelector('#ctrl .ok'); if (okBtn) okBtn.classList.toggle('disabled', !ok);
}
function rotatePiece() { G.rot = (G.rot + 1) % 4; Sound.tick(); refreshGhost(); }
async function placeNow() {
  const cells = Logic.placementAt(G, anchor.c, anchor.r);
  if (!Logic.canPlace(G, cells)) { Sound.error(); $('#hint').textContent = '紅色的地方不能放喔（有石頭或已經有荷葉了），換個地方試試'; return; }
  busy = true;
  s3Ghost(null);
  const ev = Logic.placePiece(G, cells);
  s3SyncPads(G, false); Sound.plop();
  await wait(450);
  await afterLily(ev);
}
async function afterLily(ev) {
  if (ev.eaten) {
    updateHud(); $('#hint').textContent = '🐟 大魚來了！';
    banner('🐟 大魚來吃荷葉了！', 'fish');
    await wait(700);
    await s3BigFishEat(ev.eaten[0], ev.eaten[1]);
    await wait(250);
  }
  busy = false;
  writeSave();
  if (G.phase === 'lose') return levelLose();
  /* 下一個人要放荷葉時，預設位置放在青蛙前面 */
  smartAnchor();
  if (G.phase === 'lily' && !Logic.anyPlacement(G)) {
    await dialog('🍃 放不下了', '河面上已經沒有地方放這塊荷葉，這回合先跳過。', ['好']);
    const e2 = Logic.skipLily(G); return afterLily(e2);
  }
  updateHud(); turnBanner();
}

/* ---------- 青蛙 ---------- */
async function doRoll() {
  busy = true;
  const n = Logic.rollDice(G);
  const d = $('#dice'); d.hidden = false; d.classList.add('rolling');
  $('#ctrl').innerHTML = ''; $('#hint').textContent = '骰子轉轉轉…';
  for (let i = 0; i < 10; i++) { diceFace((i % 3) + 1); Sound.tick(); await wait(70 + i * 8); }
  d.classList.remove('rolling'); diceFace(n);
  await wait(250);
  busy = false;
  updateHud();
  writeSaveKeepDice();
}
function diceFace(n) {
  const pos = { 1: [5], 2: [1, 9], 3: [1, 5, 9] }[n];
  $('#dice').innerHTML = Array.from({ length: 9 }, (_, i) => `<i class="${pos.includes(i + 1) ? 'on' : ''}"></i>`).join('');
}
function writeSaveKeepDice() { writeSave(); }
async function doStep(dir) {
  busy = true; s3Targets(null); $('#ctrl').innerHTML = '';
  const r = Logic.stepTo(G, dir);
  const jump = s3FrogJump(r.from, r.to);
  if (r.sunk) { await wait(150); s3SinkPad(r.sunk[0], r.sunk[1]); }
  await jump;
  busy = false;
  if (r.home) { $('#dice').hidden = true; return levelWin(); }
  writeSave();
  if (!r.done) { updateHud(); return; }        // 還有步數，繼續走
  $('#dice').hidden = true;
  if (r.stuck) { banner('🐸 沒有路了，停在這裡', 'frog'); await wait(1100); }
  updateHud(); turnBanner();
}
async function doRest() {
  busy = true; $('#ctrl').innerHTML = '';
  Logic.frogRest(G); $('#dice').hidden = true;
  banner('😴 青蛙休息一下', 'frog');
  await wait(900);
  busy = false;
  writeSave(); updateHud(); turnBanner();
}

/* ---------- 過關 / 失敗 ---------- */
async function levelWin() {
  Sound.win(); s3Confetti();
  const n = G.level, rounds = G.round, mode = G.mode;
  const first = !Save.cleared[n];
  Save.cleared[n] = true;
  const prev = Save.best[mode][n], record = !prev || rounds < prev;
  if (record) Save.best[mode][n] = rounds;
  writeSave(true);
  updateHud();
  await wait(1200);
  const last = n >= Logic.LEVELS.length;
  const msg = `用了 ${rounds} 回合、走了 ${G.jumps} 步` + (record && prev ? `\n🏆 新紀錄！（之前是 ${prev} 回合）` : '') + (first ? '\n⭐ 拿到星星了！' : '');
  const r = await dialog('🎉 青蛙回到家了！', msg + (last ? '\n\n全部的關卡都過了，好厲害！' : ''), last ? ['回到選關', '再玩一次'] : ['➡️ 下一關', '再玩一次', '回到選關']);
  if (last) { if (r === 0) show('levels'); else startLevel(n); return; }
  if (r === 0) startLevel(n + 1); else if (r === 1) startLevel(n); else show('levels');
}
async function levelLose() {
  Sound.lose(); writeSave(true); updateHud();
  const r = await dialog('⏳ 回合用完了', '青蛙還沒回到家，沒關係，再試一次吧！\n（也可以在首頁改成「不限回合」）', ['再試一次', '回到選關']);
  if (r === 0) startLevel(G.level); else show('levels');
}

/* ---------- 點畫面 ---------- */
let dragging = false;
function onPointer(e, down) {
  if (screen !== 'game' || !G || busy || !$('#dlg').hidden) return;
  const p = s3Pick(e.clientX, e.clientY); if (!p) return;
  if (G.phase === 'lily') {
    if (down) dragging = true;
    if (!dragging) return;
    if (p.x < -0.5 || p.x > Logic.COLS + 0.5 || p.z < -0.5 || p.z > Logic.ROWS + 0.5) return;
    const c = Math.max(0, Math.min(Logic.COLS - 1, p.c)), r = Math.max(0, Math.min(Logic.ROWS - 1, p.r));
    if (c !== anchor.c || r !== anchor.r) { anchor = { c, r }; refreshGhost(); if (!down) Sound.tick(); }
  } else if (G.phase === 'frog' && G.dice && down) {
    let best = null, bd = 1.1;
    for (const t of Logic.frogTargets(G)) {
      const x = t.home ? Logic.COLS + 0.9 : t.bank ? -0.9 : t.c + 0.5, d = Math.hypot(p.x - x, p.z - (t.r + 0.5)) * (t.home || t.bank ? 0.6 : 1);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) doStep(best.dir); else Sound.error();
  }
}

/* ---------- 鍵盤（電腦測試用） ---------- */
addEventListener('keydown', e => {
  if (screen !== 'game' || !G || busy || !$('#dlg').hidden) return;
  const k = e.key, mv = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
  if (G.phase === 'lily') {
    if (mv) { anchor.c = Math.max(0, Math.min(Logic.COLS - 1, anchor.c + mv[0])); anchor.r = Math.max(0, Math.min(Logic.ROWS - 1, anchor.r + mv[1])); refreshGhost(); }
    else if (k === ' ' || k === 'r') rotatePiece();
    else if (k === 'Enter') placeNow();
  } else if (G.phase === 'frog') {
    if (!G.dice && (k === 'Enter' || k === ' ')) doRoll();
    else if (G.dice && mv) { const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k]; if (Logic.frogTargets(G).some(t => t.dir === dir)) doStep(dir); }
    else if (G.dice && k === 'Enter' && !Logic.frogTargets(G).length) doRest();
  }
});

/* ---------- 雲端存檔選單 ---------- */
async function cloudMenu() {
  if (!Cloud.configured()) {
    await dialog('☁️ 雲端存檔', '測試版還沒有連上雲端。\n等 Firebase 專案建好之後，大人用 Google 帳號登入一次，進度就會自動備份，換一台平板也能接著玩。\n\n現在的進度會先存在這台平板裡。', ['好']);
    return;
  }
  banner('☁️ 連線中…');
  const ok = await Cloud.load(); if (ok) await Cloud.waitUser();
  if (!ok) { Sound.error(); await dialog('☁️ 雲端存檔', '沒有網路，暫時連不到雲端。', ['好']); return; }
  if (!Cloud.user) {
    /* 用真正的按鈕，點下去的同一瞬間打開 Google 登入視窗 */
    const p = dialog('🔑 用 Google 登入', '請大人按下面的按鈕，選擇 Google 帳號登入。\n登入一次就好，之後進度會自動備份到雲端 ☁️', ['取消'],
      '<button class="btn gbtn" id="gLogin"><b>G</b> 用 Google 帳號登入</button><p class="lmsg" id="lmsg"></p>');
    $('#gLogin').onclick = () => {
      $('#lmsg').textContent = '請在跳出來的視窗選擇 Google 帳號…';
      Cloud.signIn().then(() => { $('#dlg').hidden = true; Sound.win(); cloudMenu(); })
        .catch(e => { const c = e && e.code || ''; Sound.error();
          $('#lmsg').textContent = c === 'auth/popup-blocked' ? '登入視窗被擋住了，請再點一次按鈕。'
            : c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request' ? '登入取消了，可以再按一次。'
            : c === 'auth/unauthorized-domain' ? '這個網址還沒有被允許登入（要到 Firebase 加入網域）。'
            : '登入沒有成功，請確認有網路再試一次。（' + c + '）'; });
    };
    await p; return;
  }
  const r = await dialog('☁️ 雲端存檔', `已登入：${Cloud.user.displayName || ''}（${maskMail(Cloud.user.email)}）\n過關和離開遊戲時會自動上傳。`,
    ['⬇️ 從雲端讀取', '⬆️ 上傳到雲端', '🚪 登出', '關閉']);
  if (r === 0) {
    const d = await Cloud.download().catch(() => null);
    if (!d) { await dialog('☁️', '雲端還沒有存檔。', ['好']); return; }
    const c = await dialog('⬇️ 從雲端讀取', `雲端的進度：過了 ${d.cleared} 關\n讀取後，這台平板的進度會被雲端的蓋掉。`, ['讀取', '不要']);
    if (c === 0) { Save = Object.assign(freshSave(), JSON.parse(d.data)); localStorage.setItem(SAVE_KEY, JSON.stringify(Save)); renderTitle(); banner('☁️ 讀取完成'); }
  } else if (r === 1) {
    await Cloud.upload(Save).then(() => banner('☁️ 上傳好了')).catch(() => dialog('☁️', '上傳失敗，請確認網路再試一次。', ['好']));
  } else if (r === 2) { await Cloud.signOut(); banner('已登出'); }
}

/* ---------- 開機 ---------- */
function boot() {
  s3Init($('#cv'));
  /* 首頁背景先放一關當風景 */
  s3Build(Logic.newGame(1, 'free', 12345));
  const cv = $('#cv');
  cv.addEventListener('pointerdown', e => { Sound.unlock(); onPointer(e, true); });
  cv.addEventListener('pointermove', e => onPointer(e, false));
  addEventListener('pointerup', () => { dragging = false; });
  $('#startBtn').onclick = () => { Sound.unlock(); Sound.click(); show('levels'); };
  $('#contBtn').onclick = () => { Sound.unlock(); Sound.click(); startLevel(Save.current.level, Save.current); };
  $('#updBtn').onclick = () => { $('#updBtn').textContent = '更新中…'; applyUpdate(); };
  $('#cloudBtn').onclick = () => { Sound.unlock(); Sound.click(); cloudMenu(); };
  $('#backTitle').onclick = () => { Sound.click(); show('title'); };
  for (const b of document.querySelectorAll('.modeBtn')) b.onclick = () => { Sound.unlock(); Sound.click(); Save.mode = b.dataset.mode; writeSave(); renderTitle(); };
  $('#menuBtn').onclick = async () => {
    if (busy) return; Sound.click();
    const r = await dialog('☰ 選單', `第 ${G.level} 關・第 ${G.round} 回合`, ['▶️ 繼續玩', '🔄 重新開始這關', '🗺️ 回到選關', '🏠 回到首頁']);
    if (r === 1) startLevel(G.level); else if (r === 2) { writeSave(); show('levels'); } else if (r === 3) { writeSave(); show('title'); }
  };
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; $('#soundBtn').textContent = Sound.on ? '🔊' : '🔇'; };
  show('title');
}
window.addEventListener('DOMContentLoaded', boot);

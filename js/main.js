'use strict';
/* ================= 遊戲流程、按鈕 =================
   這個遊戲每一關都是一次玩完（像闖關遊戲），不存進度，石頭位置每次都不一樣。
   只記住首頁的兩個設定：回合模式、大魚幾隻（存在這台平板，下次打開不用重選）。 */
const SETTINGS_KEY = 'frog-crossing-settings';
const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));

const Settings = (() => {
  const d = { mode: 'free', fish: 1 };
  try { return Object.assign(d, JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch (e) { return d; }
})();
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(Settings)); } catch (e) {} }
const Cleared = {};      // 這次打開遊戲後過了哪幾關（關掉就清空）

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
  for (const b of document.querySelectorAll('.modeBtn')) b.classList.toggle('on', b.dataset.mode === Settings.mode);
  for (const b of document.querySelectorAll('.fishBtn')) b.classList.toggle('on', +b.dataset.fish === Settings.fish);
  $('#ver').textContent = '版本 ' + GAME_VERSION;
}

function renderLevels() {
  const box = $('#levelList'); box.innerHTML = '';
  $('#levelsMode').textContent = (Settings.mode === 'limit' ? '⏳ 有回合限制' : '♾️ 不限回合') + '・' + (Settings.fish ? `🐟 大魚 ${Settings.fish} 隻` : '沒有大魚');
  Logic.LEVELS.forEach((L, i) => {
    const n = i + 1;
    const el = document.createElement('button'); el.className = 'lvBtn' + (Cleared[n] ? ' done' : '');
    el.innerHTML = `<b>${n}</b><span>${L.name}</span><i>${Cleared[n] ? '⭐' : ''}</i>` +
      `<small>🪨×${L.stones}${Settings.mode === 'limit' ? `<br>${Logic.roundLimit(n, Settings.fish)} 回合內` : ''}</small>`;
    el.onclick = () => { Sound.click(); startLevel(n); };
    box.appendChild(el);
  });
}

/* ---------- 開始 / 繼續一關 ---------- */
function startLevel(n) {
  G = Logic.newGame(n, Settings.mode, Settings.fish);
  busy = false;
  s3Build(G);
  smartAnchor();
  show('game');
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
      $('#hint').textContent = '按骰子，看青蛙可以走幾步';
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
  if (ev.eaten && ev.eaten.length) {
    updateHud(); $('#hint').textContent = '🐟 大魚來了！';
    banner(ev.eaten.length > 1 ? `🐟 ${ev.eaten.length} 隻大魚來吃荷葉了！` : '🐟 大魚來吃荷葉了！', 'fish');
    await wait(700);
    /* 每隻大魚各吃一片，一隻接一隻 */
    for (let i = 0; i < ev.eaten.length; i++) await s3BigFishEat(ev.eaten[i][0], ev.eaten[i][1], i);
    await wait(250);
  }
  busy = false;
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
}
function diceFace(n) {
  const pos = { 1: [5], 2: [1, 9], 3: [1, 5, 9] }[n];
  $('#dice').innerHTML = Array.from({ length: 9 }, (_, i) => `<i class="${pos.includes(i + 1) ? 'on' : ''}"></i>`).join('');
}
async function doStep(dir) {
  busy = true; s3Targets(null); $('#ctrl').innerHTML = '';
  const r = Logic.stepTo(G, dir);
  const jump = s3FrogJump(r.from, r.to);
  if (r.sunk) { await wait(150); s3SinkPad(r.sunk[0], r.sunk[1]); }
  await jump;
  busy = false;
  if (r.home) { $('#dice').hidden = true; return levelWin(); }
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
  updateHud(); turnBanner();
}

/* ---------- 過關 / 失敗 ---------- */
async function levelWin() {
  Sound.win(); s3Confetti();
  const n = G.level, rounds = G.round;
  Cleared[n] = true;
  updateHud();
  await wait(1200);
  const last = n >= Logic.LEVELS.length;
  const msg = `用了 ${rounds} 回合、走了 ${G.jumps} 步`;
  const r = await dialog('🎉 青蛙回到家了！', msg + (last ? '\n\n全部的關卡都過了，好厲害！' : ''), last ? ['回到選關', '再玩一次'] : ['➡️ 下一關', '再玩一次', '回到選關']);
  if (last) { if (r === 0) show('levels'); else startLevel(n); return; }
  if (r === 0) startLevel(n + 1); else if (r === 1) startLevel(n); else show('levels');
}
async function levelLose() {
  Sound.lose(); updateHud();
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

/* ---------- 開機 ---------- */
function boot() {
  s3Init($('#cv'));
  /* 首頁背景先放一關當風景 */
  s3Build(Logic.newGame(1, 'free', 0, 12345));
  const cv = $('#cv');
  cv.addEventListener('pointerdown', e => { Sound.unlock(); onPointer(e, true); });
  cv.addEventListener('pointermove', e => onPointer(e, false));
  addEventListener('pointerup', () => { dragging = false; });
  $('#startBtn').onclick = () => { Sound.unlock(); Sound.click(); show('levels'); };
  $('#updBtn').onclick = () => { $('#updBtn').textContent = '更新中…'; applyUpdate(); };
  $('#backTitle').onclick = () => { Sound.click(); show('title'); };
  for (const b of document.querySelectorAll('.modeBtn')) b.onclick = () => { Sound.unlock(); Sound.click(); Settings.mode = b.dataset.mode; saveSettings(); renderTitle(); };
  for (const b of document.querySelectorAll('.fishBtn')) b.onclick = () => { Sound.unlock(); Sound.click(); Settings.fish = +b.dataset.fish; saveSettings(); renderTitle(); };
  $('#menuBtn').onclick = async () => {
    if (busy) return; Sound.click();
    const r = await dialog('☰ 選單', `第 ${G.level} 關・第 ${G.round} 回合`, ['▶️ 繼續玩', '🔄 重新開始這關', '🗺️ 回到選關', '🏠 回到首頁']);
    if (r === 1) startLevel(G.level); else if (r === 2) show('levels'); else if (r === 3) show('title');
  };
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; $('#soundBtn').textContent = Sound.on ? '🔊' : '🔇'; };
  show('title');
}
window.addEventListener('DOMContentLoaded', boot);

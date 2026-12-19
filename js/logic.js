'use strict';
/* ================= 遊戲規則（不含畫面，可以單獨測試） =================
   河面：左右 20 格（青蛙要過的方向）× 上下 10 格，就是俄羅斯方塊的標準 10×20 場地橫著放。
   c = 第幾欄（0～19，左到右），r = 第幾列（0～9，上到下）。
   c = -1 是左岸（青蛙出發的地方），c >= 20 是右岸（青蛙的家）。 */
const COLS = 20, ROWS = 10;
const LEFT_BANK = -1, RIGHT_BANK = COLS;

/* 七種俄羅斯方塊形狀，每種 4 格 */
const PIECES = {
  I: [[0,0],[1,0],[2,0],[3,0]],
  O: [[0,0],[1,0],[0,1],[1,1]],
  T: [[0,0],[1,0],[2,0],[1,1]],
  S: [[1,0],[2,0],[0,1],[1,1]],
  Z: [[0,0],[1,0],[1,1],[2,1]],
  L: [[0,0],[0,1],[0,2],[1,2]],
  J: [[1,0],[1,1],[1,2],[0,2]],
};
const PIECE_TYPES = Object.keys(PIECES);

/* 骰子六面：兩組 1、2、3 */
const DICE_FACES = [1, 2, 3, 1, 2, 3];

/* 關卡設定：stones = 石頭數量，bigFish = 大魚會不會吃荷葉，limit = 有回合限制時的回合數
   測試版 5 關；上線版會加到 8 關 */
const LEVELS = [
  { name: '小池塘',   stones: 0,  bigFish: false, limit: 22 },
  { name: '大魚來了', stones: 5,  bigFish: true,  limit: 24 },
  { name: '石頭路',   stones: 9,  bigFish: true,  limit: 24 },
  { name: '亂石灘',   stones: 13, bigFish: true,  limit: 30 },
  { name: '回家的路', stones: 17, bigFish: true,  limit: 30 },
];

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/* ---------- 小工具 ---------- */
const key = (c, r) => c + ',' + r;
const unkey = k => k.split(',').map(Number);

/* 固定種子的亂數，存檔後讀回來也會接著一樣的順序 */
function rand(g) {
  let t = (g.seed = (g.seed + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (g, n) => Math.floor(rand(g) * n);

/* 形狀旋轉 rot 次（每次順時針 90 度），並移到從 (0,0) 開始 */
function shapeCells(type, rot) {
  let cells = PIECES[type].map(([x, y]) => [x, y]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) cells = cells.map(([x, y]) => [-y, x]);
  const mx = Math.min(...cells.map(p => p[0])), my = Math.min(...cells.map(p => p[1]));
  return cells.map(([x, y]) => [x - mx, y - my]);
}
function shapeSize(cells) {
  return [Math.max(...cells.map(p => p[0])) + 1, Math.max(...cells.map(p => p[1])) + 1];
}

/* 「7 個一袋」：每 7 塊裡面七種形狀各出現一次，不會一直出同一種 */
function drawPiece(g) {
  if (!g.bag.length) {
    g.bag = PIECE_TYPES.slice();
    for (let i = g.bag.length - 1; i > 0; i--) { const j = randInt(g, i + 1); [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]]; }
  }
  return g.bag.pop();
}

/* ---------- 開新的一關 ---------- */
function newGame(level, mode, seed) {
  const L = LEVELS[level - 1];
  const g = {
    v: 1, level, mode,                       // mode：'free' 不限回合，'limit' 有回合限制
    limit: mode === 'limit' ? L.limit : 0,
    seed: (seed ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    round: 1, phase: 'lily',                 // phase：lily 放荷葉、frog 青蛙跳、win 過關、lose 回合用完
    frog: { c: LEFT_BANK, r: Math.floor(ROWS / 2) },
    pads: {},                                 // "c,r" → 第幾塊荷葉
    stones: [],
    bag: [], piece: null, next: null, rot: 0, pieceNo: 0,
    dice: null, jumps: 0, eaten: 0,
  };
  /* 放石頭：不放在青蛙出發那一列的最前面兩格，其他隨機 */
  const taken = new Set();
  while (g.stones.length < L.stones) {
    const c = randInt(g, COLS), r = randInt(g, ROWS);
    const k = key(c, r);
    if (taken.has(k) || (c < 2 && r === g.frog.r)) continue;
    taken.add(k); g.stones.push(k);
  }
  g.piece = drawPiece(g); g.next = drawPiece(g);
  return g;
}

const isStone = (g, c, r) => g.stones.includes(key(c, r));
const isPad = (g, c, r) => key(c, r) in g.pads;
const inRiver = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;

/* ---------- 放荷葉 ---------- */
/* 手指點的那一格當作形狀的中心，超出河面時自動推回來 */
function placementAt(g, ac, ar, rot = g.rot) {
  const cells = shapeCells(g.piece, rot);
  const [w, h] = shapeSize(cells);
  let ox = ac - Math.floor((w - 1) / 2), oy = ar - Math.floor((h - 1) / 2);
  ox = Math.max(0, Math.min(COLS - w, ox));
  oy = Math.max(0, Math.min(ROWS - h, oy));
  return cells.map(([x, y]) => [x + ox, y + oy]);
}
function canPlace(g, cells) {
  return cells.every(([c, r]) => inRiver(c, r) && !isStone(g, c, r) && !isPad(g, c, r));
}
/* 整條河還有沒有地方放得下這塊（四個方向都試） */
function anyPlacement(g) {
  for (let rot = 0; rot < 4; rot++)
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (canPlace(g, placementAt(g, c, r, rot))) return true;
  return false;
}
function placePiece(g, cells) {
  if (g.phase !== 'lily' || !canPlace(g, cells)) return null;
  g.pieceNo++;
  for (const [c, r] of cells) g.pads[key(c, r)] = g.pieceNo;
  return endLilyTurn(g);
}
/* 荷葉放不下時跳過 */
function skipLily(g) { if (g.phase !== 'lily') return null; return endLilyTurn(g, true); }
function endLilyTurn(g, skipped) {
  g.piece = g.next; g.next = drawPiece(g); g.rot = 0;
  g.round++;
  return Object.assign(startRound(g), { skipped: !!skipped });
}

/* ---------- 新的回合 ---------- */
/* 回合開始前：大魚會先吃掉一片荷葉（第 3 回合起，青蛙開始跳之後） */
function startRound(g) {
  const ev = { eaten: null };
  if (g.limit && g.round > g.limit) { g.phase = 'lose'; return ev; }
  if (g.round >= 3) {
    if (LEVELS[g.level - 1].bigFish) {
      const fk = key(g.frog.c, g.frog.r);
      const pads = Object.keys(g.pads).filter(k => k !== fk);
      if (pads.length) {
        const k = pads[randInt(g, pads.length)];
        delete g.pads[k]; g.eaten++;
        ev.eaten = unkey(k);
      }
    }
    g.phase = 'frog'; g.dice = null;
  } else g.phase = 'lily';
  return ev;
}

/* ---------- 青蛙 ---------- */
function rollDice(g) {
  if (g.phase !== 'frog' || g.dice) return null;
  g.dice = DICE_FACES[randInt(g, 6)];
  return g.dice;
}
/* 這次骰到的格數，上下左右可以跳到哪裡。中間可以跨過水和石頭，但落地的地方要是荷葉或岸邊 */
function frogTargets(g, n = g.dice) {
  const out = [];
  if (!n) return out;
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const c = g.frog.c + dx * n, r = g.frog.r + dy * n;
    if (r < 0 || r >= ROWS) continue;
    if (c >= RIGHT_BANK) { out.push({ dir, c: RIGHT_BANK, r, home: true }); continue; }
    if (c === LEFT_BANK) { out.push({ dir, c, r, bank: true }); continue; }
    if (c < LEFT_BANK) continue;
    if (isPad(g, c, r) && !isStone(g, c, r)) out.push({ dir, c, r });
  }
  return out;
}
function jumpTo(g, dir) {
  if (g.phase !== 'frog' || !g.dice) return null;
  const t = frogTargets(g).find(x => x.dir === dir);
  if (!t) return null;
  const from = { ...g.frog };
  g.frog = { c: t.c, r: t.r }; g.jumps++; g.dice = null;
  g.phase = t.home ? 'win' : 'lily';
  return { from, to: { ...g.frog }, home: !!t.home };
}
/* 沒有地方可以跳：休息一回合 */
function frogRest(g) {
  if (g.phase !== 'frog' || !g.dice || frogTargets(g).length) return false;
  g.dice = null; g.phase = 'lily'; return true;
}

const Logic = { COLS, ROWS, LEFT_BANK, RIGHT_BANK, PIECES, PIECE_TYPES, DICE_FACES, LEVELS, DIRS,
  key, unkey, shapeCells, shapeSize, newGame, isStone, isPad, placementAt, canPlace, anyPlacement,
  placePiece, skipLily, rollDice, frogTargets, jumpTo, frogRest, rand };
if (typeof module !== 'undefined') module.exports = Logic;

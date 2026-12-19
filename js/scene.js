'use strict';
/* ================= 3D 畫面（three.js） =================
   跟小小農場一樣：攝影機從斜上方約 45 度往下看。
   世界座標：x = 欄（左→右），z = 列（上→下），y = 高度。格子 (c,r) 的中心在 (c+0.5, 0, r+0.5)。 */
const S3 = {
  R: null, scene: null, cam: null, clock: null,
  pads: new Map(), stones: [], targets: [], ghost: [], fish: [], bigFish: [],
  frog: null, home: null, tweens: [], splashes: [], t: 0,
};
const PAD_GREENS = ['#4caf50', '#66bb6a', '#43a047', '#7cc35a', '#5bb36a', '#3f9f4f', '#8bc34a'];
const cx = c => c + 0.5, cz = r => r + 0.5;

function s3Mat(color, o = {}) {
  return o.flat ? new THREE.MeshPhongMaterial({ color, flatShading: true, shininess: 8 })
    : new THREE.MeshLambertMaterial({ color, ...o });
}

function s3Init(canvas) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  S3.R = R; S3.clock = new THREE.Clock();
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#bfe6f5'); S3.scene = sc;
  S3.cam = new THREE.PerspectiveCamera(26, 1, 0.1, 300);
  sc.add(new THREE.HemisphereLight(0xe6f6ff, 0x5d8a46, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2d8, 0.95);
  sun.position.set(4, 18, 6); sun.target.position.set(10, 0, 5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 50 });
  sun.shadow.bias = -0.0005;
  sc.add(sun); sc.add(sun.target);
  s3Resize();
  window.addEventListener('resize', s3Resize);
  requestAnimationFrame(s3Loop);
}

/* 讓整個池塘剛好放進畫面（上面留給狀態列、下面留給按鈕） */
function s3Resize() {
  if (!S3.R) return;
  const w = innerWidth, h = innerHeight;
  S3.R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); S3.R.setSize(w, h, false);
  const cam = S3.cam; cam.aspect = w / h;
  const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const needW = 25.2, needH = 13;                 // 要看到的寬度、高度（含兩岸）
  const dist = Math.max(needW / (2 * tan * cam.aspect), needH / (2 * tan));
  const tilt = THREE.MathUtils.degToRad(52);
  const tx = 10, tz = 5.3;
  cam.position.set(tx, Math.sin(tilt) * dist, tz + Math.cos(tilt) * dist);
  cam.lookAt(tx, 0, tz);
  cam.updateProjectionMatrix();
}

/* ---------- 場景 ---------- */
function s3Build(g) {
  const sc = S3.scene;
  if (S3.world) sc.remove(S3.world);
  S3.pads.clear(); S3.stones = []; S3.fish = []; S3.bigFish = []; S3.targets = []; S3.ghost = []; S3.tweens = []; S3.splashes = [];
  const W = new THREE.Group(); S3.world = W; sc.add(W);
  const { COLS, ROWS } = Logic;

  /* 水：深色的外圍 + 亮一點的可以放荷葉的範圍 */
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS + 3), new THREE.MeshPhongMaterial({ color: '#3a8fc4', shininess: 60 }));
  deep.rotation.x = -Math.PI / 2; deep.position.set(COLS / 2, -0.32, ROWS / 2); deep.receiveShadow = true; W.add(deep);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS, COLS * 2, ROWS * 2),
    new THREE.MeshPhongMaterial({ color: '#5ec3ea', shininess: 90, transparent: true, opacity: 0.45 }));
  water.rotation.x = -Math.PI / 2; water.position.set(COLS / 2, -0.06, ROWS / 2); water.receiveShadow = true; W.add(water);
  S3.water = water; S3.waterBase = water.geometry.attributes.position.array.slice();
  /* 河床（讓魚看起來在水裡） */
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS + 3), s3Mat('#2f7aa8'));
  bed.rotation.x = -Math.PI / 2; bed.position.set(COLS / 2, -0.7, ROWS / 2); W.add(bed);

  /* 格線：幫忙對準位置 */
  const pts = [];
  for (let c = 0; c <= COLS; c++) pts.push(c, 0, 0, c, 0, ROWS);
  for (let r = 0; r <= ROWS; r++) pts.push(0, 0, r, COLS, 0, r);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const grid = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28 }));
  grid.position.y = -0.04; W.add(grid);
  /* 可以玩的範圍外框 */
  const fb = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(COLS, 0.01, ROWS)),
    new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }));
  fb.position.set(COLS / 2, -0.04, ROWS / 2); W.add(fb);

  /* 兩岸 */
  const grass = s3Mat('#8fd06a'), dirt = s3Mat('#a8794e');
  const bank = (x0, x1) => {
    const top = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.5, ROWS + 3), [dirt, dirt, grass, dirt, dirt, dirt]);
    top.position.set((x0 + x1) / 2, -0.25, ROWS / 2); top.receiveShadow = true; W.add(top);
  };
  bank(-4, 0); bank(COLS, COLS + 4);
  /* 岸邊的花草 */
  let seed = 7; const rr = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const flowerCols = ['#ff8fab', '#fff176', '#ffffff', '#ce93d8'];
  for (let i = 0; i < 46; i++) {
    const left = i % 2 === 0, x = left ? -3.6 + rr() * 3.2 : COLS + 0.4 + rr() * 3.2, z = -1.3 + rr() * (ROWS + 2.6);
    if (!left && x < COLS + 2.8 && z > ROWS / 2 - 2 && z < ROWS / 2 + 2) continue;
    if (left && x > -1.6) continue; // 家的位置留空
    if (rr() < 0.5) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 5), s3Mat('#4e9a3a')); st.position.set(x, 0.12, z); W.add(st);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), s3Mat(flowerCols[i % 4])); fl.position.set(x, 0.26, z); W.add(fl);
    } else {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), s3Mat('#5fae4f', { flat: true }));
      b.scale.set(1, 0.7, 1); b.position.set(x, 0.12, z); b.castShadow = true; W.add(b);
    }
  }
  /* 水邊的蘆葦 */
  for (let i = 0; i < 26; i++) {
    const left = i % 2 === 0, x = left ? -0.25 : COLS + 0.25, z = -1.3 + rr() * (ROWS + 2.6);
    for (let k = 0; k < 3; k++) {
      const h = 0.3 + rr() * 0.3;
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, h, 4), s3Mat('#6b9e3a'));
      reed.position.set(x + (rr() - 0.5) * 0.3, h / 2, z + (rr() - 0.5) * 0.3); reed.rotation.z = (rr() - 0.5) * 0.3; W.add(reed);
      if (k === 0) { const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 6), s3Mat('#8d5a33')); tip.position.set(reed.position.x, h + 0.05, reed.position.z); W.add(tip); }
    }
  }

  /* 青蛙的家（右岸） */
  S3.home = s3House(); S3.home.position.set(COLS + 1.75, 0, ROWS / 2); S3.home.scale.setScalar(0.9); W.add(S3.home);
  /* 起點的小木牌（左岸） */
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), s3Mat('#8d5a33')); post.position.y = 0.35; sign.add(post);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 0.06), s3Mat('#c59157')); board.position.y = 0.7; sign.add(board);
  sign.position.set(-2.1, 0, -0.6); sign.castShadow = true; W.add(sign);

  /* 石頭 */
  for (const k of g.stones) {
    const [c, r] = Logic.unkey(k);
    const st = new THREE.Group();
    const big = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), s3Mat('#9a9a9a', { flat: true }));
    big.scale.set(1, 0.65, 0.9); big.position.y = 0.1; big.rotation.y = c * 1.7 + r; big.castShadow = true; st.add(big);
    const sm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), s3Mat('#b4b4b4', { flat: true }));
    sm.position.set(0.25, 0.05, 0.2); sm.castShadow = true; st.add(sm);
    st.position.set(cx(c), 0, cz(r)); W.add(st); S3.stones.push(st);
  }

  /* 魚：小魚只是裝飾；有大魚的關卡多一條大魚 */
  for (let i = 0; i < 6; i++) S3.fish.push(s3Fish(false, i));
  for (let i = 0; i < g.fish; i++) S3.bigFish.push(s3Fish(true, 99 + i));

  /* 青蛙 */
  S3.frog = s3Frog(); W.add(S3.frog.g);
  s3SetFrog(g.frog.c, g.frog.r);
  s3SyncPads(g, true);
}

function s3House() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.1, 16), s3Mat('#fff3e0'));
  stem.position.y = 0.55; stem.castShadow = true; g.add(stem);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), s3Mat('#e53935'));
  cap.scale.y = 0.8; cap.position.y = 1.0; cap.castShadow = true; g.add(cap);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, d = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), s3Mat('#ffffff'));
    d.position.set(Math.cos(a) * 0.8, 1.55 - (i % 2) * 0.25, Math.sin(a) * 0.8); g.add(d);
  }
  const door = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16, 1, false, 0, Math.PI), s3Mat('#8d5a33'));
  door.rotation.x = Math.PI / 2; door.rotation.z = Math.PI / 2; door.position.set(-0.86, 0.3, 0); g.add(door);
  const win = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), s3Mat('#ffe082'));
  win.position.set(0, 0.7, 0.88); g.add(win);
  return g;
}

function s3Frog() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const green = s3Mat('#5cc24a'), light = s3Mat('#c8f0a0'), white = s3Mat('#ffffff'), black = s3Mat('#222222');
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 12), green); b.scale.set(1.1, 0.8, 1); b.position.y = 0.26; b.castShadow = true; body.add(b);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), light); belly.scale.set(0.6, 0.7, 0.9); belly.position.set(0.17, 0.2, 0); body.add(belly);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), white); eye.position.set(0.14, 0.5, s * 0.14); body.add(eye);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), black); pu.position.set(0.23, 0.52, s * 0.15); body.add(pu);
    const leg = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), green); leg.scale.set(1.4, 0.6, 0.8); leg.position.set(-0.15, 0.08, s * 0.25); body.add(leg);
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), green); arm.position.set(0.22, 0.06, s * 0.16); body.add(arm);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), s3Mat('#ff9aa8')); cheek.position.set(0.31, 0.32, s * 0.16); body.add(cheek);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI), black);
  smile.rotation.set(0, Math.PI / 2, Math.PI); smile.position.set(0.32, 0.27, 0); body.add(smile);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.04; g.add(shadow);
  g.scale.setScalar(1.45);
  return { g, body, shadow, baseY: 0 };
}

/* 青蛙站的高度：荷葉上、岸上 */
function s3FrogY(c) { return c < 0 || c >= Logic.COLS ? 0.02 : 0.03; }
function s3SetFrog(c, r) {
  const f = S3.frog, x = c >= Logic.COLS ? Logic.COLS + 0.9 : c < 0 ? -0.9 : cx(c);
  f.g.position.set(x, s3FrogY(c), cz(r)); f.baseY = s3FrogY(c);
}

const BIG_Y = -0.42;
function s3Fish(big, i) {
  const g = new THREE.Group();
  const col = big ? '#22313f' : ['#ff8a00', '#ff6d3a', '#ffb300', '#ff5252'][i % 4];
  const s = big ? 1.7 : 0.6 + (i % 3) * 0.12;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), s3Mat(col)); body.scale.set(1.5, 0.75, 0.6); g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.4, 3), s3Mat(col)); tail.scale.z = 0.35; tail.rotation.z = Math.PI / 2; tail.position.x = -0.6; g.add(tail);
  for (const sd of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), s3Mat('#ffffff')); e.position.set(0.3, 0.07, sd * 0.13); g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), s3Mat('#111111')); p.position.set(0.34, 0.07, sd * 0.155); g.add(p);
  }
  if (big) { const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 4), s3Mat('#2c3e50')); fin.position.set(0, 0.28, 0); g.add(fin); }
  g.scale.setScalar(s);
  const f = { g, big, tail, x: Math.random() * Logic.COLS, z: Math.random() * Logic.ROWS, tx: 0, tz: 0, speed: big ? 1.1 : 1.4 + Math.random(), busy: false };
  s3FishTarget(f); g.position.set(f.x, big ? BIG_Y : -0.27, f.z);
  S3.world.add(g); return f;
}
function s3FishTarget(f) { f.tx = 0.5 + Math.random() * (Logic.COLS - 1); f.tz = -1 + Math.random() * (Logic.ROWS + 2); }

/* ---------- 荷葉 ---------- */
const PAD_GEO = () => S3.padGeo || (S3.padGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.07, 28, 1, false, 0.35, Math.PI * 2 - 0.7));
function s3PadMesh(color, flower) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(PAD_GEO(), s3Mat(color)); m.castShadow = false; m.receiveShadow = true; g.add(m);
  const vein = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 16), new THREE.MeshBasicMaterial({ color: '#2e7d32', transparent: true, opacity: 0.35 }));
  vein.rotation.x = -Math.PI / 2; vein.position.y = 0.04; g.add(vein);
  if (flower) {
    const fl = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), s3Mat(i % 2 ? '#f8bbd0' : '#f48fb1'));
      p.scale.set(1.4, 0.6, 0.7); p.position.set(Math.cos(i * 1.05) * 0.09, 0.08, Math.sin(i * 1.05) * 0.09); p.rotation.y = -i * 1.05; fl.add(p);
    }
    const ctr = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), s3Mat('#fff176')); ctr.position.y = 0.1; fl.add(ctr);
    fl.position.set(0.18, 0, 0.12); g.add(fl);
  }
  return g;
}
/* 讓畫面上的荷葉跟遊戲資料一樣 */
function s3SyncPads(g, instant) {
  const want = new Set(Object.keys(g.pads));
  for (const [k, o] of S3.pads) if (!want.has(k)) { S3.world.remove(o.g); S3.pads.delete(k); }
  for (const k of want) {
    if (S3.pads.has(k)) continue;
    const [c, r] = Logic.unkey(k), no = g.pads[k];
    const first = !Object.keys(g.pads).some(kk => g.pads[kk] === no && kk < k);
    const m = s3PadMesh(PAD_GREENS[no % PAD_GREENS.length], first && no % 2 === 1);
    m.rotation.y = ((c * 7 + r * 13) % 12) * 0.52;
    m.position.set(cx(c), 0, cz(r)); S3.world.add(m);
    const o = { g: m, phase: (c + r) * 0.7, pop: instant ? 1 : 0 };
    if (!instant) m.scale.setScalar(0.01);
    S3.pads.set(k, o);
  }
}

/* 放荷葉前的預覽（綠色 = 可以放，紅色 = 不行） */
function s3Ghost(cells, ok) {
  for (const m of S3.ghost) S3.world.remove(m);
  S3.ghost = [];
  if (!cells) return;
  const mat = new THREE.MeshBasicMaterial({ color: ok ? '#b9ff8a' : '#ff6b6b', transparent: true, opacity: 0.6, depthWrite: false });
  for (const [c, r] of cells) {
    const m = new THREE.Mesh(PAD_GEO(), mat); m.position.set(cx(c), 0.12, cz(r)); m.scale.set(1, 1.5, 1);
    S3.world.add(m); S3.ghost.push(m);
  }
}

/* 青蛙可以跳的地方：亮亮的圈圈 */
function s3Targets(list) {
  for (const t of S3.targets) S3.world.remove(t.m);
  S3.targets = [];
  for (const t of list || []) {
    const m = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 28), new THREE.MeshBasicMaterial({ color: '#ffeb3b' }));
    ring.rotation.x = -Math.PI / 2; m.add(ring);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 4), new THREE.MeshBasicMaterial({ color: '#ffeb3b' }));
    arrow.rotation.x = Math.PI; arrow.position.y = 0.6; m.add(arrow);
    const x = t.home ? Logic.COLS + 0.9 : t.bank ? -0.9 : cx(t.c);
    m.position.set(x, 0.12, cz(t.r)); S3.world.add(m); S3.targets.push({ m, t, arrow });
  }
}

/* ---------- 動畫 ---------- */
function s3Tween(dur, fn) {
  return new Promise(res => S3.tweens.push({ t: 0, dur, fn, res }));
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

/* 青蛙跳：跳越遠，跳得越高 */
async function s3FrogJump(from, to) {
  const f = S3.frog;
  const px = c => c >= Logic.COLS ? Logic.COLS + 0.9 : c < 0 ? -0.9 : cx(c);
  const x0 = px(from.c), z0 = cz(from.r), x1 = px(to.c), z1 = cz(to.r);
  const d = Math.hypot(x1 - x0, z1 - z0), h = 0.45 + d * 0.2;
  f.g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  await s3Tween(0.08, t => f.body.scale.set(1 + t * 0.15, 1 - t * 0.3, 1 + t * 0.15));
  Sound.jump();
  await s3Tween(0.24 + d * 0.04, t => {
    f.body.scale.set(1, 1, 1);
    const e = ease(t);
    f.g.position.set(x0 + (x1 - x0) * e, s3FrogY(to.c) + Math.sin(Math.PI * t) * h, z0 + (z1 - z0) * e);
    f.shadow.position.y = 0.04 + (s3FrogY(to.c) - f.g.position.y) / f.g.scale.y;
    f.shadow.scale.setScalar(1 - Math.sin(Math.PI * t) * 0.5);
  });
  f.shadow.position.y = 0.04; f.shadow.scale.setScalar(1);
  f.baseY = s3FrogY(to.c);
  s3Splash(x1, z1, to.c >= 0 && to.c < Logic.COLS ? '#d6f3ff' : '#c8e6a0');
  const pad = S3.pads.get(Logic.key(to.c, to.r)); if (pad) pad.bounce = 1;
  await s3Tween(0.1, t => f.body.scale.set(1 + (1 - t) * 0.12, 1 - (1 - t) * 0.2, 1 + (1 - t) * 0.12));
  f.g.rotation.y = 0;
}

/* 青蛙離開後，荷葉慢慢沉下去 */
async function s3SinkPad(c, r) {
  const k = Logic.key(c, r), pad = S3.pads.get(k);
  if (!pad) return;
  S3.pads.delete(k);
  s3Splash(cx(c), cz(r), '#d6f3ff', 6);
  await s3Tween(0.7, t => {
    pad.g.position.y = -t * 0.6;
    pad.g.rotation.z = t * 0.25;
    pad.g.scale.setScalar(1 - t * 0.3);
  });
  S3.world.remove(pad.g);
}

/* 大魚游過去，跳出水面把一片荷葉吃掉 */
async function s3BigFishEat(c, r, i = 0) {
  const f = S3.bigFish[i]; if (!f) return;
  f.busy = true;
  const x0 = f.g.position.x, z0 = f.g.position.z, x1 = cx(c), z1 = cz(r);
  f.g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  await s3Tween(Math.min(1.6, 0.4 + Math.hypot(x1 - x0, z1 - z0) * 0.12), t => {
    const e = ease(t); f.g.position.set(x0 + (x1 - x0) * e, BIG_Y, z0 + (z1 - z0) * e);
  });
  Sound.chomp();
  const k = Logic.key(c, r), pad = S3.pads.get(k);
  await s3Tween(0.6, t => {
    f.g.position.y = BIG_Y + Math.sin(Math.PI * t) * 1.3;
    f.g.rotation.z = Math.sin(Math.PI * t * 2) * 0.5;
    if (pad && t > 0.4) pad.g.scale.setScalar(Math.max(0.01, 1 - (t - 0.4) * 2.5));
  });
  if (pad) { S3.world.remove(pad.g); S3.pads.delete(k); }
  s3Splash(x1, z1, '#d6f3ff', 16);
  f.g.rotation.z = 0; f.g.position.y = BIG_Y; f.x = x1; f.z = z1; s3FishTarget(f);
  f.busy = false;
}

function s3Splash(x, z, color, n = 10) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.set(x, 0.1, z); S3.world.add(m);
    const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 1.5;
    S3.splashes.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2 + Math.random() * 2, life: 0.7 });
  }
}

/* 過關：小彩紙 */
function s3Confetti() {
  const cols = ['#ff8fab', '#ffd54f', '#81d4fa', '#a5d6a7', '#ce93d8'];
  for (let i = 0; i < 60; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.08), new THREE.MeshBasicMaterial({ color: cols[i % 5], transparent: true }));
    m.position.set(Logic.COLS + 2 + (Math.random() - 0.5), 2, Logic.ROWS / 2 + (Math.random() - 0.5)); S3.world.add(m);
    const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3;
    S3.splashes.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 3 + Math.random() * 4, life: 2.2, spin: true });
  }
}

/* ---------- 點畫面：算出是哪一格 ---------- */
const s3Ray = new THREE.Raycaster(), s3Plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function s3Pick(clientX, clientY) {
  const v = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  s3Ray.setFromCamera(v, S3.cam);
  const p = new THREE.Vector3();
  if (!s3Ray.ray.intersectPlane(s3Plane, p)) return null;
  return { x: p.x, z: p.z, c: Math.floor(p.x), r: Math.floor(p.z) };
}

/* ---------- 每一格畫面 ---------- */
function s3Loop() {
  requestAnimationFrame(s3Loop);
  if (!S3.world) { S3.R.render(S3.scene, S3.cam); return; }
  const dt = Math.min(0.05, S3.clock.getDelta()); S3.t += dt; const T = S3.t;

  for (let i = S3.tweens.length - 1; i >= 0; i--) {
    const tw = S3.tweens[i]; tw.t += dt;
    const p = Math.min(1, tw.t / tw.dur); tw.fn(p);
    if (p >= 1) { S3.tweens.splice(i, 1); tw.res(); }
  }
  /* 水面小波浪 */
  const pos = S3.water.geometry.attributes.position, base = S3.waterBase;
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1];
    pos.array[i * 3 + 2] = Math.sin(x * 1.3 + T * 1.6) * 0.03 + Math.cos(y * 1.7 + T * 1.2) * 0.03;
  }
  pos.needsUpdate = true;
  /* 荷葉輕輕晃、新放的荷葉長出來 */
  for (const o of S3.pads.values()) {
    if (o.pop < 1) { o.pop = Math.min(1, o.pop + dt * 3.5); const s = o.pop < 0.7 ? o.pop / 0.7 * 1.15 : 1.15 - (o.pop - 0.7) / 0.3 * 0.15; o.g.scale.setScalar(Math.max(0.01, s)); }
    let y = Math.sin(T * 1.5 + o.phase) * 0.015;
    if (o.bounce) { y -= Math.sin(o.bounce * Math.PI) * 0.08; o.bounce = Math.max(0, o.bounce - dt * 3); }
    o.g.position.y = y;
  }
  /* 青蛙待機時呼吸 */
  const f = S3.frog;
  if (f && !S3.tweens.length) f.body.scale.set(1, 1 + Math.sin(T * 3) * 0.04, 1);
  /* 魚游來游去 */
  for (const fi of [...S3.fish, ...S3.bigFish]) {
    if (!fi || fi.busy) continue;
    const dx = fi.tx - fi.x, dz = fi.tz - fi.z, d = Math.hypot(dx, dz);
    if (d < 0.3) s3FishTarget(fi);
    else {
      fi.x += dx / d * fi.speed * dt; fi.z += dz / d * fi.speed * dt;
      fi.g.position.x = fi.x; fi.g.position.z = fi.z;
      const want = -Math.atan2(dz, dx); let diff = want - fi.g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff)); fi.g.rotation.y += diff * Math.min(1, dt * 4);
    }
    fi.tail.rotation.y = Math.sin(T * (fi.big ? 6 : 10) + fi.speed) * 0.5;
  }
  /* 可以跳的圈圈上下跳動 */
  for (const t of S3.targets) { t.arrow.position.y = 0.6 + Math.sin(T * 5) * 0.12; t.m.children[0].scale.setScalar(1 + Math.sin(T * 5) * 0.08); }
  for (const g of S3.ghost) g.position.y = 0.12 + Math.sin(T * 4) * 0.02;
  /* 水花、彩紙 */
  for (let i = S3.splashes.length - 1; i >= 0; i--) {
    const s = S3.splashes[i]; s.life -= dt; s.vy -= 9 * dt;
    s.m.position.x += s.vx * dt; s.m.position.y += s.vy * dt; s.m.position.z += s.vz * dt;
    if (s.spin) { s.m.rotation.x += dt * 8; s.m.rotation.z += dt * 6; s.vx *= 0.98; s.vz *= 0.98; if (s.vy < -1.5) s.vy = -1.5; }
    s.m.material.opacity = Math.min(1, s.life * 2);
    if (s.life <= 0) { S3.world.remove(s.m); S3.splashes.splice(i, 1); }
  }
  S3.R.render(S3.scene, S3.cam);
}

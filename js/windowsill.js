/* 走廊窗台布置（使用者 2026-12-24 的 22 張照片）
   - buildLedges：窗台本身（木紋板或綠色檯面、人工草皮、兩旁和中間的磁磚柱），整年都在，擋得住人
   - buildSillDecor：耶誕布置，event-dates.js 的 WINDOW_DECOR_ON 控制，展示到 2027/01/30，01/31 0:00 自動收起來
   地點：1F 太陽班、星星班、彩虹班、月亮班、白雲班、家長會、教務處（窗戶裡面），3F 輔導室
   照片裡小朋友的大頭照、老師的照片和姓名都不放進來：剪影小精靈改成方塊臉，新進教師介紹只放空白卡片。
   教室的門在模型裡是開著的（沒有門板），門上的花圈、掛布、耶誕樹改掛在門旁邊的牆上。

   一年級到六年級各班外面的磁磚窗台也在這裡（buildLedges）；各班的耶誕布置在 windowsill-class.js（進網站以後才載入）。

   座標（站在走廊面向窗戶）：x 往右、y 往上（從這層地板算）、z 從牆面往走廊。
   一間教室只有三個網格（實色、會發光的、貼圖），繪圖指令很少。 */
import * as THREE from 'three';
import { mat } from './blocks.js?v=418';

export const DEPTH = 0.42, TOP = 0.96;                                        // 窗台深度、檯面高度（窗戶從 1.0 開始）
const DIR = { W: { n: [-1, 0], r: [0, 1] }, N: { n: [0, -1], r: [-1, 0] }, E: { n: [1, 0], r: [0, -1] } };   // n：往走廊、r：往右
const KIDS = '幼兒園';
const PLACES = {
  '太陽班': { kind: KIDS, draw: sunClass }, '星星班': { kind: KIDS, draw: starClass }, '彩虹班': { kind: KIDS, draw: rainbowClass }, '月亮班': { kind: KIDS, draw: moonClass },
  '白雲班（幼 2 歲）': { kind: KIDS, panel: '#d9bfa6', draw: cloudClass }, '輔導室': { panel: '#a3d9b4', draw: counseling },
  '教務處': { side: 'E', draw: academic }, '家長會': { side: 'N', draw: parents },
};
// 照片看得到磁磚窗台的班（使用者 2026-12-24 的 42 張照片）：檯面、前面、兩旁和中間的柱子都是土黃色小磁磚。
//   101、102、103、602 沒有照片，601 只要做吊飾，都沒有加
const TILED = new Set('104 201 202 203 204 301 302 303 304 305 401 402 403 404 405 501 502 503 504 505 603 604 605'.split(' '));
/** 窗台的範圍：兩扇門中間那段牆（兩格窗、中間一根柱子） */
export function frameFor(room, wallT) {
  const p = PLACES[room.name] || {}, side = p.side || room.doors[0], { n, r } = DIR[side], m = room.m;
  const wall = side === 'W' ? m.x1 : side === 'E' ? m.x2 : m.z1, along = side === 'N' ? 'x' : 'z';
  const lo = side === 'N' ? m.x1 : m.z1, hi = side === 'N' ? m.x2 : m.z2;
  const ds = (room.doorPts || []).filter((d) => d.side === side).map((d) => d[along]).sort((a, b) => a - b);
  let a, b;
  if (ds.length >= 2) { a = ds[0] + 0.8; b = ds.at(-1) - 0.8; }
  else if (room.name === '教務處') { a = ds[0] + 2.75; b = hi - 0.1; }     // 門口南邊站著老師，從第二扇窗開始
  else { a = ds[0] + 0.85; b = hi; }                                      // 家長會：門的東邊
  const mid = (a + b) / 2, off = wallT / 2;
  const O = side === 'N' ? [mid, wall - off] : [wall + n[0] * off, mid];
  const sgn = side === 'N' ? r[0] : r[1];
  // 牆的兩頭（門外側那一小段牆）在這個座標裡的位置
  const ends = [(lo - mid) * sgn, (hi - mid) * sgn].sort((q, w) => q - w);
  const doors = ds.map((d) => (d - mid) * sgn).sort((q, w) => q - w);
  return { ...p, side, n, r, O, half: (b - a) / 2, ends, doors };
}

/* ---------------- 窗台本身 ---------------- */
let MOSAIC;                                                             // 走廊窗邊的小塊土黃色磁磚（一塊約 7×5 公分）
function mosaic() {
  if (MOSAIC) return MOSAIC;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), q = rnd(19);
  c.fillStyle = '#8f7a5c'; c.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 20; j++) for (let i = 0; i < 14; i++) { c.fillStyle = ['#d2b98c', '#cbb183', '#d8c096', '#c6ab7d'][Math.floor(q() * 4)]; c.fillRect(i * 256 / 14 + 1, j * 12.8 + 1, 256 / 14 - 2, 10.8); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (MOSAIC = new THREE.MeshLambertMaterial({ map: t }));
}
export function buildLedges(f, wallT, batch) {
  for (const room of f.rooms) {
    const tiled = room.type === 'class' && TILED.has(room.code);
    if (!tiled && (!PLACES[room.name] || room.name === '家長會')) continue;   // 家長會的磁磚窗台在 furniture.js
    const F = frameFor(room, wallT), tile = mosaic();
    const box = (m, w, h, d, x, y, z) => {
      const X = F.O[0] + F.r[0] * x + F.n[0] * z, Z = F.O[1] + F.r[1] * x + F.n[1] * z;
      batch.box(m, F.side === 'N' ? w : d, h, F.side === 'N' ? d : w, X, f.y + y + h / 2, Z);
    };
    if (room.name === '教務處') { box(tile, F.half * 2, TOP, 0.34, 0, 0, 0.17); continue; }
    const W = F.half * 2;
    if (tiled) box(tile, W, TOP, DEPTH, 0, 0, DEPTH / 2);
    else {
      box(mat('wool', F.panel || '#d9d0c8'), W, TOP - 0.03, DEPTH, 0, 0, DEPTH / 2);
      box(mat('wool', '#c99a62'), W, 0.03, 0.03, 0, TOP - 0.03, DEPTH - 0.015);            // 木頭收邊
      box(mat('wool', '#2f9a35'), W, 0.03, DEPTH - 0.03, 0, TOP - 0.03, (DEPTH - 0.03) / 2);    // 人工草皮
    }
    for (const [x, w] of [[-F.half + 0.05, 0.1], [0, 0.22], [F.half - 0.05, 0.1]]) box(tile, w, 2.98 - TOP, DEPTH, x, TOP, DEPTH / 2);
  }
}

/* ---------------- 畫圖工具 ---------------- */
const tmpC = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
/* 用法：畫一間 → seal(這一間的位置) → …再畫下一間 → 最後 finish() 一次做成網格。
   圖案（def）畫在同一張貼圖上，key 一樣就共用；group 一樣的會合成同一組網格（同一條走廊），看不到的走廊不用畫。 */
export class Kit {
  constructor(W = 1024) { this.W = W; this.defs = new Map(); this.rooms = []; this.fresh(); }
  fresh() { this.solid = { p: [], n: [], c: [], i: [] }; this.glow = { p: [], n: [], c: [], i: [] }; this.cards = []; }
  seal(matrix, group = '') { this.rooms.push({ solid: this.solid, glow: this.glow, cards: this.cards, matrix, group }); this.fresh(); }
  geo(to, color, g) {
    if (!g.index) { const k = g.attributes.position.count; g.setIndex([...Array(k).keys()]); }
    const base = to.p.length / 3, { r, g: gg, b } = tmpC.set(color);
    for (const v of g.attributes.position.array) to.p.push(v);
    for (const v of g.attributes.normal.array) to.n.push(v);
    for (let i = 0; i < g.attributes.position.count; i++) to.c.push(r, gg, b);
    for (const v of g.index.array) to.i.push(base + v);
    g.dispose();
  }
  add(c, g, x, y, z) { g.translate(x, y, z); this.geo(this.solid, c, g); }
  box(c, w, h, d, x, y, z, ry = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); this.add(c, g, x, y, z); }
  ball(c, rx, ry, rz, x, y, z, seg = 8) { const g = new THREE.SphereGeometry(1, seg, Math.max(5, seg - 2)); g.scale(rx, ry, rz); this.add(c, g, x, y, z); }
  cyl(c, r1, r2, h, x, y, z, seg = 10) { this.add(c, new THREE.CylinderGeometry(r1, r2, h, seg), x, y + h / 2, z); }       // r1 上、r2 下
  ring(c, R, r, x, y, z, { rx = 0, ry = 0, arc = Math.PI * 2, seg = 14, sy = 1 } = {}) { const g = new THREE.TorusGeometry(R, r, 5, seg, arc); g.scale(1, sy, 1); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); this.add(c, g, x, y, z); }
  rod(c, a, b, r1, r2 = r1) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A), len = D.length();
    const g = new THREE.CylinderGeometry(r2, r1, len, 5); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, D.normalize()));
    A.add(B).multiplyScalar(0.5); this.add(c, g, A.x, A.y, A.z);
  }
  line(c, pts, r) { for (let i = 1; i < pts.length; i++) this.rod(c, pts[i - 1], pts[i], r); }
  dot(c, r, x, y, z, round = false) { const g = round ? new THREE.SphereGeometry(r, 7, 5) : new THREE.OctahedronGeometry(r); g.translate(x, y, z); this.geo(this.glow, c, g); }
  star(c, R, x, y, z, { rz = 0, glow = false, thick = 0.4 } = {}) {                              // 立體星星（中間凸起）
    const p = [], idx = [];
    p.push(0, 0, R * thick, 0, 0, -R * thick);
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + rz + i * Math.PI / 5, q = i % 2 ? R * 0.42 : R; p.push(Math.cos(a) * q, Math.sin(a) * q, 0); }
    for (let i = 0; i < 10; i++) { const a = 2 + i, b = 2 + (i + 1) % 10; idx.push(0, a, b, 1, b, a); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    g = g.toNonIndexed(); g.computeVertexNormals(); g.translate(x, y, z); this.geo(glow ? this.glow : this.solid, c, g);
  }
  // 蓋著布的小台子：上面平、下襬波浪散開
  mound(c, rx, rz, h, x, y, z, flare = 1.25) {
    const N = 28, p = [], idx = [];
    const rows = [[1, 0.9], [0.93, 1.0], [0.45, 1.06], [0, flare]];
    p.push(0, h, 0);
    rows.forEach(([t, k], j) => { for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, wv = j < 2 ? 1 : 1 + (j - 1) * 0.045 * (i % 2 ? 1 : -1); p.push(Math.cos(a) * rx * k * wv, h * t, Math.sin(a) * rz * k * wv); } });
    for (let i = 0; i < N; i++) { const q = (i + 1) % N; idx.push(0, 1 + q, 1 + i); for (let j = 0; j < rows.length - 1; j++) { const a = 1 + j * N, b = a + N; idx.push(a + i, a + q, b + i, a + q, b + q, b + i); } }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); this.add(c, g, x, y, z);
  }
  // 平面圖案：畫在貼圖上（key 一樣就共用）；(x, y) 是中心
  def(key, w, h, draw) { if (!this.defs.has(key)) this.defs.set(key, { w, h, draw }); return key; }
  card(key, w, h, x, y, z, { rz = 0, ry = 0, rx = 0 } = {}) { this.cards.push({ key, w, h, x, y, z, rz, ry, rx }); }
  /** 沿著一條線的帶狀圖案（松枝彩帶）：at(0～1) 是線上的點，分 n 段，每段繞著線交叉 turns 片，看起來是立體的 */
  ribbon(key, at, n, w, turns = 3) {
    for (let t = 0; t < turns; t++) for (let i = 0; i < n; i++) {
      const a = (t / turns) * Math.PI, A = new THREE.Vector3(...at(i / n)), B = new THREE.Vector3(...at((i + 1) / n)), D = B.clone().sub(A).normalize();
      const S = new THREE.Vector3(-D.y * Math.cos(a), D.x * Math.cos(a), Math.sin(a)).multiplyScalar(w / 2);
      this.cards.push({ key, quad: [A.clone().sub(S), B.clone().sub(S), B.clone().add(S), A.clone().add(S)] });
    }
  }
  /** 站著的剪影：(x, y) 是底部中間 */
  stand(key, w, h, x, y, z, o) { this.card(key, w, h, x, y + h / 2, z, o); }

  /** 做成網格放進 parent，傳回貼圖（沒有圖案就沒有） */
  finish(parent) {
    const { W } = this, v = new THREE.Vector3(), nn = new THREE.Vector3(), M = new THREE.Matrix4(), e = new THREE.Euler(); let tex = null, H = 0;
    if (this.rooms.some((r) => r.cards.length)) {
      // 排進一張貼圖：由高到低一列一列放
      const list = [...this.defs.values()].sort((a, b) => b.h - a.h); let x = 0, y = 0, row = 0;
      for (const d of list) { if (x + d.w + 4 > W) { x = 0; y += row + 4; row = 0; } d.x = x; d.y = y; x += d.w + 4; row = Math.max(row, d.h); }
      H = Math.ceil((y + row) / 64) * 64; const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      for (const d of list) { c.save(); c.translate(d.x, d.y); c.beginPath(); c.rect(0, 0, d.w, d.h); c.clip(); d.draw(c, d.w, d.h); c.restore(); }
      tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    }
    SOLID ||= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.05 });
    GLOW ||= new THREE.MeshBasicMaterial({ vertexColors: true });
    const FLAT = tex && new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.16 });
    for (const group of new Set(this.rooms.map((r) => r.group))) {
      const part = { solid: { p: [], n: [], c: [], i: [] }, glow: { p: [], n: [], c: [], i: [] }, flat: { p: [], n: [], u: [], i: [] } };
      for (const r of this.rooms) {
        if (r.group !== group) continue;
        const put = (to) => { v.applyMatrix4(r.matrix); nn.transformDirection(r.matrix); to.p.push(v.x, v.y, v.z); to.n.push(nn.x, nn.y, nn.z); };
        for (const k of ['solid', 'glow']) {
          const from = r[k], to = part[k], base = to.p.length / 3;
          for (let i = 0; i < from.p.length; i += 3) { v.fromArray(from.p, i); nn.fromArray(from.n, i); put(to); }
          for (const q of from.c) to.c.push(q);
          for (const q of from.i) to.i.push(base + q);
        }
        for (const q of r.cards) {
          const d = this.defs.get(q.key), to = part.flat, b = to.p.length / 3; if (!q.quad) M.makeRotationFromEuler(e.set(q.rx, q.ry, q.rz, 'YXZ'));
          for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            if (q.quad) { v.copy(q.quad[j ? 3 - i : i]); nn.set(0, 0.3, 0.95); }
            else { v.set((i - 0.5) * q.w, (j - 0.5) * q.h, 0).applyMatrix4(M); v.x += q.x; v.y += q.y; v.z += q.z; nn.set(0, 0, 1).applyMatrix4(M); }
            put(to);
            to.u.push((d.x + 0.5 + i * (d.w - 1)) / W, 1 - (d.y + 0.5 + (1 - j) * (d.h - 1)) / H);
          }
          to.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      }
      for (const [d, m] of [[part.flat, FLAT], [part.solid, SOLID], [part.glow, GLOW]]) {
        if (!d.p.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3));
        if (d.c) g.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3));
        if (d.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2));
        g.setIndex(d.i);
        const o = new THREE.Mesh(g, m); o.userData.windowDecor = true; parent.add(o);
      }
    }
    return tex;
  }
}
let SOLID, GLOW;

/** 耶誕布置：每間一組（不算碰撞，擋人的是窗台） */
export function buildSillDecor(f, wallT) {
  const g = new THREE.Group();
  for (const room of f.rooms) {
    if (!PLACES[room.name]) continue;
    const K = new Kit(); drawRoom(K, f, room, wallT, PLACES[room.name].draw); K.finish(g);
  }
  return g;
}
/** 畫一間：draw(K, 左格, 右格, 位置資料) */
export function drawRoom(K, f, room, wallT, draw, group) {
  const F = frameFor(room, wallT), h = F.half;
  const bay = (a, b) => { const q = (p) => a + p * (b - a); q.w = b - a; q.a = a; q.b = b; return q; };   // 一格窗：p 0（左）～1（右）換成 x
  draw(K, bay(-h + 0.12, -0.13), bay(0.13, h - 0.12), F);
  K.seal(new THREE.Matrix4().makeBasis(new THREE.Vector3(F.r[0], 0, F.r[1]), UP, new THREE.Vector3(F.n[0], 0, F.n[1])).setPosition(F.O[0], f.y, F.O[1]), group ?? '');
}

/* ---------------- 共用的小東西 ---------------- */
export const RED = '#cf2430', WHITE = '#f7f6f2', GREEN = '#2c7a3a', GOLD = '#e6b93c', WOOD = '#cf9f66', DARK = '#26241f';
export const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const EYE = '#1c1a18', CARROT = '#ee7d2b';

export function snowman(K, x, y, z, k = 0.12, { scarf = RED, hat = RED } = {}) {           // k：身高
  K.ball(WHITE, k * 0.3, k * 0.28, k * 0.28, x, y + k * 0.26, z); K.ball(WHITE, k * 0.22, k * 0.21, k * 0.21, x, y + k * 0.64, z);
  K.ring(scarf, k * 0.19, k * 0.055, x, y + k * 0.49, z, { rx: Math.PI / 2, seg: 10 });
  K.cyl(hat, k * 0.04, k * 0.19, k * 0.26, x, y + k * 0.77, z, 8);
  for (const q of [-1, 1]) K.ball(EYE, k * 0.03, k * 0.035, k * 0.02, x + q * k * 0.08, y + k * 0.68, z + k * 0.2, 5);
  K.rod(CARROT, [x, y + k * 0.62, z + k * 0.19], [x, y + k * 0.61, z + k * 0.32], k * 0.03, k * 0.005);
}
export function santa(K, x, y, z, k = 0.13) {
  K.cyl(RED, k * 0.16, k * 0.3, k * 0.5, x, y, z, 10); K.cyl('#1f1d1d', k * 0.265, k * 0.275, k * 0.06, x, y + k * 0.13, z, 10);
  K.ball('#f0c8a4', k * 0.2, k * 0.19, k * 0.18, x, y + k * 0.61, z); K.ball(WHITE, k * 0.19, k * 0.19, k * 0.1, x, y + k * 0.5, z + k * 0.12);
  K.cyl(WHITE, k * 0.2, k * 0.2, k * 0.07, x, y + k * 0.7, z, 10); K.cyl(RED, k * 0.02, k * 0.18, k * 0.25, x, y + k * 0.75, z, 8); K.ball(WHITE, k * 0.06, k * 0.06, k * 0.06, x, y + k, z, 6);
  for (const q of [-1, 1]) { K.ball(EYE, k * 0.025, k * 0.03, k * 0.02, x + q * k * 0.07, y + k * 0.65, z + k * 0.175, 5); K.ball(RED, k * 0.08, k * 0.17, k * 0.09, x + q * k * 0.25, y + k * 0.34, z + k * 0.03, 6); }
}
export function deer(K, x, y, z, k = 0.12, c = '#d9843a') {
  K.ball(c, k * 0.2, k * 0.25, k * 0.2, x, y + k * 0.24, z); K.ball(c, k * 0.17, k * 0.17, k * 0.16, x, y + k * 0.6, z); K.ball(RED, k * 0.05, k * 0.05, k * 0.05, x, y + k * 0.57, z + k * 0.17, 6);
  for (const q of [-1, 1]) { K.ball(EYE, k * 0.03, k * 0.035, k * 0.02, x + q * k * 0.07, y + k * 0.66, z + k * 0.145, 5); K.rod('#6b4526', [x + q * k * 0.07, y + k * 0.74, z], [x + q * k * 0.18, y + k, z], k * 0.03); }
}
export function pine(K, x, y, z, k = 0.14, c = GREEN, star = true) {
  K.cyl('#6b4526', k * 0.06, k * 0.06, k * 0.15, x, y, z, 6);
  for (let i = 0; i < 3; i++) K.cyl(c, 0.002, k * (0.32 - i * 0.075), k * 0.42, x, y + k * (0.12 + i * 0.22), z, 8);
  if (star) K.star('#f7cf3a', k * 0.1, x, y + k * 1.02, z);
}
function clay(K, x, y, z, i, k = 0.12) { [() => snowman(K, x, y, z, k), () => santa(K, x, y, z, k), () => deer(K, x, y, z, k), () => snowman(K, x, y, z, k, { scarf: '#3d7fd0', hat: '#26241f' })][i % 4](); }
function cone(K, x, y, z, k = 0.035) { K.ball('#6a4a30', k, k * 1.25, k, x, y + k, z, 7); K.ball('#8a6845', k * 0.8, k * 0.5, k * 0.8, x, y + k * 1.5, z, 7); }     // 松果
function bench(K, x, y, z, w = 0.26, h = 0.09, d = 0.13) { K.box(WOOD, w, 0.018, d, x, y + h - 0.018, z); for (const q of [-1, 1]) K.box(WOOD, 0.018, h - 0.018, d, x + q * (w / 2 - 0.009), y, z); }
export function gift(K, x, y, z, s = 0.06, c = '#2f62c8', rib = GOLD) { K.box(c, s, s * 0.8, s, x, y, z); K.box(rib, s * 0.2, s * 0.82, s * 1.02, x, y, z); K.box(rib, s * 1.02, s * 0.82, s * 0.2, x, y, z); }
export function garland(K, pts, r = 0.022, cols = [RED], step = 0.022) {                       // 金蔥彩帶：一小段一小段的方塊
  const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = Math.max(3, Math.round(cv.getLength() / step)), q = rnd(7 + n);
  for (let i = 0; i <= n; i++) { const p = cv.getPoint(i / n), g = new THREE.BoxGeometry(r * 1.8, r * 1.8, r * 0.7); g.rotateX(q() * 3); g.rotateY(q() * 3); g.rotateZ(q() * 3); K.add(cols[i % cols.length], g, p.x, p.y, p.z); }
}
export function bow(K, x, y, z, k = 0.05, c = '#c0141f') { for (const q of [-1, 1]) { K.ball(c, k * 0.55, k * 0.36, k * 0.2, x + q * k * 0.5, y, z, 6); K.box(c, k * 0.28, k * 0.95, k * 0.1, x + q * k * 0.28, y - k * 0.95, z, 0, q * 0.25); } K.ball(c, k * 0.18, k * 0.2, k * 0.25, x, y, z + 0.004, 5); }
export function wreath(K, x, y, z, R = 0.2, { c = ['#23512c', '#3a7340', '#dfe9df'], bows = 6 } = {}) {
  const pts = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2; pts.push([x + Math.cos(a) * R, y + Math.sin(a) * R, z]); }
  K.ring(c[0], R, R * 0.16, x, y, z, { seg: 20 }); garland(K, pts, R * 0.2, c, 0.018);
  for (let i = 0; i < bows; i++) { const a = Math.PI / 2 + 0.5 + i * Math.PI * 2 / bows; bow(K, x + Math.cos(a) * R, y + Math.sin(a) * R, z + R * 0.24, R * 0.26); }
}
export const WARM = '#ffe7a6';
export function curtainLights(K, a, b, n, y1, lens, c = WARM, wire = '#d8d3c4', every = 0.11) {          // 從上面垂下來的小燈串
  K.line(wire, [[a, y1, 0.3], [(a + b) / 2, y1 - 0.05, 0.3], [b, y1, 0.3]], 0.0035);
  for (let i = 0; i < n; i++) {
    const x = a + (i + 0.5) * (b - a) / n, len = lens[i % lens.length]; K.rod(wire, [x, y1 - 0.02, 0.3], [x, y1 - len, 0.3], 0.0022);
    for (let y = y1 - 0.08; y > y1 - len; y -= every) K.dot(Array.isArray(c) ? c[Math.round(y * 50 + i) % c.length] : c, 0.0095, x + (Math.round(y * 60) % 2 ? 0.009 : -0.009), y, 0.303);
  }
}
/** 垂下來的吊飾：線＋燈＋（雪花、星星、鈴鐺…的透明塑膠燈） */
export function hangLamp(K, key, x, y, size, z = 0.3) { K.rod('#d8d3c4', [x, 2.72, z], [x, y + size * 0.45, z], 0.0022); for (let q = 2.6; q > y + size; q -= 0.16) K.dot(WARM, 0.008, x + 0.006, q, z); K.card(key, size, size, x, y, z); }
function bulb(K, x, y, z = 0.3, r = 0.055) {                                                      // 透明球燈
  K.rod('#d8d3c4', [x, 2.72, z], [x, y + r, z], 0.0022); K.cyl('#f4f2ea', r * 0.42, r * 0.42, r * 0.4, x, y + r * 0.85, z, 8); lampDefs(K); K.card('globe', r * 2.2, r * 2.2, x, y, z); K.card('globe', r * 2.2, r * 2.2, x, y, z, { ry: Math.PI / 2 });
  for (const [a, b] of [[-0.3, -0.25], [0.25, -0.35], [0, 0.1]]) K.dot(WARM, 0.01, x + a * r, y + b * r, z);
}
export const starPath = (c, x, y, R, k = 0.42) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? R * k : R; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); };
export const treePath = (c, x, top, w, h, n = 3) => { c.beginPath(); c.moveTo(x, top); for (const q of [1, -1]) { const idx = q > 0 ? [...Array(n).keys()] : [...Array(n).keys()].reverse(); for (const i of idx) { const y = top + h * (i + 1) / n, r = w / 2 * (0.5 + 0.5 * (i + 1) / n); if (q > 0) { c.lineTo(x + r, y); if (i < n - 1) c.lineTo(x + r * 0.5, y); } else { if (i < n - 1) c.lineTo(x - r * 0.5, y); c.lineTo(x - r, y); } } } c.closePath(); };
export function lampDefs(K) {
  const outline = (c, path) => { c.lineJoin = 'round'; c.strokeStyle = '#fffdf0'; c.lineWidth = 9; path(); c.stroke(); c.strokeStyle = '#e9d9a4'; c.lineWidth = 3; path(); c.stroke(); };
  K.def('flake', 128, 128, (c) => {
    c.translate(64, 64); c.lineCap = 'round';
    for (const [col, lw] of [['#fdfcf2', 9], ['#eadfb8', 3]]) { c.strokeStyle = col; c.lineWidth = lw; for (let i = 0; i < 6; i++) { c.save(); c.rotate(i * Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -56); for (const [y, d] of [[-22, 13], [-38, 14]]) { c.moveTo(-d, y - d); c.lineTo(0, y); c.lineTo(d, y - d); } c.stroke(); c.restore(); } }
    c.fillStyle = '#ffd97a'; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.beginPath(); c.arc(Math.sin(a) * 40, Math.cos(a) * 40, 4, 0, 7); c.fill(); }
  });
  K.def('starlamp', 112, 112, (c) => { outline(c, () => starPath(c, 56, 60, 48)); outline(c, () => starPath(c, 56, 60, 26)); });
  K.def('starbig', 128, 128, (c) => outline(c, () => starPath(c, 64, 68, 56)));
  K.def('belllamp', 112, 112, (c) => outline(c, () => { c.beginPath(); c.moveTo(24, 88); c.quadraticCurveTo(36, 74, 36, 52); c.quadraticCurveTo(38, 28, 56, 28); c.quadraticCurveTo(74, 28, 76, 52); c.quadraticCurveTo(76, 74, 88, 88); c.closePath(); c.moveTo(66, 96); c.arc(56, 96, 10, 0, 7); c.moveTo(54, 26); c.lineTo(34, 10); c.lineTo(32, 26); c.lineTo(78, 10); c.lineTo(80, 26); c.lineTo(56, 26); }));
  K.def('treelamp', 112, 128, (c) => outline(c, () => { treePath(c, 56, 12, 88, 96); c.rect(48, 108, 16, 12); }));
  K.def('globe', 80, 80, (c) => { c.strokeStyle = '#eef2f0'; c.lineWidth = 4; c.beginPath(); c.arc(40, 40, 36, 0, 7); c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.beginPath(); c.arc(40, 40, 26, 3.5, 4.4); c.stroke(); });
}
// 小精靈剪影（照片裡是小朋友的大頭照，這裡一律畫方塊臉）
export function elfDefs(K) {
  const skin = '#f3cba6';
  for (let i = 0; i < 4; i++) K.def(`elf${i}`, 120, 200, (c) => {
    const red = i % 2 === 1, coat = red ? '#c9242e' : '#2f7d42', body = (g) => {
      c.lineWidth = g; c.strokeStyle = '#ffffff'; c.lineJoin = 'round';
      const sh = (col, fn) => { c.fillStyle = col; c.beginPath(); fn(); c.closePath(); if (g) c.stroke(); else c.fill(); };
      sh(coat, () => { c.moveTo(42, 92); c.lineTo(78, 92); c.lineTo(88, 146); c.lineTo(32, 146); });
      sh(red ? '#c9242e' : '#d8343c', () => { c.rect(40, 146, 16, 38); c.rect(64, 146, 16, 38); }); sh('#2b2320', () => { c.rect(34, 182, 24, 10); c.rect(62, 182, 24, 10); });
      sh(coat, () => { c.moveTo(42, 94); c.lineTo(14, 122); c.lineTo(24, 132); c.lineTo(48, 112); }); sh(coat, () => { c.moveTo(78, 94); c.lineTo(106, i > 1 ? 74 : 122); c.lineTo(98, i > 1 ? 66 : 132); c.lineTo(74, 112); });
      sh(skin, () => c.rect(34, 44, 52, 48)); sh('#33241a', () => { c.rect(34, 42, 52, 12); c.rect(32, 44, 7, i > 1 ? 50 : 20); c.rect(81, 44, 7, i > 1 ? 50 : 20); });
      sh(red ? '#c9242e' : '#2f7d42', () => { c.moveTo(32, 42); c.lineTo(62, 6); c.lineTo(88, 42); }); sh('#ffffff', () => c.rect(28, 36, 64, 11)); sh('#ffffff', () => c.arc(62, 9, 7, 0, 7));
    };
    body(12); body(0);
    c.fillStyle = '#2b2320'; c.fillRect(46, 64, 7, 8); c.fillRect(67, 64, 7, 8); c.fillStyle = '#e89a90'; c.fillRect(40, 74, 8, 5); c.fillRect(72, 74, 8, 5); c.fillStyle = '#b5493f'; c.fillRect(52, 80, 16, 4);
    c.fillStyle = '#ffffff'; c.fillRect(56, 96, 8, 48); c.fillStyle = '#2b2320'; c.fillRect(34, 120, 52, 7); c.fillStyle = '#f2c33a'; c.fillRect(55, 118, 11, 11);
  });
}
export const cane = (K) => K.def('cane', 56, 112, (c) => { c.lineCap = 'round'; for (const [col, lw] of [['#ffffff', 17], ['#d6232e', 13]]) { c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(col === '#d6232e' ? [9, 17] : []); c.beginPath(); c.moveTo(40, 102); c.lineTo(40, 32); c.arc(26, 32, 14, 0, Math.PI, true); c.lineTo(12, 40); c.stroke(); } });
function lego(K, x, y, z, rows, s = 0.028) {                                                     // 積木作品：每列是顏色代號字串（空白＝沒有）
  const C = { r: '#d5262f', w: '#f4f3ee', k: '#232323', g: '#2f9b3d', y: '#f4c61f', b: '#2a63c9', o: '#ee7f25', n: '#7b4a2a', s: '#f0c9a2', l: '#8ccf3f', p: '#e978ab', v: '#7d4cb8' };
  rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ' ') K.box(C[ch], s, s, s * 1.5, x + (i - (row.length - 1) / 2) * s, y + (rows.length - 1 - j) * s, z); }));
}
const LEGO_SANTA = [' rr  ', 'rrrr ', 'wwwww', 'skskw', 'swwws', ' www ', 'rrrrr', 'rkykr', 'rrrrr', ' r r ', ' k k '], LEGO_TREE = ['  y  ', '  g  ', ' ggg ', '  g  ', 'ggggg', ' ggg ', 'ggggg', '  n  '];

/* ---------------- 1F 太陽班 ---------------- */
function yarnDefs(K) {                                                                          // 麻布框：毛線繞成的耶誕樹
  [['#e9a63a', '#c9242e'], ['#6f4aa8', '#b02a6a'], ['#4f9ad0', '#1f9aa0'], ['#d9b98a', '#2a57a8'], ['#e6cf4a', '#c4262e'], ['#8a5ac0', '#1f8a4a'], ['#c97a3a', '#a31f2a']].forEach(([fr, tr], i) => K.def(`yarn${i}`, 120, 120, (c) => {
    c.fillStyle = fr; c.fillRect(0, 0, 120, 120); c.fillStyle = '#c4a578'; c.fillRect(13, 13, 94, 94);
    c.strokeStyle = 'rgba(110,80,45,.35)'; c.lineWidth = 1; for (let q = 16; q < 106; q += 4) { c.beginPath(); c.moveTo(13, q); c.lineTo(107, q); c.moveTo(q, 13); c.lineTo(q, 107); c.stroke(); }
    const r = rnd(5 + i); c.strokeStyle = tr; c.lineWidth = 5; c.lineCap = 'round'; for (let j = 0; j < 9; j++) { const y = 34 + j * 7, w = 4 + j * 3.6; c.beginPath(); c.moveTo(60 - w, y + r() * 4); c.lineTo(60 + w, y + r() * 4 - 2); c.stroke(); }
    c.fillStyle = '#6b4526'; c.fillRect(55, 95, 10, 10); c.fillStyle = '#f5cf3c'; starPath(c, 60, 26, 9); c.fill();
    for (let j = 0; j < 9; j++) { c.fillStyle = ['#ffffff', '#f2c63a', '#e8485a', '#5ab0e0'][j % 4]; c.beginPath(); c.arc(42 + r() * 36, 50 + r() * 40, 3, 0, 7); c.fill(); }
    for (let j = 0; j < 12; j++) { c.fillStyle = ['#d9434f', '#f4e27a', '#3f9a5a'][j % 3]; const t = j / 12 * 112; c.fillRect(t, 4, 5, 5); c.fillRect(t, 111, 5, 5); }
  }));
}
function branch(K, a, b, sag = 0.03, r = 0.012) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, a[2]]; K.rod('#a77c4d', a, m, r * 1.1, r); K.rod('#9a6f43', m, b, r, r * 0.7); return (t) => t < 0.5 ? a[1] + (m[1] - a[1]) * t * 2 : m[1] + (b[1] - m[1]) * (t - 0.5) * 2; }
function sunClass(K, L, R) {
  lampDefs(K); yarnDefs(K); const y = TOP;
  /* 左格 */
  K.box('#eceae4', L.w * 0.27, 0.006, DEPTH - 0.04, L(0.135), y, 0.2);                             // 左邊鋪報紙（還沒擺東西）
  const Z = 0.2;
  for (const [p, up] of [[0.4, [0, 1]], [0.93, [3, 0]]]) { bench(K, L(p), y, Z, 0.27); K.box(WOOD, 0.1, 0.012, 0.1, L(p) - 0.03, y + 0.19, 0.12); for (const q of [-1, 1]) K.box(WOOD, 0.012, 0.1, 0.1, L(p) - 0.03 + q * 0.044, y + 0.09, 0.12); clay(K, L(p) - 0.05, y + 0.202, 0.12, up[0], 0.1); pine(K, L(p) + 0.03, y + 0.202, 0.12, 0.07); clay(K, L(p) - 0.09, y + 0.09, 0.23, up[1], 0.09); clay(K, L(p) + 0.08, y + 0.09, 0.22, 3, 0.09); }
  for (const [p, z, i] of [[0.55, 0.15, 2], [0.59, 0.3, 2], [0.8, 0.27, 1]]) { K.cyl('#c9a06a', 0.045, 0.045, 0.1, L(p), y, z, 12); K.cyl(WHITE, 0.05, 0.05, 0.01, L(p), y + 0.1, z, 12); clay(K, L(p), y + 0.11, z, i, 0.09); }
  K.box('#dcb681', 0.34, 0.19, 0.17, L(0.7), y, 0.14); K.box('#b88d57', 0.342, 0.008, 0.172, L(0.7), y + 0.15, 0.14);   // 木箱
  [0, 2, 3, 1].forEach((i, j) => clay(K, L(0.7) - 0.12 + j * 0.08, y + 0.19, 0.12 + (j % 2) * 0.05, i, 0.1)); santa(K, L(0.72), y, 0.33, 0.13);
  for (let i = 0; i < 16; i++) K.ball('#fffdf4', 0.011, 0.011, 0.011, L(0.34 + i * 0.041), y + 0.01, 0.35 + (i % 3) * 0.018, 6);   // 白色小球燈
  K.cyl('#23502a', 0.03, 0.03, 0.2, L(0.98), y, 0.3, 8);
  // 兩根樹枝吊著作品
  let by = branch(K, [L(0.27), 1.79, 0.24], [L(0.62), 1.83, 0.24]);
  [[0.3, 6, 0.11, 0], [0.37, 1, 0.12, 0], [0.45, 2, 0.12, 0.09], [0.53, 4, 0.09, 0.07], [0.59, 5, 0.13, 0]].forEach(([p, i, s, dy]) => { const ty = by((p - 0.27) / 0.35); K.rod(RED, [L(p), ty, 0.25], [L(p), ty - 0.05 - dy, 0.25], 0.004); K.card(`yarn${i}`, s, s, L(p), ty - 0.05 - dy - s / 2, 0.25, { rz: (i % 3 - 1) * 0.05 }); });
  by = branch(K, [L(0.66), 1.72, 0.24], [L(1), 1.77, 0.24], 0.04);
  for (const [c, dy] of [['#1f9a8a', 0.06], ['#ee9ab8', 0.15]]) { K.ring(c, 0.028, 0.026, L(0.69), 1.7 - dy, 0.25, { seg: 12 }); }                    // 摺紙圓扇
  [[0.79, 0, 0.1, 0.07], [0.87, 3, 0.09, 0.04], [0.94, 1, 0.13, 0]].forEach(([p, i, s, dy]) => { const ty = by((p - 0.66) / 0.34); K.rod('#2f8a4a', [L(p), ty, 0.25], [L(p), ty - 0.05 - dy, 0.25], 0.004); K.card(`yarn${i}`, s, s, L(p), ty - 0.05 - dy - s / 2, 0.25); });
  for (const [p, h] of [[0.27, 2.72], [0.62, 2.72], [0.68, 2.72], [0.98, 2.72]]) K.rod('#cdb88d', [L(p), 1.78, 0.24], [L(p), h, 0.24], 0.003);
  for (const [p, q] of [[0.06, 2.1], [0.4, 2.4], [0.62, 2.32], [0.83, 2.26]]) hangLamp(K, 'starlamp', L(p), q, 0.13);
  for (const [p, q] of [[0.02, 2.25], [0.31, 1.93], [0.52, 1.95], [0.9, 1.86]]) hangLamp(K, 'flake', L(p), q, 0.18);
  /* 右格 */
  K.cyl('#cda670', 0.19, 0.2, 0.09, R(0.13), y, 0.17, 18); for (let i = 1; i < 4; i++) K.ring('#a9814d', 0.2, 0.004, R(0.13), y + i * 0.024, 0.17, { rx: Math.PI / 2, seg: 20 });   // 草編坐墊＋拼圖雪人
  for (const [dx, dz, i] of [[-0.12, 0.13, 0], [-0.03, 0.2, 1], [0.05, 0.12, 0], [0.13, 0.17, 1]]) i ? lego(K, R(0.13) + dx, y + 0.09, dz, [' ww', 'www', ' k ', 'www', 'www'].map((s) => s), 0.016) : pine(K, R(0.13) + dx, y + 0.09, dz, 0.1, '#23703a', false);
  for (const [p, i] of [[0.06, 'n'], [0.17, 'w'], [0.27, 'n']]) { K.box(WOOD, 0.12, 0.008, 0.02, R(p), y, 0.37); lego(K, R(p), y + 0.008, 0.37, [' r ', 'www', ` ${i} `, `${i}${i}${i}`, `${i}y${i}`], 0.017); }
  // 三層樹枝排成的耶誕樹
  const cx = R(0.45); K.line('#c9b184', [[cx - 0.17, 1.95, 0.22], [cx, 2.3, 0.22], [cx + 0.17, 1.95, 0.22]], 0.004); K.rod('#c9b184', [cx, 2.3, 0.22], [cx, 2.72, 0.22], 0.004);
  K.line('#c9b184', [[cx - 0.17, 1.95, 0.22], [cx - 0.22, 1.72, 0.22], [cx - 0.29, 1.42, 0.22]], 0.004); K.line('#c9b184', [[cx + 0.17, 1.95, 0.22], [cx + 0.22, 1.72, 0.22], [cx + 0.29, 1.42, 0.22]], 0.004);
  branch(K, [cx - 0.19, 1.95, 0.22], [cx + 0.19, 1.94, 0.22], 0); branch(K, [cx - 0.26, 1.72, 0.22], [cx + 0.25, 1.71, 0.22], 0.01, 0.014); branch(K, [cx - 0.33, 1.42, 0.22], [cx + 0.33, 1.42, 0.22], 0.01, 0.016);
  K.star('#f4d02a', 0.045, cx - 0.12, 1.88, 0.23); K.card('yarn1', 0.15, 0.15, cx + 0.03, 1.85, 0.24);
  [[-0.17, 0, 1.62], [0, 3, 1.64], [0.16, 5, 1.6]].forEach(([dx, i, q]) => K.card(`yarn${i}`, 0.145, 0.145, cx + dx, q, 0.24));
  [[-0.33, 4, 1.43], [-0.29, 2, 1.25], [-0.13, 6, 1.3], [-0.03, 5, 1.24], [0.08, 0, 1.31], [0.24, 1, 1.26]].forEach(([dx, i, q], j) => K.card(`yarn${i}`, 0.15, 0.15, cx + dx, q - 0.06, 0.245 + j * 0.003, { rz: (j % 3 - 1) * 0.05 }));
  for (const [p, a] of [[0.67, 1], [0.79, 0]]) { bench(K, R(p), y, 0.17, 0.2, 0.09, 0.12); for (let j = 0; j < 3; j++) clay(K, R(p) - 0.065 + j * 0.065, y + 0.09, 0.17, a + j, 0.085); }
  K.box(WOOD, 0.16, 0.01, 0.08, R(0.73), y + 0.29, 0.07); for (const q of [-1, 1]) K.box(WOOD, 0.01, 0.2, 0.08, R(0.73) + q * 0.075, y + 0.09, 0.07);
  santa(K, R(0.71), y, 0.35, 0.1); snowman(K, R(0.75), y, 0.35, 0.1, { scarf: '#3d7fd0' }); snowman(K, R(0.82), y, 0.33, 0.1);
  // 樹枝搭的三腳架耶誕樹：彩帶、藍色亮片大星星
  const tx = R(0.9), apex = [tx, y + 0.66, 0.18];
  for (const [dx, dz] of [[-0.19, 0.12], [0.17, 0.32], [0.17, 0.08], [-0.14, 0.32]]) K.rod('#b58a58', [tx + dx, y, dz], [tx - dx * 0.12, y + 0.72, 0.18], 0.017, 0.012);
  const swag = (h, w, cols) => garland(K, [[tx - w, h, 0.26], [tx - w / 2, h - 0.05, 0.31], [tx, h - 0.065, 0.33], [tx + w / 2, h - 0.05, 0.31], [tx + w, h, 0.26]], 0.016, cols);
  swag(y + 0.46, 0.08, ['#d0202c', '#ee5a62']); swag(y + 0.35, 0.115, ['#2a57c4', '#7fa3ee']); swag(y + 0.29, 0.13, ['#dfe3e8', '#ffffff']); swag(y + 0.22, 0.155, ['#d0202c', '#ee5a62']);
  for (let i = 0; i < 9; i++) { const a = i / 8 - 0.5; K.rod('#6fb04a', [tx + a * 0.26, y + 0.19, 0.31], [tx + a * 0.26, y + 0.11 + (i % 2) * 0.03, 0.31], 0.003); K.ball(i % 2 ? '#f1f4f4' : '#f6a9c0', 0.02, 0.02, 0.008, tx + a * 0.26, y + 0.1 + (i % 2) * 0.03, 0.31, 7); }
  wreath(K, tx + 0.02, apex[1] + 0.05, 0.19, 0.07, { c: ['#2f7a35', '#d8b02c', '#54a04a'], bows: 0 }); K.star('#1fa3c4', 0.095, tx + 0.03, apex[1] - 0.03, 0.26);
  for (const [p, q] of [[0.05, 2.0], [0.28, 1.9], [0.62, 1.95], [0.77, 1.72], [0.98, 1.95]]) hangLamp(K, 'flake', R(p), q, 0.19);
  for (const [p, q] of [[0.14, 2.4], [0.58, 2.4], [0.85, 2.15]]) hangLamp(K, 'starlamp', R(p), q, 0.12);
}

/* ---------------- 1F 星星班 ---------------- */
function blackTreeDefs(K) {                                                                    // 黑紙上用手指點出來的耶誕樹
  for (let i = 0; i < 4; i++) K.def(`black${i}`, 120, 160, (c) => {
    const r = rnd(31 + i * 17); c.fillStyle = '#17181b'; c.fillRect(0, 0, 120, 160); c.fillStyle = '#8a4a26'; c.fillRect(48, 128, 24, 20);
    for (let j = 0; j < 260; j++) { const t = Math.sqrt(r()), y = 24 + t * 108, w = 5 + t * 40; c.fillStyle = ['#1f6e2c', '#2f9a3a', '#6cbf3a', '#174f22', '#a8d44a'][Math.floor(r() * 5)]; c.beginPath(); c.arc(60 + (r() - 0.5) * 2 * w, y, 2.5 + r() * 3, 0, 7); c.fill(); }
    for (let j = 0; j < 22; j++) { const t = Math.sqrt(r()), w = 4 + t * 34; c.fillStyle = ['#e8404a', '#f4d23a', '#4a9ae0', '#f090b8', '#ffffff'][j % 5]; c.beginPath(); c.arc(60 + (r() - 0.5) * 2 * w, 30 + t * 96, 2.6, 0, 7); c.fill(); }
    c.fillStyle = '#ffffff'; for (let j = 0; j < 26; j++) { c.beginPath(); c.arc(r() * 120, r() * 100, 1.3, 0, 7); c.fill(); } c.fillStyle = '#f6b8d0'; starPath(c, 60, 20, 8); c.fill();
  });
}
function clothesline(K, a, b, y, n, key, kinds, w, h, z = 0.12, sag = 0.07) {
  const at = (t) => y - sag * 4 * t * (1 - t), pts = []; for (let i = 0; i <= 10; i++) pts.push([a + (b - a) * i / 10, at(i / 10), z]); K.line('#8a8378', pts, 0.003);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = a + (b - a) * t; K.card(`${key}${i % kinds}`, w, h, x, at(t) - h / 2 + 0.01, z + 0.008 + (i % 2) * 0.004, { rz: (0.5 - t) * -0.16 }); for (const q of [-1, 1]) K.box([RED, '#f0c63a', '#3a7ad0', '#3aa060'][(i + (q > 0)) % 4], 0.008, 0.03, 0.012, x + q * w * 0.36, at(t) - 0.012, z + 0.018); }
}
function paperChain(K, pts, cols, r = 0.02) { const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = Math.round(cv.getLength() / (r * 1.45)); for (let i = 0; i <= n; i++) { const p = cv.getPoint(i / n), t = cv.getTangent(i / n), g = new THREE.TorusGeometry(r, r * 0.24, 4, 8); if (i % 2) g.rotateX(Math.PI / 2); g.scale(1, i % 2 ? 1.5 : 0.75, 1); g.rotateZ(Math.atan2(t.y, t.x)); K.add(cols[Math.floor(i / 2) % cols.length], g, p.x, p.y, p.z); } }
function reindeerCraft(K, x, y, z, i, hang) {                                                   // 毛球麋鹿：深咖啡頭、桃紅金蔥圍脖、花身體、彈簧腳
  const bodies = ['#e24f8e', '#f4f1ea', '#2f55b0', '#8a4ab4', '#2f8a4a', '#d8343c'], legs = [['#2a9ab0', '#ee7f3a'], ['#7a5ac8', '#e24f8e'], ['#3aa05a', '#f0c63a'], ['#26241f', '#f4f1ea']][i % 4];
  if (hang) K.rod('#e24f8e', [x, y + 0.1, z], [x, y + 0.17, z], 0.002);
  K.ball(i % 5 === 3 ? '#ee7fa4' : '#40302a', 0.033, 0.036, 0.032, x, y + 0.072, z, 8); K.ball(['#d8262e', '#f4a0b4', '#1c1a18'][i % 3], 0.011, 0.011, 0.011, x, y + 0.065, z + 0.032, 6);
  for (const q of [-1, 1]) { K.ball('#ffffff', 0.011, 0.012, 0.005, x + q * 0.013, y + 0.084, z + 0.028, 6); K.ball(EYE, 0.005, 0.006, 0.004, x + q * 0.013, y + 0.083, z + 0.033, 5); K.rod('#5a3d28', [x + q * 0.012, y + 0.1, z], [x + q * 0.04, y + 0.135, z], 0.003); }
  garland(K, Array.from({ length: 9 }, (_, j) => { const a = j / 8 * Math.PI * 2; return [x + Math.cos(a) * 0.028, y + 0.038, z + Math.sin(a) * 0.026]; }), 0.012, ['#c81e70', '#e85aa0', '#e6b93c'], 0.017);
  K.ball(bodies[i % 6], 0.028, 0.032, 0.026, x, y + 0.005, z, 8); for (let j = 0; j < 3; j++) K.ball(bodies[(i + 2) % 6], 0.007, 0.007, 0.004, x + (j - 1) * 0.013, y + 0.005 + (j % 2) * 0.012, z + 0.025, 5);
  for (const q of [-1, 1]) for (let j = 0; j < 5; j++) K.box(legs[j % 2], 0.014, 0.006, 0.014, x + q * (hang ? 0.012 : 0.016 + j * 0.005), y - 0.03 - j * (hang ? 0.012 : 0.004), z + (hang ? 0 : 0.012 + j * 0.013), j * 0.6);
}
function starClass(K, L, R, F) {
  blackTreeDefs(K); const y = TOP;
  /* 左格：12 張黑底耶誕樹、毛球麋鹿 */
  curtainLights(K, L.a, L.b, 13, 2.72, [0.35, 0.62, 0.5, 0.28, 0.5, 0.8, 0.4], '#fff3cf', '#e6dfc4', 0.07);
  clothesline(K, L.a, L.b, 1.92, 12, 'black', 4, 0.132, 0.18);
  K.box('#c9b592', L.w * 0.2, 0.006, DEPTH - 0.04, L(0.1), y, 0.2);
  K.mound('#e6d3bd', 0.62, 0.15, 0.09, L(0.62), y, 0.2, 1.08); K.mound('#eadccb', 0.2, 0.1, 0.13, L(0.8), y, 0.14, 1.2); K.mound('#eadccb', 0.2, 0.1, 0.12, L(0.42), y, 0.13, 1.2);
  for (let i = 0; i < 9; i++) reindeerCraft(K, L([0.3, 0.36, 0.43, 0.49, 0.56, 0.63, 0.74, 0.83, 0.88][i]), 1.44 - (i % 2) * 0.025, 0.16, i, true);
  for (let i = 0; i < 9; i++) reindeerCraft(K, L([0.32, 0.38, 0.45, 0.52, 0.58, 0.68, 0.78, 0.86, 0.95][i]), y + 0.13 - (i % 2) * 0.03, 0.27 + (i % 3) * 0.03, i + 3, false);
  /* 右格：8 張黑底耶誕樹、紙環彩帶、木頭積木 */
  curtainLights(K, R.a, R.b, 12, 2.72, [0.6, 0.35, 0.28, 0.5, 0.72, 0.4], '#fff3cf', '#e6dfc4', 0.07);
  clothesline(K, R(0.18), R(0.98), 1.92, 8, 'black', 4, 0.14, 0.19);
  const C1 = ['#2f6fc4', '#f2f0ea', '#6ab4e4'], C2 = ['#6a3a9a', '#f0b83a', '#f2f0ea'], C3 = ['#ee7f3a', '#e24f8e', '#f4d84a'];
  const swags = (a, b, n, h, d, z, cs) => { for (let i = 0; i < n; i++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n; paperChain(K, [[p, h, z], [p + (q - p) * 0.25, h - d * 0.75, z], [(p + q) / 2, h - d, z], [p + (q - p) * 0.75, h - d * 0.75, z], [q, h, z]], cs[i % cs.length]); } };
  swags(R(0.12), R(0.97), 6, 1.66, 0.13, 0.12, [C2, C1, C1, C2, C3, C3]);
  ['#d8432f', '#3f8f63', '#f2dcd0', '#e8c65a', '#bfe0d0'].forEach((c, i) => K.def(`tag${i}`, 96, 96, (g) => { g.fillStyle = c; g.beginPath(); g.arc(48, 48, 46, 0, 7); g.fill(); g.lineWidth = 4; g.lineCap = 'round'; const r = rnd(9 + i * 5); for (let j = 0; j < 7; j++) { g.strokeStyle = ['#ffffff', '#c93a3a', '#2f62a8', '#2a2a2a'][(j + i) % 4]; g.beginPath(); g.moveTo(22 + r() * 52, 24 + r() * 48); g.lineTo(22 + r() * 52, 24 + r() * 48); g.stroke(); } }));
  [0.25, 0.44, 0.62, 0.79, 0.95].forEach((p, i) => K.card(`tag${i}`, 0.115, 0.115, R(p), 1.6, 0.13));
  const B = '#dcb07c', B2 = '#c99a63', arch = (x, h, z, c) => { K.ring(B, 0.042, 0.014, x, h, z, { arc: Math.PI, seg: 10 }); K.ring(c, 0.02, 0.018, x, h, z, { arc: Math.PI, seg: 8 }); };
  const bl = (w, h, x, yy, z, c = B, d = 0.08) => K.box(c, w, h, d, x, yy, z);
  let x = R(0.27);                                                                              // 左邊那座：兩層圓窗
  bl(0.32, 0.075, x, y, 0.24); bl(0.3, 0.02, x, y + 0.13, 0.14, B2); for (const q of [-1, 0, 1]) K.ring([GREEN, '#e8b62c', '#d8343c'][q + 1], 0.027, 0.011, x + q * 0.09, y + 0.1, 0.13, { seg: 12 }); bl(0.3, 0.03, x, y + 0.15, 0.13); arch(x - 0.06, y + 0.18, 0.13, '#3f9a5a'); arch(x + 0.06, y + 0.18, 0.13, '#3a72c4');
  for (let i = 0; i < 4; i++) clay(K, x - 0.12 + i * 0.08, y + 0.075, 0.24, i, 0.07);
  x = R(0.52); bl(0.46, 0.025, x, y + 0.075, 0.15, B, 0.1); for (const q of [-1, 0, 1]) bl(0.03, 0.075, x + q * 0.2, y, 0.15); for (let i = 0; i < 6; i++) clay(K, x - 0.19 + i * 0.075, y + 0.1, 0.15, i + 1, 0.07); for (let i = 0; i < 5; i++) clay(K, x - 0.15 + i * 0.07, y, 0.29, i * 3, 0.075); K.stand('black1', 0.12, 0.16, x - 0.03, y + 0.1, 0.07);
  x = R(0.71); bl(0.21, 0.03, x, y, 0.16); for (const q of [-1, 1]) { bl(0.03, 0.1, x + q * 0.09, y + 0.03, 0.16); bl(0.03, 0.07, x + q * 0.09, y + 0.155, 0.16); arch(x + q * 0.05, y + 0.25, 0.16, q > 0 ? '#e8b62c' : '#d8343c'); } bl(0.21, 0.025, x, y + 0.13, 0.16); bl(0.21, 0.025, x, y + 0.225, 0.16); arch(x, y + 0.04, 0.16, '#3a72c4'); clay(K, x - 0.03, y + 0.155, 0.16, 1, 0.06); clay(K, x + 0.04, y + 0.155, 0.16, 2, 0.06); arch(x - 0.05, y + 0.005, 0.3, '#d8343c'); arch(x + 0.07, y + 0.005, 0.3, '#2f8a4a');
  x = R(0.83); for (let i = 0; i < 4; i++) bl(0.016, 0.14, x - 0.066 + i * 0.044, y, 0.2, B2); bl(0.16, 0.02, x, y + 0.14, 0.2); [RED, '#e8b62c', '#2f8a4a'].forEach((c, i) => bl(0.026, 0.13, x - 0.044 + i * 0.044, y, 0.19, c, 0.02)); arch(x, y + 0.16, 0.2, '#e8b62c');
  x = R(0.945); for (const q of [-1, 1]) bl(0.035, 0.22, x + q * 0.065, y, 0.16); bl(0.18, 0.03, x, y + 0.1, 0.16); bl(0.18, 0.03, x, y + 0.22, 0.16); arch(x - 0.04, y + 0.25, 0.16, '#d8343c'); arch(x + 0.045, y + 0.25, 0.16, '#3f9a5a');
  lego(K, R(0.9), y, 0.33, ['  rr  ', ' rrrr ', 'wwwwww', 'yykyky', 'yyyyyy', 'yykkyy', ' yyyy ', ' b  b '], 0.02);
  // 檯面下的紙環彩帶
  for (const [a, b, c] of [[0.12, 0.33, C2], [0.33, 0.55, ['#3fae52', '#f2f0ea', '#c4dc3a']], [0.55, 0.78, ['#c4dc3a', '#f2f0ea', '#7cc24a']], [0.78, 0.99, C3]]) paperChain(K, [[R(a), 0.9, 0.44], [R(a + (b - a) * 0.25), 0.79, 0.445], [R((a + b) / 2), 0.75, 0.445], [R(a + (b - a) * 0.75), 0.79, 0.445], [R(b), 0.9, 0.44]], c, 0.022);
  tinselTree(K, F.ends[0] + 0.37, 0.55, 0.03);
}
function tinselTree(K, x, y, z) {                                                                // 金蔥條繞成的平面耶誕樹
  for (let i = 0; i < 9; i++) { const w = 0.06 + i * 0.029, h = y + 1.02 - i * 0.115; garland(K, [[x - w, h - 0.02, z], [x, h + 0.015, z + 0.03], [x + w, h - 0.02, z]], 0.034, i > 6 ? ['#1f7a2f', '#2f9a3c'] : ['#4fae3a', '#8fd05a', '#d8efc4'], 0.024); }
  K.star(GOLD, 0.06, x, y + 1.15, z + 0.02); [[-0.1, 0.72], [0.09, 0.56], [-0.16, 0.36], [0.16, 0.2], [-0.02, 0.12]].forEach(([dx, dy], i) => K.ball(['#7a2a9a', '#d8262e', '#a02a8a'][i % 3], 0.022, 0.022, 0.022, x + dx, y + dy, z + 0.055, 8)); bow(K, x + 0.14, y + 0.76, z + 0.05, 0.05); bow(K, x - 0.2, y + 0.3, z + 0.05, 0.05);
}

/* ---------------- 1F 彩虹班 ---------------- */
function rainbowClass(K, L, R, F) {
  lampDefs(K); elfDefs(K); cane(K); const y = TOP;
  for (let i = 0; i < 5; i++) K.def(`blue${i}`, 96, 128, (c) => {                                // 藍底耶誕樹水彩（白框）
    const r = rnd(71 + i * 13); c.fillStyle = '#f3f1ec'; c.fillRect(0, 0, 96, 128); c.fillStyle = '#1f6fc0'; c.fillRect(7, 7, 82, 114); for (let j = 0; j < 40; j++) { c.fillStyle = j % 2 ? 'rgba(80,170,230,.35)' : 'rgba(10,60,140,.3)'; c.fillRect(7 + r() * 66, 7 + r() * 108, 16, 6); }
    c.fillStyle = '#6b4424'; c.fillRect(42, 98, 12, 14); if (i % 2) { c.fillStyle = ['#2f7a3a', '#1f5a3a'][i % 2]; treePath(c, 48, 28, 54, 70); c.fill(); }
    c.strokeStyle = ['#0f2f6a', '#c93a3a', '#0f2f6a', '#e8a23a', '#173f7a'][i]; c.lineWidth = 3; for (let j = 0; j < 5; j++) { const q = 38 + j * 13, w = 7 + j * 5; c.beginPath(); for (let k = 0; k <= 6; k++) c.lineTo(48 - w + w * 2 * k / 6, q + (k % 2 ? 5 : 0)); c.stroke(); }
    for (let j = 0; j < 12; j++) { c.fillStyle = ['#f2d23a', '#e8505a', '#ffffff', '#6ad0a0'][j % 4]; c.beginPath(); c.arc(30 + r() * 38, 44 + r() * 50, 2.6, 0, 7); c.fill(); } c.fillStyle = '#e8ea3a'; starPath(c, 48, 22, 10); c.fill();
  });
  K.def('hearts', 80, 72, (c) => { c.fillStyle = '#e88a9a'; c.fillRect(0, 0, 80, 72); c.fillStyle = '#fff'; c.fillRect(6, 6, 68, 60); c.fillStyle = '#e88a9a'; c.beginPath(); c.moveTo(40, 58); c.bezierCurveTo(6, 34, 20, 12, 40, 26); c.bezierCurveTo(60, 12, 74, 34, 40, 58); c.fill(); });
  const pic = (q, p, h, i) => K.card(`blue${i % 5}`, 0.105, 0.14, q(p), h, 0.02, { rz: (i % 3 - 1) * 0.03 });
  /* 左格：金色布、黏土披薩、紅色小精靈 */
  const G = '#c79a34'; [[0.32, 1.44], [0.4, 1.36], [0.48, 1.44], [0.62, 1.41], [0.71, 1.47], [0.8, 1.41]].forEach(([p, h], i) => pic(L, p, h, i));
  K.mound(G, 0.68, 0.17, 0.03, L(0.62), y, 0.21, 1.08); K.mound('#d4a93f', 0.17, 0.11, 0.15, L(0.36), y, 0.17, 1.3); K.mound('#d4a93f', 0.13, 0.09, 0.12, L(0.63), y, 0.13, 1.25); K.mound('#cfa23a', 0.125, 0.115, 0.27, L(0.91), y, 0.17, 1.12);
  const pizza = (x, h, z, r, c = '#7a4a24') => { K.cyl(c, r, r, 0.012, x, h, z, 16); K.cyl('#e8b04a', r * 0.88, r * 0.88, 0.006, x, h + 0.012, z, 16); const q = rnd(3 + Math.round(x * 90)); for (let i = 0; i < 14; i++) { const a = q() * 6.3, d = q() * r * 0.75; K.box(['#d8343c', '#3f8f3a', '#f4e6a0', '#5a3420', '#ee9ab0', '#f2c22a'][i % 6], r * 0.2, 0.008, r * 0.15, x + Math.cos(a) * d, h + 0.018, z + Math.sin(a) * d, a); } };
  pizza(L(0.63), y + 0.12, 0.13, 0.105); pizza(L(0.75), y + 0.04, 0.27, 0.12); [['#e88ac0', 0.58, 0.36], ['#c4242e', 0.65, 0.37], ['#efeee8', 0.68, 0.27], ['#7fc24a', 0.86, 0.36], ['#a86ac8', 0.83, 0.2]].forEach(([c, p, z]) => pizza(L(p), y + 0.035, z, 0.05, c));
  K.stand('elf2', 0.11, 0.18, L(0.38), y + 0.15, 0.16); deer(K, L(0.33), y + 0.15, 0.18, 0.08, '#f2f0ea'); pine(K, L(0.43), y + 0.15, 0.17, 0.09); K.stand('elf1', 0.13, 0.21, L(0.27), y, 0.32, { ry: 0.15 }); K.stand('elf3', 0.11, 0.18, L(0.49), y + 0.02, 0.35); K.stand('elf0', 0.1, 0.17, L(0.53), y + 0.02, 0.33);
  K.stand('elf1', 0.09, 0.15, L(0.7), y + 0.04, 0.12); K.stand('elf2', 0.09, 0.15, L(0.8), y + 0.04, 0.12); K.stand('elf0', 0.1, 0.17, L(0.87), y + 0.02, 0.37); K.card('hearts', 0.09, 0.08, L(0.37), y + 0.06, 0.345, { rx: -0.2 }); santa(K, L(0.56), y + 0.02, 0.2, 0.13);
  santa(K, L(0.93), y + 0.27, 0.12, 0.24); snowman(K, L(0.87), y + 0.27, 0.13, 0.19, { scarf: '#8a6a3a', hat: '#5a4a34' }); K.stand('elf1', 0.09, 0.15, L(0.9), y + 0.27, 0.24); K.stand('elf3', 0.09, 0.15, L(0.95), y + 0.27, 0.24);
  K.ring('#f2f0ea', 0.035, 0.016, L(0.87), y + 0.16, 0.305, { seg: 12 }); K.star('#ee6a2a', 0.05, L(0.94), y + 0.13, 0.31); K.ring('#ee6a2a', 0.045, 0.014, L(0.94), y + 0.13, 0.305, { seg: 14 }); for (const p of [0.45, 0.5, 0.88]) cone(K, L(p), y + 0.03, 0.38, 0.018);
  [[0.02, 1.75], [0.04, 2.1], [0.2, 1.82], [0.34, 2.05], [0.47, 1.72], [0.6, 1.93], [0.7, 1.68], [0.8, 2.0], [0.94, 1.75]].forEach(([p, h]) => bulb(K, L(p), h));
  // 中間柱子上的兩個小花圈
  K.ring('#1d1c1c', 0.075, 0.022, 0, 1.72, DEPTH + 0.02, { seg: 18 }); ['#ee6aa0', '#f2c82a', '#d8262e', '#f29a3a', '#f4f1ea', '#f2c82a'].forEach((c, i) => K.ball(c, 0.021, 0.021, 0.016, Math.cos(i * 1.05) * 0.075, 1.72 + Math.sin(i * 1.05) * 0.075, DEPTH + 0.04, 7));
  wreath(K, 0, 1.47, DEPTH + 0.02, 0.06, { bows: 1 });
  /* 右格：藍布接白紗、積木、綠色和紅色小精靈 */
  [[0.09, 1.48], [0.2, 1.42], [0.31, 1.48], [0.38, 1.4], [0.46, 1.48], [0.56, 1.42], [0.65, 1.49], [0.73, 1.42], [0.82, 1.48], [0.88, 1.4], [0.96, 1.48]].forEach(([p, h], i) => pic(R, p, h, i + 1));
  const S = '#3aa3cf'; K.mound('#49b1da', 0.42, 0.17, 0.03, R(0.24), y, 0.21, 1.06); K.mound(S, 0.15, 0.11, 0.14, R(0.1), y, 0.14, 1.25); K.mound(S, 0.13, 0.1, 0.11, R(0.34), y, 0.17, 1.25);
  K.mound('#eeece8', 0.44, 0.17, 0.03, R(0.75), y, 0.21, 1.06); K.mound('#e6e4e2', 0.14, 0.1, 0.18, R(0.56), y, 0.16, 1.22); K.mound('#e6e4e2', 0.12, 0.09, 0.16, R(0.76), y, 0.15, 1.22); K.mound('#d4e2ee', 0.12, 0.09, 0.16, R(0.92), y, 0.15, 1.22);
  const q0 = rnd(11); for (let i = 0; i < 40; i++) K.ball('#ffffff', 0.004, 0.003, 0.004, R(0.02 + q0() * 0.43), y + 0.035, 0.08 + q0() * 0.3, 4);
  lego(K, R(0.05), y + 0.12, 0.17, LEGO_SANTA, 0.021); K.stand('elf1', 0.1, 0.17, R(0.14), y + 0.14, 0.17); K.stand('elf2', 0.12, 0.2, R(0.18), y + 0.02, 0.34); K.stand('elf3', 0.12, 0.2, R(0.26), y + 0.02, 0.33); lego(K, R(0.3), y + 0.11, 0.15, ['kkkk', 'klkl', 'kkkk', ' kk '], 0.021); K.stand('elf3', 0.1, 0.17, R(0.35), y + 0.11, 0.14); snowman(K, R(0.39), y + 0.11, 0.18, 0.11); K.stand('elf0', 0.11, 0.18, R(0.46), y + 0.02, 0.33);
  lego(K, R(0.28), y + 0.03, 0.38, ['ppppp', ' p p '], 0.018); lego(K, R(0.35), y + 0.03, 0.38, ['roylbv'], 0.02); lego(K, R(0.44), y + 0.03, 0.12, LEGO_TREE, 0.027);
  K.stand('elf2', 0.11, 0.18, R(0.57), y + 0.18, 0.12); lego(K, R(0.51), y + 0.18, 0.18, LEGO_TREE.slice(3), 0.015); for (let i = 0; i < 4; i++) snowman(K, R(0.535 + i * 0.023), y + 0.18, 0.23, 0.05, { hat: i % 2 ? DARK : RED }); lego(K, R(0.74), y + 0.16, 0.14, [' y w y ', 'wwryrww', ' wwnww '], 0.021);
  lego(K, R(0.9), y + 0.16, 0.13, ['rrr', 'www', 'wkw', 'www', 'nnn'], 0.021); lego(K, R(0.96), y + 0.16, 0.14, LEGO_TREE, 0.015); lego(K, R(0.66), y + 0.03, 0.11, LEGO_TREE.map((s) => s.replace('y', 'r')), 0.025); lego(K, R(0.6), y + 0.03, 0.37, ['  y  ', '  g  ', ' ggg ', ' ggg ', 'ggggg', '  n  '], 0.018); lego(K, R(0.82), y + 0.03, 0.3, [' yy ', 'yooy', ' yy ', ' gg ', ' gg '], 0.018);
  K.stand('elf2', 0.12, 0.2, R(0.68), y + 0.03, 0.33); K.stand('elf0', 0.11, 0.18, R(0.76), y + 0.03, 0.34); K.stand('elf3', 0.11, 0.18, R(0.8), y + 0.03, 0.36); lego(K, R(0.56), y + 0.03, 0.36, ['wwww', ' rrr', ' rrr', 'rrrr'], 0.018); [[0.51, 0.33], [0.72, 0.38], [0.87, 0.29], [0.92, 0.29]].forEach(([p, z]) => K.stand('cane', 0.045, 0.09, R(p), y + 0.04, z)); 'roylbv'.split('').forEach((c, i) => lego(K, R(0.985), y + 0.125 - i * 0.02, 0.27, [c + c + c], 0.02)); for (const p of [0.4, 0.64, 0.85]) cone(K, R(p), y + 0.03, 0.38, 0.018);
  [[0.03, 1.32, 0.17], [0.2, 1.68, 0.17], [0.45, 1.62, 0.15], [0.7, 1.7, 0.17], [0.94, 1.62, 0.16]].forEach(([p, h, s]) => hangLamp(K, 'starbig', R(p), h, s)); [[0.12, 2.25], [0.36, 2.1], [0.58, 2.3], [0.82, 2.05]].forEach(([p, h]) => hangLamp(K, 'starlamp', R(p), h, 0.11));
  /* 門旁邊：花圈、貼滿小卡片的耶誕樹掛布 */
  K.def('wishtree', 200, 300, (c) => { c.fillStyle = '#f6f5f2'; c.fillRect(0, 0, 200, 300); c.fillStyle = '#1f5a2c'; treePath(c, 100, 14, 180, 260, 6); c.fill(); const r = rnd(5); for (let i = 0; i < 420; i++) { const t = Math.sqrt(r()), w = 6 + t * 74; c.strokeStyle = ['#2f7a3a', '#3f9448', '#17451f'][i % 3]; c.lineWidth = 3; const x = 100 + (r() - 0.5) * 2 * w, y0 = 24 + t * 240; c.beginPath(); c.moveTo(x, y0); c.lineTo(x + (x > 100 ? 9 : -9), y0 + 7); c.stroke(); } for (let i = 0; i < 17; i++) { const row = [1, 2, 3, 5, 6]; let k = i, j = 0; while (k >= row[j]) { k -= row[j]; j++; } const x = 100 + (k - (row[j] - 1) / 2) * 27, y0 = 56 + j * 46; c.save(); c.translate(x, y0); c.rotate((i % 3 - 1) * 0.12); c.fillStyle = '#fbf4e2'; c.fillRect(-10, -18, 20, 36); c.fillStyle = 'rgba(80,80,80,.5)'; for (let q = 0; q < 5; q++) c.fillRect(-7, -12 + q * 6, 14, 1.5); c.fillStyle = ['#e8505a', '#f2c23a', '#4a9ad0'][i % 3]; c.fillRect(-4, -16, 8, 5); c.restore(); } c.fillStyle = '#c4823a'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(26 + r() * 148, 170 + r() * 100, 6, 0, 7); c.fill(); } });
  K.card('wishtree', 0.6, 0.9, F.ends[0] + 0.39, 0.85, 0.02); wreath(K, F.ends[0] + 0.39, 1.68, 0.05, 0.2); wreath(K, F.ends[1] - 0.39, 1.5, 0.05, 0.2);
}

/* ---------------- 1F 月亮班 ---------------- */
function foilTree(K, x, y, z, k, i) {                                                              // 玻璃紙耶誕樹＋小天使剪影、白色底座
  const cols = ['#2f8f9a', '#e0b030', '#3a62c4', '#d8485a', '#3f9a5a', '#e88a3a', '#7a5ac0']; K.cyl(WHITE, k * 0.24, k * 0.27, k * 0.1, x, y, z, 12);
  for (let j = 0; j < 4; j++) { const r = k * (0.27 - j * 0.055), h = y + k * (0.1 + j * 0.19); for (let q = 0; q < 6; q++) { const g = new THREE.CylinderGeometry(k * 0.012, r, k * 0.3, 1, 1, true, q * Math.PI / 3, Math.PI / 3); g.computeVertexNormals(); K.add(cols[(q * 3 + j * 2 + i) % 7], g, x, h + k * 0.15, z); } }
  K.star('#f5c93a', k * 0.1, x, y + k * 1.0, z); K.stand(`angel${i % 3}`, k * 0.34, k * 0.48, x + k * 0.05, y + k * 0.03, z + k * 0.29);
}
function moonClass(K, L, R, F) {
  lampDefs(K); cane(K); const y = TOP;
  ['#f0a0c0', '#7ab4e4', '#c4a0e0'].forEach((c0, i) => K.def(`angel${i}`, 80, 112, (c) => { const sh = (w) => { c.lineWidth = w; c.strokeStyle = '#fff'; const p = (col, f) => { c.fillStyle = col; c.beginPath(); f(); c.closePath(); w ? c.stroke() : c.fill(); }; p('#f4f2f8', () => { c.ellipse(16, 62, 13, 22, 0.4, 0, 7); }); p('#f4f2f8', () => { c.ellipse(64, 62, 13, 22, -0.4, 0, 7); }); p(c0, () => { c.moveTo(40, 40); c.lineTo(64, 104); c.lineTo(16, 104); }); p('#3a281c', () => c.rect(24, 12, 32, 34)); p('#f3cba6', () => c.rect(28, 20, 24, 24)); }; sh(8); sh(0); c.fillStyle = '#2b2320'; c.fillRect(33, 30, 4, 4); c.fillRect(43, 30, 4, 4); c.fillStyle = '#c4584e'; c.fillRect(36, 38, 8, 2); }));
  const dots = (x, rx, h, z, c, n, s) => { const r = rnd(s); for (let i = 0; i < n; i++) K.ball(c, 0.005, 0.005, 0.003, x + (r() - 0.5) * rx * 1.8, y + 0.02 + r() * h * 0.8, z, 4); };
  const stool = (x, z, h = 0.1) => { K.cyl('#d9b98c', 0.1, 0.1, 0.022, x, y + h, z, 16); for (const [a, b] of [[-0.05, -0.03], [0.05, -0.03], [0.05, 0.04], [-0.05, 0.04]]) K.cyl('#c9a473', 0.014, 0.014, h, x + a, y, z + b, 7); };
  /* 左格：綠紗、黃紗小山 */
  K.box('#0f7a70', L.w * 0.72, 0.012, DEPTH - 0.05, L(0.6), y, 0.2); K.box('#c9b592', L.w * 0.2, 0.006, DEPTH - 0.04, L(0.1), y, 0.2); K.mound('#1f8a45', 0.16, 0.12, 0.17, L(0.34), y, 0.16, 1.4); K.mound('#1f8a45', 0.26, 0.13, 0.09, L(0.58), y, 0.18, 1.25); K.mound('#e3ab22', 0.2, 0.13, 0.17, L(0.86), y, 0.18, 1.25);
  dots(L(0.34), 0.15, 0.16, 0.325, '#eafff0', 14, 3); dots(L(0.58), 0.26, 0.09, 0.345, '#eafff0', 18, 5); dots(L(0.86), 0.2, 0.16, 0.345, '#fff6c0', 16, 9);
  foilTree(K, L(0.24), y, 0.2, 0.2, 0); foilTree(K, L(0.4), y + 0.17, 0.15, 0.19, 1); gift(K, L(0.33), y + 0.17, 0.17, 0.055); K.star('#f2c83a', 0.03, L(0.36), y + 0.27, 0.15); foilTree(K, L(0.48), y, 0.35, 0.2, 2); foilTree(K, L(0.57), y + 0.08, 0.13, 0.2, 3); lego(K, L(0.64), y + 0.08, 0.14, LEGO_SANTA, 0.018); stool(L(0.73), 0.16, 0.11); foilTree(K, L(0.72), y + 0.132, 0.15, 0.19, 4); lego(K, L(0.77), y + 0.132, 0.17, ['rrr', 'rgr'], 0.018); foilTree(K, L(0.79), y, 0.36, 0.21, 5); gift(K, L(0.755), y, 0.38, 0.05); lego(K, L(0.83), y + 0.17, 0.15, ['  y  ', ' ggg ', '  g  ', ' ggg ', 'ggggg', '  g  '], 0.018); foilTree(K, L(0.91), y + 0.17, 0.16, 0.2, 6); foilTree(K, L(0.985), y, 0.34, 0.2, 1);
  K.stand('cane', 0.06, 0.11, L(0.29), y + 0.05, 0.36); K.stand('cane', 0.06, 0.11, L(0.42), y + 0.05, 0.36); snowman(K, L(0.355), y + 0.01, 0.36, 0.1); K.stand('cane', 0.05, 0.1, L(0.865), y + 0.04, 0.38); for (let i = 0; i < 9; i++) K.box([RED, GOLD, '#2a63c9', '#7cc24a', WHITE][i % 5], 0.02, 0.018, 0.012, L(0.53 + i * 0.021), y + 0.03 + (i % 3) * 0.015, 0.375);
  [['starlamp', 0.15, 2.4, 0.14], ['belllamp', 0.31, 2.0, 0.2], ['belllamp', 0.6, 1.72, 0.18], ['starlamp', 0.74, 2.25, 0.13], ['treelamp', 0.86, 1.95, 0.17], ['treelamp', 0.98, 1.68, 0.15]].forEach(([k, p, h, s]) => hangLamp(K, k, L(p), h, s));
  [1.66, 1.53, 1.4].forEach((h, i) => { for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3; K.ball([RED, '#f29a3a', '#7cc24a', '#e978ab', '#f4d23a', '#2f9b3d'][(j + i) % 6], 0.016, 0.016, 0.01, (i - 1) * 0.035 + Math.cos(a) * 0.027, h + Math.sin(a) * 0.027, DEPTH + 0.01, 6); } K.ball('#f4f1ea', 0.014, 0.014, 0.012, (i - 1) * 0.035, h, DEPTH + 0.013, 6); });
  /* 右格：紅布簾、白蕾絲圓桌上的積木遊樂場、粉紅布 */
  K.def('drape', 400, 150, (c) => { c.fillStyle = '#c0151f'; c.beginPath(); c.moveTo(0, 0); c.lineTo(400, 0); c.lineTo(400, 96); c.quadraticCurveTo(396, 140, 330, 118); c.quadraticCurveTo(268, 92, 252, 22); c.quadraticCurveTo(226, 90, 150, 132); c.quadraticCurveTo(60, 160, 20, 110); c.lineTo(0, 60); c.fill(); c.strokeStyle = 'rgba(80,0,10,.35)'; c.lineWidth = 4; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(6 + i * 14, 8 + i * 6); c.quadraticCurveTo(90, 110 - i * 14, 246 - i * 6, 14 + i * 3); c.stroke(); c.beginPath(); c.moveTo(258 + i * 4, 20); c.quadraticCurveTo(300, 96 - i * 8, 392, 90 - i * 14); c.stroke(); } c.fillStyle = '#f2c93a'; for (const [x, q] of [[60, 34], [120, 62], [90, 98], [190, 40], [286, 34], [340, 70], [372, 40], [330, 100]]) { starPath(c, x, q, 9); c.fill(); } });
  K.card('drape', R.w * 0.68, 0.4, R(0.35), 1.5, 0.05); K.box('#e8b0b0', R.w * 0.78, 0.014, DEPTH - 0.04, R(0.4), y, 0.2); K.box('#e3ab22', R.w * 0.22, 0.02, DEPTH - 0.06, R(0.89), y, 0.19);
  K.mound('#f1e9da', 0.24, 0.135, 0.22, R(0.32), y, 0.18, 1.3); dots(R(0.32), 0.24, 0.2, 0.33, '#d9c9a8', 26, 4);
  const T = y + 0.22; lego(K, R(0.32), T + 0.06, 0.12, LEGO_SANTA, 0.019); lego(K, R(0.23), T, 0.16, ['gygyg', 'g r g', 'g   g', 'g b g'], 0.018); K.box('#f29a2a', 0.03, 0.006, 0.12, R(0.3), T + 0.05, 0.22, 0, 0.5); lego(K, R(0.37), T, 0.17, ['yoy', 'r r', 'bbb'], 0.018); lego(K, R(0.41), T, 0.2, [' w  ', 'wwwb', ' r r'], 0.018); lego(K, R(0.27), T, 0.23, ['rgb', 'y y'], 0.016); foilTree(K, R(0.45), T - 0.02, 0.13, 0.15, 3);
  ['#e89ab8', '#f0dce0', '#b08ad8', '#f3b8c0', '#f4efe8', '#9a7ad0'].forEach((c, i) => K.ball(c, 0.025, 0.025, 0.025, R(0.19 + i * 0.055), y + 0.035, 0.365 + (i % 2) * 0.02, 9));
  foilTree(K, R(0.04), y + 0.01, 0.22, 0.23, 0); foilTree(K, R(0.13), y + 0.01, 0.35, 0.23, 2); foilTree(K, R(0.54), y + 0.1, 0.14, 0.2, 4); K.box(WOOD, 0.3, 0.012, 0.1, R(0.57), y + 0.09, 0.14); for (const q of [-0.13, 0.13]) K.box(WOOD, 0.012, 0.09, 0.1, R(0.57) + q, y, 0.14); lego(K, R(0.49), y + 0.1, 0.16, [' g ', 'ggg', ' b ', 'bbb', ' b '], 0.018); foilTree(K, R(0.62), y + 0.1, 0.14, 0.19, 5); foilTree(K, R(0.68), y + 0.01, 0.27, 0.22, 1); foilTree(K, R(0.8), y + 0.01, 0.32, 0.22, 3); stool(R(0.77), 0.12, 0.1); lego(K, R(0.77), y + 0.122, 0.12, ['ggg', 'rrr', 'rrr'], 0.022); foilTree(K, R(0.88), y + 0.02, 0.18, 0.2, 6); foilTree(K, R(0.96), y + 0.02, 0.24, 0.19, 0);
  lego(K, R(0.52), y + 0.015, 0.36, [' o ', 'oyo', ' o ', ' g ', ' g '], 0.017); lego(K, R(0.6), y + 0.015, 0.3, ['ggg', 'ggg', ' g '], 0.017); lego(K, R(0.66), y + 0.015, 0.385, ['wrwrg', 'grwrw'], 0.018);
  [[0.02, 1.95], [0.18, 2.08], [0.32, 1.72], [0.44, 1.98], [0.58, 1.72], [0.68, 2.02], [0.84, 1.86], [0.95, 2.08]].forEach(([p, h]) => bulb(K, R(p), h)); hangLamp(K, 'starbig', R(0.06), 1.52, 0.17, 0.2);
  /* 門旁邊：薑餅屋花布、金蔥、剪紙吊飾 */
  K.def('ginger', 200, 400, (c) => { for (let j = 0; j < 5; j++) { const q = j * 80; c.fillStyle = '#21356e'; c.fillRect(0, q, 200, 40); c.fillStyle = '#4f7a45'; c.fillRect(0, q + 46, 200, 28); c.fillStyle = '#b8323a'; c.fillRect(0, q + 40, 200, 6); c.fillRect(0, q + 74, 200, 6); c.fillStyle = '#f0d9d2'; for (let i = 0; i < 25; i++) { c.fillRect(i * 8, q + 42, 4, 2); c.fillRect(i * 8, q + 76, 4, 2); } for (let i = 0; i < 6; i++) { const x = i * 34 + (j % 2) * 8; if (i % 3 === 2) { c.fillStyle = '#a86a3a'; treePath(c, x + 14, q + 8, 20, 28); c.fill(); continue; } c.fillStyle = '#a5582c'; c.fillRect(x + 3, q + 18, 24, 21); c.fillStyle = '#f4ece0'; c.beginPath(); c.moveTo(x, q + 20); c.lineTo(x + 15, q + 6); c.lineTo(x + 30, q + 20); c.fill(); c.fillStyle = '#c23a3a'; c.beginPath(); c.moveTo(x + 5, q + 18); c.lineTo(x + 15, q + 9); c.lineTo(x + 25, q + 18); c.fill(); c.fillStyle = '#f3d06a'; c.fillRect(x + 7, q + 23, 5, 6); c.fillRect(x + 18, q + 23, 5, 6); } for (let i = 0; i < 6; i++) { const x = i * 34 + 6; c.fillStyle = '#f6f2ea'; c.fillRect(x, q + 53, 15, 15); c.fillStyle = '#c8303a'; c.fillRect(x, q + 58, 15, 4); c.fillStyle = '#8a4a26'; c.beginPath(); c.arc(x + 23, q + 62, 5, 0, 7); c.fill(); } } });
  const cx = F.ends[0] + 0.39; K.card('ginger', 0.62, 1.24, cx, 0.95, 0.025); garland(K, [[cx - 0.32, 1.6, 0.05], [cx, 1.57, 0.06], [cx + 0.32, 1.6, 0.05]], 0.034, ['#d8b45a', '#a83a3a', '#e8d8b8', '#c49a3a'], 0.018); for (let i = 0; i < 5; i++) K.star(i % 2 ? GOLD : RED, 0.045, cx - 0.26 + i * 0.13, 1.59, 0.09, { rz: i });
  gift(K, cx - 0.2, 1.88, 0.03, 0.09, '#2f5a44', '#c0392b'); K.ball(WHITE, 0.034, 0.036, 0.01, cx, 1.9, 0.02); K.ball(WHITE, 0.025, 0.025, 0.01, cx, 1.955, 0.02); K.card('treelamp', 0.1, 0.13, cx + 0.2, 1.93, 0.02);
}

/* ---------------- 1F 白雲班 ---------------- */
function cloudClass(K, L, R) {
  const y = TOP;
  [['#1f6b3f', 0], ['#17512f', 1], ['#1f6b3f', 2], ['#b4cc3a', 3], ['#1f6b3f', 4], ['#b4cc3a', 5]].forEach(([bg, i]) => K.def(`cloud${i}`, 128, 168, (c) => {       // 色紙、玻璃紙貼成的耶誕樹卡片
    c.fillStyle = bg; c.fillRect(0, 0, 128, 168); const P = ['#c0182a', '#e8812a', '#7cc8d8', '#6a1a22', '#f0c02a', '#a58ad0', '#c8d64a'], pts = (t) => 6 + t * 40; c.save(); treePath(c, 64, 34, 92, 106, 4); c.clip(); for (let j = 0; j < 6; j++) { c.fillStyle = P[(j * 2 + i * 3) % 7]; c.beginPath(); c.moveTo(0, 32 + j * 18); c.lineTo(128, 28 + j * 18 + (j % 2) * 6); c.lineTo(128, 50 + j * 18); c.lineTo(0, 52 + j * 18); c.fill(); if (j % 2) { c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(20 + pts(0.2), 36 + j * 18, 46, 4); } } c.restore();
    c.fillStyle = P[i % 3]; c.fillRect(56, 139, 16, 14); const r = rnd(41 + i); c.fillStyle = 'rgba(245,240,190,.9)'; for (let j = 0; j < 18; j++) { const x = j % 2 ? 4 + r() * 18 : 106 + r() * 18; c.beginPath(); c.arc(x, 34 + r() * 108, 3.5, 0, 7); c.fill(); } c.fillStyle = '#f6e9c0'; c.fillRect(6, 6, 74, 20); c.fillStyle = '#7a2a1a'; c.font = 'bold 14px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('聖誕節快樂', 43, 17, 70);
  }));
  const COL = ['#ff5a4a', '#4a7aff', '#4aff8a', '#ffd24a']; for (const q of [L, R]) { curtainLights(K, q.a, q.b, 7, 2.7, [0.45, 0.62, 0.3, 0.55, 0.38], COL, '#a8a29a', 0.09); }
  /* 左格 */
  clothesline(K, L.a, L.b, 2.0, 8, 'cloud', 6, 0.165, 0.215, 0.14, 0.03);
  K.box('#d6c6a8', L.w * 0.3, 0.006, DEPTH - 0.04, L(0.15), y, 0.2); const r = rnd(77);
  for (const p of [0.32, 0.39]) { K.cyl('#a8743c', 0.045, 0.034, 0.05, L(p), y, 0.13, 10); K.ring('#a8743c', 0.04, 0.005, L(p), y + 0.05, 0.13, { arc: Math.PI, seg: 10 }); for (let i = 0; i < 6; i++) K.ball(['#eeb0b8', '#d8a86a', '#f2ddd0'][i % 3], 0.012, 0.012, 0.012, L(p) + (r() - 0.5) * 0.06, y + 0.06, 0.13 + (r() - 0.5) * 0.05, 5); }
  K.cyl('#26241f', 0.035, 0.028, 0.06, L(0.52), y, 0.17, 10); for (let i = 0; i < 90; i++) { const a = r() * 6.3, d = r(); K.ball(['#2f8a35', '#4fae45', '#23702a'][i % 3], 0.013, 0.008, 0.013, L(0.5) + Math.cos(a) * d * 0.22, y + 0.07 * (1 - d) + 0.012 + r() * 0.02, 0.24 + Math.sin(a) * d * 0.13, 5); } for (let i = 0; i < 9; i++) K.ball('#3f9a3d', 0.012, 0.01, 0.008, L(0.49) + (i % 2) * 0.02, y - i * 0.022, DEPTH + 0.012, 5);
  const bx = L(0.75), w = 0.36; for (const q of [-1, 1]) { K.box('#d9a56c', 0.024, 0.36, 0.024, bx + q * w / 2, y, 0.1); K.box('#d9a56c', 0.024, 0.2, 0.024, bx + q * w / 2, y, 0.3); K.box('#d9a56c', 0.024, 0.02, 0.2, bx + q * w / 2, y + 0.2, 0.2); } K.box('#d9a56c', w, 0.016, 0.2, bx, y + 0.18, 0.2); K.box('#d9a56c', w, 0.016, 0.2, bx, y + 0.07, 0.2); K.box('#d9a56c', w, 0.035, 0.016, bx, y + 0.31, 0.1);     // 小木長椅
  K.def('book', 120, 72, (c) => { c.fillStyle = '#15161c'; c.fillRect(0, 0, 120, 72); c.fillStyle = '#fff'; for (let i = 0; i < 24; i++) c.fillRect((i * 37) % 116, (i * 23) % 68, 2, 2); c.fillStyle = '#e8e4da'; c.fillRect(24, 26, 72, 6); c.fillRect(34, 38, 52, 5); }); K.card('book', 0.15, 0.09, bx - 0.01, y + 0.24, 0.2, { rx: -0.35 }); for (let i = 0; i < 4; i++) clay(K, bx - 0.09 + i * 0.06, y + 0.086, 0.22, i, 0.075);
  K.def('paperTree', 128, 160, (c) => { treePath(c, 64, 22, 116, 124, 4); c.save(); c.clip(); const cs = ['#e8dcc0', '#7fb0a0', '#d86a4a', '#f0c86a', '#3f7a6a', '#c4d8d8', '#e8a0a0']; for (let i = 0; i < 90; i++) { c.fillStyle = cs[i % 7]; c.beginPath(); c.arc((i * 47) % 128, 22 + (i * 31) % 126, 9, 0, 7); c.fill(); } c.restore(); c.strokeStyle = '#3f6a4a'; c.lineWidth = 3; treePath(c, 64, 22, 116, 124, 4); c.stroke(); c.fillStyle = '#d8d4cc'; starPath(c, 64, 16, 15); c.fill(); });
  for (const a of [0, 1, 2]) K.stand('paperTree', 0.24, 0.32, L(0.93), y, 0.23, { ry: a * Math.PI / 3 });                                                                                   // 立體紙板耶誕樹
  /* 右格 */
  clothesline(K, R(0.02), R(0.78), 2.02, 8, 'cloud', 6, 0.165, 0.215, 0.14, 0.05); K.rod('#8a8378', [R(0.78), 2.02, 0.14], [R(1), 2.1, 0.14], 0.003);
  K.def('whitetree', 100, 130, (c) => { c.fillStyle = '#f2f0ec'; treePath(c, 50, 12, 90, 100, 3); c.fill(); c.fillRect(42, 112, 16, 14); c.fillStyle = '#b8bcbe'; for (const [x, q] of [[50, 40], [40, 64], [62, 66], [32, 94], [52, 94], [72, 96]]) { c.beginPath(); c.arc(x, q, 8, 0, 7); c.fill(); } c.fillStyle = '#c8ccd0'; starPath(c, 50, 11, 10); c.fill(); }); K.stand('whitetree', 0.17, 0.22, R(0.13), y, 0.13);
  [['#c4242e', 0], ['#2f7a45', 1], ['#c4242e', 2], ['#a51f28', 3]].forEach(([c, i]) => { const x = R(0.05 + i * 0.055); K.box(c, 0.07, 0.04, 0.045, x, y + 0.012, 0.32); K.box(WHITE, 0.072, 0.008, 0.047, x, y + 0.052, 0.32); for (const q of [-0.02, 0.02]) K.cyl(DARK, 0.012, 0.012, 0.05, x + q, y - 0.012, 0.32, 8); K.ball(['#f4f1ea', '#d9a03a', '#2f7a45', '#e8c03a'][i], 0.017, 0.017, 0.017, x, y + 0.07, 0.32, 6); });
  K.cyl('#3aa8d0', 0.018, 0.05, 0.12, R(0.22), y, 0.18, 12); K.ball('#f3cfb0', 0.026, 0.028, 0.025, R(0.22), y + 0.155, 0.18); K.ball('#f0e0a8', 0.029, 0.028, 0.026, R(0.22), y + 0.165, 0.17); for (const q of [-1, 1]) K.rod('#8fd0e4', [R(0.22) + q * 0.015, y + 0.12, 0.18], [R(0.22) + q * 0.045, y + 0.07, 0.2], 0.007);      // 穿藍色洋裝的娃娃
  for (const [p, z, k] of [[0.17, 0.27, 0.028], [0.32, 0.17, 0.034], [0.88, 0.14, 0.032], [0.945, 0.24, 0.036]]) cone(K, R(p), y, z, k);
  K.box('#d6a566', 0.055, 0.17, 0.03, R(0.4), y, 0.13); K.box('#e0b478', 0.04, 0.045, 0.034, R(0.4), y + 0.17, 0.13); for (const q of [-1, 1]) { K.rod('#c08f50', [R(0.4) + q * 0.014, y + 0.21, 0.13], [R(0.4) + q * 0.045, y + 0.265, 0.13], 0.005); K.rod('#c08f50', [R(0.4) + q * 0.028, y + 0.235, 0.13], [R(0.4) + q * 0.016, y + 0.26, 0.13], 0.004); } K.box('#1c1c1e', 0.05, 0.02, 0.04, R(0.4), y + 0.15, 0.13); K.box('#1c1c1e', 0.014, 0.12, 0.012, R(0.41), y + 0.05, 0.15);
  lampDefs(K); for (const [p, z] of [[0.36, 0.33], [0.42, 0.34], [0.6, 0.36], [0.69, 0.14], [0.73, 0.32], [0.83, 0.33], [0.87, 0.24]]) { K.card('globe', 0.085, 0.085, R(p), y + 0.043, z); K.card('globe', 0.085, 0.085, R(p), y + 0.043, z, { ry: Math.PI / 2 }); K.dot(WARM, 0.012, R(p), y + 0.03, z); }
  K.box('#c49a5c', 0.13, 0.01, 0.06, R(0.5), y, 0.24); pine(K, R(0.48), y + 0.01, 0.23, 0.12, '#3f8a45', false); pine(K, R(0.53), y + 0.01, 0.23, 0.15, '#2f7a3a', false); K.box(RED, 0.03, 0.03, 0.02, R(0.465), y + 0.01, 0.255); santa(K, R(0.57), y, 0.17, 0.17);
  K.def('xmas', 150, 130, (c) => { c.font = '900 84px Georgia,serif'; c.textAlign = 'center'; c.fillStyle = '#d8a860'; c.fillText('X', 84, 66); c.font = '900 52px Arial,sans-serif'; c.fillStyle = '#c4202a'; c.fillText('MA', 48, 118); c.fillStyle = '#d8a860'; c.fillText('S', 118, 118); c.fillRect(4, 118, 142, 10); }); K.stand('xmas', 0.21, 0.18, R(0.655), y, 0.19);
  K.cyl('#8a6a4a', 0.035, 0.045, 0.09, R(0.74), y + 0.02, 0.17, 10); K.cyl(WHITE, 0.028, 0.005, 0.07, R(0.74), y + 0.07, 0.19, 10); K.cyl('#c4242e', 0.004, 0.036, 0.09, R(0.74), y + 0.13, 0.17, 10); K.ball('#e8b898', 0.012, 0.012, 0.012, R(0.74), y + 0.135, 0.205, 6);
  K.def('merry', 150, 84, (c) => { c.textAlign = 'center'; c.font = 'italic 900 34px Georgia,serif'; c.fillStyle = '#c4202a'; c.fillText('Merry', 75, 48); c.font = '900 27px Georgia,serif'; c.fillStyle = '#d8a860'; c.fillText('Christmas', 75, 74); c.fillStyle = '#b8864a'; c.fillRect(8, 77, 134, 7); }); K.stand('merry', 0.18, 0.1, R(0.795), y, 0.24); K.stand('dtree', 0.17, 0.23, R(0.865), y, 0.15);
  K.def('dtree', 100, 136, (c) => { c.fillStyle = '#16332a'; treePath(c, 50, 20, 92, 104, 3); c.fill(); c.fillRect(42, 122, 16, 12); [[50, 50], [38, 72], [62, 74], [30, 102], [50, 100], [72, 104]].forEach(([x, q], i) => { c.fillStyle = '#eef0ea'; c.beginPath(); c.arc(x, q, 9, 0, 7); c.fill(); c.fillStyle = ['#c4242e', '#3a7ad0', '#e8b03a'][i % 3]; c.beginPath(); c.arc(x, q, 4, 0, 7); c.fill(); }); c.fillStyle = '#e8e03a'; starPath(c, 50, 16, 14); c.fill(); });
  K.box('#4a4a52', 0.06, 0.06, 0.05, R(0.905), y, 0.3); K.box(WHITE, 0.07, 0.014, 0.056, R(0.905), y + 0.06, 0.3);
}

/* ---------------- 3F 輔導室 ---------------- */
function counseling(K, L, R) {
  const y = TOP, P = DEPTH + 0.006;
  K.def('pheart', 200, 190, (c) => { c.fillStyle = '#d050a0'; c.beginPath(); c.moveTo(100, 184); c.bezierCurveTo(-40, 90, 10, -30, 100, 38); c.bezierCurveTo(190, -30, 240, 90, 100, 184); c.fill(); const cs = ['#d8c8f0', '#f6c0cc', '#f4e0a8', '#bfe0ee', '#f6cfa8', '#d8eeb0']; for (let i = 0; i < 19; i++) { const row = [5, 5, 4, 3, 2]; let k = i, j = 0; while (k >= row[j]) { k -= row[j]; j++; } c.save(); c.translate(100 + (k - (row[j] - 1) / 2) * 35, 44 + j * 28); c.rotate((i % 3 - 1) * 0.1); c.fillStyle = cs[(i * 5) % 6]; c.fillRect(-16, -12, 32, 24); c.fillStyle = 'rgba(70,70,90,.55)'; for (let q = 0; q < 3; q++) c.fillRect(-12, -7 + q * 6, 18, 1.6); c.restore(); } });
  K.def('bird', 140, 120, (c) => { c.fillStyle = '#6a4ab4'; c.beginPath(); c.moveTo(20, 40); c.quadraticCurveTo(60, 20, 84, 50); c.lineTo(132, 40); c.lineTo(110, 78); c.quadraticCurveTo(80, 112, 34, 104); c.quadraticCurveTo(52, 80, 20, 40); c.fill(); c.fillStyle = '#e4d8f4'; for (let i = 0; i < 16; i++) c.fillRect(38 + (i * 29) % 66, 46 + (i * 17) % 48, 8, 8); c.fillStyle = '#15151a'; c.beginPath(); c.arc(24, 36, 17, 0, 7); c.fill(); c.beginPath(); c.moveTo(10, 32); c.lineTo(0, 42); c.lineTo(14, 44); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(22, 32, 4, 0, 7); c.fill(); });
  [['#bfe0f4', '#2f7ac0'], ['#f6e2ee', '#d86a9a'], ['#f4e8c0', '#e8923a'], ['#e4ecf6', '#5a7ab8']].forEach(([a, b], i) => K.def(`flyer${i}`, 110, 80, (c) => { c.fillStyle = a; c.fillRect(0, 0, 110, 80); c.fillStyle = b; c.fillRect(6, 6, 98, 12); c.beginPath(); c.arc(82, 52, 15, 0, 7); c.fill(); c.fillStyle = 'rgba(60,60,70,.45)'; for (let j = 0; j < 6; j++) c.fillRect(8, 26 + j * 8, 52, 2.5); }));
  /* 左格 */
  for (const [p, r, h] of [[0.18, 0.05, 0.14], [0.27, 0.055, 0.17]]) { K.cyl(p > 0.2 ? '#7f9a5a' : '#a8bcae', r, r, h, L(p), y, 0.18, 14); K.cyl('#c8202a', r * 1.02, r * 1.02, 0.02, L(p), y + h, 0.18, 14); } K.box('#d4dadb', 0.24, 0.08, 0.15, L(0.09), y, 0.2); K.box('#e8e4e0', 0.13, 0.06, 0.09, L(0.4), y, 0.26); K.box('#c8202a', 0.14, 0.016, 0.1, L(0.4), y + 0.06, 0.26);   // 養小動物的罐子、盒子
  for (const [p, c] of [[0.73, '#3a72c4'], [0.77, '#d8343c'], [0.81, RED]]) snowman(K, L(p), y, 0.22, 0.12, { scarf: c, hat: p > 0.76 ? RED : '#3a72c4' });
  K.box('#43302c', 0.19, 0.24, 0.12, L(0.92), y, 0.15); K.cyl('#43302c', 0.03, 0.14, 0.05, L(0.92), y + 0.24, 0.15, 4); K.box('#1f1614', 0.14, 0.014, 0.006, L(0.92), y + 0.18, 0.212); K.box('#d8c48a', 0.03, 0.04, 0.006, L(0.92) - 0.05, y + 0.12, 0.212); K.box('#d8c48a', 0.03, 0.04, 0.006, L(0.92) + 0.05, y + 0.12, 0.212); for (const q of [-1, 1]) { K.cyl('#6a5644', 0.028, 0.034, 0.13, L(0.92) + q * 0.125, y, 0.17, 8); K.ball('#8a7058', 0.03, 0.03, 0.03, L(0.92) + q * 0.125, y + 0.15, 0.17, 7); }     // 咖啡色鐵信箱
  [['flyer0', 0.22, 0.78, 0.26, 0.13], ['flyer0', 0.23, 0.61, 0.26, 0.13], ['flyer1', 0.42, 0.79, 0.16, 0.13], ['flyer2', 0.55, 0.62, 0.13, 0.16], ['flyer1', 0.42, 0.61, 0.12, 0.16], ['flyer3', 0.74, 0.5, 0.19, 0.14], ['flyer2', 0.36, 0.42, 0.13, 0.15]].forEach(([k, p, h, w, hh]) => K.card(k, w, hh, L(p), h, P)); K.card('pheart', 0.15, 0.14, L(0.56), 0.84, P + 0.004); K.card('pheart', 0.4, 0.38, L(0.8), 0.8, P + 0.004); K.card('pheart', 0.4, 0.38, 0.02, 0.62, P + 0.006);
  K.card('bird', 0.22, 0.19, L(0.06), 0.62, P); K.card('bird', 0.2, 0.17, L(0.24), 0.4, P); K.card('bird', 0.24, 0.2, L(0.86), 0.3, P); K.card('bird', 0.24, 0.2, L(0.55), 0.32, P);
  /* 右格：大聖誕老公公（一隻腳垂下來）、毛線帽雪人、大耶誕樹 */
  const sx = R(0.12); K.ball('#b81824', 0.15, 0.17, 0.13, sx, y + 0.16, 0.18, 14); K.ball(WHITE, 0.1, 0.13, 0.05, sx, y + 0.34, 0.27, 12); K.ball('#eebc9a', 0.088, 0.08, 0.08, sx, y + 0.43, 0.2, 12); K.cyl(WHITE, 0.095, 0.095, 0.035, sx, y + 0.465, 0.19, 14); K.cyl('#b81824', 0.05, 0.09, 0.08, sx, y + 0.49, 0.19, 12); K.ball('#b81824', 0.05, 0.035, 0.05, sx + 0.04, y + 0.56, 0.19); K.ball(WHITE, 0.025, 0.025, 0.025, sx + 0.1, y + 0.53, 0.2);
  for (const q of [-1, 1]) { K.ball(EYE, 0.009, 0.011, 0.006, sx + q * 0.028, y + 0.45, 0.276, 6); K.rod('#b81824', [sx + q * 0.12, y + 0.25, 0.2], [sx + q * 0.19, y + 0.09, 0.26], 0.045, 0.035); K.ball(DARK, 0.035, 0.04, 0.035, sx + q * 0.195, y + 0.06, 0.27); } K.ball('#eba288', 0.014, 0.013, 0.013, sx, y + 0.43, 0.285, 6);
  K.cyl(DARK, 0.146, 0.146, 0.03, sx, y + 0.12, 0.185, 14); K.star(GOLD, 0.035, sx + 0.01, y + 0.135, 0.335); K.rod('#b81824', [sx - 0.03, y + 0.04, 0.28], [sx + 0.02, y + 0.02, 0.43], 0.045); K.rod('#b81824', [sx + 0.02, y + 0.02, 0.43], [sx + 0.03, y - 0.13, 0.47], 0.04); K.cyl(WHITE, 0.045, 0.045, 0.035, sx + 0.03, y - 0.17, 0.47, 10); K.ball(DARK, 0.04, 0.045, 0.06, sx + 0.035, y - 0.2, 0.49); K.rod('#b81824', [sx + 0.05, y + 0.05, 0.25], [sx + 0.24, y + 0.04, 0.34], 0.043, 0.036); K.ball(DARK, 0.06, 0.04, 0.04, sx + 0.28, y + 0.04, 0.35);
  for (const [p, k] of [[0.3, 0.3], [0.37, 0.23]]) { snowman(K, R(p), y, 0.16, k, { scarf: '#9a2a34', hat: '#a8303a' }); for (let i = 0; i < 8; i++) K.ball(WHITE, 0.006, 0.006, 0.005, R(p) + Math.cos(i * 0.8) * k * 0.15, y + k * 0.84, 0.16 + Math.sin(i * 0.8) * k * 0.15, 4); K.ball('#a8303a', k * 0.24, k * 0.17, k * 0.2, R(p), y + k * 0.26, 0.17); }
  K.box('#9fc6cf', 0.24, 0.17, 0.2, R(0.5), y, 0.2); K.box('#b4d6dd', 0.242, 0.012, 0.202, R(0.5), y + 0.158, 0.2); K.box('#4a6a72', 0.1, 0.003, 0.02, R(0.5), y + 0.17, 0.2);       // 包著藍色亮面紙的箱子
  const tin = (x, c, k) => { const q = rnd(Math.round(x * 99) + 300); for (let i = 0; i < 60; i++) { const g = new THREE.BoxGeometry(0.018, 0.018, 0.006); g.rotateY(q() * 3); g.rotateX(q() * 3); const a = q() * 6.3, leg = i < 20; K.add(c[i % 2], g, x + (leg ? (i % 2 ? 0.03 : -0.03) * k : Math.cos(a) * 0.035 * k), y + (leg ? q() * 0.09 : 0.09 + q() * 0.13) * k, 0.18 + Math.sin(a) * 0.025); } for (const s of [-1, 1]) K.line('#d8a83a', [[x + s * 0.01, y + 0.22 * k, 0.18], [x + s * 0.03, y + 0.27 * k, 0.18], [x + s * 0.025, y + 0.31 * k, 0.18]], 0.005); };
  tin(R(0.7), ['#c01824', '#e84a50'], 1); tin(R(0.78), ['#1f5a32', '#3a8a4a'], 0.9); pine(K, R(0.65), y, 0.24, 0.13, WHITE, false); pine(K, R(0.675), y, 0.32, 0.11, '#2f9a55', false); santa(K, R(0.8), y, 0.34, 0.11);
  K.def('love', 150, 30, (c) => { c.fillStyle = '#f6d8d8'; c.fillRect(0, 0, 150, 30); c.fillStyle = '#7a2a30'; c.font = 'bold 17px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('愛不罕見・微光同行', 75, 16, 142); }); K.stand('love', 0.2, 0.04, R(0.69), y, 0.36);
  const tx = R(0.9), H = 0.82; K.mound('#eeece8', 0.27, 0.19, 0.02, tx, y, 0.22, 1.05); for (let i = 0; i < 8; i++) K.box('#e6e4e0', 0.058, 0.17, 0.008, tx - 0.2 + i * 0.058, y - 0.165, DEPTH + 0.008);
  K.cyl('#1f5a34', 0.012, 0.155, H, tx, y + 0.02, 0.21, 12); const sp = []; for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 6 * Math.PI * 2, r = 0.155 * (1 - t) + 0.02; sp.push([tx + Math.cos(a) * r, y + 0.05 + t * H * 0.95, 0.21 + Math.sin(a) * r]); } garland(K, sp, 0.019, ['#2440a8', '#dfe4ea', '#ffffff', '#2440a8', '#c4242e'], 0.026);
  for (let i = 0; i < 13; i++) { const t = (i + 0.5) / 14, a = 0.35 + (i * 0.618 % 1) * 2.4, r = 0.17 * (1 - t) + 0.028; K.star('#f2c52a', 0.042, tx + Math.cos(a) * r, y + 0.08 + t * H * 0.85, 0.215 + Math.sin(a) * r, { rz: i }); } K.star('#e8b93a', 0.075, tx, y + H + 0.06, 0.21); K.ball(GOLD, 0.022, 0.022, 0.022, tx, y + H - 0.02, 0.235);
  K.def('merry3', 190, 64, (c) => { c.fillStyle = '#c4202a'; c.beginPath(); c.roundRect(0, 6, 190, 54, 14); c.fill(); c.fillStyle = '#fff'; c.font = 'italic 900 25px Georgia,serif'; c.textAlign = 'center'; c.fillText('Merry', 74, 29); c.fillText('Christmas', 98, 53); }); K.stand('merry3', 0.2, 0.07, tx + 0.05, y + 0.02, 0.4);
  // 檯面下：新進教師介紹（不放照片和姓名）
  K.def('newt', 256, 48, (c) => { c.fillStyle = '#f2cf2e'; c.fillRect(0, 0, 256, 48); c.fillStyle = '#1f3a7a'; c.font = '900 36px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('新進教師介紹', 128, 26, 244); }); K.card('newt', 0.48, 0.09, R(0.5), 0.86, P);
  ['#f6ddc0', '#f6ccd6', '#d8e4f4'].forEach((c0, i) => K.def(`about${i}`, 90, 126, (c) => { c.fillStyle = '#fbfaf6'; c.fillRect(0, 0, 90, 126); c.fillStyle = c0; c.fillRect(0, 0, 90, 22); c.fillRect(8, 34, 32, 34); c.fillStyle = '#8a8f9a'; c.beginPath(); c.arc(24, 46, 7, 0, 7); c.fill(); c.fillRect(13, 55, 22, 13); c.fillStyle = 'rgba(80,80,90,.4)'; for (let j = 0; j < 4; j++) c.fillRect(46, 38 + j * 8, 36, 3); for (let j = 0; j < 5; j++) c.fillRect(8, 78 + j * 9, 74, 3); }));
  for (let i = 0; i < 6; i++) { K.card(`about${i % 3}`, 0.17, 0.24, R(0.13 + i * 0.155), 0.66, P); K.card(`about${(i + 1) % 3}`, 0.17, 0.24, R(0.21 + i * 0.145), 0.36, P); }
  // 走廊上面吊著的金色大星星
  K.rod('#6a6a60', [R(0.05), 2.98, 0.48], [R(0.05), 2.72, 0.48], 0.003); K.star('#d9b04a', 0.3, R(0.05), 2.45, 0.48, { rz: 0.2, thick: 0.22 });
}

/* ---------------- 1F 教務處（窗戶裡面看出來） ---------------- */
function academic(K, L, R, F) {
  // 娃娃站在窗戶的玻璃後面（牆厚 0.3，窗戶那一段是中空的），走廊看得到
  const y = 1.02, z = -0.13, c = 0.93;                             // 第二扇窗的中間
  K.box('#e4e0d8', 1.6, 0.02, 0.24, c, y - 0.02, z);
  santa(K, c - 0.6, y, z, 0.46); snowman(K, c - 0.34, y, z, 0.48, { scarf: '#8a2430', hat: '#f4f2ee' });
  for (let i = 0; i < 6; i++) { K.cyl('#f0c45a', 0.02 + (5 - i) * 0.012, 0.045 + (5 - i) * 0.014, 0.1, c + 0.3, y + 0.08 + i * 0.075, z, 12); for (let j = 0; j < 8; j++) K.dot('#ffe9a0', 0.011, c + 0.3 + Math.cos(j * 0.8 + i) * (0.045 + (5 - i) * 0.014), y + 0.09 + i * 0.075, z + Math.sin(j * 0.8 + i) * (0.045 + (5 - i) * 0.014)); }
  K.cyl('#e6cfa0', 0.1, 0.11, 0.08, c + 0.3, y, z, 14); K.star('#fff0b0', 0.045, c + 0.3, y + 0.6, z, { glow: true });
  for (const [dx, col] of [[0.5, WHITE], [0.62, '#f4c4d0']]) { K.ball(col, 0.05, 0.06, 0.045, c + dx, y + 0.06, z); K.ball(WHITE, 0.042, 0.042, 0.04, c + dx, y + 0.15, z); for (const q of [-1, 1]) { K.ball(WHITE, 0.013, 0.045, 0.01, c + dx + q * 0.02, y + 0.215, z, 6); K.ball(EYE, 0.005, 0.006, 0.004, c + dx + q * 0.014, y + 0.155, z + 0.038, 5); } } K.star('#f4cf3a', 0.03, c + 0.62, y + 0.08, z + 0.05);   // 兩隻小兔子
}

/* ---------------- 1F 家長會 ---------------- */
function parents(K, L0, R0, F) {
  const y = 0.96, h = F.half, X = (p) => -h + p * h * 2, back = 0.05;
  const sign = (key, text, cols, extra) => K.def(key, 340, 130, (c, w, hh) => {
    c.fillStyle = '#fff'; c.strokeStyle = '#1f2f5a'; c.lineWidth = 5; c.beginPath(); c.roundRect(8, 20, w - 16, hh - 30, 30); c.fill(); c.stroke(); for (let x = 40; x < w - 20; x += 52) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, 24, 18, Math.PI, 0); c.fill(); c.stroke(); } c.fillRect(20, 22, w - 40, 30); extra?.(c);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 56px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.lineJoin = 'round'; const ch = [...text], st = (w - 56) / ch.length; ch.forEach((t, i) => { const x = 28 + st * (i + 0.5), q = 74 + (i % 2 ? 6 : -4); c.strokeStyle = '#1f2f5a'; c.lineWidth = 8; c.strokeText(t, x, q); c.fillStyle = cols[i % cols.length]; c.fillText(t, x, q); });
  });
  sign('jiu', '溪口啾甘心', ['#4a7ad0', '#d8485a', '#f0c03a', '#f0c03a', '#b88ad0']); sign('strong', '溪口超強!', ['#d8343c', '#d8343c', '#2f5ab4', '#2f5ab4', '#f0b02a'], (c) => { for (const [x, col] of [[30, '#6aa4e4'], [62, '#e8707a'], [310, '#7a5ac0']]) { c.fillStyle = col; c.beginPath(); c.ellipse(x, 34, 9, 12, 0, 0, 7); c.fill(); } });
  K.stand('jiu', 0.56, 0.23, X(0.16), y, 0.17, { rx: -0.12 }); K.stand('strong', 0.46, 0.21, X(0.4), y, 0.15, { rx: -0.12 });
  K.def('lovex', 300, 90, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 300, 90); c.strokeStyle = '#d99ac8'; c.lineWidth = 6; c.strokeRect(4, 4, 292, 82); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 54px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.fillStyle = '#8a6ad8'; c.fillText('I', 50, 48); c.fillStyle = '#e8304a'; c.fillText('♥', 110, 48); c.fillStyle = '#2f5ab4'; c.fillText('溪口', 215, 48); }); K.stand('lovex', 0.7, 0.21, X(0.7), y + 0.02, back);
  // 透明壓克力架（只畫邊框）、小熊、花束、電話亭、小樹
  const sx = X(0.71), sw = 0.94, sy = y + 0.2; const A = '#dfe9ee'; for (const q of [-1, 1]) for (const z of [0.07, 0.29]) K.box(A, 0.008, 0.2, 0.008, sx + q * sw / 2, y, z); for (const z of [0.07, 0.29]) K.box(A, sw, 0.01, 0.01, sx, sy - 0.005, z); for (const q of [-1, 1]) K.box(A, 0.01, 0.01, 0.22, sx + q * sw / 2, sy - 0.005, 0.18);
  const bear = (x, f, m) => { const z = 0.17, b = sy; for (const q of [-1, 1]) { K.ball(f, 0.045, 0.035, 0.06, x + q * 0.075, b + 0.035, z + 0.05); K.ball(m, 0.026, 0.026, 0.01, x + q * 0.078, b + 0.037, z + 0.105); K.ball('#b81c28', 0.028, 0.06, 0.03, x + q * 0.09, b + 0.13, z + 0.02); K.ball(f, 0.028, 0.028, 0.014, x + q * 0.06, b + 0.315, z); K.ball(EYE, 0.009, 0.01, 0.007, x + q * 0.026, b + 0.265, z + 0.07, 6); } K.ball('#26282c', 0.085, 0.05, 0.07, x, b + 0.05, z); K.ball('#b81c28', 0.085, 0.09, 0.07, x, b + 0.13, z, 10); K.ball(f, 0.08, 0.075, 0.072, x, b + 0.25, z, 12); K.ball(m, 0.038, 0.03, 0.025, x, b + 0.232, z + 0.065); K.ball(EYE, 0.013, 0.01, 0.008, x, b + 0.243, z + 0.09, 6); for (let i = 0; i < 12; i++) K.ball(i % 3 ? '#f2a0c4' : '#f8d0e0', 0.014, 0.014, 0.014, x - 0.075 + (i % 4) * 0.018, b + 0.1 + Math.floor(i / 4) * 0.018, z + 0.09, 6); };
  bear(X(0.57), '#f4f1ea', '#e8dccb'); bear(X(0.79), '#b57e48', '#e0bc90'); K.box('#c4202a', 0.05, 0.11, 0.05, X(0.655), sy, 0.17); K.box('#e8dada', 0.034, 0.06, 0.052, X(0.655), sy + 0.03, 0.17); K.box('#c4202a', 0.004, 0.06, 0.054, X(0.655), sy + 0.03, 0.17);
  pine(K, X(0.69), sy, 0.15, 0.22, '#24462e'); santa(K, X(0.685), sy, 0.24, 0.06); K.box('#c99a4a', 0.08, 0.03, 0.05, X(0.727), sy, 0.24); K.cyl('#e8d8a0', 0.01, 0.03, 0.05, X(0.727), sy + 0.03, 0.24, 8);
  K.cyl('#2fae4a', 0.008, 0.055, 0.2, X(0.875), sy, 0.17, 12); garland(K, Array.from({ length: 30 }, (_, i) => { const t = i / 29, a = t * 22; return [X(0.875) + Math.cos(a) * 0.055 * (1 - t), sy + 0.02 + t * 0.17, 0.17 + Math.sin(a) * 0.055 * (1 - t)]; }), 0.008, ['#7ce06a', '#e84a50', '#f4d84a', '#5ab4f0'], 0.02); K.star('#4ac0d8', 0.024, X(0.875), sy + 0.22, 0.17); gift(K, X(0.915), sy, 0.21, 0.035, '#2f62c8');
  K.def('light', 128, 88, (c) => { const g = c.createLinearGradient(0, 0, 128, 0); ['#f06a8a', '#7a8af0', '#5ac0e0', '#6ad0a0', '#8a9af0'].forEach((k, i) => g.addColorStop(i / 4, k)); c.fillStyle = g; c.fillRect(0, 0, 128, 60); c.fillStyle = '#c9a26a'; c.fillRect(0, 60, 128, 28); c.fillStyle = '#3a2a1a'; c.font = 'bold 15px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.fillText('成為自己的光', 64, 79); }); K.stand('light', 0.14, 0.1, X(0.59), y, 0.25);
  ['#e8304a', '#3fae4a', '#f0a020', '#ee7ab4', '#3a7ad8'].forEach((c, i) => { const x = X(0.665 + i * 0.037); K.box(c, 0.085, 0.045, 0.06, x, y + 0.022, 0.25); K.box(['#f4d23a', '#e8304a', '#3fae4a', '#f4d23a', '#f4d23a'][i], 0.09, 0.014, 0.066, x, y + 0.085, 0.25); for (const q of [-0.03, 0.03]) K.box(c, 0.01, 0.02, 0.05, x + q, y + 0.066, 0.25); for (const q of [-0.024, 0.024]) K.cyl(DARK, 0.013, 0.013, 0.07, x + q, y, 0.25, 8); });
  // 窗上的耶誕掛旗串（聖誕老公公、襪子、麋鹿、鈴鐺、薑餅人、帽子）
  const icon = (key, d) => K.def(key, 84, 96, d), oval = (c, col, x, q, rx, ry = rx) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, q, rx, ry, 0, 0, 7); c.fill(); };
  icon('ic0', (c) => { oval(c, '#fff', 42, 58, 30, 36); oval(c, '#f3c8a4', 42, 46, 21, 15); c.fillStyle = '#d0202c'; c.beginPath(); c.moveTo(10, 32); c.quadraticCurveTo(40, -14, 76, 32); c.fill(); c.fillStyle = '#fff'; c.fillRect(8, 28, 68, 10); oval(c, '#fff', 76, 30, 7); oval(c, '#222', 34, 46, 3); oval(c, '#222', 50, 46, 3); oval(c, '#e88a7a', 42, 53, 5); });
  icon('ic1', (c) => { c.fillStyle = '#d0202c'; c.beginPath(); c.moveTo(34, 14); c.lineTo(66, 14); c.lineTo(62, 62); c.quadraticCurveTo(30, 98, 14, 80); c.quadraticCurveTo(12, 66, 34, 56); c.fill(); c.fillStyle = '#3f9a4a'; c.fillRect(30, 8, 40, 14); oval(c, '#3f9a4a', 22, 78, 11); });
  icon('ic2', (c) => { c.strokeStyle = '#7a4a26'; c.lineWidth = 5; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(42 + q * 10, 24); c.lineTo(42 + q * 26, 4); c.moveTo(42 + q * 18, 14); c.lineTo(42 + q * 30, 18); c.stroke(); } oval(c, '#b87a42', 42, 74, 24, 20); oval(c, '#b87a42', 42, 40, 23, 22); oval(c, '#e6c090', 42, 50, 14, 10); oval(c, '#d0202c', 42, 45, 8); oval(c, '#222', 33, 34, 3); oval(c, '#222', 51, 34, 3); c.fillStyle = '#3f9a4a'; c.fillRect(24, 60, 36, 7); });
  icon('ic3', (c) => { c.fillStyle = '#2f8a3a'; for (const q of [-1, 0, 1]) { c.beginPath(); c.ellipse(42 + q * 14, 16, 12, 7, q * 0.6, 0, 7); c.fill(); } oval(c, '#d0202c', 42, 56, 30, 32); c.fillStyle = '#fff'; c.fillRect(13, 48, 58, 8); c.fillRect(17, 66, 50, 7); });
  icon('ic4', (c) => { c.fillStyle = '#d88a32'; c.strokeStyle = '#d88a32'; c.lineWidth = 15; c.lineCap = 'round'; c.beginPath(); c.moveTo(16, 46); c.lineTo(68, 46); c.moveTo(42, 46); c.lineTo(28, 84); c.moveTo(42, 46); c.lineTo(56, 84); c.stroke(); oval(c, '#d88a32', 42, 22, 19); oval(c, '#fff', 36, 20, 3); oval(c, '#fff', 48, 20, 3); oval(c, '#d0202c', 42, 46, 4); oval(c, '#d0202c', 42, 58, 4); });
  icon('ic5', (c) => { c.fillStyle = '#d0202c'; c.beginPath(); c.moveTo(10, 66); c.quadraticCurveTo(24, 8, 66, 26); c.lineTo(76, 66); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(4, 60, 76, 18, 8); c.fill(); oval(c, '#fff', 70, 26, 9); });
  const rope = (t) => 1.62 - 0.11 * Math.abs(Math.sin(t * Math.PI * 2)), pts = []; for (let i = 0; i <= 24; i++) pts.push([X(0.3 + i / 24 * 0.66), rope(i / 24), back]); K.line('#e8dada', pts, 0.004); [0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5].forEach((i, j) => { const t = 0.05 + j * 0.082; K.card(`ic${i}`, 0.09, 0.105, X(0.3 + t * 0.66), rope(t) - 0.045, back + 0.008, { rz: (j % 3 - 1) * 0.12 }); });
  K.def('sflake', 96, 96, (c) => { c.translate(48, 48); c.strokeStyle = '#d8a83a'; c.lineWidth = 7; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -42); c.moveTo(-11, -32); c.lineTo(0, -22); c.lineTo(11, -32); c.stroke(); } }); K.def('rflake', 96, 96, (c) => { c.translate(48, 48); c.strokeStyle = '#c4303a'; c.lineWidth = 7; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -42); c.moveTo(-11, -32); c.lineTo(0, -22); c.lineTo(11, -32); c.stroke(); } });
  [['sflake', 0.3, 1.36, 0.12], ['rflake', 0.37, 1.28, 0.1], ['sflake', 0.38, 1.82, 0.08], ['sflake', 0.8, 1.82, 0.1], ['rflake', 0.9, 1.4, 0.08], ['sflake', 0.95, 1.9, 0.07]].forEach(([k, p, q, s]) => K.card(k, s, s, X(p), q, 0.012));
  // 最右邊的大花圈、門旁邊牆上的花圈
  const wx = X(0.95); wreath(K, wx, y + 0.18, 0.27, 0.12, { c: ['#1f4a28', '#2f6a35', '#23562c'], bows: 0 }); for (const [a, k] of [[0.6, 0.06], [2.4, 0.05], [4, 0.06], [5.4, 0.05]]) { K.star('#c4141f', k, wx + Math.cos(a) * 0.12, y + 0.18 + Math.sin(a) * 0.12, 0.31, { rz: a }); K.star('#d8303a', k * 0.7, wx + Math.cos(a) * 0.12, y + 0.18 + Math.sin(a) * 0.12, 0.325, { rz: a + 0.6 }); } garland(K, [[wx - 0.08, y + 0.3, 0.32], [wx, y + 0.27, 0.33], [wx + 0.09, y + 0.31, 0.32]], 0.013, [GOLD, '#1f4a28', RED], 0.015);
  const ex = F.ends[1] - 0.29; K.def('mposter', 160, 130, (c) => { c.fillStyle = '#fbf7ee'; c.fillRect(0, 0, 160, 130); oval(c, '#f4d23a', 134, 24, 13); for (const [x, q, col] of [[26, 34, '#c4242e'], [24, 74, '#8a5a34'], [136, 76, '#3f9a4a'], [48, 104, '#e8a03a'], [116, 104, '#c4242e']]) { oval(c, col, x, q, 14); oval(c, '#f8e8d8', x, q + 3, 8); } }); K.card('mposter', 0.44, 0.36, ex, 1.5, 0.02); wreath(K, ex, 1.54, 0.06, 0.11, { c: ['#1f6a30', '#c4242e', '#3f9a4a', '#e04a50'], bows: 0 }); bow(K, ex, 1.42, 0.09, 0.055, '#c8ccd0');
}

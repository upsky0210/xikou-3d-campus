import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* =========================================================
 * 方塊風格：形狀是方塊，材質用程式畫（64x64、平滑濾鏡，細緻不顆粒）
 * 沒有使用任何遊戲的官方素材。
 * STYLE = 'block'（方塊風，預設）或 'classic'（簡約風，純色）
 * 切換：網址加 ?style=classic，或在「說明」裡切換（會記在瀏覽器）
 * ========================================================= */

function readStyle() {
  const q = new URLSearchParams(location.search).get('style');
  if (q === 'block' || q === 'classic') return q;
  try { return localStorage.getItem('campus-style') || 'block'; } catch { return 'block'; }
}
export const STYLE = readStyle();
export const BLOCKY = STYLE === 'block';
export function setStyle(s) {
  try { localStorage.setItem('campus-style', s); } catch { /* 私密模式等情況，忽略 */ }
}

/* ---------- 材質圖 ---------- */

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shade = (hex, k) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
};

const S = 64;   // 每格 1 公尺 = 64 像素
function canvasTex(draw, seed = 1, size = S, { smooth = true } = {}) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  draw(ctx, rng(seed), size);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// 柔和的斑駁感：在底色上畫很多半透明小方塊（會繞到另一邊，所以貼起來沒有接縫）
function mottle(c, r, base, { n = 260, amt = 0.06, min = 3, max = 9, alpha = 0.35 } = {}) {
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  c.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    c.fillStyle = shade(base, 1 - amt + r() * amt * 2);
    const w = min + r() * (max - min), x = r() * S, y = r() * S;
    for (const [dx, dy] of [[0, 0], [-S, 0], [0, -S], [-S, -S]]) c.fillRect(x + dx, y + dy, w, w);
  }
  c.globalAlpha = 1;
}

const TEX = {};
function tex(name) {
  if (TEX[name]) return TEX[name];
  const make = {
    grass: () => canvasTex((c, r) => {
      mottle(c, r, '#6fae4f', { amt: 0.08, n: 320 });
      c.globalAlpha = 0.5;
      for (let i = 0; i < 160; i++) {          // 細小的草葉
        c.fillStyle = shade('#8fca63', 0.85 + r() * 0.3);
        c.fillRect(r() * S, r() * S, 1, 2 + r() * 3);
      }
      c.globalAlpha = 1;
    }, 11),
    // 石磚欄杆
    brick: () => canvasTex((c, r) => {
      mottle(c, r, '#bdb8ad', { amt: 0.05 });
      c.fillStyle = 'rgba(80,75,65,.45)';
      for (const y of [0, 16, 32, 48]) c.fillRect(0, y, S, 2);
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 16 : 0;
        for (let x = off; x < S + 32; x += 32) c.fillRect(x % S, row * 16, 2, 16);
      }
    }, 14),
    // 木地板：一公尺四片
    planks: () => canvasTex((c, r) => {
      for (let b = 0; b < 4; b++) {
        const base = shade('#c99c64', 0.93 + r() * 0.12);
        c.fillStyle = base; c.fillRect(0, b * 16, S, 16);
        c.globalAlpha = 0.18;
        for (let g = 0; g < 7; g++) { c.fillStyle = shade(base, 0.75); c.fillRect(0, b * 16 + 2 + r() * 12, S, 1); }
        c.globalAlpha = 1;
        c.fillStyle = 'rgba(90,60,30,.45)';
        c.fillRect(0, b * 16 + 15, S, 1);
        c.fillRect(((b * 23) % 48) + 8, b * 16, 1, 16);
      }
    }, 15),
    // 外牆：米色漆面（會再依大樓顏色微調）
    concrete: () => canvasTex((c, r) => {
      mottle(c, r, '#f4f1ea', { amt: 0.025, n: 200, min: 4, max: 14, alpha: 0.5 });
    }, 16),
    // 地磚：一公尺 2x2 塊，細縫
    tile: () => canvasTex((c, r) => {
      mottle(c, r, '#f7f6f2', { amt: 0.025, n: 160 });
      c.fillStyle = 'rgba(0,0,0,.10)';
      for (const v of [0, 32]) { c.fillRect(0, v, S, 1); c.fillRect(v, 0, 1, S); }
    }, 17),
    glass: () => canvasTex((c) => {
      const g = c.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, 'rgba(205,235,255,.55)'); g.addColorStop(1, 'rgba(150,200,235,.45)');
      c.fillStyle = g; c.fillRect(0, 0, S, S);
      c.fillStyle = 'rgba(255,255,255,.35)';
      c.beginPath(); c.moveTo(10, S); c.lineTo(S, 10); c.lineTo(S, 22); c.lineTo(22, S); c.fill();
      c.fillStyle = 'rgba(235,240,245,.95)';                  // 窗框
      c.fillRect(0, 0, S, 3); c.fillRect(0, S - 3, S, 3); c.fillRect(0, 0, 3, S); c.fillRect(S - 3, 0, 3, S);
      c.fillRect(S / 2 - 1, 0, 2, S);
    }, 18),
    log: () => canvasTex((c, r) => {
      mottle(c, r, '#73553a', { amt: 0.08 });
      c.fillStyle = 'rgba(40,25,10,.35)';
      for (let i = 0; i < 9; i++) c.fillRect(r() * S, 0, 2, S);
    }, 19),
    leaves: () => canvasTex((c, r) => {
      c.clearRect(0, 0, S, S);
      for (let i = 0; i < 230; i++) {
        c.fillStyle = shade('#4a9a40', 0.7 + r() * 0.5);
        const x = r() * S, y = r() * S, rad = 2 + r() * 5;
        for (const [dx, dy] of [[0, 0], [-S, 0], [0, -S], [-S, -S]]) { c.beginPath(); c.arc(x + dx, y + dy, rad, 0, Math.PI * 2); c.fill(); }
      }
    }, 20),
    track: () => canvasTex((c, r) => mottle(c, r, '#93414b', { amt: 0.06, n: 400, min: 1, max: 4 }), 21),
    wool: () => canvasTex((c, r) => mottle(c, r, '#f2f2f2', { amt: 0.04, n: 220 }), 22),
    // 磨石子（走廊、教室地板，依照片）：灰白底＋深淺碎石點
    terrazzo: () => canvasTex((c, r) => {
      mottle(c, r, '#d9d8d3', { amt: 0.03, n: 120 });
      for (let i = 0; i < 260; i++) { c.fillStyle = ['#8f8e8a', '#f7f7f4', '#b5b3ad', '#6f6e6a'][i % 4]; c.fillRect(r() * S, r() * S, 1 + r() * 1.6, 1 + r() * 1.6); }
    }, 25),
    // 屋頂：浪板
    roof: () => canvasTex((c, r) => {
      mottle(c, r, '#f0f0ee', { amt: 0.03 });
      for (let x = 0; x < S; x += 8) {
        const g = c.createLinearGradient(x, 0, x + 8, 0);
        g.addColorStop(0, 'rgba(0,0,0,.10)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.10)');
        c.fillStyle = g; c.fillRect(x, 0, 8, S);
      }
    }, 23),
    water: () => canvasTex((c, r) => {
      mottle(c, r, '#4a90c8', { amt: 0.08, n: 200 });
      c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) { const y = r() * S; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(20, y - 4, 44, y + 4, S, y); c.stroke(); }
    }, 24),
  }[name];
  return (TEX[name] = make());
}

/* ---------- 材質 ---------- */

const MATS = new Map();
/**
 * 取得材質。name 是材質種類，color 用來染色。
 * 簡約風時不貼圖，只用顏色。
 */
export function mat(name, color = '#ffffff', opts = {}) {
  const key = `${name}|${color}|${JSON.stringify(opts)}`;
  if (MATS.has(key)) return MATS.get(key);
  let m;
  if (name === 'glass') {
    m = new THREE.MeshLambertMaterial({
      map: BLOCKY ? tex('glass') : null, color: BLOCKY ? '#ffffff' : '#cfe8ff',
      transparent: true, opacity: BLOCKY ? 0.95 : 0.35, depthWrite: false, side: THREE.DoubleSide,
    });
  } else if (name === 'leaves') {
    m = new THREE.MeshLambertMaterial({ map: BLOCKY ? tex('leaves') : null, color: BLOCKY ? '#ffffff' : '#4f9a4a', alphaTest: 0.5, side: THREE.DoubleSide });
  } else {
    m = new THREE.MeshLambertMaterial({ map: BLOCKY ? tex(name) : null, color, ...opts });
  }
  MATS.set(key, m);
  return m;
}

/* ---------- 幾何：材質會依真實尺寸重複（1 格 = 1 公尺） ---------- */

export function blockBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];   // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}

/** 把同材質的方塊合併成一個網格，減少繪製次數 */
export class Batch {
  constructor() { this.list = new Map(); }
  add(material, geometry) {
    if (!this.list.has(material)) this.list.set(material, []);
    this.list.get(material).push(geometry);
    // 碰撞登記：app.js 在擺家具、蓋戶外設施時打開，記下每個方塊的範圍（之後算擋路、擋鏡頭）
    if (Batch.collector && !material.transparent) {
      geometry.computeBoundingBox();
      const b = geometry.boundingBox;
      Batch.collector.push({ x1: b.min.x, y1: b.min.y, z1: b.min.z, x2: b.max.x, y2: b.max.y, z2: b.max.z });
    }
  }
  box(material, w, h, d, x, y, z) {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    const g = blockBox(w, h, d);
    g.translate(x, y, z);
    this.add(material, g);
  }
  /** 材質整張貼滿每一面（黑板、電視螢幕這種一整張的圖） */
  plain(material, w, h, d, x, y, z) {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    this.add(material, g);
  }
  build(parent, { cast = true, receive = true } = {}) {
    const meshes = [];
    for (const [m, geos] of this.list) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), m);
      mesh.castShadow = cast && !m.transparent;
      mesh.receiveShadow = receive;
      parent.add(mesh);
      meshes.push(mesh);
      geos.forEach((g) => g.dispose());
    }
    this.list.clear();
    return meshes;
  }
}
Batch.collector = null;

// 合併靜止的物件（效能）：同一層樓、同一區（40 公尺一格）、外觀設定一樣（只有顏色不同）的方塊合成一個，
//   顏色改存在每個頂點上，看起來完全一樣；一張畫面要下的繪圖指令從上千次降到幾百次，學校的內顯電腦才跑得順。
//   分區合併是為了保留「畫面外的不畫」：整層樓黏成一大塊的話，轉頭背對的東西也會每張都畫。
//   呼叫的人負責挑「放著就不會再動」的物件（會動、可以點、半透明、有 userData 標記的都不要傳進來）。
const MERGED_MATS = new Map();
export function mergeStatic(meshes, target, cell = 40) {
  const bins = new Map(), bb = new THREE.Box3(), c = new THREE.Vector3();
  for (const o of meshes) {
    const m = o.material, g = o.geometry;
    o.updateMatrix();
    if (!g.boundingBox) g.computeBoundingBox();
    bb.copy(g.boundingBox).applyMatrix4(o.matrix).getCenter(c);
    const look = [m.map?.uuid ?? '-', m.side, m.alphaTest, m.emissive.getHex(), m.emissiveMap?.uuid ?? '-', m.fog, m.flatShading,
      m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.depthTest, m.depthWrite, o.castShadow, o.receiveShadow, o.renderOrder].join('|');
    const key = `${look}|${Math.floor(c.x / cell)},${Math.floor(c.z / cell)}`;
    if (!bins.has(key)) bins.set(key, { look, list: [] });
    bins.get(key).list.push(o);
  }
  let made = 0, removed = 0;
  for (const { look, list } of bins.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      g.clearGroups(); g.morphAttributes = {};
      g.applyMatrix4(o.matrix);
      const n = g.attributes.position.count;
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      const col = new Float32Array(n * 3), { r, g: gr, b } = o.material.color;   // 材質顏色（線性色彩空間）直接搬到頂點
      for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = gr; col[i * 3 + 2] = b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;                                    // 頂點資料格式對不上就維持原樣
    let mat = MERGED_MATS.get(look);
    if (!mat) { mat = list[0].material.clone(); mat.color.set('#ffffff'); mat.vertexColors = true; MERGED_MATS.set(look, mat); }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; mesh.renderOrder = list[0].renderOrder;
    target.add(mesh); made++;
    for (const o of list) { o.removeFromParent(); removed++; }
  }
  return { made, removed };
}

/** 可以互動的設施（籃框、溜滑梯）：蓋場景時登記，app.js 再做互動。座標都是世界座標（公尺） */
export const SPOTS = [];

/* ---------- 方塊人（學生角色，自己設計的造型） ---------- */

const SKIN = '#f1c27d', HAIR = '#2f2116', HAIR2 = '#463222';

// 臉（16x16 像素）：男生短髮、女生有瀏海和腮紅
function faceTexture(gender) {
  return canvasTex((c) => {
    c.fillStyle = SKIN; c.fillRect(0, 0, 16, 16);
    c.fillStyle = HAIR;
    if (gender === 'girl') {
      c.fillRect(0, 0, 16, 4); c.fillRect(0, 4, 2, 10); c.fillRect(14, 4, 2, 10);
      c.fillRect(2, 4, 3, 1); c.fillRect(7, 4, 4, 1); c.fillRect(12, 4, 2, 2);     // 瀏海
    } else {
      c.fillRect(0, 0, 16, 3); c.fillRect(0, 3, 1, 4); c.fillRect(15, 3, 1, 4);
      c.fillRect(1, 3, 4, 1); c.fillRect(9, 3, 5, 1);
    }
    c.fillStyle = '#ffffff'; c.fillRect(3, 8, 3, 2); c.fillRect(10, 8, 3, 2);       // 眼白
    c.fillStyle = '#2b3f6b'; c.fillRect(4, 8, 2, 2); c.fillRect(10, 8, 2, 2);       // 眼珠
    if (gender === 'girl') {
      c.fillStyle = HAIR; c.fillRect(3, 7, 3, 1); c.fillRect(10, 7, 3, 1);          // 睫毛
      c.fillStyle = '#f2a0a0'; c.fillRect(2, 11, 2, 1); c.fillRect(12, 11, 2, 1);   // 腮紅
      c.fillStyle = '#d0605a'; c.fillRect(7, 12, 2, 1);
    } else {
      c.fillStyle = HAIR; c.fillRect(3, 6, 3, 1); c.fillRect(10, 6, 3, 1);          // 眉毛
      c.fillStyle = '#b8614a'; c.fillRect(6, 12, 4, 1);
    }
  }, gender === 'girl' ? 32 : 30, 16, { smooth: false });
}
function hairTexture(gender, side) {
  return canvasTex((c) => {
    c.fillStyle = HAIR; c.fillRect(0, 0, 16, 16);
    c.fillStyle = HAIR2; c.fillRect(2, 2, 4, 1); c.fillRect(9, 5, 4, 1); c.fillRect(4, 10, 3, 1);
    if (side && gender !== 'girl') { c.fillStyle = SKIN; c.fillRect(0, 7, 16, 9); c.fillStyle = '#e0ac6a'; c.fillRect(6, 9, 3, 3); }  // 男生側面露出耳朵
  }, 33, 16, { smooth: false });
}

// 上衣前 / 後片貼圖（寬 0.46 × 高 0.6）
function shirtTexture(front) {
  const cv = document.createElement('canvas');
  cv.width = 184; cv.height = 240;
  const c = cv.getContext('2d'), w = 184, h = 240;
  c.fillStyle = '#d42a2a'; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(0,0,0,.05)';
  for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);           // 運動布料細紋
  c.fillStyle = '#9ea2a8';
  const band = 22, sideW = 22;
  for (const sgn of [-1, 1]) {
    // 從領口（中間附近）斜到腋下（外側約 1/3 高），再沿側邊往下
    const x0 = w / 2 + sgn * 34, x1 = sgn < 0 ? 0 : w;
    c.beginPath();
    c.moveTo(x0, 0); c.lineTo(x0 + sgn * band, 0);
    c.lineTo(x1, h * 0.28);
    c.lineTo(x1, h); c.lineTo(x1 - sgn * sideW, h);
    c.lineTo(x1 - sgn * sideW, h * 0.3 + band);
    c.closePath(); c.fill();
  }
  if (front) {
    // 左胸（看的人的右邊）白色名牌：校徽 + 班級
    const px = w * 0.6, py = 30;
    c.fillStyle = '#ffffff'; c.fillRect(px, py, 44, 30);
    c.strokeStyle = '#c22'; c.lineWidth = 2; c.strokeRect(px + 2, py + 2, 40, 26);
    c.fillStyle = '#3a9a4a'; c.beginPath(); c.arc(px + 11, py + 15, 7, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c22'; c.fillRect(px + 21, py + 9, 18, 3); c.fillRect(px + 21, py + 16, 18, 3);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 校隊隊服（圓領 T 恤，依使用者提供的照片；都不印號碼）
//   籃球隊：男生紅底白字；女生同款，紅底白字、黑底橘字或白底藍字。左胸白色橢圓「Xi Kou」灌籃標誌，背後書法「韌性」＋Basketball 半顆球
//   直笛隊：紫色。正面一隻抱著直笛的米白色小熊，背後圓形徽章（兩支交叉的直笛、態度／責任／榮譽、看樂譜的小孩）＋「溪口音樂校隊精神」
const TEES = {
  basketball: { bg: '#d7182a', fg: '#ffffff', draw: basketballPrint },
  'basketball-black': { bg: '#1c1c1f', fg: '#f28a1e', draw: basketballPrint },
  'basketball-white': { bg: '#f2f2ee', fg: '#1f5fbf', draw: basketballPrint },
  recorder: { bg: '#4b2486', fg: '#efe6d4', ink: '#1f1d2b', draw: recorderPrint },
  dance: { bg: '#f6dde3', fg: '#d6202a', ink: '#141414', draw: dancePrint },
  swimteam: { bg: '#1b8fd2', fg: '#f4b41f', ink: '#141414', trim: '#123f86', draw: swimPrint },
  pe: { bg: '#f6f6f3', fg: '#ffffff', draw: () => {} },          // 運動會的白色 T 恤（拔河）：素面，配黑色短褲
};
//   游泳隊：藍色（淺色多邊形、亮點、下襬比較深），深藍圓領和袖口。左胸圓形「SWIMMING TEAM」鯊魚徽章，
//           背後黃色咧嘴大笑的鯊魚衝浪花＋書法「溪口泳隊」（「泳」是黃色，黑字描白邊）
function swimShark(c, x, y, s, { fg, ink }) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = ink; c.lineWidth = 2.5;
  c.fillStyle = fg;
  c.beginPath(); c.moveTo(-6, -20); c.lineTo(6, -38); c.lineTo(14, -18); c.closePath(); c.fill(); c.stroke();   // 背鰭
  c.beginPath(); c.moveTo(34, -2); c.lineTo(56, -18); c.lineTo(50, 2); c.lineTo(58, 16); c.closePath(); c.fill(); c.stroke();   // 尾巴
  c.beginPath(); c.ellipse(0, 0, 40, 22, 0, 0, Math.PI * 2); c.fill(); c.stroke();   // 身體
  // 咧嘴大笑：白色嘴巴＋一排鋸齒牙
  c.fillStyle = '#ffffff';
  c.beginPath(); c.moveTo(-30, -2); c.quadraticCurveTo(-4, 4, 22, -4); c.quadraticCurveTo(4, 26, -30, -2); c.closePath(); c.fill(); c.stroke();
  c.lineWidth = 1.5; c.beginPath();
  for (let i = 0; i <= 8; i++) { const t = i / 8, px = -28 + t * 48; c.lineTo(px, (i % 2 ? 8 : 2) + Math.sin(t * Math.PI) * 4); }
  c.stroke();
  c.fillStyle = ink; c.beginPath(); c.ellipse(-12, -10, 4, 3, -0.3, 0, Math.PI * 2); c.fill();   // 眼睛（瞇瞇眼）
  c.lineWidth = 2.5; c.beginPath(); c.moveTo(-20, -16); c.lineTo(-6, -14); c.stroke();               // 眉毛
  c.restore();
}
function swimPrint(c, w, front, P) {
  const { fg, ink } = P;
  // 底：上亮下深的藍、淺色多邊形、星星亮點
  const gr = c.createLinearGradient(0, 0, 0, 240);
  gr.addColorStop(0, '#2a9be0'); gr.addColorStop(0.7, '#1683c8'); gr.addColorStop(1, '#0c5aa6');
  c.fillStyle = gr; c.fillRect(0, 0, w, 240);
  c.fillStyle = 'rgba(255,255,255,.09)';
  for (const pts of [[[0, 20], [70, 0], [40, 90]], [[w, 30], [120, 90], [w, 140]], [[10, 160], [90, 200], [0, 240]], [[100, 170], [w, 210], [140, 240]]]) {
    c.beginPath(); pts.forEach(([px, py]) => c.lineTo(px, py)); c.closePath(); c.fill();
  }
  c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 0.8;
  for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(0, 120 + i * 6); c.bezierCurveTo(w * 0.4, 90 + i * 8, w * 0.6, 160 + i * 5, w, 110 + i * 7); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,.8)';
  for (const [px, py] of [[30, 40], [150, 24], [120, 120], [40, 140], [90, 210], [160, 180], [20, 200]]) c.fillRect(px, py, 2, 2);
  if (front) {
    // 左胸（看的人的右邊）圓形徽章
    const cx = w * 0.7, cy = 56, r = 20;
    c.fillStyle = '#1d4f9a'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.stroke();
    swimShark(c, cx, cy + 2, 0.34, P);
    c.fillStyle = '#ffffff'; c.font = '700 6px "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('SWIMMING', cx, cy - 12); c.fillText('TEAM', cx, cy + 14);
  } else {
    swimShark(c, w * 0.58, 70, 0.95, P);
    // 浪花
    c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(w * 0.22, 100); c.quadraticCurveTo(w * 0.5, 84, w * 0.86, 100); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.moveTo(w * 0.3, 108); c.quadraticCurveTo(w * 0.55, 96, w * 0.8, 108); c.stroke();
    // 書法「溪口泳隊」：黑字描白邊，「泳」黃色
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.font = '900 44px "DFKai-SB", "BiauKai", "標楷體", "KaiTi", "STKaiti", serif';
    for (const [ch, x, y, col] of [['溪', w * 0.2, 122, ink], ['口', w * 0.44, 118, ink], ['泳', w * 0.54, 158, fg], ['隊', w * 0.8, 146, ink]]) {
      c.lineWidth = 5; c.strokeStyle = '#ffffff'; c.strokeText(ch, x, y);
      c.fillStyle = col; c.fillText(ch, x, y);
    }
  }
}
//   舞蹈隊：淡粉紅色。左胸紅色草寫「Dance」（深色描邊），背後黑色書法「舞」＋跳芭蕾的女孩剪影＋紅色彩帶
function dancePrint(c, w, front, { fg, ink }) {
  c.lineCap = c.lineJoin = 'round';
  if (front) {
    c.save(); c.translate(w * 0.68, 60); c.rotate(-0.06);
    c.font = 'italic 700 22px "Segoe Script", "Brush Script MT", "Comic Sans MS", cursive'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = '#3a1418'; c.strokeText('Dance', 0, 0);
    c.fillStyle = fg; c.fillText('Dance', 0, 0);
    c.restore();
  } else {
    // 紅色彩帶：右上兩道捲起來，再一路往左下拖
    c.strokeStyle = fg; c.lineWidth = 7;
    c.beginPath(); c.moveTo(w * 0.78, 70); c.bezierCurveTo(w * 0.62, 40, w * 0.66, 18, w * 0.8, 26); c.stroke();
    c.beginPath(); c.moveTo(w * 0.86, 62); c.bezierCurveTo(w * 0.7, 76, w * 0.7, 100, w * 0.82, 104); c.stroke();
    c.beginPath(); c.moveTo(w * 0.74, 118); c.bezierCurveTo(w * 0.7, 140, w * 0.86, 140, w * 0.78, 120); c.stroke();
    c.lineWidth = 9;
    c.beginPath(); c.moveTo(w * 0.86, 108); c.bezierCurveTo(w * 0.9, 150, w * 0.6, 190, w * 0.2, 196); c.stroke();
    // 書法「舞」
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 108px "DFKai-SB", "BiauKai", "標楷體", "KaiTi", "STKaiti", serif';
    c.fillText('舞', w * 0.42, 118);
    // 芭蕾女孩剪影（站在「舞」右下，雙手往上舉、蓬蓬裙、單腳踮起）
    const x = w * 0.6, y = 112;
    c.strokeStyle = c.fillStyle = ink;
    c.beginPath(); c.arc(x, y - 22, 5, 0, Math.PI * 2); c.fill();
    c.lineWidth = 3; c.beginPath(); c.moveTo(x - 2, y - 14); c.quadraticCurveTo(x - 16, y - 26, x - 12, y - 36); c.stroke();
    c.beginPath(); c.moveTo(x + 2, y - 14); c.quadraticCurveTo(x + 14, y - 30, x + 20, y - 26); c.stroke();
    c.lineWidth = 5; c.beginPath(); c.moveTo(x, y - 16); c.lineTo(x, y + 2); c.stroke();
    c.beginPath(); c.ellipse(x, y + 4, 15, 5, 0, 0, Math.PI * 2); c.fill();   // 蓬蓬裙
    c.lineWidth = 2.5; c.beginPath(); c.moveTo(x, y + 6); c.lineTo(x + 1, y + 40); c.stroke();
    c.beginPath(); c.moveTo(x, y + 8); c.lineTo(x - 10, y + 20); c.lineTo(x - 2, y + 26); c.stroke();
  }
}
function basketballPrint(c, w, front, { fg }) {
  c.strokeStyle = c.fillStyle = fg; c.lineCap = c.lineJoin = 'round';
  if (front) {
    const cx = w * 0.66, cy = 64;
    c.lineWidth = 3.5; c.beginPath(); c.ellipse(cx, cy, 34, 23, -0.12, 0, Math.PI * 2); c.stroke();
    c.font = 'italic 700 13px "Comic Sans MS", "Segoe Print", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('Xi Kou', cx - 9, cy + 1);
    // 灌籃的人（剪影）：手往上伸到橢圓頂端
    c.beginPath(); c.arc(cx + 21, cy - 11, 3.6, 0, Math.PI * 2); c.fill();
    c.lineWidth = 5; c.beginPath(); c.moveTo(cx + 20, cy - 6); c.lineTo(cx + 18, cy + 6); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.moveTo(cx + 21, cy - 5); c.lineTo(cx + 29, cy - 22); c.stroke();
    c.beginPath(); c.moveTo(cx + 19, cy - 4); c.lineTo(cx + 12, cy + 3); c.stroke();
    c.beginPath(); c.moveTo(cx + 18, cy + 6); c.lineTo(cx + 13, cy + 17); c.lineTo(cx + 9, cy + 15); c.stroke();
    c.beginPath(); c.moveTo(cx + 18, cy + 6); c.lineTo(cx + 27, cy + 13); c.lineTo(cx + 32, cy + 19); c.stroke();
  } else {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 66px "DFKai-SB", "BiauKai", "標楷體", "KaiTi", "STKaiti", serif';
    c.fillText('韌', w * 0.42, 100); c.fillText('性', w * 0.42, 172);
    // 右上：半顆籃球＋斜斜的 Basketball
    const bx = w * 0.7, by = 46;
    c.lineWidth = 3; c.beginPath(); c.arc(bx, by, 19, Math.PI * 0.95, Math.PI * 2.3); c.stroke();
    c.beginPath(); c.moveTo(bx - 19, by); c.lineTo(bx + 19, by); c.stroke();
    c.beginPath(); c.moveTo(bx, by - 19); c.quadraticCurveTo(bx + 9, by, bx + 3, by + 18); c.stroke();
    c.save(); c.translate(w * 0.58, 70); c.rotate(0.38);
    c.font = 'italic 700 12px "Comic Sans MS", "Segoe Print", sans-serif'; c.fillText('Basketball', 0, 0);
    c.restore();
  }
}
// 一支直笛（中心 x, y、長 len、角度 a）：米白色管身、黑色吹口和指孔
function recorderShape(c, x, y, len, a, { fg, ink }, wid = 13) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.fillStyle = fg; c.strokeStyle = ink; c.lineWidth = 2;
  c.beginPath(); c.rect(-wid / 2, -len / 2, wid, len); c.fill(); c.stroke();
  c.fillStyle = ink;
  c.fillRect(-wid / 2, -len / 2, wid, len * 0.12);                                       // 吹口
  for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(0, -len * 0.12 + i * len * 0.09, wid * 0.22, 0, Math.PI * 2); c.fill(); }
  c.fillRect(-wid / 2, len * 0.36, wid, 3);
  c.restore();
}
function recorderPrint(c, w, front, P) {
  const { fg, ink } = P;
  c.lineCap = c.lineJoin = 'round';
  if (front) {
    // 抱著直笛的小熊
    c.fillStyle = fg; c.strokeStyle = ink; c.lineWidth = 2.5;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(w / 2 + s * 38, 52, 14, 0, Math.PI * 2); c.fill(); c.stroke(); }   // 耳朵
    c.beginPath(); c.ellipse(w / 2, 172, 52, 56, 0, 0, Math.PI * 2); c.fill(); c.stroke();                         // 身體
    c.beginPath(); c.ellipse(w / 2, 86, 50, 40, 0, 0, Math.PI * 2); c.fill(); c.stroke();                          // 頭
    for (const s of [-1, 1]) {                                                                                     // 耳朵裡的三角形
      c.beginPath(); c.moveTo(w / 2 + s * 44, 48); c.lineTo(w / 2 + s * 32, 46); c.lineTo(w / 2 + s * 34, 58); c.closePath(); c.stroke();
    }
    c.fillStyle = ink;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(w / 2 + s * 17, 84, 5.5, 0, Math.PI * 2); c.fill(); }           // 眼睛
    c.beginPath(); c.moveTo(w / 2 - 6, 96); c.lineTo(w / 2 + 6, 96); c.lineTo(w / 2, 104); c.closePath(); c.stroke();   // 嘴巴
    c.lineWidth = 1.5;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(w / 2 + s * (30 + i * 3), 92); c.lineTo(w / 2 + s * (28 + i * 3), 98); c.stroke(); }   // 腮紅
    recorderShape(c, w / 2 + 6, 186, 76, 0.85, P, 12);
    c.lineWidth = 2.5; c.strokeStyle = ink;
    c.beginPath(); c.arc(w / 2 - 22, 168, 11, 0.2, Math.PI * 1.1); c.stroke();                                    // 兩隻手
    c.beginPath(); c.arc(w / 2 + 26, 162, 11, -0.6, Math.PI * 0.9); c.stroke();
  } else {
    // 圓形徽章：兩支交叉的直笛、三個圖示（態度／責任／榮譽）、看樂譜的小孩
    const cx = w / 2, cy = 100, r = 70;
    c.fillStyle = fg; c.strokeStyle = ink; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(cx, cy, r - 6, 0, Math.PI * 2); c.stroke();
    recorderShape(c, cx, cy + 4, 130, -0.62, P, 17);
    recorderShape(c, cx, cy + 4, 130, 0.62, P, 17);
    c.fillStyle = fg; c.strokeStyle = ink; c.lineWidth = 2;
    for (const [x, y] of [[cx, cy - 46], [cx - 44, cy - 2], [cx + 44, cy - 2]]) { c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.fill(); c.stroke(); }
    c.fillStyle = ink;
    c.beginPath(); c.moveTo(cx - 52, cy + 6); c.lineTo(cx - 44, cy - 10); c.lineTo(cx - 36, cy + 6); c.fill();      // 山（態度）
    c.fillRect(cx - 5, cy - 52, 10, 12);                                                                            // 拳頭（責任）
    c.beginPath(); c.arc(cx + 44, cy - 4, 6, 0, Math.PI * 2); c.fill(); c.fillRect(cx + 40, cy + 1, 3, 9); c.fillRect(cx + 45, cy + 1, 3, 9);   // 獎章（榮譽）
    c.font = '700 10px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('責任', cx, cy - 26); c.fillText('態度', cx - 44, cy - 22); c.fillText('榮譽', cx + 44, cy - 22);
    c.fillStyle = fg; c.beginPath(); c.arc(cx, cy + 42, 9, 0, Math.PI * 2); c.fill(); c.stroke();                 // 小孩的頭
    c.fillRect(cx - 14, cy + 51, 28, 18); c.strokeRect(cx - 14, cy + 51, 28, 18); c.beginPath(); c.moveTo(cx, cy + 51); c.lineTo(cx, cy + 69); c.stroke();   // 樂譜
    c.fillStyle = fg; c.font = '900 14px "DFKai-SB", "標楷體", "Noto Serif TC", serif';
    c.fillText('溪口音樂校隊精神', cx, cy + r + 16);
  }
}
const teeTexCache = {};
function teeTexture(kind, front) {
  return (teeTexCache[kind + front] ||= (() => {
    const P = TEES[kind], cv = document.createElement('canvas'), S = 2, w = 184;
    cv.width = w * S; cv.height = 240 * S;
    const c = cv.getContext('2d');
    c.scale(S, S);
    c.fillStyle = P.bg; c.fillRect(0, 0, w, 240);
    c.fillStyle = 'rgba(0,0,0,.05)';
    for (let y = 0; y < 240; y += 4) c.fillRect(0, y, w, 1);             // 排汗布細紋
    P.draw(c, w, front, P);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })());
}

/** 選角色畫面的服裝按鈕：key → [中文, English]（泳裝是游泳小遊戲自動換的，不在這裡）；
 *  籃球隊女生有三款（BB_GIRL，也可以穿男生的紅色款），男生只有紅色那款 */
export const OUTFITS = { uniform: ['制服', 'Uniform'], basketball: ['籃球隊', 'Basketball team'], recorder: ['直笛隊', 'Recorder team'], dance: ['舞蹈隊', 'Dance team'], swimteam: ['游泳隊', 'Swim team'],
  santa: ['🎅 耶誕老公公', 'Santa'], reindeer: ['🦌 麋鹿', 'Reindeer'], snowman: ['⛄ 雪人', 'Snowman'], xmastree: ['🎄 耶誕樹', 'Christmas tree'] };
// 節慶服裝（12-11）：在制服的方塊上換顏色，再加帽子、鬍子、鹿角這些小方塊；線上同學也看得到（服裝名稱照樣用 o 傳）
//   角色選單只在 XMAS_ON（event-dates.js，到 2027/01/04 0:00）時列出來，過期後穿著的人自動換回制服（app.js）
export const COSTUMES = ['santa', 'reindeer', 'snowman', 'xmastree'];
export const BB_GIRL = { red: ['紅底白字', 'Red & white'], black: ['黑底橘字', 'Black & orange'], white: ['白底藍字', 'White & blue'] };
/** 實際穿哪一套（女生的籃球隊要看選哪一款） */
export const outfitFor = (o, gender, bbGirl = 'black') => (o === 'basketball' && gender === 'girl' && bbGirl !== 'red' ? `basketball-${bbGirl in BB_GIRL ? bbGirl : 'black'}` : o);

/**
 * 方塊學生。gender: 'boy' | 'girl'
 * 制服：紅色 polo 衫（灰色斜條與側片、左胸名牌）＋ 黑色運動短褲（灰色側條）＋ 白襪
 */
export function makeBlockPerson(gender = 'boy') {
  const g = new THREE.Group();
  const cloth = (color) => new THREE.MeshLambertMaterial({ map: BLOCKY ? tex('wool') : null, color });
  const skin = new THREE.MeshLambertMaterial({ color: SKIN });
  const polo = cloth('#d32f2f'), collar = cloth('#b72525'), white = cloth('#ffffff');
  const trim = cloth('#8b8f96');   // 灰色滾邊（依學校制服照片）
  const shorts = cloth('#1c1c1f'), sock = cloth('#f4f4f4');
  const shoe = new THREE.MeshLambertMaterial({ color: '#2a2a2a' });
  const hair = new THREE.MeshLambertMaterial({ map: hairTexture(gender, false) });
  const hairSide = new THREE.MeshLambertMaterial({ map: hairTexture(gender, true) });
  const face = new THREE.MeshLambertMaterial({ map: faceTexture(gender) });
  // 換裝：swim＝泳裝（游泳小遊戲用，保守款：男生短袖水母衣＋短泳褲、女生連身泳裝，深藍色）；其他＝校隊隊服（TEES）
  const navy = cloth('#1d2b57'), girl = gender === 'girl';
  const outfit = [];                                         // [方塊, 制服材質, { 服裝: 材質（null＝藏起來；沒寫＝跟制服一樣） }]
  const dress = (mesh, alt) => { outfit.push([mesh, mesh.material, alt]); return mesh; };
  const teeKinds = girl ? ['basketball', 'basketball-black', 'basketball-white', 'recorder', 'dance', 'swimteam', 'pe'] : ['basketball', 'recorder', 'dance', 'swimteam', 'pe'];
  const teeSide = Object.fromEntries(teeKinds.map((k) => [k, cloth(TEES[k].bg)]));
  const teeTrim = Object.fromEntries(teeKinds.map((k) => [k, TEES[k].trim ? cloth(TEES[k].trim) : null]));   // 圓領、袖口另外一個顏色（游泳隊）
  const tees = (f) => Object.fromEntries(teeKinds.map((k) => [k, f(k)]));   // 每一套隊服各用什麼材質
  // swim(方塊, 泳裝材質, 隊服材質)：隊服材質可以是 (k) => 材質；沒給＝穿隊服時跟制服一樣
  const swim = (mesh, m, tee) => dress(mesh, { swim: m, ...(tee === undefined ? {} : tees(typeof tee === 'function' ? tee : () => tee)) });

  const box = (parent, w, h, d, m, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const pivot = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); return p; };
  // 節慶服裝：cos(方塊, { 服裝: 材質（null＝藏起來） })＝穿那套時換掉；extra(服裝, 方塊)＝只有穿那套時才出現
  const cosList = [], extras = [];
  const cos = (mesh, map) => { cosList.push([mesh, map]); return mesh; };
  const hideAll = (mesh) => cos(mesh, Object.fromEntries(COSTUMES.map((k) => [k, null])));
  const C = { red: cloth('#c8202a'), fur: cloth('#f6f3ee'), black: cloth('#1a1a1c'), gold: cloth('#e8b923'),
    brown: cloth('#8a5a35'), tan: cloth('#e0c09a'), hoof: cloth('#4a2f1c'), antler: cloth('#c9a16a'), nose: cloth('#e0242c'),
    snow: cloth('#f4f6fa'), tree: cloth('#2f8f45'), tree2: cloth('#3fae56'), trunk: cloth('#7a4f2c'), star: cloth('#ffd23f'), blue: cloth('#3a7bd5'), coal: cloth('#26262a'), carrot: cloth('#f08a24'), scarf: cloth('#d32f2f'), green: cloth('#2e8b4f') };
  const extra = (kind, w, h, d, m, x, y, z) => { const b = box(g, w, h, d, m, x, y, z); extras.push([b, kind]); return b; };
  const body3 = (santa, reindeer, snowman, xmastree = reindeer === null ? null : C.tree) => ({ santa, reindeer, snowman, xmastree });

  // 頭：前面（-Z）是臉
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), [hairSide, hairSide, hair, skin, hair, face]);
  head.position.set(0, 1.55, 0); head.castShadow = true; g.add(head);
  if (gender === 'girl') {
    const noHood = { reindeer: null, xmastree: null };                    // 麋鹿裝戴帽兜，長髮收進去
    cos(box(g, 0.48, 0.52, 0.1, hair, 0, 1.42, 0.25), noHood);          // 披肩長髮
    cos(box(g, 0.08, 0.36, 0.3, hair, -0.24, 1.42, 0.06), noHood);      // 兩側頭髮
    cos(box(g, 0.08, 0.36, 0.3, hair, 0.24, 1.42, 0.06), noHood);
    hideAll(box(g, 0.12, 0.08, 0.06, cloth('#ff5c8a'), 0.17, 1.74, -0.2));   // 髮夾（戴帽子時拿掉）
  }

  // 上衣：紅色 polo（依學校制服照片）
  //   前後片：灰色斜條從領口斜到腋下，再沿兩側一路往下；左胸白色名牌
  //   側面：灰色；袖子：全紅，左袖有綠色小校徽
  const shirtFront = new THREE.MeshLambertMaterial({ map: shirtTexture(true) });
  const shirtBack = new THREE.MeshLambertMaterial({ map: shirtTexture(false) });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.6, 0.26), [trim, trim, polo, polo, shirtBack, shirtFront]);   // +x -x +y -y +z(背) -z(胸)
  torso.position.set(0, 1.0, 0); torso.castShadow = true; g.add(torso);
  swim(torso, navy, (k) => [teeSide[k], teeSide[k], teeSide[k], teeSide[k],
    new THREE.MeshLambertMaterial({ map: teeTexture(k, false) }), new THREE.MeshLambertMaterial({ map: teeTexture(k, true) })]);
  cos(torso, body3(C.red, C.brown, C.snow));
  // 隊服是圓領 T 恤：polo 領、門襟、鈕扣都拿掉
  hideAll(swim(box(g, 0.44, 0.07, 0.28, collar, 0, 1.28, 0), null, null));             // 領子
  hideAll(swim(box(g, 0.45, 0.02, 0.285, trim, 0, 1.31, 0), null, null));              // 領子上緣灰邊
  hideAll(swim(box(g, 0.06, 0.15, 0.02, collar, 0, 1.17, -0.135), null, null));        // 門襟
  hideAll(swim(box(g, 0.025, 0.025, 0.02, collar, 0, 1.2, -0.147), null, null));       // 鈕扣（同色）
  hideAll(swim(box(g, 0.025, 0.025, 0.02, collar, 0, 1.13, -0.147), null, null));
  cos(dress(box(g, 0.47, 0.03, 0.27, polo, 0, 1.3, 0), { swim: null, uniform: null, ...tees((k) => teeTrim[k] || teeSide[k]) }), body3(C.fur, C.brown, null));   // 圓領（只有隊服有；耶誕裝是白毛領）

  // 手臂：短袖（全紅）＋ 手臂（膚色）；左袖綠色小校徽
  const arm = (side) => {
    const p = pivot(side * 0.33, 1.3);
    cos(swim(box(p, 0.2, 0.22, 0.22, polo, 0, -0.11, 0), girl ? skin : navy, (k) => teeSide[k]), body3(C.red, C.brown, C.snow, C.tree2));   // 連身泳裝露手臂；水母衣是短袖
    if (side === -1) hideAll(swim(box(p, 0.01, 0.06, 0.06, cloth('#2e9e4f'), -0.105, -0.08, 0), null, null));   // 校徽
    dress(box(p, 0.21, 0.05, 0.23, polo, 0, -0.195, 0), { swim: null, uniform: null, ...tees((k) => teeTrim[k]) });   // 袖口深色滾邊
    cos(box(p, 0.16, 0.36, 0.18, skin, 0, -0.4, 0), body3(C.red, C.brown, C.snow, C.tree2));   // 節慶服裝是長袖
    cos(box(p, 0.17, 0.1, 0.19, skin, 0, -0.62, 0), body3(C.black, C.hoof, C.scarf, C.red));   // 手套：黑手套、深棕蹄、紅手套
    const cuff = box(p, 0.18, 0.05, 0.2, C.fur, 0, -0.55, 0); extras.push([cuff, 'santa']);   // 耶誕裝袖口白毛
    return p;
  };
  const armL = arm(-1), armR = arm(1);

  // 黑色運動短褲（含腰部）＋ 腿 ＋ 白襪 ＋ 鞋子
  cos(swim(box(g, 0.47, 0.14, 0.27, shorts, 0, 0.71, 0), navy), body3(C.red, C.brown, C.snow));
  const leg = (side) => {
    const p = pivot(side * 0.12, 0.7);
    cos(swim(box(p, 0.22, 0.26, 0.23, shorts, 0, -0.13, 0), girl ? skin : navy), body3(C.red, C.brown, C.snow, C.trunk));   // 短泳褲；連身泳裝只到腰下
    hideAll(swim(box(p, 0.02, 0.24, 0.23, trim, side * 0.115, -0.13, 0), null));    // 側邊灰條
    const k = new THREE.Group(); k.position.set(0, -0.26, 0); p.add(k);     // 膝蓋（坐下時小腿往下彎；平常不轉，跟以前一樣）
    cos(box(k, 0.18, 0.24, 0.19, skin, 0, -0.12, 0), body3(C.red, C.brown, C.snow, C.trunk));   // 節慶服裝是長褲；耶誕樹是咖啡色樹幹
    cos(swim(box(k, 0.19, 0.08, 0.2, sock, 0, -0.28, 0), skin), body3(C.black, C.hoof, C.snow, C.trunk));                  // 游泳打赤腳；耶誕老公公黑靴
    cos(swim(box(k, 0.21, 0.09, 0.27, shoe, 0, -0.36, -0.03), skin), body3(C.black, C.hoof, C.coal, C.red));
    p.userData.shin = k;
    return p;
  };
  const legL = leg(-1), legR = leg(1);

  // 🎅 耶誕老公公：紅帽（白毛邊、白球）、白鬍子、前襟白毛、黑腰帶金扣
  const F = -0.245;   // 臉的前面
  extra('santa', 0.5, 0.08, 0.5, C.fur, 0, 1.8, 0);
  extra('santa', 0.42, 0.14, 0.42, C.red, 0, 1.91, 0.01);
  extra('santa', 0.28, 0.12, 0.28, C.red, 0, 2.02, 0.06);
  extra('santa', 0.16, 0.1, 0.16, C.red, 0, 2.1, 0.16);
  extra('santa', 0.12, 0.12, 0.12, C.fur, 0, 2.08, 0.27);
  extra('santa', 0.46, 0.17, 0.05, C.fur, 0, 1.36, F);           // 鬍子（蓋住嘴巴和下巴）
  extra('santa', 0.3, 0.05, 0.06, C.fur, 0, 1.455, F - 0.005);   // 八字鬍
  extra('santa', 0.05, 0.22, 0.14, C.fur, -0.235, 1.5, -0.17);    // 兩邊鬢角（只在臉頰前段）
  extra('santa', 0.05, 0.22, 0.14, C.fur, 0.235, 1.5, -0.17);
  extra('santa', 0.32, 0.12, 0.05, C.fur, 0, 1.24, F + 0.02);    // 鬍子下緣（垂到胸口）
  extra('santa', 0.09, 0.5, 0.01, C.fur, 0, 0.98, -0.135);        // 前襟白毛
  extra('santa', 0.48, 0.08, 0.28, C.black, 0, 0.8, 0);          // 腰帶
  extra('santa', 0.11, 0.08, 0.01, C.gold, 0, 0.8, -0.145);
  // 🦌 麋鹿：連帽（耳朵、鹿角）、紅鼻子、淺色肚子、小尾巴
  extra('reindeer', 0.5, 0.06, 0.5, C.brown, 0, 1.8, 0);         // 帽兜
  extra('reindeer', 0.5, 0.48, 0.04, C.brown, 0, 1.56, 0.25);
  extra('reindeer', 0.03, 0.48, 0.5, C.brown, -0.245, 1.56, 0);
  extra('reindeer', 0.03, 0.48, 0.5, C.brown, 0.245, 1.56, 0);
  for (const sd of [-1, 1]) {
    extra('reindeer', 0.05, 0.22, 0.05, C.antler, sd * 0.13, 1.93, 0.02);
    extra('reindeer', 0.12, 0.05, 0.05, C.antler, sd * 0.2, 1.96, 0.02);
    extra('reindeer', 0.05, 0.12, 0.05, C.antler, sd * 0.25, 2.02, 0.02);
    extra('reindeer', 0.05, 0.08, 0.05, C.antler, sd * 0.13, 2.08, -0.03);
    extra('reindeer', 0.16, 0.08, 0.07, C.brown, sd * 0.33, 1.73, 0.04);   // 耳朵（往兩邊伸出去）
    extra('reindeer', 0.1, 0.05, 0.02, C.tan, sd * 0.35, 1.73, 0.0);
  }
  extra('reindeer', 0.08, 0.07, 0.05, C.nose, 0, 1.475, F - 0.01);   // 紅鼻子
  extra('reindeer', 0.28, 0.4, 0.01, C.tan, 0, 0.98, -0.135);        // 肚子
  extra('reindeer', 0.1, 0.12, 0.08, C.tan, 0, 0.8, 0.17);           // 尾巴
  // ⛄ 雪人：圓滾滾的白身體、黑鈕扣、紅圍巾、紅蘿蔔鼻子、黑高帽
  extra('snowman', 0.5, 0.52, 0.36, C.snow, 0, 0.98, 0);
  for (const y of [1.12, 0.98, 0.84]) extra('snowman', 0.06, 0.06, 0.02, C.coal, 0, y, -0.185);
  extra('snowman', 0.5, 0.09, 0.4, C.scarf, 0, 1.29, 0);
  extra('snowman', 0.1, 0.26, 0.03, C.scarf, 0.13, 1.14, -0.2);
  extra('snowman', 0.1, 0.04, 0.035, C.green, 0.13, 1.06, -0.2);
  extra('snowman', 0.05, 0.05, 0.14, C.carrot, 0, 1.475, F - 0.06);
  extra('snowman', 0.5, 0.03, 0.5, C.coal, 0, 1.795, 0);
  extra('snowman', 0.32, 0.26, 0.32, C.coal, 0, 1.94, 0);
  extra('snowman', 0.33, 0.05, 0.33, C.scarf, 0, 1.84, 0);
  // 🎄 耶誕樹：綠色帽兜往上尖、頂端黃星星，身上三層綠色樹枝（越下面越寬），掛彩球和金色彩帶，咖啡色樹幹褲、紅鞋
  extra('xmastree', 0.5, 0.06, 0.5, C.tree, 0, 1.8, 0);           // 帽兜
  extra('xmastree', 0.5, 0.48, 0.04, C.tree, 0, 1.56, 0.25);
  extra('xmastree', 0.03, 0.48, 0.5, C.tree, -0.245, 1.56, 0);
  extra('xmastree', 0.03, 0.48, 0.5, C.tree, 0.245, 1.56, 0);
  extra('xmastree', 0.36, 0.12, 0.36, C.tree, 0, 1.89, 0.02);     // 尖尖的樹頂
  extra('xmastree', 0.22, 0.12, 0.22, C.tree2, 0, 2.0, 0.02);
  extra('xmastree', 0.1, 0.1, 0.1, C.tree, 0, 2.1, 0.02);
  extra('xmastree', 0.18, 0.06, 0.04, C.star, 0, 2.22, 0.02);      // 星星（十字＋中心）
  extra('xmastree', 0.06, 0.18, 0.04, C.star, 0, 2.22, 0.02);
  extra('xmastree', 0.1, 0.1, 0.05, C.star, 0, 2.22, 0.02);
  const tiers = [[1.2, 0.56, 0.34], [1.0, 0.72, 0.42], [0.8, 0.9, 0.5]];   // [y, 寬, 深]
  for (const [y, w, d] of tiers) {
    extra('xmastree', w, 0.2, d, C.tree, 0, y, 0);
    extra('xmastree', w + 0.02, 0.04, d + 0.02, C.tree2, 0, y - 0.09, 0);   // 每層下緣淺綠
  }
  extra('xmastree', 0.04, 0.04, 0.02, C.gold, -0.14, 1.27, -0.18);       // 金色彩帶（斜斜一排）
  for (let i = 0; i < 5; i++) extra('xmastree', 0.07, 0.04, 0.02, C.gold, -0.12 + i * 0.07, 1.06 - i * 0.025, -0.218);
  for (const [x, y, z, m] of [[0.12, 1.18, -0.18, C.red], [-0.2, 0.98, -0.22, C.blue], [0.24, 0.92, -0.22, C.star], [-0.05, 0.78, -0.26, C.red], [0.3, 0.74, -0.26, C.blue], [-0.32, 0.74, -0.26, C.star]]) {
    extra('xmastree', 0.07, 0.07, 0.03, m, x, y, z);                     // 彩球
  }

  g.userData.limbs = { armL, armR, legL, legR, shinL: legL.userData.shin, shinR: legR.userData.shin };
  g.userData.gender = gender;
  // kind：'uniform'（制服）、'swim'（泳裝）、TEES 裡的隊服（女生的籃球隊用 outfitFor 換成 basketball-black／white）、節慶服裝 COSTUMES
  const base = new Map();
  g.userData.setOutfit = (kind = 'uniform') => {
    const costume = COSTUMES.includes(kind);
    for (const [mesh, uni, alt] of outfit) {
      const k = costume ? 'uniform' : kind, m = k in alt ? alt[k] : uni;
      mesh.visible = !!m; if (m) mesh.material = m;
    }
    for (const [mesh, map] of cosList) {
      if (!base.has(mesh)) base.set(mesh, [mesh.material, mesh.visible]);
      if (costume && kind in map) { const m = map[kind]; mesh.visible = !!m; if (m) mesh.material = m; }
      else if (!outfit.some(([o]) => o === mesh)) { const [m, v] = base.get(mesh); mesh.material = m; mesh.visible = v; }   // 沒在 outfit 裡的（皮膚、頭髮）恢復原樣
    }
    for (const [mesh, k] of extras) mesh.visible = k === kind;
  };
  g.userData.setOutfit('uniform');
  return g;
}

/** 走路動畫：phase 會隨移動距離增加，amount 0~1 */
export function animatePerson(g, phase, amount) {
  const { armL, armR, legL, legR } = g.userData.limbs;
  const s = Math.sin(phase) * 0.7 * amount;
  armL.rotation.x = s; armR.rotation.x = -s;
  legL.rotation.x = -s; legR.rotation.x = s;
}

/* ---------- 方塊人 NPC（老師等，依照片畫的像素臉） ---------- */

/**
 * look = {
 *   face: 16 行 × 16 字的像素臉，pal: 字元 → 顏色（'H' 要是頭髮色）
 *   skin, hair, top（上衣）, pants, stripe（褲子側條，可省略）, shoe
 *   teeImg: { front, back } 上衣前後片用圖片（班服），側面和袖子是 top 的顏色
 *   longHair: 長髮披到胸前, lob: 及肩直髮（垂到肩膀、不披到胸前）, shortHair: 短髮露耳朵, spiky: 刺刺頭
 *   longSleeve: 長袖, whistle: 胸前掛哨子, collar: 襯衫領顏色, zip: 外套拉鍊顏色
 *   cat: 貓頭（虎斑條紋、貓耳、鬍鬚、尾巴；pal.h 是條紋色）
 *   patches: 毛色色塊 [[顏色, x, y, w, h], ...]（取代條紋）, ears: [左耳色, 右耳色], whisker: 鬍鬚色
 *   headScale: 頭放大倍數, calm: 不換表情（打招呼、答題時都維持原本的臉）
 *   bun: 頭髮往後綁成低髮髻（臉旁留兩撮）, lanyard: 識別證掛繩顏色, sleeveless: 無袖
 *   cap: { color, logo } 棒球帽（帽簷朝前、前面一個勾勾標誌）, pocket: 連帽 T 口袋顏色
 *   vest: [背心色, 滾邊色] 針織 V 領背心（套在 top 那件短袖襯衫外面）
 *   haori: [右半邊布色, 左半邊花紋色們…] 和服外褂（披在 top 外面到大腿：穿的人右邊是素色、左邊是方塊花紋，袖子寬大、袖口白邊）
 *   skirtPrint: [底色, 花色們…] 碎花裙（配 skirt 或 shortSkirt）
 *   topButtons: 上衣中間一排扣子的顏色（只在上衣）
 *   openShirt: 敞開穿的襯衫顏色（top 是裡面的 T 恤；袖子用 longSleeve＋sleeve）, minis: T 恤胸前小圖案的顏色 [...]
 *   幼兒園制服：yoke: 肩膀、兩側、袖口的色塊顏色, shorts: 短褲（膝蓋以下露出腿）, socks: 襪子顏色,
 *     braids: 兩條垂在耳後的辮子（值是髮圈顏色）, hanky: 胸前夾著的手帕顏色, straw: 嘴巴前面的吹泡泡吸管顏色
 *   photo-blocks 匯入的人偶（js/figure-import.js）：paperFace: 紙藝大眼臉（表情另外畫，不從 face 找眼睛嘴巴）, glasses: { y } 立體眼鏡框（y 上下微調）
 * }
 */
export function makeBlockNPC(look) {
  const g = new THREE.Group();
  const cloth = (color) => new THREE.MeshLambertMaterial({ map: BLOCKY ? tex('wool') : null, color });
  const skin = new THREE.MeshLambertMaterial({ color: look.skin });
  const shoe = new THREE.MeshLambertMaterial({ color: look.shoe });
  const px = (draw) => canvasTex((c) => draw(c), 1, 16, { smooth: false });
  // plaid：格子布（[底色, 寬格線色, 細格線色]），上衣、袖子和裙子都用同一塊布（格子襯衫、格子洋裝）
  const plaidM = !look.plaid ? null : new THREE.MeshLambertMaterial({ map: px((c) => {
    const [bg, wide, thin] = look.plaid;
    c.fillStyle = bg; c.fillRect(0, 0, 16, 16);
    c.globalAlpha = 0.55; c.fillStyle = wide; for (const k of [2, 10]) { c.fillRect(k, 0, 2, 16); c.fillRect(0, k, 16, 2); }   // 寬格線半透明，交叉的地方比較亮
    c.globalAlpha = 0.85; c.fillStyle = thin; for (const k of [0, 5, 8, 13]) { c.fillRect(k, 0, 1, 16); c.fillRect(0, k, 16, 1); }
    c.globalAlpha = 1;
  }) });
  const top = plaidM || cloth(look.top);
  // pantsPrint：花紋寬褲（[底色, 花紋色…]，一圈一圈的漩渦和小圓花）
  const pants = !look.pantsPrint ? cloth(look.pants) : new THREE.MeshLambertMaterial({ map: px((c) => {
    const [bg, ...ink] = look.pantsPrint;
    c.fillStyle = bg; c.fillRect(0, 0, 16, 16);
    const P = [[0, 1, 5, 2], [6, 0, 4, 2], [11, 2, 5, 2], [2, 4, 2, 4], [8, 4, 3, 2], [13, 6, 3, 3], [0, 9, 4, 2], [5, 8, 3, 3], [9, 10, 5, 2], [1, 13, 4, 2], [7, 13, 3, 3], [12, 13, 4, 2]];
    P.forEach(([x, y, w, h], i) => { c.fillStyle = ink[i % ink.length]; c.fillRect(x, y, w, h); });
  }) });
  // 表情（參考學生美勞作品「方塊人像」）：從原本的臉自動找出眼睛、嘴巴再改畫，各表情的貼圖用到才做
  const drawFace = faceDrawer(look), faces = {};
  const faceTex = (ex) => (faces[ex = look.calm ? 'normal' : ex] ||= px((c) => drawFace(c, ex)));   // calm：一直是原本的表情
  const faceMat = new THREE.MeshLambertMaterial({ map: faceTex('normal') });
  const hair = new THREE.MeshLambertMaterial({ map: px((c) => {
    c.fillStyle = look.hair; c.fillRect(0, 0, 16, 16);
    c.fillStyle = look.pal.h || look.hair;
    if (look.patches) for (const [col, x, y, w, h] of look.patches) { c.fillStyle = col; c.fillRect(x, y, w, h); }   // 三花色塊
    else if (look.cat) for (const y of [1, 5, 9, 13]) c.fillRect(0, y, 16, 2);   // 虎斑條紋
    else { c.fillRect(2, 2, 4, 1); c.fillRect(9, 6, 4, 1); c.fillRect(4, 11, 3, 1); }
  }) });

  const box = (parent, w, h, d, m, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const pivot = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); return p; };
  // 膝蓋在大腿根往下 0.28（跪下時小腿往後彎）；裙子掛在腰上的關節（跪下時跟著大腿垂下來，不會跟著身體往前翹）
  const KNEE = -0.28, skirtP = look.skirt || look.shortSkirt ? pivot(0, 0.72) : null;

  // 短髮：側面露出耳朵、後腦下方露出脖子
  const side = !look.shortHair ? hair : new THREE.MeshLambertMaterial({ map: px((c) => {
    c.fillStyle = look.skin; c.fillRect(0, 0, 16, 16);
    c.fillStyle = look.hair; c.fillRect(0, 0, 16, 5); c.fillRect(0, 5, 5, 3);
    c.fillStyle = look.pal.N || look.skin; c.fillRect(8, 7, 3, 4);           // 耳朵
  }) });
  const back = !look.shortHair ? hair : new THREE.MeshLambertMaterial({ map: px((c) => {
    c.fillStyle = look.skin; c.fillRect(0, 0, 16, 16);
    c.fillStyle = look.hair; c.fillRect(0, 0, 16, 12);
  }) });
  // 頭（含耳朵、鬍鬚、刺刺頭）放在脖子位置的群組裡，headScale 可以把頭放大
  const NECK = 1.32, hg = new THREE.Group();
  hg.position.set(0, NECK, 0); hg.scale.setScalar(look.headScale || 1); g.add(hg); g.userData.neck = hg;   // neck：頭可以轉（跟同學玩「看這邊」）
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), [side, side, hair, skin, back, faceMat]);
  head.position.set(0, 1.55 - NECK, 0); head.castShadow = true; hg.add(head);
  if (look.glasses) {                                       // 立體眼鏡框（photo-blocks 人偶的眼鏡；老師的眼鏡畫在臉上，不用這個）
    const gm = new THREE.MeshLambertMaterial({ color: '#252532' }), gy = 1.58 + (Number(look.glasses.y) || 0) - NECK;
    for (const x of [-0.115, 0.115]) {
      for (const y of [-0.065, 0.065]) box(hg, 0.19, 0.014, 0.018, gm, x, gy + y, -0.26);
      for (const dx of [-0.095, 0.095]) box(hg, 0.014, 0.13, 0.018, gm, x + dx, gy, -0.26);
    }
    box(hg, 0.04, 0.014, 0.018, gm, 0, gy + 0.03, -0.26);      // 鼻樑
  }
  if (look.cat) {                                            // 貓耳朵（內側粉紅）＋ 鬍鬚
    [-1, 1].forEach((sx, i) => {
      const ear = look.ears ? new THREE.MeshLambertMaterial({ color: look.ears[i] }) : hair;
      box(hg, 0.13, 0.15, 0.08, ear, sx * 0.15, 1.85 - NECK, -0.06);
      box(hg, 0.07, 0.09, 0.01, new THREE.MeshLambertMaterial({ color: '#f2a7b8' }), sx * 0.15, 1.84 - NECK, -0.105);
      for (const [y, r] of [[1.44, 0.12], [1.41, -0.08]]) {
        const w = box(hg, 0.2, 0.012, 0.012, new THREE.MeshLambertMaterial({ color: look.whisker || '#f5f5f5' }), sx * 0.27, y - NECK, -0.236);
        w.rotation.z = sx * r; w.castShadow = false;
      }
    });
  }
  if (look.spiky) {                                          // 刺刺的短髮
    for (const [x, z, h] of [[-0.14, -0.12, 0.06], [0.02, -0.16, 0.08], [0.15, -0.08, 0.05], [-0.06, 0.05, 0.07], [0.1, 0.12, 0.05]]) box(hg, 0.12, h, 0.12, hair, x, 1.78 - NECK + h / 2, z);
  }
  if (look.beret) {                                         // 貝雷帽：歪一邊、前面有字母 H
    const bm = cloth(look.beret.color), lm = new THREE.MeshLambertMaterial({ color: look.beret.letter });
    const bg = new THREE.Group(); bg.position.set(0.04, 1.8 - NECK, 0); bg.rotation.z = -0.18; hg.add(bg);
    box(bg, 0.5, 0.07, 0.48, bm, 0, 0, 0);
    box(bg, 0.42, 0.06, 0.4, bm, 0.02, 0.06, 0);
    box(bg, 0.05, 0.05, 0.05, bm, 0.02, 0.11, 0);              // 帽頂小蒂頭
    for (const [w, h, x, y] of [[0.022, 0.09, -0.04, 0.03], [0.022, 0.09, 0.04, 0.03], [0.06, 0.02, 0, 0.03]]) box(bg, w, h, 0.01, lm, x, y, -0.245).castShadow = false;
  }
  if (look.cap) {                                           // 棒球帽：帽身、往前伸的帽簷、前面的勾勾標誌、頂上小鈕扣
    const cm = cloth(look.cap.color), lm = new THREE.MeshLambertMaterial({ color: look.cap.logo || '#ffffff' });
    box(hg, 0.5, 0.17, 0.5, cm, 0, 1.79 - NECK, 0.01);
    box(hg, 0.44, 0.12, 0.44, cm, 0, 1.9 - NECK, 0.02);
    box(hg, 0.46, 0.035, 0.24, cm, 0, 1.715 - NECK, -0.33);     // 帽簷
    box(hg, 0.05, 0.03, 0.05, cm, 0, 1.97 - NECK, 0.02);
    const sw = box(hg, 0.15, 0.03, 0.01, lm, 0.01, 1.8 - NECK, -0.252); sw.rotation.z = 0.35; sw.castShadow = false;   // 勾勾
    box(hg, 0.05, 0.03, 0.01, lm, -0.07, 1.785 - NECK, -0.252).castShadow = false;
  }
  if (look.longHair) {
    box(g, 0.5, 0.86, 0.1, hair, 0, 1.36, 0.25);            // 背後長髮
    box(g, 0.08, 0.5, 0.42, hair, -0.255, 1.4, 0.02);       // 兩側
    box(g, 0.08, 0.5, 0.42, hair, 0.255, 1.4, 0.02);
    box(g, 0.1, 0.5, 0.06, hair, -0.19, 1.14, -0.16);       // 披到胸前的兩撮
    box(g, 0.1, 0.42, 0.06, hair, 0.19, 1.18, -0.16);
  }
  if (look.headband) {                                      // 綁在額頭的頭巾（後面打結、垂兩小片）
    const hm = cloth(look.headband);
    box(hg, 0.49, 0.09, 0.49, hm, 0, 1.69 - NECK, 0);
    box(hg, 0.1, 0.08, 0.06, hm, 0, 1.69 - NECK, 0.26);
    for (const s of [-1, 1]) { const t = box(hg, 0.05, 0.12, 0.03, hm, s * 0.04, 1.62 - NECK, 0.27); t.rotation.z = s * 0.3; }
  }
  if (look.neckerchief) {                                   // 綁在脖子上的領巾：繞一圈、前面打結垂下兩角
    const nm = cloth(look.neckerchief);
    box(g, 0.34, 0.07, 0.3, nm, 0, 1.31, 0);
    box(g, 0.08, 0.07, 0.03, nm, 0, 1.26, -0.15);
    for (const s of [-1, 1]) { const t = box(g, 0.07, 0.16, 0.02, nm, s * 0.04, 1.17, -0.145); t.rotation.z = s * 0.25; }
  }
  if (look.bob) {                                           // 齊下巴的短鮑伯頭：後面、兩側蓋到下巴
    box(g, 0.5, 0.44, 0.08, hair, 0, 1.56, 0.25);
    box(g, 0.07, 0.4, 0.44, hair, -0.255, 1.56, 0.02);
    box(g, 0.07, 0.4, 0.44, hair, 0.255, 1.56, 0.02);
  }
  if (look.lob) {                                           // 及肩直髮：後面、兩側垂到肩膀
    box(g, 0.5, 0.58, 0.08, hair, 0, 1.49, 0.25);
    box(g, 0.07, 0.54, 0.44, hair, -0.255, 1.51, 0.02);
    box(g, 0.07, 0.54, 0.44, hair, 0.255, 1.51, 0.02);
  }
  if (look.ponytail) {                                      // 低馬尾：頭髮往後綁，在後腦下面垂一束（搭配 cap 也行）
    box(g, 0.16, 0.1, 0.12, cloth(look.ponytail === true ? look.hair : look.ponytail), 0, 1.44, 0.27);
    box(g, 0.13, 0.36, 0.1, hair, 0, 1.24, 0.29);
  }
  if (look.lobFront) for (const s of [-1, 1]) box(g, 0.1, 0.34, 0.07, hair, s * 0.2, 1.2, -0.15);   // 及肩髮披到胸前的兩撮（搭配 lob）
  if (look.braids) {                                        // 兩條辮子：從耳後垂到肩膀，上面一個髮圈
    for (const s of [-1, 1]) {
      box(g, 0.09, 0.34, 0.09, hair, s * 0.2, 1.2, 0.17);
      box(g, 0.1, 0.05, 0.1, cloth(look.braids), s * 0.2, 1.38, 0.17);
    }
  }
  if (look.straw) box(hg, 0.03, 0.03, 0.22, cloth(look.straw), 0, 1.42 - NECK, -0.33);   // 吹泡泡的吸管（從嘴巴往前伸）
  if (look.bun) {                                           // 往後綁的低髮髻＋臉旁兩撮
    box(g, 0.22, 0.2, 0.14, hair, 0, 1.42, 0.29);
    box(g, 0.14, 0.12, 0.06, hair, 0, 1.43, 0.38);
    box(g, 0.04, 0.24, 0.04, hair, -0.215, 1.42, -0.19);
    box(g, 0.04, 0.2, 0.04, hair, 0.215, 1.44, -0.19);
  }

  if (look.teeImg) {                                        // 班服：前（-z）、後（+z）片是圖片
    const face = (url) => { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshLambertMaterial({ map: t }); };
    box(g, 0.46, 0.6, 0.26, [top, top, top, top, face(look.teeImg.back), face(look.teeImg.front)], 0, 1.0, 0);
  } else if (look.teeDraw) {                                // 衣服前面的圖案自己畫：teeDraw(c) 畫在 92×120 的畫布上（底色先塗好 top）
    const cv = document.createElement('canvas'); cv.width = 92; cv.height = 120;
    const c = cv.getContext('2d'); c.fillStyle = look.top; c.fillRect(0, 0, 92, 120); look.teeDraw(c);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    box(g, 0.46, 0.6, 0.26, [top, top, top, top, top, new THREE.MeshLambertMaterial({ map: tex })], 0, 1.0, 0);
  } else if (look.teeText) {                                // T 恤前面印字（例如 Light Up TAIWAN）：用畫布畫，衣服底色＋白字
    const { lines, ink = '#ffffff' } = look.teeText, cv = document.createElement('canvas'); cv.width = 92; cv.height = 120;
    const c = cv.getContext('2d'); c.fillStyle = look.top; c.fillRect(0, 0, 92, 120);
    c.fillStyle = ink; c.textAlign = 'center';
    lines.forEach(([t, size, y]) => { c.font = `900 ${size}px "Arial Black", "Noto Sans TC", sans-serif`; c.fillText(t, 46, y); });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    box(g, 0.46, 0.6, 0.26, [top, top, top, top, top, new THREE.MeshLambertMaterial({ map: tex })], 0, 1.0, 0);
  } else box(g, 0.46, 0.6, 0.26, top, 0, 1.0, 0);           // 上衣
  box(g, 0.2, 0.05, 0.27, cloth(look.collar || look.top), 0, 1.3, 0);   // 領子
  if (look.collar) box(g, 0.1, 0.12, 0.02, cloth(look.collar), 0, 1.24, -0.13);   // 領口露出的襯衫
  if (look.tee) {                                           // 吊帶洋裝：上胸露出底下的 T 恤，兩條吊帶繞過肩膀
    box(g, 0.47, 0.16, 0.27, cloth(look.tee), 0, 1.22, 0);
    for (const s of [-1, 1]) box(g, 0.06, 0.17, 0.275, top, s * 0.13, 1.22, 0);
  }
  if (look.vest) {                                          // 針織 V 領背心：中間 V 領露出底下的襯衫，領口、下襬一圈淺色滾邊
    const vm = cloth(look.vest[0]), tm = cloth(look.vest[1] || look.vest[0]);
    box(g, 0.47, 0.44, 0.27, vm, 0, 0.92, 0);
    for (const s of [-1, 1]) box(g, 0.16, 0.16, 0.27, vm, s * 0.155, 1.22, 0);
    for (const s of [-1, 1]) box(g, 0.02, 0.17, 0.012, tm, s * 0.075, 1.21, -0.137);
    box(g, 0.47, 0.03, 0.275, tm, 0, 0.71, 0);
  }
  if (look.openShirt) {                                     // 敞開穿的長袖襯衫：兩片前襟＋翻領，中間露出 top 那件 T 恤
    const om = cloth(look.openShirt);
    for (const s of [-1, 1]) {
      box(g, 0.13, 0.62, 0.275, om, s * 0.17, 0.99, 0);
      const lp = box(g, 0.07, 0.2, 0.02, om, s * 0.1, 1.2, -0.14); lp.rotation.z = s * 0.3;   // 翻領
    }
    box(g, 0.47, 0.62, 0.02, om, 0, 0.99, 0.135);            // 背面
    box(g, 0.035, 0.035, 0.012, new THREE.MeshLambertMaterial({ color: '#d8c49a' }), 0.13, 0.95, -0.144);   // 前襟的扣子
  }
  if (look.minis) {                                         // T 恤胸前一排小圖案＋下面一行小字
    look.minis.forEach((c, i) => box(g, 0.035, 0.04, 0.01, cloth(c), -0.04 + i * 0.04, 1.03, -0.135));
    box(g, 0.13, 0.012, 0.01, cloth('#6a5a4a'), 0, 0.995, -0.135);
  }
  if (look.yoke) {                                          // 幼兒園制服：肩膀一圈、兩側往下的色塊
    const ym = cloth(look.yoke);
    box(g, 0.47, 0.1, 0.27, ym, 0, 1.25, 0);
    for (const s of [-1, 1]) box(g, 0.08, 0.5, 0.272, ym, s * 0.2, 0.98, 0);
  }
  if (look.hanky) {                                         // 胸前用夾子夾著的手帕
    box(g, 0.03, 0.12, 0.014, cloth('#e8e8ec'), 0.1, 1.14, -0.14);
    box(g, 0.13, 0.2, 0.012, cloth(look.hanky), 0.1, 0.96, -0.142);
  }
  if (look.topButtons) {                                    // 上衣中間一排扣子（只在上衣，下面是褲子、不延伸到裙子）
    const bm = new THREE.MeshLambertMaterial({ color: look.topButtons });
    for (const y of [1.14, 1.04, 0.94, 0.84]) box(g, 0.035, 0.035, 0.012, bm, 0, y, -0.136);
  }
  let haoriL = null, haoriR = null;
  if (look.haori) {                                         // 和服外褂：前後各兩片，右邊素色、左邊花紋，下襬到大腿
    const [rc, ...pc] = look.haori;
    haoriR = cloth(rc);
    const [c1, c2, c3, c4] = [pc[0] || '#3f9a3a', pc[1] || '#f2a21c', pc[2] || '#1f5f6a', pc[3] || '#e8603a'];
    haoriL = new THREE.MeshLambertMaterial({ map: px((c) => {                     // 一格一格立方體的花紋：綠、橘、深藍綠、紅橘
      c.fillStyle = c1; c.fillRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x += 8) {
        c.fillStyle = c2; c.beginPath(); c.moveTo(x + 4, y); c.lineTo(x + 8, y + 2); c.lineTo(x + 4, y + 4); c.lineTo(x, y + 2); c.fill();
        c.fillStyle = c3; c.beginPath(); c.moveTo(x, y + 2); c.lineTo(x + 4, y + 4); c.lineTo(x + 4, y + 8); c.lineTo(x, y + 6); c.fill();
        c.fillStyle = c4; c.fillRect(x + 5, y + 5, 2, 2);
      }
    }) });
    for (const [mat2, x] of [[haoriL, -0.145], [haoriR, 0.145]]) {
      box(g, 0.23, 0.78, 0.035, mat2, x, 0.9, -0.15);       // 前片
      box(g, 0.23, 0.82, 0.035, mat2, x, 0.88, 0.15);       // 後片
    }
    box(g, 0.47, 0.06, 0.3, cloth('#16161a'), 0, 1.3, 0);   // 立領
  }
  if (look.buttonRow) {                                     // 洋裝前面一整排扣子（上衣到裙子）
    const bm = new THREE.MeshLambertMaterial({ color: look.buttonRow });
    for (const y of [1.06, 0.95, 0.84]) box(g, 0.035, 0.035, 0.012, bm, 0, y, -0.136);
    if (skirtP) for (const y of [0.68, 0.56, 0.44]) box(skirtP, 0.035, 0.035, 0.012, bm, 0, y - 0.72, -0.156);
  }
  if (look.belt) {                                          // 細皮帶＋銀色皮帶扣
    box(g, 0.48, 0.045, 0.28, cloth(look.belt), 0, 0.82, 0);
    box(g, 0.07, 0.045, 0.012, new THREE.MeshLambertMaterial({ color: '#c9cdd1', emissive: '#333' }), 0, 0.82, -0.145);
  }
  if (look.tie) {                                           // 領帶
    box(g, 0.07, 0.06, 0.02, cloth(look.tie), 0, 1.22, -0.14);
    box(g, 0.06, 0.24, 0.015, cloth(look.tie), 0, 1.07, -0.137);
  }
  if (look.buttons) for (const y of [0.92, 0.78]) box(g, 0.04, 0.04, 0.015, new THREE.MeshLambertMaterial({ color: look.buttons, emissive: '#5a4300' }), 0.09, y, -0.137);
  if (look.badge) look.badge.forEach((c, i) => box(g, 0.1, 0.018, 0.012, cloth(c), 0.13, 1.16 - i * 0.018, -0.136));   // 胸章
  if (look.hoodie) {                                        // 連帽 T：背後的帽子、白色抽繩、前面大口袋
    if (look.openShirt) {                                   // 敞開的連帽外套（搭配 openShirt）：帽子是外套的顏色、抽繩垂在兩片前襟上、口袋分在左右兩片
      box(g, 0.4, 0.2, 0.1, cloth(look.openShirt), 0, 1.25, 0.17);
      for (const x of [-0.125, 0.125]) box(g, 0.02, 0.22, 0.012, cloth(look.hoodie), x, 1.15, -0.144);
      if (look.pocket) for (const x of [-0.165, 0.165]) box(g, 0.1, 0.13, 0.012, cloth(look.pocket), x, 0.82, -0.143);
    } else {
      box(g, 0.4, 0.2, 0.1, top, 0, 1.25, 0.17);
      for (const x of [-0.06, 0.06]) box(g, 0.02, 0.16, 0.012, cloth(look.hoodie), x, 1.18, -0.136);
      box(g, 0.3, 0.13, 0.015, cloth(look.pocket || '#a8161f'), 0, 0.8, -0.137);
    }
  }
  if (look.zip) box(g, 0.02, 0.5, 0.01, cloth(look.zip), 0, 1.0, -0.135);          // 外套拉鍊
  if (look.sushi) {                                         // 胸前的不織布壽司拼貼（淺藍底、鮭魚、玉子燒、海苔捲）
    const P = (w, h, c, x, y) => box(g, w, h, 0.01, cloth(c), x, y, -0.135 - (c === '#8fc8ec' ? 0 : 0.006));
    P(0.2, 0.17, '#8fc8ec', -0.06, 0.84);
    P(0.08, 0.035, '#f08060', -0.11, 0.89); P(0.08, 0.035, '#f6d24a', -0.1, 0.83); P(0.06, 0.03, '#f08060', -0.02, 0.8);
    P(0.04, 0.04, '#222222', -0.03, 0.89);
    P(0.06, 0.035, '#f6d24a', -0.0, 0.85);
  }
  if (look.shades) {                                        // 掛在領口的太陽眼鏡
    const sm = cloth('#1c1c22');
    for (const s of [-1, 1]) box(g, 0.07, 0.05, 0.012, sm, 0.04 + s * 0.045, 1.2, -0.14);
    box(g, 0.03, 0.012, 0.012, sm, 0.04, 1.215, -0.14);
  }
  if (look.camera) {                                        // 脖子上掛的相機：兩條米灰色背帶（咖啡色皮扣）垂到肚子前、黑色小相機
    const sm = cloth('#b8b0a0'), lm = cloth('#8a5a3a');
    for (const s of [-1, 1]) { box(g, 0.05, 0.42, 0.012, sm, s * 0.12, 1.08, -0.138); box(g, 0.055, 0.06, 0.014, lm, s * 0.12, 0.92, -0.139); }
    box(g, 0.2, 0.12, 0.08, cloth('#1c1c1e'), 0, 0.82, -0.17);
    box(g, 0.07, 0.07, 0.04, cloth('#2e2e32'), 0.02, 0.81, -0.22);
  }
  if (look.bear) {                                          // T 恤上的咖啡色小熊圖案（耳朵、眼睛、淺色嘴巴）
    const P = (w, h, c, x, y, dz = 0) => box(g, w, h, 0.01, cloth(c), x, y, -0.135 - dz);
    P(0.18, 0.15, '#8a5a32', -0.02, 0.98); P(0.05, 0.05, '#8a5a32', -0.1, 1.07); P(0.05, 0.05, '#8a5a32', 0.06, 1.07);
    P(0.025, 0.025, '#1a1a1a', -0.06, 1.0, 0.006); P(0.025, 0.025, '#1a1a1a', 0.02, 1.0, 0.006);
    P(0.07, 0.05, '#e8c89a', -0.02, 0.94, 0.006); P(0.025, 0.02, '#1a1a1a', -0.02, 0.955, 0.012);
  }
  if (look.print) {                                         // T 恤上的黑色線條圖案（一片長長的花瓣：外框＋中間葉脈＋花莖，在右下）
    const pm = cloth(look.print), P = (w, h, x, y) => box(g, w, h, 0.01, pm, x, y, -0.135);
    P(0.012, 0.16, 0.04, 0.98); P(0.012, 0.16, 0.14, 0.98);
    P(0.06, 0.012, 0.09, 1.08); P(0.012, 0.012, 0.053, 1.068); P(0.012, 0.012, 0.127, 1.068);
    P(0.06, 0.012, 0.09, 0.89); P(0.012, 0.012, 0.053, 0.902); P(0.012, 0.012, 0.127, 0.902);
    P(0.008, 0.14, 0.09, 0.98);
    P(0.012, 0.13, 0.09, 0.82);
  }
  if (look.topStripes) for (const y of [0.86, 1.0, 1.14]) box(g, 0.47, look.stripeH || 0.035, 0.27, cloth(look.topStripes), 0, y, 0);   // 毛衣上的橫條紋（stripeH：條紋粗細）
  if (look.necklace) {                                      // 細繩項鍊：深色繩子繞過脖子到胸前，下面一顆圓墜子
    for (const sd of [-1, 1]) { const b = box(g, 0.015, 0.2, 0.01, cloth(look.necklace), sd * 0.05, 1.2, -0.135); b.rotation.z = sd * 0.35; }
    box(g, 0.05, 0.05, 0.014, cloth(look.pendant || '#1a1a1a'), 0, 1.07, -0.138);   // pendant：墜子顏色
  }
  if (look.lanyard) {                                       // 識別證：掛繩斜斜到胸前、白色卡片
    for (const sd of [-1, 1]) { const b = box(g, 0.03, 0.3, 0.012, cloth(look.lanyard), sd * 0.075, 1.15, -0.136); b.rotation.z = sd * 0.25; }
    box(g, 0.14, 0.17, 0.014, new THREE.MeshLambertMaterial({ color: '#ffffff' }), 0, 0.93, -0.14);
    box(g, 0.14, 0.04, 0.016, cloth(look.lanyard), 0, 0.995, -0.14);
  }
  if (look.beanie) {                                        // 毛線帽：帽身＋反折帽緣＋頂端毛球
    const bm = cloth(look.beanie);
    box(hg, 0.5, 0.16, 0.5, bm, 0, 1.84 - NECK, 0);
    box(hg, 0.52, 0.08, 0.52, cloth(look.beanieCuff || look.beanie), 0, 1.76 - NECK, 0);
    box(hg, 0.14, 0.12, 0.14, bm, 0, 1.97 - NECK, 0);
  }
  if (look.scarf) {                                         // 圍巾：繞脖子一圈，兩端垂在胸前
    const [a, b2] = look.scarf.map((c) => cloth(c));
    box(g, 0.5, 0.11, 0.32, a, 0, 1.31, 0);
    box(g, 0.11, 0.42, 0.03, b2, -0.11, 1.08, -0.15); box(g, 0.1, 0.36, 0.03, a, 0.1, 1.11, -0.152);
    box(g, 0.08, 0.06, 0.032, a, -0.11, 1.0, -0.153);                 // 米白那端上的紅色蝴蝶結
    if (look.scarfSpots) {                                  // 豹紋圍巾：脖子那圈和垂下的兩端加上深色斑點
      const sm = cloth(look.scarfSpots);
      for (const [x, y, z, w, h] of [[-0.16, 1.33, -0.162, 0.05, 0.04], [0.04, 1.29, -0.162, 0.06, 0.04], [0.18, 1.34, -0.162, 0.04, 0.035],
        [-0.13, 1.2, -0.167, 0.045, 0.05], [-0.09, 1.08, -0.167, 0.04, 0.04], [-0.12, 0.94, -0.167, 0.05, 0.04],
        [0.08, 1.22, -0.169, 0.04, 0.045], [0.12, 1.06, -0.169, 0.045, 0.04]]) box(g, w, h, 0.01, sm, x, y, z);
    }
  }
  if (look.bag) {                                           // 斜背包：背帶從右肩斜到左腰，小包包在腰側
    const strap = box(g, 0.03, 0.66, 0.015, cloth(look.bag), 0.02, 1.03, -0.14); strap.rotation.z = -0.62;
    box(g, 0.22, 0.17, 0.09, cloth(look.bag), -0.2, 0.76, -0.12);
  }
  if (look.phone) {                                         // 手機斜背帶：[背帶色, 手機殼色]，背帶從右肩斜到左腰，手機掛在左腰前
    const strap = box(g, 0.026, 0.66, 0.015, cloth(look.phone[0]), 0.02, 1.03, -0.14); strap.rotation.z = -0.62;
    box(g, 0.1, 0.18, 0.025, cloth(look.phone[1]), -0.2, 0.68, -0.15);
    box(g, 0.03, 0.03, 0.01, cloth('#2a2a2a'), -0.215, 0.735, -0.166);
  }
  if (look.tote) {                                          // 側背大袋子：掛在右肩、垂在手臂外側
    const tm = cloth(look.tote);
    box(g, 0.1, 0.34, 0.44, tm, 0.48, 0.84, 0.02);
    for (const z of [-0.1, 0.12]) { const b = box(g, 0.03, 0.4, 0.04, tm, 0.4, 1.16, z * 0.8); b.rotation.z = 0.32; }
    box(g, 0.06, 0.03, 0.22, tm, 0.33, 1.335, 0.01);
  }
  // skirtPlaid：格子長裙（[底色, 格線色]）
  // skirtPrint：碎花裙（[底色, 花色們…]），長裙、短裙都可以用
  const skirtPrintM = !look.skirtPrint ? null : new THREE.MeshLambertMaterial({ map: px((c) => {
    const [bg, ...ink] = look.skirtPrint;
    c.fillStyle = bg; c.fillRect(0, 0, 16, 16);
    [[1, 1, 3, 2], [2, 0, 1, 4], [9, 2, 3, 3], [13, 5, 2, 2], [5, 6, 3, 2], [6, 5, 1, 4], [0, 10, 2, 3], [10, 9, 3, 2], [11, 8, 1, 4], [3, 13, 3, 2], [13, 13, 2, 3], [7, 12, 2, 2]]
      .forEach(([x, y, w, h], i) => { c.fillStyle = ink[i % ink.length]; c.fillRect(x, y, w, h); });
  }) });
  const skirtM = !look.skirtPlaid ? null : new THREE.MeshLambertMaterial({ map: px((c) => {
    const [bg, ln] = look.skirtPlaid;
    c.fillStyle = bg; c.fillRect(0, 0, 16, 16);
    c.fillStyle = ln; for (const k of [3, 11]) { c.fillRect(k, 0, 2, 16); c.fillRect(0, k, 16, 2); }
    c.globalAlpha = 0.5; for (const k of [7, 15]) { c.fillRect(k, 0, 1, 16); c.fillRect(0, k, 16, 1); }
  }) });
  // skirtPin：細直條紋長裙（[底色, 條紋色]），配 teeDraw 畫的吊帶胸片＝吊帶裙
  const skirtPinM = !look.skirtPin ? null : new THREE.MeshLambertMaterial({ map: px((c) => {
    c.fillStyle = look.skirtPin[0]; c.fillRect(0, 0, 16, 16); c.fillStyle = look.skirtPin[1]; for (const k of [2, 7, 12]) c.fillRect(k, 0, 1, 16);
  }) });
  if (look.skirt) box(skirtP, 0.5, 0.62, 0.3, skirtPinM || skirtM || skirtPrintM || plaidM || cloth(look.skirt), 0, 0.42 - 0.72, 0);   // 長裙（蓋到腳踝）
  if (look.shortSkirt) box(skirtP, 0.5, 0.4, 0.3, skirtPrintM || plaidM || cloth(look.shortSkirt), 0, 0.6 - 0.72, 0);   // 膝上短裙
  if (look.whistle) {
    box(g, 0.02, 0.2, 0.01, cloth('#1e88e5'), -0.06, 1.2, -0.135);   // 掛繩
    box(g, 0.02, 0.2, 0.01, cloth('#1e88e5'), 0.06, 1.2, -0.135);
    box(g, 0.08, 0.05, 0.05, new THREE.MeshLambertMaterial({ color: '#d8dde3', emissive: '#555' }), 0, 1.09, -0.15);   // 哨子
  }

  const arm = (side) => {
    const p = pivot(side * 0.33, 1.3);
    if (look.haori) {                                       // 外褂的寬袖：-x 那隻手是花紋、+x 那隻是素色，袖口白邊、裡面黑色上衣袖子
      box(p, 0.3, 0.34, 0.3, side < 0 ? haoriL : haoriR, 0, -0.17, 0);
      box(p, 0.24, 0.06, 0.24, cloth('#f4f4f4'), 0, -0.37, 0);
      box(p, 0.16, 0.3, 0.18, look.sleeve ? cloth(look.sleeve) : top, 0, -0.5, 0);
      box(p, 0.16, 0.1, 0.18, skin, 0, -0.69, 0);
      return p;
    }
    if (look.longSleeve) {
      box(p, 0.19, 0.58, 0.21, look.sleeve ? cloth(look.sleeve) : top, 0, -0.29, 0);   // sleeve：背心底下的外套袖子
      if (look.yoke) { box(p, 0.2, 0.12, 0.22, cloth(look.yoke), 0, -0.05, 0); box(p, 0.2, 0.08, 0.22, cloth(look.yoke), 0, -0.55, 0); }   // 制服：肩膀、袖口
      if (look.topStripes) for (const y of [-0.2, -0.38]) box(p, 0.2, look.stripeH || 0.035, 0.22, cloth(look.topStripes), 0, y, 0);
      box(p, 0.16, 0.1, 0.18, skin, 0, -0.63, 0);
    } else {
      if (look.sleeveless) box(p, 0.17, 0.68, 0.18, skin, 0, -0.34, 0);   // 無袖：整條手臂
      else {
        box(p, 0.2, 0.22, 0.22, look.tee ? cloth(look.tee) : top, 0, -0.11, 0);   // 吊帶洋裝：短袖是底下 T 恤的顏色
        if (look.yoke) box(p, 0.205, 0.1, 0.225, cloth(look.yoke), 0, -0.05, 0);   // 制服：肩膀的色塊
        box(p, 0.16, 0.46, 0.18, skin, 0, -0.45, 0);
      }
    }
    return p;
  };
  const armL = arm(-1), armR = arm(1);
  // 手上拿的東西（holdL 左手、holdR 右手）：直笛、羽球拍、羽毛球
  const holdItem = (armP, kind) => {
    const rg = new THREE.Group(); armP.add(rg);
    const M = (color) => new THREE.MeshLambertMaterial({ color });
    if (kind === 'recorder') {                              // 白色直笛（斜斜往上）
      rg.position.set(0, -0.6, -0.16); rg.rotation.set(0.25, 0, -0.7);
      const wm = M('#f6f1e8'), hm = M('#2b2b2b');
      box(rg, 0.05, 0.56, 0.05, wm, 0, 0.12, 0);
      box(rg, 0.065, 0.05, 0.065, wm, 0, 0.36, 0);             // 吹嘴那一節
      box(rg, 0.065, 0.04, 0.065, wm, 0, -0.14, 0);            // 尾端
      for (let k = 0; k < 5; k++) box(rg, 0.022, 0.022, 0.01, hm, 0, 0.26 - k * 0.07, -0.027).castShadow = false;
    } else if (kind === 'racket') {                         // 黑色羽球拍（直直立起來）
      rg.position.set(0, -0.64, -0.12); rg.rotation.set(-0.5, 0, 0); rg.add(makeRacket());
    } else if (kind === 'brush') {                          // 水彩筆（木頭筆桿、銀色筆箍、沾了顏料的筆毛）
      rg.position.set(0, -0.64, -0.1); rg.rotation.set(-0.7, 0, 0);
      box(rg, 0.025, 0.3, 0.025, M('#c98b4a'), 0, 0.08, 0);
      box(rg, 0.03, 0.05, 0.03, M('#c9cdd1'), 0, 0.25, 0);
      box(rg, 0.035, 0.07, 0.035, M('#e53935'), 0, 0.31, 0);
    } else if (kind === 'bubbles') {                       // 泡泡水小瓶子（透明瓶身、綠色瓶蓋）
      rg.position.set(0, -0.68, -0.06);
      box(rg, 0.11, 0.16, 0.11, new THREE.MeshLambertMaterial({ color: '#dcecf0', transparent: true, opacity: 0.75 }), 0, -0.04, 0);
      box(rg, 0.12, 0.04, 0.12, M('#3aa655'), 0, 0.06, 0);
    } else if (kind === 'shuttle') {                        // 羽毛球（球頭朝上）
      rg.position.set(0, -0.7, -0.08); rg.add(makeShuttle());
    } else if (kind === 'paperbag') {                       // 紅色紙提袋（白字），提在手上垂下來
      rg.position.set(0, -0.72, 0);
      box(rg, 0.012, 0.12, 0.012, M('#b71c1c'), 0, -0.02, -0.03); box(rg, 0.012, 0.12, 0.012, M('#b71c1c'), 0, -0.02, 0.03);
      box(rg, 0.1, 0.36, 0.26, M('#e53935'), 0, -0.26, 0);
      box(rg, 0.105, 0.2, 0.03, M('#fbe9e7'), 0, -0.26, -0.06);
    } else if (kind === 'bottle') {                         // 深藍色水壺（握著上面的提把，壺身垂在手下面）
      rg.position.set(0, -0.7, 0);
      box(rg, 0.03, 0.08, 0.1, M('#1c1c1e'), 0, -0.02, 0);                 // 提把
      box(rg, 0.13, 0.06, 0.13, M('#1c1c1e'), 0, -0.09, 0);                // 瓶蓋
      box(rg, 0.12, 0.34, 0.12, M('#3b4c66'), 0, -0.29, 0);                // 壺身
      box(rg, 0.122, 0.04, 0.122, M('#8fa3bf'), 0, -0.36, 0);             // 刻度那圈淺色
    } else if (kind === 'pouch') {                          // 藍底碎花小布袋＋蜜桃色小吊飾，提在手上
      rg.position.set(0, -0.72, 0);
      box(rg, 0.02, 0.12, 0.05, M('#1f6fb0'), 0, -0.04, 0);
      box(rg, 0.08, 0.36, 0.16, M('#1f6fb0'), 0, -0.27, 0);
      for (const [y, z, c] of [[-0.15, -0.04, '#f2f6fa'], [-0.21, 0.04, '#f2d86a'], [-0.27, -0.03, '#f2f6fa'], [-0.33, 0.04, '#8fd0f0'], [-0.39, -0.02, '#f2f6fa'], [-0.17, 0.05, '#8fd0f0']]) { box(rg, 0.086, 0.035, 0.035, M(c), 0, y, z); box(rg, 0.035, 0.03, 0.166, M(c), (z > 0 ? 0.015 : -0.015), y - 0.02, 0); }
      box(rg, 0.06, 0.08, 0.06, M('#f6d8c0'), 0.06, -0.15, -0.06);
    } else if (kind === 'magazine') {                       // 雜誌（彩色封面朝前，斜斜拿在手上）
      rg.position.set(0.02, -0.62, -0.2); rg.rotation.set(0, 0, -0.35);
      box(rg, 0.3, 0.4, 0.02, M('#eef3f6'), 0, 0.12, 0);
      box(rg, 0.26, 0.24, 0.005, M('#e8823a'), 0.0, 0.17, -0.012);
      box(rg, 0.1, 0.12, 0.006, M('#c0392b'), 0.07, 0.2, -0.014);
      box(rg, 0.26, 0.04, 0.005, M('#3a8fd0'), 0, 0.3, -0.012);
    } else if (kind === 'bouquet') {                        // 花束：粉白包裝紙、紅玫瑰＋粉色洋桔梗、小雛菊、紅緞帶（抱在胸前斜斜往上）
      rg.position.set(0.16, -0.42, -0.24); rg.rotation.set(-0.45, 0, -0.35);
      box(rg, 0.16, 0.3, 0.16, M('#f3dcd6'), 0, 0.02, 0);
      box(rg, 0.32, 0.14, 0.3, M('#f7ece8'), 0, 0.22, 0);
      box(rg, 0.17, 0.06, 0.17, M('#c62828'), 0, -0.08, 0);
      const flowers = [['#c62828', -0.08, -0.07], ['#c62828', 0.08, 0.06], ['#f4b6c8', 0.08, -0.07], ['#f4b6c8', -0.08, 0.07], ['#c62828', 0, 0]];
      for (const [c, x, z] of flowers) box(rg, 0.11, 0.1, 0.11, M(c), x, 0.33, z);
      for (const [x, z] of [[-0.14, 0], [0.14, 0.01], [0, -0.14], [0.01, 0.14]]) {
        box(rg, 0.06, 0.02, 0.06, M('#ffffff'), x, 0.34, z);
        box(rg, 0.025, 0.025, 0.025, M('#f2c400'), x, 0.355, z);
      }
    }
  };
  if (look.holdL) holdItem(armL, look.holdL);
  if (look.holdR) holdItem(armR, look.holdR);


  box(g, 0.47, 0.12, 0.27, pants, 0, 0.72, 0);
  const leg = (side) => {
    const p = pivot(side * 0.12, 0.7);
    const k = new THREE.Group(); k.position.set(0, KNEE, 0); p.add(k);   // 膝蓋：小腿、襪子、鞋子掛在這裡（平常不轉，跟以前一樣）
    const lo = (w, h, d, m, x, y, z) => box(k, w, h, d, m, x, y - KNEE, z);   // 膝蓋以下的方塊（y 照原本從大腿根算）
    if (look.shorts) {                                      // 短褲：膝蓋以下是腿和襪子
      box(p, 0.22, 0.26, 0.23, pants, 0, -0.13, 0);
      if (look.stripe) box(p, 0.02, 0.26, 0.06, cloth(look.stripe), side * 0.115, -0.13, 0);
      lo(0.15, 0.24, 0.16, skin, 0, -0.38, 0);
      if (look.socks) lo(0.16, 0.1, 0.17, cloth(look.socks), 0, -0.53, 0);
    } else {
      const lw = look.widePants ? 0.24 : 0.21, ld = look.widePants ? 0.26 : 0.22;   // widePants：寬褲
      box(p, lw, -KNEE, ld, pants, 0, KNEE / 2, 0); lo(lw, 0.58 + KNEE, ld, pants, 0, (KNEE - 0.58) / 2, 0);   // 長褲分成膝蓋上、下兩段
      if (look.stripe) { box(p, 0.02, -KNEE, 0.06, cloth(look.stripe), side * 0.11, KNEE / 2, 0); lo(0.02, 0.58 + KNEE, 0.06, cloth(look.stripe), side * 0.11, (KNEE - 0.58) / 2, 0); }   // 運動褲側條
    }
    if (look.sandals) {                                     // 涼鞋：鞋底、露出腳、兩條寬帶
      lo(0.19, 0.05, 0.25, skin, 0, -0.615, -0.04);
      lo(0.21, 0.035, 0.29, shoe, 0, -0.65, -0.04);
      for (const z of [-0.1, 0.0]) lo(0.2, 0.06, 0.045, shoe, 0, -0.612, z);
    } else lo(0.21, 0.09, 0.27, shoe, 0, -0.62, -0.03);
    p.userData.shin = k;
    return p;
  };
  const legL = leg(-1), legR = leg(1);
  if (look.rider) {                                          // 英雄戰鬥服（rider: { white, accent }）：狐狸耳頭盔、白色胸甲和護肩、白護腕、黑手套、橘色護膝和護脛、腰帶扣
    const wm = cloth(look.rider.white || '#f2f2f0'), am = cloth(look.rider.accent || '#e8561c'), km = cloth('#1a1a1c'), sm = new THREE.MeshLambertMaterial({ color: '#c9ced4', emissive: '#333' });
    [-1, 1].forEach((sx) => {
      const eg = new THREE.Group(); eg.position.set(sx * 0.14, 1.78 - NECK, 0.02); eg.rotation.z = -sx * 0.25; hg.add(eg);   // 三角形狐狸耳：下寬上尖
      box(eg, 0.17, 0.1, 0.12, wm, 0, 0.05, 0); box(eg, 0.11, 0.09, 0.1, wm, 0, 0.14, 0); box(eg, 0.05, 0.07, 0.08, wm, 0, 0.22, 0);
      box(eg, 0.05, 0.15, 0.01, am, 0, 0.12, -0.065);
    });
    box(g, 0.44, 0.26, 0.04, wm, 0, 1.16, -0.155);            // 胸甲
    box(g, 0.05, 0.03, 0.045, am, 0.14, 1.06, -0.16); box(g, 0.08, 0.03, 0.045, am, -0.1, 1.27, -0.16);
    box(g, 0.48, 0.05, 0.29, km, 0, 0.84, 0); box(g, 0.16, 0.09, 0.04, sm, 0, 0.84, -0.15); box(g, 0.06, 0.06, 0.045, am, 0, 0.84, -0.16);   // 腰帶、扣環
    for (const a of [armL, armR]) {
      box(a, 0.27, 0.13, 0.29, wm, 0, -0.03, 0);              // 護肩
      box(a, 0.05, 0.08, 0.02, am, 0, -0.03, -0.15);
      box(a, 0.21, 0.13, 0.23, wm, 0, -0.42, 0);              // 護腕
      box(a, 0.17, 0.12, 0.19, km, 0, -0.63, 0);              // 黑手套
    }
    for (const l of [legL, legR]) {
      box(l.userData.shin, 0.24, 0.13, 0.09, am, 0, -0.3 - KNEE, -0.1);   // 護膝（掛在膝蓋上，跪下時跟著小腿）
      box(l.userData.shin, 0.23, 0.1, 0.24, am, 0, -0.5 - KNEE, 0);       // 護脛
    }
  }

  if (look.heartJacket) {                                    // 敞開的外套加花樣（heartJacket: { trim, heart }，搭配 openShirt）：前襟兩條白邊、肩膀前面白色拼接、袖子一條白斜紋、全身散布小愛心
    const tm = cloth(look.heartJacket.trim || '#f4f4f2'), hm = cloth(look.heartJacket.heart || look.heartJacket.trim || '#f4f4f2');
    const heart = (par, x, y, z, rotY = 0) => {              // 小愛心：轉 45 度的方塊＋上面兩顆圓角
      const hgp = new THREE.Group(); hgp.position.set(x, y, z); hgp.rotation.y = rotY; par.add(hgp);
      box(hgp, 0.028, 0.028, 0.008, hm, 0, -0.006, 0).rotation.z = Math.PI / 4;
      for (const s of [-1, 1]) box(hgp, 0.02, 0.02, 0.008, hm, s * 0.011, 0.007, 0);
    };
    for (const s of [-1, 1]) {
      box(g, 0.02, 0.6, 0.012, tm, s * 0.11, 0.99, -0.142);                 // 前襟白邊（拉鍊邊）
      box(g, 0.13, 0.07, 0.012, tm, s * 0.17, 1.255, -0.142);               // 肩膀前面的白色拼接
    }
    for (const [x, y] of [[-0.18, 1.1], [-0.14, 0.86], [0.17, 1.12], [0.19, 0.92], [0.14, 0.76], [-0.2, 0.74]]) heart(g, x, y, -0.146);
    for (const [x, y] of [[-0.15, 1.12], [0.08, 1.02], [-0.04, 0.84], [0.16, 0.78]]) heart(g, x, y, 0.146, Math.PI);
    for (const a of [armL, armR]) {
      box(a, 0.196, 0.04, 0.216, tm, 0, -0.34, 0).rotation.z = 0.35;   // 袖子的白斜紋
      heart(a, 0.02, -0.14, -0.108); heart(a, -0.03, -0.48, -0.108); heart(a, 0.03, -0.22, 0.108, Math.PI);
    }
  }
  if (look.beadNeck) for (let i = 0; i < 9; i++) {           // 領口一圈小亮珠（beadNeck：珠子顏色）
    const t = (i / 8 - 0.5) * 2.4;
    box(g, 0.018, 0.018, 0.012, new THREE.MeshLambertMaterial({ color: look.beadNeck, emissive: '#444' }), Math.sin(t) * 0.09, 1.295 - Math.cos(t) * 0.035, -0.14);
  }
  if (look.backpack) {                                       // 後背包（backpack：顏色）：兩條肩帶從肩膀垂到腰前、背後一個包
    const bm = cloth(look.backpack);
    for (const s of [-1, 1]) { box(g, 0.04, 0.06, 0.3, bm, s * 0.14, 1.31, 0); box(g, 0.035, 0.42, 0.014, bm, s * 0.135, 1.08, -0.155); }   // 肩帶（在胸前頭髮的內側才看得到）
    box(g, 0.38, 0.46, 0.16, bm, 0, 1.0, 0.22);
    box(g, 0.3, 0.18, 0.05, bm, 0, 0.88, 0.32);                // 前面的小口袋
  }
  if (look.cat) {                                            // 尾巴：從背後往上翹（會擺動）
    const tail = new THREE.Group(); tail.position.set(0, 0.78, 0.13); g.add(tail);
    box(tail, 0.08, 0.08, 0.36, hair, 0, 0.06, 0.16).rotation.x = -0.35;
    box(tail, 0.08, 0.3, 0.08, hair, 0, 0.26, 0.33);
    box(tail, 0.085, 0.08, 0.085, cloth(look.pal.h), 0, 0.42, 0.33);
    g.userData.tail = tail;
  }

  g.userData.limbs = { armL, armR, legL, legR, shinL: legL.userData.shin, shinR: legR.userData.shin };
  if (skirtP) skirtP.userData.len = look.skirt ? 0.62 : 0.32;   // 腰（關節）以下的裙長
  g.userData.skirt = skirtP;                                 // 裙子的關節（沒穿裙子是 null）
  g.userData.setFace = (ex) => { const m = faceTex(NPC_FACES.includes(ex) ? ex : 'normal'); if (faceMat.map !== m) faceMat.map = m; };
  // 合併每個部位裡的小方塊（效能）：身體、頭、手、腳、尾巴、手上拿的東西各自合成幾塊，關節照樣可以擺動作；
  //   頭（六面不同材質）不合併，換表情照常。全校幾十位老師，一張畫面可以少下幾百次繪圖指令
  const groups = []; g.traverse((o) => { if (o.isGroup) groups.push(o); });
  for (const grp of groups) {
    mergeStatic(grp.children.filter((o) => o.isMesh && !o.children.length && !Array.isArray(o.material)
      && o.material.isMeshLambertMaterial && !o.material.transparent), grp, 1000);
  }
  return g;
}

// NPC 的表情：平常、眨眼、開心笑、眨眼吐舌、驚訝、難過、想睡、吐舌頭
export const NPC_FACES = ['normal', 'blink', 'happy', 'wink', 'surprised', 'sad', 'sleepy', 'tongue'];
function faceDrawer(look) {
  if (look.paperFace) return (c, ex) => drawPaperFace(c, look, ex);
  const rows = look.face, pal = look.pal;
  const skin = look.cat ? 'W' : 'S', eyeCh = look.cat ? 'Ep' : 'EWep', eyeBg = look.cat ? 'L' : skin;
  // 找出符合條件的像素範圍（左眼、右眼、嘴巴）
  const box = (test) => {
    let b = null;
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (!test(ch, x, y)) return;
      b ||= { x0: x, x1: x, y0: y, y1: y };
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    }));
    return b;
  };
  const eyes = [box((ch, x) => x < 8 && eyeCh.includes(ch)), box((ch, x) => x >= 8 && eyeCh.includes(ch))];
  const mouth = box((ch, x, y) => y >= 9 && 'MT'.includes(ch));
  const dark = pal.E || '#222222', mc = pal.M || dark, tongue = '#e8607a', inside = '#5a1e22';
  return (c, ex) => {
    rows.forEach((row, y) => [...row].forEach((ch, x) => { c.fillStyle = pal[ch]; c.fillRect(x, y, 1, 1); }));
    const dot = (col, x, y, w = 1, h = 1) => { if (w > 0 && h > 0) { c.fillStyle = col; c.fillRect(x, y, w, h); } };
    const W = (b) => b.x1 - b.x0 + 1, H = (b) => b.y1 - b.y0 + 1;
    const clear = (b, bg) => dot(pal[bg], b.x0, b.y0, W(b), H(b));
    // 眼睛
    const closed = (b, low) => { if (!b) return; clear(b, eyeBg); dot(dark, b.x0, low ? b.y1 : b.y0 + (H(b) >> 1), W(b), 1); };   // 閉眼：一條線
    const arch = (b) => {                                                  // 笑瞇瞇：∩
      if (!b) return;
      clear(b, eyeBg);
      const y = b.y0 + (H(b) >= 3 ? 1 : 0);
      dot(dark, b.x0, y, W(b), 1); dot(dark, b.x0 - 1, y + 1); dot(dark, b.x1 + 1, y + 1);
    };
    // 嘴巴
    const m = mouth;
    const mw = m ? W(m) : 0, cx = m ? m.x0 + ((mw - 2) >> 1) : 0;
    const grin = () => {                                                   // 張嘴大笑
      clear(m, skin);
      dot(mc, m.x0, m.y0, mw, 1);
      dot(mc, m.x0, m.y0 + 1, mw, 1); dot(inside, m.x0 + 1, m.y0 + 1, mw - 2, 1); dot(tongue, cx, m.y0 + 1, 2, 1);
      dot(mc, m.x0 + 1, m.y0 + 2, mw - 2, 1);
    };
    const oh = () => {                                                     // 驚訝：O
      clear(m, skin);
      const sz = mw >= 4 ? 3 : 2, ox = m.x0 + ((mw - sz) >> 1);
      dot(mc, ox, m.y0, sz, sz); if (sz === 3) dot(inside, ox + 1, m.y0 + 1);
    };
    const frown = () => { clear(m, skin); dot(mc, m.x0 + 1, m.y0, mw - 2, 1); dot(mc, m.x0, m.y0 + 1); dot(mc, m.x1, m.y0 + 1); };
    const flat = () => { clear(m, skin); dot(mc, m.x0 + 1, m.y0 + (H(m) >> 1), Math.max(1, mw - 2), 1); };
    const tongueOut = () => { clear(m, skin); dot(mc, m.x0, m.y0, mw, 1); dot(tongue, cx, m.y0 + 1, 2, 2); };
    if (ex === 'blink') { closed(eyes[0]); closed(eyes[1]); }
    else if (ex === 'happy') { arch(eyes[0]); arch(eyes[1]); if (m) grin(); }
    else if (ex === 'wink') { closed(eyes[1]); if (m) tongueOut(); }
    else if (ex === 'surprised') { if (m) oh(); }
    else if (ex === 'sad') { if (m) frown(); }
    else if (ex === 'sleepy') { closed(eyes[0], true); closed(eyes[1], true); if (m) flat(); }
    else if (ex === 'tongue') { if (m) tongueOut(); }
  };
}

/* ---------- 羽球拍（握把在原點、拍面往 +y）、羽毛球（球頭在下、羽毛往 +y） ---------- */

export function makeRacket() {
  const g = new THREE.Group(), bk = new THREE.MeshLambertMaterial({ color: '#1f1f22' });
  const box = (w, h, d, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bk); m.position.set(x, y, 0); g.add(m); return m; };
  box(0.045, 0.2, 0.045, 0, 0);                                // 握把
  box(0.018, 0.26, 0.018, 0, 0.23);                            // 拍桿
  const cy = 0.5, rw = 0.2, rh = 0.26;                          // 拍框（方塊拼成的橢圓）
  box(0.02, rh - 0.08, 0.02, -rw / 2, cy); box(0.02, rh - 0.08, 0.02, rw / 2, cy);
  box(rw - 0.06, 0.02, 0.02, 0, cy + rh / 2); box(rw - 0.06, 0.02, 0.02, 0, cy - rh / 2);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) box(0.04, 0.04, 0.02, sx * (rw / 2 - 0.02), cy + sy * (rh / 2 - 0.02));
  const net = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.01, rh - 0.01), new THREE.MeshLambertMaterial({ color: '#e8e8e8', transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  net.position.set(0, cy, 0); g.add(net);
  return g;
}
export function makeShuttle() {
  const g = new THREE.Group();
  const cork = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.05), new THREE.MeshLambertMaterial({ color: '#f4f2ec' }));
  cork.position.y = 0.02; g.add(cork);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.052), new THREE.MeshLambertMaterial({ color: '#222222' }));
  band.position.y = 0.045; g.add(band);
  const fe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.09, 8, 1, true), new THREE.MeshLambertMaterial({ color: '#fbfaf5', side: THREE.DoubleSide }));
  fe.position.y = 0.095; g.add(fe);
  return g;
}

/* ---------- 方塊樹 ---------- */

export function addBlockTree(batch, x, z, s = 1) {
  const trunkH = Math.round(3 * s);
  batch.box(mat('log', '#ffffff'), 0.7, trunkH, 0.7, x, trunkH / 2, z);
  const leaves = mat('leaves');
  batch.box(leaves, 3, 2, 3, x, trunkH + 0.6, z);
  batch.box(leaves, 1.8, 1, 1.8, x, trunkH + 2.1, z);
}

/* ---------- 方塊雲 ---------- */

export function makeClouds(count = 18, spread = 260, y = 70) {
  const group = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, emissive: '#ffffff', emissiveIntensity: 0.4 });
  const r = rng(99);
  for (let i = 0; i < count; i++) {
    const cloud = new THREE.Group();
    const n = 2 + (r() * 4 | 0);
    for (let k = 0; k < n; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(8 + r() * 14, 3, 6 + r() * 10), m);
      b.position.set(k * 7 - n * 3 + r() * 4, 0, r() * 8 - 4);
      cloud.add(b);
    }
    cloud.position.set((r() - 0.5) * spread * 2, y + r() * 15, (r() - 0.5) * spread * 2);
    group.add(cloud);
  }
  group.userData.spread = spread;
  return group;
}

export { tex, canvasTex };

// photo-blocks 的紙藝大眼臉（從 photo-blocks js/figure/faces.js 抄過來）：上面 5 行是頭髮，下面整片皮膚，再畫大眼睛和嘴巴
function drawPaperFace(c, look, ex) {
  const pal = look.pal;
  look.face.forEach((row, y) => [...row].forEach((ch, x) => { c.fillStyle = pal[ch]; c.fillRect(x, y, 1, 1); }));
  c.fillStyle = pal.S; c.fillRect(0, 5, 16, 11);
  const dot = (color, x, y, w = 1, h = 1) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const dark = pal.E || '#28232c', mouth = pal.M || '#95414c', white = '#fff9ed', pink = '#ee879b';
  const eye = (x, closed = false, sleepy = false) => {
    if (closed) { dot(dark, x, 7, 4, 1); return; }
    dot(white, x + 1, 5, 2, 4); dot(white, x, 6, 4, 2); dot(dark, x + 1, 6, 2, 2);
    if (sleepy) { dot(pal.S, x, 5, 4, 2); dot(dark, x, 7, 4, 1); }
  };
  const arch = (x) => { dot(dark, x + 1, 6, 2, 1); dot(dark, x, 7); dot(dark, x + 3, 7); };
  if (ex === 'happy') { arch(2); arch(10); }
  else if (ex === 'wink') { eye(2); dot(dark, 10, 6); dot(dark, 11, 7); dot(dark, 12, 6); }
  else { eye(2, ex === 'blink', ex === 'sleepy'); eye(10, ex === 'blink', ex === 'sleepy'); }
  if (ex === 'sad') { dot(dark, 2, 4, 2); dot(dark, 4, 3, 2); dot(dark, 10, 3, 2); dot(dark, 12, 4, 2); }
  else if (ex === 'surprised') { dot(dark, 3, 3, 2); dot(dark, 11, 3, 2); }
  if (ex === 'happy') { dot(mouth, 4, 10, 8, 2); dot(mouth, 5, 12, 6, 2); dot(white, 5, 10, 6, 1); dot(pink, 6, 12, 4, 1); }
  else if (ex === 'surprised') { dot(mouth, 6, 10, 4, 4); dot('#552a30', 7, 11, 2, 2); }
  else if (ex === 'sad') { dot(mouth, 6, 11, 4); dot(mouth, 5, 12); dot(mouth, 10, 12); }
  else if (ex === 'sleepy') dot(mouth, 6, 12, 4);
  else if (ex === 'tongue' || ex === 'wink') { dot(mouth, 5, 11, 6); dot(pink, 7, 12, 3, 2); }
  else { dot(mouth, 4, 11, 2); dot(mouth, 10, 11, 2); dot(mouth, 6, 12, 4); }
}

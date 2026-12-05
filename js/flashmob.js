/* 操場彩蛋「健康操快閃」（使用者 12-05 點子，參考 115 學年度體育表演會照片）
   走進籃球場中間發光的圈圈：一群穿紅色 polo 制服的小朋友從兩側跑進來排好，一起跳 10 秒健康操，揮手後跑走。
   - 充氣拱門＋萬國旗會跟著「充氣」冒出來，跳完再消下去（體育表演會布置還在的期間，拱門本來就在，就不另外做）
   - 人數：電腦 48 人；手機、平板或已經自動關陰影的電腦 24 人
   - 只在自己的畫面上播，不會同步給線上的同學
   本機測試：網址加 ?flashmob 會直接開始；或在主控台打 __flashmob.start() */
import * as THREE from 'three';
import { makeBlockPerson, mergeStatic } from './blocks.js?v=368';
import { buildArch } from './field.js?v=368';
import { SPORTS_DAY_ON } from './event-dates.js?v=368';
import { T, scene, floors, player, mode, setMode, makeLabel, toast, frameHooks, AVATAR_SCALE, act, cam, renderer, passMark } from './app.js?v=368';

const C = window.CAMPUS, S = C.PX_PER_M, [OX, OY] = C.ORIGIN, TR = C.outdoor.track;
const FX = (TR.center[0] - OX) / S, FZ = (TR.center[1] - OY) / S, FB = TR.size[1] / S / 2;   // 操場中心、南北半寬
const RING = { x: FX + 0.5, z: FZ - 4.6, r: 1.3 };       // 觸發圈：北邊那座籃球場中間（站在這裡往南看，隊伍在前面、拱門在後面，跟照片一樣）
const COLS = 8, GAP_X = 1.7, GAP_Z = 1.55, Z0 = FZ - 1.2;  // 隊形：8 人一排，交錯排
const BEAT = 0.5, DANCE = 10, RUN_IN = 2.2, BYE = 1.4, RUN_OUT = 2.2;

const root = new THREE.Group(); root.visible = false; scene.add(root);

/* ---- 觸發圈（地上一圈會呼吸的黃光＋頭上的 🎵 牌子） ---- */
const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.7, depthWrite: false });
const ring = new THREE.Mesh(new THREE.RingGeometry(RING.r - 0.18, RING.r, 40).rotateX(-Math.PI / 2), ringMat);
const dot = new THREE.Mesh(new THREE.CircleGeometry(RING.r - 0.18, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.18, depthWrite: false }));
ring.position.set(RING.x, 0.07, RING.z); dot.position.set(RING.x, 0.065, RING.z);
const sign = makeLabel('🎵', T('站上來看看', 'Step in!'), RING.x, 2.4, RING.z, { bg: '#d6202a', h: 0.7 });
const marker = new THREE.Group(); marker.add(ring, dot, sign); scene.add(marker);

/* ---- 小朋友：一起畫（InstancedMesh）——男生、女生各做一個樣本，每個部位的小方塊先合併，
   之後所有小朋友的同一個部位一次畫完：不管幾個人，整群只要幾十次繪圖（平板也跑得動）。
   每個小朋友本身只是一組看不見的「骨架」（身體＋左右手腳的轉軸），動作照樣轉骨架，每張畫面再把位置抄到 InstancedMesh */
const MAXK = 48, LIMBS = ['armL', 'armR', 'legL', 'legR'];
const protos = {};
function proto(gender) {
  if (protos[gender]) return protos[gender];
  const p = makeBlockPerson(gender);
  for (const [k, v] of Object.entries(p.userData.limbs)) v.name = k;
  const groups = []; p.traverse((x) => { if (x.isGroup) groups.push(x); });
  for (const grp of groups) {
    for (const m of grp.children.filter((x) => x.isMesh && !x.visible)) grp.remove(m);
    mergeStatic(grp.children.filter((x) => x.isMesh && !Array.isArray(x.material)), grp, 1000);
  }
  const parts = [], pivots = {};
  for (const k of LIMBS) pivots[k] = p.userData.limbs[k].position.clone();
  p.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    m.updateMatrix();
    const inst = new THREE.InstancedMesh(m.geometry, m.material, MAXK);
    inst.count = 0; inst.frustumCulled = false; inst.castShadow = false; inst.receiveShadow = false;
    root.add(inst);
    parts.push({ inst, local: m.matrix.clone(), limb: m.parent === p ? null : m.parent.name });
  });
  return (protos[gender] = { parts, pivots });
}
function kid(gender) {
  const P = proto(gender), g = new THREE.Group();
  g.userData.limbs = {};
  for (const k of LIMBS) { const pv = new THREE.Group(); pv.position.copy(P.pivots[k]); g.add(pv); g.userData.limbs[k] = pv; }
  g.userData.gender = gender;
  return g;
}
const M4 = new THREE.Matrix4();
function syncKids(list) {                                          // 把每個骨架的位置、姿勢抄到 InstancedMesh
  for (const gender of ['boy', 'girl']) {
    const P = protos[gender]; if (!P) continue;
    let i = 0;
    for (const k of list) {
      if (k.g.userData.gender !== gender) continue;
      k.g.updateMatrixWorld(true);
      for (const pt of P.parts) pt.inst.setMatrixAt(i, M4.multiplyMatrices(pt.limb ? k.g.userData.limbs[pt.limb].matrixWorld : k.g.matrixWorld, pt.local));
      i++;
    }
    for (const pt of P.parts) { pt.inst.count = i; pt.inst.instanceMatrix.needsUpdate = true; }
  }
}

/* ---- 萬國旗：三條橫過隊伍上方的彩色三角旗 ---- */
function bunting() {
  const cols = ['#d32f2f', '#f2c230', '#2e9e48', '#2f7fd8', '#ffffff', '#7b3fb5', '#f26a2a'].map((c) => new THREE.Color(c));
  const pos = [], col = [], rope = [];
  const half = COLS * GAP_X / 2 + 3;
  for (const [k, z] of [[0, Z0 + 1.0], [1, Z0 + 4.6], [2, Z0 + 8.2]]) {
    const n = 26, y0 = 5.2 - k * 0.15;
    const at = (t) => [FX - half + t * half * 2, y0 - Math.sin(t * Math.PI) * 0.9, z];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = at(i / n), [x2, y2] = at((i + 0.8) / n), [xm, ym] = at((i + 0.4) / n);
      pos.push(x1, y1, z, x2, y2, z, xm, ym - 0.55, z);
      const c = cols[(i + k * 3) % cols.length]; for (let j = 0; j < 3; j++) col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i <= 30; i++) rope.push(new THREE.Vector3(...at(i / 30)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  for (let k = 0; k < 3; k++) g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rope.slice(k * 31, k * 31 + 31)), new THREE.LineBasicMaterial({ color: '#666666' })));
  return g;
}

/* ---- 舞步：每個動作 4 拍（2 秒），共 5 個 ---- */
const ARM = 1;                                                     // 跟 online.js 的 ARM_SIDE 一樣：右手往側邊舉是 +z
const ease = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
function dance(g, t) {
  const { armL, armR, legL, legR } = g.userData.limbs;
  const move = Math.min(4, Math.floor(t / (BEAT * 4))), b = t / BEAT, ph = b * Math.PI;   // ph：一拍半圈
  const into = Math.min(1, (t % (BEAT * 4)) * 6);                  // 換動作的頭 0.17 秒慢慢接上
  let aL = 0, aR = 0, fL = 0, fR = 0, lL = 0, lR = 0, sL = 0, sR = 0, bend = 0, y = 0;
  if (move === 0) {                                                // 雙手平舉＋膝蓋一蹲一蹲（照片這個動作）
    aR = Math.PI / 2; aL = -Math.PI / 2; y = -Math.abs(Math.sin(ph)) * 0.08;
  } else if (move === 1) {                                         // 雙手舉高成 V 字，左右搖
    aR = 2.6 + Math.sin(ph) * 0.15; aL = -2.6 + Math.sin(ph) * 0.15; bend = Math.sin(ph / 2) * 0.1;
  } else if (move === 2) {                                         // 側彎：兩拍往右、兩拍往左
    const s = Math.sin(ph / 2); aR = 2.9; aL = -2.9; bend = s * 0.32;
  } else if (move === 3) {                                         // 原地踏步、雙手往前拍手
    const s = Math.sin(ph); fL = fR = -Math.PI / 2; aR = (0.25 + Math.max(0, s) * 0.25) * ARM; aL = -aR; lL = s * 0.45; lR = -s * 0.45;
  } else {                                                         // 開合跳：雙手 V、腳張開
    const s = Math.abs(Math.sin(ph)); aR = 0.5 + s * 2.1; aL = -aR; sL = -s * 0.32; sR = s * 0.32; y = s * 0.32;
  }
  const k = into;
  armR.rotation.z = ease(armR.rotation.z, aR * ARM, k); armL.rotation.z = ease(armL.rotation.z, aL * ARM, k);
  armR.rotation.x = ease(armR.rotation.x, fR, k); armL.rotation.x = ease(armL.rotation.x, fL, k);
  legL.rotation.x = ease(legL.rotation.x, lL, k); legR.rotation.x = ease(legR.rotation.x, lR, k);
  legL.rotation.z = ease(legL.rotation.z, sL, k); legR.rotation.z = ease(legR.rotation.z, sR, k);
  g.rotation.z = ease(g.rotation.z, bend, k);
  return y;
}
function rest(g) {
  const { armL, armR, legL, legR } = g.userData.limbs;
  for (const l of [armL, armR, legL, legR]) l.rotation.set(0, 0, 0);
  g.rotation.z = 0;
}
function run(g, phase) {                                           // 跑步：手腳前後擺
  const { armL, armR, legL, legR } = g.userData.limbs, s = Math.sin(phase);
  armL.rotation.set(s * 1.0, 0, 0); armR.rotation.set(-s * 1.0, 0, 0); legL.rotation.set(-s * 0.8, 0, 0); legR.rotation.set(s * 0.8, 0, 0);
  g.rotation.z = 0;
  return Math.abs(Math.sin(phase)) * 0.08;
}

/* ---- 一場表演 ---- */
let show = null, inside = false, cool = 0;
function start() {
  if (show) return;
  const many = !matchMedia('(pointer: coarse)').matches && renderer.shadowMap.enabled;
  const rows = many ? 6 : 3, kids = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    const g = kid(Math.random() < 0.5 ? 'girl' : 'boy');
    const sc = AVATAR_SCALE * (0.88 + Math.random() * 0.16); g.scale.setScalar(sc);
    const hx = FX + (c - (COLS - 1) / 2) * GAP_X + (r % 2 ? GAP_X / 2 : 0), hz = Z0 + r * GAP_Z * (many ? 1 : 2);
    const side = c < COLS / 2 ? -1 : 1, sx = FX + side * (COLS * GAP_X / 2 + 8 + Math.random() * 4), sz = hz + (Math.random() - 0.5) * 3;
    g.position.set(sx, 0, sz);
    kids.push({ g, hx, hz, sx, sz, side, lag: Math.random() * 0.12, go: Math.random() * 0.5, phase: Math.random() * 6 });
  }
  const deco = new THREE.Group(); deco.add(bunting());
  if (!SPORTS_DAY_ON) buildArch(deco, FX + 0.5, FZ + FB - 0.9, null);   // 體育表演會期間拱門本來就在
  deco.scale.y = 0.02; root.add(deco);
  root.visible = true; marker.visible = false;
  const labels = floors[1].labels.visible; floors[1].labels.visible = false;                                // 名牌（「操場」大牌子）先收起來，才不會擋住隊伍
  show = { t: 0, kids, deco, mode, zoom: cam.zoom, labels };
  if (mode !== 'third') setMode('third');
  player.yaw = Math.PI; player.pitch = 0.05;                       // 轉身面向隊伍（南邊）
  toast(T('🎉 彩蛋：健康操時間！大家一起來跳～', '🎉 Surprise! Exercise time — let’s dance together!'));
  passMark('eggs', 'flashmob');
}
function stop() {
  syncKids([]);
  root.remove(show.deco);
  show.deco.traverse((o) => { o.geometry?.dispose(); });
  if (show.mode !== 'third' && mode === 'third') setMode(show.mode);
  cam.zoom = show.zoom;
  floors[1].labels.visible = show.labels;
  show = null; root.visible = false; marker.visible = true; cool = 60;
}
function tick(dt) {
  const t = performance.now() / 1000;
  if (!show) {
    ringMat.opacity = 0.45 + Math.sin(t * 3) * 0.25;
    sign.position.y = 2.4 + Math.sin(t * 2) * 0.08;
    cool = Math.max(0, cool - dt);
    const onField = player.floor === floors[1] && mode !== 'bird' && !act.busy;
    const now = onField && Math.hypot(player.x - RING.x, player.z - RING.z) < RING.r;
    if (now && !inside && cool <= 0) start();
    else if (now && !inside) toast(T('🎵 小朋友去喝水了，等一下再來跳～', '🎵 The kids are taking a water break. Try again in a minute!'));
    inside = now;
    return;
  }
  show.t += dt;
  const s = show.t, tD = s - RUN_IN, tB = tD - DANCE, tO = tB - BYE;
  // 鏡頭拉遠一點、慢慢拉，看得到整個隊伍
  cam.zoom += (show.zoom * 2.2 - cam.zoom) * Math.min(1, dt * 1.5);
  // 拱門、萬國旗：充氣冒出來（彈一下），結束時消下去
  const up = Math.min(1, s / 1.2), down = tO > 0 ? Math.max(0.02, 1 - tO / 1.2) : 1;
  show.deco.scale.y = Math.max(0.02, (up < 1 ? 1 - Math.pow(1 - up, 3) + Math.sin(up * Math.PI) * 0.15 : 1) * down);
  for (const k of show.kids) {
    const g = k.g;
    let y = 0;
    if (tD < 0) {                                                  // 跑進來
      const p = Math.min(1, Math.max(0, (s - k.go) / (RUN_IN - k.go - 0.1)));
      const e = 1 - Math.pow(1 - p, 2);
      g.position.x = k.sx + (k.hx - k.sx) * e; g.position.z = k.sz + (k.hz - k.sz) * e;
      if (p < 1) { k.phase += dt * 14; y = run(g, k.phase); g.rotation.y = Math.atan2(-(k.hx - k.sx), -(k.hz - k.sz)); }
      else { rest(g); g.rotation.y += (0 - g.rotation.y) * Math.min(1, dt * 10); }
    } else if (tB < 0) {                                           // 跳舞（每個人慢一點點，比較像真的小朋友）
      g.rotation.y += (0 - g.rotation.y) * Math.min(1, dt * 10);
      y = dance(g, Math.max(0, tD - k.lag));
    } else if (tO < 0) {                                           // 揮手、跳一下
      rest(g);
      g.userData.limbs.armR.rotation.z = (2.5 + Math.sin(tB * 12 + k.lag * 30) * 0.4) * ARM;
      y = Math.max(0, Math.sin(Math.min(1, tB / 0.6) * Math.PI)) * 0.3;
    } else {                                                       // 跑走
      const p = Math.min(1, tO / RUN_OUT), e = p * p;
      g.position.x = k.hx + (k.sx - k.hx) * e; g.position.z = k.hz + (k.sz - k.hz) * e;
      g.rotation.y = Math.atan2(-(k.sx - k.hx), -(k.sz - k.hz));
      k.phase += dt * 14; y = run(g, k.phase);
    }
    g.position.y = y;
  }
  syncKids(show.kids);
  if (tO >= RUN_OUT) stop();
}
frameHooks.push(tick);

window.__flashmob = { start, get show() { return show; } };
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('flashmob')) setTimeout(start, 1500);

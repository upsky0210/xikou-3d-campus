/* ---------------- 🎒 劇本：新生入學・第一天（打樣，自動播放） ----------------
   規劃：docs/新生入學規劃.md。平常不載入，網址 ?story=newstudent 才載入；錄影：tools/record-drill.mjs（STORY=newstudent）。
   主角就是你的角色（自動播放：程式帶著走），爸爸媽媽、同學是臨時做的；林老師（一年一班導師）、方老師（圖書館）、林護理師（健康中心）是校園裡原本的老師。
   流程：校門口跟爸媽說再見 → 穿堂 → 丙梯走上 2 樓（學生不坐電梯）→ 林老師在一年一班門口迎接 → 書包放置物櫃、坐好 →
         去 2 樓電梯旁女廁洗手 → 回教室坐好 → 下課鐘響 → 下課四選一（操場：跑步、溜滑梯／中庭：扯鈴、看烏龜／圖書館：借書／
         操場跌倒，同學陪去健康中心）→ 上課鐘響、結束。
   寫法：每一段是一個產生器（function*），每張畫面 yield 一次拿到 dt；walk() 走一段路（可以跨樓層爬樓梯）、say() 下面字幕、card() 黑底大字轉場。 */
import * as THREE from 'three';
import { swapAvatar, T, scene, camera, player, avatar, rooms, floors, act, toast, setMode, mode, groundAt, placeNPC, placeAt,
  frameHooks, limbs, resetPose, NPCS, findPath, WALL_T } from './app.js?v=416';
import { makeBlockNPC, makeBlockPerson } from './blocks.js?v=416';
import { makeCrowd } from './crowd.js?v=416';

const yawOf = (fx, fz) => Math.atan2(-fx, -fz);                // 面向 (fx, fz) 的角度（跟 app.js 一樣）
const turnTo = (cur, want, k) => cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * k;
const F = (id) => floors.find((x) => x.id === id);
const WALK = 2.0, RUN = 3.6;
const SLIDE_CAM = [6, 2.2, -6];                       // 溜滑梯的鏡頭：在滑梯中心的哪裡（x、高、z）                                    // 12-10 阿喵老師：走路加快（原本 1.5、3.2）

/* ---- 爸爸、媽媽：一般家長造型（不是哪一位真的家長） ---- */
const FACE = (hair, mouth = 'MMMMMMMM') => [hair[0], hair[0], hair[0], hair[1], 'HSSSSSSSSSSSSSSH', 'HSSSSSSSSSSSSSSH', 'HSSSSSSSSSSSSSSH',
  'HSSEEESSSSEEESSH', 'HSSEWESSSSEWESSH', 'HSSSSSSSSSSSSSSH', 'HSSSSSSNNSSSSSSH', 'HSSSSSSSSSSSSSSH', `HSSS${mouth}SSSH`, 'HSSSSMTTTTMSSSSH', 'HSSSSSMMMMSSSSSH', 'HSSSSSSSSSSSSSSH'];
const DAD = {
  skin: '#e8c3a4', hair: '#1c1a19', top: '#2f4f7f', collar: '#2f4f7f', pants: '#c9b48a', shoe: '#4a3a2c', shortHair: true,
  pal: { H: '#1c1a19', h: '#2b2725', S: '#e8c3a4', E: '#22140e', W: '#ffffff', N: '#d2a586', M: '#a8544a', T: '#ffffff' },
  face: FACE(['HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH']),
};
const MOM = {
  skin: '#f2d2bb', hair: '#3a2a22', top: '#f2b8c6', pants: '#4a6fa5', shoe: '#e8e2da', longHair: true,
  pal: { H: '#3a2a22', h: '#4a362c', S: '#f2d2bb', E: '#22140e', W: '#ffffff', N: '#e2b49a', M: '#c0606a', T: '#ffffff' },
  face: FACE(['HHHHHHHHHHHHHHHH', 'HHHHHSSSSSSHHHHH']),
};

/* ---- 姿勢 ---- */
//   方塊人的 rotation.x：正的＝往前（臉在 -Z）、負的＝往後；小腿（shinL／shinR）在膝蓋彎，負的＝往後彎
const L4 = ['armL', 'armR', 'legL', 'legR', 'shinL', 'shinR'];
const zero = (L) => { for (const k of L4) L[k]?.rotation.set(0, 0, 0); };
function sitPose(L) {                                  // 坐在椅子上：大腿往前、小腿垂直往下、手放在桌上
  L.legL.rotation.set(1.5, 0, 0); L.legR.rotation.set(1.5, 0, 0); L.shinL?.rotation.set(-1.5, 0, 0); L.shinR?.rotation.set(-1.5, 0, 0);
  L.armL.rotation.set(0.75, 0, 0.05); L.armR.rotation.set(0.75, 0, -0.05); return -0.06;
}
function walkLegs(L, ph, amp = 0.6) { const s = Math.sin(ph) * amp; L.legL.rotation.set(-s, 0, 0); L.legR.rotation.set(s, 0, 0); L.armL.rotation.set(s * 0.8, 0, 0); L.armR.rotation.set(-s * 0.8, 0, 0); }
function wave(L, t, arm = 'armR') { L[arm].rotation.set(-2.7, 0, (arm === 'armR' ? -1 : 1) * (0.25 + Math.sin(t * 9) * 0.35)); }
function washPose(L, t) { const a = Math.sin(t * 12) * 0.1; L.armL.rotation.set(0.95 + a, 0, -0.32); L.armR.rotation.set(0.95 - a, 0, 0.32); }   // 雙手往前伸到洗手台上、合在一起搓

/* ---- 路線：跟防災演練一樣，每個點 [x, z, 樓層, 高度]（高度 null＝走在地面上；樓梯上的點有自己的高度） ---- */
function track(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum.at(-1) };
}
const segY = (pa, pb, k, x, z) => (pa[3] != null && pb[3] != null ? pa[3] + (pb[3] - pa[3]) * k : pb[2].y + groundAt(pb[2], x, z));
function at(tr, s) {
  s = Math.max(0, Math.min(tr.len, s));
  let i = 1; while (i < tr.pts.length - 1 && tr.cum[i] < s) i++;
  const pa = tr.pts[i - 1], pb = tr.pts[i], seg = tr.cum[i] - tr.cum[i - 1] || 1, k = (s - tr.cum[i - 1]) / seg;
  const x = pa[0] + (pb[0] - pa[0]) * k, z = pa[1] + (pb[1] - pa[1]) * k;
  return [x, z, (pb[0] - pa[0]) / seg, (pb[1] - pa[1]) / seg, segY(pa, pb, k, x, z), k < 0.5 ? pa[2] : pb[2]];
}
// 折返樓梯往上走一層（fL → fU）：A 道走上平台，轉身從 B 道走上去
function stairUp(s, fL, fU) {
  const g = s.g, H = fU.y - fL.y, P = (u, v) => g.toXZ(u, v), mid = (g.f1 + g.L) / 2, a = g.Wd * 0.25, b = g.Wd * 0.75;
  const k = (u) => (u - g.s0) / (g.f1 - g.s0);
  return [
    [...P(g.s0 * 0.5, a), fL, fL.y], [...P(g.s0 + 0.4, a), fL, fL.y + (H / 2) * k(g.s0 + 0.4)], [...P(g.f1, a), fL, fL.y + H / 2], [...P(mid, a), fL, fL.y + H / 2],
    [...P(mid, b), fU, fU.y - H / 2], [...P(g.f1, b), fU, fU.y - H / 2], [...P(g.s0 + 0.2, b), fU, fU.y - (H / 2) * k(g.s0 + 0.2)], [...P(g.s0 * 0.5, b), fU, fU.y],
  ];
}
function stairDown(s, fN, fL) {
  const g = s.g, H = fN.y - fL.y, P = (u, v) => g.toXZ(u, v), mid = (g.f1 + g.L) / 2, a = g.Wd * 0.25, b = g.Wd * 0.75;
  const k = (u) => (u - g.s0) / (g.f1 - g.s0);
  return [
    [...P(g.s0 * 0.5, b), fN, fN.y], [...P(g.s0 + 0.2, b), fN, fN.y - (H / 2) * k(g.s0 + 0.2)], [...P(g.f1, b), fN, fN.y - H / 2], [...P(mid, b), fN, fN.y - H / 2],
    [...P(mid, a), fL, fL.y + H / 2], [...P(g.f1, a), fL, fL.y + H / 2], [...P(g.s0 + 0.4, a), fL, fL.y + (H / 2) * k(g.s0 + 0.4)], [...P(g.s0 * 0.5, a), fL, fL.y],
  ];
}
// 同一層：找路接起來；樓梯：[{ stair, from, to }]
function route(f, pts) {
  const out = [[pts[0][0], pts[0][1], f, null]];
  for (let i = 1; i < pts.length; i++) {
    const p = findPath(f, out.at(-1)[0], out.at(-1)[1], pts[i][0], pts[i][1]);
    if (p) out.push(...p.pts.slice(1).map(([x, z]) => [x, z, f, null]));
    else out.push([pts[i][0], pts[i][1], f, null]);
  }
  return out;
}

/* ---- 畫面：下面的字幕、黑底大字轉場 ---- */
const css = document.createElement('style');
css.textContent = `#storyCap{position:fixed;left:50%;bottom:7%;transform:translateX(-50%);z-index:60;max-width:80vw;padding:10px 22px;border-radius:10px;
  background:#000b;color:#fff;font:700 clamp(16px,2.6vw,28px)/1.45 "Noto Sans TC","Microsoft JhengHei",sans-serif;text-align:center;pointer-events:none}
#storyCard{position:fixed;inset:0;z-index:61;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#000;color:#fff;
  font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;pointer-events:none;opacity:0}
#storyCard .b{font-size:clamp(28px,5vw,60px);font-weight:900;letter-spacing:4px}#storyCard .s{font-size:clamp(16px,2.6vw,28px);opacity:.85}`;
document.head.appendChild(css);
const cap = document.createElement('div'); cap.id = 'storyCap'; cap.hidden = true; document.body.appendChild(cap);
const cardEl = document.createElement('div'); cardEl.id = 'storyCard'; document.body.appendChild(cardEl);

/* ---- 聲音：上下課鐘聲（西敏寺鐘聲） ---- */
let ac = null;
const audio = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { ac = null; } return ac; };
function bell() {
  const a = audio(); if (!a) return;
  [659, 523, 587, 392, 392, 587, 659, 523].forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.55;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.55);
  });
}

let cur = null;

/** 播放劇本（目前只有 newstudent） */
export function playStory(id = 'newstudent') {
  if (cur || act.busy) { toast(T('先把正在玩的遊戲結束', 'Finish the current game first')); return; }
  const f1 = F('1F'), f2 = F('2F');
  const C3 = f1.stairs.find((s) => s.id === '丙梯');
  const c101 = rooms.find((r) => r.code === '101');
  const teacher = NPCS.find((n) => n.title === '一年一班導師');
  const fang = NPCS.find((n) => n.title === '圖書館管理員');
  const nurse = NPCS.find((n) => n.title === '健康中心護理師');
  if (!C3?.g || !c101) { toast(T('找不到劇本需要的地方 😅', 'Missing places for the story 😅')); return; }
  const prevMode = mode, back = { f: player.floor, x: player.x, z: player.z, yaw: player.yaw };
  const prevAvatar = avatar;                           // 劇本主角是小一女生：暫時換成穿制服的女生，結束再換回來
  if (avatar.userData.gender !== 'girl' || avatar.userData.npcId || avatar.userData.tryId || avatar.userData.figure) { const gl = makeBlockPerson('girl'); gl.userData.setOutfit?.('uniform'); swapAvatar(gl, true); }
  const prevOrder = prevAvatar.rotation.order; avatar.rotation.order = 'YXZ';
  if (mode !== 'third') setMode('third');
  act.drill = true;                                    // 老師 NPC 不打招呼（劇本自己安排台詞）
  const L = () => limbs();
  const tOrig = teacher && { x: teacher.g.position.x, z: teacher.g.position.z, yaw: teacher.g.rotation.y };
  for (const n of [teacher, fang, nurse]) if (n) n.playing = true;
  // 劇本走的路上、一年一班教室裡的其他老師先藏起來（鏡頭跟拍時不會穿過他們）
  const hidden = [];
  const hideNPCs = (f, test) => { for (const n of NPCS) if (n.f === f && n.g.visible && ![teacher, fang, nurse].includes(n) && test(n.g.position.x, n.g.position.z)) { n.g.visible = false; if (n.label) n.label.visible = false; hidden.push(n); } };

  // 一年一班：課桌椅（跟 furniture.js 的 classroom 一樣：黑板在西邊，椅子在桌子東邊、面向西）
  const inset = WALL_T / 2 + 0.02, m = c101.m, zc = (m.z1 + m.z2) / 2;
  const fr = { L: m.x2 - m.x1 - inset * 2, W: m.z2 - m.z1 - inset * 2 };
  const CW = (u, v) => [m.x1 + inset + u, zc + v];
  const seats = [];
  {
    const cols = 5, span = fr.W - 1.84, lastU = fr.L - 1.9;
    const rows = Math.max(2, Math.min(4, Math.floor((lastU - 2.3) / 1.2) + 1)), pitch = Math.min(1.6, (lastU - 2.3) / (rows - 1));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) seats.push({ u: 2.3 + r * pitch + 0.45, v: -span / 2 + span * c / (cols - 1), r, c });
  }
  const mySeat = seats.find((q) => q.r === 0 && q.c === 2);
  const seatShot = () => { const [cx, cz] = CW(mySeat.u - 2.1, mySeat.v + 0.25), [lx, lz] = CW(mySeat.u, mySeat.v); fixed(f2, cx, cz, 1.35, lx, lz, 0.75); };   // 從黑板前面拍她坐好的樣子
  const crowd = makeCrowd(seats.length + 4); crowd.group.visible = true;
  const classmates = seats.filter((q) => q !== mySeat).map((q) => ({ q, g: crowd.kid(Math.random() < 0.5 ? 'girl' : 'boy', 'uniform', 0.8 * (0.93 + Math.random() * 0.07)) }));
  const seatKids = () => {
    for (const k of classmates) {
      const [x, z] = CW(k.q.u, k.q.v), Lk = k.g.userData.limbs;
      zero(Lk); k.g.position.set(x, f2.y + groundAt(f2, x, z) + sitPose(Lk), z); k.g.rotation.y = yawOf(-1, 0);
    }
  };
  seatKids();
  hideNPCs(f2, (x, z) => x > m.x1 && x < m.x2 && z > m.z1 && z < m.z2);
  let shown = [];                                      // 現在畫出來的同學（每張畫面 sync）

  // 臨時角色：爸爸、媽媽、受傷時陪你去的同學
  const dad = { name: T('爸爸', 'Dad'), title: '', look: DAD, g: makeBlockNPC(DAD), playing: true };
  const mom = { name: T('媽媽', 'Mom'), title: '', look: MOM, g: makeBlockNPC(MOM), playing: true };
  const buddy = makeBlockPerson('girl'); buddy.userData.setOutfit?.('uniform'); buddy.scale.setScalar(0.8 * 0.97); buddy.visible = false; scene.add(buddy);
  const temps = [dad, mom];
  // 道具：書包、書、OK 繃
  const bag = new THREE.Group();
  {
    const pink = new THREE.MeshLambertMaterial({ color: '#e8628f' }), dark = new THREE.MeshLambertMaterial({ color: '#b8436d' });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), pink); bag.add(box);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.18, 0.19), dark); flap.position.y = 0.13; bag.add(flap);
  }
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.28), new THREE.MeshLambertMaterial({ color: '#3b82c4' }));
  const aid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.04), new THREE.MeshLambertMaterial({ color: '#f1d3a8' }));
  const wear = (obj, parent, x, y, z) => { obj.position.set(x, y, z); obj.rotation.set(0, 0, 0); parent.add(obj); };

  /* ---- 主角（你的角色）：每張畫面把位置、高度、面向寫進去 ---- */
  const me = { f: f1, x: -48.5, z: 7, y: null, yaw: yawOf(1, 0), pose: null, t: 0, jump: 0, chase: true };
  function applyMe(dt) {
    if (player.ride != null || (act.busy && act.busy !== busy)) return;          // 溜滑梯、玩扯鈴時交給原本的程式
    if (me.f !== player.floor) placeAt(me.f, me.x, me.z, me.yaw);
    player.x = me.x; player.z = me.z; player.gy = me.y == null ? groundAt(me.f, me.x, me.z) : me.y - me.f.y;
    avatar.rotation.y = turnTo(avatar.rotation.y, me.yaw, Math.min(1, dt * 10));
    if (me.chase) player.yaw = turnTo(player.yaw, me.yaw, Math.min(1, dt * 2.2));
    const Lm = L(); if (!Lm) return;
    zero(Lm); avatar.rotation.x = 0; player.jump = 0;
    me.t += dt;
    if (me.pose) player.jump = me.pose(Lm, me.t, dt) || 0;
  }
  const setPose = (fn) => { me.pose = fn; me.t = 0; };

  /* ---- 鏡頭：null＝原本的第三人稱（跟在後面，會避開牆）；或固定機位 [x, y, z, 看 x, y, z]；或 'side'（走路時從側面跟拍） ---- */
  let shot = null, lastDt = 1 / 30;
  // 跟拍：鏡頭放在主角「剛剛走過的路」上（一定走得過去，不會在牆裡、樹裡），在她後面 2.4 公尺、高一點往前看
  const trail = [];
  const meY = () => (me.y == null ? me.f.y + groundAt(me.f, me.x, me.z) : me.y);
  function trailPush() {
    const l = trail.at(-1);
    if (!l || Math.hypot(me.x - l[0], me.z - l[2]) > 0.05) { trail.push([me.x, meY(), me.z]); if (trail.length > 600) trail.shift(); }
  }
  function trailBack(d) {
    let acc = 0;
    for (let i = trail.length - 1; i > 0; i--) {
      const a = trail[i], b = trail[i - 1], l = Math.hypot(a[0] - b[0], a[2] - b[2]);
      if (acc + l >= d) { const k = (d - acc) / l; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
      acc += l;
    }
    return trail[0] || [me.x, meY(), me.z];
  }
  const camP = new THREE.Vector3(), camL = new THREE.Vector3(); let camFresh = true;
  const smooth = (x, y, z, lx, ly, lz, rate = 6) => {
    const k = camFresh ? 1 : 1 - Math.exp(-lastDt * rate); camFresh = false;
    camP.lerp(new THREE.Vector3(x, y, z), k); camL.lerp(new THREE.Vector3(lx, ly, lz), k);
    return [camP.x, camP.y, camP.z, camL.x, camL.y, camL.z];
  };
  const chase = () => { const [x, y, z] = trailBack(2.4), h = meY(); return smooth(x, y + 1.9, z, me.x, h + 0.9, me.z); };
  const setShot = (s) => { shot = s; camFresh = true; };
  const busy = {
    label: '',
    tick() { },
    cam() {
      if (!shot) return;
      if (typeof shot === 'function') { const [x, y, z, lx, ly, lz] = shot(); camera.position.set(x, y, z); camera.lookAt(lx, ly, lz); return; }
      camera.position.set(shot[0], shot[1], shot[2]); camera.lookAt(shot[3], shot[4], shot[5]);
    },
  };
  act.busy = busy;
  const fixed = (f, x, z, h, lx, lz, lh) => { setShot([x, f.y + h, z, lx, f.y + lh, lz]); };

  /* ---- 劇本指令 ---- */
  function* wait(sec) { let t = 0; while (t < sec) t += yield; }
  function say(text, sec = 3) { cap.innerHTML = text; cap.hidden = false; capT = sec; }
  let capT = 0;
  function* card(big, small = '', hold = 1.6) {         // 黑底大字：淡入 → 停 → 淡出（中間可以換場景）
    cardEl.innerHTML = `<div class="b">${big}</div>${small ? `<div class="s">${small}</div>` : ''}`;
    cap.hidden = true;
    for (let t = 0; t < 0.5;) { t += yield; cardEl.style.opacity = Math.min(1, t / 0.5); }
    yield* wait(hold);
  }
  function* cardOut() { for (let t = 0; t < 0.5;) { t += yield; cardEl.style.opacity = Math.max(0, 1 - t / 0.5); } cardEl.style.opacity = 0; }
  function* walk(pts, speed = WALK, legs = 0.6, upto = 1) {   // 主角沿著路走（pts：[x, z, 樓層, 高度]；upto：走到全程的幾成就停）
    const tr = track(pts); let s = 0, ph = 0;
    tr.len *= upto;
    setPose((Lm, t, dt) => { ph += dt * speed * 3.2; walkLegs(Lm, ph, legs); return 0; });
    while (s < tr.len) {
      const dt = yield;
      s = Math.min(tr.len, s + speed * dt);
      const [x, z, dx, dz, y, f] = at(tr, s);
      me.x = x; me.z = z; me.f = f; me.y = y; if (Math.hypot(dx, dz) > 0.01) me.yaw = yawOf(dx, dz);
      trailPush();
    }
    me.y = null; setPose(null);
  }
  function npcWalk(n, f, pts, speed = WALK) {           // 老師、家長：同時走（回傳一個每張畫面要呼叫的函式）
    const tr = track(pts.map(([x, z]) => [x, z, f, null])); let s = 0, ph = 0;
    return (dt) => {
      if (s >= tr.len) { zero(n.g.userData.limbs); return true; }
      s = Math.min(tr.len, s + speed * dt); ph += dt * speed * 3.2;
      const [x, z, dx, dz] = at(tr, s);
      placeNPC(n, f, x, z, yawOf(dx, dz)); walkLegs(n.g.userData.limbs, ph); return false;
    };
  }
  const put = (f, x, z, yaw, back = 2.4) => {
    me.f = f; me.x = x; me.z = z; me.y = null; me.yaw = yaw; avatar.rotation.y = yaw; player.yaw = yaw; placeAt(f, x, z, yaw);
    trail.length = 0; const bx = x + Math.sin(yaw) * back, bz = z + Math.cos(yaw) * back;   // 背後那一點要是空地（呼叫的地方確認過）
    trail.push([bx, f.y + groundAt(f, bx, bz), bz]); trailPush(); camFresh = true;
  };
  // 樓梯：鏡頭在轉角平台、放在她走的那一道上方（不在兩道中間的扶手上）；走第一道時正面拍她走上來，轉彎後拍背影
  const stairShot = (s, fL, fU) => { let ph = 0; return () => {
    const g = s.g, H = fU.y - fL.y, [u] = g.toUV(me.x, me.z);
    if (ph === 0 && me.y != null && u > g.f1 - 0.3) { ph = 1; camFresh = true; }   // 換鏡頭直接切，不要從平台飛過去
    if (ph === 0) { const [x, z] = g.toXZ(g.L - 0.35, g.Wd * 0.25); return smooth(x, fL.y + H / 2 + 1.6, z, me.x, meY() + 0.8, me.z, 3); }
    const [x, z] = g.toXZ(Math.max(0.2, g.s0 * 0.35), g.Wd * 0.75);
    return smooth(x, fU.y + 1.55, z, me.x, meY() + 0.8, me.z, 3);
  }; };
  // 讓原本的設施互動接手（溜滑梯、扯鈴）：先把劇本的 busy 拿掉，站到設施旁邊，等一張畫面讓它找到設施，再按 F
  function* useSpot(kind, x, z, yaw, sec, presses = [], cam = null) {
    put(F('1F'), x, z, yaw); shot = null; act.busy = null;
    yield; yield;
    const sp = act.spot;
    if (sp?.kind === kind) window.__campus?.doAction?.();
    if (cam && act.busy && act.busy !== busy) {
      const sb = act.busy, tick0 = sb.tick;
      sb.cam = () => { camera.position.set(cam[0], cam[1], cam[2]); camera.lookAt(cam[3], cam[4], cam[5]); };
      sb.tick = (...a) => { tick0.apply(sb, a); if (!act.busy) { act.busy = busy; setShot(cam); } };   // 滑完的那一格就接回劇本的鏡頭（不要閃一下一般鏡頭）
    }
    let t = 0, k = 0;
    while (t < sec) {
      t += yield;
      if (k < presses.length && t > presses[k]) { act.busy?.press?.(); k++; }
      if (kind === 'slide' && t > 1 && player.ride == null) break;
    }
    if (act.busy && act.busy !== busy) act.busy.stop?.();
    resetPose(); act.busy = busy;
    if (cam) setShot(cam);                                // 滑完還停在同一個鏡頭（不要跳回一般的跟隨鏡頭）
  }

  /* ---- 劇本 ---- */
  const GATE_X = (window.CAMPUS.outdoor.gate.x - window.CAMPUS.ORIGIN[0]) / window.CAMPUS.PX_PER_M;
  function* story() {
    // 1. 校門口：跟爸爸媽媽說再見
    put(f1, GATE_X - 4.2, 7, yawOf(1, 0));
    placeNPC(mom, f1, GATE_X - 5.0, 6.1, yawOf(1, 0)); placeNPC(dad, f1, GATE_X - 5.0, 7.9, yawOf(1, 0));
    wear(bag, avatar, 0, 0.98, 0.2);
    fixed(f1, GATE_X + 3.2, 9.6, 1.9, GATE_X - 3.5, 6.8, 1.0);
    yield* cardOut();
    const mw = npcWalk(mom, f1, [[GATE_X - 5.0, 6.1], [GATE_X - 3.0, 6.1]]), dw = npcWalk(dad, f1, [[GATE_X - 5.0, 7.9], [GATE_X - 3.0, 7.9]]);
    say(T('🏫 開學第一天，爸爸媽媽送我到學校', '🏫 First day of school — Mom and Dad walk me to school'), 4);
    const walkIn = walk([[GATE_X - 4.2, 7, f1, null], [GATE_X - 2.2, 7, f1, null]]);
    for (let done = false; !done;) { const dt = yield; const a = mw(dt), b = dw(dt); const r = walkIn.next(dt); done = a && b && r.done; }
    me.yaw = yawOf(-1, 0);
    placeNPC(mom, f1, GATE_X - 3.0, 6.1, yawOf(1, 0)); placeNPC(dad, f1, GATE_X - 3.0, 7.9, yawOf(1, 0));
    yield* wait(0.6);
    setPose((Lm, t) => { wave(Lm, t); return 0; });
    say(T('👧 我：爸爸媽媽再見！', '👧 Me: Bye, Mom and Dad!'), 2.6);
    yield* wait(2.4);
    const waveP = (t) => { wave(mom.g.userData.limbs, t); wave(dad.g.userData.limbs, t + 1, 'armL'); };
    say(T('👨‍👩 爸爸媽媽：要乖乖聽老師的話喔！放學見！', '👨‍👩 Mom & Dad: Listen to your teacher! See you after school!'), 3);
    for (let t = 0; t < 2.8;) { t += yield; waveP(t); }
    setPose(null);
    // 2. 走進校園、穿堂（爸媽在後面揮手）：鏡頭跟在後面
    setShot(chase);
    say(T('🚶‍♀️ 走進校園，穿過穿堂', '🚶‍♀️ Into the school, through the front hall'), 4);
    const inPath = route(f1, [[GATE_X - 2.2, 7], [-30, 7], [-24.5, 11.6], [-24.5, 17]]);
    const toStair = route(f1, [[-24.5, 17], [C3.ex, C3.ez]]);
    const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)); return Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z); };
    const near1 = (pts) => (x, z) => pts.some((q, i) => i > 0 && segD(x, z, pts[i - 1], q) < 1.3);
    hideNPCs(f1, near1([...inPath, ...toStair]));
    for (const n of [mom, dad]) { n.g.parent?.remove(n.g); n.label?.parent?.remove(n.label); }   // 鏡頭跟在後面，爸媽在鏡頭後面
    yield* walk(inPath);
    // 3. 丙梯走上 2 樓（學生不坐電梯）
    say(T('🚫 學生不坐電梯，走樓梯上 2 樓', '🚫 Students don’t take the elevator — take the stairs to 2F'), 4.5);
    yield* walk(toStair);
    setShot(stairShot(C3, f1, f2));
    yield* walk(stairUp(C3, f1, f2), WALK, 0.6, 0.93);   // 快到 2 樓就轉場（不然鏡頭會卡在樓梯間的牆）
    yield* card(T('2 樓・一年一班', '2F · Class 1-1'), '', 0.6);
    // 4. 林老師在一年一班門口迎接
    const door = c101.doorPts.find((d) => d.x < c101.cx) || c101.doorPts[0];
    if (teacher) placeNPC(teacher, f2, door.x + 0.9, door.z - 0.8, yawOf(-1, 0));
    put(f2, door.x - 5.5, door.z - 0.8, yawOf(1, 0));
    setShot(chase);
    yield* cardOut();
    yield* walk(route(f2, [[door.x - 5.5, door.z - 0.8], [door.x - 0.8, door.z - 0.8]]));
    fixed(f2, door.x - 3.4, door.z - 2.0, 1.7, door.x + 0.1, door.z - 0.7, 1.1);   // 從走廊斜前方拍兩個人
    say(T('🧑‍🏫 林老師：早安！歡迎來到一年一班！', '🧑‍🏫 Ms. Lin: Good morning! Welcome to Class 1-1!'), 3);
    for (let t = 0; t < 2.6;) { t += yield; if (teacher) wave(teacher.g.userData.limbs, t); }
    if (teacher) zero(teacher.g.userData.limbs);
    say(T('👧 我：老師早！', '👧 Me: Good morning, teacher!'), 2);
    yield* wait(1.8);
    // 5. 書包放置物櫃 → 坐好
    shown = classmates;
    const [bx, bz] = CW(fr.L - 0.75, 0.25), [sx, sz] = CW(mySeat.u, mySeat.v), [ax, az] = CW(mySeat.u, mySeat.v - 0.72);
    if (teacher) placeNPC(teacher, f2, m.x1 + 1.3, zc - 2.0, yawOf(1, 0));
    { const [cx, cz] = CW(fr.L - 2.4, fr.W / 2 - 0.45), [lx, lz] = CW(fr.L - 0.5, 0); fixed(f2, cx, cz, 2.45, lx, lz, 0.55); }   // 教室後面：從同學頭上斜斜看著置物櫃
    say(T('🎒 先把書包放進後面的置物櫃', '🎒 Put my schoolbag in the cubby at the back'), 4);
    yield* walk(route(f2, [[door.x - 0.8, door.z - 0.8], [door.x, door.z + 0.9], [bx, door.z + 0.9], [bx, bz]]));
    me.yaw = yawOf(1, 0);
    setPose((Lm, t) => { const k = Math.min(1, t / 0.6); Lm.armL.rotation.set(1.3 * k, 0, 0); Lm.armR.rotation.set(1.3 * k, 0, 0); return 0; });   // 雙手往前把書包放進置物櫃
    yield* wait(0.7);
    avatar.remove(bag); bag.position.set(m.x2 - inset - 0.25, f2.y + 0.86, bz); bag.rotation.set(0, Math.PI / 2, 0); scene.add(bag);
    yield* wait(0.5); setPose(null);
    say(T('🪑 坐好，準備上課', '🪑 Sit down and get ready for class'), 3.5);
    seatShot();                                          // 從黑板前面拍：她走回座位、坐好
    yield* walk(route(f2, [[bx, bz], [ax, az]]));
    yield* walk([[ax, az, f2, null], [sx, sz, f2, null]], 0.8);
    me.yaw = yawOf(-1, 0); setPose((Lm) => sitPose(Lm));
    yield* wait(2.2);
    // 6. 去 2 樓電梯旁的女廁洗手
    say(T('🧑‍🏫 林老師：上課前，先去廁所洗手喔！', '🧑‍🏫 Ms. Lin: Before class, go wash your hands!'), 3.2);
    yield* wait(3);
    yield* card(T('🚺 2 樓電梯旁的女廁', '🚺 Girls’ restroom by the 2F elevator'), T('（1 樓那間是性別友善廁所）', '(the 1F one is all-gender)'), 1.2);
    shown = [];
    const wc = rooms.find((r) => r.f === f2 && r.type === 'wc' && r.building === 'C');
    const wd = wc.doorPts[0], wcx = (wc.m.x1 + wc.m.x2) / 2, sinkZ = wc.m.z1 + inset + 0.3 + 0.5;   // 站在洗手台前面（手伸得到水龍頭）
    put(f2, wd.x + 2.2, wd.z, yawOf(-1, 0), 1.2);
    setShot(chase);
    yield* cardOut();
    yield* walk(route(f2, [[wd.x + 2.2, wd.z], [wd.x - 0.8, wd.z], [wcx, sinkZ]]));
    fixed(f2, wc.m.x2 - 1.0, wc.m.z2 - 0.45, 2.0, wcx, sinkZ - 0.5, 1.0);
    me.yaw = yawOf(0, -1);
    setPose((Lm, t) => { washPose(Lm, t); return 0; });
    for (const [zh, en] of [['💧 濕：手先沾濕', '💧 Wet your hands'], ['🧼 搓：抹肥皂搓一搓', '🧼 Lather with soap'], ['🚿 沖：用水沖乾淨', '🚿 Rinse'], ['🤲 捧：捧水沖水龍頭', '🤲 Splash the tap clean'], ['🧻 擦：用紙巾擦乾', '🧻 Dry with a paper towel']]) {
      say(T(zh, en), 1.6); yield* wait(1.5);
    }
    setPose(null);
    // 7. 回教室坐好 → 下課鐘
    yield* card(T('回到教室坐好', 'Back to my seat'), '', 0.6);
    shown = classmates;
    put(f2, sx, sz, yawOf(-1, 0)); setPose((Lm) => sitPose(Lm));
    seatShot();
    yield* cardOut();
    yield* wait(1.2);
    bell();
    say(T('🔔 下課了！下課十分鐘可以做什麼呢？', '🔔 Recess! What can we do in ten minutes?'), 4.5);
    yield* wait(4.4);
    setPose(null); shown = [];

    // 8. 下課四選一
    const ground = (x, z) => f1.y + groundAt(f1, x, z);
    // A. 操場：跑步、溜滑梯
    yield* card(T('下課 A　操場', 'Recess A　Sports field'), T('跑步、溜滑梯', 'Running and the slide'), 1.2);
    const runners = [0, 1].map((i) => ({ g: crowd.kid(i ? 'boy' : 'girl', 'uniform', 0.8), dz: i ? 1.4 : -1.2, lag: 1.2 + i * 0.9 }));
    shown = runners;
    put(f1, -9, 40, yawOf(1, 0));
    shot = () => [me.x - 1.5, ground(me.x, me.z) + 1.7, me.z - 4.6, me.x + 1, ground(me.x, me.z) + 0.7, me.z];
    yield* cardOut();
    say(T('🏃‍♀️ 在操場跟同學一起跑步', '🏃‍♀️ Running with friends on the field'), 4);
    {
      let ph = 0; const run = walk([[-9, 40, f1, null], [7, 40, f1, null]], RUN, 1.0);
      for (let r = run.next(); !r.done;) {
        const dt = yield; ph += dt * RUN * 3.2; r = run.next(dt);
        for (const k of runners) { const x = me.x - k.lag; k.g.position.set(x, ground(x, 40 + k.dz), 40 + k.dz); k.g.rotation.y = yawOf(1, 0); walkLegs(k.g.userData.limbs, ph + k.lag * 3, 1.0); }
      }
    }
    shown = [];
    const slide = window.__campus?.SPOTS?.find((s) => s.kind === 'slide' && s.name?.includes('螺旋'));
    if (slide) {
      say(T('🛝 再去溜滑梯！', '🛝 Then the slide!'), 3.5);
      const sp = slide.path || [[slide.x, f1.y + 1, slide.z]], cx = sp.reduce((a, p) => a + p[0], 0) / sp.length, cz = sp.reduce((a, p) => a + p[2], 0) / sp.length;
      yield* useSpot('slide', slide.x, slide.z + 0.8, yawOf(0, -1), 9, [], [cx + SLIDE_CAM[0], f1.y + SLIDE_CAM[1], cz + SLIDE_CAM[2], cx, f1.y + 1.5, cz]);
    }
    // B. 中庭：扯鈴、看烏龜
    yield* card(T('下課 B　中庭', 'Recess B　Courtyard'), T('扯鈴、看烏龜', 'Diabolo and the turtles'), 1.2);
    const yoyo = window.__campus?.SPOTS?.find((s) => s.kind === 'toy' && s.toy === 'yoyo' && s.z < 20);
    yield* cardOut();
    if (yoyo) {
      say(T('🪀 在中庭扯鈴', '🪀 Playing diabolo in the courtyard'), 5);
      yield* useSpot('toy', yoyo.x + 0.6, yoyo.z + 0.6, yawOf(-1, 0), 5.5, [1.2, 3.4]);
    }
    const pond = window.CAMPUS.outdoor.pond, PX = window.CAMPUS.PX_PER_M, [OX, OY] = window.CAMPUS.ORIGIN;
    const px = ((pond[0] + pond[2]) / 2 - OX) / PX, pz1 = (pond[1] - OY) / PX, pz2 = (pond[3] - OY) / PX;
    yield* card(T('🐢 生態池', '🐢 The pond'), '', 0.5);
    put(f1, px, pz2 + 0.9, yawOf(0, -1));
    setPose((Lm) => { Lm.armL.rotation.set(-0.6, 0, 0.2); Lm.armR.rotation.set(-0.6, 0, -0.2); return -0.12; });
    fixed(f1, px + 1.2, pz1 + (pz2 - pz1) * 0.35, 2.0, px, pz2 - 0.3, 0.2);
    yield* cardOut();
    say(T('🐢 到生態池看烏龜', '🐢 Watching the turtles in the pond'), 4.5);
    yield* wait(4.5);
    setPose(null);
    // C. 圖書館：借書
    yield* card(T('下課 C　圖書館', 'Recess C　Library'), T('找方老師借書', 'Borrowing a book from Ms. Fang'), 1.2);
    const lib = rooms.find((r) => r.name === '圖書館'), ld = lib.doorPts.find((d) => d.side === 'S');
    const fp = fang ? [fang.g.position.x, fang.g.position.z] : [ld.x, ld.z - 3];
    put(f1, ld.x, ld.z + 1.2, yawOf(0, -1));
    setShot(chase);
    yield* cardOut();
    say(T('📚 走進圖書館', '📚 Into the library'), 3);
    yield* walk(route(f1, [[ld.x, ld.z + 1.2], [fp[0] + 1.1, fp[1]]]));
    me.x = fp[0] + 1.1; me.z = fp[1]; me.yaw = yawOf(-1, 0);
    fixed(f1, fp[0] + 0.55, fp[1] - 2.6, 1.6, fp[0] + 0.55, fp[1], 1.0);
    if (fang) placeNPC(fang, f1, fp[0], fp[1], yawOf(1, 0));
    say(T('👧 我：老師，我想借這本書！', '👧 Me: I’d like to borrow this book!'), 2.6);
    yield* wait(2.5);
    wear(book, L().armR, 0, -0.42, -0.12);
    setPose((Lm) => { Lm.armR.rotation.set(1.1, 0, 0); return 0; });   // 右手往前拿著書
    say(T('📚 方老師：借好了，看完要記得還喔！', '📚 Ms. Fang: All set! Remember to return it when you’re done.'), 3.2);
    yield* wait(3.2);
    book.parent?.remove(book); setPose(null);
    // D. 操場跌倒，同學陪去健康中心
    yield* card(T('下課 D　受傷了怎麼辦？', 'Recess D　What if I get hurt?'), T('同學陪我去健康中心', 'A friend takes me to the health center'), 1.2);
    put(f1, -6, 41, yawOf(1, 0));
    shot = () => [me.x + 1.0, ground(me.x, me.z) + 1.6, me.z - 4.2, me.x + 0.6, ground(me.x, me.z) + 0.5, me.z];
    yield* cardOut();
    yield* walk([[-6, 41, f1, null], [0.5, 41, f1, null]], RUN, 1.0);
    setPose((Lm, t) => {                                // 跌倒：往前撲，再坐在地上摸膝蓋
      if (t < 0.45) {                                  // 絆到：身體往前傾、手往前伸
        const k = t / 0.45; avatar.rotation.x = -0.55 * k; Lm.armL.rotation.set(1.5 * k, 0, 0); Lm.armR.rotation.set(1.5 * k, 0, 0);
        Lm.legL.rotation.set(-0.5 * k, 0, 0); Lm.shinL.rotation.set(-0.6 * k, 0, 0); return -0.1 * k;
      }
      // 坐在地上：左腳往前伸直、右膝蓋立起來，雙手扶著右膝蓋
      Lm.legL.rotation.set(1.5, 0, 0.08); Lm.legR.rotation.set(2.2, 0, -0.05); Lm.shinR.rotation.set(-1.3, 0, 0);
      Lm.armL.rotation.set(0.7, 0, -0.35); Lm.armR.rotation.set(0.6, 0, 0.05);
      return -(0.7 - 0.12) * 0.8;
    });
    say(T('😢 哎呀！跑太快跌倒了，膝蓋擦傷', '😢 Ouch! I fell and scraped my knee'), 3);
    yield* wait(1.6);
    buddy.visible = true;
    {
      const bl = buddy.userData.limbs; let ph = 0;
      const tr = track([[6, 39, f1, null], [1.6, 40.4, f1, null]]); let s = 0;
      while (s < tr.len) {
        const dt = yield; s = Math.min(tr.len, s + RUN * 0.8 * dt); ph += dt * 9;
        const [x, z, dx, dz] = at(tr, s); buddy.position.set(x, ground(x, z), z); buddy.rotation.y = yawOf(dx, dz); if (bl) walkLegs(bl, ph, 0.9);
      }
      if (bl) zero(bl);
      buddy.rotation.y = yawOf(-1, 0.4);
    }
    say(T('👧 同學：你還好嗎？我陪你去健康中心！', '👧 Friend: Are you OK? I’ll take you to the health center!'), 3.2);
    yield* wait(3.2);
    setPose(null);
    yield* card(T('🏥 健康中心', '🏥 Health center'), T('（就在一年一班樓下）', '(right below Class 1-1)'), 0.8);
    const hc = rooms.find((r) => r.name === '健康中心'), hd = hc.doorPts[0];
    const hcx = (hc.m.x1 + hc.m.x2) / 2, hcz = (hc.m.z1 + hc.m.z2) / 2, np = [hcx - 0.6, hcz];   // 房間中間的空地
    put(f1, np[0] + 1.15, np[1], yawOf(-1, 0));
    buddy.position.set(np[0] + 1.3, f1.y + groundAt(f1, np[0] + 1.3, np[1] - 1.0), np[1] - 1.0); buddy.rotation.y = yawOf(-1, 0.5);
    if (nurse) placeNPC(nurse, f1, np[0], np[1], yawOf(1, 0));
    { const k = 0.35, cx = hc.m.x2 - 0.4, cz = hc.m.z1 + 0.4; fixed(f1, cx + (hcx - cx) * k, cz + (hcz - cz) * k, 2.0, np[0] + 0.6, np[1] + 0.3, 0.9); }
    yield* cardOut();
    say(T('🩹 林護理師：我幫你擦藥、貼 OK 繃。下次跑步要小心喔！', '🩹 Nurse Lin: Let me clean it and put on a bandage. Be careful when you run!'), 4);
    yield* wait(2.2);
    wear(aid, L().shinR || L().legR, 0, -0.02, -0.1);   // OK 繃貼在右膝蓋
    yield* wait(2.2);
    say(T('👧 我：謝謝護理師阿姨！', '👧 Me: Thank you, nurse!'), 2.4);
    yield* wait(2.4);
    // 9. 上課鐘
    yield* card(T('🔔 上課了，回到教室', '🔔 Class is starting — back to the classroom'), '', 0.4);
    bell();
    yield* wait(2.6);
    cardEl.innerHTML = `<div class="b">${T('溪口國小　歡迎新同學！', 'Welcome to Xikou Elementary!')}</div>`;
    yield* wait(3);
  }

  const it = story();
  it.next();
  cardEl.style.opacity = 1; cardEl.innerHTML = `<div class="b">${T('🎒 新生入學・第一天', '🎒 First day of school')}</div>`;
  const hook = (dt) => {
    lastDt = dt || lastDt; capT -= dt; if (capT <= 0) cap.hidden = true;
    const r = it.next(dt);
    applyMe(dt);
    crowd.sync(shown);
    if (r.done) stop();
  };
  frameHooks.push(hook);
  window.__story = { done: false };
  function stop() {
    const i = frameHooks.indexOf(hook); if (i >= 0) frameHooks.splice(i, 1);
    if (act.busy === busy) act.busy = null;
    else act.busy?.stop?.();
    act.drill = false;
    for (const o of [bag, book, aid, buddy]) o.parent?.remove(o);
    for (const n of temps) { n.g.parent?.remove(n.g); n.label?.parent?.remove(n.label); }
    crowd.clear(); crowd.group.parent?.remove(crowd.group);
    if (teacher && tOrig) placeNPC(teacher, teacher.f, tOrig.x, tOrig.z, tOrig.yaw);
    for (const n of [teacher, fang, nurse]) if (n) n.playing = false;
    cap.hidden = true; cardEl.style.opacity = 0;
    avatar.rotation.x = 0; avatar.rotation.order = prevOrder; player.jump = 0; resetPose();
    if (avatar !== prevAvatar) swapAvatar(prevAvatar, true);
    placeAt(back.f, back.x, back.z, back.yaw);
    if (mode !== prevMode) setMode(prevMode);
    for (const n of hidden) { n.g.visible = true; if (n.label) n.label.visible = true; }
    cur = null; window.__story.done = true;
  }
  cur = { stop };
}

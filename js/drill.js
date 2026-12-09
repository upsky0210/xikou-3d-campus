/* ---------------- 🚨 防災演練（地震）第一階段：1F 電腦教室一（109） ----------------
   規劃：docs/防災演練規劃.md。平常不載入，按上方「🚨 演練」或網址 ?drill=109（加 &auto＝直接自動播放）才載入。
   流程：上課 → 地震警報＋畫面搖晃（按 F 趴下、掩護、穩住）→ 搖晃停止 → 老師宣布疏散：起立、雙手護頭、到前門排成一列 →
         跟著帶隊老師走到操場（不語、不跑、不推、不回頭）→ 司令臺前集合、清點人數、看結果。
   兩種玩法：🧒 我來演練（你是其中一個學生：自己按 F 趴下、自己走到操場；跑步、推擠、超過老師、離開隊伍會被提醒）
             ▶️ 自動播放（評鑑展示：全部自動，你排在隊伍最後面，鏡頭跟著走）。
   暫定：老師、廣播的話（SAY）之後再改寫；疏散路線（ROOMS 的 via：前門 → 敬業樓南側走廊 → 東側走廊 → 操場，不穿過中庭），
         之後換成學校實際的動線；集合位置先放在司令臺前面（ASSEMBLY）。 */
import * as THREE from 'three';
import { T, scene, camera, player, avatar, rooms, act, gameState, toast, setMode, mode, groundAt, placeNPC, placeAt,
  frameHooks, limbs, resetPose, keys, joy, WALL_T, AVATAR_SCALE, findPath } from './app.js?v=389';
import { makeCrowd } from './crowd.js?v=389';
import { makeBlockNPC } from './blocks.js?v=389';

// 帶隊老師的造型：一般的老師（黑色短髮、淺藍襯衫、深色長褲），不是哪一位真的老師
const DRILL_TEACHER = {
  skin: '#f0cfb6', hair: '#1e1a18', top: '#a9c8e8', collar: '#ffffff', pants: '#3a3d44', shoe: '#3a3a3a', shortHair: true, longSleeve: true,
  pal: { H: '#1e1a18', h: '#2e2826', S: '#f0cfb6', E: '#22140e', W: '#ffffff', N: '#ddb096', M: '#b0584e', T: '#ffffff' },
  face: ['HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH', 'HSSSSSSSSSSSSSSH', 'HSSSSSSSSSSSSSSH', 'HSSSSSSSSSSSSSSH',
    'HSSEEESSSSEEESSH', 'HSSEWESSSSEWESSH', 'HSSSSSSSSSSSSSSH', 'HSSSSSSNNSSSSSSH', 'HSSSSSSSSSSSSSSH', 'HSSSMMMMMMMMSSSH', 'HSSSSMTTTTMSSSSH',
    'HSSSSSMMMMSSSSSH', 'HSSSSSSSSSSSSSSH'],
};
/* ---- 暫定的話（🧑‍🏫 是帶隊老師（哪位老師、哪間教室都可以帶隊，所以不寫名字）、📢 是學校廣播） ---- */
const SAY = {
  alarm: ['📢 廣播：地震！地震！請立刻趴下、掩護、穩住！', '📢 PA: Earthquake! Drop, cover and hold on now!'],
  duck: ['🧑‍🏫 老師：大家躲到桌子旁邊，雙手護住頭！', '🧑‍🏫 Teacher: Get down next to your desk and cover your head!'],
  hold: ['🧑‍🏫 老師：穩住，不要動，等搖晃停下來。', '🧑‍🏫 Teacher: Hold on. Stay still until the shaking stops.'],
  stop: ['📢 廣播：地震停止了。請各班老師帶領學生，依疏散路線到操場集合。', '📢 PA: The shaking has stopped. Teachers, lead your classes to the field.'],
  line: ['🧑‍🏫 老師：大家起立，雙手護住頭，到前門排成一列，跟著老師走！', '🧑‍🏫 Teacher: Stand up, cover your head, line up at the front door and follow me!'],
  count: ['🧑‍🏫 老師：大家都到了嗎？我來點名…', '🧑‍🏫 Teacher: Is everyone here? Let me count…'],
  done: ['🧑‍🏫 老師：全班到齊，大家做得很好！', '🧑‍🏫 Teacher: Everyone is here. Well done, class!'],
};
const say = (k) => T(...SAY[k]);

/* ---- 教室：座位、老師、前門、你的位子（u 從白板往後；v 往南為正；家具在 furniture.js computerRoom1） ---- */
const ROOMS = {
  '109': {
    zh: '電腦教室一', en: 'Computer Lab 1',
    seats(fr) {                                    // 兩座雙面電腦島：島中心 v＝±1.75，椅子在島兩側 1.12 公尺
      const out = [];
      for (const vc of [1.75, -1.75]) for (const r of [1, -1]) for (let u = 2.65; u < fr.L - 1.7; u += 0.78) out.push({ u, v: vc + r * 1.12, toDesk: -r, vc, r });
      return out.sort((a, b) => b.v - a.v || a.u - b.u);      // 靠門（南邊）那排先走，同一排前面的先走
    },
    teacher: { u: 0.9, v: 0.6 },                   // 白板前
    tDuck: { u: 0.75, v: -1.9 },                   // 老師地震時躲在講桌旁
    aisle: 2.05,                                   // 前面的走道（白板和電腦島中間）
    door: 0,                                       // 從哪扇門出去（room.doorPts 的第幾個：前門）
    // 疏散路線（暫定）：只走走廊，不穿過中庭——前門出來往東走敬業樓南側走廊 → 東北角轉彎，沿幼兒園教室前的走廊往南 → 東南角出口到操場 →
    //   從拔河麻繩東邊繞過去，到集合位置。每兩點中間用找路接起來（世界座標，公尺）
    via: [[23.7, -7.5], [23.7, 32.5], [12, 43.8]],
    mine: { u: 3.43, v: 0.63 },                    // 你的位子（南邊那座電腦島北側、前面數來第 2 個）
  },
};
// 集合位置（暫定）：司令臺正前方 11 公尺（過了拔河的麻繩），面向司令臺，一排 4 個人
const ASSEMBLY = { ahead: 11, cols: 4, gap: 0.9 };

const WALK = 1.9;                // 隊伍走路速度（公尺／秒）
const GAP = 0.85;                // 前後距離
const SHAKE_SEC = 10;            // 搖晃幾秒
const LATE_SEC = 4;              // 搖晃開始幾秒還沒趴下就提醒
const S = AVATAR_SCALE;

/* ---- 聲音：警報（兩個音交替）、地鳴（低沉的雜音） ---- */
let ac = null;
const audio = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { ac = null; } return ac; };
function siren(sec) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime;
  o.type = 'square';
  for (let t = 0; t < sec; t += 0.5) o.frequency.setValueAtTime((t * 2) % 2 < 1 ? 960 : 770, t0 + t);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.05);
  g.gain.setValueAtTime(0.05, t0 + sec - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t0 + sec);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + sec + 0.05);
}
function rumble(sec) {
  const a = audio(); if (!a) return null;
  const n = Math.floor(a.sampleRate * sec), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0, last = 0; i < n; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.15; d[i] = last; }
  const src = a.createBufferSource(), lp = a.createBiquadFilter(), g = a.createGain(), t0 = a.currentTime;
  src.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = 140;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.9, t0 + 1.5);
  g.gain.setValueAtTime(0.9, t0 + sec - 2.5); g.gain.exponentialRampToValueAtTime(0.0001, t0 + sec);
  src.connect(lp).connect(g).connect(a.destination); src.start(t0);
  return src;
}
const ding = () => { const a = audio(); if (!a) return; [784, 1047].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.16; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.45); }); };

/* ---- 姿勢（方塊人：身體往前彎、腳往後跪、雙手抱頭） ---- */
const L4 = ['armL', 'armR', 'legL', 'legR'];
const zero = (L) => { for (const k of L4) L[k].rotation.set(0, 0, 0); };
function sitPose(g, L) { g.rotation.x = 0; L.legL.rotation.set(-1.5, 0, 0); L.legR.rotation.set(-1.5, 0, 0); L.armL.rotation.set(-0.95, 0, 0); L.armR.rotation.set(-0.95, 0, 0); return -0.06; }
function duckPose(g, L, k = 1) {                                // 趴下、掩護、穩住：跪著、身體彎下去、雙手抱頭
  const th = 0.9 * k;
  g.rotation.x = th;
  L.legL.rotation.set(-1.57 * k - th, 0, 0); L.legR.rotation.set(-1.57 * k - th, 0, 0);
  L.armL.rotation.set(-2.5 * k, 0, 0.45 * k); L.armR.rotation.set(-2.5 * k, 0, -0.45 * k);
  return (0.1 * S - 0.7 * S * Math.cos(th)) * k + 0 * (1 - k);
}
function headPose(L) { L.armL.rotation.set(-2.8, 0, 0.45); L.armR.rotation.set(-2.8, 0, -0.45); }   // 雙手護頭
function walkLegs(L, ph) { const s = Math.sin(ph) * 0.6; L.legL.rotation.set(-s, 0, 0); L.legR.rotation.set(s, 0, 0); }
const yawOf = (fx, fz) => Math.atan2(-fx, -fz);                // 面向 (fx, fz) 的角度（跟 app.js 一樣）
const turnTo = (cur, want, k) => cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * k;

/* ---- 路線：折線、長度、沿線取點 ---- */
function track(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum.at(-1) };
}
function at(tr, s) {
  s = Math.max(0, Math.min(tr.len, s));
  let i = 1; while (i < tr.pts.length - 1 && tr.cum[i] < s) i++;
  const [ax, az] = tr.pts[i - 1], [bx, bz] = tr.pts[i], seg = tr.cum[i] - tr.cum[i - 1] || 1, k = (s - tr.cum[i - 1]) / seg;
  return [ax + (bx - ax) * k, az + (bz - az) * k, (bx - ax) / seg, (bz - az) / seg];
}
// 離路線最近的點：回傳 [沿線距離, 離線多遠]
function nearest(tr, x, z) {
  let best = [0, Infinity];
  for (let i = 1; i < tr.pts.length; i++) {
    const [ax, az] = tr.pts[i - 1], [bx, bz] = tr.pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * k, z - az - dz * k);
    if (d < best[1]) best = [tr.cum[i - 1] + Math.sqrt(l2) * k, d];
  }
  return best;
}
// 地上的黃色路線（每 0.5 公尺貼一段，跟著地面高低）
function ribbon(tr, f) {
  const pos = [], idx = [], n = Math.max(2, Math.ceil(tr.len / 0.5) + 1);
  for (let i = 0; i < n; i++) {
    const [x, z, dx, dz] = at(tr, tr.len * i / (n - 1)), y = f.y + groundAt(f, x, z) + 0.05, w = 0.16;
    pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd400', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}

/* ---- 畫面：上方提示列、選單／結果卡 ---- */
const hud = document.createElement('div'); hud.id = 'drillHud'; hud.hidden = true; document.body.appendChild(hud);
const card = document.createElement('div'); card.id = 'drillCard'; card.hidden = true; document.body.appendChild(card);
card.addEventListener('pointerdown', (e) => e.stopPropagation());
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sec1 = (s) => T(`${s.toFixed(1)} 秒`, `${s.toFixed(1)} s`);
const KEY = (id) => `campus-drill-${id}`;

let cur = null;                                         // 進行中的演練

/** 開演練選單（toolbar 的「🚨 演練」、網址 ?drill=109） */
export function openDrill(id = '109', auto = false) {
  if (cur) return;
  const R = ROOMS[id] ? id : '109', cfg = ROOMS[R];
  let best = 0; try { best = +localStorage.getItem(KEY(R)) || 0; } catch { /* 私密模式 */ }
  card.innerHTML = `<div class="hd">🚨 ${T('防災演練：地震', 'Safety drill: Earthquake')}</div>`
    + `<p>${T(`教室：<b>${cfg.zh}（${R}）</b>`, `Room: <b>${cfg.en} (${R})</b>`)}<br>`
    + `<small>${T('警報響起 → 趴下、掩護、穩住 → 地震停了 → 護頭排隊 → 跟著老師走到操場集合', 'Alarm → drop, cover, hold on → shaking stops → cover your head, line up → follow your teacher to the field')}</small>`
    + (best ? `<br><small>${T(`你最快 ${sec1(best)} 走到操場`, `Your best: ${sec1(best)} to the field`)}</small>` : '') + '</p>'
    + `<div class="btns"><button class="go" data-d="me">🧒 ${T('我來演練', 'I’ll do it')}</button><button data-d="auto">▶️ ${T('自動播放', 'Watch demo')}</button></div>`
    + `<div class="btns"><button data-d="no">${T('取消', 'Cancel')}</button></div>`;
  card.hidden = false;
  card.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    card.hidden = true; card.onclick = null;
    if (b.dataset.d !== 'no') start(R, b.dataset.d === 'auto');
  };
  if (auto) card.querySelector('[data-d="auto"]').focus();
}

function start(id, demo, from = null) {
  if (cur || act.busy || gameState.duel) { toast(T('先把正在玩的遊戲結束，再開始演練', 'Finish the current game first')); return; }
  audio();                                               // 按鈕按下去的那一刻打開聲音（瀏覽器規定）
  const cfg = ROOMS[id], room = rooms.find((r) => r.no === id);
  if (!room) return;
  const f = room.f, m = room.m, inset = WALL_T / 2 + 0.02, zc = (m.z1 + m.z2) / 2;
  const fr = { L: m.x2 - m.x1 - inset * 2, W: m.z2 - m.z1 - inset * 2 };
  const W = (u, v) => [m.x1 + inset + u, zc + v];       // 電腦教室一是東西向的長邊（alongX）
  const y = (x, z) => f.y + groundAt(f, x, z);
  const door = room.doorPts[cfg.door];
  const inPt = [door.x, door.z - 0.8], outPt = [door.x, door.z + 1.0];

  // 集合位置、從前門外面到集合位置的路（找路自動算，暫定）
  const C = window.CAMPUS, PX = C.PX_PER_M, [OX, OY] = C.ORIGIN, st = C.outdoor.stage;
  const A = [((st[0] + st[2]) / 2 - OX) / PX, (st[3] - OY) / PX + ASSEMBLY.ahead];
  const legs = [outPt, ...cfg.via, A], common = [inPt, outPt];
  for (let i = 1; i < legs.length; i++) {
    const road = findPath(f, ...legs[i - 1], ...legs[i]);
    if (!road) { toast(T('找不到去操場的路 😅', 'Could not find the way to the field 😅')); return; }
    common.push(...road.pts.slice(1));
  }

  // 小朋友（手機、平板少一點）
  const coarse = matchMedia('(pointer: coarse)').matches;
  const seats = cfg.seats(fr), mineIdx = seats.findIndex((s) => Math.abs(s.u - cfg.mine.u) < 0.1 && Math.abs(s.v - cfg.mine.v) < 0.1);
  const mine = seats[mineIdx];
  let others = seats.filter((_, i) => i !== mineIdx);
  if (coarse) others = others.filter((_, i) => i % 3 !== 2);
  const crowd = makeCrowd(others.length + 1);
  crowd.group.visible = true;
  // 每個人的路：座位 → 前面走道 → 前門 → …共同的路… → 自己的集合位置
  const nSlots = others.length + 1, rows = Math.ceil(nSlots / ASSEMBLY.cols);
  const slotAt = (j) => {                                   // 0 號在最後一排（先到的站後面，後到的才不用穿過人）
    const row = rows - 1 - Math.floor(j / ASSEMBLY.cols), col = j % ASSEMBLY.cols;
    return [A[0] + (col - (ASSEMBLY.cols - 1) / 2) * ASSEMBLY.gap, A[1] + 1.4 + row * ASSEMBLY.gap];
  };
  const own = (s) => [W(s.u, s.v), W(cfg.aisle, s.v), W(cfg.aisle, 3.3)];
  const kids = others.map((s, i) => {
    const g = crowd.kid(Math.random() < 0.5 ? 'girl' : 'boy', 'uniform', S * (0.9 + Math.random() * 0.1));
    return walker([...own(s), ...common], slotAt(i), { g, seat: s, react: 0.3 + Math.random() * 0.9 });
  });
  // 你：自動播放時排在最後一個；自己演練時有自己的路（顯示黃線）
  const me = walker([...own(mine), ...common], slotAt(nSlots - 1)), meTr = me.tr;
  // 帶隊老師：演練時臨時做一位（不是校園裡的哪位老師；任何老師在任何教室都可以帶隊），演練完拿掉
  const tch = { name: T('老師', 'Teacher'), title: T('帶隊老師', 'Lead teacher'), look: DRILL_TEACHER, g: makeBlockNPC(DRILL_TEACHER) };
  const home = null;
  const teacher = walker([W(cfg.teacher.u, cfg.teacher.v), W(1.2, 3.3), ...common], [A[0], A[1] - 0.2]), tTr = teacher.tr;
  if (tch) tch.playing = true;

  const line = ribbon(demo ? tTr : meTr, f); line.visible = false; scene.add(line);
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.5, 24), new THREE.MeshBasicMaterial({ color: '#ffd400', side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; mark.visible = false; scene.add(mark);
  const myslot = slotAt(nSlots - 1);
  mark.position.set(myslot[0], y(...myslot) + 0.06, myslot[1]);

  const prevMode = from?.mode ?? mode, back = from?.back ?? { f: player.floor, x: player.x, z: player.z, yaw: player.yaw };
  const prevOrder = avatar.rotation.order; avatar.rotation.order = 'YXZ';   // 先轉方向再彎腰
  if (mode !== 'third') setMode('third');
  const [sx, sz] = W(mine.u, mine.v);
  placeAt(f, sx, sz, yawOf(0, mine.toDesk));
  stopRun();

  // 統計
  const stat = { react: 0, ducked: false, run: 0, push: 0, pass: 0, away: 0, sec: 0 };
  const warnT = {};
  const warn = (k, msg) => { const now = performance.now(); if (now - (warnT[k] || 0) < 3500) return false; warnT[k] = now; toast(msg); return true; };

  let phase = 'class', t = 0, shakeT = -1, evacT = 0, rumbleSrc = null, countN = 0;
  const go = (p) => { phase = p; t = 0; };
  // 教室裡的鏡頭：前面角落往後看，整間教室的人都看得到
  const [cx0, cz0] = W(0.45, 3.4), [cx1, cz1] = W(fr.L * 0.6, -0.6);
  const roomCam = () => { camera.position.set(cx0, f.y + 2.45, cz0); camera.lookAt(cx1, f.y + 0.35, cz1); };
  const fieldCam = () => { camera.position.set(A[0] + 3.5, y(...A) + 3.2, A[1] - 3.5); camera.lookAt(A[0], y(...A) + 0.6, A[1] + 3); };

  const busy = {
    label: '', mash: true,                                // mash：空白鍵也算按 F
    press() {
      if ((phase === 'alarm' || phase === 'shake') && !stat.ducked && !demo) { stat.ducked = true; stat.react = Math.max(0, shakeT); }
    },
    tick() { },
    cam() { if (phase === 'gather' || phase === 'count') fieldCam(); else if (phase !== 'evac') roomCam(); },
  };
  act.busy = busy;

  const L = () => limbs();
  function hudText(html) { hud.innerHTML = html; hud.hidden = !html; }
  function kidsSeat() {
    for (const k of kids) {
      const [x, z] = W(k.seat.u, k.seat.v), Lk = k.g.userData.limbs;
      zero(Lk); const dy = sitPose(k.g, Lk);
      k.g.position.set(x, y(x, z) + dy, z); k.g.rotation.y = yawOf(0, k.seat.toDesk);
    }
  }
  kidsSeat();
  if (tch) placeNPC(tch, f, ...W(cfg.teacher.u, cfg.teacher.v), yawOf(1, 0));

  // 每張畫面
  const hook = (dt) => {
    if (!cur) return;
    t += dt;
    const Lm = L();
    if (phase === 'class') {
      busy.label = T('💻 電腦課上課中…', '💻 Computer class in progress…');
      if (Lm) { zero(Lm); player.jump = sitPose(avatar, Lm); }
      if (t > 3) { go('alarm'); siren(3); shakeT = -1.2; toast(say('alarm')); }
    } else if (phase === 'alarm' || phase === 'shake') {
      shakeT += dt;
      if (phase === 'alarm' && shakeT >= 0) { phase = 'shake'; rumbleSrc = rumble(SHAKE_SEC + 1); toast(say('duck')); }
      const me2 = demo ? shakeT > 0.6 : stat.ducked;
      if (demo && me2 && !stat.ducked) { stat.ducked = true; stat.react = Math.max(0, shakeT); }
      busy.label = !me2 ? T('🚨 地震！按 <kbd>F</kbd> 趴下、掩護、穩住！', '🚨 Earthquake! Press <kbd>F</kbd> to drop, cover and hold on!')
        : T('🙇 趴下、掩護、穩住…等搖晃停止', '🙇 Drop, cover, hold on… wait for the shaking to stop');
      if (!demo && !stat.ducked && shakeT > LATE_SEC) warn('late', T('🚨 快！按 <b>F</b> 趴下、掩護、穩住！', '🚨 Quick! Press <b>F</b> to drop, cover and hold on!'));
      // 小朋友：轉向桌子、跪下抱頭
      for (const k of kids) {
        const kk = Math.max(0, Math.min(1, (shakeT - k.react) / 0.35)), Lk = k.g.userData.limbs;
        const [x, z] = W(k.seat.u, k.seat.v + k.seat.r * 0.25 * kk);          // 往後退一點跪下，頭縮到桌面下
        zero(Lk);
        if (kk <= 0) { k.g.position.y = y(x, z) + sitPose(k.g, Lk); continue; }
        k.g.rotation.y = yawOf(0, -k.seat.toDesk);                     // 背對桌子跪下，頭彎向桌子
        k.g.position.set(x, y(x, z) + duckPose(k.g, Lk, kk), z);
      }
      if (Lm) {
        zero(Lm);
        if (me2) { [player.x, player.z] = W(mine.u, mine.v + mine.r * 0.25); avatar.rotation.y = yawOf(0, -mine.toDesk); player.jump = duckPose(avatar, Lm); }
        else { player.jump = sitPose(avatar, Lm); avatar.rotation.x = 0; }
      }
      if (tch) {
        const Lt = tch.g.userData.limbs; zero(Lt);
        const [x, z] = W(cfg.tDuck.u, cfg.tDuck.v);
        if (shakeT > 0.3) { placeNPC(tch, f, x, z, yawOf(0, -1)); tch.g.position.y += duckPose(tch.g, Lt) * 1.15; }
      }
      if (phase === 'shake' && shakeT > SHAKE_SEC) { go('still'); toast(say('hold')); }
    } else if (phase === 'still') {
      busy.label = T('🙇 搖晃停了…先穩住', '🙇 The shaking stopped… hold on a bit');
      if (t > 2.5) { go('stand'); ding(); toast(say('stop')); }
    } else if (phase === 'stand') {
      // 起立、轉向前面、雙手護頭
      const k1 = Math.min(1, t / 1.0);
      for (const k of kids) {
        const [x, z] = W(k.seat.u, k.seat.v), Lk = k.g.userData.limbs;
        zero(Lk); k.g.rotation.x = 0; headPose(Lk);
        k.g.position.set(x, y(x, z), z); k.g.rotation.y = yawOf(-1, 0);
      }
      if (Lm) { zero(Lm); avatar.rotation.x = 0; headPose(Lm); player.jump = 0; avatar.rotation.y = yawOf(-1, 0); }
      if (!demo) {                                                   // 自己演練：先從椅子中間走到前面的走道，再交給你走
        const [ax, az] = W(cfg.aisle, mine.v);
        player.x = sx + (ax - sx) * k1; player.z = sz + (az - sz) * k1; player.yaw = turnTo(player.yaw, yawOf(-1, 0), Math.min(1, 0.05));
      }
      if (tch) { tch.g.rotation.x = 0; zero(tch.g.userData.limbs); placeNPC(tch, f, ...W(1.2, 3.0), yawOf(-1, 0)); }
      busy.label = T('🧍 起立、雙手護頭', '🧍 Stand up and cover your head');
      if (t > 1.2 && k1 >= 1) { go('evac'); toast(say('line')); line.visible = true; mark.visible = !demo; if (!demo) act.busy = null; }
    } else if (phase === 'evac') {
      evacT += dt;
      moveQueue(dt);
      if (demo) {
        // 自動播放：你是隊伍最後一個
        const prev = kids.at(-1);
        stepWalker(me, dt, !prev || toA(prev) <= 0 || toA(me) - WALK * dt > toA(prev) + GAP);
        const [x, z, dx, dz] = at(me.tr, me.s);
        player.x = x; player.z = z; player.gy = groundAt(f, x, z);
        if (Math.hypot(dx, dz) > 0.01 && !me.done) { avatar.rotation.y = yawOf(dx, dz); player.yaw = turnTo(player.yaw, avatar.rotation.y, Math.min(1, dt * 2.5)); }
        if (Lm) { walkLegs(Lm, me.ph); headPose(Lm); }
        if (me.done && !stat.sec) stat.sec = evacT;
        hudText(`🚶 ${T('自動播放：雙手護頭，跟著老師走到操場', 'Demo: covering heads, following the teacher to the field')}　⏱ ${sec1(evacT)}<br><small>${T('不語・不跑・不推・不回頭', 'No talking · No running · No pushing · Don’t turn back')}</small>`);
      } else {
        if (Lm) headPose(Lm);                                         // 走路時雙手一直護著頭（腳照常擺）
        checkMe(dt);
        hudText(`🚶 ${T('雙手護頭，跟著黃線和老師走到操場', 'Cover your head and follow the yellow line and your teacher to the field')}　⏱ ${sec1(evacT)}<br><small>${T('不語・不跑・不推・不回頭', 'No talking · No running · No pushing · Don’t turn back')}</small>`);
        if (!me.done && Math.hypot(player.x - myslot[0], player.z - myslot[1]) < 1.1) {
          me.done = true; stat.sec = evacT; mark.visible = false;
          act.busy = busy;
          if (kids.some((k) => !k.done)) toast(T('👍 到了！站在這裡，等同學到齊', '👍 You made it! Wait here for your classmates'));
        }
      }
      if (me.done) {
        player.x += (myslot[0] - player.x) * Math.min(1, dt * 6); player.z += (myslot[1] - player.z) * Math.min(1, dt * 6);
        avatar.rotation.y = turnTo(avatar.rotation.y, yawOf(0, -1), Math.min(1, dt * 6));
        if (Lm) { zero(Lm); headPose(Lm); }
      }
      if (me.done && kids.every((k) => k.done) && teacher.done) { go('count'); hud.hidden = true; toast(say('count')); }
    } else if (phase === 'count') {
      for (const k of kids) { const Lk = k.g.userData.limbs; zero(Lk); }
      if (Lm) zero(Lm);
      const n = Math.min(nSlots, Math.floor(t / 2.2 * nSlots));
      if (n !== countN) { countN = n; }
      busy.label = T(`🐱 點名… <b>${n}</b> / ${nSlots}`, `🐱 Counting… <b>${n}</b> / ${nSlots}`);
      if (tch) { tch.g.rotation.y = turnTo(tch.g.rotation.y, yawOf(0, 1), Math.min(1, dt * 6)); tch.g.userData.limbs.armR.rotation.set(-1.6, 0, Math.sin(t * 6) * 0.3); }
      if (t > 2.8) { go('gather'); ding(); toast(say('done')); result(); }
    } else if (phase === 'gather') {
      busy.label = '';
    }
    // 地震搖晃：鏡頭抖動（剛開始和快結束時小一點）
    if (phase === 'shake' || (phase === 'alarm' && shakeT > -0.3)) {
      const e = Math.max(0, Math.min(1, (shakeT + 0.3) / 1.5, (SHAKE_SEC - shakeT) / 2));
      camera.position.x += (Math.random() - 0.5) * 0.09 * e; camera.position.y += (Math.random() - 0.5) * 0.06 * e; camera.position.z += (Math.random() - 0.5) * 0.09 * e;
      camera.rotation.z += (Math.random() - 0.5) * 0.02 * e;
    }
    crowd.sync(kids);
  };
  // 隊伍：老師在最前面；每個人跟前一個人保持距離（用「離終點還有多遠」比，走不同排的座位也排得起來）
  // 走的人：tr＝整條路（最後一段是走到自己的集合位置），tail＝最後那一段多長（排隊比「離集合點還有多遠」）
  function walker(path, slot, more = {}) {
    const tr = track([...path, slot]), tail = Math.hypot(slot[0] - path.at(-1)[0], slot[1] - path.at(-1)[1]);
    return { tr, tail, s: 0, ph: Math.random() * 6, done: false, ...more };
  }
  const toA = (w) => (w.done ? -1 : Math.max(-1, w.tr.len - w.tail - w.s));      // 已經走到集合點（在走最後一段）＝不擋後面的人
  function stepWalker(w, dt, free) {
    if (w.done) return;
    if (free) { w.s = Math.min(w.tr.len, w.s + WALK * dt); w.ph += WALK * dt * 3.2; }
    if (w.s >= w.tr.len - 0.01) w.done = true;
  }
  function moveQueue(dt) {
    const lag = kids.length ? toA(kids[0]) - toA(teacher) : 0;
    stepWalker(teacher, dt * (lag > 4 ? 0.3 : 1), true);
    if (tch) {
      const [x, z, dx, dz] = at(teacher.tr, teacher.s);
      placeNPC(tch, f, x, z, teacher.done ? yawOf(0, 1) : yawOf(dx, dz));
      if (!teacher.done) { const Lt = tch.g.userData.limbs; walkLegs(Lt, teacher.ph); Lt.armL.rotation.set(Math.sin(teacher.ph) * 0.5, 0, 0); Lt.armR.rotation.set(-Math.sin(teacher.ph) * 0.5, 0, 0); }
      else zero(tch.g.userData.limbs);
    }
    let prev = toA(teacher) <= 0 ? -1 : toA(teacher) + 0.4;
    for (const k of kids) {
      stepWalker(k, dt, prev < 0 || toA(k) - WALK * dt > prev + GAP);
      prev = toA(k) <= 0 ? -1 : toA(k);
      const [x, z, dx, dz] = at(k.tr, k.s), Lk = k.g.userData.limbs;
      k.g.position.set(x, y(x, z), z);
      if (k.done) { k.g.rotation.y = turnTo(k.g.rotation.y, yawOf(0, -1), Math.min(1, dt * 6)); zero(Lk); headPose(Lk); }
      else { k.g.rotation.y = yawOf(dx, dz); walkLegs(Lk, k.ph); headPose(Lk); }
    }
  }
  // 你自己走：不跑、不推、不超過老師、不要離開隊伍
  function checkMe() {
    if (me.done) return;
    const moving = Math.hypot(player.x - (checkMe.x ?? player.x), player.z - (checkMe.z ?? player.z)) > 0.004;
    checkMe.x = player.x; checkMe.z = player.z;
    if (!moving) return;
    if ((keys.ShiftLeft || keys.ShiftRight) && warn('run', T('🚶 不要跑！用走的', '🚶 Don’t run! Walk'))) stat.run++;
    if (kids.some((k) => Math.hypot(k.g.position.x - player.x, k.g.position.z - player.z) < 0.42) && warn('push', T('👣 小心，不要推擠同學', '👣 Careful, don’t push your classmates'))) stat.push++;
    const [ms, md] = nearest(me.tr, player.x, player.z);
    if (md > 4 && warn('away', T('⬅️ 回到隊伍，跟著黃線走', '⬅️ Go back to the line and follow the yellow path'))) stat.away++;
    const [ts] = nearest(me.tr, tch?.g.position.x ?? 0, tch?.g.position.z ?? 0);
    if (!teacher.done && ms > ts + 1.2 && ms < me.tr.len - 3 && warn('pass', T('🐱 跟在老師後面，不要超過老師', '🐱 Stay behind your teacher'))) stat.pass++;
  }

  function result() {
    let best = 0; try { best = +localStorage.getItem(KEY(id)) || 0; } catch { /* 私密模式 */ }
    const good = !demo && stat.ducked && stat.react <= 3 && !stat.run && !stat.push && !stat.pass && !stat.away;
    const isBest = !demo && stat.sec > 0 && (!best || stat.sec < best);
    if (isBest) { try { localStorage.setItem(KEY(id), String(Math.round(stat.sec * 10) / 10)); } catch { /* 私密模式 */ } }
    const ok = (b) => (b ? '✅' : '⚠️');
    const rows = demo ? `<p>${T(`全班 ${nSlots} 人，${sec1(stat.sec)} 走到操場集合`, `All ${nSlots} students reached the field in ${sec1(stat.sec)}`)}</p>`
      : `<ul class="chk">`
        + `<li>${ok(stat.ducked && stat.react <= 3)} ${stat.ducked ? T(`趴下、掩護、穩住（反應 ${sec1(stat.react)}）`, `Drop, cover, hold on (${sec1(stat.react)})`) : T('地震時沒有趴下', 'You didn’t drop and cover')}</li>`
        + `<li>${ok(!stat.run)} ${stat.run ? T(`跑了 ${stat.run} 次`, `Ran ${stat.run} time(s)`) : T('不跑', 'No running')}</li>`
        + `<li>${ok(!stat.push)} ${stat.push ? T(`擠到同學 ${stat.push} 次`, `Bumped classmates ${stat.push} time(s)`) : T('不推', 'No pushing')}</li>`
        + `<li>${ok(!stat.pass && !stat.away)} ${stat.pass || stat.away ? T(`超過老師或離開隊伍 ${stat.pass + stat.away} 次`, `Passed the teacher or left the line ${stat.pass + stat.away} time(s)`) : T('跟著老師和隊伍', 'Followed the teacher and the line')}</li>`
        + `</ul><p>${T(`⏱ ${sec1(stat.sec)} 走到操場${isBest ? '（新紀錄！）' : best ? `（最快 ${best} 秒）` : ''}`, `⏱ ${sec1(stat.sec)} to the field${isBest ? ' (new record!)' : best ? ` (best ${best}s)` : ''}`)}</p>`;
    card.innerHTML = `<div class="big">${good || demo ? '🎉' : '👍'} ${T('演練完成！', 'Drill complete!')}</div>${rows}`
      + `<div class="btns"><button class="go" data-d="me">🔁 ${T('再演練一次', 'Again')}</button><button data-d="auto">▶️ ${T('自動播放', 'Watch demo')}</button></div>`
      + `<div class="btns"><button data-d="leave">${T('離開', 'Leave')}</button></div>`;
    card.hidden = false;
    card.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      card.hidden = true; card.onclick = null;
      const d = b.dataset.d;
      stop(d === 'leave');
      if (d !== 'leave') start(id, d === 'auto', { back, mode: prevMode });
    };
  }

  function stop(goBack = true) {
    if (!cur) return;
    cur = null;
    const i = frameHooks.indexOf(hook); if (i >= 0) frameHooks.splice(i, 1);
    try { rumbleSrc?.stop(); } catch { /* 已經停了 */ }
    crowd.clear(); scene.remove(crowd.group); crowd.group.traverse((o) => o.isMesh && o.dispose?.());
    scene.remove(line); line.geometry.dispose(); line.material.dispose();
    scene.remove(mark); mark.geometry.dispose(); mark.material.dispose();
    hud.hidden = true; card.hidden = true; card.onclick = null;
    if (act.busy === busy) act.busy = null;
    if (gameState.duel === duel) gameState.duel = null;
    avatar.rotation.x = 0; avatar.rotation.order = prevOrder; player.jump = 0; resetPose();
    if (tch) { tch.g.parent?.remove(tch.g); tch.label?.parent?.remove(tch.label); }   // 臨時的帶隊老師拿掉
    if (goBack) placeAt(back.f, back.x, back.z, back.yaw);
    if (mode !== prevMode) setMode(prevMode);
  }
  const duel = { quit() { stop(true); toast(T('🚨 演練結束', '🚨 Drill ended')); } };
  gameState.duel = duel;
  cur = { stop };
  frameHooks.push(hook);
  toast(demo ? T('▶️ 自動播放：電腦教室一的地震演練', '▶️ Demo: earthquake drill in Computer Lab 1')
    : T('🧒 你在電腦教室上課。警報響起時，按 <b>F</b>（手機點橘色按鈕）趴下、掩護、穩住！', '🧒 You are in computer class. When the alarm sounds, press <b>F</b> (or tap the orange button) to drop, cover and hold on!'));
}
// 開始時把自動走路（點地面）停掉
function stopRun() { keys.ShiftLeft = keys.ShiftRight = false; joy.x = joy.y = 0; }

/** 給 app.js 的「結束」按鈕用 */
export const stopDrill = () => cur?.stop(true);

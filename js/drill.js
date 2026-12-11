/* ---------------- 🚨 防災演練（地震）：1F 電腦教室一（109）、2F 三年五班（226）、3F 音樂教室二（304）、3F 電腦教室二（305）、六年一班（406）、五年一班（413） ----------------
   規劃：docs/防災演練規劃.md。平常不載入，按上方「🚨 演練」或網址 ?drill=109（加 &auto＝直接自動播放）才載入。
   流程：上課 → 地震警報＋畫面搖晃（按 F 趴下、掩護、穩住）→ 搖晃停止 → 老師宣布疏散：起立、雙手護頭、到前門排成一列 →
         跟著帶隊老師走到操場（不語、不跑、不推、不回頭）→ 司令臺前集合、清點人數、看結果。
   兩種玩法：🧒 我來演練（你是其中一個學生：自己按 F 趴下、自己走到操場；跑步、推擠、超過老師、離開隊伍會被提醒）
             ▶️ 自動播放（評鑑展示：全部自動，你排在隊伍最後面，鏡頭跟著走）。
   疏散路線（12-09 阿喵老師問過學校）：教室靠近哪個樓梯就從那個樓梯下樓，再沿著走廊到操場；
         音樂教室一、二、自然教室一、律動教室下到 1 樓後走過穿堂、經過機車棚到操場。樓上的教室整隊沿著折返樓梯一層一層走下來。
   暫定：老師、廣播的話（SAY）之後再改寫；集合位置先放在司令臺前面（ASSEMBLY）。 */
import * as THREE from 'three';
import { T, scene, camera, player, avatar, rooms, floors, act, gameState, toast, setMode, mode, groundAt, placeNPC, placeAt,
  frameHooks, limbs, resetPose, keys, joy, WALL_T, AVATAR_SCALE, findPath, NPCS, lookById } from './app.js?v=402';
import { makeCrowd } from './crowd.js?v=402';
import { makeBlockNPC } from './blocks.js?v=402';

const yawOf = (fx, fz) => Math.atan2(-fx, -fz);                // 面向 (fx, fz) 的角度（跟 app.js 一樣）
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

/* ---- 教室設定（u 從教室西牆往東、v 往南為正；W(u, v) 換成世界座標）----
   seats(fr)：每個座位 { u, v, sit（坐著／站著）, face（上課時面向）, duck（地震時躲的位置和面向）, out（從座位走到門口內側的點） }
   teacher／tDuck／tOut：老師上課站哪、地震時躲哪、疏散時先走到哪；door：從哪一面的門出去；
   stair：哪一座樓梯下樓（1 樓教室不用）；via：下到 1 樓以後沿走廊、經過哪些點到操場（世界座標，公尺；每兩點中間用找路接起來） */
const SEAT = (u, v, sit, face, duck, out) => ({ u, v, sit, face, duck, out });
const ROOMS = {
  '226': {
    zh: '三年五班', en: 'Class 3-5', lesson: ['📖 三年五班上課中…', '📖 Class 3-5 in session…'], intro: ['你在三年五班上課', 'You are in class 3-5'],
    // 2 樓至善樓班級教室（226 室；班級代號 305，跟 3 樓電腦教室二的門牌 305 不一樣）：跟思源樓一樣前後對調，黑板在南邊，
    // u 從南牆往北、v 往東為正；門在西邊（走廊那邊），走南邊那扇前門（靠丁梯）。課桌椅 5 欄 × 4 排，椅子在桌子北邊、面向南邊黑板
    flipZ: true,
    seats(fr) {
      const out = [], cols = 5, span = fr.W - 1.84, lastU = fr.L - 1.9;
      const rows = Math.max(2, Math.min(4, Math.floor((lastU - 2.3) / 1.2) + 1)), pitch = Math.min(1.6, (lastU - 2.3) / (rows - 1));
      const gap = span / (cols - 1), wall = -(fr.W / 2 - 0.32), front = 1.1;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const u = 2.3 + r * pitch + 0.45, v = -span / 2 + gap * c;
        const av = c === 0 ? wall : v - gap / 2;                        // 起立後先往西邊（門那邊）的走道
        const path = c === 0 ? [[u, av], [front, av]] : [[u, av], [front, av], [front, wall]];   // 沿走道往前面，再到前門
        out.push(SEAT(u, v, true, yawOf(0, 1), { u: u + 0.25, v, face: yawOf(0, -1) }, path));
      }
      return out.sort((a, b) => a.v - b.v || a.u - b.u);      // 靠門（西邊）那排、前面的先走
    },
    stand: yawOf(0, 1),
    teacherId: '3DS-034',                          // 三年五班導師林老師帶隊
    teacher: { u: 1.45, v: -1.3, face: yawOf(0, -1) }, tDuck: { u: 0.95, v: -1.7 }, tOut: [[1.1, -2.6]],   // 站在靠門（西邊）那邊，不擋教室鏡頭
    door: 'W', doorPick: (ds) => ds.reduce((a, b) => (b.z > a.z ? b : a)),   // 西邊兩扇門裡南邊那扇（前門）
    mine: { u: 5.7, v: 0 },
    cam: (fr) => [[0.45, fr.W / 2 - 0.5, 2.5], [fr.L * 0.65, -0.8, 0.5]],   // 前面東邊角落往後看（看得到大家往西邊的門走）
    stair: '丁梯',                                 // 前門出來沿 2 樓走廊往南就是丁梯，下到 1 樓
    // 1 樓：丁梯出來沿至善樓走廊往南 → 東南角出口到操場 → 從拔河麻繩東邊繞過去
    via: [[23.7, 32.5], [12, 43.8]],
  },
  '109': {
    zh: '電腦教室一', en: 'Computer Lab 1', lesson: ['💻 電腦課上課中…', '💻 Computer class in progress…'], intro: ['你在電腦教室上課', 'You are in computer class'],
    seats(fr) {                                    // 兩座雙面電腦島：島中心 v＝±1.75，椅子在島兩側 1.12 公尺；坐的人面向桌子（南北向）
      const out = [];
      for (const vc of [1.75, -1.75]) for (const r of [1, -1]) for (let u = 2.65; u < fr.L - 1.7; u += 0.78) {
        const v = vc + r * 1.12;
        out.push(SEAT(u, v, true, yawOf(0, -r), { u, v: v + r * 0.25, face: yawOf(0, r) }, [[2.05, v], [2.05, 3.3]]));   // 往後退一點跪下，頭縮到桌面下
      }
      return out.sort((a, b) => b.v - a.v || a.u - b.u);      // 靠門（南邊）那排先走，同一排前面的先走
    },
    stand: yawOf(-1, 0),                           // 起立後面向前面（白板）
    teacher: { u: 0.9, v: 0.6, face: yawOf(1, 0) }, tDuck: { u: 0.75, v: -1.9 }, tOut: [[1.2, 3.0], [1.2, 3.3]],
    door: 'S',                                     // 前門（南牆西邊那扇）
    mine: { u: 3.43, v: 0.63 },                    // 你的位子（南邊那座電腦島北側、前面數來第 2 個）
    cam: (fr) => [[0.45, 3.4, 2.45], [fr.L * 0.6, -0.6, 0.35]],
    // 1 樓：前門出來往東走敬業樓南側走廊 → 東北角轉彎，沿幼兒園教室前的走廊往南 → 東南角出口到操場 → 從拔河麻繩東邊繞過去
    via: [[23.7, -7.5], [23.7, 32.5], [12, 43.8]],
  },
  '304': {
    zh: '音樂教室二', en: 'Music Room 2', lesson: ['🎵 音樂課上課中…', '🎵 Music class in progress…'], intro: ['你在音樂教室上課', 'You are in music class'],
    // 前面（東邊）是電視、鋼琴；後面（西邊）是四層木頭階梯：小朋友坐在前三層階梯上、面向前面。沒有桌子，地震時就地蹲低、雙手護頭
    seats() {
      const out = [];
      for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) {
        const u = 1.6 + (2.5 - k) * 0.55, v = -2.8 + i * 0.8;
        out.push(SEAT(u, v, true, yawOf(1, 0), { u, v, face: yawOf(1, 0) }, [[3.7, v], [4.3, 2.6]]));   // 往前走下階梯，再往門口
      }
      return out.sort((a, b) => b.u - a.u || b.v - a.v);      // 最前面那層、靠門那邊先走
    },
    stand: yawOf(1, 0),
    teacher: { u: 7.6, v: -1.8, face: yawOf(-1, 0) }, tDuck: { u: 8.2, v: -2.7 }, tOut: [[7.0, 0.5], [7.0, 2.4]],
    door: 'S',                                     // 南邊那扇門（東端，鋼琴旁邊）
    mine: { u: 2.975, v: 0.4 },                    // 最前面那層、中間
    cam: (fr) => [[fr.L - 0.45, 3.2, 2.6], [2.4, -0.4, 0.6]],
    stair: '乙梯',                                 // 3 樓溪口光廊往西 → 敬業樓西側走廊往南 → 乙梯下到 1 樓
    // 1 樓（音樂教室例外的路線）：乙梯出來沿思源樓走廊往南 → 往西走過穿堂 → 正門內側往南、經過機車停車棚 → 拱門進操場
    via: [[-23.6, -9], [-23.6, 7], [-30, 7], [-37, 7], [-36.9, 20], [-39.2, 29], [-39.2, 32.6]],
  },
  '305': {
    zh: '電腦教室二', en: 'Computer Lab 2', lesson: ['💻 電腦課上課中…', '💻 Computer class in progress…'], intro: ['你在電腦教室上課', 'You are in computer class'],
    // 六座六角電腦島（3 × 2），每座三台電腦朝外：小朋友站在電腦前（照片沒有椅子），地震時蹲在桌邊、雙手護頭
    seats(fr) {
      const out = [], L = fr.L, rv = Math.min(1.8, fr.W / 4), lane = rv + 1.9, cols = [0.6, 2.6 + (L - 4.2) / 4 + 0.6, 2.6 + (L - 4.2) * 0.75 + 0.6];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        const cu = 2.6 + c * (L - 4.2) / 2, cv = (r === 0 ? -1 : 1) * rv;
        for (let k = 0; k < 3; k++) {
          const a = (k * 2 * Math.PI) / 3 + (r + c) * 0.5, du = Math.cos(a), dv = Math.sin(a);
          const u = cu + du * 1.25, v = cv + dv * 1.25;
          if (u > L - 0.8 || u < 0.8) continue;                                   // 太靠牆、站不下
          const path = [[cu + du * 1.9, cv + dv * 1.9]];
          // 先離開電腦島：上下兩側走到島外面那條橫走道；左右兩側走到旁邊的直走道
          let [pu, pv] = path[0];
          if (Math.abs(dv) >= Math.abs(du)) { pv = dv < 0 ? cv - 1.9 : cv + 1.9; path.push([pu, pv]); }
          else { pu = cu + Math.sign(du) * 2.2; path.push([pu, pv]); }
          // 再到最近的直走道（前面、兩座島中間），往北走到北邊那條走道，最後到門口
          const cu2 = cols.reduce((x, y) => (Math.abs(y - pu) < Math.abs(x - pu) ? y : x));
          path.push([cu2, pv], [cu2, -lane]);
          out.push(SEAT(u, v, false, yawOf(-du, -dv), { u: cu + du * 1.12, v: cv + dv * 1.12, face: yawOf(-du, -dv) }, path));
        }
      }
      return out.sort((a, b) => a.v - b.v || a.u - b.u);       // 北邊（靠門）那排先走
    },
    stand: yawOf(0, -1),                           // 起立後面向北邊（門）
    teacher: { u: 0.9, v: 0, face: yawOf(1, 0) }, tDuck: { u: 0.55, v: -1.0 }, tOut: [[0.6, -3.7]],
    door: 'N',
    mine: { u: 7.0, v: 3.05 },
    cam: (fr) => [[0.45, fr.W / 2 - 0.5, 2.6], [fr.L * 0.6, 0, 0.4]],
    stair: '甲梯',                                 // 3 樓北邊走廊往東 → 至善樓走廊 → 甲梯下到 1 樓
    // 1 樓：甲梯出來沿至善樓走廊（幼兒園教室前）往南 → 東南角出口到操場 → 從拔河麻繩東邊繞過去
    via: [[23.7, -18.6], [23.7, 32.5], [12, 43.8]],
  },
  '406': {
    zh: '六年一班', en: 'Class 6-1', lesson: ['📖 六年一班上課中…', '📖 Class 6-1 in session…'], intro: ['你在六年一班上課', 'You are in class 6-1'],
    // 思源樓班級教室（跟 furniture.js 的 classroom 一樣）：黑板在南邊，u 從南牆往北、v 往東為正（門在東邊）；
    // 課桌椅 5 欄 × 4 排，椅子在桌子北邊 0.45 公尺，坐著面向南邊黑板；地震時往後退一點跪下、頭縮到桌子下
    flipZ: true,
    seats(fr) {
      const out = [], cols = 5, span = fr.W - 1.84, lastU = fr.L - 1.9;
      const rows = Math.max(2, Math.min(4, Math.floor((lastU - 2.3) / 1.2) + 1)), pitch = Math.min(1.6, (lastU - 2.3) / (rows - 1));
      const gap = span / (cols - 1), wall = fr.W / 2 - 0.32, back = fr.L - 0.85;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const u = 2.3 + r * pitch + 0.45, v = -span / 2 + gap * c;
        const av = c === cols - 1 ? wall : v + gap / 2;                 // 起立後先往東邊那條走道
        const path = c === cols - 1 ? [[u, av]] : [[u, av], [back, av], [back, wall]];   // 沿走道往後面，再沿東邊牆走到後門
        out.push(SEAT(u, v, true, yawOf(0, 1), { u: u + 0.25, v, face: yawOf(0, -1) }, path));
      }
      return out.sort((a, b) => b.v - a.v || b.u - a.u);      // 靠門（東邊）那排先走
    },
    stand: yawOf(0, 1),
    teacherId: '3DS-045',                          // 六年一班導師黃老師帶隊
    teacher: { u: 1.45, v: -1.3, face: yawOf(0, -1) }, tDuck: { u: 0.95, v: -1.7 }, tOut: [[1.1, 2.4], [1.1, 3.15], [6.6, 3.15]],
    door: 'E',                                     // 東邊後門（北邊那扇，靠乙梯）
    mine: { u: 5.7, v: 0 },
    cam: (fr) => [[0.45, fr.W / 2 - 0.5, 2.5], [fr.L * 0.65, -0.8, 0.5]],   // 前面靠門的角落往後看
    stair: '乙梯',                                 // 後門出來往北就是乙梯，下到 1 樓
    // 1 樓：乙梯出來沿思源樓走廊一路往南 → 南端出口到操場
    via: [[-24.5, -6.4], [-24.5, 14], [-23.5, 31], [-20, 33.6]],
  },
  '413': {
    zh: '五年一班', en: 'Class 5-1', lesson: ['📖 五年一班上課中…', '📖 Class 5-1 in session…'], intro: ['你在五年一班上課', 'You are in class 5-1'],
    // 勤學樓班級教室（跟 furniture.js 的 classroom 一樣，沒有前後對調）：黑板在西邊，u 從西牆往東、v 往南為正（門在北邊）；
    // 課桌椅 5 欄 × 4 排，椅子在桌子東邊 0.45 公尺，坐著面向西邊黑板；地震時往後退一點跪下、頭縮到桌子下
    seats(fr) {
      const out = [], cols = 5, span = fr.W - 1.84, lastU = fr.L - 1.9;
      const rows = Math.max(2, Math.min(4, Math.floor((lastU - 2.3) / 1.2) + 1)), pitch = Math.min(1.6, (lastU - 2.3) / (rows - 1));
      const gap = span / (cols - 1), wall = -(fr.W / 2 - 0.32), front = 1.1;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const u = 2.3 + r * pitch + 0.45, v = -span / 2 + gap * c;
        const av = c === 0 ? wall : v - gap / 2;                        // 起立後先往北邊（門那邊）的走道
        const path = c === 0 ? [[u, av], [front, av]] : [[u, av], [front, av], [front, wall]];   // 沿走道往前面，再到前門
        out.push(SEAT(u, v, true, yawOf(-1, 0), { u: u + 0.25, v, face: yawOf(1, 0) }, path));
      }
      return out.sort((a, b) => a.v - b.v || a.u - b.u);      // 靠門（北邊）那排、前面的先走
    },
    stand: yawOf(-1, 0),
    teacherId: '3DS-040',                          // 五年一班導師 Poyen 老師帶隊
    teacher: { u: 1.18, v: -0.8, face: yawOf(1, 0) }, tDuck: { u: 0.8, v: -1.6 }, tOut: [[1.1, -2.6]],
    door: 'N',                                     // 北邊前門（西邊那扇，靠丙梯）
    mine: { u: 5.7, v: 0 },
    cam: (fr) => [[0.45, fr.W / 2 - 0.5, 2.5], [fr.L * 0.65, -0.8, 0.5]],   // 前面南邊角落往後看
    stair: '丙梯',                                 // 前門出來沿 4 樓走廊往西就是丙梯，下到 1 樓
    // 1 樓：丙梯出來沿走廊往南 → 西南角到操場
    via: [[-22.5, 27.1], [-22.5, 31.1], [-18.5, 34.6]],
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
//   方塊人的 rotation.x：正的＝往前（臉在 -Z）；小腿（shinL／shinR）在膝蓋彎
const L4 = ['armL', 'armR', 'legL', 'legR', 'shinL', 'shinR'];
const zero = (L) => { for (const k of L4) L[k]?.rotation.set(0, 0, 0); };
function sitPose(g, L) {                                        // 坐在椅子上：大腿往前、小腿往下、手放桌上
  g.rotation.x = 0; L.legL.rotation.set(1.5, 0, 0); L.legR.rotation.set(1.5, 0, 0); L.shinL?.rotation.set(-1.5, 0, 0); L.shinR?.rotation.set(-1.5, 0, 0);
  L.armL.rotation.set(0.75, 0, 0); L.armR.rotation.set(0.75, 0, 0); return -0.06;
}
function duckPose(g, L, k = 1) {                                // 趴下、掩護、穩住：跪著、身體彎下去、雙手抱頭
  const th = 0.9 * k;
  g.rotation.x = -th;                                           // 身體往前彎
  L.legL.rotation.set(th, 0, 0); L.legR.rotation.set(th, 0, 0);   // 大腿保持往下（跪著）
  L.shinL?.rotation.set(-1.57 * k, 0, 0); L.shinR?.rotation.set(-1.57 * k, 0, 0);   // 小腿往後平放在地上
  L.armL.rotation.set(2.5 * k, 0, 0.45 * k); L.armR.rotation.set(2.5 * k, 0, -0.45 * k);
  return (0.33 * S - 0.7 * S * Math.cos(th)) * k;
}
// 老師（NPC 人偶，膝蓋在大腿根下 0.28）：跟學生一樣跪著、身體往前彎、雙手抱頭；k=0 站回來
//   裙子掛在腰上的關節：跟著大腿垂下來（不會跟著身體往前翹），長裙縮短一點、往前後撐開蓋住膝蓋，不要插進地板
function teacherDuck(g, L, k = 1) {
  const th = 0.9 * k, sk = g.userData.skirt;
  g.rotation.x = -th;
  L.legL.rotation.set(th, 0, 0); L.legR.rotation.set(th, 0, 0);
  L.shinL?.rotation.set(-1.57 * k, 0, 0); L.shinR?.rotation.set(-1.57 * k, 0, 0);
  L.armL.rotation.set(2.5 * k, 0, 0.45 * k); L.armR.rotation.set(2.5 * k, 0, -0.45 * k);
  if (sk) {
    const len = sk.userData.len || 0.32, short = Math.min(1, 0.36 / len);
    sk.rotation.x = th; sk.scale.set(1, 1 - (1 - short) * k, 1 + (len > 0.4 ? 0.5 : 0) * k);
  }
  return (0.39 - 0.7 * Math.cos(th)) * k;                       // 腰的高度：膝蓋貼地
}
function standPose(g, L) { g.rotation.x = 0; L.armL.rotation.set(0.9, 0, 0); L.armR.rotation.set(0.9, 0, 0); return 0; }   // 站在電腦前打字
function headPose(L) { L.armL.rotation.set(2.8, 0, 0.45); L.armR.rotation.set(2.8, 0, -0.45); }   // 雙手護頭
function walkLegs(L, ph) { const s = Math.sin(ph) * 0.6; L.legL.rotation.set(-s, 0, 0); L.legR.rotation.set(s, 0, 0); }
const turnTo = (cur, want, k) => cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * k;

/* ---- 路線：折線、長度、沿線取點 ----
   每個點是 [x, z, 樓層, 高度]：高度是 null 的點走在地面上（高度用那一層的地面算）；樓梯上的點有自己的高度（世界座標），兩點之間直接內插 */
function track(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum.at(-1) };
}
const segY = (pa, pb, k, x, z) => (pa[3] != null && pb[3] != null ? pa[3] + (pb[3] - pa[3]) * k : pb[2].y + groundAt(pb[2], x, z));
// 回傳 [x, z, 方向 x, 方向 z, 高度, 樓層]
function at(tr, s) {
  s = Math.max(0, Math.min(tr.len, s));
  let i = 1; while (i < tr.pts.length - 1 && tr.cum[i] < s) i++;
  const pa = tr.pts[i - 1], pb = tr.pts[i], [ax, az] = pa, [bx, bz] = pb, seg = tr.cum[i] - tr.cum[i - 1] || 1, k = (s - tr.cum[i - 1]) / seg;
  const x = ax + (bx - ax) * k, z = az + (bz - az) * k;
  return [x, z, (bx - ax) / seg, (bz - az) / seg, segY(pa, pb, k, x, z), k < 0.5 ? pa[2] : pb[2]];
}
// 離路線最近的點：回傳 [沿線距離, 離線多遠]（高度差也算進去，樓上樓下同一個位置才分得出來）
function nearest(tr, x, z, y) {
  let best = [0, Infinity];
  for (let i = 1; i < tr.pts.length; i++) {
    const pa = tr.pts[i - 1], pb = tr.pts[i], [ax, az] = pa, [bx, bz] = pb, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * k, pz = az + dz * k;
    const d = Math.hypot(x - px, z - pz, (y - segY(pa, pb, k, px, pz)) * 2);
    if (d < best[1]) best = [tr.cum[i - 1] + Math.sqrt(l2) * k, d];
  }
  return best;
}
// 地上的黃色路線（每 0.5 公尺貼一段，跟著地面、樓梯高低）：每一層各一條，放進那一層，樓上被隱藏時一起藏起來
function ribbon(tr) {
  const n = Math.max(2, Math.ceil(tr.len / 0.5) + 1), out = [];
  let pos = [], idx = [], cur = null;
  const flush = () => {
    if (pos.length >= 12) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd400', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 5; m.userData.f = cur; out.push(m);
    }
    pos = []; idx = [];
  };
  for (let i = 0; i < n; i++) {
    const [x, z, dx, dz, yy, f] = at(tr, tr.len * i / (n - 1)), y = yy + 0.05, w = 0.16;
    if (f !== cur && pos.length) { const keep = pos.slice(-6); flush(); pos = keep; }   // 換樓層：新的一條從上一段的尾巴接著畫
    cur = f;
    const k = pos.length / 6;
    pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
    if (k) { const q = (k - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  flush();
  return out;
}
// 折返樓梯往下走一層（從 fN 到下一層 fL）：B 道往下到平台，轉身從 A 道走下來；每個點帶高度
function stairDown(s, fN, fL) {
  const g = s.g, H = fN.y - fL.y, P = (u, v) => g.toXZ(u, v), mid = (g.f1 + g.L) / 2, a = g.Wd * 0.25, b = g.Wd * 0.75;
  const k = (u) => (u - g.s0) / (g.f1 - g.s0);
  return [
    [...P(g.s0 * 0.5, b), fN, fN.y], [...P(g.s0 + 0.2, b), fN, fN.y - (H / 2) * k(g.s0 + 0.2)], [...P(g.f1, b), fN, fN.y - H / 2], [...P(mid, b), fN, fN.y - H / 2],
    [...P(mid, a), fL, fL.y + H / 2], [...P(g.f1, a), fL, fL.y + H / 2], [...P(g.s0 + 0.4, a), fL, fL.y + (H / 2) * k(g.s0 + 0.4)], [...P(g.s0 * 0.5, a), fL, fL.y],
  ];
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
  id = String(id);
  const R = ROOMS[id] ? id : '109', cfg = ROOMS[R];
  let best = 0; try { best = +localStorage.getItem(KEY(R)) || 0; } catch { /* 私密模式 */ }
  const pick = Object.entries(ROOMS).map(([k, c]) => `<button data-room="${k}" ${k === R ? 'class="go" disabled' : ''}>${T(c.zh, c.en)}（${k}）</button>`).join('');
  card.innerHTML = `<div class="hd">🚨 ${T('防災演練：地震', 'Safety drill: Earthquake')}</div>`
    + `<div class="btns rooms">${pick}</div>`
    + `<p>${T(`教室：<b>${cfg.zh}（${R}）</b>`, `Room: <b>${cfg.en} (${R})</b>`)}<br>`
    + `<small>${T('警報響起 → 趴下、掩護、穩住 → 地震停了 → 護頭排隊 → 跟著老師走到操場集合', 'Alarm → drop, cover, hold on → shaking stops → cover your head, line up → follow your teacher to the field')}</small>`
    + (best ? `<br><small>${T(`你最快 ${sec1(best)} 走到操場`, `Your best: ${sec1(best)} to the field`)}</small>` : '') + '</p>'
    + `<div class="btns"><button class="go" data-d="me">🧒 ${T('我來演練', 'I’ll do it')}</button><button data-d="auto">▶️ ${T('自動播放', 'Watch demo')}</button></div>`
    + `<div class="btns"><button data-d="no">${T('取消', 'Cancel')}</button></div>`;
  card.hidden = false;
  card.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.room) { openDrill(b.dataset.room); return; }        // 換一間教室：重畫選單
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
  const xc = (m.x1 + m.x2) / 2;
  // 東西向長邊的教室：u 從西牆往東、v 往南；flipZ（思源樓班級教室）：u 從南牆（黑板）往北、v 往東
  const fr = cfg.flipZ ? { L: m.z2 - m.z1 - inset * 2, W: m.x2 - m.x1 - inset * 2 } : { L: m.x2 - m.x1 - inset * 2, W: m.z2 - m.z1 - inset * 2 };
  const W = cfg.flipZ ? (u, v) => [xc + v, m.z2 - inset - u] : (u, v) => [m.x1 + inset + u, zc + v];
  const y = (x, z) => f.y + groundAt(f, x, z);
  const F1 = floors.find((x) => x.id === '1F'), y1 = (x, z) => F1.y + groundAt(F1, x, z);
  const P = ([x, z]) => [x, z, f, null];                // 教室裡的點（走在這一層的地面上）
  const ds = room.doorPts.filter((d) => d.side === cfg.door);
  const door = (cfg.doorPick && ds.length ? cfg.doorPick(ds) : ds[0]) || room.doorPts[0];
  const o = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[door.side];
  const inPt = [door.x - o[0] * 0.8, door.z - o[1] * 0.8], outPt = [door.x + o[0] * 1.0, door.z + o[1] * 1.0];

  // 集合位置、從門口外面到集合位置的路：樓上的教室先走到樓梯、一層一層走下來，再沿 via 到操場（每段用找路接起來）
  const C = window.CAMPUS, PX = C.PX_PER_M, [OX, OY] = C.ORIGIN, st = C.outdoor.stage;
  const A = [((st[0] + st[2]) / 2 - OX) / PX, (st[3] - OY) / PX + ASSEMBLY.ahead];
  const common = [P(inPt), P(outPt)];
  const lost = () => { toast(T('找不到去操場的路 😅', 'Could not find the way to the field 😅')); };
  const walk = (fl, from, to) => {                     // 同一層找路，接到 common 後面
    const road = findPath(fl, from[0], from[1], to[0], to[1]);
    if (!road) return false;
    common.push(...road.pts.slice(1).map(([x, z]) => [x, z, fl, null]));
    return true;
  };
  let last = outPt;
  if (f !== F1) {
    const s = f.stairs.find((x) => x.id === cfg.stair);
    if (!s?.g || !walk(f, outPt, [s.ex, s.ez])) { lost(); return; }
    for (let fl = f; fl !== F1;) {
      const lower = floors.find((x) => x.id === s.floors[s.floors.indexOf(fl.id) - 1]);
      if (!lower) { lost(); return; }
      common.push(...stairDown(s, fl, lower));
      fl = lower;
    }
    last = common.at(-1);
  }
  for (const pt of [...cfg.via, A]) { if (!walk(F1, last, pt)) { lost(); return; } last = pt; }

  // 小朋友（手機、平板少一點）
  const coarse = matchMedia('(pointer: coarse)').matches;
  const seats = cfg.seats(fr);
  let mineIdx = 0;
  seats.forEach((q, i) => { if (Math.hypot(q.u - cfg.mine.u, q.v - cfg.mine.v) < Math.hypot(seats[mineIdx].u - cfg.mine.u, seats[mineIdx].v - cfg.mine.v)) mineIdx = i; });
  const mine = seats[mineIdx];
  let others = seats.filter((_, i) => i !== mineIdx);
  if (coarse) others = others.filter((_, i) => i % 3 !== 2);
  const crowd = makeCrowd(others.length + 1);
  crowd.group.visible = true;
  // 每個人的路：座位 → 教室裡的走道 → 門口 → …共同的路… → 自己的集合位置
  const nSlots = others.length + 1, rows = Math.ceil(nSlots / ASSEMBLY.cols);
  const slotAt = (j) => {                                   // 0 號在最後一排（先到的站後面，後到的才不用穿過人）
    const row = rows - 1 - Math.floor(j / ASSEMBLY.cols), col = j % ASSEMBLY.cols;
    return [A[0] + (col - (ASSEMBLY.cols - 1) / 2) * ASSEMBLY.gap, A[1] + 1.4 + row * ASSEMBLY.gap, F1, null];
  };
  const own = (q) => [W(q.u, q.v), ...q.out.map(([u, v]) => W(u, v))].map(P);
  const kids = others.map((q, i) => {
    const g = crowd.kid(Math.random() < 0.5 ? 'girl' : 'boy', 'uniform', S * (0.9 + Math.random() * 0.1));
    return walker([...own(q), ...common], slotAt(i), { g, seat: q, react: 0.3 + Math.random() * 0.9 });
  });
  // 你：自動播放時排在最後一個；自己演練時有自己的路（顯示黃線）
  const me = walker([...own(mine), ...common], slotAt(nSlots - 1)), meTr = me.tr;
  // 帶隊老師：演練時臨時做一位（不是校園裡的哪位老師；任何老師在任何教室都可以帶隊），演練完拿掉
  // 有指定（cfg.teacherId）就用那位老師的造型和名字（例如六年一班導師）
  const who = cfg.teacherId && lookById(cfg.teacherId), tLook = who?.look || DRILL_TEACHER;
  const tch = { name: who?.name || T('老師', 'Teacher'), title: who?.title || T('帶隊老師', 'Lead teacher'), look: tLook, g: makeBlockNPC(tLook) };
  const teacher = walker([W(cfg.teacher.u, cfg.teacher.v), ...cfg.tOut.map(([u, v]) => W(u, v))].map(P).concat(common), [A[0], A[1] - 0.2, F1, null]), tTr = teacher.tr;
  tch.playing = true;
  act.drill = true;
  window.__drill = { tch, teacher, kids, me, at, room: m, f, get phase() { return phase; } };   // kids、me、at、room：錄影工具切換老師／學生角度用                   // 錄影工具（tools/record-drill.mjs）用：鏡頭跟著帶隊老師                                    // 演練中老師 NPC 不打招呼（不語）
  // 這間教室裡原本站著的老師 NPC：演練時先藏起來（由帶隊老師帶），演練完放回來
  const hidNPC = NPCS.filter((n) => n.f === f && n.g.visible && n.g.position.x > m.x1 && n.g.position.x < m.x2 && n.g.position.z > m.z1 && n.g.position.z < m.z2);
  for (const n of hidNPC) { n.g.visible = false; if (n.label) n.label.visible = false; }
  const placeT = (fl, x, z, yaw, yy) => {               // 老師放到某一層（樓梯上用路線算出來的高度）
    placeNPC(tch, fl, x, z, yaw);
    if (yy != null) { tch.g.position.y = yy; tch.label.position.y = yy + 2.45; }
  };

  const lines = ribbon(demo ? tTr : meTr);
  for (const l of lines) { l.visible = false; l.userData.f.group.add(l); }
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.5, 24), new THREE.MeshBasicMaterial({ color: '#ffd400', side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; mark.visible = false; scene.add(mark);
  const myslot = slotAt(nSlots - 1);
  mark.position.set(myslot[0], y1(myslot[0], myslot[1]) + 0.06, myslot[1]);

  const prevMode = from?.mode ?? mode, back = from?.back ?? { f: player.floor, x: player.x, z: player.z, yaw: player.yaw };
  const prevOrder = avatar.rotation.order; avatar.rotation.order = 'YXZ';   // 先轉方向再彎腰
  if (mode !== 'third') setMode('third');
  const [sx, sz] = W(mine.u, mine.v);
  placeAt(f, sx, sz, mine.face);
  stopRun();

  // 統計
  const stat = { react: 0, ducked: false, run: 0, push: 0, pass: 0, away: 0, sec: 0 };
  const warnT = {};
  const warn = (k, msg) => { const now = performance.now(); if (now - (warnT[k] || 0) < 3500) return false; warnT[k] = now; toast(msg); return true; };

  let phase = 'class', t = 0, shakeT = -1, evacT = 0, rumbleSrc = null, countN = 0;
  const go = (p) => { phase = p; t = 0; };
  // 教室裡的鏡頭：前面角落往後看，整間教室的人都看得到
  const [[cu0, cv0, ch0], [cu1, cv1, ch1]] = cfg.cam(fr), [cx0, cz0] = W(cu0, cv0), [cx1, cz1] = W(cu1, cv1);
  const roomCam = () => { camera.position.set(cx0, f.y + ch0, cz0); camera.lookAt(cx1, f.y + ch1, cz1); };
  const fieldCam = () => { camera.position.set(A[0] + 3.5, y1(...A) + 3.2, A[1] - 3.5); camera.lookAt(A[0], y1(...A) + 0.6, A[1] + 3); };

  const busy = {
    label: '', mash: true,                                // mash：空白鍵也算按 F
    press() {
      if ((phase === 'alarm' || phase === 'shake') && !stat.ducked && !demo) { stat.ducked = true; stat.react = Math.max(0, shakeT); }
    },
    tick() { },
    cam() { if (phase === 'gather' || phase === 'count') fieldCam(); else if (phase !== 'evac' || (demo && me.s < 0.3)) roomCam(); },   // 自動播放：排在最後面還沒走出座位時，先看教室裡大家排隊出去
  };
  act.busy = busy;

  const L = () => limbs();
  function hudText(html) { hud.innerHTML = html; hud.hidden = !html; }
  const classPose = (q, g, Lq) => (q.sit ? sitPose(g, Lq) : standPose(g, Lq));
  function kidsSeat() {
    for (const k of kids) {
      const [x, z] = W(k.seat.u, k.seat.v), Lk = k.g.userData.limbs;
      zero(Lk); const dy = classPose(k.seat, k.g, Lk);
      k.g.position.set(x, y(x, z) + dy, z); k.g.rotation.y = k.seat.face;
    }
  }
  kidsSeat();
  placeT(f, ...W(cfg.teacher.u, cfg.teacher.v), cfg.teacher.face);

  // 每張畫面
  const hook = (dt) => {
    if (!cur) return;
    t += dt;
    const Lm = L();
    if (phase === 'class') {
      busy.label = T(...cfg.lesson);
      if (Lm) { zero(Lm); player.jump = classPose(mine, avatar, Lm); }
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
        const kk = Math.max(0, Math.min(1, (shakeT - k.react) / 0.35)), Lk = k.g.userData.limbs, q = k.seat;
        const [x, z] = W(q.u + (q.duck.u - q.u) * kk, q.v + (q.duck.v - q.v) * kk);   // 移到躲的位置（電腦教室一：往後退一點，頭縮到桌面下）
        zero(Lk);
        if (kk <= 0) { k.g.position.set(x, y(x, z) + classPose(q, k.g, Lk), z); continue; }
        k.g.rotation.y = q.duck.face;
        k.g.position.set(x, y(x, z) + duckPose(k.g, Lk, kk), z);
      }
      if (Lm) {
        zero(Lm);
        if (me2) { [player.x, player.z] = W(mine.duck.u, mine.duck.v); avatar.rotation.y = mine.duck.face; player.jump = duckPose(avatar, Lm); }
        else { player.jump = classPose(mine, avatar, Lm); avatar.rotation.x = 0; }
      }
      {
        const Lt = tch.g.userData.limbs; zero(Lt);
        const [x, z] = W(cfg.tDuck.u, cfg.tDuck.v), kt = Math.max(0, Math.min(1, (shakeT - 0.3) / 0.35));
        if (shakeT > 0.3) { placeNPC(tch, f, x, z, yawOf(0, -1)); tch.g.position.y += teacherDuck(tch.g, Lt, kt); }   // 老師也跪下、抱頭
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
        k.g.position.set(x, y(x, z), z); k.g.rotation.y = cfg.stand;
      }
      if (Lm) { zero(Lm); avatar.rotation.x = 0; headPose(Lm); player.jump = 0; avatar.rotation.y = cfg.stand; }
      if (!demo) {                                                   // 自己演練：先從座位走到教室裡的走道，再交給你走
        const [ax, az] = W(...mine.out[0]);
        player.x = sx + (ax - sx) * k1; player.z = sz + (az - sz) * k1; player.gy = groundAt(f, player.x, player.z);
        player.yaw = turnTo(player.yaw, cfg.stand, Math.min(1, 0.05));
      }
      { zero(tch.g.userData.limbs); teacherDuck(tch.g, tch.g.userData.limbs, 0); placeT(f, ...W(cfg.teacher.u, cfg.teacher.v), cfg.teacher.face); }
      busy.label = T('🧍 起立、雙手護頭', '🧍 Stand up and cover your head');
      if (t > 1.2 && k1 >= 1) { go('evac'); busy.label = ''; toast(say('line')); for (const l of lines) l.visible = true; mark.visible = !demo; if (!demo) act.busy = null; }
    } else if (phase === 'evac') {
      evacT += dt;
      moveQueue(dt);
      if (demo) {
        // 自動播放：你是隊伍最後一個
        const prev = kids.at(-1);
        stepWalker(me, dt, !prev || toA(prev) <= 0 || toA(me) - WALK * dt > toA(prev) + GAP);
        const [x, z, dx, dz, yy, pf] = at(me.tr, me.s);
        if (pf !== player.floor) placeAt(pf, x, z);
        player.x = x; player.z = z; player.gy = yy - pf.y;
        if (Math.hypot(dx, dz) > 0.01 && !me.done) { avatar.rotation.y = yawOf(dx, dz); player.yaw = turnTo(player.yaw, avatar.rotation.y, Math.min(1, dt * 2.5)); }
        if (Lm) { walkLegs(Lm, me.ph); headPose(Lm); }
        if (me.done && !stat.sec) stat.sec = evacT;
        hudText(`🚶 ${T('自動播放：雙手護頭，跟著老師走到操場', 'Demo: covering heads, following the teacher to the field')}　⏱ ${sec1(evacT)}<br><small>${T('不語・不跑・不推・不回頭', 'No talking · No running · No pushing · Don’t turn back')}</small>`);
      } else {
        if (Lm) headPose(Lm);                                         // 走路時雙手一直護著頭（腳照常擺）
        checkMe(dt);
        hudText(`🚶 ${T('雙手護頭，跟著黃線和老師走到操場', 'Cover your head and follow the yellow line and your teacher to the field')}　⏱ ${sec1(evacT)}<br><small>${T('不語・不跑・不推・不回頭', 'No talking · No running · No pushing · Don’t turn back')}</small>`);
        if (!me.done && player.floor === F1 && Math.hypot(player.x - myslot[0], player.z - myslot[1]) < 1.1) {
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
      busy.label = T(`🧑‍🏫 點名… <b>${n}</b> / ${nSlots}`, `🐱 Counting… <b>${n}</b> / ${nSlots}`);
      tch.g.rotation.y = turnTo(tch.g.rotation.y, yawOf(0, 1), Math.min(1, dt * 6)); tch.g.userData.limbs.armR.rotation.set(1.6, 0, Math.sin(t * 6) * 0.3);   // 右手往前指著學生點名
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
    if (demo) document.getElementById('stairPanel').hidden = true;   // 自動播放走樓梯時，不要跳出「走上／走下」的按鈕擋住畫面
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
    {
      const [x, z, dx, dz, yy, pf] = at(teacher.tr, teacher.s);
      placeT(pf, x, z, teacher.done ? yawOf(0, 1) : yawOf(dx, dz), yy);
      if (!teacher.done) { const Lt = tch.g.userData.limbs; walkLegs(Lt, teacher.ph); Lt.armL.rotation.set(Math.sin(teacher.ph) * 0.5, 0, 0); Lt.armR.rotation.set(-Math.sin(teacher.ph) * 0.5, 0, 0); }
      else zero(tch.g.userData.limbs);
    }
    let prev = toA(teacher) <= 0 ? -1 : toA(teacher) + 0.4;
    for (const k of kids) {
      stepWalker(k, dt, prev < 0 || toA(k) - WALK * dt > prev + GAP);
      prev = toA(k) <= 0 ? -1 : toA(k);
      const [x, z, dx, dz, yy] = at(k.tr, k.s), Lk = k.g.userData.limbs;
      k.g.position.set(x, yy, z);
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
    const [ms, md] = nearest(me.tr, player.x, player.z, player.floor.y + player.gy);
    if (md > 4 && warn('away', T('⬅️ 回到隊伍，跟著黃線走', '⬅️ Go back to the line and follow the yellow path'))) stat.away++;
    const [ts] = nearest(me.tr, tch.g.position.x, tch.g.position.z, tch.g.position.y);
    if (!teacher.done && ms > ts + 1.2 && ms < me.tr.len - 3 && warn('pass', T('🧑‍🏫 跟在老師後面，不要超過老師', '🐱 Stay behind your teacher'))) stat.pass++;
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
    for (const l of lines) { l.parent?.remove(l); l.geometry.dispose(); l.material.dispose(); }
    scene.remove(mark); mark.geometry.dispose(); mark.material.dispose();
    hud.hidden = true; card.hidden = true; card.onclick = null;
    if (act.busy === busy) act.busy = null;
    if (gameState.duel === duel) gameState.duel = null;
    avatar.rotation.x = 0; avatar.rotation.order = prevOrder; player.jump = 0; resetPose();
    act.drill = false; window.__drill = null;
    for (const n of hidNPC) { n.g.visible = true; if (n.label) n.label.visible = true; }
    if (tch) { tch.g.parent?.remove(tch.g); tch.label?.parent?.remove(tch.label); }   // 臨時的帶隊老師拿掉
    if (goBack) placeAt(back.f, back.x, back.z, back.yaw);
    if (mode !== prevMode) setMode(prevMode);
  }
  const duel = { quit() { stop(true); toast(T('🚨 演練結束', '🚨 Drill ended')); } };
  gameState.duel = duel;
  cur = { stop };
  frameHooks.push(hook);
  toast(demo ? T(`▶️ 自動播放：${cfg.zh}的地震演練`, `▶️ Demo: earthquake drill in ${cfg.en}`)
    : T(`🧒 ${cfg.intro[0]}。警報響起時，按 <b>F</b>（手機點橘色按鈕）趴下、掩護、穩住！`, `🧒 ${cfg.intro[1]}. When the alarm sounds, press <b>F</b> (or tap the orange button) to drop, cover and hold on!`));
}
// 開始時把自動走路（點地面）停掉
function stopRun() { keys.ShiftLeft = keys.ShiftRight = false; joy.x = joy.y = 0; }

/** 給 app.js 的「結束」按鈕用 */
export const stopDrill = () => cur?.stop(true);

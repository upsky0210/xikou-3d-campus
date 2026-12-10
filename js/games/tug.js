/* 運動會拔河（使用者 12-05 點子，依 115 學年度體育表演會照片）
   北邊籃球場靠司令臺那半邊，地上放著一條麻繩。走到繩子東端按 F：你加入白隊（白色 T 恤），對面是紅隊（紅色 polo 制服）。
   哨音倒數 3、2、1、嗶！之後狂按 F／空白鍵（手機點橘色按鈕）用力拉：按越快力氣越大。
   繩子中間的紅布條被拉過自己這邊的白線就贏；紅隊會不定時「一、二、拉！」突然加力。最多 30 秒，時間到看紅布條在哪邊。
   贏了記錄「最快幾秒獲勝」（campus-tug-best）。人數：電腦每隊 9 人（白隊是 8 個小朋友＋你）；手機、平板或已經自動關陰影的電腦每隊 6 人。
   跟同學比拔河（match-tug.js）也用這裡的繩子、小朋友、聲音、姿勢、鏡頭（export 出去）。 */
import * as THREE from 'three';
import { T, scene, floors, player, avatar, toast, act, gameState, limbs, resetPose, mode, setMode, cam, renderer, AVATAR_SCALE } from '../app.js?v=397';
import { makeCrowd, TUG, makeRope } from '../crowd.js?v=397';

const KEY = 'campus-tug-best', GAP = 0.78;
export const LIMIT = 30;
export const crowd = makeCrowd(9);
export const rope = makeRope(TUG.half * 2 + 1); rope.visible = false; scene.add(rope);

/* ---- 聲音：哨子、倒數嗶聲、贏／輸的小音效 ---- */
let ac = null;
export const tone = (f, len, type = 'sine', vol = 0.12, t0 = 0, vib = 0) => {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const s = ac.currentTime + t0, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    if (vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = vib; lg.gain.value = f * 0.06; l.connect(lg).connect(o.frequency); l.start(s); l.stop(s + len); }
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.015); g.gain.setValueAtTime(vol, s + len - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, s + len);
    o.connect(g).connect(ac.destination); o.start(s); o.stop(s + len + 0.02);
  } catch { /* 沒有聲音就算了 */ }
};
export const whistle = (len) => tone(2900, len, 'sine', 0.1, 0, 36);
export const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.45 : 0.14, 'square', 0.06, i * 0.13));
export const aww = () => [392, 370, 349, 330].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, i * 0.2));

/* ---- 姿勢 ---- */
export function holdRope(L, lean, step, t) {                              // 雙手往前抓繩子、前腳踩出去
  L.armL.rotation.set(-1.3 + lean * 0.6, 0, 0.12); L.armR.rotation.set(-1.3 + lean * 0.6, 0, -0.12);
  L.legL.rotation.set(-0.55 + Math.sin(t) * step, 0, 0); L.legR.rotation.set(0.25 - Math.sin(t) * step, 0, 0);
}
export function pullPose(g, lean, step, t) { g.rotation.x = lean; holdRope(g.userData.limbs, lean, step, t); }   // 身體往後倒
export function cheerPose(g, t) {                                          // 贏了：雙手舉高跳起來
  const L = g.userData.limbs;
  g.rotation.x = 0; L.legL.rotation.set(0, 0, 0); L.legR.rotation.set(0, 0, 0); L.shinL?.rotation.set(0, 0, 0); L.shinR?.rotation.set(0, 0, 0);
  L.armR.rotation.set(0, 0, 2.6 + Math.sin(t * 9) * 0.2); L.armL.rotation.set(0, 0, -2.6 - Math.sin(t * 9) * 0.2);
  return Math.abs(Math.sin(t * 7)) * 0.3;
}
export function sitPose(g, k) {                                            // 輸了：一屁股坐在地上
  const L = g.userData.limbs;
  g.rotation.x = 0.25 * k;
  L.legL.rotation.set(1.45 * k, 0, 0); L.legR.rotation.set(1.2 * k, 0, 0);    // 腳往前伸（rotation.x 正的＝往前）
  L.shinL?.rotation.set(-0.25 * k, 0, 0); L.shinR?.rotation.set(-0.6 * k, 0, 0);   // 膝蓋微彎
  L.armL.rotation.set(-0.6 * k, 0, 0); L.armR.rotation.set(-0.6 * k, 0, 0);   // 手撐在身體後面的地上
  return -0.5 * AVATAR_SCALE * k;
}

/** 每隊幾個人：電腦 9 人；手機、平板、自動關陰影的電腦 6 人 */
export const teamSize = () => (!matchMedia('(pointer: coarse)').matches && renderer.shadowMap.enabled ? 9 : 6);
/** 一隊小朋友：side 1＝白隊（東邊、面向西）、-1＝紅隊（西邊、面向東）；first＝第一個小朋友離中間多遠（前面有真人就站 2.0）。一左一右交錯站在繩子兩側 */
export const makeTeam = (side, outfit, count, first) => Array.from({ length: count }, (_, i) => {
  const g = crowd.kid(Math.random() < 0.5 ? 'girl' : 'boy', outfit, AVATAR_SCALE * (0.9 + Math.random() * 0.12));
  const x0 = side * first + side * i * GAP, z0 = (i % 2 ? -0.27 : 0.27) * (side > 0 ? -1 : 1);
  g.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  return { g, x0, z0, side, ph: Math.random() * 6, k: 0.85 + Math.random() * 0.3 };
});
/** 拔河的場面：鏡頭第三人稱從南邊側面看（看得到兩隊），拉遠一點；健康操的 🎵 圈圈、實景小圖示先收起來；換上會動的繩子。回傳「還原」 */
export function stage(side = 1) {
  const f = floors[1], staticRope = scene.getObjectByName('tugRopeStatic');
  const saved = { mode, zoom: cam.zoom, labels: f.labels.visible };
  if (mode !== 'third') setMode('third');
  player.yaw = 0.2 * side; player.pitch = 0.1; cam.zoom = saved.zoom * 2.4;   // 從南邊側面看（像照片）
  f.labels.visible = false;
  avatar.rotation.order = 'YXZ'; avatar.rotation.y = side * Math.PI / 2;
  const mob = scene.getObjectByName('flashmobMarker'); if (mob) mob.visible = false;
  const panoIcons = f.group.children.filter((o) => o.isSprite && o.userData.pano); for (const o of panoIcons) o.userData.hide = true;   // 實景 📷 小圖示會擋住鏡頭（app.js 每格會重設 visible，所以用 hide 旗標）
  if (staticRope) staticRope.visible = false;
  rope.visible = true; crowd.group.visible = true;
  return () => {
    crowd.clear(); crowd.group.visible = false; rope.visible = false; if (staticRope) staticRope.visible = true; if (mob) mob.visible = true; for (const o of panoIcons) o.userData.hide = false;
    avatar.rotation.x = 0; resetPose(); player.jump = 0;
    player.yaw = side * Math.PI / 2; player.pitch = 0;               // 鏡頭轉到身後（面向繩子），不會貼著健康操的牌子
    cam.zoom = saved.zoom; if (saved.mode !== 'third' && mode === 'third') setMode(saved.mode);
    f.labels.visible = saved.labels;
  };
}
/** 兩隊用力拉：kW、kR＝白隊、紅隊這一秒按了幾下；s＝{ x 紅布條往東移了多少, w 速度 }（跟同學比賽時，邀請的人電腦算、對方照著畫） */
export function stepRope(s, kW, kR, dt) {
  const fW = 0.6 + Math.min(12, kW) * 0.28, fR = 0.6 + Math.min(12, kR) * 0.28;
  const want = Math.max(-0.9, Math.min(0.9, (fW - fR) * 0.4));
  s.w += (want - s.w) * Math.min(1, dt * 4); s.x += s.w * dt;
  return s;
}

function startTug() {
  const n = teamSize();
  // 兩隊：白隊（你）在東邊、面向西；紅隊在西邊、面向東
  const mine = makeTeam(1, 'pe', n - 1, 2.0), opp = makeTeam(-1, 'uniform', n, 1.2), all = [...mine, ...opp];   // 白隊少一個小朋友，加上你剛好一樣多（公平）
  const me = { x0: 1.2, z0: 0.27 };
  const restore = stage(1);

  let best = 0; try { best = +localStorage.getItem(KEY) || 0; } catch { /* 私密模式 */ }
  const aiBase = 1.8 + Math.random() * 0.5;                            // 紅隊每一局力氣不太一樣
  let state = 'ready', t = 0, p = 0, v = 0, pullT = 0, surge = 0, nextSurge = 3 + Math.random() * 2, presses = [], won = null, beeped = 0;
  const place = () => {
    rope.position.set(TUG.x + p, 0.82, TUG.z);
    rope.children[2].rotation.z = Math.sin(t * 6) * 0.25;                // 紅布條晃來晃去
    for (const k of all) k.g.position.set(TUG.x + k.x0 + p, k.g.position.y, TUG.z + k.z0);
    player.x = TUG.x + me.x0 + p; player.z = TUG.z + me.z0;
  };
  const finish = (msg) => {
    restore();
    act.busy = null; gameState.duel = null;
    if (msg) toast(msg);
  };
  const end = (win) => {
    state = 'end'; t = 0; won = win;
    const sec = Math.round(pullT * 10) / 10;
    if (win) {
      fanfare(); whistle(0.5);
      const isBest = !best || sec < best;
      if (isBest) { best = sec; try { localStorage.setItem(KEY, String(sec)); } catch { /* 私密模式 */ } }
      toast(T(`🏆 白隊贏了！花了 ${sec} 秒${isBest ? '（新紀錄！）' : `（最快 ${best} 秒）`}`, `🏆 White team wins! ${sec}s${isBest ? ' (new record!)' : ` (best ${best}s)`}`));
    } else { aww(); whistle(0.5); toast(T('💪 紅隊贏了！再拉一次？', '💪 Red team wins! Try again?')); }
  };
  const rate = () => { while (presses.length && presses[0] < pullT - 1) presses.shift(); return presses.length; };
  const bar = (r) => '🟩'.repeat(Math.min(10, r)) + '⬜'.repeat(Math.max(0, 10 - r));

  act.busy = {
    mash: true,
    label: '',
    press() { if (state === 'pull') presses.push(pullT); },
    tick(dt) {
      t += dt;
      const L = limbs();
      if (state === 'ready') {                                       // 準備：大家抓好繩子，3、2、1、嗶！
        const left = 3 - Math.floor(t);
        if (left !== beeped && left > 0) { beeped = left; tone(880, 0.12, 'square', 0.06); }
        this.label = left > 0 ? T(`💪 拔河準備…　<b>${left}</b>　哨音一響就狂按 <kbd>F</kbd>／空白鍵！`, `💪 Get ready… <b>${left}</b>　Mash <kbd>F</kbd> / Space at the whistle!`) : '';
        for (const k of all) pullPose(k.g, 0.12, 0, 0);
        if (L) { avatar.rotation.x = 0.12; holdRope(L, 0.12, 0, 0); }
        if (t >= 3) { state = 'pull'; t = 0; whistle(0.45); }
      } else if (state === 'pull') {
        pullT += dt;
        const r = rate();
        if ((nextSurge -= dt) <= 0) { surge = 1.1; nextSurge = 3.5 + Math.random() * 2.5; }
        surge = Math.max(0, surge - dt);
        const myF = 0.6 + Math.min(12, r) * 0.28;                          // 每秒按 7～8 下大約 6～8 秒拉贏
        const aiF = (aiBase + Math.sin(pullT * 1.7) * 0.25 + (surge > 0 ? 0.9 : 0) - (p < -0.8 ? 0.3 : 0)) * Math.min(1, 0.4 + pullT / 2);   // 紅隊快贏時會放鬆一點點；剛開始 2 秒慢慢出力（給你反應時間）
        const want = Math.max(-0.9, Math.min(0.9, (myF - aiF) * 0.4));
        v += (want - v) * Math.min(1, dt * 4); p += v * dt;
        const mE = Math.min(1, myF / 3), oE = Math.min(1, aiF / 3);
        for (const k of all) {
          const e = k.side > 0 ? mE : oE, back = k.side > 0 ? v > 0.05 : v < -0.05;   // 繩子往自己這邊跑：腳往後踩
          k.ph += dt * (back ? 10 : 3) * k.k;
          pullPose(k.g, 0.22 + e * 0.22 + Math.sin(k.ph * 0.7) * 0.03, back ? 0.35 : 0.08, k.ph);
          k.g.position.y = 0;
        }
        if (L) { avatar.rotation.x = 0.22 + mE * 0.22; holdRope(L, avatar.rotation.x, v > 0.05 ? 0.35 : 0.08, pullT * 10); }
        this.label = (surge > 0 ? T('🔴 紅隊：一、二、拉！　', '🔴 Red team: one, two, PULL!　') : '')
          + T(`💪 狂按 <kbd>F</kbd>／空白鍵！ ${bar(r)}`, `💪 Mash <kbd>F</kbd> / Space! ${bar(r)}`);
        if (p >= TUG.win) end(true);
        else if (p <= -TUG.win) end(false);
        else if (pullT >= LIMIT) end(p > 0);
      } else {                                                       // 結束：贏的跳起來歡呼，輸的坐在地上
        const k = Math.min(1, t / 0.35);
        for (const it of all) it.g.position.y = (it.side > 0) === won ? cheerPose(it.g, t + it.ph) : sitPose(it.g, k);
        if (L) {
          avatar.rotation.x = 0;
          if (won) { L.armR.rotation.set(0, 0, 2.6); L.armL.rotation.set(0, 0, -2.6); player.jump = Math.abs(Math.sin(t * 7)) * 0.3; }
          else { for (const q of ['armL', 'armR']) L[q].rotation.set(-0.4, 0, 0); }
        }
        this.label = won ? T('🏆 白隊贏了！', '🏆 White team wins!') : T('💪 紅隊贏了！', '💪 Red team wins!');
        if (t > 2.6) { player.jump = 0; finish(); }
      }
      place();
      crowd.sync(all);
    },
  };
  gameState.duel = { quit() { player.jump = 0; finish(T('🪢 拔河結束，下次再來！', '🪢 Tug of war stopped. Come back anytime!')); } };
  place(); crowd.sync(all);
  toast(T('🪢 運動會拔河！你在白隊。<br>哨音一響，狂按 <b>F／空白鍵</b>（手機點橘色按鈕）把紅布條拉過自己這邊的白線！', '🪢 Tug of war! You are on the white team.<br>At the whistle, mash <b>F / Space</b> (tap the orange button) to pull the ribbon past your white line!'));
}

// app.js 依互動種類（spot.kind）呼叫
export const play = { tug: () => startTug() };

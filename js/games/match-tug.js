/* ---------------- 跟同學比拔河（一對一，線上）：北邊籃球場那條繩子，邀請的人是白隊（東邊），被邀請的人是紅隊（西邊） ----------------
   兩個人各帶 8 個（手機 5 個）小朋友；哨音一響狂按 F／空白鍵，按越快力氣越大，把紅布條拉過自己這邊的白線就贏；最多 30 秒，時間到看紅布條在哪邊。
   同步：兩邊每 0.2 秒送「這一秒按了幾下」k；邀請的人（白隊）的電腦算繩子（tug.js 的 stepRope），送 { x 紅布條位置, e 結果 }，對方照著畫。
   邀請、場地、再比一局、斷線都在 match.js；這裡只管一局怎麼比。單人拔河在 tug.js（繩子、小朋友、聲音、姿勢、鏡頭跟這裡共用）。 */
import { T, floors, player, avatar, act, limbs, groundAt, placeAt, resetPose, toast } from '../app.js?v=400';
import { TUG } from '../crowd.js?v=400';
import { crowd, rope, stage, makeTeam, teamSize, stepRope, holdRope, pullPose, cheerPose, sitPose, tone, whistle, fanfare, aww, LIMIT } from './tug.js?v=400';

const SEND_A = 150, SEND_B = 200;        // 多久送一次（毫秒）：白隊（算繩子的）送快一點
const SLOW_SEC = 8;                      // 對方這麼久沒消息就結束
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bar = (r) => '🟩'.repeat(Math.min(10, r)) + '⬜'.repeat(Math.max(0, 10 - r));
const team = (side) => (side > 0 ? T('白隊', 'the white team') : T('紅隊', 'the red team'));
// 結果代號：1 白隊贏、2 紅隊贏、3 平手（時間到、紅布條在正中間）
const result = (x, t) => (x >= TUG.win ? 1 : x <= -TUG.win ? 2 : t >= LIMIT ? (Math.abs(x) < 0.1 ? 3 : x > 0 ? 1 : 2) : 0);

/** 場地：只有北邊籃球場這一條（不在南邊另外放繩子） */
export const venues = () => ['tug_north'];
/** 場地在哪裡（觀戰用；y＝看板的高度） */
export const where = () => ({ f: floors[1], x: TUG.x, z: TUG.z, y: 2.6 });
/** 選手開始時站哪裡（本機測試觀戰用） */
export const seat = (v, role) => (role === 'a' ? { x: TUG.x + 1.2, z: TUG.z + 0.27, yaw: Math.PI / 2 } : { x: TUG.x - 1.2, z: TUG.z - 0.27, yaw: -Math.PI / 2 });
/** 觀戰看板：白隊誰、紅隊誰、紅布條偏哪邊 */
export function board(m, nameOf) {
  const pa = m.p?.[m.a] || {}, x = +pa.x || 0, e = pa.e;
  const arrow = e === 1 ? '🏆➡️' : e === 2 ? '⬅️🏆' : x > 0.3 ? '➡️' : x < -0.3 ? '⬅️' : '↔️';
  return `🪢 ${T('紅隊', 'Red')} ${nameOf(m.b)} ${arrow} ${nameOf(m.a)} ${T('白隊', 'White')}`;
}

/* ctx（match.js 給）：m 比賽資料、role、name、send、done、quit、pin、body、now */
export function start(ctx) {
  const f = floors[1], side = ctx.role === 'a' ? 1 : -1, name = esc(ctx.name), n = teamSize();
  // 自己這隊在自己後面、對方那隊在對方後面；真人站最前面（離中間 1.2 公尺），兩個人斜對角
  const kids = [...makeTeam(side, side > 0 ? 'pe' : 'uniform', n - 1, 2.0), ...makeTeam(-side, side > 0 ? 'uniform' : 'pe', n - 1, 2.0)];
  const me = { x0: side * 1.2, z0: side * 0.27 }, op = { x0: -side * 1.2, z0: -side * 0.27 };
  const h = groundAt(f, TUG.x, TUG.z);
  const pin = { x: TUG.x + op.x0, z: TUG.z + op.z0, yaw: -side * Math.PI / 2, h, pitch: 0 };
  let restore = null, state = 'ready', t = 0, pullT = 0, beeped = 0, sendT = 0, q = 0;
  let s = { x: 0, w: 0 }, presses = [], won = 0, opp = { k: 0, x: 0, e: 0, at: 0 };

  const rate = () => { while (presses.length && presses[0] < pullT - 1) presses.shift(); return presses.length; };
  const L2 = () => ctx.body()?.userData.limbs || null;
  function place() {
    const p = s.x;
    rope.position.set(TUG.x + p, 0.82, TUG.z);
    rope.children[2].rotation.z = Math.sin(t * 6) * 0.25;               // 紅布條晃來晃去
    for (const k of kids) k.g.position.set(TUG.x + k.x0 + p, k.g.position.y, TUG.z + k.z0);
    player.x = TUG.x + me.x0 + p; player.z = TUG.z + me.z0;
    pin.x = TUG.x + op.x0 + p;
  }
  // 自己、對方的方塊人：準備／用力拉的姿勢
  function poseBoth(myLean, mySteps, opLean, opSteps, ph) {
    const L = limbs();
    if (L) { avatar.rotation.x = myLean; holdRope(L, myLean, mySteps, ph); }
    const O = L2(); pin.pitch = opLean;
    if (O) holdRope(O, opLean, opSteps, ph + 1.3);
  }
  function end(e) {
    if (state === 'end') return;
    state = 'end'; t = 0; won = e;
    const win = (e === 1 && side > 0) || (e === 2 && side < 0);
    whistle(0.5); if (e === 3) tone(660, 0.3, 'triangle', 0.08); else if (win) fanfare(); else aww();
  }
  function finishRound() {
    const sec = Math.round(pullT * 10) / 10, win = (won === 1 && side > 0) || (won === 2 && side < 0), tie = won === 3;
    const byTime = Math.abs(s.x) < TUG.win;
    const note = tie ? T(`⏱️ 30 秒到了，紅布條還在正中間！`, '⏱️ Time is up and the ribbon is right in the middle!')
      : byTime ? T(`⏱️ 30 秒到了，紅布條比較靠近${win ? '你' : name}這邊（${team(win ? side : -side)}）`, `⏱️ Time is up. The ribbon is closer to ${win ? 'you' : name} (${team(win ? side : -side)})`)
      : T(`💪 ${win ? '你' : name}（${team(win ? side : -side)}）把紅布條拉過白線！花了 ${sec} 秒`, `💪 ${win ? 'You' : name} (${team(win ? side : -side)}) pulled the ribbon over the line in ${sec}s!`);
    player.jump = 0;
    ctx.done({ me: win ? 1 : 0, them: !win && !tie ? 1 : 0, note });
  }

  return {
    intro: () => T(`🪢 拔河比賽！你在${team(side)}，${name}在${team(-side)}。<br>哨音一響狂按 <b>F／空白鍵</b>（手機點橘色按鈕），把紅布條拉過自己這邊的白線！`,
      `🪢 Tug of war! You are on ${team(side)}, ${name} is on ${team(-side)}.<br>At the whistle, mash <b>F / Space</b> (tap the orange button) to pull the ribbon past your line!`),
    // 倒數前：站好、抓好繩子（第一次會換上拔河的鏡頭和繩子）
    prepare() {
      restore ||= stage(side);
      state = 'ready'; t = 0; pullT = 0; beeped = 0; sendT = 0; s = { x: 0, w: 0 }; presses = []; won = 0; opp = { k: 0, x: 0, e: 0, at: 0 };
      placeAt(f, TUG.x + me.x0, TUG.z + me.z0, side * Math.PI / 2);
      player.yaw = 0.2 * side; player.pitch = 0.1; avatar.rotation.order = 'YXZ'; avatar.rotation.y = side * Math.PI / 2;
      ctx.pin(pin);
      for (const k of kids) { k.g.position.y = 0; pullPose(k.g, 0.12, 0, 0); }
      poseBoth(0.12, 0, 0.12, 0, 0); place(); crowd.sync(kids);
      return T(`你在${team(side)}・哨音響了狂按 <kbd>F</kbd>`, `You are on ${team(side)} · Mash <kbd>F</kbd> at the whistle`);
    },
    // 倒數：3、2、1 嗶嗶聲
    wait(dt, left) {
      const k = Math.ceil(left);
      if (k !== beeped && k >= 1 && k <= 3) { beeped = k; tone(880, 0.12, 'square', 0.06); }
      t += dt; place(); crowd.sync(kids);
    },
    begin() {
      state = 'pull'; t = 0; whistle(0.45);
      opp.at = performance.now();
      act.busy = {
        mash: true, label: '',
        press() { if (state === 'pull') presses.push(pullT); },
        tick(dt) { tick(dt); },
      };
    },
    // 對方的狀態：k 按幾下；白隊的電腦另外送 x 紅布條位置、e 結果
    data(p) {
      opp.at = performance.now();
      opp.k = Math.max(0, Math.min(20, +p.k || 0));
      if (side < 0) {
        if (Number.isFinite(+p.x)) opp.x = Math.max(-3, Math.min(3, +p.x));
        if ([1, 2, 3].includes(p.e)) opp.e = p.e;
        if (Number.isFinite(+p.t)) opp.t = +p.t;                          // 白隊電腦算的秒數（比完用這個，兩邊才一樣）
      }
    },
    stop() {
      state = 'off';
      if (act.busy?.mash) act.busy = null;
      for (const k of kids) { k.g.position.y = 0; }
      restore?.(); restore = null;
      avatar.rotation.x = 0; resetPose();
      const O = L2(); if (O) for (const k of ['armL', 'armR', 'legL', 'legR']) O[k].rotation.set(0, 0, 0);
    },
  };

  function tick(dt) {
    t += dt;
    if (state === 'pull') {
      pullT += dt;
      const r = rate(), now = performance.now();
      const k2 = now - opp.at < 1500 ? opp.k : 0;                       // 對方很久沒消息：當作沒在拉
      if (side > 0) {                                                    // 白隊（邀請的人）算繩子
        stepRope(s, r, k2, dt);
        const e = result(s.x, pullT);
        if ((sendT -= dt * 1000) <= 0 || e) { sendT = SEND_A; ctx.send({ k: r, x: Math.round(s.x * 100) / 100, w: Math.round(s.w * 100) / 100, t: Math.round(pullT * 10) / 10, e, q: (q = (q + 1) % 1000) }); }
        if (e) end(e);
      } else {                                                           // 紅隊：照白隊送來的位置畫（滑順地跟過去）
        const was = s.x;
        s.x += (opp.x - s.x) * Math.min(1, dt * 8); s.w = (s.x - was) / Math.max(dt, 1e-3);
        if ((sendT -= dt * 1000) <= 0) { sendT = SEND_B; ctx.send({ k: r, q: (q = (q + 1) % 1000) }); }
        if (opp.e) { s.x = opp.x; if (opp.t) pullT = opp.t; end(opp.e); }
      }
      if (now - opp.at > SLOW_SEC * 1000) { ctx.quit('slow'); return; }
      // 姿勢：用力的程度跟著按的速度；繩子往自己這邊跑，腳往後踩
      const mE = Math.min(1, (0.6 + Math.min(12, r) * 0.28) / 3), oE = Math.min(1, (0.6 + Math.min(12, k2) * 0.28) / 3);
      const v = s.w * side;                                              // 往我這邊跑是正的
      for (const k of kids) {
        const mine = k.side === side, e = mine ? mE : oE, back = mine ? v > 0.05 : v < -0.05;
        k.ph += dt * (back ? 10 : 3) * k.k;
        pullPose(k.g, 0.22 + e * 0.22 + Math.sin(k.ph * 0.7) * 0.03, back ? 0.35 : 0.08, k.ph);
        k.g.position.y = 0;
      }
      poseBoth(0.22 + mE * 0.22, v > 0.05 ? 0.35 : 0.08, 0.22 + oE * 0.22, v < -0.05 ? 0.35 : 0.08, pullT * 10);
      act.busy && (act.busy.label = T(`💪 狂按 <kbd>F</kbd>／空白鍵！ ${bar(r)}`, `💪 Mash <kbd>F</kbd> / Space! ${bar(r)}`) + `　⏱️ ${Math.max(0, Math.ceil(LIMIT - pullT))}`);
    } else if (state === 'end') {                                       // 贏的跳起來歡呼，輸的坐在地上（平手大家都站著）
      const k = Math.min(1, t / 0.35), whiteWon = won === 1;
      for (const it of kids) it.g.position.y = won === 3 ? 0 : (it.side > 0) === whiteWon ? cheerPose(it.g, t + it.ph) : sitPose(it.g, k);
      const L = limbs(), O = L2(), iWon = won !== 3 && (side > 0) === whiteWon;
      if (L) {
        avatar.rotation.x = 0;
        if (won === 3) resetPose();
        else if (iWon) { L.armR.rotation.set(0, 0, 2.6); L.armL.rotation.set(0, 0, -2.6); player.jump = Math.abs(Math.sin(t * 7)) * 0.3; }
        else { for (const a of ['armL', 'armR']) L[a].rotation.set(-0.4, 0, 0); }
      }
      pin.pitch = 0; pin.h = h;
      if (O && won !== 3) {
        const g = ctx.body();
        if (iWon) { pin.h = h + sitPose(g, k); pin.pitch = g.rotation.x; }
        else { pin.h = h + cheerPose(g, t + 0.7); }
      }
      if (act.busy) act.busy.label = won === 3 ? T('⏱️ 平手！', '⏱️ A tie!') : iWon ? T('🏆 你們贏了！', '🏆 Your team wins!') : T(`💪 ${name}那隊贏了！`, `💪 ${name}'s team wins!`);
      if (t > 2.6) { state = 'shown'; finishRound(); return; }
    }
    place(); crowd.sync(kids);
  }
}

/** 假同學（本機測試，match-bot.js 用）：每秒按 5～8 下；他是白隊就也幫忙算繩子 */
export function botMove(round, role, myP, botP, I) {
  if (I.now < I.go) return { after: I.go - I.now + 30, p: null };
  const k = 5 + Math.floor(Math.random() * 4), q = ((botP.q || 0) + 1) % 1000;
  if (role === 'b') return myP.e ? null : { after: SEND_B, p: { k, q } };
  if (botP.e) return null;
  const dt = SEND_A / 1000, t = Math.round(((+botP.t || 0) + dt) * 100) / 100;
  const s = stepRope({ x: +botP.x || 0, w: +botP.w || 0 }, k, +myP.k || 0, dt);
  return { after: SEND_A, p: { k, x: Math.round(s.x * 100) / 100, w: Math.round(s.w * 100) / 100, t, e: result(s.x, t), q } };
}

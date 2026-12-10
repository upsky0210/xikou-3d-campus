/* ---------------- 跟同學比游泳（一對一，線上）：兩個人在相鄰水道，用「節奏划水」挑戰的拍子比 25 公尺，先到的贏 ----------------
   邀請的人在雙數水道（第 1、3、5 道），被邀請的人在隔壁；倒數完一起跳水，跟著拍子按 ← → 空白鍵：按準往前 1 公尺，沒按準只前進一點點。
   同步：每個人送自己的 { d 游到幾公尺, s 到終點用了幾秒（還沒到是 0）, a 準確率 }；對方在隔壁水道照著游。
   邀請、場地、再比一局、斷線都在 match.js；游泳的畫面、拍子在 music.js（swimRace）。 */
import { T, floors, groundAt, mode, setMode } from '../app.js?v=395';
import { swimRace, swimLanes } from './music.js?v=395';

const SLOW_SEC = 15;                     // 對方還沒到終點、這麼久沒消息就結束
const SHOW_SEC = 1.6;                    // 兩個人都到了，等一下再出結果（看一下誰先摸到牆）
const DIVE = 0.9, READY = 1.0;           // 跟 music.js 一樣：跳水幾秒、預備幾秒後吹哨
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sec1 = (s) => T(`${s.toFixed(1)} 秒`, `${s.toFixed(1)} s`);

/** 場地：兩條相鄰水道一組，中間那組先 */
export const venues = () => ['swim_l23', 'swim_l01', 'swim_l45'];
const lanesOf = (v) => { const m = /^swim_l(\d)(\d)$/.exec(v || ''); return m ? [+m[1], +m[2]] : null; };
/** 場地在哪裡（觀戰用；y＝看板的高度） */
export function where(v) {
  const ln = lanesOf(v), f = floors[1]; if (!ln) return null;
  const W = swimLanes(f);
  return { f, x: W.P.x, z: (W.laneZ(ln[0]) + W.laneZ(ln[1])) / 2, y: W.waterY + 2.2 };
}
/** 選手開始時站哪裡（本機測試觀戰用）：水道前的池畔 */
export function seat(v, role) {
  const ln = lanesOf(v); if (!ln) return null;
  const W = swimLanes(floors[1]);
  return { x: W.x0 - 0.9, z: W.laneZ(role === 'a' ? ln[0] : ln[1]), yaw: -Math.PI / 2 };
}
/** 觀戰看板：兩個人各游到幾公尺 */
export function board(m, nameOf) {
  const one = (u) => { const p = m.p?.[u] || {}; return +p.s > 0 ? `🏁 ${(+p.s).toFixed(1)}` : `${Math.floor(+p.d || 0)}m`; };
  return `🏊 ${nameOf(m.a)} ${one(m.a)}｜${nameOf(m.b)} ${one(m.b)}`;
}

/* ctx（match.js 給）：m 比賽資料、role、name、send、done、quit、pin、body、now */
export function start(ctx) {
  const ln = lanesOf(ctx.m.v); if (!ln) return null;
  const f = floors[1], W = swimLanes(f), name = esc(ctx.name);
  const lane = ctx.role === 'a' ? ln[0] : ln[1], oppLane = ctx.role === 'a' ? ln[1] : ln[0];
  const oz = W.laneZ(oppLane), deckX = W.x0 - 0.9, YAW = -Math.PI / 2, wet = W.waterY - f.y;
  const dry = groundAt(f, deckX, oz);
  const pin = { x: deckX, z: oz, yaw: YAW, h: dry, pitch: 0, fit: 'swim' };
  const prevMode = mode;
  let sw = null, phase = 'wait', t = 0, mySec = 0, oppD = 0, shownD = 0, oppS = 0, oppAt = 0, showT = 0, ph = 0;

  const line = () => sw?.line(oppS ? T(`🏊 ${name}到終點了！${sec1(oppS)}`, `🏊 ${name} finished! ${sec1(oppS)}`)
    : T(`🏊 ${name}：${Math.floor(oppD)} / ${W.LEN} m`, `🏊 ${name}: ${Math.floor(oppD)} / ${W.LEN} m`));
  // 對方的方塊人：池畔站著 → 跳水 → 趴在水面游（手划圈、腳踢水）
  function drawOpp(dt) {
    const O = ctx.body()?.userData.limbs;
    if (phase === 'wait') { Object.assign(pin, { x: deckX, h: dry, pitch: 0 }); return; }
    t += dt;
    if (t < DIVE) {
      const k = t / DIVE;
      Object.assign(pin, { x: deckX + (W.x0 - deckX) * k, h: dry + (wet - dry) * k + Math.sin(k * Math.PI) * 0.5, pitch: -Math.PI / 2 * k });
      if (O) { O.armL.rotation.set(Math.PI * k, 0, 0); O.armR.rotation.set(Math.PI * k, 0, 0); }
      return;
    }
    shownD += (oppD - shownD) * Math.min(1, dt * 3);
    Object.assign(pin, { x: W.x0 + (W.x1 - W.x0) * Math.min(1, shownD / W.LEN), h: wet + Math.sin(t * 3) * 0.02, pitch: -Math.PI / 2 });
    const going = t > DIVE + READY && !oppS;
    if (going) ph += dt * 5.6;
    if (O) {
      O.armL.rotation.set(going ? Math.PI - (ph % (Math.PI * 2)) : Math.PI, 0, 0);
      O.armR.rotation.set(going ? Math.PI - ((ph + Math.PI) % (Math.PI * 2)) : Math.PI, 0, 0);
      O.legL.rotation.x = going ? Math.sin(t * 16) * 0.3 : 0; O.legR.rotation.x = -O.legL.rotation.x;
    }
  }
  function check() {
    if (!mySec || !oppS || showT) return;
    showT = setTimeout(() => {
      if (phase === 'off') return;
      const win = mySec < oppS, lose = mySec > oppS;
      ctx.done({ me: win ? 1 : 0, them: lose ? 1 : 0, note: T(`🏁 你 ${sec1(mySec)}・${name} ${sec1(oppS)}`, `🏁 You ${sec1(mySec)} · ${name} ${sec1(oppS)}`) });
    }, SHOW_SEC * 1000);
  }
  // 自己游泳的每一格（倒數時 match.js 呼叫 wait；開始以後 swimRace 自己的 act.busy 呼叫）：順便畫對方、看對方是不是不見了
  function frame(dt) {
    drawOpp(dt);
    if (phase === 'race' && !oppS && performance.now() - oppAt > SLOW_SEC * 1000) ctx.quit('slow');
  }

  return {
    intro: () => T(`🏊 游泳比賽！你跟${name}在相鄰水道比 ${W.LEN} 公尺。<br>倒數完跳水，提示滑到圈圈時按 <b>← → 空白鍵</b>，按得準游得快！`,
      `🏊 Swim race! You and ${name} race ${W.LEN} m in side-by-side lanes.<br>Dive after the countdown. Press <b>← → Space</b> when the icon reaches the circle!`),
    // 倒數前：站到自己水道前的池畔、換上泳裝（再比一局：重新開始一次）
    prepare() {
      sw?.stop(); clearTimeout(showT);
      phase = 'wait'; t = 0; mySec = 0; oppD = 0; shownD = 0; oppS = 0; showT = 0; ph = 0;
      sw = swimRace({
        f, lane, oppLane, opp: name,
        onStroke: (d) => ctx.send({ d: Math.round(d * 10) / 10, s: 0 }),
        onArrive: (sec, acc) => { mySec = Math.round(sec * 100) / 100; ctx.send({ d: W.LEN, s: mySec, a: acc }); if (!oppS) sw.line(T(`⏳ 等${name}游到終點…`, `⏳ Waiting for ${name}…`)); check(); },
        quit: () => ctx.quit('quit'),
        onTick: frame,
      });
      sw.tick(0);                                                      // 換上泳裝
      ctx.pin(pin); line();
      return T(`第 ${lane + 1} 水道・倒數完跳水`, `Lane ${lane + 1} · Dive after the countdown`);
    },
    wait(dt) { sw?.tick(dt); drawOpp(dt); },
    cam: () => sw?.cam(),
    begin() {
      phase = 'race'; t = 0; oppAt = performance.now();
      sw.begin();
    },
    data(p) {
      oppAt = performance.now();
      const d = +p.d, s = +p.s;
      if (Number.isFinite(d)) oppD = Math.max(oppD, Math.min(W.LEN, d));
      if (Number.isFinite(s) && s > 0 && !oppS) { oppS = Math.min(999, s); oppD = W.LEN; check(); }
      line(); sw?.opp(oppD);
    },
    stop() {
      phase = 'off'; clearTimeout(showT);
      sw?.stop(); sw = null;
      if (prevMode === 'first' && mode !== 'first') setMode('first');
    },
  };
}
/** 假同學（本機測試，match-bot.js 用）：跟著拍子游，大約八成五按得準 */
export function botMove(round, role, myP, botP, I) {
  const start = I.go + (DIVE + READY) * 1000;
  if (I.now < start + 1400) return { after: start + 1400 - I.now, p: null };
  if (+botP.s > 0) return null;
  const d = Math.min(25, (+botP.d || 0) + (Math.random() < 0.85 ? 1 : 0.35));
  const p = { d: Math.round(d * 10) / 10, s: 0 };
  if (d >= 25) { p.s = Math.round((I.now - start) / 10) / 100; p.a = 80 + Math.floor(Math.random() * 15); }
  return { after: 880 + Math.random() * 160, p };
}

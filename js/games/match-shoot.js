/* ---------------- 跟同學比投籃（一對一，線上）：兩個人站罰球線左右，輪流各投 5 球；平手加賽（最多 3 輪），還平手就算平手 ----------------
   邀請、場地、再比一局、斷線都在 match.js；這裡只管一局怎麼比。
   同步：每個人只送自己的 { h: 投進沒（'1' 進、'0' 沒進，一球一個字）, e: 最後一球差多少 }；對方電腦照著重播那一球。
   單數局邀請的人（a）先投，雙數局被邀請的人（b）先投。 */
import * as THREE from 'three';
import { SPOTS } from '../blocks.js?v=386';
import { T, isWalkable, groundAt, act, powerBox, ball, resetPose, spotFloor, startShot, shoot, toast, placeAt, scene, AVATAR_SCALE } from '../app.js?v=386';

const N = 5, EXTRA = 3;                                  // 一人 5 球；平手加賽最多 3 輪（一人一球）
const TURN_SEC = 45, WARN_SEC = 30, WAIT_SEC = 60;       // 輪到自己多久不投就結束（30 秒先提醒）；等對方多久沒動靜就結束
const MAX = N + EXTRA;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hits = (s) => [...s].filter((c) => c === '1').length;

/* ---- 場地：操場 4 個籃框＋活動中心 2 個大籃框（牆上的練習籃框太矮，不用） ---- */
const hoops = () => SPOTS.filter((s) => s.kind === 'hoop' && s.y >= 3);
const vid = (s) => `shoot_${Math.round(s.x)}_${Math.round(s.z)}`;
/** 場地代號，照優先順序（同一層、離 at 近的先） */
export function venues(at) {
  return hoops().map((s) => ({ id: vid(s), d: Math.hypot(s.x - at.x, s.z - at.z) + (spotFloor(s) === at.f ? 0 : 1000) }))
    .sort((a, b) => a.d - b.d).map((o) => o.id);
}
/** 兩個人站哪裡：罰球線（籃框前 4.2 公尺）左右各 0.8 公尺，a 一邊、b 一邊，離籃框一樣遠 */
export function spots(v) {
  const sp = hoops().find((s) => vid(s) === v); if (!sp) return null;
  const f = spotFloor(sp), rx = -sp.fz, rz = sp.fx;
  const at = (k) => ({ x: sp.x + sp.fx * 4.2 + rx * k, z: sp.z + sp.fz * 4.2 + rz * k });
  let off = 0.8;
  if (![at(off), at(-off)].every((p) => isWalkable(f, p.x, p.z, 0.3))) off = 0.45;
  const mk = (p) => ({ ...p, yaw: Math.atan2(-(sp.x - p.x), -(sp.z - p.z)), h: groundAt(f, p.x, p.z) });
  return { sp, f, a: mk(at(off)), b: mk(at(-off)) };
}

/** 場地在哪裡（觀戰用；y＝看板的高度：籃框上面） */
export function where(v) { const sp = hoops().find((s) => vid(s) === v); return sp && { f: spotFloor(sp), x: sp.x + sp.fx * 2, z: sp.z + sp.fz * 2, y: sp.y + 0.9 }; }
/** 選手開始時站哪裡（本機測試觀戰用） */
export function seat(v, role) { const S = spots(v); return S && { x: S[role].x, z: S[role].z, yaw: S[role].yaw }; }
/** 觀戰看板：各投進幾球 */
export function board(m, nameOf) {
  const h = (u) => { const x = m.p?.[u]?.h; return typeof x === 'string' && /^[01]{0,8}$/.test(x) ? hits(x) : 0; };
  return `🏀 ${nameOf(m.a)} ${h(m.a)}：${h(m.b)} ${nameOf(m.b)}`;
}
/** 觀戰：誰多投了一球，就畫一顆球從他手上飛到籃框（進了往下掉、沒進彈出去） */
export function watch(m0) {
  const S = spots(m0.v); if (!S) return null;
  const sp = S.sp, rim = new THREE.Vector3(sp.x, sp.y, sp.z);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.12 * 1.6, 12, 8), new THREE.MeshLambertMaterial({ color: '#e8772e' }));
  b.visible = false; scene.add(b);
  const seen = { a: -1, b: -1 }, queue = [];
  let m = m0, cur = null;
  const data = (x) => {
    m = x;
    for (const r of ['a', 'b']) {
      const h = m.p?.[m[r]]?.h; if (typeof h !== 'string' || !/^[01]{0,8}$/.test(h)) continue;
      if (seen[r] < 0) { seen[r] = h.length; continue; }                // 剛走過來：之前投的不重播
      if (h.length < seen[r]) seen[r] = 0;                               // 新的一局
      while (seen[r] < h.length) queue.push({ r, made: h[seen[r]++] === '1' });
    }
  };
  data(m0);
  return {
    data,
    tick(dt) {
      if (!cur) { if (!queue.length) { b.visible = false; return; } cur = { ...queue.shift(), t: 0 }; }
      cur.t += dt;
      const P = S[cur.r], from = new THREE.Vector3(P.x, S.f.y + P.h + 2.0 * AVATAR_SCALE, P.z), T1 = 0.9;
      b.visible = true;
      if (cur.t < T1) {                                                  // 飛到籃框（拋物線）
        const k = cur.t / T1; b.position.lerpVectors(from, rim, k); b.position.y += Math.sin(k * Math.PI) * 1.3;
      } else if (cur.made) {                                             // 進了：穿過籃網往下掉
        const k = Math.min(1, (cur.t - T1) / 0.5); b.position.set(rim.x, rim.y - k * (rim.y - S.f.y - groundAt(S.f, rim.x, rim.z) - 0.15), rim.z);
      } else {                                                           // 沒進：碰到籃框彈出去
        const k = Math.min(1, (cur.t - T1) / 0.6); b.position.set(rim.x + sp.fx * k * 1.2, rim.y + Math.sin(k * Math.PI) * 0.5 - k * k * 1.6, rim.z + sp.fz * k * 1.2);
      }
      if (cur.t > T1 + 0.8) cur = null;
    },
    stop() { b.removeFromParent(); b.geometry.dispose(); b.material.dispose(); },
  };
}

/** 這一局比完了沒：first＝先投的人的結果、second＝後投的 */
export function isOver(first, second) {
  const n = first.length + second.length;
  if (n < N * 2 || n % 2) return false;
  return hits(first) !== hits(second) || n >= MAX * 2;
}
const firstRole = (round) => (round % 2 ? 'a' : 'b');

const DUMMY = { armL: new THREE.Object3D(), armR: new THREE.Object3D() };   // 對方的方塊人還沒畫出來時，動這個（不要動到自己的手）

/* ctx（match.js 給）：m 比賽資料、role 'a'｜'b'、name 對方名字、send(狀態)、done({ me, them })、quit(原因)、pin(位置)、body() 對方的方塊人 */
export function start(ctx) {
  const S = spots(ctx.m.v); if (!S) return null;
  const mine = S[ctx.role], theirs = S[ctx.role === 'a' ? 'b' : 'a'], name = esc(ctx.name);
  let round = 0, my = '', his = '', hisE = 0, shown = 0, stopped = false, warned = false;
  const score = () => `${T('你', 'You')} <b>${hits(my)}</b>：<b>${hits(his.slice(0, shown))}</b> ${name}`;
  const limbs = () => ctx.body()?.userData.limbs || DUMMY;
  const relaxThem = () => { const L = limbs(); for (const k of ['armL', 'armR']) L[k].rotation.set(0, 0, 0); };
  const gap = (sec, label, next) => { let t = 0; act.busy = { label, tick(dt) { if ((t += dt) > sec) next(); } }; };
  const meFirst = () => firstRole(round) === ctx.role;
  const over = () => { const seen = his.slice(0, shown); return isOver(meFirst() ? my : seen, meFirst() ? seen : my); };
  const after = (zh, en) => (over() ? T(`🏁 比賽結束　${score()}`, `🏁 Game over　${score()}`) : T(`${zh}　${score()}`, `${en}　${score()}`));   // 投完一球，下一步的提示
  const place = () => { placeAt(S.f, mine.x, mine.z, mine.yaw); ctx.pin(theirs); };

  function next() {
    if (stopped) return;
    if (over()) { act.busy = null; ctx.done({ me: hits(my), them: hits(his.slice(0, shown)) }); return; }
    const n = my.length + shown;
    ((n % 2 === 0) === meFirst() ? myShot : waitHis)();
  }
  function shotLabel() {
    const k = my.length + 1;
    return k <= N ? T(`🏀 第 ${k} / ${N} 球，出手！ <kbd>F</kbd>　${score()}`, `🏀 Shot ${k} / ${N}, shoot! <kbd>F</kbd>　${score()}`)
      : T(`🏀 加賽第 ${k - N} 球，出手！ <kbd>F</kbd>　${score()}`, `🏀 Tie-breaker ${k - N}, shoot! <kbd>F</kbd>　${score()}`);
  }
  function myShot() {
    place(); warned = false;
    startShot(S.sp, {
      quiet: true, label: shotLabel(),
      onDone: (made, err) => {
        if (stopped) return;
        my += made ? '1' : '0';
        ctx.send({ h: my, e: Math.round(Math.max(-1, Math.min(1, err || 0)) * 100) / 100 });
        toast(made ? T(`🏀 你投進了！（${hits(my)}：${hits(his.slice(0, shown))}）`, `🏀 You scored! (${hits(my)}:${hits(his.slice(0, shown))})`) : T(`😣 你沒進（${hits(my)}：${hits(his.slice(0, shown))}）`, `😣 You missed (${hits(my)}:${hits(his.slice(0, shown))})`));
        gap(1.0, after(`🏀 換${name}投`, `🏀 ${name}'s turn`), next);
      },
    });
    // 太久沒出手：30 秒提醒，45 秒結束比賽
    const b = act.busy, tick0 = b.tick; let t = 0;
    b.tick = (dt) => {
      tick0.call(b, dt); t += dt;
      if (t > WARN_SEC && !warned) { warned = true; toast(T('⏰ 快出手！太久沒投，比賽會結束', '⏰ Shoot soon, or the game will end')); }
      if (t > TURN_SEC && act.busy === b) ctx.quit('afk');
    };
  }
  function waitHis() {
    let t = 0;
    act.busy = {
      label: T(`🏀 ${name}瞄準中…　${score()}`, `🏀 ${name} is aiming…　${score()}`),
      tick(dt) {
        t += dt;
        const L = limbs(); L.armL.rotation.x = L.armR.rotation.x = -2.5 - Math.min(1, t / 0.6) * 0.4;
        if (his.length > shown) replay();
        else if (t > WAIT_SEC) ctx.quit('slow');
      },
    };
  }
  function replay() {
    const made = his[shown] === '1', err = shown === his.length - 1 ? hisE : made ? 0 : 0.2;
    shoot(S.sp, 0, 0, 0, {
      quiet: true, made, err, limbs: limbs(), from: { x: theirs.x, y: S.f.y + theirs.h + 2.0 * AVATAR_SCALE, z: theirs.z },
      label: T(`🏀 ${name}出手！　${score()}`, `🏀 ${name} shoots!　${score()}`),
      onDone: () => {
        if (stopped) return;
        shown++;
        const a = hits(my), b = hits(his.slice(0, shown));
        toast(made ? T(`🏀 ${name}投進了！（${a}：${b}）`, `🏀 ${name} scored! (${a}:${b})`) : T(`${name}沒進！（${a}：${b}）`, `${name} missed! (${a}:${b})`));
        gap(1.0, after('🏀 換你投', '🏀 Your turn'), next);
      },
    });
  }

  return {
    intro: () => T(`🏀 投籃比賽！你跟${name}輪流投 ${N} 球，進比較多球的贏（平手就加賽）。<br>綠色區域時按 F 出手！`, `🏀 Shootout! You and ${name} take turns, ${N} shots each. Most baskets wins (ties go to extra shots).<br>Press F in the green zone!`),
    // 倒數前：站好位置；告訴大家誰先投
    prepare(r) { round = r; my = his = ''; shown = 0; hisE = 0; place(); relaxThem(); return meFirst() ? T('你先投', 'You go first') : T(`${name}先投`, `${name} goes first`); },
    begin() { next(); },
    // 對方的狀態（同一局的）：只收合理的（只會變長、只有 0 和 1）
    data(p) {
      const h = typeof p?.h === 'string' ? p.h : '';
      if (!/^[01]*$/.test(h) || h.length > MAX || h.length < his.length || !h.startsWith(his)) return;
      his = h; hisE = Math.max(-1, Math.min(1, +p.e || 0));
    },
    stop() { stopped = true; if (act.busy) act.busy = null; powerBox.hidden = true; ball.visible = false; resetPose(); relaxThem(); },
  };
}

/** 假同學（本機測試，match-bot.js 用）：輪到他就隔一下（等他「看完」我那一球、再瞄準）投一球，七成會進 */
export function botMove(round, role, myP, botP) {
  const botFirst = firstRole(round) === role, b = botP.h || '', m = myP.h || '';
  if (isOver(botFirst ? b : m, botFirst ? m : b)) return null;
  const firstsTurn = (botFirst ? b.length - m.length : m.length - b.length) === 0;   // 先投的人跟後投的人投一樣多：輪到先投的人
  if (firstsTurn !== botFirst) return null;
  const made = Math.random() < 0.7;
  return { after: b.length + m.length ? 4200 : 3800, p: { h: b + (made ? '1' : '0'), e: made ? 0 : Math.random() < 0.5 ? -0.25 : 0.25 } };
}

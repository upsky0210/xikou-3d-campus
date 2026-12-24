/* ---------------- 跟同學打羽球、桌球（一對一，線上）：先得 5 分的贏 ----------------
   羽球：4 樓活動中心 3 個場地（架網）；桌球：B1 桌球教室 9 張球桌（隔一張用一張，旁邊的人才不會擠在一起）。
   左右移動接球（A D／← →／搖桿），球飛到身邊時按 F／空白鍵揮拍；揮拍的時候按著 ← 或 → 就往那邊打（瞄準）；時機很準是「殺球」（比較快、比較平）。
   每一分輪流發球（自動發；單數局邀請的人先發），漏接的人，對方得一分。
   同步：每個人只送自己的 { n 打了幾球, at 最新那球的伺服器時間, f 飛多久（毫秒）, o0 從哪打, o1 打到哪, sm 殺球, c 這一分的第幾拍,
                           ms 漏接幾次, v 處理到對方第幾球, o 我站在哪（左右） }；兩台電腦照同一個時間、同一條拋物線畫球。
   邀請、場地、再比一局、斷線都在 match.js；跟老師打的單人版在 sports.js（參數 BAD、PP 跟這裡一樣）。 */
import * as THREE from 'three';
import { makeRacket, makeShuttle, animatePerson } from '../blocks.js?v=414';
import { T, WALL_T, rooms, groundAt, scene, player, avatar, placeAt, keys, joy, act, limbs, resetPose, camera } from '../app.js?v=414';
import { BAD, PP, makeNet, makePaddle, ppY, ppCam, PP_TABLE, PP_SMASH_H } from './sports.js?v=414';

const WIN = 5;                           // 先得 5 分
const SERVE_SEC = 1.8;                   // 一分結束後多久自動發球
const LAG = 0.25;                        // 每一球多飛這麼久（秒）：留給網路延遲
const HOLD_MS = 550;                     // 我打過去的球到對方面前先停一下，等對方的回球（或漏接）傳過來
const SEND_MS = 200;                     // 移動時多久送一次位置
const SLOW_SEC = 10;                     // 對方這麼久沒反應（不接、不發球）就結束
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = (x) => Math.round(x * 100) / 100;
const KIND = {
  bad: { ...BAD, H: 1.3, zh: '羽球', en: 'badminton', pitch: -0.1 },          // pitch：鏡頭往下看多少（看得到對面的人）
  pp: { ...BAD, ...PP, H: 0.95, zh: '桌球', en: 'table tennis', pitch: -0.18 },
};

/* ---- 場地：c＝中心、u＝a 往 b 的方向、D＝兩個人距離；r＝a 面向 b 時的右手邊（左右位置 o 都用這個方向量） ---- */
function courts(g) {
  if (g === 'bad') {
    const r = rooms.find((x) => x.name === '活動中心'); if (!r) return [];
    const cx = (r.m.x1 + r.m.x2) / 2, cz = (r.m.z1 + r.m.z2) / 2;
    return [0, -7, 7].map((dx, i) => court(`bad_${i + 1}`, r.f, cx + dx, cz, 0, 1, 6));
  }
  const r = rooms.find((x) => x.name === '桌球教室'); if (!r) return [];
  const x0 = (r.m.x1 + r.m.x2) / 2, z0 = r.m.z1 + WALL_T / 2 + 0.02;   // 球桌位置跟 furniture.js tableTennisHall 一樣（u、v）
  return [[8.7, 2.5], [8.7, -5], [8.7, -13], [8.7, -21], [2.9, -18], [2.9, -10], [2.9, -2], [2.9, 6], [2.9, 14]]
    .map(([u, v], i) => court(`pp_${i + 1}`, r.f, x0 + v, z0 + u, 1, 0, PP.D));
}
function court(id, f, x, z, ux, uz, D) {
  const rx = -uz, rz = ux;
  const at = (role, o) => { const s = role === 'a' ? -D / 2 : D / 2; return { x: x + ux * s + rx * o, z: z + uz * s + rz * o }; };
  return { id, f, x, z, ux, uz, rx, rz, D, at, yaw: (role) => (role === 'a' ? Math.atan2(-ux, -uz) : Math.atan2(ux, uz)) };
}
const courtOf = (v) => courts(String(v).split('_')[0]).find((c) => c.id === v) || null;
/** 場地代號，照優先順序（同一層、離 at 近的先） */
export function venues(at, g) {
  return courts(g).map((c) => ({ id: c.id, d: Math.hypot(c.x - at.x, c.z - at.z) + (c.f === at.f ? 0 : 1000) }))
    .sort((a, b) => a.d - b.d).map((o) => o.id);
}
/** 場地在哪裡（觀戰用；y＝看板的高度） */
export const where = (v) => { const c = courtOf(v); return c && { f: c.f, x: c.x, z: c.z, y: c.f.y + groundAt(c.f, c.x, c.z) + (c.id.startsWith('pp') ? 2.1 : 3.0) }; };
/** 選手開始時站哪裡（本機測試觀戰用） */
export const seat = (v, role) => { const c = courtOf(v); return c && { ...c.at(role, 0), yaw: c.yaw(role) }; };
/** 觀戰看板：比分 */
export function board(m, nameOf) {
  const ms = (u) => Math.min(WIN, Math.max(0, Math.floor(+m.p?.[u]?.ms || 0)));
  return `${m.g === 'pp' ? '🏓' : '🏸'} ${nameOf(m.a)} ${ms(m.b)}：${ms(m.a)} ${nameOf(m.b)}`;
}

/* ---- 球怎麼飛：照 shot（誰打的、時間、從哪到哪）和現在時間，算球在哪（兩台電腦、觀戰的人都用這個） ---- */
const flightMs = (K, c, sm) => Math.round(1000 * ((sm ? Math.max(K.Tmin * 0.9, K.T0 * 0.5) : Math.max(K.Tmin, K.T0 * 0.9 - c * 0.05 * K.T0 / 1.65)) + LAG));
const target = (K, aim) => clamp(aim ? aim * K.spread * 0.7 + (Math.random() * 2 - 1) * K.spread * 0.3 : (Math.random() * 2 - 1) * K.spread * 0.5, -K.side, K.side);
const V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
/** 把球放到 tau（毫秒，球打出去以後過了多久）的位置；回傳 true＝已經掉到地上 */
function placeBall(ball, K, cv, s, tau) {
  const a = cv.at(s.by, s.o0), b = cv.at(s.by === 'a' ? 'b' : 'a', s.o1);
  const y0 = cv.f.y + groundAt(cv.f, a.x, a.z) + K.H, y1 = cv.f.y + groundAt(cv.f, b.x, b.z) + K.H;
  const H = s.sm ? (K.pp ? PP_SMASH_H : K.arc * 0.18) : K.arc;
  const yb = cv.f.y + groundAt(cv.f, cv.x, cv.z) + PP_TABLE;
  const yAt = (k) => (K.pp ? ppY(y0, y1, yb, H, k) : y0 + (y1 - y0) * k + 4 * H * k * (1 - k));   // 桌球：在對方那半邊的球桌彈一下
  const at = (k, v) => v.set(a.x + (b.x - a.x) * k, yAt(k), a.z + (b.z - a.z) * k);
  const k = Math.max(0, tau / s.f);
  const p = at(k, V0);
  const floor = cv.f.y + groundAt(cv.f, p.x, p.z) + 0.04;
  ball.visible = true;
  if (p.y <= floor) {                                                 // 掉到地上：停在落地的那一點（找拋物線碰到地面的地方）
    let lo = k > 1 ? 1 : 0, hi = k;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (yAt(m) > floor) lo = m; else hi = m; }
    at(hi, V0); ball.position.set(V0.x, floor, V0.z); return true;
  }
  ball.position.copy(p);
  const q = at(k + 0.01, V2);
  ball.quaternion.setFromUnitVectors(DOWN, V1.subVectors(q, p).normalize());   // 羽毛球：球頭在前面
  return false;
}
// 對方送來的狀態：只收合理的數字
const fresh = () => ({ n: 0, at: 0, f: 0, o0: 0, o1: 0, sm: 0, c: 0, ms: 0, v: 0, o: 0 });
function parse(p, K, old) {
  const num = (x, lo, hi, d) => (Number.isFinite(+x) ? clamp(+x, lo, hi) : d);
  const o = old || fresh();
  return {
    n: Math.max(o.n, Math.floor(num(p?.n, 0, 9999, 0))), at: num(p?.at, 0, 9e15, 0), f: num(p?.f, 300, 5000, 1000),
    o0: num(p?.o0, -K.side, K.side, 0), o1: num(p?.o1, -K.side, K.side, 0), sm: p?.sm ? 1 : 0, c: Math.floor(num(p?.c, 0, 999, 0)),
    ms: Math.max(o.ms, Math.floor(num(p?.ms, 0, WIN, 0))), v: Math.max(o.v, Math.floor(num(p?.v, 0, 9999, 0))), o: num(p?.o, -K.side, K.side, 0),
  };
}
// 球、拍子、網：自己比賽一套，觀戰一套
function gear(g) {
  const pp = g === 'pp';
  const ball = pp ? new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshLambertMaterial({ color: '#ffffff' })) : makeShuttle();
  if (!pp) ball.scale.setScalar(1.8);
  ball.visible = false; scene.add(ball);
  const racket = () => { if (pp) return makePaddle(); const r = makeRacket(); r.position.set(0, -0.6, 0); r.rotation.x = Math.PI; return r; };
  const net = pp ? null : makeNet();
  return { ball, mine: racket(), theirs: racket(), net, drop() { ball.removeFromParent(); this.mine.removeFromParent(); this.theirs.removeFromParent(); net?.removeFromParent(); } };
}
// 揮拍：由上往前揮下去；平常舉拍準備
const arm = (a, s) => { if (s < 0.25) a.rotation.set(-2.2 - (s / 0.25) * 2.4, 0, 0.15); else a.rotation.set(-2.2, 0, 0.35); };
const shotOf = (s, by) => (s.n ? { by, at: s.at, f: s.f, o0: s.o0, o1: s.o1, sm: s.sm, n: s.n } : null);
const firstServer = (round) => (round % 2 ? 'a' : 'b');
const serverOf = (round, pts) => (pts % 2 === 0 ? firstServer(round) : firstServer(round) === 'a' ? 'b' : 'a');

/* ctx（match.js 給）：m 比賽資料、role、name、g、send、done、quit、pin、body、now */
export function start(ctx) {
  const g = ctx.g || ctx.m.g, K = KIND[g], cv = courtOf(ctx.m.v);
  if (!K || !cv || !cv.id.startsWith(g + '_')) return null;
  const role = ctx.role, other = role === 'a' ? 'b' : 'a', name = esc(ctx.name), f = cv.f;
  const sign = role === 'a' ? 1 : -1;                  // 我往右走＝場地的 r 方向（b 面向另一邊，剛好相反）
  const G = gear(g), face = cv.yaw(role), oppFace = cv.yaw(other);
  const pin = { x: 0, z: 0, yaw: oppFace, h: 0 };
  let round = 0, phase = 'wait', st = fresh(), op = fresh(), opO = 0, opPh = 0, opAmt = 0, swing = 9, opSwing = 9, walkPh = 0, moving = 0;
  let pointEnd = 0, sentO = 0, sendT = 0, held = 0, lastCur = null, endAt = 0, lastSeen = 0, flash = '', flashT = 0;
  const say = (zh, en) => { flash = T(zh, en); flashT = performance.now() + 1800; };   // 得分、漏接、殺球：寫在下面的提示列（不用跳出訊息，才不會擋到對面的人）

  const now = () => ctx.now();
  const send = () => { sentO = st.o; sendT = SEND_MS; ctx.send({ ...st, o: r2(st.o), o0: r2(st.o0), o1: r2(st.o1) }); };
  const over = () => st.ms >= WIN || op.ms >= WIN;
  const iServe = () => serverOf(round, st.ms + op.ms) === role;
  const score = () => `${T('你', 'You')} <b>${op.ms}</b>：<b>${st.ms}</b> ${name}`;
  const input = () => clamp((keys.KeyA || keys.ArrowLeft ? -1 : 0) + (keys.KeyD || keys.ArrowRight ? 1 : 0) + joy.x, -1, 1);
  function placeMe() {
    const p = cv.at(role, st.o);
    player.x = p.x; player.z = p.z; player.gy = groundAt(f, p.x, p.z);
    player.yaw = face; avatar.rotation.y = face;
  }
  function placeOpp(dt) {
    const was = opO;
    opO += (op.o - opO) * Math.min(1, dt * 8);
    const p = cv.at(other, opO); pin.x = p.x; pin.z = p.z; pin.h = groundAt(f, p.x, p.z);
    const mv = Math.abs(opO - was) > 0.003; opPh += mv ? dt * 9 : 0; opAmt += ((mv ? 1 : 0) - opAmt) * Math.min(1, dt * 10);
  }
  function arms(dt) {
    swing += dt; opSwing += dt;
    const L = limbs(); if (L) { if (G.mine.parent !== L.armR) L.armR.add(G.mine); animatePerson(avatar, walkPh, moving); arm(L.armR, swing); }
    const body = ctx.body(), O = body?.userData.limbs;
    if (O) { if (G.theirs.parent !== O.armR) O.armR.add(G.theirs); animatePerson(body, opPh, opAmt); arm(O.armR, opSwing); }
  }
  // 球：畫最新的那一球；我打過去的球，對方還沒回應前先停在對方面前（最多 HOLD_MS）
  function drawBall(dt) {
    const mine = shotOf(st, role), his = shotOf(op, other);
    const cur = mine && (!his || mine.at >= his.at) ? mine : his;
    if (!cur) { G.ball.visible = false; return; }
    if (cur !== lastCur && (!lastCur || cur.at !== lastCur.at || cur.by !== lastCur.by)) held = 0;
    lastCur = cur;
    let tau = now() - cur.at - held;
    if (cur.by === role && op.v < st.n && tau > cur.f && held < HOLD_MS) { held += tau - cur.f; tau = cur.f; }
    if (tau < cur.f * 4) placeBall(G.ball, K, cv, cur, tau);
  }
  function miss() {
    st.ms++; st.v = op.n; pointEnd = now(); send();
    say('😣 漏接了！', '😣 Missed!');
  }
  function serve() {
    st.n++; st.at = now(); st.c = 0; st.sm = 0; st.o0 = st.o; st.o1 = target(K, 0) * 0.8; st.f = flightMs(K, 0, 0);
    swing = 0; send();
  }
  function label() {
    const L = act.busy; if (!L) return;
    const incoming = op.n > st.v, outgoing = st.n > op.v;
    const hint = over() ? T('🏁 比賽結束', '🏁 Game over') : !incoming && !outgoing ? (iServe() ? T('你發球', 'Your serve') : T(`${name}發球`, `${name} serves`)) : T('揮拍 <kbd>F</kbd>', 'Swing <kbd>F</kbd>');
    L.label = `${performance.now() < flashT ? `<b>${flash}</b>　` : ''}${K.icon} ${hint}　${score()}`;
  }

  function tick(dt) {
    const t = now();
    // 左右移動
    if (!over()) {
      const mv = input();
      st.o = clamp(st.o + mv * sign * K.speed * dt, -K.side, K.side);
      if (Math.abs(mv) > 0.05) walkPh += dt * 9;
      moving += ((Math.abs(mv) > 0.05 ? 1 : 0) - moving) * Math.min(1, dt * 10);
      if ((sendT -= dt * 1000) <= 0 && Math.abs(st.o - sentO) > 0.03) send();
    } else moving = 0;
    placeMe(); placeOpp(dt); arms(dt); drawBall(dt);
    const incoming = op.n > st.v, outgoing = st.n > op.v;
    if (incoming && t > op.at + op.f + 300) miss();                  // 來不及了
    else if (!over() && !incoming && !outgoing && iServe() && t - pointEnd >= SERVE_SEC * 1000) serve();
    // 對方不動了（不接球、不發球）
    const stuck = outgoing ? t - (st.at + st.f) : !incoming && !over() && !iServe() ? t - pointEnd - SERVE_SEC * 1000 : 0;
    if (stuck > SLOW_SEC * 1000 && performance.now() - lastSeen > SLOW_SEC * 1000) { ctx.quit('slow'); return; }
    // 有人先得 5 分：等最後一球落地再出結果
    if (over()) {
      endAt ||= performance.now();
      if (performance.now() - endAt > 1400) { phase = 'done'; act.busy = null; ctx.done({ me: op.ms, them: st.ms }); return; }
    }
    label();
  }
  function press() {
    if (over() || swing < 0.3) return;                                 // 揮拍中
    swing = 0;
    if (!(op.n > st.v)) return;
    const t = now(), tl = (op.at + op.f - t) / 1000, d = Math.abs(st.o - op.o1);
    if (tl > 0.3 || tl < -0.18 || d > K.reach) return;                // 太早、太晚、太遠：揮空
    const sm = Math.abs(tl) < 0.08 && d < K.reach * 0.6 ? 1 : 0;
    const aim = Math.sign(input()) * sign;                             // 按著 ← → 打向那一邊（換成場地的方向）
    st.v = op.n; st.n++; st.at = t; st.c = op.c + 1; st.sm = sm; st.o0 = op.o1; st.o1 = target(K, aim); st.f = flightMs(K, st.c, sm);
    send();
    if (sm) say(`💥 ${K.smash}！`, '💥 Smash!');
  }

  // 桌球：鏡頭在斜後上方看整張球桌（倒數、比賽、比完都一樣）
  const cam = K.pp ? () => { const me = cv.at(role, st.o); ppCam(camera, me, cv, cv.ux * sign, cv.uz * sign, cv.rx * sign, cv.rz * sign, f.y + groundAt(f, cv.x, cv.z)); } : undefined;

  return {
    cam,
    intro: () => T(`${K.icon} ${K.zh}對打！跟${name}比，先得 ${WIN} 分的贏。<br>用 A D 或 ← → 左右移動，球飛到身邊按 <b>F／空白鍵</b>揮拍；揮拍時按著 ← 或 → 可以往那邊打！`,
      `${K.icon} ${K.en === 'badminton' ? 'Badminton' : 'Table tennis'} match with ${name}! First to ${WIN} points wins.<br>Move with A D or ← →, press <b>F / Space</b> to swing. Hold ← or → while swinging to aim!`),
    // 倒數前：站到場地上、拿好拍子、網子架好
    prepare(r) {
      round = r; phase = 'wait'; st = fresh(); op = fresh(); opO = 0; swing = opSwing = 9; held = 0; lastCur = null; endAt = 0; sentO = 0; flashT = 0;
      const p = cv.at(role, 0);
      placeAt(f, p.x, p.z, face); avatar.rotation.y = face; player.pitch = K.pitch;
      if (G.net) { G.net.position.set(cv.x, f.y + groundAt(f, cv.x, cv.z), cv.z); G.net.rotation.y = Math.atan2(-cv.rz, cv.rx); G.net.visible = true; }
      G.ball.visible = false;
      placeOpp(1); ctx.pin(pin); arms(0);
      return firstServer(r) === role ? T('你先發球', 'You serve first') : T(`${name}先發球`, `${name} serves first`);
    },
    wait(dt) { placeMe(); placeOpp(dt); arms(dt); },
    begin(go) {
      phase = 'play'; pointEnd = (go || now()) - (SERVE_SEC - 1.0) * 1000; lastSeen = performance.now();
      act.busy = { mash: true, label: '', press, tick, ...(cam ? { cam } : {}) };
    },
    data(p) {
      lastSeen = performance.now();
      const was = op; op = parse(p, K, op);
      if (op.n > was.n) opSwing = 0;
      if (op.ms > was.ms) { pointEnd = now(); say('😀 得分！', '😀 Point!'); }
    },
    stop() {
      phase = 'off';
      if (act.busy?.mash) act.busy = null;
      G.drop(); resetPose();
      const O = ctx.body()?.userData.limbs; if (O) for (const k of ['armL', 'armR', 'legL', 'legR']) O[k].rotation.set(0, 0, 0);
    },
  };
}

/** 觀戰：照兩個選手送的球，畫球飛來飛去（羽球也架網子）；now：伺服器時間 */
export function watch(m0, now) {
  const K = KIND[m0.g], cv = courtOf(m0.v); if (!K || !cv) return null;
  const G = gear(m0.g);
  if (G.net) { G.net.position.set(cv.x, cv.f.y + groundAt(cv.f, cv.x, cv.z), cv.z); G.net.rotation.y = Math.atan2(-cv.rz, cv.rx); G.net.visible = true; }
  let m = m0;
  return {
    data(x) { m = x; },
    tick() {
      const pa = parse(m.p?.[m.a], K), pb = parse(m.p?.[m.b], K), sa = shotOf(pa, 'a'), sb = shotOf(pb, 'b');
      const cur = sa && (!sb || sa.at >= sb.at) ? sa : sb;
      if (!cur) { G.ball.visible = false; return; }
      const recv = cur.by === 'a' ? pb : pa;
      let tau = now() - cur.at;
      if (recv.v < cur.n) tau = Math.min(tau, cur.f);                 // 對方還沒接（資料還沒到）：停在他面前
      if (tau < cur.f * 4) placeBall(G.ball, K, cv, cur, tau); else G.ball.visible = false;
    },
    stop() { G.drop(); },
  };
}

/** 假同學（本機測試，match-bot.js 用）：跑到球會落下的地方，大約八成接得到；輪到他就自動發球 */
export function botMove(round, role, myP, botP, I) {
  if (I.now < I.go) return { after: I.go - I.now + 20, p: null };
  const K = KIND[I.g]; if (!K) return null;
  const me = parse(myP, K), b = parse(botP, K);
  if (me.ms >= WIN || b.ms >= WIN) return null;
  const incoming = me.n > b.v, outgoing = b.n > me.v;
  if (incoming) {
    const arr = me.at + me.f, miss = ((me.n * 7919 + (I.s || 0)) % 10) < 2;
    if (Math.abs(b.o - me.o1) > 0.05 && I.now < arr - 450) return { after: 250, p: { ...b, o: r2(me.o1) } };   // 先跑過去
    if (miss) return I.now < arr + 320 ? { after: arr + 320 - I.now, p: null } : { after: 0, p: { ...b, ms: b.ms + 1, v: me.n } };
    if (I.now < arr - 90) return { after: arr - 90 - I.now, p: null };
    const c = me.c + 1;
    return { after: 0, p: { ...b, v: me.n, n: b.n + 1, at: I.now, c, sm: 0, o0: me.o1, o1: r2(target(K, 0)), f: flightMs(K, c, 0), o: r2(me.o1) } };
  }
  if (outgoing || serverOf(round, me.ms + b.ms) !== role) return null;
  const when = Math.max(me.at + me.f, b.at + b.f, I.go - 1500) + 400 + SERVE_SEC * 1000;
  if (I.now < when) return { after: when - I.now, p: null };
  return { after: 0, p: { ...b, n: b.n + 1, at: I.now, c: 0, sm: 0, o0: b.o, o1: r2(target(K, 0) * 0.8), f: flightMs(K, 0, 0) } };
}

/* ---------------- 跟同學原地玩的小遊戲（一對一，線上）：剪刀石頭布、看這邊、默契大考驗、終極密碼 ----------------
   不用場地：被邀請的人站著不動，邀請的人站到他面前，兩個人面對面。場地代號裡寫著兩個人站哪裡：{遊戲}_{樓層}_{bx}_{bz}_{ax}_{az}（公分）。
   邀請、倒數、再比一局、斷線都在 match.js；規則（純計算）在 match-mini-rules.js；畫面是 index.html 的 #mini。
   同步：每個人只送自己的 { h: 一步一個字 }；兩邊都出了才同時亮出來。 */
import * as THREE from 'three';
import { T, floors, player, avatar, placeAt, act, gameState, canGo, isWalkable, groundAt, camBlocked, camera, scene, makeLabel, resetPose } from '../app.js?v=411';
import { GAMES } from '../match-net.js?v=411';
import { sim, validStr, questions, secretOf, guessCh, botMove, BOMB_MAX, HEART_N } from './match-mini-rules.js?v=411';
export { botMove };

const PICK_SEC = 30, WAIT_SEC = 45;                      // 輪到自己多久不出就結束；等對方多久沒動靜就結束
const GAP = 1.3;                                         // 兩個人站多遠（公尺）
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const RPS = [['✌️', '剪刀', 'Scissors'], ['✊', '石頭', 'Rock'], ['🖐️', '布', 'Paper']];
const DIR = { u: ['⬆️', '上', 'Up'], l: ['⬅️', '左', 'Left'], r: ['➡️', '右', 'Right'], d: ['⬇️', '下', 'Down'] };

/* ---- 站哪裡 ---- */
/** at：被邀請的人 { f, x, z, opp: 邀請的人 { x, z } }。先試邀請的人現在站的方向，擋到東西就往旁邊轉；都不行就沒有場地 */
export function venues(at, g) {
  const { f, opp } = at, base = opp ? Math.atan2(opp.z - at.z, opp.x - at.x) : 0, cm = (v) => Math.round(v * 100);
  const h0 = groundAt(f, at.x, at.z);
  for (const gap of [GAP, 1]) for (let i = 0; i < 16; i++) {
    const a = base + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 8, cx = Math.cos(a), cz = Math.sin(a);
    let ok = true;
    for (let d = 0.4; ok && d <= gap + 0.01; d += 0.15) ok = canGo(f, at.x + cx * d, at.z + cz * d) && Math.abs(groundAt(f, at.x + cx * d, at.z + cz * d) - h0) < 0.2;
    if (ok) return [`${g}_${f.id}_${cm(at.x)}_${cm(at.z)}_${cm(at.x + cx * gap)}_${cm(at.z + cz * gap)}`];
  }
  return [];
}
export function spots(v) {
  const m = /^[a-z]+_([B1-5][1F])_(-?\d+)_(-?\d+)_(-?\d+)_(-?\d+)$/.exec(String(v)), f = m && floors.find((x) => x.id === m[1]);
  if (!f) return null;
  const [bx, bz, ax, az] = m.slice(2).map((n) => n / 100), d = Math.hypot(ax - bx, az - bz);
  if (d < 0.7 || d > 2 || !isWalkable(f, bx, bz, 0.3) || !isWalkable(f, ax, az, 0.3)) return null;      // 對方送來的位置怪怪的：不去
  const mk = (x, z, ox, oz) => ({ x, z, yaw: Math.atan2(-(ox - x), -(oz - z)), h: groundAt(f, x, z) });
  return { f, a: mk(ax, az, bx, bz), b: mk(bx, bz, ax, az) };
}
/** 觀戰用：看板放在兩個人中間上方 */
export function where(v) { const S = spots(v); return S && { f: S.f, x: (S.a.x + S.b.x) / 2, z: (S.a.z + S.b.z) / 2, y: S.f.y + S.a.h + 2.75 }; }
export function seat(v, role) { const S = spots(v); return S && { x: S[role].x, z: S[role].z, yaw: S[role].yaw }; }
export function board(m, nameOf) {
  const h = (u) => { const x = m.p?.[u]?.h; return validStr(m.g, x) ? x : ''; }, r = m.p?.[m.a]?.r || 1, o = sim(m.g, h(m.a), h(m.b), m.s, r), ic = GAMES[m.g].icon;
  if (m.g === 'bomb') return o.over ? `💥 ${nameOf(m[o.last.by])}` : `${ic} ${nameOf(m.a)} vs ${nameOf(m.b)}　${o.lo}～${o.hi}`;
  if (m.g === 'heart') return `${ic} ${nameOf(m.a)} ＆ ${nameOf(m.b)}　${o.sa}／${HEART_N}`;
  return `${ic} ${nameOf(m.a)} ${o.sa}：${o.sb} ${nameOf(m.b)}`;
}

/* ---- 頭可以轉（看這邊） ---- */
// 老師（makeBlockNPC）的頭本來就是一組；學生的頭、頭髮、帽子是分開的方塊：第一次要轉頭時收成一組
function neckOf(g) {
  if (!g) return null;
  if (g.userData.neck) return g.userData.neck;
  const n = new THREE.Group(); n.position.y = 1.32;
  for (const c of [...g.children]) if (c.position.y > 1.34) { c.position.y -= 1.32; n.add(c); }
  g.add(n); return (g.userData.neck = n);
}
const HEAD = { u: [0.55, 0], d: [-0.55, 0], l: [0, 1.05], r: [0, -1.05] };
const turnHead = (g, d, k = 1) => { const n = neckOf(g), [x, y] = HEAD[d] || [0, 0]; n?.rotation.set(x * k, y * k, 0); };
const relax = (g) => { const L = g?.userData.limbs; if (L) for (const k of ['armL', 'armR']) L[k].rotation.set(0, 0, 0); if (g?.userData.neck) g.userData.neck.rotation.set(0, 0, 0); };
const pointArm = (g, d) => {
  const L = g?.userData.limbs; if (!L) return;
  L.armL.rotation.set(0, 0, 0); L.armR.rotation.set(0, 0, 0);
  if (d === 'u') L.armR.rotation.x = 2.9; else if (d === 'd') L.armR.rotation.x = 0.6;
  else if (d === 'l') L.armL.rotation.z = -1.5; else L.armR.rotation.z = 1.5;
};

const box = document.getElementById('mini'), $ = (s) => box.querySelector(s);
box.addEventListener('pointerdown', (e) => e.stopPropagation());

/* ctx（match.js 給）：m 比賽資料、role、name 對方名字、g、send、done、quit、pin、body */
export function start(ctx) {
  const S = spots(ctx.m.v); if (!S) return null;
  const { g, role } = ctx, opp = role === 'a' ? 'b' : 'a', mine = S[role], theirs = S[opp], name = esc(ctx.name), seed = ctx.m.s;
  let round = 0, my = '', his = '', shown = 0, stopped = false, stage = '', t = 0, pickNow = null, busy = null, camAt = null, value = 50;
  let labels = [];
  const at = (n) => (role === 'a' ? sim(g, my, his, seed, round, n) : sim(g, his, my, seed, round, n));
  const pts = (o) => (role === 'a' ? [o.sa, o.sb] : [o.sb, o.sa]);

  /* ---- 鏡頭：從自己斜後方看，兩個人都看得到；旁邊是牆就換另一邊，都不行用平常的鏡頭 ---- */
  function findCam() {
    const fx = -Math.sin(mine.yaw), fz = -Math.cos(mine.yaw), y0 = S.f.y + mine.h;
    const to = new THREE.Vector3(mine.x + fx * GAP * 0.6, y0 + 0.85, mine.z + fz * GAP * 0.6), eye = new THREE.Vector3(mine.x, y0 + 1.4, mine.z);   // 從自己的頭往鏡頭量有沒有被擋住
    for (const [back, side, up] of [...(camera.aspect < 0.8 ? [[2.4, 2.4, 2.2], [2.4, -2.4, 2.2]] : []), [1.2, 2.2, 1.9], [1.2, -2.2, 1.9], [0.9, 1.6, 1.8], [0.9, -1.6, 1.8], [0.4, 1.6, 1.7], [0.4, -1.6, 1.7]]) {
      const p = new THREE.Vector3(mine.x - fx * back - fz * side, y0 + up, mine.z - fz * back + fx * side);
      let clear = true;
      for (let k = 0.1; clear && k <= 1.1; k += 0.08) clear = !camBlocked(eye.x + (p.x - eye.x) * k, eye.y + (p.y - eye.y) * k, eye.z + (p.z - eye.z) * k);
      if (clear) return { p, to };
    }
    return null;
  }
  const cam = () => { if (camAt) { camera.position.copy(camAt.p); camera.lookAt(camAt.to); } };

  const clearLabels = () => { for (const l of labels) { scene.remove(l); l.material.map?.dispose(); l.material.dispose(); } labels = []; };
  function bubble(p, g3, text) {
    const l = makeLabel(text, '', p.x, S.f.y + p.h + 2.05 * (g3?.scale.x || 0.8) + 0.42, p.z, { bg: '#8fdc2c', h: 0.5 });
    scene.add(l); labels.push(l);
  }
  const bubbles = (m, h) => { clearLabels(); if (m) bubble(mine, avatar, m); if (h) bubble(theirs, ctx.body(), h); };
  const place = () => { placeAt(S.f, mine.x, mine.z, mine.yaw); ctx.pin(theirs); };

  /* ---- 面板 ---- */
  const msg = (html, cls = '') => { const m = $('.msg'); m.innerHTML = html; m.className = 'msg ' + cls; };
  const hands = (m, h) => { $('.me').textContent = m; $('.them').textContent = h; };
  function head(o) {
    const [a, b] = pts(o);
    $('.ttl').textContent = `${GAMES[g].icon} ${T(GAMES[g].zh, GAMES[g].en)}`;
    $('.who').textContent = ctx.name; $('.you').textContent = T('你', 'You');
    $('.round').textContent = g === 'heart' ? T(`第 ${Math.min(HEART_N, shown + 1)} / ${HEART_N} 題`, `Question ${Math.min(HEART_N, shown + 1)} / ${HEART_N}`) : g === 'rps' ? T('先得 2 分', 'First to 2') : '';
    $('.score').textContent = g === 'heart' ? `💕 ${a}` : g === 'bomb' ? `${o.lo}～${o.hi}` : g === 'look' ? 'VS' : `${a} ： ${b}`;
  }
  // 按鈕：[代號, 圖, 字, 按鍵]
  function buttons(list, on) {
    $('.opts').innerHTML = list.map(([v, e, w, k]) => `<button data-v="${v}">${e}<small>${w}${k ? ` <kbd>${k}</kbd>` : ''}</small></button>`).join('');
    $('.opts').onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b && pickNow) { b.classList.add('on'); on(b.dataset.v); } };
  }
  const lockBtns = () => { for (const b of box.querySelectorAll('.opts button, .opts input')) b.disabled = true; };
  function slider(o) {
    value = Math.max(o.lo, Math.min(o.hi, Math.round((o.lo + o.hi) / 2)));
    $('.opts').innerHTML = `<div class="num"><button data-d="-1">➖</button><output></output><button data-d="1">➕</button></div><input type="range" min="${o.lo}" max="${o.hi}" aria-label="${T('猜一個數字', 'Pick a number')}"><button class="go" data-ok>${T('就猜這個！', 'Guess!')} <kbd>Enter</kbd></button>`;
    const r = $('.opts input'), show = () => { r.value = value; $('.opts output').textContent = value; };
    move = (d) => { value = Math.max(o.lo, Math.min(o.hi, value + d)); show(); };
    r.oninput = () => { value = +r.value; show(); };
    $('.opts').onclick = (e) => { const b = e.target.closest('button'); if (!b || !pickNow) return; b.blur(); if (b.dataset.d) move(+b.dataset.d); else pick(guessCh(value)); };
    show();
  }
  let move = () => {};
  // 鍵盤：1～3 出拳、方向鍵指方向／選數字、Enter 確定（擋掉走路）；Esc 照舊是結束
  const onKey = (e) => {
    if (box.hidden || e.code === 'Escape' || e.code === 'Backquote') return;
    const dir = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r' }[e.code], num = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    const game = dir || num || e.code === 'Enter' || e.code === 'Space' || e.code.startsWith('Key');
    if (!game) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (!pickNow) return;
    if (pickNow === 'guess') { if (dir) move({ l: -1, r: 1, u: 10, d: -10 }[dir]); else if (e.code === 'Enter' && !e.repeat) pick(guessCh(value)); return; }
    if (e.repeat) return;
    const v = pickNow === 'dir' ? dir : pickNow === 'heart' ? (dir === 'l' ? '0' : dir === 'r' ? '1' : num && num[1] < 3 ? String(num[1] - 1) : '') : num ? String(num[1] - 1) : '';
    if (v) { $(`.opts [data-v="${v}"]`)?.classList.add('on'); pick(v); }
  };

  /* ---- 一步：選 → 等對方 → 一起亮出來 ---- */
  const setStage = (s) => { stage = s; t = 0; };
  function step() {
    if (stopped) return;
    const o = at(shown);
    clearLabels(); relax(avatar); relax(ctx.body()); head(o);
    if (o.over) { finish(o); return; }
    hands('❔', '❔'); pickNow = o.phase; setStage('pick');
    if (g === 'bomb') {
      hands('', '');
      if (o.who !== role) { pickNow = null; $('.opts').innerHTML = ''; setStage('wait'); msg(T(`換${name}猜，數字在 ${o.lo}～${o.hi} 之間`, `${name}'s turn. The number is ${o.lo}–${o.hi}`)); return; }
      slider(o); msg(o.lo === o.hi ? T('只剩一個數字了…💦', 'Only one number left… 💦') : T(`輪到你！猜 ${o.lo}～${o.hi}，別猜中炸彈`, `Your turn! Pick ${o.lo}–${o.hi}, avoid the bomb`));
    } else if (g === 'heart') {
      const q = questions(seed, round)[shown];
      buttons([q[2], q[3]].map((c, i) => [i, c[0], esc(T(c[1], c[2])), i + 1]), pick);
      msg(`<b class="q">${T(q[0], q[1])}</b>`);
    } else if (o.phase === 'dir') {
      buttons(['u', 'l', 'r', 'd'].map((d) => [d, DIR[d][0], T(DIR[d][1], DIR[d][2]), '']), pick);
      msg(o.who === role ? T('👉 你猜贏了！選一個方向指過去', '👉 You won! Pick a direction to point') : T('🙈 你猜輸了！選一個方向轉頭，不要跟他同一邊', '🙈 You lost! Pick a way to look, not the same side'));
    } else {
      buttons(RPS.map((h, i) => [i, h[0], T(h[1], h[2]), i + 1]), pick);
      msg(g === 'look' ? T('先猜拳！贏的人可以指方向', 'Rock-paper-scissors first! The winner points') : T('選好要出什麼', 'Choose your hand'));
    }
  }
  function pick(ch) {
    if (!pickNow || stopped) return;
    const kind = pickNow; pickNow = null; my += ch; ctx.send({ h: my }); lockBtns();
    $('.me').textContent = kind === 'guess' ? '' : '✅';
    setStage('wait');
    if (!ready()) msg(T(`選好了！等${name}…`, `Done! Waiting for ${name}…`));
  }
  const ready = () => at(shown + 1).n > shown;          // 這一步兩邊都出了（終極密碼：輪到的人猜了）
  function count() {
    const o = at(shown); setStage('count');
    hands('✊', '✊');
    if (o.phase === 'rps') msg(T('剪刀、石頭、布！', 'Rock, paper, scissors!'));
    else if (o.phase === 'dir') { hands('👀', '👀'); msg(T('看～這～邊！', 'Look… this… way!')); } else if (g === 'heart') { hands('💭', '💭'); msg(T('一、二、三！', 'One, two, three!')); } else reveal();
  }
  function reveal() {
    const o = at(shown + 1), l = o.last, me = avatar, him = ctx.body(), iA = role === 'a';
    shown++; setStage('show'); head(o);
    $('.round').textContent = g === 'heart' ? T(`第 ${shown} / ${HEART_N} 題`, `Question ${shown} / ${HEART_N}`) : $('.round').textContent;
    if (g === 'bomb') {
      const m = l.by === role, who = m ? T('你', 'You') : name;
      $('.opts').innerHTML = ''; bubbles(m ? (l.boom ? '💥' : String(l.v)) : '', m ? '' : l.boom ? '💥' : String(l.v));
      msg(l.boom ? T(`💥 ${l.v}！${who}猜中炸彈了！`, `💥 ${l.v}! ${who} hit the bomb!`) : T(`${who}猜 ${l.v}，安全！剩 ${o.lo}～${o.hi}`, `${who} guessed ${l.v}. Safe! Now ${o.lo}–${o.hi}`), l.boom ? 'no' : 'ok');
      return;
    }
    if (g === 'heart') {
      const q = questions(seed, round)[shown - 1], c = (s) => q[2 + +s[shown - 1]], a = c(my), b = c(his);
      hands(a[0], b[0]); bubbles(a[0], b[0]);
      msg(l.same ? T('💕 有默契！選的一樣', '💕 You matched!') : T(`你選${a[1]}，${name}選${b[1]}`, `You: ${a[2]}. ${name}: ${b[2]}`), l.same ? 'ok' : '');
      return;
    }
    const a = iA ? l.a : l.b, b = iA ? l.b : l.a;
    if (l.rps) {
      hands(RPS[a][0], RPS[b][0]); bubbles(RPS[a][0], RPS[b][0]);
      for (const x of [me, him]) if (x?.userData.limbs) x.userData.limbs.armR.rotation.x = 1.6;
      msg(!l.win ? T('平手，再來一次！', 'Tie! Again!') : l.win === role ? T(`✅ ${RPS[a][1]}贏${RPS[b][1]}，你贏！`, `✅ ${RPS[a][2]} beats ${RPS[b][2]}. You win!`) : T(`${RPS[b][1]}贏${RPS[a][1]}，${name}贏！`, `${RPS[b][2]} beats ${RPS[a][2]}. ${name} wins!`), l.win === role ? 'ok' : l.win ? 'no' : '');
    } else {
      const iPoint = l.by === role, P = iPoint ? me : him, Q = iPoint ? him : me;
      hands(DIR[a][0], mirror(b));
      pointArm(P, iPoint ? a : b); turnHead(Q, iPoint ? b : a);
      msg(l.hit ? (iPoint ? T(`🎯 ${name}轉到同一邊了！你贏了`, `🎯 ${name} looked the same way! You win`) : T(`😆 你轉到同一邊了！${name}贏了`, `😆 You looked the same way! ${name} wins`))
        : iPoint ? T(`${name}躲過了！重新猜拳`, `${name} dodged it! Throw again`) : T('躲過了！重新猜拳', 'You dodged it! Throw again'), l.hit ? (iPoint ? 'ok' : 'no') : '');
    }
  }
  // 對方的左右從我這邊看是反過來的：箭頭畫成「畫面上」的方向，同一邊就會是一樣的箭頭
  const mirror = (d) => DIR[d === 'l' ? 'r' : d === 'r' ? 'l' : d][0];

  function finish(o) {
    stage = 'end'; pickNow = null; box.hidden = true; clearLabels(); act.busy = null;
    const [a, b] = pts(o), s = at(Infinity).last;
    if (g === 'heart') ctx.done({ me: a, them: HEART_N, coop: [T('一題都不一樣，你們是互補型！', 'No matches. Opposites attract!'), T('有一點點默契！', 'A little in sync!'), T('有一點默契！', 'Somewhat in sync!'), T('默契不錯喔！', 'Nicely in sync!'), T('超有默契！', 'Super in sync!'), T('心有靈犀，滿分默契！', 'Perfect match!')][a] + `<br><b>💕 ${a} / ${HEART_N}</b>` });
    else ctx.done({ me: a, them: b, ...(g === 'bomb' ? { note: T(`💣 炸彈是 <b>${secretOf(seed, round)}</b>，${s.by === role ? '你' : name}猜中了`, `💣 The bomb was <b>${secretOf(seed, round)}</b>. ${s.by === role ? 'You' : name} hit it`) } : {}) });
  }

  function tick(dt) {
    t += dt;
    if (stage === 'pick') {
      const left = PICK_SEC - t;
      $('.tm').textContent = left < 10 ? `⏰ ${Math.max(1, Math.ceil(left))}` : '';
      if (left <= 0) ctx.quit('afk');
      else if (g !== 'bomb' && his.length > shown) $('.them').textContent = '✅';
    } else if (stage === 'wait') {
      $('.tm').textContent = '';
      if (ready()) count(); else if (t > WAIT_SEC) ctx.quit('slow');
    } else if (stage === 'count') {
      if (g !== 'heart') for (const x of [avatar, ctx.body()]) { const L = x?.userData.limbs; if (L && at(shown).phase === 'rps') L.armR.rotation.x = 1.4 + Math.sin(t * 16) * 0.4; }
      if (t > (g === 'heart' ? 0.7 : 1.1)) reveal();
    } else if (stage === 'show' && t > (g === 'heart' ? 1.9 : 2.2)) step();
  }

  box.querySelector('.quit').onclick = (e) => { e.currentTarget.blur(); gameState.duel?.quit(); };
  addEventListener('keydown', onKey, true);
  const INTRO = {
    rps: ['✂️ 剪刀石頭布！先贏 2 次的人獲勝。', '✂️ Rock-paper-scissors! First to win 2.'],
    look: [`👉 看這邊！先猜拳，贏的人指方向，輸的人同時轉頭。<br>轉到同一邊，指的人就贏了；不同邊就重新猜拳！`, '👉 Look this way! Throw hands first. The winner points while the loser looks.<br>Same side: the pointer wins. Different side: throw again!'],
    heart: [`💕 默契大考驗！${HEART_N} 題二選一，看你跟${name}有幾題選的一樣。`, `💕 Mind meld! ${HEART_N} questions. How many will you and ${name} match?`],
    bomb: [`💣 終極密碼！1～${BOMB_MAX} 藏了一顆炸彈，輪流猜，猜中的人就輸了。`, `💣 Number bomb! One number from 1 to ${BOMB_MAX} is the bomb. Take turns and don't hit it.`],
  };
  return {
    cam,
    intro: () => T(...INTRO[g]),
    prepare(r) {
      round = r; my = his = ''; shown = 0; stage = ''; pickNow = null; box.hidden = true; clearLabels(); place(); relax(avatar); relax(ctx.body());
      camAt = findCam();
      return g === 'bomb' ? (at(0).who === role ? T('你先猜', 'You go first') : T(`${name}先猜`, `${name} goes first`)) : T('準備好了嗎？', 'Ready?');
    },
    begin() {
      box.hidden = false; box.dataset.g = g;
      busy = act.busy = { label: '', tick, cam };
      step();
    },
    data(p) { const h = p?.h ?? ''; if (validStr(g, h) && h.length >= his.length && h.startsWith(his)) his = h; },
    stop() {
      stopped = true; pickNow = null; box.hidden = true; clearLabels(); removeEventListener('keydown', onKey, true);
      if (act.busy === busy) act.busy = null;
      resetPose(); relax(avatar); relax(ctx.body());
    },
  };
}

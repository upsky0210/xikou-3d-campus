/* ---------------- 找同學比賽（一對一）：畫面和流程 ----------------
   走到同學旁邊（2.5 公尺內）→ 下方出現「🎮 找○○比賽」（鍵盤 G）→ 選比賽 → 對方畫面跳出邀請卡（15 秒沒按就取消）
   → 答應：兩個人一起瞬間移動到場地、倒數 3 秒開始（邀請的人定「伺服器時間幾點開始」，兩台電腦同時開始）→ 比完：「🤝 好比賽！」＋比分，可以「再比一局」（兩邊都按才開始）或「離開」
   → 離開、對方斷線：比賽結束（不算輸贏），回到原本邀請的地方。
   連線在 match-net.js（本機測試的假網路在 match-bot.js）；每種比賽怎麼玩在 js/games/match-*.js（GAMES 的 file）。
   比完的「固定回應用語」還沒定稿（docs/同學比賽規劃.md 第三節），先不做。 */
import { T, toast, player, placeAt, act, gameState, powerBox, ball, resetPose, busyNow, mode } from './app.js?v=416';
import { GAMES, INV_WAIT, INV_OLD } from './match-net.js?v=416';

const NEAR = 2.5;                    // 多近才能邀請（公尺）
const AGAIN_MS = 60000;              // 被拒絕後，對同一個人要等多久才能再邀
const READY_SEC = 20, GO_MS = 3500;  // 答應後等對方進場多久；兩邊都準備好以後多久開始（倒數 3 秒＋網路延遲）
const PLAYED_KEY = 'campus-match-count';          // 跟同學比過幾局（護照顯示；跟著帳號走，跟其他小遊戲紀錄一樣）
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const gameName = (g) => `${GAMES[g].icon} ${T(GAMES[g].zh, GAMES[g].en)}`;
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const MENU = Object.keys(GAMES).filter((g) => !GAMES[g].draft || LOCAL).sort((a, b) => !!GAMES[b].mini - !!GAMES[a].mini);   // 選單：原地玩的小遊戲排前面
const loads = {};
const loadGame = (g) => (loads[g] ||= import(`./games/${GAMES[g].file}.js?v=416`).catch((e) => { delete loads[g]; throw e; }));
const QUIT = {
  afk: ['⏰ 太久沒出手，比賽結束了', '⏰ You took too long, so the match ended'],
  slow: ['🎮 對方好久沒動靜，比賽結束（不算輸贏）', '🎮 Your friend stopped responding. Match over (no result).'],
  gone: ['🎮 對方離開了，比賽結束（不算輸贏）', '🎮 Your friend left. Match over (no result).'],
  left: ['🎮 對方離開了', '🎮 Your friend left'],
  quit: ['🎮 比賽結束', '🎮 Match ended'],
  noshow: ['🎮 對方沒有進來，比賽取消', '🎮 Your friend did not join. Match cancelled.'],
  load: ['🎮 比賽沒有載入，請再試一次', '🎮 The game did not load. Please try again.'],
  venue: ['🎮 找不到場地，比賽取消', '🎮 No court found. Match cancelled.'],
};

// 邀請卡、等回覆、比完的結果都畫在這張卡片上（畫面上方中間）
const box = document.createElement('div'); box.id = 'matchCard'; box.hidden = true; document.body.appendChild(box);
box.addEventListener('keydown', (e) => e.stopPropagation());

/* net：MatchNet（或 match-bot.js 的假網路）
   host：online.js 給的 { near(公尺) 旁邊的人, name(uid), at(uid) 站在哪裡, pin(uid, 位置)/unpin(uid) 把對手釘在比賽位置, body(uid) 對手的方塊人,
                         refresh() 重畫下方小列, menu('match') 打開選單, cfg() 管理員設定, hidden() 我隱藏了嗎, accept() 我接受邀請嗎 } */
export function initMatch({ net, host }) {
  const me = net.me.uid;
  let phase = 'idle';                 // idle｜ask 我邀請了、等回覆｜card 有人邀請我｜join 答應了、進場中｜game 比賽中（含倒數、結果）
  let near = [], nearKey = '', sent = null, inv = null, cur = null, noRules = false;
  const declined = new Map();         // uid → 對方不方便的時間
  const closed = () => host.cfg()?.match === false || noRules;
  const setPhase = (p) => { phase = p; scan(); host.refresh(); };

  /* ---- 旁邊有誰（每 0.4 秒看一次；有變才重畫下方的按鈕） ---- */
  function scan() {
    near = phase === 'idle' && !closed() && mode !== 'bird' && !busyNow() && !host.hidden() ? host.near(NEAR) : [];
    const key = near.map((p) => p.uid + p.n).join(',');
    if (key !== nearKey) { nearKey = key; host.refresh(); }
  }
  const scanT = setInterval(scan, 400);
  const onKey = (e) => {
    if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (near.length) host.menu('match');
  };
  addEventListener('keydown', onKey);

  /* ---- 下方小列的按鈕、選單（online.js 畫）：旁邊只有一個人就直接列比賽；好幾個人先選人、再選比賽 ---- */
  let menuFor = '';
  const button = (open) => {
    if (!open) menuFor = '';
    return near.length ? `<button class="iconbtn m ${open ? 'on' : ''}" data-m="match">🎮 ${near.length === 1 ? T(`找${esc(near[0].n)}玩`, `Play with ${esc(near[0].n)}`) : T('找同學玩', 'Play a game')}<kbd class="kb">G</kbd></button>` : '';
  };
  const menu = () => {
    const p = near.length === 1 ? near[0] : near.find((x) => x.uid === menuFor);
    if (!p) return near.slice(0, 4).map((q) => `<button data-mp="${esc(q.uid)}">${q.r === 't' ? '🧑‍🏫' : '🙂'} ${esc(q.n)}</button>`);
    return [...(near.length > 1 ? [`<button data-mp="">⬅️ ${T('換人', 'Back')}</button>`] : []),
      ...MENU.map((g) => `<button data-mx="${esc(p.uid)}|${g}">${GAMES[g].icon} ${T(`邀請${esc(p.n)}${GAMES[g].ask[0]}`, `Invite ${esc(p.n)} to ${GAMES[g].ask[1]}`)}</button>`)];
  };
  const menuPerson = (uid) => { menuFor = String(uid || ''); };

  /* ---- 卡片 ---- */
  let cardT = 0;
  const left = (t0) => Math.max(0, Math.ceil((INV_WAIT - (Date.now() - t0)) / 1000));
  function draw() {
    clearInterval(cardT); cardT = 0;
    if (phase === 'ask' && sent) {
      box.innerHTML = `<div class="hd">⏳ ${T(`等 <b>${esc(sent.n)}</b> 回覆…`, `Waiting for <b>${esc(sent.n)}</b>…`)}</div><p>${T(`邀請一起 ${gameName(sent.g)}`, `Invited to ${gameName(sent.g)}`)}</p><div class="tm"><i></i></div><div class="btns"><button data-a="cancel">${T('取消', 'Cancel')}</button></div>`;
    } else if (phase === 'card' && inv) {
      box.innerHTML = `<div class="hd">🎮 ${T(`<b>${esc(inv.n)}</b> 邀請你一起 ${gameName(inv.g)}！`, `<b>${esc(inv.n)}</b> invites you to ${gameName(inv.g)}!`)}</div><div class="tm"><i></i></div><div class="btns"><button class="go" data-a="yes">${T('好啊！', 'Sure!')}</button><button data-a="no">${T('下次吧', 'Not now')}</button></div>`;
    } else if (cur?.step === 'result') {
      const r = cur.last, op = cur.oppP?.r > cur.round, wait = cur.myR > cur.round, name = esc(cur.name);
      box.innerHTML = `<div class="big">🤝 ${T('好比賽！', 'Good game!')}</div>`
        + `<p class="res">${r.coop ? r.coop : r.me > r.them ? T('🏆 你贏了這一局！', '🏆 You won this round!') : r.me < r.them ? T(`${name}贏了這一局`, `${name} won this round`) : T('平手！', 'A tie!')}　${r.note || r.coop ? '' : `<b>${r.me}：${r.them}</b>`}</p>`
        + (r.note ? `<p>${r.note}</p>` : '')
        + (op && !wait ? `<p>${T(`${name}想再比一局！`, `${name} wants a rematch!`)}</p>` : '')
        + `<div class="btns"><button class="go" data-a="again" ${wait ? 'disabled' : ''}>${wait ? T('等對方按…', 'Waiting…') : T('🤝 再比一局', '🤝 Rematch')}</button><button data-a="leave">${T('離開', 'Leave')}</button></div>`;
    } else { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const t0 = phase === 'ask' ? sent.t0 : phase === 'card' ? inv.t0 : 0;
    if (!t0) return;
    const bar = box.querySelector('.tm i');
    const upd = () => {
      bar.style.width = `${Math.max(0, 100 - (Date.now() - t0) / INV_WAIT * 100)}%`; bar.textContent = '';
      bar.parentElement.dataset.s = left(t0);
      if (Date.now() - t0 < INV_WAIT) return;
      if (phase === 'ask') { net.cancel(); sent = null; toast(T('🎮 對方沒有回覆', '🎮 No answer')); setPhase('idle'); draw(); }
      else if (phase === 'card') { net.decline(inv.from); inv = null; setPhase('idle'); draw(); }
    };
    upd(); cardT = setInterval(upd, 200);
  }
  box.onclick = (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return; b.blur();
    ({ cancel, yes, no, again, leave: () => finish('') })[b.dataset.a]?.();
  };

  /* ---- 邀請別人 ---- */
  async function pick(v) {
    const [uid, g] = String(v).split('|'), p = near.find((x) => x.uid === uid);
    if (!p || !GAMES[g] || phase !== 'idle') return;
    if (Date.now() - (declined.get(uid) || 0) < AGAIN_MS) { toast(T('🎮 對方剛剛不方便，過一分鐘再邀請', '🎮 They were busy just now. Try again in a minute.')); return; }
    sent = { uid, g, n: p.n, t0: Date.now() }; setPhase('ask');
    const r = await net.invite(uid, g, p.n, reply);
    if (!r) { if (phase === 'ask') draw(); return; }
    sent = null; setPhase('idle');
    toast(r === 'wait' ? T('🎮 等幾秒再邀請', '🎮 Wait a few seconds before inviting again') : T('🎮 現在送不出去邀請，等一下再試', '🎮 Could not send the invite. Try again later.'));
  }
  function cancel() { if (phase !== 'ask') return; net.cancel(); sent = null; setPhase('idle'); draw(); }
  async function reply(st, id) {
    const s = sent; if (!s || phase !== 'ask') return;
    sent = null;
    if (st !== 'ok') { declined.set(s.uid, Date.now()); toast(T('🎮 對方現在不方便', '🎮 They can’t play right now')); setPhase('idle'); draw(); return; }
    begin(id, 'a', s.uid, s.n, s.g, null);
  }

  /* ---- 別人邀請我 ---- */
  net.listen({
    invite(from, v) {
      const n = host.name(from), old = !v.t || Math.abs(net.now() - v.t) > INV_OLD;
      if (!n || old || !GAMES[v.g] || phase !== 'idle' || !host.accept() || closed() || busyNow() || host.hidden()) { net.decline(from); return; }
      inv = { from, g: v.g, n, t0: Date.now() }; setPhase('card'); draw();
    },
    gone(from) { if (phase === 'card' && inv?.from === from) { inv = null; toast(T('🎮 邀請取消了', '🎮 The invite was cancelled')); setPhase('idle'); draw(); } },
    error() { noRules = true; scan(); },
  });
  function no() { if (phase !== 'card') return; net.decline(inv.from); inv = null; setPhase('idle'); draw(); }
  async function yes() {
    const c = inv; if (phase !== 'card' || !c) return;
    inv = null; setPhase('join'); draw();
    let mod; try { mod = await loadGame(c.g); } catch (e) { console.warn('比賽沒有載入', e); net.decline(c.from); toast(T(...QUIT.load)); setPhase('idle'); return; }
    const places = mod.venues({ f: player.floor, x: player.x, z: player.z, opp: host.at(c.from) }, c.g);
    if (!places.length && GAMES[c.g].mini) { net.decline(c.from); toast(T('🎮 這裡太擠了，走到空一點的地方再玩', '🎮 Too crowded here. Move somewhere with more room.')); setPhase('idle'); return; }
    const r = await net.accept(c.from, c.g, places);
    if (r === 'gone' || r === 'full') {
      if (r === 'full') net.decline(c.from);
      toast(r === 'full' ? T('🎮 場地都有人在用，等一下再來', '🎮 All the courts are busy. Try again later.') : T('🎮 邀請已經取消了', '🎮 The invite was cancelled'));
      setPhase('idle'); return;
    }
    begin(r.id, 'b', c.from, c.n, c.g, r.v);
  }

  /* ---- 比賽 ---- */
  async function begin(id, role, opp, name, g, v) {
    const c = cur = { id, role, opp, name, g, v, m: null, ctl: null, mod: null, step: 'ready', round: 0, myR: 0, oppP: null, last: null, readyT: 0, go: 0, goR: 0,
      home: { f: player.floor, x: player.x, z: player.z, yaw: player.yaw } };
    gameState.duel = { match: true, quit: () => finish(T(...QUIT.quit)) };
    setPhase('game');
    try { c.mod = await loadGame(g); } catch (e) { console.warn('比賽沒有載入', e); if (cur === c) finish(T(...QUIT.load)); return; }
    if (cur !== c) return;
    c.readyT = setTimeout(() => { if (cur === c && !c.round) finish(T(...QUIT.noshow)); }, READY_SEC * 1000);
    await net.join(id, v, { data: (val) => data(c, val), gone: () => { if (cur === c) finish(T(...(c.step === 'result' ? QUIT.left : QUIT.gone))); } });
  }
  function data(c, val) {
    if (cur !== c) return;
    if (!c.m) {
      const ok = val.g === c.g && (c.role === 'a' ? val.a === me && val.b === c.opp : val.b === me && val.a === c.opp);
      if (!ok) { finish(T(...QUIT.quit)); return; }
      c.m = val; c.v = val.v;
      c.ctl = c.mod.start({
        m: val, role: c.role, name: c.name, g: c.g,
        // 一局裡送的狀態都帶著局數；邀請的人也一直帶著這局的開始時間（整格蓋掉，才不會被洗掉）
        send: (st) => net.send(c.id, { ...st, r: c.round, ...(c.role === 'a' && c.goR === c.round ? { go: c.go } : {}) }),
        done: (res) => roundDone(c, res),
        quit: (why) => { if (cur === c) finish(T(...(QUIT[why] || QUIT.quit))); },
        pin: (p) => host.pin(c.opp, p),          // p：{ x, z, yaw, h 離地高度, pitch 往前趴／往後倒, roll, fit 換衣服（泳裝） }，可以每格直接改 p 裡的數字
        body: () => host.body(c.opp),
        now: () => net.now(),                    // 伺服器時間（毫秒）：兩台電腦一樣
      });
      if (!c.ctl) { finish(T(...QUIT.venue)); return; }
      toast(c.ctl.intro());
      c.ctl.prepare(1);                                  // 先站到場地上（對方還沒進來也先過去），站著等
      hold(T(`${GAMES[c.g].icon} 等${esc(c.name)}進場…`, `${GAMES[c.g].icon} Waiting for ${esc(c.name)}…`));
      c.myR = 1; net.send(c.id, { r: 1 });
    }
    c.oppP = val.p?.[c.opp] || null;
    if (c.myR > c.round && c.oppP?.r === c.myR && c.step !== 'count') ready(c);
    else if (c.step === 'play' && c.oppP?.r === c.round) c.ctl.data(c.oppP);
    else if (c.step === 'result') draw();
  }
  // 兩邊都準備好了：邀請的人定開始時間（伺服器時間），被邀請的人照著那個時間倒數
  function ready(c) {
    let go = c.oppP?.go;
    if (c.role === 'a') {
      if (c.goR !== c.myR) { c.go = net.now() + GO_MS; c.goR = c.myR; net.send(c.id, { r: c.myR, go: c.go }); }
      go = c.go;
    } else if (typeof go !== 'number' || Math.abs(go - net.now()) > 15000) return;   // 還沒收到開始時間（或時間怪怪的）：等下一次資料
    countdown(c, go);
  }
  function countdown(c, go) {
    clearTimeout(c.readyT);
    c.step = 'count'; c.round = c.myR; draw();
    const who = c.ctl.prepare(c.round), icon = GAMES[c.g].icon;
    act.busy = {
      label: '',
      tick(dt) {
        if (cur !== c) return;
        const left = (go - net.now()) / 1000;
        c.ctl.wait?.(dt, left);                  // 倒數的時候遊戲自己要動的（拔河：嗶聲）
        this.label = left > 0 ? `${icon} ${who}　<b>${Math.max(1, Math.min(3, Math.ceil(left)))}</b>` : T('開始！', 'Go!');
        if (left > 0) return;
        act.busy = null; c.step = 'play';
        if (c.oppP?.r === c.round) c.ctl.data(c.oppP);
        c.ctl.begin(go);
      },
      cam: c.ctl.cam,
    };
  }
  // 等的時候站在原地（不能走開、按 F 也不會變成自己投籃）；cam：遊戲自己的鏡頭（游泳）
  const hold = (label, cam) => { act.busy = { label, tick() {}, ...(cam ? { cam } : {}) }; };
  function roundDone(c, res) {
    if (cur !== c) return;
    c.step = 'result'; c.last = res; hold('', c.ctl?.cam);
    try { localStorage.setItem(PLAYED_KEY, String((+localStorage.getItem(PLAYED_KEY) || 0) + 1)); } catch { /* 私密模式 */ }
    draw();
  }
  function again() {
    const c = cur; if (!c || c.step !== 'result' || c.myR > c.round) return;
    c.myR = c.round + 1; net.send(c.id, { r: c.myR }); draw();
    if (c.oppP?.r === c.myR) ready(c);
  }
  function finish(msg) {
    const c = cur; if (!c) return;
    cur = null;
    clearTimeout(c.readyT);
    c.ctl?.stop();
    host.unpin(c.opp);
    if (gameState.duel?.match) gameState.duel = null;
    act.busy = null; powerBox.hidden = true; ball.visible = false; resetPose();
    placeAt(c.home.f, c.home.x, c.home.z, c.home.yaw);
    // 紀錄（給管理員看）：只有被邀請的人記，才不會記兩次
    const log = c.role === 'b' && c.m ? { g: c.g, o: c.name, ...(c.last ? { r: `${c.last.me}:${c.last.them}` } : {}) } : null;
    net.end(c.id, c.v, log);
    if (msg) toast(msg);
    setPhase('idle'); draw();
  }

  return {
    button, menu, menuPerson, pick,
    /** 離開「同學在線上」：比賽結束、邀請取消、不再收邀請 */
    stop() {
      if (phase === 'ask') net.cancel();
      if (phase === 'card' && inv) net.decline(inv.from);
      sent = inv = null;
      finish(cur ? T(...QUIT.quit) : '');
      net.stop(); clearInterval(scanT); clearInterval(cardT); removeEventListener('keydown', onKey);
      phase = 'idle'; near = []; box.hidden = true;
    },
    get playing() { return !!cur; },
  };
}

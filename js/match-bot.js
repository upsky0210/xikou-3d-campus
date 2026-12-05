/* ---------------- 找同學比賽：本機測試用的假網路（網址 ?onlinedemo=1&matchbot，只在 localhost） ----------------
   跟 MatchNet（match-net.js）一樣的函式，對面是一個假同學「陳小華」，每次回應都故意延遲 0.15～0.4 秒。
   在主控台用 __matchBot 控制：
     __matchBot.mode = 'accept'｜'decline'｜'ignore'   我邀請他時：答應（預設）／說下次吧／不理（15 秒後取消）
     __matchBot.inviteMe()                            他邀請我
     __matchBot.leave()                               比賽中他離開（跟斷線一樣）
     __matchBot.log                                   會寫進管理員紀錄的東西 */
import { GAMES, INV_GAP } from './match-net.js?v=372';

const lag = () => 150 + Math.random() * 250;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = (g) => import(`./games/${GAMES[g].file}.js?v=372`);

export class BotNet {
  /* me：{ uid, n }；bot：{ uid, n, at() 假同學站哪裡 { f, x, z } } */
  constructor({ me, bot }) {
    Object.assign(this, { me, bot, mode: 'accept', log: [], sent: null, lastInv: 0, inv: null, m: null, id: null, mod: null, on: null, jon: null, timer: 0 });
  }
  now() { return Date.now(); }
  listen(on) { this.on = on; }
  stop() { this.on = null; }
  async invite(to, g, toName, cb) {
    if (this.sent) return 'busy';
    if (Date.now() - this.lastInv < INV_GAP) return 'wait';
    if (to !== this.bot.uid) return 'fail';                     // 只有假同學會回應（其他走來走去的假人當作沒加入）
    this.lastInv = Date.now(); this.log.push(['i_' + g, toName]);
    const sent = this.sent = { to, g }, mode = this.mode;
    if (mode !== 'ignore') setTimeout(async () => {
      if (this.sent !== sent) return;
      this.sent = null;
      if (mode === 'decline') { cb('gone'); return; }
      this.mod = await load(g);
      this.newMatch(this.me.uid, this.bot.uid, g, this.mod.venues(this.bot.at())[0]);
      this.log.push(['s_' + g]);
      cb('ok', this.id);
    }, 1200 + Math.random() * 1200);
    return '';
  }
  newMatch(a, b, g, v) { this.id = `${this.bot.uid}_${Date.now().toString(36)}`; this.m = { a, b, g, s: 1, v, t: Date.now(), p: {} }; }
  clearSent() { this.sent = null; }
  cancel() { this.sent = null; }
  decline(from) { if (this.inv === from) this.inv = null; return Promise.resolve(); }
  async accept(from, g, venues) {
    await sleep(lag());
    if (this.inv !== from || !venues.length) return this.inv !== from ? 'gone' : 'full';
    this.inv = null; this.mod = await load(g);
    this.newMatch(from, this.me.uid, g, venues[0]);
    this.log.push(['s_' + g]);
    return { id: this.id, ...structuredClone(this.m) };
  }
  async join(id, v, on) {
    if (id !== this.id || !this.m) { setTimeout(() => on.gone(), lag()); return; }
    this.jon = on; this.emit();
  }
  emit() {
    const m = this.m && structuredClone(this.m), on = this.jon;
    setTimeout(() => { if (on && on === this.jon && m) on.data(m); }, lag());
  }
  send(id, st) {
    if (this.m && id === this.id) { this.m.p[this.me.uid] = { ...st }; this.emit(); this.think(); }
    return Promise.resolve();
  }
  // 假同學想下一步：我進場、按「再比一局」他就跟著；輪到他就照遊戲的 botMove 出手
  think() {
    clearTimeout(this.timer);
    const m = this.m; if (!m) return;
    const mine = m.p[this.me.uid] || {}, his = m.p[this.bot.uid] || {}, role = m.a === this.bot.uid ? 'a' : 'b';
    let mv = null;
    if ((mine.r || 0) > (his.r || 0)) mv = { after: 1200, p: { r: mine.r } };
    else if (mine.r && mine.r === his.r) { const x = this.mod.botMove(his.r, role, mine, his); if (x) mv = { after: x.after, p: { ...x.p, r: his.r } }; }
    if (!mv) return;
    this.timer = setTimeout(() => { if (this.m !== m) return; m.p[this.bot.uid] = mv.p; this.emit(); this.think(); }, mv.after);
  }
  async end(id, v, log) {
    if (log) this.log.push(['e_' + log.g, log.o, log.r]);
    clearTimeout(this.timer); this.m = null; this.jon = null;
  }
  /* ---- 控制假同學 ---- */
  inviteMe(g = 'shoot') {
    const t = Date.now(); this.inv = this.bot.uid;
    this.on?.invite(this.bot.uid, { g, t });
    setTimeout(() => { if (this.inv === this.bot.uid) { this.inv = null; this.on?.gone(this.bot.uid); } }, 15000);
  }
  leave() {
    clearTimeout(this.timer);
    const on = this.jon; this.m = null; this.jon = null;
    if (on) setTimeout(() => on.gone(), lag());
  }
}

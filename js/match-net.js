/* ---------------- 找同學比賽（一對一）：連線核心（不碰畫面，畫面在 match.js） ----------------
   Firebase Realtime Database（跟「同學在線上」同一個）。資料、誰能讀寫見 tools/make-database-rules.mjs：
     online/inv/{被邀請的人}/{邀請的人}  { g 比賽, t 時間, ok 比賽編號（答應時填） }
     online/it/{uid}                     上一次送邀請的時間（規則：至少隔 8 秒）
     online/match/{編號}                 { a 邀請的人, b 被邀請的人, g, s 亂數種子, v 場地, t, p: { uid: 即時狀態 } }
     online/venue/{場地}                 比賽編號（一個場地同時一場）
   原則：每個人只寫自己那一格；斷線時伺服器自動刪掉邀請、比賽、場地（onDisconnect），不留比賽過程。
   本機測試用的假網路在 match-bot.js（一樣的函式）。 */
export const GAMES = {                                  // 代號要跟規則的 GAMES 一樣；file＝js/games/ 裡的檔名
  shoot: { icon: '🏀', zh: '投籃比賽', en: 'Shootout', ask: ['比投籃', 'a shootout'], file: 'match-shoot' },   // ask：選單上「邀請○○比投籃」
  tug: { icon: '🪢', zh: '拔河比賽', en: 'Tug of war', ask: ['比拔河', 'a tug of war'], file: 'match-tug' },
  swim: { icon: '🏊', zh: '游泳比賽', en: 'Swim race', ask: ['比游泳', 'a swim race'], file: 'match-swim' },
  bad: { icon: '🏸', zh: '羽球對打', en: 'Badminton', ask: ['打羽球', 'play badminton'], file: 'match-rally' },
  pp: { icon: '🏓', zh: '桌球對打', en: 'Table tennis', ask: ['打桌球', 'play table tennis'], file: 'match-rally' },
  // 原地就能玩的小遊戲（不用場地、不會傳送走）；draft＝題目還沒審過，只有本機看得到
  rps: { icon: '✂️', zh: '剪刀石頭布', en: 'Rock-paper-scissors', ask: ['猜拳', 'rock-paper-scissors'], file: 'match-mini', mini: true },
  look: { icon: '👉', zh: '看這邊', en: 'Look this way', ask: ['玩看這邊', 'Look this way'], file: 'match-mini', mini: true },
  heart: { icon: '💕', zh: '默契大考驗', en: 'Mind meld', ask: ['玩默契大考驗', 'Mind meld'], file: 'match-mini', mini: true, draft: true },
  bomb: { icon: '💣', zh: '終極密碼', en: 'Number bomb', ask: ['玩終極密碼', 'Number bomb'], file: 'match-mini', mini: true },
};
export const INV_WAIT = 15000;                          // 邀請等多久沒回就取消
export const INV_GAP = 10000;                           // 兩次邀請至少隔幾毫秒（規則是 8000，留一點誤差）
export const INV_OLD = 30000;                           // 收到的邀請超過這麼久就不理（剛連上時留在那裡的）
const ID_OK = /^[A-Za-z0-9_-]{6,64}$/;

/* D：firebase-database 的函式；db；me：{ uid, n }；now()：伺服器時間；floor()：自己在哪一層（紀錄用） */
export class MatchNet {
  constructor({ D, db, me, now, floor }) {
    Object.assign(this, { D, db, me, now, floor });
    this.offs = []; this.sent = null; this.lastInv = 0; this.cur = null;
  }
  ref(p) { return this.D.ref(this.db, p); }
  ts() { return this.D.serverTimestamp(); }
  logRow(k, o, r) {
    const row = { u: this.me.uid, n: this.me.n, k, f: this.floor(), t: this.ts() };
    if (o) row.o = String(o).slice(0, 40);
    if (r) row.r = r;
    return { [`log/${this.now()}_${this.me.uid}`]: row };
  }
  /** 開始收邀請：on.invite(from, { g, t })、on.gone(from)（對方取消、或被我拒絕）、on.error() 規則還沒貼（讀不到） */
  listen(on) {
    this.stop();
    const { D } = this, r = this.ref(`online/inv/${this.me.uid}`);
    const err = () => on.error?.();
    this.offs.push(
      D.onChildAdded(r, (s) => { const v = s.val(); if (v && !v.ok) on.invite(s.key, v); }, err),
      D.onChildRemoved(r, (s) => on.gone?.(s.key), err),
    );
  }
  stop() { this.offs.splice(0).forEach((f) => f()); }
  /** 送邀請；cb('ok', 比賽編號)｜cb('gone') 對方拒絕或取消。回傳 '' 送出了｜'wait' 太快｜'busy' 已經在等別人｜'fail' 被規則擋住 */
  async invite(to, g, toName, cb) {
    if (this.sent) return 'busy';
    if (Date.now() - this.lastInv < INV_GAP) return 'wait';
    const { D, me } = this, path = `online/inv/${to}/${me.uid}`;
    this.lastInv = Date.now();
    try {
      await D.onDisconnect(this.ref(path)).remove();
      await D.update(this.ref('online'), { [`inv/${to}/${me.uid}`]: { g, t: this.ts() }, [`it/${me.uid}`]: this.ts(), ...this.logRow(`i_${g}`, toName) });
    } catch (e) {
      console.warn('邀請沒有送出', e); D.onDisconnect(this.ref(path)).cancel().catch(() => {});
      return 'fail';
    }
    let seen = false;
    const sent = this.sent = { to, g, off: null };
    sent.off = D.onValue(this.ref(path), (s) => {
      const v = s.val();
      if (this.sent !== sent) return;
      if (v) { seen = true; if (v.ok && ID_OK.test(v.ok)) { this.clearSent(true); cb('ok', v.ok); } return; }
      if (seen) { this.clearSent(false); cb('gone'); }
    }, () => { if (this.sent === sent) { this.clearSent(false); cb('gone'); } });
    return '';
  }
  // 不再等回覆；remove＝把邀請刪掉（答應了：比賽已經建好，邀請可以清掉；取消：對方的邀請卡也會消失）
  clearSent(remove = true) {
    const s = this.sent; if (!s) return;
    this.sent = null; s.off?.();
    const r = this.ref(`online/inv/${s.to}/${this.me.uid}`);
    this.D.onDisconnect(r).cancel().catch(() => {});
    if (remove) this.D.set(r, null).catch(() => {});
  }
  cancel() { this.clearSent(true); }
  decline(from) { return this.D.set(this.ref(`online/inv/${this.me.uid}/${from}`), null).catch(() => {}); }
  /** 答應邀請：照 venues（場地代號，排好優先順序）找一個空的，建立比賽。回傳比賽資料｜'gone' 邀請已經不在｜'full' 場地都滿了 */
  async accept(from, g, venues) {
    const { D, me } = this;
    let taken = {};
    try { taken = (await D.get(this.ref('online/venue'))).val() || {}; } catch (e) { console.warn('讀不到場地', e); }
    for (const v of venues) {
      if (taken[v]) continue;
      const id = `${me.uid.slice(0, 28)}_${Date.now().toString(36)}`, s = Math.floor(Math.random() * 1e9);
      const m = { a: from, b: me.uid, g, s, v, t: this.ts() };
      try {
        await D.update(this.ref('online'), { [`match/${id}`]: m, [`venue/${v}`]: id, [`inv/${me.uid}/${from}/ok`]: id, ...this.logRow(`s_${g}`, null) });
        return { id, ...m, t: this.now() };
      } catch (e) {
        console.warn('建立比賽失敗', v, e);
        let still = false; try { still = (await D.get(this.ref(`online/inv/${me.uid}/${from}`))).exists(); } catch { /* 讀不到就當不在 */ }
        if (!still) return 'gone';
      }
    }
    return 'full';
  }
  /** 進入比賽（兩邊都要）：on.data(整場資料)、on.gone() 比賽被刪掉（對方離開、斷線）。v 場地：邀請的人還不知道就給 null（收到比賽資料再補） */
  async join(id, v, on) {
    const { D } = this;
    this.leaveWatch();
    const cur = this.cur = { id, v, off: null, done: false };
    const guard = (p) => D.onDisconnect(this.ref(p)).remove().catch((e) => console.warn('斷線清除沒有設好', p, e));
    await Promise.all([v && guard(`online/venue/${v}`), guard(`online/match/${id}`)]);
    let seen = false;
    cur.off = D.onValue(this.ref(`online/match/${id}`), (s) => {
      if (this.cur !== cur || cur.done) return;
      const val = s.val();
      if (val) { seen = true; if (!cur.v && typeof val.v === 'string') { cur.v = val.v; guard(`online/venue/${val.v}`); } on.data(val); return; }
      if (seen) { cur.done = true; on.gone(); }
    }, () => { if (this.cur === cur && !cur.done) { cur.done = true; on.gone(); } });
  }
  leaveWatch() { const c = this.cur; if (c) { c.done = true; c.off?.(); } this.cur = null; }
  /** 自己的即時狀態（整個蓋掉）：只能一層、數字／是非／短字串 */
  send(id, st) { return this.D.set(this.ref(`online/match/${id}/p/${this.me.uid}`), st).catch((e) => console.warn('狀態沒有送出', e)); }
  /** 比完、離開：整場刪掉、放掉場地；log：{ g, o 對手名字, r 比分 }（只有被邀請的人記，才不會記兩次） */
  async end(id, v, log) {
    const { D } = this;
    this.leaveWatch();
    const row = log ? this.logRow(`e_${log.g}`, log.o, log.r) : {};
    try { await D.update(this.ref('online'), { ...(v ? { [`venue/${v}`]: null } : {}), [`match/${id}`]: null, ...row }); } catch {
      // 對方已經先刪掉比賽了（刪不存在的東西會被規則擋）：紀錄、場地分開清
      if (log) await D.update(this.ref('online'), row).catch((e) => console.debug('比賽紀錄沒有寫入', e));
      if (v) await D.set(this.ref(`online/venue/${v}`), null).catch(() => {});
    }
    if (v) D.onDisconnect(this.ref(`online/venue/${v}`)).cancel().catch(() => {});
    D.onDisconnect(this.ref(`online/match/${id}`)).cancel().catch(() => {});
  }
}

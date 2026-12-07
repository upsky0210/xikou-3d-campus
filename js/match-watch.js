/* ---------------- 找同學比賽：觀戰 ----------------
   走到別人正在比賽的場地旁邊（同一層、25 公尺內）：場地上方出現比分看板；羽球、桌球看得到球飛來飛去，投籃看得到每一球投出去。
   資料：online/venue（場地 → 比賽編號；在線上的人都讀得到）→ 只有旁邊的場地才去讀那一場（online/match/{編號}），最多同時看 2 場。
   自己在比賽的時候不看別人的。每種比賽的 where(場地)、board(比賽, 名字) 看板文字、watch(比賽, 時間) 畫球，寫在 js/games/match-*.js。
   src：{ now() 伺服器時間, venues(cb) 回傳「不看了」, match(編號, cb) 回傳「不看了」}（本機測試：online.js matchDemo 的假資料） */
import { T, player, scene, makeLabel, frameHooks, mode } from './app.js?v=377';
import { GAMES } from './match-net.js?v=377';

const NEAR = 25, MAX = 2;
const loads = {};
const loadGame = (g) => (loads[g] ||= import(`./games/${GAMES[g].file}.js?v=377`).catch((e) => { delete loads[g]; throw e; }));

/* host：{ name(uid) 名字 }；busy()：我自己在比賽嗎 */
export function initWatch({ src, host, busy }) {
  let venues = {}, stopped = false, running = false;
  const on = new Map();                     // 場地 → { id, mod, w 位置, m 比賽資料, text, label, view, off }
  const offV = src.venues((v) => { venues = v && typeof v === 'object' ? v : {}; });
  const nameOf = (uid) => String(host.name(uid) || T('同學', 'Friend')).slice(0, 12);

  async function update() {
    if (stopped || running) return;
    running = true;
    try {
      const want = [];
      if (!busy() && mode !== 'bird') {
        for (const [v, id] of Object.entries(venues)) {
          const g = v.split('_')[0];
          if (!GAMES[g] || typeof id !== 'string') continue;
          let mod; try { mod = await loadGame(g); } catch { continue; }
          const w = mod.where?.(v);
          if (!w || w.f !== player.floor) continue;
          const d = Math.hypot(w.x - player.x, w.z - player.z);
          if (d <= NEAR) want.push({ v, id, mod, w, d });
        }
      }
      want.sort((a, b) => a.d - b.d); want.length = Math.min(want.length, MAX);
      if (stopped) return;
      for (const [v, o] of on) if (!want.some((x) => x.v === v && x.id === o.id)) drop(v);
      for (const x of want) if (!on.has(x.v)) add(x);
    } finally { running = false; }
  }
  function add({ v, id, mod, w }) {
    const o = { id, mod, w, m: null, text: '', label: null, view: null, off: null };
    on.set(v, o);
    o.off = src.match(id, (m) => {
      if (on.get(v) !== o) return;
      if (!m || m.v !== v || !m.p) { o.m = null; o.view?.stop(); o.view = null; sign(o); return; }   // 比完了、還沒開始
      o.m = m;
      if (!o.view && mod.watch) o.view = mod.watch(m, src.now);
      else o.view?.data(m);
      sign(o);
    });
  }
  const unLabel = (o) => { if (!o.label) return; scene.remove(o.label); o.label.material.map?.dispose(); o.label.material.dispose(); o.label = null; };
  function drop(v) {
    const o = on.get(v); if (!o) return;
    on.delete(v); o.off?.(); o.view?.stop(); unLabel(o);
  }
  // 比分看板：文字有變才重畫
  function sign(o) {
    const text = o.m ? o.mod.board(o.m, nameOf) : '';
    if (text === o.text) return;
    o.text = text; unLabel(o);
    if (!text) return;
    o.label = makeLabel(text, T('👀 觀戰中', '👀 Watching'), o.w.x, o.w.y, o.w.z, { bg: '#7a3fb0', h: 0.7 });
    scene.add(o.label);
  }
  const timer = setInterval(update, 1000);
  frameHooks.push((dt) => {
    if (stopped) return;
    for (const o of on.values()) {
      o.view?.tick(dt);
      if (o.label) o.label.visible = mode !== 'bird';
    }
  });
  return {
    stop() {
      stopped = true; clearInterval(timer); offV?.();
      for (const v of [...on.keys()]) drop(v);
    },
  };
}

/* ---------------- 任務・幸福徽章・模範生獎狀（docs/任務徽章規劃.md） ----------------
   只有登入的人看得到（auth.js 登入成功後載入）。訪客不會載入這個檔案。
   - 手上同時有 3 個任務，做完一個補一個；任務沒有期限（只有電腦課才能玩的學生也不吃虧）
   - 每天最多算 3 個任務（不鼓勵在家一直玩）；沒有連續登入獎勵、不催促
   - 5 個任務 → 1 個幸福徽章；3 個徽章（15 個任務）→ 模範生獎狀（一人一張，可以下載成圖片）
   - 年級從學生信箱的學號算：前三碼是入學學年度（115 學年度：115 開頭一年級、110 開頭六年級），每年 8 月自動升一級
   紀錄存在 localStorage campus-quest（auth.js 會同步到雲端並合併）：
     { v: 1, cur: [任務 id…], done: { 任務 id: 完成時間 ISO }, cert: 拿到獎狀的時間 ISO 或 '' } */
import { NPCS, rooms, setQuestUI, refreshPassport, PANO_SPOTS, roomTitle } from './app.js?v=411';
import { makeGameInfo } from './game-info.js?v=411';
import { cleanName } from './online-net.js?v=411';

const KEY = 'campus-quest', PER_BADGE = 5, BADGES = 3, DAY_MAX = 3, HOLD = 3;

// 小遊戲任務：依年級（12-10 阿喵老師確認的表）。0 = 全年級
const GAMES_BY_GRADE = {
  0: ['words', 'listen', 'traffic', 'busquiz', 'blindquiz', 'healthqa', 'farm', 'library', 'nature', 'glider', 'notes'],
  1: ['zhuyin', 'tones', 'life', 'shapes', 'coins', 'pop', 'quickpick'],
  2: ['zhuyin', 'tones', 'life', 'shapes', 'coins', 'times', 'pop', 'quickpick'],
  3: ['add4', 'length', 'punct', 'arith', 'decimal', 'food6', 'twpuzzle', 'float', 'heat', 'recorder'],
  4: ['add4', 'length', 'punct', 'arith', 'decimal', 'food6', 'twpuzzle', 'float', 'heat', 'recorder'],
  5: ['factor', 'perim', 'rhetoric', 'fraction', 'units', 'history', 'geo', 'finance', 'prep', 'reply'],
  6: ['factor', 'perim', 'rhetoric', 'fraction', 'units', 'history', 'geo', 'finance', 'prep', 'reply'],
};
// 不是「答對幾題」的遊戲：自己訂達標標準（其他的都是「答對 8 成以上」）
const GOAL = {
  zhuyin: { min: 2, zh: '過 2 關以上', en: 'clear 2+ levels' },
  recorder: { min: 4, zh: '吹到第 4 關以上', en: 'reach level 4+' },
  shapes: { min: 2, zh: '拿到 2 顆星以上', en: 'get 2+ stars' },          // 成績是星星（最多 3 顆），不是答對幾題
};

/** 學年度（8 月開始新學年）；學號前三碼 → 年級，算不出來就是 0（老師、格式不同、已畢業） */
export function gradeOf(email, now = new Date()) {
  const m = /^(\d{3})\d+@st\.skps\.tp\.edu\.tw$/i.exec(String(email || ''));
  if (!m) return 0;
  const ay = now.getFullYear() - 1911 - (now.getMonth() < 7 ? 1 : 0), g = ay - +m[1] + 1;
  return g >= 1 && g <= 6 ? g : 0;
}

const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.v === 1) return { cur: [], done: {}, cert: '', ...o }; } catch { /* 壞掉當作沒有 */ } return { v: 1, cur: [], done: {}, cert: '' }; };
const today = () => new Date().toLocaleDateString('sv');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initQuest({ T, toast, user }) {
  const grade = gradeOf(user.email), name = cleanName(user.displayName) || T('同學', 'Student');
  const GAME_INFO = makeGameInfo(T);
  let q = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* 私密模式 */ } };

  /* ---- 任務池：id 永遠一樣（存在雲端），完成過的不會再出現 ---- */
  const kinderRe = /(白雲|太陽|星星|月亮|彩虹)班|幼兒園/;
  // 同名的老師很多（好幾位陳老師、林老師），名字後面加註記：林老師（一年一班）、陳老師（體育老師）
  const teacherTag = (n) => n.title ? `${n.name}（${n.title.replace(/導師$/, '')}）` : n.name;
  const pool = new Map();
  // 1. 小遊戲：要有老師在校園裡開放這個遊戲
  for (const g of new Set([...GAMES_BY_GRADE[0], ...(GAMES_BY_GRADE[grade] || [])])) {
    const info = GAME_INFO[g];
    const who = NPCS.find((n) => n.game === g && (!n.places || n.places.some((p) => p.game)));
    if (!info || !who) continue;
    const goal = GOAL[g] || { zh: '答對 8 成以上', en: 'get 80%+ correct' };
    pool.set(`g-${g}`, { kind: 'game', key: info[1], min: goal.min,
      text: () => T(`🎮 找${teacherTag(who)}玩「${info[0][0]}」，${goal.zh}`, `🎮 Play “${info[0][1]}” with ${teacherTag(who)} and ${goal.en}`) });
  }
  // 2. 找老師聊天（不含幼兒園）
  for (const n of NPCS) {
    if (!n.title || kinderRe.test(n.title) || !n.g) continue;
    pool.set(`n-${n.name}｜${n.title}`, { kind: 'meet', id: `${n.name}｜${n.title}`,
      text: () => T(`👋 去找${teacherTag(n)}打聲招呼`, `👋 Go say hi to ${teacherTag(n)}`) });
  }
  // 3. 走到某個處室、專科教室、大型空間（不含班級、幼兒園、儲藏室）
  for (const r of rooms) {
    if (r.hidden || !r.keys || !['office', 'special', 'hall', 'garden'].includes(r.type)) continue;
    if (kinderRe.test(r.display || r.name || '')) continue;
    pool.set(`r-${r.id}`, { kind: 'place', id: r.id,
      text: () => T(`🧭 走到「${r.display}」（${r.f.name}）`, `🧭 Walk to ${roomTitle(r)} (${r.f.id})`) });
  }
  // 4. 看 360° 實景
  for (const sp of PANO_SPOTS) pool.set(`p-${sp.id}`, { kind: 'pano', id: sp.id,
    text: () => T(`📷 看「${sp.zh}」的 360° 實景（按「📷 實景導覽」）`, `📷 Look at the 360° view of ${sp.en}`) });

  const doneCount = () => Object.keys(q.done).length;
  const doneToday = () => Object.values(q.done).filter((t) => new Date(t).toLocaleDateString('sv') === today()).length;
  const badges = () => Math.min(BADGES, Math.floor(doneCount() / PER_BADGE));
  const finished = () => doneCount() >= PER_BADGE * BADGES;

  // 補滿 3 個任務：小遊戲至少一個，其他從「找老師、走到某處、看實景」裡挑手上還沒有的種類
  function refill() {
    q.cur = q.cur.filter((id) => pool.has(id) && !q.done[id]);
    if (finished()) { q.cur = []; return; }
    while (q.cur.length < HOLD) {
      const have = q.cur.map((id) => pool.get(id).kind);
      const want = !have.includes('game') ? 'game' : shuffle(['meet', 'place', 'pano'].filter((k) => !have.includes(k)))[0] || 'game';
      const free = (k) => [...pool.entries()].filter(([id, t]) => t.kind === k && !q.done[id] && !q.cur.includes(id)).map(([id]) => id);
      const pick = shuffle(free(want))[0] || shuffle([...pool.keys()].filter((id) => !q.done[id] && !q.cur.includes(id)))[0];
      if (!pick) break;
      q.cur.push(pick);
    }
  }
  refill(); save();

  /* ---- 完成任務 ---- */
  let capNoted = false;
  function complete(id) {
    if (!q.cur.includes(id) || q.done[id]) return;
    if (doneToday() >= DAY_MAX) {
      if (!capNoted) { capNoted = true; toast(T('✅ 今天的 3 個任務都完成了！任務會留著，下次上電腦課再來挑戰～', '✅ You finished 3 tasks today! They’ll wait for you next time.')); }
      return;
    }
    const before = badges();
    q.done[id] = new Date().toISOString();
    q.cur = q.cur.filter((x) => x !== id);
    if (finished() && !q.cert) q.cert = q.done[id];
    refill(); save(); refreshPassport();
    const t = pool.get(id);
    if (q.cert && q.cert === q.done[id]) toast(T(`🏆 恭喜！集滿 3 個幸福徽章，拿到「模範生獎狀」！<br>打開 📒 護照就可以下載獎狀`, '🏆 Congratulations! You earned the Model Student Certificate!<br>Open 📒 Passport to download it.'));
    else if (badges() > before) toast(T(`🏅 得到第 ${badges()} 個幸福徽章！`, `🏅 You earned Happiness Badge #${badges()}!`));
    else toast(T(`✅ 任務完成：${t.text().replace(/^\S+\s/, '')}<br>再 ${PER_BADGE - doneCount() % PER_BADGE} 個任務換一個幸福徽章`, `✅ Task done! ${PER_BADGE - doneCount() % PER_BADGE} more for the next badge.`));
    if (doneToday() >= DAY_MAX && !finished()) setTimeout(() => toast(T('今天的任務到這裡囉，下次再來！', 'That’s all the tasks for today. See you next time!')), 4200);
  }
  const curOf = (kind, test) => q.cur.filter((id) => pool.get(id)?.kind === kind && test(pool.get(id)));
  addEventListener('campus:score', (e) => {
    const { key, score, total } = e.detail || {};
    for (const id of curOf('game', (t) => t.key === key)) {
      const t = pool.get(id), need = t.min ?? (total ? Math.ceil(total * 0.8) : 4);
      if (score >= need) complete(id);
    }
  });
  addEventListener('campus:meet', (e) => { for (const id of curOf('meet', (t) => t.id === e.detail)) complete(id); });
  addEventListener('campus:place', (e) => { for (const id of curOf('place', (t) => t.id === e.detail)) complete(id); });
  addEventListener('campus:pano', (e) => { for (const id of curOf('pano', (t) => t.id === e.detail)) complete(id); });
  // 雲端合併後（另一台電腦做過的）重新讀
  addEventListener('storage', (e) => { if (e.key === KEY) { q = load(); refill(); } });

  /* ---- 護照裡的「任務與徽章」 ---- */
  function section() {
    q = load(); refill();
    const n = doneCount(), b = badges();
    const cells = Array.from({ length: BADGES }, (_, i) => `<div class="pcell${i < b ? ' got' : ''}"><b>${i < b ? '🏅' : '⚪'}</b><small>${i < b ? T('幸福徽章', 'Happiness badge') : T(`還差 ${Math.min(PER_BADGE, (i + 1) * PER_BADGE - n)} 個任務`, `${Math.min(PER_BADGE, (i + 1) * PER_BADGE - n)} tasks to go`)}</small></div>`).join('');
    const tasks = q.cur.map((id) => `<li><b>${esc(pool.get(id).text())}</b></li>`).join('');
    const capped = doneToday() >= DAY_MAX && !finished();
    const cert = q.cert ? `<p class="note">${T(`🏆 ${new Date(q.cert).toLocaleDateString('zh-TW')} 拿到模範生獎狀！`, `🏆 Model Student Certificate earned on ${new Date(q.cert).toLocaleDateString('en-US')}!`)}</p><button class="qcert">${T('⬇️ 下載模範生獎狀', '⬇️ Download certificate')}</button>` : '';
    return `<section class="quest"><h3>${T('🏅 我的任務與幸福徽章', '🏅 My tasks & badges')}<span>${T(`完成 ${n} / ${PER_BADGE * BADGES}`, `${n} / ${PER_BADGE * BADGES} done`)}</span></h3>
      <div class="pbar"><i style="width:${Math.round(n / (PER_BADGE * BADGES) * 100)}%"></i></div>
      <div class="pgrid">${cells}</div>
      ${finished() ? '' : `<ul class="plist qlist">${tasks}</ul>`}
      <p class="note">${capped ? T('✅ 今天的 3 個任務完成了，下次再來！', '✅ Today’s 3 tasks are done. See you next time!')
        : finished() ? '' : T('每天最多完成 3 個任務；任務不會過期，下次來還在。5 個任務換 1 個幸福徽章，集滿 3 個拿模範生獎狀！', 'Up to 3 tasks a day; tasks never expire. 5 tasks = 1 badge; 3 badges = Model Student Certificate!')}</p>
      ${cert}</section>`;
  }
  setQuestUI(section, (e) => { if (e.target.closest('.qcert')) downloadCert(); });

  /* ---- 模範生獎狀（下載成 PNG） ---- */
  function downloadCert() {
    const W = 1600, H = 1131, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), F = '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
    c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#c9a227'; c.lineWidth = 28; c.strokeRect(34, 34, W - 68, H - 68);
    c.strokeStyle = '#c0392b'; c.lineWidth = 6; c.strokeRect(70, 70, W - 140, H - 140);
    for (const [x, y] of [[110, 110], [W - 110, 110], [110, H - 110], [W - 110, H - 110]]) { c.font = `54px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🍀', x, y); }
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#c0392b'; c.font = `900 120px ${F}`; c.fillText('模 範 生 獎 狀', W / 2, 260);
    c.font = `90px ${F}`; c.fillText('🏅🏅🏅', W / 2, 390);
    c.fillStyle = '#1d2733'; c.font = `900 76px ${F}`; c.fillText(`${name}　同學`, W / 2, 530);
    c.font = `500 46px ${F}`;
    const lines = ['在「溪口國小 3D 校園」中認真探索校園、', '熱心學習，完成 15 個任務、集滿 3 個幸福徽章，', '表現優良，特頒此狀，以資鼓勵。'];
    lines.forEach((t, i) => c.fillText(t, W / 2, 640 + i * 72));
    const d = new Date(q.cert || Date.now());
    c.font = `700 50px ${F}`; c.fillText('溪口國小', W / 2, 920);
    c.font = `500 40px ${F}`; c.fillText(`中華民國 ${d.getFullYear() - 1911} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`, W / 2, 990);
    const a = document.createElement('a'); a.download = `模範生獎狀-${name}.png`; a.href = cv.toDataURL('image/png'); a.click();
  }
}

/* ---------------- 跟同學原地玩的小遊戲：規則（純計算，不碰畫面；畫面在 match-mini.js） ----------------
   每個人只送一個字串，一步一個字；兩台電腦用同樣的字串算出同樣的結果。
     rps   剪刀石頭布：'0' 剪刀、'1' 石頭、'2' 布；先贏 2 次
     look  看這邊：先猜拳（'0'～'2'），贏的人指方向、輸的人轉頭（'u' 上 'd' 下 'l' 自己的左邊 'r' 自己的右邊）；轉到同一邊＝指的人贏，不同邊就重新猜拳
     heart 默契大考驗：5 題二選一（'0'／'1'）；一樣的題數就是默契，沒有輸贏
     bomb  終極密碼：輪流猜，一個字＝200＋猜的數字；猜中的人中炸彈 */
export const MAX_RPS = 15, MAX_LOOK = 40, HEART_N = 5, BOMB_MAX = 100;

// 默契大考驗的題目（12-19 阿喵老師審過）：[中文, 英文, [圖, 中文, 英文], [圖, 中文, 英文]]
export const HEART = [
  ['下課最想去哪裡？', 'Where to at recess?', ['🏃', '操場', 'Sports field'], ['📚', '圖書館', 'Library']],
  ['午餐先吃哪個？', 'What do you eat first at lunch?', ['🥦', '青菜', 'Veggies'], ['🍗', '主菜', 'Main dish']],
  ['比較喜歡哪種天氣？', 'Which weather do you like?', ['☀️', '出太陽', 'Sunny'], ['🌧️', '下雨天', 'Rainy']],
  ['想養哪一種寵物？', 'Which pet would you like?', ['🐱', '貓', 'Cat'], ['🐶', '狗', 'Dog']],
  ['體育課想打什麼球？', 'Which ball game in PE?', ['🏀', '籃球', 'Basketball'], ['🏸', '羽球', 'Badminton']],
  ['想要哪一種超能力？', 'Which superpower?', ['🕊️', '會飛', 'Flying'], ['👻', '會隱形', 'Invisibility']],
  ['夏天最想吃什麼？', 'Best summer treat?', ['🍉', '西瓜', 'Watermelon'], ['🍧', '剉冰', 'Shaved ice']],
  ['校外教學想去哪裡？', 'Where for a field trip?', ['🦁', '動物園', 'Zoo'], ['🚀', '科學館', 'Science museum']],
  ['自由時間想要上什麼課？', 'Which class for free time?', ['💻', '電腦課', 'Computer'], ['⚽', '體育課', 'PE']],
  ['放假最想做什麼？', 'Best day off?', ['🏖️', '出去玩', 'Going out'], ['🏠', '在家休息', 'Staying home']],
  ['早餐想吃什麼？', 'What for breakfast?', ['🍙', '飯糰', 'Rice ball'], ['🥪', '三明治', 'Sandwich']],
  ['比較想去哪裡玩？', 'Where would you rather go?', ['🌊', '海邊', 'The beach'], ['⛰️', '山上', 'The mountains']],
  ['想學哪一種樂器？', 'Which instrument?', ['🎹', '鋼琴', 'Piano'], ['🥁', '打鼓', 'Drums']],
  ['比較喜歡早上還是晚上？', 'Morning or evening?', ['🌅', '早上', 'Morning'], ['🌙', '晚上', 'Evening']],
  ['想看哪一種書？', 'Which kind of book?', ['🔍', '偵探故事', 'Mystery'], ['🦖', '恐龍圖鑑', 'Dinosaurs']],
  ['在舞台上表演，喜歡哪一種？', 'On stage, which do you like?', ['🎤', '唱歌', 'Singing'], ['💃', '跳舞', 'Dancing']],
  ['比較喜歡哪個季節？', 'Which season?', ['🌸', '春天', 'Spring'], ['🍂', '秋天', 'Autumn']],
  ['點心想吃哪一種？', 'Which snack?', ['🍪', '餅乾', 'Cookies'], ['🍎', '水果', 'Fruit']],
  ['想去哪裡探險？', 'Where to explore?', ['🌌', '外太空', 'Outer space'], ['🐠', '深海', 'The deep sea']],
  ['運動會想參加什麼？', 'Which sports day event?', ['🪢', '拔河', 'Tug of war'], ['🏃‍♀️', '大隊接力', 'Relay race']],
];

/** 亂數：同一個種子、同一局，兩台電腦算出來一樣 */
export function rng(seed, salt = 0) {
  let a = (seed + Math.imul(salt, 0x9e3779b1)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 這一局的 5 題（同一場連續四局都不會重複） */
export function questions(seed, round) {
  const r = rng(seed), list = HEART.map((_, i) => i);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return Array.from({ length: HEART_N }, (_, i) => HEART[list[((round - 1) * HEART_N + i) % list.length]]);
}
export const secretOf = (seed, round) => 1 + Math.floor(rng(seed, round)() * BOMB_MAX);
export const guessCh = (n) => String.fromCharCode(200 + n);
/** 猜拳：0 平手、1 我贏、2 對方贏 */
export const beats = (me, them) => (+me - +them + 3) % 3;
/** 方向：兩個人面對面，我的左邊就是對方的右邊 */
export const sameSide = (p, q) => (p === 'l' ? q === 'r' : p === 'r' ? q === 'l' : p === q);

/** 對方送來的字串可不可以收（只會變長、字要對） */
export function validStr(g, s) {
  if (typeof s !== 'string' || s.length > 60) return false;
  if (g === 'rps') return /^[0-2]*$/.test(s);
  if (g === 'look') return /^[0-2udlr]*$/.test(s);
  if (g === 'heart') return /^[01]*$/.test(s) && s.length <= HEART_N;
  return [...s].every((c) => { const n = c.charCodeAt(0) - 200; return n >= 1 && n <= BOMB_MAX; });
}

/** 照兩個人的字串從頭算一次（最多算 max 步）：
    { n 算了幾步, sa, sb 分數, over 結束了, phase 下一步是什麼, who 輪到誰／誰指方向, lo, hi, last 最後一步發生什麼 } */
export function sim(g, A, B, seed, round, max = Infinity) {
  const o = { n: 0, sa: 0, sb: 0, over: false, phase: g === 'bomb' ? 'guess' : g === 'heart' ? 'heart' : 'rps', who: '', last: null };
  if (g === 'bomb') {
    const secret = secretOf(seed, round), first = round % 2 ? 'a' : 'b', other = first === 'a' ? 'b' : 'a';
    o.lo = 1; o.hi = BOMB_MAX; o.who = first;
    while (!o.over && o.n < max) {
      const i = o.n >> 1, c = (o.who === 'a' ? A : B)[i];
      if (c === undefined) break;
      const v = Math.max(o.lo, Math.min(o.hi, c.charCodeAt(0) - 200)), by = o.who;   // 超出範圍的當作最靠近的數字
      o.n++;
      if (v === secret) { o.over = true; o[by === 'a' ? 'sb' : 'sa'] = 1; o.last = { by, v, boom: true }; break; }
      if (v > secret) o.hi = v - 1; else o.lo = v + 1;
      o.last = { by, v, boom: false };
      o.who = by === first ? other : first;
    }
    return o;
  }
  const len = Math.min(A.length, B.length, max);
  for (; o.n < len && !o.over; ) {
    const a = A[o.n], b = B[o.n]; o.n++;
    if (g === 'heart') { const same = a === b; if (same) { o.sa++; o.sb++; } o.last = { same }; o.over = o.n >= HEART_N; continue; }
    if (o.phase === 'rps') {
      const h = (c) => (/[0-2]/.test(c) ? c : '0'), r = beats(h(a), h(b)), win = r === 1 ? 'a' : r === 2 ? 'b' : '';
      o.last = { rps: true, win, a: h(a), b: h(b) };
      if (g === 'rps') { if (win) o['s' + win]++; o.over = o.sa >= 2 || o.sb >= 2 || o.n >= MAX_RPS; } else if (win) { o.phase = 'dir'; o.who = win; }
    } else {
      const d = (c) => (/[udlr]/.test(c) ? c : 'u'), hit = sameSide(d(a), d(b));
      if (hit) o['s' + o.who]++;
      o.last = { rps: false, by: o.who, hit, a: d(a), b: d(b) };
      o.phase = 'rps'; o.who = '';
      o.over = hit;
    }
    if (g === 'look' && o.n >= MAX_LOOK) o.over = true;
  }
  return o;
}

/** 假同學（本機測試，match-bot.js 用）：輪到他就想一下再出 */
export function botMove(round, role, myP, botP, { s, g }) {
  const mine = myP.h || '', his = botP.h || '', A = role === 'a' ? his : mine, B = role === 'a' ? mine : his;
  const o = sim(g, A, B, s, round);
  if (o.over) return null;
  if (g === 'bomb') {
    if (o.who !== role) return null;
    return { after: 3200, p: { h: his + guessCh(o.lo + Math.floor(Math.random() * (o.hi - o.lo + 1))) } };
  }
  if (his.length > o.n) return null;                     // 這一步他已經出了，等我
  const ch = o.phase === 'dir' ? 'udlr'[Math.floor(Math.random() * 4)] : String(Math.floor(Math.random() * (g === 'heart' ? 2 : 3)));
  return { after: his.length ? 3400 : 1500, p: { h: his + ch } };
}

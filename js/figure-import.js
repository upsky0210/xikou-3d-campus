// photo-blocks 人偶匯入（https://upsky0210.github.io/photo-blocks/ 的「下載角色檔 .json」）
//   檔案格式：{ format: 'photo-blocks-figure', version: 1, name, look }
//   不直接用檔案裡的 npcLook（檔案是學生電腦來的），只讀 look 裡認得的選項、顏色要是 #rrggbb，再自己換成校園方塊人的 look。
//   下面的 CHOICES／DEFAULTS／toCampusLook 照 photo-blocks js/figure/model.js（sanitize、npcLook）抄；那邊加新選項時這裡也要跟著加。
//   開放日期在 event-dates.js 的 FIGURE_ON；之前只有管理員看得到（docs/交接.md）。
//   存檔、連線都只用一串 53 個字的代號（encodeFigure：1＋7 個顏色＋7 個選項＋配件＋眼鏡高度），不存檔案、不存名字；
//   線上規則（tools/make-database-rules.mjs 的 FIG_RE）照這個格式擋，所以不能夾帶文字。CHOICES 加新選項只能加在最後面，FIG_RE 也要改。

const CHOICES = {
  kind: ['person', 'animal'],
  hairstyle: ['short', 'long', 'spiky', 'bun'],
  hat: ['none', 'cap', 'beret', 'beanie'],
  shirt: ['short', 'long', 'layered', 'collar', 'tie', 'hoodie', 'sleeveless'],
  bottom: ['pants', 'skirt', 'shortSkirt', 'shorts'],
  holdL: ['none', 'recorder', 'racket', 'shuttle', 'brush'],
  holdR: ['none', 'recorder', 'racket', 'shuttle', 'brush'],
  expression: ['normal', 'blink', 'happy', 'wink', 'surprised', 'sad', 'sleepy', 'tongue'],
};
const DEFAULTS = {
  kind: 'person', skin: '#edbd96', hair: '#403028', top: '#438db5', sleeve: '#f2eadb', pants: '#161616', shoe: '#493c36', accent: '#db6650',
  hairstyle: 'short', hat: 'none', shirt: 'short', bottom: 'pants', holdL: 'none', holdR: 'none', expression: 'normal',
  scarf: false, bag: false, whistle: false, glasses: false, glassesY: 0,
};
function sanitize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('bad');
  const out = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    const v = input[key];
    if (CHOICES[key]) { if (CHOICES[key].includes(v)) out[key] = v; }
    else if (key === 'glassesY') { if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.max(-0.08, Math.min(0.08, v)); }
    else if (typeof DEFAULTS[key] === 'boolean') { if (typeof v === 'boolean') out[key] = v; }
    else if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[key] = v.toLowerCase();
  }
  return out;
}
// photo-blocks 的紙藝臉模板（上面 5 行頭髮、底下皮膚；眼睛嘴巴由 blocks.js 的 drawPaperFace 依表情畫）
const PAPER_FACE = (() => {
  const rows = Array.from({ length: 16 }, (_, y) => Array(16).fill(y < 3 ? 'H' : 'S'));
  for (const [x, w, h] of [[0, 3, 2], [4, 3, 1], [9, 2, 1], [13, 3, 2]]) for (let y = 3; y < 3 + h; y++) for (let i = x; i < x + w; i++) rows[y][i] = 'H';
  return rows.map((r) => r.join(''));
})();
function toCampusLook(s) {
  return {
    skin: s.skin, hair: s.hair, top: s.top, pants: s.pants, shoe: s.shoe,
    face: PAPER_FACE, paperFace: true,
    pal: { H: s.hair, h: s.hair, S: s.skin, N: s.skin, W: '#fff9ed', E: '#26232c', M: '#95414c' },
    shortHair: s.hairstyle === 'short', longHair: s.hairstyle === 'long', spiky: s.hairstyle === 'spiky', bun: s.hairstyle === 'bun',
    cap: s.hat === 'cap' ? { color: s.accent } : null, beret: s.hat === 'beret' ? { color: s.accent, letter: '#fff5de' } : null, beanie: s.hat === 'beanie' ? s.accent : null,
    longSleeve: ['long', 'hoodie', 'layered'].includes(s.shirt), sleeve: s.shirt === 'layered' ? s.sleeve : null, sleeveless: s.shirt === 'sleeveless',
    collar: s.shirt === 'layered' ? s.sleeve : ['collar', 'tie'].includes(s.shirt) ? '#fff5de' : null,
    tie: s.shirt === 'tie' ? s.accent : null, hoodie: s.shirt === 'hoodie' ? '#fff5de' : null, pocket: s.top,
    skirt: ['skirt', 'shortSkirt'].includes(s.bottom) ? s.pants : null, shortSkirt: s.bottom === 'shortSkirt', shorts: s.bottom === 'shorts',
    scarf: s.scarf ? [s.accent, '#fff5de'] : null, bag: s.bag ? s.accent : null, whistle: s.whistle,
    holdL: s.holdL === 'none' ? null : s.holdL, holdR: s.holdR === 'none' ? null : s.holdR,
    glasses: s.glasses ? { y: s.glassesY } : null,
  };
}

const COLORS = ['skin', 'hair', 'top', 'sleeve', 'pants', 'shoe', 'accent'], PICKS = ['hairstyle', 'hat', 'shirt', 'bottom', 'holdL', 'holdR', 'expression'], FLAGS = ['scarf', 'bag', 'whistle', 'glasses'];
function encodeFigure(s) {
  return '1' + COLORS.map((k) => s[k].slice(1)).join('') + PICKS.map((k) => CHOICES[k].indexOf(s[k])).join('')
    + FLAGS.reduce((n, k, i) => n + (s[k] ? 1 << i : 0), 0).toString(16) + String(Math.round((s.glassesY + 0.08) * 100)).padStart(2, '0');
}
// 代號 → { look, face }；格式不對回傳 null（別人傳來的也走這裡，只會變成認得的選項）
export const FIGURE_RE = /^1[0-9a-f]{42}[0-3][0-3][0-6][0-3][0-4][0-4][0-7][0-9a-f](0[0-9]|1[0-6])$/;
export function decodeFigure(code) {
  if (typeof code !== 'string' || !FIGURE_RE.test(code)) return null;
  const s = { ...DEFAULTS };
  COLORS.forEach((k, i) => { s[k] = '#' + code.slice(1 + i * 6, 7 + i * 6); });
  PICKS.forEach((k, i) => { s[k] = CHOICES[k][+code[43 + i]]; });
  FLAGS.forEach((k, i) => { s[k] = !!(parseInt(code[50], 16) & (1 << i)); });
  s.glassesY = +code.slice(51) / 100 - 0.08;
  return { look: toCampusLook(s), face: s.expression };
}

// 讀檔：成功回傳代號；失敗丟出錯誤訊息（[中文, 英文]）
export async function readFigureFile(file) {
  const no = (zh, en) => { throw Object.assign(Error(zh), { en }); };
  if (!file) no('沒有選檔案', 'No file chosen');
  if (file.size > 100000) no('檔案太大，不像是角色檔', 'This file is too big to be a figure');
  let json;
  try { json = JSON.parse(await file.text()); } catch { no('打不開，要用 photo-blocks 下載的「角色檔 .json」', 'Could not read it. Use the .json figure file from photo-blocks'); }
  if (json?.format !== 'photo-blocks-figure' || json.version !== 1) no('不是 photo-blocks 的角色檔', 'This is not a photo-blocks figure');
  let s;
  try { s = sanitize(json.look); } catch { no('角色檔內容不完整', 'This figure file is incomplete'); }
  if (s.kind !== 'person') no('小動物還不能帶進校園，先做「人」的人偶', 'Animals cannot come in yet. Please make a person');
  return encodeFigure(s);
}

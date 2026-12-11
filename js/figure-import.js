// photo-blocks 人偶匯入（https://upsky0210.github.io/photo-blocks/ 的「下載角色檔 .json」）
//   檔案格式：{ format: 'photo-blocks-figure', version: 1, name, look }
//   不直接用檔案裡的 npcLook（檔案是學生電腦來的），只讀 look 裡認得的選項、顏色要是 #rrggbb，再自己換成校園方塊人的 look。
//   下面的 CHOICES／DEFAULTS／toCampusLook 照 photo-blocks js/figure/model.js（sanitize、npcLook）抄；那邊加新選項時這裡也要跟著加。
//   目前先不開放：只有管理員在「角色」畫面的試穿那一列看得到匯入按鈕（docs/交接.md）。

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

// 讀檔：成功回傳 { name, look, face }；失敗丟出中文錯誤訊息
export async function readFigureFile(file) {
  if (!file) throw Error('沒有選檔案');
  if (file.size > 100000) throw Error('檔案太大，不像是角色檔');
  let json;
  try { json = JSON.parse(await file.text()); } catch { throw Error('打不開，要用 photo-blocks 下載的「角色檔 .json」'); }
  if (json?.format !== 'photo-blocks-figure' || json.version !== 1) throw Error('不是 photo-blocks 的角色檔');
  let s;
  try { s = sanitize(json.look); } catch { throw Error('角色檔內容不完整'); }
  if (s.kind !== 'person') throw Error('小動物還不能帶進校園，先做「人」的人偶');
  const name = (typeof json.name === 'string' ? json.name : '').replace(/[<>]/g, '').trim().slice(0, 12) || '我的人偶';
  return { name, look: toCampusLook(s), face: s.expression };
}

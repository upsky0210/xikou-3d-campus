/* 限時布置的日期（一律用臺灣時間 UTC+8）：到期就自動恢復，不用再改程式、重新上傳。
   - SPORTS_DAY_ON：第 43 屆體育表演會布置（邀請卡電視、司令臺紅布條、充氣拱門、活動中心電視牆）；到 2026/12/08 0:00 為止
   - XMAS_ON：穿堂的耶誕樹、角色選單的節慶服裝（耶誕老公公、麋鹿、雪人、耶誕樹）；到 2027/01/04 0:00 為止
   - WINDOW_DECOR_ON：走廊窗台和教室外的耶誕布置（windowsill.js：幼兒園五班、家長會、教務處、輔導室；windowsill-class.js：一到六年級 24 個班）；展示到 2027/01/30，01/31 0:00 起自動收起來（磁磚窗台留著）
   - FIGURE_ON：學生可以匯入 photo-blocks 人偶（角色選單）；從 2027/01/04 0:00 開始（節慶服裝收起來的同一天）。
     之前只有管理員和 Firebase online/figEarly 名單裡的帳號可以用；上線的網站不吃 ?date=（學生不能改網址提早開），只有本機可以
   網址加 ?date=2026-12-09（或 2026-12-09T08:30）可以假裝今天是那一天，檢查到期以後的樣子。 */
const TW = (y, m, d) => Date.UTC(y, m - 1, d) - 8 * 3600e3;
const fake = (() => {
  try {
    const q = new URLSearchParams(location.search).get('date');
    const t = q && Date.parse(/[T ]/.test(q) ? q + (/[zZ]|[+-]\d\d:?\d\d$/.test(q) ? '' : '+08:00') : q + 'T00:00:00+08:00');
    return Number.isFinite(t) ? t : null;
  } catch { return null; }
})();
const now = fake ?? Date.now();

export const SPORTS_DAY_ON = now < TW(2026, 12, 8);
export const XMAS_ON = now < TW(2027, 1, 4);
export const WINDOW_DECOR_ON = now < TW(2027, 1, 31);
export const FIGURE_FROM = TW(2027, 1, 4);                      // 改日期：tools/make-database-rules.mjs 的 FIG_FROM 也要改，規則重新發布
const local = /^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || '');
export const FIGURE_ON = (local ? now : Date.now()) >= FIGURE_FROM;

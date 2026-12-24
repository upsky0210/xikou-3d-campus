/* 開「無畫面瀏覽器」的共用程式：所有會開 Chrome 的測試、截圖、錄影工具都要用這一支，不要自己 spawn。
 *
 * 為什麼（2026-12-24 發生過）：
 *   1. 同時開 6 份瀏覽器用 CPU 畫 3D，電腦卡死重開。→ 整台電腦最多同時 2 份，第 3 份會自動排隊等。
 *   2. Chrome 用全新的設定檔啟動時，會拿空白密碼試登入 Windows 一次（看帳戶有沒有設密碼）。10 分鐘內開 10 次，
 *      Windows 就把帳戶鎖住 10 分鐘，密碼正確也進不去。→ 先把平常用的 Chrome 記住的答案放進測試設定檔，它就不會再試。
 *
 * 用法：const { proc, profile, release } = await launchBrowser(exe, ['--headless=new', …, 'about:blank'], 'check-');
 *   profile 由這裡建立（不用自己加 --user-data-dir）；用完先 proc.kill()，再 release()（程式結束時也會自動放掉名額）。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const MAX_BROWSERS = 2;                        // 不要調高
const SLOTS = path.join(os.tmpdir(), 'campus-browser-slots');
const STALE = 6 * 3600e3;                             // 超過 6 小時的名額當成沒清掉的
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

function trySlot() {
  fs.mkdirSync(SLOTS, { recursive: true });
  for (let i = 1; i <= MAX_BROWSERS; i++) {
    const f = path.join(SLOTS, `${i}.lock`);
    for (let again = 0; again < 2; again++) {
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return f; } catch (e) { if (!['EEXIST', 'EPERM', 'EBUSY'].includes(e.code)) throw e; }
      try {
        const pid = +fs.readFileSync(f, 'utf8'), age = Date.now() - fs.statSync(f).mtimeMs;
        if (pid ? alive(pid) && age < STALE : age < 5000) break;   // 有人在用（空的＝正在寫入）
        fs.rmSync(f, { force: true });
      } catch { /* 剛好被別人放掉，再試一次 */ }
    }
  }
  return null;
}

/* 平常用的 Chrome／Edge 已經知道「這個帳戶有沒有設密碼」，只抄這兩個值，不抄其他個人資料 */
function seedProfile(profile, exe) {
  if (process.platform !== 'win32') return;
  const dir = /msedge/i.test(exe) ? 'Microsoft/Edge' : 'Google/Chrome';
  try {
    const { os_password_blank, os_password_last_changed } = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA, dir, 'User Data', 'Local State'), 'utf8')).password_manager;
    if (os_password_last_changed === undefined) return;
    fs.writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank, os_password_last_changed } }));
  } catch { /* 沒有就算了，最多試登入一次 */ }
}

export async function launchBrowser(exe, flags, prefix = 'campus-') {
  let slot = trySlot();
  if (!slot) console.error(`已經有 ${MAX_BROWSERS} 份瀏覽器在跑，排隊等…`);
  while (!slot) { await sleep(2000); slot = trySlot(); }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  let proc = null, held = true;
  const release = () => { if (held) { held = false; fs.rmSync(slot, { force: true }); } };
  process.on('exit', () => { try { proc?.kill(); } catch { /* 已經關了 */ } release(); });
  try {
    seedProfile(profile, exe);
    proc = spawn(exe, [`--user-data-dir=${profile}`, ...flags], { stdio: ['ignore', 'ignore', 'pipe'] });
    proc.on('error', release);
    try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* 調不了就用原本的 */ }   // 電腦忙的時候讓別人先跑
  } catch (e) { release(); throw e; }
  return { proc, profile, release };
}

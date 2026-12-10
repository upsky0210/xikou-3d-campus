// 錄防災演練影片（自動播放）：無畫面 Chrome，每一格推進 1/30 秒、截一張 JPEG，再用 ffmpeg 接成 30fps 影片＋合成音軌（tools/drill_audio.py）
// 片頭標題卡、樓梯間側面鏡頭、警報／地鳴／叮咚聲。需要 Chrome 或 Edge、ffmpeg、python。
//   node tools/record-drill.mjs <教室門牌，例如 406> <輸出資料夾>      （STRIDE=30 先快速預覽：每 30 格截一張、不做影片）
//   劇本：STORY=newstudent node tools/record-drill.mjs newstudent <輸出資料夾>
//   **預設用顯示卡（GPU）**：2.5 分鐘的影片約 8 分鐘錄完；沒有 GPU 的電腦（軟體算圖，慢 6 倍以上）才設 GPU=0
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';

import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOM = process.argv[2] || '304';
const OUT = path.resolve(process.argv[3] || 'rec');
const FR = path.join(OUT, 'frames');
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const W = 1280, H = 720;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const srv = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', ...(process.env.GPU !== '0' ? ['--use-angle=d3d11', '--enable-gpu-rasterization'] : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']), '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${W},${H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsBase = await new Promise((resolve) => { let buf = ''; proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); }); });
const list = await (await fetch(`http://127.0.0.1:${new URL(wsBase).port}/json/list`)).json();
const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const waiting = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const [res, rej] = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } };
const send = (method, params = {}) => new Promise((res, rej) => { waiting.set(++id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
const run = async (code) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })().then((v) => JSON.stringify(v === undefined ? null : v))`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return JSON.parse(r.result.value);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const grab = async () => {
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  fs.writeFileSync(path.join(FR, String(n++).padStart(5, '0') + '.jpg'), Buffer.from(s.data, 'base64'));
};
// 預覽模式：STRIDE=N 只每 N 格截一張（中間只推進、不畫），很快看整段有沒有問題
const STRIDE = +process.env.STRIDE || 1;
const STORY = process.env.STORY || '';                         // 錄劇本（例如 newstudent）：不開演練，改播 js/story.js
const FOLLOW = STORY ? 'me' : (process.env.FOLLOW || 'teacher');                 // teacher：鏡頭跟帶隊老師；me：跟「你」（排在最後面）
const TITLE = { '406': ['六年一班（406）', 'Class 6-1'], '413': ['五年一班（413）', 'Class 5-1'], '304': ['音樂教室二（304）', 'Music Room 2'], '305': ['電腦教室二（305）', 'Computer Lab 2'], '109': ['電腦教室一（109）', 'Computer Lab 1'] }[ROOM] || [ROOM, ROOM];
let fi = 0;                                   // 第幾格（影片時間＝fi / 30）
const frame = async (js = '') => {
  const shot = fi % STRIDE === 0;
  const r = await run(`window.__vt = ${fi} / 30; const c = window.__campus; ${shot ? 'c.step(1 / 30);' : 'c.tick(1 / 30);'} ${js}; window.__frameTick(${shot}); return window.__ret;`);
  if (shot && !(STORY && r)) await grab();          // 劇本結束那一格不截（已經回到校園了）
  fi++;
  return r;
};
try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // 錄影時停掉網頁自己的畫面迴圈（不然它用真實時間一直跑，演練會比影片快很多）；改由每一格 step(1/30) 推進＋畫
  // 聲音：記下演練什麼時候放警報、地鳴、叮咚（影片時間），最後另外合成音軌
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__rafHold = false; const __raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => __raf((t) => (window.__rafHold ? window.requestAnimationFrame(cb) : cb(t)));
    window.__snd = [];
    const P = AudioScheduledSourceNode.prototype, st0 = P.start, sp0 = P.stop;
    P.start = function (...a) { window.__snd.push({ t: (window.__vt || 0) + Math.max(0, (a[0] || 0) - this.context.currentTime), kind: this instanceof OscillatorNode ? this.type : 'buffer', f: this.frequency?.value, d: this.buffer?.duration }); return st0.apply(this, a); };
    P.stop = function (...a) { if (this instanceof AudioBufferSourceNode) window.__snd.push({ t: window.__vt || 0, kind: 'bufstop' }); return sp0.apply(this, a); };` });
  await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await run('return !!window.__campusBooted').catch(() => false)) break; }
  await run(`[...document.querySelectorAll('button')].find((x) => x.textContent.includes('走進校園'))?.click(); await new Promise((r) => setTimeout(r, 800));
    document.querySelector('[alt="男學生"]')?.click(); await new Promise((r) => setTimeout(r, 800));
    [...document.querySelectorAll('button')].find((x) => x.textContent.includes('第三人稱'))?.click();
    // 影片畫面乾淨一點：藏上方按鈕、樓層按鈕、結束按鈕、樓梯按鈕
    const st = document.createElement('style');
    st.textContent = '#top button,#top .btn,#floors,#quitGame,#langBtn,#helpBtn,#openGallery,#openSearch,#stairPanel${FOLLOW === 'me' ? '' : ',#where,#minimap'}${STORY ? ',#actPrompt,#panoPrompt,#toast' : ''}{visibility:hidden!important}'
      + '#vtitle{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;'
      + 'background:linear-gradient(160deg,#16324f,#0f5c4a);color:#fff;font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;transition:none}'
      + '#vtitle .s{font-size:30px;opacity:.85;letter-spacing:4px}#vtitle .b{font-size:76px;font-weight:900;letter-spacing:8px;text-shadow:0 4px 0 #0006}'
      + '#vtitle .r{font-size:34px;background:#c0392b;padding:8px 26px;border-radius:8px}#vtitle .n{font-size:22px;opacity:.75;margin-top:10px}';
    document.head.appendChild(st);
    const tt = document.createElement('div'); tt.id = 'vtitle';
    tt.innerHTML = '<div class="s">溪口國小 3D 校園</div><div class="b">🚨 地震防災演練</div><div class="r">${TITLE[0]} → 操場集合</div><div class="n">趴下、掩護、穩住　｜　不語・不跑・不推・不回頭</div>';
    if (!'${STORY}') document.body.appendChild(tt);                // 劇本自己有片頭
    // 提示文字（toast）改用影片時間：每句至少顯示 3.5 秒
    window.__last = ''; window.__shownAt = -99;
    const c = window.__campus, V = c.THREE.Vector3, FOLLOW = '${FOLLOW}';
    // 天氣固定「中午」（不下雨），先推進 15 秒讓雨停乾淨
    document.querySelector('#timeMenu [data-time="noon"]')?.click(); c.tick(15);
    // 樓梯間改用側面鏡頭：鏡頭放在兩道樓梯中間的上方、人的側後方，不會穿過前面的小朋友或指示牌
    const camP = new V(), look = new V(); let mode0 = null, px = 0, pz = 0, fx = 0, fz = -1;
    window.__frameTick = (shot) => {
      const t = document.getElementById('toast');
      if (t.innerHTML !== window.__last) { window.__last = t.innerHTML; if (t.innerHTML) window.__shownAt = window.__vt; }
      t.classList.toggle('on', window.__vt - window.__shownAt < 3.5);
      for (const f of c.floors) { if (f.stairSigns) f.stairSigns.visible = false; if ('${STORY}') f.labels.visible = false; }   // 劇本：房間名牌也藏（左上角有地點）
      if ('${STORY}') for (const f of c.floors) f.group.traverse((o) => { if (o.userData.pano) o.userData.hide = true; });   // 實景照片的紫色相機圖示   // 樓梯口的「上樓／下樓」指示牌錄影時藏起來
      // 鏡頭跟誰：預設跟帶隊老師（疏散開始、老師起步以後）；FOLLOW=me 跟「你」（排在隊伍最後面）
      const D = window.__drill, lead = FOLLOW !== 'me' && D && D.phase === 'evac' && D.teacher.s > 0.05;
      if (D?.tch.label) D.tch.label.visible = !lead;          // 跟拍老師時把頭上的大名牌藏起來（片頭已經寫了班級）
      let sx, sy, sz, sf;
      if (lead) { const q = D.tch.g.position; sx = q.x; sy = q.y; sz = q.z; sf = D.tch.f; }
      else { const p = c.player; sx = p.x; sz = p.z; sf = p.floor; sy = sf.y + p.gy; }
      const dx = sx - px, dz = sz - pz, dl = Math.hypot(dx, dz);
      if (dl > 0.005 && dl < 1) { fx = fx * 0.85 + (dx / dl) * 0.15; fz = fz * 0.85 + (dz / dl) * 0.15; }
      px = sx; pz = sz;
      const fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
      const s = window.__drillOn && (sf.stairs || []).find((s) => { if (!s.g) return false; const [u, v] = s.g.toUV(sx, sz); return u > s.g.s0 * 0.6 && u < s.g.L && v > 0 && v < s.g.Wd; });
      let tgt = null;
      if (s) {                              // 樓梯間：兩道中間上方、人的側後方
        const g = s.g, [u] = g.toUV(sx, sz), [cx, cz] = g.toXZ(Math.max(g.s0 * 0.5, Math.min(g.L - 0.3, u)), g.Wd / 2);
        if (lead) tgt = new V(cx + ux * 2.4, sy + 2.0, cz + uz * 2.4);
        else {                              // 跟「你」：鏡頭固定在轉角平台上方，往上走時先正面拍走上來、轉彎後拍背影（不會卡進上面那段樓梯）
          const [, v] = g.toUV(sx, sz), [lx, lz] = g.toXZ(g.L - 0.4, g.Wd / 2), ly = v < g.Wd / 2 ? sf.y + 1.8 : sf.y - 1.8;
          tgt = new V(lx, ly + 1.5, lz);
        }
        if (lead) look.set(sx - ux * 1.0, sy + 0.6, sz - uz * 1.0); else look.set(sx, sy + 0.7, sz);
      } else if (lead) {                    // 在帶隊老師前面、回頭拍：看得到老師的臉和後面跟著的隊伍
        tgt = new V(sx + ux * 3.4, sy + 2.6, sz + uz * 3.4); look.set(sx - ux * 2.5, sy + 0.4, sz - uz * 2.5);
      }
      if (!tgt) { mode0 = null; return; }
      const m = s ? 'stair' : 'lead';
      if (!mode0) camP.copy(c.camera.position);
      camP.lerp(tgt, mode0 && mode0 !== m ? 0.08 : 0.15); mode0 = m;
      c.camera.position.copy(camP); c.camera.lookAt(look);
      if (shot) c.renderer.render(c.scene, c.camera);
    };
    c.placeAt(c.floors.find((x) => x.id === '1F'), 0, 0, 0); c.step(0.5);`);
  if (STORY) {
    await run(`const m = await import('./js/story.js?v=' + Date.now()); window.__rafHold = true; m.playStory('${STORY}');`);   // 劇本自己管鏡頭（不開 __drillOn：錄影工具的樓梯鏡頭不接手）
    for (let i = 0; i < 30 * 600; i++) {
      const done = await frame(`window.__ret = !!window.__story?.done`);
      if (done) break;                                     // 最後一張是片尾字卡
      if (fi % 600 === 0) console.log('frames', fi);
      if (process.env.MAXF && fi >= +process.env.MAXF) break;
    }
  } else {
  await run(`const m = await import('./js/drill.js?v=' + (document.querySelector('script[type=module][src*="app.js"]')?.src.split('v=')[1] || Date.now())); m.openDrill('${ROOM}'); await new Promise((r) => setTimeout(r, 400));`);
    await run('window.__rafHold = true;');
    // 片頭 4 秒（最後 0.6 秒淡出）→ 演練選單 2 秒
    for (let i = 0; i < 120; i++) await frame(`document.getElementById('vtitle').style.opacity = ${Math.min(1, (120 - i) / 18)}`);
    await run(`document.getElementById('vtitle').remove();`);
    for (let i = 0; i < 60; i++) await frame();
    await run(`document.querySelector('#drillCard [data-d="auto"]').click(); window.__drillOn = true;`);
    let doneAt = -1;
    for (let i = 0; i < 30 * 240; i++) {
      const st = await frame(`window.__ret = !document.getElementById('drillCard').hidden`);
      if (st && doneAt < 0) doneAt = i;
      if (doneAt >= 0 && i - doneAt > 30 * 5) break;            // 結果卡停 5 秒
      if (fi % 600 === 0) console.log('frames', fi);
      if (process.env.MAXF && fi >= +process.env.MAXF) break;          // 只錄前面幾格（量速度用）
    }
  }
  const snd = await run('return window.__snd;');
  fs.writeFileSync(path.join(OUT, 'sounds.json'), JSON.stringify({ frames: fi, snd }));
  console.log('total frames', fi, 'sounds', JSON.stringify(snd));
} catch (e) { console.error(e); process.exitCode = 1; }
ws.close(); proc.kill(); srv.close();
if (STRIDE === 1 && !process.exitCode) {
  // 合成音軌（python 產生 wav），再跟畫面接起來
  const wav = path.join(OUT, 'sound.wav');
  spawnSync('python', ['-X', 'utf8', path.join(ROOT, 'tools', 'drill_audio.py'), path.join(OUT, 'sounds.json'), wav], { stdio: 'inherit' });
  const mp4 = path.join(OUT, `drill-${ROOM}.mp4`);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(FR, '%05d.jpg'), '-i', wav, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  console.log(r.status === 0 ? 'video ' + mp4 : 'ffmpeg failed');
}
setTimeout(() => { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); process.exit(); }, 500);

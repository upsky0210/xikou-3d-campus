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
// 疏散時鏡頭輪流切換「老師角度」（在帶隊老師前面回頭拍）和「學生角度」（排在最後面的「你」的肩膀後面往前看：後面沒有人，鏡頭不會卡進同學頭裡），每段幾秒；SWITCH=0 只拍老師
const SWITCH = process.env.SWITCH != null ? +process.env.SWITCH : 7;
const TITLE = { '226': ['三年五班（226）', 'Class 3-5'], '406': ['六年一班（406）', 'Class 6-1'], '413': ['五年一班（413）', 'Class 5-1'], '304': ['音樂教室二（304）', 'Music Room 2'], '305': ['電腦教室二（305）', 'Computer Lab 2'], '109': ['電腦教室一（109）', 'Computer Lab 1'] }[ROOM] || [ROOM, ROOM];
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
    st.textContent = '#top button,#top .btn,#floors,#quitGame,#langBtn,#helpBtn,#openGallery,#openSearch,#stairPanel,#actPrompt,#panoPrompt${FOLLOW === 'me' ? '' : ',#where,#minimap'}${STORY ? ',#toast' : ''}{visibility:hidden!important}'
      + '#vtitle{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;'
      + 'background:linear-gradient(160deg,#16324f,#0f5c4a);color:#fff;font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;transition:none}'
      + '#vtitle .s{font-size:30px;opacity:.85;letter-spacing:4px}#vtitle .b{font-size:76px;font-weight:900;letter-spacing:8px;text-shadow:0 4px 0 #0006}'
      + '#vtitle .r{font-size:34px;background:#c0392b;padding:8px 26px;border-radius:8px}#vtitle .n{font-size:22px;opacity:.75;margin-top:10px}'
      + '#vangle{position:fixed;top:14px;right:16px;z-index:99998;padding:6px 14px;border-radius:8px;background:#000a;color:#fff;font:700 22px "Noto Sans TC","Microsoft JhengHei",sans-serif}';
    document.head.appendChild(st);
    const tt = document.createElement('div'); tt.id = 'vtitle';
    tt.innerHTML = '<div class="s">溪口國小 3D 校園</div><div class="b">🚨 地震防災演練</div><div class="r">${TITLE[0]} → 操場集合</div><div class="n">趴下、掩護、穩住　｜　不語・不跑・不推・不回頭</div>';
    if (!'${STORY}') document.body.appendChild(tt);                // 劇本自己有片頭
    const tag = document.createElement('div'); tag.id = 'vangle'; tag.hidden = true; document.body.appendChild(tag);   // 右上角：現在是老師角度還是學生角度
    // 提示文字（toast）改用影片時間：每句至少顯示 3.5 秒
    window.__last = ''; window.__shownAt = -99;
    const c = window.__campus, V = c.THREE.Vector3, FOLLOW = '${FOLLOW}';
    // 天氣固定「中午」（不下雨），先推進 15 秒讓雨停乾淨
    document.querySelector('#timeMenu [data-time="noon"]')?.click(); c.tick(15);
    // 樓梯間改用側面鏡頭：鏡頭放在兩道樓梯中間的上方、人的側後方，不會穿過前面的小朋友或指示牌
    const camP = new V(), look = new V(); let mode0 = null, px = 0, pz = 0, fx = 0, fz = -1, view0 = '', fresh = false, tSide = 'front', tSideT = -9;
    // 沿著路線往前（dir=1）或往後（dir=-1）看，路還是直的（中間的點離直線不到 0.3 公尺）最遠到哪：鏡頭放在那裡，就不會隔著轉角的牆拍
    const reach = (D, tr, s0, dir, max) => {
      const p0 = D.at(tr, s0); let d = 0;
      for (let k = 0.4; k <= max + 1e-6; k += 0.2) {
        const pk = D.at(tr, s0 + dir * k), lx = pk[0] - p0[0], lz = pk[1] - p0[1], ll = Math.hypot(lx, lz);
        if (ll < 0.05) break;                  // 路走完了（在起點或終點）
        let ok = true;
        for (let j = 0.2; j < k - 1e-6 && ok; j += 0.2) { const pj = D.at(tr, s0 + dir * j); ok = Math.abs((pj[0] - p0[0]) * lz - (pj[1] - p0[1]) * lx) / ll < 0.3; }
        if (!ok) break;
        d = k;
      }
      return d;
    };
    window.__frameTick = (shot) => {
      const t = document.getElementById('toast');
      if (t.innerHTML !== window.__last) { window.__last = t.innerHTML; if (t.innerHTML) window.__shownAt = window.__vt; }
      t.classList.toggle('on', window.__vt - window.__shownAt < 3.5);
      // 錄影時藏起來：樓梯口的「上樓／下樓」指示牌、房間名牌（片頭和左上角已經有地點）、實景照片的紫色相機圖示
      for (const f of c.floors) { if (f.stairSigns) f.stairSigns.visible = false; f.labels.visible = false; }
      for (const f of c.floors) f.group.traverse((o) => { if (o.userData.pano) o.userData.hide = true; });
      // 鏡頭跟誰：預設跟帶隊老師（疏散開始、老師起步以後）；FOLLOW=me 跟「你」（排在隊伍最後面）
      // 老師走出教室以後才跟（教室裡用固定的角落鏡頭拍大家排隊；在教室裡跟拍，鏡頭會被牆和黑板擋住）
      const D = window.__drill, tp = D?.tch.g.position, rm = D?.room;
      // 第一次接手要等老師出了門、前面的路夠直（剛出門就跟，鏡頭會擠在門口的同學中間）
      const lead = FOLLOW !== 'me' && D && D.phase === 'evac' && D.teacher.s > 0.05 && (window.__evac0 != null
        || ((D.tch.f !== D.f || tp.x < rm.x1 || tp.x > rm.x2 || tp.z < rm.z1 || tp.z > rm.z2) && reach(D, D.teacher.tr, D.teacher.s, 1, 3.4) >= 2.6));
      if (D?.tch.label) D.tch.label.visible = !lead;          // 跟拍老師時把頭上的大名牌藏起來（片頭已經寫了班級）
      if (lead && window.__evac0 == null) window.__evac0 = window.__vt;
      // 學生角度：排在隊伍最後面的「你」（還沒走到操場才拍）
      const kid = lead && ${SWITCH} > 0 ? D.me : null;
      const view = !lead ? '' : kid && !kid.done && kid.s > 2 && Math.floor((window.__vt - window.__evac0) / ${SWITCH}) % 2 === 1 ? 'kid' : 'teacher';   // 「你」還沒離開座位就先不切
      tag.hidden = !view; tag.textContent = view === 'kid' ? '🎥 學生角度' : '🎥 老師角度';
      let sx, sy, sz, sf;
      if (view === 'kid') { const [x, z, , , yy, pf] = D.at(kid.tr, kid.s); sx = x; sy = yy; sz = z; sf = pf; }
      else if (lead) { const q = D.tch.g.position; sx = q.x; sy = q.y; sz = q.z; sf = D.tch.f; }
      else { const p = c.player; sx = p.x; sz = p.z; sf = p.floor; sy = sf.y + p.gy; }
      if (view !== view0) {                 // 換角度：直接切（不要從一個人飛到另一個人），走路方向改用那個人自己的
        view0 = view; fresh = true; px = sx; pz = sz;
        const [, , ddx, ddz] = view === 'kid' ? D.at(kid.tr, kid.s) : view ? D.at(D.teacher.tr, D.teacher.s) : [0, 0, 0, 0];
        if (Math.hypot(ddx, ddz) > 0.01) { fx = ddx; fz = ddz; }
      }
      const dx = sx - px, dz = sz - pz, dl = Math.hypot(dx, dz);
      if (dl > 0.005 && dl < 1) { fx = fx * 0.85 + (dx / dl) * 0.15; fz = fz * 0.85 + (dz / dl) * 0.15; }
      px = sx; pz = sz;
      const fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
      const s = window.__drillOn && (sf.stairs || []).find((s) => { if (!s.g) return false; const [u, v] = s.g.toUV(sx, sz); return u > s.g.s0 * 0.6 && u < s.g.L && v > 0 && v < s.g.Wd; });
      let tgt = null;
      if (view === 'kid') {                 // 學生角度：在「你」肩膀後面（走過的路上，不會在牆裡；樓梯上也一樣），順著走路方向往前看，看得到前面的同學和老師
        const db = Math.max(0.6, reach(D, kid.tr, kid.s, -1, 1.6));
        const [bx, bz, , , by] = D.at(kid.tr, kid.s - db), ay = D.at(kid.tr, kid.s + 2.5)[4];   // 往前看的高度跟著路（下樓梯時往下看）
        tgt = new V(bx, by + 1.6, bz); look.set(sx + ux * 3, ay + 0.9, sz + uz * 3);
      } else if (lead && D.teacher.done) {  // 老師已經站在集合點（面向南邊的隊伍）：從老師肩膀後面看同學一個一個走過來排好
        tgt = new V(sx + 0.5, sy + 2.2, sz - 2.6); look.set(sx, sy + 0.4, sz + 4);
      } else if (lead) {                    // 老師角度：鏡頭放在老師的路線上（一定走得過去，不會在牆裡）
        // 前面的路夠直（≥ 2.6 公尺）：放在老師「等一下要走的路」上，回頭拍老師的臉和後面跟著的隊伍；
        // 快轉彎了：改從老師「剛走過的路」後面拍（轉角前那段一定是直的）；換邊直接切，至少停 0.8 秒才再換（不要一直跳）
        const tr = D.teacher.tr, s0 = D.teacher.s, df = reach(D, tr, s0, 1, 3.4), db = reach(D, tr, s0, -1, 3.0), vt = window.__vt;
        const want = df >= 2.6 ? 'front' : db >= 1.6 || db > df ? 'back' : 'front';
        if (want !== tSide && (vt - tSideT > 0.8 || (tSide === 'front' ? df : db) < 1.8)) { tSide = want; tSideT = vt; fresh = true; }
        if (tSide === 'front') {
          const [ax, az, , , ay] = D.at(tr, s0 + Math.max(1.8, df));
          tgt = new V(ax, Math.max(ay, sy) + 2.1, az); look.set(sx - ux * 1.5, sy + 0.6, sz - uz * 1.5);
        } else {
          const [bx, bz, , , by] = D.at(tr, s0 - Math.max(1.0, Math.min(2.6, db))), ay = D.at(tr, s0 + 2.5)[4];
          tgt = new V(bx, Math.max(by, sy) + 2.0, bz); look.set(sx + ux * 2.5, ay + 0.8, sz + uz * 2.5);
        }
      } else if (s) {                              // 樓梯間：兩道中間上方、人的側後方
        const g = s.g, [u] = g.toUV(sx, sz), [cx, cz] = g.toXZ(Math.max(g.s0 * 0.5, Math.min(g.L - 0.3, u)), g.Wd / 2);
        {                                   // 跟「你」：鏡頭固定在轉角平台上方，往上走時先正面拍走上來、轉彎後拍背影（不會卡進上面那段樓梯）
          const [, v] = g.toUV(sx, sz), [lx, lz] = g.toXZ(g.L - 0.4, g.Wd / 2), ly = v < g.Wd / 2 ? sf.y + 1.8 : sf.y - 1.8;
          tgt = new V(lx, ly + 1.5, lz);
        }
        look.set(sx, sy + 0.7, sz);
      }
      if (!tgt) { mode0 = null; return; }
      const m = view || (s ? 'stair' : 'me');
      if (!mode0) camP.copy(c.camera.position);
      if (fresh) { camP.copy(tgt); fresh = false; }
      camP.lerp(tgt, mode0 && mode0 !== m ? 0.08 : view === 'kid' ? 0.3 : 0.15); mode0 = m;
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

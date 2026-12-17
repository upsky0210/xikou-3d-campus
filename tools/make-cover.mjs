#!/usr/bin/env node
/* 拍封面圖（js/cover.js 一打開網頁就秀的那張）
 *
 *   node tools/make-cover.mjs
 *
 * 用無頭 Chrome（顯示卡）打開 ?covershot，現場拍兩張：寬螢幕 1920×1080、手機直立 900×1600，
 * 存成 img/cover-wide.webp、img/cover-tall.webp，紙條位置和名稱寫進 js/cover-data.js。
 * 改了建築外觀、封面紙條（app.js 的 COVER_SPOTS）之後要重拍。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = [['wide', 1920, 1080], ['tall', 900, 1600]];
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cover-'));
const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1920,1600', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
const data = {};
try {
  await send('Page.enable'); await send('Runtime.enable');
  for (const [name, W, H] of SHOTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/?covershot` });
    let ok = false;
    for (let i = 0; i < 120 && !ok; i++) { await sleep(500); ok = await run('return !!window.__coverShot').catch(() => false); }
    if (!ok) throw new Error('校園沒有在 60 秒內蓋好');
    await sleep(1500);                                    // 等字型、貼圖
    const r = await run('return window.__coverShot()');
    const file = `img/cover-${name}.webp`;
    fs.writeFileSync(path.join(ROOT, file), Buffer.from(r.url.split(',')[1], 'base64'));
    data[name] = { img: file, w: r.w, h: r.h, pos: r.pos.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]) };
    data.spots = r.spots;
    console.log(`${file}  ${r.w}×${r.h}  ${(fs.statSync(path.join(ROOT, file)).size / 1024).toFixed(0)} KB`);
  }
  fs.writeFileSync(path.join(ROOT, 'js/cover-data.js'), `/* 封面圖和紙條位置（tools/make-cover.mjs 自動產生，不要手改；js/cover.js 用） */\nwindow.COVER_SHOT = ${JSON.stringify(data, null, 1)};\n`);
  console.log('已寫入 js/cover-data.js');
} finally {
  ws.close(); proc.kill(); srv.close();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome 還沒放開檔案 */ }
}

// Builds the film from the real pages, the voice and shots.js. Needs Chrome and ffmpeg.
//   node film/cut.mjs                              film/who-said-go.mp4
//   node film/cut.mjs sound                        only new sound, on the picture that is there
//   node film/cut.mjs sheet OUT.jpg [every] [from] [to]    a contact sheet (COLS=4)
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const here = import.meta.dirname, root = path.join(here, '..'), FPS = 30, OUT = path.join(here, 'who-said-go.mp4');
const mode = process.argv[2] ?? 'film', tmp = path.join(here, 'work', String(process.pid)); fs.mkdirSync(tmp, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const lines = JSON.parse(fs.readFileSync(`${here}/lines.json`));
const file = `${here}/voice/times.json`, real = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
const guess = (row) => { let t = 0; const at = row[1].map((w) => { const s = t; t += w.length / 15 + .5; return s; }); return { s: t, at }; }; // only until the voice is there
const missing = lines.filter((r) => !real[r[0]]).map((r) => r[0]); if (missing.length) console.log('No voice yet for:', missing.join(', '));
const times = Object.fromEntries(lines.map((r) => [r[0], real[r[0]] ?? guess(r)]));

const TYPE = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0]; if (u === '/film/times') return r.end(JSON.stringify(times));
  if (u === '/film/check') return r.end(fs.readFileSync(path.join(root, 'docs/cloud-check.txt')));
  const f = path.join(root, path.normalize(u)); if (!/^\/(film|demo)\//.test(u) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] ?? 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));

const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--user-data-dir=${tmp}/chrome`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((r) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)\//); if (m) r(m[1]); }); });
const [tab] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'page');
const sock = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { sock.onopen = r; });
let id = 0; const wait = new Map();
sock.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); sock.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const d = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (d.error || d.result.exceptionDetails) throw Error(expression + ' ' + (d.error?.message ?? d.result.exceptionDetails.exception?.description)); return d.result.result.value; };
const shot = async (quality) => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true })).result.data, 'base64');

const loud = (f, af = 'anull') => { const s = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `${af},ebur128=peak=true`, '-f', 'null', '-']).stderr.toString().split('Summary:').pop(); return { I: +s.match(/I:\s+(-?[\d.]+)/)[1], TP: +s.match(/Peak:\s+(-?[\d.]+)/)[1] }; };
function sound(cues, clicks, total) {
  const said = cues.filter((c) => real[c.key]), args = said.flatMap((c) => ['-i', `${here}/voice/${c.key}.wav`]);
  const voice = said.map((c, i) => `[${i}:a]atrim=${c.from}:${c.to},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${(c.to - c.from - .03).toFixed(3)}:d=0.03,aresample=48000,adelay=${Math.round(c.start * 1000)}:all=1[v${i}]`);
  // A soft tick for each click on screen, made here.
  const ticks = clicks.map((t, i) => `aevalsrc='0.10*sin(2*PI*1500*t)*exp(-170*t)+0.07*sin(2*PI*420*t)*exp(-90*t)':d=0.08:s=48000,adelay=${Math.round(t * 1000)}:all=1[k${i}]`);
  ff(...args, '-filter_complex', `${[...voice, ...ticks].join(';')};${said.map((_, i) => `[v${i}]`).join('')}${clicks.map((_, i) => `[k${i}]`).join('')}amix=inputs=${said.length + clicks.length}:normalize=0,highpass=f=70,apad,atrim=0:${total}[o]`, '-map', '[o]', '-ac', '2', `${tmp}/v.wav`);
  return `volume=${(-16 - loud(`${tmp}/v.wav`).I).toFixed(2)}dB,alimiter=limit=0.79:attack=3:release=80:level=false`;
}
let code = 0;
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/film/film.html` });
  for (let i = 0; !(await js('window.ready === true').catch(() => false)); i++) { if (i > 150) throw Error('The film page did not get ready'); await new Promise((r) => setTimeout(r, 200)); }
  const { total, cues, clicks } = await js('({ total: TOTAL, cues: CUES, clicks: CLICKS })'), N = Math.round(total * FPS);
  console.log(total.toFixed(2), 's');
  if (mode === 'sheet') {
    const every = +(process.argv[4] ?? 3), from = +(process.argv[5] ?? 0), to = Math.min(total - .04, +(process.argv[6] ?? total)), cols = +(process.env.COLS ?? 4); let k = 0, next = from;
    for (let f = 0; f / FPS <= to; f++) { const t = f / FPS, want = t >= next - 1e-6; if (want || f % 3 === 0) await js(`tick(${t + 1e-4})`); if (want) { fs.writeFileSync(`${tmp}/s${String(k++).padStart(4, '0')}.jpg`, await shot(88)); next += every; } }
    ff('-start_number', '0', '-i', `${tmp}/s%04d.jpg`, '-vf', `scale=${Math.floor(2000 / cols / 2) * 2}:-2,tile=${cols}x${Math.ceil(k / cols)}:padding=4`, '-frames:v', '1', '-q:v', '3', process.argv[3]); console.log(k, 'pictures');
  } else {
    const clean = sound(cues, clicks, total);
    if (mode === 'sound') ff('-i', OUT, '-i', `${tmp}/v.wav`, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', clean, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', `${tmp}/film.mp4`);
    else {
      const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', `${FPS}`, '-i', '-', '-i', `${tmp}/v.wav`, '-vf', 'scale=in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-af', clean, '-c:v', 'libx264', '-preset', 'medium', '-threads', '4', '-crf', '17', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', `${N / FPS}`, `${tmp}/film.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
      const done = new Promise((r) => enc.on('close', r)), t0 = Date.now();
      for (let f = 0; f < N; f++) { await js(`tick(${f / FPS + 1e-4})`); if (!enc.stdin.write(await shot(94))) await new Promise((r) => enc.stdin.once('drain', r)); if (f % 600 === 599) console.log((f + 1) / FPS, 's drawn in', Math.round((Date.now() - t0) / 1000), 's'); }
      enc.stdin.end(); if (await done) throw Error('ffmpeg failed');
    }
    fs.renameSync(`${tmp}/film.mp4`, OUT); console.log('loudness', loud(OUT));
  }
} catch (e) { console.log(e.stack); code = 1; }
chrome.kill(); srv.close(); srv.closeAllConnections(); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
process.exit(code);

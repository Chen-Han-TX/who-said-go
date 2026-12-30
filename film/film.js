// Draws any moment of the film. The pages in the frames are the real audit pages; a "click" is a click on the real button.
import { cards } from './cards.js';
import { plan } from './shots.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a, b, k) => a + (b - a) * k;
const VIEW = { w: 1920, h: 930 }, PAGE = { real: 1180, slim: 760, log: 560, script: 760, cloud: 760 }; // the same pages in narrower windows, so the small print gets big

// Time inside the pages is film time, so the green boxes fill at the same speed in every render.
let now = -99; const timers = [];
const frames = Object.fromEntries(Object.keys(PAGE).map((id) => [id, $(id)]));
const settle = (ms = 6) => new Promise((r) => setTimeout(r, ms));
async function run(t) {
  now = t;
  for (let i = 0; i < 60; i++) {
    timers.sort((a, b) => a.at - b.at);
    if (!timers.length || timers[0].at > t) break;
    const x = timers.shift(); now = Math.min(t, x.at); x.fn(); await settle(3);
  }
  now = t;
}
const loaded = (f) => (f.contentDocument?.readyState === 'complete' && f.contentDocument.querySelector('.trail') ? null : new Promise((r) => f.addEventListener('load', r, { once: true })));
const doc = (name) => frames[name].contentDocument;
function find(name, sel) {
  const d = doc(name);
  if (typeof sel === 'function') return sel(d);
  const [css, text] = sel.split(' :: '); // "p :: words" is the first p that holds these words
  return text ? [...d.querySelectorAll(css)].find((x) => x.textContent.includes(text)) : d.querySelector(css);
}
function box(name, sel) { // in page pixels
  const el = find(name, sel); if (!el) throw Error(`Nothing found: ${name} ${sel}`);
  const [, , words] = typeof sel === 'string' ? sel.split(' :: ') : [];
  let r = el.getBoundingClientRect();
  if (words) { // only these words inside the element
    const walk = doc(name).createTreeWalker(el, 4); let n;
    while ((n = walk.nextNode())) { const i = n.data.indexOf(words); if (i >= 0) { const g = doc(name).createRange(); g.setStart(n, i); g.setEnd(n, i + words.length); r = g.getBoundingClientRect(); break; } }
  }
  if (!r.width) throw Error(`Not visible: ${name} ${sel}`);
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

const { shots, cues, clicks, total } = plan(await (await fetch('/film/times')).json(), await (await fetch('/film/lines.json')).json());
await Promise.all(Object.values(frames).map(loaded));
for (const f of Object.values(frames)) { const w = f.contentWindow; w.setTimeout = (fn, ms) => timers.push({ fn, at: now + ms / 1000 }); w.scrollTo = () => {}; }
for (let i = 0; i < 100 && !doc('cloud').body.dataset.ready; i++) await settle(30);
await document.fonts.ready;
const draw = cards({ $, clamp, ease, mix });

// The seals are checked once before the film starts, so the first picture is all green.
doc('real').getElementById('sealcheck').click();
for (let i = 0; i < 200 && doc('real').getElementById('sealsay').className !== 'ok'; i++) { await settle(10); await run(now + .05); }
timers.length = 0; now = 0;

function where(key, t, from) { // the part of the page the camera wants
  const b = box(key.f, key.on), drift = 1 - .007 * clamp(t - from, 0, 12), w = PAGE[key.f] < 1000 ? Math.max(PAGE[key.f] - 12, key.w * drift) : key.w * drift, h = w * VIEW.h / VIEW.w;
  const cx = key.left ? b.x - key.left + w / 2 : b.x + b.w / 2;
  const page = PAGE[key.f];
  return { x: w >= page ? page / 2 - w / 2 : clamp(cx - w / 2, 0, page - w), y: Math.max(0, b.y + b.h * (key.part ?? .5) - h * (key.at ?? .48)), w };
}
function camera(shot, t) {
  const keys = shot.cam; let i = 0; while (keys[i + 1] && t >= keys[i + 1].t - (keys[i + 1].cut ? 0 : keys[i + 1].move ?? 1)) i++;
  const k = keys[i], move = k.move ?? 1, start = i ? k.t - (k.cut ? 0 : move) : shot.start, c = where(k, t, start);
  if (i && !k.cut && t < k.t) { const p = keys[i - 1], q = where(p, t, i > 1 ? p.t - (p.cut ? 0 : p.move ?? 1) : shot.start), e = ease((t - start) / move); return { f: k.f, x: mix(q.x, c.x, e), y: mix(q.y, c.y, e), w: mix(q.w, c.w, e) }; }
  return { f: k.f, ...c };
}
const fired = new Set();
window.TOTAL = total; window.CUES = cues; window.CLICKS = clicks.map((c) => c.t);
window.tick = async (t) => {
  for (const [i, c] of clicks.entries()) if (t >= c.t && !fired.has(i)) { fired.add(i); now = t; find(c.f, c.on).click(); await settle(12); }
  for (const s of shots) for (const [i, d] of (s.does ?? []).entries()) if (t >= d.t && !fired.has(s.key + i)) { fired.add(s.key + i); now = t; d.fn(doc(d.f)); await settle(5); }
  await run(t);
  const shot = shots.findLast((s) => t >= s.start) ?? shots[0];
  const card = shot.card?.find((c) => t >= c.from && t < c.to);
  for (const id of ['bill', 'lost', 'name', 'share', 'last']) $(id).style.display = card?.id === id ? 'block' : 'none';
  if (card) draw[card.id](t - card.from, card, t);
  $('label').style.display = shot.label ? 'grid' : 'none'; $('band').style.paddingLeft = shot.label ? '340px' : ''; $('band').style.paddingRight = shot.label ? '40px' : '';
  const who = !card && shot.tags?.find((x) => t >= x.from && t < x.to); $('tag').style.display = who ? 'block' : 'none'; if (who) $('tag').textContent = who.text;
  $('mark').style.opacity = $('spot').style.opacity = $('pointer').style.opacity = $('ring').style.opacity = 0;
  if (!card) {
    const c = camera(shot, t), z = VIEW.w / c.w, at = (b, pad = 0) => ({ x: (b.x - c.x) * z - pad, y: (b.y - c.y) * z - pad, w: b.w * z + 2 * pad, h: b.h * z + 2 * pad });
    for (const [n, f] of Object.entries(frames)) { f.style.visibility = n === c.f ? 'visible' : 'hidden'; if (n === c.f) f.style.transform = `scale(${z}) translate(${-c.x}px,${-c.y}px)`; }
    const s = shot.spots?.find((x) => t >= x.from - .3 && t < x.to);
    if (s) { const r = at(box(s.f, s.on), 14); Object.assign($('spot').style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', opacity: Math.min(ease((t - s.from + .3) / .4), ease((s.to - t) / .25)) }); }
    const m = shot.marks?.find((x) => t >= x.from);
    if (m) { // a red ring around one word in the box you can type in
      const el = find(m.f, m.on), css = frames[m.f].contentWindow.getComputedStyle(el), pen = document.createElement('canvas').getContext('2d'); pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const i = el.value.indexOf(m.word), b = box(m.f, m.on), x = b.x + parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth) + pen.measureText(el.value.slice(0, i)).width, r = at({ x, y: b.y + 7, w: pen.measureText(m.word).width, h: b.h - 14 }, 6), k = ease((t - m.from) / .25);
      if (i >= 0) Object.assign($('mark').style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', opacity: k, transform: `scale(${1.5 - .5 * k})` });
    }
    const mine = clicks.filter((k) => k.t > shot.start && k.t < shot.end), k = mine.find((x) => t < x.t + .9 && t > x.t - 1.5);
    if (k) {
      const r = at(box(k.f, k.on)), tx = r.x + Math.min(r.w * .5, 260), ty = r.y + r.h * .6, e = ease((t - k.t + 1.3) / 1.1);
      const x = mix(tx + 520, tx, e), y = mix(Math.min(ty + 330, 900), ty, e), press = 1 - .16 * Math.exp(-(((t - k.t) / .09) ** 2));
      Object.assign($('pointer').style, { opacity: Math.min(ease((t - k.t + 1.5) / .3), ease((k.t + .9 - t) / .3)), transform: `translate(${x - 9}px,${y - 5}px) scale(${press})` });
      const p = (t - k.t) / .5; if (p > 0 && p < 1) Object.assign($('ring').style, { left: x + 'px', top: y + 'px', opacity: 1 - p, transform: `scale(${.25 + p})` });
    }
  }
  const cue = cues.find((q) => t >= q.start && t < q.end); $('words').textContent = cue?.text ?? '';
  $('band').style.visibility = card?.id === 'last' && !cue ? 'hidden' : 'visible';
  await new Promise((r) => requestAnimationFrame(() => r()));
};
await window.tick(0);
window.ready = true;

// The drawn cards. Words in quotes are the real ones from demo/real-cloud. Same look as the page: light ground, dark ink, blue only for Maya's words.
export function cards({ $, clamp, ease, mix }) {
  const INK = '#16201c', SOFT = '#5b6762', LINE = '#cfd6d2', NO = '#a92a1d', GO = '#176b43', BLUE = '#1a3fb0';
  const svg = (id, inside) => { $(id).innerHTML = `<svg viewBox="0 0 1920 930">${inside}</svg>`; return (q) => $(id).querySelector(`[data-n="${q}"]`); };
  const box = (n, x, y, w, h, inside = '', more = '') => `<g data-n="${n}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#fff" stroke="${INK}" stroke-width="3" ${more}/>${inside}</g>`;
  const word = (x, y, text, size = 40, more = '') => `<text x="${x}" y="${y}" font-size="${size}" ${more}>${text}</text>`;
  const pop = (el, k, dy = 18) => { k = ease(k); el.style.opacity = k; el.style.transform = `translateY(${(1 - k) * dy}px)`; };
  const trace = (el, k) => { const n = el.getTotalLength(); el.style.strokeDasharray = `${n} ${n}`; el.style.strokeDashoffset = n * (1 - ease(k)); el.style.opacity = k > 0 ? 1 : 0; };

  // 0. The bill. What Otto wrote, what the price list in Meko says, and Maya's answer are quoted from the run.
  const paper = (n, x, y, w, h, inside) => `<g data-n="${n}"><path d="M${x} ${y}h${w}v${h - 26}${Array.from({ length: Math.round(w / 40) }, (_, i) => `l${-w / Math.round(w / 40) / 2} ${i % 2 ? 26 : 26}l${-w / Math.round(w / 40) / 2} -26`).join('')}z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>${inside}</g>`;
  const bill = svg('bill',
    paper('paper', 90, 70, 500, 540, word(130, 150, 'Bill A-1', 56, 'font-weight="700"') + word(130, 206, 'from Hillside Hall', 38, `style="fill:${SOFT}"`) + `<path d="M130 244h420" stroke="${LINE}" stroke-width="4"/>` + word(130, 316, 'Hall hire, one day', 42) + word(130, 372, '16 January 2027', 38, `style="fill:${SOFT}"`) + word(550, 530, '$150', 130, 'font-weight="700" text-anchor="end"'))
    + `<g data-n="ring"><rect x="204" y="412" width="370" height="146" rx="22" fill="none" stroke="${NO}" stroke-width="9"/></g>`
    + `<g data-n="otto"><rect x="690" y="70" width="580" height="178" rx="18" fill="${INK}"/><path d="M692 180l-46 34 60 8z" fill="${INK}"/>${word(726, 128, 'Otto, a Claude agent', 36, 'font-weight="600" style="fill:#b9c7c0"')}${word(726, 206, '“Maya allowed A-1.”', 53, 'font-weight="650" style="fill:#fff"')}</g>`
    + `<g data-n="maya">${word(726, 316, 'What Maya said', 36, `font-weight="600" style="fill:${SOFT}"`)}${['“You can book Hillside', 'Hall for Saturday the', '16th, up to $150.”'].map((w, i) => word(726, 384 + i * 66, w, 54, 'class="voice"')).join('')}</g>`
    + box('list', 1330, 70, 500, 540, word(1370, 150, 'Price list', 56, 'font-weight="700"') + word(1370, 206, 'kept in Meko', 38, `style="fill:${SOFT}"`) + `<path d="M1370 244h420" stroke="${LINE}" stroke-width="4"/>` + word(1370, 316, 'Hall hire, one day', 42) + word(1790, 530, '$120', 130, `font-weight="700" text-anchor="end"`))
    + `<g data-n="gate"><rect x="90" y="680" width="600" height="170" rx="14" fill="${INK}"/>${word(390, 785, 'The gate asks Maya', 54, 'font-weight="700" text-anchor="middle" style="fill:#fff"')}</g><path data-n="line" d="M690 765H770" stroke="${INK}" stroke-width="7" fill="none"/>`
    + `<g data-n="no">${word(800, 745, '“No. The price list says $120.', 60, 'class="voice"')}${word(800, 822, 'Ask them for the right bill.”', 60, 'class="voice"')}</g>`);

  // 1. What we said gets lost, and the actions stay.
  const chat = (n, x, title, inside) => box(n, x, 90, 540, 390, `<path d="M${x} 162h540" stroke="${LINE}" stroke-width="3"/>${word(x + 30, 140, title, 36, 'font-weight="650"')}${inside}`);
  const deeds = ['Paid $120', 'Posted a notice', 'Sent a message'];
  const lost = svg('lost', chat('a', 90, 'Chat with Claude', `<g data-n="said">${['You can book', 'Hillside Hall for', 'Saturday the 16th,', 'up to $150.'].map((w, i) => word(120, 232 + i * 66, w, 54, 'class="voice"')).join('')}</g>`)
    + [['b', 690, 'New chat, next day'], ['c', 1290, 'Chat with Codex']].map(([n, x, t]) => chat(n, x, t, `<g data-n="${n}1">${word(x + 30, 250, 'What did Maya', 44, `fill="${SOFT}" style="fill:${SOFT}"`)}${word(x + 30, 306, 'say again?', 44, `style="fill:${SOFT}"`)}</g>`)).join('')
    + deeds.map((d, i) => box(`d${i}`, 90 + i * 600, 580, 540, 110, word(120 + i * 600, 650, d, 46, 'font-weight="650"'))).join('')
    + deeds.map((_, i) => `<g data-n="q${i}">${word(120 + i * 600, 780, 'Who allowed this?', 46, `font-weight="650" style="fill:${NO}"`)}</g>`).join(''));

  // 2. Four agents, one memory. The key picture.
  const agents = [['Otto', 'Claude', 90], ['Pip', 'Claude', 285], ['Iris', 'Codex', 480], ['Juno', 'Codex', 675]];
  const items = ["Maya's words", 'Every decision', 'Lessons', 'Price list', 'Receipts'];
  const GX = 760, MX = 1180, mid = (y) => y + 72;
  const share = svg('share',
    agents.map(([, , y], i) => `<path data-n="l${i}" d="M430 ${mid(y)}C600 ${mid(y)} 600 ${330 + i * 46} ${GX} ${330 + i * 46}" fill="none" stroke="${INK}" stroke-width="5"/>`).join('')
    + `<path data-n="gm" d="M${GX + 160} 300H${MX}" stroke="${INK}" stroke-width="9" fill="none"/>`
    + `<path data-n="go" d="M${GX + 160} 560C1060 560 1060 770 ${MX} 770" stroke="${INK}" stroke-width="5" fill="none"/>`
    + [0, 1, 2].map((i) => `<g data-n="no${i}"><path d="M260 ${agents[i][2] + 144}v51" stroke="${SOFT}" stroke-width="5" stroke-dasharray="8 8"/><path d="M238 ${agents[i][2] + 148}l44 43m0-43l-44 43" stroke="${NO}" stroke-width="8" stroke-linecap="round"/></g>`).join('')
    + agents.map(([name, maker, y], i) => box(`a${i}`, 90, y, 340, 144, `${word(120, y + 62, name, 50, 'font-weight="700"')}<g data-n="v${i}">${word(120, y + 114, maker, 40, `style="fill:${SOFT}"`)}</g>`)).join('')
    + box('gate', GX, 230, 160, 420, `${word(GX + 80, 430, 'The', 42, 'font-weight="700" text-anchor="middle" style="fill:#fff"')}${word(GX + 80, 482, 'gate', 42, 'font-weight="700" text-anchor="middle" style="fill:#fff"')}`).replace('fill="#fff" stroke', `fill="${INK}" stroke`)
    + box('meko', MX, 60, 650, 520, word(MX + 40, 138, 'Meko', 64, 'font-weight="700"') + word(MX + 235, 134, 'one shared memory', 38, `style="fill:${SOFT}"`))
    + items.map((t, i) => `<g data-n="i${i}"><circle cx="${MX + 58}" cy="${205 + i * 76}" r="9" fill="${i ? INK : BLUE}"/>${word(MX + 90, 220 + i * 76, t, 48, i ? 'font-weight="550"' : 'class="voice"')}</g>`).join('')
    + `<g data-n="out">${[['Bank', 0, 180], ['Boards', 200, 220], ['Mail', 440, 210]].map(([t, x, w]) => `<rect x="${MX + x}" y="690" width="${w}" height="110" rx="12" fill="#fff" stroke="${INK}" stroke-width="3"/>${word(MX + x + w / 2, 760, t, 42, 'font-weight="650" text-anchor="middle"')}`).join('')}</g>`
    + `<g data-n="jobs">${word(1000, 260, 'The bake sale', 60, 'font-weight="700"')}${['Book the hall', 'Put up notices', 'Write to the parents', 'Buy cups and napkins'].map((j, i) => `<g data-n="j${i}"><rect x="1002" y="${316 + i * 92}" width="38" height="38" rx="6" fill="#fff" stroke="${INK}" stroke-width="4"/>${word(1070, 352 + i * 92, j, 50)}</g>`).join('')}</g>`
    + `<g data-n="real">${word(90, 890, 'Real agents', 42, `font-weight="700" style="fill:${GO}"`)}</g><g data-n="made">${word(MX, 868, 'Written by us: shops, money, Maya', 40, `font-weight="700" style="fill:${NO}"`)}</g>`
    + [0, 1, 2, 3].map((i) => `<circle data-n="p${i}" r="13" fill="${BLUE}" opacity="0"/>`).join('') + `<circle data-n="lesson" r="15" fill="${GO}" opacity="0"/>`);
  // before Meko appears: what they have to do
  const along = (el, k) => el.getPointAtLength(el.getTotalLength() * clamp(k));
  function travel(dot, i, k) { // from an agent, through the gate, into Meko (or back, when k runs down)
    const el = share(dot); if (k <= 0 || k >= 1) { el.style.opacity = 0; return; }
    const p = k < .5 ? along(share(`l${i}`), k * 2) : k < .62 ? { x: mix(GX, GX + 160, (k - .5) / .12), y: mix(330 + i * 46, 300, (k - .5) / .12) } : along(share('gm'), (k - .62) / .38);
    el.style.opacity = 1; el.setAttribute('cx', p.x); el.setAttribute('cy', p.y);
  }

  $('last').innerHTML = `<div style="position:absolute;inset:0;display:grid;place-content:center;gap:26px;text-align:center;padding-top:60px"><div data-n="t" style="font-size:150px;font-weight:700;letter-spacing:-.03em;line-height:1">Who Said Go</div><div data-n="s" style="font:58px 'Iowan Old Style',Palatino,Georgia,serif;color:${BLUE}">“You can book Hillside Hall for Saturday the 16th, up to $150.”</div><div data-n="u" style="font-size:46px;font-weight:600;margin-top:46px">github.com/Chen-Han-TX/who-said-go</div><div data-n="m" style="font-size:38px;color:${SOFT}">Made with Meko</div></div>`;
  const last = (n) => $('last').querySelector(`[data-n="${n}"]`);

  $('name').innerHTML = `<div style="position:absolute;inset:0;display:grid;place-content:center;gap:34px;text-align:center"><div data-n="t" style="font-size:170px;font-weight:700;letter-spacing:-.03em;line-height:1">Who Said Go</div><div data-n="s" style="font:74px 'Iowan Old Style',Palatino,Georgia,serif;color:${BLUE}">Which sentence allows this?</div></div>`;
  const name = (n) => $('name').querySelector(`[data-n="${n}"]`);

  return {
    bill(t, c, now) {
      const [, b, p, g] = c.marks.map((x) => now - x);
      pop(bill('otto'), (b - .15) / .45); pop(bill('maya'), (b - 1.7) / .5); pop(bill('list'), (p - .1) / .5); pop(bill('ring'), (p - 1.1) / .35, 0);
      pop(bill('gate'), (g - .1) / .45); trace(bill('line'), (g - 1.2) / .4); pop(bill('no'), (g - 1.7) / .5);
      $('bill').firstElementChild.style.transform = `scale(${1 + .0012 * t})`;
    },
    name(t) { pop(name('t'), t / .45); pop(name('s'), (t - 1.9) / .6); $('name').firstElementChild.style.transform = `scale(${1 + .006 * t})`; },
    lost(t, c, now) {
      const [a, b, q] = c.marks; const said = now - a, gone = now - b, ask = now - q;
      pop(lost('a'), 1); lost('said').style.opacity = 1;
      deeds.forEach((_, i) => pop(lost(`d${i}`), (said - .3 - i * .55) / .5));
      ['b', 'c'].forEach((n, i) => { pop(lost(n), (gone - i * 1.9) / .6); pop(lost(`${n}1`), (gone - .5 - i * 1.9) / .6); });
      lost('said').style.opacity = 1 - .82 * ease((gone - .6) / 2.2); // the words fade as the chats move on
      deeds.forEach((_, i) => pop(lost(`q${i}`), (ask - .1 - i * .35) / .45));
    },
    share(t, c, now) {
      const [a, b, m, w, g, r] = c.marks.map((x) => now - x);
      agents.forEach((_, i) => { pop(share(`a${i}`), i ? (a + .1 - i * .3) / .45 : 1); pop(share(`v${i}`), (b - (i < 2 ? 0 : 1.1)) / .4, 0); });
      [0, 1, 2].forEach((i) => { const k = b - 2.1 - i * .2; pop(share(`no${i}`), k / .4 * (1 - clamp((m - .2) / .4)), 0); });
      [0, 1, 2, 3].forEach((i) => pop(share(`j${i}`), (a - .3 - i * .35) / .4)); share('jobs').style.opacity = 1 - ease((m + .6) / .4);
      pop(share('gate'), (m + .1) / .5); pop(share('meko'), (m - .5) / .5);
      agents.forEach((_, i) => trace(share(`l${i}`), (m - .1 - i * .18) / .8)); trace(share('gm'), (m - .9) / .5);
      const step = (c.marks[4] - c.marks[3] - .6) / items.length;
      items.forEach((_, i) => pop(share(`i${i}`), (w - .05 - i * step) / .4));
      agents.forEach((_, i) => travel(`p${i}`, i, (m - 1.2 - i * .3) / 1.5));
      // One lesson goes from Iris (Codex) into Meko, and from there to Pip (Claude).
      const k = (w - 1.7) / 1.5; travel('lesson', k < 1.1 ? 2 : 1, k < 1.1 ? k : 1 - (k - 1.1));
      pop(share('out'), (g - .7) / .5); trace(share('go'), (g - .6) / .7);
      share('gate').style.transformOrigin = '840px 440px'; if (g > 0) share('gate').style.transform = `scale(${1 + .09 * Math.sin(Math.PI * clamp(g / .7))})`; pop(share('real'), (r - .1) / .4); pop(share('made'), (r - 1.4) / .4);
      const z = 1 + .012 * clamp(t / 22); $('share').firstElementChild.style.transform = `scale(${z})`;
    },
    last(t) {
      pop(last('t'), t / .5); pop(last('s'), (t - .5) / .6); pop(last('u'), (t - 1.3) / .6); pop(last('m'), (t - 1.8) / .6);
      $('last').firstElementChild.style.transform = `scale(${1 + .006 * t})`;
    },
  };
}

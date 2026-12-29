// The plan of the film: which part of which real page is on screen at which moment. Times hang on the voice.
const GAP = .2; // a little more air between two sentences than the voice leaves
export function plan(times, lines) {
  const shots = [], cues = [], clicks = []; let clock = 0;
  const add = (key, lead, tail, make) => {
    const text = lines.find((l) => l[0] === key)[1], v = times[key], start = clock, begin = start + lead, last = v.s + (text.length - 1) * GAP, end = begin + last + tail;
    const at = (i, plus = 0) => begin + (i < text.length ? v.at[i] + i * GAP : last) + plus; // the moment caption i starts
    text.forEach((words, i) => cues.push({ key, text: words, from: v.at[i], to: v.at[i + 1] ?? v.s, start: at(i), end: i + 1 < text.length ? at(i + 1) : at(i + 1, Math.min(tail, .5)) }));
    shots.push({ key, start, end, ...make({ at, start, end }) }); clock = end;
  };
  const cam = (t, f, on, w, more = {}) => ({ t, f, on, w, ...more });
  const spot = (from, to, f, on) => ({ from, to, f, on });
  const tag = (from, to, text) => ({ from, to, text });
  const click = (t, f, on) => { clicks.push({ t, f, on }); };
  // real: the page of the real run. slim: the same page in a narrow window. log: narrower still, for the small print. script: the scripted story, narrow.
  const R = 'real', N = 'slim', L = 'log', S = 'script', cut = { cut: true };
  const open = (id) => (d) => { d.querySelector(id).open = true; };
  const show = (id) => (d) => { d.querySelectorAll('.trail.on').forEach((x) => x.classList.remove('on')); d.querySelector(id).classList.add('on'); };
  const wide = { left: 18 }, pane = { left: 160 }; // pane: the detail on the right, with the days beside it

  add('open', .25, 1.9, ({ at }) => {
    const press = at(1, .6);
    click(press, R, '#change');
    return {
      cam: [cam(0, R, '#sealsay', 1070, { left: 44, at: .5 }), cam(at(1, .1), R, '#sealwords', 800, { left: 34, at: .55 }), cam(at(2, .5), R, '#sealsay', 1050, { left: 44, at: .47, move: .9 })],
      spots: [spot(at(0, .5), at(1, -.1), R, '#sealwords')],
      marks: [{ from: press + .15, f: R, on: '#sealwords', word: '$950' }],
    };
  });

  add('why', .45, .9, ({ at, start }) => ({
    card: [{ id: 'lost', from: start, to: at(3, -.15), marks: [at(0), at(1), at(2)] }],
    cam: [cam(at(3), N, 'h1', 790, { ...wide, at: .3, cut: true }), cam(at(3, 1.9), N, '.lead', 790, { ...wide, at: .52, move: 1.1 })],
    spots: [spot(at(3, 1.9), at(4, .5), N, '.lead')],
  }));

  add('share', .45, 1.2, ({ at, start, end }) => ({ card: [{ id: 'share', from: start, to: end + 1, marks: [0, 1, 2, 3, 4, 5].map((i) => at(i)) }] }));

  add('bill', .45, 1.1, ({ at, start }) => ({
    does: [{ t: start, f: L, fn: open('#run-1') }, { t: at(2, -.1), f: R, fn: show('#D1') }],
    cam: [cam(start, L, '#run-1 .got :: Hillside Hall hire', 590, wide), cam(at(1, .3), L, '#run-1 .says', 590, { ...wide, at: .45 }), cam(at(2, -.1), R, '#D1 .step:nth-child(2) .what p', 620, { ...pane, at: .5, cut: true }), cam(at(3, 1.1), R, '#D1 .step:nth-child(1) blockquote', 620, { ...pane, at: .5 })],
    spots: [spot(at(0, .4), at(1, -.1), L, '#run-1 .got :: Hillside Hall hire'), spot(at(1, .5), at(2, -.15), L, '#run-1 .says'), spot(at(2, .3), at(2, 2.1), R, '#D1 .step:nth-child(2) .what p'), spot(at(2, 2.45), at(3, .2), R, '#D1 .step:nth-child(2) .what p :: Hall hire, one day :: Hall hire, one day: $120'), spot(at(3, 1.2), at(4, .8), R, '#D1 .step:nth-child(1) blockquote')],
    tags: [tag(start, at(2, -.1), 'Otto, a Claude agent')],
  }));

  add('cut', .45, 1, ({ at, start }) => ({
    does: [{ t: start, f: L, fn: open('#run-2') }, { t: at(3, -.1), f: R, fn: show('#D3') }],
    cam: [cam(start, L, '#run-2 .got :: A-2","from', 590, wide), cam(at(1, .1), L, '#run-2 .got :: "answer":"go"', 590, { ...wide, at: .45 }), cam(at(1, (at(2) - at(1)) * .62), L, '#run-2 .call :: D3', 590, { ...wide, at: .5, move: .7 }), cam(at(3, -.1), R, '#D3 .step:nth-child(2) h3', 620, { ...pane, at: .4, cut: true })],
    spots: [spot(at(0, .3), at(1, -.7), L, '#run-2 .got :: A-2","from'), spot(at(1, .25), at(1, (at(2) - at(1)) * .62 - .6), L, '#run-2 .got :: "answer":"go" :: "answer":"go"'), spot(at(1, (at(2) - at(1)) * .62 + .1), at(2, -.05), L, '#run-2 .call :: D3 :: pay'), spot(at(2, .3), at(3, -.15), L, '#run-2 .call .bad'), spot(at(3, .3), at(4, .5), R, '#D3 .step:nth-child(2) h3')],
    tags: [tag(start, at(3, -.1), 'Juno, a Codex agent')],
  }));

  add('resume', .45, 1.2, ({ at, start }) => ({
    does: [{ t: start, f: L, fn: open('#run-3') }],
    cam: [cam(start, L, '#run-3 > p', 590, { ...wide, at: .4 }), cam(at(1), L, '#run-3 .says :: D3 was started', 590, { ...wide, at: .5, cut: true }), cam(at(2, .3), L, '#run-3 .call :: look_outside', 590, { ...wide, at: .35 }), cam(at(3, .3), L, '#run-3 .says :: did not pay again', 590, { ...wide, at: .5 }), cam(at(4), N, '#outside h2', 790, { ...wide, at: .12, cut: true }), cam(at(4, 1.5), N, '#outside tbody tr', 790, { ...wide, at: .45 })],
    spots: [spot(at(0, .3), at(1, -.05), L, '#run-3 > p'), spot(at(1, .3), at(2, -.5), L, '#run-3 .says :: D3 was started'), spot(at(2, .5), at(2, (at(3) - at(2)) * .6), L, '#run-3 .call :: look_outside'), spot(at(2, (at(3) - at(2)) * .6 + .3), at(3, -.5), L, '#run-3 .got :: It did go through :: It did go through the first time.'), spot(at(3, .5), at(4, -.05), L, '#run-3 .says :: did not pay again :: I checked the hall payment and did not pay again'), spot(at(4, 1.2), at(5, .7), N, '#outside tbody tr')],
    tags: [tag(start, at(4), 'Otto, a Claude agent')],
  }));

  add('back', .65, 1.3, ({ at, start }) => {
    click(at(0, .8), N, '.row[href="#D3"]');
    const t = (at(2) - at(1)) / 3;
    return {
      does: [{ t: at(1, -.1), f: R, fn: show('#D3') }, { t: at(3, 1.4), f: N, fn: (d) => { d.querySelector('.check ol').parentElement.open = true; } }],
      cam: [cam(start, N, '.row[href="#D3"]', 790, { ...wide, at: .45 }), cam(at(1, -.1), R, '#D3 .step:nth-child(1) h3', 620, { ...pane, at: .35, cut: true }), cam(at(1, 2 * t + .1), R, '#D3 .step:nth-child(3) h3', 620, { ...pane, at: .4, move: .8 }), cam(at(2, .7), R, '#D3 blockquote', 620, { ...pane, at: .5, move: 1.1 }), cam(at(3), N, '.check li :: No AI model', 790, { ...wide, at: .4, cut: true }), cam(at(3, 2.6), N, '.check ol li :: One sentence must', 790, { ...wide, at: .5, move: 1.1 })],
      spots: [spot(at(1, .1), at(1, t - .05), R, '#D3 .step:nth-child(1) h3'), spot(at(1, t + .1), at(1, 2 * t - .6), R, '#D3 .step:nth-child(1) p:nth-of-type(2)'), spot(at(1, 2 * t + .2), at(2, -.35), R, '#D3 .step:nth-child(3) h3'), spot(at(2, .8), at(3, -.1), R, '#D3 blockquote'), spot(at(3, .3), at(3, 1.45), N, '.check li :: No AI model'), spot(at(3, 2.7), at(4, .9), N, '.check ol li :: One sentence must')],
    };
  });

  add('lesson', .45, 1.2, ({ at, start }) => ({
    does: [{ t: start, f: L, fn: open('#run-5') }, { t: at(1, -.1), f: L, fn: open('#run-6') }, { t: at(1, 1.4), f: R, fn: show('#D8') }],
    cam: [cam(start, L, '#run-5 .call :: 120 characters', 590, wide), cam(at(1, -.1), L, '#run-6 .got :: 120 characters', 590, { ...wide, cut: true }), cam(at(1, 1.5), R, '#D8 .step .bad', 620, { ...pane, at: .55, cut: true }), cam(at(2), N, '#surprises li:nth-child(2)', 790, { ...wide, at: .5, cut: true })],
    spots: [spot(at(0, .5), at(0, 2.5), L, '#run-5 .got :: Only the first 120 :: Only the first 120 characters are shown. 99 are missing.'), spot(at(0, 2.85), at(1, -.15), L, '#run-5 .call :: 120 characters'), spot(at(1, .2), at(1, 1.45), L, '#run-6 .got :: 120 characters'), spot(at(1, 1.8), at(2, -.05), R, '#D8 .step .bad'), spot(at(2, .4), at(2, 2.4), N, '#surprises li:nth-child(2) h3'), spot(at(2, 2.75), at(3, .8), N, '#surprises li:nth-child(2) p :: A shared memory :: A shared memory can warn an agent. It cannot make the agent act on the warning.')],
    tags: [tag(start, at(1, -.1), 'Iris, a Codex agent'), tag(at(1, -.1), at(2), 'Pip, a Claude agent')],
  }));

  add('gate', .45, 1.3, ({ at, start }) => {
    click(at(1, -.35), S, 'nav a[href^="#B"]');
    return {
      label: true,
      cam: [cam(start, S, '.kind', 790, { ...wide, at: .45 }), cam(at(1, -.7), S, 'nav ul', 790, { ...wide, at: .45 }), cam(at(1, .5), S, '.trail[id="B31"] table', 790, { ...wide, at: .5, cut: true }), cam(at(2, .3), S, '.trail[id="B31"] table + p', 790, { ...wide, at: .5 }), cam(at(3, -.05), S, '#outside tbody tr :: Refused', 790, { ...wide, at: .5, cut: true })],
      spots: [spot(at(0, .4), at(1, -1.6), S, '.kind'), spot(at(1, .9), at(2, -.4), S, '.trail[id="B31"] table'), spot(at(2, .5), at(3, -.1), S, '.trail[id="B31"] table + p'), spot(at(3, .5), at(4, .8), S, '#outside tbody tr :: Refused')],
      tags: [tag(at(3, -.05), at(4, 9), "The bank's own list")],
    };
  });

  add('forget', .45, 1.2, ({ at, start }) => ({
    label: true,
    does: [{ t: start, f: S, fn: show('#S4') }],
    cam: [cam(start, S, '#S4 blockquote', 790, { ...wide, at: .35 }), cam(at(1, .2), S, '#S4 .rest li :: D14', 790, { ...wide, at: .6 }), cam(at(2), S, '#outside tbody tr :: Paper cups', 790, { ...wide, at: .5, cut: true })],
    spots: [spot(at(0, .5), at(1, -.5), S, '#S4 p :: Taken back'), spot(at(1, .4), at(2, -.05), S, '#S4 .rest li :: D14'), spot(at(2, .35), at(3, .8), S, '#outside tbody tr :: Paper cups')],
    tags: [tag(at(2), at(3, 9), "The bank's own list")],
  }));

  add('sql', .45, 1.2, ({ at, start }) => {
    click(at(1, -.6), N, '#sql summary');
    const k = (at(2) - at(1)) * .6;
    return {
      cam: [cam(start, N, '#sql h2', 790, { ...wide, at: .3 }), cam(at(1, .9), N, '#sql table', 790, { ...wide, at: .5 }), cam(at(1, k + .7), N, '#sql pre', 790, { ...wide, at: .5, move: .8 }), cam(at(2, .3), N, '#sql .narrow', 790, { ...wide, at: .5 })],
      spots: [spot(at(0, .4), at(1, -1.7), N, '#sql .narrow'), spot(at(1, 1), at(1, k - .1), N, '#sql table'), spot(at(2, .4), at(3, .8), N, '#sql .narrow')],
    };
  });

  add('end', .45, 4.3, ({ at, start, end }) => ({
    does: [{ t: at(1, -.1), f: R, fn: show('#D3') }],
    cam: [cam(start, N, '.check li :: What it cannot know', 790, { ...wide, at: .5 }), cam(at(1, -.1), R, '#D3 h2', 620, { left: 34, at: .4, cut: true }), cam(at(2, .2), R, '#D3 blockquote', 620, { ...pane, at: .5, move: 1.2 })],
    spots: [spot(at(0, .3), at(1, -.15), N, '.check li :: What it cannot know'), spot(at(1, .3), at(2, -.9), R, '#D3 h2'), spot(at(2, .2), at(3, .2), R, '#D3 blockquote')],
    card: [{ id: 'last', from: at(3, .25), to: end + 1 }],
  }));
  clicks.sort((a, b) => a.t - b.t);
  return { shots, cues, clicks, total: clock };
}

// The plan of the film: which part of which real page is on screen at which moment. Times hang on the voice.
export function plan(times, lines) {
  const shots = [], cues = [], clicks = []; let clock = 0;
  const add = (key, lead, tail, make) => {
    const text = lines.find((l) => l[0] === key)[1], v = times[key], start = clock, begin = start + lead, end = begin + v.s + tail;
    const at = (i, plus = 0) => begin + (i < v.at.length ? v.at[i] : v.s) + plus; // the moment caption i starts
    text.forEach((words, i) => cues.push({ key, text: words, from: v.at[i], to: v.at[i + 1] ?? v.s, start: at(i), end: i + 1 < text.length ? at(i + 1) : at(i + 1, Math.min(tail, .5)), voice: (v.at[i + 1] ?? v.s) - v.at[i] }));
    shots.push({ key, start, end, ...make({ at, start, end }) }); clock = end;
  };
  const cam = (t, f, on, w, more = {}) => ({ t, f, on, w, ...more });
  const spot = (from, to, f, on) => ({ from, to, f, on });
  const click = (t, f, on) => { clicks.push({ t, f, on }); };
  const R = 'real', S = 'script', N = 'slim', M = 'scriptslim', cut = { cut: true };
  const open = (id) => (d) => { d.querySelector(id).open = true; };
  const show = (id) => (d) => { d.querySelectorAll('.trail.on').forEach((x) => x.classList.remove('on')); d.querySelector(id).classList.add('on'); };

  add('open', .25, 1.5, ({ at }) => {
    click(at(1, .75), R, '#change');
    return { cam: [cam(0, R, '#sealsay', 1070, { left: 44, at: .5 }), cam(at(1, .1), R, '#sealwords', 800, { left: 34, at: .55 }), cam(at(2, .4), R, '#sealsay', 1050, { left: 44, at: .47, move: .8 })], spots: [spot(at(0, .5), at(1, -.1), R, '#sealwords')] };
  });

  add('why', .3, .5, ({ at, start }) => ({
    card: [{ id: 'lost', from: start, to: at(3, -.15), marks: [at(0), at(1), at(2)] }],
    cam: [cam(at(3), R, 'h1', 980, { left: 40, at: .36, cut: true }), cam(at(3, 2), R, '.lead', 920, { left: 34, at: .5, move: 1.4 })],
    spots: [spot(at(3, 1.9), at(4, .4), R, '.lead')],
  }));

  add('share', .3, .8, ({ at, start, end }) => ({ card: [{ id: 'share', from: start, to: end + 1, marks: [at(0), at(1), at(2), at(3), at(4)], end }] }));

  add('bill', .3, .7, ({ at, start }) => {
    click(at(2, .1), R, '.row[href="#D1"]');
    return {
      does: [{ t: start, f: N, fn: open('#run-1') }],
      cam: [cam(start, N, '#run-1 .got :: Hillside Hall hire', 790, { left: 18 }), cam(at(1, .3), N, '#run-1 .says', 790, { left: 18, at: .45 }), cam(at(2, -.75), R, '.row[href="#D1"]', 1000, { left: 30, at: .3, cut: true }), cam(at(2, 1.1), R, '#D1 .step:nth-child(2) .what p', 620, { left: 160, at: .5, move: .8 }), cam(at(3, 1.2), R, '#D1 .step:nth-child(1) blockquote', 620, { left: 160, at: .5 })],
      spots: [spot(at(0, .7), at(1, -.1), N, '#run-1 .got :: Hillside Hall hire'), spot(at(1, .5), at(2, -1), N, '#run-1 .says'), spot(at(2, 1.3), at(3, .3), R, '#D1 .step:nth-child(2) .what p')],
    };
  });

  add('cut', .3, .6, ({ at, start }) => ({
    does: [{ t: start, f: N, fn: open('#run-2') }, { t: at(2, -.1), f: R, fn: show('#D3') }],
    cam: [cam(start, N, '#run-2 .got :: A-2","from', 790, { left: 18 }), cam(at(0, (at(1) - at(0)) * .62), N, '#run-2 .got :: "answer":"go"', 790, { left: 18, at: .45 }), cam(at(1, .3), N, '#run-2 .call .bad', 790, { left: 18, at: .5 }), cam(at(2, -.1), R, '#D3 .step:nth-child(2) h3', 620, { left: 160, at: .4, cut: true })],
    spots: [spot(at(0, .5), at(0, (at(1) - at(0)) * .62 - .9), N, '#run-2 .got :: A-2","from'), spot(at(1, .6), at(2, -.15), N, '#run-2 .call .bad'), spot(at(2, .3), at(3, .5), R, '#D3 .step:nth-child(2) h3')],
  }));

  add('resume', .3, .8, ({ at, start }) => ({
    does: [{ t: start, f: N, fn: open('#run-3') }],
    cam: [cam(start, N, '#run-3 > p', 790, { left: 18, at: .4 }), cam(at(1, .3), N, '#run-3 .got :: started :: started', 790, { left: 18, at: .45 }), cam(at(2, .3), N, '#run-3 .call :: look_outside', 790, { left: 18, at: .35 }), cam(at(3, .3), N, '#run-3 .says :: did not pay again :: I checked the hall payment and did not pay again', 790, { left: 18, at: .45 }), cam(at(4), N, '#outside h2', 790, { left: 18, at: .12, cut: true }), cam(at(4, 1.6), N, '#outside tbody tr', 790, { left: 18, at: .42 })],
    spots: [spot(at(0, .3), at(1, -.6), N, '#run-3 > p'), spot(at(1, .6), at(2, -.5), N, '#run-3 .says :: D3 was started'), spot(at(2, .6), at(3, -.5), N, '#run-3 .call :: look_outside'), spot(at(3, .6), at(4, -.1), N, '#run-3 .says :: did not pay again :: I checked the hall payment and did not pay again'), spot(at(4, 1.7), at(5, .6), N, '#outside tbody tr')],
  }));

  add('back', .5, .9, ({ at, start }) => {
    click(at(0, .9), R, '.row[href="#D3"]');
    return {
      does: [{ t: start, f: R, fn: show('#D1') }, { t: at(3, -.1), f: N, fn: (d) => { d.querySelector('.check details').open = true; } }],
      cam: [cam(start, R, '.row[href="#D3"]', 1100, { left: 30, at: .3 }), cam(at(1, .2), R, '#D3 .step:nth-child(1) h3', 620, { left: 160, at: .3 }), cam(at(1, (at(2) - at(1)) * .72), R, '#D3 .step:nth-child(3) h3', 620, { left: 160, at: .4, move: .7 }), cam(at(2, .7), R, '#D3 blockquote', 620, { left: 160, at: .5, move: 1.1 }), cam(at(3), N, '.check li :: No AI model', 790, { left: 18, at: .2, cut: true }), cam(at(3, 2.6), N, '.check details li', 790, { left: 18, at: .35, move: 1.6 })],
      spots: [...[['1) p:nth-of-type(2)', 0], ['1) h3', 1], ['3) h3', 2]].map(([x, i]) => { const step = (at(2) - at(1)) / 3; return spot(at(1, .15 + i * step + (i === 2 ? .25 : 0)), at(1, (i + 1) * step - (i === 2 ? .15 : 0)), R, `#D3 .step:nth-child(${x}`); }), spot(at(2, .8), at(3, -.1), R, '#D3 blockquote')],
    };
  });

  add('lesson', .3, .8, ({ at, start }) => {
    click(at(1, .35), R, '.row[href="#D8"]');
    return {
      does: [{ t: start, f: N, fn: open('#run-6') }],
      cam: [cam(start, N, '#run-6 .got :: 120 characters', 790, { left: 18 }), cam(at(1, -.35), R, '.row[href="#D8"]', 1000, { left: 30, at: .45, cut: true }), cam(at(1, 1.6), R, '#D8 .step .bad', 620, { left: 160, at: .55, move: .9 }), cam(at(2), R, '#surprises li:nth-child(2)', 620, { left: 24, at: .5, cut: true })],
      spots: [spot(at(0, .8), at(1, -.4), N, '#run-6 .got :: 120 characters'), spot(at(1, 1.8), at(2, -.1), R, '#D8 .step .bad')],
    };
  });

  add('gate', .3, .9, ({ at, start }) => {
    click(at(1, -.5), S, 'nav a[href^="#B"]');
    return {
      label: true,
      cam: [cam(start, S, '.kind', 950, { left: 40, at: .45 }), cam(at(1, -.8), S, 'nav ul', 1180, { at: .4 }), cam(at(1, 1.3), S, '.trail[id="B31"] table', 620, { left: 34, at: .45, move: 1.2 }), cam(at(2, .3), S, '.trail[id="B31"] table + p', 620, { left: 34, at: .5 }), cam(at(3), M, '#outside tbody tr :: Refused', 790, { left: 18, at: .45, cut: true })],
      spots: [spot(at(0, .4), at(1, -1.7), S, '.kind'), spot(at(1, 1.6), at(2, -.5), S, '.trail[id="B31"] table'), spot(at(2, .5), at(3, -.1), S, '.trail[id="B31"] table + p'), spot(at(3, .7), at(4, .7), M, '#outside tbody tr :: Refused')],
    };
  });

  add('forget', .3, .8, ({ at, start }) => ({
    label: true,
    does: [{ t: start, f: S, fn: show('#S4') }],
    cam: [cam(start, S, '#S4 h2', 620, { left: 34, at: .22 }), cam(at(1, .2), S, '#S4 .rest li :: D14', 620, { left: 34, at: .5 }), cam(at(2, .2), S, '#S4 .rest li :: D13', 620, { left: 34, at: .5 })],
    spots: [spot(at(0, .5), at(1, -.5), S, '#S4 p :: Taken back'), spot(at(1, .4), at(2, -.3), S, '#S4 .rest li :: D14'), spot(at(2, .4), at(3, .6), S, '#S4 .rest li :: D13')],
  }));

  add('sql', .3, .8, ({ at, start }) => {
    click(at(1, -.6), N, '#sql summary');
    return {
      cam: [cam(start, N, '#sql h2', 790, { left: 18, at: .3 }), cam(at(1, 1), N, '#sql table', 790, { left: 18, at: .5 }), cam(at(1, 1 + (at(2) - at(1) - 1) * .62), N, '#sql pre', 790, { left: 18, at: .5 }), cam(at(2, .4), N, '#sql .narrow', 790, { left: 18, at: .5 })],
      spots: [spot(at(1, 1.1), at(1, 1 + (at(2) - at(1) - 1) * .62 - .8), N, '#sql table'), spot(at(2, .5), at(3, .6), N, '#sql .narrow')],
    };
  });

  add('end', .3, 4.2, ({ at, start, end }) => {
    click(at(1, .3), R, '#restore');
    return {
      cam: [cam(start, N, '.check li :: What it cannot know', 790, { left: 18, at: .5 }), cam(at(1, -.5), R, '#sealsay', 1070, { left: 44, at: .5, cut: true })],
      spots: [spot(at(0, .3), at(1, -.55), N, '.check li :: What it cannot know')],
      card: [{ id: 'last', from: at(2, -.1), to: end + 1 }],
    };
  });
  clicks.sort((a, b) => a.t - b.t);
  return { shots, cues, clicks, total: clock };
}

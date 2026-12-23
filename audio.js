// Every sound is synthesised, so there are no audio files.
let ac, master, noiseBuf, rumble, crackle, gasLow, hiss, drone, gunBus, bank = {}, muted = false, mode = 'gun';
const rnd = (a, b) => a + Math.random() * (b - a);

/* One gunshot, built from what you hear in a real one: the crack of the round, the body of the
   blast, a chest thump, and the bolt cycling a moment later. Several takes avoid a robotic repeat. */
function gunshot(ctx, heavy) {
  const sr = ctx.sampleRate, len = heavy ? .34 : .2, n = sr * len | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), T = 2 * Math.PI;
  let l1 = 0, l2 = 0, h1 = 0, ph = 0, ph2 = 0;
  const f0 = (heavy ? 150 : 215) * rnd(.95, 1.05), clk = (heavy ? .041 : .028) * rnd(.93, 1.07), ring = [2150, 3370, 4920].map(f => f * rnd(.96, 1.04));
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = Math.random() * 2 - 1;
    const cut = (heavy ? 3600 : 5200) * Math.exp(-t * (heavy ? 26 : 40)) + (heavy ? 260 : 480), a = 1 - Math.exp(-T * cut / sr);
    l1 += (w - l1) * a; l2 += (l1 - l2) * a; h1 += (w - h1) * .45;
    const crack = (w - h1) * Math.exp(-t * 420) * .95, body = l2 * Math.exp(-t * (heavy ? 17 : 32)) * (heavy ? 3.1 : 2.3);
    ph += T * (46 + f0 * Math.exp(-t * 34)) / sr; ph2 += T * (92 + f0 * 1.6 * Math.exp(-t * 48)) / sr;
    const thump = Math.sin(ph) * Math.exp(-t * (heavy ? 15 : 27)) * (heavy ? 1.15 : .7) + Math.sin(ph2) * Math.exp(-t * 38) * .4;
    let bolt = 0; const u = t - clk; if (u > 0) bolt = (ring.reduce((s, f, k) => s + Math.sin(T * f * u) * Math.exp(-u * (95 + k * 50)), 0) * .06 + w * Math.exp(-u * 330) * .13);
    d[i] = Math.tanh((crack + body + thump) * 1.5) * .82 * Math.min(1, t * 2500) + bolt;
  }
  const f = sr * .02 | 0; for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f;
  let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) d[i] *= .9 / m; return b;
}
// The tail that rolls off after a burst: a few early slaps, then a darkening wash.
function tail(ctx) {
  const sr = ctx.sampleRate, n = sr * 1.5 | 0, b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / sr; l += ((Math.random() * 2 - 1) - l) * (.5 * Math.exp(-t * 3.4) + .03); d[i] = l * Math.exp(-t * 4.6) * (t < .012 ? 0 : 1); } for (const [t, g] of [[.021, .7], [.037, -.5], [.058, .42], [.093, .3]]) d[(t + c * .004) * sr | 0] += g; }
  return b;
}
export function buildGun(ctx, out) {
  for (const k of ['gun', 'light']) bank[k] = Array.from({ length: 7 }, () => gunshot(ctx, k === 'gun'));
  const bus = ctx.createGain(), cv = ctx.createConvolver(), wet = ctx.createGain(), low = ctx.createBiquadFilter(), air = ctx.createBiquadFilter();
  low.type = 'peaking'; low.frequency.value = 95; low.gain.value = 4; low.Q.value = .8; air.type = 'highshelf'; air.frequency.value = 7000; air.gain.value = -5;
  cv.buffer = tail(ctx); wet.gain.value = .3; bus.connect(low).connect(air).connect(out); air.connect(cv).connect(wet).connect(out); return bus;
}
export { bank };
const env = (v, a, d, t = ac.currentTime) => { const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(master); return g; };
function noise(v, a, d, type, f0, f1, q = .7) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), t = ac.currentTime;
  s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  s.connect(f).connect(env(v, a, d)); s.start(t, rnd(0, 1.5), a + d + .05);
}
function tone(type, f0, f1, v, a, d, delay = 0) {
  const o = ac.createOscillator(), t = ac.currentTime + delay; o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  o.connect(env(v, a, d, t)); o.start(t); o.stop(t + a + d + .05);
}
function loop(type, f, q) {
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
  s.connect(b).connect(g).connect(master); s.start(); return g;
}
const ok = () => ac && ac.state === 'running';
// Hits are rendered once into buffers, several takes of each, then played back at slightly different speeds.
const hits = { solid: [], panel: [], bang: [], groan: [] }; let lastHit = 0, lastGroan = 0;
function render(ctx, len, f) { const sr = ctx.sampleRate, n = sr * len | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); f(d, n, sr); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) d[i] *= .92 / m * Math.min(1, (n - i) / (sr * .05)); return b; }
// Tonnes of satellite into a pressure hull: a chest-deep slam, crushing metal, then the structure groaning.
const solidHit = ctx => render(ctx, 1.5, (d, n, sr) => {
  const T = 2 * Math.PI, modes = Array.from({ length: 11 }, (_, k) => ({ f: 88 * (1 + k * .83 + k * k * .11) * rnd(.93, 1.07), a: 1 / (1 + k * .55), t: rnd(2.4, 4.5) + k * 1.5, p: rnd(0, 6) })); let ph = 0, lp = 0, bp = 0, crush = 0, grain = 0; const g0 = rnd(140, 190);
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = Math.random() * 2 - 1; ph += T * (31 + 92 * Math.exp(-t * 19)) / sr; lp += (w - lp) * (.02 + .5 * Math.exp(-t * 30)); if (Math.random() < 1100 / sr * Math.exp(-t * 5.5)) grain = rnd(.4, 1); grain *= .994; bp += (w * grain - bp) * .22; crush = bp - crush * .35;
    let ring = 0; for (const m of modes) ring += Math.sin(T * m.f * t * (1 - .012 * t) + m.p) * m.a * Math.exp(-t * m.t);
    const groan = Math.sin(T * g0 * t + 5 * Math.sin(T * 5.1 * t) + 2.2 * Math.sin(T * g0 * .5 * t)) * Math.exp(-((t - .5) ** 2) * 12) * .1;
    d[i] = Math.tanh((Math.sin(ph) * Math.exp(-t * 6.2) * 1.5 + lp * Math.exp(-t * 11) * 2.4 + crush * 1.25 + ring * .24 * Math.min(1, t * 400) + groan) * 1.55);
  }
});
// Through a solar wing: thin sheet and wiring ripping, then the frame shuddering. No ringing glass.
const panelHit = ctx => render(ctx, .8, (d, n, sr) => {
  const T = 2 * Math.PI, g0 = rnd(62, 84); let h = 0, b = 0, l = 0, g = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, w = Math.random() * 2 - 1; if (Math.random() < 520 / sr * Math.exp(-t * 6)) g = rnd(.35, 1); g *= .992; const c = .2 * Math.exp(-t * 4) + .06; h += (w * g - h) * c; b += (h - b) * .03; l += (w - l) * .05; d[i] = Math.tanh((h - b) * 3.4 * Math.exp(-t * 4) + l * Math.exp(-t * 30) * 2.6 + Math.sin(T * g0 * t + 1.6 * Math.sin(T * 9 * t)) * Math.exp(-t * 6) * .55); }
});
// Metal bending past the point of springing back: it sticks and slips, and each slip rings the whole frame.
const metalGroan = ctx => render(ctx, 1.7, (d, n, sr) => {
  const T = 2 * Math.PI, f0 = rnd(105, 150), R = [1, 1.52, 2.27, 3.41, 4.9].map((k, i) => { const f = f0 * k * rnd(.96, 1.04), r = Math.exp(-(9 + i * 7) / sr * Math.PI); return { f, r, a: 1 / (1 + i * .5), x: 0, y: 0 }; }); let next = 0, kick = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, bow = Math.sin(Math.PI * Math.min(1, t / 1.6)) ** .6; if (t >= next) { const rate = 74 - 42 * t + 14 * Math.sin(t * 9); next = t + (1 / Math.max(16, rate)) * rnd(.8, 1.25); kick = rnd(.5, 1) * bow; }
    kick *= .93; lp += (kick * (Math.random() * 2 - 1) * .7 + kick * .6 - lp) * .35; let s = 0; const glide = 1 + .1 * Math.sin(t * 3.1) - .05 * t;
    for (const m of R) { const c = Math.cos(T * m.f * glide / sr), y = 2 * m.r * c * m.x - m.r * m.r * m.y + lp; m.y = m.x; m.x = y; s += y * m.a * (1 - m.r) * 9; } d[i] = Math.tanh(s * 1.4 + lp * .25);
  }
});
// The bomb: a hard crack, a long falling sub, a rolling roar, then crackling embers.
const bigBang = ctx => render(ctx, 4.6, (d, n, sr) => {
  const T = 2 * Math.PI; let ph = 0, l1 = 0, l2 = 0, g = 0, s = 0; for (let i = 0; i < n; i++) { const t = i / sr, w = Math.random() * 2 - 1; ph += T * (21 + 78 * Math.exp(-t * 3.4)) / sr; const c = .012 + .55 * Math.exp(-t * 7); l1 += (w - l1) * c; l2 += (l1 - l2) * (c * 1.4 > 1 ? 1 : c * 1.4); if (Math.random() < 95 / sr * Math.exp(-t * .7) * Math.min(1, t * 3)) g = rnd(.2, 1); g *= .9965; s += (w * g - s) * .5; const roll = .7 + .3 * Math.sin(T * 7 * t + 3 * Math.sin(T * 1.3 * t));
    d[i] = Math.tanh((w * Math.exp(-t * 260) * 1.2 + Math.sin(ph) * Math.exp(-t * 1.25) * 1.5 + l2 * (Math.exp(-t * 1.5) * 5.5 * roll) + s * .5) * 1.6); }
});
function play(set, v, rate, always) { if (!ok() || !set.length) return; const t = ac.currentTime, gap = t - lastHit; if (!always && gap < .035) return; if (!always) lastHit = t; const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner?.(); s.buffer = set[Math.random() * set.length | 0]; s.playbackRate.value = rate; g.gain.value = v * (gap < .1 && !always ? .75 : 1); s.connect(g); if (p) { p.pan.value = rnd(-.3, .3); g.connect(p).connect(gunBus); } else g.connect(gunBus); s.start(t); }
export function buildHits(ctx) { hits.solid = Array.from({ length: 4 }, () => solidHit(ctx)); hits.panel = Array.from({ length: 3 }, () => panelHit(ctx)); hits.bang = [bigBang(ctx)]; hits.groan = Array.from({ length: 3 }, () => metalGroan(ctx)); return hits; }
export const audio = {
  start() {
    if (ac) { ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C(); master = ac.createGain(); master.gain.value = muted ? 0 : .6;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 7; master.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    rumble = loop('lowpass', 150, 1.2); crackle = loop('bandpass', 620, .6); hiss = loop('highpass', 4200, .4); gasLow = loop('bandpass', 1100, .5); gunBus = buildGun(ac, master); setTimeout(() => buildHits(ac), 30);
    drone = ac.createGain(); drone.gain.value = .05; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.connect(drone).connect(master);
    for (const [hz, det] of [[55, 0], [55, 7], [82.4, -5], [110, 4], [164.8, -6]]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det; o.connect(f); o.start(); }
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .06; lg.gain.value = 230; lfo.connect(lg).connect(f.frequency); lfo.start();
  },
  suspend() { ac?.suspend(); }, resume() { ac?.resume(); },
  mute(m) { muted = m; if (ac) master.gain.value = m ? 0 : .6; },
  mode(m) { mode = m; },
  shot(n) {
    if (!ok()) return;
    if (mode === 'gun' || mode === 'light') {
      const heavy = mode === 'gun', set = bank[mode], t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner?.();
      s.buffer = set[(n * 3 + (Math.random() * 2 | 0)) % set.length]; s.playbackRate.value = rnd(.965, 1.035); g.gain.value = rnd(.86, 1) * (heavy ? .95 : .8);
      s.connect(g); if (p) { p.pan.value = rnd(-.12, .12); g.connect(p).connect(gunBus); } else g.connect(gunBus); s.start(t);
    }
    else if (mode === 'candy') { const k = [0, 2, 4, 7, 9, 12, 9, 7, 4, 2][n % 10], f = 520 * 2 ** (k / 12); tone('sine', f * .6, f * 1.5, .4, .002, .08); tone('triangle', f * 2, f * 2.4, .12, .001, .05); }
    else { tone('sine', rnd(62, 70), 40, .55, .004, .12); }
  },
  impact(k) { play(hits.solid, k * .95, rnd(.84, 1.12)); },
  rip(k) { play(hits.panel, k * .6, rnd(.8, 1.1)); },
  scrape(k) { play(hits.panel, k * .5, rnd(.6, .75)); this.groan(.7 * k, 1.35); },
  groan(k, pitch = 1) { if (!ok()) return; const t = ac.currentTime; if (t - lastGroan < .38) return; lastGroan = t; play(hits.groan, k * .55, pitch * rnd(.88, 1.12), true); },
  bang(k) { play(hits.bang, .55 + k * .65, k > .8 ? rnd(.9, 1) : rnd(1.15, 1.35), true); },
  bombAway() { if (ok()) { tone('sine', 210, 48, .7, .004, .4); noise(.5, .004, .35, 'lowpass', 1600, 120); } },
  tick(f) { if (ok()) { tone('square', 900 + 900 * f, 900 + 900 * f, .07 + .05 * f, .002, .045); } },
  star(n, h) { if (!ok()) return; const k = [0, 3, 5, 7, 10, 12, 15, 12, 10, 7][n % 10], f = 392 * 2 ** (k / 12), v = .06 + .1 * Math.min(1, h); tone('sine', f, f, v, .01, 1.1); tone('sine', f * 2.01, f * 2, v * .5, .02, .8); noise(.07, .05, .5, 'bandpass', 5200, 1400, .8); },
  snap(k) { if (!ok()) return; const f = rnd(90, 150); tone('sawtooth', f * 3, f, .16 * k, .002, .3); noise(.35 * k, .001, .12, 'bandpass', 3200, 500, 1.2); tone('sine', f * 7.3, f * 7, .07 * k, .001, .7); },
  thud(k) { if (ok()) { tone('sine', 90, 34, .6 * k, .002, .3); noise(.3 * k, .002, .14, 'lowpass', 900, 120); } },
  gasp() { if (ok()) noise(.5, .02, 1.6, 'bandpass', 2400, 260, .5); },
  puff() { if (ok()) noise(.035, .01, .09, 'bandpass', 2400, 1300, .6); },
  vent(v) { if (ac) { hiss.gain.setTargetAtTime(v * .2, ac.currentTime, v ? .05 : .16); gasLow.gain.setTargetAtTime(v * .55, ac.currentTime, .09); } },
  boom(k = 1) { if (!ok()) return; noise(.55 + k * .25, .004, .35 + k * .5, 'lowpass', 1500 + k * 700, 60); tone('sine', 120, 28, .55 + k * .2, .003, .3 + k * .45); if (k > 1.4) noise(.4, .15, 2.2, 'lowpass', 420, 50); },
  engine(v) { if (ac) { rumble.gain.setTargetAtTime(v * 1.5, ac.currentTime, .07); crackle.gain.setTargetAtTime(v * .5, ac.currentTime, .1); } },
  clank() { if (ok()) { tone('square', 150, 60, .2, .001, .1); noise(.25, .001, .06, 'bandpass', 2600, 1200, 3); } },
  charge() { if (ok()) tone('sine', 240, 1250, .13, 1, .3); },
  hurt() { if (ok()) { noise(.8, .002, .4, 'lowpass', 900, 80); tone('square', 320, 220, .13, .01, .16); tone('square', 320, 220, .13, .01, .16, .2); } },
  pickup() { if (ok()) [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, .2, .005, .16, i * .06)); },
  beep() { if (ok()) tone('sine', 1420, 1420, .12, .01, .2); },
  alarm() { if (ok()) [0, .32, .64].forEach(d => tone('sawtooth', 392, 330, .12, .02, .22, d)); }
};

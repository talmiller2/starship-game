// The space shuttle orbiter at true size: 37 m long, 24 m across the wings, 18 m payload bay.
// Built in its own frame: s runs along the body to the nose, h is up out of the payload bay, x is sideways.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const rnd = (a, b) => a + Math.random() * (b - a), S0 = -16, S1 = 17, TAU = Math.PI * 2;
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

function tileField(g, x0, y0, w, h, n, base, spread, gap) {
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.fillStyle = gap; g.fillRect(x0, y0, w, h);
  for (let j = 0, y = y0; y < y0 + h; y += n, j++) for (let x = x0 - (j % 2) * n / 2; x < x0 + w; x += n) { const v = base + rnd(-spread, spread) | 0; g.fillStyle = `rgb(${v + 1},${v},${v})`; g.fillRect(x + .6, y + .6, n - 1.2, n - 1.2); }
  g.restore();
}
function flag(g, x, y, w) { const h = w * .53; for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f1f1ee' : '#a92432'; g.fillRect(x, y + h * i / 13, w, h / 13 + .5); } g.fillStyle = '#28325f'; g.fillRect(x, y, w * .4, h * 7 / 13); g.fillStyle = '#fff'; for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) g.fillRect(x + w * (.03 + i * .063), y + h * (.045 + j * .1), w * .016, w * .016); }

let made; // the paint is drawn once and reused for every launch
function paint() {
  if (made) return made; const W = 1024, H = 2112, px = 64, Y = s => (S1 - s) * px;
  // Fuselage. u = 0 along the back, .5 down the middle of the belly.
  const [c, g] = paper(W, H), [rc, rg] = paper(W / 2, H / 2); g.fillStyle = '#dcdcd6'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 40) for (let x = 0; x < W; x += 32) { const v = 214 + rnd(-9, 12) | 0; g.fillStyle = `rgb(${v},${v},${v - 5})`; g.fillRect(x + 1, y + 1, 30, 38); }
  rg.fillStyle = 'rgb(0,215,0)'; rg.fillRect(0, 0, W / 2, H / 2);
  const dark = (a, b, s0, s1) => { tileField(g, a * W, Y(s1), (b - a) * W, (s1 - s0) * px, 13, 30, 9, '#0a0a0b'); rg.fillStyle = 'rgb(0,125,0)'; rg.fillRect(a * W / 2, Y(s1) / 2, (b - a) * W / 2, (s1 - s0) * px / 2); };
  dark(.335, .665, S0, S1);                                          // the black belly
  for (let i = 0; i < 12; i++) { const k = i / 12; dark(.335 - .12 * k * k, .665 + .12 * k * k, 9.4 + i * .5, 17); } // climbs the sides toward the nose
  dark(0, .115, 10.6, 12.35); dark(.885, 1, 10.6, 12.35);            // around the cockpit windows
  dark(.19, .4, -16, -14.7); dark(.6, .81, -16, -14.7);
  // Windows: six panes wrapped across the front of the cabin, two looking up.
  const pane = (u, s, w, h, lean) => { const x = u * W, y = Y(s); g.save(); g.translate((x + W) % W, y); g.transform(1, lean, 0, 1, 0, 0); g.fillStyle = '#3c4046'; g.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8); const q = g.createLinearGradient(0, -h / 2, 0, h / 2); q.addColorStop(0, '#0a1220'); q.addColorStop(.55, '#1b2c49'); q.addColorStop(1, '#5d7da6'); g.fillStyle = q; g.fillRect(-w / 2, -h / 2, w, h); g.restore(); rg.fillStyle = 'rgb(0,20,0)'; rg.fillRect(((x + W) % W - w / 2) / 2, (y - h / 2) / 2, w / 2, h / 2); };
  for (const m of [1, -1]) { pane(m * .02, 11.5, 34, 54, 0); pane(m * .058, 11.4, 36, 54, m * .1); pane(m * .097, 11.15, 32, 48, m * .32); pane(m * .024, 9.75, 32, 40, 0); }
  // Nose thruster ports, hatch, seams and stains.
  g.fillStyle = '#121214'; for (const m of [.15, .85, .03, .97]) for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(m * W, Y(13.7 - i * .42), 9, 9, 0, 0, TAU); g.fill(); }
  g.strokeStyle = 'rgba(70,72,76,.8)'; g.lineWidth = 2.5; g.beginPath(); g.arc(.2 * W, Y(9.6), 30, 0, TAU); g.stroke(); for (const s of [8.5, -9.8, 3.8, -1, -5.6]) { g.beginPath(); g.moveTo(0, Y(s)); g.lineTo(W, Y(s)); g.stroke(); }
  for (let i = 0; i < 120; i++) { const y = rnd(0, H), q = g.createLinearGradient(0, y, 0, y + 190); q.addColorStop(0, 'rgba(96,86,70,.16)'); q.addColorStop(1, 'rgba(96,86,70,0)'); g.fillStyle = q; g.fillRect(rnd(0, W), y, rnd(2, 12), 190); }
  // Lettering reads along each side, top toward the payload bay.
  g.fillStyle = '#17181a'; g.textBaseline = 'middle';
  for (const [u, a] of [[.255, -Math.PI / 2], [.745, Math.PI / 2]]) for (const [t, s, z] of [['United States', -.6, 82], ['Pathfinder', 10, 40]]) { g.save(); g.translate(u * W, Y(s)); g.rotate(a); g.font = `700 ${z}px Arial`; g.textAlign = 'center'; g.fillText(t, 0, 0); if (z > 60) flag(g, 295, -26, 92); g.restore(); }
  // Wing, upper side. The whole span across, tail to glove along.
  const [w, q] = paper(1024, 1024), WY = s => (6 - s) / 24 * 1024; q.fillStyle = '#dcdcd6'; q.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y += 26) for (let x = 0; x < 1024; x += 26) { const v = 212 + rnd(-10, 12) | 0; q.fillStyle = `rgb(${v},${v},${v - 5})`; q.fillRect(x + 1, y + 1, 24, 24); }
  q.strokeStyle = '#3a3c40'; q.lineWidth = 4; q.beginPath(); q.moveTo(0, WY(-13.3)); q.lineTo(1024, WY(-13.3)); q.stroke(); for (const x of [210, 814]) { q.beginPath(); q.moveTo(x, WY(-13.3)); q.lineTo(x, 1024); q.stroke(); }
  q.fillStyle = '#17181a'; q.font = '800 92px Arial'; q.textAlign = 'center'; q.fillText('USA', 232, WY(-10.6)); flag(q, 742, WY(-9.4), 120);
  // Tail fin: white, split rudder, black edge.
  const [f, k] = paper(512, 512); k.fillStyle = '#dcdcd6'; k.fillRect(0, 0, 512, 512); for (let y = 0; y < 512; y += 26) for (let x = 0; x < 512; x += 26) { const v = 212 + rnd(-10, 12) | 0; k.fillStyle = `rgb(${v},${v},${v - 5})`; k.fillRect(x + 1, y + 1, 24, 24); }
  const [b, bg] = paper(512, 512); tileField(bg, 0, 0, 512, 512, 16, 30, 9, '#0a0a0b'); const bt = tex(b); bt.repeat.set(.32, .32);
  const std = o => new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, side: THREE.DoubleSide, ...o }), rough = tex(rc, false);
  return made = { body: std({ map: tex(c), roughnessMap: rough }), wing: std({ map: tex(w), roughness: .8 }), fin: std({ map: tex(f), roughness: .8 }), black: std({ map: bt, roughness: .46 }), carbon: std({ color: 0x4b4d52, roughness: .55, metalness: .1 }), liner: std({ color: 0xb8b6ac, roughness: .8, userData: { inner: true } }), bell: std({ color: 0x9a8f88, metalness: 1, roughness: .3 }), hot: std({ color: 0x2c2624, metalness: .6, roughness: .5 }) };
}

// `cargo` leaves the bay empty for something to be carried up; otherwise it holds the docking tunnel and a laboratory.
export const BAY = Y => ({ y0: Y - 5.6, z0: 21 });
export function shuttle(M, add, Y, cargo) {
  const P = paint(), z0 = 21, y0 = Y - 5.6; // the docking port, 5.6 m along the bay, lines up with the station
  const W = (x, s, h) => [x, y0 + s, z0 - h];
  const mesh = (pos, uv, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const grid = (nu, nv, f) => { const pos = [], uv = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [p, t] = f(i / nu, j / nv); pos.push(...p); uv.push(...t); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } return mesh(pos, uv, idx); };
  // Body cross-sections: [s, half width, height of the back, depth of the belly, how square].
  const SEC = [[-15.3, 3.15, 3, 2.35, 3], [-13.5, 3.2, 3.2, 2.4, 3], [-9.8, 2.75, 2.75, 2.35, 3.2], [8.5, 2.7, 2.65, 2.3, 3.2], [9.6, 2.7, 2.75, 2.3, 3], [10.4, 2.62, 2.7, 2.28, 2.8], [11.1, 2.5, 2.3, 2.22, 2.6], [11.9, 2.3, 1.55, 2.12, 2.5], [12.8, 2.05, 1.02, 1.98, 2.35], [13.9, 1.68, .6, 1.76, 2.2], [15, 1.2, .16, 1.46, 2.1], [15.9, .72, -.22, 1.14, 2], [16.5, .3, -.5, .86, 2], [16.68, .02, -.67, .7, 2]];
  const at = s => { let i = 0; while (i < SEC.length - 2 && SEC[i + 1][0] < s) i++; const a = SEC[i], b = SEC[i + 1], t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))); return a.map((v, k) => v + (b[k] - v) * t); };
  const ring = (u, s, inset = 0) => { const [, w, up, dn, n] = at(s), a = u * TAU, c = Math.cos(a), q = Math.sin(a), e = 2 / n, m = up > dn * .3 ? 0 : (up - dn) / 2, H = c > 0 ? up - m : dn + m; return [-Math.sign(q) * Math.pow(Math.abs(q), e) * (w - inset), m + Math.sign(c) * Math.pow(Math.abs(c), e) * (H - inset)]; };
  const skin = (a, b, u0 = 0, u1 = 1, n = 44, m = Math.max(3, Math.ceil((b - a) * 1.6)), inset = 0) => grid(n, m, (i, j) => { const u = u0 + (u1 - u0) * i, s = a + (b - a) * j, [x, h] = ring(u, s, inset); return [W(x, s, h), [u, (s - S0) / (S1 - S0)]]; });
  const lid = s => grid(1, 24, (i, j) => { const [x, h] = ring(j, s); return [W(x * i, s, .2 + (h - .2) * i), [i, j]]; });
  const box = (w, l, t, x, s, h) => new THREE.BoxGeometry(w, l, t).translate(...W(x, s, h)), rod = (r, l, ax, x, s, h, r2 = r, seg = 20) => { const g = new THREE.CylinderGeometry(r2, r, l, seg); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'h') g.rotateX(-Math.PI / 2); return g.translate(...W(x, s, h)); };
  const egg = (x, s, h, a, b, c) => new THREE.SphereGeometry(1, 28, 18).scale(a, b, c).translate(...W(x, s, h));

  if (!cargo) add('Docking tunnel', 'module', 3, [[M.silver, new THREE.CylinderGeometry(1.3, 1, 2.2, 28).rotateX(Math.PI / 2).translate(0, Y, 15.4)], [M.gold, new THREE.CylinderGeometry(1.05, 1.05, 1.7, 28).rotateX(Math.PI / 2).translate(0, Y, 17.1)], [M.bar, new THREE.TorusGeometry(1.15, .13, 8, 28).translate(0, Y, 16.6), new THREE.TorusGeometry(1.15, .13, 8, 28).translate(0, Y, 17.8)]], { solo: 'Harmony node' });
  // Payload bay: belly and side walls, silver lining, open doors with radiators, airlock, laboratory and robot arm.
  const SILL = .19, hinge = m => { const [x, h] = ring(SILL, 0); return [m * Math.abs(x), h]; };
  const door = (m, inset, a, b) => grid(12, 4, (i, j) => { const u = SILL * (1 - i), s = a + (b - a) * j, [x, h] = ring(u, 0, inset), [hx, hh] = hinge(m), dx = m * Math.abs(x) - hx, dh = h - hh; return [W(hx + dx, s, hh + dh), [i, j * 3]]; });  // built shut, and swung open by the hinges
  const bay = [-9.8, 8.5];
  add('Shuttle payload bay', 'tube', 26, [
    [P.body, skin(...bay, SILL, 1 - SILL, 40, 4), lid(8.45)], [P.liner, skin(-9.7, 8.4, SILL, 1 - SILL, 36, 2, .16), box(4.9, .2, 3, 0, -9.6, .4), ...[-7, -4, -1, 2, 5].map(s => box(4.6, .16, .3, 0, s, -1.9))],
    [M.bar, ...[1, -1].map(m => box(.2, 18.2, .16, ...[hinge(m)[0], -.65, hinge(m)[1]])), rod(.09, 3.6, 'x', 0, 7.4, .9), rod(.09, 3.6, 'x', 0, 4, .9)],
    ...(cargo ? [] : [[M.silver, rod(1.05, 3.1, 's', 0, 6.9, -.2, 1.05, 26), rod(1.2, 2.6, 'h', 0, 5.6, 1, 1.05, 26)], [M.gold, box(3.4, .8, 1.2, 0, 3.1, -1), rod(.42, .8, 'h', 1.5, 6.6, .4), rod(.42, .8, 'h', -1.5, 6.6, .4)]])
  ], { solo: 'Docking tunnel' });
  if (!cargo) add('Shuttle laboratory', 'module', 9, [[M.hull, rod(1.95, 6.2, 's', 0, -4.2, -.05, 1.95, 32)], [M.silver, rod(1.2, .7, 's', 0, -.75, -.05, 1.95, 28), rod(1.95, .7, 's', 0, -7.65, -.05, 1.2, 28), rod(.6, 2.4, 's', 0, .8, -.3)], [M.rail, rod(.05, 5, 's', 1.2, -4.2, 1.75, .05, 6), rod(.05, 5, 's', -1.2, -4.2, 1.75, .05, 6)]], { solo: 'Shuttle payload bay' });
  for (const m of [1, -1]) add('Payload bay door', 'fin', 1.5, [[P.body, door(m, 0, ...bay)], [M.rad, door(m, .14, bay[0] + .3, bay[1] - .3)], [M.bar, ...[-8, -5, -2, 1, 4, 7].map(s => rod(.13, .5, 's', hinge(m)[0], s, hinge(m)[1], .13, 8))]], { solo: 'Shuttle payload bay', door: m, hinge: new THREE.Vector3(...W(hinge(m)[0], 0, hinge(m)[1])) });
  // The robot arm at its real reach: 6.4 m to the elbow, 7.1 m to the wrist, then the hand. It lies along the sill until it is needed.
  const ax = -2.62, ah = 1.95, joint = (s, r = .24) => [rod(r, .62, 'x', ax, s, ah), rod(r * .8, .5, 's', ax, s, ah)], at0 = s => new THREE.Vector3(...W(ax, s, ah));
  add('Shuttle arm, upper boom', 'misc', .5, [[M.white, rod(.165, 5.7, 's', ax, 4.71, ah, .165, 14)], [M.bar, ...joint(7.9, .28), rod(.2, .8, 'h', ax, 7.9, 1.6), ...joint(1.75)]], { solo: 'Shuttle payload bay', hinge: at0(7.9) });
  add('Shuttle arm, lower boom', 'misc', .4, [[M.white, rod(.165, 6.3, 's', ax, -2, ah, .165, 14)], [M.bar, ...joint(1.4, .22), ...joint(-5.3, .2)], [M.gold, box(.3, .34, .3, ax, .7, ah + .24)]], { solo: 'Shuttle arm, upper boom', hinge: at0(1.52) });
  add('Shuttle arm hand', 'misc', .15, [[M.bar, rod(.17, 1, 's', ax, -6.15, ah), rod(.24, .3, 's', ax, -5.7, ah)], [M.white, rod(.22, .75, 's', ax, -7, ah, .19)], [M.dark, rod(.2, .1, 's', ax, -7.4, ah)]], { solo: 'Shuttle arm, lower boom', hinge: at0(-5.54) });
  add('Shuttle cabin', 'module', 20, [[P.body, skin(8.5, 16, 0, 1, 56, 26), lid(8.55)], [P.carbon, skin(15.9, 16.68, 0, 1, 36, 5)], [M.window, box(.5, .06, .3, .6, 8.46, 1.7), box(.5, .06, .3, -.6, 8.46, 1.7)]], { solo: 'Shuttle payload bay' });
  // Tail end: engine bay, manoeuvring pods, three main engines, body flap.
  const bell = (r, l, tilt, x, s, h) => { const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12; p.push(new THREE.Vector2(r * (.3 + .7 * Math.pow(t, .55)), -l * t)); } const rings = [.3, .5, .7, .88, 1].map(t => new THREE.TorusGeometry(r * (.3 + .7 * Math.pow(t, .55)) + .02, .045, 6, 28).rotateX(Math.PI / 2).translate(0, -l * t, 0)), all = mergeGeometries([new THREE.LatheGeometry(p, 32), ...rings].map(g => g.toNonIndexed())); return all.rotateX(tilt).translate(...W(x, s, h)); };
  add('Shuttle engines', 'tank', 24, [
    [P.body, skin(-15.3, -9.8, 0, 1, 52, 8)], [P.black, lid(-15.3), box(5.2, 2.1, .32, 0, -16.5, -2.15)],
    [P.fin, ...[1, -1].map(m => egg(m * 2.05, -12.6, 2.5, 1.3, 3.5, 1.25))], [P.carbon, ...[1, -1].flatMap(m => [box(.9, .9, .9, m * 2.75, -15.4, 2.4)])],
    [P.bell, bell(1.2, 3, .16, 0, -15.3, 1.45), bell(1.2, 3, -.05, 1.6, -15.3, -.65), bell(1.2, 3, -.05, -1.6, -15.3, -.65), ...[1, -1].map(m => bell(.55, 1.4, .2, m * 1.95, -15.7, 2.9))],
    [P.hot, egg(0, -15.3, 1.45, 1, .7, 1), egg(1.6, -15.3, -.65, 1, .7, 1), egg(-1.6, -15.3, -.65, 1, .7, 1)]
  ], { solo: 'Shuttle payload bay' });
  // Wings: a steep glove, then the big delta. Real thickness, grey carbon leading edge, black tiles beneath.
  const LE = x => x < 4.1 ? 6 - (x - 2.4) * 6.1 : -4.37 - (x - 4.1) * 1.02, TE = x => -15.1 + Math.max(0, x - 9) * .1;
  for (const m of [1, -1]) {
    const pt = (v, t, side, grow = 0) => { const x = 2.3 + 9.6 * v, le = LE(Math.max(2.4, x)), te = TE(x), c = le - te, s = le - c * t, th = Math.min(.78, .055 * c + .06) * (1 - .35 * v), k = Math.sqrt(Math.min(1, t * 7)) * (1 - Math.pow(t, 2.2) * .92); return [m * x, s, -1.75 + .25 * v + side * (th * k * (side > 0 ? 1 : .7) + grow)]; };
    const sheet = (side, t0, t1, n, grow) => grid(n, 18, (i, j) => { const [x, s, h] = pt(j, t0 + (t1 - t0) * i, side, grow); return [W(x, s, h), side > 0 ? [.5 - x / 24, (s + 18) / 24] : [x / 3, s / 3]]; });
    const tip = grid(14, 1, (i, j) => { const [x, s, h] = pt(1, i, j ? 1 : -1); return [W(x, s, h), [i, j]]; });
    add('Shuttle wing', 'fin', 7, [[P.wing, sheet(1, .04, 1, 14, 0)], [P.black, sheet(-1, .04, 1, 14, 0), tip], [P.carbon, sheet(1, 0, .045, 6, .015), sheet(-1, 0, .045, 6, .015)]], { solo: 'Shuttle payload bay' });
  }
  // Tail fin with its split rudder.
  const fin = side => grid(12, 10, (i, j) => { const le = -9.4 - j * 8, te = -15.2 - j * 5, s = le + (te - le) * i, th = (.42 - .22 * j) * Math.sqrt(Math.min(1, i * 6)) * (1 - i * .72); return [W(side * th, s, 2.6 + 8.1 * j), [i, j]]; });
  add('Shuttle tail', 'fin', 3, [[P.fin, fin(1), fin(-1)], [P.carbon, grid(6, 1, (i, j) => { const le = -17.4, te = -20.2; return [W((j - .5) * .3 * Math.sin(Math.PI * Math.min(.9, i + .1)), le + (te - le) * i, 10.72), [i, j]]; })], [P.black, box(.5, 1.9, .5, 0, -16.1, 3.1), ...[.33, .66].map(j => box(.34, .07, .08, 0, -15.2 - 5 * j + 1.6, 2.6 + 8.1 * j))]], { solo: 'Shuttle engines' });
}

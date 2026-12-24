// Rocket Lab's Neutron at true size, and what it brings: it flies in nose first, stops, opens its two-jaw fairing and lets out small satellites.
// Published figures: 42.8 m tall, 7 m across the base, 5.5 m across the fairing, second stage 11.5 m by 4.9 m hung inside, nine engines and
// four canards just behind the fairing. The outline, markings and dark carbon skin follow Rocket Lab's pictures of the rocket and of the
// real fairing on its test stand. It has never flown, so the masses, the small fittings and the satellites are estimates.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), damp = (k, dt) => 1 - Math.exp(-k * dt);
export const TALL = 42.8, JAW = 35.8, PESTS = 10;
const Y = V(0, 1, 0), Z = V(0, 0, 1), HINGE = 2.68, GAPE = 1.16;
// Hunting: where in the mouth a hull ends up, how far the jaws close around it, how many chomps in one bite and what each costs.
const MOUTH = JAW + 7.5, CHOMPS = 4, CHOMP = 1.15, BITE = 8, CRUSH = [.6, .53, .47, .41], KEEP = 20, HUNT = ['hunt', 'lunge', 'bite', 'back'];

// The setting of the jaws that opens them by a given angle.
const gapeFor = a => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const g = (lo + hi) / 2; if (g * g * (3 - 2 * g) * GAPE < a) lo = g; else hi = g; } return lo; };

// Wide base, long taper, straight upper body, pointed nose.
export function radius(y) {
  if (y < 2.5) return 3.5; if (y < 26) { const t = (y - 2.5) / 23.5; return 3.5 - .75 * (t * .7 + .3 * t * t * (3 - 2 * t)); } if (y < JAW) return 2.75;
  const t = (y - JAW) / (TALL - JAW); return 2.75 * Math.pow(Math.max(0, 1 - t ** 2.3), .8);
}
function shell(from, to, inset = 0, a0 = 0, a1 = Math.PI * 2, seg = 64) {
  const p = [], n = Math.ceil((to - from) / .8); for (let i = 0; i <= n; i++) { const y = from + (to - from) * i / n; p.push(new THREE.Vector2(Math.max(.01, radius(y) - inset), y - (y >= TALL ? inset : 0))); }
  const g = new THREE.LatheGeometry(p, Math.ceil(seg * (a1 - a0) / 6.283), a0, a1 - a0), u = g.attributes.uv, q = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, (a0 + u.getX(i) * (a1 - a0)) / (Math.PI * 2), q.getY(i) / TALL); return g;
}
let made;
function paint() {
  if (made) return made; const W = 1536, H = 3072, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = W; c.height = H; b.width = 768; b.height = 1536; const g = c.getContext('2d'), r = b.getContext('2d'), py = y => H * (1 - y / TALL), m = H / TALL, mx = W / 19; r.scale(.5, .5);
  g.fillStyle = '#2f302d'; g.fillRect(0, 0, W, H); r.fillStyle = 'rgb(0,105,95)'; r.fillRect(0, 0, W, H);
  // Carbon wound around the body in wide bands, each a shade apart, with a faint olive cast.
  for (let y = 0; y < H;) { const h = rnd(14, 60), v = 40 + rnd(0, 17) | 0; g.fillStyle = `rgba(${v},${v + 1},${v - 4},.6)`; g.fillRect(0, y, W, h); r.fillStyle = `rgba(0,${rnd(85, 135) | 0},95,.6)`; r.fillRect(0, y, W, h); y += h; }
  for (let i = 0; i < 900; i++) { const v = rnd(30, 74) | 0; g.fillStyle = `rgba(${v},${v},${v - 3},.16)`; g.fillRect(rnd(-90, W), rnd(0, H), rnd(40, 300), rnd(1, 5)); }
  // Bonded joints: darker strips of tape with a row of fasteners down each side.
  const strip = (x, y, w, h) => { g.fillStyle = '#191a19'; g.fillRect(x, y, w, h); r.fillStyle = 'rgb(0,150,70)'; r.fillRect(x, y, w, h); g.fillStyle = '#4a4b47'; if (w > h) for (let k = 0; k < w; k += 13) { g.fillRect(x + k, y + 3, 2, 2); g.fillRect(x + k, y + h - 5, 2, 2); } else for (let k = 0; k < h; k += 13) { g.fillRect(x + 3, y + k, 2, 2); g.fillRect(x + w - 5, y + k, 2, 2); } };
  for (const y of [6, 14, 21, 26, 33.9]) strip(0, py(y) - 12, W, 24); strip(0, py(JAW) - 5, W, 26);
  for (let i = 0; i < 8; i++) strip((i + .5) * W / 8 - 9, py(i % 2 ? TALL : JAW), 18, (i % 2 ? TALL - 26 : JAW - 26) * m);
  g.fillStyle = '#111211'; for (const u of [.03, .28, .53, .78]) { g.fillRect(u * W, py(38.6), 1.5 * mx, 2.4 * m); g.beginPath(); g.arc((u + .07) * W, py(29), 11, 0, 7); g.fill(); }
  // Markings, in line with the strakes: the maker's name under the canards, the rocket's emblem, then its name in upright letters.
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const u of [.125, .625]) {
    const x = u * W; g.fillStyle = '#191a19'; g.fillRect(x - 130, py(31.6), 260, 13.2 * m); g.fillStyle = '#d9dbdc'; g.font = '600 29px Arial'; g.letterSpacing = '4px'; g.fillText('ROCKETLAB', x + 2, py(29.8)); g.letterSpacing = '0px'; g.font = 'italic 800 76px Arial'; g.fillText('R', x + 14, py(30.75)); g.fillStyle = '#d3281f'; g.beginPath(); g.moveTo(x - 88, py(30.7)); g.lineTo(x - 14, py(30.86)); g.lineTo(x - 18, py(30.54)); g.fill();
    g.save(); g.translate(x, py(24.9)); g.fillStyle = g.strokeStyle = '#d9dbdc'; g.lineWidth = 5; for (let k = 0; k < 8; k++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -17); g.lineTo(0, -38); g.moveTo(-9, -45); g.lineTo(0, -34); g.lineTo(9, -45); g.stroke(); g.fillRect(12, -36, 6, 6); } g.fillStyle = '#d3281f'; g.fillRect(-6, -6, 12, 12); g.restore();
    g.fillStyle = '#e4e6e7'; g.font = '700 46px Arial'; [...'NEUTRON'].forEach((l, k) => { g.save(); g.translate(x, py(23.3 - k * .82)); g.scale(1.25, 1); g.fillText(l, 0, 0); g.restore(); });
  }
  // Soot climbs from the engines.
  const s = g.createLinearGradient(0, py(0), 0, py(5)); s.addColorStop(0, 'rgba(0,0,0,.7)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(0, py(5), W, H);
  // The jaws are dark inside, over a grid of red ribs.
  const n = document.createElement('canvas'); n.width = n.height = 512; const q = n.getContext('2d'); q.fillStyle = '#1a1312'; q.fillRect(0, 0, 512, 512); q.strokeStyle = '#a8271c'; q.lineWidth = 6; for (let i = 0; i <= 8; i++) { q.beginPath(); q.moveTo(i * 64, 0); q.lineTo(i * 64, 512); q.moveTo(0, i * 64); q.lineTo(512, i * 64); q.stroke(); }
  const tex = (k, srgb) => { const t = new THREE.CanvasTexture(k); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }, std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const ribs = tex(n, true); ribs.wrapT = THREE.RepeatWrapping; ribs.repeat.set(4, 6);
  return made = { jaw: std({ map: ribs, emissiveMap: ribs, emissive: 0xffffff, emissiveIntensity: .5, roughness: .55, userData: { inner: true } }), strake: std({ color: 0x4a4e58, roughness: .32, metalness: .45 }), red: std({ color: 0xc4261c, roughness: .5 }), skin: std({ map: tex(c, true), roughnessMap: tex(b), roughness: 1, metalness: .4 }), carbon: std({ color: 0x62645f, roughness: .4, metalness: .4 }), liner: std({ color: 0xb9bcc0, roughness: .75, userData: { inner: true } }), tank: std({ color: 0x2a2c30, roughness: .36, metalness: .3 }), bell: std({ color: 0x8b7d74, roughness: .3, metalness: 1 }), dark: std({ color: 0x0d0d0f, roughness: .8 }) };
}

// The rocket, standing on its base at y = 0, cut into sections that can part.
export function neutronParts(M) {
  const P = paint(), out = [], add = (name, kind, mass, mats, o = {}) => out.push({ name, kind, mass, mats, ...o }), cyl = r => ({ ax: 'y', r });
  const bell = (r, l, x, y, z) => { const p = []; for (let i = 0; i <= 10; i++) { const t = i / 10; p.push(new THREE.Vector2(r * (.32 + .68 * Math.pow(t, .55)), -l * t)); } return new THREE.LatheGeometry(p, 24).translate(x, y, z); };
  const disc = (r, y) => new THREE.CylinderGeometry(r, r, .12, 40).translate(0, y, 0), ring = (r, y, t = .1) => new THREE.TorusGeometry(r, t, 8, 48).rotateX(Math.PI / 2).translate(0, y, 0);
  const nine = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * 2.45, Math.sin(i * Math.PI / 4) * 2.45])];
  add('Neutron engine section', 'tube', 14, [[P.skin, shell(.7, 6)], [P.dark, disc(3.4, 1.75), disc(3.3, 5.9)], [P.bell, ...nine.map(([x, z]) => bell(.62, 1.75, x, 1.78, z))], [M.silver, ...nine.map(([x, z]) => new THREE.CylinderGeometry(.24, .34, .5, 12).translate(x, 2, z))]], { cyl: cyl(3.45) });
  add('Neutron oxygen tank', 'tank', 11, [[P.skin, shell(6, 14)]], { solo: 'Neutron engine section', cyl: cyl(3.3), tough: 2 });
  add('Neutron methane tank', 'tank', 9, [[P.skin, shell(14, 21)]], { solo: 'Neutron oxygen tank', cyl: cyl(3.1), tough: 2 });
  add('Neutron stage bay', 'tube', 9, [[P.skin, shell(21, JAW)], [P.liner, shell(21.4, JAW - .05, .14)], [P.dark, disc(2.9, 21.2)], [M.silver, ring(2.66, JAW - .06, .07), ring(2.6, 30, .06)]], { solo: 'Neutron methane tank', cyl: cyl(2.85) });
  // The second stage hangs inside, 11.5 m long with its engine.
  add('Neutron second stage', 'tube', 10, [[P.tank, new THREE.CylinderGeometry(2.45, 2.45, 9.4, 48, 10).translate(0, 30.3, 0), new THREE.SphereGeometry(2.45, 40, 12, 0, 7, 0, Math.PI / 2).scale(1, .32, 1).translate(0, 35, 0), new THREE.CylinderGeometry(2.45, 1, 1.2, 40).translate(0, 25, 0)], [P.bell, bell(1.1, 2.4, 0, 24.5, 0)], [M.silver, ring(2.46, 34.9, .05), ring(2.46, 25.7, .05)]], { solo: 'Neutron stage bay', cyl: cyl(2.45) });
  add('Satellite dispenser', 'misc', 1.6, [[M.silver, new THREE.CylinderGeometry(.42, .75, 4.4, 20, 6).translate(0, 37.7, 0), ...[36.6, 38.7].flatMap(y => [ring(.72, y, .07), ...Array.from({ length: 5 }, (_, i) => new THREE.BoxGeometry(.5, .12, .3).translate(.7, y, 0).rotateY(i * Math.PI * .4))])], [M.gold, new THREE.CylinderGeometry(.9, 1.5, .7, 28).translate(0, 35.9, 0)]], { solo: 'Neutron second stage' });
  for (const m of [1, -1]) {
    const a = m > 0 ? 0 : Math.PI; add('Hungry Hippo jaw', 'fin', 1.2, [[P.skin, shell(JAW, TALL, 0, a, a + Math.PI, 72)], [P.jaw, shell(JAW, TALL, .12, a, a + Math.PI, 72)], [M.silver, new THREE.CylinderGeometry(.1, .1, 1.5, 10).rotateX(Math.PI / 2).translate(m * HINGE, JAW + .02, 0)]], { solo: 'Neutron stage bay', jaw: m });
  }
  for (let i = 0; i < 4; i++) {
    // Canards: tall at the root, short at the tip, the lower edge swept up.
    const t = Math.PI / 4 + i * Math.PI / 2, w = new THREE.BoxGeometry(2.1, 1, .3, 5, 5, 1), q = w.attributes.position; for (let k = 0; k < q.count; k++) { const u = (q.getX(k) + 1.05) / 2.1, v = q.getY(k) + .5; q.setY(k, (32.5 + 1.15 * u) * (1 - v) + (35.3 - .35 * u) * v); q.setZ(k, q.getZ(k) * (1 - .55 * u) * (1 - .5 * Math.abs(2 * v - 1))); } w.computeVertexNormals();
    add('Neutron canard', 'fin', .4, [[P.carbon, w.translate(2.68 + 1.05, 0, 0).rotateY(t)]], { solo: 'Neutron stage bay' });
    // Four long strakes run up from the base. Each landing leg lies folded in the lower end, behind a black door with a red edge.
    const rows = [], col = 6, n = 18, idx = []; for (let k = 0; k <= n; k++) { const y = .45 + 17.3 * k / n, u = k / n, x = radius(y), z = u > .9 ? Math.max(.12, (1 - u) * 10) : 1, h = (.62 - .3 * u) * z, e = (.72 - .36 * u) * z; for (const [a, b] of [[-.25, -h], [e * .55, -h], [e, -h * .55], [e, h * .55], [e * .55, h], [-.25, h]]) rows.push(x + a, y, b); }
    for (let k = 0; k < n; k++) for (let a = 0; a < col - 1; a++) { const o = k * col + a; idx.push(o, o + col, o + 1, o + 1, o + col, o + col + 1); } idx.push(0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rows, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rows.length / 3 * 2), 2)); g.setIndex(idx); const l = g.toNonIndexed(); l.computeVertexNormals();
    add('Neutron landing leg', 'fin', .8, [[P.strake, l.rotateY(t)], [P.dark, new THREE.BoxGeometry(.1, 3.7, .6, 1, 6, 1).translate(4.19, 3.7, 0).rotateY(t)], [P.red, new THREE.BoxGeometry(.13, .14, .64).translate(4.19, 1.8, 0).rotateY(t)]], { solo: 'Neutron engine section' });
  }
  return out;
}

export class Neutron {
  constructor(scene, M, plume, fx) {
    this.scene = scene; this.fx = fx; this.plume = plume; plume.group.visible = false; scene.add(plume.group); this.list = []; this.on = false;
    const wing = m => new THREE.BoxGeometry(2.5, .04, 1.1).translate(m * 1.25, 0, 0); this.shape = { body: new THREE.BoxGeometry(.95, .7, 1.35), top: new THREE.BoxGeometry(.8, .1, 1.15).translate(0, .38, 0), dish: new THREE.CylinderGeometry(.34, .1, .22, 16).translate(0, -.45, 0), jet: new THREE.CylinderGeometry(.08, .16, .22, 10).rotateX(Math.PI / 2).translate(0, 0, .76), wings: [wing(1), wing(-1)] }; this.M = M;
  }
  clear() { for (const s of this.list) this.scene.remove(s.g); this.list = []; this.on = false; this.plume.group.visible = false; }
  start(thing, park, from, others) {
    this.clear(); this.on = true; this.thing = thing; this.t = 0; this.phase = 'wait'; this.bites = this.torn = 0; this.spit = null; this.inbound = true; this.park = park.clone(); this.from = from.clone(); this.via = park.clone().add(V(20, -32, -123)); this.others = others; this.gape = 0; this.next = 0; this.down = this.lost = this.clung = 0; this.crippled = false; this.told = {}; this.wreck = this.shut = 0; this.shown = -1; this.drift = V();
    const P = thing.parts.filter(p => p.obj === 'neutron'), base = V().copy(from); this.rack = P.find(p => p.name === 'Satellite dispenser'); this.bay = P.find(p => p.name === 'Neutron stage bay'); this.tail = P.find(p => p.name === 'Neutron engine section'); this.foot = base.clone(); { const b = thing.main('neutron'); b.q.setFromUnitVectors(Y, V().copy(this.via).sub(b.pos).normalize()); thing.setL(b); b.g.quaternion.copy(b.q); } this.whole = P.reduce((s, p) => s + p.mass, 0);
    this.jaws = P.filter(p => p.jaw).map(p => { const j = p.joints[0]; j.at.copy(base).add(V(p.jaw * HINGE, JAW, 0)); return { p, j }; });
    for (let i = 0; i < PESTS; i++) {
      const g = new THREE.Group(), a = i % 5 * Math.PI * .4, m = (x, mat) => { const o = new THREE.Mesh(x, mat); o.castShadow = o.receiveShadow = true; g.add(o); return o; }; m(this.shape.body, i % 3 ? this.M.gold : this.M.silver); m(this.shape.top, this.M.white); m(this.shape.dish, this.M.silver); m(this.shape.jet, this.M.dark);
      const wings = this.shape.wings.map(w => m(w, this.M.blue)); this.scene.add(g); this.list.push({ g, wings, state: 'packed', l: base.clone().add(V(Math.cos(a) * 1.42, i < 5 ? 38.7 : 36.6, -Math.sin(a) * 1.42)), lq: new THREE.Quaternion().setFromAxisAngle(Y, a + Math.PI / 2), p: V(), v: V(), q: new THREE.Quaternion(), w: V(), open: 0, t: 0, age: 0, pace: rnd(15, 21), seed: rnd(0, 9) });
    }
    this.pose();
  }
  get left() { return this.list.filter(s => s.state !== 'dead' && s.state !== 'packed').length; }
  get aboard() { return this.list.filter(s => s.state === 'packed').length; }
  // How far it has been dealt with: the rocket itself, and every satellite it brought.
  score(left, need) { const r = clamp((1 - left) / (1 - need), 0, 1); this.wreck = Math.max(this.wreck, r); return .6 * r + .4 * (this.down + this.lost) / PESTS; }
  say(k, t) { if (!this.told[k]) { this.told[k] = 1; this.fx.say(t); } }

  step(dt, ship, S) {
    if (!this.on) return; this.t += dt; const b = this.thing.main('neutron'), ok = b.obj === 'neutron' && !this.crippled;
    if (ok && (b.m < this.whole * .72 || !this.tail.alive || this.tail.body !== b || !this.bay.alive || this.bay.body !== b)) { this.crippled = true; this.inbound = false; this.plume.group.visible = false; }
    if (ok && !this.crippled) this.fly(b, dt, ship, S); else this.plume.group.visible = false;
    // Whatever is still packed when the rack goes, goes with it.
    const home = this.rack.alive && this.rack.body === (this.bay.alive ? this.bay.body : null);
    for (const s of this.list) if (s.state === 'packed' && (!this.rack.alive || (this.crippled && !home))) { this.lost++; this.kill(s, V().copy(this.rack.body ? this.rack.body.v : b.v), true); }
    if (this.crippled && this.aboard && this.gape < .5) { if ((this.shut += dt) > 1.2) { this.say('shut', 'Stopped before it could let them out'); for (const s of this.list) if (s.state === 'packed') { this.lost++; this.kill(s, b.v, true); } } }
    if (this.spit && this.spit.body !== b) { const r = this.spit.body; this.spit = null; if (r && this.rack.alive) { r.v.addScaledVector(V().copy(Y).applyQuaternion(b.q), 7); r.w.randomDirection().multiplyScalar(.5); this.thing.setL(r); this.fx.pop(this.thing.mid(this.rack), r.v); } }
    b.braced = this.hunting;  // its own steering never pulls it apart
    this.thing.skip = this.hunting && (this.phase === 'lunge' || this.phase === 'bite' || (this.phase === 'back' && this.t - this.t0 < 3)) ? b : null;
    this.pests(dt, ship, S); this.pose();
  }
  // Whether the player is being hunted, and whether it has hold of them right now.
  get hunting() { return this.on && !this.crippled && HUNT.includes(this.phase); }
  get biting() { return this.hunting && this.phase === 'bite'; }
  get body() { return this.thing.main('neutron'); }
  get at() { return this.body.pos; }
  // Close enough behind the player that Boost should mean getting away from it.
  after(ship) { return this.hunting && (this.phase === 'lunge' || this.phase === 'back' ? this.t - this.t0 < 8 : this.at.distanceTo(ship.pos) < 150); }
  teeth() { const b = this.thing.main('neutron'); return this.jaws.filter(({ p, j }) => p.alive && j.hp > 0 && p.body === b).length; }
  go(phase) { this.phase = phase; this.t0 = this.t; }
  // The empty dispenser would be in the way, so it goes overboard first.
  eject() { if (!this.rack.alive || this.rack.body !== this.thing.main('neutron')) return; for (const j of this.rack.joints) j.hp = 0; this.thing.dirty = true; this.spit = this.rack; }
  // Come round to one side of the ship, open wide, rush in, clamp the jaws around the hull and chew. Sets the speed and the way to point.
  hunt(b, dt, ship, S, nose, want, v) {
    const a = this.t - this.t0, hull = V(0, 0, 1).applyQuaternion(ship.quat), mouth = this.thing.toWorld(b, V(0, MOUTH, 0).add(this.foot)), T = V(), side = V(), e = V(); let burn = 0; this.roll = hull; this.turn = .9;
    const others = this.thing.bodies.filter(o => o !== b && o.m > 12 && o.pos.distanceTo(ship.pos) < 260), clear = p => Math.min(60, ...others.map(o => o.parts.reduce((m, q) => Math.min(m, this.thing.mid(q).distanceTo(p) - q.r), 60)));
    T.copy(ship.pos).addScaledVector(hull, 2); if (!this.teeth() && this.phase !== 'back') { this.fx.say('Neutron has no jaws left to bite with'); this.go('back'); } if (S.mode !== 'play' && this.phase !== 'back') this.go('back');
    if (this.phase === 'hunt' && S.flee && b.pos.distanceTo(T) > 170) { this.fx.say('You outran Neutron. It will be back'); this.go('back'); }
    if (this.phase === 'hunt') {
      // Pick the side with the most room, preferring wherever it already is.
      if (!this.way || a > this.look) {
        this.look = a + 3; const from = V().copy(b.pos).sub(T); from.addScaledVector(hull, -from.dot(hull)).normalize(); let best = -1e9; const n = V().crossVectors(hull, from).normalize();
        for (let i = 0; i < 8; i++) { const d = V().copy(from).multiplyScalar(Math.cos(i * Math.PI / 4)).addScaledVector(n, Math.sin(i * Math.PI / 4)), s = Math.min(clear(V().copy(T).addScaledVector(d, 18)) + 8, clear(V().copy(T).addScaledVector(d, 45)), clear(V().copy(T).addScaledVector(d, 75))) + 14 * d.dot(from) + (this.right && others.length ? 10 * d.dot(this.right) : 0); if (s > best) { best = s; this.way = d; } }
      }
      side.copy(this.way).addScaledVector(hull, -this.way.dot(hull)).normalize(); const goal = V().copy(T).addScaledVector(side, 34 + MOUTH - b.com.y + this.foot.y); let steer = V().copy(goal);
      for (const o of others) { const l = V().copy(goal).sub(b.pos), u = clamp(V().copy(o.pos).sub(b.pos).dot(l) / (l.lengthSq() || 1), 0, 1), c = V().copy(b.pos).addScaledVector(l, u), off = c.sub(o.pos), R = Math.min(Math.min(o.rad, 62) + 16, goal.distanceTo(o.pos) * .95); if (u > .02 && u < .96 && off.length() < R) { if (off.lengthSq() < 1) off.copy(Y); steer = V().copy(o.pos).addScaledVector(off.normalize(), R + 22); break; } }
      e.copy(steer).sub(b.pos); const d = goal.distanceTo(b.pos); v.copy(e).setLength(Math.min(42, e.length() * .7)).add(ship.vel.clone().clampLength(0, KEEP));  // a heavy rocket: it follows a drifting ship but can't match one with its engines lit
      if (d > 55) want.copy(e).normalize(); else want.copy(T).sub(b.pos).normalize(); burn = d > 40 && nose.dot(e.normalize()) > .75 ? .7 : 0;
      this.gape += clamp((d < 60 ? .95 : 0) - this.gape, -dt / 3, dt / 3); if ((d < 9 || (a > 7 && b.pos.distanceTo(T) < 85)) && nose.dot(want) > .93 && this.gape > .9) { this.go('lunge'); this.fx.say(this.bites ? 'Neutron is coming back for another bite' : 'Neutron is trying to eat you! Boost away, or shoot its jaws'); this.fx.warn(); }
    } else if (this.phase === 'lunge') {
      e.copy(T).sub(mouth); const d = e.length(); side.copy(b.pos).sub(T); side.addScaledVector(hull, -side.dot(hull)).normalize(); want.copy(side).negate(); v.copy(e).setLength(Math.min(19, 3 + d * 1.4))  .add(ship.vel.clone().clampLength(0, KEEP)); burn = d > 12 ? 1 : 0; this.turn = 1.3; this.gape = Math.min(1, this.gape + dt);
      if (d < 2.6 && nose.dot(want) > .85) { this.go('bite'); this.chomps = 0; this.tear = 0; this.bites++; this.grip = V().copy(side).applyQuaternion(ship.quat.clone().invert()); this.fx.say('Neutron has you in its mouth! Boost to tear loose'); } else if (a > 7 || d > 75) { this.fx.say('Neutron missed'); this.go('back'); }
    } else if (this.phase === 'bite') {
      side.copy(b.pos).sub(T); side.addScaledVector(hull, -side.dot(hull)).normalize(); want.copy(side).negate(); e.copy(T).sub(mouth); v.copy(ship.vel);
      const c = a % CHOMP / CHOMP, was = this.chomps, n = Math.floor(a / CHOMP + .62); const k = Math.min(CHOMPS - 1, Math.floor(a / CHOMP)), shut = CRUSH[k] - .05 * (this.bites - 1), wide = k ? .86 : GAPE;
      // Swing shut until the teeth meet the hull, crush it, hold and shake, then let go for the next one.
      this.gape = gapeFor(c < .22 ? wide + (.76 - wide) * (c / .22) ** 2 : c < .38 ? .76 + (shut - .76) * Math.sin((c - .22) / .16 * Math.PI / 2) : c < .72 ? shut : shut + (.86 - shut) * ((c - .72) / .28) ** 2);
      this.wrench = c > .4 && c < .8 ? Math.sin((c - .4) * 40) * .07 * (1 - (c - .4) / .4) : 0; if (this.wrench) ship.w.addScaledVector(hull, this.wrench * 14 * dt);
      if (n > was) { this.chomps = n; S.inv = 0; this.fx.hurt(BITE * this.teeth() / 2, true); this.fx.chomp(n, side); ship.vel.addScaledVector(side, rnd(3, 6)).add(V().randomDirection().multiplyScalar(2)); }
      this.tear = S.burn > .55 ? this.tear + dt : 0;
      if (this.tear > .55) { this.torn++; this.fx.say('You tore loose, and it hurt'); this.fx.rake(side); for (const { j } of this.jaws) j.hp -= j.max * .3; this.go('back'); }
      else if (this.chomps >= CHOMPS || (a > .5 && e.length() > 9)) this.go('back');
    } else {
      side.copy(b.pos).sub(T).normalize(); const d = b.pos.distanceTo(T); v.copy(ship.vel).clampLength(0, KEEP).multiplyScalar(d < 60 ? 1 : .3).addScaledVector(side, clamp((105 - d) * .5, 0, 16)); want.copy(side).negate(); if (a < .5) v.copy(ship.vel); if (a < 1.2) this.gape = Math.min(1, this.gape + dt * 1.8); else this.gape = Math.max(0, this.gape - dt / 3); this.way = null;
      if (Math.random() < dt * 12) { const s = V().randomDirection().cross(nose).normalize(); this.fx.puff(V().copy(nose).multiplyScalar(15).add(b.pos).addScaledVector(s, 3), s.multiplyScalar(.5).add(nose).normalize(), b.v); }
      if (a > 9 && this.teeth() && S.mode === 'play') this.go('hunt');
    }
    return burn;
  }
  fly(b, dt, ship, S) {
    const nose = V().copy(Y).applyQuaternion(b.q), want = V(), at = V(), v = V(), to = V(), T = 14; let burn = 0;
    if (this.phase === 'wait') { at.copy(this.from).sub(this.foot).add(b.com); at.copy(b.pos); if (this.t > 2.2) { this.phase = 'in'; this.t0 = this.t; this.from.copy(b.pos); this.fx.say('Neutron is on its way in'); } want.copy(this.via).sub(b.pos).normalize(); }
    if (this.phase === 'in') {
      // Nose first along a gentle curve: engines on to pick up speed, then off to coast while gas jets near the nose slow it down.
      const u = Math.min(1, (this.t - this.t0) / T), k = .8, e = u < k ? u * u / k : 1 - (1 - u) ** 2 / (1 - k), de = (u < k ? 2 * u / k : 2 * (1 - u) / (1 - k)) / T, A = this.from, B = this.via, C = this.park; at.set(0, 0, 0).addScaledVector(A, (1 - e) ** 2).addScaledVector(B, 2 * e * (1 - e)).addScaledVector(C, e * e);
      v.subVectors(B, A).multiplyScalar(2 * (1 - e)).addScaledVector(V().subVectors(C, B), 2 * e).multiplyScalar(de); if (de * T > .25) want.copy(v).normalize(); else want.copy(nose); burn = u < k ? clamp(u * 14, 0, 1) : 0; if (u > k + .02 && u < .97 && Math.random() < dt * 26) { const s = V().randomDirection().cross(nose).normalize(); this.fx.puff(V().copy(nose).multiplyScalar(17).add(b.pos).addScaledVector(s, 2.9), s.multiplyScalar(.55).add(nose).normalize(), b.v); } if (u >= 1) { this.phase = 'turn'; this.t0 = this.t; this.inbound = false; }
    } else if (this.phase !== 'wait') {
      at.copy(this.park); want.copy(ship.pos).sub(b.pos).normalize(); want.add(V().crossVectors(want, Y).multiplyScalar(.62)).normalize();  // nearly at you, but a little side on
      const a = this.t - this.t0, facing = nose.dot(want);
      if (this.phase === 'turn' && (facing > .94 || a > 9)) { this.phase = 'open'; this.t0 = this.t; this.fx.say('Neutron is opening its Hungry Hippo'); this.fx.clank(); this.fx.creak(); }
      if (this.phase === 'open' || this.phase === 'out') this.gape = Math.min(1, this.gape + dt / 8);
      if (this.phase === 'open') { if (a > 1 && a < 7 && Math.random() < dt * .5) this.fx.creak(); if (a > 7) { this.phase = 'out'; this.t0 = this.t; } }
      if (this.phase === 'out') { if (a > this.next) { this.next = a + 1.9; const s = this.list.find(s => s.state === 'packed'); if (s) this.release(s, b, nose); else if (a > 3) { this.phase = 'rest'; this.t0 = this.t; this.eject(); } } }
      if (this.phase === 'rest' && a > 4) { this.phase = 'close'; this.t0 = this.t; this.fx.creak(); }
      if (this.phase === 'close') { this.gape = Math.max(0, 1 - Math.max(0, a - 1.5) / 7); if (a > 8.8) { this.phase = 'shut'; this.t0 = this.t; this.fx.clank(); } }
      if (this.phase === 'shut' && a > 3 && this.teeth() && S.mode === 'play') this.go('hunt');
      if ((this.phase === 'turn' || Math.random() < .12) && Math.random() < dt * 14) { const r = nose.clone().multiplyScalar(Math.random() < .5 ? 14 : -16).add(b.pos), d = V().randomDirection().cross(nose).normalize(); this.fx.puff(r.addScaledVector(d, 3), d, b.v); }
    }
    if (HUNT.includes(this.phase)) { at.copy(b.pos); burn = this.hunt(b, dt, ship, S, nose, want, v); this.park.copy(b.pos); this.drift.copy(b.v); }
    else if (this.phase !== 'wait' && this.phase !== 'in') {  // it stays in the fight: if you drift off, it lights up and comes after you
      const d = to.copy(ship.pos).sub(b.pos).length(); this.chase = d > (this.chase ? 130 : 210); this.drift.lerp(this.chase ? to.multiplyScalar(Math.min(45, (d - 100) * .3) / d).add(ship.vel).clampLength(0, 75) : d > 120 ? ship.vel : V(), damp(this.chase ? .9 : .25, dt)); this.park.addScaledVector(this.drift, dt); if (this.chase) { this.park.lerp(b.pos, damp(2, dt)); burn = nose.dot(want) > .7 ? .5 : 0; } v.copy(this.drift);
    }
    if (this.phase !== 'wait') b.v.lerp(v.addScaledVector(at.sub(b.pos), .9).clampLength(0, 95), damp(this.phase === 'bite' ? 9 : 1.7, dt));
    const ax = V().crossVectors(nose, want), l = ax.length(), ang = Math.atan2(l, nose.dot(want)); if (l < 1e-4) ax.set(1, 0, 0); else ax.multiplyScalar(1 / l); const quick = HUNT.includes(this.phase); ax.multiplyScalar(quick ? Math.min(this.turn, ang * 1.8) : Math.min(.55, ang * .9));
    if (quick && nose.dot(want) > .5) { const z = V().copy(Z).applyQuaternion(b.q), r = V().copy(this.roll).addScaledVector(nose, -this.roll.dot(nose)); if (r.lengthSq() > .1) { r.normalize(); if (z.dot(r) < 0) r.negate(); ax.addScaledVector(nose, clamp(V().crossVectors(z, r).dot(nose) * 1.8, -.9, .9)); } }  // jaws to either side of the hull
    b.w.lerp(ax, damp(quick ? 4 : 2.2, dt)); this.thing.setL(b);
    if (this.gape !== this.shown) { this.shown = this.gape; const g = this.gape * this.gape * (3 - 2 * this.gape) * GAPE; for (const { p, j } of this.jaws) if (p.alive && j.hp > 0 && p.body === b) { j.flex.th.set(0, 0, -p.jaw * g * (j.b === p ? 1 : -1)); j.flex.tp.copy(j.flex.th); j.flex.tv.set(0, 0, 0); b.moved = true; } }
    if (this.phase === 'bite') this.clamp(b, ship, dt);
    const G = this.plume.group; G.visible = burn > 0; if (burn) { const d = nose.clone().negate(); this.thing.on(this.tail, V().copy(this.foot), G.position); G.quaternion.setFromUnitVectors(Z, d); this.plume.set(burn, this.t); }
  }
  // Teeth in: rocket and ship now move as one piece, and whatever the jaws have reached is pushed in by them.
  clamp(b, ship, dt) {
    const y = V().copy(this.grip).applyQuaternion(ship.quat).negate(), z = V(0, 0, 1).applyQuaternion(ship.quat), a = this.t - this.t0; if (V().copy(Z).applyQuaternion(b.q).dot(z) < 0) z.negate(); y.addScaledVector(z, -y.dot(z)).normalize(); y.applyAxisAngle(z, this.wrench || 0);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z)); b.q.slerp(q, damp(a < .35 ? 9 : 30, dt)); b.w.copy(ship.w); this.thing.setL(b);
    const e = V(0, 0, 2).applyQuaternion(ship.quat).add(ship.pos).sub(this.thing.toWorld(b, V(0, MOUTH, 0).add(this.foot))); b.pos.addScaledVector(e, damp(a < .35 ? 9 : 40, dt)); b.v.copy(ship.vel); b.g.position.copy(b.pos); b.g.quaternion.copy(b.q); this.thing.pose(b);
    if (e.length() < 1.2 && this.gape < this.shown + .002 && a % CHOMP < CHOMP * .45) this.fx.press(this.frames(), dt);
  }
  // Each jaw's own frame, standing on the base of the rocket: a matrix from the world into it.
  frames() { return this.jaws.filter(({ p, j }) => p.alive && j.hp > 0 && p.body).map(({ p }) => { const q = p.body.q.clone().multiply(p.Q); return { m: p.jaw, inv: new THREE.Matrix4().compose(this.thing.on(p, this.foot), q, V(1, 1, 1)).invert() }; }); }
  release(s, b, nose) { s.state = 'free'; s.age = 0; s.v.copy(b.v).addScaledVector(nose, 8).add(V().randomDirection().multiplyScalar(1.6)); s.w.randomDirection().multiplyScalar(.5); const n = this.list.indexOf(s); s.goal = this.others().length && n % 5 > 2 ? 'tug' : n % 5 === 1 && this.prey() ? 'crew' : 'ship'; this.fx.pop(s.p, b.v); this.say('out', this.others().length ? 'Small satellites are out. They want you, the target' + (this.prey() ? ' and the astronauts' : '') : 'Small satellites are out, and they are coming for you'); }

  // Someone for a small satellite to bother: the nearest astronaut who isn't already running from something.
  prey(p) { let best = null, bd = 1e9; for (const a of this.crew?.list || []) { if (a.state === 'out' || a.state === 'flee') continue; const d = p ? a.p.distanceTo(p) : 0; if (d < bd) { bd = d; best = a; } } return best; }
  // An astronaut got it loose and gave it a good kick.
  pried(s, n) { this.lost++; this.kill(s, V().copy(n).multiplyScalar(13).add(s.v), true); s.g.visible = true; this.fx.clank(); this.fx.say('An astronaut kicked a small satellite off the station'); }

  pests(dt, ship, S) {
    const to = V(), aim = V(), av = V(), axis = V(0, 0, 1).applyQuaternion(ship.quat); let cling = 0;
    for (const s of this.list) {
      s.t += dt; s.age += dt;
      if (s.state === 'packed') { if (!this.rack.body) continue; this.thing.on(this.rack, s.l, s.p); s.q.copy(this.rack.body.q).multiply(this.rack.Q).multiply(s.lq); s.v.copy(this.rack.body.v); continue; }
      if (s.state === 'dead') { s.p.addScaledVector(s.v, dt); spin(s, dt); if (s.age > 7) s.g.visible = false; continue; }
      s.open = Math.min(1, s.open + dt * (s.age > .7 ? .8 : 0));
      if (s.state === 'cling') {  // holding on to the player's hull, chewing at the tiles
        cling++; s.p.copy(s.l); this.fx.warp(s.p); s.p.applyQuaternion(ship.quat).add(ship.pos); s.q.copy(ship.quat).multiply(s.lq); s.v.copy(ship.vel); if (S.mode === 'play') S.hull -= 1.5 * dt; ship.vel.addScaledVector(V().copy(ship.pos).sub(s.p).normalize(), 1.2 * dt);
        if (Math.random() < dt * 9) this.fx.spark(s.p, ship.vel); if (Math.random() < dt * 1.6) this.fx.nibble(s.p); s.shake = S.burn > .55 ? (s.shake || 0) + dt : 0; if (s.shake > .45) { this.kill(s, V().copy(s.p).sub(ship.pos).normalize().multiplyScalar(26).add(ship.vel)); this.fx.say('Shaken off'); } continue;
      }
      if (s.state === 'tug') {  // thrusting against the target to set it spinning
        const p = s.part; if (!p.alive || !p.body || p.body !== this.thing.main(p.obj) || !this.others().includes(p.obj) || s.p.distanceTo(ship.pos) > 300) { if (s.p.distanceTo(ship.pos) > 300) s.goal = 'ship'; s.state = 'free'; s.part = null; continue; } this.thing.on(p, s.l, s.p); s.q.copy(p.body.q).multiply(p.Q).multiply(s.lq); this.thing.velAt(p.body, s.p, s.v);
        const n = this.thing.face(p, s.n, s.l); this.thing.impulse(p.body, s.p, n.clone().multiplyScalar(-Math.min(30, p.body.m * .05) * dt)); if ((s.gas = (s.gas ?? 0) - dt) < 0 && (s.gas = rnd(.25, .5))) this.fx.jet(V().copy(s.p).addScaledVector(n, .8), n, s.v); continue;
      }
      if (s.goal === 'tug' && !(s.part?.alive && s.part.body)) { const o = this.others(); if (o.length) { const P = this.thing.main(o[Math.random() * o.length | 0]).parts.filter(p => !p.k.thin); s.part = P[Math.random() * P.length | 0] || null; } if (!s.part) s.goal = 'ship'; }
      if (s.goal === 'crew') {
        const far = s.p.distanceTo(ship.pos) > 300; if (far || !this.crew.list.some(a => a.state !== 'out')) { s.goal = 'ship'; s.mark = null; }
        else { s.idle = (s.idle || 0) - dt; if (s.mark && !['work', 'go', 'fix', 'pry', 'defuse'].includes(s.mark.state)) s.mark = null; if (!s.mark && s.idle < 0) { s.mark = this.prey(s.p); if (s.mark) this.say('crew', 'A small satellite is chasing an astronaut'); } }
      }
      if (s.goal === 'crew') { if (s.mark) { aim.copy(s.mark.p); av.copy(s.mark.v); } else { const m = this.thing.main(this.crew.list[0].obj); aim.copy(m.pos).add(V(Math.cos(s.t * .3 + s.seed) * 38, 24, Math.sin(s.t * .3 + s.seed) * 38)); av.copy(m.v); } }
      else if (s.goal === 'ship') { const z = clamp(to.copy(s.p).sub(ship.pos).dot(axis), -19, 19); aim.copy(ship.pos).addScaledVector(axis, z); av.copy(ship.vel); } else { this.thing.mid(s.part, aim); this.thing.velAt(s.part.body, aim, av); }
      to.copy(aim).sub(s.p); const d = to.length(), dir = to.multiplyScalar(1 / (d || 1));
      if (s.goal === 'crew' && d > 4) { const h = this.thing.ray(s.p, V().copy(s.p).addScaledVector(dir, Math.min(d - 2, 12)), 1); if (h) dir.addScaledVector(h.n, -dir.dot(h.n)).addScaledVector(h.n, .7).add(V().copy(h.at).sub(h.body.pos).normalize().multiplyScalar(.5)).normalize(); }
      if (s.age > 1.3) {
        const weave = V().crossVectors(dir, Y).multiplyScalar(Math.sin(s.t * 1.7 + s.seed)).add(V(0, Math.cos(s.t * 1.3 + s.seed), 0)).multiplyScalar(Math.min(5, d * .06)), was = s.v.clone();
        s.v.lerp(V().copy(dir).multiplyScalar(Math.min(s.pace * (d > 180 ? 3 : 1), 5 + d * .5) * (S.mode === 'play' ? 1 : .3)).add(weave).add(av), damp(1.1, dt)); (s.push ??= V()).lerp(was.sub(s.v).multiplyScalar(-1 / dt), damp(5, dt)); if ((s.gas = (s.gas ?? 0) - dt) < 0) { const hard = s.push.length(); s.gas = hard > 3 ? rnd(.1, .2) : rnd(.22, .5); if (hard < 1.5 || Math.random() < .25) { const a = V().randomDirection().cross(dir).normalize(); this.fx.jet(V().copy(s.p).addScaledVector(a, .7), a, s.v, .6); } else { const a = s.push.clone().normalize().negate(); this.fx.jet(V().copy(s.p).addScaledVector(a, .9), a, s.v); } }
        const m = new THREE.Matrix4().lookAt(dir, V(), Y); s.q.slerp(new THREE.Quaternion().setFromRotationMatrix(m), damp(1.6, dt));
      } else spin(s, dt);
      s.p.addScaledVector(s.v, dt);
      if (s.mark && d < 2.6) { this.crew.bother(s.mark, s.p); s.v.addScaledVector(dir, -9); s.mark = null; s.idle = rnd(2.5, 5); this.fx.clank(); }
      if (s.goal === 'ship' && S.mode === 'play' && d < 6.4) { s.state = 'cling'; const n = V().copy(s.p).sub(aim).normalize(); s.p.copy(aim).addScaledVector(n, 5); const iq = ship.quat.clone().invert(); s.l = s.p.clone().sub(ship.pos).applyQuaternion(iq); s.lq = iq.multiply(new THREE.Quaternion().setFromUnitVectors(Y, n)); this.clung++; this.fx.clank(); this.fx.shake(.6); this.say('cling', 'One is on your hull, chewing the tiles. Boost to shake it off.'); }
      if (s.goal === 'tug' && s.part) { const h = this.thing.ray(V().copy(s.p).addScaledVector(s.v, -dt), V().copy(s.p).addScaledVector(dir, 1.2), .2); if (h && h.body.obj !== 'neutron') { s.state = 'tug'; s.part = h.part; s.n = h.nl.clone(); s.l = h.local.clone().addScaledVector(h.nl, .5); s.lq = new THREE.Quaternion().setFromUnitVectors(Z, h.nl); this.fx.clank(); this.say('tug', 'One has grabbed the target and is pushing it around'); } }
      if ((s.blink = (s.blink || 0) - dt) < 0) { s.blink = .8; this.fx.lamp(s.p, s.v); }
    }
    if (S.hull <= 0 && cling && S.mode === 'play') { S.inv = 0; this.fx.hurt(1); } S.cling = cling;
  }
  pose() { for (const s of this.list) { s.g.position.copy(s.p); s.g.quaternion.copy(s.q); const k = Math.max(.02, s.open); for (const w of s.wings) w.scale.set(k, 1, 1); } }
  kill(s, v, quiet) { if (s.state === 'dead') return; if (!quiet) this.down++; s.state = 'dead'; s.age = 0; s.v.copy(v); s.w.randomDirection().multiplyScalar(rnd(3, 8)); s.wings[Math.random() * 2 | 0].visible = false; if (!quiet) { this.fx.kill(s.p, v); if (!this.left && !this.aboard) this.fx.say('That was the last small satellite'); } else s.g.visible = false; }
  // A shot sweeping past: true if it struck one.
  hit(from, to, v) { if (!this.on) return false; const d = V().copy(to).sub(from), l = d.lengthSq() || 1; for (const s of this.list) { if (s.state === 'dead' || s.state === 'packed') continue; const u = clamp(V().copy(s.p).sub(from).dot(d) / l, 0, 1); if (V().copy(from).addScaledVector(d, u).distanceTo(s.p) < 2.7) { this.kill(s, V().copy(s.v).lerp(v, .45)); return true; } } return false; }
  blast(at, r) { if (this.on) for (const s of this.list) if (s.state !== 'dead' && s.state !== 'packed') { const d = s.p.distanceTo(at); if (d < r) this.kill(s, V().copy(s.p).sub(at).normalize().multiplyScalar(50 * (1 - d / r) + 12).add(s.v)); } }
  // The one closest to a line of sight, if the player is as good as pointing at it.
  sight(o, u, max) { let best = null, ba = 1; if (this.on) for (const s of this.list) { if (s.state === 'dead' || s.state === 'packed' || s.state === 'cling') continue; const w = V().copy(s.p).sub(o), d = w.length(); if (d > max || d < 1) continue; const a = Math.acos(clamp(w.dot(u) / d, -1, 1)) / Math.max(.032, 3.2 / d); if (a < ba) { ba = a; best = s; } } return best; }
}
function spin(s, dt) { const l = s.w.length(); if (l > 1e-5) s.q.premultiply(new THREE.Quaternion().setFromAxisAngle(V().copy(s.w).multiplyScalar(1 / l), l * dt)); }

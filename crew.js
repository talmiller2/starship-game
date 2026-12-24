// Spacewalkers: some working on tethers, some flying jetpack units. Shots landing nearby send them jetting clear, but they come back:
// whoever is free patches what was hit, and the nearest one races to pry off a Spicy Starlink and throw it back. A direct hit takes them out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), damp = (k, dt) => 1 - Math.exp(-k * dt);
const SIZE = 1, // life size, about two metres tall in the suit
  SEG = 14, JOBS = {  // [part, outward direction, along the part]
  iss: [['P1 truss', [0, 0, 1], 1.4], ['Kibo locker', [0, 1, 0], 0], ['Zvezda module', [.3, 1, 0], 2], ['Inflatable habitat', [0, .2, 1], -1.4]], hubble: [['Middle tube', [.5, .86, 0], 0]], webb: []
};
const FLYERS = { iss: 2, hubble: 1, webb: 2 };
const LINE = new THREE.Color(1, 1, 1), HOSE = new THREE.Color(.22, .23, .26);
const PN = 60, FIX = 3, CALM = 1.8; // patches kept, seconds to weld one, seconds without a hit nearby before anyone goes in

function suit(M) {
  const cap = (r, l, x, y, z, rx = 0, rz = 0) => new THREE.CapsuleGeometry(r, l, 5, 12).rotateX(rx).rotateZ(rz).translate(x, y, z), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), sph = (r, x, y, z) => new THREE.SphereGeometry(r, 20, 14).translate(x, y, z), rng = (r, t, x, y, z, rx = Math.PI / 2) => new THREE.TorusGeometry(r, t, 8, 20).rotateX(rx).translate(x, y, z);
  const mer = l => mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g));
  const S = { cloth: new THREE.MeshStandardMaterial({ color: 0xd3d1cb, roughness: .82, metalness: 0 }), grey: new THREE.MeshStandardMaterial({ color: 0x8c9299, roughness: .4, metalness: .7 }), visor: new THREE.MeshStandardMaterial({ color: 0xf0b445, roughness: .08, metalness: 1 }), red: new THREE.MeshStandardMaterial({ color: 0xc02a2a, roughness: .7 }), dark: M.dark };
  // The suit from Polaris Dawn: slim and white with grey panels, black boots and fingertips, a round helmet that is mostly a copper-coated visor,
  // and no backpack, because air comes down the line.
  const X = { white: new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: .6 }), grey: new THREE.MeshStandardMaterial({ color: 0x74787e, roughness: .7 }), black: new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: .55 }), visor: new THREE.MeshStandardMaterial({ color: 0xb8643a, roughness: .1, metalness: 1 }) };
  const slim = () => {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body); const put = (to, m, ...l) => to.add(new THREE.Mesh(mer(l), m));
    put(body, X.white, cap(.19, .42, 0, .2, .005).scale(1.05, 1, .95), sph(.185, 0, .74, -.02), box(.36, .1, .2, 0, .5, 0)); put(body, X.visor, sph(.165, 0, .745, .055).scale(1.02, 1, 1)); put(body, X.grey, rng(.15, .03, 0, .575, 0), ...[-.075, .075].map(x => cap(.175, .36, x, .2, 0).scale(1, 1, .8)), rng(.2, .02, 0, -.06, 0)); put(body, X.black, box(.12, .16, .07, .1, .02, .19), box(.03, .3, .02, 0, .3, .18), new THREE.CylinderGeometry(.045, .045, .12, 12).rotateX(Math.PI / 2).translate(-.12, .02, .2));
    const limb = (x, y, l, foot) => { const a = new THREE.Group(); a.position.set(x, y, 0); put(a, X.white, cap(foot ? .105 : .08, l, 0, -l / 2 - .03, 0)); put(a, X.grey, rng(foot ? .108 : .083, .018, 0, -l * .45, 0), rng(foot ? .108 : .083, .018, 0, -l * .56, 0), box(foot ? .05 : .04, l * .5, .1, x < 0 ? -.09 : .09, -l * .3, 0)); put(a, X.black, ...(foot ? [cap(.1, .16, 0, -l - .02, 0), box(.17, .11, .33, 0, -l - .2, .06)] : [sph(.075, 0, -l - .13, .01)])); body.add(a); return a; };
    const arms = [limb(-.29, .45, .5), limb(.29, .45, .5)], legs = [limb(-.12, -.08, .66, 1), limb(.12, -.08, .66, 1)]; g.scale.setScalar(SIZE); g.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return { g, body, arms, legs };
  };
  const make = (jet, spacex) => {
    if (spacex) return slim();
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
    body.add(new THREE.Mesh(mer([cap(.27, .34, 0, .18, 0), sph(.235, 0, .72, -.02), box(.52, .72, .24, 0, .26, -.34), box(.4, .16, .2, 0, .7, -.32), box(.34, .2, .12, 0, .28, .28)]), S.cloth), new THREE.Mesh(sph(.2, 0, .72, .075).scale(1, 1, 1), S.visor), new THREE.Mesh(mer([rng(.2, .035, 0, .53, 0), rng(.26, .035, 0, -.12, 0), box(.12, .06, .05, -.08, .3, .36), box(.06, .06, .05, .08, .3, .36), ...[-.19, .19].map(x => box(.05, .09, .1, x, .9, 0))]), S.grey));
    const limb = (x, y, l, foot) => { const a = new THREE.Group(); a.position.set(x, y, 0); const parts = [cap(foot ? .135 : .105, l, 0, -l / 2 - .04, 0), foot ? box(.2, .14, .36, 0, -l - .22, .07) : sph(.1, 0, -l - .16, .01)]; a.add(new THREE.Mesh(mer(parts), S.cloth), new THREE.Mesh(foot ? rng(.14, .03, 0, -l * .72, 0) : rng(.11, .03, 0, -l * .95, 0), S.grey), new THREE.Mesh(rng(foot ? .145 : .115, .028, 0, -l * .4, 0), S.red)); body.add(a); return a; };
    const arms = [limb(-.36, .44, .5), limb(.36, .44, .5)], legs = [limb(-.15, -.16, .62, 1), limb(.15, -.16, .62, 1)];
    if (jet) {  // The Manned Maneuvering Unit: a nitrogen-powered armchair
      body.add(new THREE.Mesh(mer([box(.86, 1.1, .34, 0, .22, -.62), box(.2, 1.16, .3, -.5, .2, -.56), box(.2, 1.16, .3, .5, .2, -.56), box(.13, .1, .82, -.52, .02, -.1), box(.13, .1, .82, .52, .02, -.1), box(.7, .16, .3, 0, .82, -.6)]), S.cloth), new THREE.Mesh(mer([...[-.6, .6].flatMap(x => [-.34, .74].map(y => box(.1, .14, .14, x, y, -.56))), box(.08, .14, .08, -.52, .12, .28), box(.08, .14, .08, .52, .12, .28), ...[-.22, .22].map(x => new THREE.CapsuleGeometry(.13, .7, 4, 12).translate(x, .22, -.8))]), S.grey), new THREE.Mesh(box(.3, .12, .02, 0, .7, -.8), S.red));
    }
    g.scale.setScalar(SIZE); g.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return { g, body, arms, legs };
  };
  return make;
}

// A repair patch: quilted silver blanket, taped down in orange at the edges and domed a little to sit over torn metal.
const Z = V(0, 0, 1), tq = new THREE.Quaternion(), tm = V();
function quilt() { const g = new THREE.PlaneGeometry(2.2, 1.9, 8, 8), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i); a.setZ(i, .16 - .13 * (x * x + y * y) + .035 * Math.sin(x * 9) * Math.sin(y * 8)); } g.computeVertexNormals(); return g; }
function quiltMap() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#dfe2e6'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#8f969f'; x.lineWidth = 1.5; for (let i = -128; i < 256; i += 18) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.moveTo(i + 128, 0); x.lineTo(i, 128); x.stroke(); }
  x.fillStyle = '#e8701c'; x.fillRect(0, 0, 128, 13); x.fillRect(0, 115, 128, 13); x.fillRect(0, 0, 11, 128); x.fillRect(117, 0, 11, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Crew {
  constructor(scene, M, hooks) {
    this.scene = scene; this.hooks = hooks; this.make = suit(M); this.list = []; this.away = this.down = 0;
    this.rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(.035, .035, 1, 5).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2efe2, roughness: .7, emissive: 0x554f40, emissiveIntensity: .35 }), SEG * 10); this.rope.count = 0; this.rope.frustumCulled = false; scene.add(this.rope);
    this.quilt = new THREE.InstancedMesh(quilt(), new THREE.MeshStandardMaterial({ map: quiltMap(), roughness: .5, metalness: .25, side: THREE.DoubleSide }), PN); this.quilt.count = 0; this.quilt.frustumCulled = false; this.quilt.receiveShadow = true; scene.add(this.quilt); this.patches = []; this.alarms = []; this.fixes = 0;
  }
  clear() { for (const a of this.list) this.scene.remove(a.g); this.list = []; this.rope.count = this.quilt.count = 0; this.away = this.down = this.fixes = 0; this.patches = []; this.alarms = []; this.plan = 0; this.bumped = 0; }
  start(kinds, thing) {
    this.clear(); this.thing = thing; this.told = 0; const add = (o, jet) => { const a = { ...this.make(jet), jet, p: V(), v: V(), q: new THREE.Quaternion(), t: rnd(0, 9), state: 'work', rest: 0, fresh: true, ...o }; this.scene.add(a.g); this.list.push(a); if (a.part) a.base = { part: a.part, n: a.n, at: a.at, hook: a.hook }; return a; };
    for (const kind of kinds) {
    for (const [name, dir, along] of JOBS[kind] || []) {
      const part = thing.parts.find(p => p.obj === kind && p.name === name); if (!part) continue; const n = V(...dir).normalize(), c = part.c.clone(), ax = part.cyl?.ax || (part.h.x > part.h.y ? 'x' : 'y'); c[ax] += along;
      const reach = part.cyl && ax !== 'x' && ax !== 'y' ? part.cyl.r : part.cyl && !n[ax] ? part.cyl.r : Math.abs(n.x) * part.h.x + Math.abs(n.y) * part.h.y + Math.abs(n.z) * part.h.z;
      const at = c.clone().addScaledVector(n, reach + 1), hook = c.clone().addScaledVector(n, reach); hook[ax] += 4; add({ obj: kind, part, n, at, hook, home: part.body });
    }
    for (let i = 0; i < (FLYERS[kind] || 0); i++) add({ obj: kind, orbit: rnd(0, 6), lane: i }, true);
    }
    this.total = this.list.length;
    this.step(.001, { pos: V(9e3) }, V()); for (const a of this.list) a.fresh = false;
  }
  // Someone steps out of a door, in a SpaceX suit unless told otherwise, and moves along the hull on a line to their place.
  send(kind, part, { at, n, hook, door, nasa, top }) {
    const a = { ...this.make(false, !nasa), jet: false, hose: !nasa, head: -1, top, clear: !!nasa, p: this.thing.on(part, door), v: V().copy(part.body.v), q: part.body.q.clone(), t: rnd(0, 9), state: 'work', rest: rnd(5, 8), fresh: true, obj: kind, base: { part, n, at, hook }, tie: { part, hook, n } }; this.scene.add(a.g); this.list.push(a); this.total = Math.max(this.total, this.list.length); return a;
  }
  // Something dangerous happened near here. Anyone close lets go and jets clear.
  scare(at, r) { this.alarms.push({ at: at.clone(), t: 0 }); if (this.alarms.length > 24) this.alarms.shift(); for (const a of this.list) if (a.state !== 'out' && a.state !== 'flee' && a.p.distanceTo(at) < (a.state === 'defuse' ? 6 : a.state === 'work' ? r : r * .7)) this.bail(a, at); }
  bail(a, from) {
    a.clear = false;     this.release(a); a.state = 'flee'; a.t = 0; a.hide = rnd(3, 5.5); a.part = a.tie = null; const main = this.thing.main(a.obj), out = a.p.clone().sub(from).normalize().addScaledVector(a.p.clone().sub(main.pos).normalize(), 1.3).add(V(0, .2, 0)).normalize(); a.dir = out; a.v.copy(main.v).addScaledVector(out, 9);
    if (this.told < 1 && !this.list.some(o => o.state === 'defuse')) { this.told = 1; this.hooks.say('The astronauts are taking cover, but they will be back'); }
  }
  release(a) { if (a.w) { a.w.by = null; a.w = null; } if (a.patch && a.patch.k < 1) this.patches.splice(this.patches.indexOf(a.patch), 1); if (a.pest) { a.pest.by = null; a.pest = null; } a.patch = a.s = null; }
  // Bumped by a small satellite: whatever they were doing has to wait.
  bother(a, from) { this.told = 1; const was = a.state; this.bail(a, from); a.hide = rnd(2.5, 4); this.bumped++; if (was === 'fix' || was === 'go') this.hooks.say('A small satellite interrupted a repair'); }
  free(a, rest) { this.release(a); a.state = 'work'; a.rest = rest; a.part = null; a.orbit ??= rnd(0, 6); a.lane ??= rnd(0, 1); }
  // A Spicy Starlink just stuck. If someone could get there in time, they go for it.
  defuse(s, at, n) {
    let best = null, bd = 52; for (const a of this.list) { if (a.state === 'out' || (a.state === 'flee' && a.t < 1.5)) continue; const r = a.p.clone().sub(at), d = r.length() + (r.dot(n) < 2 ? 9 : 0); if (d < bd && d > 4) { bd = d; best = a; } }
    if (best) { this.told = 1; this.release(best); best.state = 'defuse'; best.part = best.tie = null; best.t = 0; best.s = s; best.grip = 0; } return best;
  }
  // Send whoever is free to the nearest damage that nobody is shooting at. Leaking modules come first.
  assign() {
    const th = this.thing, at = V(); if (this.hooks.over()) return;
    for (const a of this.list) {
      if (a.state !== 'work' || a.rest > 0) continue; const main = th.main(a.obj); let best = null, bs = 150;
      for (const s of this.nt?.list || []) if (s.state === 'tug' && !s.by && s.part.body === main && !this.alarms.some(o => o.at.distanceTo(s.p) < 12)) { const d = a.p.distanceTo(s.p); if (d < bs) { bs = d; best = s; } }
      if (best) { best.by = a; a.pest = best; a.state = 'pry'; a.t = a.grip = 0; a.part = a.tie = null; continue; }
      for (const w of th.wounds) {
        const p = w.p; if (w.by || !p.alive || p.body !== main || th.t - w.t < CALM || main.w.length() > .4) continue; th.on(p, w.l, at); if (this.alarms.some(o => o.at.distanceTo(at) < 12)) continue;
        const s = a.p.distanceTo(at) - (th.leaks.some(l => l.p === p) ? 30 : 0); if (s < bs) { bs = s; best = w; }
      }
      if (best) { best.by = a; a.w = best; a.state = 'go'; a.t = 0; a.part = null; }
    }
  }
  // Those without a jetpack work on a line. Near the damage they clip on beside it, on the same part, unless their own line already reaches.
  clip(a, w) {
    if (a.tie && a.tie.part.alive && a.tie.part.body === w.p.body && this.thing.on(a.tie.part, a.tie.hook).distanceTo(a.p) < 24) return; a.tie = null;
    if (this.thing.on(w.p, w.l).distanceTo(a.p) > 13) return; const p = w.p, hook = w.l.clone(), x = p.ax, far = hook[x] > p.c[x] ? -1 : 1; hook[x] = Math.max(p.c[x] - p.h[x] * .95, Math.min(p.c[x] + p.h[x] * .95, hook[x] + far * 5)); a.tie = { part: p, hook, n: w.n.clone() };
  }
  line(a) {
    const b = a.tie.part.body, p0 = a.p.clone(), p1 = this.thing.on(a.tie.part, a.tie.hook), sag = V(Math.sin(a.t * .3), Math.cos(a.t * .23), Math.sin(a.t * .19 + 2)).multiplyScalar(1.1).addScaledVector(a.tie.n.clone().applyQuaternion(b.q), 1.4); let prev = p0;
    for (let i = 1; i <= SEG; i++) { const t = i / SEG, x = p0.clone().lerp(p1, t).addScaledVector(sag, Math.sin(Math.PI * t) * (1 + .25 * Math.sin(t * 9 + a.t))); this.rope.setColorAt(this.ropes, a.hose ? HOSE : LINE); this.segment(this.ropes++, prev, x); prev = x; } this.rope.instanceColor.needsUpdate = true;
  }
  // Work is always reached from outside: anyone starting round the back first heads for a point well out in front of it.
  front(a, at, n, stand, out) { const r = a.p.clone().sub(at), h = r.dot(n), side = r.addScaledVector(n, -h).length(); return side > 2.5 && h < Math.min(out, side * .55) ? stand.clone().addScaledVector(n, Math.min(out, side * .6 + 3)) : stand; }
  // Jet toward a point moving at `tv`, easing off on arrival and sliding around anything solid in the way.
  fly(a, to, tv, top, acc, dt) {
    const d = to.clone().sub(a.p), l = d.length() || 1, u = d.multiplyScalar(1 / l), want = u.clone().multiplyScalar(Math.min(top, Math.sqrt(acc * l), l * 3));
    if (l > 3 && !a.clear) { const h = this.thing.ray(a.p, a.p.clone().addScaledVector(u, Math.min(l - 1.6, 11)), .8); if (h) { const out = h.body.pos.clone().sub(h.at).negate().normalize().add(h.n); want.addScaledVector(h.n, -want.dot(h.n)).addScaledVector(out.normalize(), top * .8).clampLength(0, top); } }
    const dv = want.add(tv).sub(a.v), k = dv.length(); a.v.add(dv.clampLength(0, acc * dt)); a.p.addScaledVector(a.v, dt); if (k > 1 && !a.tie && Math.random() < dt * 14) this.puff(a); return l;
  }
  step(dt, ship, focusV) {
    const th = this.thing, f = V(), up = V(), r = V(), m = new THREE.Matrix4(), q = new THREE.Quaternion(); this.ropes = 0;
    this.alarms = this.alarms.filter(o => (o.t += dt) < CALM); if ((this.plan -= dt) <= 0) { this.plan = .4; this.assign(); }
    for (const a of [...this.list]) {
      a.t += dt; a.rest -= dt; const main = th.main(a.obj); let reachOut = 0, wave = 0;
      if (a.state === 'work' && a.part) {
        if (!a.part.alive || (a.part.body !== a.home && a.part.body !== main)) { this.bail(a, th.mid(a.part)); continue; }
        const b = a.part.body; if (b.w.length() > .35) { this.bail(a, b.pos); continue; }
        const l = a.at.clone(); l.x += Math.sin(a.t * .5) * .25; l.y += Math.sin(a.t * .37 + 1) * .22; l.addScaledVector(a.n, Math.sin(a.t * .6) * .15); th.on(a.part, l, a.p); th.velAt(b, a.p, a.v);
        f.copy(a.n).negate(); if (a.top) up.copy(a.top); else up.set(0, a.head || 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1); f.applyQuaternion(b.q); up.applyQuaternion(b.q); reachOut = 1;
        const d = a.p.distanceTo(ship.pos); if (d < 42) wave = 1;
        a.tie = { part: a.part, hook: a.hook, n: a.n }; this.line(a);
      } else if (a.state === 'work' && a.base && a.base.part.alive && a.base.part.body === main && main.w.length() < .3) {  // back along the line to their own job
        const o = a.base, n = th.face(o.part, o.n, o.at), at = th.on(o.part, o.at), tv = th.velAt(main, at).clone(); if (a.tie && (!a.tie.part.alive || a.tie.part.body !== main || th.on(a.tie.part, a.tie.hook).distanceTo(a.p) > 26)) a.tie = null; if (!a.tie && a.p.distanceTo(at) < 16) a.tie = { part: o.part, hook: o.hook, n: o.n };
        this.fly(a, a.clear ? at : this.front(a, at, n, at, 12), tv, a.clear ? 2.2 : 8, a.clear ? 2.5 : 7, dt); if (a.tie) this.line(a); f.copy(at).sub(a.p); if (f.length() > 2) f.normalize(); else f.copy(n).negate(); up.set(0, 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1); if (a.p.distanceTo(at) < .8) { a.clear = false; Object.assign(a, o); a.home = main; }
      } else if (a.state === 'work') {  // jetpack patrol
        const R = 21 + a.lane * 10, w = .085 - a.lane * .025, s = a.orbit + a.t * w, tgt = V(Math.cos(s) * R * 1.35, 4 + Math.sin(s * 1.7 + a.lane * 2) * 11 + a.lane * 6, 25 + Math.sin(s) * 13).add(main.pos), want = tgt.sub(a.p); if (a.fresh) { a.p.add(want); a.v.copy(main.v); } else this.fly(a, tgt.copy(want).add(a.p), main.v, 7, 6, dt);
        f.copy(main.pos).sub(a.p).normalize().multiplyScalar(.7).add(r.copy(a.v).sub(main.v).multiplyScalar(.14)).normalize(); up.set(.12 * Math.sin(a.t * .4), 1, 0); if (Math.random() < dt * 3.5) this.puff(a); if (a.p.distanceTo(ship.pos) < 48) wave = 1;
      } else if (a.state === 'go' || a.state === 'fix') {  // off to a hole, then welding a patch over it
        const w = a.w; if (!w.p.alive || w.p.body !== main || this.hooks.over() || (a.state === 'go' && a.t > 25)) { if (w.p.halves) w.by = null; this.free(a, 2); continue; }
        const at = th.on(w.p, w.l), n = th.face(w.p, w.n, w.l), tv = th.velAt(w.p.body, at).clone(), stand = at.clone().addScaledVector(n, 1.15); f.copy(n).negate(); up.set(0, 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1); if (!a.jet) { this.clip(a, w); if (a.tie) this.line(a); }
        if (a.state === 'go') { this.fly(a, this.front(a, at, n, stand, 14), tv, 13, 11, dt); const l = a.p.distanceTo(stand); if (l > 6) f.copy(stand).sub(a.p).normalize(); if (l < .9) { a.state = 'fix'; a.t = 0; a.patch = { p: w.p, l: w.l.clone(), n: w.n.clone(), a: rnd(0, 6), k: 0 }; this.patches.push(a.patch); if (this.patches.length > PN) this.patches.shift(); } }
        else {
          reachOut = 1; a.p.addScaledVector(tv, dt).lerp(stand, damp(4, dt)); a.v.copy(tv); a.patch.k = Math.min(.99, a.t / FIX); const s = a.t * 5; tm.set(Math.cos(s) * .75, Math.sin(s) * .75, 0).applyQuaternion(tq.setFromUnitVectors(Z, n)); if (Math.random() < dt * 40) this.hooks.weld(at.clone().add(tm).addScaledVector(n, .15), tv);
          if (a.t > FIX) { a.patch.k = 1; th.mend(w.p, w.l); this.fixes++; this.hooks.fixed(w.p); a.w = null; a.patch = null; this.free(a, 2.5); }
        }
      } else if (a.state === 'pry') {  // levering a small satellite off the hull
        const s = a.pest; if (s.state !== 'tug' || s.by !== a || a.t > 25) { this.free(a, 1); continue; }
        const n = th.face(s.part, s.n, s.l), stand = s.p.clone().addScaledVector(n, 1.5); this.fly(a, this.front(a, s.p, n, stand, 14), s.v, 15, 16, dt); f.copy(s.p).sub(a.p).normalize(); up.set(0, 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1);
        if (a.p.distanceTo(stand) < 1.6) { reachOut = 1; a.grip += dt; if (Math.random() < dt * 14) this.hooks.weld(s.p.clone().addScaledVector(n, -.4), s.v); if (a.grip > 1.8) { this.nt.pried(s, n); this.free(a, 1.5); } }
      } else if (a.state === 'defuse') {  // brave, or foolish
        const s = a.s; if (!s.stuck || s.fuse > 90) { this.free(a, 2); continue; }
        const n = th.face(s.stuck.p, s.stuck.n, s.stuck.l), stand = s.p.clone().addScaledVector(n, 1); this.fly(a, this.front(a, s.p, n, stand, 14), s.v, 20, 30, dt); const l = a.p.distanceTo(stand); f.copy(s.p).sub(a.p).normalize(); up.set(0, 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1);
        if (l < 2) { reachOut = 1; const was = a.grip; a.grip += dt; if ((was * 6 | 0) !== (a.grip * 6 | 0)) this.hooks.prying(s); if (a.grip > 1) { const from = s.p.clone(); s.p.addScaledVector(n, 1); this.hooks.throwBack(s); this.bail(a, from); a.v.addScaledVector(n, 4); continue; } }
      } else if (a.state === 'out') {  // hit: the suit tumbles away, trailing a little air
        a.p.addScaledVector(a.v, dt); a.q.premultiply(q.setFromAxisAngle(a.spin, a.rate * dt)); if (a.t < 5 && Math.random() < dt * 16) this.puff(a);
        if (a.t > 14 || a.p.distanceTo(main.pos) > 420) this.drop(a); a.g.position.copy(a.p); a.g.quaternion.copy(a.q); for (const [i, l] of [...a.arms, ...a.legs].entries()) l.rotation.set(-.35 + .2 * Math.sin(a.t * .9 + i * 2), 0, (i % 2 ? -1 : 1) * (i < 2 ? .9 : .3)); continue;
      } else {
        const gone = a.p.distanceTo(main.pos); const leave = this.hooks.over(), burn = a.t < (leave ? 3.4 : 1.1);
        if (burn) { a.v.addScaledVector(a.dir, 11 * dt); if (Math.random() < dt * 26) this.puff(a, 1); } else if (!leave && a.t > 2) { a.v.sub(main.v).multiplyScalar(Math.exp(-1.3 * dt)).add(main.v); if (a.t < 4 && Math.random() < dt * 10) this.puff(a); }
        a.p.addScaledVector(a.v, dt); if (!leave && a.t > a.hide) { this.free(a, 0); continue; } f.copy(ship.pos).sub(a.p).normalize(); up.set(.25 * Math.sin(a.t * .5), 1, 0); wave = a.t > 1.5 ? 1 : 0;
        if (gone > 300) { this.away++; this.drop(a); continue; }
      }
      m.makeBasis(r.crossVectors(up, f).normalize(), up.crossVectors(f, r).normalize(), f); q.setFromRotationMatrix(m); a.q.slerp(q, a.fresh ? 1 : damp(a.state === 'defuse' ? 6 : 2.2, dt)); a.g.position.copy(a.p); a.g.quaternion.copy(a.q);
      const s = Math.sin(a.t * 2.1), jetArm = a.jet && !wave; a.arms[0].rotation.set(jetArm ? -1.35 : reachOut ? -1.5 + .25 * s : -.5, 0, jetArm ? -.1 : reachOut ? .25 : -.5); a.arms[1].rotation.set(wave ? -.3 : jetArm ? -1.35 : -1.3 - .3 * Math.sin(a.t * 3.4), 0, wave ? 2.5 + .45 * Math.sin(a.t * 7) : jetArm ? .1 : -.2); a.legs[0].rotation.x = -.35 + .12 * s; a.legs[1].rotation.x = -.25 - .12 * s; a.legs[0].rotation.z = -.08; a.legs[1].rotation.z = .08;
    }
    this.rope.count = Math.min(this.ropes, SEG * 10); this.rope.instanceMatrix.needsUpdate = true; this.drawPatches();
  }
  drawPatches() {
    for (const o of this.patches) while (o.p.halves) o.p = o.p.halves[+(o.l[o.p.ax] > o.p.weak[o.p.ax])];
    this.patches = this.patches.filter(o => o.p.alive); this.quilt.count = this.patches.length; const th = this.thing;
    this.patches.forEach((o, i) => { const n = th.face(o.p, o.n, o.l), at = th.on(o.p, o.l).addScaledVector(n, .1), s = 1.05 * (.25 + .75 * o.k); tq.setFromUnitVectors(Z, n).multiply(new THREE.Quaternion().setFromAxisAngle(Z, o.a)); this.quilt.setMatrixAt(i, new THREE.Matrix4().compose(at, tq, tm.set(s, s, s))); }); this.quilt.instanceMatrix.needsUpdate = true;
  }
  drop(a) { this.scene.remove(a.g); const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); }
  // Something solid moving from one point to another: anyone in its way is hit.
  hit(from, to, v, reach) {
    const d = to.clone().sub(from), l = d.lengthSq() || 1; for (const a of this.list) { if (a.state === 'out') continue; const t = Math.max(0, Math.min(1, a.p.clone().sub(from).dot(d) / l)); if (from.clone().addScaledVector(d, t).distanceTo(a.p) < reach) this.knock(a, v); }
  }
  knock(a, v) { this.release(a); a.state = 'out'; a.t = 0; a.v.lerp(v, .3).clampLength(0, 45); a.spin = V().randomDirection(); a.rate = rnd(2, 5); this.down++; this.hooks.out(a); }
  blast(at, r, v) { for (const a of this.list) if (a.state !== 'out' && a.p.distanceTo(at) < r) this.knock(a, a.p.clone().sub(at).normalize().multiplyScalar(120).add(v)); }
  puff(a, hard) { const b = V(rnd(-.6, .6), rnd(-.4, .8), -.7).multiplyScalar(SIZE).applyQuaternion(a.q).add(a.p), d = V(rnd(-.5, .5), rnd(-.5, .5), -1).applyQuaternion(a.q); if (hard) d.copy(a.dir).negate(); this.hooks.puff(b, d, a.v); }
  segment(i, a, b) { if (i >= SEG * 10) return; const z = a.distanceTo(b); this.rope.setMatrixAt(i, new THREE.Matrix4().compose(a.clone().lerp(b, .5), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()), V(1, 1, z * 1.04))); }
}

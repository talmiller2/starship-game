// Spacewalkers: some working on tethers, some flying jetpack units. When the shooting starts they let go and jet away. A direct hit takes them out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), damp = (k, dt) => 1 - Math.exp(-k * dt);
const SIZE = 1, // life size, about two metres tall in the suit
  SEG = 14, JOBS = {  // [part, outward direction, along the part]
  iss: [['P1 truss', [0, 0, 1], 1.4], ['Kibo locker', [0, 1, 0], 0], ['Starship oxygen tank', [.45, 0, .9], 2], ['Inflatable habitat', [0, .2, 1], -1.4]], hubble: [['Middle tube', [.5, .86, 0], 0]], webb: []
};
const FLYERS = { iss: 2, hubble: 1, webb: 1 };

function suit(M) {
  const cap = (r, l, x, y, z, rx = 0, rz = 0) => new THREE.CapsuleGeometry(r, l, 5, 12).rotateX(rx).rotateZ(rz).translate(x, y, z), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), sph = (r, x, y, z) => new THREE.SphereGeometry(r, 20, 14).translate(x, y, z), rng = (r, t, x, y, z, rx = Math.PI / 2) => new THREE.TorusGeometry(r, t, 8, 20).rotateX(rx).translate(x, y, z);
  const mer = l => mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g));
  const S = { cloth: new THREE.MeshStandardMaterial({ color: 0xd3d1cb, roughness: .82, metalness: 0 }), grey: new THREE.MeshStandardMaterial({ color: 0x8c9299, roughness: .4, metalness: .7 }), visor: new THREE.MeshStandardMaterial({ color: 0xf0b445, roughness: .08, metalness: 1 }), red: new THREE.MeshStandardMaterial({ color: 0xc02a2a, roughness: .7 }), dark: M.dark };
  const make = jet => {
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

export class Crew {
  constructor(scene, M, hooks) {
    this.scene = scene; this.hooks = hooks; this.make = suit(M); this.list = []; this.away = this.down = 0;
    this.rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(.035, .035, 1, 5).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2efe2, roughness: .7, emissive: 0x554f40, emissiveIntensity: .35 }), SEG * 6); this.rope.count = 0; this.rope.frustumCulled = false; scene.add(this.rope);
  }
  clear() { for (const a of this.list) this.scene.remove(a.g); this.list = []; this.rope.count = 0; this.away = this.down = 0; }
  start(kinds, thing) {
    this.clear(); this.thing = thing; this.told = 0; const add = (o, jet) => { const a = { ...this.make(jet), jet, p: V(), v: V(), q: new THREE.Quaternion(), t: rnd(0, 9), state: 'work', cool: 0, ...o }; this.scene.add(a.g); this.list.push(a); return a; };
    for (const kind of kinds) {
    for (const [name, dir, along] of JOBS[kind] || []) {
      const part = thing.parts.find(p => p.obj === kind && p.name === name); if (!part) continue; const n = V(...dir).normalize(), c = part.c.clone(), ax = part.cyl?.ax || (part.h.x > part.h.y ? 'x' : 'y'); c[ax] += along;
      const reach = part.cyl && ax !== 'x' && ax !== 'y' ? part.cyl.r : part.cyl && !n[ax] ? part.cyl.r : Math.abs(n.x) * part.h.x + Math.abs(n.y) * part.h.y + Math.abs(n.z) * part.h.z;
      const at = c.clone().addScaledVector(n, reach + 1), hook = c.clone().addScaledVector(n, reach); hook[ax] += 4; add({ obj: kind, part, n, at, hook, home: part.body });
    }
    for (let i = 0; i < (FLYERS[kind] || 0); i++) add({ obj: kind, orbit: rnd(0, 6), lane: i }, true);
    }
    this.total = this.list.length;
    this.step(.001, { pos: V(9e3) }, V());
  }
  // Something dangerous happened near here. Anyone close lets go and jets clear.
  scare(at, r) { for (const a of this.list) if (a.state === 'work' && a.p.distanceTo(at) < r) this.bail(a, at); }
  bail(a, from) {
    a.state = 'flee'; a.t = 0; const main = this.thing.main(a.obj), out = a.p.clone().sub(from).normalize().addScaledVector(a.p.clone().sub(main.pos).normalize(), 1.3).add(V(0, .2, 0)).normalize(); a.dir = out; a.v.copy(main.v).addScaledVector(out, 9);
    if (this.told < 1) { this.told = 1; this.hooks.say('The astronauts are getting out of here'); }
  }
  step(dt, ship, focusV) {
    const th = this.thing, f = V(), up = V(), r = V(), m = new THREE.Matrix4(), q = new THREE.Quaternion(); let ropes = 0;
    for (const a of [...this.list]) {
      a.t += dt; const main = th.main(a.obj); let reachOut = 0, wave = 0;
      if (a.state === 'work' && a.part) {
        if (!a.part.alive || (a.part.body !== a.home && a.part.body !== main)) { this.bail(a, th.mid(a.part)); continue; }
        const b = a.part.body; if (b.w.length() > .35) { this.bail(a, b.pos); continue; }
        const l = a.at.clone(); l.x += Math.sin(a.t * .5) * .25; l.y += Math.sin(a.t * .37 + 1) * .22; l.addScaledVector(a.n, Math.sin(a.t * .6) * .15); th.on(a.part, l, a.p); th.velAt(b, a.p, a.v);
        f.copy(a.n).negate(); up.set(0, 1, 0); if (Math.abs(f.y) > .8) up.set(0, 0, 1); f.applyQuaternion(b.q); up.applyQuaternion(b.q); reachOut = 1;
        const d = a.p.distanceTo(ship.pos); if (d < 42) wave = 1;
        const p0 = a.p.clone(), p1 = th.on(a.part, a.hook), sag = V(Math.sin(a.t * .3), Math.cos(a.t * .23), Math.sin(a.t * .19 + 2)).multiplyScalar(1.1).addScaledVector(a.n.clone().applyQuaternion(b.q), 1.4); let prev = p0;
        for (let i = 1; i <= SEG; i++) { const t = i / SEG, x = p0.clone().lerp(p1, t).addScaledVector(sag, Math.sin(Math.PI * t) * (1 + .25 * Math.sin(t * 9 + a.t))); this.segment(ropes++, prev, x); prev = x; }
      } else if (a.state === 'work') {  // jetpack patrol
        const R = 21 + a.lane * 10, w = .085 - a.lane * .025, s = a.orbit + a.t * w, tgt = V(Math.cos(s) * R * 1.35, 4 + Math.sin(s * 1.7 + a.lane * 2) * 11 + a.lane * 6, 25 + Math.sin(s) * 13).add(main.pos), want = tgt.sub(a.p); if (a.t < .1 || want.length() > 300) { a.p.add(want); a.v.copy(main.v); } else { a.v.sub(main.v).lerp(want.multiplyScalar(.5).clampLength(0, 7), damp(.9, dt)).add(main.v); a.p.addScaledVector(a.v, dt); }
        f.copy(main.pos).sub(a.p).normalize().multiplyScalar(.7).add(r.copy(a.v).sub(main.v).multiplyScalar(.14)).normalize(); up.set(.12 * Math.sin(a.t * .4), 1, 0); if (Math.random() < dt * 3.5) this.puff(a); if (a.p.distanceTo(ship.pos) < 48) wave = 1;
      } else if (a.state === 'out') {  // hit: the suit tumbles away, trailing a little air
        a.p.addScaledVector(a.v, dt); a.q.premultiply(q.setFromAxisAngle(a.spin, a.rate * dt)); if (a.t < 5 && Math.random() < dt * 16) this.puff(a);
        if (a.t > 14 || a.p.distanceTo(main.pos) > 420) this.drop(a); a.g.position.copy(a.p); a.g.quaternion.copy(a.q); for (const [i, l] of [...a.arms, ...a.legs].entries()) l.rotation.set(-.35 + .2 * Math.sin(a.t * .9 + i * 2), 0, (i % 2 ? -1 : 1) * (i < 2 ? .9 : .3)); continue;
      } else {
        const gone = a.p.distanceTo(main.pos); if (a.t < 3.4) { a.v.addScaledVector(a.dir, 11 * dt); if (Math.random() < dt * 26) this.puff(a, 1); }
        a.p.addScaledVector(a.v, dt); f.copy(ship.pos).sub(a.p).normalize(); up.set(.25 * Math.sin(a.t * .5), 1, 0); wave = a.t > 1.5 ? 1 : 0;
        if (gone > 300) { this.away++; this.drop(a); continue; }
      }
      m.makeBasis(r.crossVectors(up, f).normalize(), up.crossVectors(f, r).normalize(), f); q.setFromRotationMatrix(m); a.q.slerp(q, a.t < .1 ? 1 : damp(2.2, dt)); a.g.position.copy(a.p); a.g.quaternion.copy(a.q);
      const s = Math.sin(a.t * 2.1), jetArm = a.jet && !wave; a.arms[0].rotation.set(jetArm ? -1.35 : reachOut ? -1.5 + .25 * s : -.5, 0, jetArm ? -.1 : reachOut ? .25 : -.5); a.arms[1].rotation.set(wave ? -.3 : jetArm ? -1.35 : -1.3 - .3 * Math.sin(a.t * 3.4), 0, wave ? 2.5 + .45 * Math.sin(a.t * 7) : jetArm ? .1 : -.2); a.legs[0].rotation.x = -.35 + .12 * s; a.legs[1].rotation.x = -.25 - .12 * s; a.legs[0].rotation.z = -.08; a.legs[1].rotation.z = .08;
    }
    this.rope.count = ropes; this.rope.instanceMatrix.needsUpdate = true;
  }
  drop(a) { this.scene.remove(a.g); const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); }
  // Something solid moving from one point to another: anyone in its way is hit.
  hit(from, to, v, reach) {
    const d = to.clone().sub(from), l = d.lengthSq() || 1; for (const a of this.list) { if (a.state === 'out') continue; const t = Math.max(0, Math.min(1, a.p.clone().sub(from).dot(d) / l)); if (from.clone().addScaledVector(d, t).distanceTo(a.p) < reach) this.knock(a, v); }
  }
  knock(a, v) { a.state = 'out'; a.t = 0; a.v.lerp(v, .3).clampLength(0, 45); a.spin = V().randomDirection(); a.rate = rnd(2, 5); this.down++; this.hooks.out(a); }
  blast(at, r, v) { for (const a of this.list) if (a.state !== 'out' && a.p.distanceTo(at) < r) this.knock(a, a.p.clone().sub(at).normalize().multiplyScalar(120).add(v)); }
  puff(a, hard) { const b = V(rnd(-.6, .6), rnd(-.4, .8), -.7).multiplyScalar(SIZE).applyQuaternion(a.q).add(a.p), d = V(rnd(-.5, .5), rnd(-.5, .5), -1).applyQuaternion(a.q); if (hard) d.copy(a.dir).negate(); this.hooks.puff(b, d, a.v); }
  segment(i, a, b) { const z = a.distanceTo(b); this.rope.setMatrixAt(i, new THREE.Matrix4().compose(a.clone().lerp(b, .5), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()), V(1, 1, z * 1.04))); }
}

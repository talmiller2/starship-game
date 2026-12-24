// Spacecraft that come to visit. The shuttle opens its bay and lifts Hubble out with its arm; the crew Starship sends people outside.
// If the station is there, both fly up to it and dock instead.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), damp = (k, dt) => 1 - Math.exp(-k * dt), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, rnd = (a, b) => a + Math.random() * (b - a);
const Y = V(0, 1, 0), DOOR = 2.75, L1 = 6.38, L2 = 7.06, HAND = 1.9, LATCH = 560;
// The rotation that takes direction a to A, and b as close as it can to B.
export function align(a, b, A, B) { const f = (p, q) => { const x = p.clone().normalize(), z = V().crossVectors(x, q).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); }; return f(A, B).multiply(f(a, b).invert()); }
const vec = q => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const s = Math.sqrt(Math.max(0, 1 - q.w * q.w)), a = 2 * Math.acos(clamp(q.w, -1, 1)); return s < 1e-5 ? V(2 * q.x, 2 * q.y, 2 * q.z) : V(q.x, q.y, q.z).multiplyScalar(a / s); };

// How each one flies in, relative to where it ends up. `nose` and `face` are its nose and the side worth looking at, as built.
const WAYS = {
  shuttle: { nose: V(0, 1, 0), face: V(0, 0, -1), port: 'Docking tunnel', host: 'Harmony node', dock: [V(-250, -60, 190), V(0, 0, 46)], free: [V(-120, -30, -330), V(20, 10, -60)], look: [V(-.86, .42, -.1), V(.3, .42, .86)], wait: 1.5, T: 24, name: 'The shuttle' },
  starship: { nose: V(0, -1, 0), face: V(Math.sin(3.6 + Math.PI), 0, Math.cos(3.6 + Math.PI)), port: 'Docking port', host: 'Zarya module', dock: [V(210, 330, -90), V(0, 96, 0)], free: [V(190, -90, -340), V(-10, -30, -70)], look: [V(-.42, .9, .05), V(.36, .12, .92)], wait: 4, T: 26, name: 'The Starship' }
};
const drive = (j, p, w) => { j.flex.th.copy(w).multiplyScalar(j.b === p ? 1 : -1); j.flex.tp.copy(j.flex.th); j.flex.tv.set(0, 0, 0); };

export class Visitors {
  constructor(scene, plume, fx) { this.fx = fx; this.plume = plume; plume.group.visible = false; scene.add(plume.group); this.list = []; }
  clear() { this.list = []; this.plume.group.visible = false; }
  start(thing, kinds, crew) {
    this.clear(); this.thing = thing; this.crew = crew;
    for (const k of ['shuttle', 'starship']) {
      if (!kinds.includes(k)) continue; const W = WAYS[k], b = thing.main(k), P = thing.parts.filter(p => p.obj === k && !p.cargo), s = { k, W, b, P, dock: kinds.includes('iss'), t: 0, phase: 'wait', whole: b.m, com: b.pos.clone(), park: b.pos.clone(), was: null };
      s.port = P.find(p => p.name === W.port); s.host = s.dock && thing.parts.find(p => p.name === W.host); s.gate = s.port && s.host ? s.port.c.clone().lerp(s.host.c, .4) : null; s.q = s.dock ? new THREE.Quaternion() : align(W.nose, W.face, ...W.look); s.wait = W.wait + (k === 'starship' && s.dock && kinds.includes('shuttle') ? 8 : 0); s.path = s.dock ? W.dock : W.free;
      if (k === 'shuttle') this.rig(s, thing); if (k === 'starship') { s.tail = P.find(p => p.name === 'Starship engines'); s.cabin = P.find(p => p.name === 'Starship cabin'); s.out = 0; }
      this.list.push(s); const o = this.want(s, 0); b.pos.copy(o.pos); b.q.copy(o.q); b.braced = true; thing.setL(b); if (s.load) this.carry(s, 0);
    }
  }
  // Where it is supposed to be right now if it was flown in and is still being looked at.
  inbound(k) { const s = this.list.find(s => s.k === k); return s && !s.dock && (s.phase === 'wait' || s.phase === 'in') ? s.park : null; }
  coming(k) { const s = this.list.find(s => s.k === k); return !!s && (s.phase === 'wait' || s.phase === 'in'); }
  // The end of the way in: the station's docking port, wherever that is by now, or a quiet place in space.
  goal(s) { if (!s.dock) return { pos: s.park.clone(), q: s.q.clone() }; const h = s.host, q = h.body.q.clone().multiply(h.Q); return { pos: this.thing.on(h, s.com), q }; }
  want(s, u) {
    const g = this.goal(s), [A, B] = s.path, k = .55, e = u < k ? u * u / k : 1 - (1 - u) ** 2 / (1 - k), at = V().addScaledVector(A, (1 - e) ** 2).addScaledVector(B, 2 * e * (1 - e)), go = V().subVectors(B, A).multiplyScalar(2 * (1 - e)).addScaledVector(B, -2 * e);
    const fly = align(s.W.nose, s.W.face, go.lengthSq() > .01 ? go.normalize() : V(0, 0, -1), Math.abs(go.y) > .9 ? V(0, 0, 1) : Y), turn = s.dock ? ease((u - .3) / .42) : ease((u - .55) / .45); return { pos: g.pos.add(at), q: fly.slerp(g.q, turn) };
  }
  step(dt, ship, S) {
    const th = this.thing; this.plume.group.visible = false;
    for (const s of this.list) {
      s.t += dt; const b = th.main(s.k); if (b.obj !== s.k) continue; if (!s.lost && (b.m < s.whole * .72 || b !== s.b && !b.parts.includes(s.P.reduce((a, p) => p.alive && p.mass > a.mass ? p : a, { mass: 0 })))) { s.lost = true; b.braced = false; if (s.phase === 'docked') this.undock(s); s.phase = 'adrift'; }
      s.b = b; if (s.phase === 'wait' && s.t > s.wait) { s.phase = 'in'; s.t0 = s.t; this.fx.say(s.W.name + (s.dock ? ' is coming in to dock' : ' is on its way in')); }
      if (s.dock && s.phase !== 'docked' && s.phase !== 'adrift' && (!s.host.alive || !s.port.alive || s.port.body !== b)) { s.phase = 'adrift'; b.braced = false; this.fx.say(s.W.name + ' has nowhere left to dock'); }
      if (s.phase === 'wait' || s.phase === 'in') this.fly(s, b, dt); else if (s.phase === 'docked') this.latch(s, dt); else if (s.phase === 'free') { b.v.multiplyScalar(Math.exp(-.25 * dt)); b.w.multiplyScalar(Math.exp(-.35 * dt)); th.setL(b); }
      if (s.k === 'shuttle') this.deploy(s, dt); if (s.k === 'starship' && s.ready && !s.lost) this.outside(s, dt);
    }
  }
  fly(s, b, dt) {
    const T = s.W.T, u = s.phase === 'wait' ? 0 : clamp((s.t - s.t0) / T, 0, 1), o = this.want(s, u), n = this.want(s, Math.min(1, u + dt / T)), v = V().subVectors(n.pos, o.pos).multiplyScalar(u < 1 && s.phase === 'in' ? 1 / dt : 0), e = V().subVectors(o.pos, b.pos), th = this.thing;
    if (s.dock) v.add(th.velAt(s.host.body, o.pos)); b.v.lerp(v.addScaledVector(e, 2.5), damp(6, dt)); const r = vec(o.q.clone().multiply(b.q.clone().invert())); b.w.lerp(r.clone().multiplyScalar(2.5).clampLength(0, .9), damp(5, dt)); th.setL(b);
    const nose = V().copy(s.W.nose).applyQuaternion(b.q); if (s.tail && s.phase === 'in' && u < .4) { const G = this.plume.group, k = clamp((.4 - u) * 12, 0, 1) * clamp(u * 30, 0, 1); G.visible = k > .02; th.on(s.tail, s.foot ??= this.fx.tail().add(s.tail.shift), G.position); G.quaternion.setFromUnitVectors(V(0, 0, 1), nose.clone().negate()); this.plume.set(k, s.t); }
    if (s.phase === 'in' && u > .42 && Math.random() < dt * (u < 1 ? 20 : 8)) { const d = V().randomDirection().cross(nose).normalize(), fore = Math.random() < .7 ? 1 : -1; this.fx.puff(V().copy(nose).multiplyScalar(15 * fore).add(b.pos).addScaledVector(d, 2.8), d.multiplyScalar(.6).addScaledVector(v.normalize(), .8).normalize(), b.v); }
    if (u < 1) return; const off = e.length(), a = r.length();
    if (s.dock && off < .3 && a < .02) { s.phase = 'docked'; s.hp = LATCH; s.ready = s.t; this.fx.clank(); this.fx.dock(th.on(s.port, s.gate), b.v); this.fx.say(s.W.name + ' has docked'); } else if (!s.dock && off < .6 && a < .05) { s.phase = 'free'; s.ready = s.t; }
  }

  /* ---------- Docking ---------- */
  // Two craft held together at a port move as one rigid thing, sharing their momentum. A big enough jolt breaks the latches.
  latch(s, dt) {
    const th = this.thing, a = s.host.body, b = s.b; if (!s.host.alive || !s.port.alive || s.port.body !== b || !a) { this.undock(s); s.phase = 'free'; return; }
    const at = th.on(s.host, s.gate), jolt = th.velAt(b, at).sub(th.velAt(a, at)).length() * a.m * b.m / (a.m + b.m); if (jolt > 12) s.hp -= jolt * .15; if (s.hp <= 0) { this.undock(s, true); s.phase = 'free'; return; }
    const m = a.m + b.m, c = V().addScaledVector(a.pos, a.m / m).addScaledVector(b.pos, b.m / m), v = V().addScaledVector(a.v, a.m / m).addScaledVector(b.v, b.m / m), L = V(), I = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (const o of [a, b]) { const r = V().subVectors(o.pos, c), R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(o.q)), J = R.clone().multiply(o.I).multiply(R.clone().transpose()).elements, k = r.lengthSq(), p = [r.x, r.y, r.z]; L.add(o.L).addScaledVector(V().crossVectors(r, o.v), o.m); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) I.elements[i * 3 + j] += J[i * 3 + j] + o.m * ((i === j ? k : 0) - p[i] * p[j]); }
    const w = L.applyMatrix3(I.invert()); for (const o of [a, b]) { o.v.crossVectors(w, V().subVectors(o.pos, c)).add(v); o.w.copy(w); th.setL(o); }
    const g = this.goal(s), d = V().subVectors(g.pos, b.pos); b.pos.addScaledVector(d, damp(9, dt)); b.q.slerp(g.q, damp(9, dt)); b.g.position.copy(b.pos); b.g.quaternion.copy(b.q); b.braced = true;
  }
  undock(s, torn) { const th = this.thing, b = s.b; b.braced = false; if (torn) { const at = th.on(s.host, s.gate), n = V().subVectors(b.pos, s.host.body.pos).normalize(); this.fx.snap(at, b.v); this.fx.say(s.W.name + ' has been knocked off the station'); th.impulse(b, at, n.clone().multiplyScalar(b.m * .8)); th.impulse(s.host.body, at, n.multiplyScalar(-b.m * .8)); } }

  /* ---------- The shuttle's bay, arm and cargo ---------- */
  rig(s, thing) {
    const f = n => s.P.find(p => p.name === n), up = p => p?.joints.find(j => (j.a === p ? j.b : j.a).name === p.solo); s.bay = f('Shuttle payload bay');
    s.doors = s.P.filter(p => p.door).map(p => { const j = up(p); j.at.copy(p.hinge); return { p, j }; }); s.arm = ['Shuttle arm, upper boom', 'Shuttle arm, lower boom', 'Shuttle arm hand'].map(n => { const p = f(n), j = up(p); j.at.copy(p.hinge); return { p, j }; }); s.reach = null; s.open = s.dock ? 1 : 0; this.swing(s);
    const L = thing.parts.filter(p => p.cargo); if (!L.length) return; s.load = L; s.bus = L[0].body; s.bus.mate = s.b; s.c0 = s.bus.com.clone(); s.grab = L[0].grab; s.grabN = L[0].grabN; s.lid = L.find(p => p.name === 'Aperture door'); s.lidJ = s.lid.joints[0]; s.lidJ.at.copy(s.lid.hinge); s.unroll = L.filter(p => /^(Solar array|Array boom|Antenna)$/.test(p.name)); this.roll(s, .02);
  }
  swing(s) { const g = ease(s.open) * DOOR; for (const { p, j } of s.doors) if (p.alive && j.hp > 0 && p.body === s.b) drive(j, p, V(0, -p.door * g, 0)); s.b.moved = true; }
  // The arrays roll out of their canisters and the dishes swing out; until then they are packed flat against the tube.
  roll(s, k) { for (const p of s.unroll) { const a = p.axis, d = p.c[a] - s.c0[a], off = -Math.sign(d) * (1 - k) * Math.max(0, Math.abs(d) - 1.6); for (const m of p.node.children) { m.scale[a] = k; m.position[a] = off; } } }
  // Two booms and a hand, worked out so that the hand ends up on a point, coming in along a direction. All in the bay's own frame.
  bendArm(s, at, dir) {
    const [u, l, h] = s.arm, rest = V(0, -1, 0), S0 = u.p.hinge, W = at.clone().addScaledVector(dir, -HAND), to = W.sub(S0), d = clamp(to.length(), 1, L1 + L2 - .02), x = to.normalize(), pole = V(-.45, 0, -1), a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)); pole.addScaledVector(x, -pole.dot(x)).normalize();
    const U = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a)), E = x.clone().multiplyScalar(d).addScaledVector(U, -L1).normalize(), qu = new THREE.Quaternion().setFromUnitVectors(rest, U), ql = new THREE.Quaternion().setFromUnitVectors(rest, E), qh = new THREE.Quaternion().setFromUnitVectors(rest, dir);
    const w = [vec(qu.clone()), vec(qu.clone().invert().multiply(ql)), vec(ql.clone().invert().multiply(qh))]; [u, l, h].forEach(({ p, j }, i) => { if (p.alive && j.hp > 0 && p.body === s.b) drive(j, p, w[i]); }); s.b.moved = true;
  }
  armOk(s) { return s.arm.every(({ p, j }) => p.alive && j.hp > 0 && p.body === s.b); }
  // Where Hubble is, seen from the shuttle, `k` of the way from lying in the bay to being held up over the cabin.
  held(k) { const a = ease(Math.min(1, k * 1.7)), b = ease((k - .3) / .7); return { d: V(1.5 * b, 8.4 * b, -(6.6 * a + 3 * b)), q: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -1.05 * b) }; }
  carry(s, dt) {
    const th = this.thing, b = s.b, c = s.bus, o = this.held(s.lift || 0), want = th.toWorld(b, s.c0.clone().add(o.d)), q = b.q.clone().multiply(o.q);
    // Hits on it are felt by the shuttle, which is holding on.
    if (s.last) { const k = V().subVectors(c.v, s.last); if (k.length() > .05) { b.v.addScaledVector(k, c.m / (b.m + c.m)); if (k.length() * c.m > 60) for (const { j } of s.arm) j.hp -= k.length() * c.m * .3; } }
    const from = c.pos.clone(); c.pos.copy(want); c.q.copy(q); c.v.copy(th.velAt(b, want)); if (dt && s.last) c.v.add(from.sub(want).multiplyScalar(0)); c.w.copy(b.w); th.setL(c); c.g.position.copy(c.pos); c.g.quaternion.copy(c.q); s.last = c.v.clone();
  }
  deploy(s, dt) {
    const th = this.thing, b = s.b, bay = s.bay.alive && s.bay.body === b;
    if (s.ready && s.open < 1 && !s.lost && bay) { if (!s.open) { this.fx.say('The shuttle is opening its payload bay'); this.fx.creak(); } s.open = Math.min(1, s.open + dt / 8); this.swing(s); if (s.open >= 1) { this.fx.clank(); s.t1 = s.t; } }
    if (!s.load) return; const whole = s.bus.parts.includes(s.load[0]) && s.load[0].alive; if (s.load[0].alive) s.bus = s.load[0].body; s.bus.mate = s.gone > 6 ? null : b; const a = s.t1 === undefined ? -1 : s.t - s.t1, ok = !s.lost && bay && this.armOk(s);
    if (s.gone === undefined) {
      if (!whole || !bay || (s.lift > 0 && !ok) || s.lost) { s.gone = 0; if (whole && s.lift > 0) this.fx.say('Hubble slipped out of the arm'); }
      else {
        if (ok && a > 5.5) s.lift = Math.min(1, (a - 5.5) / 13); this.carry(s, dt); const o = this.held(s.lift || 0), g = s.grab.clone().sub(s.c0).applyQuaternion(o.q).add(s.c0).add(o.d), n = s.grabN.clone().applyQuaternion(o.q).negate();
        if (ok && a > .3) { const k = ease((a - .3) / 4.4), idle = s.arm[2].p.hinge.clone().add(V(0, -HAND, 0)), mid = Math.sin(k * Math.PI) * 2.6; this.bendArm(s, idle.lerp(g, k).add(V(0, 0, -mid)), V(0, -1, 0).lerp(n, k).normalize()); }
        if (a > 12.5 + 3 * (s.crew || 0)) this.helpers(s);
        if (a > 4.7 && !s.told) { s.told = 1; this.fx.clank(); this.fx.say('The arm has hold of Hubble'); }
        if (a > 17) { const k = clamp((a - 17) / 7, .02, 1); this.roll(s, ease(k) * .98 + .02); if (s.lidJ.hp > 0 && s.lid.alive) { drive(s.lidJ, s.lid, V(-1.9 * ease((a - 18) / 5), 0, 0)); s.bus.moved = true; } }
        if (a > 26) { s.gone = 0; s.clean = true; s.hand0 = g; s.handN = n; this.fx.clank(); this.fx.say('The shuttle has let Hubble go'); const up = V(0, .25, -1).normalize().applyQuaternion(b.q); s.bus.v.copy(b.v).addScaledVector(up, .55); s.bus.w.copy(b.w).add(V(.01, .02, 0)); th.setL(s.bus); }
      }
    } else {
      s.gone += dt; if (s.gone < .1) { this.roll(s, 1); }
      if (s.clean && s.gone < 9 && ok) { const k = ease((s.gone - .6) / 8), idle = s.arm[2].p.hinge.clone().add(V(0, -HAND, 0)), at = s.hand0.clone().addScaledVector(s.handN, -Math.min(2.5, s.gone * 1.6) * (1 - k)); this.bendArm(s, at.lerp(idle, k).add(V(-1 * Math.sin(k * 3.14), 0, -1.5 * Math.sin(k * 3.14))), s.handN.clone().lerp(V(0, -1, 0), k).normalize()); }
    }
  }

  // Two people go out through the airlock to watch over the lift.
  helpers(s) {
    const o = this.fx.posts()[s.crew = (s.crew || 0)]; if (!o) return; s.crew++; for (const v of [o.at, o.hook, o.door]) v.add(s.bay.shift); this.crew.send('shuttle', s.bay, o); if (s.crew === 1) this.fx.say('Two astronauts are coming out of the shuttle');
  }

  /* ---------- People outside ---------- */
  outside(s, dt) {
    const c = s.cabin; if (!c.alive || c.body !== s.b || s.out > 2) return; const at = s.t - s.ready - 2.5 - s.out * 4; if (at < 0) return; if (!s.out) this.fx.say('Astronauts are coming out of the Starship');
    const o = this.fx.spots()[s.out++]; for (const v of [o.at, o.hook, o.door]) v.add(c.shift); this.crew.send('starship', c, o);
  }
}

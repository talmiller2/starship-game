// A structure made of rigid parts held together by joints that can fail.
// Pieces keep their momentum and spin when they come apart, leak air through holes, and hit each other.
import * as THREE from 'three';
import { longAxis, turn, curve, bendMesh, dentMesh, tearMesh, gougeMesh, meshRay } from './bend.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const AX = ['x', 'y', 'z'];

// How things give. A `beam` curves along its whole length; a joint folds at one place. Each springs back up to `give` (radians), stays bent
// beyond that, and fails once it has been bent by `snap` in all. `soft` is its share of the movement, `hz` how fast it swings, `ring` how long.
const BEAM = { truss: { soft: 1, hz: 5.5, ring: .1, give: .016, snap: .62 }, wing: { soft: 5, hz: 2.6, ring: .035, give: .06, snap: 1.1 }, rad: { soft: 4, hz: 3.4, ring: .06, give: .03, snap: .8 }, misc: { soft: 1.6, hz: 6, ring: .1, give: .02, snap: .7 }, fin: { soft: .5, hz: 7, ring: .1, give: .02, snap: .6 }, tube: { soft: .3, hz: 9, ring: .16, give: .014, snap: .4 } };
const HINGE = { module: { soft: .3, hz: 8, ring: .16, give: .012, snap: .3 }, tank: { soft: .3, hz: 8, ring: .16, give: .012, snap: .28 }, tube: { soft: .3, hz: 8, ring: .16, give: .012, snap: .28 }, truss: { soft: .22, hz: 7, ring: .12, give: .014, snap: .3 }, wing: { soft: .5, hz: 3, ring: .04, give: .05, snap: .5 }, rad: { soft: 1, hz: 3.6, ring: .06, give: .03, snap: .5 }, misc: { soft: .6, hz: 6, ring: .1, give: .02, snap: .75 }, fin: { soft: .5, hz: 7, ring: .1, give: .02, snap: .4 }, mirror: { soft: .5, hz: 9, ring: .1, give: .015, snap: .2 } };
const flexOf = d => ({ d, th: V(), tv: V(), tp: V(), sum: 0, on: false }), FEEL = .6;

// How each kind of part behaves. Masses are in tonnes, joint strength in tonne metres per second.
const KIND = {
  module: { hp: 230, joint: 560, air: 1 }, truss: { hp: 260, joint: 620 }, wing: { hp: 60, joint: 40, thin: 1 },
  rad: { hp: 70, joint: 60, thin: 1 }, misc: { hp: 110, joint: 170 }, mirror: { hp: 38, joint: 110 }, tube: { hp: 200, joint: 330 },
  tank: { hp: 240, joint: 420, boom: 1 }, fin: { hp: 120, joint: 170 }
};

export class Structure {
  // parts: [{ name, kind, mass, node, c, h, cyl, wing, s }], on: callbacks for effects
  constructor(scene, parts, on) {
    this.scene = scene; this.fx = on; this.parts = parts; this.joints = []; this.bodies = []; this.leaks = []; this.holes = []; this.wounds = []; this.t = 0; this.springs = [];
    parts.forEach((p, i) => {
      const k = KIND[p.kind]; Object.assign(p, { id: i, k, hp: k.hp * (p.tough || 1), alive: true, joints: [], near: new Set(), air: k.air || (p.fine && k.boom) ? 1 : 0, heat: 0, cold: 0, r: p.h.length() });
      this.shape(p);
    });
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j], lo = V(), hi = V(); let touch = true;
      for (const x of AX) { lo[x] = Math.max(a.c[x] - a.h[x], b.c[x] - b.h[x]); hi[x] = Math.min(a.c[x] + a.h[x], b.c[x] + b.h[x]); if (lo[x] - hi[x] > .5) touch = false; }
      if (!touch) continue; a.near.add(b); b.near.add(a);
      if (a.obj === b.obj && a.group === b.group && (a.solo === b.name || b.solo === a.name || (!a.solo && !b.solo))) { const s = Math.min(a.k.joint, b.k.joint), o = { a, b, hp: s, max: s, at: lo.add(hi).multiplyScalar(.5) }; this.hinge(o); this.joints.push(o); a.joints.push(o); b.joints.push(o); }
    }
    this.total = parts.reduce((s, p) => s + p.mass, 0);
    const own = p => p.obj + (p.group || ''); for (const o of new Set(parts.map(own))) this.make(parts.filter(p => own(p) === o), null);  // separate spacecraft start as separate bodies
  }
  dispose() { for (const b of this.bodies) this.scene.remove(b.g); for (const p of this.parts) p.node.traverse(m => m.geometry?.dispose()); this.bodies = []; }

  /* ---------- Bending ---------- */
  // Every part keeps the coordinates it was built with. Q and C say where its middle really is now, as seen from the body it belongs to.
  shape(p) { p.Q ??= new THREE.Quaternion(); p.C ??= p.c.clone(); p.ax = longAxis(p.h); p.len = 2 * p.h[p.ax]; const d = p.k.boom ? null : BEAM[p.kind]; p.flex = d && p.len > 3 ? flexOf(d) : null; if (p.flex) { p.flex.p = p; this.springs.push(p.flex); } }
  hinge(j) { const x = HINGE[j.a.kind] || HINGE.misc, y = HINGE[j.b.kind] || HINGE.misc; j.flex = flexOf(x.snap < y.snap ? x : y); if (x.soft > y.soft !== x.snap < y.snap) j.flex.d = x.soft > y.soft ? x : y; j.flex.j = j; this.springs.push(j.flex); }
  // A built coordinate of a part, as a place on the bent body, or in the world; and the same for a direction.
  bent(p, l, out = V()) { out.copy(l).sub(p.c); if (p.flex && (p.flex.on || p.flex.sum)) curve(out, p.flex.th, p.ax, p.len); return out.applyQuaternion(p.Q).add(p.C); }
  on(p, l, out = V()) { return this.toWorld(p.body, this.bent(p, l, out), out); }
  face(p, n, l, out = V()) { out.copy(n); if (l && p.flex) turn(out, V().copy(p.flex.th).multiplyScalar(Math.max(-.5, Math.min(.5, (l[p.ax] - p.c[p.ax]) / p.len)))); return out.applyQuaternion(p.Q).applyQuaternion(p.body.q); }
  unbend(p, x, out) { return out.copy(x).sub(p.C).applyQuaternion(iq.copy(p.Q).invert()).add(p.c); }
  mid(p, out = V()) { return this.toWorld(p.body, p.C, out); }
  // Order the parts of a body outward from its heaviest middle, along the strongest joints.
  tree(b) {
    let root = b.parts[0], best = -1; for (const p of b.parts) { p.up = null; p.kids = []; const k = p.mass / (1 + p.C.distanceTo(b.com) / 8); if (k > best) { best = k; root = p; } }
    b.root = root; b.order = [root]; const seen = new Set([root]), open = root.joints.filter(j => j.hp > 0).map(j => [j, root]);
    while (open.length) { let i = 0; for (let k = 1; k < open.length; k++) if (open[k][0].max > open[i][0].max) i = k; const [j, p] = open.splice(i, 1)[0], q = j.a === p ? j.b : j.a; if (seen.has(q) || q.body !== b) continue; seen.add(q); q.up = j; q.from = p; p.kids.push(q); b.order.push(q); for (const o of q.joints) if (o.hp > 0 && o !== j) open.push([o, q]); }
    for (let i = b.order.length - 1; i >= 0; i--) { const p = b.order[i]; p.load = p.mass; for (const q of p.kids) p.load += q.load; }
  }
  // Follow the chain of parts out from the middle, adding up every bend on the way.
  pose(b) {
    const w = V(), A = V();
    for (const p of b.order) if (p.up) {
      const a = p.from, j = p.up, at = this.bent(a, j.at); qa.copy(a.Q); if (a.flex) qa.multiply(spin(w.copy(a.flex.th).multiplyScalar(along(a, j.at)))); w.copy(j.flex.th); if (j.b !== p) w.negate(); qa.multiply(spin(w));
      A.copy(j.at).sub(p.c); if (p.flex) { curve(A, p.flex.th, p.ax, p.len); qa.multiply(spin(w.copy(p.flex.th).multiplyScalar(-along(p, j.at)))); } p.Q.copy(qa).normalize(); p.C.copy(at).sub(A.applyQuaternion(p.Q));
    }
    for (const p of b.parts) { p.node.position.copy(p.C).sub(b.com); p.node.quaternion.copy(p.Q); }
  }
  // A shove at a point runs back through everything between it and the middle of the structure. Each piece takes a share of the
  // bending according to how soft it is and how far away the shove is, so long arms fold near the root and thin ones near the hit.
  shove(p, at, J, gain = 1) {
    const b = p.body; if (!b || !b.order || b.parts.length < 1) return; const l = J.length(); if (l < 1e-4) return;
    const local = this.toLocal(b, at), F = V().copy(J).applyQuaternion(iq.copy(b.q).invert()), dir = F.clone().normalize(), list = []; let sum = 0;
    const take = (f, x, sign, share) => { const r = V().copy(local).sub(x), m = V().crossVectors(r, dir), c = f.d.soft * share * Math.min(1, p.load * 1.5 / heavy), k = c * m.lengthSq(); if (k > 1e-6) { sum += k; list.push([f, m.multiplyScalar(c * sign)]); } };
    // `heavy` is the mass hanging beyond a piece: a light wing tip can't swing a loaded truss.
    let heavy = p.load, q = p, s0 = along(p, this.unbend(p, local, V())), hop = 0;
    while (q) { heavy = q.load; const s1 = q.up ? along(q, q.up.at) : 0; if (q.flex && Math.abs(s0 - s1) > .02) take(q.flex, this.bent(q, pick(q, (s0 + s1) / 2)), Math.sign(s0 - s1), Math.min(1, Math.abs(s0 - s1) * 1.6)); if (!q.up) break; const j = q.up; take(j.flex, this.bent(q.from, j.at), j.b === q ? 1 : -1, 1); s0 = along(q.from, j.at); q = q.from; if (++hop > 40) break; }
    const v = Math.min(11, l * gain * FEEL / (p.load + .4 * (p.from ? p.from.mass : 0)));
    // Close to the middle there is nothing left to bend, so most of the shove just moves the whole station.
    if (sum > 0) { const k = v * Math.sqrt(sum) / (sum + 1.5 * Math.sqrt(sum) + 6); for (const [f, m] of list) { f.tv.add(m.multiplyScalar(k)); const w = f.tv.length(), top = f.d.hz * .5; if (w > top) f.tv.multiplyScalar(top / w); f.on = true; } }
  }
  // Everything long and light is left behind for a moment when the body it hangs on is kicked.
  whip(b, dv, dw) {
    const q = iq.copy(b.q).invert(), v = dv.clone().applyQuaternion(q), w = dw.clone().applyQuaternion(q); if (v.length() + w.length() * 20 < .02) return;
    for (const p of b.order || []) if (p.flex && p.up && (p.k.thin || p.len > 9)) { const x = this.bent(p, p.up.at).sub(b.com), a = V().crossVectors(w, x).add(v), r = V().copy(p.C).sub(b.com).sub(x), l = r.lengthSq(); if (l < 1) continue; const m = r.cross(a).multiplyScalar(-(p.k.thin ? 1.2 : .25) / l), s = Math.sign(-along(p, p.up.at)) || 1; p.flex.tv.addScaledVector(m, s); p.flex.on = true; }
  }
  flexStep(dt) {
    const e = V(); let hot = null, creak = 0;
    for (const f of this.springs) {
      if (!f.on) continue; const d = f.d, o = f.j || f.p, w2 = d.hz * d.hz, cold = f.p?.cold > 1 || f.j?.a.cold > 1 || f.j?.b.cold > 1; if (f.j && (f.j.hp <= 0 || f.j.gone) || f.p && !f.p.alive) { f.on = false; continue; }
      e.copy(f.th).sub(f.tp); f.tv.addScaledVector(e, -w2 * dt).multiplyScalar(Math.exp(-2 * d.ring * d.hz * dt)); f.th.addScaledVector(f.tv, dt);
      e.copy(f.th).sub(f.tp); const l = e.length(); if (l > d.give) { const y = l - d.give; f.tp.addScaledVector(e, y / l); f.sum += y; f.tv.multiplyScalar(Math.exp(-3.5 * dt)); (f.p || f.j.b).tired = 1; if (y * o.k?.joint > creak || !hot) { creak = y; hot = f; } }
      const lim = d.snap * (cold ? .3 : 1); if (f.j) { f.j.hp = Math.min(f.j.hp, f.j.max * (1 - f.sum / lim)); if (f.j.hp <= 0) this.dirty = true; } else if (f.sum > lim && f.p.alive) { f.p.weak ??= pick(f.p, 0); f.sum = 0; this.kill(f.p); }
      for (const p of f.j ? [f.j.a, f.j.b] : [f.p]) if (p.body) p.body.moved = true;
      if (f.tv.lengthSq() < 4e-6 && l < d.give * .06) { f.on = false; f.tv.set(0, 0, 0); f.th.copy(f.tp); }
      if (f.p) f.p.redraw = true;
    }
    if (hot) { const p = hot.p || (hot.j.a.mass < hot.j.b.mass ? hot.j.a : hot.j.b); this.on_bend(p, hot.sum / hot.d.snap, creak / dt); }
  }
  on_bend(p, part, rate) { this.fx.bend?.(p, part, rate, this.mid(p)); }

  make(parts, from) {
    const m = parts.reduce((s, p) => s + p.mass, 0), com = V(); parts.forEach(p => com.addScaledVector(p.C, p.mass / m));
    let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0, rad = 0;
    for (const p of parts) {
      const d = V().copy(p.C).sub(com), h = p.h, k = p.mass;
      xx += k * ((h.y * h.y + h.z * h.z) / 3 + d.y * d.y + d.z * d.z); yy += k * ((h.x * h.x + h.z * h.z) / 3 + d.x * d.x + d.z * d.z); zz += k * ((h.x * h.x + h.y * h.y) / 3 + d.x * d.x + d.y * d.y);
      xy -= k * d.x * d.y; xz -= k * d.x * d.z; yz -= k * d.y * d.z; rad = Math.max(rad, d.length() + p.r);
    }
    const e = m * .4, I = new THREE.Matrix3().set(xx + e, xy, xz, xy, yy + e, yz, xz, yz, zz + e);
    const b = { parts, obj: parts[0].obj, m, com, I, Inv: I.clone().invert(), rad, pos: V(), v: V(), q: new THREE.Quaternion(), w: V(), L: V(), g: new THREE.Group() };
    if (from) {
      b.q.copy(from.q); const r = V().copy(com).sub(from.com).applyQuaternion(from.q); b.pos.copy(from.pos).add(r); b.v.copy(from.v).add(V().crossVectors(from.w, r)); b.w.copy(from.w); this.setL(b);
    } else b.pos.copy(com);
    for (const p of parts) { p.body = b; b.g.add(p.node); }
    b.g.position.copy(b.pos); b.g.quaternion.copy(b.q); this.tree(b); this.pose(b); this.scene.add(b.g); this.bodies.push(b); return b;
  }
  setL(b) { const q = b.q.clone().invert(); b.L.copy(b.w).applyQuaternion(q).applyMatrix3(b.I).applyQuaternion(b.q); }
  setW(b) { const q = b.q.clone().invert(); b.w.copy(b.L).applyQuaternion(q).applyMatrix3(b.Inv).applyQuaternion(b.q); const l = b.w.length(); if (l > 6) { b.w.multiplyScalar(6 / l); b.L.multiplyScalar(6 / l); } }
  toWorld(b, local, out = V()) { return out.copy(local).sub(b.com).applyQuaternion(b.q).add(b.pos); }
  toLocal(b, w, out = V()) { return out.copy(w).sub(b.pos).applyQuaternion(b.q.clone().invert()).add(b.com); }
  velAt(b, w, out = V()) { return out.copy(w).sub(b.pos).cross(b.w).negate().add(b.v); }
  impulse(b, at, J) { b.v.addScaledVector(J, 1 / b.m); b.L.add(V().copy(at).sub(b.pos).cross(J)); this.setW(b); }
  // Centre of the debris field near a point: momentum keeps this steady however much breaks off.
  cloud(near, pos, vel, obj) { let m = 0; pos.set(0, 0, 0); vel.set(0, 0, 0); for (const b of this.bodies) if (b.obj === obj && b.pos.distanceTo(near) < 230) { m += b.m; pos.addScaledVector(b.pos, b.m); vel.addScaledVector(b.v, b.m); } if (m) { pos.multiplyScalar(1 / m); vel.multiplyScalar(1 / m); } else { pos.copy(near); } }
  // The biggest piece left, of everything or of one spacecraft.
  main(obj) { let m = null; for (const b of this.bodies) if ((!obj || b.obj === obj) && (!m || b.m > m.m)) m = b; return m || this.bodies[0]; }

  // First part crossed between two world points.
  ray(p0, p1, pad = 0) {
    let best = null, bt = 1; const d = V(), o = V(), e = V();
    for (const b of this.bodies) {
      d.copy(p1).sub(p0); const L2 = d.lengthSq(), u = Math.min(1, Math.max(0, o.copy(b.pos).sub(p0).dot(d) / (L2 || 1))); if (o.copy(p0).addScaledVector(d, u).distanceTo(b.pos) > b.rad + pad) continue;
      this.toLocal(b, p0, O); this.toLocal(b, p1, E1); const G = d.copy(E1).sub(O).length() || 1;
      for (const p of b.parts) {
        d.copy(p.C).sub(O); const g = Math.min(G, Math.max(0, d.dot(e.copy(E1).sub(O)) / G)); if (d.addScaledVector(e, -g / G).length() > p.r + pad * 1.8 + .3) continue;
        this.unbend(p, O, o); this.unbend(p, E1, e); d.copy(e).sub(o);
        let t0 = 0, t1 = bt, ax = null, ok = true;
        for (const x of AX) {
          const lo = p.c[x] - p.h[x] - pad, hi = p.c[x] + p.h[x] + pad; if (Math.abs(d[x]) < 1e-9) { if (o[x] < lo || o[x] > hi) { ok = false; break; } continue; }
          let a = (lo - o[x]) / d[x], c = (hi - o[x]) / d[x]; if (a > c) [a, c] = [c, a]; if (a > t0) { t0 = a; ax = x; } if (c < t1) t1 = c; if (t0 > t1) { ok = false; break; }
        }
        if (!ok) continue; let n = V(); if (ax) n[ax] = -Math.sign(d[ax]);
        if (!p.fine && p.cyl && ax !== p.cyl.ax) {  // refine to the round surface
          const [i, j] = AX.filter(x => x !== p.cyl.ax), ox = o[i] - p.c[i], oy = o[j] - p.c[j], A = d[i] ** 2 + d[j] ** 2, B = ox * d[i] + oy * d[j], C = ox * ox + oy * oy - (p.cyl.r + pad) ** 2, D = B * B - A * C;
          if (D < 0 || A < 1e-12) continue; const t = (-B - Math.sqrt(D)) / A; if (t > t1 || t > bt) continue; if (t > 0) t0 = t; n = V(); n[i] = ox + d[i] * t0; n[j] = oy + d[j] * t0; n.normalize();
        }
        if (p.fine) { const r = meshRay(p, V().copy(o).sub(p.c), d, bt); if (!r) continue; t0 = r.t; n = r.n; }  // the true outline, not a box around it
        if (t0 < bt) { bt = t0; best = { body: b, part: p, t: t0, local: V().copy(o).addScaledVector(d, t0), nl: n }; }
      }
    }
    if (best) { best.at = this.toWorld(best.body, V().copy(best.local).sub(best.part.c).applyQuaternion(best.part.Q).add(best.part.C)); best.n = best.nl.clone().applyQuaternion(best.part.Q).applyQuaternion(best.body.q); } return best;
  }

  // A solid hit. Momentum moves the body, bends everything on the way back to its middle, and shears the joints on either side a little.
  // `dent` is how deep the metal is pushed in; `into` the direction it was going.
  strike(h, J, dmg, { dent = 0, into = null, wide = 2.4, hole = 1 } = {}) {
    const p = h.part, b = p.body, l = J.length() * (p.cold > 1 ? 2.2 : 1), v0 = b.v.clone(), w0 = b.w.clone(); this.impulse(b, h.at, J); this.shove(p, h.at, J, 1); this.whip(b, v0.negate().add(b.v), w0.negate().add(b.w));
    for (const j of p.joints) j.hp -= l * .22; p.weak = h.local.clone();
    const way = into ? into.clone().applyQuaternion(iq.copy(b.q).invert()).applyQuaternion(iq.copy(p.Q).invert()).normalize() : h.nl.clone().negate();
    const cut = (p.fine || p.cyl) && !p.k.thin && gougeMesh(p, h.local.clone().sub(p.c), way, Math.max(wide, hole * 1.9), hole * rnd(.8, 1.1)); if (cut && p.flex) p.redraw = true;
    if (dent) this.dent(p, h.local, way, wide, dent); if (dent || hole) this.flake(p, h.local, 1.1 + dent * 1.1);
    if (dent || hole) { if (this.wounds.length > 90) this.wounds.shift(); this.wounds.push({ p, l: h.local.clone(), n: h.nl.clone(), t: this.t }); }
    this.damage(p, dmg * (p.fine ? 1.5 : 1));
    if (hole && !cut && (p.k.thin || p.cyl)) { if (this.holes.length > 220) this.holes.shift(); this.holes.push({ p, l: h.local.clone().addScaledVector(h.nl, .06 - dent * .9), n: h.nl.clone(), s: hole * (p.k.thin ? rnd(.8, 1.3) : rnd(.5, .95)), a: rnd(0, 6), t: this.t - (p.k.thin ? 9 : 0) }); }
    if (hole && p.air > .05 && p.alive && this.leaks.filter(o => o.p === p).length < 3) this.leaks.push({ p, l: h.local.clone(), n: h.nl.clone().add(V().randomDirection().multiplyScalar(.35)).normalize(), k: rnd(.7, 1.2) });
  }
  // Heat tiles knocked off a Starship's hull around a place on it, baring the steel.
  flake(p, l, R, share = .9) {
    let best = 1e9, u = 0, v = 0, T = null; const x = l.x - p.c.x, y = l.y - p.c.y, z = l.z - p.c.z;
    for (const m of p.node.children) { const t = m.material.userData.tiles; if (!t) continue; const g = m.geometry, q = g.userData.p || g.attributes.position.array, uv = g.attributes.uv.array; for (let i = 0; i < q.length; i += 3) { const d = (q[i] - x) ** 2 + (q[i + 1] - y) ** 2 + (q[i + 2] - z) ** 2; if (d < best) { best = d; T = t; u = uv[i / 3 * 2]; v = uv[i / 3 * 2 + 1]; } } }
    if (!T || best > 9) return; const at = this.on(p, l), out = at.clone().sub(this.mid(p)), ax = V(); ax[p.ax] = 1; this.face(p, ax, null, ax); out.addScaledVector(ax, -out.dot(ax)).normalize(); const side = V().crossVectors(ax, out), vel = this.velAt(p.body, at); let n = 0;
    T.strip(u, v, R, share, (dx, dy) => { if (n++ < 24) this.fx.tile(V().copy(at).addScaledVector(side, dx).addScaledVector(ax, dy), out, 9, vel); });
  }
  // Everywhere that has been hit, for the repair crew to work through.
  // A patch closes the holes and leaks around it and gives the part and its joints back some strength, but bent metal stays bent.
  mend(p, l, r = 3.2) {
    const far = o => o.p !== p || o.l.distanceTo(l) > r; this.leaks = this.leaks.filter(far); this.holes = this.holes.filter(far); this.wounds = this.wounds.filter(far);
    const top = p.k.hp * (p.tough || 1); p.hp = Math.min(top, p.hp + top * .4); for (const j of p.joints) if (j.hp > 0) j.hp = Math.min(j.max, j.hp + j.max * .25);
  }
  // Metal can only be pushed in so far before it simply tears.
  dent(p, l, dir, R, D) {
    p.dents ??= []; let near = 0; for (const d of p.dents) { const x = d.l.distanceTo(l); if (x < R) near += d.D * (1 - x / R); } D *= Math.max(.12, 1 - near / 1.7); p.dents.push({ l: l.clone(), D });
    for (const h of this.holes) if (h.p === p) { const q = h.l.distanceToSquared(l) / (R * R); if (q < 1) h.l.addScaledVector(dir, D * (1 - q) ** 2); }
    dentMesh(p, V().copy(l).sub(p.c), dir, R, D); if (p.flex) p.redraw = true;
  }
  // A blast close to a hull blows in the side that faces it.
  rupture(p, at, size) {
    const o = this.unbend(p, this.toLocal(p.body, at), V()), q = V(); for (const x of AX) q[x] = Math.max(p.c[x] - p.h[x] * .6, Math.min(p.c[x] + p.h[x] * .6, o[x])); q.lerp(p.c, .3); const d = V().copy(q).sub(o), r = meshRay(p, o.clone().sub(p.c), d, 2);
    if (r) this.flake(p, V().copy(o).addScaledVector(d, r.t), size * 2.2, .8);
    if (r && gougeMesh(p, o.sub(p.c).addScaledVector(d, r.t), d.normalize(), size * 1.9, size) && p.flex) p.redraw = true;
  }
  damage(p, d) { if (!p.alive) return; p.hp -= d * (p.cold > 1 ? 2 : 1); if (p.hp <= 0) this.kill(p); }
  kill(p) { if (!p.alive) return; p.alive = false; this.dirty = true; this.dead ??= []; this.dead.push(p); }

  // Gas or flame in a cone: pushes on everything in it, heating or freezing it.
  cone(o, dir, len, spread, force, heat, cold, dt) {
    const c = V(), r = V();
    for (const b of [...this.bodies]) for (const p of b.parts) {
      if (!p.alive) continue; this.mid(p, c); r.copy(c).sub(o); const a = r.dot(dir); if (a < 0 || a > len) continue; const off = r.addScaledVector(dir, -a).length(); if (off > 4 + a * spread + p.r * .5) continue;
      const k = 1 / (1 + (a / (len * .35)) ** 2) * Math.max(.15, 1 - off / (8 + a * spread + p.r)), J = V().copy(dir).multiplyScalar(force * k * dt * Math.min(1.6, p.r / 6));
      this.impulse(b, c, J); const l = J.length() * (p.cold > 1 ? 2 : 1); for (const j of p.joints) j.hp -= l * (p.k.thin ? .8 : .35);
      this.shove(p, c.addScaledVector(V().randomDirection(), p.r * .3), J, p.k.thin ? 2.4 : 1);
      if (heat) { p.heat += heat * k * dt; p.cold = Math.max(0, p.cold - heat * k * dt * 2); if (p.heat > .5) this.fx.look(p); this.damage(p, heat * k * dt * (p.k.thin ? 60 : 42)); if (Math.random() < dt * 14) this.fx.sizzle(c, this.velAt(b, c), dir); }
      if (cold) { const was = p.cold; p.cold = Math.min(1.6, p.cold + cold * k * dt); if (was <= 1 && p.cold > 1) this.fx.look(p); }
    }
  }
  // A charge going off in a vacuum. Each part catches the share of the expanding gas that its own outline, seen from the charge, takes up.
  // Whatever stands in front takes the load for whatever is behind. Joints fail under it, and only then do the loose pieces fly.
  explode(at, gas, regroup) {
    const c = V(), n = V(), hits = []; for (const b of this.bodies) for (const p of b.parts) {
      if (!p.alive) continue; this.mid(p, c); n.copy(c).sub(at); const away = n.length(); n.normalize(); const l = n.clone().applyQuaternion(b.q.clone().invert()).applyQuaternion(iq.copy(p.Q).invert()), h = p.h, area = 4 * (Math.abs(l.x) * h.y * h.z + Math.abs(l.y) * h.x * h.z + Math.abs(l.z) * h.x * h.y);
      const o = this.unbend(p, this.toLocal(b, at), V()).sub(p.c); for (const x of AX) o[x] = Math.max(0, Math.abs(o[x]) - h[x]); const d = Math.min(away, o.length() + .8), share = .5 * (1 - d / Math.sqrt(d * d + area / Math.PI)); if (share < 1e-4) continue;
      const first = d > 2 ? this.ray(at, c) : null, open = !first || first.part === p ? 1 : .3; hits.push({ b, p, n: n.clone(), J: gas * share * open, load: gas * open / (4 * Math.PI * d * d) });
    }
    for (const { p, n, J, load } of hits) { for (const j of p.joints) j.hp -= J * 1.6; if (load > 1.5) this.dent(p, V().copy(n).applyQuaternion(iq.copy(p.body.q).invert()).applyQuaternion(iq.copy(p.Q).invert()).multiplyScalar(-1).multiply(p.h).add(p.c), V().copy(n).applyQuaternion(iq.copy(p.body.q).invert()).applyQuaternion(iq.copy(p.Q).invert()), Math.min(5, p.r * .8), Math.min(1.1, load * .05)); if (load > 6) { p.heat = Math.max(p.heat, .6); this.fx.look(p); } p.fling = n.clone().multiplyScalar(Math.min(70, J / p.mass)); if (load > 3 && (p.fine || p.cyl) && p.born !== this.t) this.rupture(p, at, Math.min(3, .7 + load * .06)); this.damage(p, p.born === this.t ? 0 : load * 42); }
    if (regroup) this.rebuild();
    for (const { p, n, J } of hits) if (p.alive) { const x = this.mid(p).add(V().randomDirection().multiplyScalar(p.r * .25)), j = n.clone().multiplyScalar(J); this.impulse(p.body, x, j); this.shove(p, x, j, .8); }
    for (const { p } of hits) p.fling = null;
  }
  blast(at, R, imp, dmg) {
    const c = V(); for (const b of [...this.bodies]) for (const p of b.parts) { this.mid(p, c); const d = Math.max(0, c.distanceTo(at) - p.r * .5); if (d > R || !p.alive) continue; const k = 1 - d / R, J = c.clone().sub(at).normalize().multiplyScalar(Math.min(imp, p.mass * 40) * k); this.impulse(b, c, J); this.shove(p, c, J); for (const j of p.joints) j.hp -= imp * k * (p.cold > 1 ? 1.6 : .8); this.damage(p, dmg * k); }
  }

  // Drop failed joints and dead parts, then regroup whatever is still connected.
  rebuild() {
    const dead = this.dead || []; this.dead = null; this.dirty = false;
    for (const p of dead) { const b = p.body, at = this.mid(p), v = this.velAt(b, at).clone(); if (p.fling) v.add(p.fling); const torn = this.tear(p); if (torn && p.fling) for (const o of torn) o.push = p.fling.clone().multiplyScalar(o.mass); p.node.removeFromParent(); if (torn) this.fx.tear?.(p, torn, this.on(p, p.weak || p.c), v); if (!torn || p.k.boom) this.fx.burst(p, at, v, b); }
    const fresh = [];
    for (const b of [...this.bodies]) {
      const alive = b.parts.filter(p => p.alive), left = new Set(alive), groups = [];
      while (left.size) { const g = [], st = [left.values().next().value]; left.delete(st[0]); while (st.length) { const p = st.pop(); g.push(p); for (const j of p.joints) if (j.hp > 0) { const o = j.a === p ? j.b : j.a; if (left.delete(o)) st.push(o); } } groups.push(g); }
      if (groups.length === 1 && alive.length === b.parts.length && !b.redo) { if (b.order.some(p => p.up && p.up.hp <= 0)) { this.tree(b); b.moved = true; } continue; }
      this.bodies.splice(this.bodies.indexOf(b), 1); this.scene.remove(b.g);
      for (const g of groups) { const n = this.make(g, b); if (groups.length > 1) fresh.push(n); }
    }
    for (const p of dead) for (const o of p.halves || []) if (o.push) { this.impulse(o.body, this.mid(o), o.push); o.push = null; }
    for (const p of dead) if (p.halves) { const [a, c] = p.halves; if (a.body !== c.body) { const at = this.on(p, p.weak), n = V().copy(this.mid(c)).sub(this.mid(a)).normalize().multiplyScalar(Math.min(a.body.m, c.body.m) * (1 + 2.5 * p.air)); this.impulse(c.body, at, n); this.impulse(a.body, at, n.negate()); } }
    for (const p of dead) if (p.k.air && p.air > .2) { const at = this.mid(p); this.blast(at, 11, 26 * p.air, 14 * p.air); }
    for (const p of dead) if (p.k.boom) { this.explode(p.halves ? this.on(p, p.weak) : this.mid(p), p.fine ? 800 : 1500); }
    this.leaks = this.leaks.filter(l => l.p.alive); this.holes = this.holes.filter(h => h.p.alive); this.wounds = this.wounds.filter(w => w.p.alive);
    for (const j of this.joints) if (j.hp <= 0 && !j.gone) { j.gone = 1; if (j.a.alive && j.b.alive && j.a.body !== j.b.body) { const at = this.on(j.a, j.at); this.fx.snap(j, at, this.velAt(j.a.body, at)); const n = V().copy(j.b.body.pos).sub(j.a.body.pos).normalize().multiplyScalar(Math.min(j.a.body.m, j.b.body.m) * .9); this.impulse(j.b.body, at, n); this.impulse(j.a.body, at, n.negate()); } }
  }

  // Broken through at the weakest place: the part becomes two parts, each keeping the joints on its own side.
  tear(p) {
    const gen = p.gen || 0; if ((p.k.boom && !p.fine) || p.kind === 'mirror' || p.len < 3.4 || gen > 1 || p.hp < -p.k.hp * .7 || this.parts.length > 320) return null;
    const ax = p.ax, b = p.body, s = Math.max(-.32, Math.min(.32, p.weak ? along(p, p.weak) : 0)) * p.len; p.weak = pick(p, s / p.len); const nodes = tearMesh(p, s, this.fx.inside), at = p.c[ax] + s;
    const both = nodes.map((node, i) => {
      const lo = i ? s : -p.len / 2, hi = i ? p.len / 2 : s, c = p.c.clone(), h = p.h.clone(), mid = V(); c[ax] += (lo + hi) / 2; h[ax] = (hi - lo) / 2; mid[ax] = (lo + hi) / 2; node.children.forEach(m => m.geometry.translate(-mid.x, -mid.y, -mid.z));
      const f = p.flex?.th, C = this.bent(p, c), Q = p.Q.clone(); if (f) Q.multiply(spin(V().copy(f).multiplyScalar(mid[ax] / p.len)));
      const o = { name: p.name, obj: p.obj, fine: p.fine, guts: p.guts, born: this.t, kind: p.k.boom ? 'tube' : p.kind, k: p.k.boom ? KIND.tube : p.k, mass: p.mass * (hi - lo) / p.len, node, c, h, cyl: p.cyl, wing: p.wing, id: this.parts.length + i, hp: p.k.hp * .55, alive: true, joints: [], near: new Set(p.near), air: 0, heat: p.heat, cold: p.cold, r: h.length(), gen: gen + 1, Q, C, body: b };
      this.shape(o); o.ax = ax; o.len = hi - lo; if (o.flex && f) { o.flex.th.copy(f).multiplyScalar(o.len / p.len); o.flex.tp.copy(o.flex.th); o.flex.sum = .001; o.redraw = true; } return o;
    });
    both[0].near.add(both[1]); both[1].near.add(both[0]); for (const n of p.near) for (const o of both) n.near.add(o);
    for (const j of p.joints) if (j.hp > 0) { const o = both[+(j.at[ax] > at)]; if (j.a === p) j.a = o; else j.b = o; j.gone = 0; o.joints.push(j); } p.joints = p.joints.filter(j => j.hp <= 0);
    this.holes = this.holes.filter(h => h.p !== p || Math.abs(h.l[ax] - at) > 1.6); for (const h of this.holes) if (h.p === p) h.p = both[+(h.l[ax] > at)];
    b.parts.splice(b.parts.indexOf(p), 1, ...both); b.redo = true; this.parts.push(...both); p.halves = both; return both;
  }

  step(dt) {
    const n = Math.max(1, Math.ceil(dt / .02)); this.t += dt;
    for (let s = 0; s < n; s++) this.sub(dt / n);
    for (const b of this.bodies) { b.g.position.copy(b.pos); b.g.quaternion.copy(b.q); }
    for (const b of this.bodies) if (b.moved) { b.moved = false; this.pose(b); }
    for (const p of this.parts) if (p.redraw && p.alive) { p.redraw = false; bendMesh(p); }
    this.bodies = this.bodies.filter(b => { const keep = b.pos.distanceTo(this.main(b.obj).pos) < 1400 || b.parts.length > 4; if (!keep) { this.scene.remove(b.g); b.parts.forEach(p => { p.alive = false; }); } return keep; });
    this.leaks = this.leaks.filter(l => l.p.alive && l.p.air > .02); if (this.springs.length > 700) this.springs = this.springs.filter(f => f.p ? f.p.alive : f.j.hp > 0);
  }
  sub(dt) {
    // Escaping air pushes back on the module it leaves.
    for (const l of this.leaks) { const p = l.p, b = p.body; p.air = Math.max(0, p.air - .055 * l.k * dt); const at = this.on(p, l.l); this.impulse(b, at, this.face(p, l.n, l.l).multiplyScalar(-62 * l.k * p.air * dt)); }
    const q = new THREE.Quaternion(), ax = V();
    for (const b of this.bodies) { b.pos.addScaledVector(b.v, dt); const w = b.w.length(); if (w > 1e-6) { b.q.premultiply(q.setFromAxisAngle(ax.copy(b.w).multiplyScalar(1 / w), w * dt)).normalize(); this.setW(b); } }
    // Spin pulls outward on every joint.
    for (const j of this.joints) if (j.hp > 0 && j.a.alive && j.b.alive) {
      const b = j.a.body, w2 = b.w.lengthSq(); if (w2 > .01 && !b.braced) { const p = j.a.mass < j.b.mass ? j.a : j.b, load = p.mass * w2 * p.C.distanceTo(b.com); j.hp -= Math.max(0, load - j.max * .12) * dt * 1.5; }
      if (j.hp <= 0) this.dirty = true;
    } else if (j.hp <= 0 && !j.gone) this.dirty = true;
    this.flexStep(dt); this.collide(); if (this.dirty) this.rebuild();
  }
  collide() {
    const B = this.bodies;
    for (let i = 0; i < B.length; i++) for (let k = i + 1; k < B.length; k++) {
      const a = B[i], b = B[k]; if (a.mate === b || b.mate === a) continue; if (a.pos.distanceTo(b.pos) > a.rad + b.rad) continue; let n = 0;
      const wb = b.parts.map(p => this.mid(p)), qb = b.parts.map(p => b.q.clone().multiply(p.Q));
      for (const pa of a.parts) { const ca = this.mid(pa), qA = a.q.clone().multiply(pa.Q); for (let m = 0; m < wb.length; m++) { const pb = b.parts[m]; if (ca.distanceTo(wb[m]) > pa.r + pb.r || pa.near.has(pb)) continue; const c = obb(ca, qA, pa.h, wb[m], qb[m], pb.h); if (c && ++n < 5) this.contact(a, pa, b, pb, c); } }
    }
  }
  contact(a, pa, b, pb, c) {
    const rel = this.velAt(b, c.at).sub(this.velAt(a, c.at)), vn = rel.dot(c.n); const fix = Math.min(c.d, .5) * .4, im = 1 / a.m + 1 / b.m;
    a.pos.addScaledVector(c.n, -fix / a.m / im); b.pos.addScaledVector(c.n, fix / b.m / im); if (vn >= 0) return;
    const eff = (o) => { const x = V().copy(c.at).sub(o.pos).cross(c.n), y = x.clone().applyQuaternion(o.q.clone().invert()).applyMatrix3(o.Inv).applyQuaternion(o.q); return 1 / o.m + x.dot(y); };
    const j = -(1.18) * vn / (eff(a) + eff(b)), J = c.n.clone().multiplyScalar(j); this.impulse(b, c.at, J); this.shove(pb, c.at, J, .8); this.impulse(a, c.at, J.negate()); this.shove(pa, c.at, J, .8);
    if (vn < -1.5) { for (const p of [pa, pb]) { for (const o of p.joints) o.hp -= j * .4; if (vn < -4 && j > 8) { const x = this.unbend(p, this.toLocal(p.body, c.at), V()), k = V().copy(c.n).multiplyScalar(p === pa ? -1 : 1).applyQuaternion(iq.copy(p.body.q).invert()).applyQuaternion(iq.copy(p.Q).invert()); this.dent(p, x, k, 2.6, Math.min(.6, -vn * .03)); } this.damage(p, Math.min(60, -vn * 2.2)); } this.fx.bump(c.at, this.velAt(a, c.at), -vn); }
  }
  // Room left between a point and the closest part.
  clearance(w) { let best = 1e9; const l = V(); for (const b of this.bodies) { if (w.distanceTo(b.pos) - b.rad > best) continue; this.toLocal(b, w, O); for (const p of b.parts) { this.unbend(p, O, l); const x = Math.max(0, Math.abs(l.x - p.c.x) - p.h.x), y = Math.max(0, Math.abs(l.y - p.c.y) - p.h.y), z = Math.max(0, Math.abs(l.z - p.c.z) - p.h.z); best = Math.min(best, Math.hypot(x, y, z)); } } return best; }
  // Ship hull, as a row of spheres. Returns the hardest bump. The ship is a thin steel tank, so it is the one that crumples:
  // the station takes the push, a shallow dent and a little strain.
  shipContact(pts, r, ship, mass) {
    let worst = 0; this.bumped = null; const l = V(), n = V();
    for (const b of this.bodies) if (b !== this.skip) for (const s of pts) {
      if (s.distanceTo(b.pos) > b.rad + r) continue; this.toLocal(b, s, O);
      for (const p of b.parts) {
        if (O.distanceTo(p.C) > p.r + r + .5) continue; this.unbend(p, O, l);
        const q = V(Math.min(Math.max(l.x, p.c.x - p.h.x), p.c.x + p.h.x), Math.min(Math.max(l.y, p.c.y - p.h.y), p.c.y + p.h.y), Math.min(Math.max(l.z, p.c.z - p.h.z), p.c.z + p.h.z)); n.copy(l).sub(q); const d = n.length(); if (d > r) continue;
        if (d < 1e-4) n.copy(l).sub(p.c); n.normalize().applyQuaternion(p.Q).applyQuaternion(b.q); const at = this.toWorld(b, V().copy(q).sub(p.c).applyQuaternion(p.Q).add(p.C)), vn = V().copy(ship.vel).sub(this.velAt(b, at)).dot(n); ship.pos.addScaledVector(n, (r - d) * .5); if (vn >= 0) continue;
        const j = -1.2 * vn / (1 / mass + 1 / b.m); ship.vel.addScaledVector(n, j / mass); const F = n.clone().multiplyScalar(-j); this.impulse(b, at, F); this.shove(p, at, F, .15); if (vn < -2.5) { this.flake(p, q, Math.min(2.5, -vn * .15)); this.dent(p, q, V().copy(l).sub(q).normalize().negate(), 4, Math.min(.35, -vn * .02)); } for (const o of p.joints) o.hp -= j * .03; this.damage(p, -vn * .8); if (-vn > worst) { worst = -vn; this.bumped = { p, at, loose: b !== this.main(b.obj) }; } if (vn < -2) this.fx.bump(at, b.v.clone(), -vn);
      }
    } return worst;
  }
}

// Scratch space and small helpers for the bending maths.
const iq = new THREE.Quaternion(), qa = new THREE.Quaternion(), qs = new THREE.Quaternion(), O = V(), E1 = V();
const spin = k => { const l = k.length(); return l < 1e-9 ? qs.identity() : qs.setFromAxisAngle(k.multiplyScalar(1 / l), l); };
const along = (p, l) => Math.max(-.5, Math.min(.5, (l[p.ax] - p.c[p.ax]) / p.len)), pick = (p, u) => { const l = p.c.clone(); l[p.ax] += u * p.len; return l; };

// Box against box, by separating axes.
const E = [0, 1, 2].map(() => V()), F = [0, 1, 2].map(() => V()), D = V(), T = V();
function obb(ca, qa, ha, cb, qb, hb) {
  AX.forEach((x, i) => { E[i].set(+(i === 0), +(i === 1), +(i === 2)).applyQuaternion(qa); F[i].set(+(i === 0), +(i === 1), +(i === 2)).applyQuaternion(qb); });
  D.copy(cb).sub(ca); let best = 1e9; const n = V();
  const test = ax => { const l = ax.length(); if (l < 1e-3) return true; ax.multiplyScalar(1 / l); let r = 0; for (let i = 0; i < 3; i++) r += Math.abs(E[i].dot(ax)) * ha[AX[i]] + Math.abs(F[i].dot(ax)) * hb[AX[i]]; const s = D.dot(ax), o = r - Math.abs(s); if (o <= 0) return false; if (o < best) { best = o; n.copy(ax).multiplyScalar(s < 0 ? -1 : 1); } return true; };
  for (let i = 0; i < 3; i++) if (!test(T.copy(E[i])) || !test(T.copy(F[i]))) return null;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!test(T.crossVectors(E[i], F[j]))) return null;
  const clampTo = (p, c, ax, h) => { const o = c.clone(), d = p.clone().sub(c); AX.forEach((x, i) => o.addScaledVector(ax[i], Math.min(h[x], Math.max(-h[x], d.dot(ax[i]))))); return o; };
  const x = clampTo(cb, ca, E, ha), y = clampTo(x, cb, F, hb); return { at: x.add(y).multiplyScalar(.5), n, d: best };
}

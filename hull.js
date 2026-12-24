// The player's own ship as sheet metal: jaws press real dents into it, it folds in the middle, splits, leaks, and sheds its tiles.
// Works in the ship's frame: the nose is toward -z, the slot side +y, and the hull is 4.5 m in radius around z.
import * as THREE from 'three';
import { radius as jawRadius, JAW, TALL } from './neutron.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const FOLD = 2, WIDE = 3.4, MAXFOLD = .24, M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4(), Z = V(0, 0, 1);

// Cut the triangles near a spot into small ones, so that the metal there can take a shape. Edges are always halved, so neighbours still meet.
function refine(m, inside, E) {
  const g = m.geometry, u = m.userData, ix = g.index?.array, P = u.p, N = u.n, T = g.attributes.uv.array, count = ix ? ix.length : P.length / 3, out = [], E2 = E * E, W = 8;
  const at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], T[i * 2], T[i * 2 + 1]], l = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, mid = (a, b) => a.map((x, i) => (x + b[i]) / 2);
  const cut = (A, B, C, deep) => { const ab = l(A, B), bc = l(B, C), ca = l(C, A), top = Math.max(ab, bc, ca); if (top <= E2 || deep > 16) { out.push(A, B, C); return; } if (top === ab) { const M = mid(A, B); cut(A, M, C, deep + 1); cut(M, B, C, deep + 1); } else if (top === bc) { const M = mid(B, C); cut(A, B, M, deep + 1); cut(A, M, C, deep + 1); } else { const M = mid(C, A); cut(A, B, M, deep + 1); cut(M, B, C, deep + 1); } };
  let any = false; for (let i = 0; i < count; i += 3) { const a = at(ix ? ix[i] : i), b = at(ix ? ix[i + 1] : i + 1), c = at(ix ? ix[i + 2] : i + 2); if (inside(a, b, c)) { any = true; cut(a, b, c, 0); } else out.push(a, b, c); }
  if (!any) return; const n = out.length, p = new Float32Array(n * 3), q = new Float32Array(n * 3), t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const v = out[i]; for (let k = 0; k < 3; k++) { p[i * 3 + k] = v[k]; q[i * 3 + k] = v[k + 3]; } t[i * 2] = v[6]; t[i * 2 + 1] = v[7]; }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3)); f.setAttribute('normal', new THREE.BufferAttribute(q.slice(), 3)); f.setAttribute('uv', new THREE.BufferAttribute(t, 2)); f.boundingSphere = new THREE.Sphere(V(), 36);
  if (g !== u.built) g.dispose(); m.geometry = f; u.p = p; u.n = q; u.w = null;
}
// Which corners sit on the same point of the same smooth surface: they have to move and shade as one.
function weld(m, near) {
  const u = m.userData, p = u.p, n = u.n, key = new Map(), id = new Int32Array(p.length / 3).fill(-1), tri = []; let k = 0;
  for (let i = 0; i < p.length; i += 9) { if (!near(p, i) && !near(p, i + 3) && !near(p, i + 6)) continue; tri.push(i / 3); for (let j = i; j < i + 9; j += 3) { const s = Math.round(p[j] * 500) + ',' + Math.round(p[j + 1] * 500) + ',' + Math.round(p[j + 2] * 500) + ',' + Math.round(n[j] * 3) + ',' + Math.round(n[j + 1] * 3) + ',' + Math.round(n[j + 2] * 3); let o = key.get(s); if (o === undefined) key.set(s, o = k++); id[j / 3] = o; } }
  return { id, tri, k };
}

export class Hull {
  // group: everything that is part of the ship; skin: the mesh that wears the tiles.
  constructor(ship, body, muzzle, tiles, fx) {
    this.ship = ship; this.tiles = tiles; this.fx = fx; this.body = body; this.fold = V(); this.want = V(); this.speed = V(); this.leaks = []; this.fresh = true; this.meshes = [];
    ship.updateMatrixWorld(true); body.parent.traverse(m => { if (m.isMesh && m.geometry.attributes.uv) { m.userData.built = m.geometry; m.userData.first = { p: m.geometry.attributes.position.array.slice(), n: m.geometry.attributes.normal.array.slice() }; this.meshes.push(m); } });
    this.inner = new THREE.Mesh(body.geometry, new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: .85, metalness: .2, side: THREE.BackSide })); this.inner.visible = false; body.parent.add(this.inner);
    for (const m of this.meshes) this.rest(m);
  }
  rest(m) { const u = m.userData, a = u.built.attributes; if (m.geometry !== u.built) m.geometry.dispose(); m.geometry = u.built; a.position.array.set(u.first.p); a.normal.array.set(u.first.n); a.position.needsUpdate = a.normal.needsUpdate = true; u.p = u.first.p.slice(); u.n = u.first.n.slice(); u.w = null; }
  reset() {
    this.leaks.forEach(l => { l.jet.group.visible = false; }); this.leaks = []; if (this.fresh) return; this.fresh = true; this.tiles.reset(); this.fold.set(0, 0, 0); this.want.set(0, 0, 0); this.speed.set(0, 0, 0); this.ready = false; this.moving = false; this.inner.visible = false; for (const m of this.meshes) this.rest(m);
    this.inner.geometry = this.body.geometry;
  }

  /* ---------- Folding ---------- */
  // The slot end stays put; everything behind the bite swings round. `fold` points the way the tail has gone, in radians.
  warp(v, k = this.fold) {
    const A = k.length(); if (A < 1e-5 || v.z < FOLD - WIDE) return v; const ex = k.x / A, ey = k.y / A, u = Math.min(1, (v.z - FOLD + WIDE) / (2 * WIDE)), a = A * u * u * (3 - 2 * u), over = Math.max(0, v.z - FOLD - WIDE), d = A * (2 * WIDE * (u ** 3 - u ** 4 / 2)) + Math.sin(A) * over, off = v.x * ex + v.y * ey, s = Math.sin(a), c = Math.cos(a);
    const q = off * (c - 1) + d; v.x += ex * q; v.y += ey * q; v.z += -off * s - (1 - Math.cos(A)) * over; return v;
  }
  turn(v, z, k = this.fold) { const A = k.length(); if (A < 1e-5 || z < FOLD - WIDE) return v; const ex = k.x / A, ey = k.y / A, u = Math.min(1, (z - FOLD + WIDE) / (2 * WIDE)), a = A * u * u * (3 - 2 * u), s = Math.sin(a), c = Math.cos(a), e = v.x * ex + v.y * ey, E = e * c + v.z * s; v.z = v.z * c - e * s; v.x += ex * (E - e); v.y += ey * (E - e); return v; }
  unwarp(v) { const o = v.clone(), t = V(); for (let i = 0; i < 4; i++) { this.warp(t.copy(v)); v.add(o).sub(t); } return v; }
  // `all` also redraws the end that stays put; `some` limits it to the triangles being crushed.
  draw(m, all, some) {
    const u = m.userData, g = m.geometry, P = g.attributes.position, N = g.attributes.normal, p = P.array, n = N.array, v = V();
    const put = i => { const z = u.p[i + 2]; if (z < FOLD - WIDE) { if (all) { p[i] = u.p[i]; p[i + 1] = u.p[i + 1]; p[i + 2] = z; n[i] = u.n[i]; n[i + 1] = u.n[i + 1]; n[i + 2] = u.n[i + 2]; } return; } this.warp(v.set(u.p[i], u.p[i + 1], z)); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z; this.turn(v.set(u.n[i], u.n[i + 1], u.n[i + 2]), z); n[i] = v.x; n[i + 1] = v.y; n[i + 2] = v.z; };
    if (some) for (const t of some) { put(t * 3); put(t * 3 + 3); put(t * 3 + 6); } else for (let i = 0; i < p.length; i += 3) put(i);
    P.needsUpdate = N.needsUpdate = true;
  }
  // Shade the crushed metal by its new slopes.
  shade(m) {
    const u = m.userData, w = u.w, p = u.p, s = w.sum ??= new Float32Array(w.k * 3); s.fill(0);
    for (const t of w.tri) { const a = t * 3, x = p[a + 3] - p[a], y = p[a + 4] - p[a + 1], z = p[a + 5] - p[a + 2], X = p[a + 6] - p[a], Y = p[a + 7] - p[a + 1], Q = p[a + 8] - p[a + 2], nx = y * Q - z * Y, ny = z * X - x * Q, nz = x * Y - y * X; for (let j = t; j < t + 3; j++) { const o = w.id[j] * 3; s[o] += nx; s[o + 1] += ny; s[o + 2] += nz; } }
    for (const t of w.tri) for (let j = t; j < t + 3; j++) { if (!w.hit[w.id[j]]) continue; const o = w.id[j] * 3, l = Math.hypot(s[o], s[o + 1], s[o + 2]); if (l < 1e-9) continue; let k = 1 / l; const a = j * 3; if (m.material.side === THREE.DoubleSide && s[o] * u.n[a] + s[o + 1] * u.n[a + 1] + s[o + 2] * u.n[a + 2] < 0) k = -k; u.n[a] = s[o] * k; u.n[a + 1] = s[o + 1] * k; u.n[a + 2] = s[o + 2] * k; }
  }
  touch() { this.fresh = false; }

  /* ---------- The bite ---------- */
  prepare() {  // cut the metal finely all round the place where the jaws meet
    if (this.ready) return; this.ready = true; this.touch(); const half = 5.6, near = (p, i) => Math.abs(p[i + 2] - FOLD) < half && Math.hypot(p[i], p[i + 1]) > 3.2;
    for (const m of this.meshes) { refine(m, (a, b, c) => { const lo = Math.min(a[2], b[2], c[2]), hi = Math.max(a[2], b[2], c[2]); return hi > FOLD - half && lo < FOLD + half && Math.hypot(a[0], a[1]) > 3.2; }, m === this.body ? .36 : .7); if (m.geometry.index) continue; const w = weld(m, near); if (!w.tri.length) continue; m.userData.w = w; w.hit = new Uint8Array(w.k); w.deep = new Float32Array(w.k); }
    this.inner.geometry = this.body.geometry; for (const m of this.meshes) this.draw(m, true);
  }
  // Nothing passes through a jaw. Every point of the skin that a jaw has reached is carried along by it; between its two edges the metal
  // bulges into the mouth, and outside them it is drawn down in a slope. `jaws` are matrices from the world into each jaw's own frame.
  press(jaws, dt) {
    this.prepare(); this.ship.updateMatrixWorld(true); const v = V(), d = V(), out = { n: 0, deep: 0, at: [] }; let changed = false;
    for (const { inv, m: s } of jaws) {
      M4.multiplyMatrices(inv, this.ship.matrixWorld); M5.copy(M4).invert(); const push = V(-s, 0, 0).transformDirection(M5);
      for (const m of this.meshes) {
        const u = m.userData, w = u.w; if (!w) continue; const p = u.p, g = m.geometry.attributes.position.array; let hit = false;
        for (const t of w.tri) for (let j = t; j < t + 3; j++) {
          const a = j * 3; v.set(g[a], g[a + 1], g[a + 2]).applyMatrix4(M4); const h = v.y - JAW, z = Math.abs(v.z), X = v.x * s; if (h < 0 || h > 10 || X < -3 || z > 7) continue; const r = h < TALL - JAW ? jawRadius(v.y) : 0;
          const gap = Math.hypot(Math.max(0, z - r), Math.max(0, h - (TALL - JAW))), f = gap > 0 ? gap * 1.25 : Math.sqrt(Math.max(0, r * r - z * z)) - .13, x = X - f; if (x <= .002) continue; if (x > 4) continue;
          const o = w.id[j], b = p[a + 2]; d.copy(push).multiplyScalar(x); g[a] += d.x; g[a + 1] += d.y; g[a + 2] += d.z; this.turn(d, b, V(-this.fold.x, -this.fold.y, 0)); p[a] += d.x; p[a + 1] += d.y; p[a + 2] += d.z; w.hit[o] = 1; w.deep[o] = Math.max(w.deep[o], 4.5 - Math.hypot(p[a], p[a + 1])); hit = true; out.n++;
          if (gap < .3 && m === this.body) { out.deep = Math.max(out.deep, w.deep[o]); if (Math.random() < .004) { out.at.push(V(g[a], g[a + 1], g[a + 2])); const T = m.geometry.attributes.uv.array; if (Math.random() < .35) this.shed(T[j * 2], T[j * 2 + 1], rnd(.3, .8), .8, V(g[a], g[a + 1], g[a + 2]), 3); } }
        }
        if (hit) { changed = true; this.shade(m); u.dirty = true; }
      }
    }
    if (changed) for (const m of this.meshes) if (m.userData.dirty) { m.userData.dirty = false; this.draw(m, true, m.userData.w.tri); } return out;
  }
  // The jaws have snapped shut: the hull kinks, sheds tiles all round the wound, and later splits along the tooth marks.
  chomp(n, side, jaws) {
    const to = V().copy(side).applyQuaternion(this.ship.quaternion.clone().invert()); to.z = 0; to.normalize(); const k = V(-to.y, to.x, 0).multiplyScalar(rnd(-.35, .35)); this.bend(to.add(k).normalize().multiplyScalar(.03 + .013 * n));
    for (let i = 0; i < 5 + n; i++) { const a = rnd(0, 1), z = FOLD + rnd(-4.4, 4.4); this.shed(a, (26 - z) / 52, rnd(.5, 1.5), .9, this.point(a, z), 7); }
    if (n >= 2) this.split(jaws, n);
  }
  bend(k) { this.touch(); this.want.add(k); if (this.want.length() > MAXFOLD) this.want.setLength(MAXFOLD); this.speed.addScaledVector(k, 7); this.moving = true; }
  point(u, z) { const a = u * Math.PI * 2; return this.warp(V(Math.sin(a) * 4.5, Math.cos(a) * 4.5, z)); }
  split(jaws, n) {
    const m = this.body, u = m.userData, w = u.w, p = u.p, g = m.geometry.attributes.position.array, v = V(), c = V(); if (!w) return; const found = [], seed = rnd(0, 9);
    for (const { inv, m: s } of jaws) { M4.multiplyMatrices(inv, this.ship.matrixWorld); for (const t of w.tri) {
      const a = t * 3; if (w.deep[w.id[t]] < .75) continue; c.set((g[a] + g[a + 3] + g[a + 6]) / 3, (g[a + 1] + g[a + 4] + g[a + 7]) / 3, (g[a + 2] + g[a + 5] + g[a + 8]) / 3); v.copy(c).applyMatrix4(M4); const h = v.y - JAW; if (h < 1 || h > 7.3 || v.x * s < -1.5) continue; const r = h < 7 ? jawRadius(v.y) : 0, e = Math.abs(Math.abs(v.z) - r);
      if (e < .1 + .13 * n * Math.max(0, Math.sin(h * 2.3 + seed + (v.z > 0 ? 2 : 0))) * (.6 + .4 * Math.sin(h * 9)) && Math.abs(v.x) < .6 && Math.random() < .93) { for (let q = 1; q < 3; q++) for (let k = 0; k < 3; k++) p[a + q * 3 + k] = p[a + k]; found.push(c.clone()); }
    } }
    if (!found.length) return; this.inner.visible = true; this.inner.geometry = m.geometry; this.draw(m, true); for (let i = 0; i < 2; i++) { const at = found[Math.random() * found.length | 0]; this.leak(at, V(at.x, at.y, rnd(-1, 1)).normalize(), rnd(.7, 1.1)); }
  }
  // Torn loose: the teeth rake along the hull on their way out.
  rake(side) { const to = V().copy(side).applyQuaternion(this.ship.quaternion.clone().invert()), a = Math.atan2(to.x, to.y) / (Math.PI * 2); for (const s of [-.24, .24, -.16, .16]) for (let i = 0; i < 7; i++) { const u = a + s + rnd(-.01, .01) + i * .012 * Math.sign(s), z = FOLD + Math.sign(rnd(-1, 1)) * 2.4 + i * .9; this.shed(u, (26 - z) / 52, .55, 1, this.point(u, z), 9); } }

  /* ---------- Bumps, debris and small bites ---------- */
  local(at) { return V().copy(at).sub(this.ship.position).applyQuaternion(this.ship.quaternion.clone().invert()); }
  // A knock at a place in the world, `D` metres deep and `R` wide.
  dent(at, D, R = 3, leak = false) {
    const l = this.unwarp(this.local(at)); l.z = clamp(l.z, -23, 25.2); const a = Math.atan2(l.x, l.y), r = this.wide(l.z), c = V(Math.sin(a) * r, Math.cos(a) * r, l.z), dir = V(-Math.sin(a), -Math.cos(a), 0), R2 = R * R, seed = rnd(0, 9); this.touch();
    const room = this.body.geometry.attributes.position.count < 260000; for (const m of this.meshes) {
      const u = m.userData, bx = (x, y, z, q) => clamp(q, Math.min(x, y, z), Math.max(x, y, z)) - q; let hit = false; if (room && D > .12) refine(m, (A, B, C) => bx(A[0], B[0], C[0], c.x) ** 2 + bx(A[1], B[1], C[1], c.y) ** 2 + bx(A[2], B[2], C[2], c.z) ** 2 < R2, Math.max(.4, R * .16)); if (m.geometry.index) continue;
      const near = (p, i) => (p[i] - c.x) ** 2 + (p[i + 1] - c.y) ** 2 + (p[i + 2] - c.z) ** 2 < R2; const old = u.w, w = weld(m, near); if (!w.tri.length) { u.w = old; continue; } w.hit = new Uint8Array(w.k).fill(1); const p = u.p;
      for (const t of w.tri) for (let j = t; j < t + 3; j++) { const i = j * 3, q = ((p[i] - c.x) ** 2 + (p[i + 1] - c.y) ** 2 + (p[i + 2] - c.z) ** 2) / R2; if (q >= 1) continue; hit = true; const e = (1 - q) ** 2 * D * (1 + .4 * Math.sin(p[i] * 4.1 + seed) * Math.sin(p[i + 2] * 3.3 + seed) + .2 * Math.sin(p[i + 1] * 6 - seed)); p[i] += dir.x * e; p[i + 1] += dir.y * e; }
      if (hit) { u.w = w; this.shade(m); } u.w = null; if (hit) this.draw(m, true);
    }
    this.ready = false; this.inner.geometry = this.body.geometry; const uu = a / (Math.PI * 2); this.shed(uu, (26 - l.z) / 52, R * .75, .95, this.warp(c.clone()), 4 + D * 6); if (leak) this.leak(this.warp(c.clone().addScaledVector(dir, D * .7)), dir.clone().negate().add(V(rnd(-.3, .3), rnd(-.3, .3), rnd(-.4, .4))).normalize(), rnd(.6, 1));
  }
  wide(z) { return z > -12.4 ? 4.5 : Math.max(.6, 4.5 * Math.sqrt(Math.max(0, 1 - ((-12.4 - z) / 13.7) ** 1.7))); }
  // Tiles under a small satellite that is chewing on the hull.
  nibble(at) { const l = this.unwarp(this.local(at)), u = Math.atan2(l.x, l.y) / (Math.PI * 2); this.touch(); this.shed(u + rnd(-.02, .02), (26 - l.z) / 52 + rnd(-.012, .012), .45, .8, l.setLength(l.length()), 3); }
  shed(u, v, R, share, at, speed) { let n = 0; const w = this.ship.localToWorld(at.clone()), out = V(at.x, at.y, 0).normalize().applyQuaternion(this.ship.quaternion); this.touch(); this.tiles.strip(u, v, R, share, (dx, dy) => { if (n++ < 22) this.fx.tile(V(-out.y, out.x, out.z).cross(out).normalize().multiplyScalar(dx).addScaledVector(V(0, 0, -1).applyQuaternion(this.ship.quaternion), dy).add(w), out, speed); }); return n; }
  leak(at, n, k) { if (this.leaks.length >= 5) this.leaks.shift().jet.group.visible = false; const jet = this.fx.jets.find(j => !this.leaks.some(l => l.jet === j)); if (!jet) return; jet.group.position.copy(at); jet.group.quaternion.setFromUnitVectors(Z, n); this.leaks.push({ jet, at, n, k, t: 0, life: rnd(16, 26) }); }
  // Fold and unfold like a spring, and let the leaks push.
  step(dt, body) {
    if (this.moving) { const e = V().copy(this.want).sub(this.fold); this.speed.addScaledVector(e, 260 * dt).multiplyScalar(Math.exp(-9 * dt)); this.fold.addScaledVector(this.speed, dt); if (e.lengthSq() < 1e-6 && this.speed.lengthSq() < 1e-4) { this.fold.copy(this.want); this.moving = false; } for (const m of this.meshes) this.draw(m, false); }
    let air = 0; for (const l of this.leaks) { l.t += dt; const k = l.k * Math.max(0, 1 - l.t / l.life); l.jet.set(.3 + .7 * k, l.t); l.jet.group.visible = k > .02; l.jet.group.scale.setScalar(.05 + .1 * k); const w = V().copy(l.n).applyQuaternion(this.ship.quaternion), r = V().copy(l.at).applyQuaternion(this.ship.quaternion); body.vel.addScaledVector(w, -1.3 * k * dt); body.w.addScaledVector(r.cross(w), -.012 * k * dt); air += k; }
    this.leaks = this.leaks.filter(l => { const on = l.t < l.life; if (!on) l.jet.group.visible = false; return on; }); return air;
  }
}

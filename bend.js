// Metal that changes shape: curved beams, dents, and parts torn in two. Works directly on the triangles of a part.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const AX = ['x', 'y', 'z'], I = { x: 0, y: 1, z: 2 };
export const longAxis = h => h.x >= h.y && h.x >= h.z ? 'x' : h.y >= h.z ? 'y' : 'z';

// Turn v by a small rotation vector k (good to a fraction of a degree up to about 25 degrees).
export function turn(v, k) {
  const { x, y, z } = v, ax = k.y * z - k.z * y, ay = k.z * x - k.x * z, az = k.x * y - k.y * x;
  return v.set(x + ax + .5 * (k.y * az - k.z * ay), y + ay + .5 * (k.z * ax - k.x * az), z + az + .5 * (k.x * ay - k.y * ax));
}
// Where a point of a beam goes when the beam is bent by `k` (total turn from one end to the other), measured from its middle.
export function curve(p, k, ax, len) {
  const s = Math.max(-len / 2, Math.min(len / 2, p[ax])), u = s / len, w = V(k.x * u, k.y * u, k.z * u), e = V(); e[ax] = s;
  const c = V().crossVectors(w, e).multiplyScalar(.5), cc = V().crossVectors(w, V().crossVectors(w, e)).multiplyScalar(1 / 6); p[ax] -= s; turn(p, w); return p.add(e).add(c).add(cc);
}
// The shape as built (plus dents) is kept, so that bending never piles up rounding errors.
function base(m) { const g = m.geometry, u = g.userData; if (!u.p) { u.p = g.attributes.position.array.slice(); u.n = g.attributes.normal.array.slice(); g.boundingSphere || g.computeBoundingSphere(); g.boundingSphere.radius = g.boundingSphere.radius * 1.35 + 1.5; } return u; }
export function bendMesh(part) {
  const a = I[part.ax], b = (a + 1) % 3, c = (a + 2) % 3, L = part.len, k = part.flex.th, ka = k.getComponent(a) / L, kb = k.getComponent(b) / L, kc = k.getComponent(c) / L;
  for (const m of part.node.children) {
    const u = base(m), P = m.geometry.attributes.position, N = m.geometry.attributes.normal, p = P.array, n = N.array, h = L / 2;
    for (let i = 0; i < p.length; i += 3) {
      const s = Math.max(-h, Math.min(h, u.p[i + a])), wa = ka * s, wb = kb * s, wc = kc * s, x = u.p[i + a] - s, y = u.p[i + b], z = u.p[i + c];
      let X = wb * z - wc * y, Y = wc * x - wa * z, Z = wa * y - wb * x;
      p[i + a] = u.p[i + a] + X + .5 * (wb * Z - wc * Y) - (wb * wb + wc * wc) * s / 6; p[i + b] = y + Y + .5 * (wc * X - wa * Z) + wc * s * .5 + wa * wb * s / 6; p[i + c] = z + Z + .5 * (wa * Y - wb * X) - wb * s * .5 + wa * wc * s / 6;
      const q = u.n[i + a], r = u.n[i + b], t = u.n[i + c]; X = wb * t - wc * r; Y = wc * q - wa * t; Z = wa * r - wb * q;
      n[i + a] = q + X; n[i + b] = r + Y; n[i + c] = t + Z;
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}
// Push a hollow into the surface at `at` (from the part's middle) along `dir`, with the metal crumpling around it.
export function dentMesh(part, at, dir, R, D) {
  const seed = Math.random() * 9, R2 = R * R;
  for (const m of part.node.children) {
    const u = base(m), p = u.p, n = u.n; let hit = false;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - at.x, y = p[i + 1] - at.y, z = p[i + 2] - at.z, d2 = x * x + y * y + z * z; if (d2 > R2) continue; hit = true;
      const q = d2 / R2, f = (1 - q) * (1 - q), g = D * 4 * (1 - q) / R2, w = f * (1 + .35 * Math.sin(p[i] * 5.1 + seed) * Math.sin(p[i + 1] * 4.3 + seed * 2) + .25 * Math.sin(p[i + 2] * 6.7 - seed)), al = x * dir.x + y * dir.y + z * dir.z;
      p[i] += dir.x * D * w; p[i + 1] += dir.y * D * w; p[i + 2] += dir.z * D * w;
      // The surface now slopes down toward the middle of the hollow; light has to see that.
      const face = Math.abs(n[i] * dir.x + n[i + 1] * dir.y + n[i + 2] * dir.z), j = (k, o) => k - g * (o) * face; let a = j(n[i], x - al * dir.x), b = j(n[i + 1], y - al * dir.y), c = j(n[i + 2], z - al * dir.z); const l = Math.hypot(a, b, c) || 1; n[i] = a / l; n[i + 1] = b / l; n[i + 2] = c / l;
    }
    if (hit) { const g = m.geometry; g.attributes.position.array.set(p); g.attributes.normal.array.set(n); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
  }
}
// Where a line first meets the real surface of a part, dents and holes included. `o` is measured from the part's middle.
export function meshRay(part, o, d, top) {
  let best = top, hit = null; const ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
  for (const m of part.node.children) {
    const g = m.geometry, p = g.userData.p || g.attributes.position.array, ix = g.index?.array, N = ix ? ix.length : p.length / 3;
    for (let i = 0; i < N; i += 3) {
      const a = (ix ? ix[i] : i) * 3, b = (ix ? ix[i + 1] : i + 1) * 3, c = (ix ? ix[i + 2] : i + 2) * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], ex = p[b] - ax, ey = p[b + 1] - ay, ez = p[b + 2] - az, fx = p[c] - ax, fy = p[c + 1] - ay, fz = p[c + 2] - az;
      const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz; if (det < 1e-9 && det > -1e-9) continue; const k = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * hx + sy * hy + sz * hz) * k; if (u < 0 || u > 1) continue;
      const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (dx * qx + dy * qy + dz * qz) * k; if (v < 0 || u + v > 1) continue; const t = (fx * qx + fy * qy + fz * qz) * k; if (t < 0 || t >= best) continue;
      best = t; hit = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    }
  }
  if (!hit) return null; const n = V(...hit).normalize(); if (n.dot(d) > 0) n.negate(); return { t: best, n };
}
// Skin that has been shot at: scorched by vertex colours, and on closed hulls the inner side is bare ribbed structure in shadow.
const wounds = new Map();
function wounded(m) {
  if (m.material.userData.wound) return m.material; const p = m.geometry.attributes.position, n = m.geometry.attributes.normal; let sum = 0, all = 0;
  for (let i = 0; i < p.count; i += 1 + (p.count >> 9)) { const d = p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i); sum += d; all += Math.abs(d); }
  const way = m.material.userData.inner || Math.abs(sum) < all * .7 ? 0 : Math.sign(sum), key = m.material.uuid + way; let c = wounds.get(key); if (c) return c;
  const m0 = m.material.userData.tiles && m.material; c = m.material.clone(); c.side = THREE.DoubleSide; c.vertexColors = true; c.userData = { wound: true, tiles: m.material.userData.tiles };
  if (way || m.material.userData.tiles) c.onBeforeCompile = s => {
    if (m0) m0.onBeforeCompile(s); if (!way) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nbool inHull = gl_FrontFacing != ${way > 0}; if (inHull) { float rib = smoothstep(.36, .44, abs(fract(vRest.y * .55) - .5)) + .6 * smoothstep(.42, .47, abs(fract(atan(vRest.z, vRest.x) * 3.2) - .5)); diffuseColor.rgb = mix(vec3(.035, .036, .04), vec3(.2, .19, .17), min(rib, 1.)); }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (inHull) { metalnessFactor = .2; roughnessFactor = .8; }');
  }; c.customProgramCacheKey = () => 'wound' + way + (m0 ? 'tiles' : '');
  wounds.set(key, c); return c;
}
// Tear a hole through the skin around `at`. The metal nearby is cut into small pieces first so that it can crumple, the middle is
// blown away with a ragged edge, and what is left round the rim folds inward. `R` is how far the skin is refined, `H` the size of the hole.
export function gougeMesh(part, at, dir, R, H) {
  const seed = Math.random() * 20, side = V(dir.y, dir.z, dir.x).cross(dir).normalize(), up = V().crossVectors(dir, side), R2 = R * R; let touched = false;
  const rim = (x, y, z) => { const a = x * dir.x + y * dir.y + z * dir.z, u = x * side.x + y * side.y + z * side.z, v = x * up.x + y * up.y + z * up.z, t = Math.atan2(v, u); return { a, r: Math.hypot(u, v), h: H * (1 + .24 * Math.sin(3 * t + seed) + .16 * Math.sin(5 * t + 2 * seed) + .14 * Math.sin(11 * t - seed)) }; };
  for (const m of [...part.node.children]) {
    const src = m.geometry, box = src.userData; if (src.attributes.position.count > 160000) continue; base(m);
    const p = box.p, n = box.n, uv = src.attributes.uv?.array, col = m.material.vertexColors && src.attributes.color?.array, ix = src.index?.array, N = ix ? ix.length : p.length / 3, close = new Uint8Array(N / 3); let far = 0;
    for (let i = 0; i < N; i += 3) { let d2 = 0; for (let e = 0; e < 3; e++) { let lo = 1e9, hi = -1e9; for (let k = 0; k < 3; k++) { const x = p[(ix ? ix[i + k] : i + k) * 3 + e]; if (x < lo) lo = x; if (x > hi) hi = x; } const q = at.getComponent(e), d = q < lo ? lo - q : q > hi ? q - hi : 0; d2 += d * d; } if (d2 < R2) close[i / 3] = 1; else far++; }
    if (far === N / 3) continue; const op = [], on = [], ot = [], oc = [], E = Math.max(.42, H * .46);
    const put = t => { for (const v of t) { op.push(v[0], v[1], v[2]); on.push(v[3], v[4], v[5]); ot.push(v[6], v[7]); oc.push(v[8], v[9], v[10]); } };
    const cut = (A, B, C, deep) => {
      let far2 = 0; for (let e = 0; e < 3; e++) { const lo = Math.min(A[e], B[e], C[e]), hi = Math.max(A[e], B[e], C[e]), q = at.getComponent(e), d = q < lo ? lo - q : q > hi ? q - hi : 0; far2 += d * d; } if (far2 > R2) { put([A, B, C]); return; }
      const l = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, ab = l(A, B), bc = l(B, C), ca = l(C, A), top = Math.max(ab, bc, ca), want = far2 < H * H * 2 ? E : E * 3;
      if (top > want * want && deep < 14) { const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2); if (top === ab) { const M = mid(A, B); cut(A, M, C, deep + 1); cut(M, B, C, deep + 1); } else if (top === bc) { const M = mid(B, C); cut(A, B, M, deep + 1); cut(A, M, C, deep + 1); } else { const M = mid(C, A); cut(A, B, M, deep + 1); cut(M, B, C, deep + 1); } return; }
      if (H && far2 < H * H * 2.4) { const g = rim((A[0] + B[0] + C[0]) / 3 - at.x, (A[1] + B[1] + C[1]) / 3 - at.y, (A[2] + B[2] + C[2]) / 3 - at.z); if (g.r < g.h && Math.abs(g.a) < H * 1.5 + .5) return; }
      put([A, B, C]);
    };
    const vert = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2], uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0, col ? col[i * 3] : 1, col ? col[i * 3 + 1] : 1, col ? col[i * 3 + 2] : 1];
    for (let i = 0; i < N; i += 3) if (close[i / 3]) cut(vert(ix ? ix[i] : i), vert(ix ? ix[i + 1] : i + 1), vert(ix ? ix[i + 2] : i + 2), 0);
    for (let i = 0; i < op.length; i += 3) {
      const wx = op[i] - at.x, wy = op[i + 1] - at.y, wz = op[i + 2] - at.z; if (wx * wx + wy * wy + wz * wz > (H ? 7.5 * H * H : R2)) continue; const g = rim(wx, wy, wz), h = H ? g.h : R * .3, s = (g.r - h) / (h * 1.1 + .25);
      if (H && s < 1 && Math.abs(g.a) < H * 1.5 + .5) { const q = (1 - Math.max(0, s)) ** 2 * H * .55; op[i] += dir.x * q; op[i + 1] += dir.y * q; op[i + 2] += dir.z * q; }
      const k = Math.min(1, Math.max(H ? .1 : .5, .1 + .9 * (s * .75 + .3 * Math.sin(op[i] * 3.1 + seed) * Math.sin(op[i + 1] * 2.7 + op[i + 2] * 3.3)))); oc[i] *= k; oc[i + 1] *= k * .97; oc[i + 2] *= k * .93;
    }
    const V0 = far * 3, tot = V0 + op.length / 3, P = new Float32Array(tot * 3), Nn = new Float32Array(tot * 3), T = new Float32Array(tot * 2), C = new Float32Array(tot * 3); let w = 0;
    for (let i = 0; i < N; i++) if (!close[i / 3 | 0]) { const v = ix ? ix[i] : i, a = w * 3, b = v * 3; P[a] = p[b]; P[a + 1] = p[b + 1]; P[a + 2] = p[b + 2]; Nn[a] = n[b]; Nn[a + 1] = n[b + 1]; Nn[a + 2] = n[b + 2]; if (uv) { T[w * 2] = uv[v * 2]; T[w * 2 + 1] = uv[v * 2 + 1]; } C[a] = col ? col[b] : 1; C[a + 1] = col ? col[b + 1] : 1; C[a + 2] = col ? col[b + 2] : 1; w++; }
    P.set(op, V0 * 3); Nn.set(on, V0 * 3); T.set(ot, V0 * 2); C.set(oc, V0 * 3);
    m.material = wounded(m); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.userData.p = P.slice(); g.userData.n = Nn.slice(); g.boundingSphere = src.boundingSphere.clone(); src.dispose(); m.geometry = g; touched = true;
  }
  return touched;
}
// Cut every triangle of a part at `s` along its axis. Returns the two sides, with ragged, buckled edges.
const both = new Map(), sided = m => { if (m.side === THREE.DoubleSide) return m; let c = both.get(m.uuid); if (!c) { c = m.clone(); c.side = THREE.DoubleSide; both.set(m.uuid, c); } return c; };
export function tearMesh(part, s, inner) {
  const a = I[part.ax], b = (a + 1) % 3, c = (a + 2) % 3, seed = Math.random() * 20, out = [new THREE.Group(), new THREE.Group()], h = AX.map(x => part.h[x]);
  const rag = arr => { for (let i = 0; i < arr.length; i += 3) { const d = Math.abs(arr[i + a] - s); if (d > 1.1) continue; const w = 1 - d / 1.1, t = Math.atan2(arr[i + c], arr[i + b]), pull = 1 - w * w * (.12 + .2 * (.5 + .5 * Math.sin(3 * t + seed))); arr[i + a] += w * (.3 * Math.sin(5 * t + seed) + .22 * Math.sin(11 * t + 2 * seed) + .12 * Math.sin(23 * t)); arr[i + b] *= pull; arr[i + c] *= pull; } };
  for (const m of part.node.children) {
    base(m); const src = m.geometry, ix = src.index?.array, names = Object.keys(src.attributes).filter(k => k !== 'color' || m.material.vertexColors), S = names.map(k => ({ k, n: src.attributes[k].itemSize, a: k === 'position' ? src.userData.p : k === 'normal' ? src.userData.n : src.attributes[k].array })), P = S.find(o => o.k === 'position').a, N = ix ? ix.length : P.length / 3, side = [S.map(() => []), S.map(() => [])];
    const put = (q, poly) => { for (let i = 1; i < poly.length - 1; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) S.forEach((o, j) => { for (let e = 0; e < o.n; e++) side[q][j].push(v.t === undefined ? o.a[v.i * o.n + e] : o.a[v.i * o.n + e] * (1 - v.t) + o.a[v.j * o.n + e] * v.t); }); };
    for (let i = 0; i < N; i += 3) {
      const id = [0, 1, 2].map(o => ix ? ix[i + o] : i + o), d = id.map(o => P[o * 3 + a] - s);
      if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) { put(0, id.map(i => ({ i }))); continue; } if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) { put(1, id.map(i => ({ i }))); continue; }
      for (const q of [0, 1]) { const poly = []; for (let e = 0; e < 3; e++) { const f = (e + 1) % 3, inA = q ? d[e] >= 0 : d[e] <= 0, inB = q ? d[f] >= 0 : d[f] <= 0; if (inA) poly.push({ i: id[e] }); if (inA !== inB) poly.push({ i: id[e], j: id[f], t: d[e] / (d[e] - d[f]) }); } if (poly.length > 2) put(q, poly); }
    }
    for (const q of [0, 1]) { if (!side[q][0].length) continue; const g = new THREE.BufferGeometry(); S.forEach((o, j) => { const arr = new Float32Array(side[q][j]); if (o.k === 'position') rag(arr); g.setAttribute(o.k, new THREE.BufferAttribute(arr, o.n)); }); const w = new THREE.Mesh(g, sided(m.material)); w.castShadow = w.receiveShadow = true; out[q].add(w); }
  }
  // Something to see inside a torn hull: a dark bulkhead with broken racks and pipes.
  if ((part.cyl || part.guts) && inner) for (const q of [0, 1]) {
    const r = part.cyl ? part.cyl.r * .9 : part.guts, z = s + (q ? 1 : -1) * 1.5, end = h[a]; if (Math.abs(z) > end - .6) continue; const gs = [new THREE.CylinderGeometry(r, r, .08, 24)];
    for (let i = 0; i < 9; i++) { const t = Math.random() * 6.3, e = r * (.3 + .55 * Math.random()), l = .5 + Math.random() * 1.1; gs.push(new THREE.BoxGeometry(.2 + Math.random() * .7, l, .2 + Math.random() * .5).translate(Math.cos(t) * e, (q ? -1 : 1) * l / 2, Math.sin(t) * e)); }
    gs.forEach((g, i) => { if (a === 0) g.rotateZ(-Math.PI / 2); if (a === 2) g.rotateX(Math.PI / 2); const o = V(); o.setComponent(a, z); g.translate(o.x, o.y, o.z); const w = new THREE.Mesh(g, inner[i ? i % 2 + 1 : 0]); w.castShadow = w.receiveShadow = true; out[q].add(w); });
  }
  return out;
}

// The Block 3 (V3) Starship, 52.1 m tall and 9 m across, from published measurements and photo estimates.
// Everything is laid out in the ship's own frame: y is metres above the skirt, and the angle t is measured from
// the leeward (bare steel) centreline, so t = 180 degrees is the middle of the heat shield.
import * as THREE from 'three';
const R = 4.5, NOSE = 38.4, TIP = 52.05, RHO = (R * R + 13.7 * 13.7) / (2 * R), rad = d => d * Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const SLOT = [35.3, 36.2], SLOT_HALF = 56;
// Straight barrel, tangent ogive, small rounded tip.
export function radius(y) { if (y <= NOSE) return R; const x = y - NOSE, o = x => Math.sqrt(RHO * RHO - x * x) + R - RHO; if (x <= 12.9) return o(x); return Math.max(.001, o(12.9) * Math.sqrt(Math.max(0, 1 - ((x - 12.9) / (TIP - NOSE - 12.9)) ** 2))); }
export function profile(from = 0, to = TIP) { const p = [], n = Math.max(2, Math.ceil((to - from) / (from >= NOSE ? .5 : 1.2))); for (let i = 0; i <= n; i++) p.push(from + (to - from) * i / n); if (to > 51.2) p.push(...[51.45, 51.6, 51.75, 51.88, 51.97, 52.02].filter(y => y > from)); return [...new Set(p)].sort((a, b) => a - b).map(y => new THREE.Vector2(radius(y), y)); }
// How far the tiles reach round the hull from the windward centreline: past the flaps on the barrel, further on the nose.
export const tiled = y => y > 50.6 ? 181 : y > 39.5 ? 128 : y < 7.3 ? 108 : 105;

// A piece of skin with the painted texture mapped by true height and angle.
export function skinPiece(from, to, t0 = 0, t1 = 360, seg = 72) {
  const g = new THREE.LatheGeometry(profile(from, to), Math.max(4, Math.round(seg * (t1 - t0) / 360)), rad(t0), rad(t1 - t0)), u = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < u.count; i++) u.setXY(i, (t0 + u.getX(i) * (t1 - t0)) / 360, p.getY(i) / 52); return g;
}
// Stand a small part on the hull: built with +z pointing away from the hull and y along the ship.
const on = (g, t, y, out = 0) => g.translate(0, 0, radius(y) + out).rotateY(rad(t)).translate(0, y, 0);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (r, l, r2 = r, n = 20) => new THREE.CylinderGeometry(r2, r, l, n);

// A flap: an outline in (outward, height) with rounded corners, thinner toward the edge, steel to leeward and tiles to windward.
function flap(side, hinge, lean, outline, thick, reach) {
  const s = new THREE.Shape(), n = outline.length, P = outline.map(p => new THREE.Vector2(...p)), c = .28;
  P.forEach((p, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], k = p.x < .01 ? .01 : c, q = p.clone().lerp(a, k / p.distanceTo(a) * 1.6), e = p.clone().lerp(b, k / p.distanceTo(b) * 1.6); i ? s.lineTo(q.x, q.y) : s.moveTo(q.x, q.y); s.quadraticCurveTo(p.x, p.y, e.x, e.y); });
  const pts = s.getPoints(6), tri = THREE.ShapeUtils.triangulateShape(pts, []), d = V(Math.sin(rad(lean)), 0, Math.cos(rad(lean))), up = V(-Math.cos(rad(lean)), 0, Math.sin(rad(lean)));
  const at = (p, w) => { const r = radius(p.y) - .15, h = V(Math.sin(rad(hinge)) * r, p.y, Math.cos(rad(hinge)) * r), th = (thick[0] + (thick[1] - thick[0]) * p.x / reach) / 2; h.addScaledVector(d, p.x).addScaledVector(up, w * th); h.x *= side; return h; };
  const make = (list, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(v => [v.x, v.y, v.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
  const face = w => { const l = [], uv = []; for (const t of tri) for (const i of ((w > 0) === (side > 0) ? t : [t[0], t[2], t[1]])) { l.push(at(pts[i], w)); uv.push(pts[i].x / 4, pts[i].y / 4); } return make(l, uv); };
  const rim = () => { const l = [], uv = []; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], a = [at(p, 1), at(p, -1), at(q, 1), at(q, -1)]; for (const k of side > 0 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1]) { l.push(a[k]); uv.push(k / 8, p.y / 4); } }); return make(l, uv); };
  return [['steel', face(1)], ['tile', face(-1)], ['tile', rim()]];
}

// Everything bolted to the outside, as [material, geometry, height] so a docked ship can be cut into sections.
export function fittings() {
  const out = [], add = (m, g, y) => out.push([m, g, y]);
  for (const s of [1, -1]) {
    // Forward flaps: hinged on the lee side of the nose, swept hard, folded 68 degrees from the lee line.
    for (const [m, g] of flap(s, 82, 68, [[0, 43.3], [3.7, 42.4], [3.7, 44.4], [0, 48.6]], [.42, .4], 3.7)) add(m, g, 45);
    { const a = V(Math.sin(rad(82)) * 4, 43.1, Math.cos(rad(82)) * 4), b = V(Math.sin(rad(82)) * 2.12, 48.7, Math.cos(rad(82)) * 2.12), d = b.clone().sub(a), g = new THREE.CapsuleGeometry(.3, d.length(), 5, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())).translate(...a.add(b).multiplyScalar(.5).toArray()); if (s < 0) g.scale(-1, 1, 1).setIndex([...g.index.array].reverse()); add('tile', g, 45); }
    // Aft flaps, 17 m tip to tip, with their tiled hinge covers.
    for (const [m, g] of flap(s, 90, 84, [[0, .9], [4.1, 1.7], [4.1, 8.6], [0, 15]], [.7, .35], 4.1)) add(m, g, 5);
    add('tile', on(new THREE.CapsuleGeometry(.52, 13, 6, 18), s * 90, 8, .02), 5); add('tile', on(cyl(.5, 1.8, .06, 18), s * 90, 15.6, .02), 9);
    // Catch pins, under a tiled wedge, on both sides at the foot of the nose.
    { const w = new THREE.CylinderGeometry(.28, .78, .9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, .75); add('tile', on(w, s * 90, 39.5, .1), 39); add('steel', on(box(.36, .14, .5), s * 90, 39, .22), 39); }
    // Raceways and the thin pipes beside them, down the lee side.
    for (const [a, b] of [[2.6, 8], [8, 21], [21, 34], [34, 34.9]]) { add('steel', on(box(.62, b - a, .3), s * 15, (a + b) / 2, .08), a); add('silver', on(cyl(.045, b - a, .045, 8), s * 18, (a + b) / 2, .07), a); }
    for (let y = 4; y < 34; y += 1.83) add('silver', on(box(.74, .09, .36), s * 15, y, .09), y); add('steel', on(new THREE.SphereGeometry(.31, 14, 10).scale(1, 1, .8), s * 15, 34.9, .06), 34.9);
    // Docking ports: two at the tail, two by the payload bay. Vent hoods and antennas.
    for (const [t, y] of [[24, 2.55], [40, 34.45]]) { const port = g => g.rotateX(Math.PI / 2); add('steel', on(port(cyl(.42, .62, .4, 28)), s * t, y, .12), y); add('silver', on(new THREE.TorusGeometry(.32, .06, 8, 28), s * t, y, .43), y); add('dark', on(port(cyl(.1, .06, .29, 24)), s * t, y, .41), y); }
    add('dark', on(box(.75, .7, .32), s * 13, 2.2, .12), 2); add('dark', on(box(.75, .75, .07), s * 32, 41, .01), 41);
    add('silver', on(box(.27, .87, .16), s * 3.6, 3.05, .06), 3);
  }
  for (const y of [21.5, 29.3]) add('bronze', new THREE.CylinderGeometry(R + .025, R + .025, .16, 60, 1, true, -rad(74), rad(148)).translate(0, y, 0), y);
  add('silver', new THREE.TorusGeometry(R, .07, 8, 72).rotateX(Math.PI / 2).translate(0, .06, 0), 0);
  return out;
}
// Three gimballing Raptor 3s in the middle, three big vacuum ones around them, tucked just inside the skirt.
export function engines() {
  const out = [], bell = (r, l) => { const q = []; for (let i = 0; i <= 14; i++) { const t = i / 14; q.push(new THREE.Vector2(r * (.27 + .73 * Math.pow(t, .56)), -l * t)); } return new THREE.LatheGeometry(q, 32); };
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + .3, vac = i % 2, d = vac ? 2.92 : 1.15, r = vac ? 1.2 : .65, l = vac ? 3 : 1.9, x = Math.cos(a) * d, z = -Math.sin(a) * d, y = vac ? 3.1 : 2.6;
    out.push(['bell', bell(r, l).translate(x, y, z), 0], ['silver', new THREE.TorusGeometry(r, .035, 6, 32).rotateX(Math.PI / 2).translate(x, y - l, z), 0], ['silver', cyl(r * .34, .9, r * .4).translate(x, y + .4, z), 0]);
    for (const k of [.2, .4, .6, .8]) out.push(['silver', new THREE.TorusGeometry(r * (.27 + .73 * Math.pow(k, .56)) + .01, .022, 5, 28).rotateX(Math.PI / 2).translate(x, y - l * k, z), 0]);
    out.push(['silver', cyl(.07, 1.2, .07, 8).translate(x + .4, y + .4, z), 0]);
  }
  out.push(['dark', new THREE.CircleGeometry(4.42, 48).rotateX(Math.PI / 2).translate(0, 3.3, 0), 0]); return out;
}

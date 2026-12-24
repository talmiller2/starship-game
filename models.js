// Procedural models: the ship, its Starlinks, and everything it can hit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shuttle, BAY } from './shuttle.js';
import { neutronParts } from './neutron.js';
import { Tiles, GRID } from './tiles.js';
import { profile, skinPiece, fittings, engines, tiled, SLOT, SLOT_HALF, radius as shipRadius } from './starship.js';

const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
const rnd = (a, b) => a + Math.random() * (b - a);
const std = o => new THREE.MeshStandardMaterial(o);

function hexes(g, x0, x1, h, s, paint) {
  const dx = s * 1.732, dy = s * 1.5;
  for (let j = 0, y = 0; y < h + s; y += dy, j++) for (let x = x0 - dx; x < x1 + dx; x += dx) {
    const cx = x + (j % 2) * dx / 2; g.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; g.lineTo(cx + Math.cos(a) * s * .93, y + Math.sin(a) * s * .93); }
    g.closePath(); paint(g);
  }
}

// Turns a height picture (canvas, light = high) into a normal map.
function normalFrom(src, strength) {
  const w = src.width, h = src.height, a = src.getContext('2d').getImageData(0, 0, w, h).data, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), o = g.createImageData(w, h), H = (x, y) => a[(((y + h) % h) * w + (x + w) % w) * 4];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(dx, dy, 255), i = (y * w + x) * 4; o.data[i] = 128 + dx / l * 127; o.data[i + 1] = 128 + dy / l * 127; o.data[i + 2] = 128 + 255 / l * 127; o.data[i + 3] = 255; }
  g.putImageData(o, 0, 0); return c;
}
const texOf = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
// Soft random blotches, for dents, stains and uneven rolling.
function blotch(g, w, h, n, r0, r1, a, tones = ['255,255,255', '0,0,0']) { for (let i = 0; i < n; i++) { const x = rnd(0, w), y = rnd(0, h), r = rnd(r0, r1), t = tones[Math.random() * tones.length | 0], al = rnd(a * .3, a), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${t},${al})`); q.addColorStop(1, `rgba(${t},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); } }

export function makeMaterials(noise) {
  const cells = (bg, line, nx, ny) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .07})`; g.fillRect(x * w / nx, y * h / ny, w / nx, h / ny); }
    g.strokeStyle = line; g.lineWidth = 3;
    for (let x = 0; x <= nx; x++) { g.beginPath(); g.moveTo(x * w / nx, 0); g.lineTo(x * w / nx, h); g.stroke(); }
    for (let y = 0; y <= ny; y++) { g.beginPath(); g.moveTo(0, y * h / ny); g.lineTo(w, y * h / ny); g.stroke(); }
  });
  const foil = noise.clone(); foil.repeat.set(3, 3); foil.needsUpdate = true;
  const D = THREE.DoubleSide;
  return {
    steel: std({ color: 0xd5d8dc, metalness: 1, roughness: .3, bumpMap: foil, bumpScale: .25 }),
    dark: std({ color: 0x17181b, metalness: 0, roughness: .48, bumpMap: foil, bumpScale: 1.2 }),
    black: std({ color: 0x050506, metalness: .2, roughness: .35 }),
    bell: std({ color: 0x8d7a70, metalness: 1, roughness: .32, side: D }),
    white: std({ color: 0xe9ecef, metalness: .05, roughness: .5, bumpMap: foil, bumpScale: 1.5 }),
    silver: std({ color: 0xdfe4ea, metalness: .9, roughness: .36, bumpMap: foil, bumpScale: .9 }),
    gold: std({ color: 0xf0a83a, metalness: 1, roughness: .32, bumpMap: foil, bumpScale: 2.2 }),
    mirror: std({ color: 0xffc145, metalness: 1, roughness: .07 }),
    shield: std({ color: 0xc79fc4, metalness: .85, roughness: .3, side: D }),
    blue: std({ map: cells('#122a63', '#8fa3c9', 6, 6), metalness: .55, roughness: .25, side: D }),
    amber: std({ map: cells('#7b3d12', '#e8a95a', 10, 4), metalness: .6, roughness: .32, side: D }),
    red: std({ color: 0xb3121c, metalness: .4, roughness: .22 }),
    orange: std({ color: 0xd9642a, metalness: .1, roughness: .7 }),
    lens: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .35, .2) }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.2) }),
    sat: std({ color: 0xf4f6f8, metalness: .35, roughness: .35, emissive: 0xbcd0e6, emissiveIntensity: .12 }),
    satPanel: std({ map: cells('#3d5f9e', '#dfe8f6', 4, 8), metalness: .5, roughness: .25, side: D, emissive: 0x3d64a8, emissiveIntensity: .16 }),
    frost: std({ color: 0xe6f3ff, metalness: 0, roughness: .75, bumpMap: foil, bumpScale: 9, side: D, emissive: 0x7fb4e8, emissiveIntensity: .22 }),
    cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(.7, 2.6, 3.6) }),
    scorched: std({ color: 0x5a5350, metalness: .5, roughness: .6, bumpMap: foil, bumpScale: 6, side: D, emissive: 0xff6a20, emissiveIntensity: 1.6, emissiveMap: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineWidth = 1.6; for (let i = 0; i < 16; i++) { g.strokeStyle = `rgba(255,${rnd(90, 210) | 0},60,${rnd(.3, 1)})`; g.beginPath(); let x = rnd(0, w), y = rnd(0, h); g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x += rnd(-16, 16), y += rnd(-16, 16)); g.stroke(); } }) })
  };
}

const G = {
  // Long pieces get extra edges along their length so that they can bend and dent.
  box: (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d, ...[w, h, d].map(l => l > 3 ? Math.ceil(l / 1.5) : 1)).translate(x, y, z),
  // Cylinder along x, y or z.
  cyl: (r, len, ax = 'y', x = 0, y = 0, z = 0, r2 = r, seg = 20) => {
    const g = new THREE.CylinderGeometry(r2, r, len, seg, len > 2 ? Math.ceil(len / (r > 1 ? .7 : 1.3)) : 1);
    if (ax === 'x') g.rotateZ(-Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2);
    return g.translate(x, y, z);
  },
  sph: (r, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(r, 28, 18).translate(x, y, z),
  dish: (r, x, y, z, rx = 0) => {
    const p = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push(new THREE.Vector2(r * t, r * .32 * t * t)); }
    return new THREE.LatheGeometry(p, 24).rotateX(rx).translate(x, y, z);
  }
};

/* ---------- Starship ---------- */
export const ROLL = 0; // the payload slot sits in the middle of the steel side, as on the real ship
const mergeAll = l => l.length > 1 ? mergeGeometries(l.map(x => x.index ? x.toNonIndexed() : x)) : l[0];
export function buildShip(M) {
  const L = 52, RAD = 4.5;
  // u = 0 is the leeward (steel) side, u = .5 the centre of the heat shield. v runs tail to nose.
  const RINGS = 28, W2 = 2048, H2 = 4096;
  const [cc, g] = paper(W2, H2), [hc, hg] = paper(1024, 2048), [rc, rg] = paper(1024, 2048);
  // Colour: rolled stainless sheet, ring by ring, with grain, weld heat tint and stains.
  g.fillStyle = '#d6d8da'; g.fillRect(0, 0, W2, H2);
  for (let i = 0; i < RINGS; i++) { const y = i * H2 / RINGS, hh = H2 / RINGS; g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '58,62,70'},${rnd(.02, .11)})`; g.fillRect(0, y, W2, hh); const x = rnd(0, W2); g.fillStyle = 'rgba(60,56,52,.35)'; g.fillRect(x, y, 3, hh); }
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '40,42,48'},${rnd(.02, .07)})`; g.fillRect(rnd(0, W2), rnd(0, H2), rnd(60, 420), rnd(.6, 1.6)); }
  blotch(g, W2, H2, 90, 60, 340, .12, ['122,98,70', '70,84,110', '40,40,44', '255,255,255']);
  for (let i = 0; i < RINGS; i++) { const y = i * H2 / RINGS, q = g.createLinearGradient(0, y - 22, 0, y + 22); q.addColorStop(0, 'rgba(120,92,60,0)'); q.addColorStop(.35, 'rgba(126,96,62,.3)'); q.addColorStop(.5, 'rgba(66,74,104,.45)'); q.addColorStop(.65, 'rgba(126,96,62,.3)'); q.addColorStop(1, 'rgba(120,92,60,0)'); g.fillStyle = q; g.fillRect(0, y - 22, W2, 44); }
  const soot = g.createLinearGradient(0, H2, 0, H2 * .8); soot.addColorStop(0, 'rgba(34,28,26,.75)'); soot.addColorStop(.4, 'rgba(92,70,52,.28)'); soot.addColorStop(1, 'rgba(92,70,52,0)'); g.fillStyle = soot; g.fillRect(0, H2 * .8, W2, H2 * .2);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(36,34,36,${rnd(.03, .12)})`; g.fillRect(rnd(0, W2), rnd(0, H2), rnd(3, 9), rnd(80, 560)); }
  // Height: thin sheet that has bowed slightly between welds.
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, 1024, 2048); blotch(hg, 1024, 2048, 620, 30, 105, .13);
  for (let i = 0; i < RINGS; i++) { const y = i * 2048 / RINGS; const q = hg.createLinearGradient(0, y - 9, 0, y + 9); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(.32, 'rgba(0,0,0,.28)'); q.addColorStop(.5, 'rgba(255,255,255,.4)'); q.addColorStop(.68, 'rgba(0,0,0,.28)'); q.addColorStop(1, 'rgba(0,0,0,0)'); hg.fillStyle = q; hg.fillRect(0, y - 9, 1024, 18); }
  for (let x = 0; x < 1024; x += 42) { hg.fillStyle = 'rgba(255,255,255,.05)'; hg.fillRect(x, 0, 3, 2048 * .3); }
  rg.fillStyle = 'rgb(0,58,255)'; rg.fillRect(0, 0, 1024, 2048); blotch(rg, 1024, 2048, 260, 20, 160, .3, ['0,110,255', '0,40,255']);
  for (let i = 0; i < 1800; i++) { rg.fillStyle = `rgba(0,${rnd(30, 120) | 0},255,.25)`; rg.fillRect(rnd(0, 1024), rnd(0, 2048), rnd(40, 260), 1); }
  // Vertical stringers on the skirt and payload bay, slats above the engines, and the closed payload door.
  const YY = y => H2 - y * H2 / L, XX = t => ((t / 360 + 1) % 1) * W2;
  for (const [a, b, n] of [[.3, 7.3, 150], [32.9, 38.2, 120]]) for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(40,42,48,.2)'; g.fillRect(i * W2 / n, YY(b), 2, YY(a) - YY(b)); hg.fillStyle = 'rgba(255,255,255,.2)'; hg.fillRect(i * 1024 / n, YY(b) / 2, 2, (YY(a) - YY(b)) / 2); }
  for (let t = -70; t <= 70; t += 5) { g.fillStyle = 'rgba(16,17,20,.75)'; g.fillRect(XX(t) - 5, YY(6.6), 10, 90); }
  for (const e of [-1, 1]) { g.fillStyle = 'rgba(18,19,22,.9)'; for (const y of SLOT) g.fillRect(e < 0 ? W2 * (1 - SLOT_HALF / 360) : 0, YY(y) - 2, W2 * SLOT_HALF / 360, 5); }
  // Heat shield: ceramic hexagons, each set at a very slightly different angle.
  const nc = normalFrom(hc, 2.6), ng = nc.getContext('2d'), hs = 10.4, sy = (H2 / L) / (W2 / (2 * Math.PI * RAD)), dx = GRID.DX, dy = GRID.DY;
  const hex = (c, x, y, sx, sz, k) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; c.lineTo(x + Math.cos(a) * sx * k, y + Math.sin(a) * sz * k); } c.closePath(); c.fill(); };
  // Tiles run well past the flaps on the barrel, further round on the nose, and right over the tip. Two pairs of test patches sit on the steel.
  const covered = (t, y) => { const w = Math.abs(180 - t); return w < tiled(y) || (y > 27.2 && y < 29.7 && Math.abs(w - 142) < 14.6) || (y > 11.7 && y < 14.8 && Math.abs(w - 142) < 19) || (y < 16.8 && w < 112) || (y > 42 && y < 49.4 && w < 131); };
  const cellsOf = []; for (let j = 0, y = 0; y < H2 + dy; y += dy, j++) for (let x = 0; x < W2; x += dx) { const X = x + (j % 2) * dx / 2; if (covered(X / W2 * 360, (H2 - y) / H2 * L)) cellsOf.push([X, y]); }
  g.fillStyle = '#050506'; ng.fillStyle = 'rgb(128,128,255)'; rg.fillStyle = 'rgb(0,235,0)'; for (const [x, y] of cellsOf) { hex(g, x, y, hs, hs * sy, 1.22); hex(ng, x / 2, y / 2, hs / 2, hs * sy / 2, 1.3); hex(rg, x / 2, y / 2, hs / 2, hs * sy / 2, 1.3); }
  for (const [x, y] of cellsOf) {
    const q = Math.random(), v = q < .0012 ? 185 : q < .05 ? rnd(46, 66) : rnd(24, 39), t = rnd(-2, 3);
    g.fillStyle = `rgb(${v + t | 0},${v | 0},${v - t + 2 | 0})`; hex(g, x, y, hs, hs * sy, .92);
    ng.fillStyle = `rgb(${128 + rnd(-8, 8) | 0},${128 + rnd(-8, 8) | 0},255)`; hex(ng, x / 2, y / 2, hs / 2, hs * sy / 2, .9);
    rg.fillStyle = `rgb(0,${rnd(86, 146) | 0},0)`; hex(rg, x / 2, y / 2, hs / 2, hs * sy / 2, .93);
  }
  g.save(); g.beginPath(); g.rect(W2 * .21, 0, W2 * .58, H2); g.clip(); blotch(g, W2, H2, 70, 80, 420, .08, ['150,146,140', '0,0,0', '96,84,72']); g.restore();
  const rm = texOf(rc), hullMat = std({ map: texOf(cc, 1), normalMap: texOf(nc), normalScale: new THREE.Vector2(.75, .75), roughnessMap: rm, metalnessMap: rm, metalness: 1, roughness: 1 });

  // Flaps, hinge covers and catch pins wear the same tiles.
  const [tc, tg] = paper(512, 512); tg.fillStyle = '#050506'; tg.fillRect(0, 0, 512, 512); hexes(tg, 0, 512, 512, 512 / 28 / 1.732 , c => { const v = rnd(24, 40) | 0; c.fillStyle = `rgb(${v},${v},${v + 1})`; c.fill(); });
  M.shipSkin = hullMat; M.shipCovered = covered; const tiles = new Tiles(hullMat, covered); M.shipTile = std({ map: texOf(tc, 1), metalness: 0, roughness: .5, side: THREE.DoubleSide }); M.shipBronze = std({ color: 0x9c7447, metalness: 1, roughness: .38 }); M.shipSteel = std({ color: 0xc3c7cc, metalness: 1, roughness: .42, bumpMap: M.steel.bumpMap, bumpScale: .3 });
  M.shipMats = { steel: M.shipSteel, tile: M.shipTile, silver: M.silver, dark: M.dark, bronze: M.shipBronze, bell: M.bell };
  const ship = new THREE.Group(), skin = new THREE.Group(); ship.add(skin); const lay = g => g.translate(0, -L / 2, 0).rotateX(-Math.PI / 2), add = (geo, mat, to = skin) => { const m = new THREE.Mesh(geo, mat); to.add(m); return m; };
  const hull = lay(skinPiece(0, 52.05)), [s0, s1] = SLOT, H = SLOT_HALF;
  // The hull really is cut open along the slot, so you can see into the bay.
  const body = add(mergeAll([skinPiece(0, s0), skinPiece(s1, 52.05), skinPiece(s0, s1, H, 360 - H)].map(lay)), tiles.skin);
  const byMat = {}; for (const [m, geo] of [...fittings(), ...engines()]) (byMat[m] ??= []).push(lay(geo)); for (const m in byMat) add(mergeAll(byMat[m]), M.shipMats[m]);
  add(new THREE.CylinderGeometry(4.42, 4.42, 3.3, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2 - 1.65), std({ color: 0x50555c, metalness: .8, roughness: .5, side: THREE.BackSide }));
  // Inside the payload bay: floor, ceiling, a lit back wall and the next few Starlinks waiting in the rack.
  const mid = L / 2 - (s0 + s1) / 2, half = (s1 - s0) / 2, deck = y => new THREE.RingGeometry(1.4, RAD, 40, 1, Math.PI / 2 - 1, 2).translate(0, 0, y), liner = std({ color: 0x6d727a, metalness: .7, roughness: .5, side: THREE.DoubleSide });
  add(mergeAll([deck(mid - half), deck(mid + half)]), liner); add(new THREE.CylinderGeometry(2.4, 2.4, half * 2, 30, 1, true, -1.15, 2.3).rotateX(-Math.PI / 2).translate(0, 0, mid), M.black);
  const arc = z => new THREE.TorusGeometry(RAD - .12, .035, 6, 40, 2 * H * Math.PI / 180).rotateZ(Math.PI / 2 - H * Math.PI / 180).translate(0, 0, z); add(mergeAll([arc(mid - half + .06), arc(mid + half - .06)]), M.lamp);
  add(mergeAll([-.16, .16].map(o => G.box(6.4, 1.3, .2, 0, 2.4, mid + o))), M.sat); add(mergeAll([-.16, .16].map(o => G.box(6, 1.26, .07, 0, 2.4, mid + o + .14))), M.satPanel);
  return { ship, skin, hull, body, tiles, muzzle: new THREE.Vector3(0, 4.3, mid), tail: new THREE.Vector3(0, 0, 26) };
}

// The solar array is six leaves hinged like a paper fan. In the rack they lie flat on top of each other on the Starlink's back. Then the stack swings out
// and draws open. Each leaf only carries its number: the graphics chip works out the folding, so a sky full of them costs no more than stiff ones.
const LEAVES = 6, LEAF = 1.22;
export function starlinkGeometry() {
  const leaves = Array.from({ length: LEAVES }, (_, i) => {
    const g = G.box(3.2, .04, LEAF, 0, 0, LEAF / 2), n = g.attributes.position.count, p = g.attributes.position, u = g.attributes.uv; g.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(n).fill(i), 1));
    for (let j = 0; j < n; j++) u.setXY(j, p.getX(j) / 3.2 + .5, (i + p.getZ(j) / LEAF) / LEAVES); return g;
  });
  return {
    body: G.box(3.4, .3, 1.9),
    panel: mergeAll(leaves),
    streak: new THREE.CylinderGeometry(.16, .01, 9, 5, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 5)
  };
}

const FOLD = `
attribute float leaf; attribute float open;
void unfold(out vec2 at, out vec2 way) {
  float base = 1.5708 * (1. - smoothstep(0., .4, open)), h = mix(1.5708, .07, smoothstep(.22, 1., open));
  vec2 a = vec2(cos(base + h), sin(base + h)), b = vec2(cos(base - h), sin(base - h));
  at = vec2(.95, .18) + ${LEAF} * (ceil(leaf / 2.) * a + floor(leaf / 2.) * b) + leaf * .045 * sin(h) * vec2(cos(base), sin(base)); way = mod(leaf, 2.) < .5 ? a : b;
}`;
export function folding(m) {
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + FOLD)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec2 nAt, nWay; unfold(nAt, nWay); objectNormal = vec3(normal.x, normal.y * nWay.x + normal.z * nWay.y, normal.z * nWay.x - normal.y * nWay.y);')
    .replace('#include <begin_vertex>', 'vec2 fAt, fWay; unfold(fAt, fWay); vec3 transformed = vec3(position.x, fAt.y + position.z * fWay.y + position.y * fWay.x, fAt.x + position.z * fWay.x - position.y * fWay.y);'); };
  return m;
}

/* ---------- Targets ---------- */
// Each part: [hp, core?, [material, geometry...]...]
function defs(M) {
  const wingPair = (mat, off, w, d, hp, y = 0, z = 0) => [1, -1].map(s =>
    [hp, 0, [mat, G.box(w, .16, d, s * (off + w / 2), y, z)], [M.steel, G.cyl(.16, off, 'x', s * off / 2, y, z), G.box(w, .24, .16, s * (off + w / 2), y, z)]]);
  const hexAt = (q, r, s) => new THREE.CylinderGeometry(s * .96, s * .96, .3, 6).rotateX(Math.PI / 2).translate(s * 1.732 * (q + r / 2), s * 1.5 * r, 0);
  const jw = []; for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2 && (q || r)) jw.push([q, r]);
  const sheet = (k) => { const s = new THREE.Shape([[-22, 0], [-9, 9], [9, 9], [22, 0], [9, -9], [-9, -9]].map(([a, b]) => new THREE.Vector2(a * k, b * k))); const g = new THREE.ShapeGeometry(s), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 22, u.getY(i) / 22); return g.rotateX(-Math.PI / 2); };
  const iss = [];
  for (const s of [1, -1]) for (const [x, k] of [[31, 1], [46, 1]]) for (const u of [1, -1])
    iss.push([70, 0, [M.amber, G.box(5, 32, .14, s * x - 2.8, u * 19, 0), G.box(5, 32, .14, s * x + 2.8, u * 19, 0)], [M.steel, G.cyl(.35, 34, 'y', s * x, u * 18, 0)]]);
  for (const s of [1, -1]) {
    iss.push([110, 0, [M.silver, G.box(17, 2.8, 2.8, s * 45, 0, 0)], [M.dark, G.box(2, 3.4, 3.4, s * 38, 0, 0), G.box(2, 3.4, 3.4, s * 51, 0, 0)]]);
    iss.push([110, 0, [M.silver, G.box(22, 2.8, 2.8, s * 25, 0, 0)], [M.dark, G.box(1.5, 3.4, 3.4, s * 18, 0, 0), G.box(1.5, 3.4, 3.4, s * 29, 0, 0)]]);
    iss.push([60, 0, [M.white, G.box(3.2, .3, 20, s * 12 - 3.6, -1.5, -13), G.box(3.2, .3, 20, s * 12, -1.5, -13), G.box(3.2, .3, 20, s * 12 + 3.6, -1.5, -13)]]);
  }
  iss.push([2600, 1, [M.silver, G.box(28, 2.8, 2.8), G.cyl(2.3, 11, 'z', 0, -4.4, 3)], [M.white, G.cyl(2.35, 3, 'z', 0, -4.4, 10)], [M.dark, G.cyl(2.4, .5, 'z', 0, -4.4, 5), G.cyl(2.4, .5, 'z', 0, -4.4, 0)]]);
  iss.push([120, 0, [M.silver, G.cyl(2.3, 12, 'x', -9, -4.6, 12)], [M.white, G.cyl(2.4, 2.4, 'x', -14, -4.6, 12)], [M.gold, G.box(3, 2, 3, -15, -2, 12)]]);
  iss.push([120, 0, [M.silver, G.cyl(2.3, 10, 'x', 8.5, -4.6, 12)], [M.white, G.cyl(2.4, 1.4, 'x', 14, -4.6, 12)]]);
  iss.push([120, 0, [M.white, G.cyl(2.1, 13, 'z', 0, -4.4, -10), G.cyl(1.5, 9, 'z', 0, -4.4, -21)], [M.gold, G.cyl(2.15, 1, 'z', 0, -4.4, -6)]]);
  iss.push([50, 0, [M.blue, G.box(9, .15, 3, 7, -4.4, -20), G.box(9, .15, 3, -7, -4.4, -20)]]);

  return {
    cube: { name: 'CubeSat', score: 50, scale: 2.1, parts: [[10, 1, [M.blue, G.box(3, 3, 3)], [M.steel, G.box(3.3, .3, 3.3, 0, 1.5, 0), G.box(3.3, .3, 3.3, 0, -1.5, 0), G.cyl(.09, 6, 'x', 3, 1.5, 0), G.cyl(.09, 6, 'y', 0, 4, 1)], [M.gold, G.cyl(.7, .5, 'z', 0, 0, 1.6)]]] },
    com: { name: 'Comsat', score: 200, scale: 1.8, parts: [
      [55, 1, [M.gold, G.box(5, 6, 5)], [M.white, G.dish(3, 0, 0, 2.7, Math.PI / 2), G.dish(2, 0, 3.4, 0)], [M.steel, G.cyl(.12, 3, 'z', 0, 0, 4), G.cyl(.3, 1.6, 'y', 0, -3.6, 0, .1)]],
      ...wingPair(M.blue, 4, 16, 5, 22)] },
    nav: { name: 'GPS satellite', score: 250, scale: 1.8, parts: [
      [60, 1, [M.white, G.box(5, 5, 6)], [M.gold, G.box(5.2, 5.2, 1.4, 0, 0, -1)], [M.steel, ...[-1.5, 0, 1.5].flatMap(x => [-1.5, 0, 1.5].map(y => G.cyl(.42, 2.4, 'z', x, y, 4, .3)))]],
      ...wingPair(M.blue, 4, 11, 6.5, 22)] },
    sputnik: { name: 'Sputnik', score: 1000, scale: 2.2, parts: [[24, 1, [M.steel, G.sph(2.6)], [M.dark, new THREE.TorusGeometry(2.62, .1, 8, 40)], [M.steel, ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.CylinderGeometry(.06, .1, 13, 6).translate(0, 6.5, 0).rotateX(Math.PI / 2 - .3).rotateZ(Math.atan2(b, a)).translate(a * 1.4, b * 1.4, 1.2))]]] },
    stage: { name: 'Dead rocket stage', score: 150, scale: 1.9, parts: [[70, 1, [M.white, G.cyl(2.6, 12, 'z')], [M.orange, G.cyl(2.65, 2.4, 'z', 0, 0, -3)], [M.dark, G.cyl(2.65, 1.2, 'z', 0, 0, 5.4)], [M.bell, new THREE.CylinderGeometry(.6, 1.7, 3, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 7.4)]]] },
    spy: { name: 'Spy satellite', score: 400, scale: 1.8, parts: [
      [80, 1, [M.black, G.cyl(3, 9, 'z', 0, 0, 0, 2.4, 8)], [M.dark, G.cyl(3.2, 1, 'z', 0, 0, 3, 3.2, 8), G.box(1, 5, 5, 0, 3, -2)], [M.lens, G.cyl(1.7, .4, 'z', 0, 0, 4.7)]],
      ...wingPair(M.dark, 3.4, 9, 6, 30, 0, -1), ...wingPair(M.red, 3.4, 9, .5, 30, 0, 2.4)] },
    roadster: { name: 'Somebody’s roadster', score: -1500, scale: 2.5, parts: [[30, 1,
      [M.red, G.box(3.6, .9, 8.4), G.box(3.5, .55, 2.6, 0, .6, -2.8), G.box(3.5, .6, 2, 0, .65, 3)],
      [M.black, G.box(2.9, .5, 2.7, 0, .5, .3), ...[[1.8, 2.6], [-1.8, 2.6], [1.8, -2.6], [-1.8, -2.6]].map(([x, z]) => G.cyl(.85, .6, 'x', x, -.45, z))],
      [M.white, G.sph(.5, -.75, 1.75, .7), G.box(.95, 1, .6, -.75, .95, .8)], [M.lamp, G.box(.6, .25, .1, 1.2, .3, -4.25), G.box(.6, .25, .1, -1.2, .3, -4.25)]]] },
    hubble: { name: 'Hubble Space Telescope', score: 3000, scale: 2.9, boss: 1, parts: [
      [1400, 1, [M.silver, G.cyl(2.6, 13, 'z', 0, 0, 1.5, 2.6, 32), G.cyl(3.3, 7, 'z', 0, 0, -7, 3.3, 32)], [M.steel, ...[-3, 0, 3, 6].map(z => G.cyl(2.7, .22, 'z', 0, 0, z, 2.7, 32))], [M.black, G.cyl(2.3, .3, 'z', 0, 0, 8, 2.3, 32)]],
      [60, 0, [M.silver, G.cyl(2.6, .3, 'y', 0, 0, 0, 2.6, 32).rotateX(-.55).translate(0, 4.2, 10)]],
      ...wingPair(M.blue, 5.4, 7.4, 12, 110), ...[1, -1].map(s => [50, 0, [M.steel, G.cyl(.12, 5, 'y', 0, s * 5, -2)], [M.white, G.dish(1.3, 0, s * 7.4, -2, s < 0 ? Math.PI : 0)]])] },
    webb: { name: 'James Webb Space Telescope', score: 5000, scale: .482, boss: 1, parts: [
      [1700, 1, [M.dark, G.box(5, 5, 3, 0, 5, -2.2)], [M.mirror, hexAt(0, 0, 1.6).translate(0, 7, 0)], [M.gold, G.box(4, 4, 4, 0, -5, 0)], [M.dark, G.cyl(.5, 5, 'y', 0, -1, -1)]],
      ...jw.map(([q, r]) => [34, 0, [M.mirror, hexAt(q, r, 1.6).translate(0, 7, Math.hypot(q + r / 2, r) * .12)]]),
      [50, 0, [M.steel, new THREE.CylinderGeometry(.12, .12, 15, 6).rotateX(1.1).translate(0, 11, 7), new THREE.CylinderGeometry(.12, .12, 15, 6).rotateX(2).translate(0, 4, 7)], [M.mirror, G.cyl(1, .3, 'z', 0, 7.4, 13.6)]],
      ...[0, 1, 2, 3].map(i => [130, 0, [M.shield, sheet(1 - i * .04).translate(0, -2 - i * .8, 0)]]),
      [70, 0, [M.blue, G.box(6, .15, 9, 0, -7, -8)]]] },
    iss: { name: 'International Space Station', score: 10000, scale: 1.5, boss: 1, parts: iss },
    pickup: { name: 'Fuel', scale: 1.5, parts: [[1, 1, [M.white, G.sph(2.6)], [M.cyan, new THREE.TorusGeometry(4.6, .22, 10, 48), new THREE.TorusGeometry(2.66, .2, 8, 32).rotateX(Math.PI / 2)]]] }
  };
}

export function buildTargets(M) {
  const out = {};
  for (const [k, d] of Object.entries(defs(M))) {
    const g = new THREE.Group(), parts = [];
    for (const [hp, core, ...mats] of d.parts) {
      const n = new THREE.Group();
      for (const [mat, ...geos] of mats) n.add(new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x)) : geos[0], mat));
      const box = new THREE.Box3().setFromObject(n), c = box.getCenter(new THREE.Vector3());
      // Re-centre so a broken-off part tumbles about its own middle.
      n.children.forEach(m => m.geometry.translate(-c.x, -c.y, -c.z)); n.position.copy(c);
      parts.push({ hp, core, box, c, size: box.getSize(new THREE.Vector3()).length() }); g.add(n);
    }
    const b = new THREE.Box3().setFromObject(g);
    out[k] = { ...d, key: k, proto: g, parts, radius: Math.max(b.min.length(), b.max.length()) * d.scale };
  }
  return out;
}
export function spawnTarget(def, M) {
  const group = def.proto.clone(); group.scale.setScalar(def.scale);
  return { def, group, radius: def.radius, parts: def.parts.map((p, i) => ({ ...p, max: p.hp, node: group.children[i], alive: true })) };
}

/* ---------- Things to take apart, built from named pieces ---------- */
export function stationMaterials(M) {
  // Quilted shielding, handrails, bolts and grime.
  const [sc, g] = paper(1024, 1024), [hc, hg] = paper(1024, 1024), [rc, rg] = paper(512, 512);
  g.fillStyle = '#d9d9d5'; g.fillRect(0, 0, 1024, 1024); hg.fillStyle = '#808080'; hg.fillRect(0, 0, 1024, 1024); rg.fillStyle = 'rgb(0,120,60)'; rg.fillRect(0, 0, 512, 512); blotch(hg, 1024, 1024, 500, 12, 60, .16);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = rnd(196, 232) | 0, X = x * 128, Y = y * 128; g.fillStyle = `rgb(${v},${v - 1},${v - rnd(2, 12) | 0})`; g.fillRect(X + 3, Y + 3, 122, 122); hg.fillStyle = `rgba(255,255,255,${rnd(.08, .3)})`; hg.fillRect(X + 5, Y + 5, 118, 118); rg.fillStyle = `rgb(0,${rnd(80, 170) | 0},${rnd(20, 110) | 0})`; rg.fillRect(X / 2 + 2, Y / 2 + 2, 60, 60);
    if (Math.random() < .3) { const w = rnd(26, 80), h = rnd(20, 70), a = X + rnd(8, 40), b = Y + rnd(8, 40), metal = Math.random() < .5; g.fillStyle = metal ? '#8d9298' : ['#b8a06a', '#6a7078', '#efefec'][Math.random() * 3 | 0]; g.fillRect(a, b, w, h); hg.fillStyle = 'rgba(255,255,255,.55)'; hg.fillRect(a, b, w, h); rg.fillStyle = metal ? 'rgb(0,80,235)' : 'rgb(0,130,30)'; rg.fillRect(a / 2, b / 2, w / 2, h / 2); }
    for (let k = 0; k < 7; k++) for (const e of [8, 119]) { g.fillStyle = 'rgba(52,56,62,.8)'; g.fillRect(X + 10 + k * 17, Y + e, 3, 3); hg.fillStyle = '#fff'; hg.fillRect(X + 10 + k * 17, Y + e, 3, 3); }
  }
  for (let i = 0; i <= 8; i++) { hg.fillStyle = '#000'; hg.fillRect(i * 128 - 2, 0, 4, 1024); hg.fillRect(0, i * 128 - 2, 1024, 4); g.fillStyle = 'rgba(48,50,54,.8)'; g.fillRect(i * 128 - 1.5, 0, 3, 1024); g.fillRect(0, i * 128 - 1.5, 1024, 3); }
  for (const y of [190, 702]) { g.fillStyle = '#c9a03c'; g.fillRect(0, y, 1024, 5); hg.fillStyle = '#fff'; hg.fillRect(0, y, 1024, 5); }
  blotch(g, 1024, 1024, 70, 30, 190, .2, ['96,84,66', '70,72,78', '255,255,255']);
  const skin = texOf(sc, 1), skinN = texOf(normalFrom(hc, 1.7)), skinR = texOf(rc);
  const pv = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b07a3c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { g.fillStyle = `rgb(${rnd(44, 66) | 0},${rnd(52, 70) | 0},${rnd(104, 146) | 0})`; g.fillRect(x * 32 + 2, y * 16 + 2, 28, 12); }
    g.fillStyle = '#d8a45c'; for (let y = 0; y < 16; y += 4) g.fillRect(0, y * 16 - 1, w, 2.5);
  });
  const rd = canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#eef0f1'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,130,140,.55)'; for (let x = 0; x < 16; x++) g.fillRect(x * 8, 0, 1.4, h); g.fillStyle = '#9aa3ab'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 64, w, 5); });
  // Woven outer cloth of the inflatable module: a coarse grid of straps over puffy fabric.
  const [fc, fg] = paper(512, 512), [fh, fhg] = paper(512, 512); fg.fillStyle = '#e6e1d3'; fg.fillRect(0, 0, 512, 512); fhg.fillStyle = '#888'; fhg.fillRect(0, 0, 512, 512); blotch(fhg, 512, 512, 260, 10, 44, .22); blotch(fg, 512, 512, 60, 20, 110, .1, ['150,136,110', '255,255,255']);
  for (let i = 0; i < 16; i++) { const o = i * 32; fg.fillStyle = 'rgba(120,112,94,.55)'; fg.fillRect(o, 0, 5, 512); fg.fillRect(0, o, 512, 5); fhg.fillStyle = 'rgba(0,0,0,.55)'; fhg.fillRect(o, 0, 5, 512); fhg.fillRect(0, o, 512, 5); }
  const [bc, bg] = paper(512, 512); bg.fillStyle = '#0c0c0e'; bg.fillRect(0, 0, 512, 512); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const v = 33 + rnd(-9, 9) | 0; bg.fillStyle = `rgb(${v},${v},${v + 2})`; bg.fillRect(x * 16 + 1, y * 16 + 1, 14.5, 14.5); } const bt = texOf(bc, 1); bt.repeat.set(.25, .25);
  return { ...M,
    cloth: std({ map: texOf(fc, 1), normalMap: texOf(normalFrom(fh, 2.4)), metalness: 0, roughness: .86 }),
    tileB: std({ map: bt, metalness: 0, roughness: .5, side: THREE.DoubleSide }), rail: std({ color: 0xd9a21c, metalness: .3, roughness: .5 }),
    hull: std({ map: skin, normalMap: skinN, roughnessMap: skinR, metalnessMap: skinR, metalness: 1, roughness: 1 }), pv: std({ map: pv, metalness: .35, roughness: .44, side: THREE.DoubleSide, emissive: 0x3a2412, emissiveIntensity: .1 }),
    rad: std({ map: rd, metalness: .1, roughness: .45, side: THREE.DoubleSide }), bar: std({ color: 0xb4b8bd, metalness: .92, roughness: .36 }), window: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 1.2) })
  };
}
const barBetween = (a, b, r = .09) => { const d = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r, r, d.length(), 5, Math.max(1, Math.round(d.length() / 1.5))); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate(...a.clone().add(b).multiplyScalar(.5).toArray()); };
function lattice(x0, x1, h) {
  const out = [], P = (x, y, z) => new THREE.Vector3(x, y, z), n = Math.max(2, Math.round((x1 - x0) / 3.4)), s = (x1 - x0) / n, c = [[-h, -h], [-h, h], [h, h], [h, -h]];
  for (const [y, z] of c) out.push(barBetween(P(x0, y, z), P(x1, y, z), .14));
  for (let i = 0; i <= n; i++) for (let k = 0; k < 4; k++) { const x = x0 + i * s, [y, z] = c[k], [y2, z2] = c[(k + 1) % 4]; out.push(barBetween(P(x, y, z), P(x, y2, z2))); if (i < n) out.push(i % 2 ? barBetween(P(x, y, z), P(x + s, y2, z2), .07) : barBetween(P(x + s, y, z), P(x, y2, z2), .07)); }
  return out;
}
// A smooth body through a list of cross-sections [y, halfWidth, top, bottom], kept to the wanted range of angles.
function loft(secs, x, y, z, from, to, sq = .62) {
  const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], n = 20, sg = v => Math.sign(v) * Math.pow(Math.abs(v), sq);
  secs.forEach(([a, w, up, dn]) => { for (let i = 0; i <= n; i++) { const t = from + (to - from) * i / n, c = sg(Math.cos(t)), s = sg(Math.sin(t)); pos.push(x + c * w, y + a, z - (s > 0 ? s * up : s * dn)); uv.push(i / n, a / 12); } });
  for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < n; i++) { const p = k * (n + 1) + i, q = p + n + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// A flat plate from an outline in the plane of two axes, for wings and fins.
function plate(pts, thick, place) { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: thick, bevelEnabled: true, bevelSize: .12, bevelThickness: .1, bevelSegments: 2 }); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 12, u.getY(i) / 12); return place(g); }
// Everything that has come to visit. `solo` names the one part each piece is attached to.
function visitors(M, add, mod, Y) {
  // Crew Dragon, nose down on top of Harmony.
  { const z = 10.8, y0 = Y + 2.5, lathe = (p, dy) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 36).translate(0, y0 + dy, z);
    add('Dragon capsule', 'module', 9, [[M.white, lathe([[.95, .7], [1.05, .9], [1.35, 2.1], [1.72, 3.6], [1.98, 4.7], [2, 5]], 0)], [M.bar, G.cyl(.95, .8, 'y', 0, y0 + .35, z, .8, 24)], [M.dark, lathe([[2, 5], [1.96, 5.25], [.01, 5.45]], 0), ...[0, 1, 2, 3].map(i => { const a = i * Math.PI / 2 + .5; return G.sph(.24, Math.cos(a) * 1.5, y0 + 2.7, z + Math.sin(a) * 1.5); }), ...[0, 1, 2, 3].map(i => { const a = i * Math.PI / 2 + Math.PI / 4 + .5; return G.box(.62, 1.5, .62, Math.cos(a) * 1.62, y0 + 4, z + Math.sin(a) * 1.62); })]], { solo: 'Harmony node', cyl: { ax: 'y', r: 1.95 } });
    const half = f => new THREE.CylinderGeometry(1.95, 1.95, 3.7, 30, 1, true, f, Math.PI).translate(0, y0 + 7.2, z);
    add('Dragon trunk', 'misc', 3, [[M.white, half(0)], [M.blue, half(Math.PI), ...[0, 1, 2, 3].map(i => G.box(1.2, 2.6, .1, 0, 0, 0).translate(2.4, 0, 0).rotateY(i * Math.PI / 2 + .3).translate(0, y0 + 7.4, z))], [M.dark, G.cyl(1.9, .2, 'y', 0, y0 + 8.9, z, 1.9, 30)]], { solo: 'Dragon capsule' }); }
  // Commercial inflatable module on Tranquility.
  { const x0 = -9, p = [[1.1, 0], [1.3, .5]]; for (let i = 0; i <= 48; i++) { const t = i / 48, end = Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 2.6); p.push([1.3 + (1.62 + .16 * Math.abs(Math.sin(t * Math.PI * 5))) * Math.sqrt(end), .5 + t * 9]); } p.push([.01, 9.9]);
    add('Inflatable habitat', 'module', 8, [[M.cloth, new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 44).rotateZ(Math.PI / 2).translate(x0, Y, -4.2)], [M.bar, G.cyl(1.25, .7, 'x', x0 - .1, Y, -4.2, 1.25, 26), G.cyl(1, .3, 'x', x0 - 10, Y, -4.2, 1, 24)]], { solo: 'Tranquility node', cyl: { ax: 'x', r: 3 } }); }
}
// The crew Starship: the same V3 as yours with a big window in the nose, cut into sections that can part. It is built where it docks,
// standing on its nose above Zarya.
const SHIP = { z: -13.3, foot: -6.4 + 4.3, turn: 3.6 }, place = g => g.rotateX(Math.PI).rotateY(SHIP.turn).translate(0, SHIP.foot + 52, SHIP.z);
export const shipPoint = (t, y, out = 0) => { const a = t * Math.PI / 180, r = shipRadius(y) + out; return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r).applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI).applyAxisAngle(new THREE.Vector3(0, 1, 0), SHIP.turn).add(new THREE.Vector3(0, SHIP.foot + 52, SHIP.z)); };
let cabin; // the lit decks behind the glass, painted once
function cabinTex() {
  if (cabin) return cabin; const W = 1024, H = 640, [c, g] = paper(W, H); const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#2b2a2c'); q.addColorStop(1, '#51463a'); g.fillStyle = q; g.fillRect(0, 0, W, H);
  for (const [y, h] of [[0, 190], [200, 205], [415, 225]]) {  // three decks, each with a strip of light in its ceiling
    const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, '#ffe9c4'); l.addColorStop(.16, '#c79a62'); l.addColorStop(.7, '#6a4d33'); l.addColorStop(1, '#3a2c22'); g.fillStyle = l; g.fillRect(0, y, W, h); g.fillStyle = '#fff6e0'; g.fillRect(0, y, W, 9); g.fillStyle = '#17181a'; g.fillRect(0, y + h, W, 12);
    for (let x = rnd(10, 60); x < W; x += rnd(70, 150)) { const k = Math.random(), w = rnd(26, 70); if (k < .35) { g.fillStyle = '#2c3a4e'; g.fillRect(x, y + h * .35, w, h * .3); g.fillStyle = '#9fd0ff'; g.fillRect(x + 4, y + h * .38, w - 8, h * .22); } else if (k < .6) { g.fillStyle = '#3f6b3a'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x + rnd(0, w), y + h * rnd(.62, .9), rnd(8, 18), 0, 7); g.fill(); } } else { g.fillStyle = '#4b3a2e'; g.fillRect(x, y + h * .66, w, h * .34); } }
    for (let i = 0; i < 3; i++) { const x = rnd(60, W - 60), b = y + h * rnd(.45, .62), a = rnd(-.7, .7); g.save(); g.translate(x, b); g.rotate(a); g.fillStyle = '#15171c'; g.beginPath(); g.arc(0, -34, 13, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, 6, 15, 30, 0, 0, 7); g.fill(); g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = '#15171c'; g.beginPath(); g.moveTo(-10, -12); g.lineTo(-34, -34); g.moveTo(10, -12); g.lineTo(32, 6); g.moveTo(-6, 30); g.lineTo(-14, 62); g.moveTo(6, 30); g.lineTo(20, 58); g.stroke(); g.restore(); }  // people floating at the glass
  }
  const t = texOf(c, 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return cabin = t;
}
const WIN = [40.9, 48.4], HALF = 52;
function crewWindow(M) {
  const [a, b] = WIN, half = y => HALF - 9 * ((y - a) / (b - a)) ** 2, n = 16, m = 40, pos = [], uv = [], idx = [], P = (t, y, out) => { const k = t * Math.PI / 180, r = shipRadius(y) + out; return new THREE.Vector3(Math.sin(k) * r, y, Math.cos(k) * r); };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) { const y = a + (b - a) * j / n, t = (i / m * 2 - 1) * half(y); pos.push(...P(t, y, .05).toArray()); uv.push(i / m, j / n); } for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const o = j * (m + 1) + i; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
  const glass = new THREE.BufferGeometry(); glass.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); glass.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); glass.setIndex(idx); glass.computeVertexNormals();
  const bars = [], line = (f, r) => { for (let i = 0; i < 14; i++) bars.push(barBetween(f(i / 14), f((i + 1) / 14), r)); }; for (let k = 0; k <= 7; k++) line(u => { const y = a + (b - a) * u; return P((k / 7 * 2 - 1) * half(y), y, .09); }, k % 7 ? .075 : .17); for (let k = 0; k <= 4; k++) line(u => { const y = a + (b - a) * k / 4; return P((u * 2 - 1) * half(y), y, .09); }, k % 4 ? .075 : .17);
  M.crewGlass ??= std({ color: 0x0c1016, roughness: .07, metalness: .55, emissive: 0xffffff, emissiveMap: cabinTex(), emissiveIntensity: .85, side: THREE.DoubleSide });
  // The door the astronauts use, with handrails and a lamp on either side.
  const out = (g, t, y, o) => g.translate(0, 0, shipRadius(y) + o).rotateY(t * Math.PI / 180).translate(0, y, 0);
  return [[M.crewGlass, glass], [M.bar, ...bars, ...[-1, 1].map(s => out(G.cyl(.045, 2.6, 'y', s * 1.15, 0, .14, .045, 8), 0, HATCH, 0)), out(G.box(1.9, .12, .16, 0, 1.18, 0), 0, HATCH, .05), out(G.box(1.9, .12, .16, 0, -1.18, 0), 0, HATCH, .05), ...[-.95, .95].map(x => out(G.box(.12, 2.4, .16, x, 0, 0), 0, HATCH, .02))], [M.hatch ??= std({ color: 0x08090b, roughness: 1, metalness: 0 }), out(G.box(1.8, 2.3, .06, 0, 0, 0), 0, HATCH, .06)], [M.window, ...[-1.5, 1.5].map(x => out(G.box(.22, .22, .1, x, 1, 0), 0, HATCH, -.12))]];
}
const HATCH = 38.1;
// Where the spacewalkers go: [angle from the steel side, height]. Their lines run back to the door.
export const shipSpots = () => [[-4, 44.6], [-46, 39.2], [34, 36.2]].map(([t, y]) => { const p = shipPoint(t, y, 1.15), n = shipPoint(t, y, 2.15).sub(p); return { at: p, n: n.normalize(), hook: shipPoint(0, HATCH, .1), door: shipPoint(0, HATCH, .8) }; });
// The shuttle's two come out of the airlock at the front of the bay and float along its right-hand side, clear of the arm and of Hubble.
export const bayPosts = () => [[.5, 6.2, 3.8], [-5, 6.7, 4.2]].map(([s, x, h]) => { const { y0, z0 } = BAY(-6.4), W = (x, s, h) => new THREE.Vector3(x, y0 + s, z0 - h); return { at: W(x, s, h), n: new THREE.Vector3(1, 0, 0), top: new THREE.Vector3(0, 0, -1), hook: W(2.55, s + 3.5, 1.1), door: W(.7, 7.2, 1.5), nasa: true }; });
export const shipTail = () => shipPoint(0, 0).setX(0).setZ(SHIP.z);
function starshipParts(M) {
  const P = [], add = (name, kind, mass, mats, o = {}) => P.push({ name, kind, mass, mats, ...o }), Y = -6.4, z = SHIP.z, at = place, cyl = { ax: 'y', r: 4.5 }, all = [...fittings().filter(f => !(f[0] === 'dark' && f[2] === 41)), ...engines()], done = new Set(), skin = new Tiles(M.shipSkin, M.shipCovered).skin, fit = { ...M.shipMats, steel: M.dullSteel ??= Object.assign(M.shipSteel.clone(), { roughness: .68 }) }; skin.roughness = 1.8;  // a duller, more brushed steel, so that the sun's glint doesn't drown the window
  add('Docking port', 'truss', 3, [[M.bar, G.cyl(.9, 2, 'y', 0, Y + 3.1, z, .9, 20)], [M.gold, G.cyl(1.25, .8, 'y', 0, Y + 4.3, z, 1.25, 24)]]);
  const flaps = {}, sect = (name, kind, mass, a, b, solo, extra = []) => {
    const m = {}; for (const f of all) if (!done.has(f) && f[2] >= a && f[2] < b) { done.add(f); const g = f[1]; g.computeBoundingBox(); const bb = g.boundingBox, w = Math.max(bb.max.x, -bb.min.x); (w > 7 ? ((flaps[name] ??= {})[bb.max.x > 7 ? 1 : -1] ??= []) : (m[f[0]] ??= [])).push(w > 7 ? [fit[f[0]], at(g)] : at(g)); }
    add(name, kind, mass, [[skin, at(skinPiece(a, Math.min(b, 51.6)))], ...Object.entries(m).map(([k, g]) => [fit[k], ...g]), ...extra], { solo, cyl });
    for (const p of Object.values(flaps[name] || {})) add('Starship flap', 'fin', 3, p, { solo: name });
  };
  sect('Starship cabin', 'module', 22, 34, 52, 'Docking port', [[M.bar, at(G.cyl(1.5, 1.4, 'y', 0, 51, 0, 1.5, 24))], ...crewWindow(M).map(([k, ...g]) => [k, ...g.map(at)])]);
  sect('Starship methane tank', 'tank', 20, 21, 34, 'Starship cabin'); sect('Starship oxygen tank', 'tank', 24, 8, 21, 'Starship methane tank'); sect('Starship engines', 'tube', 26, 0, 8, 'Starship oxygen tank'); return P;
}
// The shuttle, with a laboratory and docking tunnel for the station, or on its own with Hubble lying in the bay, mirror end to the tail.
function shuttleParts(M, { dock }) {
  const P = [], add = (name, kind, mass, mats, o = {}) => P.push({ name, kind, mass, mats, ...o }), Y = -6.4; shuttle(M, add, Y, !dock); if (dock) return P;
  const { y0, z0 } = BAY(Y), at = g => g.rotateX(-Math.PI / 2).translate(0, y0 - 2.6, z0), p3 = (x, y, z) => new THREE.Vector3(x, z + y0 - 2.6, z0 - y), n = new THREE.Vector3(-.6, 0, -.8), H = hubbleParts(M, true);
  for (const o of H) { o.mats = o.mats.map(([m, ...g]) => [m, ...g.map(at)]); if (o.cyl) o.cyl = { ax: 'y', r: o.cyl.r }; Object.assign(o, { cargo: 1, group: 'cargo', axis: o.name === 'Antenna' ? 'z' : 'x', hinge: p3(0, 1.6, 7.1) }); }
  const mid = H.find(o => o.name === 'Lower tube'); mid.mats.push([M.bar, new THREE.CylinderGeometry(.2, .2, .3, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)).translate(...p3(0, 0, 1).addScaledVector(n, 1.65).toArray())]); H.sort((a, b) => (b === mid) - (a === mid)); Object.assign(mid, { grab: p3(0, 0, 1).addScaledVector(n, 1.8), grabN: n }); return [...P, ...H];
}
function issParts(M) {
  const P = [], add = (name, kind, mass, mats, o = {}) => P.push({ name, kind, mass, mats, ...o });
  // Truss, with equipment boxes inside the lattice.
  const T = [['S0 truss', -7, 7], ['S1 truss', 7, 21], ['P1 truss', -21, -7], ['S3 truss', 21, 35], ['P3 truss', -35, -21], ['S6 truss', 35, 50], ['P6 truss', -50, -35]];
  for (const [n, a, b] of T) { const eq = []; for (let x = a + 2; x < b - 1; x += 3.1) eq.push(G.box(rnd(1.3, 2.4), rnd(1, 2), rnd(1, 2.2), x, rnd(-.6, .6), rnd(-.5, .5))); add(n, 'truss', 13, [[M.bar, ...lattice(a, b, 2)], [M.silver, ...eq], [M.white, G.box((b - a) * .5, .25, 2.2, (a + b) / 2, 1.95, 0)]]); }
  // Eight wings, each in four sections so they can be cut anywhere.
  let w = 0; for (const x of [29, 44, -29, -44]) for (const d of [1, -1]) {
    w++; const len = 8, tag = `Solar wing ${w}`;
    add('Wing gimbal', 'misc', 1.2, [[M.bar, G.cyl(.7, 2.4, 'y', x, d * 3.1, 0)], [M.gold, G.box(4.4, .7, 1.2, x, d * 4, 0)]]);
    for (let i = 0; i < 4; i++) { const y = d * (4.5 + len * (i + .5)); add(tag, 'wing', .45, [[M.pv, G.box(4.9, len - .12, .07, x - 3.1, y, 0), G.box(4.9, len - .12, .07, x + 3.1, y, 0)], [M.bar, G.cyl(.32, len, 'y', x, y, 0, .32, 6), G.box(11.2, .14, .16, x, y + d * len / 2 - d * .1, 0)]], { wing: tag, s: (i + .5) / 4, span: 32, dir: d }); }
  }
  for (const s of [1, -1]) for (const o of [-3.7, 0, 3.7]) for (let i = 0; i < 2; i++) add('Radiator', 'rad', .6, [[M.rad, G.box(3.3, .16, 10.8, s * 14 + o, -2.4, -(7.8 + 11 * i))], [M.bar, G.cyl(.14, 10.8, 'z', s * 14 + o, -2.6, -(7.8 + 11 * i), .14, 6)]]);
  add('Radiator boom', 'misc', 1.5, [[M.bar, G.box(12, .7, .9, 14, -2.3, -2.1)]]); add('Radiator boom', 'misc', 1.5, [[M.bar, G.box(12, .7, .9, -14, -2.3, -2.1)]]);
  // Pressurised modules: domed ends, bands and hatches.
  const Y = -6.4, can = (ax, r, len, x, y, z) => { const e = Math.min(1.1, len * .16), at = k => ax === 'x' ? [x + k, y, z] : ax === 'y' ? [x, y + k, z] : [x, y, z + k], m = (len - 2 * e) / 2;
    const rails = []; if (r > 1.6) for (const q of [.8, 2.35, 3.95, 5.5]) for (const h of [-.25, .25]) { const a = Math.cos(q) * (r + .17), b = Math.sin(q) * (r + .17), L = len * .36, c = at(h * len * .9), i = ax === 'x' ? [0, a, b] : ax === 'y' ? [a, 0, b] : [a, b, 0]; rails.push(G.cyl(.045, L, ax, c[0] + i[0], c[1] + i[1], c[2] + i[2], .045, 5)); }
    return [...(rails.length ? [[M.rail, ...rails]] : []), [M.hull, G.cyl(r, len - 2 * e, ax, x, y, z, r, 32)], [M.silver, G.cyl(r, e, ax, ...at(m + e / 2), r * .62, 28), G.cyl(r * .62, e, ax, ...at(-m - e / 2), r, 28)], [M.bar, ...[-m, -m / 3, m / 3, m].map(k => G.cyl(r + .06, .16, ax, ...at(k), r + .06, 28))]]; };
  const mod = (name, mass, ax, r, len, x, y, z, extra = []) => { const c = can(ax, r, len, x, y, z); for (const [m, ...g] of extra) c.push([m, ...g]); add(name, 'module', mass, c, { cyl: { ax, r } }); };
  add('Truss mount', 'truss', 3, [[M.bar, G.box(2.4, 2.6, 2.4, 0, -3.2, 3), ...[[-1.8, 1], [1.8, 1], [-1.8, 5], [1.8, 5]].map(([x, z]) => G.cyl(.12, 2.8, 'y', x, -3.2, z, .12, 6))]]);
  mod('Destiny lab', 14, 'z', 2.2, 8.6, 0, Y, 3); mod('Unity node', 11, 'z', 2.2, 5.8, 0, Y, -4.2);
  mod('Zarya module', 19, 'z', 2.05, 12.4, 0, Y, -13.3); add('Zarya panels', 'wing', .5, [[M.blue, G.box(6.6, .1, 3, 5.6, Y, -13), G.box(6.6, .1, 3, -5.6, Y, -13)]]);
  mod('Zvezda module', 19, 'z', 2.05, 12.8, 0, Y, -25.9); add('Zvezda panels', 'wing', .6, [[M.blue, G.box(10, .1, 3, 7.3, Y, -27), G.box(10, .1, 3, -7.3, Y, -27)]]);
  visitors(M, add, mod, Y);
  mod('Progress cargo ship', 7, 'z', 1.35, 7, 0, Y, -35.8);
  mod('Harmony node', 14, 'z', 2.2, 7, 0, Y, 10.8); mod('Columbus lab', 11, 'x', 2.2, 6.8, 5.6, Y, 11); mod('Kibo lab', 15, 'x', 2.2, 11, -7.7, Y, 11);
  add('Kibo porch', 'misc', 4, [[M.gold, G.box(5, 3.4, 4.4, -15.9, Y, 11)], [M.dark, G.box(5.2, .3, 4.6, -15.9, Y + 1.7, 11)]]);
  mod('Kibo locker', 5, 'y', 2.1, 4, -8, Y + 4.2, 11); mod('Quest airlock', 6, 'x', 1.9, 5.4, 4.9, Y, -4.2); mod('Tranquility node', 12, 'x', 2.2, 6.6, -5.5, Y, -4.2);
  add('Cupola', 'misc', 1.8, [[M.silver, G.cyl(1.5, 1.3, 'y', -5.5, Y - 2.8, -4.2, .95, 7)], [M.window, G.cyl(.9, .12, 'y', -5.5, Y - 3.5, -4.2, .9, 7)]]);
  mod('Permanent storeroom', 9, 'y', 2.1, 6, 0, Y - 5.2, 3.4);
  // Robot arm, folded up from the truss: two booms, fat joints and a grapple hand.
  add('Robot arm', 'misc', 1, [[M.white, G.cyl(.19, 6.6, 'y', 10, 5.5, 1.4, .19, 14)], [M.bar, G.box(1.3, .5, 1.1, 10, 2.1, 1.4), G.cyl(.36, .9, 'x', 10, 2.7, 1.4, .36, 16), G.cyl(.34, 1.1, 'z', 10, 8.8, 1.4, .34, 16)]], { solo: 'S1 truss' });
  add('Robot arm', 'misc', .8, [[M.white, G.cyl(.18, 6.8, 'x', 13.6, 8.8, 1.9, .18, 14)], [M.bar, G.cyl(.32, 1, 'y', 17.1, 8.8, 1.9, .32, 16), G.cyl(.22, .9, 'x', 17.8, 8.8, 1.9, .3, 16)], [M.gold, G.box(.5, .5, .5, 13.6, 9.15, 1.9)]], { solo: 'Robot arm' });
  // Rassvet and a Soyuz under Zarya.
  mod('Rassvet module', 6, 'y', 1.15, 6, 0, Y - 5, -11);
  { const z = -11, y = Y - 8, lathe = p => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 28).translate(0, y, z);
    add('Soyuz', 'module', 7, [[M.cloth, lathe([[1.36, -7], [1.36, -4.7], [1.08, -4.5], [1.02, -4.3], [.95, -2.75], [.7, -2.6]]), G.sph(1.12, 0, y - 1.45, z)], [M.dark, G.cyl(1.37, .12, 'y', 0, y - 4.75, z, 1.37, 28), G.cyl(.55, .5, 'y', 0, y - .3, z, .55, 20)], [M.bell, G.cyl(.5, .7, 'y', 0, y - 7.3, z, .22, 18)], [M.window, G.cyl(.18, .06, 'z', 0, y - 1.5, z + 1.12, .18, 12)]], { solo: 'Rassvet module', cyl: { ax: 'y', r: 1.3 } });
    for (const s of [1, -1]) add('Soyuz panel', 'wing', .15, [[M.pv, G.box(3.7, 1.3, .06, s * 3.4, y - 5.9, z)], [M.bar, G.cyl(.06, 4, 'x', s * 3, y - 5.2, z, .06, 6)]], { solo: 'Soyuz' }); }
  for (const x of [-20, 20]) add('Antenna', 'misc', .4, [[M.bar, G.cyl(.1, 3, 'y', x, 3.6, 0, .1, 6)], [M.white, G.dish(1.5, x, 5, 0)]]);
  return P;
}
// Hubble in sections, so it can snap along its length. Real metres.
function hubbleParts(M, shut) {
  const P = [], add = (name, kind, mass, mats, o = {}) => P.push({ name, kind, mass, mats, ...o });
  const sec = (name, mass, r, z0, z1, extra = []) => { const n = Math.round((z1 - z0) / .9), c = [[M.silver, G.cyl(r, z1 - z0, 'z', 0, 0, (z0 + z1) / 2, r, 40)], [M.bar, ...Array.from({ length: n + 1 }, (_, i) => G.cyl(r + .03, .07, 'z', 0, 0, z0 + (z1 - z0) * i / n, r + .03, 40)), ...[0, 1, 2, 3].map(i => G.box(.07, .07, z1 - z0, Math.cos(i * 1.57 + .4) * r, Math.sin(i * 1.57 + .4) * r, (z0 + z1) / 2))], ...extra]; add(name, 'tube', mass, c, { cyl: { ax: 'z', r } }); };
  sec('Instrument bay', 9, 2.13, -6.6, -3.2, [[M.gold, G.box(1.2, .8, 1.4, 0, 2, -4.8), G.box(1.2, .8, 1.4, 0, -2, -4.8)]]); sec('Main mirror section', 8, 2.13, -3.2, -.4, [[M.white, G.box(1, .5, 1, 1.9, .6, -1.8), G.box(1, .5, 1, -1.9, .6, -1.8)]]);
  sec('Lower tube', 4, 1.55, -.4, 2.2); sec('Middle tube', 3, 1.55, 2.2, 4.6); sec('Light shield', 2.5, 1.55, 4.6, 7, [[M.black, G.cyl(1.4, .1, 'z', 0, 0, 7, 1.4, 32)]]);
  add('Aperture door', 'misc', .6, [[M.silver, shut ? G.cyl(1.6, .16, 'z', 0, 0, 7.12, 1.6, 32) : G.cyl(1.6, .16, 'y', 0, 0, 0, 1.6, 32).rotateX(-.6).translate(0, 2.4, 8.1)]]);
  for (const s of [1, -1]) {
    add('Array boom', 'misc', .4, [[M.bar, G.cyl(.09, 1.9, 'x', s * 2.4, 0, .9, .09, 8)]]);
    for (let i = 0; i < 3; i++) add('Solar array', 'wing', .25, [[M.blue, G.box(2.4, .05, 2.3, s * 4.6, 0, .9 + (i - 1) * 2.36)], [M.bar, G.box(2.46, .1, .08, s * 4.6, 0, .9 + (i - 1) * 2.36 - 1.16), G.box(.08, .1, 2.36, s * 3.4, 0, .9 + (i - 1) * 2.36)]]);
    add('Antenna', 'misc', .3, [[M.bar, G.cyl(.05, 2.6, 'y', 0, s * 2.8, .4, .05, 6)], [M.white, G.dish(.66, 0, s * 4.1, .4, s < 0 ? Math.PI : 0)]]);
  }
  return P;
}
const NAMES = {
  webb: [['Spacecraft bus', 'truss', 9], ...Array(18).fill(['Gold mirror', 'mirror', .5]), ['Secondary mirror', 'misc', .6], ...Array(4).fill(['Sunshield', 'wing', 1]), ['Solar array', 'wing', .7]]
};
// Returns fresh parts, centred on their own middles, ready for the physics.
export function buildObject(which, DEF, MS, how = {}) {
  const finish = (n, o) => {
    const box = new THREE.Box3().setFromObject(n), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(.5); h.max(new THREE.Vector3(.12, .12, .12));
    n.children.forEach(m => m.geometry.translate(-c.x, -c.y, -c.z)); const fine = /^(Shuttle|Payload bay door|Starship|Docking port|Dragon|Neutron|Hungry|Satellite dispenser)/.test(o.name);  // hit on their true outline
    return { ...o, node: n, c, h, fine, guts: /^Shuttle (cabin|engines)/.test(o.name) ? 2 : 0 };
  };
  const k = 1; if (which !== 'webb') return ({ iss: issParts, hubble: hubbleParts, neutron: neutronParts, shuttle: shuttleParts, starship: starshipParts })[which](MS, how).map(({ mats, ...o }) => {
    const n = new THREE.Group(); for (const [mat, ...geos] of mats) n.add(new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x)) : geos[0], mat)); n.children.forEach(m => m.geometry.scale(k, k, k)); if (o.cyl) o.cyl = { ax: o.cyl.ax, r: o.cyl.r * k }; if (o.span) o.span *= k; return finish(n, o);
  });
  const d = DEF[which]; return d.parts.map((p, i) => {
    const n = new THREE.Group(); for (const m of d.proto.children[i].children) { const g = m.geometry.clone().translate(p.c.x, p.c.y, p.c.z).scale(d.scale, d.scale, d.scale); n.add(new THREE.Mesh(g, m.material)); }
    const [name, kind, mass] = NAMES[which][i]; return finish(n, { name, kind, mass: mass * 3 });
  });
}

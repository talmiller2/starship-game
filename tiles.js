// The heat shield as separate tiles. Each hexagon painted on a Starship can be knocked off, which shows the bare steel it was pinned to.
import * as THREE from 'three';
export const PW = 2048, PH = 4096, HEX = 10.4, TALL = 52;
const DX = HEX * 1.732, SY = (PH / TALL) / (PW / (2 * Math.PI * 4.5)), DY = HEX * 1.5 * SY, COLS = 128, ROWS = 256, rnd = (a, b) => a + Math.random() * (b - a);
export const GRID = { DX, DY, SY };

// One ship's worth of missing tiles, and the skin that shows them.
export class Tiles {
  constructor(skin, covered) {
    this.covered = covered; this.data = new Uint8Array(COLS * ROWS); this.map = new THREE.DataTexture(this.data, COLS, ROWS, THREE.RedFormat); this.map.needsUpdate = true; this.lost = 0;
    const m = this.skin = skin.clone(); m.userData = { tiles: this }; m.onBeforeCompile = s => {
      s.uniforms.tileGone = { value: this.map };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tileGone;\nfloat bare = 0.;')
        .replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 P = vec2(fract(vMapUv.x) * ${PW}., (1. - vMapUv.y) * ${PH}.), id = vec2(0.), off = vec2(0.); float near = 1e9, j0 = floor(P.y / ${DY.toFixed(4)});
  for (float j = 0.; j < 2.; j++) { float r = j0 + j, o = mod(r, 2.) * ${(DX / 2).toFixed(4)}, c = floor((P.x - o) / ${DX.toFixed(4)} + .5); vec2 d = vec2(P.x - c * ${DX.toFixed(4)} - o, (P.y - r * ${DY.toFixed(4)}) / ${SY.toFixed(4)}); float l = dot(d, d); if (l < near) { near = l; id = vec2(c, r); off = d; } }
  if (texture2D(tileGone, (id + .5) / vec2(${COLS}., ${ROWS}.)).r > .5 && texture2D(metalnessMap, vMetalnessMapUv).b < .5) {
    bare = 1.; float r = sqrt(near), g = fract(sin(dot(floor(P * vec2(.12, 1.7)), vec2(12.9898, 78.233))) * 43758.5453), pin = min(min(length(off - vec2(0., 5.)), length(off - vec2(4.4, -2.6))), length(off + vec2(4.4, 2.6)));
    diffuseColor.rgb = vec3(.6, .61, .63) * (.86 + .2 * g) * mix(.62, 1., 1. - smoothstep(7.4, 9.6, r)); if (pin < 1.) diffuseColor.rgb *= .35; } }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .4, bare);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .92, bare);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, bare * .85));');
    }; m.customProgramCacheKey = () => 'tiles';
  }
  toJSON() { return 0; }  // materials copy their notes as text
  reset() { if (this.lost) { this.data.fill(0); this.map.needsUpdate = true; } this.lost = 0; }
  // Knock off tiles around a spot given in the skin's own coordinates (u round the hull, v up it). `R` is in metres. Calls back with each
  // tile that comes away, as an offset in metres from the middle.
  strip(u, v, R, share = 1, each) {
    const x = ((u % 1) + 1) % 1 * PW, y = (1 - v) * PH, k = PW / (2 * Math.PI * 4.5), rx = R * k, ry = rx * SY, seed = rnd(0, 9); let n = 0;
    for (let j = Math.max(0, Math.floor((y - ry) / DY)); j <= Math.min(ROWS - 1, (y + ry) / DY); j++) for (let i = Math.floor((x - rx) / DX); i <= (x + rx) / DX; i++) {
      const X = i * DX + (j % 2) * DX / 2, dx = (X - x) / k, dy = (j * DY - y) / k / SY, w = Math.atan2(dy, dx), edge = R * (.7 + .2 * Math.sin(3 * w + seed) + .14 * Math.sin(7 * w - seed)), q = Math.hypot(dx, dy) / edge; if (q > 1.35 || Math.random() > share * (q < .8 ? 1 : 1.35 - q)) continue;
      const c = ((i % 114) + 114) % 114, o = j * COLS + c; if (this.data[o] || !this.covered(((X / PW * 360) + 360) % 360, (1 - j * DY / PH) * TALL)) continue; this.data[o] = 255; this.lost++; n++; each?.(dx, -dy);
    }
    if (n) this.map.needsUpdate = true; return n;
  }
}

// Loose tiles, tumbling away: black glass on the face, white silica where they broke.
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3();
export class LooseTiles {
  constructor(scene, n = 300) {
    const std = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r }); this.n = n; this.i = 0; this.live = false; this.d = Array.from({ length: n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(), w: 0, t: 0 }));
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.21, .21, .075, 6), [std(0xcfccc4, .9), std(0x1b1b1d, .45), std(0xb9b5ab, .95)], n); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.clear(); scene.add(this.mesh);
  }
  clear() { m4.makeScale(0, 0, 0); this.d.forEach((o, i) => { o.life = 0; this.mesh.setMatrixAt(i, m4); }); this.mesh.instanceMatrix.needsUpdate = true; this.live = false; }
  add(p, v, n, speed) { const o = this.d[this.i = (this.i + 1) % this.n]; o.life = rnd(6, 13); o.p.copy(p); o.v.randomDirection().multiplyScalar(.45).add(n).multiplyScalar(speed * rnd(.25, 1)).add(v); o.ax.randomDirection(); o.w = rnd(.8, 7); o.t = rnd(0, 6); this.live = true; }
  update(dt) {
    if (!this.live) return; let any = false; this.d.forEach((o, i) => { if (o.life <= 0) return; any = true; o.life -= dt; o.p.addScaledVector(o.v, dt); o.t += o.w * dt; this.mesh.setMatrixAt(i, m4.compose(o.p, q.setFromAxisAngle(o.ax, o.t), s3.setScalar(o.life <= 0 ? 0 : Math.min(1, o.life)))); });
    this.live = any; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Particles, shards, beams and engine plume.
import * as THREE from 'three';
const v = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), s3 = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor(scene, n, map, additive) {
    this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n);
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    this.a = new Float32Array(n); this.s0 = new Float32Array(n); this.gr = new Float32Array(n); this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('siz', new THREE.BufferAttribute(this.s, 1));
    this.uH = { value: 800 };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: map }, uH: this.uH },
      vertexShader: `attribute vec4 col; attribute float siz; varying vec4 c; uniform float uH;
        // A burnt-out particle goes off the screen: graphics chips draw a point of size zero as one pixel, which would hang in space for good.
        void main(){ c=col; if(siz<=0.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
          vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(siz*uH/max(1.,-m.z),1.,420.); }`,
      fragmentShader: `uniform sampler2D map; varying vec4 c; void main(){ float a=texture2D(map,gl_PointCoord).a; gl_FragColor=vec4(c.rgb,c.a*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  clear() { this.life.fill(0); this.s.fill(0); this.c.fill(0); }
  emit(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a = 1, drag = 0) {
    const i = this.i = (this.i + 1) % this.n, k = i * 3, c = i * 4;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.life[i] = this.max[i] = life; this.s0[i] = size; this.gr[i] = grow; this.a[i] = a; this.drag[i] = drag;
    this.c[c] = r; this.c[c + 1] = g; this.c[c + 2] = b; this.c[c + 3] = a; this.s[i] = size;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3, t = (this.life[i] -= dt) / this.max[i];
      if (t <= 0) { this.s[i] = this.c[i * 4 + 3] = 0; continue; }
      const d = 1 - Math.min(.9, this.drag[i] * dt);
      for (let j = 0; j < 3; j++) { this.v[k + j] *= d; this.p[k + j] += this.v[k + j] * dt; }
      this.s[i] = this.s0[i] + this.gr[i] * (1 - t); this.c[i * 4 + 3] = this.a[i] * Math.min(1, t * 1.6) * (this.twinkle ? .15 + .85 * Math.abs(Math.sin(this.life[i] * 9 + i)) ** 5 : 1);
    }
    for (const n of ['position', 'col', 'siz']) this.mesh.geometry.attributes[n].needsUpdate = true;
  }
}

// Tumbling metal scraps.
const METAL = ['#dfe4ea', '#e0a040', '#20386f', '#8f959c'], chip = new THREE.Color();
export class Shards {
  constructor(scene, n) {
    this.n = n; this.i = 0; this.d = Array.from({ length: n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(), w: 0, s: 1 }));
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .16, 1.7), new THREE.MeshStandardMaterial({ metalness: .9, roughness: .3 }), n);
    this.mesh.frustumCulled = false; const c = new THREE.Color();
    for (let i = 0; i < n; i++) { this.mesh.setColorAt(i, c.set(METAL[i % 4])); this.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
    scene.add(this.mesh);
  }
  clear() { for (const o of this.d) o.life = Math.min(o.life, 0); }
  burst(p, base, n, speed, size, tint = METAL) {
    this.mesh.instanceColor.needsUpdate = true;
    for (let k = 0; k < n; k++) {
      const o = this.d[this.i = (this.i + 1) % this.n]; o.life = rnd(1.5, 4); o.p.copy(p); o.v.randomDirection().multiplyScalar(rnd(.25, 1) * speed).add(base);
      o.ax.randomDirection(); o.w = rnd(2, 14); o.s = rnd(.35, 1.2) * size; o.t = rnd(0, 6); this.mesh.setColorAt(this.i, chip.set(tint[Math.random() * tint.length | 0]));
    }
  }
  update(dt) {
    this.d.forEach((o, i) => {
      if (o.life <= -1) return;
      o.life -= dt; o.p.addScaledVector(o.v, dt); o.t = (o.t || 0) + o.w * dt;
      const s = o.life <= 0 ? 0 : o.s * Math.min(1, o.life * 2); if (o.life <= 0) o.life = -1;
      this.mesh.setMatrixAt(i, m4.compose(o.p, q.setFromAxisAngle(o.ax, o.t), s3.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Rings {
  constructor(scene, n = 8) {
    this.r = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(.965, 1, 96), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m); return { m, t: 1, size: 1 };
    }); this.i = 0;
  }
  clear() { for (const r of this.r) r.m.visible = false; }
  fire(p, size, color, k = 2) { const r = this.r[this.i = (this.i + 1) % this.r.length]; r.t = 0; r.size = size; r.m.position.copy(p); r.m.material.color.set(color).multiplyScalar(k); r.m.visible = true; r.m.rotation.set(rnd(-1, 1), rnd(-1, 1), 0); }
  update(dt) { for (const r of this.r) if (r.m.visible) { r.t += dt * 1.5; if (r.t >= 1) { r.m.visible = false; continue; } r.m.scale.setScalar(r.size * (1 - (1 - r.t) ** 3)); r.m.material.opacity = (1 - r.t) ** 2; } }
}

export class Beam {
  constructor(scene) { this.m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.m.visible = false; this.m.frustumCulled = false; scene.add(this.m); }
  set(a, b, w, color, k, op) { this.m.visible = true; this.m.position.copy(a).add(b).multiplyScalar(.5); this.m.scale.set(w, w, a.distanceTo(b)); this.m.lookAt(b); this.m.material.color.set(color).multiplyScalar(k); this.m.material.opacity = op; }
  hide() { this.m.visible = false; }
}

// Gas leaving a nozzle into vacuum. Nested soft cones along +z; every value is clamped,
// because one bad pixel here gets smeared across the whole screen by the glow filter.
function gasCones(noise, layers) {
  const g = new THREE.Group(), us = [];
  for (const L of layers) {
    const u = { uT: { value: 0 }, uP: { value: 0 }, noise: { value: noise }, k: { value: L.k }, a: { value: new THREE.Color(L.a) }, b: { value: new THREE.Color(L.b) }, fall: { value: L.fall }, streak: { value: L.streak }, soft: { value: L.soft ?? 1.8 }, beads: { value: L.beads || 0 } };
    us.push(u); const pts = [];
    for (let i = 0; i <= (L.beads ? 72 : 20); i++) { const t = i / (L.beads ? 72 : 20); pts.push(new THREE.Vector2(L.r0 + (L.r1 - L.r0) * Math.pow(t, L.bend ?? .8), L.len * t)); if (L.beads) pts.at(-1).x *= 1 - .34 * Math.cos(6.2832 * t * L.beads) * (1 - t); }
    const geo = new THREE.LatheGeometry(pts, 48).rotateX(Math.PI / 2);
    for (const [x, y] of L.at ?? [[0, 0]]) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: `varying vec2 u; varying vec3 n,e; uniform float uP; void main(){ u=uv; vec3 p=position; p*=mix(.25,1.,uP); vec4 m=modelViewMatrix*vec4(p,1.); n=normalMatrix*normal; e=-m.xyz; gl_Position=projectionMatrix*m; }`,
        fragmentShader: `varying vec2 u; varying vec3 n,e; uniform float uT,uP,k,fall,streak,soft,beads; uniform vec3 a,b; uniform sampler2D noise;
          void main(){ float t=clamp(u.y,0.,1.);
            float f=pow(clamp(abs(dot(n,e))/max(length(n)*length(e),1e-4),0.,1.),soft);
            float s=texture2D(noise,vec2(u.x*3.,t*.5-uT*2.3)).r, s2=texture2D(noise,vec2(u.x*9.,t*.9-uT*3.7)).r;
            float d=pow(1.-t,fall)*smoothstep(0.,.02,t)*mix(1.,clamp((s*.65+s2*.55-.32)*2.2,0.,2.),streak);
            if(beads>0.){ float c=.5+.5*cos(6.2832*t*beads); d*=.42+1.25*pow(c,5.); }  // shock cells: bright where the jet pinches in
            gl_FragColor=vec4(clamp(mix(a,b,clamp(t*1.6,0.,1.))*d*f*k*uP,0.,12.),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` }));
      m.position.set(x, y, 0); m.frustumCulled = false; g.add(m);
    }
  }
  return { group: g, set(p, t) { g.visible = p > .01; for (const u of us) { u.uP.value = p; u.uT.value = t; } } };
}
const ringOf = (n, r, o) => Array.from({ length: n }, (_, i) => [Math.cos(o + i * 2 * Math.PI / n) * r, Math.sin(o + i * 2 * Math.PI / n) * r]);
// Methane and oxygen, as in footage from orbit: the flame is mostly clear. You see a hot glow in each bell, a thin blue jet whose shock
// cells fade within a few bell widths, and around it only a faint veil of gas.
const engines = (bells, r, R, noise) => gasCones(noise, [
  { r0: r * .8, r1: r * .1, len: r * 2.2, k: 1.7, a: '#ffe6cf', b: '#9db4ff', fall: 1.3, streak: 0, at: bells, soft: 1.1 },
  { r0: r * .72, r1: r * .42, len: r * 21, k: 1.05, a: '#e6e2ff', b: '#6f86ff', fall: 1.9, streak: .15, at: bells, soft: 1.5, beads: 6 },
  { r0: r * .95, r1: r * 2.7, len: r * 24, k: .15, a: '#a9b8ff', b: '#8a78d8', fall: 1.6, streak: .3, at: bells, soft: 1.6 },
  { r0: R, r1: R * 4.6, len: R * 18, k: .26, a: '#8fa4ff', b: '#a07ac8', fall: 2.2, streak: .5, bend: .7 }
]);
export const buildPlume = noise => engines([...ringOf(3, 2.75, .3 + Math.PI / 3), ...ringOf(3, 1.15, .3)], 1.05, 3.4, noise);
export const buildNinePlume = noise => engines([[0, 0], ...ringOf(8, 2.45, 0)], .62, 2.9, noise);
// Cold propellant venting from a side port: wide, pale, streaky.
export const buildVent = noise => gasCones(noise, [
  { r0: .5, r1: 9, len: 46, k: 2.1, a: '#ffffff', b: '#cfe6ff', fall: 1.7, streak: .4 },
  { r0: .7, r1: 34, len: 120, k: .8, a: '#e8f4ff', b: '#a8cdf5', fall: 2, streak: .8, bend: .75 },
  { r0: .9, r1: 74, len: 165, k: .34, a: '#cfe4ff', b: '#8fb7e8', fall: 2.2, streak: .95, bend: .62 }
]);

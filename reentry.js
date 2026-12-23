// Experimental mode: ride the plasma down through the atmosphere, belly first.
// Deep and hot makes brighter shooting stars, but cooks the heat tiles. The burning remains of the station fall alongside.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), damp = (k, dt) => 1 - Math.exp(-k * dt), mix = (a, b, t) => a + (b - a) * t;
const LONG = 105, UP = V(.3, .93, .27).normalize();
const COLOURS = [[4, 2.4, .5], [.7, 3.6, 1.6], [4, .8, .6], [1.2, 2, 4.4], [3.4, 1.1, 3.6], [3.4, 3.4, 3.2]]; // sodium, copper, lithium, and so on

// Glowing gas wrapped round a shape: tight against the windward side, drawn out into a long wake behind it.
function wrap(noise, geometry, layers) {
  const g = new THREE.Group(), us = [];
  for (const L of layers) {
    const u = { noise: { value: noise }, uT: { value: 0 }, uH: { value: 0 }, off: { value: L.off }, len: { value: L.len }, k: { value: L.k }, a: { value: new THREE.Color(L.a) }, b: { value: new THREE.Color(L.b) }, c: { value: new THREE.Color(L.c) }, n: { value: L.n || 5 }, soft: { value: L.off > 1 ? 1 : .3 } }; us.push(u);
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `uniform sampler2D noise; uniform float uT,uH,off,len,n; varying float s,wind,rim; varying vec2 u;
        void main(){ vec3 wn=normalize(mat3(modelMatrix)*normal), p=(modelMatrix*vec4(position,1.)).xyz; float f=wn.z;
          s=smoothstep(-.3,.5,f); wind=clamp(-f,0.,1.); u=uv; float w=texture2D(noise,vec2(uv.x*2.+uT*.05,uv.y*.7-uT*.9)).r;
          p+=wn*off*(.6+.8*w)*(1.+s*1.6); p.z+=len*s*(.35+1.1*w)*(.35+.65*uH);
          vec4 m=viewMatrix*vec4(p,1.); vec3 vn=mat3(viewMatrix)*wn; rim=1.-clamp(abs(dot(normalize(vn),normalize(m.xyz))),0.,1.); gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform sampler2D noise; uniform float uT,uH,k,n,soft; uniform vec3 a,b,c; varying float s,wind,rim; varying vec2 u;
        void main(){ float t=clamp(s,0.,1.);
          float st=texture2D(noise,vec2(u.x*n+u.y*n*.6,t*.55-uT*1.9)).r*.6+texture2D(noise,vec2(u.x*n*3.1+u.y*n*2.,t*.9-uT*3.1)).r*.4;
          float streak=clamp((st-.36)*4.2,0.,2.2), tail=pow(1.-t,1.9)*mix(1.,streak,smoothstep(.02,.4,t));
          vec3 col=mix(mix(a,b,smoothstep(0.,.32,t)),c,smoothstep(.22,.85,t));
          float edge=smoothstep(0.,.5,1.-rim), body=(tail*(.3+.35*rim)+wind*wind*(.35+.5*streak)*.8)*mix(1.,edge,soft);
          gl_FragColor=vec4(clamp(col*body*k*uH,0.,10.),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; g.add(m);
  }
  return { group: g, set(h, t) { g.visible = h > .01; for (const u of us) { u.uH.value = clamp(h, 0, 1.6); u.uT.value = t; } } };
}

export class Reentry {
  constructor(o) {
    Object.assign(this, o); this.stars = []; this.debris = []; this.t = 0; this.cam = V(); this.on = false;
    this.shell = wrap(this.noise, this.hull, [
      { off: .35, len: 14, k: 2.6, a: '#ffd9a8', b: '#ff7a2e', c: '#ff3a4a', n: 6 },
      { off: 1.5, len: 72, k: 1.25, a: '#ff9a4a', b: '#ff4f5e', c: '#b43cff', n: 5 },
      { off: 4.4, len: 190, k: .5, a: '#ff6a7a', b: '#d848c8', c: '#5a4cff', n: 4 }
    ]); this.shell.group.visible = false; this.shipMesh.add(this.shell.group);
  }
  chunks() {
    const all = this.pieces(), pick = n => all.find(p => p.name.startsWith(n)), names = ['Destiny', 'S1 truss', 'Shuttle cabin', 'Columbus', 'Solar wing 1', 'Dragon capsule', 'P3 truss', 'Shuttle wing'];
    this.debris = names.map(pick).filter(Boolean).map(p => {
      const r = Math.min(9, p.h.length() * .7), g = new THREE.Group(), tr = wrap(this.noise, new THREE.SphereGeometry(r, 26, 18), [{ off: .4, len: 70, k: 1.5, a: '#ffdca8', b: '#ff7a30', c: '#ff3c50', n: 3 }, { off: 2, len: 190, k: .55, a: '#ffa05a', b: '#ff5560', c: '#a040ff', n: 3 }]);
      p.node.position.set(0, 0, 0); g.add(p.node, tr.group); g.visible = false; this.scene.add(g); return { g, node: p.node, tr, r, name: p.name, v: V(), ax: V().randomDirection(), w: rnd(.4, 1.6), wait: 0, live: false };
    });
  }
  start() {
    const { S, ship, world } = this; if (!this.debris.length) this.chunks(); this.on = true; this.t = 0; this.stars = []; this.vent = 0;
    this.sink(0); world.place({ lat: 36, lon: 8, course: 78, hour: 2.6, speed: 5.5 }); this.relight(true); this.skin.rotation.z = 0;
    Object.assign(S, { wishes: 0, wakes: 0, heat: 0, yaw: 0, pitch: 0, center: false, cool: 0, mag: 60 }); ship.pos.set(0, 34, 0); ship.vel.set(0, 0, 0); this.aoa = 1.05; this.bank = 0; this.pose(1);
    this.debris.forEach((d, i) => { d.wait = 9 + i * 2.6; d.live = false; d.g.visible = false; }); this.say_ = 0; this.teach(); this.snap = true;
  }
  teach() { this.lines = this.touch ? ['Left thumb flies the ship. Pull down to dig in, push up to ease off.', 'Hold Star to release Starlinks. They burn up as shooting stars.', 'Hotter plasma makes brighter stars, and more wishes. Too hot cooks your tiles.', 'The station is coming down too. Skim the burning wakes, but don’t get hit.', 'Drag on the right to look around the ship.'] : ['W A S D flies the ship. S digs in, W eases off.', 'Hold the mouse button to release Starlinks. They burn up as shooting stars.', 'Hotter plasma makes brighter stars, and more wishes. Too hot cooks your tiles.', 'The station is coming down too. Skim the burning wakes, but don’t get hit.']; this.lineT = .8; }
  stop() { if (!this.on) return; this.on = false; this.shell.group.visible = false; this.stars = []; for (const d of this.debris) { d.g.visible = false; d.live = false; } this.skin.rotation.z = this.roll; this.flash.color.set(0xffa860); this.flash.intensity = 0; }
  pose(k) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.aoa, 0, -this.bank, 'ZXY')); this.ship.quat.slerp(q, k); }
  // How hot the ride is at the ideal height: builds, holds, then fades as the ship slows.
  base() { const t = this.t; return Math.min(1, t / 14) * (1 - clamp((t - (LONG - 17)) / 15, 0, 1)); }
  step(mx, my, dt) {
    const { S, ship, input, glow } = this; this.t += dt;
    if ((this.lineT -= dt) < 0 && this.lines.length) { this.say(this.lines.shift()); this.lineT = 6.5; }
    // Bank to slide sideways, pitch to trade height for heat. Thick air below pushes back, thin air above lets you sink.
    this.bank += (mx * .8 - this.bank) * damp(3, dt); this.aoa += (1.05 + my * .28 - this.aoa) * damp(3, dt); this.pose(damp(8, dt));
    const b = this.base(), gust = Math.sin(this.t * 1.7) * Math.sin(this.t * .63 + 1) * 9;
    ship.vel.x += (Math.sin(this.bank) * 95 - ship.vel.x * 1.3) * dt; ship.vel.y += (my * 62 - (ship.pos.y + 4) * .62 + gust * b - ship.vel.y * 1.5) * dt;
    ship.pos.addScaledVector(ship.vel, dt); if (Math.abs(ship.pos.x) > 95) { ship.vel.x -= Math.sign(ship.pos.x) * 90 * dt; }
    const want = b * clamp(Math.exp(-(ship.pos.y + 4) / 42), 0, 1.75); S.heat += (want - S.heat) * damp(2.4, dt); const h = S.heat;
    if (h > 1.2) { S.hull -= (h - 1.2) * 30 * dt; if ((this.warn = (this.warn || 0) - dt) < 0) { this.warn = 1.1; this.audio.beep(); } if (S.hull <= 0) { S.inv = 0; this.hurt(1); return; } } else S.hull = Math.min(100, S.hull + .8 * dt);
    this.shake(clamp(h, 0, 1.4) * 5 * dt + Math.max(0, h - 1.15) * 14 * dt); this.audio.engine(clamp(h * .62, 0, 1)); this.audio.vent(clamp(h * .3, 0, .5));
    this.glowing(h); this.sparks(h, dt); this.release(h, dt); this.falling(h, dt);
    if (this.t > LONG) this.finish(true);
  }
  glowing(h) { const p = this.ship.pos; this.flash.color.set(0xff6a34); this.flash.position.set(p.x, p.y - 13, p.z - 15); this.flash.intensity = Math.max(this.flash.intensity * .9, 3400 * h * (.8 + .35 * Math.random())); }
  sparks(h, dt) {
    const p = this.ship.pos, n = h * 150 * dt + Math.random(), q = this.ship.quat, v = V();
    for (let i = 1; i < n; i++) { v.set(rnd(-4.6, 4.6), -4.8, rnd(-24, 25)).applyQuaternion(q); const hot = Math.random(); this.glow.emit(p.x + v.x, p.y + v.y, p.z + v.z, rnd(-14, 14), rnd(-4, 22), rnd(130, 300), rnd(.3, .9), rnd(.35, 1.1), -.2, 4, hot < .6 ? 1.7 : .7, hot < .6 ? .5 : 2, .9); }
  }
  release(h, dt) {
    const { S, input, ship, glow } = this; S.cool -= dt; if (S.reload > 0) { if ((S.reload -= dt) <= 0) S.mag = 60; }
    if (input.fire && S.cool <= 0 && S.mag > 0) {
      S.cool = .24; S.mag--; if (!S.mag) S.reload = 3; const n = V(0, 1, 0).applyQuaternion(ship.quat), p = this.muzzle.clone().applyQuaternion(ship.quat).add(ship.pos);
      this.stars.push({ p, v: n.multiplyScalar(rnd(62, 84)).add(V(rnd(-34, 34), rnd(8, 30), rnd(-30, 0))).add(ship.vel), age: 0, life: rnd(.95, 1.45), c: COLOURS[S.deployed % COLOURS.length], h: clamp(h, .12, 1.6) }); S.deployed++; this.audio.star(S.deployed, h);
    }
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i], k = clamp(s.age / .35, 0, 1) * s.h; s.age += dt; s.v.z += 62 * dt; s.v.y -= 16 * dt; s.p.addScaledVector(s.v, dt);
      glow.emit(s.p.x, s.p.y, s.p.z, s.v.x, s.v.y, s.v.z, .06, 2 + 4 * k, 0, s.c[0], s.c[1], s.c[2], 1); for (let j = 0; j < 3; j++) glow.emit(s.p.x + rnd(-.6, .6), s.p.y + rnd(-.6, .6), s.p.z + rnd(-1, 1), s.v.x * .55 + rnd(-4, 4), s.v.y * .55 + rnd(-4, 4), s.v.z * .55 + 70 * k, rnd(.35, .95), .8 + 1.5 * k, -.6, s.c[0] * .7, s.c[1] * .7, s.c[2] * .7, .6);
      if (s.age < s.life) continue; this.stars.splice(i, 1); const n = 14 + 34 * s.h | 0, v = V(), w = Math.round(4 + 30 * s.h * s.h); S.wishes += w;
      for (let j = 0; j < n; j++) { v.randomDirection().multiplyScalar(rnd(20, 34) + 40 * s.h); glow.emit(s.p.x, s.p.y, s.p.z, v.x + s.v.x * .4, v.y + s.v.y * .4, v.z + s.v.z * .5, rnd(.6, 1.5), rnd(.7, 1.9), -.5, s.c[0], s.c[1], s.c[2], 1, .9); } glow.emit(s.p.x, s.p.y, s.p.z, s.v.x, s.v.y, s.v.z, .12, 6 + 9 * s.h, 5, s.c[0] * .8, s.c[1] * .8, s.c[2] * .8, .9);
    }
  }
  falling(h, dt) {
    const { S, ship } = this, b = this.base();
    for (const d of this.debris) {
      if (!d.live) {
        if ((d.wait -= dt) > 0 || this.t > LONG - 16) continue; d.live = true; d.near = d.done = false; const near = Math.random() < .55, a = rnd(0, 6.3), r = near ? rnd(0, 16) : rnd(28, 95);
        d.g.position.set(clamp(ship.pos.x + ship.vel.x * 1.5, -80, 80) + Math.cos(a) * r, clamp(ship.pos.y, -30, 40) + Math.sin(a) * r * .7 + 14, -820); d.v.set(rnd(-4, 4), rnd(-5, -1), rnd(120, 165)); d.g.visible = true; continue;
      }
      const g = d.g; g.position.addScaledVector(d.v, dt); d.node.rotateOnAxis(d.ax, d.w * dt); d.tr.set(.35 + .75 * b, this.t + d.w * 5);
      if (Math.random() < 50 * dt) this.glow.emit(g.position.x + rnd(-d.r, d.r), g.position.y + rnd(-d.r, d.r), g.position.z, d.v.x + rnd(-9, 9), d.v.y + rnd(-9, 9), d.v.z + rnd(50, 140), rnd(.5, 1.4), rnd(.7, 1.8), -.4, 4, 1.6, .4, 1);
      const gap = Math.hypot(g.position.x - ship.pos.x, g.position.y - ship.pos.y), z = g.position.z - ship.pos.z;
      if (!d.done && Math.abs(z) < 26 + d.r * .5 && gap < d.r + 6) { d.done = true; this.bang(g.position.clone(), V(0, 6, 90), 24, 0xffa050); this.hurt(20); ship.vel.x += (ship.pos.x > g.position.x ? 1 : -1) * 60; d.live = false; g.visible = false; d.wait = rnd(4, 9); if (S.mode !== 'play') return; continue; }
      if (!d.done && z < 0 && z > -150 && gap < d.r + 26) d.near = true;
      if (!d.done && z > 12 && d.near && gap < d.r + 34) { d.done = true; S.wakes++; const w = Math.round(60 + 140 * h); S.wishes += w; this.say(`Rode the wake of the ${d.name.replace(/ \d$/, '')}. ${w} wishes`); this.audio.pickup(); this.rings.fire(ship.pos.clone(), 40, 0xff9a70, 2); }
      if (g.position.z > 190) { d.live = false; g.visible = false; d.wait = rnd(2, 8); }
    }
  }
  hud(set) {
    const { S, NF } = this, k = clamp(this.t / LONG, 0, 1); set('score', 'text', NF.format(S.wishes) + ' wishes'); set('mult', 'text', `${Math.round(mix(112, 47, k) + this.ship.pos.y / 14)} km up, ${mix(7.6, 2.1, k * k * (3 - 2 * k)).toFixed(1)} km/s`); set('propn', 'text', 'Plasma'); set('crew', 'text', '');
    set('prop', '--v', clamp(S.heat / 1.7, 0, 1).toFixed(3)); set('propv', 'text', S.heat > 1.2 ? 'Too hot' : S.heat > .8 ? 'Bright' : S.heat > .35 ? 'Warm' : 'Faint'); document.getElementById('prop').classList.toggle('low', S.heat > 1.2);
    for (const id of ['bore', 'ret', 'tag']) set(id, 'opacity', '0');
  }
  view(raw, portrait, camP, camL) {
    const { S, ship } = this, t = V(); if (S.center) { S.yaw *= 1 - damp(6, raw); S.pitch *= 1 - damp(6, raw); if (Math.abs(S.yaw) + Math.abs(S.pitch) < .01) S.center = false; }
    S.pitch = clamp(S.pitch, -.75, .95); const a = .3 - S.yaw * 1.5, e = .3 - S.pitch, r = portrait ? 112 : 88, k = this.snap ? 1 : damp(6, raw); this.snap = false;
    t.set(ship.pos.x * .82 + Math.sin(a) * Math.cos(e) * r, ship.pos.y * .82 + Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r); camP.lerp(t, k);
    t.set(ship.pos.x * .9, ship.pos.y * .9 + (portrait ? -4 : 4), -34 * Math.max(0, Math.cos(a))); camL.lerp(t, k);
    this.shell.set(S.mode === 'over' && !S.won ? 0 : S.heat, S.t);
  }
  // Sink toward the ground as the ride goes on.
  lower(sky) { const v = 560 * Math.min(1, .35 + .65 * this.t / LONG); sky.position.addScaledVector(UP, v); this.sink(v); }
}

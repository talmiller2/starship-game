// Rapid Unscheduled Deployment: game loop, controls, weapons and HUD.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld, noiseTexture, glowTexture } from './world.js';
import { makeMaterials, buildShip, ROLL, buildTargets, starlinkGeometry, folding, stationMaterials, buildObject, shipSpots, shipTail, bayPosts } from './models.js';
import { Structure } from './station.js';
import { Neutron, PESTS } from './neutron.js';
import { Visitors } from './visit.js';
import { Hull } from './hull.js';
import { LooseTiles } from './tiles.js';
import { Particles, Shards, Rings, Beam, buildPlume, buildNinePlume, buildVent } from './fx.js';
import { Reentry } from './reentry.js';
import { Crew } from './crew.js';
import { Radar, TINT, health } from './radar.js';
import { audio } from './audio.js';

/* ---------- Tuning: change these to change the feel ---------- */
const TUNE = {
  magazine: 60, reload: 1.3, rateStart: 6, rateMax: 9.5, spinUp: .7, recoil: 5, brace: 2.5, twist: .042,
  turnStiff: 70, turnDamp: 14.5, turnMax: 60, hurtShield: .7,
  accel: 30, drag: 1.15, far: 300, start: { iss: 118, hubble: 44, webb: 52, shuttle: 58, starship: 62, neutron: 84 }, close: { iss: [28, 64], hubble: [13, 26], webb: [16, 32], shuttle: [22, 46], starship: [24, 50], neutron: [26, 52] }, shotSpeed: 125, shotMass: .62, shotDamage: 22, slow: .16,
  boost: 95, boostCost: 22, fuelBack: 16,
  bombSpeed: 78, unfoldAt: 24, unfold: .6, bombWait: 7, bombFuse: 1.3, raceFuse: 4, throwSpeed: 34,
  // Half a tonne of explosive: momentum in tonne metres per second, shared between the gas and the shattered satellite.
  bombGas: 2000, bombMetal: 1500, bombPieces: 150, tankGas: 1500, tankMetal: 260, tankPieces: 40
};
const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (k, dt) => 1 - Math.exp(-k * dt), mix = (a, b, t) => a + (b - a) * t;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('rud.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('rud.' + k, JSON.stringify(v)); } catch { } } };
const touch = matchMedia('(pointer:coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches ? .25 : 1;
document.body.classList.toggle('touch', touch);

/* ---------- Loading ---------- */
const texLoader = new THREE.TextureLoader(); let loaded = 0;
const load = (f, srgb) => texLoader.loadAsync('tex/' + f).then(t => {
  t.wrapS = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; $('bar').style.width = ++loaded / 6 * 100 + '%'; return t;
});
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('loadmsg').textContent = 'This browser has 3D graphics (WebGL) turned off, so the game can’t start here. Try Chrome or Safari.'; throw e; }
const [day, night, brc, moon, pDay, pCloud] = await Promise.all([load('earth_day_4096.jpg', 1), load('earth_night_4096.jpg', 1), load('earth_bump_roughness_clouds_4096.jpg'), load('moon_1024.jpg', 1), load('patch_day.jpg', 1), load('patch_clouds.jpg')])
  .catch(e => { $('loadmsg').textContent = 'The Earth pictures didn’t load. Check your connection and reload.'; throw e; });

/* ---------- Scene ---------- */
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 2, 24000);
const noise = noiseTexture(), world = buildWorld({ day, night, brc, moon, pDay, pCloud }, noise);
scene.add(world.sky);
const sun = new THREE.DirectionalLight(0xfff1dc, 3.6), earthshine = new THREE.DirectionalLight(0x6f9fe8, .9);
const fill = new THREE.DirectionalLight(0xbfd2ee, 1); fill.position.set(-30, 60, 90);
scene.add(fill, fill.target, sun, sun.target, earthshine, earthshine.target);
// Hard sunlight with real shadows: the thing that most makes metal look like metal in space.
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .12; Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 620 });
const shadows = o => o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
const flash = new THREE.PointLight(0xfff0dc, 0, 420, 2); scene.add(flash);
const M = makeMaterials(noise), { ship: shipMesh, skin, hull, body: hullSkin, tiles: hullTiles, muzzle, tail } = buildShip(M), DEF = buildTargets(M), MS = stationMaterials(M);
scene.add(shipMesh); shadows(shipMesh);
const plume = buildPlume(noise); plume.group.position.copy(tail).z -= 1; shipMesh.add(plume.group);

const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(); let envRT;
// Only the reflections see this: a soft grey sky with a wide bright patch round the sun, so steel reads as steel and not as black space.
const studio = new THREE.Mesh(new THREE.SphereGeometry(12000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { s: { value: new THREE.Vector3(0, 0, 1) }, u: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 } },
  vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform vec3 s,u; uniform float day; varying vec3 d; void main(){ vec3 n=normalize(d); float a=max(dot(n,s),0.), h=dot(n,u); gl_FragColor=vec4((mix(vec3(.1,.125,.18),vec3(.2,.215,.24),day)*smoothstep(-.35,.5,h)*(.55+.45*sin(h*9.+n.x*2.))+vec3(1.,.93,.84)*(pow(a,5.)*.55+pow(a,40.)*1.05)*day),1.); }'
})); studio.renderOrder = 99; envScene.add(studio);
const sunD = V(0, 0, 1), envSun = V(), UPW = world.center.clone().normalize().negate(), HOURS = { day: 11.4, dusk: 16.6, night: 23.5 }, moonC = new THREE.Color(0x9db9f0), softC = new THREE.Color(0xbfd2ee);
// The menu shows the time of day and the clouds you pick, over the cloudy Mediterranean, so you can see it before you launch.
const MENU_HOURS = { day: 11.5, dusk: 15.1, night: 23.5 }, menuSky = () => { world.place({ lat: 34, lon: 18, course: 95, hour: MENU_HOURS[opts.sky], speed: 1 }); relight(true); };
// Light on the ship follows the real geometry: white by day, orange as the sun sinks into the air, moonlight on the night side.
function relight(force) {
  const d = sunD.copy(world.sunDir), el = Math.asin(clamp(d.dot(UPW), -1, 1)), limb = Math.acos(6000 / (6820 - (S_sink || 0))), above = el + limb, vis = clamp(above / .07, 0, 1), low = clamp((above - .02) / .3, 0, 1), ground = clamp(d.dot(UPW) * 1.7 + .3, 0, 1);
  sun.intensity = 3.7 * vis; sun.color.setRGB(1, mix(.42, .945, low), mix(.16, .86, low)); earthshine.position.copy(UPW).multiplyScalar(-100); earthshine.intensity = .62 * ground;
  fill.position.copy(world.moonDir).multiplyScalar(100); fill.color.copy(moonC).lerp(softC, vis); fill.intensity = mix(2.3, .22, vis);
  if (!force && envSun.distanceTo(d) < .075) return; envSun.copy(d); const u = studio.material.uniforms; u.s.value.copy(d); u.u.value.copy(UPW); u.day.value = vis;
  const at = world.sky.position.clone(); world.sky.position.set(0, 0, 0); world.dim(.3); envScene.add(world.sky); const old = envRT; envRT = pmrem.fromScene(envScene, 0, 1, 24000, { size: force ? 512 : 256 }); world.dim(1); scene.add(world.sky); world.sky.position.copy(at); scene.environment = envRT.texture; scene.environmentIntensity = 1.55; old?.dispose();
}
let S_sink = 0;

const softT = glowTexture([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']], 64);
const glow = new Particles(scene, 2600, softT, true), smoke = new Particles(scene, 520, softT, false), ice = new Particles(scene, 900, softT, true); ice.twinkle = true;
const shards = new Shards(scene, 420), rings = new Rings(scene, 16), beams = [0, 1, 2, 3].map(() => new Beam(scene));

// Passing ice flecks, for a sense of speed.
const DN = 170, dust = new THREE.InstancedMesh(new THREE.BoxGeometry(.09, .09, 5), new THREE.MeshBasicMaterial({ color: 0x9fb6d8, transparent: true, opacity: .4 }), DN);
const dustP = Array.from({ length: DN }, () => V(rnd(-170, 170), rnd(-110, 130), rnd(-600, 90))); dust.frustumCulled = false; scene.add(dust);

/* ---------- Picture quality ---------- */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .5, 1.35); composer.addPass(bloom);
// Never let one invalid pixel spread through the glow and black out the picture.
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); if ( !( texel.r >= 0. && texel.g >= 0. && texel.b >= 0. && texel.r + texel.g + texel.b < 3e4 ) ) texel = vec4( 0., 0., 0., 1. ); texel.rgb = min( texel.rgb, vec3( 40. ) );');
 composer.addPass(new OutputPass());
const LEVELS = [{ dpr: 2, bloom: 1, aa: 4, sh: 1 }, { dpr: 1.75, bloom: 1, aa: 4, sh: 1 }, { dpr: 1.4, bloom: 1, aa: 4, sh: 1 }, { dpr: 1.25, bloom: 1, aa: 0 }, { dpr: 1, bloom: 0, aa: 0 }, { dpr: .75, bloom: 0, aa: 0 }];
let level = touch ? 1 : 0, W = 1, H = 1;
function resize() {
  W = innerWidth; H = innerHeight; const L = LEVELS[level], dpr = Math.min(devicePixelRatio || 1, L.dpr);
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== L.aa) { rt.samples = L.aa; rt.dispose(); }
  composer.setPixelRatio(dpr); composer.setSize(W, H);
  sun.castShadow = !!L.sh; camera.aspect = W / H; world.uDpr.value = dpr;
}
addEventListener('resize', resize); resize();

/* ---------- Game state ---------- */
// Nose up, dispenser slot facing forward: everything leaves at right angles to the hull.
const UPRIGHT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, -1), V(0, -1, 0)));
const opts = { objects: store.get('objects', ['iss']), mute: store.get('mute', false), sky: store.get('sky', 'day'), clouds: store.get('clouds', 'on') };
const S = { mode: 'menu', t: 0 };
const ship = { pos: V(), vel: V(), quat: new THREE.Quaternion(), w: V(), kick: 0 };
let shots = [], best = store.get('wishes', 0);
function reset() {
  for (const o of [glow, smoke, ice, shards, rings]) o.clear(); flash.intensity = 0; thing?.dispose(); thing = null; holeMesh.count = 0; frags.length = fragMesh.count = 0; jets.forEach(j => j.set(0, 0)); basisF.set(0, 0, -1); camera.up.set(0, 1, 0); entry.stop(); crew.clear(); nt.clear(); guests.clear(); wreck.reset(); loose.clear(); plume.group.position.copy(tail).z -= 1; plume.group.quaternion.identity(); setLook(false); setRadar(false); Object.assign(look, { a: 0, b: 0, k: 0 }); beams.forEach(b => b.hide()); blasts.forEach(b => { b.m.visible = false; });
  shots = []; brace.set(0, 0, 0); ship.pos.set(0, 0, 0); ship.vel.set(0, 0, 0); ship.w.set(0, 0, 0); ship.quat.copy(UPRIGHT); skin.rotation.z = ROLL;
  Object.assign(S, { mode: 'play', flee: false, hull: 100, prop: 100, mag: TUNE.magazine, reload: 0, spin: 0, cool: 0, puffT: 0, aligned: 0, burn: 0, bomb: 0, live: null, inv: 0, slow: 0, deployed: 0, boosted: 0, bombs: 0, spentLinks: 0, spentSpicy: 0, landed: 0, cling: 0, shots: 0, views: 0, time: 0, over: 0 });
}

/* ---------- Free flight around one object ---------- */
let thing = null, game = ''; const basisF = V(0, 0, -1), basisR = V(1, 0, 0), basisU = V(0, 1, 0), focus = V(), focusV = V(), hold = V();
const vF = V(0, 0, -1), vR = V(1, 0, 0), vU = V(0, 1, 0), RET = V();
const loose = new LooseTiles(scene);
// Damage to your own ship: dents, a fold, splits that leak, and missing tiles.
const wreck = new Hull(shipMesh, hullSkin, muzzle, hullTiles, { jets: Array.from({ length: 5 }, () => { const j = buildVent(noise); j.group.visible = false; shipMesh.add(j.group); return j; }), tile: (p, n, s) => loose.add(p, ship.vel, n, s) });
const jets = Array.from({ length: 6 }, () => { const j = buildVent(noise); j.group.visible = false; scene.add(j.group); return j; });
const holeMesh = new THREE.InstancedMesh((() => { const g = new THREE.CircleGeometry(1, 22), a = g.attributes.position; for (let i = 1; i < a.count; i++) { const k = i === a.count - 1 ? 1 : i, u = [.95, .84, 1.02, .8, .7, .82, 1.08, .92, .98, .76, .85][k % 11]; a.setXY(i, a.getX(i) * u, a.getY(i) * u); } return g; })(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 240); holeMesh.count = 0; holeMesh.frustumCulled = false; scene.add(holeMesh);
const reskin = p => { const m = p.heat > .5 ? M.scorched : p.cold > 1 ? M.frost : null; if (m) p.node.children.forEach(c => { c.material = m; }); };
const spray = (at, v, n, k, s) => { for (let i = 0; i < k; i++) { tmp.randomDirection(); if (n) tmp.multiplyScalar(.75).add(n); tmp.multiplyScalar(rnd(.2, 1) * s); ice.emit(at.x, at.y, at.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(1, 3), rnd(.35, 1), 0, 1.5, 1.8, 2.2, 1); } };
const gasBall = (at, v, r, k) => { for (let i = 0; i < k; i++) { tmp.randomDirection().multiplyScalar(r * rnd(1, 2.6)); smoke.emit(at.x, at.y, at.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.35, 1), r * .4, r * 2.2, .88, .93, 1, .26, 0); } };
// What a hull sheds: its own skin and tiles, not satellite foil.
const chips = p => !p.fine ? undefined : /^(Neu|Hun|Sat)/.test(p.name) ? ['#1c1d20', '#1c1d20', '#33363b', '#b9bcc0'] : /^Dragon/.test(p.name) ? ['#e8e8e6', '#e8e8e6', '#2a2b2e'] : /^Star/.test(p.name) ? ['#c3c7cc', '#17181a', '#17181a', '#8f959c'] : ['#dcdcd6', '#17181a', '#17181a', '#a9a698'];
const effects = {
  inside: [M.dark, M.silver, M.gold], tile: (p, n, s, v) => loose.add(p, v, n, s),
  // Metal giving way: it groans, sheds paint and frost, and gets a mention once it is properly out of shape.
  bend(p, part, rate, at) { if (rate > .02) audio.groan(clamp(rate * 2.5, .15, 1), p.k.thin ? 1.5 : p.mass > 8 ? .8 : 1.1); if (part > .3 && !p.told && !p.k.thin && p.mass > 2) { p.told = 1; say(p.name + ' is buckling'); } },
  tear(p, halves, at, v) {
    const thin = p.k.thin; shards.burst(at, v, thin ? 8 : 22, 16, thin ? .7 : 1.2, chips(p)); if (thin) { audio.rip(1); return; }
    for (let i = 0; i < 26; i++) { tmp.randomDirection().multiplyScalar(rnd(6, 34)); glow.emit(at.x, at.y, at.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.25, .9), rnd(.3, .8), -.2, 3.6, 1.8, .6, 1); }
    audio.snap(1); audio.groan(1, .7); shake(1.2); if (p.air > .1) { gasBall(at, v, 5 * p.air, 14); spray(at, v, null, 90 * p.air | 0, 60); audio.boom(1.1); audio.gasp(); } say(p.name + (p.air > .1 ? ' tore open' : ' snapped in two'));
  },
  look: reskin,
  sizzle(at, v, d) { glow.emit(at.x + rnd(-3, 3), at.y + rnd(-3, 3), at.z + rnd(-3, 3), v.x + d.x * 40 + rnd(-14, 14), v.y + d.y * 40 + rnd(-14, 14), v.z + d.z * 40 + rnd(-14, 14), rnd(.3, .8), rnd(.6, 1.4), 0, 3, 1.5, .5, 1); },
  bump(at, v, s) { shards.burst(at, v, Math.min(8, 1 + s | 0), 5 + s * 1.5, .5); if (s > 4) { audio.thud(Math.min(1, s / 25)); shake(Math.min(1, s * .03)); } },
  snap(j, at, v) { shards.burst(at, v, 7, 12, .7); spray(at, v, null, 6, 14); audio.snap(j.max > 100 ? 1 : .4); if (j.max > 100) shake(.8); },
  burst(p, at, v) {
    if (p.k.boom) { bang(at, v, .6, 1); say(p.name + ' burst open'); fragments(at, v, TUNE.tankPieces, TUNE.tankMetal, 90, 260); gasOnShip(at, TUNE.tankGas); return; }
    const big = clamp(p.r, 2, 9), ax = p.h; S.lost = (S.lost || 0) + 1;
    for (let i = 0; i < (p.k.thin ? 10 : 26); i++) { tmp2.set(rnd(-1, 1) * ax.x, rnd(-1, 1) * ax.y, rnd(-1, 1) * ax.z).applyQuaternion(p.body.q).add(at); shards.burst(tmp2, v, 1, p.air > .1 ? 26 : 10, p.k.thin ? 1.1 : p.fine ? 1.2 : 1.7, chips(p)); }
    if (p.air > .1) { gasBall(at, v, big * 1.5 * p.air, 16); spray(at, v, null, 90 * p.air | 0, 60); glow.emit(at.x, at.y, at.z, v.x, v.y, v.z, .1, big * 2, big, 1.6, 1.7, 1.9, .8); audio.boom(1.1); audio.gasp(); shake(1.8); say(p.name + ' burst'); }
    else { audio.snap(1); shake(.5); }
  }
};
// With several targets, the first sits in the middle and the others float nearby, in view from the start.
// They drift and slowly tumble, as loose satellites do.
const FLOAT = { iss: { v: [0, 0, 0], w: [0, .004, 0] }, hubble: { v: [-.22, .12, .16], w: [.02, .035, .012] }, webb: { v: [.2, .1, -.18], w: [.012, -.03, .018] }, shuttle: { v: [0, 0, 0], w: [0, 0, 0] }, starship: { v: [0, 0, 0], w: [0, 0, 0] }, neutron: { v: [0, 0, 0], w: [0, 0, 0] } };
const PLACE = { iss: [0, 0, 0], hubble: [-42, 60, 8], webb: [52, 66, -12], shuttle: [-64, -30, -10], starship: [68, -34, -24], neutron: [0, 0, 0] };
// Neutron stops here: beside the station, or right in front of you when it is the only target.
const PARK = { iss: [30, -46, 46], hubble: [10, -46, -6], webb: [10, -50, -6], shuttle: [34, -56, 10], starship: [-34, -56, 14], neutron: [0, 0, 0] };
const mainPiece = () => thing.main(S.cur.k);
// Nothing is locked: whichever target you turn toward becomes the one the ship flies around, without the view moving at all.
const arriving = () => S.cur.k === 'neutron' ? nt.inbound && nt.park : guests.inbound(S.cur.k), heart = () => arriving() || mainPiece().pos;
function lookAt(t) {
  S.cur = t; S.swap = 0; thing.cloud(mainPiece().pos, focus, focusV, t.k); viewBasis(1);
  S.psi = null; S.yaw = Math.atan2(vF.x, -vF.z) - Math.atan2(basisF.x, -basisF.z); S.pitch = Math.asin(clamp(vF.y, -1, 1)) - Math.asin(clamp(basisF.y, -1, 1)); hold.copy(ship.pos).sub(focus); S.range = clamp(hold.length(), 1, TUNE.far);
}
function pickTarget(dt, o, u) {
  if (S.targets.length < 2 || S.center) return; let best = S.cur, ba = 1e9, mine = 1e9;
  for (const t of S.targets) { const m = thing.main(t.k); if (m.obj !== t.k || (t.k === 'neutron' && m.pos.distanceTo(ship.pos) > 260) || (guests.coming(t.k) && m.pos.distanceTo(ship.pos) > 260)) continue; const w = tmp.copy(m.pos).sub(o), d = w.length(), a = Math.max(0, Math.acos(clamp(w.dot(u) / d, -1, 1)) - Math.atan(m.rad * .6 / d)); if (t === S.cur) mine = a; if (a < ba) { ba = a; best = t; } }
  if (aim.part && aim.part.obj !== S.cur.k) { best = S.targets.find(t => t.k === aim.part.obj); mine = 1; ba = 0; }
  S.swap = best !== S.cur && ba < .3 && mine > ba + .12 ? (S.swap || 0) + dt : 0; if (S.swap > .25) lookAt(best);
}
function startFree() {
  setGame('orbit'); reset(); banT = 0; $('ban').classList.remove('on'); S_sink = 0; world.place({ lat: 21, lon: 32, course: 42, hour: HOURS[opts.sky], around: true }); relight(true);
  const kinds = Object.keys(PLACE).filter(k => opts.objects.includes(k)), parts = [];
  if (kinds.includes('neutron')) { const p = PARK[kinds.includes('iss') ? 'iss' : kinds.includes('shuttle') && kinds.includes('hubble') ? 'shuttle' : kinds[0]]; PLACE.neutron = [p[0] - 80, p[1] + 150, p[2] - 392]; }  // far off, high behind whatever you face first
  // The shuttle and the Starship dock with the station when it is there. Otherwise they come to a place of their own, and the shuttle has Hubble on board:
  // the very one you picked, if you picked it.
  const dock = kinds.includes('iss'), lift = !dock && kinds.includes('shuttle') && kinds.includes('hubble'), floats = kinds.filter(k => !(lift && k === 'hubble'));
  floats.forEach((k, i) => {
    const visitor = k === 'shuttle' || k === 'starship', l = buildObject(k, DEF, MS, { dock }), at = V(...(i || k === 'neutron' ? PLACE[k] : [0, 0, 0])); if (visitor && dock) at.set(0, 0, 0); else if (visitor) { const own = l.filter(p => !p.cargo), m = own.reduce((t, p) => t + p.mass, 0); for (const p of own) at.addScaledVector(p.c, -p.mass / m); }
    for (const p of l) { p.obj = p.cargo && lift ? 'hubble' : k; p.shift = at; for (const v of [p.c, p.hinge, p.grab]) v?.add(at); } parts.push(...l);
  });
  S.targets = kinds.map(k => ({ k, total: parts.reduce((t, p) => t + (p.obj === k && !(p.cargo && k === 'shuttle') ? p.mass : 0), 0), broken: 0 })); if (lift) S.targets.sort((a, b) => (b.k === 'shuttle') - (a.k === 'shuttle')); S.cur = S.targets[0]; S.swap = 0;
  thing = new Structure(scene, parts, effects); S.lost = 0; sayT = 0; S.broken = 0; S.done = false; S.winT = 0; S.psi = null; S.yaw = S.pitch = S.turned = S.moved = S.ranged = 0; S.center = true; S.slowmo = false; coachStart(); banner('Destroy it', 'Smash ' + names() + ' to pieces. 100% wins.'); $('slowmo').setAttribute('aria-pressed', false);
  if (kinds.includes('neutron')) nt.start(thing, V(...PARK[S.targets[0].k]), V(...PLACE.neutron), () => S.targets.filter(t => t.k !== 'neutron' && t.broken < 1).map(t => t.k));
  thing.parts.forEach(p => shadows(p.node)); const d = TUNE.start[S.cur.k]; focus.copy(heart()); focusV.set(0, 0, 0); ship.pos.copy(focus).add(V(d * .34, d * -.12, d * .93)); for (const b of thing.bodies) { const f = FLOAT[b.obj]; b.v.set(...f.v); b.w.set(...f.w); thing.setL(b); }
  guests.start(thing, kinds, crew);
  hold.copy(ship.pos).sub(focus); S.range = hold.length(); crew.start(floats, thing); viewBasis(1); heading(); camP.copy(ship.pos).addScaledVector(basisF, -220).addScaledVector(basisU, 60); camL.copy(focus); input.rx = .05; input.ry = .12; dust.visible = false;
}
const near = (d, a, b) => { const t = clamp((d - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function viewBasis(k) {
  tmp.copy(focus).sub(ship.pos).normalize(); basisF.lerp(tmp, k).normalize(); basisR.crossVectors(basisF, tmp2.set(0, 1, 0)).normalize(); basisU.crossVectors(basisR, basisF);
}
// You can look almost straight up and down.
const TILT = 1.55;
// Where the ship is told to point: the direction to the object, plus however far you have turned away from it.
function heading() {
  // The compass direction of something straight below you swings wildly as you drift across it, so the steeper it is, the less the view follows that.
  const psi = Math.atan2(basisF.x, -basisF.z), turn = psi - (S.psi ?? psi); S.psi = psi; S.yaw -= Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - near(Math.hypot(basisF.x, basisF.z), .2, .6));
  const yaw = psi + S.yaw, base = Math.asin(clamp(basisF.y, -1, 1)); S.pitch = clamp(S.pitch, -TILT - base, TILT - base); const p = base + S.pitch;
  vF.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p)); vR.set(Math.cos(yaw), 0, Math.sin(yaw)); vU.crossVectors(vR, vF);
}
function turnBy(px, py) { const k = .0036 * 412 / Math.min(W, H, 620) * (aim.part ? .62 : 1); S.yaw += px * k; S.pitch -= py * k; S.center = false; S.turned += Math.hypot(px, py) * k; }
function flyFree(mx, my, dt) {
  const K = input.keys, mz2 = clamp((input.closer || K.r ? 1 : 0) - (input.back || K.f ? 1 : 0), -1, 1);
  if (arriving()) { tmp.copy(arriving()); tmp2.set(0, 0, 0); } else if ((S.cur.broken > .55 || focus.distanceTo(mainPiece().pos) > 40) && thing.bodies.length) { const m = mainPiece(); tmp.copy(m.pos); tmp2.copy(m.v); } else thing.cloud(focus, tmp, tmp2, S.cur.k);  // late on, stay with the piece that still counts
  const hunted = nt.hunting && S.cur.k === 'neutron'; if (hunted) tmp2.set(0, 0, 0);  // it comes to you, so the flight computer stops matching it
  focus.lerp(tmp, damp(2.5, dt)); focusV.lerp(tmp2, damp(2.5, dt));
  // Far out, the ship circles the object. Close in, it simply flies where you point it, and everything slows down.
  const d = ship.pos.distanceTo(focus), far = near(d, ...TUNE.close[S.cur.k]), el = -basisF.y; viewBasis(damp(7, dt) * far); const ahead = V().copy(vF).lerp(basisF, far).normalize();
  heading(); if (mx || my) S.moved += dt; if (mz2) S.ranged += dt;
  push.copy(vR).multiplyScalar(mx).addScaledVector(vU, my).addScaledVector(ahead, mz2 * (.6 + .4 * far) * (mz2 > 0 ? 1 + clamp((d - 150) / 60, 0, 8) : 1)).multiplyScalar(.5 + .5 * far);
  if (hunted && !mz2) { hold.copy(ship.pos).sub(focus); S.range = clamp(hold.length(), 1, TUNE.far); }
  if (d > TUNE.far && mz2 <= 0) ship.vel.addScaledVector(basisF, 30 * dt);
  if (far > .5 && Math.abs(el) > .8 && my * el > 0) push.addScaledVector(basisU, -my);
  // Straight above or below, the ship can't be pointed at the object, so it slides off to one side by itself.
  const slip = !my && Math.abs(el) > .86; if (slip) push.addScaledVector(basisU, -Math.sign(el) * .45);
  // The flight computer keeps the range you chose, and holds position when you let go,
  // so recoil rocks the ship back and it eases home again.
  if (mx || my || mz2 || slip) hold.copy(ship.pos).sub(focus).addScaledVector(tmp.copy(ship.vel).sub(focusV), .4);
  if (mz2 || far < .5) S.range = clamp(hold.length(), 1, TUNE.far); else hold.setLength(S.range); { tmp.copy(focus).add(hold).sub(ship.pos); if (mx || my || mz2 || slip) tmp.copy(basisF).multiplyScalar(mz2 || far < .5 ? 0 : d - S.range); ship.vel.addScaledVector(tmp.multiplyScalar(1.6).clampLength(0, 34), dt); }
  // Boost: the ship lies along its path and lights the engines, while the slot keeps facing the object.
  if (S.burn > .05) {
    const go = V(0, 0, -1).applyQuaternion(ship.quat), rel = tmp.copy(ship.vel).sub(focusV), side = rel.addScaledVector(basisF, -rel.dot(basisF)).length(); ship.vel.addScaledVector(go, TUNE.boost * S.burn * dt); if (S.flee) S.range = clamp(d, 1, TUNE.far); else ship.vel.addScaledVector(basisF, side * side / Math.max(d, 30) * dt);  // round the object, or straight off when something is after you
    hold.copy(ship.pos).sub(focus).addScaledVector(tmp.copy(ship.vel).sub(focusV), .4); hold.setLength(S.range);
  }
  ship.vel.addScaledVector(push, TUNE.accel * dt);
  { const k = damp(2, dt); ship.vel.addScaledVector(brace, k); brace.multiplyScalar(1 - k); }
  // With the stick released the flight computer matches speed with the object.
  tmp.copy(ship.vel).sub(focusV).multiplyScalar(Math.exp(-TUNE.drag * (S.flee ? 1 - .55 * S.burn : 1) * dt)); ship.vel.copy(focusV).add(tmp); ship.pos.addScaledVector(ship.vel, dt);
  const pts = [-20, -10, 0, 10, 20].map(z => wreck.warp(V(0, 0, z)).applyQuaternion(ship.quat).add(ship.pos)), hit = thing.shipContact(pts, 4.7, ship, 160);
  if (hit > 1.4 && S.inv <= 0) { const o = thing.bumped; shards.burst(o.at, focusV, 10, 18, .7); for (let i = 0; i < 16; i++) glow.emit(o.at.x, o.at.y, o.at.z, rnd(-26, 26) + focusV.x, rnd(-26, 26) + focusV.y, rnd(-26, 26) + focusV.z, rnd(.3, .9), rnd(.4, 1), 0, 4, 1.8, .6, 1); audio.impact(.8); wreck.dent(o.at, clamp(hit * .07, .12, 1.3), clamp(1.8 + hit * .12, 2, 4.2), hit > 11); if (hit > 12) wreck.bend(V().copy(o.at).sub(ship.pos).applyQuaternion(q1.copy(ship.quat).invert()).setZ(0).normalize().multiplyScalar(-Math.min(.09, hit * .003))); hurt(o.loose ? clamp(hit * 1.7, 3, 34) : clamp(hit * 3.2, 6, 70)); say((o.loose ? 'Hit by debris: ' : 'You bumped the ') + o.p.name.replace(/^(?!S\d|P\d|Dragon|Shuttle|Kibo|Colum|Zar|Zv|Star|Quest|Dest)./, c => c.toLowerCase())); crew.scare(o.at, 22); }
  S.gap = Math.max(0, Math.min(...pts.map(p => thing.clearance(p))) - 4.7); S.hull = Math.min(100, S.hull + .7 * dt);
}
function aimFree(dt) {
  // Touch: the circle stays put and the ship turns under it. Mouse: the circle follows the pointer, and the screen edges turn the ship.
  if (input.mouse) { input.sx = input.rx; input.sy = input.ry; const e = v => Math.sign(v) * Math.max(0, Math.abs(v) - .62) * 3.2; if (S.mode === 'play' && !S.center && !look.on) { S.yaw += e(input.rx) * dt; S.pitch += e(input.ry) * .7 * dt; } }
  else { input.sx = RET.x; input.sy = RET.y; }
  mz.copy(muzzle).applyQuaternion(ship.quat).add(ship.pos);
  if (look.on || look.k > .04) { const h = thing.ray(mz, V().copy(mz).addScaledVector(aim.dir, 900)); aim.part = h?.part || null; aim.point.copy(mz).addScaledVector(aim.dir, h ? h.at.distanceTo(mz) : 200); return; }  // looking around: the ship keeps pointing where it was
  ray.setFromCamera(tmp2.set(input.sx, input.sy, 0), camera); const o = ray.ray.origin, far = V().copy(o).addScaledVector(ray.ray.direction, 900), h = thing.ray(o, far);
  aim.part = h?.part || null; const pest = aim.pest = nt.sight(o, ray.ray.direction, h ? h.at.distanceTo(o) + 4 : 400); if (pest) aim.part = null; pickTarget(dt, o, ray.ray.direction);
  if (S.center) {  // swing round to face the object
    // Measured against the way the ship faces, so that it also works when the object is straight below or above.
    const u = ray.ray.direction, w = tmp.copy(focus).sub(o).normalize(), ahead = tmp3.set(vR.z, 0, -vR.x), wr = w.dot(vR), wf = w.dot(ahead), flat = Math.hypot(wr, wf);
    const a = Math.atan2(wr, wf) - Math.asin(clamp(u.dot(vR) / Math.max(.35, Math.abs(Math.cos(Math.asin(vF.y)))), -1, 1)), dy = Math.atan2(Math.sin(a), Math.cos(a)) * near(Math.sqrt(1 - vF.y * vF.y), .1, .5), dp = Math.atan2(w.y, flat) - Math.atan2(u.y, u.dot(ahead));
    S.yaw += dy * damp(3.2, dt); S.pitch += dp * damp(3.2, dt); if (Math.hypot(dy, dp) < .006) S.center = false;
  }
  if (pest) { aim.point.copy(pest.p); const t = pest.p.distanceTo(mz) / TUNE.shotSpeed; aim.point.addScaledVector(tmp.copy(pest.v).sub(ship.vel), t); }  // lead it
  else if (h) { aim.point.copy(h.at); const t = h.at.distanceTo(mz) / TUNE.shotSpeed; thing.velAt(h.body, h.at, tmp); aim.point.addScaledVector(tmp.sub(ship.vel), t); }
  else { const t = o.distanceTo(focus); aim.point.copy(o).addScaledVector(ray.ray.direction, t).addScaledVector(tmp.copy(focusV).sub(ship.vel).clampLength(0, 40), t / TUNE.shotSpeed); }
  aim.dir.copy(aim.point).sub(mz).normalize();
}
const hotHole = new THREE.Color(), q2 = new THREE.Quaternion();
// A Starlink arriving: flash, molten spray, a puff of its own propellant, and wreckage.
function impactFx(at, n, vb, k) {
  glow.emit(at.x, at.y, at.z, vb.x, vb.y, vb.z, .1, 12 * k, 7, 4, 3.4, 2.6, 1); glow.emit(at.x, at.y, at.z, vb.x + n.x * 6, vb.y + n.y * 6, vb.z + n.z * 6, .42, 5 * k, 8, 2.4, .8, .22, .8, 1);
  for (let i = 0; i < 26 * k; i++) { tmp.randomDirection().multiplyScalar(.8).add(n).multiplyScalar(rnd(12, 85)); glow.emit(at.x, at.y, at.z, tmp.x + vb.x, tmp.y + vb.y, tmp.z + vb.z, rnd(.3, 1.5), rnd(.4, 1.25), -.3, 4, rnd(1.2, 2.6), rnd(.3, 1), 1); }
  for (let i = 0; i < 5; i++) { tmp.randomDirection().add(n).multiplyScalar(rnd(4, 17)); smoke.emit(at.x, at.y, at.z, tmp.x + vb.x, tmp.y + vb.y, tmp.z + vb.z, rnd(.7, 1.6), 3, 13, .5, .5, .53, .3, .5); }
  crew.scare(at, 14); if (flash.intensity < 15000) { flash.position.copy(at).addScaledVector(n, 5); flash.intensity = 16000 * k; }
}
const landed = s => { if (!s.hit && !s.mini) S.landed++; s.hit = 1; };
function shotsFree(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.age += dt;
    if (s.bomb) { if (bombStep(s, dt)) shots.splice(shots.indexOf(s), 1); continue; }
    if (s.stuckIn) { const e = s.stuckIn, q = e.p.halves && e.p.halves[+(e.l[e.p.ax] > e.p.weak[e.p.ax])]; if (q) e.p = q; if (e.p.alive) { thing.on(e.p, e.l, s.p); s.v.copy(thing.velAt(e.p.body, s.p)); s.q.copy(e.p.body.q).multiply(e.p.Q).multiply(e.q); } else { s.stuckIn = null; s.spent = 1; s.age = 0; s.rs = rnd(-4, 4); s.v.addScaledVector(tmp.randomDirection(), 6); } continue; }
    if (s.age > (s.spent ? 9 : 7)) { shots.splice(i, 1); continue; }
    const to = V().copy(s.p).addScaledVector(s.v, dt); if (s.spent) { s.p.copy(to); continue; }
    if (S.live?.thrown && passes(s.p, to, S.live.p, 3)) { S.live.fuse = 99; landed(s); s.spent = 1; s.age = 0; s.p.copy(to); say('You shot it out of the sky'); continue; }
    crew.hit(s.p, to, s.v, 2.4); if (nt.hit(s.p, to, s.v)) { landed(s); s.spent = 1; s.age = 0; s.rs = rnd(-9, 9); s.v.multiplyScalar(.6); s.p.copy(to); continue; } const h = thing.ray(s.p, to, .5); if (!h || h.part === s.through) { s.p.copy(to); continue; }
    const p = h.part, vb = thing.velAt(h.body, h.at), rel = V().copy(s.v).sub(vb), m = TUNE.shotMass, sp = rel.length(), thin = p.k.thin; S.shots++; landed(s);
    const into = rel.clone().multiplyScalar(1 / sp), l = h.local, mast = p.wing && /^Solar wing/.test(p.name) && Math.abs(l.x - p.c.x) < 1.5, power = clamp(sp / 125, .2, 1.4), loud = clamp(1.15 - h.at.distanceTo(ship.pos) / 420, .4, 1);
    if (thin && !mast) {  // Rips through the thin sheet of a wing. The sheet can't hold much force, so it billows and tears and the satellite flies on.
      thing.strike(h, rel.clone().multiplyScalar(m * .1), 13, { dent: .55 * power, into, wide: 2.7, hole: 1.25 }); s.v.addScaledVector(rel, -.1); s.rs += rnd(-3, 3); s.wob += rnd(-.6, .6); s.through = p; s.p.copy(to);
      shards.burst(h.at, tmp3.copy(vb).addScaledVector(rel, .25).clone(), 9, 18, .6); glow.emit(h.at.x, h.at.y, h.at.z, vb.x, vb.y, vb.z, .06, 5, 2, 2.6, 2.2, 1.6, .7); audio.rip(.8 * loud); shake(.12); continue;
    }
    if (p.fine && p.kind === 'fin') {  // A wing, door or flap is only a skin over ribs: straight in one side and out of the other.
      const J = rel.clone().multiplyScalar(m * .4); thing.strike(h, J, TUNE.shotDamage * power, { dent: .5 * power, into, wide: 2.1, hole: .95 }); s.v.addScaledVector(J, -1 / m); s.rs += rnd(-6, 6); s.wob += rnd(-2, 2); s.through = p; s.p.copy(to); if (s.v.distanceTo(vb) < 45) { s.spent = 1; s.age = 0; }
      impactFx(h.at, h.n, vb, .55); shards.burst(h.at, tmp3.copy(vb).addScaledVector(rel, .3).clone(), 12, 26, .7, chips(p)); shake(.3); audio.impact(loud * .8); navigator.vibrate?.(14); continue;
    }
    // Something that can hold it. The part of its speed that points into the metal is stopped by crushing; the part that runs along the surface only
    // meets friction, so a glancing hit scrapes and skids off while a square one gives up everything it has.
    const vn = -rel.dot(h.n), along = rel.clone().addScaledVector(h.n, vn), vt = along.length(), Jn = m * vn * (mast ? .55 : 1.07), Jt = Math.min(m * vt * .7, .38 * Jn), J = h.n.clone().multiplyScalar(-Jn); if (vt > .1) J.addScaledVector(along, Jt / vt);
    const square = vn / sp, deep = (p.k.air || p.k.boom ? .95 : .6) * clamp(vn / 125, 0, 1.3), stick = !mast && square > .8 && sp > 70 && Math.random() < .3 && shots.filter(o => o.stuckIn?.p === p).length < 3;
    thing.strike(h, J, TUNE.shotDamage * (.25 + .75 * square) * power, { dent: deep, into: into.clone().addScaledVector(h.n, -.6), wide: mast ? 1.6 : 2.3, hole: square > .4 ? 1.05 : 0 });
    s.v.addScaledVector(J, -1 / m); s.squash = Math.min(s.squash || 1, 1 - .5 * square * power);
    if (mast) { s.through = p; s.rs += rnd(-9, 9); s.wob += rnd(-2, 2); s.p.copy(to); }
    else if (stick) { const q = s.q.clone().premultiply(q1.copy(p.body.q).invert()).premultiply(q1.copy(p.Q).invert()); s.stuckIn = { p, l: l.clone().addScaledVector(h.nl, .5 - deep), q }; s.rs = s.wob = 0; const old = shots.filter(o => o.stuckIn); if (old.length > 28) shots.splice(shots.indexOf(old[0]), 1); }
    else { s.p.copy(h.at).addScaledVector(h.n, 1); s.v.addScaledVector(tmp.randomDirection(), sp * .05); s.rs = rnd(-8, 8); s.wob = rnd(-2, 2); s.through = p; if (square > .55) { s.spent = 1; s.age = 0; } }
    impactFx(h.at, h.n, vb, (s.mini ? .7 : 1) * (.35 + .65 * square)); shards.burst(h.at, tmp3.copy(vb).addScaledVector(h.n, 14).addScaledVector(along, .4).clone(), 4 + 8 * square | 0, 34, p.fine ? .55 : .8, chips(p)); shake(.5 * square + .1);
    if (p.fine && square > .4) shards.burst(h.at, tmp3.copy(vb).addScaledVector(h.n, 9).clone(), 7, 16, 1, chips(p));  // torn-off skin and tiles
    if (p.fine && square > .55 && !stick) shots.splice(i, 1);  // it went in
    if (square > .45 && !mast) audio.impact(loud); else audio.scrape(loud); navigator.vibrate?.(14);
  }
}

/* ---------- The Starlink bomb ---------- */
// It sticks where it lands, beeps, collapses inward, then goes off and throws a shell of small Starlinks through whatever is left.
function dropBomb() {
  if (S.bomb > 0 || S.live || S.aligned < .97) return; mz.copy(muzzle).applyQuaternion(ship.quat).add(ship.pos); slotN.set(0, 1, 0).applyQuaternion(ship.quat);
  if (shots.length >= NS) shots.shift(); S.live = { p: mz.clone(), v: slotN.clone().multiplyScalar(TUNE.bombSpeed).add(ship.vel), q: ship.quat.clone().multiply(LAY), rs: 1.4, wob: 0, age: 0, bomb: 1, fuse: 0, tick: 0 }; shots.push(S.live); S.bombs++; S.spentSpicy++;
  ship.vel.addScaledVector(slotN, -6); shake(.9); audio.bombAway(); navigator.vibrate?.(40); input.bomb = false;
}
// An astronaut pried it off: it comes back at where the ship is going to be, so moving away or shooting it both work.
function throwBack(s) {
  const to = V().copy(ship.pos).sub(s.p), t = to.length() / Math.max(TUNE.throwSpeed, to.length() / 4); s.stuck = null; s.loose = 1; s.thrown = t + .5; s.fuse = .01; s.v.copy(ship.vel).addScaledVector(to, 1 / t); s.rs = 5; s.wob = 1.5;
  audio.whoosh?.(); audio.alarm(); say('They threw it back! Shoot it or get out of the way'); navigator.vibrate?.([30, 40, 30]);
}
const onShip = (p, pad) => { const l = tmp3.copy(p).sub(ship.pos).applyQuaternion(q1.copy(ship.quat).invert()); return Math.abs(l.z) < 26 + pad && Math.hypot(l.x, l.y) < 4.6 + pad; };
const passes = (a, b, p, r) => { const d = tmp2.copy(b).sub(a), t = clamp(tmp3.copy(p).sub(a).dot(d) / (d.lengthSq() || 1), 0, 1); return tmp3.copy(a).addScaledVector(d, t).distanceTo(p) < r; };
function bombStep(s, dt) {
  if (s.stuck) {
    const st = s.stuck, hv = st.p.halves; if (hv) st.p = hv[+(st.l[st.p.ax] > st.p.weak[st.p.ax])]; if (!st.p.alive) { s.stuck = null; s.v.copy(st.p.body.v); s.fuse = Math.max(s.fuse, TUNE.bombFuse * .6); s.loose = 1; }
    else { thing.on(st.p, st.l, s.p); s.v.copy(thing.velAt(st.p.body, s.p)); s.p.addScaledVector(thing.face(st.p, st.n, st.l, tmp), .8); s.rs = 0; s.wob = 0; }
  } else {
    const to = V().copy(s.p).addScaledVector(s.v, dt), h = s.loose ? null : thing.ray(s.p, to, 1); s.p.copy(to);
    if (h) { s.stuck = { p: h.part, l: h.local.clone(), n: h.nl.clone() }; s.p.copy(h.at); audio.clank(); audio.thud(1); shake(.6); s.racer = crew.defuse(s, h.at, h.n); say(s.racer ? 'An astronaut is going for your Spicy Starlink. Shoot near them!' : 'Spicy Starlink stuck to: ' + h.part.name); crew.scare(h.at, 52); const J = V().copy(s.v).sub(h.body.v).multiplyScalar(TUNE.shotMass); thing.impulse(h.body, h.at, J); thing.shove(h.part, h.at, J); }
    else if (s.age > 6) s.fuse = Math.max(s.fuse, .01);
  }
  if (s.stuck || s.fuse > 0) s.fuse += dt; if (s.thrown && onShip(s.p, 3)) s.fuse = 99;
  const long = s.thrown ? s.thrown : s.racer?.state === 'defuse' ? TUNE.raceFuse : TUNE.bombFuse;
  // The only thing that gives it away: a small red lamp that blinks and beeps, faster and faster once it has landed.
  const f = Math.min(1, s.fuse / long); s.tick -= dt; if (s.tick <= 0) { s.tick = s.fuse > 0 ? .19 - .14 * f : .5; s.lit = s.fuse > 0 ? .07 : .16; audio.tick(f); } s.lit -= dt;
  if (s.lit > 0) for (const y of [-1, 1]) { tmp.set(0, y, 0).applyQuaternion(s.q).add(s.p); glow.emit(tmp.x, tmp.y, tmp.z, s.v.x, s.v.y, s.v.z, .04, 3.4 + 3 * f, 0, 5, .3, .22, .9); }
  if (f < 1) return false;
  const at = s.p.clone(), v = s.v.clone(); if (s.stuck) at.addScaledVector(thing.face(s.stuck.p, s.stuck.n, s.stuck.l, tmp), .4); S.live = null; S.bomb = TUNE.bombWait; S.slow = 1.5;
  bang(at, v, 1); thing.explode(at, TUNE.bombGas, true); fragments(at, v, s.thrown ? TUNE.bombPieces / 6 | 0 : TUNE.bombPieces, TUNE.bombMetal, 170, 520); gasOnShip(at, TUNE.bombGas); return true;
}
// What an explosion does in a vacuum. There is no air to carry a shock wave, so only two things reach anyone: gas, which thins out with
// the square of the distance, and pieces of metal, which fly in straight lines at full speed until something stops them.
const FN = 260, frags = [], fragMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), FN); fragMesh.count = 0; fragMesh.frustumCulled = false; scene.add(fragMesh);
function fragments(at, v, n, momentum, lo, hi) {
  let sum = 0; const list = []; for (let i = 0; i < n; i++) { const d = V().randomDirection(), q = Math.random(), sp = lo + (hi - lo) * q * q; sum += sp; list.push({ p: at.clone().addScaledVector(d, .8), v: d.multiplyScalar(sp).add(v), t: 0, s: rnd(.5, 1.5), hot: rnd(.5, 1) }); }
  const m = momentum / sum; for (const f of list) { f.m = m; frags.push(f); } while (frags.length > FN) frags.shift();
}
function gasOnShip(at, gas) { const r = tmp3.copy(ship.pos).sub(at), d = r.length(), J = gas * .5 * (1 - d / Math.sqrt(d * d + 230 / Math.PI)), dv = J / 160; ship.vel.addScaledVector(r.normalize(), dv); if (dv > .25) shake(Math.min(4, dv * 1.5)); if (dv > 1) { const n = V().copy(at).sub(ship.pos).normalize(), z = V(0, 0, clamp(V().copy(at).sub(ship.pos).dot(V(0, 0, 1).applyQuaternion(ship.quat)), -20, 20)).applyQuaternion(ship.quat).add(ship.pos); wreck.dent(z.addScaledVector(n, 4.5), Math.min(1.2, dv * .16), Math.min(5, 2 + dv * .4), dv > 5); } if (dv > 1) hurt(Math.min(60, dv * 9)); }
function fragsStep(dt) {
  for (let i = frags.length - 1; i >= 0; i--) {
    const f = frags[i], to = tmp3.copy(f.p).addScaledVector(f.v, dt).clone(); f.t += dt; if (f.t > 1.6) { frags.splice(i, 1); continue; }
    if (S.mode === 'play') { const a = V().copy(f.p).sub(ship.pos).applyQuaternion(q1.copy(ship.quat).invert()), b = V().copy(to).sub(ship.pos).applyQuaternion(q1); let hit = false; for (let k = 0; k <= 4 && !hit; k++) { const l = tmp.copy(a).lerp(b, k / 4); hit = Math.abs(l.z) < 26 && Math.hypot(l.x, l.y) < 4.6; if (hit) f.p.copy(f.p).lerp(to, k / 4); }
      if (hit) { wreck.dent(f.p, .14, 1.3); shards.burst(f.p, ship.vel, 4, 26, .5); glow.emit(f.p.x, f.p.y, f.p.z, ship.vel.x, ship.vel.y, ship.vel.z, .08, 5, 3, 4, 3, 2, 1); audio.impact(.45); if (S.inv > 0) S.hull = Math.max(1, S.hull - 3); else hurt(6); frags.splice(i, 1); continue; } }
    crew.hit(f.p, to, f.v, 1.1); const h = thing.ray(f.p, to); if (!h) { f.p.copy(to); continue; }
    const vb = thing.velAt(h.body, h.at).clone(), rl = V().copy(f.v).sub(vb), thin = h.part.k.thin; thing.strike(h, rl.clone().multiplyScalar(f.m * (thin ? .25 : 1)), thin ? 11 : 26, { hole: .7 });
    glow.emit(h.at.x, h.at.y, h.at.z, vb.x, vb.y, vb.z, .07, 4.5, 2, 4.5, 3.8, 2.8, 1); shards.burst(h.at, tmp2.copy(vb).addScaledVector(rl, thin ? .12 : -.05).clone(), 2, 22, .55);
    if (thin) { f.v.addScaledVector(rl, -.25); f.p.copy(to); f.s *= .8; } else { for (let k = 0; k < 4; k++) { tmp.randomDirection().add(h.n).multiplyScalar(rnd(20, 90)); glow.emit(h.at.x, h.at.y, h.at.z, tmp.x + vb.x, tmp.y + vb.y, tmp.z + vb.z, rnd(.2, .7), rnd(.25, .6), 0, 3.4, 1.7, .6, 1); } frags.splice(i, 1); }
  }
}
const hotMetal = new THREE.Color();
function fragsDraw() {
  fragMesh.count = frags.length; frags.forEach((f, i) => { const sp = f.v.length(), k = f.hot * Math.exp(-f.t * 1.5); q1.setFromUnitVectors(zAxis, tmp.copy(f.v).multiplyScalar(1 / Math.max(sp, 1e-3))); fragMesh.setMatrixAt(i, m4.compose(f.p, q1, s1.set(.16 * f.s, .16 * f.s, .5 + sp * .011 * Math.min(1, f.t * 12)))); fragMesh.setColorAt(i, hotMetal.setRGB(.05 + 5 * k, .045 + 3.6 * k * k, .04 + 2.6 * k ** 3.4)); }); fragMesh.instanceMatrix.needsUpdate = true; if (fragMesh.instanceColor) fragMesh.instanceColor.needsUpdate = true;
}
// The gas itself: a thin hot shell that never slows down, so it goes from blinding to nothing in a fraction of a second.
const blasts = Array.from({ length: 3 }, () => { const u = { t: { value: 1 }, c: { value: new THREE.Color() }, noise: { value: noise } }, m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 24), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'uniform sampler2D noise; varying vec3 n,e,o; void main(){ o=normalize(position); float k=texture2D(noise,o.xy*.8+o.z*.5).r-.5; vec3 p=position*(1.+k*.45); vec4 m=modelViewMatrix*vec4(p,1.); n=normalMatrix*normal; e=-m.xyz; gl_Position=projectionMatrix*m; }',
  fragmentShader: `uniform sampler2D noise; uniform float t; uniform vec3 c; varying vec3 n,e,o;
    void main(){ float q=clamp(abs(dot(n,e))/max(length(n)*length(e),1e-4),0.,1.), edge=pow(1.-q,1.5)*smoothstep(0.,.22,q); vec3 w=pow(abs(o)+1e-4,vec3(4.)); w/=w.x+w.y+w.z;
      float k=texture2D(noise,o.yz*3.4).r*w.x+texture2D(noise,o.xz*3.4).r*w.y+texture2D(noise,o.xy*3.4).r*w.z, thin=pow(1.-clamp(t,0.,1.),2.)/(1.+t*t*42.);
      vec3 hot=mix(vec3(1.,.97,.92),c,smoothstep(0.,.25,t));
      gl_FragColor=vec4(clamp(hot*(edge*.45+.42*q*q)*(.12+2.1*smoothstep(.42,.74,k))*thin*4.6,0.,9.),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, u, t: 1, r: 1, v: V() }; }); let blastI = 0;
function blastsStep(dt) { for (const b of blasts) if (b.m.visible) { b.t += dt / b.life; if (b.t >= 1) { b.m.visible = false; continue; } b.u.t.value = b.t; b.m.position.addScaledVector(b.v, dt); b.m.scale.setScalar(b.r * (.02 + b.t)); } }
// size 1 is the bomb. A fuel tank is mostly cold propellant: a dimmer flash and a great deal of instantly frozen fog.
function bang(at, v, size, cold = 0) {
  const b = blasts[blastI = (blastI + 1) % blasts.length], R = 95 * size; Object.assign(b, { t: 0, r: R, life: .62 }); b.v.copy(v); b.u.c.value.set(cold ? 0xffd9b8 : 0xd6e0ff); b.u.t.value = 0; b.m.position.copy(at); b.m.scale.setScalar(.1); b.m.visible = true;
  // Light first: a flash that is over almost before you see it, lighting everything around by the inverse square.
  glow.emit(at.x, at.y, at.z, v.x, v.y, v.z, .022, 40 * size, 0, 9, 8.6, 8, 1); glow.emit(at.x, at.y, at.z, v.x, v.y, v.z, .075, 13 * size, 8, 5, 3.9, 2.7, .9); flash.position.copy(at); flash.intensity = 130000 * size;
  // Fine debris: white hot specks in dead straight lines, no curling and no slowing. The fast ones lead, so each streak stretches.
  for (let i = 0; i < 130 * size; i++) { tmp.randomDirection(); const sp = rnd(50, 330) * (.4 + .6 * size), life = rnd(.35, 1.5), q = Math.random(); for (let k = 0; k < 3; k++) { const u = sp * (1 - k * .035); glow.emit(at.x + tmp.x * 5, at.y + tmp.y * 5, at.z + tmp.z * 5, tmp.x * u + v.x, tmp.y * u + v.y, tmp.z * u + v.z, life * (1 - k * .2), rnd(.3, .75) * (1 - k * .2), -.25, 4, 1.6 + 1.6 * q, .5 + 1.9 * q, 1); } }
  // What is left of the gas: a faint haze, lit by the sun, thinning evenly in every direction.
  for (let i = 0; i < 20 + cold * 34; i++) { tmp.randomDirection().multiplyScalar(rnd(18, 62) * (cold ? 1 : 1.5)); const l = rnd(.5, 1.3) + cold * .7; smoke.emit(at.x, at.y, at.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, l, 3, 34 * l, .8, .84, .92, cold ? .13 : .06, 0); }
  for (let i = 0; i < 60 + cold * 150; i++) { tmp.randomDirection().multiplyScalar(rnd(6, 75)); ice.emit(at.x, at.y, at.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(1.5, 5), rnd(.25, .8), 0, 1.5, 1.7, 2, 1); }
  shards.burst(at, v, 60 * size | 0, 90, 1.1); crew.blast(at, 13 * size, v); nt.blast(at, 46 * size); crew.scare(at, 60 * size); audio.bang(cold ? .6 : 1); navigator.vibrate?.(cold ? 90 : [90, 40, 160]);
}
const zAxis = V(0, 0, 1);
function drawFree(dt) {
  fragsDraw();
  holeMesh.count = thing.holes.length; thing.holes.forEach((h, i) => { thing.on(h.p, h.l, tmp); q1.setFromUnitVectors(zAxis, thing.face(h.p, h.n, h.l, tmp2)).multiply(q2.setFromAxisAngle(zAxis, h.a)); holeMesh.setMatrixAt(i, m4.compose(tmp, q1, s1.set(h.s * .8, h.s * .6, 1))); const c = Math.max(0, 1 - (thing.t - h.t) / 1.6); holeMesh.setColorAt(i, hotHole.setRGB(.004 + 5 * c * c, .003 + 1.5 * c ** 3.5, .002 + .3 * c ** 6)); }); if (holeMesh.instanceColor) holeMesh.instanceColor.needsUpdate = true; holeMesh.instanceMatrix.needsUpdate = true;
  const L = thing.leaks.slice(-6); let air = 0;
  jets.forEach((j, i) => { const l = L[i]; if (!l) { j.set(0, 0); return; } const b = l.p.body, k = l.p.air * l.k; thing.on(l.p, l.l, tmp); thing.face(l.p, l.n, l.l, tmp2); j.group.position.copy(tmp); j.group.quaternion.setFromUnitVectors(zAxis, tmp2); j.group.scale.setScalar(.11 + .14 * k); j.set(.35 + .65 * k, S.t); air += k;
    const n = tmp2.clone(), at = tmp.clone(); if (Math.random() < 75 * dt) spray(at, thing.velAt(b, at), n, 1 + 2 * k | 0, 34); });
  if (S.mode === 'play') audio.vent(Math.min(.55, air * .3));
}
/* ---------- The goal ---------- */
// Break it up until even the biggest piece left is small. That is 100 percent. Stars for doing it, for speed and for thrift. `left` is how much of the mass may still hang together.
const GOAL = { iss: { name: 'Station', the: 'the station', time: 100, shots: 280, left: .24 }, hubble: { name: 'Hubble', the: 'Hubble', time: 45, shots: 100, left: .46 }, webb: { name: 'Webb', the: 'Webb', time: 30, shots: 60, left: .45 }, shuttle: { name: 'Shuttle', the: 'the shuttle', time: 60, shots: 150, left: .34 }, starship: { name: 'Crew Starship', the: 'the crew Starship', time: 60, shots: 170, left: .34 }, neutron: { name: 'Neutron', the: 'Neutron', time: 75, shots: 220, left: .36 } };
// A Spicy Starlink costs as much as ten ordinary ones.
const SPICY = 10, cost = () => S.spentLinks + SPICY * S.spentSpicy;
const list = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0], names = () => list(S.targets.map(t => GOAL[t.k].the));
// Several targets add up, with a little time to fly between them.
const par = () => S.targets.reduce((g, t, i) => ({ time: g.time + GOAL[t.k].time + (i ? 10 : 0), shots: g.shots + GOAL[t.k].shots }), { time: 0, shots: 0 });
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const scrap = () => S.targets.length > 2 ? 'Everything is scrap' : S.targets.length > 1 ? list(S.targets.map(t => GOAL[t.k].name)) + ' are scrap' : (S.cur.k === 'iss' ? 'The station' : GOAL[S.cur.k].name) + ' is scrap';
function goalStep(raw) {
  if (S.done) return;
  for (const t of S.targets) {
    const was = t.broken, m = thing.main(t.k), left = m && m.obj === t.k ? m.m / t.total : 0; t.broken = Math.max(was, t.k === 'neutron' ? nt.score(left, GOAL.neutron.left) : clamp((1 - left) / (1 - GOAL[t.k].left), 0, 1));
    if (t.broken > .9999 && was <= .9999 && S.targets.some(o => o.broken < 1)) { audio.pickup(); banner(GOAL[t.k].name + ' is scrap', 'Still to go: ' + list(S.targets.filter(o => o.broken < 1).map(o => GOAL[o.k].the)));
      // The wreck drifts off, so stay with the nearest one that is still in one piece.
      if (t === S.cur) { const d = o => thing.main(o.k).pos.distanceTo(ship.pos), next = S.targets.filter(o => o.broken < 1 && !guests.coming(o.k) && !(o.k === 'neutron' && nt.inbound)).sort((a, b) => d(a) - d(b))[0]; if (next) lookAt(next); } }
  }
  S.broken = S.targets.reduce((n, t) => n + t.broken, 0) / S.targets.length;
  if (S.broken > .9999 && !S.winT) { S.broken = 1; S.winT = 3; S.wonAt = S.time; S.used = cost(); S.spentAt = [S.spentLinks, S.spentSpicy, S.landed]; S.slow = Math.max(S.slow, 1.3); audio.pickup(); navigator.vibrate?.([40, 60, 40, 60, 120]); banner('100% destroyed', scrap()); }
  if (S.winT && (S.winT -= raw) <= 0) { S.done = true; finish(true); S.over = .01; }
}
// Hold a marker over a place in the world; if that is off the screen, park it at the edge as an arrow.
function pin(el, at) { tmp.copy(at).project(camera); const back = tmp.z > 1; let x = back ? -tmp.x : tmp.x, y = back ? -tmp.y : tmp.y; const over = Math.max(Math.abs(x) / .8, Math.abs(y) / .5), far = back || over > 1; if (far) { x /= over || 1; y /= over || 1; } el.classList.toggle('far', far); el.style.transform = `translate(${(x * .5 + .5) * W}px,${(-y * .5 + .5) * H}px)`; el.style.setProperty('--turn', Math.atan2(x * W, y * H).toFixed(2) + 'rad'); }
function hudFree() {
  // Once it is mostly in pieces, point at the one that still counts, even when it has drifted off the screen.
  const big = $('big'), on = S.cur.broken > .55 && S.cur.broken < 1 && !(S.cur.k === 'neutron' && nt.wreck >= 1) && !S.done && !S.winT && thing.bodies.length; big.classList.toggle('on', !!on); if (on) pin(big, mainPiece().pos);
  const n = thing.bodies.length; set('score', 'text', Math.floor(S.broken * 100) + '%'); set('mult', 'text', 'destroyed' + (n > 1 ? `, ${n} pieces` : '')); set('crew', 'text', `${clock(S.time)}, ${Math.round(S.gap)} m away`); set('spent', 'text', `Spent: ${NF.format(S.spentLinks)} Starlinks, ${S.spentSpicy} spicy`);
  set('pests', 'text', !nt.on ? '' : nt.biting ? 'In Neutron\'s mouth. Boost!' : S.cling ? `${S.cling} on your hull. Boost!` : nt.left ? `${nt.left} small satellite${nt.left > 1 ? 's' : ''} loose` : ''); set('hullv', 'text', Math.ceil(Math.max(0, S.hull)) + '%');
  const p = aim.part && aim.part.alive ? aim.part : null; $('tag').style.opacity = p || aim.pest ? 1 : 0; if (aim.pest) { set('tag', 'text', 'Small satellite'); $('tag').style.transform = $('ret').style.transform; }
  if (p) { const leak = thing.leaks.some(l => l.p === p); set('tag', 'text', p.name + (leak ? `, losing air ${Math.round(p.air * 100)}%` : p.cold > 1 ? ', brittle' : '')); $('tag').style.transform = $('ret').style.transform; }
}

/* ---------- First-flight walkthrough ---------- */
const COACH = [
  { at: 'turnpad', touch: 'Turn the ship: drag anywhere on the right. It points at the circle.', desk: 'Turn the ship: move the mouse. Push past the edges to turn further.', done: () => S.turned > .22 || (input.mouse && S.coachT > 3.5) },
  { at: 'fire', touch: 'Deploy Starlinks: hold this with your left thumb and aim with your right.', desk: 'Deploy Starlinks: hold the left mouse button.', done: () => S.deployed > 3 },
  { at: 'stick', touch: 'Fly around it: drag here with your left thumb.', desk: 'Fly around it: W A S D.', done: () => S.moved > .7 },
  { at: 'closer', touch: 'Approach takes you closer, Retreat backs you away. Hold either one.', desk: 'Go closer with R, back off with F.', done: () => S.ranged > .4 },
  { at: 'burn', touch: 'Boost: hold to light the engines and sweep round it, let go to stop. Steer with Move.', desk: 'Boost: hold Space to light the engines and sweep round it. Steer with W A S D, and keep firing.', done: () => S.boosted > .7 },
  { at: 'bomb', touch: 'Spicy Starlink: an explosive one with a red lamp. Point at something, then tap this once.', desk: 'Spicy Starlink: an explosive one with a red lamp. Point at something, then press B.', done: () => S.bombs > 0 },
  { at: 'view', touch: 'View: look around the ship from any side. Tap it again to go back.', desk: 'V lets you drag around the ship to see any side, and V again goes back. Plus and minus zoom.', done: () => S.views > 0 && !look.on },
  { at: 'radar', touch: 'Radar: Earth goes dark and everything lights up by kind. Tap it again to go back.', desk: 'T is radar: Earth goes dark and everything lights up by kind. T again goes back.', done: () => S.coachT > 1.5 && S.radars > 0 && !radar.on },
  { at: 'slowmo', touch: 'Slow motion is up here. Double-tap the right side to face the station again.', desk: 'Q is slow motion. C turns you back to face the station.', done: () => S.coachT > 6 || S.slowmo }
];
function coachStart(force) { S.coach = force || !store.get('taught', false) ? 0 : -1; S.coachT = 0; document.body.classList.toggle('teaching', S.coach >= 0); }
function coachEnd() { S.coach = -1; store.set('taught', true); $('coach').classList.remove('on'); document.body.classList.remove('teaching'); }
function coachNext() { S.coachT = 0; if (++S.coach >= COACH.length) coachEnd(); if (COACH[S.coach]?.at !== 'view') setLook(false); }
function coachStep(dt) {
  if (game !== 'orbit' || !(S.coach >= 0)) { $('coach').classList.remove('on'); return; } const c = COACH[S.coach]; S.coachT += dt;
  if (S.coachT > .5 && c.done()) { audio.beep(); coachNext(); return; }
  set('coacht', 'text', touch ? c.touch : c.desk); set('coachn', 'text', `${S.coach + 1} of ${COACH.length}`); $('coach').classList.add('on');
  const show2 = touch || c.at === 'slowmo'; $('halo').style.opacity = show2 ? 1 : 0; if (show2) { const b = $(c.at).getBoundingClientRect(), z = Math.max(b.width, b.height) + 18; $('halo').style.cssText = `opacity:1;width:${z}px;height:${z}px;left:${b.left + b.width / 2 - z / 2}px;top:${b.top + b.height / 2 - z / 2}px`; }
}

/* ---------- HUD ---------- */
const NF = new Intl.NumberFormat('en-US'); let sayT = 0, banT = 0;
function say(t) { if (!t) return; $('say').textContent = t; $('say').classList.add('on'); sayT = 5; }
function banner(a, b, boss) { $('ban').classList.toggle('boss', !!boss); $('bant').textContent = a; $('bans').textContent = b; $('ban').classList.add('on'); banT = 3.2; }
const tmp = V(), tmp2 = V(), tmp3 = V(), inv = new THREE.Matrix4(), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), s1 = V();
const cache = {}; const set = (id, k, v) => { if (cache[id + k] !== v) { cache[id + k] = v; k === 'text' ? $(id).textContent = v : $(id).style.setProperty(k, v); } };
function hud(dt) {
  if ((sayT -= dt) < 0) $('say').classList.remove('on'); if ((banT -= dt) < 0) $('ban').classList.remove('on');
  coachStep(dt); if (S.mode !== 'play') return;
  if (game === 'entry') { entry.hud(set); set('hull', '--v', clamp(S.hull / 100, 0, 1).toFixed(3)); set('hullv', 'text', Math.ceil(Math.max(0, S.hull)) + '%'); set('mag', '--v', (S.reload > 0 ? 1 - S.reload / 3 : S.mag / 60).toFixed(3)); set('magv', 'text', S.reload > 0 ? '0' : S.mag + ''); $('hull').classList.toggle('low', S.hull < 30); return; } hudFree(); set('propn', 'text', 'Fuel'); for (const id of ['bore', 'ret', 'tag']) if (cache[id + 'opacity'] === '0') set(id, 'opacity', '');
  set('hull', '--v', clamp(S.hull / 100, 0, 1).toFixed(3)); set('prop', '--v', clamp(S.prop / 100, 0, 1).toFixed(3));
  set('mag', '--v', (S.reload > 0 ? 1 - S.reload / TUNE.reload : S.mag / TUNE.magazine).toFixed(3));
  set('hullv', 'text', Math.ceil(Math.max(0, S.hull)) + '%'); set('propv', 'text', Math.round(S.prop) + '%'); set('magv', 'text', S.reload > 0 ? '0' : S.mag + '');
  $('hull').classList.toggle('low', S.hull < 30); $('bomb').classList.toggle('off', S.bomb > 0 || !!S.live); set('bomb', '--w', (S.live ? 0 : 1 - Math.max(0, S.bomb) / TUNE.bombWait).toFixed(2)); $('burn').classList.toggle('off', S.prop < 3);
  tmp.copy(mz).addScaledVector(slotN, aim.point.distanceTo(mz)).project(camera); $('bore').style.transform = `translate(${(tmp.x * .5 + .5) * W}px,${(-tmp.y * .5 + .5) * H}px)`; $('bore').style.opacity = tmp.z < 1 ? 1 : 0;
  $('ret').classList.toggle('lock', !!(aim.part || aim.pest)); $('ret').style.transform = `translate(${(input.sx * .5 + .5) * W}px,${(-input.sy * .5 + .5) * H}px)`;
}

/* ---------- Input ---------- */
const input = { bomb: false, mx: 0, my: 0, rx: 0, ry: .25, sx: 0, sy: .25, fire: false, burn: false, mouse: false, keys: {}, stick: null, aimP: new Map() };
const area = $('area');
area.addEventListener('contextmenu', e => e.preventDefault());
function aimDrag(e, el, start, end) {
  el.addEventListener('pointerdown', ev => { ev.preventDefault(); el.setPointerCapture?.(ev.pointerId); input.aimP.set(ev.pointerId, [ev.clientX, ev.clientY]); start(ev); });
  el.addEventListener('pointermove', ev => moveAim(ev)); for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, ev => { input.aimP.delete(ev.pointerId); end(ev); });
}
function moveAim(ev) {
  if (ev.pointerType === 'mouse') { input.mouse = true; if (look.on && ev.buttons & 1) lookBy(ev.movementX || 0, ev.movementY || 0); input.rx = ev.clientX / W * 2 - 1; input.ry = 1 - ev.clientY / H * 2; return; }
  const l = input.aimP.get(ev.pointerId); if (!l) return; input.mouse = false;
  if (look.on) lookBy(ev.clientX - l[0], ev.clientY - l[1]); else turnBy(ev.clientX - l[0], ev.clientY - l[1]); l[0] = ev.clientX; l[1] = ev.clientY;
}
area.addEventListener('pointerdown', e => {
  e.preventDefault(); if (S.mode !== 'play') return; area.setPointerCapture?.(e.pointerId);
  if (e.pointerType === 'mouse') { if (e.button === 2) input.bomb = true; else if (!look.on) input.fire = true; moveAim(e); return; }
  const sr = $('stick').getBoundingClientRect(), onStick = Math.hypot(e.clientX - sr.left - sr.width / 2, e.clientY - sr.top - sr.height / 2) < 70;
  if ((look.on ? onStick : e.clientX < W * .45 && !input.aimP.size || onStick) && !input.stick) { input.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; $('stick').classList.add('on'); $('stick').style.left = e.clientX + 'px'; $('stick').style.top = e.clientY + 'px'; }
  else { input.aimP.set(e.pointerId, [e.clientX, e.clientY, 1]); const t = performance.now(); if (t - (input.tapT || -1e3) < 320 && input.aimP.size < 2 && !look.on) S.center = true; input.tapT = t; }
});
area.addEventListener('pointermove', e => {
  const s = input.stick; if (s && e.pointerId === s.id) {
    let x = (e.clientX - s.x) / 52, y = (e.clientY - s.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    input.mx = x; input.my = -y; $('knob').style.transform = `translate(${x * 28}px,${y * 28}px)`;
  } else moveAim(e);
});
const release = e => {
  if (input.stick?.id === e.pointerId) { input.stick = null; input.mx = input.my = 0; $('knob').style.transform = ''; $('stick').classList.remove('on'); $('stick').style.left = $('stick').style.top = ''; }
  else { input.aimP.delete(e.pointerId); if (e.pointerType === 'mouse') input.fire = false; }
};
area.addEventListener('pointerup', release); area.addEventListener('pointercancel', release);
// Deploy is for the left thumb and only fires, so a shaky hold never spoils the aim.
const trigger = on => { input.fire = on; $('fire').classList.toggle('down', on); };
$('fire').addEventListener('pointerdown', e => { e.preventDefault(); $('fire').setPointerCapture?.(e.pointerId); trigger(true); }); for (const k of ['pointerup', 'pointercancel']) $('fire').addEventListener(k, () => trigger(false));
const setBurn = on => { input.burn = on; $('burn').classList.toggle('down', on); };
aimDrag(null, $('burn'), () => setBurn(true), () => setBurn(false));
aimDrag(null, $('bomb'), () => { input.bomb = true; $('bomb').classList.add('down'); }, () => { $('bomb').classList.remove('down'); });
for (const [id, k] of [['closer', 'closer'], ['back', 'back']]) { $(id).addEventListener('pointerdown', e => { e.preventDefault(); $(id).setPointerCapture?.(e.pointerId); input[k] = true; }); for (const ev of ['pointerup', 'pointercancel']) $(id).addEventListener(ev, () => { input[k] = false; }); }
$('view').onclick = () => setLook(!look.on); $('radar').onclick = () => setRadar(!radar.on); $('zin').onclick = () => setZoom(look.zoom / 1.25); $('zout').onclick = () => setZoom(look.zoom * 1.25);
const toggleSlow = () => { S.slowmo = !S.slowmo; $('slowmo').setAttribute('aria-pressed', S.slowmo); }; $('slowmo').onclick = toggleSlow;
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase();
  if (S.mode === 'play' && (k === ' ' || k.startsWith('arrow'))) e.preventDefault();
  if (!e.repeat) { if (k === 'p' || k === 'escape') S.mode === 'play' ? pause() : S.mode === 'pause' && resume(); if (k === 'm') toggleMute(); if (k === 't' && S.mode === 'play' && game === 'orbit') setRadar(!radar.on); if (k === 'q') toggleSlow(); if (k === 'c') { setLook(false); S.center = true; } if (k === 'v' && S.mode === 'play') setLook(!look.on); if (k === '-' || k === '_') setZoom(look.zoom * 1.25); if (k === '=' || k === '+') setZoom(look.zoom / 1.25); if (k === 'b' || k === 'e') input.bomb = true; }
  input.keys[k] = true;
});
addEventListener('keyup', e => { input.keys[e.key.toLowerCase()] = false; });
const letGo = () => { input.keys = {}; input.fire = input.bomb = input.closer = input.back = false; setBurn(false); for (const b of ['bomb', 'fire']) $(b).classList.remove('down'); input.aimP.clear(); };
addEventListener('blur', letGo);

/* ---------- Aiming ---------- */
const aim = { part: null, point: V(0, 0, -260), dir: V(0, 0, -1) }, ray = new THREE.Raycaster();
/* ---------- Weapons ---------- */
const SL = starlinkGeometry(), NS = 150;
const inst = (g, m) => { const o = new THREE.InstancedMesh(g, m, NS); o.frustumCulled = false; o.count = 0; o.castShadow = o.receiveShadow = !m.isMeshBasicMaterial; scene.add(o); return o; };
const slBody = inst(SL.body, M.sat), slPanel = inst(SL.panel, folding(M.satPanel.clone())), slOpen = new THREE.InstancedBufferAttribute(new Float32Array(NS), 1).setUsage(THREE.DynamicDrawUsage);
SL.panel.setAttribute('open', slOpen); slPanel.customDepthMaterial = folding(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
const slStreak = inst(SL.streak, new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 1.2, 1.7), transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false }));
// The one difference on an explosive Starlink: a little red lamp through the middle, so it shows on both faces.
const bombLamp = new THREE.Group(); bombLamp.add(new THREE.Mesh(new THREE.CapsuleGeometry(.3, 1.15, 6, 14), new THREE.MeshBasicMaterial()), new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .95, 16), M.dark)); bombLamp.visible = false; scene.add(bombLamp);
const slotN = V(), mz = V(), noseDir = V();
const LAY = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
// Every Starlink kicks the ship back hard. Right after each kick the flight computer pushes back against part of it, or a long burst would carry you out of range.
const brace = V();
function shoot() {
  slotN.set(0, 1, 0).applyQuaternion(ship.quat); mz.copy(muzzle).applyQuaternion(ship.quat).add(ship.pos);
  if (shots.length >= NS) shots.shift();
  // Straight out of the slot, square to the hull, carrying the ship's own velocity. No steering afterwards.
  shots.push({ p: mz.clone(), v: slotN.clone().multiplyScalar(TUNE.shotSpeed).add(ship.vel), q: ship.quat.clone().multiply(LAY), rs: rnd(-2.2, 2.2), wob: rnd(-.35, .35), age: 0 });
  const k = TUNE.recoil;
  ship.vel.addScaledVector(slotN, -k); brace.addScaledVector(slotN, TUNE.brace); ship.w.add(tmp.crossVectors(tmp2.copy(mz).sub(ship.pos), tmp3.copy(slotN).multiplyScalar(-k * TUNE.twist / 5))); shake(.12 + k * .04);
  for (let i = 0; i < 5; i++) { const s = rnd(18, 70); smoke.emit(mz.x + slotN.x, mz.y + slotN.y, mz.z + slotN.z, slotN.x * s + rnd(-16, 16), slotN.y * s + rnd(-8, 8), slotN.z * s, rnd(.12, .32), 1.2, 8, .9, .94, 1, .2, 0); }
  glow.emit(mz.x + slotN.x * 2, mz.y + slotN.y * 2, mz.z + slotN.z * 2, 0, 0, 0, .06, 8, 3, 1.5, 1.2, .9, .6);
  S.spentLinks++; audio.shot(S.deployed++); if (S.deployed % 3 === 0) navigator.vibrate?.(9);
}
function boomFx(p, s, v) {
  glow.emit(p.x, p.y, p.z, v.x, v.y, v.z, .16, s * 2.2, s, 3, 2.4, 1.8, 1);
  for (let i = 0; i < 9; i++) { tmp.randomDirection().multiplyScalar(s * rnd(.6, 2)); glow.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.3, .75), s * rnd(.5, .9), s * .4, 1.7, .62, .2, .8, 2.4); }
  for (let i = 0; i < 14; i++) { tmp.randomDirection().multiplyScalar(rnd(25, 110)); glow.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.4, 1.3), rnd(.8, 1.9), -.5, 3, 1.7, .7, 1, .6); }
  for (let i = 0; i < 3; i++) { tmp.randomDirection().multiplyScalar(s * .5); smoke.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.7, 1.5), s * .5, s * 1.3, .2, .19, .2, .38, 1); }
}
function hurt(d, quiet) {
  if (S.inv > 0 || S.mode !== 'play') return; S.hull -= d; S.inv = TUNE.hurtShield; audio.hurt(); shake(2.6); $('hit').classList.remove('on'); void $('hit').offsetWidth; $('hit').classList.add('on'); navigator.vibrate?.([60, 30, 60]);
  if (!quiet) { shards.burst(ship.pos, V(0, 0, 20), 10, 45, .8); boomFx(ship.pos, 10, V()); }
  if (S.hull <= 0) { S.hull = 0; shipMesh.visible = false; for (let i = 0; i < 6; i++) boomFx(tmp2.copy(ship.pos).add(V(rnd(-8, 8), rnd(-8, 8), rnd(-22, 22))).clone(), 30, V()); shards.burst(ship.pos, V(), 110, 90, 2.4); rings.fire(ship.pos, 150, 0xffb070, 3); audio.boom(2.6); audio.engine(0); flash.position.copy(ship.pos); flash.intensity = 120000; S.slow = 1.6; finish(false); }
}
let shk = 0; const shake = a => { shk = Math.min(5, shk + a * calm); };

/* ---------- Astronauts ---------- */
const crew = new Crew(scene, M, {
  say: t => say(t), puff(p, d, v) { for (let i = 0; i < 4; i++) { const s = rnd(9, 22); smoke.emit(p.x, p.y, p.z, d.x * s + v.x + rnd(-1, 1), d.y * s + v.y + rnd(-1, 1), d.z * s + v.z + rnd(-1, 1), rnd(.2, .45), .25, 1.8, .95, .97, 1, .34); } },
  out(a) { audio.gasp(); audio.thud(.6); for (let i = 0; i < 16; i++) { tmp.randomDirection().multiplyScalar(rnd(2, 14)); ice.emit(a.p.x, a.p.y, a.p.z, tmp.x + a.v.x, tmp.y + a.v.y, tmp.z + a.v.z, rnd(.8, 2.4), rnd(.2, .5), 0, 1.4, 1.6, 1.9, 1); } say('You hit an astronaut'); },
  over: () => S.broken > .9999, throwBack: s => throwBack(s), prying(s) { audio.tick(1); },
  weld(p, v) { glow.emit(p.x, p.y, p.z, v.x, v.y, v.z, .05, rnd(.7, 1.5), 0, 5, 6, 9, .9); for (let i = 0; i < 2; i++) { tmp.randomDirection().multiplyScalar(rnd(2, 11)); glow.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.2, .7), rnd(.1, .26), 0, 4.5, 2.8, 1, 1); } },
  fixed(p, n) { audio.clank(); say('Astronauts patched: ' + p.name); }
});

/* ---------- Neutron ---------- */
const nt = new Neutron(scene, { ...M, ...MS }, buildNinePlume(noise), {
  say: t => say(t), clank() { audio.clank(); }, shake: a => shake(a), hurt: (d, quiet) => hurt(d, quiet), creak() { audio.groan(.5, 1.2); }, warn() { audio.alarm(); navigator.vibrate?.([30, 40, 30]); },
  chomp(n, side) { audio.impact(1); audio.clank(); audio.groan(1, .8); shake(3); navigator.vibrate?.([70, 30, 70]); shipMesh.position.copy(ship.pos); shipMesh.quaternion.copy(ship.quat); const l = wreck.leaks.length; wreck.chomp(n, side, nt.frames()); if (wreck.leaks.length > l && !l) { say('Your hull is split and leaking'); audio.gasp(); } },
  press(jaws, dt) { shipMesh.position.copy(ship.pos); shipMesh.quaternion.copy(ship.quat); const o = wreck.press(jaws, dt); for (const p of o.at) { shipMesh.localToWorld(p); for (let i = 0; i < 3; i++) { tmp.randomDirection().multiplyScalar(rnd(3, 18)); glow.emit(p.x, p.y, p.z, tmp.x + ship.vel.x, tmp.y + ship.vel.y, tmp.z + ship.vel.z, rnd(.2, .7), rnd(.2, .5), 0, 4, 2.2, .8, 1); } } },
  warp: v => wreck.warp(v), nibble: p => wreck.nibble(p),
  rake(side) { audio.scrape(1); audio.rip(1); audio.impact(1); shake(3); wreck.rake(side); },
  puff(p, d, v) { for (let i = 0; i < 6; i++) { const s = rnd(10, 26); smoke.emit(p.x, p.y, p.z, d.x * s + v.x + rnd(-2, 2), d.y * s + v.y + rnd(-2, 2), d.z * s + v.z + rnd(-2, 2), rnd(.3, .7), .5, 5, .95, .97, 1, .3); } },
  pop(p, v) { audio.puff(); for (let i = 0; i < 8; i++) { tmp.randomDirection().multiplyScalar(rnd(1, 7)); ice.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.6, 1.6), rnd(.15, .4), 0, 1.4, 1.6, 1.9, 1); } },
  spark(p, v) { tmp.randomDirection().multiplyScalar(rnd(6, 24)); glow.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.2, .6), rnd(.3, .7), -.3, 3.4, 1.9, .7, 1, .5); },
  // One pulse of cold gas from a small satellite: a short white cone that spreads and is gone.
jet(p, d, v, k = 1) { glow.emit(p.x, p.y, p.z, v.x, v.y, v.z, .1, .9 * k, .4, 2, 2.2, 2.6, .9); for (let i = 0; i < 7; i++) { const s = (3 + i * 2.4) * k; smoke.emit(p.x + d.x * .2 * i * k, p.y + d.y * .2 * i * k, p.z + d.z * .2 * i * k, d.x * s + v.x + rnd(-.7, .7), d.y * s + v.y + rnd(-.7, .7), d.z * s + v.z + rnd(-.7, .7), rnd(.22, .42), .3 + .06 * i, 2.6 * k, 1, 1, 1, .8); } if (k === 1 && Math.random() < .12 && p.distanceTo(ship.pos) < 60) audio.puff(); },
  lamp(p, v) { glow.emit(p.x, p.y, p.z, v.x, v.y, v.z, .16, 2.4, 0, 3.4, .5, .25, 1); },
  kill(p, v) { boomFx(p, 5, v); shards.burst(p, v, 16, 22, .6, ['#c9a24a', '#22345c', '#d8dade']); audio.impact(.9); shake(.35); navigator.vibrate?.(22); }
});
nt.crew = crew; crew.nt = nt;

/* ---------- Visitors ---------- */
const guests = new Visitors(scene, buildPlume(noise), {
  say: t => say(t), clank() { audio.clank(); }, creak() { audio.groan(.5, 1.2); }, tail: shipTail, spots: shipSpots, posts: bayPosts,
  puff(p, d, v) { for (let i = 0; i < 5; i++) { const s = rnd(10, 30); smoke.emit(p.x, p.y, p.z, d.x * s + v.x + rnd(-2, 2), d.y * s + v.y + rnd(-2, 2), d.z * s + v.z + rnd(-2, 2), rnd(.25, .6), .5, 4.5, .93, .96, 1, .3); } },
  dock(p, v) { audio.thud(.7); for (let i = 0; i < 14; i++) { tmp.randomDirection().multiplyScalar(rnd(1, 7)); smoke.emit(p.x, p.y, p.z, tmp.x + v.x, tmp.y + v.y, tmp.z + v.z, rnd(.5, 1.2), .3, 2.4, .95, .97, 1, .25); } },
  snap(p, v) { effects.snap({ max: 500 }, p, v); }
});

/* ---------- Radar view ---------- */
const radar = new Radar(renderer, scene, camera, { center: world.center, radius: 6000, hide: [world.sky, smoke.mesh, ice.mesh, dust, rings, ...jets.map(j => j.group)].flatMap(o => o.isObject3D ? [o] : o.list?.map(x => x.m) || []), keep: [glow.mesh, slStreak, plume.group, nt.plume.group, guests.plume.group, ...beams.map(b => b.m), ...blasts.map(b => b.m)] });
function setRadar(on) { if (on === radar.on) return; radar.on = on; $('radar').setAttribute('aria-pressed', on); $('key').hidden = !on; document.body.classList.toggle('radar', on); if (on) { S.radars = (S.radars || 0) + 1; audio.beep(); } }
// Color everything by what it is, and put a marker on whatever is too small to spot.
function radarPaint() {
  radar.begin(); radar.tint(shipMesh, TINT.ship, true); for (const m of [slBody, slPanel]) radar.tint(m, TINT.shot, true); radar.tint(bombLamp, TINT.bomb, true); radar.tint(crew.rope, TINT.crew, true); radar.tint(crew.quilt, TINT.crew, true); radar.tint(holeMesh, TINT.bomb, true); radar.tint(fragMesh, TINT.shot, true); radar.tint(shards.mesh, TINT.debris, true);
  for (const b of thing.bodies) {
    const whole = b === thing.main(b.obj) || b.m > 12;
    for (const p of b.parts) { let c = TINT.debris; if (b.obj === 'neutron') c = whole ? TINT.neutron : c; else if (whole) { let k = p.hp / (p.k.hp * (p.tough || 1)); for (const j of p.joints) if (j.hp > 0) k = Math.min(k, j.hp / j.max); c = health(clamp(k, 0, 1), p.tint ??= new THREE.Color()); } radar.tint(p.node, c); }
  }
  for (const a of crew.list) { const c = a.state === 'out' ? TINT.debris : TINT.crew; radar.tint(a.g, c, true); radar.mark(a.p, c, 0); }
  let loose = 0; if (nt.on) for (const s of nt.list) { const c = s.state === 'dead' ? TINT.debris : TINT.pest; radar.tint(s.g, c, true); if (s.state !== 'dead' && s.state !== 'packed') { loose++; radar.mark(s.p, c, 1); } }
  if (S.live) radar.mark(S.live.p, TINT.bomb, 2);
  const people = crew.list.filter(a => a.state !== 'out').length, row = (id, on, n) => { set(id, 'display', on ? '' : 'none'); if (n != null) set(id + 'n', 'text', n); };
  row('kcrew', people, people); row('kpest', loose, loose); set('kpestl', 'text', loose === 1 ? 'small satellite' : 'small satellites'); set('kcrewl', 'text', people === 1 ? 'astronaut' : 'astronauts'); row('knt', nt.on); row('kbad', thing.bodies.some(b => b.obj !== 'neutron')); row('kbomb', !!S.live);
}

/* ---------- Re-entry ---------- */
const entry = new Reentry({ THREE, scene, world, relight, sink: v => { S_sink = v; }, S, ship, shipMesh, skin, hull, muzzle, input, noise, glow, smoke, ice, shards, rings, flash, dust, audio, shake: a => shake(a), hurt, say, banner, finish, bang: (at, v, r) => bang(at, v, r / 95), shots: () => shots, pieces: () => buildObject('iss', DEF, MS), roll: ROLL, NF, touch });

/* ---------- Simulation ---------- */
const push = V(), basis = new THREE.Matrix4(), bx = V(), by = V(), bz = V(), wantQ = new THREE.Quaternion();
// Attitude control: thrusters turn the ship toward the wanted attitude with limited torque,
// so it has inertia, and the slot's recoil can twist it off target.
const dq = new THREE.Quaternion(), wv = V(), boostDir = V(1, 0, 0);
// Boosting with Neutron on your tail: instead of sweeping round the target, the ship points its nose away from Neutron and runs. It leans towards wherever its nose
// already is, so the engines light at once, unless something is in the way. Move still bends the path.
const fleeUp = V(), fleeDir = (out, up, k) => out.copy(ship.pos).sub(nt.at).normalize().addScaledVector(up, k).normalize();
function startFlee() {
  const nose = V(0, 0, -1).applyQuaternion(ship.quat), side = V(1, 0, 0).applyQuaternion(ship.quat); let best = -1;
  for (const u of [nose, side, side.clone().negate(), nose.clone().negate()]) { const h = thing.ray(ship.pos, fleeDir(V(), u, .9).multiplyScalar(260).add(ship.pos), 7), room = h && h.body !== nt.body ? h.at.distanceTo(ship.pos) : 260; if (room > best + 20) { best = room; fleeUp.copy(u); } }
  boostDir.copy(nose);
}
// The slot must face the target, so the ship flies as close to the chosen path as that allows. The engines light once it points that way:
// they used to wait for the path itself, and cut out whenever something fast and close pulled the slot aside.
const tailTo = V();
function orient(boosting, dt) {
  by.copy(aim.dir); if (boosting && S.flee) { bz.copy(boostDir).negate(); by.addScaledVector(bz, -by.dot(bz)); if (by.lengthSq() < .04) by.set(0, 1, 0).applyQuaternion(ship.quat).addScaledVector(bz, -tmp3.set(0, 1, 0).applyQuaternion(ship.quat).dot(bz)); by.normalize(); }
  else if (boosting) bz.copy(boostDir).negate(); else bz.copy(vU).negate();   // slot to the target; nose up on the screen, or along the flight path when boosting
  bz.addScaledVector(by, -bz.dot(by)); const l = bz.length(); if (l < .4) bz.addScaledVector(tmp3.copy(vR).addScaledVector(by, -vR.dot(by)), bz.dot(vR) < 0 ? l - .4 : .4 - l); bz.normalize(); tailTo.copy(bz);
  bx.crossVectors(by, bz).normalize(); basis.makeBasis(bx, by, bz); wantQ.setFromRotationMatrix(basis);
  dq.copy(ship.quat).invert().premultiply(wantQ); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
  const a = 2 * Math.acos(clamp(dq.w, -1, 1)), s = Math.sqrt(Math.max(1e-9, 1 - dq.w * dq.w));
  wv.set(dq.x, dq.y, dq.z).multiplyScalar(a < 1e-4 ? 0 : a / s * TUNE.turnStiff).addScaledVector(ship.w, -TUNE.turnDamp).clampLength(0, TUNE.turnMax);
  ship.w.addScaledVector(wv, dt); spinBy(ship.quat, ship.w, dt); return wv;
}
function spinBy(q, w, dt) { const l = w.length(); if (l > 1e-5) q.premultiply(dq.setFromAxisAngle(tmp3.copy(w).multiplyScalar(1 / l), l * dt)).normalize(); }
// Cold-gas thruster puffs wherever the ship is being pushed or turned.
function thrusters(f, torque, dt) {
  if ((S.puffT -= dt) > 0) return; S.puffT = .035; const turn = torque.length() > 9, move = f.length() > .15; if (!turn && !move) return;
  for (const z of [-19, 20]) {
    const at = tmp.set(0, 0, z).applyQuaternion(ship.quat), push = tmp2.copy(f); if (turn) push.addScaledVector(tmp3.crossVectors(torque, at).normalize(), .8); if (push.lengthSq() < .05) continue; push.normalize();
    const x = ship.pos.x + at.x - push.x * 4.6, y = ship.pos.y + at.y - push.y * 4.6, zz = ship.pos.z + at.z - push.z * 4.6;
    for (let i = 0; i < 3; i++) { const s = rnd(45, 95); smoke.emit(x, y, zz, -push.x * s + rnd(-9, 9) + ship.vel.x, -push.y * s + rnd(-9, 9) + ship.vel.y, -push.z * s + rnd(-9, 9), rnd(.14, .3), .7, 8, .93, .96, 1, .3); }
  }
  if (Math.random() < .3) audio.puff();
}
function step(dt) {
  S.time += dt; S.inv -= dt;
  const K = input.keys, kx = (K.d || K.arrowright ? 1 : 0) - (K.a || K.arrowleft ? 1 : 0), ky = (K.w || K.arrowup ? 1 : 0) - (K.s || K.arrowdown ? 1 : 0);
  const mx = clamp(input.mx + kx, -1, 1), my = clamp(input.my + ky, -1, 1);
  if (game === 'entry') { entry.step(mx, my, dt); return; }
  flyFree(mx, my, dt); if (S.mode !== 'play') return; aimFree(dt);
  const boost = (input.burn || K[' ']) && S.prop > 0 && !(S.dry && S.prop < 15); S.dry = S.prop <= 0 || (S.dry && S.prop < 15);
  const flee = boost && !nt.biting && (S.flee || nt.after(ship)); if (flee && !S.flee) startFlee(); S.flee = flee;
  if (flee) { if (Math.hypot(mx, my) > .25) fleeDir(tmp, tmp2.copy(vR).multiplyScalar(mx).addScaledVector(vU, my).normalize(), 1.3); else fleeDir(tmp, fleeUp, .9); boostDir.lerp(tmp, damp(5, dt)).normalize(); }
  else if (Math.hypot(mx, my) > .25) { tmp.copy(vR).multiplyScalar(mx).addScaledVector(vU, my).normalize(); boostDir.lerp(tmp, damp(5, dt)).normalize(); } else if (!boost) boostDir.copy(vR); else boostDir.addScaledVector(basisF, -boostDir.dot(basisF)).normalize();
  const torque = orient(boost, dt); thrusters(push, torque, dt);
  slotN.set(0, 1, 0).applyQuaternion(ship.quat); S.aligned = slotN.dot(aim.dir); tmp.set(0, 0, 1).applyQuaternion(ship.quat);
  const burning = boost && tmp.dot(tailTo) > (S.burn > .3 ? .15 : .45); S.burn += ((burning ? 1 : 0) - S.burn) * damp(burning ? 6 : 11, dt); audio.engine(S.burn);
  if (burning) { S.prop -= TUNE.boostCost * dt; S.boosted += dt; shake(2.5 * dt); thing.cone(tail.clone().applyQuaternion(ship.quat).add(ship.pos), tmp.clone(), 200, .2, 60, .5, 0, dt); }
  else S.prop = Math.min(100, S.prop + TUNE.fuelBack * dt);
  S.cool -= dt; if (S.bomb > 0 && (S.bomb -= dt) <= 0) audio.beep(); if (input.bomb) { if (S.bomb > 0 || S.live) input.bomb = false; else dropBomb(); }
  if (S.reload > 0) { if ((S.reload -= dt) <= 0) { S.mag = TUNE.magazine; audio.clank(); } }
  else if (input.fire && S.aligned > .94) { S.spin = Math.min(1, S.spin + dt / TUNE.spinUp); let n = 0; while (S.cool <= 0 && n++ < 3 && S.mag > 0) { shoot(); S.mag--; S.cool = Math.max(S.cool, -.05) + 1 / (TUNE.rateStart + (TUNE.rateMax - TUNE.rateStart) * S.spin); } if (S.mag <= 0) { S.reload = TUNE.reload; audio.clank(); } }
  if (!input.fire) S.spin = Math.max(0, S.spin - dt * 2);
  shotsFree(dt); fragsStep(dt); thing.step(dt); guests.step(dt, ship, S); nt.right = vR; nt.step(dt, ship, S); crew.step(dt, ship, focusV); wreck.step(dt, ship);
  if (wreck.moving) { plume.group.position.copy(wreck.warp(tail.clone().add(V(0, 0, -1)))); plume.group.quaternion.setFromUnitVectors(zAxis, wreck.turn(V(0, 0, 1), 26)); }
}

/* ---------- Drawing ---------- */
function viewFree(raw, portrait, dist) {
  const c = S.close = (S.close ?? 1) + (near(S.gap ?? 90, 6, 70) - (S.close ?? 1)) * damp(1.6, raw), [ox, oy, lx] = portrait ? [mix(23, 34, c), mix(9, 18, c), 12] : [mix(31, 56, c), mix(8, 16, c), 9], k = damp(7, raw); dist *= mix(.56, 1, c); RET.set(portrait ? .16 : .1, portrait ? .16 : .14, 0);
  // Zoom, and the look-around view: one camera arm that swings from behind the ship to any side of it.
  const L = look, e = damp(4.5, raw); L.z += (L.zoom - L.z) * damp(8, raw); if (!L.on) L.ta = L.tb = 0; L.a += (L.ta - L.a) * e; L.b += (L.tb - L.b) * e; L.k += ((L.on ? 1 : 0) - L.k) * e;
  const o = Math.max(L.k, near(Math.hypot(L.a, L.b), .05, 1)), arm = mix(dist, portrait ? 104 : 82, o) * L.z, cb = Math.cos(L.b);
  tmp.copy(ship.pos).addScaledVector(vF, -Math.cos(L.a) * cb * arm).addScaledVector(vR, Math.sin(L.a) * cb * arm + ox * (1 - o) * L.z).addScaledVector(vU, Math.sin(L.b) * arm + oy * (1 - o) * L.z); camP.lerp(tmp, k).addScaledVector(focusV, raw * (1 - k));
  tmp2.copy(ship.pos).addScaledVector(vF, 90 * (1 - o)).addScaledVector(vR, lx * (1 - o) * L.z).addScaledVector(vU, -(1 - o) - o * (portrait ? 9 : 3) * L.z); camL.lerp(tmp2, k).addScaledVector(focusV, raw * (1 - k));
  // A faint line out of the slot shows exactly where the ship is pointing before you fire.
  const b = beams[0]; if (S.mode === 'play' && !input.fire) { tmp.set(0, 1, 0).applyQuaternion(ship.quat); mz.copy(muzzle).applyQuaternion(ship.quat).add(ship.pos); b.set(mz.clone().addScaledVector(tmp, 1), mz.clone().addScaledVector(tmp, aim.point.distanceTo(mz)), .1, aim.part ? 0xff8090 : 0xcfe2ff, 1.2, .42); } else b.hide();
}
const look = { on: false, a: 0, b: 0, ta: 0, tb: 0, k: 0, zoom: clamp(+store.get('zoom', 1) || 1, .6, 3), z: 1 };
function setZoom(z) { look.zoom = clamp(z, .6, 3); store.set('zoom', +look.zoom.toFixed(2)); }
function setLook(on) {
  if (on === look.on) return; look.on = on; $('view').setAttribute('aria-pressed', on); $('hud').classList.toggle('looking', on);
  if (on) { S.views = (S.views || 0) + 1; S.center = false; look.ta = 2.45; look.tb = .22; say(touch ? 'Drag to look around the ship. Tap View to go back.' : 'Drag or press V to look around. V again goes back.'); }
  else look.a = Math.atan2(Math.sin(look.a), Math.cos(look.a));
}
const lookBy = (x, y) => { const k = .0062 * 412 / Math.min(W, H, 620); look.ta -= x * k; look.tb = clamp(look.tb + y * k, -1.35, 1.35); };
const camP = V(0, 26, 90), camL = V(0, 8, -60);
function visuals(dt, raw) {
  world.update(dt); relight(); S.t += dt;
  shipMesh.position.copy(ship.pos); shipMesh.quaternion.copy(ship.quat);
  plume.set(S.burn || 0, S.t);
  blastsStep(dt); glow.update(dt); smoke.update(dt); ice.update(dt); shards.update(dt); loose.update(dt); rings.update(dt); flash.intensity *= Math.exp(-15 * raw);
  if (dust.visible) { for (let i = 0; i < DN; i++) { const p = dustP[i]; p.z += (330 + (i % 5) * 60) * dt; if (p.z > 100) { p.set(rnd(-170, 170), rnd(-110, 130), -600); } dust.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); } dust.instanceMatrix.needsUpdate = true; }
  slBody.count = slPanel.count = slStreak.count = shots.length;
  shots.forEach((s, i) => {
    // It floats clear of the ship folded up, then opens its solar array. Whatever it hits first leaves the array as far open as it was. Spread out it turns more slowly, like a skater with arms out.
    if (!s.spent && !s.stuckIn && !s.stuck && s.age * (s.bomb ? TUNE.bombSpeed : TUNE.shotSpeed) > TUNE.unfoldAt) s.open = Math.min(1, (s.open || 0) + dt / TUNE.unfold); slOpen.array[i] = s.open || 0;
    if (S.mode === 'play') { s.q.multiply(q1.setFromAxisAngle(bz.set(s.wob, 1, 0).normalize(), s.rs * dt / (1 + 1.5 * (s.open || 0)))); } const z = s.mini ? .9 : 1.9, k = s.squash || 1;
    slBody.setMatrixAt(i, m4.compose(s.p, s.q, s1.set(z * (.4 + .6 * k), z * (1.6 - .6 * k), z * k))); slPanel.setMatrixAt(i, m4.compose(s.p, s.q, s1.set(z * k, z, z * k * (k < 1 ? .6 : 1))));
    m4.lookAt(tmp.copy(s.v), tmp2.set(0, 0, 0), tmp3.set(0, 1, 0)); q1.setFromRotationMatrix(m4); slStreak.setMatrixAt(i, m4.compose(s.p, q1, s1.set(1, 1, s.stuckIn || s.spent ? .001 : clamp((s.age - .05) * 5, .01, 1.4))));
  });
  for (const m of [slBody, slPanel, slStreak]) m.instanceMatrix.needsUpdate = true; slOpen.needsUpdate = true;
  bombLamp.visible = !!S.live; if (S.live) { bombLamp.position.copy(S.live.p); bombLamp.quaternion.copy(S.live.q); bombLamp.children[0].material.color.setRGB(...(S.live.lit > 0 ? [9, .5, .35] : [.16, .01, .01])); }

  const portrait = camera.aspect < 1, menu = S.mode === 'menu';
  if (menu) {
    const a = .75 + Math.sin(S.t * .12) * .5, r = portrait ? 98 : 74; tmp.set(Math.sin(a) * r + (portrait ? 0 : 0), 15 + Math.sin(S.t * .17) * 6, -Math.cos(a) * r * .55 + (portrait ? 20 : 14));
    tmp.set(Math.sin(a) * r, 17 + Math.sin(S.t * .17) * 5, Math.cos(a) * r); tmp2.set(portrait ? 0 : -13, portrait ? 3 : 0, 0); camera.fov = portrait ? 58 : 48; camP.copy(tmp); camL.copy(tmp2);
  } else {
    const f = (portrait ? 73 : 60) + (S.burn || 0) * 2.5 * calm; camera.fov += (f - camera.fov) * damp(4, raw); const dist = portrait ? 100 : 78;
    if (game === 'entry') entry.view(raw, portrait, camP, camL); else { drawFree(dt); viewFree(raw, portrait, dist); }
  }
  tmp.copy(ship.pos); if (thing) tmp.add(focus).multiplyScalar(.5); sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(sunD, 300);
  shk *= Math.exp(-6.5 * raw); if (game !== 'entry') camera.up.set(0, 1, 0).lerp(vU, menu ? 0 : near(Math.abs(vF.y), .7, .95)).normalize();  // keeps the picture upright when looking straight down
  camera.position.copy(camP).add(tmp.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shk * .55)); camera.lookAt(camL); camera.rotateZ(rnd(-.004, .004) * shk);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(); world.sky.position.copy(camera.position); if (game === 'entry') entry.lower(world.sky);
  const h = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); glow.uH.value = smoke.uH.value = ice.uH.value = h;
}
function render() { if (radar.on && game === 'orbit' && thing) { radarPaint(); radar.render(ship.pos, S.mode === 'pause' ? 0 : 1 / 60); return; } LEVELS[level].bloom ? composer.render() : renderer.render(scene, camera); }
let last = 0, slowN = 0, frames = 0, acc = 0, warm = 0;
function advance(raw) {
  let dt = S.slowmo ? raw * TUNE.slow : raw; if (S.slow > 0) { S.slow -= raw; if (S.slow < 1.35) dt *= .3; }  // the flash itself runs at full speed
  if (S.mode === 'play') { step(dt); if (game === 'orbit' && S.mode === 'play') goalStep(raw); } else if (S.mode === 'menu') { ship.vel.set(0, 0, 0); ship.quat.setFromEuler(new THREE.Euler(Math.sin(S.t * .3) * .05, 0, Math.sin(S.t * .22) * .35 - .8)); camera.up.set(0, 1, 0); }
  else if (S.mode === 'over') { if (thing) { thing.step(dt); fragsStep(dt); shotsFree(dt); guests.step(dt, ship, S); nt.step(dt, ship, S); crew.step(dt, ship, focusV); } if (S.over > 0 && (S.over -= raw) <= 0) results(); }
  visuals(dt, raw); hud(raw);
}
function frame(now) {
  requestAnimationFrame(frame); if (window.__manual) return; const raw = Math.min(.05, (now - last) / 1000 || .016), real = now - last; last = now;
  if (S.mode === 'pause') return;
  advance(raw); render();
  // Drop detail if this phone can't keep up.
  if (++warm > 60 && real < 250) { acc += real; if (++frames >= 80) { if (acc / frames > 23 && level < LEVELS.length - 1) { level++; resize(); warm = 20; } frames = acc = 0; } }
}

/* ---------- Screens ---------- */
const show = id => { for (const s of ['menu', 'paused', 'end']) $(s).hidden = s !== id; document.body.classList.toggle('playing', !id); };
const setGame = g => { game = g; dust.visible = g === 'entry'; document.body.classList.toggle('free', g === 'orbit'); document.body.classList.toggle('entry', g === 'entry'); };
function launchFree() { audio.start(); shipMesh.visible = true; show(null); startFree(); }
function launchEntry() { audio.start(); shipMesh.visible = true; show(null); setGame('entry'); reset(); banT = 0; S.slowmo = false; $('slowmo').setAttribute('aria-pressed', false); S.coach = -1; document.body.classList.remove('teaching'); entry.start(); }
const relaunch = () => game === 'entry' ? launchEntry() : launchFree();
function pause() { if (S.mode !== 'play') return; S.mode = 'pause'; letGo(); audio.engine(0); audio.vent(0); audio.suspend(); show('paused'); $('resume').focus({ preventScroll: true }); }
function resume() { S.mode = 'play'; audio.resume(); last = performance.now(); show(null); }
function finish(win) { S.mode = 'over'; S.won = win; S.over = win ? 1.6 : 2.1; letGo(); audio.engine(0); audio.vent(0); S.burn = 0; }
function results() {
  const e = game === 'entry', rec = e && S.wishes > best; if (rec) { best = S.wishes; store.set('wishes', best); }
  const win = !e && S.won, G = win && par();
  $('endt').textContent = win ? scrap() : S.won ? 'Through the fire' : 'Rapid unscheduled disassembly'; $('ends').textContent = win ? '' : S.won ? 'The plasma fades and the radio crackles back to life.' : e ? 'You were the brightest shooting star of all.' : `The ship is now also debris. You got to ${Math.floor(S.broken * 100)}% destroyed.`; $('ends').hidden = win;
  $('endscore').hidden = $('endbest').hidden = !e && !win; $('more').hidden = !win; $('endscore').classList.toggle('stars', win);
  if (win) {
    const got = [true, S.wonAt <= G.time, S.used <= G.shots], n = got.filter(Boolean).length, key = 'won.' + S.targets.map(t => t.k).join('+'), old = store.get(key, null), better = !old || n > old.n || (n === old.n && S.wonAt < old.t); if (better) store.set(key, { n, t: S.wonAt });
    $('endscore').innerHTML = [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < n ? 'got' : ''}"><path d="M12 1.800l3.100 6.700 7.300.900-5.400 5 1.400 7.200L12 18l-6.400 3.600L7 14.400l-5.400-5 7.300-.900z"/></svg>`).join(''); $('endscore').setAttribute('role', 'img'); $('endscore').setAttribute('aria-label', `${n} of 3 stars`);
    $('endbest').textContent = !old ? 'First win' : better ? 'New best' : `Best: ${old.n} of 3 stars in ${clock(old.t)}`;
  } else { $('endscore').textContent = NF.format(S.wishes || 0) + ' wishes'; $('endbest').textContent = rec ? 'New best' : 'Best ' + NF.format(best); }
  const sp = win ? S.spentAt : [S.spentLinks, S.spentSpicy, S.landed]; const rows = e ? [['Shooting stars made', NF.format(S.deployed)], ['Debris wakes ridden', NF.format(S.wakes)], ['Heat tiles left', Math.ceil(Math.max(0, S.hull)) + '%']]
    : [win ? [`Time (star: under ${clock(G.time)})`, clock(S.wonAt)] : ['Time', clock(S.time)], ['Starlinks spent', NF.format(sp[0])], [`Spicy Starlinks spent (each costs ${SPICY})`, NF.format(sp[1])], ...(win ? [[`Total cost (star: up to ${NF.format(G.shots)})`, NF.format(S.used)], ['Efficiency', Math.round(100 * G.shots / Math.max(1, S.used)) + '%']] : []), ['Starlinks that hit something', sp[0] ? Math.round(100 * Math.min(1, sp[2] / sp[0])) + '%' : '0%'], ...(nt.on ? [['Small satellites stopped', `${nt.down + nt.lost} of ${PESTS}`]] : []), ...(crew.total ? [['Astronauts who got away', `${crew.total - crew.down} of ${crew.total}`], ['Repairs they made', NF.format(crew.fixes)]] : [])];
  $('stats').replaceChildren(...rows.flatMap(([a, b]) => { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; return [x, y]; }));
  $('again').textContent = 'Fly again'; show('end');
}
$('skip').onclick = coachEnd; $('next').onclick = coachNext; $('howto').onclick = () => { resume(); if (game === 'entry') { entry.teach(); return; } setLook(false); S.turned = S.moved = S.ranged = S.boosted = S.deployed = S.bombs = S.views = S.radars = 0; coachStart(true); };
$('launch').onclick = launchFree; $('entry').onclick = launchEntry; $('pause').onclick = pause; $('resume').onclick = resume; $('restart').onclick = () => { audio.resume(); relaunch(); };
$('again').onclick = relaunch; $('more').onclick = () => { resume(); S.over = 0; say('No goal now. Break whatever is left.'); };
$('home').onclick = $('quit').onclick = () => { audio.resume(); audio.vent(0); audio.engine(0); reset(); setGame(''); S.mode = 'menu'; shipMesh.visible = true; menuSky(); $('best').textContent = best ? 'Best ' + NF.format(best) + ' wishes' : ''; show('menu'); };
function toggleMute() { opts.mute = !opts.mute; store.set('mute', opts.mute); audio.mute(opts.mute); $('mute').setAttribute('aria-pressed', opts.mute); }
$('mute').onclick = toggleMute; audio.mute(opts.mute); $('mute').setAttribute('aria-pressed', opts.mute);
for (const inp of document.querySelectorAll('input[type=radio]')) {
  const k = inp.name.replace(/2$/, ''); inp.checked = opts[k] === inp.value;
  inp.addEventListener('change', () => { opts[k] = inp.value; world.clouds(opts.clouds === 'on'); if (k === 'sky' && S.mode === 'menu') { world.hour(MENU_HOURS[opts.sky]); relight(true); } store.set(k, inp.value); for (const o of document.querySelectorAll('input[type=radio]')) if (o.name.replace(/2$/, '') === k) o.checked = o.value === inp.value; });
}
// Targets: any mix, but always at least one.
for (const inp of document.querySelectorAll('input[name=objects]')) {
  inp.checked = opts.objects.includes(inp.value);
  inp.addEventListener('change', () => { const on = [...document.querySelectorAll('input[name=objects]:checked')].map(i => i.value); if (!on.length) { inp.checked = true; return; } opts.objects = on; store.set('objects', on); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.suspend(); } else if (S.mode !== 'pause') audio.resume(); });

world.clouds(opts.clouds === 'on'); menuSky(); setGame(''); $('best').textContent = best ? 'Best ' + NF.format(best) + ' wishes' : '';
plume.group.visible = true; renderer.compile(scene, camera); $('loading').hidden = true; show('menu');
window.game = { guests, wreck, hullTiles, THREE, raw: () => composer.render(), nt, look, frags,  crew, world, composer, renderer, scene, S, camera, ship, input, TUNE, advance, render, launchFree, launchEntry, opts, aim, entry, get thing() { return thing; }, get shots() { return shots; }, get level() { return level; } };
requestAnimationFrame(frame);

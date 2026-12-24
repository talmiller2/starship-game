// The radar view: the same scene as a ranging instrument would draw it. Earth and sky drop to a faint grid, everything solid is painted in
// scan lines in one color for each kind of thing, and small things get a marker that shows even when something is in front of them.
import * as THREE from 'three';
const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
export const TINT = { ship: C(.34, .42, .5), shot: C(1, 1, 1), crew: C(.35, 1, .4), pest: C(1, .62, .12), neutron: C(1, .35, .95), debris: C(.36, .38, .5), bomb: C(1, .12, .12) };
const GOOD = C(.12, .8, 1), WORN = C(1, .85, .1), BAD = C(1, .16, .1), MARKS = 64;
// Whole parts are blue. They turn yellow, then red, as they and what holds them wear out.
export function health(k, out) { return k > .5 ? out.copy(WORN).lerp(GOOD, k * 2 - 1) : out.copy(BAD).lerp(WORN, k * 2); }

export class Radar {
  // `hide` is left out entirely; `keep` is drawn as usual on top (flashes, engine flames, the aiming line).
  constructor(renderer, scene, camera, { center, radius, hide, keep }) {
    Object.assign(this, { renderer, scene, camera, hide, keep, center }); this.on = false; this.t = 0;
    const u = this.u = { c: { value: C(1, 1, 1) }, lines: { value: 1 }, from: { value: new THREE.Vector3() }, ping: { value: 0 } };
    const mat = this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u,
      vertexShader: `uniform vec3 from; varying vec3 w,e,n;
        void main(){ vec4 p=vec4(position,1.); vec3 k=normal;
        #ifdef USE_INSTANCING
          p=instanceMatrix*p; k=mat3(instanceMatrix)*k;
        #endif
          vec4 m=modelViewMatrix*p; w=(modelMatrix*p).xyz-from; e=-m.xyz; n=normalMatrix*k; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform vec3 c; uniform float lines,ping; varying vec3 w,e,n;
        void main(){ float q=abs(dot(n,e))/max(length(n)*length(e),1e-5), r=length(w), a=atan(w.y,length(w.xz))*72., d=max(fwidth(a),1e-4);
          float line=(1.-smoothstep(.5,1.5,abs(fract(a-.5)-.5)/d)); line=mix(line,.3,smoothstep(.22,.5,d))*lines;
          float g=r-ping, wave=lines*exp(-g*g*.02), edge=pow(1.-min(q,1.),2.5);
          gl_FragColor=vec4(pow(c*(lines>.5 ? .03+.09*q+.75*line+.6*edge+.6*wave : .07+.14*q*q+.12*q+1.1*edge)*mix(1.,.55,smoothstep(150.,700.,r)),vec3(1./2.2)),1.); }` });
    this.hook = function (r, s, cam, g, m) { if (m !== mat) return; const t = this.userData.tint; u.c.value.copy(t || TINT.debris); u.lines.value = this.userData.plain ? 0 : 1; mat.uniformsNeedUpdate = true; };
    // Earth as a dark ball with a faint grid, so up and down still read.
    this.back = new THREE.Scene(); this.globe = new THREE.Mesh(new THREE.SphereGeometry(radius, 192, 96), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
      vertexShader: 'varying vec3 o,n,e; void main(){ o=normalize(position); vec4 m=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; e=-m.xyz; gl_Position=projectionMatrix*m; }',
      fragmentShader: `varying vec3 o,n,e; float grid(float a){ return 1.-smoothstep(0.,1.4,abs(fract(a-.5)-.5)/max(fwidth(a),1e-5)); }
        void main(){ float q=clamp(dot(normalize(n),normalize(e)),0.,1.), far=smoothstep(.02,.25,q), g=max(grid(asin(clamp(o.x,-1.,1.))*38.),grid(atan(o.y,o.z)*38.))*far; gl_FragColor=vec4(vec3(.012,.03,.045)+vec3(.02,.075,.1)*g+vec3(.05,.2,.26)*pow(1.-q,14.),1.); }` })); this.globe.frustumCulled = false; this.back.add(this.globe);
    const p = this.pos = new Float32Array(MARKS * 3), k = this.col = new Float32Array(MARKS * 3), s = this.kind = new Float32Array(MARKS), geo = this.geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('col', new THREE.BufferAttribute(k, 3)); geo.setAttribute('kind', new THREE.BufferAttribute(s, 1));
    this.dots = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { size: { value: 20 } },
      vertexShader: 'attribute vec3 col; attribute float kind; uniform float size; varying vec3 c; varying float s,k; void main(){ c=col; k=kind; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; s=size*(kind>1.5?1.3:1.); gl_PointSize=s; }',
      fragmentShader: `varying vec3 c; varying float s,k; void main(){ vec2 p=(gl_PointCoord-.5)*s; float r=s*.5-2., w=max(1.2,s*.05), d=k<.5?length(p):k<1.5?(abs(p.x)+abs(p.y))*.95:max(abs(p.x),abs(p.y)), a=1.-smoothstep(w-.6,w+.6,abs(d-r+w)); if(a<.02) discard; gl_FragColor=vec4(c,a); }` })); this.dots.frustumCulled = false; this.front = new THREE.Scene(); this.front.add(this.dots); this.n = 0;
    for (const o of keep) o.traverse(m => m.layers.enable(1));
  }
  tint(o, c, plain) { o.traverse(m => { if (m.isMesh) { m.userData.tint = c; m.userData.plain = plain; } }); }
  begin() { this.n = 0; }
  mark(p, c, kind) { const i = this.n; if (i >= MARKS) return; this.n++; p.toArray(this.pos, i * 3); c.toArray(this.col, i * 3); this.kind[i] = kind; }
  render(from, dt) {
    const { renderer: r, scene, camera, u } = this; this.t += dt; u.from.value.copy(from); u.ping.value = this.t * 110 % 380 - 10;
    scene.traverse(m => { if (m.isMesh && m.onBeforeRender !== this.hook) m.onBeforeRender = this.hook; });
    this.globe.position.copy(camera.position).add(this.center); this.geo.setDrawRange(0, this.n); for (const a of ['position', 'col', 'kind']) this.geo.attributes[a].needsUpdate = true; this.dots.material.uniforms.size.value = 21 * r.getPixelRatio();
    const all = [...this.hide, ...this.keep], seen = all.map(o => o.visible), shade = r.shadowMap.autoUpdate, auto = r.autoClear; all.forEach(o => { o.visible = false; });
    r.setRenderTarget(null); r.shadowMap.autoUpdate = false; r.autoClear = false; r.clear(); r.render(this.back, camera); scene.overrideMaterial = this.mat; r.render(scene, camera); scene.overrideMaterial = null;
    all.forEach((o, i) => { o.visible = seen[i]; }); camera.layers.set(1); r.render(scene, camera); camera.layers.set(0); r.render(this.front, camera);
    r.shadowMap.autoUpdate = shade; r.autoClear = auto;
  }
}

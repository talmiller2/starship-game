// Earth, atmosphere, sun, moon and stars.
import * as THREE from 'three';

export const R = 6000, ALT = 820;
// Sharper pictures of the ground along the way round, as [longitude, latitude] of their middles, 100 by 70 degrees each.
const TRACK = [[106.23, 51.32], [175.25, 22.01], [-145.07, -23.95], [-73.77, -51.32], [-4.75, -22.01]].map(([o, a]) => new THREE.Vector4((((o - 50 + 180) / 360) % 1 + 1) % 1, (a - 35 + 90) / 180, 100 / 360, 70 / 180));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Tiling fractal noise, used to add detail to clouds and the Milky Way.
export function noiseTexture(n = 512) {
  const f = new Float32Array(n * n);
  let amp = 1, tot = 0;
  for (let cells = 4; cells <= 256; cells *= 2) {
    const g = new Float32Array(cells * cells).map(() => Math.random());
    const s = t => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n * cells, fy = y / n * cells, x0 = fx | 0, y0 = fy | 0;
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells, u = s(fx - x0), v = s(fy - y0);
      const a = g[y0 * cells + x0] * (1 - u) + g[y0 * cells + x1] * u;
      const b = g[y1 * cells + x0] * (1 - u) + g[y1 * cells + x1] * u;
      f[y * n + x] += amp * (a * (1 - v) + b * v);
    }
    tot += amp; amp *= .55;
  }
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const v = f[i] / tot * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function glowTexture(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), r = size / 2, grad = g.createRadialGradient(r, r, 0, r, r, r);
  stops.forEach(([o, col]) => grad.addColorStop(o, col));
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildWorld(tex, noise) {
  const sky = new THREE.Group(), cel = new THREE.Group(); sky.add(cel);
  const uSun = { value: V(0, 0, 1) }, uCenter = { value: V(0, 0, 0) }, uTime = { value: 0 };

  // The Earth sits below and a little ahead, so its limb crosses the view.
  const down = V(-.3, -.93, -.27).normalize();
  const center = down.clone().multiplyScalar(R + ALT);
  uCenter.value.copy(center);

  const uPole = { value: V(0, 1, 0) }, uSharp = { value: 0 }, uCloud = { value: 1 };
  // Sharp patch of ground (NASA Blue Marble) and cloud, in the same map projection as the whole globe.
  const P = { lon: 38, lat: 25, span: 68 }, rect = new THREE.Vector4((P.lon - P.span / 2 + 180) / 360, (P.lat - P.span / 2 + 90) / 180, P.span / 360, P.span / 180);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 256, 128), new THREE.ShaderMaterial({
    uniforms: { day: { value: tex.day }, night: { value: tex.night }, brc: { value: tex.brc }, pDay: { value: tex.pDay }, pCloud: { value: tex.pCloud }, noise: { value: noise }, rect: { value: rect }, uSun, uCenter, uTime, uPole, uSharp, uCloud, pDay2: { value: tex.pDay }, pCloud2: { value: tex.pCloud }, rect2: { value: rect }, uSharp2: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vP;
      void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D day,night,brc,pDay,pCloud,pDay2,pCloud2,noise; uniform vec4 rect,rect2; uniform vec3 uSun,uCenter,uPole; uniform float uTime,uSharp,uSharp2,uCloud; varying vec2 vUv; varying vec3 vP;
      float inPatch(vec2 q,float s){ vec2 e=min(q,1.-q); return s*smoothstep(0.,.07,min(e.x,e.y)); }
      vec2 local(vec2 uv,vec4 r){ return vec2(fract(uv.x-r.x)/r.z,(uv.y-r.y)/r.w); }
      // Real cloud pictures, torn at the edges and given billows by finer noise, thin veils left soft.
      float cloud(vec2 uv,float detail){
        vec2 q=local(uv,rect), q2=local(uv,rect2); float k=inPatch(q,uSharp), k2=inPatch(q2,uSharp2);
        vec2 w=(vec2(texture2D(noise,uv*vec2(58.,29.)).r,texture2D(noise,uv*vec2(58.,29.)+.41).r)-.5)*.0011;
        float g=texture2D(brc,uv+w).b; g=mix(g,texture2D(pCloud,q+w*3.).r,k); g=mix(g,texture2D(pCloud2,q2+w*3.).r,k2);
        float n=texture2D(noise,uv*vec2(88.,44.)).r*.5+texture2D(noise,uv*vec2(236.,118.)+.3).r*.3+texture2D(noise,uv*vec2(610.,305.)).r*.2;
        float body=smoothstep(.1,.92,g), edge=body*(1.-body)*4.;
        return clamp(body+(n-.5)*detail*(edge*.95+body*.3),0.,1.)*uCloud;
      }
      void main(){
        vec3 N=normalize(vP-uCenter), Vw=normalize(cameraPosition-vP);
        // East and north on the ground, so relief and shadows fall the right way from the sun.
        vec3 Ea=normalize(cross(uPole,N)), No=cross(N,Ea); float cl=max(length(cross(uPole,N)),.15);
        float sun=dot(N,uSun), lit=smoothstep(-.05,.3,sun), mu=clamp(dot(N,Vw),0.,1.);
        vec2 su=vec2(dot(uSun,Ea)/cl*.5,dot(uSun,No))/max(sun,.22);
        vec2 q=local(vUv,rect), q2=local(vUv,rect2); float k=inPatch(q,uSharp), k2=inPatch(q2,uSharp2);
        vec3 b=texture2D(brc,vUv).rgb;
        vec3 far3=pow(max(texture2D(day,vUv).rgb,0.),vec3(1.1)), near3=mix(texture2D(pDay,clamp(q,0.,1.)).rgb,texture2D(pDay2,clamp(q2,0.,1.)).rgb,k2); k=max(k,k2);
        vec3 col=mix(far3,near3,k);
        float wFar=1.-smoothstep(.25,.6,b.g), wNear=smoothstep(1.25,1.9,near3.b/max(near3.r,.004)), water=mix(wFar,wNear,k);
        float grain=texture2D(noise,vUv*vec2(420.,210.)).r;
        col*=mix(.86+.28*grain,1.,water);
        // Deep water is nearly black-blue from orbit; shallows keep their colour.
        vec3 sea=mix(vec3(.006,.022,.058),col*vec3(.45,.72,.8),.42); col=mix(col*.92,sea,water*.85);
        float c=cloud(vUv+vec2(uTime*.000008,0.),1.), c2=cloud(vUv+su*.00075,.8), sh=cloud(vUv+su*.0017,.35);
        float relief=clamp(1.+(c-c2)*1.5,.5,1.4);
        vec3 H=normalize(uSun+Vw); float gl=max(dot(N,H),0.), rip=texture2D(noise,vUv*vec2(700.,350.)).r*.7+texture2D(noise,vUv*vec2(90.,45.)).r*.6;
        vec3 spec=(pow(gl,420.)*2.2+pow(gl,60.)*.42*rip+pow(gl,14.)*.05)*water*vec3(1.,.88,.7);
        vec3 warm=mix(vec3(1.,.4,.14),vec3(1.,.985,.96),smoothstep(0.,.36,sun));
        vec3 dayC=(col*(1.-.62*sh)+spec*(1.-c)*(1.-.5*sh))*lit;
        dayC=mix(dayC,vec3(.86,.89,.94)*relief*lit*(.55+.42*c),smoothstep(0.,.9,c))*warm;
        // Air between the ground and the camera: a blue veil that thickens toward the limb.
        float air=1.-exp(-.075/max(mu,.045));
        vec3 haze=mix(vec3(1.,.36,.13),vec3(.17,.4,.92),smoothstep(-.03,.32,sun))*smoothstep(-.13,.3,sun);
        dayC=dayC*(1.-air*.8)+haze*air*.92;
        vec3 ni=texture2D(night,vUv).rgb; ni=ni*ni*vec3(3.6,2.5,1.35)*(.35+1.3*texture2D(noise,vUv*vec2(520.,260.)).r);
        vec3 o=dayC+(ni*(1.-c*.8)+ni.r*c*vec3(.25,.18,.1)+vec3(.006,.010,.020)*(c*1.4+.3))*(1.-lit);
        gl_FragColor=vec4(clamp(o,0.,60.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  earth.position.copy(center);
  sky.add(earth);
  const spinAxis = V(1, 0, 0), sq = new THREE.Quaternion();

  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 160, 80), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uSun, uCenter },
    vertexShader: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun,uCenter; varying vec3 vP;
      void main(){
        vec3 d=normalize(vP-cameraPosition), oc=uCenter-cameraPosition; float t=dot(oc,d);
        vec3 p=cameraPosition+d*t-uCenter; float h=(length(p)-${R}.)/${R}.;
        float sun=dot(normalize(p),uSun), a=(exp(-max(h,0.)*210.)*1.15+exp(-max(h,0.)*70.)*.13)*smoothstep(.06,.02,h);
        vec3 c=mix(vec3(1.,.34,.1),vec3(.22,.52,1.),smoothstep(-.05,.28,sun));
        c=mix(c,vec3(.8,.93,1.),exp(-max(h,0.)*520.)*.7*smoothstep(0.,.3,sun));
        float fwd=pow(max(dot(d,uSun),0.),24.);
        vec3 glowLine=(vec3(.10,.30,.13)*exp(-pow((h-.0155)*420.,2.))+vec3(.16,.05,.03)*exp(-pow((h-.024)*230.,2.)))*.16;
        gl_FragColor=vec4(clamp(c*a*(smoothstep(-.22,.25,sun)*1.15+fwd*1.6)+glowLine*(.12+.6*smoothstep(.12,-.2,sun)),0.,40.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  air.position.copy(center); sky.add(air);

  // Aurora: rippling curtains along the oval round each magnetic pole, from 100 to about 350 km up. Fixed to the Earth,
  // wider on the midnight side, and only there where the sky is dark.
  { const N = 900, H = 10, pos = [], idx = []; for (let s = 0; s < 4; s++) for (let i = 0; i <= N; i++) for (let k = 0; k <= H; k++) { const n = pos.length / 3; pos.push(i / N, k / H, s); if (i < N && k < H) idx.push(n, n + H + 1, n + 1, n + 1, n + H + 1, n + H + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    for (const [lat, lon] of [[80.7, -72.7], [-80.7, 107.3]]) {
      const a = lat * Math.PI / 180, o = lon * Math.PI / 180, P = V(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)), X = V(0, 0, 1).cross(P).normalize(), Y = V().crossVectors(P, X);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { noise: { value: noise }, uSun, uCenter, uTime, P: { value: P }, X: { value: X }, Y: { value: Y } },
        vertexShader: `uniform vec3 P,X,Y,uSun,uCenter; uniform float uTime; uniform sampler2D noise; varying vec3 c; varying float dark;
          vec3 spot(float f,float a){ return P*cos(a)+(X*cos(f)+Y*sin(f))*sin(a); }
          void main(){ c=position; float f=position.x*6.28318, s=position.z, T=uTime*.05;
            vec3 g=normalize(mat3(modelMatrix)*spot(f,.42)); float mid=-dot(g,uSun);
            float a=.405+.026*s+.055*max(mid,0.)+.012*sin(f*5.+s*2.1+T)+.0075*sin(f*17.-T*1.7+s)+.0034*sin(f*53.+T*3.1+s*4.)+.0016*sin(f*131.-T*4.3);
            vec3 d=spot(f,a), p=d*${R}.*(1.0157+.043*position.y*(.75+.25*sin(f*9.+s*3.))); vec4 w=modelMatrix*vec4(p,1.); dark=smoothstep(.0,-.24,dot(normalize(w.xyz-uCenter),uSun));
            gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `uniform sampler2D noise; uniform float uTime; varying vec3 c; varying float dark;
          void main(){ float t=clamp(c.y,0.,1.), f=c.x, s=c.z;
            float ray=texture2D(noise,vec2(f*52.+s*.3+uTime*.004,t*.035+uTime*.006)).r*.6+texture2D(noise,vec2(f*171.-uTime*.009,s*.37)).r*.4;
            float act=smoothstep(.36,.68,texture2D(noise,vec2(f*5.+uTime*.0022,s*.23+uTime*.003)).r);
            float rays=clamp((ray-.3)*2.6,0.,1.7), low=smoothstep(0.,.05,t);
            vec3 col=vec3(.1,1.,.42)*exp(-t*4.6)*1.25+vec3(.85,.1,.24)*smoothstep(.12,.55,t)*exp(-t*2.2)*.42+vec3(.75,.2,.85)*exp(-pow((t-.03)*30.,2.))*.4;
            gl_FragColor=vec4(clamp(col*low*rays*(.12+1.1*act)*dark*pow(1.-t,1.2)*1.15,0.,6.),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` })); m.frustumCulled = false; earth.add(m); } }

  // Milky Way backdrop.
  const band = V(-.34, .12, -.93).cross(V(.62, .78, 0)).normalize(), core = V(-.1, .42, -.9).addScaledVector(band, -V(-.1, .42, -.9).dot(band)).normalize();
  cel.add(new THREE.Mesh(new THREE.SphereGeometry(15000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { noise: { value: noise }, band: { value: band }, core: { value: core } },
    vertexShader: `varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D noise; uniform vec3 band,core; varying vec3 d;
      void main(){ vec3 n=normalize(d); float b=dot(n,band);
        vec3 v=cross(band,core); float a=atan(dot(n,v),dot(n,core))/6.2832, near=exp(-a*a*26.);
        vec2 p=vec2(a*12.,b*1.9); vec2 w=vec2(texture2D(noise,p*.9+.2).r,texture2D(noise,p*.9+.57).r)-.5; p+=w*.16;
        float k=texture2D(noise,p).r, k2=texture2D(noise,p*2.3+.3).r, k3=texture2D(noise,p*5.1+.6).r, k4=texture2D(noise,p*11.3+.1).r;
        float f=k*.36+k2*.3+k3*.2+k4*.14, bb=b+(k-.5)*.07;
        float g=exp(-bb*bb*mix(95.,30.,near))*(.18+1.7*smoothstep(.34,.72,f))+.55*near*exp(-bb*bb*150.);
        // Dark dust lanes winding through the middle.
        float d1=k2*.42+k*.2+k3*.24+k4*.14, lane=smoothstep(.44,.58,d1)*exp(-pow((bb+w.x*.1)*11.,2.)); g*=1.-.93*lane;
        vec3 c=mix(vec3(.1,.16,.34),vec3(.31,.26,.27),clamp(near*1.25*exp(-bb*bb*40.)+k*.2-.1,0.,1.));
        c+=vec3(.3,.05,.16)*smoothstep(.6,.72,k3*.5+k2*.5)*exp(-bb*bb*110.);
        // Unresolved stars give the bright parts a fine grain.
        g*=.72+.9*pow(texture2D(noise,p*37.).r,2.);
        gl_FragColor=vec4(clamp(c*g*(.13+.085*near),0.,4.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })));

  const N = 13000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N), v = V(0, 0, 0);
  for (let i = 0; i < N; i++) {
    v.randomDirection();
    if (i % 2) { v.addScaledVector(band, -v.dot(band) * (.6 + Math.random() * .39)).normalize(); }
    v.multiplyScalar(14000).toArray(pos, i * 3);
    const m = Math.pow(Math.random(), 7), t = Math.random(), l = .2 + m * .75;
    col[i * 3] = l * (t < .5 ? .75 + t * .5 : 1); col[i * 3 + 1] = l * .92; col[i * 3 + 2] = l * (t > .5 ? 1.25 - t * .5 : 1.1);
    siz[i] = 1 + m * 2;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sg.setAttribute('siz', new THREE.BufferAttribute(siz, 1));
  const uDpr = { value: 1 };
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uDpr },
    vertexShader: `attribute vec3 color; attribute float siz; varying vec3 c; uniform float uDpr;
      void main(){ c=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=siz*1.5*uDpr; }`,
    fragmentShader: `varying vec3 c; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(c*smoothstep(.5,.1,r),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  cel.add(stars);

  const sprite = (map, s, c) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    m.material.color.setScalar(c); m.scale.setScalar(s); cel.add(m); return m;
  };
  const sunCore = sprite(glowTexture([[0, '#fff'], [.13, '#fff'], [.2, 'rgba(255,240,215,.42)'], [.45, 'rgba(255,214,160,.1)'], [1, 'rgba(255,200,140,0)']]), 2600, 9);
  const sunHalo = sprite(glowTexture([[0, 'rgba(255,236,206,.5)'], [.25, 'rgba(255,212,160,.13)'], [1, 'rgba(255,190,130,0)']]), 9000, .55);

  const moon = new THREE.Mesh(new THREE.SphereGeometry(230, 32, 20), new THREE.ShaderMaterial({
    uniforms: { map: { value: tex.moon }, uSun },
    vertexShader: `varying vec2 u; varying vec3 n; void main(){ u=uv; n=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 uSun; varying vec2 u; varying vec3 n;
      void main(){ gl_FragColor=vec4(texture2D(map,u).rgb*(.015+1.25*max(dot(normalize(n),uSun),0.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  moon.position.set(5200, 4300, -9500); cel.add(moon);

  // One real orbit, 51.6 degrees like the station's. The sun, moon and stars stay put relative to the Earth, so as the
  // ship moves round, day, sunset, night and sunrise arrive where and when they should. Only the clock runs fast.
  let ang = 0, rate = .0045, baseQ = new THREE.Quaternion(), slot = 0, tour = false; const sun0 = V(0, 0, 1), moonW = V(0, 0, 0);
  const objDir = (lat, lon) => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return V(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)); };
  const pic = [null, ...TRACK.map(() => null)], loader = new THREE.TextureLoader(), fetchPic = async n => { if (!n || pic[n]) return; const p = pic[n] = {}; try { const [d, c] = await Promise.all([loader.loadAsync(`tex/track${n}_day.jpg`), loader.loadAsync(`tex/track${n}_clouds.jpg`)]); d.colorSpace = THREE.SRGBColorSpace; d.anisotropy = 8; if (pic[n] === p) Object.assign(p, { d, c, t: 0 }); } catch { pic[n] = null; } };
  const areaOf = n => n ? pic[n]?.d && { d: pic[n].d, c: pic[n].c, r: TRACK[n - 1] } : { d: tex.pDay, c: tex.pCloud, r: rect };
  function show(which, n, dt) {  // put picture n in slot A or B once it has arrived, fading it in
    const u = earth.material.uniforms, a = areaOf(n), k = which ? ['pDay2', 'pCloud2', 'rect2', 'uSharp2'] : ['pDay', 'pCloud', 'rect', 'uSharp']; if (!a) { u[k[3]].value = 0; fetchPic(n); return; }
    if (u[k[0]].value !== a.d || u[k[2]].value !== a.r) { u[k[0]].value = a.d; u[k[1]].value = a.c; u[k[2]].value = a.r; u[k[3]].value = which ? 0 : 1; } u[k[3]].value = Math.min(1, u[k[3]].value + dt * .5);
  }
  // Local solar time below the ship, allowing for how far it has already travelled.
  let home = 0; const setSun = hour => { sun0.copy(objDir(-23.4, home + (12 - hour) * 15)).applyQuaternion(baseQ).applyQuaternion(sq.setFromAxisAngle(spinAxis, -ang)); sunCore.position.copy(sun0).multiplyScalar(12500); sunHalo.position.copy(sunCore.position); };
  return {
    sky, center, uDpr, sunDir: uSun.value, moonDir: moonW, get angle() { return ang; },
    dim(k) { sunCore.material.color.setScalar(9 * k); },
    // Change the local time without moving.
    hour(h) { setSun(h); this.update(0); },
    clouds(on) { uCloud.value = on ? 1 : 0; },
    // Start above a real place on a compass course, at a local solar hour there, in late December. speed is relative to a real orbit.
    place({ lat, lon, course, hour, speed = 4, around = false }) {
      const up = down.clone().negate(), o = objDir(lat, lon), n = objDir(lat + 90, lon), e = V().crossVectors(n, o), c = course * Math.PI / 180, fwdO = n.multiplyScalar(Math.cos(c)).addScaledVector(e, Math.sin(c));
      const fwdW = V(0, 0, -1).addScaledVector(up, up.z).normalize(), m = (u, f) => new THREE.Matrix4().makeBasis(V().crossVectors(f, u), u, V().copy(f).negate());
      baseQ.setFromRotationMatrix(m(up, fwdW).multiply(m(o, fwdO).transpose())); spinAxis.crossVectors(fwdW, up).normalize(); ang = 0; rate = .00113 * speed; tour = around; slot = 0;
      home = lon; setSun(hour);
      moon.position.copy(V(5200, 4300, -9500)); if (moon.position.clone().normalize().dot(sun0) > .75) moon.position.x *= -1; pic.forEach((p, k) => { if (p && k > 1) { p.d?.dispose(); p.c?.dispose(); pic[k] = null; } }); show(0, 0, 9); if (tour) fetchPic(1); this.update(0);
    },
    update(dt) {
      uTime.value += dt; ang += dt * rate;
      sq.setFromAxisAngle(spinAxis, ang); earth.quaternion.copy(sq).multiply(baseQ); cel.quaternion.copy(sq); uSun.value.copy(sun0).applyQuaternion(sq); moonW.copy(moon.position).applyQuaternion(sq).normalize();
      if (tour) { const at = ang * 180 / Math.PI - 4 - slot * 60; if (at > 64) { const old = slot % 6, u = earth.material.uniforms; slot++; show(0, slot % 6, 1); if (old && pic[old]) { pic[old].d?.dispose(); pic[old].c?.dispose(); pic[old] = null; } u.uSharp2.value = 0; } show(1, (slot + 1) % 6, dt); } else earth.material.uniforms.uSharp2.value = 0;
      uPole.value.set(0, 1, 0).applyQuaternion(earth.quaternion);
    }
  };
}

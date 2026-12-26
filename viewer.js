import * as THREE from 'three';
import { OrbitControls } from './OrbitControls.js';
import { Body, GAITS } from './gait.js';

const $ = id => document.getElementById(id), msg = $('msg');
const fail = t => { $('load').classList.remove('done'); msg.textContent = t; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 760px)').matches || /Android|iPhone|iPad/.test(navigator.userAgent);

// ---------- loading, with real progress
let got = 0, total = 1;
async function bytes(name) {
  const r = await fetch(name); if (!r.ok) throw Error(name + ' ' + r.status);
  const rd = r.body.getReader(), parts = [];
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); if (window.ready) continue; got += value.length; $('bar').firstElementChild.style.width = Math.min(100, got / total * 100) + '%'; }
  return new Blob(parts);
}

// The mesh is gzip packed into base64 text, since the host does not serve plain binary files
async function mesh(blobs) {
  const out = []; for (const b of blobs) { const t = await b.text(), n = 4 << 20; for (let i = 0; i < t.length; i += n) { const s = atob(t.slice(i, i + n)), a = new Uint8Array(s.length); for (let j = 0; j < s.length; j++) a[j] = s.charCodeAt(j); out.push(a); } }
  return new Response(new Blob(out).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// ---------- renderer
const canvas = $('view'); let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { fail('This browser has 3D graphics turned off, so the model cannot be shown.'); throw e; }
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, .05, 60), ctl = new OrbitControls(cam, canvas);
Object.assign(ctl, { enableDamping: true, dampingFactor: .07, minDistance: .28, maxDistance: 9, maxPolarAngle: 1.62, enablePan: true, autoRotateSpeed: 1.4 });
let dirty = 3; const wake = () => { dirty = 3; }; ctl.addEventListener('change', wake);

// ---------- light rigs: [position, colour, strength] for key, fill, rim; soft boxes for reflections
const RIGS = {
  Studio: { bg: 0x23262a, floor: 0x2b2e32, key: [[1.9, 3.0, 2.8], 0xfff1e2, 3.3], fill: [[-2.6, 1.7, 2.2], 0xdce9ff, .75], rim: [[-1.9, 2.7, -2.8], 0xffffff, 2.0], env: .62, sky: 0x9aa4b0, box: 6, cloth: [1.11, 1.14, 1.12] },
  Sunset: { bg: 0x3a2622, floor: 0x43302a, key: [[3.2, 1.5, 1.7], 0xffb676, 4.4], fill: [[-2.6, 1.9, 1.6], 0x8fa6e8, .8], rim: [[-2.2, 1.6, -2.6], 0xff9a6a, 2.4], env: .5, sky: 0xb08a86, box: 4, cloth: [1, 1, 1] },
  Overcast: { bg: 0xb9bfc4, floor: 0xa9aeb2, key: [[.8, 4, 1.8], 0xffffff, 1.7], fill: [[-2, 2, 2.4], 0xf0f5ff, .6], rim: [[0, 3, -3], 0xffffff, .5], env: 1.15, sky: 0xe6ecf2, box: 2.5, cloth: [1, 1, 1] },
};
const key = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight();
for (const l of [key, fill, rim]) { l.target.position.set(0, .95, 0); scene.add(l, l.target); }
key.castShadow = true; key.shadow.mapSize.set(phone ? 2048 : 4096, phone ? 2048 : 4096);
Object.assign(key.shadow.camera, { left: -1.25, right: 1.25, top: 1.25, bottom: -1.25, near: .5, far: 9 }); key.shadow.bias = -.00025; key.shadow.normalBias = .0035; key.shadow.radius = 5;
const pm = new THREE.PMREMGenerator(renderer); let envRT;
function environment(r) {
  const s = new THREE.Scene(), add = (g, c, k, p) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 1, 0); s.add(m); };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(12, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(r.sky) }, b: { value: new THREE.Color(r.floor) } },
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 a,b;varying vec3 p;void main(){gl_FragColor=vec4(mix(b*.8,a,smoothstep(-.25,.9,p.y)),1.);}' })); s.add(dome);
  add(new THREE.PlaneGeometry(2.6, 3.4), r.key[1], r.box, [3.6, 4.4, 4.2]); add(new THREE.PlaneGeometry(2.2, 4), r.fill[1], r.box * .35, [-5, 2.4, 3]); add(new THREE.PlaneGeometry(1.1, 4.5), r.rim[1], r.box * .7, [-3.4, 3, -4.5]);
  const old = envRT; envRT = pm.fromScene(s, .02); scene.environment = envRT.texture; old?.dispose();
}

function light(name) {
  const r = RIGS[name]; scene.background = new THREE.Color(r.bg); scene.fog = new THREE.Fog(r.bg, 7, 13); ground.material.color.set(r.floor); scene.environmentIntensity = r.env;
  for (const [l, k] of [[key, 'key'], [fill, 'fill'], [rim, 'rim']]) { l.position.set(...r[k][0]); l.color.set(r[k][1]); l.intensity = r[k][2]; }
  uCloth.value.setRGB(...r.cloth); document.body.classList.toggle('day', name === 'Overcast');
  environment(r); renderer.shadowMap.needsUpdate = true; $('light').value = name; wake();
}
const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: .7, envMapIntensity: .5 })); ground.receiveShadow = true; scene.add(ground);
{ // a lane of floor marks, one metre apart, that runs back under him as he moves
  const p = ground.geometry.attributes.position, u = ground.geometry.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 2 + .5, p.getZ(i) / 2);
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 1024, 1024);
  let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 26000; i++) { const v = 190 + rnd() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rnd() * 1024, rnd() * 1024, 1.6, 1.6); }
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 5, 1024); g.fillRect(1019, 0, 5, 1024); g.fillStyle = '#b4b4b4'; g.fillRect(0, 254, 1024, 4); g.fillRect(0, 766, 1024, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; ground.material.map = t; }
// a soft contact shadow under each shoe, fading as the shoe lifts
const contact = {}; { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 2, 64, 64, 62); q.addColorStop(0, 'rgba(0,0,0,.9)'); q.addColorStop(.45, 'rgba(0,0,0,.45)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  for (const k of 'lr') { const m = contact[k] = new THREE.Mesh(new THREE.PlaneGeometry(.24, .46).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.position.y = .002; scene.add(m); } }

// ---------- the figure
const NB = 29, bones = Array.from({ length: NB }, () => new Float32Array(16)), uQ = { value: new Float32Array(NB * 4) }, uD = { value: new Float32Array(NB * 4) }, uBare = { value: 9 }, uCloth = { value: new THREE.Color(1, 1, 1) };
// Skinning with dual quaternions: each bone is a rotation (bq) and a dual part (bd). Unlike adding up matrices, a bent elbow or knee keeps its full thickness.
const SKIN = `attribute vec4 bi,bw; uniform vec4 bq[${NB}],bd[${NB}]; vec4 sr,sd;
void skinQ(){ ivec4 k=ivec4(bi+.5); vec4 q0=bq[k.x],q1=bq[k.y],q2=bq[k.z],q3=bq[k.w],w=bw*vec4(1.,dot(q0,q1)<0.?-1.:1.,dot(q0,q2)<0.?-1.:1.,dot(q0,q3)<0.?-1.:1.);
  sr=q0*w.x+q1*w.y+q2*w.z+q3*w.w; sd=bd[k.x]*w.x+bd[k.y]*w.y+bd[k.z]*w.z+bd[k.w]*w.w; float n=1./length(sr); sr*=n; sd*=n; }
vec3 skinN(vec3 v){ return v+2.*cross(sr.xyz,cross(sr.xyz,v)+sr.w*v); }
vec3 one(int i,vec3 v){ vec4 r=bq[i],d=bd[i]; return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v)+2.*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz)); }
vec3 skinP(vec3 v){ vec3 p=skinN(v)+2.*(sr.w*sd.xyz-sd.w*sr.xyz+cross(sr.xyz,sd.xyz));
  float hip=dot(vec4(lessThan(bi,vec4(1.5))),bw); if(hip<.001) return p;   // the seat should flatten as the thigh lifts, so the hips blend straight
  ivec4 k=ivec4(bi+.5); return mix(p,one(k.x,v)*bw.x+one(k.y,v)*bw.y+one(k.z,v)*bw.z+one(k.w,v)*bw.w,smoothstep(0.,.3,hip)); }`;
function toQuats() {   // bone matrices to dual quaternions
  for (let i = 0; i < NB; i++) {
    const m = bones[i], t = m[0] + m[5] + m[10]; let x, y, z, w, s;
    if (t > 0) { s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[6] - m[9]) / s; y = (m[8] - m[2]) / s; z = (m[1] - m[4]) / s; }
    else if (m[0] > m[5] && m[0] > m[10]) { s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; w = (m[6] - m[9]) / s; x = s / 4; y = (m[4] + m[1]) / s; z = (m[8] + m[2]) / s; }
    else if (m[5] > m[10]) { s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; w = (m[8] - m[2]) / s; x = (m[4] + m[1]) / s; y = s / 4; z = (m[9] + m[6]) / s; }
    else { s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; w = (m[1] - m[4]) / s; x = (m[8] + m[2]) / s; y = (m[9] + m[6]) / s; z = s / 4; }
    const a = m[12] / 2, b = m[13] / 2, c = m[14] / 2, j = i * 4, q = uQ.value, d = uD.value;
    q[j] = x; q[j + 1] = y; q[j + 2] = z; q[j + 3] = w; d[j] = a * w + b * z - c * y; d[j + 1] = b * w + c * x - a * z; d[j + 2] = c * w + a * y - b * x; d[j + 3] = -a * x - b * y - c * z;
  }
}
function material(tx) {
  tx.color.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshPhysicalMaterial({ map: tx.color, normalMap: tx.normal, roughnessMap: tx.rough, roughness: 1, metalness: 0, specularIntensity: .8, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {   // skinning, and per-vertex occlusion for the soft light
    s.uniforms.bq = uQ; s.uniforms.bd = uD; s.uniforms.bare = uBare; s.uniforms.cloth = uCloth;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 occ; varying float vOcc,vZone,vCloth;\n' + SKIN).replace('#include <beginnormal_vertex>', 'skinQ(); vec3 objectNormal=skinN(normal);').replace('#include <begin_vertex>', 'vec3 transformed=skinP(position); vOcc=occ.x; vZone=occ.y; vCloth=occ.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor*=texture2D(map,vMapUv,-1.2); diffuseColor.rgb*=mix(vec3(1.),cloth,vCloth*(1.-smoothstep(bare-.004,bare+.004,vZone)));').replace('#include <common>', '#include <common>\nvarying float vOcc,vZone,vCloth; uniform float bare; uniform vec3 cloth;').replace('#include <normal_fragment_maps>', 'vec3 flatN=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,flatN,.85*smoothstep(bare-.004,bare+.004,vZone)));').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,max(roughnessFactor,.8),vCloth*(1.-smoothstep(bare-.004,bare+.004,vZone)));').replace('#include <opaque_fragment>', 'outgoingLight+=.0105*vCloth;\n#include <opaque_fragment>').replace('#include <aomap_fragment>', 'float ao=mix(.4,1.,vOcc); reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao;');
  }; return m;
}
function geometry(buf, m, lo, ext) {
  const { nv, ni } = m, di = new Int32Array(buf, 0, ni), ix = new Uint32Array(ni); for (let i = 0, a = 0; i < ni; i++) ix[i] = a += di[i];
  let o = ni * 4; const u16 = () => { const d = new Uint16Array(buf, o, nv), r = new Uint16Array(nv); o += nv * 2; for (let i = 0, a = 0; i < nv; i++) r[i] = a = (a + d[i]) & 65535; return r; };
  const x = [u16(), u16(), u16()], t = [u16(), u16()], i8 = () => { const r = new Int8Array(buf, o, nv); o += nv; return r; }, n = [i8(), i8(), i8()], u8 = () => { const r = new Uint8Array(buf, o, nv); o += nv; return r; }, ao = u8(), zn = u8(), fb = u8(), b = [u8(), u8(), u8(), u8()], w = [u8(), u8(), u8(), u8()], bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4);
  const p = new Float32Array(nv * 3), uv = new Uint16Array(nv * 2), nn = new Int8Array(nv * 4), oc = new Uint8Array(nv * 4); for (let i = 0; i < nv; i++) { for (let c = 0; c < 3; c++) { p[i * 3 + c] = lo[c] + x[c][i] / 65535 * ext; nn[i * 4 + c] = n[c][i]; } uv[i * 2] = t[0][i]; uv[i * 2 + 1] = t[1][i]; oc[i * 4] = ao[i]; oc[i * 4 + 1] = zn[i]; oc[i * 4 + 2] = fb[i]; for (let c = 0; c < 4; c++) { bi[i * 4 + c] = b[c][i]; bw[i * 4 + c] = w[c][i]; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nn, 4), 3, 0, true)); g.setAttribute('occ', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(oc, 4), 3, 0, true)); g.setAttribute('bi', new THREE.BufferAttribute(bi, 4)); g.setAttribute('bw', new THREE.BufferAttribute(bw, 4, true));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
const texture = async (blob, srgb) => { const t = new THREE.Texture(await createImageBitmap(blob, { colorSpaceConversion: 'none' })); t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

// ---------- kits. bare: height above which the calf sleeve is drawn as skin
const KITS = { original: ['Original', {}], yellow: ['Yellow', { bare: .205 }], blue: ['Blue', { bare: .205 }], red: ['Red', { bare: .205 }], burgundy: ['Burgundy', { bare: .205 }] };
const SPORTS = { running: ['Running', {}], cycling: ['Cycling', { helmet: true, glasses: true }], triathlon: ['Triathlon', { glasses: true }] }; let sport = 'running';
function dress() { const s = SPORTS[sport][1]; gear.helmet.visible = gear.straps.visible = !!s.helmet; gear.lens.visible = gear.frame.visible = !!s.glasses; renderer.shadowMap.needsUpdate = true; wake(); }
const kitMaps = {}, gear = {}, headGroup = new THREE.Group(); scene.add(headGroup); headGroup.matrixAutoUpdate = false; let figure, wearing = 'original', asked;
async function kit(id) {
  if (!KITS[id]) return; asked = id; const mark = () => { for (const b of $('kits').children) { b.setAttribute('aria-pressed', b.dataset.id === asked); b.removeAttribute('aria-busy'); } }; mark();
  if (!kitMaps[id]) { const b = $('kit-' + id); b.setAttribute('aria-busy', 'true'); try { kitMaps[id] = await texture(await bytes(`kit_${id}${phone ? '_light' : ''}.jpg`), true); renderer.initTexture(kitMaps[id]); } catch (e) { console.error(e); asked = wearing; mark(); $('note').textContent = `The ${KITS[id][0]} kit did not load. Try again.`; return; } b.removeAttribute('aria-busy'); }
  if (asked !== id) return; $('note').textContent = ''; wearing = id; const k = KITS[id][1]; figure.material.map = kitMaps[id]; uBare.value = k.bare ? k.bare * 500 / 255 : 9;
  dress();
}
function makeGear(d) {
  const raw = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer, mats = { helmet: { roughness: .32, clearcoat: .6, clearcoatRoughness: .2 }, straps: { roughness: .8 }, frame: { roughness: .35 }, lens: { roughness: .06, metalness: .75, envMapIntensity: 1.6, transparent: true, opacity: .9 } };
  for (const n in d) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(raw(d[n].p)), 3)); const c = new Uint8Array(raw(d[n].c)), lin = new Float32Array(c.length); for (let i = 0; i < c.length; i++) lin[i] = (c[i] / 255) ** 2.2; g.setAttribute('color', new THREE.BufferAttribute(lin, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(raw(d[n].i)), 1)); g.computeVertexNormals();
    const m = gear[n] = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, ...mats[n] })); m.castShadow = true; m.receiveShadow = n !== 'lens'; m.visible = false; headGroup.add(m); }
}

// ---------- motion
const MOVES = { stand: 'Stand', walk: 'Walk', run: 'Run' }, weight = { walk: 0, run: 0 }; let body, moving = 'stand', phase = 0, dist = 0, clock = 0, joints;
function move(id, now) { moving = MOVES[id] ? id : 'stand'; for (const b of $('moves').children) b.setAttribute('aria-pressed', b.dataset.id === moving); if (now) for (const k in weight) weight[k] = +(k === moving); wake(); }
function animate(dt) {
  for (const k in weight) weight[k] += Math.max(-dt * 2, Math.min(dt * 2, +(k === moving) - weight[k]));
  const e = x => x * x * (3 - 2 * x), w = e(weight.walk), r = e(weight.run), go = Math.min(1, w + r), mix = go ? r / (w + r) : 0; clock += dt;
  const time = GAITS.walk.time + (GAITS.run.time - GAITS.walk.time) * mix; phase = (phase + dt / time * Math.max(go, .0001)) % 1; dist += dt * go * (GAITS.walk.speed + (GAITS.run.speed - GAITS.walk.speed) * mix);
  let pose = go < 1 ? body.stand(still ? 0 : clock) : null; if (go > 0) { let g = mix < 1 ? body.stride('walk', phase) : null; if (mix > 0) { const q = body.stride('run', phase); g = g ? body.blend(g, q, mix) : q; } pose = pose ? body.blend(pose, g, go) : g; }
  joints = body.solve(pose, bones); toQuats(); ground.material.map.offset.y = -(dist / 2 % 1) * -1;
  const h = body.names.indexOf('head'), M = headGroup.matrix.fromArray(bones[h]); M.multiply(new THREE.Matrix4().makeTranslation(...body.J.head)); headGroup.matrixWorldNeedsUpdate = true;
  for (const k of 'lr') { const f = joints['foot_' + k], t = joints['toe_' + k], up = Math.max(0, Math.min(f[1] - .105, t[1] - .03) + .5 * Math.max(0, t[1] - .03)); contact[k].position.set((f[0] + t[0]) / 2, .002, (f[2] + t[2]) / 2 - .01); contact[k].material.opacity = .75 * Math.max(0, 1 - up / .16); }
  renderer.shadowMap.needsUpdate = true;
}
async function start() {
  const meta = await (await fetch('model.json')).json(), m = phone ? meta.light : meta.full, s = phone ? '_light' : ''; total = m.bytes;
  const [parts, color, normal, rough, gj] = await Promise.all([Promise.all(m.files.map(bytes)), bytes(`kit_original${s}.jpg`), bytes(`normal${s}.jpg`), bytes('rough.jpg'), fetch('gear.json').then(r => r.json())]);
  msg.textContent = 'Setting up the studio'; const tx = { color: await texture(color, true), normal: await texture(normal), rough: await texture(rough) }; kitMaps.original = tx.color; body = new Body(meta.bones); makeGear(gj);
  figure = new THREE.Mesh(geometry(await mesh(parts), m, meta.lo, meta.ext), material(tx)); figure.castShadow = figure.receiveShadow = true; figure.frustumCulled = false; scene.add(figure);
  figure.customDepthMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { bq: uQ, bd: uD }, vertexShader: `${SKIN} void main(){skinQ();gl_Position=projectionMatrix*modelViewMatrix*vec4(skinP(position),1.);}`, fragmentShader: '#include <packing>\nvoid main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}' });
  light('Studio'); size(); move(still ? 'stand' : 'walk', true); animate(0); kit('original'); shot('body', true); $('load').classList.add('done'); window.ready = true;
}
// ---------- camera
const SHOTS = { body: ['Full body', [2.6, 1.15, 4.9], [0, .74, 0], 2.66], side: ['Side', [5.2, 1.0, 1.7], [0, .74, 0], 2.66], back: ['Back', [-1.8, 1.2, -5.2], [0, .74, 0], 2.66], face: ['Face', [.42, 1.80, 1.5], [0, 1.755, .04], .44, 'head'], kit: ['Kit', [-1.1, 1.45, 2.4], [0, 1.30, 0], .92, 'chest'], watch: ['Watch', [1.35, 1.12, .75], [.28, .97, .03], .34, 'hand_l'], shoes: ['Shoes', [1.35, .42, 1.15], [0, .16, 0], .95] };
const follow = new THREE.Vector3(); let bone;   // close-ups travel with the part they show
let from, to, t0 = 0;
const place = v => bone && joints ? v.fromArray(joints[bone]).sub(new THREE.Vector3(...body.J[bone])) : v.set(0, 0, 0);
function shot(id, now) {
  const s = SHOTS[id] || SHOTS.body, tg = new THREE.Vector3(...s[2]), d = new THREE.Vector3(...s[1]).sub(tg).normalize(), half = Math.tan(cam.fov * Math.PI / 360), narrow = Math.min(1, cam.aspect / (id === 'body' || id === 'back' ? .62 : 1));
  const p = tg.clone().addScaledVector(d, s[3] / 2 / half / narrow * 1.16); $('shot').value = SHOTS[id] ? id : 'body'; cam.position.sub(follow); ctl.target.sub(follow); follow.set(0, 0, 0); bone = s[4]; p.add(place(new THREE.Vector3())); tg.add(place(new THREE.Vector3()));
  if (now || still) { cam.position.copy(p); ctl.target.copy(tg); follow.copy(place(new THREE.Vector3())); ctl.update(); wake(); return; } from = [cam.position.clone(), ctl.target.clone()]; to = [p, tg]; t0 = performance.now();
}
const buttons = (box, list, pre, act) => { for (const id in list) { const b = document.createElement('button'); b.id = pre + id; b.dataset.id = id; b.textContent = [].concat(list[id])[0]; b.onclick = () => act(id); $(box).append(b); } };
const options = (box, list, act) => { for (const [v, t] of list) $(box).add(new Option(t, v)); $(box).onchange = e => act(e.target.value); };
buttons('kits', KITS, 'kit-', kit); buttons('moves', MOVES, 'move-', id => move(id)); options('shot', Object.entries(SHOTS).map(([k, v]) => [k, v[0]]), id => shot(id)); options('sport', Object.entries(SPORTS).map(([k, v]) => [k, v[0]]), id => { sport = id; dress(); }); options('light', Object.keys(RIGS).map(k => [k, k]), light);
$('spin').onclick = e => { ctl.autoRotate = !ctl.autoRotate; e.target.setAttribute('aria-pressed', ctl.autoRotate); wake(); };
ctl.addEventListener('start', () => { to = null; });
canvas.addEventListener('keydown', e => { const a = { ArrowLeft: -.12, ArrowRight: .12 }[e.key]; if (!a) return; e.preventDefault(); cam.position.sub(ctl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(ctl.target); wake(); });
function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 2 : 2)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); wake(); }
addEventListener('resize', size);
let last = 0; const step = new THREE.Vector3();
function draw(t) {
  const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (moving !== 'stand' || weight.walk || weight.run || !still) { animate(dt); wake(); }
  if (!to && bone) { place(step); cam.position.add(step).sub(follow); ctl.target.add(step).sub(follow); follow.copy(step); }
  if (to) { const k = Math.min(1, (t - t0) / 1100), s = k * k * (3 - 2 * k); const a = from[0].clone().sub(from[1]), b = to[0].clone().sub(to[1]); const sa = new THREE.Spherical().setFromVector3(a), sb = new THREE.Spherical().setFromVector3(b); let dt = sb.theta - sa.theta; dt -= Math.round(dt / (2 * Math.PI)) * 2 * Math.PI; ctl.target.lerpVectors(from[1], to[1], s); cam.position.setFromSpherical(new THREE.Spherical(sa.radius * (sb.radius / sa.radius) ** s, sa.phi + (sb.phi - sa.phi) * s, sa.theta + dt * s)).add(ctl.target); wake(); if (k === 1) { to = null; place(follow); } }
  ctl.update(); if (ctl.autoRotate) wake(); if (dirty > 0) { dirty--; renderer.render(scene, cam); }
}
window.view = { cloth: (...a) => uCloth.value.setRGB(...a), torso: () => { cam.fov = 7; cam.updateProjectionMatrix(); ctl.maxDistance = 20; cam.position.set(0, 1.25, 7); ctl.target.set(0, 1.17, 0); }, near: q => { cam.fov = 3.6; cam.updateProjectionMatrix(); ctl.maxDistance = 20; ctl.minDistance = .1; const a = q * Math.PI / 180; cam.position.set(6 * Math.sin(a), 1.76, 6 * Math.cos(a)); ctl.target.set(0, 1.76, 0); }, front: () => { cam.position.set(0, 1.0, 5.9); ctl.target.set(0, .86, 0); }, sport: id => { sport = $('sport').value = id; dress(); }, shot, light, size, kit, move, gait: GAITS, pose: (id, p) => { move(id, true); phase = p; animate(0); }, step: animate, draw: () => { ctl.update(); renderer.render(scene, cam); } };
start().then(() => { if (!window.hold) renderer.setAnimationLoop(draw); }).catch(e => { console.error(e); fail('The model did not load. Check the connection and reload the page.'); });

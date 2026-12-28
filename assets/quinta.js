/* Quinta: an imaginary land for the music of Aron Stadler.
   Ground: six laser scans of real places, joined into one landscape (tools/quinta_land.py). Their own shading is the
   picture (quinta.webp), the heights calculated from it are the form (quinta-h.png). Above it the aether, a veil of
   points carrying waves. Between the two the strings, one per track; the n-th track of a release swings in its n-th
   partial. A track with a sound file of its own (audio in quinta-data.js) writes its spectrum into the ground around it. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ALBUMS, TRACKS } from "./quinta-data.js?v=202612281303";

const $ = (s) => document.querySelector(s);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrowQ = matchMedia("(max-width: 760px)");
const small = narrowQ.matches || matchMedia("(max-height: 500px)").matches;
const query = new URLSearchParams(location.search), PLACING = query.has("place") || location.hash === "#place";
const TERRAIN = new URL("./terrain/", import.meta.url).href;

const WORLD = 900, RELIEF = 68;                             // highest ground; heights are drawn 1.2 times as steep as in the scans
const AETHER = 190;                                          // height of the veil
const F0 = 41;                                               // the sea; the highest summit is its 16th partial
const BG = 0x08060d;

/* ── stage ── */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(BG);
$("#stage").appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 1, 6000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .055, screenSpacePanning: false, minDistance: 80, maxDistance: 1250,
  maxPolarAngle: Math.PI * .493, rotateSpeed: .42, zoomSpeed: .7, panSpeed: .7, autoRotate: !still, autoRotateSpeed: .16 });
const HOME = () => {
  const tall = innerWidth / innerHeight < .8;
  return { target: new THREE.Vector3(tall ? 0 : 20, 40, 0), dist: tall ? 1050 : 760, elev: tall ? .52 : .42, az: -.62 };
};
const polar = (h) => h.target.clone().add(new THREE.Vector3(Math.sin(h.az) * Math.cos(h.elev), Math.sin(h.elev), Math.cos(h.az) * Math.cos(h.elev)).multiplyScalar(h.dist));
{ const h = HOME(); camera.position.copy(polar(h)); controls.target.copy(h.target); }

/* ── the tuning: thirteen strings in stacked fifths, brought back into three octaves above the sea ── */
const NOTE = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
TRACKS.forEach((t, i) => {
  let r = 1.5 ** i; while (r >= 2) r /= 2;
  t.i = i; t.ratio = r; t.hz = F0 * 2 * r;
  const m = Math.round(69 + 12 * Math.log2(t.hz / 440)); t.note = NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  t.spots = Array.isArray(t.at[0]) ? t.at : null;
  if (t.spots) {                                             // a different place on every visit
    let last = -1; try { last = +(localStorage.getItem("quinta-spot-" + i) ?? -1); } catch (e) {}
    let k = Math.floor(Math.random() * t.spots.length); if (k === last) k = (k + 1) % t.spots.length;
    try { localStorage.setItem("quinta-spot-" + i, k); } catch (e) {}
    t.at = t.spots[k];
  }
});

/* ── shared by all that moves ── */
const ROWS = 256, BINS = 96, RATE = 30;                      // memory of the ground: rows of spectrum, 30 a second
const spec = new Uint8Array(ROWS * BINS);
const specTex = new THREE.DataTexture(spec, BINS, ROWS, THREE.RedFormat, THREE.UnsignedByteType);
specTex.wrapT = THREE.RepeatWrapping; specTex.minFilter = specTex.magFilter = THREE.LinearFilter; specTex.needsUpdate = true;
const U = {
  uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uForm: { value: still ? 1 : 0 },
  uFocus: { value: new THREE.Vector2(9999, 9999) }, uOn: { value: 0 }, uPlay: { value: 0 }, uReal: { value: 0 }, uWave: { value: .2 },
  uSpec: { value: specTex }, uHead: { value: 0 }, uKp: { value: 2 }, uBg: { value: new THREE.Color(BG) }, uFar: { value: 1 },
};
/* how the music moves the ground: around the string the last seconds travel outwards. With the real sound, direction is
   pitch (low towards the south, high towards the north, mirrored) and distance is time gone by. */
const MOVE = /* glsl */ `
  uniform float uTime, uOn, uPlay, uReal, uWave, uHead; uniform vec2 uFocus; uniform sampler2D uSpec;
  float moved(vec2 at) {
    vec2 q = at - uFocus; float d = length(q);
    if (uOn < 0.003 || d > 420.0) return 0.0;
    float fade = exp(-d / 150.0) * smoothstep(2.0, 24.0, d), v;
    if (uReal > 0.5) {
      float pitch = abs(atan(q.x, q.y)) / 3.14159265;
      v = texture2D(uSpec, vec2(0.01 + pitch * 0.98, (uHead - d * 0.62) / ${ROWS}.0)).r * step(d * 0.62, ${ROWS - 4}.0) * 1.7;
    } else {
      v = pow(0.5 + 0.5 * sin(d * uWave - uTime * 2.1), 3.0) * (0.55 + 0.45 * sin(uTime * 0.37 + d * 0.013)) * (0.16 + 0.84 * uPlay);
    }
    return v * fade * uOn;
  }`;
/* ── the ground ── */
let H = null, NX = 0;
const toWorld = (u, v) => [(u - .5) * WORLD, (v - .5) * WORLD];
function heightAt(x, z) {                                    // world height of the solid ground; the sea is 0
  if (!H) return 0;
  const u = THREE.MathUtils.clamp((x / WORLD + .5) * NX - .5, 0, NX - 1.001), v = THREE.MathUtils.clamp((z / WORLD + .5) * NX - .5, 0, NX - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i;
  return ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b) * RELIEF;
}
const HAZE = `vec3(0.052, 0.044, 0.082)`;                   // the air at the horizon
const landMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: /* glsl */ `
    attribute float aH; uniform float uForm; varying vec2 vUv; varying vec3 vP; varying float vGlow, vDepth;
    ${MOVE}
    void main() {
      vUv = position.xz / ${WORLD}.0 + 0.5;
      vec3 p = vec3(position.x, aH, position.z);
      float m = moved(p.xz); vGlow = m;
      p.y = p.y * smoothstep(0.0, 1.0, uForm) + m * (uReal > 0.5 ? 9.0 : 5.0);
      vP = p; vec4 mv = viewMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uScan; uniform float uScanN, uForm, uOn, uFar, uTime; uniform vec3 uBg;
    varying vec2 vUv; varying vec3 vP; varying float vGlow, vDepth;
    float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
    float soft(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
    void main() {
      // the scan ends as scans do: returns grow sparse, then there are none
      vec2 e2 = min(vUv, 1.0 - vUv); float e = min(e2.x, e2.y) + 0.055 * (soft(vUv * 9.0) - 0.5) + 0.03 * (soft(vUv * 31.0) - 0.5);
      vec2 cell = floor(vUv * 2600.0); float rim = smoothstep(0.012, 0.105, e), chance = hash(cell);
      if (chance > rim * 1.02) discard;
      if (chance * 0.55 + 0.45 * soft(vUv * 14.0) > uForm * 1.25) discard;           // the land appears return by return
      float t = texture2D(uScan, vUv).r * 255.0, land = smoothstep(10.0, 32.0, t), s = clamp((t - 40.0) / 215.0, 0.0, 1.0);
      // the scan's own light, from the north-west; a weak second one from the south-east opens its shadows
      vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.0) n = -n;
      float fill = max(0.0, dot(n, normalize(vec3(0.55, 0.42, 0.62))));
      vec3 col = mix(vec3(0.030, 0.027, 0.042), vec3(0.98, 0.965, 0.97), pow(s, 1.85)) + vec3(0.075, 0.072, 0.10) * fill * (1.0 - s);
      col *= mix(vec3(0.93, 0.965, 1.05), vec3(1.03, 0.985, 0.985), smoothstep(4.0, 50.0, vP.y));   // a trace of cold below, of warmth above
      // close by, the single returns of the laser
      vec2 g = vUv * uScanN * 0.5, c = fract(g) - 0.5 - (vec2(hash(floor(g)), hash(floor(g) + 7.0)) - 0.5) * 0.55; float px = length(vec2(dFdx(g.x), dFdy(g.x))) + length(vec2(dFdx(g.y), dFdy(g.y)));
      float near = 1.0 - smoothstep(0.16, 0.42, px); col *= mix(1.0, 0.62 + 0.75 * (1.0 - smoothstep(0.20, 0.46, length(c))), near * 0.75);
      // water returns nothing: dark, with a little of the sky at a low angle
      vec3 v = normalize(cameraPosition - vP); float fres = pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0);
      vec3 sea = vec3(0.016, 0.016, 0.030) + ${HAZE} * fres * 1.1;
      col = mix(sea, col, land);
      col *= 1.0 - 0.30 * uOn * (1.0 - min(1.0, vGlow * 2.5));
      col += vec3(1.0, 0.84, 0.92) * vGlow * mix(0.26, 0.10 + 0.30 * s, land);
      col = mix(uBg, col, 0.12 + 0.88 * rim);
      col = mix(col, ${HAZE}, smoothstep(520.0, 1900.0, vDepth / uFar) * 0.6);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
function buildGround(img, scan) {
  NX = img.width; const n = NX * NX;
  const cv = document.createElement("canvas"); cv.width = cv.height = NX;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, NX, NX).data;             // R and G: height, 16 bit. B: water
  H = new Float32Array(n); for (let i = 0; i < n; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 65535;
  const st = small ? 2 : 1, m = Math.floor((NX - 1) / st) + 1, pos = new Float32Array(m * m * 3), h = new Float32Array(m * m), idx = new Uint32Array((m - 1) * (m - 1) * 6);
  for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++, k++) { pos[k * 3] = ((i * st + .5) / NX - .5) * WORLD; pos[k * 3 + 2] = ((j * st + .5) / NX - .5) * WORLD; h[k] = H[j * st * NX + i * st] * RELIEF; }
  for (let j = 0, q = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; idx[q++] = a; idx[q++] = a + m; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + m; idx[q++] = a + m + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aH", new THREE.BufferAttribute(h, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const tex = new THREE.Texture(scan); tex.colorSpace = THREE.NoColorSpace; tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.needsUpdate = true; U.uScan = { value: tex }; U.uScanN = { value: scan.width }; landMat.uniforms = U;
  const land = new THREE.Mesh(g, landMat); land.frustumCulled = false; scene.add(land);
  // a few drifting glints on the water
  const w = [], rr = []; let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let j = 24; j < NX - 24; j++) for (let i = 24; i < NX - 24; i++) { const k = (j * NX + i) * 4 + 2; if (px[k] < 128 || rnd() > (small ? .08 : .2)) continue; const b = Math.min(i, j, NX - i, NX - j) / NX; if (b < .1 && rnd() > b * 10) continue; w.push(((i + rnd()) / NX - .5) * WORLD, H[j * NX + i] * RELIEF + .12, ((j + rnd()) / NX - .5) * WORLD); rr.push(rnd()); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute(w, 3)); wg.setAttribute("aR", new THREE.Float32BufferAttribute(rr, 1));
  const water = new THREE.Points(wg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aR; uniform float uPx, uForm; varying float vA; ${MOVE}
      void main() {
        vec3 p = position; float ph = fract(aR * 7.31 + uTime * 0.02), m = moved(p.xz); p.xz += vec2(0.8, 0.35) * (ph - 0.5) * 4.0; p.y += m * (uReal > 0.5 ? 9.0 : 5.0);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(420.0 / -mv.z, 0.9, 1.8) * uPx;
        vA = (0.05 + 0.20 * pow(0.5 + 0.5 * sin(uTime * (0.3 + aR) + aR * 60.0), 4.0) + m * 0.9) * smoothstep(0.0, 0.2, ph) * smoothstep(1.0, 0.8, ph) * smoothstep(0.7, 1.0, uForm);
      }`,
    fragmentShader: `varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(vec3(0.80, 0.80, 0.95) * vA, 1.0); }`,
  }));
  water.frustumCulled = false; scene.add(water);
}

/* ── the aether: a veil of points, waves from every string crossing in it ── */
{
  const n = small ? 170 : 270, S = 1500, p = new Float32Array(n * n * 3), r = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { p[k * 3] = ((i + Math.random()) / n - .5) * S; p[k * 3 + 1] = AETHER; p[k * 3 + 2] = ((j + Math.random()) / n - .5) * S; r[k] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aR", new THREE.BufferAttribute(r, 1));
  U.uSrc = { value: TRACKS.map((t) => { const [x, z] = toWorld(...t.at); return new THREE.Vector3(x, z, .045 * t.ratio); }) };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aR; uniform float uPx, uForm, uKp; uniform vec3 uSrc[${TRACKS.length}]; varying float vA, vB; ${MOVE}
      void main() {
        vec3 p = position; float s = 0.0, w = 0.0, rest = 0.35 + uKp * 0.16;
        for (int i = 0; i < ${TRACKS.length}; i++) { float d = distance(p.xz, uSrc[i].xy), e = exp(-d / 260.0); s += sin(d * uSrc[i].z - uTime * 0.55 * rest) * e; w += e; }
        s /= (0.35 + w);
        float m = moved(p.xz);
        p.y += s * (10.0 + 4.0 * rest) + m * 26.0;
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((1.7 + aR * 1.1) * uPx * 640.0 / -mv.z, 1.2, 3.4 * uPx);
        float crest = smoothstep(0.05, 0.85, s);
        vB = clamp(m * 1.6, 0.0, 1.0);
        vA = (0.10 + 0.95 * crest * (0.55 + 0.45 * rest)) * (0.35 + 0.65 * aR) * (1.0 - smoothstep(330.0, 740.0, length(position.xz))) + vB * 0.8;
        vA *= smoothstep(0.6, 1.0, uForm) * mix(smoothstep(30.0, 160.0, -mv.z), smoothstep(720.0, 1080.0, -mv.z), smoothstep(${AETHER - 25}.0, ${AETHER + 25}.0, cameraPosition.y));   // seen from above it does not lie over the land
      }`,
    fragmentShader: `varying float vA, vB; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(mix(vec3(0.70, 0.68, 0.84), vec3(1.0, 0.80, 0.90), vB) * vA * 0.62, 1.0); }`,
  }));
  m.frustumCulled = false; scene.add(m);
}

/* ── the sky: a glow along the horizon and columns of light, brighter when the magnetic field is restless ── */
{
  const m = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD; uniform float uTime, uKp, uForm; uniform vec3 uBg;
      float col(float a) { return 0.5 + 0.5 * sin(a * 9.0 + 1.7 * sin(a * 4.0 + uTime * 0.021) + uTime * 0.03); }
      void main() {
        vec3 d = normalize(vD); float a = atan(d.x, d.z), e = d.y;
        float low = exp(-max(e, 0.0) * 6.5) * (0.35 + 0.65 * exp(min(e, 0.0) * 3.0)), c = pow(col(a), 3.0) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(a * 23.0 - uTime * 0.05), 2.0));
        float up = smoothstep(0.0, 0.10, e) * exp(-max(e, 0.0) * 3.4);
        vec3 s = uBg + (${HAZE} - uBg) * low + mix(vec3(0.13, 0.13, 0.26), vec3(0.26, 0.15, 0.25), smoothstep(0.05, 0.45, e)) * c * up * (0.30 + 0.09 * uKp);
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(mix(uBg, s, uForm) + (n - 0.5) / 160.0, 1.0);
      }`,
  }));
  m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
}

/* ── the strings ── */
const COPIES = small ? 9 : 13;
const strGeo = (() => {
  const SEG = 96, p = [], idx = [];
  for (let i = 0; i <= SEG; i++) p.push(i / SEG, -1, 0, i / SEG, 1, 0);
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
  g.setAttribute("aC", new THREE.InstancedBufferAttribute(new Float32Array(COPIES).map((_, i) => Math.sin((i / (COPIES - 1) - .5) * Math.PI)), 1)); g.instanceCount = COPIES;
  return g;
})();
const labels = $("#labels");
function makeString(t) {
  const u = { uTime: U.uTime, uPx: U.uPx, uForm: U.uForm, uBase: { value: new THREE.Vector3() }, uLen: { value: 1 }, uAmp: { value: 0 }, uN: { value: t.n }, uHot: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDir: { value: new THREE.Vector2(Math.cos(t.i * 2.4), Math.sin(t.i * 2.4)) } };
  const m = new THREE.Mesh(strGeo, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aC; uniform vec3 uBase; uniform vec2 uRes, uDir; uniform float uLen, uAmp, uN, uPx, uTime, uForm, uHot; varying float vA, vX;
      // a standing wave: the string is drawn at many moments at once, as the eye sees it. uN - 1 points stay still.
      vec3 at(float t) { float s = sin(uN * 3.14159265 * t) * aC * uAmp * (0.86 + 0.14 * sin(uTime * 1.3)); return uBase + vec3(uDir.x * s, uLen * t, uDir.y * s); }
      void main() {
        float t = position.x * uForm;
        vec4 a = projectionMatrix * viewMatrix * vec4(at(t), 1.0), b = projectionMatrix * viewMatrix * vec4(at(t + 0.004), 1.0);
        vec2 dir = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-6), nrm = vec2(-dir.y, dir.x);
        float w = (1.6 + 1.0 * uHot) * uPx; vX = position.y;
        a.xy += nrm * position.y * w / uRes * 2.0 * a.w; gl_Position = a;
        vA = mix(1.0 / ${COPIES}.0, 0.24, clamp(uAmp * 0.35 * abs(sin(uN * 3.14159265 * t)), 0.0, 1.0)) * (0.62 + 0.5 * uHot) * (0.55 + 0.45 * t);
      }`,
    fragmentShader: `varying float vA, vX; uniform float uHot; void main() { float e = 1.0 - abs(vX); gl_FragColor = vec4(mix(vec3(0.96, 0.86, 0.98), vec3(1.0, 0.66, 0.86), uHot) * vA * e * 1.7, 1.0); }`,
  }));
  m.frustumCulled = false; scene.add(m);
  t.u = u; t.amp = 0; t.hot = false; t.pluck = 0;
  const b = document.createElement("button"); b.type = "button"; b.textContent = t.title; b.tabIndex = -1; b.className = "off"; labels.appendChild(b); t.el = b;
  b.addEventListener("click", () => { if (!PLACING) open(t); });
  for (const el of [b]) hoverable(el, t);
  setPlace(t, t.at);
}
function setPlace(t, at) {
  t.at = at; const [x, z] = toWorld(...at); t.x = x; t.z = z; t.y = heightAt(x, z);
  t.u.uBase.value.set(x, t.y, z); t.u.uLen.value = AETHER - t.y; U.uSrc.value[t.i].set(x, z, .045 * t.ratio);
  // the foot of the string: one steady point of light
  if (!t.foot) { t.foot = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3)), footMat); t.foot.frustumCulled = false; scene.add(t.foot); }
  t.foot.position.set(x, t.y + .6, z);
}
const footMat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uPx, uForm; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(5200.0 / -mv.z, 12.0, 46.0) * uPx * uForm; }`,
  fragmentShader: `void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float g = pow(max(0.0, 1.0 - d), 3.0) * 0.55 + smoothstep(0.2, 0.08, d); gl_FragColor = vec4(vec3(1.0, 0.74, 0.90) * g, 1.0); }` });
function hoverable(el, t) {
  const on = () => { t.hot = true; t.pluck = Math.max(t.pluck, 1); mark(); }, off = () => { t.hot = false; mark(); };
  el.addEventListener("pointerenter", on); el.addEventListener("pointerleave", off); el.addEventListener("focus", on); el.addEventListener("blur", off);
}
const mark = () => TRACKS.forEach((t) => { t.el.classList.toggle("hot", t.hot); t.li.classList.toggle("hot", t.hot); if (t === cur) t.li.setAttribute("aria-current", "true"); else t.li.removeAttribute("aria-current"); });

/* ── index ── */
const idxBox = $(".index"), idxBtn = $("#index-btn");
for (const a of ALBUMS) {
  const d = document.createElement("div"); d.className = "alb"; d.innerHTML = `<h2>${a.title} · ${a.year}</h2><ol></ol>`;
  for (const t of TRACKS.filter((x) => x.album === a.id)) {
    const li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.innerHTML = `<i>${t.n}</i><span>${t.title}</span>`;
    b.addEventListener("click", () => { fold(false); open(t); }); hoverable(b, t); t.li = b; li.appendChild(b); d.querySelector("ol").appendChild(li);
  }
  $("#index-list").appendChild(d);
}
const fold = (o) => { idxBox.classList.toggle("open", o); idxBtn.setAttribute("aria-expanded", o); };
idxBtn.addEventListener("click", () => fold(!idxBox.classList.contains("open")));
$("#about-btn").addEventListener("click", (e) => { const o = $("#about").hidden; $("#about").hidden = !o; e.currentTarget.setAttribute("aria-expanded", o); document.body.classList.toggle("reading", o); });

/* ── flights ── */
let flight = null, shift = 0, shiftTo = 0;
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function fly(target, pos, ms) {
  if (still) ms = 1;
  flight = { t0: performance.now(), ms, a: controls.target.clone(), b: target, p: camera.position.clone(), q: pos };
  const far = flight.p.distanceTo(pos); flight.lift = Math.min(130, far * .22);
}
function stepFlight(now) {
  if (!flight) return;
  const k = Math.min(1, (now - flight.t0) / flight.ms), e = ease(k);
  controls.target.lerpVectors(flight.a, flight.b, e); camera.position.lerpVectors(flight.p, flight.q, e); camera.position.y += Math.sin(Math.PI * e) * flight.lift;
  if (k >= 1) flight = null;
}
renderer.domElement.addEventListener("pointerdown", () => { flight = null; });
renderer.domElement.addEventListener("wheel", () => { flight = null; }, { passive: true });

/* ── listening ── */
let cur = null, playing = false;
const album = (t) => ALBUMS.find((a) => a.id === t.album), mates = (t) => TRACKS.filter((x) => x.album === t.album);
const beside = (t, d) => { const l = mates(t); return l[l.indexOf(t) + d] || null; };
const roman = (n) => ["", "1st", "2nd", "3rd"][n] || n + "th";
function open(t, thenPlay) {
  if (cur === t && !thenPlay) return;
  cur = t; t.pluck = 1.4; setPlaying(false); mark();
  document.body.classList.add("near"); $("#panel").hidden = false; $("#panel").scrollTop = 0;
  $("#p-album").textContent = `${album(t).title} · ${t.n} of ${mates(t).length} · ${t.dur}`;
  $("#p-title").textContent = t.title; $("#p-place").textContent = t.place;
  $("#p-string").textContent = `${t.note} · ${t.hz.toFixed(1)} Hz · ${roman(t.n)} partial`;
  $("#p-ground").textContent = t.y > .3 ? altitude(t.y / RELIEF) : "sea level · 41 Hz";
  $("#p-prev").disabled = !beside(t, -1); $("#p-next").disabled = !beside(t, 1);
  $("#p-prev").style.visibility = beside(t, -1) ? "" : "hidden"; $("#p-next").style.visibility = beside(t, 1) ? "" : "hidden";
  $("#p-links").innerHTML = `<a href="${t.bandcamp}" target="_blank" rel="noopener noreferrer">Bandcamp ↗</a><a href="https://open.spotify.com/track/${t.spotify}" target="_blank" rel="noopener noreferrer">Spotify ↗</a>`;
  U.uFocus.value.set(t.x, t.z); U.uWave.value = .085 * t.ratio; U.uReal.value = t.audio ? 1 : 0; spec.fill(0); specTex.needsUpdate = true;
  // the camera comes in low from where it is, on the side where no mountain stands in the way
  const up = narrowQ.matches, from = Math.atan2(camera.position.x - t.x, camera.position.z - t.z), dist = up ? 330 : 270;
  const target = new THREE.Vector3(t.x, t.y * .55 + (up ? 52 : 62), t.z); let best = null;
  for (let k = 0; k < 24; k++) {
    const az = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 12; let block = 0;
    const pos = target.clone().add(new THREE.Vector3(Math.sin(az) * dist * .95, dist * (t.rise || .27), Math.cos(az) * dist * .95));
    for (let s = .1; s < 1.01; s += .06) block = Math.max(block, heightAt(t.x + (pos.x - t.x) * s, t.z + (pos.z - t.z) * s) + 14 - (t.y + 8 + (pos.y - t.y - 8) * s));
    const cost = block + k * 1.5; if (!best || cost < best.cost) best = { cost, pos };
  }
  best.pos.y = Math.max(best.pos.y, heightAt(best.pos.x, best.pos.z) + 26);
  fly(target, best.pos, 4200); shiftTo = 1; controls.autoRotateSpeed = .28;
  if (t.audio) own(t, thenPlay); else spotify(t, thenPlay);
}
function close() {
  if (!cur) return; const t = cur; cur = null; setPlaying(false); quiet(); mark();
  document.body.classList.remove("near"); $("#panel").hidden = true; shiftTo = 0; controls.autoRotateSpeed = .16;
  const h = HOME(); h.az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z); fly(h.target, polar(h), 3800); t.li.focus({ preventScroll: true });
}
$("#p-close").addEventListener("click", close);
addEventListener("keydown", (e) => { if (e.key === "Escape") cur ? close() : fold(false); });
$("#p-prev").addEventListener("click", () => cur && beside(cur, -1) && open(beside(cur, -1), true));
$("#p-next").addEventListener("click", () => cur && beside(cur, 1) && open(beside(cur, 1), true));
function setPlaying(on) { playing = on; }
const onward = (t) => { if (cur === t && beside(t, 1)) open(beside(t, 1), true); else setPlaying(false); };   // at the end of a track, on to the next string
const note = (html) => { $("#p-note").hidden = !html; $("#p-note").innerHTML = html || ""; };

// Spotify's player tells the page only whether it plays and where; its sound stays its own
let api = null, ctl = null;
const loadApi = () => (api ??= new Promise((ok, no) => {
  window.onSpotifyIframeApiReady = ok; const s = document.createElement("script"); s.src = "https://open.spotify.com/embed/iframe-api/v1"; s.async = true; s.onerror = no; document.head.appendChild(s); setTimeout(no, 9000);
}));
let pending = 0;
async function spotify(t, thenPlay) {
  stopOwn(); note(""); $("#player").style.minHeight = ""; const me = ++pending, box = $("#player");
  try {
    const A = await loadApi(); if (me !== pending) return;
    if (ctl && box.querySelector("iframe")) { ctl.track = t; ctl.ended = false; ctl.loadUri("spotify:track:" + t.spotify); if (thenPlay) ctl.play(); return; }
    box.innerHTML = "<div></div>";
    A.createController(box.firstChild, { uri: "spotify:track:" + t.spotify, height: 80, width: "100%" }, (c) => {
      ctl = c; c.track = t; c.ended = false;
      if (me !== pending) { if (cur && !cur.audio) { c.track = cur; c.loadUri("spotify:track:" + cur.spotify); } }
      else if (thenPlay) c.addListener("ready", () => { if (c.track === t && thenPlay) { thenPlay = false; c.play(); } });
      c.addListener("playback_update", ({ data }) => {
        if (!cur || cur.audio || c.track !== cur) return;
        if (!data.isPaused) c.ended = false;
        setPlaying(!data.isPaused && !data.isBuffering);
        if (data.duration > 0 && data.position >= data.duration - 400 && !c.ended) { c.ended = true; onward(c.track); }
      });
    });
  } catch (e) { api = null; if (me === pending) { box.innerHTML = ""; box.style.minHeight = 0; note("The player can't be reached here. The track is on Bandcamp and Spotify, linked below."); } }
}
function quiet() { pending++; try { ctl?.pause(); } catch (e) {} stopOwn(); }

// a sound file of one's own: the page plays it and hears it
let el = null, ac = null, an = null, buf = null, ownOf = null;
const clock = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
function own(t, thenPlay) {
  pending++; try { ctl?.pause(); } catch (e) {} ctl = null; note("");
  if (!el) { el = new Audio(); el.crossOrigin = "anonymous"; el.preload = "metadata"; }
  ownOf = t; el.src = t.audio;
  $("#player").innerHTML = `<div class="own"><button type="button" aria-label="Play">▶</button><input type="range" min="0" max="1000" value="0" aria-label="Position"><span>0:00</span></div>`;
  const b = $("#player button"), r = $("#player input"), s = $("#player span");
  const show = () => { const p = !el.paused; b.textContent = p ? "❚❚" : "▶"; b.setAttribute("aria-label", p ? "Pause" : "Play"); setPlaying(p); };
  b.onclick = () => (el.paused ? start() : el.pause()); r.oninput = () => { if (el.duration) el.currentTime = r.value / 1000 * el.duration; };
  el.onplay = el.onpause = show; el.ontimeupdate = () => { s.textContent = clock(el.currentTime); if (el.duration) r.value = el.currentTime / el.duration * 1000; };
  el.onended = () => onward(t); el.onerror = () => { if (ownOf === t) note("The sound file can't be reached at the moment. The track is on Bandcamp and Spotify, linked below."); };
  if (thenPlay) start();
}
async function start() {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); an = ac.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = .55; an.minDecibels = -92; an.maxDecibels = -22; ac.createMediaElementSource(el).connect(an); an.connect(ac.destination); buf = new Uint8Array(an.frequencyBinCount); }
  await ac.resume(); el.play().catch(() => {});
}
function stopOwn() { if (el) { ownOf = null; el.pause(); } }
let rowT = 0;
function hear(dt) {                                          // one row of spectrum, 30 times a second, 35 Hz to 14 kHz
  if (!U.uReal.value) return; rowT += dt * RATE;
  if (an && ownOf && !el.paused) an.getByteFrequencyData(buf); else if (buf) buf.fill(0);
  while (rowT >= 1) {
    rowT--; U.uHead.value = (U.uHead.value + 1) % (ROWS * 64); const o = (U.uHead.value % ROWS) * BINS;
    for (let k = 0; k < BINS; k++) {
      if (!buf) { spec[o + k] = 0; continue; }
      const w = ac.sampleRate / an.fftSize, a = 35 * 400 ** (k / BINS) / w, b = Math.max(a + 1, 35 * 400 ** ((k + 1) / BINS) / w); let m = 0;
      for (let q = Math.floor(a); q < b; q++) m = Math.max(m, buf[q] || 0); spec[o + k] = m * m / 255;
    }
  }
  specTex.needsUpdate = true;
}
const loud = () => { if (!U.uReal.value) return playing ? .75 + .25 * Math.sin(U.uTime.value * .9) : 0; if (!buf || !playing) return 0; let s = 0; for (let i = 2; i < 400; i++) s += buf[i]; return Math.min(1, s / 398 / 150); };

/* ── readings ── */
function altitude(h) { const f = F0 * 16 ** h; return `${(f / F0).toFixed(1)} partials · ${Math.round(f)} Hz`; }
const mouse = { x: 0, y: 0, on: false }, ray = new THREE.Raycaster();
addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = e.target === renderer.domElement; });
function groundUnder(cx, cy) {                               // march along the ray until it meets the ground
  ray.setFromCamera(new THREE.Vector2(cx / innerWidth * 2 - 1, 1 - cy / innerHeight * 2), camera);
  const o = ray.ray.origin, d = ray.ray.direction; let s = 0;
  for (let i = 0; i < 420; i++) { const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s; if (Math.abs(x) > 700 || Math.abs(z) > 700) { if (s > 1400) return null; s += 8; continue; } const g = Math.max(-40, heightAt(x, z)), gap = y - g; if (gap < .4) return { x, y: g, z }; s += Math.max(.5, gap * .45); if (s > 2600) return null; }
  return null;
}
let hudT = 0;
function readings(now) {
  if (small || now - hudT < 120) return; hudT = now;
  const g = mouse.on ? groundUnder(mouse.x, mouse.y) : null;
  $("#hud-alt").textContent = g ? (g.y > .3 ? altitude(g.y / RELIEF) : "sea · 41 Hz") : "—";
}
// the earth's magnetic field in the last hours (planetary K index, 0 calm to 9 storm)
fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json").then((r) => r.json()).then((d) => {
  const l = d[d.length - 1], k = +(l.Kp ?? l.kp ?? l[1]); if (!(k >= 0 && k <= 9)) return;
  U.uKp.value = k; $("#hud-kp").textContent = `Kp ${k.toFixed(1)} · ${k < 3 ? "calm" : k < 5 ? "restless" : "storm"}`; $("#hud-kp").hidden = $("#hud-kp-k").hidden = false;
}).catch(() => {});

/* ── placing (quinta.html?place): drag a name, copy the lines ── */
function setupPlacing() {
  document.body.classList.add("placing"); $("#placing").hidden = false; controls.autoRotate = false;
  const out = $("#placing-out"), write = () => { out.value = TRACKS.map((t) => `${t.title.padEnd(24)} at: [${t.at.map((c) => c.toFixed(3)).join(", ")}],`).join("\n"); };
  write(); let held = null;
  for (const t of TRACKS) t.el.addEventListener("pointerdown", (e) => { held = t; t.el.setPointerCapture(e.pointerId); e.preventDefault(); });
  labels.addEventListener("pointermove", (e) => { if (!held) return; const g = groundUnder(e.clientX, e.clientY); if (g && Math.abs(g.x) < 440 && Math.abs(g.z) < 440) { setPlace(held, [g.x / WORLD + .5, g.z / WORLD + .5]); write(); } });
  addEventListener("pointerup", () => { held = null; });
  $("#placing-copy").addEventListener("click", async (e) => { const b = e.currentTarget; out.select(); try { await navigator.clipboard.writeText(out.value); } catch (x) { document.execCommand("copy"); } b.textContent = "Copied"; setTimeout(() => { b.textContent = "Copy"; }, 1600); });
}

/* ── names at the strings: nearest first, none on top of another ── */
const v3 = new THREE.Vector3();
function placeLabels() {
  const taken = [], w = innerWidth, h = innerHeight;
  const q = TRACKS.map((t) => { v3.set(t.x, PLACING ? t.y : t.y + (AETHER - t.y) * .80, t.z); const d = v3.distanceTo(camera.position); v3.project(camera); return { t, d, x: (v3.x * .5 + .5) * w, y: (.5 - v3.y * .5) * h, ok: v3.z < 1 }; }).sort((a, b) => (b.t.hot - a.t.hot) || a.d - b.d);
  for (const { t, x, y, ok } of q) {
    t.w ||= t.el.offsetWidth; const box = [x + 4, y - 15, x + 4 + t.w, y + 15];
    let show = ok && t !== cur && U.uForm.value > .97 && x > 0 && y > 60 && y < h - 30 && box[2] < w - 6;
    if (show && !PLACING) {
      if (document.body.classList.contains("near") ? (narrowQ.matches ? y > h * .4 : x > w - 400 || (x < 230 && y > h * .5)) : narrowQ.matches ? y < 300 || y > h - 110 : (x < 380 && (y < 330 || (!small && y > h - 330)))) show = false;
      if (show && taken.some((b) => box[0] < b[2] + 6 && box[2] > b[0] - 6 && box[1] < b[3] && box[3] > b[1])) show = false;
    }
    if (show) taken.push(box);
    t.el.classList.toggle("off", !show); t.el.style.transform = `translate(${(x + 4).toFixed(1)}px, ${(y - 17).toFixed(1)}px)`;
  }
}

/* ── the clock ── */
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; U.uFar.value = w / h < .8 ? 1.35 : 1;
  camera.updateProjectionMatrix(); TRACKS.forEach((t) => { t.w = 0; t.u?.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()); });
}
function offset() {                                          // the panel takes its share of the picture; the string stands in the middle of the rest
  const w = innerWidth, h = innerHeight;
  if (narrowQ.matches) camera.setViewOffset(w, h, 0, h * (.25 * shift - .03 * (1 - shift)), w, h);
  else camera.setViewOffset(w, h, 187 * shift - Math.min(130, w * .08) * (1 - shift), 0, w, h);
}
let last = performance.now(), slow = 0, seen = 0, eased = false;
function step(dt, now) {
  U.uTime.value += dt * (still ? .25 : 1);
  if (U.uForm.value < 1) U.uForm.value = Math.min(1, U.uForm.value + dt / 5.5);
  const near = (k, to, r) => k + (to - k) * (1 - Math.exp(-dt * r)), L = loud();
  U.uOn.value = near(U.uOn.value, cur ? 1 : 0, cur ? .8 : 1.6); U.uPlay.value = near(U.uPlay.value, playing ? 1 : 0, 1.2);
  for (const t of TRACKS) {
    t.pluck *= Math.exp(-dt * .9); const to = t === cur ? 2 + 6 * L : 0;
    t.amp = near(t.amp, to, 2.2); t.u.uAmp.value = (t.amp + (still ? 0 : t.pluck * 4.5)) * (camera.position.distanceTo(t.foot.position) > 420 ? 1.5 : 1);
    t.u.uHot.value = near(t.u.uHot.value, t.hot || t === cur ? 1 : 0, 6);
  }
  hear(dt); stepFlight(now); controls.update(dt);
  const g = Math.max(0, heightAt(camera.position.x, camera.position.z)) + 9; if (camera.position.y < g) camera.position.y = g;
  shift = near(shift, shiftTo, 1.6); offset(); placeLabels(); readings(now);
}
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
  const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now; step(dt, now); renderer.render(scene, camera);
  if (++seen > 30 && !eased && raw < .5) { slow = slow * .95 + raw * .05; if (slow > .045 && seen > 120) { eased = true; renderer.setPixelRatio(1); U.uPx.value = 1; resize(); } }
}

/* ── begin ── */
const picture = (name) => { const i = new Image(); i.decoding = "async"; i.crossOrigin = "anonymous"; i.src = TERRAIN + name + "?v=2"; return i.decode().then(() => i); };
Promise.all([picture("quinta-h.png"), picture(small ? "quinta-s.webp" : "quinta.webp")]).then(([heights, scan]) => {
  buildGround(heights, scan); TRACKS.forEach(makeString); resize(); addEventListener("resize", resize);
  document.body.classList.add("ready"); if (PLACING) setupPlacing();
  const wish = TRACKS.find((t) => t.title.toLowerCase().replace(/[^a-zà-ÿ]+/g, "-") === decodeURIComponent(location.hash.slice(1)).toLowerCase());
  if (wish) setTimeout(() => open(wish), still ? 0 : 3800);   // quinta.html#maritime leads straight to a string
  if (query.has("debug")) window.__quinta = { U, camera, controls, TRACKS, open, close, step, renderer, scene, heightAt, spec, setPlaying };
  else requestAnimationFrame((n) => { last = n; frame(n); });
}).catch((e) => { console.error(e); $("#boot").innerHTML = 'The land can\'t be shown here. <a href="aronstadler.html">Listen on the releases page</a>'; });

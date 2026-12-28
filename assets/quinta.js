/* Quinta: an imaginary land for the music of Aron Stadler.
   Ground: a point cloud from assets/terrain/quinta.png (tools/quinta_land.py), coloured like the spectrogram of the
   releases page, altitude standing for pitch. Above it the aether, a veil of points carrying waves. Between the two
   the strings, one per track; the n-th track of a release swings in its n-th partial.
   A track with a sound file of its own (audio in quinta-data.js) writes its spectrum into the ground around its string. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ALBUMS, TRACKS } from "./quinta-data.js?v=202612281243";

const $ = (s) => document.querySelector(s);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrowQ = matchMedia("(max-width: 760px)");
const small = narrowQ.matches || matchMedia("(max-height: 500px)").matches;
const query = new URLSearchParams(location.search), PLACING = query.has("place") || location.hash === "#place";
const TERRAIN = new URL("./terrain/", import.meta.url).href;

const WORLD = 900, RELIEF = 105, LO = -0.36, HI = 1;       // as written by tools/quinta_land.py
const AETHER = 205;                                          // height of the veil
const F0 = 41;                                               // the sea; the highest summit is its 16th partial
const BG = 0x07040f;

/* ── stage ── */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(BG);
$("#stage").appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 1, 6000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .055, screenSpacePanning: false, minDistance: 60, maxDistance: 1250,
  maxPolarAngle: Math.PI * .493, rotateSpeed: .42, zoomSpeed: .7, panSpeed: .7, autoRotate: !still, autoRotateSpeed: .16 });
const HOME = () => {
  const tall = innerWidth / innerHeight < .8;
  return { target: new THREE.Vector3(tall ? 0 : 20, 40, 0), dist: tall ? 1120 : 800, elev: tall ? .5 : .36, az: .42 };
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
  uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uSize: { value: 1 }, uForm: { value: still ? 1 : 0 },
  uFocus: { value: new THREE.Vector2(9999, 9999) }, uOn: { value: 0 }, uPlay: { value: 0 }, uReal: { value: 0 }, uWave: { value: .2 },
  uSpec: { value: specTex }, uHead: { value: 0 }, uKp: { value: 2 }, uRiver: { value: 0 }, uBg: { value: new THREE.Color(BG) }, uFar: { value: 1 },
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
const RAMP = /* glsl */ `
  vec3 ramp(float h) {                                     // the colours of the spectrogram, low to high
    vec3 c = mix(vec3(0.17, 0.12, 0.50), vec3(0.23, 0.31, 0.76), smoothstep(-0.30, 0.0, h));
    c = mix(c, vec3(0.24, 0.47, 0.86), smoothstep(0.0, 0.10, h));
    c = mix(c, vec3(0.50, 0.33, 0.74), smoothstep(0.09, 0.27, h));
    c = mix(c, vec3(0.74, 0.38, 0.72), smoothstep(0.25, 0.48, h));
    c = mix(c, vec3(0.92, 0.58, 0.79), smoothstep(0.45, 0.70, h));
    return mix(c, vec3(1.0, 0.93, 0.96), smoothstep(0.68, 0.98, h));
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
const groundMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: /* glsl */ `
    attribute vec4 aInfo;                                  // shade, chance, kind (0 land, .5 pool, 1 sea), contour
    uniform float uPx, uSize, uForm, uFar;
    varying float vS, vH, vFog, vGlow, vKind, vLine;
    ${MOVE}
    void main() {
      vec3 p = position; vS = aInfo.x; vKind = aInfo.z; vLine = aInfo.w; vH = p.y / ${RELIEF}.0;
      float r = aInfo.y;
      if (vKind > 0.9) {
        // the sea: strings standing near it send slow rings over the water
        p.y += sin(p.x * 0.05 + uTime * 0.5) * 0.5 + sin(p.z * 0.043 - uTime * 0.37 + p.x * 0.02) * 0.6;
        vS = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.3 + r) + r * 60.0), 4.0);
      }
      float m = moved(p.xz); vGlow = m;
      p.y += m * (uReal > 0.5 ? 12.0 : 8.0) * (vKind > 0.4 ? 0.6 : 1.0);
      // the land rises out of the sea, each point in its own time
      float f = clamp(uForm * 1.7 - r * 0.45 - length(p.xz) / ${WORLD}.0 * 0.5, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f);
      p.y = mix(0.0, p.y, f);
      vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      float depth = -mv.z;
      gl_PointSize = clamp(uSize * (vKind > 0.9 ? 1.5 : 1.0) / depth, 1.0, ${(small ? 3.2 : 5).toFixed(1)} * uPx);
      vFog = f * (1.0 - smoothstep(700.0, 1700.0, depth / uFar));
      if (vKind > 0.9 && smoothstep(430.0, 660.0, length(p.xz)) > fract(r * 7.3) * 0.98) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // the sea thins out towards nothing
      vFog *= smoothstep(4.0, 26.0, depth);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uBg; uniform float uOn, uPlay;
    varying float vS, vH, vFog, vGlow, vKind, vLine;
    ${RAMP}
    void main() {
      vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
      vec3 hue = ramp(vH), col;
      if (vKind > 0.9) col = vec3(0.20, 0.24, 0.66) * vS * 0.75;
      else if (vKind > 0.4) col = vec3(0.45, 0.62, 0.95) * (0.35 + 0.65 * vS);
      else {
        float s = pow(vS, 1.75);
        col = mix(vec3(dot(hue, vec3(0.33))), hue, 0.86) * (0.05 + s * 1.85);
        col += hue * vLine * (0.22 + 0.55 * s);
      }
      col *= 1.0 - 0.34 * uOn * (1.0 - min(1.0, vGlow * 2.0));
      col = mix(col, vec3(1.0, 0.86, 0.94), clamp(vGlow * 0.95, 0.0, 0.92));
      gl_FragColor = vec4(mix(uBg, col, vFog), 1.0);
    }`,
});
let ground = null, count = 0, half = 0;
function buildGround(img) {
  NX = img.width; const n = NX * NX;
  const cv = document.createElement("canvas"); cv.width = cv.height = NX;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, NX, NX).data;
  H = new Float32Array(n);
  for (let i = 0; i < n; i++) H[i] = px[i * 4] < 1 ? 0 : LO + (px[i * 4 + 1] * 16 + (px[i * 4 + 2] >> 4)) / 4095 * (HI - LO);
  const partial = (h) => Math.floor(16 ** Math.max(0, h));   // which partials lie below a height
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cell = WORLD / NX, R = 660, open = Math.round(Math.PI * R * R / cell / cell * .10);   // the open sea goes on beyond the picture
  const pos = new Float32Array((n + open) * 3), info = new Uint8Array((n + open) * 4);
  const beyond = (m) => { for (let q = 0; q < m; q++) { const a = rnd() * 6.2831853, d = R * Math.sqrt(rnd()), x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) < WORLD / 2 - cell) continue; const c = count++; pos[c * 3] = x; pos[c * 3 + 2] = z; info.set([128, rnd() * 255, 255, 0], c * 4); } };
  // two passes in a checkerboard: the first half alone is an even, thinner cloud for slow machines
  for (let pass = 0; pass < 2; pass++) {
    if (pass) half = count;
    beyond(open >> 1);
    for (let j = 1; j < NX - 1; j++) for (let i = 1; i < NX - 1; i++) {
      if (((i + j) & 1) !== pass) continue;
      const k = j * NX + i, r = px[k * 4], sea = r === 0, pool = r === 1;
      if (rnd() > (sea ? .10 : pool ? .5 : .93)) continue;
      const c = count++;
      pos[c * 3] = ((i + rnd()) / NX - .5) * WORLD; pos[c * 3 + 1] = H[k] * RELIEF; pos[c * 3 + 2] = ((j + rnd()) / NX - .5) * WORLD;
      const a = partial(H[k]);
      info[c * 4] = sea ? 128 : r; info[c * 4 + 1] = rnd() * 255; info[c * 4 + 2] = sea ? 255 : pool ? 128 : 0;
      info[c * 4 + 3] = !sea && !pool && H[k] > 0 && (a > partial(H[k + 1]) || a > partial(H[k - 1]) || a > partial(H[k + NX]) || a > partial(H[k - NX])) ? 255 : 0;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos.slice(0, count * 3), 3));
  g.setAttribute("aInfo", new THREE.BufferAttribute(info.slice(0, count * 4), 4, true));
  ground = new THREE.Points(g, groundMat); ground.frustumCulled = false; scene.add(ground);
  $("#hud-pts").textContent = count.toLocaleString("en-US");
}

/* ── rivers: light running down to the sea ── */
function buildRivers(lines) {
  const p = [], a = [];
  for (const l of lines) for (let i = 0; i < l.length - 1; i++) {
    const A = l[i], B = l[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1]) * WORLD, m = Math.max(1, Math.ceil(len / (small ? 1.1 : .55)));
    for (let k = 0; k < m; k++) {
      const t = k / m, w = A[4] + (B[4] - A[4]) * t, x = (A[0] + (B[0] - A[0]) * t - .5) * WORLD, z = (A[1] + (B[1] - A[1]) * t - .5) * WORLD;
      const s = w * 1.5;
      p.push(x + (Math.random() - .5) * s, Math.max(0, heightAt(x, z)) + .5, z + (Math.random() - .5) * s); a.push(A[3] + (B[3] - A[3]) * t, w, Math.random());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("aFlow", new THREE.Float32BufferAttribute(a, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aFlow; uniform float uPx, uSize, uForm, uRiver; varying float vA; ${MOVE}
      void main() {
        vec3 p = position; p.y += moved(p.xz) * (uReal > 0.5 ? 12.0 : 8.0);
        float run = pow(0.5 + 0.5 * sin(aFlow.x * 95.0 + uTime * (0.55 + 0.5 * uRiver) + aFlow.z * 0.5), 5.0);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (0.75 + aFlow.y * 0.5) / -mv.z, 1.0, 5.0 * uPx);
        vA = (0.10 + 0.32 * aFlow.y + run * (0.25 + 0.55 * aFlow.y) * (1.0 + uRiver)) * smoothstep(0.75, 1.0, uForm) * (1.0 - smoothstep(700.0, 1700.0, -mv.z));
      }`,
    fragmentShader: `varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(vec3(0.66, 0.80, 1.0) * vA, 1.0); }`,
  }));
  m.frustumCulled = false; scene.add(m);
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
        vA *= smoothstep(0.6, 1.0, uForm) * smoothstep(30.0, 160.0, -mv.z);
      }`,
    fragmentShader: `varying float vA, vB; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(mix(vec3(0.62, 0.52, 0.95), vec3(1.0, 0.72, 0.88), vB) * vA, 1.0); }`,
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
        float up = smoothstep(-0.02, 0.10, e) * exp(-max(e, 0.0) * 3.4);
        vec3 s = uBg + vec3(0.10, 0.07, 0.30) * low + mix(vec3(0.16, 0.20, 0.62), vec3(0.72, 0.30, 0.62), smoothstep(0.05, 0.45, e)) * c * up * (0.36 + 0.09 * uKp);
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
  $("#p-ground").textContent = t.y > .5 ? altitude(t.y / RELIEF) : t.y < -.5 ? "below the lowest tone" : "sea level · 41 Hz";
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
  $("#hud-alt").textContent = g ? (g.y > .3 ? altitude(g.y / RELIEF) : g.y < -.3 ? "below the lowest tone" : "sea · 41 Hz") : "—";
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
  // a point covers the ground it was measured on, at every distance and on every screen
  U.uSize.value = 1.3 * thin * WORLD / NX * h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  camera.updateProjectionMatrix(); TRACKS.forEach((t) => { t.w = 0; t.u?.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()); });
}
function offset() {                                          // the panel takes its share of the picture; the string stands in the middle of the rest
  const w = innerWidth, h = innerHeight;
  if (narrowQ.matches) camera.setViewOffset(w, h, 0, h * (.25 * shift - .03 * (1 - shift)), w, h);
  else camera.setViewOffset(w, h, 187 * shift - Math.min(130, w * .08) * (1 - shift), 0, w, h);
}
let last = performance.now(), slow = 0, thin = 1, seen = 0;
function step(dt, now) {
  U.uTime.value += dt * (still ? .25 : 1);
  if (U.uForm.value < 1) U.uForm.value = Math.min(1, U.uForm.value + dt / 5.5);
  const near = (k, to, r) => k + (to - k) * (1 - Math.exp(-dt * r)), L = loud();
  U.uOn.value = near(U.uOn.value, cur ? 1 : 0, cur ? .8 : 1.6); U.uPlay.value = near(U.uPlay.value, playing ? 1 : 0, 1.2);
  U.uRiver.value = near(U.uRiver.value, cur?.album === "rivers" ? .5 + .5 * U.uPlay.value : 0, .8);
  for (const t of TRACKS) {
    t.pluck *= Math.exp(-dt * .9); const to = t === cur ? 3.2 + 9 * L : 0;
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
  if (++seen > 30 && half && raw < .5) { slow = slow * .95 + raw * .05; if (slow > .045 && seen > 120) { ground.geometry.setDrawRange(0, half); thin = 1.4; resize(); $("#hud-pts").textContent = half.toLocaleString("en-US"); half = 0; } }
}

/* ── begin ── */
const img = new Image(); img.decoding = "async"; img.crossOrigin = "anonymous"; img.src = TERRAIN + (small ? "quinta-s.png" : "quinta.png");
Promise.all([img.decode(), fetch(TERRAIN + "quinta-rivers.json").then((r) => r.json())]).then(([, rivers]) => {
  buildGround(img); buildRivers(rivers); TRACKS.forEach(makeString); resize(); addEventListener("resize", resize);
  document.body.classList.add("ready"); if (PLACING) setupPlacing();
  const wish = TRACKS.find((t) => t.title.toLowerCase().replace(/[^a-zà-ÿ]+/g, "-") === decodeURIComponent(location.hash.slice(1)).toLowerCase());
  if (wish) setTimeout(() => open(wish), still ? 0 : 3800);   // quinta.html#maritime leads straight to a string
  if (query.has("debug")) window.__quinta = { U, camera, controls, TRACKS, open, close, step, renderer, scene, heightAt, spec, setPlaying };
  else requestAnimationFrame((n) => { last = n; frame(n); });
}).catch((e) => { console.error(e); $("#boot").innerHTML = 'The land can\'t be shown here. <a href="aronstadler.html">Listen on the releases page</a>'; });

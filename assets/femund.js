/* Aron Stadler: Femundsmarka and the Rogen country, on the border of Norway and Sweden, 49 by 61 km, from laser scans
   (tools/femund/). The colours are those Daniel Aron set on hoydedata.no: the height of each spot against its surroundings,
   from blue to red, under a shading from many sides. They are drawn beforehand as tiles in six steps, 1 to 32 m a pixel, light and colour worked out anew for each;
   here they lie on the heights of the land. One unit is 32 m. On phones the same map lies flat.
   A path leads past the tracks of one album, along ways that are really there; one begins beside it, close to the ground.
   Drag to shift, scroll to come closer (the view sinks towards the land). Drag the sky, or drag with the right button, to turn all the way round and to look up and down. */
import * as THREE from "three";
import { ALBUMS, TRACKS, TRAIL, RADIO } from "./femund-data.js?v=202612311625";

const picture = (url) => { const i = new Image(); i.decoding = "async"; i.crossOrigin = "anonymous"; i.src = url; return i.decode().then(() => i); };
const $ = (s) => document.querySelector(s), body = document.body, { clamp, lerp, smoothstep } = THREE.MathUtils;
const BASE = new URL("./femund/", import.meta.url).href, COVERS = new URL("./covers/", import.meta.url).href;
const W = 1536, D = 1920, LOW = 529, HIGH = 1460, RISE = 2.1 / 32;                 // the heights are drawn about twice as high as they are
const phone = innerWidth <= 760 || (Math.min(innerWidth, innerHeight) < 600 && matchMedia("(pointer: coarse)").matches), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
body.classList.toggle("flat", phone); let relief = phone ? 0 : 1, way = relief, wanted = relief;            // 0: a flat map, 1: the land in the round
const VOID = new THREE.Vector3(.043, .038, .078), FOV = 28, TAN0 = Math.tan(FOV * Math.PI / 360); let TAN = TAN0, low = 0;            // low: 0 from above, 1 when one stands in the land with the sky over it

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); $("#land").appendChild(renderer.domElement); renderer.autoClear = true;
const cv = renderer.domElement, ground = new THREE.Scene(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 9000);

/* ── the heights: one for 16 m; the finer shape comes with the tiles ── */
let H = null, NX = 0, NZ = 0;
const raw = (x, z) => {
  const u = clamp(x / W * NX - .5, 0, NX - 1.001), v = clamp(z / D * NZ - .5, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b;
}, heightAt = (x, z) => raw(x, z) * RISE * relief;
const U = { uH: { value: null }, uWet: { value: null }, uN: { value: new THREE.Vector2(1, 1) }, uLift: { value: 0 }, uVoid: { value: VOID }, uHaze: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSides: { value: .82 }, uTint: { value: 1 }, uGrey: { value: 0 }, uCrisp: { value: .8 },
  uSheet: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uLow: { value: 0 }, uPale: { value: 0 }, uMist: { value: 760 }, uF: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3() }, uT: { value: new THREE.Vector3() }, uPx: { value: renderer.getPixelRatio() } };
const RISES = `uniform highp sampler2D uH; uniform vec2 uN; uniform float uLift;
  float rise(vec2 p) { vec2 q = clamp(p / vec2(${W}.0, ${D}.0) * uN - 0.5, vec2(0.0), uN - 1.001), i = floor(q), f = q - i; ivec2 k = ivec2(i);
    return mix(mix(texelFetch(uH, k, 0).r, texelFetch(uH, k + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uH, k + ivec2(0, 1), 0).r, texelFetch(uH, k + ivec2(1, 1), 0).r, f.x), f.y) * uLift; }`;

/* ── the land: a tree of tiles, finer where the eye is near, down to 1 m a pixel ──
   Each tile brings a grey picture (tools/femund/tiles.py); it is taken apart once into the shading from many sides, the local height, the fine shape and the water. */
const T = 2048, FINE = 0, FAR = 5, SPLIT = phone ? 1.6 : 1.3, HAVE = (k, x, y) => x >= 0 && y >= 0 && x * T * 2 ** k < W * 32 && y * T * 2 ** k < D * 32;
const tiles = new Map(), packs = new Map(), landed = [], KEEP = phone ? 14 : 44; let waiting = 0, due = true;
const load = (url) => fetch(url).then((r) => { if (!r.ok) throw r.status; return r.blob(); });
const pack = (id) => { let p = packs.get(id); if (p) packs.delete(id); else { p = load(`${BASE}${id}.bin`).then(async (b) => { const n = new Uint32Array(await b.slice(0, 16).arrayBuffer()); let at = 16; return [...n].map((l) => b.slice(at, at += l, "image/avif")); }); p.catch(() => packs.delete(id)); } packs.set(id, p); if (packs.size > 24) packs.delete(packs.keys().next().value); return p; };
const HOW = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
const fetched = (k, x, y) => { const q = `${x >> 1}-${y >> 1}`; return (k < 2 ? pack(`${k}/${q}`).then((p) => p[(y & 1) * 2 + (x & 1)]) : load(`${BASE}${k}/${x}-${y}.avif`)).then((b) => createImageBitmap(b, HOW)); };
function tile(k, x, y) {
  const id = `${k}/${x}-${y}`; let t = tiles.get(id); if (t) { tiles.delete(id); tiles.set(id, t); return t; }
  if (waiting > 7) return null; t = { tex: null, fine: null, born: 0, k }; tiles.set(id, t); waiting++;
  fetched(k, x, y).then((i) => landed.push([t, i]), () => { t.dead = true; waiting--; due = true; if (k === FAR) $("#fail").hidden = false; });
  return t;
}
const press = new THREE.Scene(), plain = new THREE.Camera(), stamp = [`gl_FragColor = vec4(texelFetch(uRaw, ivec2(gl_FragCoord.xy), 0).r, texture2D(uRaw, (clamp(gl_FragCoord.xy * 0.5, vec2(0.5), vec2(${T / 2 - .5})) + vec2(0.0, ${T}.0)) / vec2(${T}.0, ${T * 1.5})).r, 0.0, 1.0);`,
  `ivec2 q = ivec2(gl_FragCoord.xy) + ivec2(${T / 2}, ${T}); gl_FragColor = vec4(texelFetch(uRaw, q, 0).r, texelFetch(uRaw, q + ivec2(512, 0), 0).r, 0.0, 1.0);`].map((c) => new THREE.ShaderMaterial({ uniforms: { uRaw: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: `uniform highp sampler2D uRaw; void main() { ${c} }` }));
const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stamp[0]); plate.frustumCulled = false; press.add(plate);
function unpack() {                                            // one tile a frame, so that the hand is never held up
  const l = landed.shift(); if (!l) return; const [t, i] = l, q = new THREE.Texture(i); q.colorSpace = THREE.NoColorSpace; q.flipY = false; q.generateMipmaps = false; q.minFilter = q.magFilter = THREE.LinearFilter; q.needsUpdate = true;
  const print = (n, m, o) => { const r = new THREE.WebGLRenderTarget(n, n, { format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, ...o }); plate.material = m; m.uniforms.uRaw.value = q; renderer.setRenderTarget(r); renderer.render(press, plain); renderer.setRenderTarget(null); return r; };
  t.tex = print(T, stamp[0], { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) }); if (t.k < 2) t.fine = print(512, stamp[1], { minFilter: THREE.LinearFilter });
  q.dispose(); i.close(); t.born = performance.now(); waiting--; due = true;
}
function tidy() { let n = tiles.size; for (const [id, t] of tiles) { if (n <= KEEP) break; if (t.k === FAR || t.used === frame || (!t.tex && !t.dead)) continue; t.tex?.dispose(); t.fine?.dispose(); tiles.delete(id); n--; } }
const nets = {}, net = (SEG) => nets[SEG] ??= (() => {         // square nets for the tiles, with a hem that hides the joints between coarse and fine
  const n = SEG + 3, p = new Float32Array(n * n * 3), ix = new Uint32Array((n - 1) * (n - 1) * 6); let k = 0, l = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = i === 0 || j === 0 || i === n - 1 || j === n - 1; p[k++] = clamp((i - 1) / SEG, 0, 1); p[k++] = e ? 1 : 0; p[k++] = clamp((j - 1) / SEG, 0, 1); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix[l++] = a; ix[l++] = a + n; ix[l++] = a + 1; ix[l++] = a + 1; ix[l++] = a + n; ix[l++] = a + n + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
})();
const VS = `${RISES} uniform vec3 uAt, uFineAt; uniform sampler2D uFine; uniform float uFineMix, uCell; varying vec2 vP; varying vec3 vW;
  void main() { vec2 p = min(uAt.xy + position.xz * uAt.z, vec2(${W}.0, ${D}.0)); vP = p; float y = rise(p);
    if (uFineMix > 0.0) { float e = textureLod(uFine, (p - uFineAt.xy) / uFineAt.z, 0.0).r * 2.0 - 1.004; y += sign(e) * e * e * 16.0 * uLift * uFineMix; }
    vW = vec3(p.x, y - position.y * uCell * 2.0 * step(0.0001, uLift), p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const FS = `uniform sampler2D uOwn, uOld, uWet, uFine; uniform vec3 uAt, uOldAt, uFineAt, uVoid, uEye; uniform float uMix, uStep, uHaze, uSides, uTint, uCrisp, uFineMix, uLow, uMist; varying vec2 vP; varying vec3 vW;
  const vec3 J[9] = vec3[9](vec3(0.0, 0.0, 1.0), vec3(0.22, 0.51, 1.0), vec3(0.161, 0.859, 1.0), vec3(0.49, 1.0, 0.788), vec3(0.765, 1.0, 0.49), vec3(1.0, 0.933, 0.0), vec3(1.0, 0.667, 0.0), vec3(1.0, 0.353, 0.0), vec3(1.0, 0.051, 0.0));
  void main() {
    vec2 m = texture2D(uOld, (vP - uOldAt.xy) / uOldAt.z).rg; float own = uMix * (1.0 - smoothstep(0.55, 1.0, log2(max(0.001, distance(uEye, vW) * uStep))));      // each step has its own light, so one passes softly into the next
    vec2 m1 = texture2D(uOwn, (vP - uAt.xy) / uAt.z).rg; float mid = own > 0.5 ? m1.r : m.r; m = mix(m, m1, own);
    float h = clamp(0.5 + (m.g - 0.5) * 1.4, 0.0, 1.0) * 8.0; int i = min(int(h), 7); vec3 tint = mix(J[i], J[i + 1], h - float(i)); 
    vec2 dx = dFdx(vP), dy = dFdy(vP); float lx = max(length(dx), 1e-6), ly = max(length(dy), 1e-6); vec2 ex = dx * min(1.0, 1.6 * ly / lx), ey = dy * min(1.0, 1.6 * lx / ly); float r = own > 0.5 ? textureGrad(uOwn, (vP + ex - uAt.xy) / uAt.z, dx / uAt.z, dy / uAt.z).r + textureGrad(uOwn, (vP - ex - uAt.xy) / uAt.z, dx / uAt.z, dy / uAt.z).r + textureGrad(uOwn, (vP + ey - uAt.xy) / uAt.z, dx / uAt.z, dy / uAt.z).r + textureGrad(uOwn, (vP - ey - uAt.xy) / uAt.z, dx / uAt.z, dy / uAt.z).r
      : textureGrad(uOld, (vP + ex - uOldAt.xy) / uOldAt.z, dx / uOldAt.z, dy / uOldAt.z).r + textureGrad(uOld, (vP - ex - uOldAt.xy) / uOldAt.z, dx / uOldAt.z, dy / uOldAt.z).r + textureGrad(uOld, (vP + ey - uOldAt.xy) / uOldAt.z, dx / uOldAt.z, dy / uOldAt.z).r + textureGrad(uOld, (vP - ey - uOldAt.xy) / uOldAt.z, dx / uOldAt.z, dy / uOldAt.z).r;          // set derivatives: within a branch the card cannot find them itself
    float slim = min(length(dx), length(dy)) / max(max(length(dx), length(dy)), 1e-6), s = clamp(m.r + uCrisp * smoothstep(0.03, 0.16, slim) * (mid - 0.25 * r), 0.0, 1.0);                      // what the enlarging takes from the edges
    vec3 c = clamp(mix(mix(vec3(s), tint, uTint), vec3(s), uSides), 0.0, 1.0);                          // the two layers of the Norwegian map: the local height in colour, and over it the shading
    float wet = texture2D(uWet, vP / vec2(${W}.0, ${D}.0)).r; if (uFineMix > 0.0) wet = mix(wet, smoothstep(0.3, 0.8, texture2D(uFine, (vP - uFineAt.xy) / uFineAt.z).g), uFineMix * (1.0 - smoothstep(0.985, 0.999, wet)));
    vec2 e = min(vP, vec2(${W}.0, ${D}.0) - vP); float rim = smoothstep(2.0, 70.0, e.x) * smoothstep(2.0, 70.0, e.y);
    c = mix(c, vec3(0.74, 0.76, 0.90), uHaze * smoothstep(1.3, 3.6, distance(uEye, vW) / 1000.0));                 // the air between
    c = pow(max(c, 0.0), vec3(1.0 - 0.15 * uLow)); c = clamp(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.0 + 0.14 * uLow), 0.0, 1.0);          // along the ground a little more light
    float far = distance(uEye, vW), there = rim * (1.0 - uLow * 0.90 * (1.0 - exp(-pow(max(0.0, far - 1.15 * uMist) / max(780.0, 2.4 * uMist), 1.5))));            // far away and at the edge the land passes into the sky behind it
    gl_FragColor = vec4(c * there, 0.5 * there + 0.5 * wet * smoothstep(0.5, 0.95, there));
  }`;
const pool = []; let shown = 0, frame = 0; const v3a = () => ({ value: new THREE.Vector3() });
const leaf = () => { if (pool[shown]) return pool[shown++]; const m = new THREE.Mesh(net(2), new THREE.ShaderMaterial({ uniforms: { ...U, uAt: v3a(), uOldAt: v3a(), uFineAt: v3a(), uOwn: { value: null }, uOld: { value: null }, uFine: { value: null }, uMix: { value: 0 }, uStep: { value: 1 }, uFineMix: { value: 0 }, uCell: { value: 1 } }, vertexShader: VS, fragmentShader: FS, blending: THREE.NoBlending })); m.frustumCulled = false; ground.add(m); pool.push(m); shown++; return m; };
const box = new THREE.Box3(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), spans = new Map();
const span = (k, x, y, s) => { const id = k * 1e6 + y * 1e3 + x; let r = spans.get(id); if (!r) { let lo = 1e9, hi = 0; const n = s / 32; for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) { const h = raw(Math.min(W, x * s + i * n), Math.min(D, y * s + j * n)); lo = Math.min(lo, h); hi = Math.max(hi, h); } const e = 6 + n * 14; spans.set(id, r = [lo - e, hi + e]); } return r; };
function cover(now) {                                         // which tiles are to be drawn, and by what until they are there
  shown = 0; frame++; let fading = false; frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const want = [], css = innerHeight / (2 * TAN), px = css * renderer.getPixelRatio(), up = RISE * relief, go = (k, x, y) => {
    if (!HAVE(k, x, y)) return; const s = 64 * 2 ** k, [lo, hi] = span(k, x, y, s); box.min.set(x * s, lo * up, y * s); box.max.set(Math.min(W, x * s + s), hi * up, Math.min(D, y * s + s)); if (!frustum.intersectsBox(box)) return;
    const d = Math.max(1, box.distanceToPoint(camera.position));
    if (k > FINE && 2 ** k / 32 * px / d > SPLIT) { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) go(k - 1, x * 2 + a, y * 2 + b); return; }
    want.push([d, k, x, y, s]);
  };
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) go(FAR, x, y); want.sort((a, b) => a[0] - b[0]); let all = true;
  for (const [, k, x, y] of want) if (k < FAR) { const t = tile(k + 1, x >> 1, y >> 1); if (t) t.used = frame; else all = false; }          // the next coarser step first, for the passage
  const near = want.map(([, k, x, y]) => tile(k, x, y));
  for (const [n, [d, k, x, y, s]] of want.entries()) {
    const t = near[n]; if (!t) all = false; else t.used = frame; let old = null; for (let j = k + 1; j <= FAR && !old; j++) { const q = j - k, o = tiles.get(`${j}/${x >> q}-${y >> q}`); if (o?.tex) { old = o; o.used = frame; o.at = [x >> q, y >> q, 64 * 2 ** j]; } }
    if (!old && !t?.tex) continue; const m = leaf(), u = m.material.uniforms, a = t?.tex ? (old ? Math.min(1, (now - t.born) / 350) : 1) : 0; if (t?.tex && a < 1) fading = true;
    u.uAt.value.set(x * s, y * s, s); u.uOwn.value = (t?.tex ?? old.tex).texture; u.uMix.value = a; u.uStep.value = old ? 32 * SPLIT / px / 2 ** k : 0;
    if (old) { u.uOld.value = old.tex.texture; u.uOldAt.value.set(old.at[0] * old.at[2], old.at[1] * old.at[2], old.at[2]); } else { u.uOld.value = t.tex.texture; u.uOldAt.value.copy(u.uAt.value); }
    const f = t?.fine ? t : old?.fine ? old : null; u.uFine.value = f ? f.fine.texture : u.uOwn.value; u.uFineMix.value = f ? (f === t && !old?.fine ? a : 1) : 0; u.uFineAt.value.copy(f === t ? u.uAt.value : u.uOldAt.value);
    const c = s * css / d / 4.5, seg = relief < .001 ? 2 : c > 384 && f ? 512 : c > 192 ? 256 : c > 96 ? 128 : 64; m.geometry = net(seg); u.uCell.value = s / seg;
  }
  pool.forEach((m, i) => { m.visible = i < shown; }); tidy(); return fading || !all;
}

/* ── the water: fine returns that drift on a slow current, dark on the bright lakes ── */
const sheet = new THREE.WebGLRenderTarget(1, 1, { samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uSheet.value = sheet.texture;
const seas = [];
/* the sky: one pale light, that of the haze over the far lakes, hardly deeper overhead and a trace cooler towards the south */
const SKY = `uniform vec3 uVoid; uniform float uPale;
  vec3 sky(vec3 d) {
    vec3 c = mix(vec3(0.80, 0.83, 0.81), vec3(0.86, 0.90, 0.80), 0.5 - 0.5 * d.z); c = mix(c, vec3(0.77, 0.81, 0.77), 0.8 * smoothstep(0.0, 0.7, d.y));
    return mix(uVoid, c, uPale);                                 // from above there is no sky, only the dark round the sheet
  }`;
function water() {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: `${SKY} uniform sampler2D uSheet; uniform vec2 uRes; uniform float uGrey; uniform vec3 uF, uR, uT;
    void main() { vec2 q = gl_FragCoord.xy / uRes; vec4 s = texture2D(uSheet, q); q = q * 2.0 - 1.0; vec3 d = normalize(uF + uR * q.x + uT * q.y), c = s.rgb; float bare = 1.0 - min(1.0, s.a * 2.0), wet = smoothstep(0.3, 0.9, s.a * 2.0 - 1.0);
      if (bare > 0.002) c += bare * sky(d); float f = wet * 0.85 * pow(1.0 - abs(d.y), 6.0);
      if (f > 0.01 && d.y < 0.0) c = mix(c, sky(vec3(d.x, -d.y, d.z)), f);          // the lakes hold the sky
      c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), uGrey);
      gl_FragColor = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0); }` }));
  quad.frustumCulled = false; quad.renderOrder = -1; scene.add(quad);
  const n = phone ? 90000 : 260000, f = new Float32Array(n * 4); let seed = 7; for (let i = 0; i < f.length; i++) f[i] = (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("a", new THREE.BufferAttribute(f, 4));
  for (let l = 0; l < 2; l++) { const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uBox: { value: new THREE.Vector4() }, uShow: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `${RISES} attribute vec4 a; uniform vec4 uBox; uniform sampler2D uWet; uniform float uTime, uPx, uShow, uLow; uniform vec3 uEye; varying float vS, vA;
      void main() {
        float ph = fract(a.w * 7.31 + uTime * (0.028 + 0.03 * a.z)), ang = 2.4 + 0.7 * sin(6.2832 * (4.0 * a.x + 3.0 * a.y)) + 0.4 * sin(uTime * 0.05 + 6.2832 * 6.0 * a.y);
        vec2 o = fract(a.xy - uBox.xy / uBox.z) - 0.5, p = o * uBox.z + uBox.xy + vec2(cos(ang), sin(ang)) * (ph - 0.5) * uBox.w * 26.0;
        float wet = texture2D(uWet, p / vec2(${W}.0, ${D}.0)).r; vS = a.z; vA = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.82, 1.0, ph)) * step(0.6, wet) * uShow * (1.0 - uLow * smoothstep(0.36, 0.5, max(abs(o.x), abs(o.y)))) * mix(1.0, clamp(pow(uBox.z * 0.2 / distance(uEye, vec3(p.x, uEye.y, p.y)), 2.0), 0.06, 1.0), uLow);
        gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(p.x, rise(p) + 0.02, p.y, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.55 * uPx * mix(1.0, clamp(1.7 - distance(uEye, vec3(p.x, uEye.y, p.y)) / uBox.z * 1.4, 0.55, 1.4), uLow); }`,
    fragmentShader: `uniform sampler2D uSheet; uniform vec2 uRes; uniform float uTime, uGrey; varying float vS, vA;
      void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; float glint = pow(0.5 + 0.5 * sin(uTime * 0.9 + vS * 61.0), 6.0);
        gl_FragColor = vec4(mix(mix(vec3(0.33, 0.36, 0.62), vec3(0.38), uGrey), vec3(1.0), glint), vA * smoothstep(0.6, 0.95, texture2D(uSheet, gl_FragCoord.xy / uRes).a * 2.0 - 1.0) * (0.10 + 0.28 * vS + 0.5 * glint)); }` }));
    m.frustumCulled = false; scene.add(m); seas.push(m); }
}
function tide() {                                             // two layers, the finer one filling in as one comes closer
  const s = innerHeight / (2 * TAN * view.d), span = Math.max(innerWidth, innerHeight) * 2.1 / s, l = Math.log2(span), o = Math.ceil(l), t = o - l;
  seas.forEach((m, i) => { const P = 2 ** (o - i + (i ? 0 : 0)), u = m.material.uniforms; u.uBox.value.set(lerp(view.x, spot_.x, low * .5), lerp(view.z, spot_.z, low * .5), P, 1 / s); u.uShow.value = i ? t : 1; });
}

/* ── a dotted path over the land ── */
const way_ = (() => { const n = TRAIL.length / 2, s = new Float32Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(TRAIL[i * 2] - TRAIL[i * 2 - 2], TRAIL[i * 2 + 1] - TRAIL[i * 2 - 1]); return { n, s, long: s[n - 1] }; })();
const mile = (m) => { m = clamp(m, 0, way_.long - .001); let a = 0, b = way_.n - 1; while (b - a > 1) { const c = (a + b) >> 1; way_.s[c] <= m ? a = c : b = c; } const k = (m - way_.s[a]) / (way_.s[b] - way_.s[a] || 1); return [lerp(TRAIL[a * 2], TRAIL[b * 2], k), lerp(TRAIL[a * 2 + 1], TRAIL[b * 2 + 1], k)]; };
const calmMile = (m, r) => { let x = 0, z = 0; for (let i = -6; i <= 6; i++) { const p = mile(m + i * r / 6); x += p[0]; z += p[1]; } return [x / 13, z / 13]; };          // without the small bends
const heading = (m, r) => { const a = calmMile(m - r, r / 2), b = calmMile(m + r, r / 2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const STEP = 1.5, steps = Math.ceil(way_.long / STEP), SPOTS = Array.from({ length: steps + 1 }, (_, i) => mile(i * STEP)); let path = null;
function lay() {
  const n = SPOTS.length, p = new Float32Array(n * 6), a = new Float32Array(n * 8), ix = []; for (let i = 0; i < n; i++) { const o = SPOTS[Math.max(0, i - 1)], q = SPOTS[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1; for (let j = 0; j < 2; j++) { p.set([SPOTS[i][0], 0, SPOTS[i][1]], i * 6 + j * 3); a.set([(q[0] - o[0]) / l, (q[1] - o[1]) / l, j * 2 - 1, i * STEP], i * 8 + j * 4); } if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("a", new THREE.BufferAttribute(a, 4)); g.setIndex(ix);
  path = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uBeat: { value: 1 }, uReach: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendAlpha: .5, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${RISES} attribute vec4 a; uniform vec2 uRes; uniform vec3 uEye; uniform float uPx, uLow, uReach; varying float vS, vX, vF, vO, vL;
      vec4 lie(vec2 p) { vec3 w = vec3(p.x, rise(p) + 0.12, p.y); w += normalize(uEye - w) * min(1.4, distance(uEye, w) * 0.012); return projectionMatrix * viewMatrix * vec4(w, 1.0); }
      float open(vec2 p) { vec3 w = vec3(p.x, rise(p) + 0.7, p.y), v = uEye - w; float l = length(v); for (int i = 1; i <= 48; i++) { vec3 q = w + v * (3.0 + (l - 3.0) * pow(float(i) / 49.0, 1.5)) / l; if (rise(q.xz) > q.y && q.x > 0.0 && q.z > 0.0 && q.x < ${W}.0 && q.z < ${D}.0) return 0.0; } return 1.0; }
      void main() { vL = distance(uEye, vec3(position.x, rise(position.xz), position.z)); vO = 1.0 - smoothstep(0.5, 1.0, vL / uReach); if (vO > 0.0 && uLow > 0.0) vO *= open(position.xz); vec4 c = lie(position.xz), d = lie(position.xz + a.xy * 0.5); vec2 t = (d.xy / d.w - c.xy / c.w) * uRes; t = length(t) > 0.0001 ? normalize(t) : vec2(1.0, 0.0);
        vF = mix(1.0, clamp(uReach * 0.4 / vL, 0.55, 1.2), uLow); vS = a.w; vX = a.z * 5.0 * uPx; c.xy += vec2(-t.y, t.x) * vX * 2.0 / uRes * c.w; gl_Position = c; }`,
    fragmentShader: `uniform float uBeat, uPx; varying float vS, vX, vF, vO, vL;
      vec2 dash(float P, float u) { float x = max(abs(fract(vS / P) - 0.5) * P / u - 0.17 * P / u, 0.0), l = length(vec2(x, vX)) / uPx; return vec2(1.0 - smoothstep(0.62 * vF, 0.62 * vF + 0.8, l), 1.0 - smoothstep(1.2 * vF, 1.2 * vF + 1.4, l)); }
      void main() { if (vO < 0.02) discard; float u = max(length(vec2(dFdx(vS), dFdy(vS))), 0.0001), b = log2(max(vL * uBeat, u * uPx * 6.0)), P = exp2(floor(b)); vec2 m = mix(dash(P, u), dash(P * 2.0, u), smoothstep(0.55, 1.0, fract(b))); float a = max(m.x, m.y * 0.55) * vO; if (a < 0.01) discard; gl_FragColor = vec4(mix(vec3(0.05, 0.04, 0.10), vec3(0.99, 0.97, 0.90), m.x), a); }` }));
  path.frustumCulled = false; path.renderOrder = 5; ground.add(path);
}
const beat = () => { const u = path.material.uniforms; u.uBeat.value = 20 * Math.tan(camera.fov * Math.PI / 360) / innerHeight; u.uReach.value = phone ? 230 : lerp(150, 95, relief); };          // a dash every five to ten pixels; from a distance there is no path
const bend = (m) => { if (phone || wanted === 0) return 0; const [x, z] = heading(m, 34); return Math.atan2(-x, -z); };            // one looks where the path leads

const spot = (t) => (t.mile === undefined ? t.at[t.at.length >> 1] : mile(t.mile));            // where a track lies

/* ── in the round a fine beam of light stands on the ground where each track lies, and rises into the sky; hills stand before it ── */
const beamed = (off) => 20 + .15 * off; let beams = null;           // its height, from the ground up, by how far away it is
function kindle() {
  const M = 14, p = [], a = [], ix = [], quad = (n, k) => { for (let i = 0; i < k; i++) { const o = n + i * 2; ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } };
  TRACKS.forEach((t, id) => { const [x, z] = spot(t); t.foot = new THREE.Vector3(x, raw(x, z), z); quad(p.length / 3, M); for (let i = 0; i <= M; i++) for (const s of [-1, 1]) { p.push(x, 0, z); a.push((i / M) ** 1.5, s, id, 0); }
    const n = p.length / 3, R = 4, S = 28; for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) { p.push(x, 0, z); a.push(j / R, i / S * 2 * Math.PI, id, 1); if (j < R && i < S) { const o = n + j * (S + 1) + i; ix.push(o, o + 1, o + S + 1, o + S + 1, o + 1, o + S + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute("a", new THREE.BufferAttribute(new Float32Array(a), 4)); g.setIndex(ix);
  beams = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uShow: { value: new Float32Array(TRACKS.length) }, uUp: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendAlpha: .5, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${RISES} attribute vec4 a; uniform vec2 uRes; uniform vec3 uEye, uF, uT; uniform float uPx, uUp, uShow[${TRACKS.length}]; varying float vT, vX, vA, vK;
      void main() { vec2 p = position.xz; float g = rise(p), off = distance(uEye, vec3(p.x, g, p.y)); vK = a.w; vA = uShow[int(a.z)] * uUp; vec3 w;
        if (a.w < 0.5) { vT = a.x; w = vec3(p.x, g + a.x * (20.0 + 0.15 * off) * uUp, p.y); float deep = max(0.5, dot(w - uEye, uF)); vX = a.y * 10.0; w += normalize(cross(vec3(0.0, 1.0, 0.0), uEye - w) + vec3(1e-5, 0.0, 0.0)) * vX * uPx * deep * 2.0 * length(uT) / uRes.y; }
        else { vT = a.x; vX = 0.0; p += vec2(cos(a.y), sin(a.y)) * a.x * (0.9 + 0.011 * distance(uEye, vec3(p.x, g, p.y))); w = vec3(p.x, rise(p) + 0.10, p.y); w += normalize(uEye - w) * min(1.4, distance(uEye, w) * 0.012); }
        gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying float vT, vX, vA, vK;
      void main() { float a; vec3 c = vec3(1.0, 0.99, 0.95);
        if (vK > 0.5) { a = 0.75 * pow(1.0 - vT, 2.2); }
        else { float x = abs(vX), up = 1.0 - smoothstep(0.25, 1.0, vT), core = 1.0 - smoothstep(0.5, 1.5, x), glow = exp(-x * x / 14.0) * 0.42 * (1.0 - smoothstep(7.0, 10.0, x)); a = up * (core + (1.0 - core) * glow); }
        a *= vA; if (a < 0.004) discard; gl_FragColor = vec4(c, a); }` }));
  beams.frustumCulled = false; beams.renderOrder = 6; ground.add(beams);
}

/* ── the eye ── */
// x, z: what is looked at; d: how far from it; turn: from where. The nearer, the flatter the look across the land
const view = { x: W / 2, z: D / 2, d: 2000, turn: 0, lean: 0 }, spot_ = { x: 0, z: 0 }, LEAN = .82;          // lean: from -1, straight down, over 0, the look of a map, to 1, along the ground, and a little up into the sky
 let first = null, far = null, near = phone ? 34 : 54, y0 = 0; const CLOSE = phone ? 300 : 175, FARTHEST = 376;
const wide = () => W / 2 / TAN0 / camera.aspect, most = () => phone ? Math.min(D / 2 / TAN0, wide()) * .98 : wide() * .88;
const widest = () => (phone ? most() : Math.max(FARTHEST, view.d));          // by hand one goes out so far; only "All tracks" and the covers rise higher
const tilt = (d) => lerp(1.04, .60, smoothstep(Math.log(d / 70) / Math.log(most() / 70), 0, 1)), flattest = (d) => lerp(1.49, 1.34, smoothstep(Math.log(d), 5.6, 7.1));
const pitch = () => relief * (view.lean < 0 ? lerp(tilt(view.d), .08, -view.lean) : lerp(tilt(view.d), flattest(view.d), Math.min(1, view.lean))), wrap = (a) => a - 2 * Math.PI * Math.round(a / 2 / Math.PI);
const broad = (x, z) => { let s = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) s += raw(x + i * 9, z + j * 9); return s / 25 * RISE * relief; };
function hold() {
  view.d = clamp(view.d, near, most()); view.lean = clamp(view.lean, -1, 1.35); if (phone) view.turn = view.lean = 0;
  const p = pitch(), hh = view.d * TAN0, hw = hh * camera.aspect, k = Math.max(.25, Math.cos(p)), free = Math.max(low, smoothstep(Math.abs(wrap(view.turn)), .1, .9)), out = lerp(60, -view.d, low);
  const mx = lerp(Math.min(W / 2, hw * lerp(1, .96, relief)), out, free), mz = lerp(Math.min(D / 2, hh / k * lerp(1, .80, relief)), out, free); view.x = clamp(view.x, mx, W - mx); view.z = clamp(view.z, mz, D - mz * lerp(1, 1.08, relief * (1 - free)));
  if (low) { const s = Math.sin(p) * view.d, x = view.x + Math.sin(view.turn) * s, z = view.z + Math.cos(view.turn) * s; view.x += (clamp(x, 24, W - 24) - x) * low; view.z += (clamp(z, 24, D - 24) - z) * low; }
}
const dir = new THREE.Vector3(), aim = new THREE.Vector3();
function look() {
  low = phone ? 0 : smoothstep(pitch(), 1.0, 1.34); hold(); const p = pitch(), q = p + Math.max(0, view.lean - 1) * .8 * relief, s = Math.sin(p), c = Math.cos(p), a = Math.sin(view.turn), b = Math.cos(view.turn), d = view.d, x = view.x + a * s * d, z = view.z + b * s * d;
  y0 = H ? lerp(heightAt(view.x, view.z), low ? broad(x, z) : 0, low) : 0; let y = y0 + c * d;                 // low over the ground the height goes by where one stands, so that turning does not lift the eye
  if (H && relief) { const m = Math.max(y, heightAt(clamp(x, 0, W), clamp(z, 0, D)) + lerp(Math.min(9, d * .16), Math.min(5, d * .055), low) * relief); y0 += (m - y) * low; y = m; }
  spot_.x = x; spot_.z = z; camera.position.set(x, y, z); aim.set(view.x - x, y0 - y, view.z - z).normalize(); dir.set(-a * Math.sin(q), -Math.cos(q), -b * Math.sin(q)); aim.lerp(dir, low).normalize();
  camera.fov = lerp(FOV, 44, low); TAN = Math.tan(camera.fov * Math.PI / 360); camera.up.set(-a * Math.cos(q), Math.sin(q), -b * Math.cos(q)); camera.lookAt(x + aim.x, y + aim.y, z + aim.z); camera.near = Math.max(.2, d * lerp(.03, .012, low)); camera.far = d + 4200; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.uEye.value.copy(camera.position); U.uHaze.value = .14 * relief * (1 - low); U.uLow.value = low; U.uPale.value = phone ? 0 : smoothstep(p, .72, .98); U.uMist.value = d; U.uLift.value = RISE * relief; const e = camera.matrixWorld.elements; U.uF.value.copy(aim); U.uR.value.set(e[0], e[1], e[2]).multiplyScalar(TAN * camera.aspect); U.uT.value.set(e[4], e[5], e[6]).multiplyScalar(TAN);
  const l = skyline(), rim = Math.min(a > 0 ? x / a : (x - W) / (a || -1e-6), b > 0 ? z / b : (z - D) / (b || -1e-6)); body.classList.toggle("bright", low > .02 && skyline(Math.atan2(y - y0, Math.max(rim, 1)) * 180 / Math.PI) > 40);          // the sky begins where the sheet ends
  if (!body.classList.contains("moved")) body.style.setProperty("--sky", l.toFixed(0) + "px");
}
const skyline = (deg = 0) => innerHeight / 2 * (1 - Math.tan(Math.asin(clamp(-aim.y, -1, 1)) - deg * Math.PI / 180) / TAN);          // where on the window the ground lies so many degrees beneath the horizon
function turn(dx, dy, own) {                                  // on the spot where one stands, or, from above, round what one looks at
  const x = spot_.x, z = spot_.z, k = 2 * TAN / innerHeight; view.turn = wrap(view.turn + (own ? dx * k : -dx * .004));
  if (relief) view.lean = clamp(view.lean + (own ? dy * k / (view.lean < 1 ? Math.max(.2, flattest(view.d) - tilt(view.d)) : .8) : -dy * .005), -1, 1.35);
  if (own) { const s = Math.sin(pitch()) * view.d; view.x = x - Math.sin(view.turn) * s; view.z = z - Math.cos(view.turn) * s; } look(); leave(); due = true;
}
const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
function under(px, py) {                                      // the spot of the level of y0 beneath a place of the window
  ray.setFromCamera(v2.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), camera); const o = ray.ray.origin, r = ray.ray.direction; if (r.y > -.08) return null; const t = (y0 - o.y) / r.y; return [o.x + r.x * t, o.z + r.z * t];
}
let speed = null, goal = null, trip = null, moved = 0;
const shift = (ax, ay, bx, by) => { if (low) { const o = Math.max(0, skyline(8) - Math.min(ay, by)); ay += o; by += o; } const a = under(ax, ay), b = under(bx, by); if (!a || !b) return; view.x += a[0] - b[0]; view.z += a[1] - b[1]; look(); due = true; leave(); };
const zoom = (f, cx, cy) => { if (low) { cx = lerp(cx, innerWidth / 2, low * .6); cy = Math.max(cy, skyline(8)); } const a = under(cx, cy); view.d = Math.min(view.d * f, widest()); look(); const b = under(cx, cy); if (a && b) { view.x += a[0] - b[0]; view.z += a[1] - b[1]; look(); } due = true; };
const REF = () => phone ? 1960 : far.d * .75;                         // the distance at which only the albums are named
const leave = () => { body.classList.add("moved"); };
let open_ = false, lit = 0; const open = () => { if (open_) return; open_ = due = true; body.classList.add("open"); };          // before the first click there is only the land: no beams, no covers, no small map
function glide(to, ms = 3800) {                               // a flight: up, across and down again
  speed = goal = null; const from = { ...view }, far = Math.hypot(to.x - from.x, to.z - from.z) / Math.max(from.d, to.d) / TAN; if (calm) { Object.assign(view, to); look(); due = true; return; }
  to = { turn: from.turn, lean: from.lean, ...to }; to.turn = from.turn + wrap(to.turn - from.turn); trip = { from, to, t: 0, ms: ms * (.7 + .3 * Math.min(1.6, far)), hump: Math.min(.55, far * .22) };
}
const toAlbum = (a) => { leave(); stop(); glide({ x: a.view.x, z: a.view.z, d: Math.min(REF() / (phone ? 1.9 : 1.5), (a.view.d ?? 1e4) * (phone ? 2 : 1)), turn: 0, lean: 0 }); };
const toTrack = (t) => {                                      // to where its name can be seen: from a little higher, or from another side, if hills stand before it
  leave(); stop(); const p = spot(t), on = t.mile !== undefined, to = { x: p[0] + (relief > .5 ? 5 : t.side === "r" ? 6 : t.side === "l" ? -6 : 0), z: p[1], d: clamp(view.d, near * 1.6, CLOSE), turn: on ? bend(t.mile) : 0, lean: view.lean < .2 ? LEAN : view.lean };
  if (!phone && relief) { const now = { ...view }, clear = (turn, lean) => { Object.assign(view, to, { turn, lean }); look(); return [1, 6, 14].every((n) => !veiled(t.foot.x, t.foot.y * RISE * relief + n, t.foot.z)); };
    search: for (const down of [0, .15, .3, .45, .6, .8]) for (const w of [0, .5, -.5, 1, -1]) if (clear(to.turn + w, Math.max(0, to.lean - down))) { to.turn += w; to.lean = Math.max(0, to.lean - down); break search; }
    Object.assign(view, now); look(); }
  glide(to);
};
let back = null; const all = $("#all");
const stop = () => { if (back) { back = null; all.setAttribute("aria-pressed", "false"); due = true; } };
const whole = () => ({ x: 848, z: phone ? 800 : lerp(800, 768, relief), d: phone ? Math.min(most(), 1980) : 1160, turn: 0, lean: 0 });
all.addEventListener("click", () => { open(); if (back) { const b = back; stop(); glide(b); } else { const b = { x: view.x, z: view.z, d: Math.min(view.d, CLOSE * 1.6), turn: view.turn, lean: view.lean }; stop(); drop(); leave(); back = b; all.setAttribute("aria-pressed", "true"); glide(whole()); } });
{
  const on = new Map(); let trail = [], pinch = null, turning = 0, fresh = false;
  for (const el of [cv, $("#names")]) el.addEventListener("pointerdown", (e) => { on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) { moved = 0; fresh = !open_; } speed = goal = trip = null; trail = []; pinch = null; const air = low > .3 && e.clientY < skyline(1); turning = e.button === 2 || e.ctrlKey || e.shiftKey || air ? (low > .5 ? 2 : 1) : 0; });
  addEventListener("pointermove", (e) => {
    const p = on.get(e.pointerId); if (!p) return; const x = e.clientX, y = e.clientY;
    if (on.size === 1) { moved += Math.hypot(x - p[0], y - p[1]); if (moved < 4) return; if (!body.classList.contains("drag")) { body.classList.add("drag"); try { cv.setPointerCapture(e.pointerId); } catch {} } if (turning) turn(x - p[0], y - p[1], turning === 2); else { shift(p[0], p[1], x, y); trail.push([e.timeStamp, x - p[0], y - p[1]]); } p[0] = x; p[1] = y; return; }
    p[0] = x; p[1] = y; const [a, b] = [...on.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (pinch) { shift(pinch.m[0], pinch.m[1], m[0], m[1]); zoom(pinch.d / d, m[0], m[1]); if (!phone) { view.turn = wrap(view.turn + wrap(w - pinch.w)); look(); } } pinch = { d, m, w }; moved = 99;
  });
  const up = (e) => { if (!on.delete(e.pointerId)) return; pinch = null; if (on.size) return; body.classList.remove("drag"); if (e.type === "pointerup") open(); if (!fresh && moved < 4 && e.type === "pointerup" && e.button === 0 && e.target === cv) { const t = struck(e.clientX, e.clientY, e.pointerType === "touch" ? 20 : 9); t ? choose(t) : drop(); }
    const t = trail.filter((q) => e.timeStamp - q[0] < 90); if (t.length > 1 && !calm) { const d = Math.max(16, e.timeStamp - t[0][0]); speed = [t.reduce((n, q) => n + q[1], 0) / d, t.reduce((n, q) => n + q[2], 0) / d]; const v = Math.hypot(...speed); if (v > 2) speed = speed.map((n) => n / v * 2); } };
  addEventListener("pointerup", up); addEventListener("pointercancel", up); for (const el of [cv, $("#names")]) el.addEventListener("contextmenu", (e) => e.preventDefault());
  const wheel = (e) => { e.preventDefault(); speed = trip = null; if (back) stop(); const d = clamp(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1), -160, 160); goal = { d: clamp((goal?.d ?? view.d) * Math.exp(d * (e.ctrlKey ? .012 : .0022)), near, widest()), x: e.clientX, y: e.clientY }; leave(); };
  cv.addEventListener("wheel", wheel, { passive: false }); $("#names").addEventListener("wheel", wheel, { passive: false }); cv.addEventListener("dblclick", (e) => { goal = { d: Math.max(near, view.d / 2.2), x: e.clientX, y: e.clientY }; leave(); });
  cv.addEventListener("pointermove", (e) => { if (!e.buttons && e.pointerType === "mouse") { const l = $("#land").classList; l.toggle("air", low > .3 && e.clientY < skyline(1)); l.toggle("beam", !!struck(e.clientX, e.clientY)); } });
  for (const n of ["gesturestart", "gesturechange"]) addEventListener(n, (e) => e.preventDefault());
  addEventListener("keydown", (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.("input")) return; const m = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key], c = [innerWidth / 2, innerHeight / 2]; if (m && e.shiftKey) { trip = null; stop(); turn(m[0], m[1], low > .5); } else if (m) { trip = null; stop(); shift(c[0], c[1], c[0] + m[0], c[1] + m[1]); } else if (e.key === "+" || e.key === "=" || e.key === "-") goal = { d: view.d * (e.key === "-" ? 1.6 : 1 / 1.6), x: c[0], y: c[1] }; else return; e.preventDefault(); });
}

let keep = { x: 0, y: 1e4, m: 1e4, v: 1e4, w: 1e4 };                            // the corner of the covers and that of the menu stay free of names
/* ── the names: of the albums from afar, of the tracks from nearer ── */
const NS = "http://www.w3.org/2000/svg", svg = $("#names"), pen = document.createElement("canvas").getContext("2d"), FACE = '"Old Standard TT", Newsreader, Georgia, serif', NAMES = [];
const curve = (p, n) => { const at = (i) => p[clamp(i, 0, p.length - 1)], out = []; for (let k = 0; k <= n; k++) { const s = k / n * (p.length - 1), i = Math.min(p.length - 2, Math.floor(s)), t = s - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); } return out; };
function set(t) {                                             // where a track is lettered: beside the path, or along it
  const P = mile(t.mile), D = heading(t.mile, 22), s = t.side; if (s === "a" || s === "b") { const f = D[0] < 0 ? -1 : 1, o = s === "a" ? -1 : 1; return [-2, -1, 0, 1, 2].map((k) => { const p = calmMile(t.mile + f * k * 20, 16); return [p[0], p[1] + o * (7 + Math.abs(D[1]) * 6)]; }); }
  const q = s === "r" ? 1 : -1, n = D[1] * q > 0 ? [D[1], -D[0]] : [-D[1], D[0]], e = [n[0] * q > 0 ? n[0] : -n[0], n[0] * q > 0 ? n[1] : -n[1]], v = [e[0] * .5 + q * .5, e[1] * .5], l = Math.hypot(...v), pts = [0, 1, 2, 3, 4].map((k) => [P[0] + v[0] / l * (4 + k * 22), P[1] + v[1] / l * (4 + k * 22) - 5 * Math.sin(Math.PI * k / 4)]); return s === "r" ? pts : pts.reverse();
}
function letter(t, region) {
  if (!region) { if (phone && t.title === "Waypoint Error") t.mile = 215; if (t.mile !== undefined) t.at = set(t); t.kind = "land"; t.hold = { r: 0, l: 1 }[t.side] ?? .5; }
  const c = curve(t.at, 48), h = c.map(([x, z]) => { let s = 0, n = 0; const r = region ? 14 : 4; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { s += raw(x + a * r / 2, z + b * r / 2); n++; } return s / n; });
  t.pts = c.map(([x, z], i) => { let s = 0, w = 0; for (let k = -9; k <= 9; k++) if (h[i + k] !== undefined) { s += h[i + k]; w++; } const q = new THREE.Vector3(x, 0, z); q.h = s / w; return q; });
  t.text = [...t.title]; t.region = region; const g = document.createElementNS(NS, "g"); g.setAttribute("class", `name ${t.kind}${region ? " region" : ""}`); g.setAttribute("role", "button"); g.setAttribute("tabindex", "0"); g.setAttribute("aria-label", region ? `${t.title}, album` : `${t.title}, ${ALBUMS[t.album].title}`); g.setAttribute("aria-pressed", "false");
  t.hit = g.appendChild(document.createElementNS(NS, "path")); t.glyphs = t.text.map((ch) => { const e = document.createElementNS(NS, "text"); e.textContent = ch; e.setAttribute("text-anchor", "middle"); e.setAttribute("dy", ".32em"); e.setAttribute("aria-hidden", "true"); g.appendChild(e); return e; });
  const act = () => (region ? pick(t) : choose(t)); g.addEventListener("click", () => { if (moved < 4) act(); }); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }); if (!region) t.g = g; t.svg = svg.appendChild(g); NAMES.push(t);
}
const v3 = new THREE.Vector3(), veiled = (x, y, z, part = 1) => {          // does the land stand between the eye and this point, l away?
  const o = camera.position, l = Math.hypot(x - o.x, y - o.y, z - o.z), end = Math.min(part, 1 - Math.max(10, l * .05) / l), n = Math.ceil(clamp(l / 5, 24, 90)); for (let i = 1; i <= n; i++) { const k = end * i / n, a = lerp(o.x, x, k), b = lerp(o.z, z, k); if (a > 0 && b > 0 && a < W && b < D && heightAt(a, b) > lerp(o.y, y, k)) return true; } return false;
};
const shine = () => { const u = beams.material.uniforms, o = camera.position; u.uUp.value = smoothstep(relief, .4, 1) * lit * (2 - lit); beams.visible = relief > .4 && lit > 0; TRACKS.forEach((t, i) => { const on = t.g?.classList.contains("on"), off = Math.hypot(t.foot.x - o.x, t.foot.z - o.z); u.uShow.value[i] = cur && !on && !t.g.classList.contains("on-album") ? .35 : on ? 1 : lerp(.95, .6, smoothstep(off, 150, 700)); }); };
/* the beams stand without a word; the name of the one that has been chosen appears beside it, level, dark where the sky is behind it */
function beside(t, taken) {
  const w = innerWidth, h = innerHeight, o = camera.position, on = t.g.classList.contains("on"), hide = () => { if (t.shown !== 0) { t.svg.style.display = "none"; t.shown = 0; } };
  const y0 = t.foot.y * RISE * relief, off = Math.hypot(t.foot.x - o.x, y0 - o.y, t.foot.z - o.z), show = open_ ? smoothstep(relief, .6, 1) : 0, tall = beamed(off), on_ = (k) => { v3.set(t.foot.x, y0 + tall * k, t.foot.z).project(camera); return Math.abs(v3.z) > 1 ? null : [(v3.x * .5 + .5) * w, (.5 - v3.y * .5) * h]; };
  const clear = [0, .1, .2, .3, .4, .5, .6, .7].find((k) => !veiled(t.foot.x, y0 + tall * k + .6, t.foot.z)), low_ = clear === undefined ? null : on_(clear), top = on_(.8); t.ray = show > .4 && low_ && [low_, top ?? on_(clear + .1) ?? low_];          // the part of it that can be seen, and touched
  if (show < .01 || !on) return hide();
  const size = clamp(15 + w / 420, 17, 22) * (back ? .9 : clamp(Math.sqrt(Math.max(view.d, 110) * 1.1 / off), .72, 1.15)); pen.font = `italic 400 ${size}px ${FACE}`; const adv = t.text.map((_, i) => pen.measureText(t.text.slice(0, i + 1).join("")).width), gap = size * .04, run = adv[adv.length - 1] + gap * (adv.length - 1);
  const f = U.uF.value, e = U.uR.value, g = U.uT.value, open = (x, y, deep) => { const a = x / w * 2 - 1, b = 1 - y / h * 2; return !veiled(o.x + (f.x + e.x * a + g.x * b) * deep, o.y + (f.y + e.y * a + g.y * b) * deep, o.z + (f.z + e.z * a + g.z * b) * deep); };
  let k = 0, a = null, x = 0; const fits = (q) => {              // on this height, to the right or the left: free of the corners, of nearer names and of hills in front
    a = on_(k = q); if (!a || a[0] < 0 || a[0] > w || a[1] < 64 || a[1] > h) return false; const deep = (t.foot.x - o.x) * f.x + (y0 + tall * k - o.y) * f.y + (t.foot.z - o.z) * f.z; if (!back && !open(a[0], a[1], deep)) return false;
    for (x of [a[0] + 10, a[0] - 10 - run]) { const b = [x - 6, a[1] - size * .7, x + run + 6, a[1] + size * .7]; if (b[0] < (body.classList.contains("moved") ? 8 : 100) || b[2] > w - 8 || (b[3] > keep.y && b[0] < keep.x) || (b[3] > keep.w && b[2] > keep.v) || taken.some((c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]) || !back && ![.1, .5, 1].every((n) => open(x + run * n, a[1] + size * .3, deep))) continue; taken.push(b); return true; } return false;
  }; if (![.5, .62, .74, .38, .26, .14, .02].some(fits)) return hide();
  let sky = true; { const X = t.foot.x - o.x, Y = y0 + tall * k - o.y, Z = t.foot.z - o.z; if (Y < -.12 * off) sky = false; else for (let i = 1; i < 60 && sky; i++) { const m = 1 + i * 26 / off, q = o.x + X * m, r = o.z + Z * m; if (q < 0 || r < 0 || q > W || r > D) break; if (heightAt(q, r) > o.y + Y * m) sky = false; } } t.svg.classList.toggle("sky", sky);
  if (t.shown === 0 || t.shown === undefined) t.svg.style.display = ""; t.shown = show; t.seen = true;
  t.glyphs.forEach((e, i) => { e.setAttribute("transform", `translate(${(x + ((i ? adv[i - 1] : 0) + adv[i]) / 2 + gap * i).toFixed(2)} ${a[1].toFixed(2)})`); e.setAttribute("font-size", size.toFixed(2)); if (t.cut?.[i]) e.style.opacity = ""; }); t.cut = null;
  t.svg.style.opacity = (show * (on || back ? 1 : lerp(1, sky ? .62 : .85, smoothstep(off, 220, 650)))).toFixed(2); t.svg.style.pointerEvents = show < .4 ? "none" : ""; t.hit.setAttribute("d", `M${x.toFixed(1)} ${a[1].toFixed(1)}H${(x + run).toFixed(1)}`); t.hit.setAttribute("stroke-width", "26");
}
const struck = (x, y, l = 9) => {                                     // the beam under the hand
  let t = null; if (relief > .5) for (const q of TRACKS) if (q.ray) { const [a, b] = q.ray, X = b[0] - a[0], Y = b[1] - a[1], k = clamp(((x - a[0]) * X + (y - a[1]) * Y) / (X * X + Y * Y || 1), 0, 1), d = Math.hypot(a[0] + X * k - x, a[1] + Y * k - y); if (d < l) { l = d; t = q; } } return t;
};
function placeNames() {
  const w = innerWidth, h = innerHeight, o = camera.position, taken = [];
  for (const t of NAMES) { const m = t.pts[24]; t.off = Math.hypot(m.x - o.x, m.z - o.z); }
  for (const t of relief > .5 ? [...NAMES].sort((a, b) => (b.g?.classList.contains("on") ? 1 : 0) - (a.g?.classList.contains("on") ? 1 : 0) || a.off - b.off) : NAMES) {
    if (!t.region) { if (relief > .5) { beside(t, taken); continue; } t.svg.classList.remove("sky"); }
    const s = REF() / lerp(view.d, Math.max(view.d * .5, t.off) * (t.region ? 1 : 1.5), low);
    const chosen = t.g?.classList.contains("on") && !t.region, a = t.region ? back ? 0 : 1 - smoothstep(s, 1.08, 1.26) : Math.max(smoothstep(s, 1.18, 1.4), chosen || back ? 1 : 0);
    let show = a * (1 - smoothstep(relief, .1, .5)), p = null, hold = t.hold ?? .5, behind = false; if (a > .01) { p = t.pts.map((q) => { q.y = (q.h * RISE + Math.min(t.region ? 3 : 1, view.d * .004) + low * 5) * relief; v3.copy(q).project(camera); if (Math.abs(v3.z) > 1) behind = true; return [(v3.x * .5 + .5) * w, (.5 - v3.y * .5) * h]; }); if (behind) show = 0; if (p[0][0] > p[48][0] + 30) { p.reverse(); hold = 1 - hold; } if (Math.max(...p.map((q) => q[0])) < 0 || Math.min(...p.map((q) => q[0])) > w || Math.max(...p.map((q) => q[1])) < 0 || Math.min(...p.map((q) => q[1])) > h) show = 0; }
    if (show < .01) { if (t.shown !== 0) { t.svg.style.display = "none"; t.shown = 0; } continue; } if (t.shown === 0 || t.shown === undefined) t.svg.style.display = ""; t.shown = show;
    let size = t.region ? clamp(w / 50, phone ? 18 : 22, 36) : (phone ? back && !trip ? 13.5 : 17 : clamp(16 + w / 360, 18, 23)) * Math.pow(Math.max(1, s / 2), .16) * lerp(1, clamp(Math.sqrt(view.d * 1.1 / t.off), .8, 1.25), low);
    pen.font = `italic 400 ${size}px ${FACE}`; const adv = t.text.map((_, i) => pen.measureText(t.text.slice(0, i + 1).join("")).width), nat = adv[adv.length - 1], wide = t.text.reduce((o, ch) => { o.push((o[o.length - 1] ?? 0) + (ch === " " ? 1.6 : 1)); return o; }, []), n = wide[wide.length - 1];
    if (low) {                                                 // low over the ground a name rises from the land, as wide as it must be to be read
      const X = p[48][0] - p[0][0], Y = p[48][1] - p[0][1], l = Math.hypot(X, Y), k = low * Math.max(clamp((nat * 1.3 - l) / (nat * .5), 0, 1), smoothstep(Math.abs(Y) / (Math.abs(X) + 1), .25, .8), smoothstep(l / nat, 2, 4)), m = p[Math.round(hold * 48)], f = clamp(Y / (Math.abs(X) + 1), -.12, .12);
      if (k) p = p.map((q, i) => { const e = (i / 48 - hold) * nat * 1.3; return [lerp(q[0], m[0] + e, k), lerp(q[1], m[1] + e * f - Math.sin(Math.PI * i / 48) * size * .35, k)]; });
    }
    const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const total = len[len.length - 1];
    const gap = t.region ? clamp((total * .92 - nat) / (n - 1), size * .06, size * .62) : size * clamp((total - nat) / (n - 1) / size, .04, .15), run = nat + gap * (n - 1), from = (total - run) * hold;
    const at = (q) => { let i = 1; while (i < len.length - 1 && len[i] < q) i++; const k = (q - len[i - 1]) / (len[i] - len[i - 1] || 1); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k + (t.side === "a" ? -.55 : t.side === "b" ? .55 : 0) * size]; };
    if (!t.region && [0, .25, .5, .75, 1].map((k) => at(from + run * k)).some(([x, y]) => (y > keep.y && x < keep.x) || (y > keep.w && x > keep.v) || (y < 46 && x > keep.m) || (back && y < 60) || ((phone ? y < 176 : x < 110) && !body.classList.contains("moved")))) { t.svg.style.display = "none"; t.shown = 0; continue; }
    const cut = [];                                            // each letter goes behind the hills that stand before it; what little is left of a name goes too
    if (relief > .3 && (low > .2 || !(back || chosen || t.region || t.g.classList.contains("on-album")))) {
      const f = U.uF.value, e = U.uR.value, g = U.uT.value, m = t.pts[Math.round(hold * 48)], deep = (m.x - o.x) * f.x + (m.y - o.y) * f.y + (m.z - o.z) * f.z; let lost = 0;
      t.glyphs.forEach((_, i) => { const [x, y] = at(from + ((i ? adv[i - 1] : 0) + adv[i]) / 2 + gap * (i ? wide[i - 1] : 0)), a = x / w * 2 - 1, b = 1 - y / h * 2; const q = [o.x + (f.x + e.x * a + g.x * b) * deep, o.y + (f.y + e.y * a + g.y * b) * deep, o.z + (f.z + e.z * a + g.z * b) * deep]; cut[i] = veiled(...q, .78); if (cut[i] || veiled(...q)) lost++; });
      if (lost > t.glyphs.length * .4 || low > .2 && [8, 24, 40].every((i) => veiled(t.pts[i].x, (t.pts[i].h * RISE + 1.5) * relief, t.pts[i].z))) { t.svg.style.display = "none"; t.shown = 0; continue; }
    }
    if (low > .2 && !back) { const q = [0, .5, 1].map((k) => at(from + run * k)), b = [q[0][0] - 8, Math.min(...q.map((v) => v[1])) - size * .8, q[2][0] + 8, Math.max(...q.map((v) => v[1])) + size * .8]; if (taken.some((c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])) { t.svg.style.display = "none"; t.shown = 0; continue; } taken.push(b); }
    if (!t.region && !back && !trip && s > 2.2 && show > .6 && !t.seen) { const [x, y] = at(from + run / 2); if (x > 0 && x < w && y > 40 && y < h - 40) t.seen = true; }          // found: from now on the small map knows its name
    t.glyphs.forEach((e, i) => { const b = i ? adv[i - 1] : 0, m = from + (b + adv[i]) / 2 + gap * (i ? wide[i - 1] : 0), q = size * .6, [x, y] = at(m), [x0, yy] = at(m - q), [x1, y1] = at(m + q); e.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(Math.atan2(y1 - yy, x1 - x0) * 180 / Math.PI).toFixed(2)})`); e.setAttribute("font-size", size.toFixed(2)); if (t.cut?.[i] !== cut[i]) e.style.opacity = cut[i] ? 0 : ""; }); t.cut = cut;
    t.svg.style.opacity = show.toFixed(2); t.svg.style.pointerEvents = show < .4 ? "none" : ""; let d = ""; for (let k = 0; k <= 10; k++) { const q = at(from + run * k / 10); d += (k ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); } t.hit.setAttribute("d", d); t.hit.setAttribute("stroke-width", t.region ? "46" : "34");
  }
}

/* ── the line at the foot: what is chosen, and its sound ── */
const line = $("#line"), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"), clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const out = (o, kind) => `<span><a href="${o.bandcamp}" target="_blank" rel="noopener noreferrer">Bandcamp</a></span>` + (o.spotify ? `<span><a href="https://open.spotify.com/${kind}/${o.spotify}" target="_blank" rel="noopener noreferrer">Spotify</a></span>` : "");
let cur = null, audio = null;
/* ── the radio: a drone from a recording by Daniel, under the whole land. Rounds of 76 s, each begun over the long fade at the end of the last;
      it begins at its quietest place, steps back while a track plays and comes again when that is over ── */
let ctx = null; const loudness = (a) => {                       // an iPhone sets no volume on the element itself
  if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return (v) => { a.volume = v; };
  ctx ??= new AudioContext(); const g = ctx.createGain(); ctx.createMediaElementSource(a).connect(g).connect(ctx.destination); return (v) => { g.gain.value = v; };
};
const radio = (() => {
  const b = $("#radio"), LONG = 76, SOFT = 58; let two = null, loud = null, now = 0, level = 0, to = 0, timer = 0, back_ = 0, on = false;
  const next = (e) => { if (to && e.target === two[now]) { now = 1 - now; two[now].currentTime = 0; two[now].play().catch(() => {}); } };
  const go = (v, ms) => { const from = level, t0 = performance.now(); to = v; clearInterval(timer);
    timer = setInterval(() => { const t = Math.min(1, (performance.now() - t0) / ms); level = from + (to - from) * t; loud.forEach((l) => l(level * level)); if (t === 1) { clearInterval(timer); if (!to) two.forEach((a) => a.pause()); } }, 40); };
  const start = (ms) => { ctx?.resume(); if (level < .001) two[now].currentTime = SOFT; if (two[now].paused) two[now].play().catch(() => {}); go(1, ms); };
  const quiet = () => audio && !audio.paused && !audio.ended;
  b.addEventListener("click", () => {
    on = !on; b.setAttribute("aria-pressed", String(on)); clearTimeout(back_);
    if (!two) { two = [0, 1].map(() => new Audio(RADIO)); loud = two.map(loudness); loud.forEach((l) => l(0)); two.forEach((a) => { a.addEventListener("timeupdate", (e) => { if (a.currentTime >= LONG) next(e); }); a.addEventListener("ended", next); });
      two[1].muted = true; two[1].play().then(() => { two[1].pause(); two[1].currentTime = 0; two[1].muted = false; }, () => { two[1].muted = false; }); }          // the second is started once now, so that a phone lets it play later
    if (!on) go(0, 6000); else if (!quiet()) start(9000);
  });
  return { back() { clearTimeout(back_); if (on) go(0, 3500); }, come() { clearTimeout(back_); if (on) back_ = setTimeout(() => { if (on && !quiet()) start(9000); }, 1600); }, get state() { return { on, level, to, now, at: two?.map((a) => [a.paused, a.currentTime, a.volume]) }; }, get two() { return two; } };
})();
const listen = (a) => { a.addEventListener("play", radio.back); a.addEventListener("pause", radio.come); return a; };
const albums = Object.entries(ALBUMS).map(([id, a]) => { const b = document.createElement("button"); b.type = "button"; b.innerHTML = `<img src="${COVERS + a.cover}" width="720" height="720" alt=""><span>${esc(a.title)}</span> <small>${a.year}</small>`; b.setAttribute("aria-pressed", "false"); b.addEventListener("click", () => pick(a)); a.g = b; a.id = id; $("#albums").appendChild(b); return a; });
function pick(a) { toAlbum(a); if (cur !== a && !(cur && audio && !audio.paused && cur.album === a.id)) choose(a); }
function choose(t, travel) {
  open();
  if (cur === t) { if (t.audio) audio.paused ? audio.play() : audio.pause(); return; }
  drop(); cur = t; body.classList.add("chosen"); line.hidden = false; t.g.setAttribute("aria-pressed", "true");
  if (albums.includes(t)) {
    const l = TRACKS.filter((x) => x.album === t.id); body.classList.add("album"); l.forEach((x) => x.g.classList.add("on-album"));
    line.innerHTML = `${t.note ? `<span>${esc(t.note)}</span>` : ""}<button type="button">Play</button>${out(t, "album")}`; line.querySelector("button").addEventListener("click", () => choose(l[0], true)); return;
  }
  t.g.classList.add("on"); if (travel) toTrack(t); const from = ALBUMS[t.album].title;
  line.innerHTML = `<b>${esc(t.title)}</b><span>${from}</span><span class="t">0:00 / ${t.dur}</span><button type="button">Pause</button>${out(t, "track")}<input id="seek" type="range" min="0" max="1000" value="0" aria-label="Position">`;
  const now = line.querySelector(".t"), b = line.querySelector("button"), bar = $("#seek"); audio ??= listen(new Audio()); audio.src = t.audio;
  audio.onplay = audio.onpause = () => { b.textContent = audio.paused ? "Play" : "Pause"; }; b.onclick = () => (audio.paused ? audio.play() : audio.pause());
  audio.ontimeupdate = () => { now.textContent = `${clock(audio.currentTime)} / ${isFinite(audio.duration) ? clock(audio.duration) : t.dur}`; if (isFinite(audio.duration)) { const p = audio.currentTime / audio.duration; bar.value = p * 1000; bar.style.setProperty("--p", p * 100 + "%"); } };
  bar.oninput = () => { if (audio.duration) audio.currentTime = bar.value / 1000 * audio.duration; };
  const l = TRACKS.filter((x) => x.album === t.album), i = l.indexOf(t); audio.onended = () => (l[i + 1] ? choose(l[i + 1], true) : drop());         // at the end of a track one travels on to the next
  if ("mediaSession" in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: "Aron Stadler", album: from, artwork: [{ src: COVERS + ALBUMS[t.album].cover, sizes: "720x720", type: "image/jpeg" }] }); const go = (n) => n ? () => choose(n, true) : null; navigator.mediaSession.setActionHandler("previoustrack", go(l[i - 1])); navigator.mediaSession.setActionHandler("nexttrack", go(l[i + 1])); }
  audio.play().catch(() => { b.textContent = "Play"; }); due = true;
}
function drop() { if (!cur) return; cur.g.setAttribute("aria-pressed", "false"); cur = null; audio?.pause(); TRACKS.forEach((x) => x.g.classList.remove("on", "on-album")); body.classList.remove("chosen", "album"); line.hidden = true; line.innerHTML = ""; due = true; }
const more = document.querySelectorAll("details"), shut = (t) => more.forEach((m) => { if (m.open && !(t && m.contains(t))) m.open = false; }); addEventListener("keydown", (e) => { if (e.key === "Escape") { drop(); shut(); } }); addEventListener("pointerdown", (e) => shut(e.target));
$("#home")?.addEventListener("click", () => { drop(); stop(); glide({ ...first }); body.classList.remove("moved"); });

/* ── the small map: the path, where one is, a ring for each track; its name comes only once one has been there ── */
const chart = $("#way"), pencil = chart.getContext("2d"), CROP = [320, 320, 1080, 915]; let sheet_ = null, at_ = null;          // grey beside the coloured land, coloured beside the grey one
Promise.all(["small-grey.jpg?v=2", "small.jpg?v=3"].map((n) => picture(BASE + n))).then((i) => { sheet_ = i; due = true; }, () => { chart.hidden = true; });
function small() {
  if (!sheet_) return; const q = Math.min(3, devicePixelRatio), w = Math.round(chart.clientWidth * q), h = Math.round(chart.clientHeight * q); if (!w) return; if (chart.width !== w || chart.height !== h) { chart.width = w; chart.height = h; }
  const c = pencil, k = w / CROP[2], X = (x) => (x - CROP[0]) * k, Y = (z) => (z - CROP[1]) * k, u = phone ? .72 * q : q; c.drawImage(sheet_[0], 0, 0, w, h); if (grey) { c.globalAlpha = U.uGrey.value; c.drawImage(sheet_[1], 0, 0, w, h); c.globalAlpha = 1; } c.fillStyle = "rgba(11,10,20,.34)"; c.fillRect(0, 0, w, h);
  c.lineJoin = c.lineCap = "round"; c.beginPath(); for (let i = 0; i < SPOTS.length; i += 3) c.lineTo(X(SPOTS[i][0]), Y(SPOTS[i][1])); c.strokeStyle = "rgba(11,10,20,.6)"; c.lineWidth = 3 * u; c.stroke(); c.strokeStyle = "rgba(252,247,230,.9)"; c.lineWidth = 1.1 * u; c.stroke();
  for (const t of TRACKS) { const [x, z] = spot(t), on = t.g?.classList.contains("on"); c.beginPath(); c.arc(X(x), Y(z), (on ? 4.2 : 3) * u, 0, 7); c.fillStyle = t.seen || on ? "#fcf7e6" : "#0f0d1c"; c.fill(); c.strokeStyle = "#fcf7e6"; c.lineWidth = 1.1 * u; c.stroke(); }
  const x = clamp(X(lerp(view.x, spot_.x, low)), 5 * u, w - 5 * u), y = clamp(Y(lerp(view.z, spot_.z, low)), 5 * u, h - 5 * u), r = 24 * u, up = -Math.PI / 2 - view.turn, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(143,203,245,.95)"); g.addColorStop(1, "rgba(143,203,245,0)");
  c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, up - .55, up + .55); c.closePath(); c.fillStyle = g; c.fill(); c.beginPath(); c.arc(x, y, 4.4 * u, 0, 7); c.fillStyle = "#8fcbf5"; c.fill(); c.strokeStyle = "#0b0a14"; c.lineWidth = 1.4 * u; c.stroke();
}
{ const under = (e) => { const b = chart.getBoundingClientRect(), k = CROP[2] / b.width, x = CROP[0] + (e.clientX - b.left) * k, z = CROP[1] + (e.clientY - b.top) * k; let t = null, l = 9 * k; for (const q of TRACKS) { const [a, c] = spot(q), d = Math.hypot(a - x, c - z); if (d < l) { l = d; t = q; } } return { x, z, t }; };
  chart.addEventListener("pointermove", (e) => { const { t } = under(e); if (at_ !== t) { at_ = t; chart.title = t?.seen ? t.title : ""; } });
  chart.addEventListener("click", (e) => { const { x, z, t } = under(e); if (t) return toTrack(t); stop(); leave(); glide({ x, z, d: Math.min(view.d, CLOSE), lean: view.lean < .2 ? LEAN : view.lean }); }); }

/* ── flat or in the round; in colour or not ── */
const shade = $("#shade"), BLEND = .82; let grey = phone ? 0 : 1, greyer = grey;                 // the shading alone, black and white, or under the colours of the heights: the first in the round, the second on the flat map
const tone = (n) => { greyer = n; shade.textContent = n ? "Colours" : "Hillshade"; due = true; };
const kinds = document.querySelectorAll("#kind button"), kind = (n) => { wanted = n; kinds.forEach((b) => b.setAttribute("aria-pressed", String(+b.value === n))); tone(n); }; kinds.forEach((b) => b.addEventListener("click", () => { trip = null; open(); if (wanted !== +b.value) kind(+b.value); }));
shade.addEventListener("click", () => tone(greyer ? 0 : 1));
const wash = (dt) => { grey = clamp(grey + Math.sign(greyer - grey) * (calm ? 1 : dt / 1100), 0, 1); const g = grey * grey * (3 - 2 * grey); U.uGrey.value = g; U.uSides.value = lerp(BLEND, 1, g); due = true; }; tone(greyer); wash(0);

/* ── drawing: the land when something has moved, the water all the time ── */
function fit() { const w = innerWidth, h = innerHeight; camera.aspect = w / h; renderer.setSize(w, h); renderer.getDrawingBufferSize(U.uRes.value); sheet.setSize(U.uRes.value.x, U.uRes.value.y); const a = $("#albums").getBoundingClientRect(), m = $("nav").getBoundingClientRect(); const o = $("#way").getBoundingClientRect(); keep = { x: a.right + 6, y: a.top - 6, m: m.left - 10, v: o.left - 8, w: o.top - 8 }; if (first) look(); due = true; }
/* where one may begin, all low over the ground: on the plain by the path, by the long lake in the north, before the dark hill, among the hills of the path, far off in the east */
const STARTS = [[721.72, 860.3, 55, -.3312, 1.101], [591.61, 290.09, 227.08, 2.4565, 1.3467], [927.16, 239.43, 208.91, 1.7725, 1.1217], [840.69, 405.22, 210.06, 2.2883, 1.3464], [1370.57, 215.19, 159.47, 2.4165, 1.2494]];
let last = 0, before = 0;
function run(now) {
  requestAnimationFrame(run); const dt = Math.min(50, now - (before || now)); before = now;
  if (trip) { trip.t = Math.min(1, trip.t + dt / trip.ms); const q = trip.t, e = q * q * q * (q * (q * 6 - 15) + 10), a = trip.from, b = trip.to; view.x = lerp(a.x, b.x, e); view.z = lerp(a.z, b.z, e); view.turn = lerp(a.turn, b.turn, e); view.lean = lerp(a.lean, b.lean, e); view.d = Math.exp(lerp(Math.log(a.d), Math.log(b.d), e) + trip.hump * Math.sin(Math.PI * e)); look(); due = true; if (q === 1) { view.turn = wrap(view.turn); trip = null; } }
  if (speed) { const f = Math.exp(-dt / 280), c = [innerWidth / 2, innerHeight / 2]; shift(c[0], c[1], c[0] + speed[0] * dt, c[1] + speed[1] * dt); speed = speed.map((n) => n * f); if (Math.hypot(...speed) < .012) speed = null; }
  if (goal) { const q = Math.log(clamp(goal.d, near, widest()) / view.d); if (Math.abs(q) < .003) goal = null; else zoom(Math.exp(q * (1 - Math.exp(-dt / 120))), goal.x, goal.y); if (!phone && !cur && !back && view.d > far.d * .97) body.classList.remove("moved"); }
  unpack(); if (grey !== greyer) wash(dt); if (open_ && lit < 1) { lit = calm ? 1 : Math.min(1, lit + dt / 1600); due = true; }
  if (way !== wanted) { way = clamp(way + Math.sign(wanted - way) * (calm ? 1 : dt / 1800), 0, 1); relief = way * way * (3 - 2 * way); if (!wanted) view.turn *= relief; look(); due = true; }
  if (due) { due = false; beat(); small(); shine(); if (cover(now) || waiting) due = true; renderer.setRenderTarget(sheet); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(ground, camera); renderer.setRenderTarget(null); placeNames(); last = 0; }
  if (now - last > (calm ? 1e9 : 32) || !last) { U.uTime.value = calm ? 20 : now / 1000; tide(); renderer.render(scene, camera); last = now; }
}
const face = document.fonts ? document.fonts.load('italic 400 24px "Old Standard TT"').catch(() => {}) : null;
Promise.all([picture(BASE + (phone ? "height-s.png" : "height.png")), face]).then(([img]) => {
  NX = img.width; NZ = img.height; const c = document.createElement("canvas"); c.width = NX; c.height = NZ; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0); const px = x.getImageData(0, 0, NX, NZ).data;
  H = new Float32Array(NX * NZ); const wet = new Uint8Array(NX * NZ); for (let i = 0; i < H.length; i++) { H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 65535 * (HIGH - LOW); wet[i] = px[i * 4 + 2]; }
  const h = new THREE.DataTexture(H, NX, NZ, THREE.RedFormat, THREE.FloatType); h.needsUpdate = true; const q = new THREE.DataTexture(wet, NX, NZ, THREE.RedFormat, THREE.UnsignedByteType); q.minFilter = q.magFilter = THREE.LinearFilter; q.unpackAlignment = 1; q.needsUpdate = true; U.uH.value = h; U.uWet.value = q; U.uN.value.set(NX, NZ);
  water(); lay(); kindle(); fit(); albums.forEach((a) => letter(a, true)); TRACKS.forEach((t) => letter(t, false));
  first = phone ? { x: 820, z: 760, d: Math.min(most(), 1960) } : { x: W / 2, z: 760, d: most() }; Object.assign(view, first); look(); far = { x: view.x, z: view.z, d: view.d };
  { const p = calmMile(16, 8); let n = Math.floor(Math.random() * STARTS.length); try { if (n === history.state?.start) n = (n + 1 + Math.floor(Math.random() * (STARTS.length - 1))) % STARTS.length; history.replaceState({ start: n }, ""); } catch {}          // never the same twice in a row
    if (location.search.includes("probe")) n = +(location.search.match(/start=(\d)/)?.[1] ?? 0);
    const [x, z, d, turn, lean] = STARTS[n]; first = phone ? { x: p[0], z: p[1], d: CLOSE, turn: 0, lean: 0 } : { x, z, d, turn, lean }; Object.assign(view, first); look(); }
  addEventListener("resize", fit); requestAnimationFrame(run); setTimeout(() => body.classList.add("ready"), 60);
  const word = decodeURIComponent(location.hash.slice(1)).toLowerCase(), slug = (s) => s.toLowerCase().replace(/[^a-zà-ÿ]+/g, "-"), wish = TRACKS.find((t) => slug(t.title) === word); if (wish) choose(wish, true);
}).catch((e) => { console.error(e); $("#fail").hidden = false; });
if (location.search.includes("probe")) window.probe = { radio, open, turn, get eye() { return camera.position.toArray(); }, get low() { return low; }, skyline, kind, stop, toTrack, get relief() { return relief; }, landed, view, look, glide, get trip() { return trip; }, tiles, get due() { return due; }, set due(v) { due = v; }, get shown() { return shown; }, get waiting() { return waiting; }, choose, TRACKS, ALBUMS, pick };

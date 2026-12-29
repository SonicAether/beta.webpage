/* Aron Stadler: a land joined from real laser scans (tools/land.py), and on it the names of the tracks, small, as on a map.
   Water gives a laser nothing back: it is dark, with a few glints drifting on it. Only they move by themselves; the land is
   drawn once and again when it is moved: drag to shift, scroll to come closer, right button (or two fingers) to turn. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ALBUMS, TRACKS } from "./land-data.js?v=202612291355";

const $ = (s) => document.querySelector(s);
const TERRAIN = new URL("./terrain/", import.meta.url).href;
const WORLD = 900, RELIEF = 68;                              // the highest ground; about 1.2 times as steep as in the scans
const small = Math.min(innerWidth, innerHeight) < 600;

/* ── the land, seen as on a relief map: from the south, without perspective ── */
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setClearColor(0x08070c);
$("#land").appendChild(renderer.domElement);
const ground = new THREE.Scene(), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .09, screenSpacePanning: false, zoomToCursor: true, minZoom: 1, maxZoom: 4, zoomSpeed: .7, rotateSpeed: .35, minPolarAngle: .35, maxPolarAngle: 1.05,
  mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }, touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } });

let H = null, NX = 0, unit = 1;                              // unit: screen pixels per unit of the land at zoom 1
function heightAt(x, z) {
  const u = THREE.MathUtils.clamp((x / WORLD + .5) * NX - .5, 0, NX - 1.001), v = THREE.MathUtils.clamp((z / WORLD + .5) * NX - .5, 0, NX - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b;
}
// the land is kept as a picture (alpha: where water is seen), and over it the glints are drawn anew each time
const sheet = new THREE.WebGLRenderTarget(1, 1, { samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const U = { uSheet: { value: sheet.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uWide: { value: 1 } };
const texture = (img, flip) => { const t = new THREE.Texture(img); t.colorSpace = THREE.NoColorSpace; t.flipY = flip; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return t; };
function build(heights, scan) {
  NX = heights.width; const cv = document.createElement("canvas"); cv.width = cv.height = NX;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(heights, 0, 0);
  const px = cx.getImageData(0, 0, NX, NX).data;             // R and G: height, 16 bit
  H = new Float32Array(NX * NX); for (let i = 0; i < H.length; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 65535 * RELIEF;
  const st = small ? 2 : 1, m = Math.floor((NX - 1) / st) + 1, pos = new Float32Array(m * m * 3), idx = new Uint32Array((m - 1) * (m - 1) * 6);
  for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++) { pos[k++] = ((i * st + .5) / NX - .5) * WORLD; pos[k++] = H[j * st * NX + i * st]; pos[k++] = ((j * st + .5) / NX - .5) * WORLD; }
  for (let j = 0, q = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; idx[q++] = a; idx[q++] = a + m; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + m; idx[q++] = a + m + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const land = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uScan: { value: texture(scan, false) } },
    vertexShader: `varying vec2 vUv; varying vec3 vP; void main() { vP = position; vUv = position.xz / ${WORLD}.0 + 0.5; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uScan; varying vec2 vUv; varying vec3 vP;
      void main() {
        float t = texture2D(uScan, vUv).r * 255.0, land = smoothstep(10.0, 32.0, t), s = clamp((t - 40.0) / 215.0, 0.0, 1.0);
        // the scan's own light, from the north-west; a weak second one opens its shadows
        vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.0) n = -n;
        float fill = max(0.0, dot(n, normalize(vec3(0.55, 0.42, 0.62))));
        vec3 col = mix(vec3(0.028, 0.026, 0.038), vec3(0.68, 0.665, 0.685), pow(s, 1.8)) + vec3(0.045, 0.043, 0.060) * fill * (1.0 - s);
        col = mix(vec3(0.016, 0.016, 0.030), col, land);
        vec2 e = min(vUv, 1.0 - vUv); float rim = smoothstep(0.004, 0.075, e.x) * smoothstep(0.004, 0.075, e.y);
        gl_FragColor = vec4(mix(vec3(0.0314, 0.0275, 0.0471), col, rim), (1.0 - land) * rim);
      }`,
  }));
  land.material.blending = THREE.NoBlending; land.frustumCulled = false; ground.add(land);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D uSheet; uniform vec2 uRes; void main() { gl_FragColor = vec4(texture2D(uSheet, gl_FragCoord.xy / uRes).rgb, 1.0); }` }));
  quad.frustumCulled = false; quad.renderOrder = -1; scene.add(quad);
  // the glints: each drifts a little way, brightens and goes out
  const w = [], rr = []; let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let j = 8; j < NX - 8; j++) for (let i = 8; i < NX - 8; i++) { if (px[(j * NX + i) * 4 + 2] < 128 || rnd() > .075) continue; w.push(((i + rnd()) / NX - .5) * WORLD, H[j * NX + i] + .12, ((j + rnd()) / NX - .5) * WORLD); rr.push(rnd()); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute(w, 3)); wg.setAttribute("aR", new THREE.Float32BufferAttribute(rr, 1));
  const glints = new THREE.Points(wg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aR; uniform float uTime, uPx, uWide; varying float vA;
      void main() {
        vec3 p = position; float ph = fract(aR * 7.31 + uTime * 0.02); p.xz += vec2(0.8, 0.35) * (ph - 0.5) * 4.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_PointSize = 1.35 * uPx * sqrt(max(1.0, projectionMatrix[0][0] * uWide));
        float swell = 0.5 + 0.5 * sin(p.x * 0.045 + p.z * 0.11 - uTime * 0.16 + 1.6 * sin(p.x * 0.017 - uTime * 0.05));   // they gather in slow, wide swells
        vA = (0.25 + 0.75 * swell) * (0.07 + 0.42 * pow(0.5 + 0.5 * sin(uTime * (0.3 + aR) + aR * 60.0), 4.0)) * smoothstep(0.0, 0.2, ph) * smoothstep(1.0, 0.8, ph);
      }`,
    fragmentShader: `uniform sampler2D uSheet; uniform vec2 uRes; varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(vec3(0.80, 0.80, 0.95) * vA * texture2D(uSheet, gl_FragCoord.xy / uRes).a, 1.0); }`,
  }));
  glints.frustumCulled = false; scene.add(glints);
}

/* ── the names ── */
const NS = "http://www.w3.org/2000/svg", svg = $("#names"), pen = document.createElement("canvas").getContext("2d");
const STYLE = { water: "italic 400", land: "400" };
const curve = (p, n) => {                                    // a smooth line through a few points
  const at = (i) => p[Math.max(0, Math.min(p.length - 1, i))], out = [];
  for (let k = 0; k <= n; k++) { const s = k / n * (p.length - 1), i = Math.min(p.length - 2, Math.floor(s)), t = s - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); }
  return out;
};
function letter(t) {
  const line = Array.isArray(t.line[0][0]) ? t.line[Math.floor(Math.random() * t.line.length)] : t.line;
  const c = curve(line, 48).map(([u, v]) => [(u - .5) * WORLD, (v - .5) * WORLD]);
  // names lie on the land, but do not stumble over every stone: their height is that of the wider ground
  const h = c.map(([x, z]) => { let s = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) s += heightAt(x + a * 7, z + b * 7); return s / 25; });
  t.pts = c.map(([x, z], i) => { let s = 0, w = 0; for (let k = -9; k <= 9; k++) if (h[i + k] !== undefined) { s += h[i + k]; w++; } return new THREE.Vector3(x, s / w + 1, z); });
  t.text = [...t.title];
  const g = document.createElementNS(NS, "g"); g.setAttribute("class", "name " + t.kind); g.setAttribute("aria-pressed", "false"); g.setAttribute("role", "button"); g.setAttribute("tabindex", "0"); g.setAttribute("aria-label", `${t.title}, ${ALBUMS[t.album].title}`);
  t.hit = g.appendChild(document.createElementNS(NS, "path"));
  t.glyphs = t.text.map((ch) => { const e = document.createElementNS(NS, "text"); e.textContent = ch; e.setAttribute("text-anchor", "middle"); e.setAttribute("aria-hidden", "true"); g.appendChild(e); return e; });
  g.addEventListener("click", () => choose(t)); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(t); } });
  t.g = svg.appendChild(g);
}
const v3 = new THREE.Vector3();
// what title and legend cover at the top and the foot of the window, in pixels: names fade out beneath them. On phones both step
// aside as soon as the map is moved, and come back when the finger rests for a while or taps the land
const clear = { top: 186, foot: 74 };
const covered = () => { const roam = document.body.classList.contains("roam"); return innerWidth <= 760 ? { top: roam ? 96 : 186, foot: roam ? (cur ? 90 : 26) : cur ? document.body.classList.contains("album") ? 300 : 110 : 150 } : { top: 0, foot: 74 }; };
function placeNames() {
  const w = innerWidth, h = innerHeight, phone = w <= 760, moved = phone || camera.zoom > 1.02;
  for (const t of TRACKS) {
    let p = t.pts.map((q) => { v3.copy(q).project(camera); return [(v3.x * .5 + .5) * w, (.5 - v3.y * .5) * h]; });
    if (p[0][0] > p[p.length - 1][0] + 40) p = p.reverse();    // turned round: still to be read from the left
    const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    // all of one size, small, and only a little larger from close by
    const size = (phone ? 15 : Math.min(18, 13 + w / 720)) * Math.pow(Math.max(1, camera.zoom), .3), total = len[len.length - 1];
    pen.font = `${STYLE[t.kind]} ${size}px Newsreader, Georgia, serif`;
    const adv = t.text.map((_, i) => pen.measureText(t.text.slice(0, i + 1).join("")).width), nat = adv[adv.length - 1], wide = t.text.reduce((o, ch) => { o.push((o[o.length - 1] ?? 0) + (ch === " " ? 1.6 : 1)); return o; }, []), n = wide[wide.length - 1];   // a word space grows with the spacing
    const gap = size * .045, run = nat + gap * (n - 1), from = (total - run) / 2;
    const at = (s) => { let i = 1; while (i < len.length - 1 && len[i] < s) i++; const k = (s - len[i - 1]) / (len[i] - len[i - 1] || 1); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; };
    t.glyphs.forEach((e, i) => {
      const a = i ? adv[i - 1] : 0, m = from + (a + adv[i]) / 2 + gap * (i ? wide[i - 1] : 0), half = size * .6, [x, y] = at(m), [x0, y0] = at(m - half), [x1, y1] = at(m + half);
      e.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI).toFixed(2)})`); e.setAttribute("font-size", size.toFixed(2));
      const free = moved ? Math.min(phone ? (y - clear.top) / 24 : (y - 100) / 24, (h - clear.foot - y) / 30) : 1; e.style.opacity = Math.max(0, Math.min(1, free)).toFixed(2);   // title and legend stay clear e.setAttribute("dy", ".32em");
    });
    let d = ""; for (let k = 0; k <= 10; k++) { const q = at(from + run * k / 10); d += (k ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }
    t.hit.setAttribute("d", d); t.hit.setAttribute("stroke-width", "34");
  }
}

/* ── the line at the foot ── */
const line = $("#line"), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"), clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const out = (o, kind) => `<span><a href="${o.bandcamp}" target="_blank" rel="noopener noreferrer">Bandcamp</a></span><span><a href="https://open.spotify.com/${kind}/${o.spotify}" target="_blank" rel="noopener noreferrer">Spotify</a></span>`;
const COVERS = new URL("./covers/", import.meta.url).href;
let cur = null, audio = null;                                // cur: a track or an album
const albums = Object.entries(ALBUMS).map(([id, a]) => {
  const b = document.createElement("button"); b.type = "button"; b.innerHTML = `${esc(a.title)}<small>${a.year}</small>`; b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => choose(a)); a.g = b; a.id = id; $("#albums").appendChild(b); return a;
});
function choose(t) {
  if (cur === t) { if (t.audio) audio.paused ? audio.play() : audio.pause(); else drop(); return; }
  drop(); cur = t; document.body.classList.add("chosen"); line.hidden = false; t.g.setAttribute("aria-pressed", "true");
  if (albums.includes(t)) {
    const l = TRACKS.filter((x) => x.album === t.id); l.forEach((x) => x.g.classList.add("on"));
    // the legend below already names it: here its cover
    document.body.classList.add("album");
    line.innerHTML = `<img src="${COVERS + t.cover}" width="720" height="720" alt="Cover of ${esc(t.title)}">${t.note ? `<span>${esc(t.note)}</span>` : ""}${out(t, "album")}`; return;
  }
  t.g.classList.add("on"); const links = out(t, "track"), from = ALBUMS[t.album].title;
  if (!t.audio) { line.innerHTML = `<b>${esc(t.title)}</b><span>${from}</span><span class="t">${t.dur}</span>${links}`; return; }
  line.innerHTML = `<b>${esc(t.title)}</b><span>${from}</span><span class="t">0:00</span><button type="button">Pause</button>${links}<input id="seek" type="range" min="0" max="1000" value="0" aria-label="Position">`;
  const now = line.querySelector(".t"), b = line.querySelector("button"), bar = $("#seek");
  audio ??= new Audio(); audio.src = t.audio;
  audio.onplay = audio.onpause = () => { b.textContent = audio.paused ? "Play" : "Pause"; }; b.onclick = () => (audio.paused ? audio.play() : audio.pause());
  audio.ontimeupdate = () => { now.textContent = `${clock(audio.currentTime)} / ${isFinite(audio.duration) ? clock(audio.duration) : t.dur}`; if (isFinite(audio.duration)) { const p = audio.currentTime / audio.duration; bar.value = p * 1000; bar.style.setProperty("--p", p * 100 + "%"); } };
  bar.oninput = () => { if (audio.duration) audio.currentTime = bar.value / 1000 * audio.duration; };
  audio.onended = () => { const l = TRACKS.filter((x) => x.album === t.album), nx = l[l.indexOf(t) + 1]; nx ? choose(nx) : drop(); };
  audio.play().catch(() => { b.textContent = "Play"; });
}
function drop() {
  if (!cur) return; cur.g.setAttribute("aria-pressed", "false"); cur = null; audio?.pause(); TRACKS.forEach((x) => x.g.classList.remove("on"));
  document.body.classList.remove("chosen", "album"); line.hidden = true; line.innerHTML = ""; draw();
}
addEventListener("keydown", (e) => { if (e.key === "Escape") { drop(); more.open = false; } });
const more = $("details"); addEventListener("pointerdown", (e) => { if (more.open && !more.contains(e.target)) more.open = false; });
{ let x = 0, y = 0; const c = renderer.domElement; c.addEventListener("pointerdown", (e) => { x = e.clientX; y = e.clientY; }); c.addEventListener("click", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) < 5 && !audio?.src) drop(); }); }

/* ── drawing: the land only when something has moved, the glints all the time ── */
let hw = 1, hh = 1, elev = .7;
function fit(first) {
  const w = innerWidth, h = innerHeight, a = w / h, SEEN = .93 * WORLD;    // the land fills the window; its rim stays outside
  elev = Math.asin(THREE.MathUtils.clamp(.97 / a, .56, .86));
  const deep = SEEN * Math.sin(elev); unit = Math.max(w / SEEN, h / deep);
  hw = w / unit / 2; U.uWide.value = hw; hh = h / unit / 2; Object.assign(camera, { left: -hw, right: hw, top: hh, bottom: -hh });
  if (first) { controls.target.set(a < .9 ? -WORLD * .06 : 0, 10, 0); camera.position.copy(controls.target).add(v3.set(0, Math.sin(elev), Math.cos(elev)).multiplyScalar(2000)); }
  // phones may step back a little and see more of the land at once
  controls.minZoom = w <= 760 ? .62 : 1; if (camera.zoom < controls.minZoom) camera.zoom = controls.minZoom;
  camera.updateProjectionMatrix(); renderer.setSize(w, h); renderer.getDrawingBufferSize(U.uRes.value); sheet.setSize(U.uRes.value.x, U.uRes.value.y); draw();
}
function hold() {                                            // the map can't be pushed off the table, but its rim comes out from under title and legend
  const phone = innerWidth <= 760, z = camera.zoom, px = 1 / (unit * z), near = phone ? 1 : Math.min(1, (z - 1) * 4), sin = Math.sin(elev), t = controls.target, R = WORLD * .475;
  const pad = phone ? { l: 46, r: 46, t: 150, f: 130 } : { l: 110 * near, r: 40 * near, t: 60 * near, f: 90 * near };
  const keep = (v, lo, hi) => (lo > hi ? THREE.MathUtils.clamp(v, hi, lo) : THREE.MathUtils.clamp(v, lo, hi));
  const x = keep(t.x, -R + hw / z - pad.l * px, R - hw / z + pad.r * px), y = keep(t.z, -R + (hh / z - pad.t * px) / sin, R - (hh / z - pad.f * px) / sin);
  camera.position.x += x - t.x; camera.position.z += y - t.z; t.x = x; t.z = y;
}
let due = 0, last = 0;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const show = (now) => { U.uTime.value = calm ? 20 : now / 1000; last = now; renderer.setRenderTarget(null); renderer.render(scene, camera); };
const draw = () => { due ||= requestAnimationFrame((now) => { due = 0; if (!H) return; const more = controls.update(), to = covered(); hold();
  let slide = false; for (const k of ["top", "foot"]) { const d = to[k] - clear[k]; if (Math.abs(d) < 1 || calm) clear[k] = to[k]; else { clear[k] += d * .14; slide = true; } }
  camera.updateMatrixWorld(); renderer.setRenderTarget(sheet); renderer.render(ground, camera); show(now); placeNames(); if (more || slide) draw(); }); };
if (!calm) { const drift = (now) => { requestAnimationFrame(drift); if (H && !due && now - last > 32) show(now); }; requestAnimationFrame(drift); }   // about 30 pictures a second; a hidden tab draws none
controls.addEventListener("change", draw); controls.addEventListener("start", draw); controls.addEventListener("end", draw);
{ // phones: while the map is moved it has the window to itself
  let rest = 0; const roam = (on) => { clearTimeout(rest); if (document.body.classList.toggle("roam", on) !== undefined) draw(); };
  const c = renderer.domElement, seen = new Map(); let from = null;
  c.addEventListener("pointerdown", (e) => { seen.set(e.pointerId, 1); from = { x: e.clientX, y: e.clientY }; clearTimeout(rest); });
  c.addEventListener("pointermove", (e) => { if (innerWidth <= 760 && from && seen.has(e.pointerId) && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) { from = null; roam(true); } });
  for (const n of ["pointerup", "pointercancel"]) c.addEventListener(n, (e) => { seen.delete(e.pointerId); if (from && document.body.classList.contains("roam")) roam(false); from = null; if (!seen.size && document.body.classList.contains("roam")) { clearTimeout(rest); rest = setTimeout(() => roam(false), 5000); } });
}
svg.addEventListener("wheel", (e) => { e.preventDefault(); renderer.domElement.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false });
renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());

const picture = (url) => { const i = new Image(); i.decoding = "async"; i.crossOrigin = "anonymous"; i.src = url; return i.decode().then(() => i); };
const face = document.fonts ? Promise.all(["italic 400", "400"].map((s) => document.fonts.load(`${s} 24px Newsreader`))).catch(() => {}) : null;
Promise.all([picture(TERRAIN + "land-h.png"), picture(TERRAIN + (small ? "land-s.webp" : "land.webp")), face]).then(([heights, scan]) => {
  build(heights, scan); TRACKS.forEach(letter); fit(true); addEventListener("resize", () => fit(false));
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add("ready")));
  const word = decodeURIComponent(location.hash.slice(1)).toLowerCase(), slug = (x) => x.toLowerCase().replace(/[^a-zà-ÿ]+/g, "-");   // aronstadler.html#maritime
  const wish = TRACKS.find((t) => slug(t.title) === word); if (wish) choose(wish);
}).catch((e) => { console.error(e); $("#fail").hidden = false; });

/* Aron Stadler: a land joined from real laser scans (tools/land.py), and on it the names of the tracks, small, as on a map.
   The water is that of the detail maps in the Field Recordings (assets/shrines.js): sparse, cool returns drifting on a slow
   current. Only they move by themselves; the land is drawn once and again when it is moved: drag to shift, scroll to come
   closer, right button (or two fingers) to turn. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ALBUMS, TRACKS } from "./land-data.js?v=202612292336";

const $ = (s) => document.querySelector(s);
const TERRAIN = new URL("./terrain/", import.meta.url).href;
const WORLD = 900, RELIEF = 68;                              // the highest ground; about 1.2 times as steep as in the scans
const SOUTH = 960;                                           // the open sea goes on beyond the land, down to here
const small = Math.min(innerWidth, innerHeight) < 600;

/* ── the land, seen as on a relief map: from the south, without perspective ── */
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setClearColor(new THREE.Color().setRGB(.0275, .0392, .0510, THREE.LinearSRGBColorSpace), 1);   // the sea, as the shaders write it
$("#land").appendChild(renderer.domElement);
const ground = new THREE.Scene(), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .09, screenSpacePanning: false, zoomToCursor: true, minZoom: 1, maxZoom: 4, zoomSpeed: .7, rotateSpeed: .35, minPolarAngle: .35, maxPolarAngle: 1.12,
  mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }, touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } });

let H = null, NX = 0, unit = 1;                              // unit: screen pixels per unit of the land at zoom 1
function heightAt(x, z) {
  const u = THREE.MathUtils.clamp((x / WORLD + .5) * NX - .5, 0, NX - 1.001), v = THREE.MathUtils.clamp((z / WORLD + .5) * NX - .5, 0, NX - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b;
}
// the land is kept as a picture (alpha: where water is seen), and over it the points of the water are drawn anew each time
const sheet = new THREE.WebGLRenderTarget(1, 1, { samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const U = { uSheet: { value: sheet.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uNear: { value: 1 } };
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
        vec3 col = mix(vec3(0.030), vec3(0.97), pow(s, 1.75)) + vec3(0.075) * fill * (1.0 - s);
        vec3 sea = vec3(0.0275, 0.0392, 0.0510); col = mix(sea, col, land);
        float rim = smoothstep(0.004, 0.075, min(vUv.x, 1.0 - vUv.x)) * smoothstep(0.004, 0.075, vUv.y);   // to the south there is only sea
        gl_FragColor = vec4(mix(sea, col, rim), (1.0 - land * smoothstep(0.0, 0.3, rim)) * smoothstep(0.01, 0.10, vUv.y));
      }`,
  }));
  land.material.blending = THREE.NoBlending; land.frustumCulled = false; ground.add(land);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D uSheet; uniform vec2 uRes; void main() { gl_FragColor = vec4(texture2D(uSheet, gl_FragCoord.xy / uRes).rgb, 1.0); }` }));
  quad.frustumCulled = false; quad.renderOrder = -1; scene.add(quad);
  // the water: a slow swell, no laser returns, so only a sparse shimmer. K: how much smaller things are drawn here than there
  const K = 2.7, w = [], ws = [], wr = []; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), SIDE = small ? 520 : 720;
  const wet = (x, z) => { const i = Math.floor((x / WORLD + .5) * NX), j = Math.floor((z / WORLD + .5) * NX); return i < 0 || j < 0 || i >= NX || j >= NX ? -1 : px[(j * NX + i) * 4 + 2] > 127 ? H[j * NX + i] : -1; };
  const each = small ? 2.8 : 2.25;                            // one point on a square of this side
  for (let z = -WORLD * .42; z < SOUTH; z += each) for (let x = -SIDE; x < SIDE; x += each) {
    const a = x + rnd() * each, b = z + rnd() * each, in_ = Math.abs(a) < WORLD / 2 && b < WORLD / 2, y = in_ ? wet(a, b) : 0;
    if (y < 0) continue;
    if (!in_ && rnd() > THREE.MathUtils.smoothstep(SIDE - Math.abs(a), 0, SIDE - WORLD / 2) * THREE.MathUtils.smoothstep(SOUTH - b, 0, 260) * (b < WORLD / 2 ? THREE.MathUtils.smoothstep(b, 60, 420) : 1)) continue;
    w.push(a, y, b); ws.push(rnd()); wr.push(rnd());
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute(w, 3)); wg.setAttribute("aShade", new THREE.Float32BufferAttribute(ws, 1)); wg.setAttribute("aRand", new THREE.Float32BufferAttribute(wr, 1));
  const sea = new THREE.Points(wg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aShade, aRand; uniform float uTime, uPx, uNear; varying float vShade, vA;
      void main() {
        vec3 p = position; vec2 q = p.xz / ${K.toFixed(1)};
        // each returns a short way along a slowly bending current, fading in at its start and out at its end
        float ph = fract(aRand * 7.31 + uTime * (0.028 + 0.03 * aShade)), ang = 2.4 + 0.7 * sin(q.x * 0.031 + q.y * 0.023) + 0.4 * sin(uTime * 0.05 + q.y * 0.05);
        q += vec2(cos(ang), sin(ang)) * (ph - 0.5) * 6.0;
        p.xz = q * ${K.toFixed(1)}; p.y += (sin(q.x * 0.11 + uTime * 0.6) * 0.18 + sin(q.y * 0.07 - uTime * 0.45 + q.x * 0.03) * 0.22) * ${K.toFixed(1)};
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_PointSize = ${small ? "2.1" : "1.9"} * uPx * uNear;
        vShade = aShade; vA = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.82, 1.0, ph)) * step(0.04, fract(aRand + uTime * 0.013 * aRand));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSheet; uniform vec2 uRes; uniform float uTime; varying float vShade, vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
        float glint = pow(0.5 + 0.5 * sin(uTime * 0.9 + vShade * 61.0), 6.0);
        vec3 col = vec3(0.50, 0.55, 0.66) * (0.10 + 0.16 * vShade) + vec3(0.663, 0.859, 0.910) * glint * 0.16;
        gl_FragColor = vec4(col, vA * texture2D(uSheet, gl_FragCoord.xy / uRes).a);
      }`,
  }));
  sea.frustumCulled = false; scene.add(sea);
}

/* ── the names ── */
const NS = "http://www.w3.org/2000/svg", svg = $("#names"), pen = document.createElement("canvas").getContext("2d");
const FACE = '"Old Standard TT", Newsreader, Georgia, serif';  // the lettering of the start page's map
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
const covered = () => { const roam = document.body.classList.contains("roam"); return innerWidth <= 760 ? { top: roam ? 96 : 176, foot: roam ? (cur ? 90 : 26) : cur ? 250 : 205 } : { top: 0, foot: 60 }; };
function placeNames() {
  const w = innerWidth, h = innerHeight, phone = w <= 760, moved = phone || camera.zoom > 1.02;
  for (const t of TRACKS) {
    let p = t.pts.map((q) => { v3.copy(q).project(camera); return [(v3.x * .5 + .5) * w, (.5 - v3.y * .5) * h]; });
    if (p[0][0] > p[p.length - 1][0] + 40) p = p.reverse();    // turned round: still to be read from the left
    const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    // all of one size, small, and only a little larger from close by
    const size = (phone ? 14.5 : Math.min(18, 15 + w / 720)) * Math.pow(Math.max(1, camera.zoom), .3), total = len[len.length - 1];
    pen.font = `italic 400 ${size}px ${FACE}`;
    const adv = t.text.map((_, i) => pen.measureText(t.text.slice(0, i + 1).join("")).width), nat = adv[adv.length - 1], wide = t.text.reduce((o, ch) => { o.push((o[o.length - 1] ?? 0) + (ch === " " ? 1.6 : 1)); return o; }, []), n = wide[wide.length - 1];   // a word space grows with the spacing
    const gap = size * (phone ? .05 : Math.max(.05, Math.min(.14, (w - 760) / 4800))), run = nat + gap * (n - 1), from = (total - run) / 2;
    const at = (s) => { let i = 1; while (i < len.length - 1 && len[i] < s) i++; const k = (s - len[i - 1]) / (len[i] - len[i - 1] || 1); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; };
    t.glyphs.forEach((e, i) => {
      const a = i ? adv[i - 1] : 0, m = from + (a + adv[i]) / 2 + gap * (i ? wide[i - 1] : 0), half = size * .6, [x, y] = at(m), [x0, y0] = at(m - half), [x1, y1] = at(m + half);
      e.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI).toFixed(2)})`); e.setAttribute("font-size", size.toFixed(2));
      const free = moved ? Math.min(phone ? (y - clear.top) / 24 : (x - 100) / 36, phone ? 1 : (y - 40) / 24, (h - clear.foot - y) / 30) : 1; e.style.opacity = Math.max(0, Math.min(1, free)).toFixed(2);   // title and legend stay clear e.setAttribute("dy", ".32em");
    });
    let d = ""; for (let k = 0; k <= 10; k++) { const q = at(from + run * k / 10); d += (k ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }
    t.hit.setAttribute("d", d); t.hit.setAttribute("stroke-width", "34");
  }
}

/* ── the line at the foot ── */
const line = $("#line"), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"), clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const out = (o, kind) => `<span><a href="${o.bandcamp}" target="_blank" rel="noopener noreferrer">Bandcamp</a></span>` + (o.spotify ? `<span><a href="https://open.spotify.com/${kind}/${o.spotify}" target="_blank" rel="noopener noreferrer">Spotify</a></span>` : "");
const COVERS = new URL("./covers/", import.meta.url).href;
let cur = null, audio = null;                                // cur: a track or an album
const albums = Object.entries(ALBUMS).map(([id, a]) => {
  const b = document.createElement("button"); b.type = "button"; b.innerHTML = `<img src="${COVERS + a.cover}" width="720" height="720" alt=""><span>${esc(a.title)}</span> <small>${a.year}</small>`; b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => choose(a)); a.g = b; a.id = id; $("#albums").appendChild(b); return a;
});
function choose(t) {
  if (cur === t) { if (t.audio) audio.paused ? audio.play() : audio.pause(); else drop(); return; }
  drop(); cur = t; document.body.classList.add("chosen"); line.hidden = false; t.g.setAttribute("aria-pressed", "true");
  if (albums.includes(t)) {
    const l = TRACKS.filter((x) => x.album === t.id); l.forEach((x) => x.g.classList.add("on"));
    document.body.classList.add("album");
    line.innerHTML = `${t.note ? `<span>${esc(t.note)}</span>` : ""}${l[0].audio ? `<button type="button">Play</button>` : ""}${out(t, "album")}`;
    line.querySelector("button")?.addEventListener("click", () => choose(l[0])); return;
  }
  t.g.classList.add("on"); const links = out(t, "track"), from = ALBUMS[t.album].title;
  if (!t.audio) { line.innerHTML = `<b>${esc(t.title)}</b><span>${from}</span><span class="t">${t.dur}</span>${links}`; return; }
  line.innerHTML = `<b>${esc(t.title)}</b><span>${from}</span><span class="t">0:00 / ${t.dur}</span><button type="button">Pause</button>${links}<input id="seek" type="range" min="0" max="1000" value="0" aria-label="Position">`;
  const now = line.querySelector(".t"), b = line.querySelector("button"), bar = $("#seek");
  audio ??= new Audio(); audio.src = t.audio;
  audio.onplay = audio.onpause = () => { b.textContent = audio.paused ? "Play" : "Pause"; }; b.onclick = () => (audio.paused ? audio.play() : audio.pause());
  audio.ontimeupdate = () => { now.textContent = `${clock(audio.currentTime)} / ${isFinite(audio.duration) ? clock(audio.duration) : t.dur}`; if (isFinite(audio.duration)) { const p = audio.currentTime / audio.duration; bar.value = p * 1000; bar.style.setProperty("--p", p * 100 + "%"); } };
  bar.oninput = () => { if (audio.duration) audio.currentTime = bar.value / 1000 * audio.duration; };
  audio.onended = () => { const l = TRACKS.filter((x) => x.album === t.album), nx = l[l.indexOf(t) + 1]; nx ? choose(nx) : drop(); };
  if ("mediaSession" in navigator) {                         // title and cover on a phone's lock screen
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: "Aron Stadler", album: from, artwork: [{ src: COVERS + ALBUMS[t.album].cover, sizes: "720x720", type: "image/jpeg" }] });
    const l = TRACKS.filter((x) => x.album === t.album && x.audio), i = l.indexOf(t), go = (n) => n ? () => choose(n) : null;
    navigator.mediaSession.setActionHandler("previoustrack", go(l[i - 1])); navigator.mediaSession.setActionHandler("nexttrack", go(l[i + 1]));
  }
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
const ELEV = .521, NORTH = -WORLD / 2;                       // seen from 30 degrees above the horizon: a skyline to the north, the open sea in front
let hw = 1, hh = 1, top = 0;
function fit(first) {
  const w = innerWidth, h = innerHeight, phone = w <= 760, sin = Math.sin(ELEV);
  unit = phone || w / h < .9 ? Math.max(w / (.97 * WORLD), h * .60 / (WORLD * sin)) : w / (.97 * WORLD);
  // where the north edge of the land comes to lie: below the title, but the southernmost name stays in sight
  top = phone ? 205 : Math.max(-.12 * h, Math.min(.115 * h, h - 80 - .87 * WORLD * sin * unit));
  hw = w / unit / 2; hh = h / unit / 2; Object.assign(camera, { left: -hw, right: hw, top: hh, bottom: -hh });
  if (first) { controls.target.set(phone ? -WORLD * .08 : 0, 0, NORTH + (h / 2 - top) / unit / sin); camera.position.copy(controls.target).add(v3.set(0, sin, Math.cos(ELEV)).multiplyScalar(2000)); }
  // phones may step back a little and see more of the land at once
  controls.minZoom = phone ? .62 : 1; if (camera.zoom < controls.minZoom) camera.zoom = controls.minZoom;
  camera.updateProjectionMatrix(); renderer.setSize(w, h); renderer.getDrawingBufferSize(U.uRes.value); sheet.setSize(U.uRes.value.x, U.uRes.value.y); draw();
}
function hold() {                                            // the map can't be pushed off the table, but its rim comes out from under title and legend
  const phone = innerWidth <= 760, z = camera.zoom, px = 1 / (unit * z), near = phone ? 1 : Math.min(1, (z - 1) * 4), sin = Math.sin(ELEV), t = controls.target, R = WORLD * .485;
  const l = phone ? 46 : 60 * near, first = NORTH + (innerHeight / 2 - top) / unit / sin;
  const keep = (v, lo, hi) => (lo > hi ? THREE.MathUtils.clamp(v, hi, lo) : THREE.MathUtils.clamp(v, lo, hi));
  const x = keep(t.x, -R + hw / z - l * px, R - hw / z + l * px), y = THREE.MathUtils.clamp(t.z, NORTH + (hh / z - Math.max(top, 170) * px) / sin, Math.max(first, WORLD * .62 - (hh / z - 60 * px) / sin));
  camera.position.x += x - t.x; camera.position.z += y - t.z; t.x = x; t.z = y;
}
let due = 0, last = 0;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const show = (now) => { U.uTime.value = calm ? 20 : now / 1000; U.uNear.value = Math.pow(Math.max(1, camera.zoom), .7); last = now; renderer.setRenderTarget(null); renderer.render(scene, camera); };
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
const face = document.fonts ? document.fonts.load('italic 400 24px "Old Standard TT"').catch(() => {}) : null;
Promise.all([picture(TERRAIN + "land-h.png"), picture(TERRAIN + (small ? "land-s.webp" : "land.webp")), face]).then(([heights, scan]) => {
  build(heights, scan); TRACKS.forEach(letter); fit(true); addEventListener("resize", () => fit(false));
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add("ready")));
  const word = decodeURIComponent(location.hash.slice(1)).toLowerCase(), slug = (x) => x.toLowerCase().replace(/[^a-zà-ÿ]+/g, "-");   // aronstadler.html#maritime
  const wish = TRACKS.find((t) => slug(t.title) === word); if (wish) choose(wish);
}).catch((e) => { console.error(e); $("#fail").hidden = false; });

/* The start page: a stretch of the High Coast (Höga Kusten, Sweden) around the island of Mjältön, to be shifted and brought closer.
   The land is drawn beforehand from the height model of Lantmäteriet (1 m, CC0; tools/start_map.py) as tiles in six steps,
   assets/start/<step>/<x>-<y>.webp: grey = light on the relief, alpha = land. Step 0 has one metre to the pixel, each further
   step twice as much. The shading is that of the Swedish map service (light from the north-west at 45 degrees, heights doubled),
   on its own grid (SWEREF 99 TM). The tones are put on here, so they can be changed without drawing the land again.
   The water is that of the Field Recordings map, and it comes closer with the land. */
(() => {
  const root = document.currentScript.dataset, BASE = root.tiles, V = root.v ? "?v=" + root.v : "";
  const $ = (s) => document.querySelector(s), body = document.body;
  const W = 32768, H = 24576, T = 1024, STEPS = 6, U = 1;           // the map in metres, which are the pixels of step 0
  // the light of the relief t becomes land * t ^ depth; flat ground has t = 0.708
  const TONES = {
    deep: { land: [0.88, 0.90, 0.91], depth: 2.3, sea: [0.012, 0.020, 0.027], shoal: 0.055, cool: [0.46, 0.53, 0.66], ice: [0.663, 0.859, 0.910] },
  };
  let tone = TONES[root.tone] || TONES.deep;
  // the first view, which is also the furthest away one can go: Mjältön whole; on a phone its southern half, with open sea below
  const START = { x: 27347, y: 13746, w: 10842, h: 5926 }, TALL = { x: 26215, y: 11720, w: 3620, h: 4750 };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const cv = $("#map"), gl = cv.getContext("webgl", { alpha: false, antialias: false });
  if (!gl) { body.classList.add("still"); return; }

  /* ── what is seen: the middle of the view on the map, and how many screen pixels one map pixel takes ── */
  const view = { x: 0, y: 0, s: 1 }; let w = 0, h = 0, r = 1, tall = false, touched = false;
  const least = () => Math.max(w / W, h / H, tall ? Math.min(w / TALL.w, (h - $("#word").offsetHeight - 80) / TALL.h) : Math.min(w / START.w, h / START.h)), most = () => 1.25;
  function hold() {
    view.s = Math.min(most(), Math.max(least(), view.s)); const a = w / 2 / view.s, b = h / 2 / view.s;
    view.x = Math.min(W - a, Math.max(a, view.x)); view.y = Math.min(H - b, Math.max(b, view.y));
  }
  function begin() {
    if (tall) { view.s = least(); view.x = TALL.x; view.y = TALL.y + h / 2 / view.s; } else { view.x = START.x; view.y = START.y; view.s = least(); } hold();
  }

  /* ── drawing ── */
  const prog = (vs, fs) => {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, "precision highp float;" + fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const q = gl.getActiveUniform(p, i).name; u[q] = gl.getUniformLocation(p, q); } return { p, u };
  };
  // the ground of the water, and what may be drawn on it (draft: five kinds; d = metres from the shore, px = metres to a screen pixel)
  const KINDS = {
    points: "",
    // as on engraved charts: lines that follow the shore, closer to each other the nearer they are to it, slowly running ashore
    lines: `float a = 6.0, f = d + 16.0 * swirl(at / 210.0) * smoothstep(0.0, 160.0, d), u = log(1.0 + f / 90.0) * a + uTime * 0.045, k = a / (90.0 + d) * px;
      float q = abs(fract(u) - 0.5) / k; c += uIce * (1.0 - smoothstep(0.35, 1.15, q)) * (1.0 - smoothstep(0.12, 0.30, k)) * (0.52 * exp(-d / 480.0) + 0.05) * (0.72 + 0.28 * swirl(at / 210.0 + uTime * 0.05));`,
    // ruled sea: level lines that rise and fall with the swell and break off here and there
    rules: `float l = log2(px * 9.0), g = floor(l), t = l - g; for (int i = 0; i < 2; i++) { float S = exp2(g + float(i)); vec2 p = at; p.y += S * 0.62 * swirl(vec2(at.x / (S * 9.0) + uTime * 0.05, at.y / (S * 7.0) - uTime * 0.03)) + S * 0.5 * exp(-d / 60.0);
      float u = p.y / S, n = floor(u), q = abs(fract(u) - 0.5) * S / px, b = noise(vec2(at.x / (S * 5.0) + n * 7.3 - uTime * (0.05 + 0.05 * hash(vec2(n, 3.0))), n * 1.7)), m = noise(at / 420.0 + vec2(uTime * 0.03, 0.0));
      c += uIce * (1.0 - smoothstep(0.3, 1.05, q)) * smoothstep(0.34, 0.62, b) * (0.07 + 0.42 * m * m) * (i == 0 ? 1.0 - t : t); }`,
    // the swell as relief, in the light of the land
    swell: `vec2 r = vec2(0.79 * at.x + 0.61 * at.y, 0.79 * at.y - 0.61 * at.x); r.x += 70.0 * swirl(at / 620.0); float n = 0.0, L = 210.0, m = 1.0, o = 1.0;
      for (int i = 0; i < 5; i++) { vec2 q = r / vec2(L, L * 2.7) + vec2(o * uTime * 0.55 / sqrt(L), float(i) * 7.7), h = vec2(0.13, 0.05); n += (noise(q + h) - noise(q - h)) * smoothstep(3.0, 8.0, L / px) * m; L *= 0.57; m *= 0.86; o = 0.4 - o * 0.9; }
      float g = 0.35 + 0.65 * noise(at / 900.0 + uTime * 0.012); c += uIce * (0.035 + 0.10 * max(0.0, n) + 0.50 * pow(max(0.0, n - 0.16), 1.6)) * g;`,
    // sound going out from the places over the water; where two waves meet they add up or cancel
    sound: `float f = 0.0; for (int i = 0; i < 5; i++) { float D = distance(at, uFrom[i]), u = D / 150.0 - uTime * 0.11 + float(i) * 0.37, q = abs(fract(u) - 0.5) * 150.0 / px;
        f += ((1.0 - smoothstep(0.3, 1.1, q)) * 0.75 + 0.10 * exp(-q * q / 30.0)) * exp(-D / 1500.0) * (0.55 + 0.45 * noise(at / 260.0 + float(i) * 9.0 + uTime * 0.04)); }
      c += uIce * (0.36 * min(f, 1.4) + 0.05 * f * f) * smoothstep(0.0, 30.0, d);`,
  };
  const SEAS = {}, sea = (kind) => SEAS[kind] = SEAS[kind] || prog(`attribute vec4 a; varying vec2 v; void main() { v = a.xy * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a.xy, 0.0, 1.0); }`, `
    varying vec2 v; uniform vec4 uView; uniform sampler2D uShore; uniform vec3 uSea, uIce; uniform float uShoal; uniform vec4 uRing; uniform vec2 uFrom[5]; uniform float uTime, uCss;
    float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
    float swirl(vec2 p) { return noise(p) + 0.5 * noise(p * 2.03 + 17.0) - 0.75; }
    void main() {
      vec2 at = uView.xy + v * uView.zw; float e = texture2D(uShore, at / vec2(${W}.0, ${H}.0)).r, d = e * e * 3200.0, near = exp(-d / 88.0), px = 1.0 / uCss;
      vec3 c = uSea + uShoal * near * near;
      ${KINDS[kind]}
      if (uRing.z > 0.001) {                                 // Aether Radio: rings on the water, going out from its island
        float d = distance(at, uRing.xy) * uCss, k = fract(d / 58.0 - uTime * 0.16);
        c += uRing.z * smoothstep(0.045, 0.0, abs(k - 0.5) * 1.0) * smoothstep(420.0, 30.0, d) * 0.16;
      }
      gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1.0);
    }`);
  const water = () => (KINDS[document.documentElement.dataset.water] === undefined ? "points" : document.documentElement.dataset.water);
  // the water of the Field Recordings map (assets/shrines.js): sparse, cool returns, each going a short way along a slowly
  // bending current and glinting in its own time. They lie on the map and come closer with it: a layer of points is as wide
  // as uP screen pixels, and when it has spread too far the next, finer one has filled in between.
  const DOT = prog(`
    attribute vec4 a; uniform vec2 uBox, uOff; uniform float uTime, uPx, uP, uBig, uShow; varying float vShade, vA;
    void main() {
      float ph = fract(a.w * 7.31 + uTime * (0.028 + 0.03 * a.z)), ang = 2.4 + 0.7 * sin(6.2832 * (4.0 * a.x + 3.0 * a.y)) + 0.4 * sin(uTime * 0.05 + 6.2832 * 6.0 * a.y);
      vec2 p = fract(a.xy - uOff) * uP - 30.0 + vec2(cos(ang), sin(ang)) * (ph - 0.5) * 26.0 * uBig;
      p.y -= (sin(a.x * 75.4 + uTime * 0.6) * 1.0 + sin(a.y * 50.3 - uTime * 0.45 + a.x * 18.8) * 1.2) * uBig;
      gl_Position = vec4(p.x / uBox.x * 2.0 - 1.0, 1.0 - p.y / uBox.y * 2.0, 0.0, 1.0); gl_PointSize = 1.75 * uBig * uPx;
      vShade = a.z; vA = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.82, 1.0, ph)) * step(0.04, fract(a.w + uTime * 0.013 * a.w)) * uShow;
    }`, `
    uniform float uTime; uniform vec3 uCool, uIce; varying float vShade, vA;
    void main() {
      vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
      float glint = pow(0.5 + 0.5 * sin(uTime * 0.9 + vShade * 61.0), 6.0);
      gl_FragColor = vec4((uCool * (0.10 + 0.16 * vShade) + uIce * glint * 0.20) * vA, 1.0);
    }`);
  const LAND = prog(`attribute vec4 a; uniform vec4 uAt, uCut; varying vec2 v; void main() { vec2 q = a.xy * 0.5 + 0.5; v = uCut.xy + q * uCut.zw; vec2 p = uAt.xy + q * uAt.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`, `
    varying vec2 v; uniform sampler2D uTile; uniform vec3 uLand; uniform float uA, uDepth;
    void main() {
      vec4 t = texture2D(uTile, v); gl_FragColor = vec4(uLand * pow(t.r, uDepth), t.a * uA);
    }`);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, -1, 1, 0, 0, 1, 1, 0, 0]), gl.STATIC_DRAW);
  const dots = gl.createBuffer(); let nDots = 0; gl.enableVertexAttribArray(0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
  const texture = (img, form) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, form, form, gl.UNSIGNED_BYTE, img);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
  };

  /* ── the tiles: fetched when they come into view; until then the coarser one stands in ── */
  const HAVE = window.START_TILES.map((l) => new Set(l.split(" "))), FINE = window.START_FINE, tiles = new Map(), KEEP = Math.min(innerWidth, innerHeight) < 600 ? 40 : 90;
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = no; i.src = src; });
  let waiting = 0, due = true;
  function tile(k, x, y) {
    const id = k + "/" + x + "-" + y; let t = tiles.get(id);
    if (t) { tiles.delete(id); tiles.set(id, t); return t; }
    if (waiting > 7) { due = true; return null; }
    t = { tex: null, born: 0 }; tiles.set(id, t); waiting++;
    load(`${BASE}${id}.webp${V}`).then((i) => { t.tex = texture(i, gl.RGBA); t.born = performance.now(); }, () => { t.dead = true; }).finally(() => { waiting--; due = true; });
    return t;
  }
  function tidy() { for (const [id, t] of tiles) { if (tiles.size <= KEEP) break; if (id[0] === "5" || (!t.tex && !t.dead)) continue; if (t.tex) gl.deleteTexture(t.tex); tiles.delete(id); } }
  const coarse = (k, x, y) => k === 0 && (x < FINE[0] || x >= FINE[1] || y < FINE[2] || y >= FINE[3]);        // no finest tile here: the next one is used
  let shore = null;

  const ring = { x: 0, y: 0, z: 0, to: 0 }; let time = 40, last = 0;
  function draw(now) {
    time += Math.min(now - last, 100) / 1000; last = now; const s = view.s, x0 = view.x - w / 2 / s, y0 = view.y - h / 2 / s;
    ring.z += (ring.to - ring.z) * 0.04;
    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    const kind = water(), SEA = sea(kind); gl.useProgram(SEA.p); gl.bindTexture(gl.TEXTURE_2D, shore); gl.uniform4f(SEA.u.uView, x0, y0, w / s, h / s); gl.uniform3fv(SEA.u.uSea, tone.sea); gl.uniform1f(SEA.u.uShoal, tone.shoal);
    gl.uniform4f(SEA.u.uRing, ring.x, ring.y, ring.z, 0); gl.uniform1f(SEA.u.uTime, time); gl.uniform1f(SEA.u.uCss, s); gl.uniform3fv(SEA.u.uIce, tone.ice); if (SEA.u["uFrom[0]"]) gl.uniform2fv(SEA.u["uFrom[0]"], places.flatMap((p) => p.site));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    if (kind === "points") {
      gl.useProgram(DOT.p); gl.bindBuffer(gl.ARRAY_BUFFER, dots); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform2f(DOT.u.uBox, w, h); gl.uniform1f(DOT.u.uTime, time); gl.uniform1f(DOT.u.uPx, r); gl.uniform3fv(DOT.u.uCool, tone.cool); gl.uniform3fv(DOT.u.uIce, tone.ice);
      const L = Math.max(w, h) + 60, o = Math.ceil(Math.log2(L / s / 1024)), t = Math.log2(1024 * 2 ** o * s / L);              // 0 ≤ t < 1: how far the finer layer has spread
      for (const [k, share, show] of [[o + 1, 1, 1 - t], [o, .25 * 4 ** t - .25 * (1 - t), 1]]) {
        const P = 1024 * 2 ** k, m = Math.floor(nDots * Math.min(1, share)); if (m < 1 || show < .01) continue; const f = (v) => ((v / P) % 1 + 1) % 1;
        gl.uniform1f(DOT.u.uP, P * s); gl.uniform1f(DOT.u.uBig, Math.sqrt(P * s / 2 / L)); gl.uniform1f(DOT.u.uShow, show); gl.uniform2f(DOT.u.uOff, f(x0 - 30 / s), f(y0 - 30 / s)); gl.drawArrays(gl.POINTS, 0, m);
      }
    }
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.useProgram(LAND.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(LAND.u.uLand, tone.land); gl.uniform1f(LAND.u.uDepth, tone.depth);
    const k = Math.min(STEPS - 1, Math.max(0, Math.floor(-Math.log2(s * r) + .35))), size = T * 2 ** k; let fading = false;
    const put = (t, k2, x, y, a) => {                         // tile t of step k2, as far as it covers place x, y of step k
      const d = 2 ** (k2 - k), c = 1 / d; gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform4f(LAND.u.uCut, (x / d) % 1, (y / d) % 1, c, c);
      gl.uniform4f(LAND.u.uAt, (x * size - x0) * s / w, (y * size - y0) * s / h, size * s / w, size * s / h); gl.uniform1f(LAND.u.uA, a); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const X = [Math.max(0, Math.floor(x0 / size)), Math.floor((x0 + w / s - .01) / size)], Y = [Math.max(0, Math.floor(y0 / size)), Math.floor((y0 + h / s - .01) / size)], want = [];
    for (let y = Y[0]; y <= Y[1]; y++) for (let x = X[0]; x <= X[1]; x++) if (coarse(k, x, y) ? HAVE[1].has((x >> 1) + "-" + (y >> 1)) : HAVE[k].has(x + "-" + y)) want.push([x, y, Math.hypot(x + .5 - view.x / size, y + .5 - view.y / size)]);
    want.sort((a, b) => a[2] - b[2]);
    for (const [x, y] of want) {
      const c = coarse(k, x, y), t = c ? (tile(1, x >> 1, y >> 1), null) : tile(k, x, y), a = t && t.tex ? Math.min(1, (now - t.born) / 260) : 0;
      if (a < 1) { for (let j = k + 1; j < STEPS; j++) { const o = tiles.get(j + "/" + (x >> (j - k)) + "-" + (y >> (j - k))); if (o && o.tex) { put(o, j, x, y, 1); break; } } if (a) fading = true; }
      if (a) put(t, k, x, y, a);
    }
    tidy(); due = fading || (due && waiting > 0); names(x0, y0, s);
  }

  /* ── the places: a small sign on the shore, the name beside it in the water. The lettering keeps its size, as on a map
        that is drawn anew for each scale; a name that follows the coast (data-line) takes its course from the map ── */
  const NS = "http://www.w3.org/2000/svg", places = [...document.querySelectorAll("[data-at]")].map((el, n) => {
    const p = (v) => v.split(",").map((q) => +q), line = el.dataset.line.split(" ").map(p), g = (t, o, to) => { const e = document.createElementNS(NS, t); for (const k in o) e.setAttribute(k, o[k]); return to.appendChild(e); };
    const svg = g("svg", { width: 1, height: 1, "aria-hidden": "true" }, el.firstElementChild), path = g("path", { id: "line" + n, fill: "none" }, svg), text = g("text", { "text-anchor": "middle" }, svg); g("textPath", { href: "#line" + n, startOffset: "50%" }, text).textContent = el.querySelector("span").textContent;
    return { el, at: p(el.dataset.at), site: p(el.dataset.site), sign: el.querySelector("i"), line, path };
  });
  let away = false, drawn = 0;
  function names(x0, y0, s) {
    let out = 0; const again = s !== drawn; drawn = s;
    for (const p of places) {
      const f = ([x, y]) => [((x - p.at[0]) * s).toFixed(1), ((y - p.at[1]) * s).toFixed(1)], c = (p.site[0] - x0) * s, d = (p.site[1] - y0) * s;
      p.el.style.transform = `translate(${((p.at[0] - x0) * s).toFixed(1)}px, ${((p.at[1] - y0) * s).toFixed(1)}px)`;
      if (again) {
        const [a, b] = f(p.site); p.sign.style.transform = `translate(${a}px, ${b}px)`;
        const l = p.el.dataset.below === undefined ? p.line : p.line.map((e, i) => { const a = p.line[Math.max(0, i - 1)], b = p.line[Math.min(p.line.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) * s / 12; return [e[0] - (b[1] - a[1]) / n, e[1] + (b[0] - a[0]) / n]; }), q = (i) => l[Math.max(0, Math.min(l.length - 1, i))];
        p.path.setAttribute("d", "M" + f(l[0]) + l.slice(1).map((e, i) => { const a = q(i - 1), b = q(i), c = q(i + 2); return "C" + f([b[0] + (e[0] - a[0]) / 6, b[1] + (e[1] - a[1]) / 6]) + " " + f([e[0] - (c[0] - b[0]) / 6, e[1] - (c[1] - b[1]) / 6]) + " " + f(e); }).join(""));
      }
      if (p.el.dataset.page !== undefined && (c < 0 || d < 0 || c > w || d > h)) out++; if (p.el.id === "radio") { ring.x = p.site[0]; ring.y = p.site[1]; }
    }
    if (!!out !== away) { away = !!out; body.classList.toggle("away", away); }
  }
  let first = 1;

  function size() {
    const a = innerWidth, b = innerHeight; if (a === w && b === h) return; w = a; h = b; r = Math.min(devicePixelRatio || 1, 2); tall = w < h * .8; body.classList.toggle("tall", tall);
    cv.width = Math.round(w * r); cv.height = Math.round(h * r);
    const n = nDots = Math.min(9e5, Math.round((Math.max(w, h) + 60) ** 2 * 4 / 30)), f = new Float32Array(n * 4); let seed = 7; for (let i = 0; i < n * 4; i++) f[i] = (seed = (seed * 16807) % 2147483647) / 2147483647;
    gl.bindBuffer(gl.ARRAY_BUFFER, dots); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
    if (!touched) { begin(); first = view.s; } else hold(); due = true;
  }

  /* ── moving about ── */
  let speed = null, goal = null;
  const shift = (dx, dy) => { view.x -= dx / view.s; view.y -= dy / view.s; hold(); touched = due = true; };
  const zoom = (f, cx, cy) => { const s = view.s, x = view.x + (cx - w / 2) / s, y = view.y + (cy - h / 2) / s; view.s = s * f; hold(); view.x = x - (cx - w / 2) / view.s; view.y = y - (cy - h / 2) / view.s; hold(); touched = due = true; };
  const glide = (f, cx = w / 2, cy = h / 2) => { goal = { s: Math.min(most(), Math.max(least(), (goal ? goal.s : view.s) * f)), cx, cy }; if (calm) { zoom(goal.s / view.s, cx, cy); goal = null; } };
  const on = new Map(); let moved = 0, trail = [], pinch = null;
  const stage = $("#stage");
  stage.addEventListener("pointerdown", (e) => { if (e.button) return; on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) moved = 0; speed = goal = null; trail = []; pinch = null; });
  addEventListener("pointermove", (e) => {
    const p = on.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (on.size === 1) { moved += Math.hypot(dx, dy); if (moved < 4) return; body.classList.add("drag"); p[0] = e.clientX; p[1] = e.clientY; shift(dx, dy); trail.push([e.timeStamp, dx, dy]); return; }
    p[0] = e.clientX; p[1] = e.clientY; const [a, b] = [...on.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pinch) { shift(m[0] - pinch.m[0], m[1] - pinch.m[1]); zoom(d / pinch.d, m[0], m[1]); } pinch = { d, m }; moved = 99;
  });
  const up = (e) => {
    if (!on.delete(e.pointerId)) return; pinch = null; if (on.size) return; body.classList.remove("drag");
    const t = trail.filter((q) => e.timeStamp - q[0] < 90); if (t.length > 1 && !calm) { const d = Math.max(16, e.timeStamp - t[0][0]); speed = [t.reduce((n, q) => n + q[1], 0) / d, t.reduce((n, q) => n + q[2], 0) / d]; }
  };
  addEventListener("pointerup", up); addEventListener("pointercancel", up);
  stage.addEventListener("click", (e) => { if (moved >= 4) { e.preventDefault(); e.stopPropagation(); } }, true);      // a drag that began on a name is no click on it
  stage.addEventListener("dragstart", (e) => e.preventDefault());
  stage.addEventListener("dblclick", (e) => { if (!e.target.closest("a, button")) glide(2.2, e.clientX, e.clientY); });
  stage.addEventListener("wheel", (e) => { e.preventDefault(); speed = goal = null; const d = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1); zoom(Math.exp(-Math.max(-160, Math.min(160, d)) * (e.ctrlKey ? .012 : .0022)), e.clientX, e.clientY); }, { passive: false });
  for (const n of ["gesturestart", "gesturechange"]) addEventListener(n, (e) => e.preventDefault());                    // Safari's own page zoom
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const m = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
    if (m) shift(...m); else if (e.key === "+" || e.key === "=") glide(1.6); else if (e.key === "-") glide(1 / 1.6); else return; e.preventDefault();
  });
  $("#closer").addEventListener("click", () => glide(2)); $("#further").addEventListener("click", () => glide(.5));
  document.addEventListener("focusin", (e) => { const p = places.find((q) => q.el.contains(e.target)); if (!p || !e.target.matches(":focus-visible")) return; const [x, y] = p.site; if (Math.abs(x - view.x) * view.s > w / 2 - 60 || Math.abs(y - view.y) * view.s > h / 2 - 60) { view.x = x; view.y = y; hold(); due = true; } });
  $("#home").addEventListener("click", (e) => { e.preventDefault(); touched = false; speed = goal = null; begin(); due = true; });

  function run(now) {
    requestAnimationFrame(run); size(); const dt = Math.min(50, now - (run.t || now)); run.t = now;
    if (speed) { const f = Math.exp(-dt / 260); shift(speed[0] * dt, speed[1] * dt); speed[0] *= f; speed[1] *= f; if (Math.hypot(...speed) < .01) speed = null; }
    if (goal) { const q = Math.log(goal.s / view.s); if (Math.abs(q) < .004) goal = null; else { const s = view.s; zoom(Math.exp(q * (1 - Math.exp(-dt / 130))), goal.cx, goal.cy); if (view.s === s) goal = null; } }
    if (due || (!calm && now - last > 32)) draw(now);
  }
  addEventListener("water", () => { due = true; });
  addEventListener("radio", (e) => { ring.to = e.detail ? 1 : 0; });
  load(BASE + "shore.png" + V).then((i) => { shore = texture(i, gl.LUMINANCE); size(); for (const id of HAVE[5]) { const [x, y] = id.split("-").map(Number); tile(5, x, y); } requestAnimationFrame(run); body.classList.add("ready"); }, () => body.classList.add("still"));
})();

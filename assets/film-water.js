/* The water of Sound For Film, moving as on the Aron Stadler page (assets/land.js): sparse returns that drift a short way
   along a slowly bending current, some of them glinting. The island stays a picture; film-sea-mask.png says where water is.
   Without WebGL, or before this has loaded, the picture alone is shown. */
(() => {
  const bg = document.querySelector(".bg"), img = bg.querySelector("img"), W = 2560, H = 1440;     // size of the picture
  const cv = document.createElement("canvas"), gl = cv.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  const mask = new Image(); mask.src = "assets/scans/film-sea-mask.png"; mask.onload = start;

  const VERT = `
    attribute vec4 a;                                         // place on the picture, shade, chance
    uniform vec4 uFit; uniform vec2 uBox; uniform float uTime, uPx; varying float vShade, vA, vLift; varying vec2 vAt;
    void main() {
      float s = uFit.x; vec2 q = a.xy * s / 3.8;              // the current is measured on the screen, not on the picture
      float ph = fract(a.w * 7.31 + uTime * (0.028 + 0.03 * a.z)), ang = 2.4 + 0.7 * sin(q.x * 0.031 + q.y * 0.023) + 0.4 * sin(uTime * 0.05 + q.y * 0.05);
      q += vec2(cos(ang), sin(ang)) * (ph - 0.5) * 6.0;
      vLift = sin(q.x * 0.11 + q.y * 0.05 + uTime * 0.6) * 0.5 + sin(q.y * 0.07 - uTime * 0.45 + q.x * 0.03) * 0.5;      // the swell
      q.y += vLift * 0.3;
      vec2 at = q * 3.8 / s; vAt = at / vec2(${W}.0, ${H}.0);
      vec2 p = (at * s + uFit.yz) / uBox;
      gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); gl_PointSize = 1.7 * uPx;
      vShade = a.z; vA = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.82, 1.0, ph)) * step(0.04, fract(a.w + uTime * 0.013 * a.w));
    }`;
  const FRAG = `
    precision highp float; uniform sampler2D uMask; uniform float uTime; varying float vShade, vA, vLift; varying vec2 vAt;
    void main() {
      vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
      float wet = texture2D(uMask, vAt).r; if (wet < 0.5) discard;
      float glint = pow(0.5 + 0.5 * sin(uTime * 0.9 + vShade * 61.0), 6.0);
      vec3 dark = vec3(0.22, 0.34, 0.33), light = vec3(0.95, 0.985, 0.97);
      float crest = smoothstep(-0.25, 0.9, vLift), d = (0.02 + 0.09 * vShade) * (1.0 - 0.6 * crest), l = glint * (0.10 + 0.55 * crest), al = min(1.0, d + l) * vA;
      gl_FragColor = vec4((dark * d + light * l) / max(d + l, 0.001) * al, al);
    }`;

  function start() {
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p); const U = (n) => gl.getUniformLocation(p, n), fit = U("uFit"), box = U("uBox"), time = U("uTime"), px = U("uPx");
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, mask);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); const at = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
    // which points are worth drawing: the ones near water
    const c = document.createElement("canvas"); c.width = 320; c.height = 180; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(mask, 0, 0, 320, 180); const wet = x.getImageData(0, 0, 320, 180).data;

    let n = 0, w = 0, h = 0;
    function size() {
      const cw = bg.clientWidth, ch = bg.clientHeight; if (cw === w && ch === h) return; w = cw; h = ch;
      const r = Math.min(devicePixelRatio || 1, 2), s = Math.max(w / W, h / H), ox = w - W * s, oy = (h - H * s) / 2;   // as object-fit: cover, object-position: 100% 50%
      cv.width = w * r; cv.height = h * r; gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform4f(fit, s, ox, oy, 0); gl.uniform2f(box, w, h); gl.uniform1f(px, r);
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), each = 3.4, pts = [];
      for (let b = -12; b < h + 12; b += each) for (let a = -12; a < w + 12; a += each) {
        const u = (a + rnd() * each - ox) / s, v = (b + rnd() * each - oy) / s, k = rnd(), l = rnd();
        const i = Math.min(319, Math.max(0, u / W * 320 | 0)), j = Math.min(179, Math.max(0, v / H * 180 | 0));
        if (wet[(j * 320 + i) * 4] > 20) pts.push(u, v, k, l);
      }
      n = pts.length / 4; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    }
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let last = -1e9, rest = false, t = 40, shown = false;
    function show(now) {
      size(); t += Math.min(now - last, 100) / 1000; last = now;
      gl.uniform1f(time, t); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, n);
      if (!shown) { shown = true; img.after(cv); }
    }
    const run = (now) => { if (rest) return; requestAnimationFrame(run); if (now - last > 32) show(now); };                  // about 30 pictures a second; a hidden tab draws none
    if (calm) { show(0); addEventListener("resize", () => show(0)); return; }
    addEventListener("film", () => { rest = true; }); addEventListener("resize", () => { if (rest) requestAnimationFrame(show); });
    requestAnimationFrame(run);
  }
})();

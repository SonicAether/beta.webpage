import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SHRINES } from "./shrines-data.js?v=202612291531";
import { ALBUM } from "./album-data.js?v=202612281924";

/* ───────────── constants ───────────── */
const TERRAIN = new URL("./terrain/", import.meta.url).href;   // terrain images (overview, fine chunks, shrines)
// Overview: north-west Europe, Ireland to Sweden, in Web Mercator (zoom-7 tile coordinates of the image corners).
const EU = { world: 930, relief: 32, n: 128, x0: 59.91111111111111, x1: 71.28888888888889, y0: 32.011827186209985, y1: 43.520931152007336, hmax: 2500, gamma: 0.72 };
// The world around it, coarser and in the same projection (zoom-5 tile coordinates; tools/globe.py), so that the map
// has no edge. Both are bent onto a globe that rolls along beneath the point the camera looks at; `radius`
// is a little smaller than the real one would be at this scale, so that the horizon is seen to curve.
const GLOBE = { x0: 8, x1: 25, y0: 1, y1: 18, get radius() { return upright() ? 3600 : 2600; } };
// Detail: the ground around one recording, built from one LIDAR scan.
const DETAIL = { world: 240, relief: 16 };
let WORLD = EU.world, DEPTH = EU.world;   // extent of the terrain currently shown
const BG = new THREE.Color(0x070a0d);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// phones: upright (the panel is a sheet at the foot) or on their side (the panel docks right)
const flatQ = matchMedia("(max-height: 500px) and (orientation: landscape)"), narrowQ = matchMedia("(max-width: 720px)");
const flat = () => flatQ.matches, upright = () => narrowQ.matches && !flatQ.matches, phone = () => narrowQ.matches || flatQ.matches;
const isSmall = phone();              // decides once, at the start, how much is loaded and drawn
const touch = matchMedia("(pointer: coarse)").matches;

const $ = (s) => document.querySelector(s);
const stage = $("#stage");
const hud = { x: $("#hud-x"), y: $("#hud-y"), z: $("#hud-z"), pts: $("#hud-pts"), az: $("#hud-az") };

/* ───────────── renderer / scene ───────────── */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(BG);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 9000);
// start view: all the shrines, the land filling the picture up to a narrow strip of horizon
const START = {
  get angle() { return upright() ? 66 : flat() ? 64 : 58; },
  get dist() { return upright() ? Math.min(1900, 810 / Math.min(1, innerWidth / innerHeight)) : flat() ? 900 : innerWidth > 1000 ? 840 : 1040; },
  get target() { return upright() ? new THREE.Vector3(-26, 0, 84) : flat() ? new THREE.Vector3(-110, 0, 134) : new THREE.Vector3(innerWidth > 1000 ? -190 : -210, 0, 134); },
  // the map turns slowly (north wanders to the left, the west down and out of the picture), so it begins turned the other way:
  // S-01 then stays in view for more than a minute. Upright phones start with north at the top, there it only moves inwards.
  get turn() { return upright() ? 0 : flat() ? 30 : 25; },
};
const maxDist = () => (upright() ? 1950 : 1350);   // as far as the coarse world reaches to the horizon
const startPos = () => {
  const a = START.angle * Math.PI / 180, t = START.turn * Math.PI / 180, r = Math.cos(a) * START.dist;
  return START.target.clone().add(new THREE.Vector3(Math.sin(t) * r, Math.sin(a) * START.dist, Math.cos(t) * r));
};
camera.position.copy(startPos());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.screenSpacePanning = false;
controls.minDistance = 10;
controls.maxDistance = maxDist();
controls.maxPolarAngle = Math.PI * 0.46;
controls.rotateSpeed = 0.45;
controls.zoomSpeed = 0.7;
controls.panSpeed = 0.7;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 0.18;
controls.listenToKeyEvents(window);
controls.keyPanSpeed = 14;

/* ───────────── terrain point cloud ───────────── */
let heightAt = () => 0;

const uniforms = {
  uTime: { value: 0 },
  uSpan: { value: EU.world },
  uDrift: { value: 6 },
  uFar: { value: 12000 },
  uForm: { value: 1 },
  uScale: { value: 1 },
  uRise: { value: 0 },
  uSoft: { value: 0 },
  uLogMin: { value: 0 },
  uJit: { value: 0 },
  uHoleA: { value: 0 },
  uHoleR: { value: 0 },
  uHalfN: { value: 1e9 }, uHalfK: { value: 1 },   // the overview's second half of points, coming in as the camera descends
  uLodC: { value: new THREE.Vector2() }, uLodR: { value: 0 },   // where the ground is drawn finely: a circle with a soft edge
  uFine: { value: 0 }, uN: { value: 1 },
  uCovOn: { value: 0 },
  uCov: { value: null },
  uCovN: { value: new THREE.Vector2(1, 1) },
  uEuSize: { value: new THREE.Vector2(1, 1) },
  uHole: { value: new THREE.Vector4(0, 0, 1, 1) },
  uHalf: { value: new THREE.Vector2(1, 1) },
  uSize: { value: isSmall ? 1.6 : 1.35 },
  uPx: { value: renderer.getPixelRatio() },
  uFocus: { value: new THREE.Vector3(9999, 0, 9999) },
  uOpenA: { value: 0 }, uOpenR: { value: 0 }, uOpenC: { value: new THREE.Vector2() },   // how far the land lies open, in a scan (see stepOpen)
  uLevel: { value: 0 },
  uListen: { value: 0 },
  uInk: { value: new THREE.Color(0xdfe6ea) },
  uDim: { value: 0.86 },
  uIce: { value: new THREE.Color(0xa9dbe8) },
  uFlame: { value: new THREE.Color(0xf6f2ea) },
  uCurve: { value: 1 / GLOBE.radius },            // 0: a flat ground (the scans)
  uCen: { value: new THREE.Vector2() },           // the point the globe is turned towards the camera
  uWet: { value: 1 },                             // size of the water points (the fine chunks draw theirs as large as the rest)
  uCoarse: { value: 0 },                          // 1: the points of the coarse world around the overview
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, // where the sun stands, seen from the middle of the map: east, up, south
  uBg: { value: BG },
  uSolid: { value: 0 },
  uDrop: { value: 0.04 },
  uAlbA: { value: 0 }, uAlbL: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },   // the album: the land dark, lit where a place sounds
  uTemp: { value: null },
  uTempOn: { value: 0 },
  uWxR: { value: new THREE.Vector4(0, 0, 1, 1) },
};

// the map laid onto the globe: distances from its centre become arcs, heights stand upright on it
const BEND = /* glsl */ `
    uniform float uCurve;
    uniform vec2 uCen;
    vec3 bend(vec3 w) {
      if (uCurve <= 0.0) return w;
      vec2 q = w.xz - uCen; float d = length(q), a = min(d * uCurve, 3.0), R = 1.0 / uCurve, r = R + w.y;
      vec2 e = d > 1e-4 ? q / d : vec2(0.0);
      return vec3(uCen.x + e.x * r * sin(a), r * cos(a) - R, uCen.y + e.y * r * sin(a));
    }
    // how directly the camera looks down on a place: 1 from above, 0 at the horizon, below 0 behind it
    float facing(vec3 b) { return dot(normalize(b - vec3(uCen.x, -1.0 / uCurve, uCen.y)), normalize(cameraPosition - b)); }
    float hazeAt(float f, float depth) { return pow(1.0 - clamp(f, 0.0, 1.0), 3.2) * smoothstep(60.0, 1100.0, depth); }`;
/* The sky: one fine gradient of brightness, almost without colour, like the relief itself. It is lightest along
   the horizon and in the direction of the sun, pale by day, a narrow glow at dusk and dawn, nearly black at night. */
const SKY = /* glsl */ `
    uniform vec3 uSunDir;
    // brightness of the horizon in a direction (x east, y south)
    float skyLight(vec2 dir) {
      float h = uSunDir.y, side = 0.5 + 0.5 * dot(dir, normalize(uSunDir.xz + vec2(1e-5)));
      float day = smoothstep(-0.05, 0.22, h), dusk = smoothstep(-0.26, -0.02, h);
      return 0.115 + day * (0.14 + 0.13 * side) + dusk * side * side * side * 0.17;
    }
    vec3 skyTone(float b) { return b * mix(vec3(0.80, 0.93, 1.06), vec3(0.98, 1.0, 1.0), smoothstep(0.05, 0.45, b)); }   // a trace of cold in the dark
    vec3 horizonLight(vec2 dir) { return skyTone(skyLight(dir)); }`;
/* where the sun stands: a unit vector in the earth's frame, good to a fraction of a degree */
function sunVector(date) {
  const r = Math.PI / 180, d = date / 864e5 - 10957.5;                  // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * r, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.437 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const lon = ra - (280.46062 + 360.98564737 * d) * r;
  return new THREE.Vector3(Math.cos(dec) * Math.cos(lon), Math.cos(dec) * Math.sin(lon), Math.sin(dec));
}
// the weather over the map: uTemp covers the rectangle uWxR (centre, size) and fades out towards its edge
const KNOWN = /* glsl */ `
    uniform vec4 uWxR;
    float known(vec2 at) { vec2 q = uWxR.zw * 0.5 - abs(at - uWxR.xy); return smoothstep(0.0, 170.0, min(q.x, q.y)); }`;
const TINT = /* glsl */ `
    // 2 m temperature as a quiet tint of the land, in the colours of the site:
    // ice blue in the cold, the plain ink when mild, a dusk violet and a faded rose in the warmth
    vec3 tempTint(float t) {
      vec3 c0 = vec3(0.22, 0.56, 0.9), c1 = vec3(0.45, 0.78, 0.9), c2 = vec3(0.84, 0.88, 0.86), c3 = vec3(0.66, 0.46, 0.86), c4 = vec3(0.9, 0.42, 0.52);
      if (t < 0.375) return mix(c0, c1, smoothstep(0.0, 0.375, t));
      if (t < 0.6) return mix(c1, c2, smoothstep(0.375, 0.6, t));
      if (t < 0.8) return mix(c2, c3, smoothstep(0.6, 0.8, t));
      return mix(c3, c4, smoothstep(0.8, 1.0, t));
    }
    // the tint keeps the relief: same brightness, other hue
    vec3 tinted(vec3 col, float t, float k) { vec3 tc = tempTint(t), w = vec3(0.3, 0.59, 0.11); return mix(col, tc * dot(col, w) / dot(tc, w) * 1.12, k); }`;
// How far the land lies open. The light reaches heights a little sooner than hollows, and its edge follows no circle.
const OPEN = /* glsl */ `
    uniform float uOpenA, uOpenR;
    uniform vec2 uOpenC;
    float openLight(vec2 at, float h) {
      vec2 q = at - uOpenC;
      float d = length(q) - h * 1.3 + 9.0 * sin(at.x * 0.041 + 1.7) * sin(at.y * 0.037) + 5.0 * sin(at.x * 0.093 - at.y * 0.071);
      return mix(0.07, 1.0, 1.0 - smoothstep(uOpenR * 0.25, uOpenR + 14.0, d));
    }`;
// The album (see stepAlbum): the land lies in the dark; each light is a place that sounds just now: x, z, reach, strength.
const LIT = /* glsl */ `
    uniform float uAlbA; uniform vec4 uAlbL[3];
    float litAt(vec2 at) { float b = 0.0; for (int i = 0; i < 3; i++) { vec4 l = uAlbL[i]; float d = distance(at, l.xy) / l.z; b += l.w * (0.6 * exp(-d * d * 2.2) + 0.6 * exp(-d * d * 16.0)); } return b; }
    float albumLight(vec2 at) { return mix(1.0, 0.27 + 1.45 * litAt(at), uAlbA); }`;
// plain lines on the overview follow the globe as well
function onGlobe(mat, fade) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCurve = uniforms.uCurve; sh.uniforms.uCen = uniforms.uCen;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + BEND)
      .replace("#include <project_vertex>", "vec4 mvPosition = viewMatrix * vec4(bend((modelMatrix * vec4(transformed, 1.0)).xyz), 1.0);\ngl_Position = projectionMatrix * mvPosition;");
    if (fade) {
      sh.uniforms.uWxR = uniforms.uWxR;
      sh.vertexShader = sh.vertexShader.replace("void main() {", KNOWN + "\nvarying float vSeen;\nvoid main() {")
        .replace("gl_Position = projectionMatrix * mvPosition;", "gl_Position = projectionMatrix * mvPosition;\nvec3 atB = bend((modelMatrix * vec4(transformed, 1.0)).xyz);\nvSeen = known((modelMatrix * vec4(transformed, 1.0)).xz) * (1.0 - hazeAt(facing(atB), -mvPosition.z)) * smoothstep(0.02, 0.30, facing(atB));");
      sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying float vSeen;\nvoid main() {").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vSeen;");
    }
  };
  return mat;
}

// the fine ground: at this distance and nearer all its points are drawn, each this large beside one of the overview's
const FINE = { full: "72.0", size: "0.5" };
const pointMat = new THREE.ShaderMaterial({
  uniforms,
  transparent: false,
  vertexShader: /* glsl */ `
    attribute float aShade;
    attribute float aRand;
    attribute float aWater;
    uniform float uTime, uSize, uPx, uLevel, uListen, uSpan, uDrift, uFar, uForm, uScale, uRise, uSoft, uLogMin, uJit, uSolid, uDrop, uWet;
    uniform vec2 uHalf;
    uniform float uHoleA, uHoleR, uCovOn;
    uniform vec4 uHole;
    uniform vec2 uCovN, uEuSize, uLodC;
    uniform float uHalfN, uHalfK, uLodR, uFine, uN;
    uniform sampler2D uCov, uTemp;
    uniform float uTempOn;
    ${KNOWN}
    varying float vOpen;
    varying float vShade, vFog, vSweep, vWater, vTemp, vTempW, vHaze;
    varying vec3 vAir;
    ${BEND}
    ${SKY}
    ${OPEN}
    ${LIT}
    void main(){
      vec3 p = position;
      vec2 at = (modelMatrix * vec4(position, 1.0)).xz;
      vWater = aWater;
      // a view forms and dissolves point by point: each point settles from a little above, in its own time
      float form = clamp(uForm * 1.6 - aRand * 0.6, 0.0, 1.0);
      form = form * form * (3.0 - 2.0 * form);
      p.y += (1.0 - form) * (3.0 + 22.0 * aRand) * uRise;
      // water: a slow swell, no lidar returns, so only a sparse shimmer
      // (aWater: 1 = sea, 0.75 = lake, 0.6 = river; inland water barely moves)
      float life = 1.0;
      if (aWater > 0.5) {
        // water drifts: each particle travels a short way along a slowly bending current,
        // fading in at the start of its path and out at the end
        float ph = fract(aRand * 7.31 + uTime * (0.028 + 0.03 * aShade));
        float ang = 2.4 + 0.7 * sin(p.x * 0.031 + p.z * 0.023) + 0.4 * sin(uTime * 0.05 + p.z * 0.05);
        p.xz += vec2(cos(ang), sin(ang)) * (ph - 0.5) * uDrift * (aWater > 0.9 ? 1.0 : aWater > 0.7 ? 0.08 : aWater > 0.63 ? 0.05 : 0.5);   // fine streams keep to their bed
        life = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.82, 1.0, ph));
        // lakes hardly move: their points stay and sparkle, each at its own pace
        if (aWater > 0.7 && aWater < 0.9) life = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.6 + 2.2 * aRand) + aRand * 40.0), 6.0);
      }
      if (aWater > 0.5) {
        float swell = aWater > 0.9 ? 1.0 : (aWater > 0.7 ? 0.04 : 0.12);
        p.y += (sin(p.x * 0.11 + uTime * 0.6) * 0.18 + sin(p.z * 0.07 - uTime * 0.45 + p.x * 0.03) * 0.22) * swell;
      }
      // LIDAR sweep: a slow band travelling across the terrain
      float sweepX = mod(uTime * uSpan * 0.03, uSpan * 2.0) - uSpan;
      vSweep = exp(-pow((at.x + at.y * 0.25 - sweepX) / (uSpan * 0.006), 2.0));
      // listening opens the land (see stepOpen): light around the shrine, wider the longer one has listened
      vOpen = 1.0;
      if (uOpenA > 0.0) vOpen = mix(1.0, openLight(at, p.y), uOpenA);
      if (uAlbA > 0.0) vOpen *= albumLight(at);
      // while coarse, points leave the scan's grid, like the scattered returns of the overview
      if (uSoft > 0.0) p.xz += (vec2(fract(aRand * 91.7), fract(aRand * 57.3)) - 0.5) * uJit * pow(uSoft, 1.25);
      vec3 wp = bend((modelMatrix * vec4(p, 1.0)).xyz);
      vec4 mv = viewMatrix * vec4(wp, 1.0);
      gl_Position = projectionMatrix * mv;
      float depth = -mv.z / uScale;   // a terrain docked small into the overview keeps its own point size and haze
      // a terrain that is just appearing inside the overview starts as coarse as the overview around it:
      // only as many points as the overview has on the same ground, just as large, scattered a little,
      // and fading out over a wide, ragged margin. On the way in it fills up to the whole scan.
      float soft = 1.0;
      float depthS = depth;
      if (uSoft > 0.0) {
        float sc = pow(uSoft, 1.25);           // coarse while far, filling in steadily on the way down
        float keep = exp(uLogMin * sc);
        float few = step(fract(aRand * 13.7), keep);
        float se = pow(uSoft, 0.5);            // the margin stays round and blurred longer than the points stay sparse
        float band = 0.8 * se * min(uHalf.x, uHalf.y) + 1e-4;
        // round and blurred at first, the rectangle of the scan appears only at the end
        float eRect = min(uHalf.x - abs(position.x), uHalf.y - abs(position.z));
        float eRound = (1.0 - length(position.xz / uHalf)) * min(uHalf.x, uHalf.y);
        float e = mix(eRect, eRound, smoothstep(0.0, 0.6, se)) / band;
        float edge = smoothstep(0.0, 1.0, e + (fract(aRand * 5.31) - 0.5) * 1.1 * se);
        soft = few * edge;
        depthS = exp(mix(log(depth), log(-mv.z), sc));   // point size of the overview at this distance
      }
      // how much of this point is seen. Fine ground: as many points as the distance asks for, never a step: far off
      // it is as sparse and as large-grained as the overview around it, so the two pass into each other unnoticed.
      float seen = 1.0, grain = 1.0, lod = 0.0;
      if (uHalfK < 1.0 && float(gl_VertexID) >= uHalfN) seen = clamp((uHalfK * 1.25 - fract(aRand * 29.3)) / 0.25, 0.0, 1.0);
      if (uLodR > 1.0) lod = 1.0 - smoothstep(uLodR * 0.55, uLodR, distance(at, uLodC));
      if (uFine > 0.5) {
        float want = mix(0.111, clamp(pow(${FINE.full} / max(-mv.z, 1.0), 2.0), 0.111, 1.0), smoothstep(0.3, 1.0, lod));
        seen = clamp((want - float(gl_VertexID) / uN) / (0.3 * want), 0.0, 1.0) * clamp((lod * 1.25 - fract(aRand * 17.7)) / 0.25, 0.0, 1.0);
        grain = mix(1.0, ${FINE.size}, (want - 0.111) / 0.889);
      } else if (uCovOn > 0.0 && aWater < 0.9) {
        float there = step(0.5, texture2D(uCov, (at / uEuSize + 0.5) / uCovN).r);
        seen *= clamp(((1.0 - there * lod) * 1.25 - fract(aRand * 17.7)) / 0.25, 0.0, 1.0);
      }
      soft *= seen;
      gl_PointSize = clamp(uSize * grain * uPx * (230.0 / depthS), 0.9, 8.0 * uPx);
      // from high above the sea would vanish into single pixels: its points stay large enough to be seen drifting
      if (aWater > 0.5) gl_PointSize = clamp(gl_PointSize * uWet, uCurve > 0.0 && aWater > 0.9 ? 1.35 * uPx : 0.9, 8.0 * uPx);
      vShade = aShade;
      vTemp = 0.5; vTempW = 0.0; vHaze = 0.0; vAir = vec3(0.0);
      if (uTempOn > 0.0) { vTemp = texture2D(uTemp, (at - uWxR.xy) / uWxR.zw + 0.5).r; vTempW = known(at); }
      if (uCurve > 0.0) { vHaze = hazeAt(facing(wp), -mv.z); vAir = horizonLight(normalize(at - cameraPosition.xz)); }
      // the overview makes room for a detail terrain where it lies, as that terrain fills in
      if (uHoleA > 0.0) {
        vec2 q = abs(position.xz - uHole.xy) / uHole.zw;
        float metric = mix(max(q.x, q.y), length(q), uHoleR);
        float inside = 1.0 - smoothstep(0.55, 1.25, metric + (fract(aRand * 3.7) - 0.5) * 0.3);
        soft *= 1.0 - uHoleA * inside;
      }
      vFog = smoothstep(uFar, 220.0, depth) * life * form * soft;
      // scan dropout flicker
      vFog *= step(uDrop, fract(aRand + uTime * 0.013 * aRand));
      // a solid scan: once the surface has formed, the land points give way to it (water stays)
      if (aWater < 0.5) soft *= 1.0 - uSolid;
      if (uCurve > 0.0 && vFog < 0.12) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // on the globe the ground shows instead
      if (form * soft < 0.03 || seen < 0.2) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // not there yet: don't cover what lies behind
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uInk, uIce, uBg, uFlame;
    uniform float uDim;
    uniform float uListen;
    uniform float uTime, uTempOn, uCoarse, uAlbA;
    varying float vOpen;
    varying float vShade, vFog, vSweep, vWater, vTemp, vTempW, vHaze;
    varying vec3 vAir;
    ${TINT}
    void main(){
      vec2 c = gl_PointCoord - 0.5;
      if (dot(c,c) > 0.25) discard;
      float s = pow(vShade, 1.35);
      vec3 col = uInk * (0.1 + s * 1.05);   // light and shadow only, as the laser sees the ground
      if (vWater > 0.5) {
        // water: cool tint with a slow, scattered glint
        float glint = pow(0.5 + 0.5 * sin(uTime * 0.9 + vShade * 61.0), 6.0);
        col = vec3(0.50, 0.55, 0.66) * (0.10 + 0.16 * vShade) + uIce * glint * 0.16;
      }
      if (vWater < 0.5 && uTempOn > 0.0) col = tinted(col, vTemp, uTempOn * vTempW * 0.95);
      col *= vOpen;
      col = mix(uBg, col * uDim, vFog * smoothstep(0.0, 0.2, vOpen));
      gl_FragColor = vec4(mix(col, vAir, vHaze * 0.7 * (1.0 - 0.75 * uAlbA)), 1.0);
    }`,
});

/* Builds a point cloud from a terrain PNG. opt: { world, relief, keepLand, hard } */
function makeCloud(img, opt) {
  const NX = img.width, NZ = img.height;
  const W_ = opt.world, D_ = opt.depth ?? opt.world * NZ / NX;
  const cv = document.createElement("canvas");
  cv.width = NX; cv.height = NZ;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, NX, NZ).data;

  // R = shade; 0 marks sea, 1 lake, 2 river. G + high nibble of B = 12-bit height above sea level.
  // (Only the top bits are used so that browser colour handling cannot disturb the heights.)
  const H = new Float32Array(NX * NZ);
  const W = new Uint8Array(NX * NZ);   // 0 land, 1 sea, 2 lake, 3 river
  for (let i = 0; i < NX * NZ; i++) {
    const r = px[i * 4];
    H[i] = (px[i * 4 + 1] * 16 + (px[i * 4 + 2] >> 4)) / 4095;
    W[i] = r < 3 ? (opt.asSea && r === 1 ? 1 : r + 1) : 0;
  }

  const hAt = (x, z) => {
    const u = THREE.MathUtils.clamp((x / W_ + 0.5) * (NX - 1), 0, NX - 1);
    const v = THREE.MathUtils.clamp((z / D_ + 0.5) * (NZ - 1), 0, NZ - 1);
    const i0 = Math.floor(u), j0 = Math.floor(v), i1 = Math.min(i0 + 1, NX - 1), j1 = Math.min(j0 + 1, NZ - 1);
    const fu = u - i0, fv = v - j0;
    const h = H[j0 * NX + i0] * (1 - fu) * (1 - fv) + H[j0 * NX + i1] * fu * (1 - fv) +
              H[j1 * NX + i0] * (1 - fu) * fv + H[j1 * NX + i1] * fu * fv;
    return h * opt.relief;
  };

  const stride = opt.stride ?? (isSmall ? 2 : 1), rim = opt.rim ?? 40, rimLand = opt.rimLand ?? rim;
  const keepLand = opt.keepLand;
  const keepWater = 0.11;
  const keepLake = opt.keepLake ?? 0.3;
  const KEEP = [keepLand, opt.keepSea ?? keepWater, keepLake, opt.streams ? 0.97 : 0.5], WAT = [0, 1, 0.75, opt.streams ? 0.66 : 0.6];
  const cap = Math.ceil((NX * NZ) / (stride * stride) * (opt.capShare ?? 0.56)) + 1000;   // room for the points that will be kept
  let pos = new Float32Array(cap * 3), shade = new Float32Array(cap), rnd = new Float32Array(cap), wat = new Float32Array(cap);
  let n = 0;
  const cell = W_ / NX;
  // detail scans share one brightness: the land's mean shade is brought gently towards a common value
  let gain = 1;
  if (opt.norm) {
    let sum = 0, cnt = 0;
    for (let k = 0; k < NX * NZ; k += 7) { const r = px[k * 4]; if (r > 3) { sum += r / 255; cnt++; } }
    if (cnt) gain = THREE.MathUtils.clamp(opt.norm / (sum / cnt), 0.72, 1.3);
  }
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // two passes in a checkerboard: the first half alone is an even, thinner cloud,
  // which slow machines draw instead of the whole
  let half = 0;
  for (let pass = 0; pass < 2; pass++) {
   if (pass === 1) half = n;
   for (let j = 0; j < NZ; j += stride) {
    if (opt.rows) for (let q = j; q < Math.min(NZ, j + stride); q++) opt.rows[pass][q] = n;   // where each row of the map begins (see showBand)
    for (let i = 0; i < NX; i += stride) {
      if ((((i + j) / stride) & 1) !== pass) continue;
      const k = j * NX + i, isW = W[k];
      if (px[k * 4] === 3) continue;   // outside a scan's own outline: no ground at all
      // the scan thins out toward its limits instead of ending in a wall
      const edge = opt.hard ? 1 : Math.min(i, j, NX - 1 - i, NZ - 1 - j) / (isW ? rim : rimLand);   // detail maps end in a clean cut
      if (edge <= 0) continue;
      if (rand() > KEEP[isW] * (edge >= 1 ? 1 : edge * edge * (3 - 2 * edge))) continue;
      const x = (i / (NX - 1) - 0.5) * W_ + (rand() - 0.5) * cell * stride;
      const z = (j / (NZ - 1) - 0.5) * D_ + (rand() - 0.5) * cell * stride;
      if (n >= cap || (opt.skip && opt.skip(x, z, rand()))) continue;
      pos[n * 3] = x; pos[n * 3 + 1] = H[k] * opt.relief; pos[n * 3 + 2] = z;
      shade[n] = isW === 3 && opt.streams ? 1.3 + 0.7 * rand() : isW ? rand() :   // bright streams
        Math.min(1, px[k * 4] / 255 * gain);
      rnd[n] = rand(); wat[n] = WAT[isW]; n++;
    }
   }
  }
  // walls (opt.walls): where land meets water, the cliff face is drawn down to the water, so that
  // seen from the side no gap opens between the sea and the ground
  if (opt.walls) {
    const wp = [], ws = [], step = cell * stride * 0.9;
    for (let j = 1; j < NZ - 1; j += stride) for (let i = 1; i < NX - 1; i += stride) {
      const k = j * NX + i;
      if (W[k] || px[k * 4] === 3) continue;
      let lo = Infinity;
      for (const q of [k - 1, k + 1, k - NX, k + NX]) if (W[q]) lo = Math.min(lo, H[q]);
      if (lo === Infinity) continue;
      const top = H[k] * opt.relief, bot = lo * opt.relief - 0.4;
      if (top - bot < 0.6) continue;   // a beach runs out flat into the water
      const m = Math.floor((top - bot) / step);
      const x = (i / (NX - 1) - 0.5) * W_, z = (j / (NZ - 1) - 0.5) * D_;
      for (let t = 1; t <= m; t++) {
        if (rand() > 0.85) continue;
        wp.push(x + (rand() - 0.5) * cell, top - t * step + (rand() - 0.5) * step * 0.6, z + (rand() - 0.5) * cell);
        ws.push((px[k * 4] / 255) * (0.45 + 0.35 * rand()));
      }
    }
    const tot = n + ws.length;
    const P2 = new Float32Array(tot * 3); P2.set(pos.subarray(0, n * 3)); P2.set(wp, n * 3);
    const S2 = new Float32Array(tot); S2.set(shade.subarray(0, n)); S2.set(ws, n);
    const R2 = new Float32Array(tot); R2.set(rnd.subarray(0, n)); for (let q = n; q < tot; q++) R2[q] = rand();
    const A2 = new Float32Array(tot); A2.set(wat.subarray(0, n));
    pos = P2; shade = S2; rnd = R2; wat = A2; n = tot;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos.slice(0, n * 3), 3));
  geo.setAttribute("aShade", new THREE.BufferAttribute(shade.slice(0, n), 1));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd.slice(0, n), 1));
  geo.setAttribute("aWater", new THREE.BufferAttribute(wat.slice(0, n), 1));
  const points = new THREE.Points(geo, opt.mat || pointMat);
  points.frustumCulled = false;
  // the second pass as an object of its own on the same points, so that each can show its own part
  let more = null;
  if (opt.rows) {
    const g2 = new THREE.BufferGeometry(); for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]);
    more = new THREE.Points(g2, opt.mat || pointMat); more.frustumCulled = false; g2.setDrawRange(half, n - half); geo.setDrawRange(0, half);
    opt.rows[0].push(half); opt.rows[1].push(n);
  }
  return { points, more, rows: opt.rows, W: W_, D: D_, heightAt: hAt, count: n, half, nx: NX, nz: NZ };
}
/* Close to the ground most of the map lies outside the picture. Its points are stored row by row, from north to
   south: only the rows between the northernmost and the southernmost place in sight are drawn. */
const seenZ = [0, 0], cornerV = new THREE.Vector3();
function findBand() {
  let lo = Math.min(camera.position.z, controls.target.z), hi = Math.max(camera.position.z, controls.target.z);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) {
    cornerV.set(x, y, 0.5).unproject(camera).sub(camera.position);
    const flat = Math.hypot(cornerV.x, cornerV.z) || 1e-6, reach = Math.min(1500, cornerV.y < 0 ? camera.position.y / -cornerV.y * flat * 1.25 : 1500);
    const z = camera.position.z + cornerV.z / flat * reach; lo = Math.min(lo, z); hi = Math.max(hi, z);
  }
  seenZ[0] = lo - 30; seenZ[1] = hi + 30;
}
function showBand(c, z0, second) {
  const row = (z) => Math.max(0, Math.min(c.nz, Math.round(((z - z0) / c.D + 0.5) * (c.nz - 1))));
  const a = row(seenZ[0]), b = row(seenZ[1]), at = (p, j) => (j >= c.nz ? c.rows[p][c.nz] : c.rows[p][j]);
  c.points.geometry.setDrawRange(at(0, a), at(0, b) - at(0, a));
  c.more.visible = second; if (second) c.more.geometry.setDrawRange(at(1, a), at(1, b) - at(1, a));
}

/* A solid surface for a scan (shrine option solid: true): a mesh whose heights come from the same
   terrain PNG, coloured per pixel from the scan's own shading and lit from its normals, so it reads
   as a cast of the ground and nothing behind shows through. Vertices on a coarser grid; the full
   detail comes from the texture. */
function makeSurface(img, opt) {
  const NX = img.width, NZ = img.height, W_ = opt.world, D_ = W_ * NZ / NX;
  const cv = document.createElement("canvas"); cv.width = NX; cv.height = NZ;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, NX, NZ).data;
  const st = opt.stride, nx = Math.floor((NX - 1) / st) + 1, nz = Math.floor((NZ - 1) / st) + 1;
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  for (let j = 0, n = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++, n++) {
      const I = Math.min(i * st, NX - 1), J = Math.min(j * st, NZ - 1), k = (J * NX + I) * 4;
      pos[n * 3] = (I / (NX - 1) - 0.5) * W_;
      pos[n * 3 + 1] = (px[k + 1] * 16 + (px[k + 2] >> 4)) / 4095 * opt.relief;
      pos[n * 3 + 2] = (J / (NZ - 1) - 0.5) * D_;
      uv[n * 2] = (I + 0.5) / NX; uv[n * 2 + 1] = (J + 0.5) / NZ;
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let j = 0, m = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[m++] = a; idx[m++] = c; idx[m++] = b; idx[m++] = b; idx[m++] = c; idx[m++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.NoColorSpace; tex.flipY = false; tex.premultiplyAlpha = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: tex }, uTexel: { value: new THREE.Vector2(1 / NX, 1 / NZ) }, uCell: { value: new THREE.Vector2(W_ / NX, D_ / NZ) },
      uRelief: { value: opt.relief }, uSolid: detUniforms.uSolid, uTime: uniforms.uTime, uLevel: uniforms.uLevel, uListen: uniforms.uListen,
      uFocus: detUniforms.uFocus, uInk: uniforms.uInk, uFlame: uniforms.uFlame, uBg: uniforms.uBg, uDim: detUniforms.uDim, uSpan: detUniforms.uSpan, uOpenA: detUniforms.uOpenA, uOpenR: detUniforms.uOpenR, uOpenC: detUniforms.uOpenC,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vP;
      void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform vec2 uTexel, uCell; uniform float uRelief, uSolid, uTime, uLevel, uListen, uDim, uSpan;
      uniform vec3 uFocus, uInk, uFlame, uBg;
      varying vec2 vUv; varying vec3 vP;
      ${OPEN}
      float h(vec2 q){ vec4 t = texture2D(uTex, q); return (floor(t.g * 255.0 + 0.5) * 16.0 + floor(t.b * 255.0 / 16.0 + 0.03)) / 4095.0 * uRelief; }
      void main(){
        vec4 t = texture2D(uTex, vUv);
        float r = t.r * 255.0;
        // the form from the heights, sampled two pixels apart (the 12-bit steps would show at one)
        vec2 e = uTexel * 2.0;
        float dx = (h(vUv + vec2(e.x, 0.0)) - h(vUv - vec2(e.x, 0.0))) / (4.0 * uCell.x);
        float dz = (h(vUv + vec2(0.0, e.y)) - h(vUv - vec2(0.0, e.y))) / (4.0 * uCell.y);
        vec3 n = normalize(vec3(-dx, 1.0, -dz));
        float lam = max(dot(n, normalize(vec3(-0.55, 0.75, -0.45))), 0.0);   // light from the north-west, as in the scan
        float sky = 0.5 + 0.5 * n.y;
        float s = pow(clamp(r / 250.0, 0.0, 1.0), 1.35);
        vec3 col = uInk * (0.08 + s * 0.92) * (0.62 + 0.3 * lam + 0.18 * sky);
        if (r < 1.5) col = vec3(0.035, 0.06, 0.075) + vec3(0.02, 0.05, 0.06) * lam;   // lakes: dark water under the shimmer
        // the slow sweep and the listening rings, as on the points
        float sweepX = mod(uTime * uSpan * 0.03, uSpan * 2.0) - uSpan;
        col += uInk * exp(-pow((vP.x + vP.z * 0.25 - sweepX) / (uSpan * 0.006), 2.0)) * 0.25;
        col *= mix(1.0, openLight(vP.xz, vP.y), uOpenA);
        gl_FragColor = vec4(mix(uBg, col * uDim, uSolid), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.userData.own = true;
  return mesh;
}

/* ───────────── the prayer: German original, English version on request ───────────── */
let prayerOf = null, prayerEn = false;
try { prayerEn = localStorage.getItem("shrines-prayer-lang") === "en"; } catch (e) {}
const prayerBtn = $("#prayer-lang");
function renderPrayer() {
  const s = prayerOf; if (!s) return;
  const en = prayerEn && (s.prayerEn || []).length, lines = en ? s.prayerEn : (s.prayer || []);
  const el = $("#p-prayer");
  el.lang = en ? "en" : "de";
  el.innerHTML = lines.map((l) => `<p>${l}</p>`).join("") + (s.prayerBy ? `<p class="by">${s.prayerBy}${en ? ", translated" : ""}</p>` : "");
  prayerBtn.hidden = !(s.prayerEn || []).length;
  prayerBtn.innerHTML = `<span class="${en ? "" : "on"}">DE</span> · <span class="${en ? "on" : ""}">EN</span>`;
  prayerBtn.setAttribute("aria-label", en ? "Show the German original" : "Show the English version");
  prayerBtn.setAttribute("aria-pressed", en ? "true" : "false");
}
prayerBtn.addEventListener("click", () => {
  prayerEn = !prayerEn;
  try { localStorage.setItem("shrines-prayer-lang", prayerEn ? "en" : "de"); } catch (e) {}
  const el = $("#p-prayer");
  el.classList.add("swap");
  setTimeout(() => { renderPrayer(); el.classList.remove("swap"); }, 450);
});

/* ───────────── two views: Europe overview · one detail terrain ───────────── */
const euGroup = new THREE.Group(), detGroup = new THREE.Group();
scene.add(euGroup, detGroup);
detGroup.visible = false;
let entered = false;            // the intro has been left
let mode = "europe";            // "europe" | "detail"
let eu = null, det = null;      // { points, W, D, heightAt, count }
let detIdx = -1, detTop = null; // the shrine whose ground is shown
let busy = false, euCam = null;

const fadeEl = document.createElement("div");
fadeEl.id = "fade";
stage.after(fadeEl);
const backBtn = document.createElement("button");
backBtn.id = "back"; backBtn.type = "button"; backBtn.className = "u"; backBtn.hidden = true;
backBtn.textContent = "Back to the map";
document.body.appendChild(backBtn);

// fingers: on the overview one finger moves the map, two pinch and turn it; inside a scan one finger turns the ground
function useView(c) {
  controls.touches = c === eu ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  WORLD = c.W; DEPTH = c.D; heightAt = c.heightAt;
  hud.pts.textContent = c.count.toLocaleString("en-US");
}

// latitude / longitude ↔ position on the overview
const geoToWorld = (lat, lon) => {
  const tx = (lon + 180) / 360 * EU.n;
  const ty = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * EU.n;
  return [((tx - EU.x0) / (EU.x1 - EU.x0) - 0.5) * eu.W, ((ty - EU.y0) / (EU.y1 - EU.y0) - 0.5) * eu.D];
};
const worldToLonLat = (x, z) => {
  const tx = EU.x0 + (x / eu.W + 0.5) * (EU.x1 - EU.x0), ty = EU.y0 + (z / eu.D + 0.5) * (EU.y1 - EU.y0);
  return [tx / EU.n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / EU.n))) * 180 / Math.PI];
};

/* ───────────── finer overview near the camera ─────────────
   Close to the ground the overview's points (one every ~600 m) pass into others three times as fine. They lie
   in tiles; a worker reads each one, so that the picture never waits for it, and hands its points back in random
   order: any first part of them is an even, thinner ground. What is seen does not follow the tiles. The ground is
   fine inside a circle around the point looked at; it only grows as far as its tiles are there, and at its edge
   the grain changes by and by (see the shader). Off on phones and on machines that are slow. */
// ?debug in the address exposes the camera for testing
const DEBUG = /[?&]debug\b/.test(location.search) ? (window.__shrines = { lod: true, get eu() { return eu; }, get euGroup() { return euGroup; }, get camera() { return camera; }, get controls() { return controls; }, get LOD() { return LOD; }, get opened() { return OPENED; }, get album() { return alb; } }) : null;
const EU_SEA = 0.02;    // share of sea cells drawn on the overview: a sparse, dark sea
const LOD = { index: null, chunks: new Map(), cov: null, off: isSmall, slow: { n: 0, sum: 0 }, c: uniforms.uLodC.value, r: 0, ahead: null, reading: null, laid: 0 };
fetch(TERRAIN + "eu/index.json").then((r) => r.json()).then((j) => {
  LOD.index = j; LOD.have = new Set(j.chunks.map((c) => c[0] + "_" + c[1]));
  LOD.gx = Math.ceil((j.nx - 1) / j.C); LOD.gz = Math.ceil((j.nz - 1) / j.C);
  LOD.cov = new THREE.DataTexture(new Uint8Array(LOD.gx * LOD.gz * 4), LOD.gx, LOD.gz, THREE.RGBAFormat);
  LOD.cov.magFilter = LOD.cov.minFilter = THREE.NearestFilter;
  LOD.cov.needsUpdate = true;
  uniforms.uCov.value = LOD.cov;
  uniforms.uCovN.value.set(LOD.gx * j.C / (j.nx - 1), LOD.gz * j.C / (j.nz - 1));
}).catch(() => { LOD.off = true; });

function chunkBox(ci, cj) {                     // world rectangle of a chunk, from the overview's grid
  const j = LOD.index, cx = eu.W / (j.nx - 1), cz = eu.D / (j.nz - 1);
  const i0 = ci * j.C, i1 = Math.min(i0 + j.C, j.nx - 1), k0 = cj * j.C, k1 = Math.min(k0 + j.C, j.nz - 1);
  return { x: ((i0 + i1) / 2) * cx - eu.W / 2, z: ((k0 + k1) / 2) * cz - eu.D / 2, w: (i1 - i0) * cx, d: (k1 - k0) * cz };
}
// one tile's points: this function also runs inside the worker, so it leans on nothing outside itself
function tilePoints(px, NX, NZ, W, D, relief, keep) {
  const cap = NX * NZ, at = new Float32Array(cap * 3), sh = new Uint8Array(cap), wa = new Uint8Array(cap), cell = W / NX;
  let n = 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = (j * NX + i) * 4, r = px[k], kind = r < 3 ? r + 1 : 0;       // 0 land, 1 sea (stays with the overview), 2 lake, 3 river
    if (kind === 1 || Math.random() > keep[kind]) continue;
    at[n * 3] = (i / (NX - 1) - 0.5) * W + (Math.random() - 0.5) * cell;
    at[n * 3 + 1] = (px[k + 1] * 16 + (px[k + 2] >> 4)) / 4095 * relief;
    at[n * 3 + 2] = (j / (NZ - 1) - 0.5) * D + (Math.random() - 0.5) * cell;
    sh[n] = kind ? Math.random() * 255 : r; wa[n] = [0, 0, 191, 153][kind]; n++;
  }
  const pos = new Float32Array(n * 3), shade = new Uint8Array(n), water = new Uint8Array(n), rand = new Uint16Array(n), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.floor(Math.random() * (i + 1)); order[i] = order[k]; order[k] = i; }
  for (let i = 0; i < n; i++) {
    const k = order[i];
    pos[i * 3] = at[k * 3]; pos[i * 3 + 1] = at[k * 3 + 1]; pos[i * 3 + 2] = at[k * 3 + 2];
    shade[i] = sh[k]; water[i] = wa[k]; rand[i] = Math.random() * 65535;
  }
  return { n, pos, shade, water, rand };
}
const tileWorker = (() => {
  if (isSmall || !window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) return null;
  try {
    const src = `${tilePoints}
      onmessage = async ({ data: q }) => {
        try {
          const im = await createImageBitmap(await (await fetch(q.url)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
          const cx = new OffscreenCanvas(im.width, im.height).getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0);
          const t = tilePoints(cx.getImageData(0, 0, im.width, im.height).data, im.width, im.height, q.W, q.D, q.relief, q.keep);
          postMessage({ key: q.key, ...t }, [t.pos.buffer, t.shade.buffer, t.water.buffer, t.rand.buffer]);
        } catch (e) { postMessage({ key: q.key, n: 0, failed: String(e) }); }
      };`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    w.onmessage = (e) => layTile(e.data);
    w.onerror = () => { LOD.noWorker = true; if (LOD.reading) { LOD.chunks.delete(LOD.reading); LOD.reading = null; } };
    return w;
  } catch (e) { return null; }
})();
function readTile(key) {
  const [ci, cj] = key.split("_").map(Number), b = chunkBox(ci, cj);
  LOD.reading = key; LOD.chunks.set(key, { box: b, points: null, ready: false });
  const q = { key, url: TERRAIN + "eu/" + key + ".png", W: b.w, D: b.d, relief: EU.relief, keep: [0.75, 0, 0.3, 0.5] };
  if (tileWorker && !LOD.noWorker) { tileWorker.postMessage(q); return; }
  const im = new Image();                                       // no worker: the same work here, when there is a moment
  im.onload = () => (window.requestIdleCallback || ((f) => setTimeout(f, 60)))(() => {
    const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
    const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    layTile({ key, ...tilePoints(cx.getImageData(0, 0, im.width, im.height).data, im.width, im.height, q.W, q.D, q.relief, q.keep) });
  }, { timeout: 400 });
  im.onerror = () => layTile({ key, n: 0 });
  im.src = q.url;
}
function layTile(t) {
  if (LOD.reading === t.key) LOD.reading = null;
  const c = LOD.chunks.get(t.key); if (!c) return;
  LOD.laid = performance.now();
  if (t.failed && !LOD.noWorker) { LOD.noWorker = true; LOD.chunks.delete(t.key); return; }   // this browser's workers can't read pictures: from now on here
  if (!t.n) { c.failed = true; return; }                        // it stays with the overview's points
  const g = new THREE.BufferGeometry(), mat = pointMat.clone();
  g.setAttribute("position", new THREE.BufferAttribute(t.pos, 3)); g.setAttribute("aShade", new THREE.BufferAttribute(t.shade, 1, true));
  g.setAttribute("aRand", new THREE.BufferAttribute(t.rand, 1, true)); g.setAttribute("aWater", new THREE.BufferAttribute(t.water, 1, true));
  mat.uniforms = { ...uniforms, uFine: { value: 1 }, uN: { value: t.n }, uCovOn: { value: 0 }, uHalfN: { value: 1e9 }, uWet: { value: 2 } };
  c.points = new THREE.Points(g, mat); c.points.position.set(c.box.x, 0, c.box.z); c.points.frustumCulled = false; c.n = t.n;
  g.setDrawRange(0, 1); euGroup.add(c.points);                  // carried to the graphics card first, seen from the next frame on
}
const boxDist = (b, x, z) => Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2));
function tilesAround(x, z, R) {                                 // the tiles a circle touches, the nearest first
  const j = LOD.index, cw = eu.W / (j.nx - 1) * j.C, cd = eu.D / (j.nz - 1) * j.C, out = [];
  for (let a = Math.floor((x - R + eu.W / 2) / cw); a <= Math.floor((x + R + eu.W / 2) / cw); a++)
    for (let b = Math.floor((z - R + eu.D / 2) / cd); b <= Math.floor((z + R + eu.D / 2) / cd); b++) {
      const key = a + "_" + b; if (!LOD.have.has(key)) continue;
      const d = boxDist(chunkBox(a, b), x, z); if (d < R) out.push([key, d]);
    }
  return out.sort((p, q) => p[1] - q[1]);
}
const lodV = new THREE.Vector3(), frustum = new THREE.Frustum(), lodM = new THREE.Matrix4(), ball = new THREE.Sphere();
function stepLOD(dt) {
  if (!LOD.index || !eu || mode !== "europe") return;           // inside a scan everything stays as it is, for the way back
  if (DEBUG && DEBUG.nolod) LOD.off = true;
  const d = camera.position.distanceTo(controls.target), active = !LOD.off && ((DEBUG && DEBUG.lod) || eu.thinned !== true) && euGroup.visible;
  // the circle lies around the point looked at, further out the flatter the view
  lodV.subVectors(controls.target, camera.position); const flat_ = Math.hypot(lodV.x, lodV.z) / (lodV.length() || 1);
  const goal = active ? THREE.MathUtils.clamp(d * 1.4 + 20, 95, 135) * (1 - sstep(130, 230, d)) : 0, off = goal * 0.5 * Math.pow(flat_, 6);
  lodV.setY(0).normalize(); LOD.c.set(controls.target.x + lodV.x * off, controls.target.z + lodV.z * off);
  let can = goal;
  const want = goal > 1 ? tilesAround(LOD.c.x, LOD.c.y, goal + 12) : [];
  for (const [k, dist] of want) { const c = LOD.chunks.get(k); if (!c || (!c.ready && !c.failed)) { can = Math.min(can, dist - 3); break; } }
  LOD.r += THREE.MathUtils.clamp(Math.max(0, can) - LOD.r, -90 * dt, 42 * dt);
  uniforms.uLodR.value = LOD.r;
  // read what is missing, one after the other; also where a flight or the pilgrimage is about to arrive
  if (active && LOD.ahead) for (const q of tilesAround(LOD.ahead.x, LOD.ahead.z, 80)) want.push(q);
  if (active && !LOD.reading && performance.now() - LOD.laid > 60) { const next = want.find(([k]) => !LOD.chunks.has(k)); if (next) readTile(next[0]); }
  const need = new Set(want.map((q) => q[0])); let dirty = false;
  frustum.setFromProjectionMatrix(lodM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const [k, c] of LOD.chunks) {
    if (c.points && !c.ready) { c.ready = true; dirty = true; }
    const away = boxDist(c.box, LOD.c.x, LOD.c.y);
    if (!need.has(k) && k !== LOD.reading && away > LOD.r + 45) {
      if (c.points) { euGroup.remove(c.points); c.points.geometry.dispose(); c.points.material.dispose(); }
      LOD.chunks.delete(k); dirty = true; continue;
    }
    if (!c.points) continue;
    // no more points than the nearest corner of the tile needs, and none for a tile outside the picture
    const near = Math.max(1, Math.hypot(boxDist(c.box, camera.position.x, camera.position.z), camera.position.y - 6));
    ball.center.set(c.box.x, 0, c.box.z); ball.radius = Math.hypot(c.box.w, c.box.d) / 2 + 12;
    c.points.visible = away < LOD.r && frustum.intersectsSphere(ball);
    c.points.geometry.setDrawRange(0, Math.ceil(c.n * THREE.MathUtils.clamp(Math.pow(FINE.full / near, 2), 0.112, 1)));
  }
  if (dirty) {
    LOD.cov.image.data.fill(0);
    for (const [k, c] of LOD.chunks) if (c.ready) { const [ci, cj] = k.split("_").map(Number); LOD.cov.image.data[(cj * LOD.gx + ci) * 4] = 255; }
    LOD.cov.needsUpdate = true;
  }
  uniforms.uCovOn.value = LOD.r > 1 ? 1 : 0;
  // a machine that struggles with the extra points gets the plain overview back
  if (LOD.r > 1) {
    const sl = LOD.slow; sl.n++; sl.sum += dt;
    if (sl.n === 90) { if (sl.sum / sl.n > 0.06 && !(DEBUG && DEBUG.lod)) LOD.off = true; sl.n = 0; sl.sum = 0; }
  }
}
// the tiles along the way to the next station come into the browser's store while one is still listening
async function warmLeg(i, tok) {
  if (LOD.off || !LOD.index) return;
  const path = legPath(i); if (!path) return;
  const keys = new Set();
  for (let s = 0; s <= path.len; s += 25) { const p = path.glide(s); for (const [k] of tilesAround(p.x, p.z, 70)) if (!LOD.chunks.has(k)) keys.add(k); }
  for (const k of keys) { if (tok !== PIL.token) return; try { await (await fetch(TERRAIN + "eu/" + k + ".png", { priority: "low" })).blob(); } catch (e) { return; } }
}

/* ───────────── the globe: the ground beneath the points, the coarse world around them, the air ───────────── */
const euUnit = () => eu.W / (EU.x1 - EU.x0);                         // world units per zoom-7 tile
const picture = (im) => { const t = new THREE.Texture(im || undefined); t.needsUpdate = !!im; t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
let air = null;
// the Azores, finer than the coarse world: they come with the album (tools/azores.py; zoom-7 tile coordinates)
const AZORES = { x0: 53.70653959907985, x1: 55.128820243181075, y0: 48.82714426552744, y1: 49.887939533355244 }, AZ = { x: 0, z: 0, w: 0, d: 0 };
function buildGlobe({ world: worldIm, core, outer: im }) {
  { const k = euUnit(); AZ.w = (AZORES.x1 - AZORES.x0) * k; AZ.d = (AZORES.y1 - AZORES.y0) * k; AZ.x = ((AZORES.x0 + AZORES.x1 - EU.x0 - EU.x1) / 2) * k; AZ.z = ((AZORES.y0 + AZORES.y1 - EU.y0 - EU.y1) / 2) * k; }
  const u = euUnit(), cx = (EU.x0 + EU.x1) / 2, cy = (EU.y0 + EU.y1) / 2;
  const w = (GLOBE.x1 - GLOBE.x0) * 4 * u, d = (GLOBE.y1 - GLOBE.y0) * 4 * u, ox = ((GLOBE.x0 + GLOBE.x1) * 2 - cx) * u, oz = ((GLOBE.y0 + GLOBE.y1) * 2 - cy) * u;
  const rect = new THREE.Vector4(ox, oz, w, d), world = picture(worldIm);
  setSun();
  // the ground: a sheet a little below the points, wide enough to reach behind the horizon
  const sheet = new THREE.PlaneGeometry(8400, 8400, 280, 280); sheet.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    uniforms: { uCurve: uniforms.uCurve, uCen: uniforms.uCen, uSunDir: uniforms.uSunDir, uForm: uniforms.uForm, uBg: uniforms.uBg, uTemp: uniforms.uTemp, uTempOn: uniforms.uTempOn, uWxR: uniforms.uWxR, uGrain: { value: isSmall ? 1 : 0 },
                uWorld: { value: world }, uWorldR: { value: rect }, uCore: { value: picture(core) }, uEuSize: uniforms.uEuSize, uAlbA: uniforms.uAlbA, uAlbL: uniforms.uAlbL },
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4,
    vertexShader: /* glsl */ `
      varying vec2 vAt; varying vec3 vB, vAir;
      ${BEND}
      ${SKY}
      void main(){
        vec3 w = vec3(position.x + uCen.x, -0.35, position.z + uCen.y);
        vAt = w.xz; vB = bend(w); vAir = horizonLight(normalize(vAt - cameraPosition.xz));
        gl_Position = projectionMatrix * viewMatrix * vec4(vB, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uWorld, uCore; uniform vec4 uWorldR; uniform vec2 uEuSize; uniform vec3 uBg; uniform float uForm, uGrain, uTempOn; uniform sampler2D uTemp;
      varying vec2 vAt; varying vec3 vB, vAir;
      ${KNOWN}
      ${TINT}
      ${BEND}
      ${LIT}
      void main(){
        vec3 c = texture2D(uWorld, clamp((vAt - uWorldR.xy) / uWorldR.zw + 0.5, 0.002, 0.998)).rgb;
        vec2 e = uEuSize * 0.5 - abs(vAt);
        c = mix(c, texture2D(uCore, vAt / uEuSize + 0.5).rgb, smoothstep(0.0, mix(14.0, 60.0, uGrain), min(e.x, e.y)));
        if (uGrain > 0.0) {   // no coarse points on phones: a grain in the ground stands in for them, so that the land keeps one texture
          vec2 q = floor(vAt * 1.15); float g = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
          c *= mix(1.0, 0.62 + 0.52 * g, 1.0 - smoothstep(0.0, 60.0, min(e.x, e.y)));
        }
        if (uTempOn > 0.0) c = tinted(c, texture2D(uTemp, (vAt - uWxR.xy) / uWxR.zw + 0.5).r, uTempOn * known(vAt) * 0.95 * smoothstep(0.10, 0.17, c.g));   // the land only: the sea is darker
        // from close by the points carry the picture alone, on dark ground
        c = mix(vec3(0.030, 0.042, 0.052), c, mix(0.16, 1.0, smoothstep(110.0, 480.0, distance(vB, cameraPosition))));
        if (uAlbA > 0.0) c *= albumLight(vAt);
        float f = facing(vB);
        c = mix(c, vAir, hazeAt(f, distance(vB, cameraPosition)) * 0.7 * (1.0 - 0.75 * uAlbA));
        gl_FragColor = vec4(mix(uBg, c, uForm), 1.0);
      }`,
  }));
  ground.frustumCulled = false; ground.renderOrder = -2; euGroup.add(ground);
  // the sky (see SKY): everything above the horizon
  air = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uCurve: uniforms.uCurve, uCen: uniforms.uCen, uSunDir: uniforms.uSunDir, uForm: uniforms.uForm, uBg: uniforms.uBg, uInv: { value: new THREE.Matrix4() } },
    depthWrite: false, depthTest: true,
    vertexShader: /* glsl */ `
      uniform mat4 uInv; varying vec3 vFar;
      void main(){ vec4 q = uInv * vec4(position.xy, 1.0, 1.0); vFar = q.xyz / q.w; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uCurve, uForm; uniform vec2 uCen; uniform vec3 uBg; varying vec3 vFar;
      ${SKY}
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        float R = 1.0 / uCurve;
        vec3 d = normalize(vFar - cameraPosition), o = cameraPosition - vec3(uCen.x, -R, uCen.y);
        // how far this line of sight points above the horizon; from high up the sky is a rim, near the ground it is wide
        float l = length(o), el = max(asin(clamp(dot(d, o / l), -1.0, 1.0)) + acos(clamp(R / l, -1.0, 1.0)), 0.0), up = smoothstep(10.0, 520.0, l - R);
        vec2 dir = normalize(d.xz + vec2(1e-5));
        // it fades upwards into the dark of the page; the sun is no disc, only the place where the light gathers
        float fall = exp(-el / mix(0.34, 0.13, up)), away = acos(clamp(dot(normalize(vec3(dir.x * cos(el), sin(el), dir.y * cos(el))), uSunDir), -1.0, 1.0));
        float b = skyLight(dir) * fall + 0.16 * exp(-away * away * 9.0) * smoothstep(-0.06, 0.10, uSunDir.y);
        vec3 c = uBg + max(skyTone(b) - uBg * fall, 0.0);
        c += (hash(gl_FragCoord.xy) - 0.5) * 0.012;                                           // a breath of grain, so that the gradient shows no steps
        gl_FragColor = vec4(mix(uBg, c, uForm), 1.0);
      }`,
  }));
  air.frustumCulled = false; air.renderOrder = -1; euGroup.add(air);
  // the points of the coarse world: its land (not on phones, where the picture of the ground is enough), and its
  // water, which drifts and glitters out here just as it does on the overview
  const hx = eu.W / 2 - 3, hz = eu.D / 2 - 3, inside = (x, z) => Math.min(hx - Math.abs(x + ox), hz - Math.abs(z + oz));
  if (im) {
    if (!isSmall) {
      const mat = pointMat.clone();
      mat.uniforms = { ...uniforms, uCoarse: { value: 1 }, uCovOn: { value: 0 }, uHalfN: { value: 1e9 }, uSize: { value: 8 } };
      const c = makeCloud(im, { world: w, depth: d, relief: EU.relief, keepLand: 0.8, keepSea: 0, hard: true, stride: 1, capShare: 0.42, mat, rows: [[], []],
        skip: (x, z, q) => inside(x, z) > 9 * q || (Math.abs(x + ox - AZ.x) < AZ.w / 2 && Math.abs(z + oz - AZ.z) < AZ.d / 2) });   // they mingle with the fine ones along the seam
      c.points.position.set(ox, 0, oz); c.more.position.copy(c.points.position); euGroup.add(c.points, c.more); eu.outer = { c, oz };
      eu.outerHeight = (x, z) => c.heightAt(x - ox, z - oz);
    }
    eu.sea = outerSea(im, w, d, ox, oz, inside); euGroup.add(eu.sea);
  }
}
/* The sea beyond the overview: as dense along the seam as the overview's own, thinning out towards the horizon.
   In random order, so that any first part of it is an even, thinner sea. */
function outerSea(img, w, d, ox, oz, inside) {
  const n = img.width, m = img.height, cv = document.createElement("canvas"); cv.width = n; cv.height = m;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, n, m).data, cw = w / n, cd = d / m, own = eu.D / eu.nz * eu.W / eu.nx;
  const near = EU_SEA / own, far = near * (isSmall ? 0.6 : 0.5), pos = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    if (px[(j * n + i) * 4] > 2) continue;
    const x0 = ((i + 0.5) / n - 0.5) * w, z0 = ((j + 0.5) / m - 0.5) * d, e = inside(x0, z0);
    if (e > 14 || Math.hypot(x0 + ox, z0 + oz) > 2500) continue;
    let k = Math.floor((far + (near - far) * Math.exp(Math.min(0, e) / 320)) * cw * cd + Math.random());
    while (k--) { const x = x0 + (Math.random() - 0.5) * cw, z = z0 + (Math.random() - 0.5) * cd; if (inside(x, z) < 10 * Math.random()) pos.push(x, z); }
  }
  const c = pos.length / 2, P = new Float32Array(c * 3), A = new Float32Array(c), B = new Float32Array(c), O = new Uint32Array(c);
  for (let i = 0; i < c; i++) O[i] = i;
  for (let i = c - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)), t = O[i]; O[i] = O[k]; O[k] = t; }
  for (let i = 0; i < c; i++) { P[i * 3] = pos[O[i] * 2]; P[i * 3 + 2] = pos[O[i] * 2 + 1]; A[i] = Math.random(); B[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("aShade", new THREE.BufferAttribute(A, 1));
  g.setAttribute("aRand", new THREE.BufferAttribute(B, 1)); g.setAttribute("aWater", new THREE.BufferAttribute(new Float32Array(c).fill(1), 1));
  const mat = pointMat.clone(); mat.uniforms = { ...uniforms, uCovOn: { value: 0 }, uHalfN: { value: c >> 1 } };
  const pts = new THREE.Points(g, mat); pts.position.set(ox, 0, oz); pts.frustumCulled = false; pts.userData.n = c;
  return pts;
}
// the light of this moment, renewed every minute
const sunNow = new THREE.Vector3();
const sunClock = () => { const h = DEBUG && new URLSearchParams(location.search).get("hour"), t = new Date(); if (h) t.setUTCHours(+h, 0, 0, 0); return t; };
function setSun() {
  const s = sunVector(sunClock()), [lon, lat] = worldToLonLat(0, 0).map((v) => v * Math.PI / 180);
  const so = Math.sin(lon), co = Math.cos(lon), sa = Math.sin(lat), ca = Math.cos(lat);
  uniforms.uSunDir.value.set(-so * s.x + co * s.y, ca * co * s.x + ca * so * s.y + sa * s.z, sa * co * s.x + sa * so * s.y - ca * s.z).normalize();
  sunNow.copy(uniforms.uSunDir.value);
  // on the compass: a small sun on the ring, hollow while it is below the horizon
  const u = uniforms.uSunDir.value, mark = document.querySelector("#compass-sun");
  if (mark) { mark.setAttribute("transform", `rotate(${(Math.atan2(u.x, -u.z) * 180 / Math.PI).toFixed(1)})`); mark.classList.toggle("down", u.y < -0.012); }
}
setInterval(() => { if (!document.hidden) setSun(); }, 60000);
function stepGlobe(dt) {   // once per frame, after the camera has moved
  uniforms.uCurve.value = 1 / GLOBE.radius;
  uniforms.uCen.value.set(controls.target.x, controls.target.z);
  camera.updateMatrixWorld();
  if (air) air.material.uniforms.uInv.value.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse).invert();
  renderer.getSize(wayMat.uniforms.uRes.value);
  // from afar half the points are enough: they lie closer than the screen's pixels, and the ground beneath is drawn anyway
  if (eu) {
    const k = uniforms.uHalfK.value = eu.thinned === true ? 0 : 1 - sstep(300, 560, camera.position.distanceTo(controls.target));   // the other half comes in by and by
    uniforms.uHalfN.value = eu.half;
    if (mode === "europe") { findBand(); showBand(eu, 0, k > 0); if (eu.outer) showBand(eu.outer.c, eu.outer.oz, true); }
    if (eu.sea) eu.sea.geometry.setDrawRange(0, k > 0 ? eu.sea.userData.n : eu.sea.userData.n >> 1);
  }
  if (entered) wayMat.uniforms.uReveal.value = reduceMotion ? 1 : Math.min(1, wayMat.uniforms.uReveal.value + dt / 7);
}

/* ───────────── shrines ───────────── */
const shrineLayer = $("#shrine-layer");
const shrineObjs = [];
const lineMat = onGlobe(new THREE.LineBasicMaterial({ color: 0xf3efe6, transparent: true, opacity: 0.6 }));

function ringLine(x, z, r, hAt) {
  const pts = [];
  for (let a = 0; a <= 64; a++) {
    const t = (a / 64) * Math.PI * 2, rx = x + Math.cos(t) * r, rz = z + Math.sin(t) * r;
    pts.push(new THREE.Vector3(rx, hAt(rx, rz) + 0.3, rz));
  }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
}

// Recordings of one area share a marker on the overview; it opens a short list.
const markers = [];   // { el, top }
// at the stop above a shrine that shares an area marker: a marker at its exact place
const stopMark = document.createElement("div");
stopMark.className = "shrine active off";
stopMark.innerHTML = `<span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label"></span>`;
const detMark = document.createElement("div");
detMark.className = "shrine active off";
detMark.innerHTML = `<span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label"></span>`;

// Aether radio: a marker at the place it is tuned to (see aether-radio.js)
const radio = { on: false, base: null, top: null };
const radioMark = document.createElement("div");
radioMark.className = "shrine radio-mark off";
radioMark.innerHTML = `<span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label"></span>`;

// where a recording has been heard, the light at the shrine goes on burning (also remembered here)
let heard = new Set(), heardT = 0, heardOf = -1;
try { heard = new Set(JSON.parse(localStorage.getItem("shrines-heard") || "[]")); } catch (e) {}
function showHeard() {
  const lit = (i) => heard.has(SHRINES[i].id);
  shrineObjs.forEach((o, i) => { o.li.classList.toggle("heard", lit(i)); o.li.title = lit(i) ? "heard" : ""; });
  for (const m of markers) {
    const inside = m.own.length ? m.own.flatMap((o) => o.here) : shrineObjs.map((o, i) => i).filter((i) => shrineObjs[i].el === m.el);
    m.el.classList.toggle("lit", inside.length > 0 && inside.every(lit));
    m.own.forEach((o) => { o.el.classList.toggle("lit", o.here.every(lit)); });
    m.el.querySelectorAll(".cluster-list li").forEach((li) => li.classList.toggle("lit", lit(+li.dataset.i)));
  }
}
function stepHeard(dt) {
  if (current < 0 || !player.isPlaying()) return;
  if (heardOf !== current) { heardOf = current; heardT = 0; }
  if ((heardT += dt) < 20 || heard.has(SHRINES[current].id)) return;   // twenty seconds of listening light it
  heard.add(SHRINES[current].id);
  try { localStorage.setItem("shrines-heard", JSON.stringify([...heard])); } catch (e) {}
  showHeard();
}
function buildShrines() {
  const list = $("#index-list");
  const bases = SHRINES.map((s) => {
    const [x, z] = geoToWorld(s.geo[0], s.geo[1]);
    return new THREE.Vector3(x, eu.heightAt(x, z), z);
  });
  const areas = new Map();
  SHRINES.forEach((s, i) => { const k = s.area || s.id; areas.set(k, [...(areas.get(k) || []), i]); });

  SHRINES.forEach((s, idx) => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button">${s.place}</button>`;
    li.querySelector("button").addEventListener("click", () => openShrine(idx));
    li.addEventListener("pointerenter", () => hoverShrine(idx, true));
    li.addEventListener("pointerleave", () => hoverShrine(idx, false));
    list.appendChild(li);
    shrineObjs.push({ s, base: bases[idx], own: bases[idx], li, el: null, inArea: false });
  });

  for (const [area, members] of areas) {
    const base = new THREE.Vector3();
    members.forEach((i) => base.add(bases[i]));
    base.divideScalar(members.length);
    base.y = eu.heightAt(base.x, base.z);
    const top = base.clone().setY(base.y + STEM);
    const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, top]), lineMat);
    const ring = ringLine(base.x, base.z, 3.2, eu.heightAt);   // an area looks like a single shrine
    euGroup.add(stem, ring);

    const el = document.createElement("div");
    el.className = "shrine";
    if (members.length === 1) {
      const s = SHRINES[members[0]];
      if ((el._left = s.side === "left")) el.classList.add("always");
      el.innerHTML = `<button type="button" class="shrine-btn" aria-label="${s.place}: ${s.name}, open shrine"><span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label">${s.place}</span></button>`;
      el.querySelector("button").addEventListener("click", () => openShrine(members[0]));
      el.addEventListener("pointerenter", () => hoverShrine(members[0], true));
      el.addEventListener("pointerleave", () => hoverShrine(members[0], false));
    } else if (members.length >= 4) {
      // many: from afar only the name of the area; as one comes closer its places appear below it (see placeLabels)
      el.classList.add("many");
      el._left = true; el.classList.add("always");
      el.innerHTML = `<button type="button" class="shrine-btn area-btn" aria-label="${area}: ${members.length} shrines, move closer"><span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label">${area}</span></button><ul class="cluster-list" aria-label="${area}"></ul>`;
      el.querySelector(".area-btn").addEventListener("click", () => (members.includes(stopIdx) && mode === "europe" && !busy ? seeGround() : zoomToArea(base)));
    } else {
      el.classList.add("cluster", "open");
      // several recordings close together: from afar one marker listing them all; close by,
      // each stands at its own place (see placeLabels)
      el.innerHTML = `<button type="button" class="shrine-btn area-btn" aria-label="${area}: ${members.length} shrines, move closer"><span class="shrine-mark" aria-hidden="true"></span></button><ul class="cluster-list" aria-label="${area}"></ul>`;
      el.querySelector(".area-btn").addEventListener("click", () => (members.includes(stopIdx) && mode === "europe" && !busy ? seeGround() : zoomToArea(base)));
    }
    if (members.length > 1) {
      const ul = el.querySelector("ul");
      members.forEach((i) => {
        const s = SHRINES[i], item = document.createElement("li"); item.dataset.i = i;
        item.innerHTML = `<button type="button" aria-label="${s.place}: ${s.name}, open shrine"><span>${s.place}</span></button>`;
        item.querySelector("button").addEventListener("click", () => openShrine(i));
        item.addEventListener("pointerenter", () => hoverShrine(i, true));
        item.addEventListener("pointerleave", () => hoverShrine(i, false));
        ul.appendChild(item);
      });
    }
    shrineLayer.appendChild(el);
    const own = [];
    // recordings of one site share a cross even from close by, their names one below the other
    const sites = new Map();
    if (members.length > 1) for (const i of members) { const k = SHRINES[i].site || SHRINES[i].place; sites.set(k, [...(sites.get(k) || []), i]); }
    for (const here of sites.values()) {
      const i = here[0], b = bases[i], t = b.clone().setY(b.y + STEM), e = document.createElement("div");
      e.className = "shrine solo off";
      if ((e._left = SHRINES[i].side === "left")) e.classList.add("always");
      e.innerHTML = here.map((k, n) => `<button type="button" class="shrine-btn${n ? " beside" : ""}" style="--n:${n}" aria-label="${SHRINES[k].place}: ${SHRINES[k].name}, open shrine">${n ? "" : '<span class="shrine-mark" aria-hidden="true"></span>'}<span class="shrine-label">${SHRINES[k].place}</span></button>`).join("");
      e.querySelectorAll("button").forEach((btn, n) => {
        btn.addEventListener("click", () => openShrine(here[n]));
        btn.addEventListener("pointerenter", () => hoverShrine(here[n], true));
        btn.addEventListener("pointerleave", () => hoverShrine(here[n], false));
      });
      shrineLayer.appendChild(e);
      const st = new THREE.Line(new THREE.BufferGeometry().setFromPoints([b, t]), lineMat), rg = ringLine(b.x, b.z, 3.2, eu.heightAt);
      st.visible = rg.visible = false; euGroup.add(st, rg);
      own.push({ el: e, top: t, i, here, geo: [st, rg] });
    }
    markers.push({ el, top, own, geo: [stem, ring] });
    members.forEach((i) => { shrineObjs[i].el = el; shrineObjs[i].base = base; shrineObjs[i].inArea = members.length > 1; });
  }
  shrineLayer.appendChild(detMark);
  shrineLayer.appendChild(stopMark);
  shrineLayer.appendChild(radioMark);
  showHeard(); buildNames();
}
function closeCluster() {}   // area lists stay open now
// the mark of an area: a click descends toward it until its recordings stand apart, each at its place
async function zoomToArea(base) {
  if (busy || mode !== "europe") return;
  busy = true;
  if (!euCam) euCam = { p: camera.position.clone(), t: controls.target.clone() };
  stopIdx = -1; showLinks();
  const g = base.clone().setY(base.y * VMIN), AREA_DIST = 150;
  const d0 = camera.position.distanceTo(controls.target), travel = controls.target.distanceTo(g);
  await zoomTo(g.clone().add(STEEP.clone().multiplyScalar(AREA_DIST)), g, 2600 + 1500 * Math.abs(Math.log(d0 / AREA_DIST)) + Math.min(2600, travel * 6));
  busy = false; showLinks();
}
const indexBox = $(".hud-index");
// the places as a list, closed at first: their names stand on the map
const indexHead = $("#index-head");
const foldIndex = (open) => { indexBox.classList.toggle("open", open); indexHead.setAttribute("aria-expanded", String(open)); };
foldIndex(indexBox.classList.contains("open"));
indexHead.addEventListener("click", () => foldIndex(!indexBox.classList.contains("open")));
function hoverShrine(idx, on) {
  const o = shrineObjs[idx]; if (!o) return;
  o.li.classList.toggle("hover", on);
  for (const m of markers) {
    if (m.el === o.el) {
      m.el.classList.toggle("hover", on);
      m.el.querySelectorAll(".cluster-list li").forEach((li) => li.classList.toggle("hover", on && +li.dataset.i === idx));
    }
    for (const x of m.own) if (x.here.length === 1 && x.i === idx) x.el.classList.toggle("hover", on);
  }
}
/* ───────────── the pilgrim way ─────────────
   From S-01 in the south-west to the last shrine in the north-east (assets/route.json, made by
   tools/route.py): a ribbon of light over the overview, dashed where a ferry crosses the sea. It draws itself when one enters.
   On a pilgrimage, the way already walked up to the shrine shines a little brighter. */
const WAY = { legs: [], at: [0], km: 0, mesh: null };   // at[i]: km along the way at shrine i
const wayMat = new THREE.ShaderMaterial({
  uniforms: { uCurve: uniforms.uCurve, uCen: uniforms.uCen, uTime: uniforms.uTime, uForm: uniforms.uForm, uRes: { value: new THREE.Vector2(1, 1) },
              uWide: { value: isSmall ? 5 : 6.5 }, uTotal: { value: 1 }, uReveal: { value: 0 }, uWalk: { value: -1 }, uFlame: uniforms.uFlame, uAlbA: uniforms.uAlbA },
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute vec3 aPrev, aNext;
    attribute vec4 aWay;                     // side, length along the way, leg, sea
    uniform vec2 uRes; uniform float uWide;
    varying vec4 vWay; varying float vSee;
    ${BEND}
    vec4 clip(vec3 v) { return projectionMatrix * viewMatrix * vec4(bend((modelMatrix * vec4(v, 1.0)).xyz), 1.0); }
    void main(){
      vec4 a = clip(aPrev), b = clip(aNext), c = clip(position);
      vec2 d = (b.xy / max(b.w, 0.01) - a.xy / max(a.w, 0.01)) * uRes;
      d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
      c.xy += vec2(-d.y, d.x) * aWay.x * uWide / uRes * 2.0 * c.w;
      gl_Position = c; vWay = aWay;
      vSee = smoothstep(0.0, 0.06, facing(bend((modelMatrix * vec4(position, 1.0)).xyz)));
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uTotal, uReveal, uWalk, uForm, uAlbA; uniform vec3 uFlame;
    varying vec4 vWay; varying float vSee;
    void main(){
      float v = abs(vWay.x), at = vWay.y;
      float core = 1.0 - smoothstep(0.06, 0.2, v), glow = exp(-v * v * 6.0) * (1.0 - smoothstep(0.8, 1.0, v));
      float dash = mix(1.0, smoothstep(0.0, 0.18, abs(fract(at / 5.0) - 0.5) - 0.08), vWay.w);   // ferries: dashed
      float walked = step(vWay.z + 0.5, uWalk);
      float run = mod(uTime * 42.0, uTotal + 260.0) - 60.0, light = exp(-pow((at - run) / 26.0, 2.0));   // a light that wanders along
      float a = core * (0.62 + 0.38 * max(walked, light)) * dash + glow * (0.13 + 0.2 * walked + 0.5 * light) * mix(1.0, 0.7, vWay.w);
      float head = uReveal * (uTotal + 30.0) - at;
      a *= smoothstep(0.0, 30.0, head) * vSee * uForm * (1.0 - smoothstep(0.0, 0.45, uAlbA));
      if (a < 0.004) discard;
      gl_FragColor = vec4(mix(uFlame, vec3(1.0), core * 0.35), min(a, 1.0));
    }`,
});
fetch(TERRAIN + "../route.json?v=3").then((r) => r.json()).then((j) => { WAY.legs = j.legs; WAY.km = j.km; if (eu) buildWay(); }).catch(() => {});   // v=3: fourteen shrines; raise it whenever the way changes
function buildWay() {
  if (!WAY.legs.length || WAY.mesh) return;
  WAY.at = [0];
  for (const leg of WAY.legs) WAY.at.push(WAY.at[WAY.at.length - 1] + leg.km);
  // one ribbon for the whole way, as wide on the screen from near and far
  const pos = [], prev = [], next = [], way = [], ix = [];
  let along = 0;
  WAY.legs.forEach((leg, li) => {
    const P = leg.pts.map(([lat, lon, w]) => { const [x, z] = geoToWorld(lat, lon); return [x, w ? 0.3 : eu.heightAt(x, z) + 0.5, z, w ? 1 : 0]; });
    P.forEach((p, k) => {
      if (k) along += Math.hypot(p[0] - P[k - 1][0], p[2] - P[k - 1][2]);
      const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], n = pos.length / 3;
      for (const side of [-1, 1]) { pos.push(p[0], p[1], p[2]); prev.push(a[0], a[1], a[2]); next.push(b[0], b[1], b[2]); way.push(side, along, li, p[3]); }
      if (k) ix.push(n - 2, n - 1, n, n - 1, n + 1, n);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aPrev", new THREE.Float32BufferAttribute(prev, 3));
  g.setAttribute("aNext", new THREE.Float32BufferAttribute(next, 3)); g.setAttribute("aWay", new THREE.Float32BufferAttribute(way, 4)); g.setIndex(ix);
  wayMat.uniforms.uTotal.value = along;
  WAY.mesh = new THREE.Mesh(g, wayMat); WAY.mesh.frustumCulled = false; WAY.mesh.renderOrder = 2;
  euGroup.add(WAY.mesh);
  markWay(current);
}
function markWay(idx) { wayMat.uniforms.uWalk.value = PIL.on ? idx : -1; }   // the way walked so far, up to shrine idx: only on a pilgrimage
const fmtKm = (k) => (k < 10 ? k.toFixed(1) : Math.round(k).toLocaleString("en-US")) + " km";
function markActive(idx) {
  markWay(idx);
  for (const m of markers) {
    m.el.classList.toggle("active", idx >= 0 && shrineObjs[idx].el === m.el);
    for (const o of m.own) o.el.classList.toggle("active", o.here.includes(idx));
    m.el.querySelectorAll(".cluster-list li").forEach((li) => li.classList.toggle("active", +li.dataset.i === idx));
  }
  shrineObjs.forEach((x, i) => x.li.classList.toggle("active", i === idx));
}

const tmp = new THREE.Vector3();
const STEM = 52;   // how high a shrine's marker stands above the ground of the overview
// an area splits into its recordings as soon as they would stand this far apart on screen
const SPLIT_PX = 24;
const scr = new THREE.Vector3();
function apart(own) {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  const pts = own.map((o) => { scr.copy(o.top); scr.y *= euGroup.scale.y; bendV(scr).project(camera); return [scr.x * w / 2, scr.y * h / 2]; });
  let d = Infinity;
  for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) d = Math.min(d, Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]));
  return d;
}
// The overview's relief is strongly exaggerated, which reads well from afar but turns hills into
// spikes close up. Near the ground it eases off, down to the scale of the detail terrains.
const VMIN = 0.06;
const VMAX = 0.5;   // relief at the start view, as a share of the stored exaggeration
const vertAt = (d) => VMIN + (VMAX - VMIN) * sstep(Math.log(76), Math.log(700), Math.log(Math.max(d, 1)));
const groundOf = (o) => o.own.clone().setY(o.own.y * VMIN);     // a shrine's own place (not its area's) as seen from close by
// the globe's bend (see BEND) for things placed from here, and whether the globe itself hides them
function bendV(v) {
  const R = GLOBE.radius, c = uniforms.uCen.value, qx = v.x - c.x, qz = v.z - c.y, d = Math.hypot(qx, qz), a = Math.min(3, d / R), r = R + v.y;
  const f = d > 1e-4 ? r * Math.sin(a) / d : 0;
  return v.set(c.x + qx * f, r * Math.cos(a) - R, c.y + qz * f);
}
const ray = new THREE.Vector3(), mid = new THREE.Vector3();
function behindGlobe(v) {
  const R = GLOBE.radius, c = uniforms.uCen.value;
  ray.subVectors(v, camera.position); mid.set(c.x, -R, c.y).sub(camera.position);
  const k = ray.dot(mid) / ray.lengthSq();
  return k < 1 && k > 0 && mid.addScaledVector(ray, -k).lengthSq() < R * R * 0.998;
}
// a place seen at a very shallow angle, near the horizon of the globe
const up_ = new THREE.Vector3(), see = new THREE.Vector3();
function aslant(p) {
  const c = uniforms.uCen.value; bendV(up_.copy(p)); see.subVectors(camera.position, up_).normalize();
  up_.y += GLOBE.radius; up_.x -= c.x; up_.z -= c.y;
  return up_.normalize().dot(see) < 0.34;
}
function place(el, p, far) {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  tmp.copy(p);
  let hid = false;
  if (mode === "europe" && el !== detMark) { tmp.y *= euGroup.scale.y; hid = behindGlobe(bendV(tmp)); }
  tmp.project(camera);
  const vis = !hid && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
  el.style.transform = `translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
  el.classList.toggle("off", !vis);
  el.classList.toggle("far", far);
  // a name that would run off the edge changes to the other side of its cross
  const own = el.querySelector(el === detMark ? ":scope > .shrine-label" : ":scope > .shrine-btn > .shrine-label"), list = own ? null : el.querySelector(":scope > .cluster-list");
  if (vis && (own || list)) {
    const wide = (el._w ??= (own || list).offsetWidth), px = ((tmp.x + 1) / 2) * w;
    if (own) el.classList.toggle("left", !!el._left || px + 26 + wide > w); else el.classList.toggle("right", px - 20 - wide < 0);
  }
}
function placeLabels() {
  if (mode === "detail") {
    for (const m of markers) { m.el.classList.add("off"); for (const o of m.own) o.el.classList.add("off"); }
    scanLink.classList.add("off"); radioMark.classList.add("off"); stopMark.classList.add("off");
    for (const l of WX.labels) l.el.classList.add("off");
    for (const l of NAMES) l.el.classList.add("off");
    if (detTop) place(detMark, detTop, false);
    for (const m of sibMarks) place(m.el, m.top, false);
    return;
  }
  detMark.classList.add("off");
  stopMark.classList.add("off");
  if (stopIdx >= 0 && !scanLink.hidden) { place(scanLink, shrineObjs[stopIdx].own, false); if (camera.position.distanceTo(controls.target) > 240) scanLink.classList.add("off"); }
  else scanLink.classList.add("off");
  for (const m of markers) {
    const split = m.own.length > 0 && apart(m.own) > SPLIT_PX;
    if (split) m.el.classList.add("off"); else place(m.el, m.top, false);
    // an area of many shrines: at a stop only the place one stands at, else the area, with its places once near
    const at = m.el.classList.contains("many") && !split && stopIdx >= 0 ? m.own.find((o) => o.here.includes(stopIdx)) : null;
    if (at) m.el.classList.add("off");
    m.el.classList.toggle("near", !at && camera.position.distanceTo(controls.target) < 240);
    for (const o of m.own) { const on = split || o === at; if (on) place(o.el, o.top, false); else o.el.classList.add("off"); o.geo.forEach((g) => (g.visible = on)); }
    m.geo.forEach((g) => (g.visible = !split && !at));
  }
  if (radio.on && radio.top) place(radioMark, radio.top, false); else radioMark.classList.add("off");
  for (const l of WX.labels) { place(l.el, l.p, false); if (!WX.on || aslant(l.p) || tmp.y > 1 - 230 / stage.clientHeight || (phone() && tmp.y < -1 + 300 / stage.clientHeight)) l.el.classList.add("off"); }   // none crowded along the horizon or under the menu
  const far = camera.position.distanceTo(controls.target);
  for (const l of NAMES) { place(l.el, l.p, false); if (far < l.near || far > l.far || WX.on || (alb.on && (tmp.y < -1 + 360 / stage.clientHeight || Math.abs(tmp.x) > 1 - 180 / stage.clientWidth))) l.el.classList.add("off"); }
}
/* a few quiet names, as on old maps: seas in slanted letters, and what one passes on the way */
const NAMES = [];
const PLACES = [   // name, latitude, longitude, shown between these distances of the camera, water
  ["Atlantic Ocean", 59.7, -14.5, 380, 9999, 1], ["Norwegian Sea", 65.3, 1.5, 380, 9999, 1], ["North Sea", 56.3, 2.6, 260, 9999, 1],
  ["Baltic Sea", 56.6, 18.7, 260, 9999, 1], ["Gulf of Bothnia", 61.9, 19.6, 260, 9999, 1], ["Iceland", 64.8, -18.4, 380, 9999, 0],
  ["Bay of Biscay", 45.6, -5, 380, 9999, 1], ["The Alps", 46.6, 9.6, 380, 9999, 0],
  ["Irish Sea", 53.75, -4.9, 120, 700, 1], ["Celtic Sea", 50.7, -7.6, 120, 1000, 1], ["Skagerrak", 57.9, 8.9, 120, 700, 1], ["Shetland", 60.75, -1.2, 120, 1000, 0],
  ["Wadden Sea", 54.05, 7.6, 60, 420, 1], ["Dogger Bank", 54.75, 2.4, 60, 420, 1], ["Vänern", 58.95, 13.4, 60, 420, 1], ["Wicklow Mountains", 53.05, -6.35, 40, 330, 0],
  ["Femunden", 62.2, 11.86, 20, 190, 1], ["Rogen", 62.34, 12.45, 20, 140, 1],
];
function buildNames() {
  for (const [name, lat, lon, near, far, water] of PLACES) {
    if (isSmall && (lat < 50 || (flat() && lat > 65))) continue;   // there the phone has its buttons and its menu
    const el = document.createElement("span"), [x, z] = geoToWorld(lat, lon), core = Math.abs(x) < eu.W / 2 && Math.abs(z) < eu.D / 2;
    el.className = "place" + (water ? " water" : "") + (far > 9000 ? " wide" : ""); el.setAttribute("aria-hidden", "true"); el.textContent = name;
    shrineLayer.prepend(el);
    NAMES.push({ el, near, far, p: new THREE.Vector3(x, water || !core ? 0.5 : eu.heightAt(x, z) + 1, z) });
  }
}

/* ───────────── camera flights ───────────── */
let flight = null;
function flyTo(target, distance = 86, elev = 0.6, dur = 2200) {
  const dir = new THREE.Vector3().subVectors(camera.position, controls.target).setY(0).normalize();
  if (!isFinite(dir.x) || dir.lengthSq() < 0.5) dir.set(0, 0, 1);
  const endPos = target.clone().add(dir.multiplyScalar(distance * Math.cos(elev))).setY(target.y + distance * Math.sin(elev));
  flight = {
    t0: performance.now(), dur: reduceMotion ? 1 : dur,
    p0: camera.position.clone(), p1: endPos,
    c0: controls.target.clone(), c1: target.clone(),
  };
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ───────────── arriving at a shrine, entering its scan, and back ─────────────
   Two deliberate steps. Opening a shrine flies down to a stop above its place on the overview,
   as close as the overview's finest data carries; the recording can be heard from there. A link
   then leads into the LIDAR scan of the ground itself: the overview dissolves into points and the
   scan forms. No attempt is made to blend the two, their scales are too far apart. */
// camera at a stop: 45° above the ground, far enough to see roughly 80 km around the shrine
const STEEP = new THREE.Vector3(0, 0.7071, 0.7071).normalize()   // north up;
const STOP = STEEP.clone().multiplyScalar(84);
const detUniforms = {
  uCurve: { value: 0 },
  uSpan: { value: DETAIL.world }, uDrift: { value: 6 }, uFar: { value: 6000 }, uForm: { value: 0 },
  uDim: { value: 1 }, uScale: { value: 1 }, uRise: { value: 0 }, uSoft: { value: 0 }, uHoleA: { value: 0 }, uCovOn: { value: 0 }, uHalfN: { value: 1e9 }, uLodR: { value: 0 },
  uFocus: { value: new THREE.Vector3(9999, 0, 9999) }, uSolid: { value: 0 }, uSize: { value: 1 }, uDrop: { value: 0.04 }, uTempOn: { value: 0 },
  uOpenA: { value: 0 }, uOpenR: { value: 0 }, uOpenC: { value: new THREE.Vector2() },
};
const detMat = pointMat.clone();
detMat.uniforms = { ...uniforms, ...detUniforms };   // time, level and size are shared with the overview
const detLineMat = lineMat.clone();
const detFaintMat = lineMat.clone();
let detBase = null, detSpin = [], detSurface = null;
let stopIdx = -1;                      // the shrine the overview has stopped above, or -1

function clearDetail() {
  for (const c of [...detGroup.children]) {
    detGroup.remove(c); c.geometry.dispose();
    if (c.userData.own) { c.material.uniforms.uTex.value.dispose(); c.material.dispose(); }
  }
  det = null; detSurface = null; detTop = null; detBase = null; detSpin = []; detGlyph = [];
  clearSibs();
}

// The shrine inside its scan: a beam of light rising from the place of the recording.
const beamUniforms = { uA: { value: 0 }, uTime: uniforms.uTime, uLevel: uniforms.uLevel, uListen: uniforms.uListen };
const beamMat = new THREE.ShaderMaterial({
  uniforms: beamUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute float aGain;
    varying float vH, vGain, vEdge;
    void main(){
      vH = uv.y; vGain = aGain;
      vec3 n = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vEdge = abs(dot(n, normalize(-mv.xyz)));        // brightest where the shaft is seen through its middle
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uA, uTime, uLevel, uListen;
    varying float vH, vGain, vEdge;
    void main(){
      float fall = pow(1.0 - vH, 1.7);
      float breathe = 0.9 + 0.35 * uListen;
      float a = vGain * fall * pow(vEdge, 1.4) * breathe * uA;
      gl_FragColor = vec4(mix(vec3(1.0, 0.96, 0.90), vec3(1.0, 0.90, 0.74), uListen) * a, a);
    }`,
});
// the other shrines on the same ground: a quieter, cooler light that keeps still with the sound
const beamQuietMat = beamMat.clone();
beamQuietMat.uniforms = { uA: beamUniforms.uA, uTime: uniforms.uTime, uLevel: { value: 0 }, uListen: { value: 0 } };
beamQuietMat.fragmentShader = beamMat.fragmentShader
  .replace("float breathe = 0.9 + 0.35 * uListen;", "float breathe = 0.72;")
  .replace("mix(vec3(1.0, 0.96, 0.90), vec3(1.0, 0.90, 0.74), uListen)", "vec3(0.66, 0.76, 0.74)");
const BEAM_H = 120;
function shrineGlyph(b, hAt, quiet) {
  const mat = quiet ? beamQuietMat : beamMat;
  const out = [];
  // three nested shafts: a bright core, a body, a wide faint halo
  for (const [r0, r1, gain] of [[0.5, 0.9, 1.3], [1.4, 3.4, 0.55], [3.2, 10, 0.2]]) {
    const g = new THREE.CylinderGeometry(r1, r0, BEAM_H, 40, 1, true);
    g.translate(0, BEAM_H / 2, 0);
    g.setAttribute("aGain", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(gain), 1));
    const m = new THREE.Mesh(g, mat);
    m.position.copy(b); m.renderOrder = 5;
    out.push(m);
  }
  // where it stands: one firm ring and a pool of light on the ground
  const ring = [];
  for (let a = 0; a <= 64; a++) { const t = (a / 64) * Math.PI * 2, x = b.x + Math.cos(t) * 3.4, z = b.z + Math.sin(t) * 3.4; ring.push(new THREE.Vector3(x, hAt(x, z) + 0.35, z)); }
  out.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), detLineMat));
  const pool = new THREE.CircleGeometry(6.5, 48);
  pool.rotateX(-Math.PI / 2);
  const uvp = pool.attributes.uv, gp = new Float32Array(uvp.count), np = pool.attributes.normal;
  for (let i = 0; i < uvp.count; i++) { const d = Math.hypot(uvp.getX(i) - 0.5, uvp.getY(i) - 0.5) * 2; gp[i] = 0.5 * (1 - d) * (1 - d); uvp.setY(i, 0); }
  pool.setAttribute("aGain", new THREE.BufferAttribute(gp, 1));
  const pm = new THREE.Mesh(pool, mat);
  pm.position.set(b.x, b.y + 0.5, b.z); pm.renderOrder = 4;
  out.push(pm);
  return out;
}

function buildDetail(idx, img) {
  const s = SHRINES[idx];
  clearDetail();
  const rel = DETAIL.relief * (s.relief ?? 1);
  // a solid scan keeps a thinner cloud: it only shows while the ground assembles, and for the water
  // dense: every pixel of the scan becomes a point (on phones every second one)
  // water "still": lakes that only sparkle, instead of water that drifts like the sea
  const still = s.water === "still";
  det = makeCloud(img, { world: DETAIL.world, relief: rel, keepLand: s.solid ? 0.7 : s.dense ? 0.72 : 0.92, keepSea: 0.085, keepLake: s.solid ? 0.9 : still ? 0.22 : undefined,
    asSea: !still, streams: !!s.streams, hard: true, walls: !!s.walls, norm: 0.5, mat: detMat, stride: s.solid ? (isSmall ? 4 : 3) : s.dense ? (isSmall ? 2 : 1) : undefined, capShare: s.dense ? 1 : undefined });
  detSurface = s.solid ? makeSurface(img, { world: DETAIL.world, relief: rel, stride: isSmall ? 4 : 2 }) : null;
  detUniforms.uSolid.value = 0;
  // dense scans: finer points and a little dimmer, so the ground stays airy rather than a white sheet
  detUniforms.uSize.value = uniforms.uSize.value * (s.dense ? 0.95 : 1);
  detUniforms.uDrop.value = s.dense ? 0.03 : 0.04;
  detUniforms.uDim.value = s.dense ? 0.82 : 1;
  detGroup.add(det.points);
  if (detSurface) { detSurface.renderOrder = -1; detGroup.add(detSurface); }
  buildScanWay(idx, img);
  placeInScan(idx);
}
/* the way inside a scan: it comes in from the side of the previous station, passes every shrine on
   this ground in their order, and leaves towards the next one, always from edge to edge. It is found like a footpath: around
   the water, the cheapest course across the ground, made to wander by a gentle field of costs. */
const scanWayMat = new THREE.MeshBasicMaterial({ color: 0xf3efe6, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
scanWayMat.onBeforeCompile = (sh) => {
  for (const k of ["uOpenA", "uOpenR", "uOpenC"]) sh.uniforms[k] = detUniforms[k];
  sh.vertexShader = sh.vertexShader.replace("void main() {", "varying vec3 vAt;\nvoid main() {\nvAt = position;");
  sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying vec3 vAt;\n" + OPEN + "\nvoid main() {").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= mix(1.0, openLight(vAt.xz, vAt.y), uOpenA);");
};
function bearing(a, b) {   // direction from shrine a to shrine b on the scan (x east, z south)
  const la = (SHRINES[a].geo[0] + SHRINES[b].geo[0]) / 2 * Math.PI / 180;
  const dx = (SHRINES[b].geo[1] - SHRINES[a].geo[1]) * Math.cos(la), dz = -(SHRINES[b].geo[0] - SHRINES[a].geo[0]);
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}
function buildScanWay(idx, img) {
  const ground = SHRINES.map((_, i) => i).filter((i) => terrainOf(i) === terrainOf(idx) && hasScan(i));
  const GW = 180, GH = Math.max(8, Math.round(GW * det.D / det.W));
  const cv = document.createElement("canvas"); cv.width = GW; cv.height = GH;
  const c = cv.getContext("2d", { willReadFrequently: true }); c.imageSmoothingEnabled = false; c.drawImage(img, 0, 0, GW, GH);
  const px = c.getImageData(0, 0, GW, GH).data;
  let seed = 7 + ground[0] * 131;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const waves = Array.from({ length: 7 }, () => [rnd() * 6.28, rnd() * 6.28, 1.5 + rnd() * 6, 1.5 + rnd() * 6]);
  const cost = new Float32Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const r = px[(y * GW + x) * 4];
    let n = 0;
    for (const [a, b, fx, fy] of waves) n += Math.sin((x / GW) * fx * 6.28 + a) * Math.sin((y / GH) * fy * 6.28 + b);
    const base = r === 3 ? 60 : r <= 1 ? 80 : r === 2 ? 10 : 1;   // outside the scan, or its thinning edge · sea and lakes · rivers · land
    cost[y * GW + x] = base * (1 + 2.2 * Math.pow(n / 7 + 0.5, 2));
  }
  const toCell = (v) => [Math.max(0, Math.min(GW - 1, Math.round((v.x / det.W + 0.5) * GW))), Math.max(0, Math.min(GH - 1, Math.round((v.z / det.D + 0.5) * GH)))];
  const toWorld = (x, y) => new THREE.Vector3((x / GW - 0.5) * det.W, 0, (y / GH - 0.5) * det.D);
  // where the way enters or leaves: the edge of the scan in the direction of the other station, on dry ground
  const edge = (from, dir) => {
    const [x0, y0] = toCell(spotIn(from));
    let t = 0;
    while (true) { const x = x0 + dir[0] * (t + 1), y = y0 + dir[1] * (t + 1); if (x < 1 || y < 1 || x > GW - 2 || y > GH - 2) break; t++; }
    for (let k = t; k > 0; k--) { const x = Math.round(x0 + dir[0] * k), y = Math.round(y0 + dir[1] * k); if (cost[y * GW + x] < 40) return [x, y]; }
    return [Math.round(x0 + dir[0] * t), Math.round(y0 + dir[1] * t)];
  };
  // the way always runs from edge to edge: at the start of the way it comes from the side away from
  // the next station, at its end it goes on, away from the previous one
  const first = ground[0], last = ground[ground.length - 1], N = SHRINES.length;
  const back = (d) => [-d[0], -d[1]];
  const inDir = first > 0 ? bearing(first, first - 1) : last < N - 1 ? back(bearing(first, last + 1)) : [0, 1];
  const outDir = last < N - 1 ? bearing(last, last + 1) : first > 0 ? back(bearing(last, first - 1)) : [0, -1];
  // if the edge in that direction lies across the water, turn the direction step by step until the way
  // can reach a real edge of the map over dry ground
  const toEdge = (from, dir) => {
    const [x0, y0] = toCell(spotIn(from));
    let best = null, bd = -1;
    for (const a of [0, 25, -25, 50, -50, 75, -75, 100, -100, 130, -130]) {
      const r = (a * Math.PI) / 180, d = [dir[0] * Math.cos(r) - dir[1] * Math.sin(r), dir[0] * Math.sin(r) + dir[1] * Math.cos(r)];
      const p = edge(from, d), dist = Math.hypot(p[0] - x0, p[1] - y0);
      const atRim = p[0] <= 3 || p[1] <= 3 || p[0] >= GW - 4 || p[1] >= GH - 4;
      if (atRim) return p;
      if (dist > bd) { bd = dist; best = p; }
    }
    return best;
  };
  const stops = [toEdge(first, inDir)];
  for (const i of ground) stops.push(toCell(spotIn(i)));
  stops.push(toEdge(last, outDir));
  // A* between consecutive stops
  const find = (a, b) => {
    const N = GW * GH, g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), shut = new Uint8Array(N);
    const heap = [], push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const s0 = a[1] * GW + a[0], t0 = b[1] * GW + b[0];
    g[s0] = 0; push(s0, 0);
    while (heap.length) {
      const [, i] = pop(); if (shut[i]) continue; shut[i] = 1; if (i === t0) break;
      const x = i % GW, y = (i / GW) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const j = ny * GW + nx, cj = j === t0 ? Math.min(cost[j], 80) : cost[j]; if (!isFinite(cj) || shut[j]) continue;
        const ng = g[i] + cj * (dx && dy ? 1.414 : 1);
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(j, ng + Math.hypot(nx - b[0], ny - b[1])); }
      }
    }
    const out = []; for (let i = t0; i >= 0; i = from[i]) { out.push([i % GW, (i / GW) | 0]); if (i === s0) break; }
    return out.reverse();
  };
  // a way led by hand: its points replace the stops (each moved onto the nearest dry ground)
  const hand = ground.map((i) => SHRINES[i].way).find(Boolean);
  if (hand) {
    const dry = ([x, y]) => {
      for (let r = 0; r < 25; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < GW && ny < GH && cost[ny * GW + nx] < 10) return [nx, ny];
      }
      return [x, y];
    };
    stops.length = 0;
    for (const q of hand) stops.push(typeof q === "string" ? toCell(spotIn(SHRINES.findIndex((o) => o.id === q))) : dry([Math.round(q[0] * (GW - 1)), Math.round(q[1] * (GH - 1))]));
  }
  let cells = [];
  for (let k = 0; k + 1 < stops.length; k++) { const part = find(stops[k], stops[k + 1]); cells = cells.concat(k ? part.slice(1) : part); }
  if (cells.length < 2) return;
  // smooth the steps of the grid into a footpath
  let P = cells.map(([x, y]) => toWorld(x, y));
  for (let pass = 0; pass < 3; pass++) {
    const Q = [P[0]];
    for (let k = 0; k + 1 < P.length; k++) { Q.push(P[k].clone().lerp(P[k + 1], 0.25), P[k].clone().lerp(P[k + 1], 0.75)); }
    Q.push(P[P.length - 1]); P = Q;
  }
  for (const v of P) v.y = det.heightAt(v.x, v.z) + 0.35;
  // a narrow ribbon on the ground (a line of one pixel is lost among the points)
  const w = 0.32, pos = [], ix = [];
  P.forEach((v, k) => {
    const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
    let nx = -(b.z - a.z), nz = b.x - a.x; const l = Math.hypot(nx, nz) || 1; nx *= w / l; nz *= w / l;
    pos.push(v.x + nx, v.y, v.z + nz, v.x - nx, v.y, v.z - nz);
    if (k) { const q = 2 * k; ix.push(q - 2, q - 1, q, q - 1, q + 1, q); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(ix);
  const way = new THREE.Mesh(geo, scanWayMat); way.renderOrder = 3;
  detGroup.add(way);
}
// several recordings can share one scan (terrain): the one playing stands as a beam of light,
// the others in a quieter light; a click on another one's cross opens its recording
const terrainOf = (i) => SHRINES[i].terrain || SHRINES[i].id.toLowerCase() + ".png";
const spotIn = (i) => {   // spot: [u, v] from the north-west corner; centre by default
  const [su, sv] = SHRINES[i].spot || [0.5, 0.5];
  const x = (su - 0.5) * det.W, z = (sv - 0.5) * det.D;
  return new THREE.Vector3(x, det.heightAt(x, z), z);
};
let detGlyph = [], sibMarks = [];
function clearSibs() { for (const m of sibMarks) m.el.remove(); sibMarks = []; }
function placeInScan(idx) {
  for (const o of detGlyph) { detGroup.remove(o); o.geometry.dispose(); }
  clearSibs();
  detBase = spotIn(idx);
  detTop = detBase.clone().setY(detBase.y + 9);
  detGlyph = shrineGlyph(detBase, det.heightAt);
  SHRINES.forEach((o, j) => {
    if (j === idx || terrainOf(j) !== terrainOf(idx)) return;
    const b = spotIn(j);
    detGlyph.push(...shrineGlyph(b, det.heightAt, true));   // the others on this ground: a quieter light
    const el = document.createElement("div");
    el.className = "shrine sib off" + (o.labelLow ? " low" : "");
    el.innerHTML = `<button type="button" class="shrine-btn" aria-label="${o.place}: ${o.name}, open shrine"><span class="shrine-mark" aria-hidden="true"></span><span class="shrine-label">${o.place}</span></button>`;
    el.querySelector("button").addEventListener("click", () => openShrine(j));
    shrineLayer.appendChild(el);
    sibMarks.push({ el, top: b.clone().setY(b.y + 9) });
  });
  detGroup.add(...detGlyph);
  detUniforms.uFocus.value.copy(detBase);
  detMark.classList.toggle("low", !!SHRINES[idx].labelLow);
  fillDetailFoot(idx);
}
// where the camera rests in a scan: the same steep view, looking toward `heading`
// (degrees, 0 = north, 270 = west), so that for example a coast can lie at the bottom of the picture
const SCAN_VIEW = { angle: 45, dist: 210 };   // camera in a scan: degrees above the ground, distance
const homeCam = (b, heading = 0, near = 1) => {
  const h = heading * Math.PI / 180, a = SCAN_VIEW.angle * Math.PI / 180, r = SCAN_VIEW.dist * (upright() ? 1 : near);
  return new THREE.Vector3(b.x - Math.sin(h) * Math.cos(a) * r, b.y + Math.sin(a) * r, b.z + Math.cos(h) * Math.cos(a) * r);
};
function setEuForm(v) {
  uniforms.uForm.value = v;
  lineMat.opacity = 0.6 * v; isoMat.opacity = 0.5 * v; isoMatBold.opacity = 0.8 * v;
  shrineLayer.style.opacity = mode === "europe" ? (v < 0.6 ? 0 : (v - 0.6) / 0.4) : 1;
}
function setDetForm(v) {
  detUniforms.uForm.value = v; detLineMat.opacity = 0.8 * v; beamUniforms.uA.value = v;
  detUniforms.uSolid.value = detSurface ? sstep(0.5, 1, v) : 0;   // a solid scan sets after its points have gathered
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// zoom at an even pace for the eye: the distance to the target changes exponentially
function zoomTo(p1, c1, dur, late) {
  return new Promise((res) => {
    const c0 = controls.target.clone(), o0 = camera.position.clone().sub(c0), o1 = p1.clone().sub(c1);
    LOD.ahead = o1.length() < 200 ? c1.clone() : null;
    flight = { zoom: true, t0: performance.now(), dur: reduceMotion ? 1 : dur, c0, c1: c1.clone(), late,
               l0: Math.log(o0.length()), l1: Math.log(o1.length()), n0: o0.normalize(), n1: o1.normalize(), res };
  });
}
const tween = (dur, fn) => new Promise((res) => {
  const t0 = performance.now();
  const step = () => { const k = reduceMotion ? 1 : Math.min(1, (performance.now() - t0) / dur); fn(k * k * (3 - 2 * k)); k < 1 ? requestAnimationFrame(step) : res(); };
  step();
});

// scans are fetched once and kept
const scans = new Map();
function scanOf(idx) {
  if (!scans.has(idx)) {
    const s = SHRINES[idx], img = new Image();
    const ready = new Promise((res) => { img.onload = () => res(true); img.onerror = () => res(false); });
    img.src = TERRAIN + (s.terrain || s.id.toLowerCase() + ".png") + "?v=7";   // v=7: the Tramore coast redrawn; v=6: S-04 to S-07, S-09 and S-10 stand on their own ground
    scans.set(idx, { img, ready });
  }
  return scans.get(idx);
}

// the two links into the scan: one in the panel, one at the shrine's place on the map
const scanBtn = document.createElement("button");
scanBtn.id = "scan-btn"; scanBtn.type = "button"; scanBtn.className = "u"; scanBtn.hidden = true;
const scanLink = document.createElement("button");
scanLink.type = "button"; scanLink.className = "scan-link u off"; scanLink.textContent = "See the ground";
// a shrine without a LIDAR scan (scan: false) has no detail view: the overview is its map
const hasScan = (idx) => idx >= 0 && SHRINES[idx].scan !== false;
function showLinks() {
  const atStop = mode === "europe" && stopIdx >= 0 && !busy && hasScan(stopIdx);
  scanBtn.hidden = !(atStop || mode === "detail");
  scanBtn.innerHTML = mode === "detail" ? '<span class="lbl-long">Back to the map</span><span class="lbl-short">Map</span>'
    : '<span class="lbl-long">See the ground</span><span class="lbl-short">Ground</span>';
  scanLink.hidden = !atStop;
  backBtn.hidden = mode !== "detail";
}

// step one: down to the stop above a shrine
async function flyToStop(idx) {
  const o = shrineObjs[idx], g = groundOf(o);
  if (stopIdx < 0 && !euCam) euCam = { p: camera.position.clone(), t: controls.target.clone() };
  stopIdx = -1; showLinks();
  if (hasScan(idx)) scanOf(idx);                          // the scan loads during the flight
  const d0 = camera.position.distanceTo(controls.target), travel = controls.target.distanceTo(g);
  await zoomTo(g.clone().add(STOP), g, 2600 + 1700 * Math.abs(Math.log(d0 / STOP.length())) + Math.min(2600, travel * 9));
  stopIdx = idx;
}

// between the map and a scan the picture goes dark for a moment: what has to be built is built behind it
const veil = (on) => { fadeEl.classList.toggle("on", on); if (on) shrineLayer.style.opacity = 0; return new Promise((r) => setTimeout(r, reduceMotion ? 0 : on ? 480 : 60)); };
// step two: into the scan
async function enterScan() {
  if (busy || mode !== "europe" || stopIdx < 0) return;
  busy = true; showLinks();
  if (!hasScan(stopIdx)) { busy = false; showLinks(); return; }
  const idx = stopIdx, sc = scanOf(idx);
  if (await sc.ready) {
    await veil(true);
    buildDetail(idx, sc.img);
    euGroup.visible = false; detGroup.visible = true;
    mode = "detail"; detIdx = idx;
    useView(det);
    controls.minDistance = 7; controls.maxDistance = 520;
    // look at a point between the shrine and the middle of the scan, so the land fills the picture
    const vt = detBase.clone().lerp(new THREE.Vector3(0, detBase.y, 0), 0.55);
    controls.target.copy(vt); camera.position.copy(homeCam(vt, SHRINES[idx].view, SHRINES[idx].near));
    document.body.classList.add("detail");
    // the scan assembles point by point where it lies; the camera does not move
    setEuForm(0); setDetForm(0);
    veil(false);
    await tween(SHRINES[idx].solid ? 2600 : 1500, (k) => setDetForm(k));
  }
  busy = false; showLinks();
}

// out of the scan: back to the stop above the shrine, or all the way up
async function leaveScan(up) {
  if (busy || mode !== "detail") return;
  busy = true;
  const idx = detIdx, g = groundOf(shrineObjs[idx]);
  await veil(true);
  clearDetail();
  detGroup.visible = false; euGroup.visible = true;
  mode = "europe"; detIdx = -1; stopIdx = idx;
  useView(eu);
  controls.minDistance = 10; controls.maxDistance = maxDist();
  controls.target.copy(g); camera.position.copy(g).add(STOP);
  document.body.classList.remove("detail");
  setPanelMin(phone());
  setEuForm(1);
  await veil(false);
  showLinks();
  if (up) await riseFromStop();
  busy = false; showLinks();
}
async function riseFromStop() {
  const home = euCam || { p: startPos(), t: START.target.clone() };
  stopIdx = -1; euCam = null; showLinks();
  await zoomTo(home.p, home.t, 7500, true);
}

// from one scan straight to another: the ground dissolves and forms again
async function exchange(idx) {
  const sc = scanOf(idx);
  if (await sc.ready) {
    await veil(true);
    buildDetail(idx, sc.img);
    detIdx = idx; shrineLayer.style.opacity = 1; veil(false);
    useView(det);
    // look at a point between the shrine and the middle of the scan, so the land fills the picture
    const vt = detBase.clone().lerp(new THREE.Vector3(0, detBase.y, 0), 0.55);
    controls.target.copy(vt); camera.position.copy(homeCam(vt, SHRINES[idx].view, SHRINES[idx].near));
    setDetForm(0);
    await tween(SHRINES[idx].solid ? 2600 : 1500, (k) => setDetForm(k));
  }
}

/* ───────────── panel + player ───────────── */
const panel = $("#panel");
const audio = $("#audio");
let current = -1;

// a descent or ascent over the overview may be cut short: whoever taps another shrine, or closes this
// one, does not have to wait for the camera to arrive (the abandoned flight simply never reports back)
function cutFlight() {
  if (!busy || !flight || journey || mode !== "europe") return;
  if (stopIdx < 0 && !euCam) euCam = { p: startPos(), t: START.target.clone() };   // it was on its way home
  flight = null; busy = false;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function factLine(s) {   // when, in which weather and with what, in plain sentences
  const has = (t) => t && t !== "—", d = /(\d{4})-(\d\d)-(\d\d)/.exec(s.date || "");
  const when = [d ? `${+d[3]} ${MONTHS[+d[2] - 1]} ${d[1]}` : s.date, has(s.time) && s.time.replace(/^~\s*/, "about ")].filter(has).join(", ");
  return [when, [s.temp, s.weather, s.wind].filter(has).join(", "), has(s.rig) && s.rig.replace(/ · /g, ", ")].filter(Boolean).map((t) => t + ".").join(" ");
}
function openShrine(idx, direct, fromPilgrimage) {
  if (!entered) return;
  if (PIL.on && !fromPilgrimage) { if (idx !== current) { player.unlock(); pilgrimJump(idx); } return; }
  if (!fromPilgrimage && idx !== current) cutFlight();
  if (busy || (mode === "detail" && idx === detIdx)) return;
  // at the stop above this shrine, its cross leads straight into the LIDAR scan
  if (mode === "europe" && idx === stopIdx && current === idx) { if (hasScan(idx)) seeGround(); return; }
  if (window.AetherRadio && window.AetherRadio.on()) window.AetherRadio.stop(true);
  const o = shrineObjs[idx];
  const s = o.s;
  current = idx; busy = true;
  markActive(idx);
  if (phone()) { foldIndex(false); if (panel.hidden) setPanelMin(true); }   // phones: the small player, the land keeps the room
  for (const m of markers) closeCluster(m.el);
  detMark.querySelector(".shrine-label").textContent = s.place;

  const go = direct && mode === "europe" ? (async () => { stopIdx = idx; euCam = { p: startPos(), t: START.target.clone() }; if (hasScan(idx)) await scanOf(idx).ready; })()   // the pilgrimage arrives on the ground already
    : mode === "europe" ? flyToStop(idx)
    : det && terrainOf(idx) === terrainOf(detIdx) ? (async () => { placeInScan(idx); detIdx = idx; })()   // another recording on the same ground
    : hasScan(idx) ? exchange(idx)
    : (async () => { busy = false; await leaveScan(false); busy = true; await flyToStop(idx); })();   // from a scan to a shrine without one
  go.then(() => { busy = false; showLinks(); });

  $("#p-id").textContent = s.place;
  $("#p-name").textContent = s.name;
  $("#p-region").textContent = s.region;
  $("#d-date").textContent = s.date;
  $("#d-time").textContent = s.time;
  $("#d-temp").textContent = s.temp;
  $("#d-weather").textContent = s.weather;
  $("#d-wind").textContent = s.wind;
  $("#d-coords").textContent = s.coords;
  $("#d-way").textContent = WAY.legs.length ? `${idx === 0 ? "the start" : idx === SHRINES.length - 1 ? "the end" : "station " + (idx + 1)} · ${fmtKm(WAY.at[idx] || 0)} of ${fmtKm(WAY.km)}` : "—";
  fillNow(idx);
  $("#d-line").textContent = factLine(s);
  $("#d-rig").textContent = s.rig;
  prayerOf = s; renderPrayer();
  $(".prayer").hidden = !(s.prayer || []).length;
  reopen.textContent = (s.prayer || []).length ? "Prayer" : "About this recording";
  if ($(".prayer").hidden) showPrayer(false);
  renderNotes(s);
  for (const [dt, dd] of [["#d-rig-label", "#d-rig"], ["#d-temp-label", "#d-temp"], ["#d-weather-label", "#d-weather"], ["#d-wind-label", "#d-wind"]])
    $(dt).hidden = $(dd).hidden = !$(dd).textContent || $(dd).textContent === "—";

  if (!(PIL.on && player.current() === s && player.isPlaying())) player.load(s);
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden) sizeSpectro();
  requestAnimationFrame(() => panel.classList.add("open"));
  document.body.classList.add("has-panel");
  $("#play").focus({ preventScroll: true });
}

// closing a shrine leads back up to Europe
function closePanel() {
  if (PIL.on) { setPanelMin(true); return; }   // the pilgrimage goes on: the panel only folds
  cutFlight();
  if (busy) return;
  player.pause();
  panel.classList.remove("open");
  document.body.classList.remove("has-panel", "listening");
  setTimeout(() => { if (!panel.classList.contains("open")) panel.hidden = true; }, 500);
  markActive(-1);
  current = -1;
  if (mode === "detail") leaveScan(true);
  else if (stopIdx >= 0 || euCam) { busy = true; riseFromStop().then(() => { busy = false; showLinks(); }); }
  showLinks();
}
$("#close").addEventListener("click", closePanel);
backBtn.addEventListener("click", () => leaveScan(false));
scanBtn.addEventListener("click", () => (mode === "detail" ? leaveScan(false) : seeGround()));
scanLink.addEventListener("click", () => seeGround());

// into the ground: it takes the whole screen and the panel folds to its name and the player;
// "Prayer" beneath it unfolds the prayer
async function seeGround() {
  if (busy || mode !== "europe" || stopIdx < 0) return;
  setPanelMin(true);
  await enterScan();
}
// below the player: on phones three small buttons (the prayer, the recording's data, the scan);
// prayer and data open as a sheet over the player. On wide screens only the scan button shows.
const actions = document.createElement("div");
actions.className = "p-actions";
actions.innerHTML = `<button type="button" class="u p-tab" data-sheet="prayer">Prayer</button><button type="button" class="u p-tab" data-sheet="notes" hidden>Notes</button><button type="button" class="u p-tab" data-sheet="info">Recording</button>`;
actions.appendChild(scanBtn);
panel.querySelector(".player").after(actions);
const reopen = document.createElement("button");
reopen.id = "reopen"; reopen.type = "button";
// under the folded player "Prayer" unfolds the prayer alone; a recording without one shows its details instead
function showPrayer(on) {
  document.body.classList.toggle("prayer-open", on);
  reopen.setAttribute("aria-expanded", String(on));
  if (on) panel.querySelector(".p-scroll").scrollTop = 0;
}
reopen.addEventListener("click", () => {
  if ($(".prayer").hidden) setPanelMin(false); else showPrayer(!document.body.classList.contains("prayer-open"));
});
actions.append(reopen);
const sheetClose = document.createElement("button");
sheetClose.type = "button"; sheetClose.className = "sheet-close u"; sheetClose.textContent = "Close ×";
panel.querySelector(".p-scroll").prepend(sheetClose);
function openSheet(which) {
  panel.classList.toggle("sheet-prayer", which === "prayer");
  panel.classList.toggle("sheet-notes", which === "notes");
  panel.classList.toggle("sheet-info", which === "info");
  actions.querySelectorAll(".p-tab").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.sheet === which)));
  if (which) { panel.querySelector(".p-scroll").scrollTop = 0; panel.scrollTop = 0; }
}
actions.querySelectorAll(".p-tab").forEach((b) => b.addEventListener("click", () => openSheet(panel.classList.contains("sheet-" + b.dataset.sheet) ? null : b.dataset.sheet)));
sheetClose.addEventListener("click", () => openSheet(null));
// field notes and photographs, from the archive; a photograph opens large on a click
const photoUrl = (p, w) => p.src ? `assets/photos/${p.src}-${w}.jpg` : `https://res.cloudinary.com/dainslgf8/image/upload/f_auto,q_auto,c_limit,w_${w}/${p.id}.jpg`;
const photoFull = $("#photo-full");
function renderNotes(s) {
  const has = !!((s.notes || []).length || (s.photos || []).length), pray = !!(s.prayer || []).length;
  $("#notes").hidden = !has;
  const tab = (n) => actions.querySelector(`[data-sheet="${n}"]`);
  tab("notes").hidden = !has; tab("prayer").hidden = !pray; actions.classList.toggle("has-notes", has && pray);
  if ((!has && panel.classList.contains("sheet-notes")) || (!pray && panel.classList.contains("sheet-prayer"))) openSheet(null);
  $("#p-notes").replaceChildren(...(s.notes || []).map((t) => { const p = document.createElement("p"); p.textContent = t; return p; }));
  $("#p-photos").replaceChildren(...(s.photos || []).map((p) => {
    const f = document.createElement("figure"), b = document.createElement("button"), i = new Image(), c = document.createElement("figcaption");
    b.type = "button"; b.setAttribute("aria-label", "Enlarge: " + p.alt);
    i.loading = "lazy"; i.decoding = "async"; i.width = p.w; i.height = p.h; i.alt = p.alt;
    i.onerror = () => f.remove();
    i.src = photoUrl(p, 900); c.textContent = p.cap || "";
    b.append(i); f.append(b, c);
    b.addEventListener("click", () => { const g = photoFull.querySelector("img"); g.alt = p.alt; g.src = photoUrl(p, 1800); photoFull.showModal(); });
    return f;
  }));
}
photoFull.addEventListener("click", () => photoFull.close());
photoFull.addEventListener("close", () => photoFull.querySelector("img").removeAttribute("src"));
shrineLayer.appendChild(scanLink);


/* Audio engine. Real recordings first; if the file can't be reached
   (offline, blocked host) a quiet generated placeholder takes over so the
   interface stays testable. */
const player = (() => {
  let ctx, analyser, master, fader, mediaNode, corsOK = false, mode = "file";
  let synth = null, synthStart = 0, synthOffset = 0, synthPlaying = false;
  const SYNTH_DUR = 360;
  let shrine = null, triedNoCors = false;
  const hooks = { state: null };
  const freq = new Uint8Array(1024);
  const wave = new Uint8Array(2048);

  const ui = {
    play: $("#play"), time: $("#t-now"), dur: $("#t-dur"), seek: $("#seek"),
    vol: $("#vol"), state: $("#p-state"), note: $("#p-note"),
  };

  function ensureCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    master = ctx.createGain();
    master.gain.value = +ui.vol.value;
    fader = ctx.createGain();            // fades in and out (the pilgrimage), apart from the volume
    analyser.connect(fader).connect(master).connect(ctx.destination);
  }

  function load(s) {
    stopSynth(true);
    shrine = s; mode = "file"; triedNoCors = false; synthOffset = 0;
    audio.pause();
    audio.crossOrigin = "anonymous";
    audio.src = s.src;
    audio.load();
    ui.note.hidden = true;
    setState("ready");
    render();
    if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({
      title: s.name, artist: "Daniel Aron de Jong", album: "Listening Shrines", artwork: [{ src: new URL("./home.jpg", import.meta.url).href, sizes: "1800x1800", type: "image/jpeg" }] });
  }
  // lock screen, headphones, watch
  if (navigator.mediaSession) for (const [a, f] of [["play", () => play()], ["pause", () => pause()], ["seekto", (d) => seek(d.seekTime)]]) try { navigator.mediaSession.setActionHandler(a, f); } catch (_) {}

  audio.addEventListener("error", () => {
    if (!shrine || mode !== "file") return;
    if (!triedNoCors && !mediaNode) {   // (once routed through the graph, a file without CORS would only be silent)
      // Host may not send CORS headers: retry without, spectrum disabled.
      triedNoCors = true;
      audio.removeAttribute("crossorigin");
      audio.src = shrine.src;
      audio.load();
      return;
    }
    mode = "synth";
    ui.note.hidden = false;
    setState("ready");
    render();
  });
  audio.addEventListener("loadedmetadata", () => { corsOK = audio.crossOrigin === "anonymous"; if (ctx && !audio.paused) routeFile(); render(); });   // play may have been pressed before the file answered
  audio.addEventListener("play", () => setState("playing"));
  audio.addEventListener("pause", () => setState("paused"));
  audio.addEventListener("ended", () => setState("ended"));

  function routeFile() {
    if (corsOK && !mediaNode) {
      mediaNode = ctx.createMediaElementSource(audio);
      mediaNode.connect(analyser);
      clearInterval(fadeTimer); audio.volume = 1;   // from now on the graph carries volume and fades
    }
  }

  async function play() {
    ensureCtx();
    if (ctx.state !== "running") await ctx.resume();   // iOS also knows "interrupted" (a call, Siri)
    if (mode === "file") {
      routeFile();
      try { await audio.play(); }
      catch (e) { if (mode === "file" && audio.error) { mode = "synth"; ui.note.hidden = false; startSynth(); } }
    } else startSynth();
  }
  function pause() {
    if (mode === "file") audio.pause(); else stopSynth();
  }
  function toggle() { if (isPlaying()) pause(); else play(); }
  function isPlaying() { return mode === "file" ? !audio.paused : synthPlaying; }
  function now() { return mode === "file" ? audio.currentTime : synthPlaying ? synthOffset + (ctx.currentTime - synthStart) : synthOffset; }
  function duration() { return mode === "file" ? (isFinite(audio.duration) ? audio.duration : 0) : SYNTH_DUR; }
  function seek(t) {
    if (mode === "file") { if (duration()) audio.currentTime = t; }
    else { const was = synthPlaying; stopSynth(); synthOffset = t; if (was) startSynth(); }
  }

  /* placeholder soundscape: wind + water + birds, all generated */
  function noiseBuffer() {
    const len = ctx.sampleRate * 4, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return b;
  }
  function startSynth() {
    ensureCtx();
    if (synthPlaying) return;
    const p = shrine.synth, out = ctx.createGain();
    out.gain.value = 0; out.connect(analyser);
    out.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.5);
    const nodes = [out]; const timers = [];
    const nb = noiseBuffer();
    // wind
    const wn = ctx.createBufferSource(); wn.buffer = nb; wn.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = 500; wf.Q.value = 0.5;
    const wg = ctx.createGain(); wg.gain.value = 0.25 + p.wind * 0.6;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 300;
    lfo.connect(lg).connect(wf.frequency); wn.connect(wf).connect(wg).connect(out); wn.start(); lfo.start();
    nodes.push(wn, lfo);
    // water lapping
    if (p.water > 0) {
      const tick = () => {
        const s = ctx.createBufferSource(); s.buffer = nb; const f = ctx.createBiquadFilter();
        f.type = "bandpass"; f.frequency.value = 600 + Math.random() * 1400; f.Q.value = 3;
        const g = ctx.createGain(); const t = ctx.currentTime;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p.water * (0.3 + Math.random() * 0.5), t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + Math.random() * 0.4);
        const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
        s.connect(f).connect(g).connect(pan).connect(out); s.start(t, Math.random() * 3, 1);
        timers.push(setTimeout(tick, 250 + Math.random() * 900));
      }; tick();
    }
    // birds
    if (p.birds > 0) {
      const chirp = () => {
        const t = ctx.currentTime, n = 2 + Math.floor(Math.random() * 5), base = p.tone * (1.5 + Math.random() * 2);
        const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1; pan.connect(out);
        for (let k = 0; k < n; k++) {
          const o = ctx.createOscillator(), g = ctx.createGain(), st = t + k * (0.09 + Math.random() * 0.07);
          o.frequency.setValueAtTime(base, st); o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.8), st + 0.07);
          g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.05 * p.birds, st + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.08);
          o.connect(g).connect(pan); o.start(st); o.stop(st + 0.1);
        }
        timers.push(setTimeout(chirp, (1200 + Math.random() * 5000) / (0.3 + p.birds)));
      }; chirp();
    }
    // insect drone
    if (p.drone) {
      [p.tone, p.tone * 1.013, p.tone * 2.01].forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
        const g = ctx.createGain(); g.gain.value = 0.012 * p.drone / (i + 1);
        o.connect(lp).connect(g).connect(out); o.start(); nodes.push(o);
      });
    }
    // bells
    if (p.bells) {
      const bell = () => {
        const t = ctx.currentTime, f0 = [392, 466, 523][Math.floor(Math.random() * 3)];
        [1, 2.0, 2.4, 3.0, 4.2].forEach((m, i) => {
          const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f0 * m;
          g.gain.setValueAtTime(0.03 * p.bells / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 7 - i);
          o.connect(g).connect(out); o.start(t); o.stop(t + 7);
        });
        timers.push(setTimeout(bell, 2600 + Math.random() * 1800));
      }; bell();
    }
    synth = { nodes, timers, out };
    synthStart = ctx.currentTime; synthPlaying = true; setState("playing");
  }
  function stopSynth(silent) {
    if (!synth) { synthPlaying = false; return; }
    synthOffset = now();
    synth.timers.forEach(clearTimeout);
    const { out, nodes } = synth; const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.4);
    setTimeout(() => nodes.forEach((n) => { try { n.stop ? n.stop() : n.disconnect(); } catch (_) {} }), 500);
    synth = null; synthPlaying = false;
    if (!silent) setState("paused");
  }

  function setState(st) {
    if (hooks.state) hooks.state(st);
    if (st === "playing" && !document.body.classList.contains("listening"))
      $(".p-scroll").scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });   // the prayer comes up under the player
    document.body.classList.toggle("listening", st === "playing");
    uniforms._listenTarget = st === "playing" ? 1 : 0;
    ui.play.setAttribute("aria-pressed", st === "playing");
    ui.play.setAttribute("aria-label", st === "playing" ? "Pause" : "Listen");
    ui.state.textContent = { ready: "standby", playing: "listening", paused: "paused", ended: "end of recording" }[st];
  }

  const fmt = (t) => {
    if (!isFinite(t) || t <= 0) return "00:00";
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  let scrubbing = false;
  function render() {
    const d = duration(), t = now();
    ui.time.textContent = fmt(t);
    ui.dur.textContent = d ? fmt(d) : "--:--";
    if (!scrubbing) ui.seek.value = d ? (t / d) * 1000 : 0;
    ui.seek.style.setProperty("--p", `${d ? (t / d) * 100 : 0}%`);
  }
  ui.play.addEventListener("click", toggle);
  ui.seek.addEventListener("input", () => { scrubbing = true; ui.time.textContent = fmt((ui.seek.value / 1000) * duration()); });
  ui.seek.addEventListener("change", () => { seek((ui.seek.value / 1000) * duration()); scrubbing = false; });
  ui.vol.addEventListener("input", () => { if (master) master.gain.value = +ui.vol.value; audio.volume = mode === "file" && !mediaNode ? +ui.vol.value : 1; });

  function level() {
    if (!analyser || !isPlaying()) return 0;
    if (mode === "file" && !mediaNode) return 0.08 + 0.04 * Math.sin(performance.now() / 600);
    analyser.getByteTimeDomainData(wave);
    let sum = 0; for (let i = 0; i < wave.length; i++) { const v = (wave[i] - 128) / 128; sum += v * v; }
    return Math.min(1, Math.sqrt(sum / wave.length) * 4);
  }
  function spectrum() {
    if (!analyser || !isPlaying() || (mode === "file" && !mediaNode)) return null;
    analyser.getByteFrequencyData(freq);
    return freq;
  }
  // called from a click: lets later playback start without one (the pilgrimage plays on by itself)
  function unlock() {
    ensureCtx(); if (ctx.state !== "running") ctx.resume();
    if (mode !== "file" || !audio.src) return;
    const was = !audio.paused;
    const p = audio.play(); if (p && p.catch) p.catch(() => {});
    if (!was) audio.pause();
  }
  // fade to a level over sec seconds (through the audio graph; without it, through the element's volume)
  let fadeTimer = 0;
  function fade(to, sec = 0) {
    ensureCtx();
    const t = ctx.currentTime;
    fader.gain.cancelScheduledValues(t); fader.gain.setValueAtTime(fader.gain.value, t); fader.gain.linearRampToValueAtTime(to, t + Math.max(0.01, sec));
    clearInterval(fadeTimer);
    if (mediaNode) audio.volume = 1;   // routed through the audio graph: the fader alone sets the level
    else if (mode === "file") {
      const from = audio.volume, end = +ui.vol.value * to, t0 = performance.now();
      fadeTimer = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / (sec * 1000 || 1)); audio.volume = from + (end - from) * k; if (k >= 1) clearInterval(fadeTimer); }, 50);
    }
  }
  const current = () => shrine;
  return { load, toggle, play, pause, render, level, spectrum, isPlaying, now, duration, unlock, hooks, fade, current, get ctx() { return ctx; } };
})();

/* spectrogram — a scrolling time/frequency image of what is playing */
const spec = $("#spectro");
const sx = spec.getContext("2d");
// quiet to loud: night, deep water, lichen, ivory (the colours of the page)
const SPEC = (() => {
  const stops = [[0, 11, 17, 23], [0.22, 24, 62, 84], [0.45, 62, 122, 128], [0.68, 168, 190, 146], [1, 250, 245, 224]];
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 255, k = Math.max(1, stops.findIndex((q) => q[0] >= t)), a = stops[k - 1], b = stops[k], f = (t - a[0]) / (b[0] - a[0]);
    return `rgb(${[1, 2, 3].map((c) => Math.round(a[c] + (b[c] - a[c]) * f)).join(",")})`;
  });
})();
function sizeSpectro() {
  const r = spec.getBoundingClientRect();
  spec.width = Math.max(1, Math.round(r.width * devicePixelRatio));
  spec.height = Math.max(1, Math.round(r.height * devicePixelRatio));
  sx.fillStyle = SPEC[0]; sx.fillRect(0, 0, spec.width, spec.height);
}
function drawSpectro() {
  const data = player.spectrum();
  const W = spec.width, H = spec.height;
  if (!W) return;
  const col = Math.max(1, Math.round(devicePixelRatio));
  sx.drawImage(spec, -col, 0);
  sx.fillStyle = SPEC[0]; sx.fillRect(W - col, 0, col, H);
  if (!data) return;
  const sr = (player.ctx && player.ctx.sampleRate) || 48000, bins = data.length, fMin = 40, fMax = 16000;
  for (let y = 0; y < H; y++) {
    const f = fMin * Math.pow(fMax / fMin, 1 - y / H);
    const v = data[Math.min(bins - 1, Math.round((f / (sr / 2)) * bins))] / 255;
    if (v < 0.08) continue;
    sx.fillStyle = SPEC[Math.round(Math.pow(v, 1.35) * 255)];
    sx.fillRect(W - col, y, col, 1);
  }
}

/* ───────────── current weather: isobars over the overview, "now" at each shrine ─────────────
   Data: Open-Meteo (open-meteo.com, CC BY 4.0), fetched by the visitor's browser and kept for an hour.
   If the service can't be reached the layer is simply absent. */
const WX = { lons: [], lats: [], P: null, shrines: [], sample: false, group: new THREE.Group(), labels: [], on: true };
for (let lon = -12; lon <= 21; lon += 2) WX.lons.push(lon);
for (let lat = 49.5; lat <= 67; lat += 1.5) WX.lats.push(lat);
// around it, out to the horizon, a wide-meshed grid; where the fine one lies its points are left out
WX.far = { lon0: -72, lat0: 10, dlon: 8, dlat: 6, nx: 21, ny: 13, pts: [] };
for (let j = 0; j < WX.far.ny; j++) for (let i = 0; i < WX.far.nx; i++) {
  const lat = WX.far.lat0 + j * WX.far.dlat, lon = WX.far.lon0 + i * WX.far.dlon;
  if (!(lat > 50 && lat < 66 && lon > -11 && lon < 20)) WX.far.pts.push([lat, lon, j * WX.far.nx + i]);
}
const isoMat = onGlobe(new THREE.LineBasicMaterial({ color: 0xc4e2ef, transparent: true, opacity: 0.5, depthWrite: false }), true);
const isoMatBold = onGlobe(new THREE.LineBasicMaterial({ color: 0xc4e2ef, transparent: true, opacity: 0.8, depthWrite: false }), true);

async function loadWeather() {
  const KEY = "sa-weather-v2";
  try {
    localStorage.removeItem("sa-weather-v1");
    const c = JSON.parse(localStorage.getItem(KEY) || "null");
    if (c && Date.now() - c.t < 55 * 60 * 1000) return c.d;
  } catch (_) {}
  const pts = [];
  for (const lat of WX.lats) for (const lon of WX.lons) pts.push([lat, lon]);
  for (const s of SHRINES) pts.push(s.geo);
  const ask = async (pts) => {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + pts.map((p) => +p[0].toFixed(2)).join(",") +
      "&longitude=" + pts.map((p) => +p[1].toFixed(2)).join(",") + "&current=pressure_msl,temperature_2m");
    if (!r.ok) throw new Error("weather " + r.status);
    const j = await r.json();
    return { time: j[0].current.time, p: j.map((x) => x.current.pressure_msl), t: j.map((x) => x.current.temperature_2m) };
  };
  const [d, far] = await Promise.all([ask(pts), ask(WX.far.pts).catch(() => null)]);   // without the wide grid the layer keeps to the overview
  if (far && ![...far.p, ...far.t].some((v) => v == null)) { d.fp = far.p; d.ft = far.t; }
  try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d })); } catch (_) {}
  return d;
}

// only where the real service is out of reach in a preview: an invented pressure field, marked as sample
function sampleWeather() {
  const p = [], t = [];
  const f = (lat, lon) => 1012 + 17 * Math.exp(-(((lon - 14) / 11) ** 2 + ((lat - 54) / 6) ** 2)) - 24 * Math.exp(-(((lon + 9) / 9) ** 2 + ((lat - 62) / 5) ** 2));
  for (const lat of WX.lats) for (const lon of WX.lons) { p.push(f(lat, lon)); t.push(16 - (lat - 50) * 1.1 - Math.max(0, lon - 5) * 0.25); }
  for (const s of SHRINES) { p.push(f(s.geo[0], s.geo[1])); t.push(6); }
  return { time: null, p, t, fp: WX.far.pts.map(([a, b]) => f(a, b)), ft: WX.far.pts.map(([a]) => 30 - Math.max(0, a - 15) * 0.65) };
}

/* One smooth field from both grids, asked by latitude and longitude: the fine grid over the overview passes
   into the wide one along its border. */
function weatherField(fine, wide) {
  const nx = WX.lons.length, ny = WX.lats.length, F = WX.far;
  const at = (g, w, h, fi, fj) => {           // Catmull-Rom, so that the wide meshes leave no corners
    fi = Math.min(w - 1, Math.max(0, fi)); fj = Math.min(h - 1, Math.max(0, fj));
    const i = Math.min(w - 2, Math.floor(fi)), j = Math.min(h - 2, Math.floor(fj)), a = fi - i, b = fj - j;
    const c = (t) => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2], ca = c(a), cb = c(b);
    let v = 0;
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++)
      v += g[Math.min(h - 1, Math.max(0, j + q - 1)) * w + Math.min(w - 1, Math.max(0, i + p - 1))] * ca[p] * cb[q];
    return v;
  };
  const near = (lat, lon) => at(fine, nx, ny, (lon - WX.lons[0]) / 2, (lat - WX.lats[0]) / 1.5);
  if (!wide) return near;
  const G = new Float32Array(F.nx * F.ny);
  for (let j = 0; j < F.ny; j++) for (let i = 0; i < F.nx; i++) G[j * F.nx + i] = near(F.lat0 + j * F.dlat, F.lon0 + i * F.dlon);
  F.pts.forEach(([, , k], n) => { G[k] = wide[n]; });
  const l0 = WX.lons[0], l1 = WX.lons[nx - 1], b0 = WX.lats[0], b1 = WX.lats[ny - 1];
  return (lat, lon) => {
    const k = sstep(0, 1, Math.min((lon - l0) / 5, (l1 - lon) / 5, (lat - b0) / 3, (b1 - lat) / 3));
    const far = k < 1 ? at(G, F.nx, F.ny, (lon - F.lon0) / F.dlon, (lat - F.lat0) / F.dlat) : 0;
    return k <= 0 ? far : near(lat, lon) * k + far * (1 - k);
  };
}
// the ground covered by the weather, in world units: x0, x1, z0, z1
function weatherArea(wide) {
  const F = WX.far, [x0, z1] = wide ? geoToWorld(F.lat0, F.lon0) : [-eu.W / 2, eu.D / 2];
  const [x1, z0] = wide ? geoToWorld(F.lat0 + (F.ny - 1) * F.dlat, F.lon0 + (F.nx - 1) * F.dlon) : [eu.W / 2, -eu.D / 2];
  uniforms.uWxR.value.set((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
  return { x0, x1, z0, z1 };
}

function buildIsobars(d) {
  const { x0, x1, z0, z1 } = weatherArea(d.fp), field = weatherField(d.p, d.fp);
  const CELL = 10, NX = Math.floor((x1 - x0) / CELL) + 1, NY = Math.floor((z1 - z0) / CELL) + 1;
  const wx = (i) => x0 + i * CELL, wz = (j) => z0 + j * CELL;
  const core = (x, z, m = 0) => Math.abs(x) < eu.W / 2 - m && Math.abs(z) < eu.D / 2 - m;
  let F = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const [lon, lat] = worldToLonLat(wx(i), wz(j)); F[j * NX + i] = field(lat, lon); }
  for (let pass = 0; pass < 6; pass++) {             // soften what is left of the grid
    const G = new Float32Array(F);
    for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      G[k] = (F[k] * 4 + F[k - 1] + F[k + 1] + F[k - NX] + F[k + NX]) / 8;
    }
    F = G;
  }
  const world = (i, j) => new THREE.Vector3(wx(i), 0, wz(j));
  const ground = (x, z) => {
    if (!eu.outerHeight) return core(x, z) ? eu.heightAt(x, z) : 0;
    const k = sstep(0, 40, Math.min(eu.W / 2 - Math.abs(x), eu.D / 2 - Math.abs(z)));
    return k >= 1 ? eu.heightAt(x, z) : eu.heightAt(x, z) * k + eu.outerHeight(x, z) * (1 - k);
  };
  const lift = (v) => { v.y = Math.max(ground(v.x, v.z) + 4.6, 9.4); return v; };

  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (core(wx(i), wz(j))) { const v = F[j * NX + i]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const thin = [], bold = [], labelAt = new Map();
  const step = hi - lo < 14 ? 2 : 4;                 // calm weather over the overview: every 2 hPa, so the field stays readable
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = F[j * NX + i], b = F[j * NX + i + 1], c = F[(j + 1) * NX + i + 1], e = F[(j + 1) * NX + i], top = Math.max(a, b, c, e);
    for (let L = Math.ceil(Math.min(a, b, c, e) / step) * step; L <= top; L += step) {
      const out = L % (step * 5) === 0 ? bold : thin;
      const idx = (a > L) | ((b > L) << 1) | ((c > L) << 2) | ((e > L) << 3);
      if (idx === 0 || idx === 15) continue;
      const P = [
        () => world(i + (L - a) / (b - a), j), () => world(i + 1, j + (L - b) / (c - b)),
        () => world(i + (L - e) / (c - e), j + 1), () => world(i, j + (L - a) / (e - a)),
      ];
      const segs = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]] }[idx];
      for (const [m, n] of segs) {
        const p = P[m](), q = P[n]();
        out.push(lift(p), lift(q));
        // one number per line where it crosses certain meridians: the North Sea, and far out the Atlantic and the east
        const [lon, lat] = worldToLonLat(p.x, p.z), mer = [3, -30, 40].find((o) => Math.abs(lon - o) < 0.4);
        const key = L + ":" + mer + ":" + Math.round(lat / (mer === 3 ? 5 : 12));
        if (mer !== undefined && lat > 32 && !labelAt.has(key) && ![...labelAt.values()].some((o) => o.text === String(L) && o.p.distanceTo(p) < 170)) labelAt.set(key, { p: p.clone().lerp(q, 0.5), text: String(L) });
      }
    }
  }
  // pressure centres
  const centres = [], U = 7, FAR = 20;
  for (let j = U; j < NY - U; j++) for (let i = U; i < NX - U; i++) {
    const v = F[j * NX + i], x = wx(i), z = wz(j), near = core(x, z, 4), r = near ? U : FAR, st = near ? 2 : 5;
    if (hi - lo < 6 && near) continue;
    if (j < r || i < r || j >= NY - r || i >= NX - r) continue;
    let mx = true, mn = true;
    for (let dj = -r; dj <= r && (mx || mn); dj += st) for (let di = -r; di <= r; di += st) {
      const w = F[(j + dj) * NX + i + di];
      if (w > v) mx = false;
      if (w < v) mn = false;
    }
    if (!(mx || mn)) continue;
    const p = world(i, j);
    if (worldToLonLat(x, z)[1] < 32 || centres.some((c) => c.distanceTo(p) < (near ? 95 : 240))) continue;
    centres.push(p);
    labelAt.set((mx ? "H" : "L") + i + ":" + j, { p: lift(p), text: (mx ? "H " : "L ") + Math.round(v), centre: true });
  }

  for (const c of [...WX.group.children]) { WX.group.remove(c); c.geometry.dispose(); }
  WX.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(thin), isoMat));
  WX.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(bold), isoMatBold));
  for (const l of WX.labels) l.el.remove();
  WX.labels = [...labelAt.values()].map((l) => {
    const el = document.createElement("span");
    el.className = "iso-label" + (l.centre ? " centre" : "");
    el.textContent = l.text;
    shrineLayer.appendChild(el);
    return { el, p: l.p.setY(l.p.y + 0.6) };
  });
}

// the map rests quiet; ATMOSPHERE lays the air over it: isobars, pressure, the instrument readout
// the temperature field: the weather grid, read in world space over the overview (−15 °C … +25 °C → 0 … 1)
const TEMP = { lo: -15, hi: 25, on: false, ready: false };
function buildTempTexture(d) {
  const N = 512, data = new Uint8Array(N * N * 4), { x0, x1, z0, z1 } = weatherArea(d.ft);
  if (!d.t || d.t.slice(0, WX.lons.length * WX.lats.length).some((v) => v == null)) return;
  const field = weatherField(d.t, d.ft);
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const [lon, lat] = worldToLonLat(x0 + (u + 0.5) / N * (x1 - x0), z0 + (v + 0.5) / N * (z1 - z0)), t = field(lat, lon);
    const k = (v * N + u) * 4, x = Math.round(255 * Math.min(1, Math.max(0, (t - TEMP.lo) / (TEMP.hi - TEMP.lo))));
    data[k] = data[k + 1] = data[k + 2] = x; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  uniforms.uTemp.value = tex; TEMP.ready = true;
  $("#temp-btn").hidden = false;
}
function setTemp(on) {
  TEMP.on = on && TEMP.ready;
  document.body.classList.toggle("temp", TEMP.on);
  $("#temp-btn").setAttribute("aria-pressed", TEMP.on);
}
function setAtmo(on) {
  WX.on = on; WX.group.visible = on;
  document.body.classList.toggle("atmo", on);
  $("#atmo-btn").setAttribute("aria-pressed", on);
}
function initWeather() {
  euGroup.add(WX.group);
  const btn = $("#atmo-btn"), src = $("#wx-source");
  setAtmo(false);
  const show = (d) => {
    const n = WX.lons.length * WX.lats.length;
    WX.shrines = SHRINES.map((_, i) => ({ p: d.p[n + i], t: d.t[n + i], time: d.time }));
    buildIsobars(d);
    buildTempTexture(d);
    $("#atmo-stamp").textContent = WX.sample ? "sample" : (WX.stamp || "now");
    if (current >= 0) fillNow(current);
  };
  btn.addEventListener("click", () => setAtmo(!WX.on));
  $("#temp-btn").addEventListener("click", () => setTemp(!TEMP.on));
  loadWeather().then(show).catch(() => {
    // previews that cannot reach the service may carry a dated snapshot of real data
    const snap = window.SA_WEATHER_SNAPSHOT;
    if (snap) { WX.stamp = snap.time.slice(11, 16) + " utc"; return show(snap); }
    const live = /(^|\.)sonicaether\.com$/.test(location.hostname);
    if (!live) { WX.sample = true; show(sampleWeather()); }
  });
}

function fillNow(idx) {
  const w = WX.shrines[idx], row = $("#d-now"), label = $("#d-now-label");
  const ok = w && !WX.sample && w.t != null;
  row.hidden = label.hidden = !ok;
  if (ok) row.textContent = `${Math.round(w.t)} °C · ${Math.round(w.p)} hPa`;
  $("#d-nowline").textContent = ok ? `It is ${Math.round(w.t)} °C there now.` : "";
}

/* ───────────── north ───────────── */
const compass = document.createElement("div");
compass.id = "compass"; compass.setAttribute("aria-hidden", "true");
compass.innerHTML = `<svg viewBox="-24 -24 48 48"><circle r="15.5"/><g id="needle"><path d="M0 -15.5 L3.2 -6 L-3.2 -6 Z"/><line y1="-6" y2="10"/><text y="-18.5">N</text><g id="compass-sun"><circle cy="-15.5" r="2.6"/></g></g></svg>`;
document.body.appendChild(compass);
const needle = compass.querySelector("#needle");
function stepCompass() {
  const dx = controls.target.x - camera.position.x, dz = controls.target.z - camera.position.z;
  needle.setAttribute("transform", `rotate(${(-Math.atan2(dx, -dz) * 180 / Math.PI).toFixed(1)})`);
}

/* ───────────── HUD + loop ───────────── */
// the panel folds to its name and the player, and opens again
function setPanelMin(on) {
  document.body.classList.toggle("panel-min", on);
  showPrayer(false);
  $("#p-min").setAttribute("aria-expanded", String(!on));
  $("#p-min").setAttribute("aria-label", on ? "Show the details" : "Hide the details");
  sizeSpectro();
}
$("#p-min").addEventListener("click", () => setPanelMin(!document.body.classList.contains("panel-min")));
$("#p-name").addEventListener("click", () => { if (document.body.classList.contains("panel-min")) setPanelMin(false); });
// phones: while the panel covers the lower part of the screen, the picture moves up into the free part,
// so the shrine stays in view
// (on their side: to the left, the panel stands at the right)
let viewOff = 0, viewOffX = 0;
const viewP = new THREE.Vector3();
function stepViewOffset(dt) {
  const W = stage.clientWidth, H = stage.clientHeight;
  let want = 0, wantX = 0;
  if (phone() && document.body.classList.contains("has-panel") && !panel.hidden) {
    const r = panel.getBoundingClientRect();
    if (flat()) wantX = Math.max(0, Math.min(W * 0.3, (W - r.left) / 2));
    else want = Math.max(0, Math.min(H * 0.4, (H - r.top) / 2));
  } else if (document.body.classList.contains("has-panel") && !document.body.classList.contains("panel-min") && !panel.hidden) {
    // the open panel stands to the right: the picture moves into the room left of it, and the shrine never lies beneath
    const left = panel.offsetLeft; wantX = (W - left) / 2;
    const at = mode === "detail" ? detBase : stopIdx >= 0 ? shrineObjs[stopIdx].own : null;
    if (at) {
      viewP.copy(at); if (mode === "europe") { viewP.y *= euGroup.scale.y; bendV(viewP); }
      const x = (viewP.project(camera).x + 1) / 2 * W + viewOffX;          // where it would lie without any shift
      wantX = Math.min(Math.max(wantX, x - left + 165), x - 90);
    }
    wantX = Math.max(0, Math.min(W * 0.45, wantX));
  }
  viewOff += (want - viewOff) * Math.min(1, dt * 3); viewOffX += (wantX - viewOffX) * Math.min(1, dt * 3);
  if (!want && !wantX && Math.abs(viewOff) < 0.5 && Math.abs(viewOffX) < 0.5) { viewOff = viewOffX = 0; if (camera.view && camera.view.enabled) { camera.clearViewOffset(); } return; }
  camera.setViewOffset(W, H, viewOffX, viewOff, W, H);
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  sizeSpectro();
}
addEventListener("resize", resize);
// a phone turned on its side at the start view gets the start view that fits
flatQ.addEventListener("change", () => {
  if (mode === "europe") controls.maxDistance = maxDist();
  if (euCam) euCam = { p: startPos(), t: START.target.clone() };   // the view a shrine was opened from belongs to the other format
  if (mode === "europe" && !busy && !flight && !journey && current < 0 && !radio.on) { controls.target.copy(START.target); camera.position.copy(startPos()); }
});

const clock = new THREE.Clock();
let listen = 0, lvl = 0;
const perf = { n: 0, sum: 0, rounds: 0 };
/* ───────────── the pilgrimage ─────────────
   "Begin pilgrimage" plays the shrines in the order of the way, each recording in full, like an
   album. Between two shrines the camera travels along the way itself: close to the ground, at a
   flat angle, following its bends; ferries cross the sea. Any other choice ends the pilgrimage. */
const PIL = { on: false, token: 0, skip: null, i: -1 };
const pilHud = $("#pilgrim"), pilBtn = $("#pilgrim-btn");
let journey = null;
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
async function idle(tok) { while ((busy || flight || journey) && tok === PIL.token) await nextFrame(); }
function pilSay(html) { $("#pil-text").innerHTML = html; placePil(); }
function pilStrip(t) { $("#p-pil-txt").textContent = t; $("#p-pil").hidden = false; }
// the line stands at the top left of the player's panel: beside it on wide screens, just above it on phones
function placePil() {
  if (pilHud.hidden) return;
  const h = pilHud.offsetHeight, w = pilHud.offsetWidth;
  if (flat()) { pilHud.style.left = "max(16px, env(safe-area-inset-left, 0px))"; pilHud.style.top = "56px"; }
  else if (innerWidth > 720) {
    const right = Math.max(22, innerWidth - 22 - Math.min(440, innerWidth - 44));   // the panel's left edge
    pilHud.style.left = Math.max(12, right - 12 - w) + "px"; pilHud.style.top = "84px";
  } else {
    const top = !panel.hidden && panel.classList.contains("open") ? panel.getBoundingClientRect().top : innerHeight - 90;
    pilHud.style.left = "16px"; pilHud.style.top = Math.max(96, top - h - 8) + "px";
  }
}
addEventListener("resize", placePil);

// the way between shrine i and i + 1 as a path on the overview, measured along the ground
function legPath(i) {
  const leg = WAY.legs[i]; if (!leg) return null;
  const P = [], L = [0];
  for (const [lat, lon, w] of leg.pts) {
    const [x, z] = geoToWorld(lat, lon);
    const v = new THREE.Vector3(x, w ? 0 : eu.heightAt(x, z), z);
    if (P.length) { const d = Math.hypot(v.x - P[P.length - 1].x, v.z - P[P.length - 1].z); if (d < 1e-4) continue; L.push(L[L.length - 1] + d); }
    P.push(v);
  }
  const at = (s) => {   // point at length s along the path
    s = Math.max(0, Math.min(L[L.length - 1], s));
    let lo = 0, hi = L.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
    const k = (s - L[lo]) / Math.max(1e-6, L[hi] - L[lo]);
    return P[lo].clone().lerp(P[hi], k);
  };
  // the camera's course: the way smoothed very strongly (like a ferry crossing), so it glides
  const len = L[L.length - 1], n = Math.max(2, Math.min(600, Math.round(len / 0.5)));
  let S = Array.from({ length: n + 1 }, (_, k) => at((k / n) * len));
  const win = Math.max(2, Math.round(n * 0.08));
  for (let pass = 0; pass < 4; pass++) {
    const T = S.map((p) => p.clone());
    for (let k = 1; k < n; k++) {
      const a = Math.max(0, k - win), b = Math.min(n, k + win), m = new THREE.Vector3();
      for (let q = a; q <= b; q++) m.add(S[q]);
      T[k] = m.divideScalar(b - a + 1);
    }
    S = T;
  }
  const SL = [0];
  for (let k = 1; k <= n; k++) SL.push(SL[k - 1] + Math.hypot(S[k].x - S[k - 1].x, S[k].z - S[k - 1].z));
  const glide = (s) => {
    s = Math.max(0, Math.min(SL[n], s));
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (SL[m] <= s) lo = m; else hi = m; }
    const v = S[lo].clone().lerp(S[hi], (s - SL[lo]) / Math.max(1e-6, SL[hi] - SL[lo]));
    v.y = Math.max(0, eu.heightAt(v.x, v.z));
    return v;
  };
  return { at, glide, len: SL[n], km: leg.km };
}
const smoother = (k) => k * k * k * (k * (k * 6 - 15) + 10);
// one leg of the journey; resolves on arrival (or when the pilgrimage is stopped)
function travel(i, tok, onNear) {
  const path = legPath(i);
  if (!path || path.len < 0.5) { if (onNear) onNear(); return Promise.resolve(); }
  return new Promise((res) => {
    const dur = reduceMotion ? 1500 : Math.max(8, Math.min(48, 6 + 0.9 * Math.sqrt(path.km))) * 1000;
    const dist = Math.max(22, Math.min(44, 20 + path.len * 0.04));
    const p0 = camera.position.clone(), t0 = controls.target.clone();
    const heading = path.glide(Math.min(path.len, dist * 2)).sub(path.glide(0)).setY(0).normalize();
    document.body.classList.add("journey");
    journey = { onNear, lead: Math.min(7000, dur * 0.6), path, dur, dist, start: performance.now(), p0, t0, heading, tok, res, elev: 15 * Math.PI / 180 };
    controls.enabled = false;
  });
}
function stepJourney(dt) {
  const j = journey;
  if (j.tok !== PIL.token) { journey = null; controls.enabled = true; document.body.classList.remove("journey"); j.res(); return; }
  const k = Math.min(1, (performance.now() - j.start) / j.dur), s = smoother(k) * j.path.len;
  const sy = euGroup.scale.y;
  // the camera glides along the smoothed course; the way itself winds beneath it
  const here = j.path.glide(s), ahead = j.path.glide(s + j.dist * 1.5), behind = j.path.glide(s - j.dist * 0.5);
  const want = ahead.clone().sub(behind).setY(0);
  if (want.lengthSq() > 1e-6) j.heading.lerp(want.normalize(), Math.min(1, dt * 0.8)).normalize();
  LOD.ahead = j.path.glide(smoother(Math.min(1, k + 4500 / j.dur)) * j.path.len);
  const tgt = here.clone(); tgt.y = here.y * sy;
  const cam = tgt.clone().addScaledVector(j.heading, -j.dist * Math.cos(j.elev)); cam.y = tgt.y + j.dist * Math.sin(j.elev);
  // ease from where the camera was into the journey
  const b = smoother(Math.min(1, (performance.now() - j.start) / Math.min(3200, j.dur * 0.3)));
  controls.target.copy(j.t0).lerp(tgt, b);
  camera.position.copy(j.p0).lerp(cam, b);
  camera.lookAt(controls.target);
  if (j.onNear && performance.now() - j.start >= j.dur - j.lead) { const f = j.onNear; j.onNear = null; f(); }
  if (k >= 1) { journey = null; LOD.ahead = null; controls.enabled = true; document.body.classList.remove("journey"); j.res(); }
}
// listening: resolves when the recording ends, on "next", or when the pilgrimage stops
function listenThrough(tok) {
  if (PIL.wantNext === tok) { PIL.wantNext = 0; player.pause(); return Promise.resolve(); }
  return new Promise((res) => {
    const done = () => { player.hooks.state = null; PIL.skip = null; clearInterval(iv); res(); };
    PIL.skip = done;
    player.hooks.state = (st) => { if (st === "ended") done(); };
    const iv = setInterval(() => {
      if (tok !== PIL.token) return done();
      const d = player.duration();
      if (d && !player.isPlaying() && player.now() >= d - 0.3) done();
    }, 500);
    if (!player.isPlaying()) { player.fade(0, 0.01); player.play(); player.fade(1, 2); }
  });
}
// between two stations: the drone of the start page, quietly; the next place fades in as it nears
let aether = null;
function aetherIn() {
  if (aether || !window.createTransmission) return;
  player.fade(1, 0); const ctx = player.ctx; if (!ctx) return;
  aether = window.createTransmission(ctx, ctx.destination, { level: 0.15 }); aether.start(4);
}
function aetherOut(sec = 6) { if (aether) { aether.stop(sec); aether = null; } }
const sameGround = (a, b) => terrainOf(a) === terrainOf(b) && hasScan(a) && hasScan(b);
// at a station the ground opens on the whole screen, beside the prayer; the next recording on the
// same ground is a step within it
async function arrive(i, tok, direct) {
  openShrine(i, direct, true); await idle(tok);
  if (tok !== PIL.token) return;
  setPanelMin(phone());
  if (mode === "europe" && hasScan(i)) { await enterScan(); await idle(tok); }
}
async function pilgrimage(from = 0) {
  const tok = ++PIL.token; PIL.on = true; let arrivedByWay = false;
  document.body.classList.add("pilgrim"); pilBtnLabel();
  if (window.AetherRadio && window.AetherRadio.on()) window.AetherRadio.stop(true);
  if (current !== from || !player.isPlaying()) player.load(SHRINES[from]);
  player.unlock();                                           // still inside the click: playback may start later on its own
  await idle(tok);
  if (mode === "detail" && !sameGround(detIdx, from)) { await leaveScan(false); await idle(tok); }
  for (let i = from; i < SHRINES.length && tok === PIL.token; i++) {
    PIL.i = i;
    const s = SHRINES[i];
    pilStrip(`station ${i + 1} of ${SHRINES.length} · ${fmtKm(WAY.at[i] || 0)}`); pilHud.hidden = true;
    await arrive(i, tok, i > from && arrivedByWay); if (tok !== PIL.token) break;
    arrivedByWay = false;
    if (i + 1 < SHRINES.length && !sameGround(i, i + 1)) warmLeg(i, tok);
    await listenThrough(tok); if (tok !== PIL.token) break;
    if (i === SHRINES.length - 1) break;
    if (sameGround(i, i + 1)) continue;                      // the next recording stands on the same ground
    const n = SHRINES[i + 1];
    pilSay(`on the way to <b>${n.place}</b><span>${fmtKm(WAY.legs[i] ? WAY.legs[i].km : 0)}${WAY.legs[i] && WAY.legs[i].pts.some((p) => p[2]) ? " · with a ferry" : ""}</span>`);
    pilHud.hidden = false; placePil();
    if (mode === "detail") { await leaveScan(false); await idle(tok); }
    // the panel steps aside for the journey
    panel.classList.remove("open"); document.body.classList.remove("has-panel");
    setTimeout(() => { if (!panel.classList.contains("open")) panel.hidden = true; }, 500);
    stopIdx = -1; euCam = null; showLinks(); markWay(i + 1);
    aetherIn();
    await travel(i, tok, () => {
      if (tok !== PIL.token) return;
      // the next place is heard before it is reached
      player.load(n); player.fade(0, 0.01); player.play(); player.fade(1, 7);
      aetherOut(7);
    });
    euCam = { p: startPos(), t: START.target.clone() };      // closing a shrine later still rises to all of Europe
    arrivedByWay = true;
  }
  if (tok === PIL.token) { pilStrip(`the end of the way · ${fmtKm(WAY.km)} · ${SHRINES.length} shrines`); setTimeout(() => tok === PIL.token && endPilgrimage(), 12000); }
}
function endPilgrimage() {
  if (!PIL.on) return;
  const underway = !!journey;
  PIL.on = false; PIL.token++;
  if (PIL.skip) PIL.skip();
  document.body.classList.remove("pilgrim"); pilHud.hidden = true; $("#p-pil").hidden = true; pilBtnLabel();
  aetherOut(3); player.fade(1, 0.5);
  markWay(-1);
  controls.enabled = true;
  if (underway) {   // between two stations no panel is open: the next recording must not play on without one
    journey = null; document.body.classList.remove("journey");
    player.fade(0, 1.2); setTimeout(() => { if (!PIL.on && current < 0) { player.pause(); player.fade(1, 0); } }, 1300);
    current = -1; markActive(-1); uniforms.uFocus.value.set(9999, 0, 9999);
    busy = true; riseFromStop().then(() => { busy = false; showLinks(); });
  }
}
// the button at the top of the index begins the pilgrimage, and stops it
function pilBtnLabel() {
  pilBtn.querySelector(".u").textContent = PIL.on ? "Stop pilgrimage" : "Begin pilgrimage";
  pilBtn.setAttribute("aria-pressed", String(PIL.on));
  keepAwake();
}
pilBtn.addEventListener("click", () => { if (PIL.on) endPilgrimage(); else if (!busy && !journey) pilgrimage(); });
// a shrine chosen during the pilgrimage: the pilgrimage goes on from there
function pilgrimJump(idx) {
  aetherOut(2);
  if (journey) { journey = null; controls.enabled = true; document.body.classList.remove("journey"); euCam = { p: startPos(), t: START.target.clone() }; }
  busy = false; flight = null;
  pilgrimage(idx);
}
// Next: on to the following station; its recording starts on arrival (the click allows playback)
document.querySelectorAll(".pil-end").forEach((b) => b.addEventListener("click", endPilgrimage));
document.querySelectorAll(".pil-next").forEach((b) => b.addEventListener("click", () => {
  player.unlock();
  if (PIL.skip) { const skip = PIL.skip; PIL.skip = null; const tok = PIL.token; PIL.fading = true; player.fade(0, 2.5); setTimeout(() => { PIL.fading = false; if (tok === PIL.token) { player.pause(); skip(); } }, 2500); }
  else if (journey) journey.start -= journey.dur;
  else if (PIL.on && !PIL.fading) PIL.wantNext = PIL.token;   // still arriving: move on as soon as it is there
}));
// everything else (another view, the overview, the ground) leaves the pilgrimage running;
// only "Stop pilgrimage" ends it

function loop() {
  const dt = Math.min(clock.getDelta(), 0.1);
  uniforms.uTime.value += reduceMotion ? 0 : dt;
  // if the full overview is too much for this machine, fall back to the thinner half once
  if (eu && !eu.thinned && mode === "europe" && entered) {
    perf.n++; perf.sum += dt;
    if (perf.n === 50) {
      if (perf.sum / perf.n > 0.05) { eu.thinned = true; eu.count = eu.half; hud.pts.textContent = eu.half.toLocaleString("en-US"); }
      else if (++perf.rounds >= 3) eu.thinned = "no";
      perf.n = 0; perf.sum = 0;
    }
  }

  if (PIL.on) placePil();
  stepViewOffset(dt);
  if (journey) stepJourney(dt);
  else if (flight && flight.zoom) {
    const f = flight, k = Math.min(1, (performance.now() - f.t0) / f.dur), e = 0.5 - 0.5 * Math.cos(Math.PI * k);
    // a straight zoom: the point looked at shifts in step with the distance, so the destination
    // travels in a straight line to the middle of the picture, without a detour
    const d0 = Math.exp(f.l0), d1 = Math.exp(f.l1), d = Math.exp(f.l0 + (f.l1 - f.l0) * e);
    controls.target.lerpVectors(f.c0, f.c1, Math.abs(d1 - d0) > 1e-3 ? (d - d0) / (d1 - d0) : e);
    tmp.copy(f.n0).lerp(f.n1, e).normalize();
    camera.position.copy(controls.target).addScaledVector(tmp, d);
    if (k >= 1) { flight = null; LOD.ahead = null; f.res(); }
  } else if (flight) {
    const k = Math.min(1, (performance.now() - flight.t0) / flight.dur), e = ease(k);
    camera.position.lerpVectors(flight.p0, flight.p1, e);
    controls.target.lerpVectors(flight.c0, flight.c1, e);
    if (k >= 1) flight = null;
  }
  if (mode === "europe") euGroup.scale.y = vertAt(camera.position.distanceTo(controls.target));
  stepDawn(dt);
  stepLOD(dt);
  stepCompass();
  for (const m of detSpin) m.rotation.y += dt * 0.22 * m.userData.spin;
  const playing = player.isPlaying() || radio.on;
  // both maps turn slowly while nothing else moves; the overview more slowly
  controls.autoRotate = !reduceMotion && !flight && !busy && !journey && entered && !alb.on;
  hush.turn += ((playing ? 0.06 : 0.18) - hush.turn) * Math.min(1, dt * 0.6);   // whoever listens is not carried round
  controls.autoRotateSpeed = hush.turn * (mode === "detail" ? 1 : 0.45);
  // the map can't be pushed out of the picture
  if (!flight && !journey) {
    tmp.set(THREE.MathUtils.clamp(controls.target.x, alb.on ? AZ.x - 40 : -WORLD / 2, WORLD / 2), controls.target.y, THREE.MathUtils.clamp(controls.target.z, -DEPTH / 2, alb.on ? AZ.z + 40 : DEPTH / 2)).sub(controls.target);
    if (tmp.x || tmp.z) { controls.target.add(tmp); camera.position.add(tmp); }
  }
  controls.update();

  listen += ((uniforms._listenTarget || 0) - listen) * Math.min(1, dt * 2);
  uniforms.uListen.value = listen;
  lvl += (Math.max(player.level(), window.AetherRadio ? window.AetherRadio.level() : 0) - lvl) * Math.min(1, dt * 8);
  uniforms.uLevel.value = lvl;
  uniforms.uTempOn.value += ((TEMP.on && mode === "europe" ? 1 : 0) - uniforms.uTempOn.value) * Math.min(1, dt * 1.2);

  stepAlbum(dt); stepGlobe(dt); stepHeard(dt); stepOpen(dt);
  renderer.render(scene, camera);
  placeLabels(); placeAlbum();
  if (!panel.hidden) { player.render(); drawSpectro(); }
  stepScale();

  const t = controls.target;
  if (mode === "europe") {
    const [lon, lat] = worldToLonLat(t.x, t.z);
    hud.x.textContent = lon.toFixed(2) + "°";
    hud.y.textContent = lat.toFixed(2) + "°";
    hud.z.textContent = (Math.pow(heightAt(t.x, t.z) / EU.relief, 1 / EU.gamma) * EU.hmax).toFixed(0);
  } else {
    hud.x.textContent = ((t.x + WORLD / 2) * 10).toFixed(0).padStart(4, "0");
    hud.y.textContent = ((DEPTH / 2 - t.z) * 10).toFixed(0).padStart(4, "0");
    hud.z.textContent = (heightAt(t.x, t.z) * 6).toFixed(1);
  }
  hud.az.textContent = ((THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()) + 360) % 360).toFixed(0).padStart(3, "0");
  requestAnimationFrame(loop);
}

/* ───────────── listening opens the land ─────────────
   In a scan the ground grows dark when a recording begins; only around the shrine it stays in a faint light. The light
   widens with every minute heard, too slowly to be watched, until at the end the whole land lies clear. It follows
   the time listened, not the loudness, and not the slider: skipping ahead opens nothing. A pause keeps what is open. */
const OPENED = new Map();        // shrine → share of its recording heard, 0 to 1, for this visit
const hush = { at: 0, turn: 0.18 };
function stepOpen(dt) {
  const on = player.isPlaying(), now = player.now(), all = player.duration(), id = current >= 0 ? SHRINES[current].id : null;
  if (id && on && all) {
    const gone = now - hush.at;
    if (gone > 0 && gone < 2) OPENED.set(id, Math.min(1, (OPENED.get(id) || 0) + gone / all));
    if (all - now < 1.5 && (OPENED.get(id) || 0) > 0.9) OPENED.set(id, 1);
  }
  hush.at = now;
  // a ground on which one recording has been heard to its end stays open for the others there
  const heardOut = mode === "detail" && detIdx >= 0 && SHRINES.some((o, i) => OPENED.get(o.id) === 1 && terrainOf(i) === terrainOf(detIdx));
  const here = heardOut ? 1 : mode === "detail" && detIdx >= 0 ? OPENED.get(SHRINES[detIdx].id) || 0 : 0, over = all && all - now < 0.6, dark = here < 1 && !over && (here > 0 || PIL.on) ? 1 : 0, A = detUniforms.uOpenA, R = detUniforms.uOpenR;
  if (mode !== "detail") { A.value = 0; R.value = 0; return; }
  const C = detUniforms.uOpenC.value;
  if (detUniforms.uForm.value < 0.02) { A.value = dark; C.set(detBase.x, detBase.z); R.value = 0; }   // coming into a scan while listening, or on the pilgrimage: dark from the start
  C.x += (detBase.x - C.x) * (1 - Math.exp(-dt / 1.6)); C.y += (detBase.z - C.y) * (1 - Math.exp(-dt / 1.6));   // to another shrine on the same ground the light walks over
  A.value += (dark - A.value) * (1 - Math.exp(-dt / (dark ? 2.6 : 5)));       // it takes some breaths to grow dark, and longer to grow clear
  const to = 18 + 192 * Math.pow(here, 1.25);
  R.value = R.value ? R.value + (to - R.value) * (1 - Math.exp(-dt / 3)) : to;
}

/* ───────────── in a scan: scale, where the data comes from, the next shrine ───────────── */
const scaleEl = $("#scale-bar"), scaleTxt = $("#scale-txt");
const sA = new THREE.Vector3(), sB = new THREE.Vector3(), right = new THREE.Vector3();
function stepScale() {
  if (mode !== "detail" || detIdx < 0) return;
  const km = SHRINES[detIdx].km; if (!km) { $("#scale").hidden = true; return; }
  $("#scale").hidden = false;
  const unitsPerM = det.W / (km * 1000), w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  sA.copy(controls.target); sB.copy(controls.target).addScaledVector(right, unitsPerM * 1000);
  sA.project(camera); sB.project(camera);
  const pxPerKm = Math.hypot((sB.x - sA.x) * w / 2, (sB.y - sA.y) * h / 2);
  const nice = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
  let m = nice[0]; for (const v of nice) if (pxPerKm * v / 1000 <= 140) m = v;
  scaleEl.style.width = (pxPerKm * m / 1000).toFixed(1) + "px";
  scaleTxt.textContent = m >= 1000 ? `${m / 1000} km` : `${m} m`;
}
const hav = (a, b) => {
  const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
// where the ground comes from: names in a source line link to the data
const SOURCES = {
  "Kartverket": "https://hoydedata.no/LaserInnsyn2/",
  "NVE": "https://www.nve.no/kart/",
  "Lantmäteriet": "https://minkarta.lantmateriet.se",
  "GSI Ireland": "https://dcenr.maps.arcgis.com/",
  "EMODnet Bathymetry": "https://emodnet.ec.europa.eu/en/bathymetry",
  "viewfinderpanoramas": "http://viewfinderpanoramas.org/dem3.html",
  "LGLN": "https://ni-lgln-opengeodata.hub.arcgis.com/",
  "ArcticDEM": "https://www.pgc.umn.edu/data/arcticdem/",
  "Copernicus DEM": "https://registry.opendata.aws/copernicus-dem/",
  "Sentinel-2": "https://registry.opendata.aws/sentinel-2-l2a-cogs/",
  "OpenStreetMap": "https://www.openstreetmap.org/copyright",
};
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const linkSources = (t) => esc(t).replace(/\[([^\]]+)\]/g, (m, n) => (SOURCES[n] ? `<a href="${SOURCES[n]}" target="_blank" rel="noopener noreferrer">${n}</a>` : n));
const srcBtn = $("#sources-btn"), srcList = $("#sources");
srcBtn.addEventListener("click", () => { srcList.hidden = !srcList.hidden; srcBtn.setAttribute("aria-expanded", String(!srcList.hidden)); });
function fillDetailFoot(idx) {
  const s = SHRINES[idx];
  $("#scan-source").innerHTML = linkSources(s.source || "");
  // the next station along the way, and how far it is on foot (and by ferry)
  const best = idx + 1 < SHRINES.length ? idx + 1 : 0;
  const nx = $("#next-shrine");
  if (SHRINES.length < 2) { nx.hidden = true; return; }
  const bd = best ? (WAY.legs[idx] ? WAY.legs[idx].km : hav(s.geo, SHRINES[best].geo)) : 0;
  nx.hidden = false; nx.dataset.i = best;
  nx.innerHTML = best ? `Next on the way: <span>${SHRINES[best].place}</span>, ${fmtKm(bd)}`
    : `The end of the way. Back to <span>${SHRINES[0].place}</span>`;
}
$("#next-shrine").addEventListener("click", (e) => openShrine(+e.currentTarget.dataset.i));

/* ───────────── Aether radio: the map side ─────────────
   The radio picks a place and calls radioAt; the overview flies to a regional view of it, a marker
   stands there and the listening rings spread from it. radioOff rises back to where the visitor was. */
const RADIO_DIST = 300;
const waitIdle = async () => { while (busy) await new Promise((r) => setTimeout(r, 120)); };
let radioFlight = 0;
async function radioAt(lat, lon, label) {
  if (!eu) return;
  const my = ++radioFlight;
  const [x, z] = geoToWorld(lat, lon), y = eu.heightAt(x, z);
  radio.on = true; radio.base = new THREE.Vector3(x, y, z); radio.top = radio.base.clone().setY(y + STEM);
  radioMark.querySelector(".shrine-label").innerHTML = `${label}`;
  if (!panel.hidden) {                         // a shrine was open: it gives way without flying home
    player.pause();
    panel.classList.remove("open"); panel.hidden = true;
    document.body.classList.remove("has-panel", "listening");
    markActive(-1); current = -1;
  }
  uniforms.uFocus.value.set(x, 0, z); uniforms._listenTarget = 1;
  await waitIdle();
  if (my !== radioFlight || !radio.on) return;
  if (mode === "detail") { await leaveScan(false); await waitIdle(); }
  if (my !== radioFlight || !radio.on || !entered) return;
  busy = true;
  if (!euCam) euCam = { p: camera.position.clone(), t: controls.target.clone() };
  stopIdx = -1; showLinks();
  const g = radio.base.clone().setY(y * VMIN);
  const d0 = camera.position.distanceTo(controls.target), travel = controls.target.distanceTo(g);
  await zoomTo(g.clone().add(STEEP.clone().multiplyScalar(RADIO_DIST)), g, 2600 + 1400 * Math.abs(Math.log(d0 / RADIO_DIST)) + Math.min(2600, travel * 5));
  busy = false; showLinks();
}
async function radioOff(keepView) {
  radio.on = false; radioFlight++;
  radioMark.classList.add("off");
  uniforms.uFocus.value.set(9999, 0, 9999);
  if (!player.isPlaying()) uniforms._listenTarget = 0;
  if (keepView) return;
  await waitIdle();
  if (radio.on || mode !== "europe" || stopIdx >= 0 || !panel.hidden) return;
  busy = true; await riseFromStop(); busy = false; showLinks();
}
window.SA_MAP = { radioAt, radioOff };

/* ───────────── the album ─────────────
   Singing Air World Prayer has no way across the map: its sounds go to and fro. So nothing travels here. The whole
   earth lies in the dark, from the Azores to Norway, and a place grows light while it sounds (see album-data.js).
   One place at a time, two only while one passes into the other. */
const alb = { on: false, playing: false, t: 0, k: 0, len: 0, fine: null, show: [], sound: null, rate: 1 };
const secs = (t) => (typeof t === "number" ? t : t.split(":").reduce((a, v) => a * 60 + +v, 0));
const clockOf = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
alb.len = secs(ALBUM.pieces[ALBUM.pieces.length - 1].end);
const PASS = ALBUM.places.map((p, i, all) => {
  const a = secs(p.t), end = i + 1 < all.length ? secs(all[i + 1].t) : alb.len;
  return { ...p, a, end, T: Math.min(p.over || 20, (end - a) * 0.6), first: i === 0 || ALBUM.pieces.some((q, n) => n && q.part !== ALBUM.pieces[n - 1].part && Math.abs(q.start - a) < 2), p: null, el: null, s: 0, n: 0 };
});
// how strongly a place sounds at a moment: it comes in over T seconds, and goes as the next one comes;
// before a silence (between the two parts, at the end) it goes by itself
function sounds(i, t) {
  const P = PASS[i], N = PASS[i + 1], up = sstep(P.a, P.a + P.T, t);
  const gone = N && !N.first ? sstep(N.a, N.a + N.T, t) : sstep(P.end - 12, P.end - 1, t);
  // the names never stand side by side: the old one has gone before the new one comes
  return { s: up * (1 - gone), n: (P.first ? up : sstep(0.55, 1, up)) * (1 - sstep(0, 0.45, gone)) };
}
const albBar = $("#album"), albLine = $("#alb-line"), nightSun = new THREE.Vector3(-0.35, -0.55, -0.75).normalize();
// only a passage of each piece is played: where it lies in the album's time, and how loud it is at a moment
const CUTS = ALBUM.pieces.map((q) => (q.cut ? [q.start + secs(q.cut[0]), q.start + secs(q.cut[1])] : [q.start, q.end]));
alb.cuts = !!ALBUM.cuts;
const cutGain = (t) => { if (!alb.cuts) return 1; const [a, b] = CUTS[pieceAt(t)]; return Math.min(sstep(a - 0.2, a + 6, t), 1 - sstep(b - 8, b, t)); };
const pieceAt = (t) => Math.max(0, ALBUM.pieces.findIndex((q) => t < q.end));
ALBUM.pieces.forEach((q, i) => {
  const b = document.createElement("button"); b.type = "button"; b.style.flexGrow = q.end - q.start; if (i && q.part !== ALBUM.pieces[i - 1].part) b.className = "turn";
  b.setAttribute("aria-label", `${ALBUM.parts[q.part]}, piece ${i + 1}: ${q.name}`); b.innerHTML = `<i></i><b style="left:${((CUTS[i][0] - q.start) / (q.end - q.start) * 100).toFixed(2)}%;width:${((CUTS[i][1] - CUTS[i][0]) / (q.end - q.start) * 100).toFixed(2)}%"></b>`;
  b.addEventListener("click", (e) => { const r = b.getBoundingClientRect(); albumSeek(q.start + (e.detail ? Math.min(0.999, Math.max(0, (e.clientX - r.left) / r.width)) : 0) * (q.end - q.start)); if (e.detail) b.blur(); });
  albLine.appendChild(b);
});
function buildAlbum() {
  if (alb.built) return; alb.built = true;
  for (const P of PASS) {
    const [x, z] = geoToWorld(...P.geo), core = Math.abs(x) < eu.W / 2 && Math.abs(z) < eu.D / 2;
    P.p = new THREE.Vector3(x, core ? eu.heightAt(x, z) : 0.5, z);
    P.el = document.createElement("div"); P.el.className = "alb-place" + (P.left ? " left" : "") + " off"; P.el.innerHTML = `<i></i><span>${P.place}</span>`; shrineLayer.appendChild(P.el);
  }
  fetchImage("azores.png").then((im) => {
    if (!im) return;
    const mat = pointMat.clone(); mat.uniforms = { ...uniforms, uCovOn: { value: 0 }, uHalfN: { value: 1e9 } };
    const c = makeCloud(im, { world: AZ.w, depth: AZ.d, relief: EU.relief * 0.45, keepLand: 1, keepSea: 0, hard: true, stride: isSmall ? 2 : 1, capShare: 0.08, mat });   // steep as they are, they need less exaggeration
    c.points.position.set(AZ.x, 0, AZ.z); euGroup.add(c.points); alb.fine = c;
    for (const P of PASS) if (Math.abs(P.p.x - AZ.x) < AZ.w / 2 && Math.abs(P.p.z - AZ.z) < AZ.d / 2) P.p.y = c.heightAt(P.p.x - AZ.x, P.p.z - AZ.z);
  });
}
// the view: the Atlantic between them, the Azores on the left, Norway on the right; on upright phones below and above.
// It is moved and widened until every place of the album lies clear of title, menu and the line at the foot.
const viewCam = new THREE.PerspectiveCamera(48, 1, 0.5, 9000);
function albumView() {
  const up = upright(), W = stage.clientWidth, H = stage.clientHeight, a = (up ? 72 : 58) * Math.PI / 180, t = (up ? -50 : 35) * Math.PI / 180;
  const box = up ? [34, 185, W - 34, H - 185] : flat() ? [90, 60, W - 120, H - 95] : [W > 900 ? 215 : 150, 110, W - 175, H - 190];
  const [x, z] = geoToWorld(50, -7.6), c = new THREE.Vector3(x, 0, z), p = new THREE.Vector3(), v = new THREE.Vector3(), cen = uniforms.uCen.value.clone();
  let d = up ? 1900 : 1300;
  viewCam.aspect = W / H; viewCam.updateProjectionMatrix();
  for (let n = 0; n < 40; n++) {
    const r = Math.cos(a) * d; p.copy(c).add(v.set(Math.sin(t) * r, Math.sin(a) * d, Math.cos(t) * r));
    viewCam.position.copy(p); viewCam.lookAt(c); viewCam.updateMatrixWorld(); uniforms.uCen.value.set(c.x, c.z);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const P of PASS) { bendV(v.set(P.p.x, 0, P.p.z)).project(viewCam); const X = (v.x + 1) / 2 * W, Y = (1 - v.y) / 2 * H; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    const want = Math.max((x1 - x0) / (box[2] - box[0]), (y1 - y0) / (box[3] - box[1])), px = 2 * d * Math.tan(24 * Math.PI / 180) / H;
    const dx = ((x0 + x1) - (box[0] + box[2])) / 2 * px * 0.7, dy = ((y0 + y1) - (box[1] + box[3])) / 2 * px * 0.7;
    c.x += Math.cos(t) * dx + Math.sin(t) * dy; c.z += -Math.sin(t) * dx + Math.cos(t) * dy;
    d = THREE.MathUtils.clamp(d * (1 + (want - 1) * 0.6), 1100, 3200);
  }
  uniforms.uCen.value.copy(cen); alb.far = d;
  const r = Math.cos(a) * d; return { c, p: c.clone().add(v.set(Math.sin(t) * r, Math.sin(a) * d, Math.cos(t) * r)) };
}
const glide = (p, c, dur) => { flight = { t0: performance.now(), dur: reduceMotion ? 1 : dur, p0: camera.position.clone(), p1: p.clone(), c0: controls.target.clone(), c1: c.clone() }; };
async function enterAlbum() {
  if (alb.on || !eu || busy || journey || mode !== "europe") return;
  if (PIL.on) endPilgrimage();
  if (radio.on && window.AetherRadio) $("#r-close").click();
  if (!panel.hidden) { panel.classList.remove("open"); panel.hidden = true; document.body.classList.remove("has-panel", "listening"); current = -1; markActive(-1); stopIdx = -1; euCam = null; }
  player.pause();
  buildAlbum(); alb.on = true; albBar.hidden = false; $("#title").textContent = ALBUM.title;
  document.body.classList.add("album"); const v = albumView(); controls.maxDistance = alb.far * 1.15; glide(v.p, v.c, 6500); albumText();
}
function leaveAlbum() {
  if (!alb.on) return;
  albumPlay(false); alb.on = false; document.body.classList.remove("album"); $("#title").textContent = "Listening Shrines";
  setTimeout(() => { if (!alb.on) albBar.hidden = true; }, 900);
  glide(startPos(), START.target, 5000); setTimeout(() => { if (!alb.on && mode === "europe") controls.maxDistance = maxDist(); }, 5200);
}
/* The sound: one element for the piece that plays, one that holds the next ready. Without recordings time runs in silence. */
const tape = [new Audio(), new Audio()]; let onTape = -1, deck = 0;
tape.forEach((a) => { a.preload = "auto"; });
const srcOf = (i) => (ALBUM.pieces[i] ? ALBUM.pieces[i].src : "");
const tapeFrom = (i) => (ALBUM.pieces[i].whole ? ALBUM.pieces[i].start : CUTS[i][0]);   // where the file begins: the passage alone, faded in itself (whole: the entire piece)
function thread(i, at) {                       // piece i on the deck, from this second on
  if (onTape !== i) {
    tape[deck].pause();
    if (tape[1 - deck]._i === i) deck = 1 - deck; else { tape[deck].src = srcOf(i); tape[deck]._i = i; }
    onTape = i; const next = tape[1 - deck]; next._i = i + 1; if (srcOf(i + 1)) next.src = srcOf(i + 1); else next.removeAttribute("src");
  }
  const a = tape[deck], go = () => { if (Math.abs(a.currentTime - at) > 0.25) a.currentTime = at; };
  if (a.readyState) go(); else a.addEventListener("loadedmetadata", go, { once: true });
}
function albumSeek(t) {
  document.body.classList.add("alb-begun");
  alb.t = Math.max(0, Math.min(alb.len - 0.05, t));
  if (alb.cuts) { const [a, b] = CUTS[pieceAt(alb.t)]; if (alb.t < a || alb.t > b - 1) alb.t = a; }
  const i = pieceAt(alb.t); if (srcOf(i)) { thread(i, alb.t - tapeFrom(i)); if (alb.playing) tape[deck].play().catch(() => albumPlay(false)); } else { tape.forEach((a) => a.pause()); onTape = -1; }
  albumText();
}
function albumPlay(on) {
  if (on && alb.t >= alb.len - 0.1) alb.t = 0;
  alb.playing = on; document.body.classList.toggle("alb-on", on);
  const b = $("#alb-play"); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Pause" : "Listen");
  if (on) albumSeek(alb.t); else tape.forEach((a) => a.pause());
  keepAwake();
}
let albTold = -1;
function albumText() {
  const i = pieceAt(alb.t), q = ALBUM.pieces[i];
  $("#alb-now").textContent = clockOf(alb.t);
  [...albLine.children].forEach((b, n) => { const Q = ALBUM.pieces[n]; b.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, (alb.t - Q.start) / (Q.end - Q.start))).toFixed(4)})`; b.classList.toggle("now", n === i); b.firstChild.style.setProperty("--at", Math.min(1, Math.max(0, (alb.t - Q.start) / (Q.end - Q.start)))); });
  if (albTold === i) return; albTold = i;
  $("#alb-part").textContent = `${["I", "II"][q.part]} ${ALBUM.parts[q.part]}`; $("#alb-name").textContent = q.name;
}
function stepAlbum(dt) {
  alb.k += ((alb.on ? 1 : 0) - alb.k) * (1 - Math.exp(-dt / (alb.on ? 1.8 : 1.1))); if (!alb.on && alb.k < 0.004) alb.k = 0; if (alb.on && alb.k > 0.997) alb.k = 1;
  uniforms.uAlbA.value = alb.k;
  if (!alb.k) { if (alb.was) { alb.was = false; uniforms.uSunDir.value.copy(sunNow); lineMat.opacity = 0.6; } return; }
  alb.was = true;
  if (entered && dawn.t >= 1) lineMat.opacity = 0.6 * (1 - alb.k);
  uniforms.uSunDir.value.lerpVectors(sunNow, nightSun, alb.k).normalize();   // it is always night here
  if (alb.playing) {
    const i = pieceAt(alb.t), a = tape[deck];
    if (srcOf(i) && onTape === i) {
      if (a.ended || a.currentTime >= ALBUM.pieces[i].end - tapeFrom(i) - 0.02) { if (i + 1 < ALBUM.pieces.length) albumSeek(ALBUM.pieces[i + 1].start + 0.001); else { albumPlay(false); alb.t = alb.cuts ? 0 : alb.len; } }
      else if (a.readyState > 1) alb.t = Math.min(ALBUM.pieces[i].end - 0.001, tapeFrom(i) + a.currentTime);
    } else { alb.t += dt * alb.rate; if (alb.t >= alb.len) { alb.t = alb.len; albumPlay(false); } else if (srcOf(pieceAt(alb.t))) albumSeek(alb.t); }
    if (alb.cuts && alb.playing) { const i = pieceAt(alb.t); if (alb.t >= CUTS[i][1]) { if (i + 1 < CUTS.length) albumSeek(CUTS[i + 1][0]); else { albumPlay(false); alb.t = 0; } } }
    tape[deck].volume = (ALBUM.pieces[pieceAt(alb.t)] || {}).whole ? cutGain(alb.t) : 1;
    albumText();
  }
  const ease_ = 1 - Math.exp(-dt / 0.5), far = camera.position.distanceTo(controls.target), reach = 92 * THREE.MathUtils.clamp(far / 1200, 0.05, 1.2);
  const begun = alb.playing || alb.t > 0;       // before the first sound nothing is lit
  PASS.forEach((P, i) => { const w = begun && alb.on ? sounds(i, alb.t) : { s: 0, n: 0 }, g = alb.playing ? cutGain(alb.t) : 1; w.s *= g; w.n *= g; P.s += (w.s - P.s) * ease_; P.n += (w.n - P.n) * ease_; });
  const top = PASS.filter((P) => P.s > 0.003).sort((a, b) => b.s - a.s);
  uniforms.uAlbL.value.forEach((l, n) => { const P = top[n]; if (P) l.set(P.p.x, P.p.z, reach, P.s); else l.w = 0; });
}
function placeAlbum() {
  if (!alb.built) return;
  for (const P of PASS) {
    if (P.s < 0.01 && P.n < 0.01) { P.el.classList.add("off"); continue; }
    place(P.el, P.p, false); if (!P.left) P.el.classList.toggle("left", (tmp.x + 1) / 2 * stage.clientWidth + 30 + (P.w ??= P.el.lastChild.offsetWidth) > stage.clientWidth); P.el.firstChild.style.opacity = P.s; P.el.lastChild.style.opacity = P.n;
  }
}
$("#album-btn").addEventListener("click", enterAlbum); $("#album-btn").hidden = !ALBUM.shown; $("#alb-by").textContent = ALBUM.by;
if (location.hash === "#album") { $("#album-btn").hidden = false; document.body.classList.add("to-album"); }
addEventListener("hashchange", () => { if (location.hash === "#album") enterAlbum(); });
$("#alb-leave").addEventListener("click", leaveAlbum);
$("#alb-play").addEventListener("click", () => albumPlay(!alb.playing));
$("#alb-length").textContent = ALBUM.length; if (ALBUM.out) { $("#alb-out").href = ALBUM.link; $("#alb-out").hidden = false; }
albBar.classList.toggle("cuts", alb.cuts);
addEventListener("resize", () => { if (alb.on && !flight) { const v = albumView(); controls.maxDistance = alb.far * 1.15; camera.position.copy(v.p); controls.target.copy(v.c); } });

/* ───────────── keyboard ───────────── */
// the arrow keys on a slider move the slider, not the map as well
document.querySelectorAll("input").forEach((i) => i.addEventListener("keydown", (e) => e.stopPropagation()));
addEventListener("keydown", (e) => {
  if (alb.on) { if (e.key === "Escape") leaveAlbum(); else if (e.code === "Space" && !e.target.matches("button, input")) { e.preventDefault(); albumPlay(!alb.playing); } return; }
  if (!entered || photoFull.open || e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input, textarea")) return;
  if (e.key === "Escape" && !panel.hidden) closePanel();
  if (e.code === "Space" && !panel.hidden && !e.target.matches("button")) { e.preventDefault(); player.toggle(); }
  if (/^[0-9]$/.test(e.key)) { const i = (+e.key + 9) % 10; if (SHRINES[i]) openShrine(i); }   // 1–9, and 0 for the tenth
});

/* ───────────── phones ───────────── */
// how the map is moved, said once, gone with the first touch
function showTouchHint() {
  if (!touch) return;
  const el = $("#touch-hint"); el.hidden = false; requestAnimationFrame(() => el.classList.add("on"));
  const off = () => { el.classList.remove("on"); setTimeout(() => (el.hidden = true), 900); removeEventListener("pointerdown", off, true); };
  setTimeout(() => addEventListener("pointerdown", off, true), 600); setTimeout(off, 9000);
}
// iOS: treat the page's sound as playback, so the silent switch doesn't mute what is generated here
try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
// the pilgrimage goes on by itself, so the screen stays awake for it
let wake = null;
async function keepAwake() {
  const want = (PIL.on || alb.playing) && !document.hidden;
  try {
    if (want && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); if (!PIL.on && !alb.playing) wake.release(); }
    else if (!want && wake) await wake.release();
  } catch (_) { wake = null; }
}
document.addEventListener("visibilitychange", () => {
  keepAwake();
  if (!document.hidden && player.isPlaying() && player.ctx && player.ctx.state !== "running") player.ctx.resume().catch(() => {});   // after a call or the lock screen
});

/* ───────────── boot ───────────── */
const enter = $("#enter");
/* The whole map at once: everything it consists of is fetched side by side, built while the page is still dark,
   and then comes up together, land, sea and sky, out to the horizon. Nothing is added to the picture afterwards. */
const fetchImage = (name) => new Promise((done) => {
  const im = new Image();
  im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => done(im));
  im.onerror = () => done(null);
  im.src = TERRAIN + name;
});
const small = (a, b) => fetchImage(isSmall ? a : b);
Promise.all([
  small("europe-s.png", "europe.png"),   // half the pixels: phones draw only every second one (tools/europe_small.mjs)
  small("globe-s.webp?v=3", "globe.webp?v=3"), small("europe-base-s.webp?v=3", "europe-base.webp?v=3"), small("globe-sea.png?v=2", "globe-h.png?v=2"),
]).then(async ([img, world, core, outer]) => {
  if (!img) { $("#boot-status").textContent = "terrain data could not be loaded"; return; }
  eu = makeCloud(img, { world: EU.world, relief: EU.relief, keepLand: isSmall ? 0.9 : 0.86, keepSea: EU_SEA, stride: 1, rim: isSmall ? 20 : 40, rimLand: isSmall ? 110 : 40, rows: [[], []] });
  euGroup.add(eu.points, eu.more);
  uniforms.uEuSize.value.set(eu.W, eu.D); eu.total = eu.count;
  await new Promise((r) => setTimeout(r));   // a breath for the page between the two large pieces of work
  buildGlobe({ world, core, outer });
  useView(eu);
  controls.target.copy(START.target); camera.position.copy(startPos());
  buildShrines();
  buildWay();
  initWeather();
  resize();
  dawn.t = 0; stepDawn(0);
  loop();
  document.body.classList.add("ready");
  enterMap();
}).catch((e) => setTimeout(() => { throw e; }));   // reaches the page's own error notice (fieldrec.html)
// the map comes up out of the dark, once
const dawn = { t: 1, frames: 0 };
function stepDawn(dt) {
  if (dawn.t >= 1) return;
  if (mode !== "europe") { dawn.t = 1; return; }     // inside a scan, that view leads the light
  if (dawn.frames++ > 2) dawn.t = Math.min(1, dawn.t + (reduceMotion ? 1 : Math.min(dt, 0.05) / 2.8));   // the first frames carry everything to the graphics card
  const v = sstep(0, 1, dawn.t);
  uniforms.uForm.value = v; lineMat.opacity = 0.6 * v; isoMat.opacity = 0.5 * v; isoMatBold.opacity = 0.8 * v;
}

// no gate: the map is there as soon as it can be drawn (sound begins with a click anyway)
function enterMap() {
  entered = true;
  document.body.classList.add("entered");
  if (location.hash === "#album") setTimeout(enterAlbum, 1200);
  showTouchHint();
  // the scans of all shrines are fetched quietly in the background, so a descent never waits for one
  // (not on phones or when saving data: there each scan loads while the camera flies down to it)
  if (!isSmall && !(navigator.connection && navigator.connection.saveData)) SHRINES.forEach((s, i) => s.scan !== false && setTimeout(() => { new Image().src = TERRAIN + (s.terrain || s.id.toLowerCase() + ".png") + "?v=7"; }, 1500 + i * 700));
  enter.classList.add("gone");
  setTimeout(() => (enter.hidden = true), 900);
}

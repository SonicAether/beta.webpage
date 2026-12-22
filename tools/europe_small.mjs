// The overview for phones: every second pixel of assets/terrain/europe.png, copied exactly.
// (The file packs heights into its channels, so it must never be scaled with interpolation.)
// Run after europe.png has changed: node tools/europe_small.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync, deflateSync } from "node:zlib";

const dir = new URL("../assets/terrain/", import.meta.url);
const src = readFileSync(new URL("europe.png", dir));
let at = 8, W, H, type; const idat = [];
while (at < src.length) {
  const n = src.readUInt32BE(at), k = src.toString("latin1", at + 4, at + 8), d = src.subarray(at + 8, at + 8 + n);
  if (k === "IHDR") { W = d.readUInt32BE(0); H = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || ![2, 6].includes(type) || d[12]) throw new Error("expected 8-bit RGB(A), not interlaced"); }
  if (k === "IDAT") idat.push(d);
  at += 12 + n;
}
const C = type === 6 ? 4 : 3;
const paeth = (a, b, c) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
const raw = inflateSync(Buffer.concat(idat)), S = W * C, px = Buffer.alloc(S * H);
for (let y = 0; y < H; y++) {
  const f = raw[y * (S + 1)];
  for (let i = 0; i < S; i++) {
    const a = i >= C ? px[y * S + i - C] : 0, b = y ? px[(y - 1) * S + i] : 0, c = y && i >= C ? px[(y - 1) * S + i - C] : 0;
    px[y * S + i] = raw[y * (S + 1) + 1 + i] + [0, a, b, (a + b) >> 1, f === 4 ? paeth(a, b, c) : 0][f];
  }
}
const w = Math.ceil(W / 2), h = Math.ceil(H / 2), s = w * 3, small = Buffer.alloc(s * h);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.copy(small, y * s + x * 3, 2 * y * S + 2 * x * C, 2 * y * S + 2 * x * C + 3);
const out = Buffer.alloc((s + 1) * h);
for (let y = 0; y < h; y++) {                       // the filter with the smallest residue, row by row
  let best = null, sum = Infinity, bf = 0;
  for (let f = 0; f < 5; f++) {
    const row = Buffer.alloc(s); let t = 0;
    for (let i = 0; i < s; i++) {
      const a = i >= 3 ? small[y * s + i - 3] : 0, b = y ? small[(y - 1) * s + i] : 0, c = y && i >= 3 ? small[(y - 1) * s + i - 3] : 0;
      row[i] = small[y * s + i] - [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]; t += row[i] < 128 ? row[i] : 256 - row[i];
    }
    if (t < sum) { sum = t; best = row; bf = f; }
  }
  out[y * (s + 1)] = bf; best.copy(out, y * (s + 1) + 1);
}
const crc32 = (b) => { let c = -1; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
const chunk = (k, d) => { const b = Buffer.concat([Buffer.from(k, "latin1"), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
const png = Buffer.concat([src.subarray(0, 8), chunk("IHDR", head), chunk("IDAT", deflateSync(out, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
writeFileSync(new URL("europe-s.png", dir), png);
console.log(`${W}×${H} → ${w}×${h}, ${(src.length / 1e6).toFixed(1)} MB → ${(png.length / 1e6).toFixed(1)} MB`);

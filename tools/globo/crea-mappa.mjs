// Prepara la mappa del globo "Dove siamo": legge i contorni delle terre emerse (Natural Earth 1:50m,
// dominio pubblico, file land-50m.json del pacchetto world-atlas) e scrive public/assets/globo/terre.png:
// immagine equirettangolare in scala di grigi con la DISTANZA DALLA COSTA (campo di distanza con segno).
//   grigio 128 = linea di costa, più chiaro = dentro la terra, più scuro = in mare (1 livello = STEP gradi).
// Lo shader del globo (public/assets/js/globo.js) da questa sola immagine ricava: forma degli adesivi,
// bordo bianco, ombra sul mare e quanto si sollevano i bordi.
// Uso (dalla cartella sito-astro):  node tools/globo/crea-mappa.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../public/assets/globo/terre.png');
const W = 2048, H = 1024;            // 0,176° per pixel
const SS = 3;                        // sottocampionamento per una costa morbida
const STEP = 0.035;                  // gradi per livello di grigio: copre da -4,5° (mare) a +4,4° (terra)
const MIN_AREA = 0.35;               // isole più piccole (gradi² circa) eliminate: diventerebbero puntini

// --- TopoJSON → anelli [lon, lat] ---
const topo = JSON.parse(fs.readFileSync(path.join(here, 'land-50m.json'), 'utf8'));
const { scale, translate } = topo.transform;
const arcs = topo.arcs.map(arc => {
  let x = 0, y = 0;
  return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; });
});
const ring = ids => {
  const pts = [];
  for (const id of ids) {
    const a = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
    pts.push(...(pts.length ? a.slice(1) : a));
  }
  return pts;
};
const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return s / 2; };
const rings = [];
for (const g of topo.objects.land.geometries) {
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  for (const poly of polys) {
    const outer = ring(poly[0]);
    if (Math.abs(area(outer)) < MIN_AREA) continue;   // isoletta: via, con i suoi eventuali buchi
    rings.push(outer);
    for (const hole of poly.slice(1)) { const r = ring(hole); if (Math.abs(area(r)) >= MIN_AREA) rings.push(r); }
  }
}
// l'Antartide nei dati chiude il polo con un bordo lungo -180/180 e il parallelo -90: va bene per il riempimento

// --- riempimento (regola pari/dispari, linee di scansione) a SS× risoluzione ---
const SW = W * SS, SH = H * SS;
const fine = new Uint8Array(SW * SH);
const edges = [];
for (const r of rings) {
  // i contorni che passano la linea del cambio di data saltano da +180 a -180: si "srotolano" (longitudini
  // continue) e si disegnano anche spostati di ±360°. L'Antartide, che gira attorno al polo, resta com'è.
  const u = [[r[0][0], r[0][1]]];
  let shift = 0;
  for (let i = 1; i < r.length; i++) {
    const d = r[i][0] - r[i - 1][0];
    if (d > 180) shift -= 360; else if (d < -180) shift += 360;
    u.push([r[i][0] + shift, r[i][1]]);
  }
  const closing = r[0][0] - r[r.length - 1][0];
  const net = shift + (closing > 180 ? -360 : closing < -180 ? 360 : 0);
  const copies = net === 0 ? [-360, 0, 360] : [0];
  const pts = net === 0 ? u : r;
  for (const off of copies) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const x0 = (pts[j][0] + off + 180) / 360 * SW, y0 = (90 - pts[j][1]) / 180 * SH;
    const x1 = (pts[i][0] + off + 180) / 360 * SW, y1 = (90 - pts[i][1]) / 180 * SH;
    if (y0 !== y1) edges.push(y0 < y1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0]);
  }
}
edges.sort((a, b) => a[1] - b[1]);
const xs = [];
for (let y = 0, start = 0; y < SH; y++) {
  const cy = y + 0.5; xs.length = 0;
  while (start < edges.length && edges[start][3] <= cy && edges[start][1] <= cy) start++;   // (solo ottimizzazione parziale)
  for (let e = start; e < edges.length && edges[e][1] <= cy; e++) {
    const [x0, y0, x1, y1] = edges[e];
    if (cy >= y0 && cy < y1) xs.push(x0 + (cy - y0) / (y1 - y0) * (x1 - x0));
  }
  xs.sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(SW - 1, Math.floor(xs[k + 1] - 0.5));
    fine.fill(1, y * SW + a, y * SW + b + 1);
  }
}

// il polo sud è tutto Antartide (i dati lo chiudono a -89,999°: l'ultima fila resterebbe "mare")
fine.fill(1, Math.floor((90 + 85) / 180 * SH) * SW);

// --- trasformata di distanza esatta (Felzenszwalb) su sfera: per riga la x vale cos(lat) ---
const INF = 1e20;
function dt1(f, n, w, d, v, z) {        // f: costi, w: peso al quadrato della coordinata
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do { const p = v[k]; s = ((f[q] + w * q * q) - (f[p] + w * p * p)) / (2 * w * (q - p)); } while (s <= z[k] && --k >= 0);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = w * (q - p) * (q - p) + f[p]; }
}
// distanza (in gradi) da ogni pixel al più vicino pixel con mask=target; gestisce il giro di longitudine
function distance(mask, target) {
  const pad = W >> 2, PW = W + 2 * pad;          // 90° di margine a destra e sinistra per il giro del mondo
  const grid = new Float64Array(PW * H);
  const f = new Float64Array(Math.max(PW, H)), d = new Float64Array(Math.max(PW, H));
  const v = new Int32Array(Math.max(PW, H)), z = new Float64Array(Math.max(PW, H) + 1);
  const deg = 360 / W;
  for (let y = 0; y < H; y++) {
    const lat = 90 - (y + 0.5) * 180 / H, c = Math.max(0.02, Math.cos(lat * Math.PI / 180));
    for (let x = 0; x < PW; x++) f[x] = mask[y * W + ((x - pad + W) % W)] === target ? 0 : INF;
    dt1(f, PW, (c * deg) ** 2, d, v, z);
    grid.set(d.subarray(0, PW), y * PW);
  }
  const res = new Float64Array(W * H), w = (180 / H) ** 2;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = grid[y * PW + x + pad];
    dt1(f, H, w, d, v, z);
    for (let y = 0; y < H; y++) res[y * W + x] = Math.sqrt(d[y]);
  }
  return res;
}

// copertura per pixel (0..1) dal riempimento fine, poi maschera binaria a 0,5
const cover = new Float32Array(W * H), land = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let s = 0;
  for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += fine[(y * SS + j) * SW + x * SS + i];
  cover[y * W + x] = s / (SS * SS); land[y * W + x] = cover[y * W + x] >= 0.5 ? 1 : 0;
}
const toSea = distance(land, 0), toLand = distance(land, 1);
const half = 180 / H / 2;
const gray = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  // distanza con segno corretta di mezzo pixel, e affinata con la copertura sul bordo
  let sd = land[i] ? toSea[i] - half : -(toLand[i] - half);
  if (Math.abs(sd) < 2 * half) sd = (cover[i] - 0.5) * 2 * half;
  gray[i] = Math.max(0, Math.min(255, Math.round(128 + sd / STEP)));
}

// --- PNG in scala di grigi (filtro "Up": i gradienti morbidi si comprimono bene) ---
function png(w, h, px) {
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 2;
    for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = (px[y * w + x] - (y ? px[(y - 1) * w + x] : 0)) & 255;
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
const file = png(W, H, gray);
fs.writeFileSync(out, file);
console.log(`terre.png: ${W}×${H}, ${rings.length} contorni, ${(file.length / 1024).toFixed(0)} KB`);

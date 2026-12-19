// Build assets/geo/th-outline.json (Thailand outer border as [lat,lng] rings) from geoBoundaries.
// Source:  https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/THA/ADM1/geoBoundaries-THA-ADM1_simplified.topojson
// License: ODbL 1.0 (OpenStreetMap contributors / geoBoundaries)
// Usage:   node scripts/build-th-outline.mjs <in.topojson> <outDir>
// Run by hand when the border needs regenerating; not part of CI.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [, , inPath, outDir] = process.argv;
const t = JSON.parse(readFileSync(inPath, 'utf8'));
const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate;
const TOL = 0.004; // degrees (~400 m)
const r4 = v => Math.round(v * 1e4) / 1e4;

// decode arcs -> [[lng,lat],...]
const arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });

function dp(pts) { // Douglas-Peucker
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { // เส้นปิด (เกาะที่เป็นวงเดียว) จุดต้นกับจุดปลายเป็นจุดเดียวกัน ใช้ระยะถึงจุดนั้นแทน ไม่งั้นทั้งวงหายเหลือจุดเดียว
      const d = L > 1e-12 ? Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L : Math.hypot(pts[i][0] - ax, pts[i][1] - ay); if (d > md) { md = d; mi = i; } }
    if (md > TOL) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// simplify per arc (shared borders simplify identically so seams stay closed)
const sarcs = arcs.map(a => dp(a).map(([x, y]) => [r4(x), r4(y)]));
const arcPts = i => (i >= 0 ? sarcs[i] : sarcs[~i].slice().reverse());

const geoms = Object.values(t.objects)[0].geometries;
const polys = g => (g.type === 'Polygon' ? [g.arcs] : g.arcs);

// Country border: arcs used exactly once are the outer edge; chain them into rings.
const used = new Map();
for (const g of geoms) for (const p of polys(g)) for (const ring of p) for (const i of ring) { const k = i >= 0 ? i : ~i; used.set(k, (used.get(k) || 0) + 1); }
const segs = [];
for (const g of geoms) for (const p of polys(g)) for (const ring of p) for (const i of ring) if (used.get(i >= 0 ? i : ~i) === 1) segs.push(arcPts(i));
const key = p => p[0] + ',' + p[1];
const byStart = new Map(); segs.forEach((s, i) => { const k = key(s[0]); (byStart.get(k) || byStart.set(k, []).get(k)).push(i); });
const done = new Uint8Array(segs.length); const rings = [];
for (let i = 0; i < segs.length; i++) {
  if (done[i]) continue;
  done[i] = 1; const ring = [...segs[i]]; const start = key(ring[0]);
  for (let guard = 0; guard < segs.length && key(ring[ring.length - 1]) !== start; guard++) {
    const nx = (byStart.get(key(ring[ring.length - 1])) || []).find(j => !done[j]);
    if (nx == null) break;
    done[nx] = 1; ring.push(...segs[nx].slice(1));
  }
  if (ring.length >= 4) rings.push(ring.map(([x, y]) => [y, x])); // [lat,lng] for Leaflet
}
mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/th-outline.json', JSON.stringify({ source: 'geoBoundaries THA ADM1 (OpenStreetMap, ODbL 1.0)', rings }));
console.log({ rings: rings.length, ringSizes: rings.map(r => r.length).sort((a, b) => b - a).slice(0, 8) });

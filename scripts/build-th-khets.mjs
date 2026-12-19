// ใช้: node build-th-khets.mjs <in.topojson> <out.json>
// สร้างข้อมูลเขต กฟภ. 12 เขตจากขอบเขตจังหวัด (geoBoundaries THA ADM1, OSM, ODbL 1.0)
// ผลลัพธ์ (พิกัด [lat,lng]): { khets:[{code, rings, center}], mea:{rings}, dividers:[line], provLines:[line] }
import { readFileSync, writeFileSync } from 'node:fs';
const [, , inPath, outPath] = process.argv;

// จังหวัดในแต่ละเขต (ข้อเท็จจริงสาธารณะ: การแบ่งเขตรับผิดชอบของ กฟภ.)
const KHETS = {
  'กฟน.1': ['Chiang Mai', 'Mae Hong Son', 'Chiang Rai', 'Phayao', 'Lampang', 'Lamphun'],
  'กฟน.2': ['Phitsanulok', 'Phichit', 'Kamphaeng Phet', 'Tak', 'Sukhothai', 'Phrae', 'Nan', 'Uttaradit'],
  'กฟน.3': ['Lopburi', 'Sing Buri', 'Chai Nat', 'Uthai Thani', 'Nakhon Sawan', 'Phetchabun'],
  'กฟฉ.1': ['Udon Thani', 'Khon Kaen', 'Nong Bua Lam Phu', 'Loei', 'Nong Khai', 'Bueng Kan', 'Nakhon Phanom', 'Sakon Nakhon'],
  'กฟฉ.2': ['Ubon Ratchathani', 'Amnat Charoen', 'Mukdahan', 'Kalasin', 'Maha Sarakham', 'Roi Et', 'Yasothon', 'Si Sa Ket'],
  'กฟฉ.3': ['Nakhon Ratchasima', 'Chaiyaphum', 'Buri Ram', 'Surin'],
  'กฟก.1': ['Phra Nakhon Si Ayutthaya', 'Ang Thong', 'Saraburi', 'Pathum Thani', 'Nakhon Nayok', 'Prachin Buri', 'Sa Kaeo'],
  'กฟก.2': ['Chon Buri', 'Chachoengsao', 'Rayong', 'Chanthaburi', 'Trat'],
  'กฟก.3': ['Nakhon Pathom', 'Samut Sakhon', 'Suphan Buri', 'Kanchanaburi'],
  'กฟต.1': ['Phetchaburi', 'Prachuap Khiri Khan', 'Chumphon', 'Ranong', 'Samut Songkhram', 'Ratchaburi'],
  'กฟต.2': ['Nakhon Si Thammarat', 'Trang', 'Krabi', 'Phuket', 'Phangnga', 'Surat Thani'],
  'กฟต.3': ['Yala', 'Narathiwat', 'Pattani', 'Songkhla', 'Satun', 'Phatthalung'],
};
const MEA = ['Bangkok', 'Nonthaburi', 'Samut Prakan']; // พื้นที่การไฟฟ้านครหลวง

const t = JSON.parse(readFileSync(inPath, 'utf8'));
const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate;
const TOL = 0.004;
const r4 = v => Math.round(v * 1e4) / 1e4;
const arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
function dp(pts) {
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
const sarcs = arcs.map(a => dp(a).map(([x, y]) => [r4(x), r4(y)]));
const arcPts = i => (i >= 0 ? sarcs[i] : sarcs[~i].slice().reverse());
const ll = pts => pts.map(([x, y]) => [y, x]);

const geoms = Object.values(t.objects)[0].geometries;
const polys = g => (g.type === 'Polygon' ? [g.arcs] : g.arcs);
const nameOf = g => g.properties.shapeName.replace(/ Province$/, '');
const groupOf = new Map();
for (const [code, ps] of Object.entries(KHETS)) for (const p of ps) groupOf.set(p, code);
for (const p of MEA) groupOf.set(p, 'MEA');
const missing = geoms.map(nameOf).filter(n => !groupOf.has(n));
if (missing.length) throw new Error('ไม่รู้จังหวัด: ' + missing.join(', '));
if (groupOf.size !== geoms.length) throw new Error(`จับคู่ ${groupOf.size} จาก ${geoms.length}`);

// arc ไหนใช้โดยกลุ่มใดบ้าง
const users = new Map(); // arcIdx -> [group,...]
for (const g of geoms) for (const p of polys(g)) for (const ring of p) for (const i of ring) {
  const k = i >= 0 ? i : ~i; (users.get(k) || users.set(k, []).get(k)).push(groupOf.get(nameOf(g)));
}
const dividers = [], provLines = [];
for (const [k, gs] of users) {
  if (gs.length !== 2) continue; // ขอบนอกประเทศ
  (gs[0] === gs[1] ? provLines : dividers).push(ll(sarcs[k]));
}
// รวมจังหวัดในกลุ่มเป็นวงขอบของกลุ่ม: arc ที่ใช้ครั้งเดียวภายในกลุ่ม
function mergeGroup(group) {
  const gg = geoms.filter(g => groupOf.get(nameOf(g)) === group);
  const cnt = new Map();
  for (const g of gg) for (const p of polys(g)) for (const ring of p) for (const i of ring) { const k = i >= 0 ? i : ~i; cnt.set(k, (cnt.get(k) || 0) + 1); }
  const segs = [];
  for (const g of gg) for (const p of polys(g)) for (const ring of p) for (const i of ring) if (cnt.get(i >= 0 ? i : ~i) === 1) segs.push(arcPts(i));
  const key = p => p[0] + ',' + p[1];
  const byStart = new Map(); segs.forEach((s, i) => { const k = key(s[0]); (byStart.get(k) || byStart.set(k, []).get(k)).push(i); });
  const done = new Uint8Array(segs.length); const rings = [];
  for (let i = 0; i < segs.length; i++) {
    if (done[i]) continue; done[i] = 1; const ring = [...segs[i]]; const start = key(ring[0]);
    for (let guard = 0; guard < segs.length && key(ring[ring.length - 1]) !== start; guard++) {
      const nx = (byStart.get(key(ring[ring.length - 1])) || []).find(j => !done[j]); if (nx == null) break;
      done[nx] = 1; ring.push(...segs[nx].slice(1));
    }
    if (ring.length >= 4) rings.push(ll(ring));
  }
  return rings;
}
function center(rings) { // จุดกลางแบบถ่วงพื้นที่ของวงที่ใหญ่ที่สุด
  const r = rings.slice().sort((a, b) => b.length - a.length)[0];
  let A = 0, cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][1] * r[i][0] - r[i][1] * r[j][0]; A += f; cx += (r[j][1] + r[i][1]) * f; cy += (r[j][0] + r[i][0]) * f; }
  return [r4(cy / (3 * A)), r4(cx / (3 * A))];
}
const khets = Object.keys(KHETS).map(code => { const rings = mergeGroup(code); return { code, rings, center: center(rings) }; });
const out = { source: 'geoBoundaries THA ADM1 (OpenStreetMap, ODbL 1.0); การแบ่งเขต กฟภ. 12 เขต', khets, mea: { rings: mergeGroup('MEA') }, dividers, provLines };
writeFileSync(outPath, JSON.stringify(out));
console.log({ khets: khets.map(k => k.code + ':' + k.rings.length), mea: out.mea.rings.length, dividers: dividers.length, provLines: provLines.length });

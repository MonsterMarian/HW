// 3D model pro KAŽDOU fyzickou součástku (mm, y = 0 deska). Pořadí: model z kusovníku (rozměry z rešerše) →
// skutečné pouzdro karty NV1 (boardScene) → obecný model podle druhu a názvu dílu (ODHAD tvaru, ne přesný díl).
import * as THREE from 'three';
import { buildModel } from '../views/economic/models.js';
import { buildRealPart } from '../views/physics/boardScene.js';
import * as P from '../views/physics/packages.js';

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.58, metalness: 0.06, ...o });
const C = { black: 0x17181b, pcb: 0x1f5a34, silver: 0xc3c8ce, gold: 0xd4af37, die: 0x3a3f4a, grey: 0x8a8f96, alu: 0xb9bec4, tan: 0xc9a46a, yellow: 0xd9a520, purple: 0x5b3f8f, blue: 0x2c5fa8, white: 0xe6e3dc, pad: 0x8fb5d9 };
const box = (w, h, d, c, x = 0, y0 = 0, z = 0, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); m.position.set(x, y0 + h / 2, z); return m; };
const cyl = (r, h, c, x = 0, y0 = 0, z = 0, o, seg = 28) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(c, o)); m.position.set(x, y0 + h / 2, z); return m; };
const grp = (...o) => { const g = new THREE.Group(); o.flat().forEach((x) => g.add(x)); return g; };
// n kusů v mřížce (u pasivů „desítky až stovky“ – ukázka několika kusů)
const grid = (n, step, make) => grp(Array.from({ length: n }, (_, i) => { const o = make(i); o.position.x += (i % 4 - 1.5) * step; o.position.z += (Math.floor(i / 4) - (Math.ceil(n / 4) - 1) / 2) * step; return o; }));

const S = {
  bga: (w, die = w * 0.55, h = 0.6, label) => grp(box(w, 1.1, w, C.pcb, 0, 0.35), box(die, h, die, label === 'hbm' ? C.silver : C.die, 0, 1.45, 0, { metalness: 0.5, roughness: 0.3 }),
    ...Array.from({ length: 36 }, (_, i) => cyl(0.3, 0.35, C.silver, ((i % 6) - 2.5) * w / 7, 0, (Math.floor(i / 6) - 2.5) * w / 7, { metalness: 0.9 }, 10))),
  mem: (w = 14, d = 12) => grp(box(w, 1.0, d, C.black, 0, 0.3), ...Array.from({ length: 24 }, (_, i) => cyl(0.25, 0.3, C.silver, ((i % 6) - 2.5) * 1.6, 0, (Math.floor(i / 6) - 1.5) * 1.6, { metalness: 0.9 }, 10))),
  qfn: (w = 4) => grp(box(w, 0.85, w, C.black), ...Array.from({ length: 4 }, (_, i) => box(i % 2 ? 0.3 : w * 0.8, 0.2, i % 2 ? w * 0.8 : 0.3, C.silver, i === 1 ? w / 2 : i === 3 ? -w / 2 : 0, 0, i === 0 ? w / 2 : i === 2 ? -w / 2 : 0, { metalness: 0.9 }))),
  soic8: () => grp(box(4.9, 1.5, 3.9, C.black, 0, 0.15), ...Array.from({ length: 8 }, (_, i) => box(0.4, 0.25, 1.0, C.silver, ((i % 4) - 1.5) * 1.27, 0, (i < 4 ? 1 : -1) * 2.4, { metalness: 0.9 }))),
  dip8: () => P.dipMm({ pins: 8, bw: 9.8, bd: 6.4, h: 3.3, standoff: 0.6, row: 7.62 }),
  to220: () => grp(box(10, 4.5, 9, C.black, 0, 0, 0), box(10, 1.3, 6, C.silver, 0, 0, -7.5, { metalness: 0.8 }), cyl(1.8, 1.4, C.black, 0, 0, -7.5), ...[-3.4, -1.7, 0, 1.7, 3.4].map((x) => box(0.8, 0.5, 13, C.silver, x, 1.6, 10.5, { metalness: 0.9 }))),
  mlcc: (n = 8) => grid(n, 3.2, () => grp(box(1.2, 0.8, 1.25, C.tan), box(0.3, 0.82, 1.27, C.silver, -0.75, 0, 0, { metalness: 0.9 }), box(0.3, 0.82, 1.27, C.silver, 0.75, 0, 0, { metalness: 0.9 }))),
  res: (n = 8) => grid(n, 3.2, () => grp(box(1.4, 0.45, 1.25, C.black), box(0.3, 0.5, 1.27, C.silver, -0.85, 0, 0, { metalness: 0.9 }), box(0.3, 0.5, 1.27, C.silver, 0.85, 0, 0, { metalness: 0.9 }))),
  rnet: (n = 4) => grid(n, 5, () => grp(box(3.2, 0.5, 1.6, C.black), ...Array.from({ length: 8 }, (_, i) => box(0.3, 0.52, 0.4, C.silver, ((i % 4) - 1.5) * 0.8, 0, (i < 4 ? 1 : -1) * 0.75, { metalness: 0.9 })))),
  elyt: (n = 4, r = 3.2, h = 5.4) => grid(n, r * 2.6, () => grp(box(r * 2.1, 0.8, r * 2.1, C.black), cyl(r, h, C.silver, 0, 0.8, 0, { metalness: 0.7 }), cyl(r * 0.98, 0.1, C.blue, 0, 0.8 + h, 0))),
  poly: (n = 6) => grid(n, 7, () => grp(box(5.6, 0.8, 5.6, C.black), cyl(2.6, 5, C.purple, 0, 0.8, 0, { metalness: 0.4 }), cyl(2.55, 0.1, C.silver, 0, 5.8, 0, { metalness: 0.8 }))),
  tant: (n = 2) => grid(n, 6, () => grp(box(3.5, 1.9, 2.8, C.yellow), box(0.8, 0.4, 2.2, C.silver, -1.9, 0, 0, { metalness: 0.9 }), box(0.8, 0.4, 2.2, C.silver, 1.9, 0, 0, { metalness: 0.9 }), box(0.6, 0.02, 2.8, 0x6b4a10, -1.2, 1.9, 0))),
  ferrite: (n = 6) => grid(n, 4, () => grp(box(1.6, 0.8, 0.8, C.grey), box(0.3, 0.82, 0.82, C.silver, -0.8, 0, 0, { metalness: 0.9 }), box(0.3, 0.82, 0.82, C.silver, 0.8, 0, 0, { metalness: 0.9 }))),
  choke: (n = 4) => grid(n, 14, () => grp(box(11, 6, 10, C.grey, 0, 0, 0, { roughness: 0.8 }), box(11.2, 1, 3, C.silver, 0, 0, 0, { metalness: 0.8 }))),
  drmos: (n = 6) => grid(n, 8, () => S.qfn(5)),
  vrm: () => grp(...[0, 1, 2, 3].map((i) => { const g = grp(box(11, 6, 10, C.grey, 0, 0, 0, { roughness: 0.8 }), box(5, 0.9, 5, C.black, 0, 0, 10)); g.position.x = (i - 1.5) * 14; return g; })),
  xtal: (freq = '25.000') => P.hc49u({ lines: [{ text: freq, font: 'bold 60px monospace' }, { text: 'MHz', font: 'bold 54px monospace' }] }),
  xtalSmd: () => grp(box(3.2, 0.8, 2.5, C.silver, 0, 0.1, 0, { metalness: 0.8 }), box(3.2, 0.1, 2.5, C.tan)),
  header: (cols = 4, rows = 2, color = C.black) => grp(box(cols * 2.54 + 1, 2.5, rows * 2.54 + 1, color), ...Array.from({ length: cols * rows }, (_, i) => box(0.64, 8.5, 0.64, C.gold, ((i % cols) - (cols - 1) / 2) * 2.54, 0, (Math.floor(i / cols) - (rows - 1) / 2) * 2.54, { metalness: 0.9 }))),
  power8: () => grp(box(21, 13, 10, C.black), ...Array.from({ length: 8 }, (_, i) => box(4, 4, 0.5, 0x050505, ((i % 4) - 1.5) * 4.6, 2 + Math.floor(i / 4) * 5.5, -5.1))),
  ports: (kinds) => grp(kinds.map((k, i) => { const w = k === 'dvi' ? 39 : k === 'hdmi' ? 15 : 16; const g = grp(box(w, k === 'dvi' ? 12 : 6, 12, C.silver, 0, 0, 0, { metalness: 0.8 }), box(w * 0.8, k === 'dvi' ? 8 : 4, 0.4, 0x050505, 0, 1, -6.1)); g.position.x = i * 42 - (kinds.length - 1) * 21; return g; })),
  sojSocket: () => grp(box(28, 3, 13, C.black, 0, 0, 0, { roughness: 0.7 }), box(24, 3.1, 7, 0x050505, 0, 0, 0)),
  fan: (r = 45, n = 1) => grp(Array.from({ length: n }, (_, k) => { const g = grp(cyl(r * 0.3, 10, C.black, 0, 0, 0), ...Array.from({ length: 9 }, (_, i) => { const b = box(r * 0.65, 1.2, r * 0.22, C.black, 0, 4, 0); b.geometry.translate(r * 0.55, 0, 0); b.rotation.y = (i / 9) * Math.PI * 2; b.rotation.x = 0.35; return b; }), cyl(r * 1.05, 2, C.grey, 0, 0, 0, { transparent: true, opacity: 0.35 })); g.position.x = (k - (n - 1) / 2) * r * 2.3; return g; })),
  heatsink: (L = 250, W = 100, H = 30, fins = 30) => grp(box(L, 4, W, C.alu, 0, 0, 0, { metalness: 0.7, roughness: 0.35 }), ...Array.from({ length: fins }, (_, i) => box(L, H, 0.8, C.alu, 0, 4, (i / (fins - 1) - 0.5) * (W - 2), { metalness: 0.7, roughness: 0.35 }))),
  cooler: () => grp(S.heatsink(230, 110, 28, 40), ...[-30, 0, 30].map((z) => { const h = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 200, 16), mat(C.gold, { metalness: 0.9, roughness: 0.3 })); h.rotation.z = Math.PI / 2; h.position.set(0, 2, z); return h; }), box(240, 1.5, 115, C.black, 0, -3, 0)),
  pads: () => grp(...[0, 1, 2, 3].map((i) => box(i ? 14 : 40, 1.5, i ? 12 : 30, i ? C.pad : 0x9a9aa0, i ? -30 + i * 20 : 0, 0, i ? 30 : -10, { roughness: 0.9 }))),
  cdin: () => S.header(4, 1, C.white),
  card: (L = 170, W = 100) => grp(box(L, 1.6, W, C.pcb), box(L * 0.9, 25, W * 0.85, C.black, -L * 0.03, 1.6, 0), box(70, 1.6, 8, C.gold, -L * 0.15, 0, W / 2 - 4, { metalness: 0.9 })),
  generic: (c = C.grey) => box(20, 8, 15, c),
};

// rozpoznání podle id / názvu (pořadí = priorita)
const RULES = [
  [/hbm2/, () => S.bga(11, 8, 0.7, 'hbm')], [/gp100|ga104|gm107|^gpu|gpu_die|_die$/, (p) => S.bga(/gm107/.test(p.id) ? 23 : 37.5, /gm107/.test(p.id) ? 11 : 20)],
  [/gddr|ddr4|ddr3|dram(?!_256)|nand|vnand/, () => S.mem()], [/drmos|power stage/i, () => S.drmos()], [/up9512|uP9|vrm_ctrl/i, () => S.qfn(4)],
  [/_vrm$/, () => S.vrm()], [/vbios|eeprom_93|spi flash/i, () => S.soic8()], [/opamp|lf35/i, () => S.dip8()], [/lm2941|to-?220/i, () => S.to220()],
  [/mlcc|keramick/i, () => S.mlcc()], [/_res$|rezistor/i, () => S.res()], [/rnet|sít/i, () => S.rnet()], [/elyt|elektrolyt/i, () => S.elyt()],
  [/poly|polymer/i, () => S.poly()], [/tant/i, () => S.tant()], [/ferrite|ferit/i, () => S.ferrite()], [/choke|tlumivk/i, () => S.choke()],
  [/_caps$/, () => grp(S.mlcc(8), (() => { const g = S.poly(4); g.position.z = 18; return g; })())],
  [/xtal|krystal/i, (p) => (/hc-?49/i.test(p.name) ? S.xtal((p.name.match(/[\d,]+\s*MHz/)?.[0] ?? '').replace(/\s*MHz/, '').replace(',', '.') || '25.000') : S.xtalSmd())],
  [/8pin|eps|_8pin/i, () => S.power8()], [/_out$|výstup/i, (p) => S.ports(/dvi/i.test(p.name) ? ['dvi', 'dp'] : ['hdmi', 'dp', 'dp', 'dp'])],
  [/sojsock|patice/i, () => S.sojSocket()], [/cdin/, () => S.cdin()], [/_fan$|ventil/i, (p) => S.fan(/3060/.test(p.id) ? 45 : 25, /3060/.test(p.id) ? 2 : 1)],
  [/_hs$|chladič p100|pasivní chladič/i, () => S.heatsink(250, 100, 30, 36)], [/cooler|heatpipe/i, () => S.cooler()], [/pads|podložk/i, () => S.pads()],
];
const NV1_TYPES = { pi5c3245: 'BUS_SWITCH_32', nvsgp: 'SEGA_ASIC', hdr2x5: 'SEGA_HEADER' };
const PKG = { de15: () => P.de15(), gameport_10p: () => P.rj45(), jack35: () => grp(...[0, 1, 2].map((i) => { const j = P.jack35(); j.position.x = (i - 1) * 14; return j; })) };
const KIND = { 'Čip': () => S.bga(25, 12), 'Paměť': () => S.mem(), 'Pasivní': () => S.mlcc(), 'Konektor a kabel': () => S.header(), 'Chlazení': () => S.heatsink(120, 80, 25, 16), 'Napájení': () => S.qfn(5), 'Deska a karta': () => S.card() };

/** Jak model vznikl: 'bom' (kusovník, rozměry z rešerše) / 'real' (pouzdro podle fotky karty) / 'generic' (odhad podle typu). */
export function partModelSource(p) {
  if (p.item?.model) return 'bom';
  if (p.drill && /^(NV1_CORE|RAMDAC_STG1764|DRAM_256K16|AD1845|EPROM_27C256)$/.test(p.drill) || NV1_TYPES[p.id] || PKG[p.id]) return 'real';
  return 'generic';
}

/** 3D model jednoho dílu (mm). Nikdy nevrací prázdno – v nejhorším obecný kvádr podle druhu. */
export function buildPartModel(p) {
  if (p.item?.model) return buildModel(p.item);
  const t = NV1_TYPES[p.id] ?? (/^[A-Z0-9_]+$/.test(p.drill ?? '') ? p.drill : null);
  const real = t && buildRealPart({ type: t, id: t, label: p.name, single: true });
  if (real) return real;
  if (PKG[p.id]) return PKG[p.id]();
  const key = `${p.id} ${p.name}`;
  const rule = RULES.find(([re]) => re.test(key));
  return rule ? rule[1](p) : (KIND[p.kind] ?? S.generic)();
}

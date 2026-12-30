import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CatmullRomCurve3, Vector3 } from 'three';
import { PROJECTS } from '../src/engine/projects.js';
import { anatomyFigure, myPcParts, myPcP100Parts } from '../src/views/anatomy/figures.js';

const [nv1, pc, my] = PROJECTS;

test('ANATOMY: můj PC – díly ve skříni, periferie mimo výkres, bez kolize', () => {
  const { items, offFigure, svg } = anatomyFigure(my);
  assert.deepEqual(offFigure, ['my_monitor', 'my_keyboard', 'my_mouse', 'my_mic']);
  assert.equal(items.length, my.bom.length - 4);
  assert.doesNotMatch(svg, /plná délka PCIe/);
});

// kvádry b = [x, y, z, š, h, v]; dotyk do 1 mm není kolize
const hit = (a, b) => [0, 1, 2].every((k) => Math.min(a.b[k] + a.b[k + 3], b.b[k] + b.b[k + 3]) - Math.max(a.b[k], b.b[k]) > 1);

test('ANATOMY: skříň Armis AR1 – díly mého PC se vejdou a nekolidují', () => {
  const { parts, shell } = myPcParts();
  const [w, d, h] = [shell.W, shell.D, shell.H];
  for (const { key, b } of parts) assert.ok(b[0] >= 0 && b[1] >= 0 && b[2] >= 0 && b[0] + b[3] <= w && b[1] + b[4] <= d && b[2] + b[5] <= h, `${key} je mimo skříň`);
  const by = (key) => parts.find((p) => p.key === key);
  // deska má krabici i s konektory, proto se s ní porovnává jen zdroj
  for (const [a, b] of [['psu', 'board'], ['psu', 'odd'], ['psu', 'fan'], ['gpu', 'hdd'], ['cooler', 'fan'], ['cooler', 'gpu'], ['cooler', 'psu'], ['cooler', 'ram0'], ['fan_front', 'gpu'], ['fan_front', 'hdd'], ['fan_front', 'odd']]) assert.ok(!hit(by(a), by(b)), `${a} × ${b}`);
});

test('ANATOMY: 2× P100 v Armis AR1 – koš na disky překáží spodní kartě, čísla výřezu sedí s poznámkou v kusovníku', () => {
  const hdd = myPcParts().parts.find((p) => p.key === 'hdd');
  const { parts, cutout } = myPcP100Parts();
  assert.ok(!parts.some((p) => p.key === 'hdd'));
  assert.deepEqual(parts.filter((p) => p.id === 'p100').map((p) => hit(p, hdd)), [false, true]);
  const note = PROJECTS[3].bom.find((i) => i.id === 'my_case').note;
  const [, size, over] = cutout.note.match(/(\d+ × \d+ mm).*(~\d+ mm)/);
  assert.ok(note.includes(`výřez ${size}`) && note.includes(`přečnívají ${over}`), cutout.note);
  assert.ok(note.includes(`${Math.round(cutout.box[2])}–${Math.round(cutout.box[3])} mm nad stolem`), String(cutout.box));
  // co čelem prochází, vejde se do otvoru
  const [x0, x1, z0, z1] = cutout.box;
  for (const { key, b } of parts.filter((p) => ['shroud', 'blower'].includes(p.id))) assert.ok(b[0] >= x0 && b[0] + b[3] <= x1 && b[2] >= z0 && b[2] + b[5] <= z1, key);
});

test('ANATOMY: P100 sedí kontakty ve slotech desky, kabely od zdrojů končí v redukcích a neprocházejí díly', () => {
  const { parts, joints, cables, port } = myPcP100Parts();
  const inside = ([x, y, z], [bx, by, bz, w, d, h]) => x > bx && x < bx + w && y > by && y < by + d && z > bz && z < bz + h;
  for (const { card, box } of joints.filter((j) => j.slot)) {
    const { b } = parts.find((p) => p.key === card);
    const pcb = b[2] + b[5] - 2.3; // deska karty 1,5–3,1 mm od její zadní strany
    for (const y of [45.65, 45.65 + 83]) assert.ok(inside([b[0] + 4, b[1] + y, pcb], box), `${card}: kontakt ${y} mm mimo slot`); // B1 a B82 podle CEM 3.0
  }
  const sockets = parts.filter((p) => p.wire).flatMap((p) => p.wire.sockets);
  assert.equal(sockets.length, 4);
  for (const s of sockets) assert.equal(cables.filter((c) => inside(c.at(-1), s.map((v, k) => (k < 3 ? v - 0.1 : v + 0.2)))).length, 1);
  const curve = (pts) => new CatmullRomCurve3(pts.map((p) => new Vector3(...p))).getPoints(200).map((v) => v.toArray());
  const solid = parts.filter((p) => !['eps_cable', 'shroud'].includes(p.id) && !['rear', 'floor'].includes(p.key));
  for (const pts of [...cables, ...parts.filter((p) => p.wire).map((p) => p.wire.path)].map(curve)) {
    for (const q of pts) {
      assert.equal(solid.find((p) => inside(q, p.b))?.key, undefined, String(q.map(Math.round)));
      if (q[1] > 0 && q[1] < 2) assert.ok(inside(q, port), `kabel jde zadní stěnou mimo otvor: ${q}`);
    }
  }
});

test('ANATOMY: rozložené díly mého PC (i s 2× P100) zůstanou nad stolem', () => {
  for (const { key, b, explode } of [...myPcParts().parts, ...myPcP100Parts().parts]) assert.ok(b[2] + explode[2] >= 0, key);
});

test('ANATOMY: oba projekty mají výkres bez NaN, i rozložený', () => {
  for (const p of PROJECTS) {
    assert.ok(p.views.includes('anatomy'), p.id);
    for (const explode of [0, 0.5, 1]) {
      const { svg } = anatomyFigure(p, { explode });
      assert.match(svg, /^<svg[^>]+viewBox="0 0 1000 680"/);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    }
  }
});

test('ANATOMY: každý díl PC má očíslovaný popisek podle kusovníku', () => {
  const { items, offFigure } = anatomyFigure(pc);
  assert.deepEqual(items.map((i) => i.n), pc.bom.map((_, i) => i + 1));
  assert.deepEqual(offFigure, []);
});

test('ANATOMY: karta NV1 – mimo výkres jen periferie, čipy z PCB', () => {
  const { items, offFigure, svg } = anatomyFigure(nv1);
  assert.deepEqual(offFigure, ['crt', 'speakers', 'pad']);
  assert.equal(items.length, nv1.bom.length - 3);
  assert.ok(svg.includes('data-part="pcb"'));
});

test('ANATOMY: kolize P100 s krytem nad limit 312 mm se ukáže jen ve složeném stavu', () => {
  assert.match(anatomyFigure(pc, { explode: 0 }).svg, /312 mm \(plná délka PCIe\)/);
  assert.doesNotMatch(anatomyFigure(pc, { explode: 1 }).svg, /plná délka PCIe/);
});

test('ANATOMY: zvýrazněný díl je jantarový (lit)', () => {
  const { svg } = anatomyFigure(pc, { focus: 'pwm_ctrl' });
  assert.match(svg, /data-part="pwm_ctrl" class="an-focus"/);
});

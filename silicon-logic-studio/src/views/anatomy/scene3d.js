// ANATOMY 3D – stavba scény: stejná sestava jako 2D výkres (figures.js), ale z přesných 3D modelů dílů z ECONOMIC
// (models.js) natočených do skutečné polohy ve skříni. Otáčení myší, rozložení posuvníkem, čísla dílů.
import * as THREE from 'three';
import { std } from '../physics/common.js';
import { buildModel } from '../economic/models.js';
import { ASSEMBLIES, nv1Parts } from './figures.js';

// osy sestavy (x od desky, y dopředu, z nahoru) → three.js (Y nahoru): X = x, Y = z, Z = -y
const AXIS = { x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] };
const axisVec = (s) => new THREE.Vector3(...AXIS[s.replace('-', '')]).multiplyScalar(s.startsWith('-') ? -1 : 1);
const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);

/**
 * Natočí model podle orient a posune ho do krabice sestavy b = [x, y, z, w, d, h] (zarovnání k desce, podlaze a zadní stěně).
 * dims = zarovnat podle jmenovitých rozměrů dílu, ne podle toho, co z něj trčí (ouško záslepky, kabely).
 */
function place(obj, orient, b, dims) {
  const [a, c, e] = orient.map(axisVec);
  const basis = new THREE.Matrix4().makeBasis(a, c, e);
  obj.applyMatrix4(basis);
  const box = dims
    ? new THREE.Box3(new THREE.Vector3(-dims[0] / 2, 0, -dims[1] / 2), new THREE.Vector3(dims[0] / 2, dims[2], dims[1] / 2)).applyMatrix4(basis)
    : new THREE.Box3().setFromObject(obj);
  obj.position.add(new THREE.Vector3(b[0] - box.min.x, b[2] - box.min.y, -b[1] - box.max.z));
}

const CHASSIS_MAT = {
  floor: () => std(0x2a2c30, { metalness: 0.6, roughness: 0.45 }),
  rear: () => std(0x2a2c30, { metalness: 0.6, roughness: 0.45 }),
  tray: () => std(0x24262a, { metalness: 0.6, roughness: 0.45 }),
  board: () => std(0x14532d, { roughness: 0.45 }),
  psu685: () => std(0x9aa0a7, { metalness: 0.85, roughness: 0.35 }),
  cooler: () => std(0x1a1b1e, { roughness: 0.6 }),
  retention: () => std(0x111214, { roughness: 0.7 }),
  bays: () => std(0x6b7078, { metalness: 0.7, roughness: 0.4 }),
};

function boxMesh([x, y, z, w, d, h], mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.copy(toThree([x + w / 2, y + d / 2, z + h / 2]));
  return m;
}

const tube = (pts, r, mat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(toThree)), pts.length * 12, r, 10), mat);

/** Redukce 2× PCIe 8 pin → EPS zapojená v kartě: zástrčka, dva svazky vodičů a zásuvky na jejich koncích. */
function pluggedAdapter({ path, plug, sockets, axis }) {
  const g = new THREE.Group();
  const black = std(0x232326, { roughness: 0.55 }), wires = std(0x3a3d42, { roughness: 0.6 });
  g.add(boxMesh(plug, black));
  for (const [i, s] of sockets.entries()) {
    g.add(boxMesh(s, black));
    const [x, y, z, w, d, h] = s, side = i ? 4 : -4;
    const end = axis === 'z' ? [x + w / 2, y + d / 2, z] : [x + w / 2, y + d, z + h / 2];
    g.add(tube([...path.map(([px, py, pz], k) => (k ? [px, py + (axis === 'z' ? side : 0), pz] : [px + side, py, pz])), end], 3, wires));
  }
  return g;
}

/** Jantarové místo spoje, vidět i skrz díly, které ho zakrývají. */
function jointMark(b) {
  const g = new THREE.Group();
  const look = { color: 0xffa909, transparent: true, depthTest: false, depthWrite: false };
  const fill = boxMesh(b, new THREE.MeshBasicMaterial({ ...look, opacity: 0.4 }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(fill.geometry), new THREE.LineBasicMaterial(look));
  edges.position.copy(fill.position);
  fill.renderOrder = edges.renderOrder = 10;
  return g.add(fill, edges);
}

/** Sestaví scénu: { root, parts: [{ id, group, base, explode }], clash, cables, joints: [{ label, group, at, lead }] } */
export function buildAnatomyScene(project) {
  const isPc = project.id in ASSEMBLIES;
  const model = isPc ? ASSEMBLIES[project.id]() : nv1Parts(project.circuit);
  const bom = new Map(project.bom.map((it) => [it.id, it]));
  const root = new THREE.Group();
  const parts = [];
  for (const p of model.parts) {
    const g = new THREE.Group();
    const item = p.item || bom.get(p.id); // p.item = díl bez vlastního řádku kusovníku (ventilátor skříně)
    if (p.box) g.add(boxMesh(p.b, (CHASSIS_MAT[p.key] || CHASSIS_MAT.tray)())); // skříň = jednoduché desky
    else if (p.wire) g.add(pluggedAdapter(p.wire));
    else if (item) {
      const m = buildModel(p.freqHz ? { ...item, model: { ...item.model, freqHz: p.freqHz } } : item);
      place(m, p.orient || ['x', 'z', '-y'], p.b, isPc && item.dims); // čipy karty NV1 nemají počátek ve středu půdorysu
      g.add(m);
    }
    g.userData.partId = p.id;
    root.add(g);
    parts.push({ id: p.id, key: p.key, group: g, explode: toThree(p.explode) });
  }
  let clash = null;
  if (isPc) {
    // sundaný bok a víko: čárkované hrany skříně
    const { W, D, H } = model.shell;
    const pts = [[W, 0, 0], [W, D, 0], [W, D, 0], [0, D, 0], [W, 0, H], [W, D, H], [W, D, H], [0, D, H], [0, D, H], [0, 0, H], [0, 0, H], [W, 0, H], [W, 0, 0], [W, 0, H], [W, D, 0], [W, D, H], [0, D, 0], [0, D, H]].map(toThree);
    const edges = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x7a7d82, dashSize: 8, gapSize: 6 }));
    edges.computeLineDistances();
    root.add(edges);
  }
  if (model.cutout) {
    // čelo skříně se skutečným otvorem, jeho okraj jantarově; při rozložení odjede dopředu
    const { id, y, box, explode } = model.cutout, [x0, x1, z0, z1] = box;
    const { layout } = bom.get(id).model;
    const amber = new THREE.MeshBasicMaterial({ color: 0xffa909, transparent: true, opacity: 0.9, depthWrite: false });
    const group = new THREE.Group();
    const front = buildModel({ dims: null, model: { kind: 'atxFront', layout, cutout: box } });
    place(front, ['-x', 'z', 'y'], [layout.bulge, layout.sheet, layout.feet]);
    group.add(front);
    for (const b of [[x0, y, z0 - 2, x1 - x0, 1, 2], [x0, y, z1, x1 - x0, 1, 2], [x0 - 2, y, z0 - 2, 2, 1, z1 - z0 + 4], [x1, y, z0 - 2, 2, 1, z1 - z0 + 4]]) group.add(boxMesh(b, amber));
    group.userData.partId = id;
    root.add(group);
    parts.push({ id, key: 'front', group, explode: toThree(explode) });
  }
  let cables = null;
  const joints = [];
  if (model.joints) {
    // kabely od zdrojů (jen ve složeném stavu) a otvor po záslepce, kterým jdou dovnitř
    cables = new THREE.Group();
    const sleeve = std(0x3a3d42, { roughness: 0.6 });
    for (const path of model.cables) cables.add(tube(path, 4, sleeve));
    root.add(cables, boxMesh(model.port, new THREE.MeshBasicMaterial({ color: 0x000000 })));
    // místa, kde se karty připojují k PC: slot zůstane na desce, protikus odjede s kartou, vodicí čára je spojuje
    for (const { card, slot, box, label } of model.joints) {
      const { group, explode } = parts.find((p) => p.key === card);
      group.add(jointMark(box));
      const [x, y, z, w, d, h] = box;
      const at = toThree([x + w / 2, y + d / 2, z + h + 6]); // štítek nad značkou
      if (!slot) { joints.push({ label, group, at, lead: null }); continue; }
      root.add(jointMark(box));
      const lead = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), explode]), new THREE.LineDashedMaterial({ color: 0xffa909, dashSize: 6, gapSize: 4, transparent: true, depthTest: false }));
      lead.computeLineDistances();
      lead.position.copy(toThree([x + w / 2, y + d / 2, z + h / 2]));
      lead.renderOrder = 10;
      root.add(lead);
      joints.push({ label, group: root, at, lead });
    }
  }
  if (model.clash) {
    // limit plné délky PCIe a přesah krytu + ventilátoru za něj (jen ve složeném stavu)
    clash = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: 0xde3b3d, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    clash.add(boxMesh([12, model.clash.y0, 40, 158, 0.6, 160], red));
    for (const p of model.parts.filter((q) => q.id === 'blower' || q.id === 'shroud')) {
      const [x0, y0, z0, w, d, h] = p.b;
      if (y0 + d > model.clash.y0) clash.add(boxMesh([x0, Math.max(y0, model.clash.y0), z0, w, y0 + d - Math.max(y0, model.clash.y0), h], new THREE.MeshBasicMaterial({ color: 0xde3b3d, transparent: true, opacity: 0.28, depthWrite: false })));
    }
    root.add(clash);
  }
  if (!isPc) {
    // deska karty NV1 z obrysu PCB pohledu
    const shape = new THREE.Shape(model.card.map(([x, y]) => new THREE.Vector2(x, -y))); // po otočení: -y tvaru → Z = -y sestavy
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false });
    geo.rotateX(Math.PI / 2); // tvar (x, y) → podlaha, vytlačení nahoru
    const pcb = new THREE.Mesh(geo, std(0x14532d, { roughness: 0.45 }));
    pcb.position.y = 1.6;
    root.add(pcb);
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = o.material.depthTest !== false; o.receiveShadow = true; } });
  return { root, parts, clash, cables, joints, camera: model.camera || [0.75, 0.55, 0.75] };
}


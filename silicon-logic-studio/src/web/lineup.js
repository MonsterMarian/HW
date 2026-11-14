// Řada dílů / strojů vedle sebe pro 3D okno (Stage3D) a stránku dílu.
import * as THREE from 'three';
import { buildPartModel } from './partModels.js';
import { buildMachine } from './fab/machineModels.js';
import { fabById } from './fab/index.js';

// Rozloží skupiny [{ objs: [{obj,…}], … }] do řad podle velikosti (největší první), dno na y = 0.
function lineup(groups) {
  const sized = groups.map((g) => {
    const b = new THREE.Box3();
    for (const m of g.mods) { m.obj.updateMatrixWorld(true); b.union(new THREE.Box3().setFromObject(m.obj)); }
    return { ...g, b, w: b.max.x - b.min.x, d: b.max.z - b.min.z };
  }).sort((a, b) => b.w * b.d - a.w * a.d);
  const area = sized.reduce((a, g) => a + (g.w + 1) * (g.d + 1), 0);
  const rowW = Math.max(sized[0]?.w ?? 1, Math.sqrt(area) * 1.4);
  let x = 0, z = 0, rowD = 0;
  const out = [];
  for (const g of sized) {
    const gap = Math.max(g.w, g.d) * 0.25 + 0.5;
    if (x > 0 && x + g.w > rowW) { x = 0; z += rowD; rowD = 0; }
    const off = new THREE.Vector3(x - g.b.min.x, -g.b.min.y, z - g.b.min.z);
    g.mods.forEach((m, i) => {
      m.obj.position.add(off);
      out.push({ ...m, label: i === 0 ? new THREE.Vector3((g.b.min.x + g.b.max.x) / 2 + off.x, g.b.max.y + off.y, (g.b.min.z + g.b.max.z) / 2 + off.z) : null });
    });
    x += g.w + gap; rowD = Math.max(rowD, g.d + gap);
  }
  return out;
}

export const partsLineup = (parts) => lineup(parts.map((p) => ({ mods: [{ name: p.name, system: p.kind, partId: p.id, obj: buildPartModel(p) }] })));
export const machinesLineup = (ids) => lineup(ids.map((id) => ({ mods: buildMachine(id).map((m) => ({ ...m, name: `${fabById(id)?.name ?? id}: ${m.name}`, system: fabById(id)?.name ?? id })) })));


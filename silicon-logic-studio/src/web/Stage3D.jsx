// 3D okno vložené do stránky: řada dílů nebo strojů vedle sebe. Klik na text na stránce → `focus` zvýrazní
// díly, kterým text patří (ostatní zprůhlední), klik na díl ve 3D → `onPickPart`.
import React, { useMemo } from 'react';
import { Explorer } from './Explorer.jsx';
import { modelRoot } from './parts.js';


export function Stage3D({ title, build, focus, onPickPart, height = '60vh' }) {
  const circuit = useMemo(() => modelRoot(title), [title]);
  return (
    <div className="relative border border-(--line)" style={{ height }}>
      <Explorer key={title} view="physics" circuit={circuit} title={title} rootKey="__model" level={1} build={build} focus={focus} onPickPart={onPickPart} compact
        onOpenPart={(id) => window.location.assign(`#/d/${id}`)} />
    </div>
  );
}

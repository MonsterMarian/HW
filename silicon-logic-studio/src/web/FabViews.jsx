// Stránky výroby: stroje, materiály a dodavatelé, výrobní postupy dílů a cesty k vlastnímu čipu.
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Stage3D } from './Stage3D.jsx';
import { partsLineup, machinesLineup } from './lineup.js';
import { ExternalLink } from 'lucide-react';
import { MACHINES, MATERIALS, PROCESSES, ROUTES, fabById, processesOf, usageOf, DISTRIBUTORS, PART_BUY, MACHINE_BUY, SERVICES, GPU_BUILD, CARDS, machinesOf, searchUrl } from './fab/index.js';
import { Fact } from './ResearchViews.jsx';
import { partById, childrenOf } from './parts.js';
import { researchOf } from './research/index.js';
import { partModelSource } from './partModels.js';

const WorldMap = lazy(() => import('./WorldMap.jsx'));
const A = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-(--accent-amber) hover:underline text-xs"><ExternalLink size={10} />{children}</a>;
const Chip = ({ id }) => { const f = fabById(id); return f ? <a href={`#/d/${id}`} className="web-chip">{f.name}</a> : <span className="web-chip opacity-60">{id}</span>; };
const Sources = ({ list }) => (list?.length ? <div className="flex flex-col gap-0.5 mt-2"><b className="text-xs">Zdroje</b>{list.map((s) => <A key={s} href={s}>{s}</A>)}</div> : null);

// body na mapu, vrstvy FAB_LAYERS: 0 výrobce stroje, 1 dodavatel materiálu, 2 továrna procesu
const plantsOf = (list, stage, part) => list.flatMap((c) => (c.plants ?? []).filter((x) => x.lat != null).map((x) => ({ stage, name: c.name, place: x.name, country: x.country, lat: x.lat, lon: x.lon, part })));
export const PlacesMap = ({ points }) => (points.length
  ? <Suspense fallback={<div className="meta">NAČÍTÁM MAPU…</div>}><WorldMap points={points} legend="fab" /></Suspense>
  : <p className="text-sm text-(--text-muted)">Místa výroby se nepodařilo doložit.</p>);

function Usage({ id }) {
  const u = usageOf(id);
  if (!u.length) return <p className="text-sm text-(--text-muted)">V žádném zmapovaném výrobním postupu.</p>;
  return <ul className="text-sm flex flex-col gap-1">{u.map(({ key, process, step }, i) => <li key={i}><a href={`#/fab/processes#${key}`} className="text-(--accent-amber) hover:underline">{process.name}</a> – {step.name}</li>)}</ul>;
}

export function FabOverview({ p }) {
  const companies = p.makers ?? p.suppliers ?? [];
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <section className="web-card">
        <h3 className="meta mb-2">{p.kind === 'Stroj' ? 'Co stroj dělá' : 'K čemu je'}</h3>
        <p className="text-sm">{p.what} <Fact fact={p.fact} /></p>
        {p.example && <p className="text-sm mt-2"><b>Příklad:</b> {p.example}</p>}
        {p.specs?.length > 0 && <table className="web-table mt-2"><tbody>{p.specs.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>}
        {p.price && <p className="text-sm mt-2"><b>Cena:</b> {p.price}</p>}
        {p.size && <p className="text-sm mt-1"><b>Rozměr:</b> {p.size.join(' × ')} m (přibližně)</p>}
        <Sources list={p.sources} />
      </section>
      <section className="web-card">
        <h3 className="meta mb-2">{p.kind === 'Stroj' ? 'Kdo ho vyrábí a kde' : 'Dodavatelé a kde vyrábějí'}</h3>
        <table className="web-table"><tbody>{companies.map((c) => (
          <tr key={c.name}><td className="font-semibold">{c.name}</td><td>{c.country}</td><td>{c.share ?? ''}</td><td className="text-xs text-(--text-muted)">{(c.plants ?? []).map((x) => x.name).join(' · ')}</td></tr>
        ))}</tbody></table>
        {p.buy?.length > 0 && (
          <>
            <h3 className="meta mt-4 mb-1">Kde koupit</h3>
            <ul className="text-sm flex flex-col gap-1.5">{p.buy.map((b) => <li key={b.url}><A href={b.url}>{b.label}</A> <span className="text-(--text-muted) text-xs">– {b.note}</span></li>)}</ul>
          </>
        )}
        {MACHINE_BUY[p.id]?.length > 0 && <><h3 className="meta mt-4 mb-1">Kde stroj pořídit</h3><MachineBuy id={p.id} /></>}
        <h3 className="meta mt-4 mb-1">Použití ve výrobě</h3>
        <Usage id={p.id} />
      </section>
      <section className="web-card md:col-span-2"><h3 className="meta mb-2">Mapa závodů</h3><div className="max-w-4xl"><PlacesMap points={plantsOf(companies, p.kind === 'Stroj' ? 0 : 1)} /></div></section>
    </div>
  );
}

// Klikatelné kroky: onStep(k, i) ukáže ve 3D stroje kroku, onMachine(id) jeden stroj (bez nich jsou to odkazy).
function ProcessCard({ k, open = true, onStep, onMachine, on }) {
  const pr = PROCESSES[k];
  return (
    <details id={k} className="web-card" open={open}>
      <summary className="cursor-pointer"><b>{pr.name}</b> <span className="text-xs text-(--text-muted)">{pr.year ?? ''}</span></summary>
      <p className="text-sm text-(--text-muted) mt-1">{pr.what}</p>
      {pr.fabs?.length > 0 && <p className="text-sm mt-2"><b>Továrny:</b> {pr.fabs.map((f, i) => <span key={i}>{i ? ' · ' : ''}{f.name} ({f.country}) <Fact fact={f.fact} /></span>)}</p>}
      <ol className="mt-3 flex flex-col gap-2">
        {pr.steps.map((s, i) => (
          <li key={i} className={`border-l-2 border-(--line) pl-3 ${onStep && s.machines?.length ? `web-click ${on === `${k}:${i}` ? 'on' : ''}` : ''}`} onClick={onStep && s.machines?.length ? () => onStep(k, i) : undefined}>
            <div className="text-sm"><b>{i + 1}. {s.name}</b> <Fact fact={s.fact} /> <A href={s.src}>zdroj</A></div>
            <div className="text-xs text-(--text-muted)">{s.what}</div>
            <div className="flex flex-wrap gap-1 mt-1">
              {(s.machines ?? []).map((id) => (onMachine
                ? <button key={id} type="button" className={`web-chip ${on === id ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={(e) => { e.stopPropagation(); onMachine(id); }}>⬢ {fabById(id)?.name ?? id}</button>
                : <Chip key={id} id={id} />))}
              {(s.materials ?? []).map((id) => <Chip key={id} id={id} />)}
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

// 3D okno vedle textu: view = co je ve scéně (díly / stroje), focus = zvýrazněné díly
function useStage(initial) {
  const [view, setView] = useState(initial);
  const [focus, setFocus] = useState(null);
  const [on, setOn] = useState(null);
  const key = `${view.kind}:${view.ids.join(',')}`;
  const build = useMemo(() => () => (view.kind === 'machines' ? machinesLineup(view.ids) : partsLineup(view.ids.map(partById).filter(Boolean))), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const showMachines = (ids, title, mark) => { setView({ kind: 'machines', ids, title }); setFocus(null); setOn(mark ?? null); };
  return { view, setView, focus, setFocus, on, setOn, build, showMachines };
}
const StageBox = ({ st, note }) => (
  <div className="lg:sticky lg:top-2 flex flex-col gap-1">
    <div className="flex items-center gap-2 text-xs"><b className="meta">3D</b><span className="truncate">{st.view.title}</span></div>
    <Stage3D title={st.view.title} build={st.build} focus={st.focus} onPickPart={(id) => { st.setFocus([id]); st.setOn(id); }} />
    <span className="text-[11px] text-(--text-muted)">{note ?? 'Klik na text vlevo ukáže ve 3D, čeho se týká. Kolečko / táhni = pohyb, dvojklik = přiblížit.'}</span>
  </div>
);

// záložka Výroba na stránce dílu: kroky vlevo, vpravo 3D dílu a po kliku stroje kroku
export function PartFab({ p }) {
  const keys = processesOf(p);
  const st = useStage({ kind: 'parts', ids: [p.id], title: p.name });
  if (!keys.length) return <p className="text-sm text-(--text-muted)">Výrobní postup pro tenhle díl není zmapovaný.</p>;
  const fabs = keys.flatMap((k) => (PROCESSES[k].fabs ?? []).filter((f) => f.lat != null).map((f) => ({ stage: 2, name: PROCESSES[k].name, place: f.name, country: f.country, lat: f.lat, lon: f.lon })));
  const all = machinesOf(keys);
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
      <div className="flex flex-col gap-4 min-w-0">
        <p className="text-sm text-(--text-muted)">Kroky výroby od suroviny po hotový díl. <b>Klik na krok</b> ukáže vpravo ve 3D jeho stroje, klik na ⬢ stroj jen ten stroj. <a href="#/fab/routes" className="text-(--accent-amber) hover:underline">Jak si nechat vyrobit vlastní čip →</a></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`web-chip ${st.view.kind === 'parts' ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={() => { st.setView({ kind: 'parts', ids: [p.id], title: p.name }); st.setOn(null); }}>Díl ve 3D</button>
          <button type="button" className={`web-chip ${st.on === 'all' ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={() => st.showMachines(all, `Všechny stroje na ${p.name} (${all.length})`, 'all')}>Všechny stroje ({all.length})</button>
        </div>
        {keys.map((k) => <ProcessCard key={k} k={k} on={st.on}
          onStep={(kk, i) => { const s = PROCESSES[kk].steps[i]; st.showMachines(s.machines, `${PROCESSES[kk].name} – ${s.name}`, `${kk}:${i}`); }}
          onMachine={(id) => st.showMachines([id], fabById(id)?.name ?? id, id)} />)}
        <div><PlacesMap points={fabs} /></div>
      </div>
      <StageBox st={st} />
    </div>
  );
}
const byCat = (list) => Object.entries(list.reduce((a, x) => ({ ...a, [x.cat]: [...(a[x.cat] ?? []), x] }), {}));
export function FabList({ kind }) {
  const list = kind === 'machines' ? MACHINES : MATERIALS;
  return (
    <div className="flex flex-col gap-5">
      {byCat(list).map(([cat, items]) => (
        <section key={cat}>
          <h2 className="meta mb-2">{cat} ({items.length})</h2>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {items.map((m) => (
              <a key={m.id} href={`#/d/${m.id}${kind === 'machines' ? '/anatomy3d' : ''}`} className="web-card hover:border-(--accent-amber) flex flex-col gap-1">
                <b>{m.name}</b>
                <span className="text-xs text-(--text-muted)">{m.what}</span>
                <span className="text-xs mt-auto pt-1">{(m.makers ?? m.suppliers).map((c) => c.name).join(', ')}</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function ProcessList() {
  const st = useStage({ kind: 'machines', ids: ['m_euv'], title: 'EUV skener' });
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
      <div className="flex flex-col gap-3 min-w-0">{Object.keys(PROCESSES).map((k) => <ProcessCard key={k} k={k} open={false} on={st.on}
        onStep={(kk, i) => { const s = PROCESSES[kk].steps[i]; st.showMachines(s.machines, `${PROCESSES[kk].name} – ${s.name}`, `${kk}:${i}`); }}
        onMachine={(id) => st.showMachines([id], fabById(id)?.name ?? id, id)} />)}</div>
      <StageBox st={st} note="Rozbal postup a klikni na krok: vpravo se ukážou jeho stroje ve 3D." />
    </div>
  );
}

export function Routes() {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
      {ROUTES.map((r) => (
        <div key={r.id} className="web-card flex flex-col gap-1">
          <b>{r.name} <Fact fact={r.fact} /></b>
          <span className="text-sm">{r.what}</span>
          {r.process && <span className="text-xs"><b>Proces:</b> {r.process}</span>}
          {r.cost && <span className="text-xs"><b>Cena:</b> {r.cost}</span>}
          {r.url && <A href={r.url}>{r.url}</A>}
          <Sources list={r.sources} />
        </div>
      ))}
    </div>
  );
}

// ── kde koupit díl / pořídit stroj ──────────────────────────────────────────────────────────────────────
const money = (o) => (o.price == null ? '' : typeof o.price === 'number' ? `${o.price.toLocaleString('cs')} ${o.currency ?? ''}` : o.price);
export function PartBuy({ id, compact }) {
  const b = PART_BUY[id];
  const q = b?.query ?? partById(id)?.name;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {b?.note && <span className={compact ? 'text-xs text-(--text-muted)' : ''}>{b.note}</span>}
      {(b?.offers ?? []).map((o, i) => (
        <span key={i}><A href={o.url}>{o.shop}</A> <span className="text-xs">{o.label}</span> {money(o) && <b className="text-xs">{money(o)}</b>} <span className="text-xs text-(--text-muted)">{o.tier}</span> <Fact fact={o.fact} /></span>
      ))}
      {q && <span className="flex flex-wrap gap-x-2 text-xs"><span className="text-(--text-muted)">Hledat „{q}“:</span>{DISTRIBUTORS.filter((d) => d.search).map((d) => <A key={d.id} href={searchUrl(d, q)}>{d.name}</A>)}</span>}
    </div>
  );
}
export function MachineBuy({ id }) {
  return (
    <ul className="text-sm flex flex-col gap-1">
      {(MACHINE_BUY[id] ?? []).map((o, i) => (
        <li key={i}><span className="web-chip">{o.tier}</span> <A href={o.url ?? o.src}>{o.label}</A> {o.price && <b className="text-xs">{o.price}</b>} <Fact fact={o.fact} />{o.note && <div className="text-xs text-(--text-muted)">{o.note}</div>}</li>
      ))}
    </ul>
  );
}

// ── Postav si kartu ─────────────────────────────────────────────────────────────────────────────────────
const descendants = (id) => childrenOf(id).flatMap((c) => [c, ...descendants(c.id)]);
const pt = (stage, name, place, part) => (place?.lat != null ? { stage, name, place: place.name, country: place.country, lat: place.lat, lon: place.lon, part } : null);
// Bod textu „co je potřeba“ → díly karty, kterých se týká (podle klíčových slov nadpisu).
function gpuFocus(g, card, parts) {
  const t = g.title;
  const chips = parts.filter((p) => p.kind === 'Čip' && /nv1|gp100|gm107|ga104/.test(p.id)).map((p) => p.id);
  const mem = parts.filter((p) => p.kind === 'Paměť' && !/bios|eprom|eeprom/i.test(`${p.id} ${p.name}`)).map((p) => p.id);
  if (/BGA|osazení/i.test(t)) return [...chips, ...mem];
  if (/paměť|gddr|hbm/i.test(t)) return mem;
  if (/bios|ovladač/i.test(t)) return parts.filter((p) => /bios|eprom/i.test(`${p.id} ${p.name}`)).map((p) => p.id);
  if (/čip|gpu|fpga/i.test(t)) return chips;
  return [card.id];
}

export function BuildCard({ id }) {
  const card = partById(CARDS.includes(id) ? id : CARDS[CARDS.length - 1]);
  const parts = descendants(card.id).filter((p) => !/edge$/.test(p.id));
  const chipKeys = [...new Set(parts.flatMap((p) => (p.kind === 'Čip' || p.kind === 'Paměť' ? processesOf(p) : [])))].filter((k) => k !== 'pcb' && k !== 'smt');
  const boardM = machinesOf(['pcb', 'smt']);
  const chipM = machinesOf(chipKeys).filter((m) => !boardM.includes(m));
  const cardView = { kind: 'parts', ids: [card.id, ...parts.map((p) => p.id)], title: `${card.name} – všechny díly` };
  const st = useStage(cardView);
  const showParts = (ids, mark) => { if (st.view.kind !== 'parts') st.setView(cardView); st.setFocus(ids); st.setOn(mark); };
  const sel = st.view.kind === 'parts' && st.focus?.length === 1 ? partById(st.focus[0]) : null;
  const selM = sel ? machinesOf(processesOf(sel)) : [];
  const points = [
    ...DISTRIBUTORS.map((d) => pt(3, d.name, d.place, 'distributor součástek')),
    ...SERVICES.map((s) => pt(5, s.name, s.place, s.what)),
    ...boardM.flatMap((m) => (MACHINE_BUY[m] ?? []).map((o) => pt(4, o.label, o.place, fabById(m)?.name))),
    ...boardM.flatMap((m) => (fabById(m)?.makers ?? []).flatMap((c) => (c.plants ?? []).map((x) => pt(0, c.name, x, fabById(m).name)))),
    ...parts.flatMap((p) => (researchOf(p.id)?.supply ?? []).filter((n) => n.stage >= 3).map((n) => pt(6, n.name, n.place, p.name))),
  ].filter(Boolean);
  const on = (mark) => (st.on === mark ? 'on' : '');
  return (
    <div className="grid xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-4 items-start">
      <div className="flex flex-col gap-5 min-w-0">
        <div className="flex flex-wrap gap-2">{CARDS.map((c) => <a key={c} href={`#/fab/build/${c}`} className={`web-chip ${c === card.id ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`}>{partById(c).name}</a>)}</div>
        <section className="web-card">
          <h2 className="meta mb-2">Co je potřeba na grafickou kartu <span className="normal-case text-(--text-muted)">· klik na bod ukáže ve 3D, čeho se týká</span></h2>
          <ol className="flex flex-col gap-1 text-sm">{GPU_BUILD.map((g, i) => (
            <li key={i} className={`web-click p-1 ${on(`g${i}`)}`} onClick={() => showParts(gpuFocus(g, card, parts), `g${i}`)}>
              <b>{i + 1}. {g.title}</b> <Fact fact={g.fact} /> <A href={g.src}>zdroj</A><div className="text-(--text-muted)">{g.text}</div>
            </li>
          ))}</ol>
        </section>
        <section className="web-card overflow-x-auto">
          <h2 className="meta mb-2">Kusovník {card.name} a kde co koupit ({parts.length} položek) <span className="normal-case text-(--text-muted)">· klik na řádek = díl ve 3D</span></h2>
          <table className="web-table"><thead><tr><th>Díl</th><th>Počet</th><th>Kde koupit</th></tr></thead>
            <tbody>
              <tr className={`web-click ${on('card')}`} onClick={() => showParts([card.id], 'card')}><td colSpan={3}><b>{card.name}</b> <span className="text-xs text-(--text-muted)">celá karta</span></td></tr>
              {parts.map((p) => (
                <tr key={p.id} className={`web-click ${on(p.id)}`} onClick={() => showParts([p.id], p.id)}>
                  <td className="min-w-44"><a href={`#/d/${p.id}`} onClick={(e) => e.stopPropagation()} className="text-(--accent-amber) hover:underline">{p.name}</a><div className="text-xs text-(--text-muted)">{p.kind} · {partModelSource(p) === 'generic' ? '3D obecný (odhad)' : '3D podle dílu'}</div></td>
                  <td className="text-xs max-w-36">{p.qty ?? '1'}</td><td><PartBuy id={p.id} compact /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="web-card">
          <h2 className="meta mb-2">Stroje na desku: výroba DPS a osazení <button type="button" className={`web-chip ml-2 ${st.on === 'boardM' ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={() => st.showMachines(boardM, `Stroje na desku (${boardM.length})`, 'boardM')}>⬢ všechny ve 3D</button></h2>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
            {boardM.map((m) => (
              <div key={m} className={`border border-(--line) p-2 web-click ${on(m)}`} onClick={() => st.showMachines([m], fabById(m)?.name ?? m, m)}>
                <b className="text-(--accent-amber)">⬢ {fabById(m)?.name ?? m}</b> <a href={`#/d/${m}`} onClick={(e) => e.stopPropagation()} className="text-xs text-(--text-muted) hover:underline">stránka stroje →</a><MachineBuy id={m} />
              </div>
            ))}
          </div>
        </section>
        <section className="web-card">
          <h2 className="meta mb-2">Nebo bez strojů: služby, které desku vyrobí a osadí</h2>
          <table className="web-table"><tbody>{SERVICES.map((s) => <tr key={s.id}><td className="font-semibold"><A href={s.url}>{s.name}</A> <Fact fact={s.fact} /></td><td>{s.place?.name} ({s.place?.country})</td><td className="text-xs">{s.what}</td><td className="text-xs">{s.price ?? ''}</td></tr>)}</tbody></table>
        </section>
        {chipM.length > 0 && (
          <section className="web-card">
            <h2 className="meta mb-2">Stroje na samotné čipy karty ({chipM.length}) – fabrika, ne dílna <button type="button" className={`web-chip ml-2 ${st.on === 'chipM' ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={() => st.showMachines(chipM, `Stroje na čipy karty (${chipM.length})`, 'chipM')}>⬢ všechny ve 3D</button></h2>
            <p className="text-sm text-(--text-muted)">Postupy: {chipKeys.map((k) => PROCESSES[k].name).join(' · ')}</p>
            <div className="flex flex-wrap gap-1 mt-2">{chipM.map((m) => <button key={m} type="button" className={`web-chip ${st.on === m ? 'border-(--accent-amber) text-(--accent-amber)' : ''}`} onClick={() => st.showMachines([m], fabById(m)?.name ?? m, m)}>⬢ {fabById(m)?.name ?? m}</button>)}</div>
          </section>
        )}
        <section className="web-card">
          <h2 className="meta mb-2">Mapa: kde se díly vyrábějí, kde je koupit a kde vzít stroje</h2>
          <PlacesMap points={points} />
        </section>
      </div>
      <div className="flex flex-col gap-2 xl:sticky xl:top-2">
        <StageBox st={st} />
        {st.view.kind === 'machines' && <button type="button" className="web-chip self-start" onClick={() => { st.setView(cardView); st.setFocus(null); st.setOn(null); }}>← zpět na díly karty</button>}
        {sel && (
          <div className="web-card text-sm">
            <b>{sel.name}</b> <a href={`#/d/${sel.id}`} className="text-xs text-(--accent-amber) hover:underline">stránka dílu →</a>
            {selM.length > 0
              ? <div className="mt-1"><span className="text-xs text-(--text-muted)">Vyrábějí ho stroje (klik = 3D):</span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    <button type="button" className="web-chip" onClick={() => st.showMachines(selM, `Stroje na ${sel.name} (${selM.length})`, 'selM')}>⬢ všechny ({selM.length})</button>
                    {selM.map((m) => <button key={m} type="button" className="web-chip" onClick={() => st.showMachines([m], fabById(m)?.name ?? m, m)}>⬢ {fabById(m)?.name ?? m}</button>)}
                  </div></div>
              : <p className="text-xs text-(--text-muted) mt-1">Výroba tohohle dílu zatím není zmapovaná.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
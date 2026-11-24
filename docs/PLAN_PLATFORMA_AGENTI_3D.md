# Plán: platforma pro AI agenty – návrh hardwaru od tranzistorů po kartu, zobrazení ve 3D

Datum: 2026-11-24

## 1. Cíl
AI agenti vytvářejí vlastní návrhy hardwaru (např. grafické karty) v **textových souborech
se standardními formáty**. Uživatel návrh prohlíží ve **2D i 3D** a může se zanořovat:
**karta → čip → blok → hradlo → tranzistor → vrstvy křemíku**.

Hlavní princip: **návrh je oddělený od prohlížeče.** Agent edituje jen soubory v `designs/`,
prohlížeč je pouze čte. (Dnes je karta NV1 zadrátovaná v JS kódu aplikace – to se mění.)

## 2. Úrovně a formáty

| Úroveň | Formát | Nástroj (open source) | Ověření | Zobrazení |
|---|---|---|---|---|
| L0 Tranzistor (elektricky) | SPICE netlist `.sp` | ngspice | simulace, průběhy | schéma + graf |
| L1 Tranzistor (fyzicky) | GDSII `.gds` (+ zdroj Magic `.mag`) | Magic, KLayout, PDK **SkyWater sky130** | DRC, LVS (netgen) | **3D vrstvy čipu** |
| L2 Hradla, bloky | Verilog `.v` | Icarus/Verilator, Yosys | testbench, syntéza | schéma hradel |
| L3 Čip (layout) | GDSII z toku RTL→GDS | OpenROAD / OpenLane 2 | DRC, LVS, timing | **3D čipu** |
| L4 Deska / karta | tscircuit `.tsx` | tscircuit CLI (`tsci`) | DRC, autorouter | schéma, PCB, **3D desky** |

Propojení úrovní: buňky L0/L1 tvoří knihovnu pro L2/L3 (vlastní nebo standardní
`sky130_fd_sc_hd`), čip z L3 je v L4 komponenta s footprintem a odkazem na `chip/`.

## 3. Struktura repozitáře (cílová)

```
HW/
  AGENTS.md                 pravidla pro agenty (jak tvořit a ověřovat návrh)
  designs/
    _example-inverter/      minimální ukázka všech úrovní
    nv1-diamond-edge/       převedená stávající karta
    <nazev-navrhu>/
      design.yaml           manifest: název, autor (agent), úrovně, vstupní soubory
      board/board.tsx       L4
      chip/rtl/*.v          L2
      chip/tb/*_tb.v        testbenche
      chip/cells/*.sp       L0
      chip/layout/*.mag|gds L1/L3
      build/                generované výstupy (v .gitignore)
      README.md             zdroje, předpoklady, stav
  lib/                      sdílené buňky, čipy, footprinty, 3D modely
  tools/
    build.py                jeden příkaz: postaví a ověří návrh -> build/ + report.json
    gds2glb.py              GDS -> 3D model (vrstvy vytažené podle tloušťky z PDK)
  viewer/                   webový prohlížeč (React + three.js)
  legacy/                   stávající silicon-logic-studio a skripty (do doby převodu)
```

## 4. Prohlížeč (viewer)
- Seznam návrhů z `designs/*/design.yaml`, u každého stav ověření z `report.json`.
- Záložky: **Schéma / PCB / 3D deska** (komponenty tscircuit), **Čip 3D** (GLB z GDS),
  **Hradla** (netlist z Yosys, např. netlistsvg), **SPICE** (průběhy z ngspice).
- Zanořování: klik na čip → bloky → buňka → tranzistory ve 3D.
- Živé překreslení při změně souboru (watcher) – vidíš práci agenta průběžně.

## 5. Pravidla pro agenty (obsah `AGENTS.md`)
1. Nový návrh = nová složka `designs/<nazev>/` + `design.yaml`.
2. Edituj jen zdrojové soubory, nikdy `build/`.
3. Po každé změně spusť `python tools/build.py designs/<nazev>`; commit jen když projde.
4. Každý Verilog modul má testbench; každá vlastní buňka má SPICE simulaci a LVS.
5. Fakta o skutečném HW (rozměry, piny) uváděj se zdrojem v README.
6. Práce agenta ve větvi `agent/<nazev>`, merge po kontrole uživatelem.

## 6. Etapy

### Etapa 0 – Úklid (0,5 dne)
- Přesunout `silicon-logic-studio/`, `.bat` spouštěče a jednorázové skripty do `legacy/`.
- Sjednotit plány v kořeni do `docs/`; nový README s odkazem na tento plán.
- Nic nemazat, jen přesouvat (historie v gitu zůstává).

### Etapa 1 – Toolchain (1 den)
- Instalace: Node + tscircuit CLI, ngspice, Icarus Verilog, Yosys, Magic, KLayout, netgen,
  PDK sky130 (přes `volare`), OpenLane 2.
- Na Windows nejspíš přes **Docker / WSL2** (Magic, OpenLane nativně na Windows neběží).
- Výstup: `tools/doctor.py` ověří, že je vše dostupné.

### Etapa 2 – Ukázka `_example-inverter` (1–2 dny)
- `inv.sp`, `nand2.sp` → simulace v ngspice.
- Layout `inv.mag` v sky130 → DRC + LVS → `inv.gds`.
- `gds2glb.py` → 3D model vrstev.
- Malá deska v tscircuit s diskrétními MOSFETy (invertor) → 3D deska.
- **Hotovo když:** `build.py` projde a vše je vidět ve vieweru.

### Etapa 3 – Viewer MVP (2–3 dny)
- Seznam návrhů, záložky, 3D čipu i desky, report ověření, živé překreslení.

### Etapa 4 – Verilog → GDS (2–3 dny)
- Ukázkový blok (např. 8bit ALU) v Verilogu + testbench.
- OpenLane 2 → GDS → 3D; schéma hradel ve vieweru.
- Klik z bloku na buňky a z buňky na tranzistory.

### Etapa 5 – Převod NV1 karty (3–5 dní)
- `nv1Card.js` / `boardLayout.js` → `designs/nv1-diamond-edge/board/board.tsx`
  (rozmístění a sítě zachovat, footprinty PQFP-208, SOJ-40…).
- Logika z `logicEngine.js` zůstává v legacy simulátoru; později čte netlist z tscircuit.

### Etapa 6 – První návrh agentem (průběžně)
- Agent podle `AGENTS.md` navrhne jednoduchou „GPU“ (framebuffer + VGA timing + rasterizér
  čar) od Verilogu po desku; uživatel ji prohlíží ve 3D.

## 7. Rizika a otevřené otázky
- **Windows:** čipový toolchain potřebuje Linux (WSL2/Docker) – nutno ověřit na tomto PC.
- **Velikost:** plný čip má miliony polygonů; 3D jen pro buňky/výřezy, celý čip zjednodušeně.
- **tscircuit** je mladý projekt, API se mění – zafixovat verzi.
- **Propojení úrovní** do jednoho vieweru je vlastní práce, hotové řešení neexistuje.
- Zachovat, nebo časem nahradit stávající simulátor (logika, PCI, NV1)? – rozhodne uživatel.

## 8. Stav
Plán. Nic z toolchainu zatím nebylo nainstalováno ani ověřeno.

// Jednotky uvnitř čipů (L4): místo obecné buňky má každý blok čipu vlastní obvod podle veřejné dokumentace výrobce
// a teprve jeho bloky vedou na simulované buňky L5 (SRAM, dekodér, CAM, arbitr, sčítačka, MAC, parita, DRAM …) →
// CMOS → tranzistor podle procesu předka → atomy → kvarky. Co veřejně doložené není, má v popisku „neověřeno“.
//
// Zdroje: Intel „The Compute Architecture of Intel Processor Graphics Gen9“ (2015); Intel 64 and IA-32 Optimization
// Reference Manual 248966 (Skylake client: ring, LLC, IMC); Intel 8th/9th Gen Core datasheet vol. 1 (337344: PEG, DMI,
// display, RAPL, SVID); PCI Express Base Specification 3.0 (vrstvy, 128b/130b, LTSSM).
import { blk, w } from './pcDeepSubcircuits.js';

export const UNIT_SUBCIRCUITS = {};
// level 4 = jednotka čipu; 4.5 = podjednotka uvnitř jednotky L4 (např. Tensor Core v SM) – dvojklik musí jít vždy hlouběji
const def = (key, sub) => { UNIT_SUBCIRCUITS[key] = { key, level: 4, ...sub }; };

// ================================================================ PCIe 3.0 řadič (obecně: PEG, DMI 3.0, porty PCH, hostitel GPU)
def('pcie3_ctrl', {
  name: 'Řadič PCI Express 3.0 — vrstvy protokolu',
  subtitle: 'PCI Express Base Spec 3.0: transakční vrstva (TLP pakety, kredity řízení toku), linková vrstva (pořadové číslo, LCRC, ACK/NAK, buffer pro opakování), fyzická vrstva (kódování 128b/130b, scrambler, LTSSM trénuje linku, 8 GT/s na pruh). DMI 3.0 je elektricky shodná linka x4. U GPU Ampere je verze 4.0 (16 GT/s), v desce B360 ale jede jako 3.0.',
  components: [
    blk('tl', 'TRANSAKČNÍ VRSTVA', 50, 50, [], ['TLP'], 'HLAVIČKY ČTENÍ / ZÁPISU / ZPRÁV', 210, 80),
    blk('fc', 'KREDITY ŘÍZENÍ TOKU', 50, 170, [], [], 'POSTED / NON-POSTED / COMPLETION', 210, 70),
    blk('ord', 'PRAVIDLA POŘADÍ + FRONTY', 50, 280, [], [], 'ZÁPIS NESMÍ PŘEDBĚHNOUT ZÁPIS', 210, 70),
    blk('dll', 'LINKOVÁ VRSTVA', 320, 50, ['TLP'], ['DLLP'], 'POŘADOVÉ ČÍSLO + LCRC 32 BIT', 210, 80),
    blk('replay', 'BUFFER PRO OPAKOVÁNÍ', 320, 170, [], [], 'ACK / NAK, ODESLANÉ BEZ POTVRZENÍ', 210, 70),
    blk('enc', 'KÓDOVÁNÍ 128b/130b + SCRAMBLER', 590, 50, ['DLLP'], ['SYMBOLY'], 'LFSR x²³ + x²¹ + x¹⁶ + x⁸ + x⁵ + x² + 1', 240, 80),
    blk('ltssm', 'LTSSM (TRÉNINK LINKY)', 590, 170, [], [], 'DETECT → POLLING → CONFIG → L0', 240, 70),
    blk('lanes', 'PRUHY TX/RX (SERDES)', 590, 280, ['SYMBOLY'], [], '8 GT/s, DIFERENCIÁLNÍ PÁRY', 240, 80),
  ],
  wires: [w('tl.TLP', 'dll.TLP'), w('dll.DLLP', 'enc.DLLP'), w('enc.SYMBOLY', 'lanes.SYMBOLY')],
  drills: { tl: 'cell_decoder', fc: 'FULL_ADDER', ord: 'cell_sram', dll: 'cell_parity', replay: 'cell_sram', enc: 'cell_parity', ltssm: 'cell_decoder', lanes: 'MUX' },
});

// ================================================================ Intel UHD Graphics 630 (Gen9.5 GT2)
def('gen9_gt2', {
  name: 'Intel UHD Graphics 630 — Gen9.5 GT2 (1 slice, 24 EU)',
  subtitle: 'Intel Gen9 whitepaper: „unslice“ (příkazový streamer, globální dispečer vláken, geometrická pipeline, média) + 1 slice se 3 subslicemi po 8 EU = 24 EU. EU: 7 vláken, každé 128 registrů × 32 B (4 KB), 2 jednotky SIMD-4 FPU (jedna umí i sin/cos/log). Subslice: cache instrukcí, lokální dispečer, sampler, datový port. Slice: L3 768 KB (část jako sdílená lokální paměť), pixelový back-end. GT je s jádry spojená přes kruhovou sběrnici a sdílí LLC.',
  components: [
    blk('cs', 'PŘÍKAZOVÝ STREAMER', 50, 50, [], ['PŘÍKAZY'], 'ČTE DÁVKY Z PAMĚTI', 200, 70),
    blk('gtd', 'GLOBÁLNÍ DISPEČER VLÁKEN', 50, 140, ['PŘÍKAZY'], ['VLÁKNA'], 'ROZDĚLUJE PRÁCI SUBSLICÍM', 200, 70),
    blk('geo', 'GEOMETRIE: VS · HS · TESELÁTOR · DS · GS', 50, 230, ['PŘÍKAZY'], ['TROJÚHELNÍKY'], 'FIXNÍ FUNKCE + SHADERY NA EU', 200, 90),
    blk('raster', 'CLIP · SETUP · RASTERIZÉR', 50, 340, ['TROJÚHELNÍKY'], ['PIXELY'], 'HI-Z TEST', 200, 70),
    blk('media', 'MÉDIA: MFX + VEBOX', 50, 430, [], [], 'HEVC / VP9 DEKÓDOVÁNÍ (FIXNÍ FUNKCE)', 200, 70),
    ...[0, 1, 2].map((i) => blk(`ss${i}`, `SUBSLICE ${i}: 8 EU`, 320 + i * 190, 50, ['VLÁKNA'], ['DATA'], '7 VLÁKEN × 4 KB GRF NA EU', 175, 90)),
    blk('eu', 'EU: 2× SIMD-4 FPU', 320, 170, [], [], 'FMA FP32, INT; FPU0 + SIN/COS/LOG', 175, 70),
    blk('grf', 'REGISTRY GRF 28 KB / EU', 510, 170, [], [], '7 × 128 × 32 B', 175, 70),
    blk('sampler', 'SAMPLER + CACHE TEXTUR', 700, 170, [], [], 'FILTRACE, L1/L2 SAMPLERU', 175, 70),
    blk('icache', 'CACHE INSTRUKCÍ + LOKÁLNÍ DISPEČER', 320, 270, [], [], 'V KAŽDÉ SUBSLICI', 175, 70),
    blk('l3', 'L3 GT 768 KB + SLM', 510, 270, ['DATA'], ['GTI'], 'SDÍLENÁ LOKÁLNÍ PAMĚŤ 64 KB / SUBSLICE', 175, 70),
    blk('pbe', 'PIXEL BACK-END: BARVA + Z', 700, 270, ['PIXELY'], [], 'BLENDING, KOMPRESE', 175, 70),
    blk('gti', 'GTI → KRUHOVÁ SBĚRNICE', 510, 380, ['GTI'], [], 'SDÍLÍ LLC S JÁDRY', 175, 70),
  ],
  wires: [
    w('cs.PŘÍKAZY', 'gtd.PŘÍKAZY'), w('cs.PŘÍKAZY', 'geo.PŘÍKAZY'), w('geo.TROJÚHELNÍKY', 'raster.TROJÚHELNÍKY'), w('raster.PIXELY', 'pbe.PIXELY'),
    ...[0, 1, 2].flatMap((i) => [w('gtd.VLÁKNA', `ss${i}.VLÁKNA`), w(`ss${i}.DATA`, 'l3.DATA')]), w('l3.GTI', 'gti.GTI'),
  ],
  drills: { cs: 'cell_decoder', gtd: 'cell_arbiter', geo: 'cell_mac', raster: 'cell_lt', media: 'cell_mac', ss0: 'gen9_eu', ss1: 'gen9_eu', ss2: 'gen9_eu', eu: 'gen9_eu', grf: 'cell_sram', sampler: 'gpu_tex', icache: 'cell_sram', l3: 'cell_sram', pbe: 'cell_lt', gti: 'cell_arbiter' },
});

// ================================================================ Coffee Lake: kruhová sběrnice + LLC
def('cfl_ring', {
  name: 'Kruhová sběrnice + LLC (Coffee Lake 8 jader)',
  subtitle: 'Optimization Manual (Skylake client): obousměrný kruh, na každé zastávce jádro + plátek LLC, dál grafika a System Agent. Plátek LLC 2 MB, 16 cest, inkluzivní (u i7-9700 dostupných 12 MB = 1,5 MB na jádro – neověřeno, jak Intel plátky zkracuje). Agent cache (CBo) adresu hashuje na plátek a drží bity „které jádro má řádek“, takže nemusí obesílat všechna jádra. Data 32 B za takt v každém směru.',
  components: [
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => blk(`stop${i}`, `ZASTÁVKA ${i}: JÁDRO + LLC`, 50 + (i % 4) * 210, 50 + Math.floor(i / 4) * 200, ['KRUH'], ['KRUH'], 'PLÁTEK 2 MB / 16 CEST', 190, 80)),
    blk('cbo', 'AGENT CACHE (CBo)', 50, 140, [], [], 'HASH ADRESY → PLÁTEK', 190, 50),
    blk('tags', 'TAGY + BITY JADER', 260, 140, [], [], 'INKLUZIVNÍ LLC', 190, 50),
    blk('lru', 'NÁHRADA ŘÁDKŮ', 470, 140, [], [], 'POLITIKA NEZVEŘEJNĚNA', 190, 50),
    blk('data', 'DATA LLC (SRAM)', 680, 140, [], [], '64 B ŘÁDEK', 190, 50),
    blk('gt', 'ZASTÁVKA GRAFIKY', 50, 350, ['KRUH'], [], 'UHD 630', 190, 70),
    blk('sa', 'ZASTÁVKA SYSTEM AGENT', 260, 350, ['KRUH'], [], 'PAMĚŤ, PCIe, DMI, DISPLEJ', 190, 70),
    blk('arb', 'ARBITRÁŽ KRUHU', 470, 350, [], [], 'PŘEDNOST PROVOZU NA KRUHU', 190, 70),
  ],
  wires: [
    ...[0, 1, 2, 4, 5, 6].map((i) => w(`stop${i}.KRUH`, `stop${i + 1}.KRUH`)), w('stop3.KRUH', 'stop7.KRUH'), w('stop0.KRUH', 'gt.KRUH'), w('stop4.KRUH', 'sa.KRUH'),
  ],
  drills: { ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [`stop${i}`, 'D_FF'])), cbo: 'XOR', tags: 'cell_match', lru: 'cell_lt', data: 'cell_sram', gt: 'D_FF', sa: 'D_FF', arb: 'cell_arbiter' },
});

// ================================================================ Coffee Lake: řadič paměti
def('cfl_imc', {
  name: 'Řadič paměti (IMC) — 2 kanály DDR4-2666',
  subtitle: 'Intel datasheet 337344: 2 kanály po 64 bitech, až 2 moduly na kanál (v mém PC 4 × 8 GB = dual channel), DDR4 do 2666 MT/s (41,6 GB/s). Dekodér adres prokládá kanály, banky a ranky; plánovač na kanál řadí příkazy (ACT, RD, WR, PRE) podle časování tRCD/tCL/tRP a otevřených řádků; obnova (REF) každých 7,8 µs; fyzická vrstva DDR PHY s kalibrací (write leveling, read training).',
  components: [
    blk('dec', 'DEKODÉR ADRES', 50, 50, [], ['KANÁL'], 'KANÁL · RANK · BANKA · ŘÁDEK · SLOUPEC', 220, 80),
    ...['A', 'B'].map((ch, i) => blk(`q${i}`, `FRONTA PŘÍKAZŮ KANÁL ${ch}`, 330, 50 + i * 200, ['KANÁL'], ['PŘÍKAZ'], 'ČTENÍ / ZÁPISY', 210, 70)),
    ...['A', 'B'].map((ch, i) => blk(`sch${i}`, `PLÁNOVAČ ${ch}`, 330, 135 + i * 200, [], [], 'OTEVŘENÉ ŘÁDKY PŘEDNOST', 210, 55)),
    blk('timers', 'ČASOVAČE tRCD / tCL / tRP / tRAS', 600, 50, [], [], '2666 CL16-18-18 (SPD MODULŮ)', 240, 70),
    blk('ref', 'OBNOVA (REFRESH)', 600, 140, [], [], 'REF KAŽDÝCH 7,8 µs', 240, 60),
    blk('phy', 'DDR4 PHY 2 × 64 BIT', 600, 230, ['PŘÍKAZ'], [], 'DQ / DQS, KALIBRACE ZQ', 240, 80),
    blk('train', 'TRÉNINK PAMĚTÍ', 600, 340, [], [], 'WRITE LEVELING, READ TRAINING (PŘI POST)', 240, 70),
  ],
  wires: [w('dec.KANÁL', 'q0.KANÁL'), w('dec.KANÁL', 'q1.KANÁL'), w('q0.PŘÍKAZ', 'phy.PŘÍKAZ'), w('q1.PŘÍKAZ', 'phy.PŘÍKAZ')],
  drills: { dec: 'cell_decoder', q0: 'cell_sram', q1: 'cell_sram', sch0: 'cell_arbiter', sch1: 'cell_arbiter', timers: 'cell_lt', ref: 'FULL_ADDER', phy: 'MUX', train: 'cell_lt' },
});

// ================================================================ Coffee Lake: řízení napájení (PCU)
def('cfl_pcu', {
  name: 'PCU — řízení napájení a teploty (Coffee Lake)',
  subtitle: 'Intel datasheet 337344: mikrořadič s firmwarem řídí P-stavy (Speed Shift / HWP), turbo do 4,7 GHz, limity RAPL (PL1 = TDP 65 W, PL2 krátkodobě), C-stavy jader a balíku, digitální teplotní čidla v každém jádře (TjMax 100 °C), PROCHOT#. Napětí si od VRM desky říká přes sběrnici SVID (Coffee Lake nemá integrovaný FIVR). Změřeno na mém PC: Vcore 1,19–1,21 V.',
  components: [
    blk('fw', 'MIKROŘADIČ PCU + FIRMWARE', 50, 50, [], ['ROZHODNUTÍ'], 'ALGORITMUS NEZVEŘEJNĚN', 230, 80),
    blk('dts', 'TEPLOTNÍ ČIDLA (DTS) × 8 + GT', 50, 170, [], ['TEPLOTA'], 'TjMax 100 °C', 230, 70),
    blk('rapl', 'RAPL: PL1 65 W · PL2', 50, 280, [], ['LIMIT'], 'KLOUZAVÝ PRŮMĚR PŘÍKONU', 230, 70),
    blk('pstate', 'P-STAVY + TURBO', 340, 50, ['ROZHODNUTÍ', 'TEPLOTA', 'LIMIT'], ['KMITOČET', 'VID'], 'NÁSOBIČ × 100 MHz, MAX 4,7 GHz', 230, 100),
    blk('cstate', 'C-STAVY JADER A BALÍKU', 340, 190, [], [], 'VYPÍNÁNÍ HODIN A NAPÁJENÍ', 230, 70),
    blk('pll', 'PLL JADER, KRUHU, GT', 630, 50, ['KMITOČET'], [], '100 MHz BCLK × NÁSOBIČ', 210, 70),
    blk('svid', 'SVID → VRM DESKY', 630, 160, ['VID'], [], 'VCORE ~1,20 V (ZMĚŘENO)', 210, 70),
    blk('prochot', 'PROCHOT# + THERMTRIP#', 630, 260, [], [], 'NOUZOVÉ ŠKRCENÍ / VYPNUTÍ', 210, 70),
  ],
  wires: [w('fw.ROZHODNUTÍ', 'pstate.ROZHODNUTÍ'), w('dts.TEPLOTA', 'pstate.TEPLOTA'), w('rapl.LIMIT', 'pstate.LIMIT'), w('pstate.KMITOČET', 'pll.KMITOČET'), w('pstate.VID', 'svid.VID')],
  drills: { fw: 'FULL_ADDER', dts: 'cell_lt', rapl: 'cell_mac', pstate: 'cell_lt', cstate: 'cell_decoder', pll: 'D_FF', svid: 'MUX', prochot: 'cell_lt' },
});

// ================================================================ Coffee Lake: System Agent
def('cfl_sa', {
  name: 'System Agent (uncore) — směrování paměti a I/O',
  subtitle: 'Intel datasheet 337344: System Agent spojuje kruh s řadičem paměti, PEG (PCIe x16), DMI do PCH a display enginem. Obsahuje dekodér adres (paměť vs. MMIO vs. PCI konfigurace), IOMMU VT-d pro DMA zařízení, arbitr požadavků a koherenci I/O (snoop do LLC). Vnitřní propojení nezveřejněno.',
  components: [
    blk('ring', 'ROZHRANÍ KRUHU', 50, 50, [], ['POŽADAVKY'], 'Z JADER A GT', 200, 70),
    blk('dec', 'DEKODÉR ADRES', 320, 50, ['POŽADAVKY'], ['CÍL'], 'DRAM / MMIO / CONFIG', 210, 70),
    blk('arb', 'ARBITR POŽADAVKŮ', 320, 160, ['CÍL'], [], 'JÁDRA, GT, DMA', 210, 70),
    blk('vtd', 'IOMMU VT-d', 600, 50, [], [], 'PŘEKLAD ADRES DMA ZAŘÍZENÍ', 210, 70),
    blk('coh', 'KOHERENCE I/O', 600, 160, [], [], 'SNOOP DO LLC PŘI DMA', 210, 70),
    blk('cfg', 'PCI KONFIGURACE (BUS 0)', 50, 160, [], [], 'REGISTRY ZAŘÍZENÍ 0:0.0', 200, 70),
  ],
  wires: [w('ring.POŽADAVKY', 'dec.POŽADAVKY'), w('dec.CÍL', 'arb.CÍL')],
  drills: { ring: 'D_FF', dec: 'cell_decoder', arb: 'cell_arbiter', vtd: 'cell_match', coh: 'cell_match', cfg: 'cell_sram' },
});

// ================================================================ Gen9 display engine
def('gen9_display', {
  name: 'Display engine (Gen9) — pipe, roviny, porty DDI',
  subtitle: 'Intel datasheet 337344 + PRM Gen9: 3 nezávislé pipe (A, B, C), v každé roviny (primární, sprite, kurzor) s blendingem a škálováním, časovač (HTOTAL/VTOTAL, sync), porty DDI (HDMI 1.4b, DP 1.2, DVI) s vlastními PLL. Na B360-PLUS vyvedené HDMI, DVI-D a D-Sub (D-Sub přes převodník na desce – neověřeno). V projektu MŮJ PC + 2× P100 jede obraz právě odsud.',
  components: [
    blk('planes', 'ROVINY: PRIMÁRNÍ · SPRITE · KURZOR', 50, 50, [], ['PIXELY'], 'ČTOU FRAMEBUFFER Z PAMĚTI', 230, 80),
    blk('blend', 'BLENDING + ŠKÁLOVAČ', 330, 50, ['PIXELY'], ['RGB'], 'ALFA, BARVY', 200, 80),
    blk('timing', 'ČASOVAČ PIPE (HTOTAL / VTOTAL)', 330, 170, [], ['SYNC'], '1920 × 1080 @ 60 Hz NA MONITORU', 200, 80),
    blk('ddi', 'PORT DDI: TMDS (HDMI)', 600, 50, ['RGB', 'SYNC'], [], '8b/10b, 3 DATOVÉ PÁRY + HODINY', 220, 80),
    blk('pll', 'PLL PORTU (DPLL)', 600, 170, [], [], 'PIXELOVÉ HODINY 148,5 MHz', 220, 70),
    blk('pipes', '3 PIPE A / B / C', 50, 170, [], [], 'AŽ 3 MONITORY', 230, 70),
  ],
  wires: [w('planes.PIXELY', 'blend.PIXELY'), w('blend.RGB', 'ddi.RGB'), w('timing.SYNC', 'ddi.SYNC')],
  drills: { planes: 'cell_sram', blend: 'cell_mac', timing: 'cell_lt', ddi: 'MUX', pll: 'D_FF', pipes: 'cell_decoder' },
});

// ================================================================ čipset B360 (Intel 300 Series PCH, datasheet 337347)
def('pch_xhci', {
  name: 'Řadič USB xHCI (Intel PCH) — USB 3 i USB 2.0',
  subtitle: 'Intel PCH datasheety (B360: 337347; C612: 330788): jediný řadič xHCI obsluhuje všechny porty USB 2.0 i USB 3 (B360: 3.1 Gen1/Gen2, C612: 3.0). Ovladač mu dává práci přes kruhové fronty v paměti (příkazový kruh, přenosové kruhy pro každý endpoint, kruh událostí), řadič je sám čte a zapisuje DMA. USB 2.0 část: 480/12/1,5 Mb/s, NRZI s vkládáním bitů; USB 3.1: 5/10 Gb/s, kódování 8b/10b (Gen1) a 128b/132b (Gen2) – linky Gen1/Gen2 sdílí s HSIO.',
  components: [
    blk('mmio', 'REGISTRY xHCI (MMIO)', 50, 50, [], ['DOORBELL'], 'CAPABILITY, OPERATIONAL, RUNTIME', 210, 80),
    blk('cmd', 'PŘÍKAZOVÝ KRUH', 50, 170, ['DOORBELL'], ['TRB'], 'ADRESACE ZAŘÍZENÍ, ENDPOINTY', 210, 70),
    blk('xfer', 'PŘENOSOVÉ KRUHY (DMA)', 320, 50, ['TRB'], ['DATA'], 'BULK / INTERRUPT / ISOCH / CONTROL', 220, 80),
    blk('evt', 'KRUH UDÁLOSTÍ + PŘERUŠENÍ', 320, 170, [], [], 'MSI DO CPU', 220, 70),
    blk('sch', 'PLÁNOVAČ (MIKRORÁMCE 125 µs)', 320, 280, [], [], 'PERIODICKÉ PŘENOSY NAPŘED', 220, 70),
    blk('u2', 'USB 2.0: SIE + PHY', 600, 50, ['DATA'], [], 'NRZI, VKLÁDÁNÍ BITŮ, CRC5 / CRC16', 230, 80),
    blk('u3', 'USB 3.1: LINKOVÁ + FYZICKÁ VRSTVA', 600, 170, ['DATA'], [], '8b/10b · 128b/132b, CRC32', 230, 80),
    blk('ports', 'ROOT HUB + PORTY', 600, 290, [], [], 'DETEKCE PŘIPOJENÍ, OVERCURRENT', 230, 70),
  ],
  wires: [w('mmio.DOORBELL', 'cmd.DOORBELL'), w('cmd.TRB', 'xfer.TRB'), w('xfer.DATA', 'u2.DATA'), w('xfer.DATA', 'u3.DATA')],
  drills: { mmio: 'cell_sram', cmd: 'cell_decoder', xfer: 'cell_sram', evt: 'cell_arbiter', sch: 'cell_arbiter', u2: 'cell_parity', u3: 'cell_parity', ports: 'cell_lt' },
});

def('pch_ahci', {
  name: 'Řadič SATA AHCI (Intel PCH) — porty 6 Gb/s',
  subtitle: 'Intel 300 Series PCH datasheet 337347 + specifikace AHCI 1.3: každý port má v paměti seznam až 32 příkazů (NCQ), řadič posílá rámce FIS (Register, DMA Setup, Data) přes linkovou vrstvu SATA (primitiva, CRC32, scrambler) a fyzickou vrstvu 6 Gb/s s kódováním 8b/10b. B360-PLUS: 6 portů + M.2_1 v režimu SATA (pak vypne SATA6G_2), v mém PC disky nezapojené (970 EVO Plus jde přes NVMe). C612 v Dellu: až 10 portů, visí na něm 870 EVO z AI PC.',
  components: [
    blk('hba', 'REGISTRY HBA (ABAR)', 50, 50, [], ['PŘÍKAZY'], 'GLOBÁLNÍ + PRO KAŽDÝ PORT', 210, 70),
    blk('cl', 'SEZNAM PŘÍKAZŮ (32 SLOTŮ NCQ)', 50, 160, ['PŘÍKAZY'], ['FIS'], 'PRDT = TABULKA DMA', 210, 80),
    blk('dma', 'DMA ENGINE', 320, 50, [], [], 'DATA MEZI DISKEM A RAM', 200, 70),
    blk('tl', 'TRANSPORTNÍ VRSTVA (FIS)', 320, 160, ['FIS'], ['RÁMCE'], 'REGISTER / DMA SETUP / DATA', 200, 80),
    blk('ll', 'LINKOVÁ VRSTVA', 580, 50, ['RÁMCE'], ['SYMBOLY'], 'PRIMITIVA, CRC32, SCRAMBLER', 220, 70),
    blk('phy', 'FYZICKÁ VRSTVA 6 Gb/s', 580, 160, ['SYMBOLY'], [], '8b/10b, OOB SIGNALIZACE', 220, 70),
  ],
  wires: [w('hba.PŘÍKAZY', 'cl.PŘÍKAZY'), w('cl.FIS', 'tl.FIS'), w('tl.RÁMCE', 'll.RÁMCE'), w('ll.SYMBOLY', 'phy.SYMBOLY')],
  drills: { hba: 'cell_sram', cl: 'cell_sram', dma: 'FULL_ADDER', tl: 'cell_decoder', ll: 'cell_parity', phy: 'MUX' },
});

def('pch_hda', {
  name: 'Řadič HD Audio (B360) — linka ke kodeku ALC887',
  subtitle: 'Intel High Definition Audio Specification 1.0a: řadič posílá kodeku příkazy přes kruh CORB a odpovědi čte z RIRB, zvukové proudy přenáší DMA podle seznamu bufferů (BDL). Linka HDA: hodiny BCLK 24 MHz, rámec 20,83 µs (48 kHz), výstup SDO, vstupy SDI, synchronizace SYNC. Kodek ALC887 je na desce zvlášť.',
  components: [
    blk('corb', 'CORB (PŘÍKAZY KODEKU)', 50, 50, [], ['VERBY'], 'KRUH V PAMĚTI', 200, 70),
    blk('rirb', 'RIRB (ODPOVĚDI)', 50, 150, [], [], 'KRUH V PAMĚTI', 200, 70),
    blk('dma', 'DMA PROUDŮ (BDL)', 320, 50, [], ['VZORKY'], 'VÝSTUPNÍ A VSTUPNÍ PROUDY', 200, 70),
    blk('link', 'LINKA HDA: BCLK 24 MHz · SDO · SDI · SYNC', 580, 50, ['VERBY', 'VZORKY'], [], 'RÁMEC 48 kHz', 250, 80),
    blk('wall', 'ČÍTAČ RÁMCŮ (WALL CLOCK)', 320, 150, [], [], 'SYNCHRONIZACE PROUDŮ', 200, 70),
  ],
  wires: [w('corb.VERBY', 'link.VERBY'), w('dma.VZORKY', 'link.VZORKY')],
  drills: { corb: 'cell_sram', rirb: 'cell_sram', dma: 'FULL_ADDER', link: 'MUX', wall: 'FULL_ADDER' },
});

def('pch_spi', {
  name: 'SPI + eSPI/LPC (Intel PCH) — BIOS flash a Super I/O',
  subtitle: 'Intel datasheet 337347: řadič SPI čte flash s BIOSem; flash je rozdělená deskriptorem na oblasti (Descriptor, CSME, BIOS, případně GbE) s právy čtení/zápisu. Soft straps v deskriptoru nastavují i Flex I/O. Rozhraní eSPI nebo LPC vede k Super I/O NCT6796D – které z nich ASUS použil, neověřeno.',
  components: [
    blk('desc', 'DESKRIPTOR FLASH', 50, 50, [], ['OBLASTI'], 'DESCRIPTOR · CSME · BIOS · SOFT STRAPS', 230, 80),
    blk('ctl', 'ŘADIČ SPI (ČTENÍ / ZÁPIS / MAZÁNÍ)', 330, 50, ['OBLASTI'], ['SPI'], 'OCHRANA OBLASTÍ', 240, 80),
    blk('pins', 'SPI: CLK · CS# · MOSI · MISO', 620, 50, ['SPI'], [], 'FLASH 128 Mb NA DESCE', 220, 70),
    blk('espi', 'eSPI / LPC → SUPER I/O', 330, 180, [], [], 'NCT6796D (OVĚŘENO)', 240, 70),
  ],
  wires: [w('desc.OBLASTI', 'ctl.OBLASTI'), w('ctl.SPI', 'pins.SPI')],
  drills: { desc: 'cell_eeprom', ctl: 'cell_decoder', pins: 'MUX', espi: 'MUX' },
});

def('pch_smbus', {
  name: 'SMBus řadič (Intel PCH) — čtení SPD pamětí',
  subtitle: 'Intel datasheet 337347 + SMBus 2.0: dvouvodičová sběrnice (SMBCLK, SMBDATA, otevřený kolektor s pull-upy), 100 kHz. BIOS přes ni čte SPD EEPROM všech 4 modulů (adresy 0x50–0x53) a podle nich nastaví časování 2666 CL16. Stejnou sběrnici čte i LibreHardwareMonitor.',
  components: [
    blk('host', 'HOST ŘADIČ (REGISTRY)', 50, 50, [], ['TRANSAKCE'], 'BYTE / WORD / BLOCK READ', 210, 70),
    blk('fsm', 'STAVOVÝ AUTOMAT: START · ADRESA · ACK · DATA · STOP', 320, 50, ['TRANSAKCE'], ['SCL/SDA'], 'MASTER', 270, 80),
    blk('pins', 'SMBCLK + SMBDATA (OTEVŘENÝ KOLEKTOR)', 650, 50, ['SCL/SDA'], [], 'PULL-UPY NA DESCE', 220, 80),
    blk('spd', 'SPD 0x50 · 0x51 · 0x52 · 0x53', 650, 170, [], [], '4 MODULY HYPERX FURY', 220, 70),
  ],
  wires: [w('host.TRANSAKCE', 'fsm.TRANSAKCE'), w('fsm.SCL/SDA', 'pins.SCL/SDA')],
  drills: { host: 'cell_sram', fsm: 'cell_decoder', pins: 'AND', spd: 'cell_eeprom' },
});

def('csme12', {
  name: 'CSME 12 — Converged Security and Management Engine',
  subtitle: 'Intel (veřejné prezentace a výzkum Positive Technologies): od ME 11 malé x86 jádro (Minute IA, odvozené z Quarku) s vlastní ROM, SRAM a kryptografickým blokem (AES, SHA, RSA), firmware leží v oblasti CSME ve SPI flash. Běží i ve vypnutém PC z pohotovostního napájení. Na B360 bez vzdálené správy AMT; poskytuje fTPM (PTT) a Boot Guard. Vnitřní zapojení Intel nezveřejňuje.',
  components: [
    blk('core', 'JÁDRO MINUTE IA (x86)', 50, 50, [], ['SBĚRNICE'], 'ODVOZENÉ Z QUARKU', 210, 80),
    blk('rom', 'ROM (ZAVADĚČ)', 320, 50, ['SBĚRNICE'], [], 'OVĚŘUJE PODPIS FIRMWARU', 190, 70),
    blk('sram', 'SRAM CSME', 320, 150, ['SBĚRNICE'], [], 'VELIKOST NEZVEŘEJNĚNA', 190, 70),
    blk('crypto', 'KRYPTO: AES · SHA · RSA', 570, 50, ['SBĚRNICE'], [], 'fTPM (PTT), BOOT GUARD', 220, 80),
    blk('dma', 'DMA DO HLAVNÍ PAMĚTI', 570, 170, ['SBĚRNICE'], [], 'PŘES PCH', 220, 70),
    blk('fuses', 'POJISTKY (KLÍČE, KONFIGURACE)', 50, 170, [], [], 'JEDNORÁZOVĚ ZAPSANÉ', 210, 70),
  ],
  wires: [w('core.SBĚRNICE', 'rom.SBĚRNICE'), w('core.SBĚRNICE', 'sram.SBĚRNICE'), w('core.SBĚRNICE', 'crypto.SBĚRNICE'), w('core.SBĚRNICE', 'dma.SBĚRNICE')],
  drills: { core: 'FULL_ADDER', rom: 'cell_decoder', sram: 'cell_sram', crypto: 'XOR', dma: 'FULL_ADDER', fuses: 'cell_eeprom' },
});

def('pch_hsio', {
  name: 'Flex I/O (HSIO) — sdílené vysokorychlostní linky B360',
  subtitle: 'Intel datasheet 337347: 24 aktivních linek HSIO, každá je buď PCIe 3.0, SATA 6 Gb/s, nebo USB 3.1 – volí se pevně soft strapy v deskriptoru flash podle toho, co výrobce desky na linku zapojil. Která linka jde u PRIME B360-PLUS kam, je neověřené (ASUS to nezveřejňuje).',
  components: [
    blk('straps', 'SOFT STRAPY Z DESKRIPTORU', 50, 50, [], ['VOLBA'], 'NASTAVENO VÝROBCEM DESKY', 220, 70),
    ...[0, 1, 2, 3].map((i) => blk(`ln${i}`, `LINKA ${i * 6}–${i * 6 + 5}: PCIe / SATA / USB 3`, 330, 50 + i * 85, ['VOLBA'], [], 'MULTIPLEXOR', 240, 70)),
    blk('phy', 'SDÍLENÁ FYZICKÁ VRSTVA', 640, 50, [], [], 'SERDES S PLL, EKVALIZACE', 220, 70),
  ],
  wires: [0, 1, 2, 3].map((i) => w('straps.VOLBA', `ln${i}.VOLBA`)),
  drills: { straps: 'cell_eeprom', ln0: 'MUX', ln1: 'MUX', ln2: 'MUX', ln3: 'MUX', phy: 'D_FF' },
});

def('pch_icc', {
  name: 'ICC — integrovaný generátor hodin (B360)',
  subtitle: 'Intel datasheet 337347: z krystalu na desce (kmitočet neověřen) dělá PLL referenční hodiny 100 MHz pro procesor (BCLK), PCIe sloty a M.2 a další interní takty. Hodiny reálného času RTC běží z baterie CR2032 (32,768 kHz).',
  components: [
    blk('xtal', 'OSCILÁTOR KRYSTALU', 50, 50, [], ['REF'], 'KRYSTAL NA DESCE', 200, 70),
    blk('pll', 'PLL + DĚLIČKY', 320, 50, ['REF'], ['100 MHz'], 'FÁZOVÝ ZÁVĚS', 200, 70),
    blk('out', 'VÝSTUPY 100 MHz (DIFERENCIÁLNÍ)', 580, 50, ['100 MHz'], [], 'BCLK, PCIe, M.2', 230, 70),
    blk('rtc', 'RTC 32,768 kHz + CMOS', 320, 170, [], [], 'BATERIE CR2032', 200, 70),
  ],
  wires: [w('xtal.REF', 'pll.REF'), w('pll.100 MHz', 'out.100 MHz')],
  drills: { xtal: 'NOT', pll: 'D_FF', out: 'MUX', rtc: 'FULL_ADDER' },
});

// ================================================================ čipy na desce B360-PLUS
def('rtl8111h', {
  name: 'Realtek RTL8111H — síťový řadič 1 Gb/s',
  subtitle: 'Realtek: řadič Gigabit Ethernet s integrovanou fyzickou vrstvou, k PCH přes PCIe x1. MAC přenáší rámce DMA podle kruhů deskriptorů a počítá kontrolní součet FCS (CRC32) a kontrolní součty IP/TCP/UDP. PHY 1000BASE-T: 4 páry kroucené dvojlinky, kódování PAM-5 na 125 MBd, potlačení ozvěny a přeslechů v DSP, automatické křížení MDI/MDI-X. Vnitřní zapojení nezveřejněno.',
  components: [
    blk('pcie', 'PCIe x1 ROZHRANÍ', 50, 50, [], ['DMA'], 'K PCH', 190, 70),
    blk('rings', 'KRUHY DESKRIPTORŮ TX / RX', 50, 160, ['DMA'], ['RÁMCE'], 'V HLAVNÍ PAMĚTI', 190, 70),
    blk('mac', 'MAC: RÁMCE + FCS (CRC32)', 300, 50, ['RÁMCE'], ['GMII'], 'KONTROLNÍ SOUČTY IP/TCP', 220, 80),
    blk('fifo', 'FIFO TX / RX', 300, 170, [], [], 'VYROVNÁNÍ RYCHLOSTÍ', 220, 70),
    blk('pcs', 'PCS: KÓDOVÁNÍ PAM-5', 580, 50, ['GMII'], ['SYMBOLY'], '4 PÁRY × 125 MBd', 220, 70),
    blk('dsp', 'DSP: POTLAČENÍ OZVĚNY + PŘESLECHŮ', 580, 150, ['SYMBOLY'], [], 'ADAPTIVNÍ FILTRY', 220, 80),
    blk('afe', 'ANALOG: DAC / ADC + MDI-X', 580, 260, [], [], 'KONEKTOR RJ-45', 220, 70),
  ],
  wires: [w('pcie.DMA', 'rings.DMA'), w('rings.RÁMCE', 'mac.RÁMCE'), w('mac.GMII', 'pcs.GMII'), w('pcs.SYMBOLY', 'dsp.SYMBOLY')],
  drills: { pcie: 'MUX', rings: 'cell_sram', mac: 'cell_parity', fifo: 'cell_sram', pcs: 'cell_decoder', dsp: 'cell_mac', afe: 'cell_lt' },
});

def('alc887', {
  name: 'Realtek ALC887-VD2 — zvukový kodek HD Audio',
  subtitle: 'Realtek datasheet ALC887: kodek HD Audio, 8 kanálů výstupu (7.1) přes DAC, 2 stereo ADC pro mikrofon/linku, mixéry, zesilovač sluchátek, detekce zasunutého jacku. K PCH přes linku HDA (BCLK 24 MHz). Rozlišení a odstup signálu podle datasheetu – přesná čísla neověřena.',
  components: [
    blk('link', 'ROZHRANÍ HDA (SDO / SDI)', 50, 50, [], ['VZORKY'], 'Z PCH B360', 200, 70),
    blk('widgets', 'WIDGETY: VERBY → NASTAVENÍ', 50, 160, [], [], 'PROPOJENÍ UZLŮ KODEKU', 200, 70),
    blk('dac', 'DAC 7.1 (SIGMA-DELTA)', 320, 50, ['VZORKY'], ['ANALOG'], '4 STEREO PÁRY', 200, 70),
    blk('adc', 'ADC STEREO × 2', 320, 160, [], ['VZORKY'], 'MIKROFON, LINKA', 200, 70),
    blk('mix', 'MIXÉRY + HLASITOST', 580, 50, ['ANALOG'], ['VÝSTUP'], '', 200, 70),
    blk('hp', 'ZESILOVAČ SLUCHÁTEK', 580, 160, ['VÝSTUP'], [], 'JACKY VZADU A NA ČELE', 200, 70),
    blk('jack', 'DETEKCE JACKU', 580, 270, [], [], 'ODPOROVÁ SÍŤ', 200, 70),
  ],
  wires: [w('link.VZORKY', 'dac.VZORKY'), w('dac.ANALOG', 'mix.ANALOG'), w('mix.VÝSTUP', 'hp.VÝSTUP')],
  drills: { link: 'MUX', widgets: 'cell_decoder', dac: 'cell_mac', adc: 'cell_lt', mix: 'cell_mac', hp: 'cell_buck', jack: 'cell_lt' },
});

// ================================================================ periferie: USB zařízení a MCU klávesnice
def('usb_fs_device', {
  name: 'USB 2.0 rozhraní zařízení (full speed 12 Mb/s)',
  subtitle: 'USB 2.0 Specification: klávesnice, myš i mikrofon jsou zařízení full speed. Diferenciální pár D+/D−, kódování NRZI s vložením nuly po 6 jedničkách, paket = SYNC + PID + data + CRC5/CRC16 + EOP. SIE skládá pakety a odpovídá ACK/NAK, endpoint 0 slouží k výčtu (deskriptory), HID data jdou přerušovacím endpointem dotazovaným každou 1 ms (1000 Hz).',
  components: [
    blk('phy', 'TRANSCEIVER D+ / D−', 50, 50, [], ['BITY'], 'PULL-UP 1,5 kΩ NA D+ = FULL SPEED', 220, 80),
    blk('nrzi', 'NRZI + VKLÁDÁNÍ BITŮ', 320, 50, ['BITY'], ['PAKETY'], 'SYNC, EOP', 200, 70),
    blk('sie', 'SIE: PID · CRC5 / CRC16 · ACK / NAK', 580, 50, ['PAKETY'], ['ENDPOINTY'], '', 240, 80),
    blk('ep0', 'ENDPOINT 0: DESKRIPTORY', 320, 170, ['ENDPOINTY'], [], 'VÝČET PŘI PŘIPOJENÍ', 200, 70),
    blk('ep1', 'ENDPOINT 1 IN: HID / AUDIO', 580, 170, ['ENDPOINTY'], [], 'DOTAZ KAŽDOU 1 ms', 240, 70),
  ],
  wires: [w('phy.BITY', 'nrzi.BITY'), w('nrzi.PAKETY', 'sie.PAKETY'), w('sie.ENDPOINTY', 'ep0.ENDPOINTY'), w('sie.ENDPOINTY', 'ep1.ENDPOINTY')],
  drills: { phy: 'cell_lt', nrzi: 'XOR', sie: 'cell_parity', ep0: 'cell_sram', ep1: 'cell_sram' },
});

def('cortex_m0', {
  name: 'ARM Cortex-M0 — jádro mikrořadiče',
  subtitle: 'ARM Cortex-M0 Technical Reference Manual: architektura ARMv6-M, instrukce Thumb, 3stupňová pipeline (fetch, decode, execute), 16 registrů r0–r15 po 32 bitech, NVIC až 32 přerušení, sběrnice AHB-Lite. Kde je: MCU klávesnice NXP LPC11U37F (128 KB flash, USB device; jen z výpisu vyhledávače – TechPowerUp) a MCU ventilátoru zdroje GX-650 Nuvoton M031 (podle sourozence GX-750).',
  components: [
    blk('fetch', 'FETCH (32 BIT, 2 INSTRUKCE)', 50, 50, [], ['INSTR'], 'Z FLASH PŘES AHB-LITE', 210, 70),
    blk('dec', 'DECODE THUMB', 320, 50, ['INSTR'], ['ŘÍZENÍ'], '16bitové instrukce', 190, 70),
    blk('rf', 'REGISTRY r0–r15', 320, 160, ['ŘÍZENÍ'], ['OPERANDY'], 'SP, LR, PC', 190, 70),
    blk('alu', 'ALU 32 BIT + POSUVNÍK', 570, 50, ['OPERANDY'], [], 'SČÍTÁNÍ, LOGIKA', 200, 70),
    blk('mul', 'NÁSOBIČKA 32 × 32', 570, 160, ['OPERANDY'], [], 'VARIANTA PODLE VÝROBCE', 200, 70),
    blk('nvic', 'NVIC (PŘERUŠENÍ)', 50, 160, [], [], 'USB, ČASOVAČE, GPIO', 210, 70),
    blk('mem', 'FLASH 128 KB + SRAM', 50, 270, [], [], 'PROGRAM SKENOVÁNÍ MATICE', 210, 70),
  ],
  wires: [w('fetch.INSTR', 'dec.INSTR'), w('dec.ŘÍZENÍ', 'rf.ŘÍZENÍ'), w('rf.OPERANDY', 'alu.OPERANDY'), w('rf.OPERANDY', 'mul.OPERANDY')],
  drills: { fetch: 'D_FF', dec: 'cell_decoder', rf: 'cell_sram', alu: 'FULL_ADDER', mul: 'cell_mac', nvic: 'cell_arbiter', mem: 'cell_eeprom' },
});

// ================================================================ grafické čipy NVIDIA (GA104 v RTX 3060 Ti, GP100 v Tesla P100)
// Zdroje: NVIDIA Ampere GA102 GPU Architecture whitepaper V2 (GA104 v příloze), Pascal GP100 whitepaper WP-08019,
// Micron GDDR6X technický brief (PAM4, MTA), JEDEC JESD235 (HBM / HBM2), SK hynix HBM2 4-Hi.
def('nv_l2', {
  name: 'L2 cache GPU — plátky u řadičů paměti',
  subtitle: 'Whitepapery GA102 / GP100: L2 je rozdělená na plátky, každý patří k jednomu řadiči paměti, a sdílí ji všechny SM přes crossbar. GA104: 4 MB (8 × 512 KB), GP100: 4 MB. L2 dělá i atomické operace a kompresi barev; řádek 128 B v sektorech po 32 B.',
  components: [
    blk('xbar', 'CROSSBAR Z GPC', 50, 50, [], ['POŽADAVKY'], 'KAŽDÝ SM K KAŽDÉMU PLÁTKU', 210, 80),
    blk('hash', 'HASH ADRESY → PLÁTEK', 50, 170, [], [], 'ROZLOŽENÍ ZÁTĚŽE', 210, 70),
    ...[0, 1, 2, 3].map((i) => blk(`sl${i}`, `PLÁTEK ${i * 2}–${i * 2 + 1}`, 330 + (i % 2) * 230, 50 + Math.floor(i / 2) * 120, ['POŽADAVKY'], ['ŘADIČ'], 'TAGY + DATA 128 B ŘÁDEK', 210, 90)),
    blk('atom', 'ATOMICKÉ OPERACE', 330, 290, [], [], 'ADD, CAS, MIN/MAX V L2', 210, 70),
    blk('comp', 'KOMPRESE BAREV / DAT', 560, 290, [], [], 'BEZZTRÁTOVÁ', 210, 70),
  ],
  wires: [0, 1, 2, 3].map((i) => w('xbar.POŽADAVKY', `sl${i}.POŽADAVKY`)),
  drills: { xbar: 'cell_arbiter', hash: 'XOR', sl0: 'cell_sram', sl1: 'cell_sram', sl2: 'cell_sram', sl3: 'cell_sram', atom: 'FULL_ADDER', comp: 'cell_decoder' },
});

def('gddr6x_ctrl', {
  name: 'Řadič paměti GDDR6X — 32 bit (1 čip)',
  subtitle: 'GA102 whitepaper + Micron GDDR6X: každý řadič obsluhuje jeden čip x32 jako 2 nezávislé kanály po 16 bitech. Signalizace PAM4 (2 bity na symbol, 19 Gb/s na pin u RTX 3060 Ti GDDR6X), kódování MTA omezuje plné přechody mezi úrovněmi, EDC hlídá přenos kontrolním CRC a chybný přenos se opakuje. Plánovač řadí příkazy podle otevřených řádků jako u DDR.',
  components: [
    blk('q', 'FRONTA POŽADAVKŮ Z L2', 50, 50, [], ['PŘÍKAZ'], 'ČTENÍ / ZÁPISY', 210, 70),
    blk('sch', 'PLÁNOVAČ + ČASOVAČE', 50, 150, ['PŘÍKAZ'], ['CA'], '16 BANK, 4 SKUPINY', 210, 70),
    blk('mta', 'KÓDOVÁNÍ MTA', 320, 50, [], ['SYMBOLY'], 'BEZ SKOKU 0 ↔ 3', 200, 70),
    blk('edc', 'EDC: CRC + OPAKOVÁNÍ', 320, 150, [], [], 'CHYBA PŘENOSU → ZNOVU', 200, 70),
    blk('pam4', 'PAM4 PHY 2 × 16 BIT', 580, 50, ['SYMBOLY', 'CA'], [], '4 ÚROVNĚ NAPĚTÍ, 19 Gb/s', 220, 80),
    blk('train', 'TRÉNINK LINKY', 580, 170, [], [], 'ÚROVNĚ PAM4, ČASOVÁNÍ', 220, 70),
  ],
  wires: [w('q.PŘÍKAZ', 'sch.PŘÍKAZ'), w('mta.SYMBOLY', 'pam4.SYMBOLY'), w('sch.CA', 'pam4.CA')],
  drills: { q: 'cell_sram', sch: 'cell_arbiter', mta: 'cell_decoder', edc: 'cell_parity', pam4: 'cell_lt', train: 'cell_lt' },
});

def('gddr6x_chip', {
  name: 'Čip GDDR6X 8 Gb x32 (Micron)',
  subtitle: 'Micron GDDR6X: 8 Gb, rozhraní x32 jako 2 kanály po 16 bitech, každý kanál 16 bank ve 4 skupinách, I/O PAM4. Na RTX 3060 Ti GDDR6X 8 čipů = 8 GB, 256 bit. Výrobce čipů na mé kartě neověřen (GDDR6X ale dělá jen Micron).',
  components: [
    ...['A', 'B'].map((ch, i) => blk(`ch${i}`, `KANÁL ${ch} · 16 BIT`, 50 + i * 300, 50, [], ['PŘÍKAZ'], 'ROZHRANÍ CA + DQ', 250, 70)),
    ...['A', 'B'].map((ch, i) => blk(`dec${i}`, `DEKODÉRY ŘÁDKŮ / SLOUPCŮ ${ch}`, 50 + i * 300, 160, ['PŘÍKAZ'], ['WL'], '', 250, 70)),
    ...['A', 'B'].map((ch, i) => blk(`arr${i}`, `16 BANK ${ch} (4 SKUPINY)`, 50 + i * 300, 270, ['WL'], [], 'BUŇKY 1T1C', 250, 80)),
    blk('io', 'I/O PAM4 + EDC', 650, 50, [], [], 'ZPĚTNÝ KANÁL CRC', 220, 70),
    blk('pump', 'NÁBOJOVÉ PUMPY + REFRESH', 650, 160, [], [], '', 220, 70),
  ],
  wires: [0, 1].flatMap((i) => [w(`ch${i}.PŘÍKAZ`, `dec${i}.PŘÍKAZ`), w(`dec${i}.WL`, `arr${i}.WL`)]),
  drills: { ch0: 'cell_decoder', ch1: 'cell_decoder', dec0: 'cell_decoder', dec1: 'cell_decoder', arr0: 'ddr4_cells', arr1: 'ddr4_cells', io: 'cell_lt', pump: 'cell_buck' },
});

def('ampere_nvenc', {
  name: 'NVENC 7. gen + NVDEC 5. gen (Ampere)',
  subtitle: 'GA102 whitepaper: kodér NVENC 7. generace (H.264, HEVC) a dekodér NVDEC 5. generace (navíc AV1). Pevná logika video kodeku: odhad pohybu, transformace (DCT), kvantizace, entropické kódování (CABAC) a smyčkové filtry – vnitřní zapojení NVIDIA nezveřejňuje, bloky odpovídají stavbě normy HEVC.',
  components: [
    blk('me', 'ODHAD POHYBU', 50, 50, [], ['ROZDÍL'], 'HLEDÁ BLOK V MINULÉM SNÍMKU', 220, 80),
    blk('tq', 'TRANSFORMACE + KVANTIZACE', 330, 50, ['ROZDÍL'], ['KOEFICIENTY'], 'DCT', 220, 80),
    blk('cabac', 'ENTROPICKÉ KÓDOVÁNÍ CABAC', 610, 50, ['KOEFICIENTY'], [], 'BITOVÝ TOK H.264 / HEVC', 220, 80),
    blk('lf', 'SMYČKOVÉ FILTRY (DEBLOCK, SAO)', 330, 170, [], [], 'REKONSTRUKCE REFERENCE', 220, 70),
    blk('dec', 'NVDEC: H.264 · HEVC · VP9 · AV1', 50, 170, [], [], 'DEKÓDOVÁNÍ', 220, 70),
  ],
  wires: [w('me.ROZDÍL', 'tq.ROZDÍL'), w('tq.KOEFICIENTY', 'cabac.KOEFICIENTY')],
  drills: { me: 'cell_lt', tq: 'cell_mac', cabac: 'cell_decoder', lf: 'cell_lt', dec: 'cell_mac' },
});

def('nv_display', {
  name: 'Display engine GPU (Ampere) — HDMI 2.1 + DP 1.4a',
  subtitle: 'GA102 whitepaper: až 4 obrazové výstupy (heads), HDMI 2.1 (FRL až 48 Gb/s) a DisplayPort 1.4a s kompresí DSC 1.2a. Každý head čte framebuffer, skládá roviny, má vlastní časovač a PLL. V mém PC jede HDMI do monitoru VA249HE (1920 × 1080 @ 60 Hz).',
  components: [
    blk('heads', '4 HEADY: ČTENÍ FRAMEBUFFERU', 50, 50, [], ['PIXELY'], 'ROVINY, KURZOR', 220, 80),
    blk('csc', 'BARVY + ŠKÁLOVÁNÍ', 320, 50, ['PIXELY'], ['RGB'], 'GAMMA, LUT', 200, 70),
    blk('dsc', 'KOMPRESE DSC 1.2a', 320, 160, [], [], 'PRO VYSOKÁ ROZLIŠENÍ', 200, 70),
    blk('hdmi', 'HDMI 2.1: TMDS / FRL', 580, 50, ['RGB'], [], 'NA MÉM PC → VA249HE', 220, 70),
    blk('dp', '3× DISPLAYPORT 1.4a', 580, 160, [], [], 'NEPOUŽITÉ', 220, 70),
    blk('pll', 'PLL HEADŮ', 50, 170, [], [], 'PIXELOVÉ HODINY', 220, 70),
  ],
  wires: [w('heads.PIXELY', 'csc.PIXELY'), w('csc.RGB', 'hdmi.RGB')],
  drills: { heads: 'cell_sram', csc: 'cell_mac', dsc: 'cell_decoder', hdmi: 'MUX', dp: 'MUX', pll: 'D_FF' },
});

def('ampere_tensor', {
  level: 4.5,
  name: 'Tensor Core 3. generace (Ampere SM)',
  subtitle: 'GA102 whitepaper: každý ze 4 bloků SM má 1 Tensor Core, který v jednom kroku spočítá maticové D = A × B + C (FP16, BF16, TF32, INT8, INT4) s akumulací ve vyšší přesnosti. Řídká akcelerace 2:4: ze 4 vah jsou 2 nulové, jednotka je přeskočí. Vnitřní uspořádání násobiček NVIDIA nezveřejňuje.',
  components: [
    blk('a', 'MATICE A (FRAGMENT)', 50, 50, [], ['A'], 'Z REGISTRŮ WARPU', 200, 70),
    blk('b', 'MATICE B (FRAGMENT)', 50, 150, [], ['B'], 'SPARSITY: INDEXY 2:4', 200, 70),
    blk('mul', 'POLE NÁSOBIČEK', 320, 50, ['A', 'B'], ['SOUČINY'], 'FP16 / BF16 / TF32 / INT8', 220, 90),
    blk('acc', 'SČÍTACÍ STROM + AKUMULACE C', 590, 50, ['SOUČINY'], [], 'FP32 / INT32', 230, 90),
    blk('sel', 'VÝBĚR NENULOVÝCH VAH', 320, 180, [], [], 'ŘÍDKÁ MATICE 2:4', 220, 70),
  ],
  wires: [w('a.A', 'mul.A'), w('b.B', 'mul.B'), w('mul.SOUČINY', 'acc.SOUČINY')],
  drills: { a: 'cell_sram', b: 'cell_sram', mul: 'cell_mac', acc: 'FULL_ADDER', sel: 'MUX' },
});

def('rt_core2', {
  level: 4.5,
  name: 'RT Core 2. generace (Ampere SM)',
  subtitle: 'GA102 whitepaper: jednotka sledování paprsků v každém SM prochází hierarchii obálek BVH (test paprsek × kvádr) a hledá průsečík paprsku s trojúhelníkem; oproti Turingu 2× rychlejší test trojúhelníků a interpolace pohybu pro rozmazání. Shader dostane zpět nejbližší zásah.',
  components: [
    blk('ray', 'PAPRSEK: POČÁTEK + SMĚR', 50, 50, [], ['PAPRSEK'], 'ZE SHADERU', 210, 70),
    blk('bvh', 'PRŮCHOD BVH (ZÁSOBNÍK)', 330, 50, ['PAPRSEK'], ['UZEL'], 'STROM OBÁLEK SCÉNY', 220, 80),
    blk('box', 'TEST PAPRSEK × KVÁDR', 330, 170, ['UZEL'], [], 'SLAB TEST', 220, 70),
    blk('tri', 'TEST PAPRSEK × TROJÚHELNÍK', 610, 50, ['UZEL'], ['ZÁSAH'], 'NEJBLIŽŠÍ PRŮSEČÍK', 220, 80),
    blk('mb', 'INTERPOLACE POHYBU', 610, 170, [], [], 'MOTION BLUR', 220, 70),
  ],
  wires: [w('ray.PAPRSEK', 'bvh.PAPRSEK'), w('bvh.UZEL', 'box.UZEL'), w('bvh.UZEL', 'tri.UZEL')],
  drills: { ray: 'cell_sram', bvh: 'cell_sram', box: 'cell_lt', tri: 'cell_mac', mb: 'cell_mac' },
});

def('hbm2_ctrl', {
  name: 'Řadič HBM2 (GP100) — 2 × 512 bit k jednomu stacku',
  subtitle: 'Pascal whitepaper: GP100 má 8 řadičů po 512 bitech, po dvou na každý stack HBM2 (4 × 1024 bit = 4096 bit, 732 GB/s ≈ 1,4 Gb/s na pin). Stack má 8 nezávislých kanálů po 128 bitech; propoj vede křemíkovým interposerem CoWoS, ne deskou. Paměť umí ECC bez ztráty kapacity.',
  components: [
    blk('q', 'FRONTY Z L2', 50, 50, [], ['PŘÍKAZ'], '', 200, 70),
    blk('sch', 'PLÁNOVAČ 8 KANÁLŮ', 50, 150, ['PŘÍKAZ'], ['CA'], 'BANKY, OTEVŘENÉ ŘÁDKY', 200, 70),
    blk('ecc', 'ECC (SECDED)', 320, 50, [], [], 'OPRAVÍ 1 BIT, ODHALÍ 2', 200, 70),
    blk('phy', 'PHY 1024 BIT PŘES INTERPOSER', 580, 50, ['CA'], [], 'MIKROBUMPY, KRÁTKÉ SPOJE', 230, 80),
    blk('ref', 'OBNOVA + TEPLOTA STACKU', 320, 150, [], [], '', 200, 70),
  ],
  wires: [w('q.PŘÍKAZ', 'sch.PŘÍKAZ'), w('sch.CA', 'phy.CA')],
  drills: { q: 'cell_sram', sch: 'cell_arbiter', ecc: 'cell_parity', phy: 'MUX', ref: 'cell_lt' },
});

def('hbm2_stack', {
  name: 'Stack HBM2 4 GB (4-Hi) na interposeru P100',
  subtitle: 'JEDEC JESD235 + SK hynix: 4 paměťové čipy 8 Gb nad sebou na bázovém logickém čipu, propojené tisíci TSV (průchody křemíkem). Rozhraní 1024 bit = 8 kanálů po 128 bitech (každý jde rozdělit na 2 pseudokanály po 64 bitech), každý paměťový čip nese 2 kanály. Rozměr stacku 7,75 × 11,87 mm.',
  components: [
    blk('base', 'BÁZOVÝ LOGICKÝ ČIP', 50, 50, [], ['TSV'], 'PHY, TEST, OPRAVY', 220, 80),
    blk('tsv', 'TSV PROPOJE (TISÍCE)', 50, 170, ['TSV'], ['KANÁLY'], 'SKRZ KŘEMÍK', 220, 70),
    ...[0, 1, 2, 3].map((i) => blk(`die${i}`, `ČIP DRAM ${i}: 2 KANÁLY × 128 BIT`, 330 + (i % 2) * 260, 50 + Math.floor(i / 2) * 120, ['KANÁLY'], [], '8 Gb, BANKY 1T1C', 240, 90)),
    blk('therm', 'TEPLOTNÍ ČIDLO STACKU', 330, 290, [], [], 'ŘÍDÍ OBNOVU', 240, 70),
  ],
  wires: [w('base.TSV', 'tsv.TSV'), ...[0, 1, 2, 3].map((i) => w('tsv.KANÁLY', `die${i}.KANÁLY`))],
  drills: { base: 'cell_decoder', tsv: 'cell_buck', die0: 'ddr4_cells', die1: 'ddr4_cells', die2: 'ddr4_cells', die3: 'ddr4_cells', therm: 'cell_lt' },
});

def('nvlink_hub', {
  name: 'HSHUB + NVLink 1.0 (GP100)',
  subtitle: 'Pascal whitepaper: 4 linky NVLink, každá 20 GB/s v každém směru (celkem 160 GB/s obousměrně), pro spojení GPU-GPU nebo GPU-CPU (POWER8). Na kartě P100 PCIe NVLink vyveden NENÍ – data mezi mými dvěma P100 jdou přes PCIe a CPU.',
  components: [
    blk('hub', 'HSHUB (PŘEPÍNAČ)', 50, 50, [], ['LINKY'], 'MEZI L2 A LINKAMI', 200, 80),
    ...[0, 1, 2, 3].map((i) => blk(`l${i}`, `NVLINK ${i} · 20 GB/s`, 320 + (i % 2) * 230, 50 + Math.floor(i / 2) * 110, ['LINKY'], [], 'NA PCIe KARTĚ NEVYVEDENO', 210, 80)),
  ],
  wires: [0, 1, 2, 3].map((i) => w('hub.LINKY', `l${i}.LINKY`)),
  drills: { hub: 'cell_arbiter', l0: 'cell_parity', l1: 'cell_parity', l2: 'cell_parity', l3: 'cell_parity' },
});

// ================================================================ AI PC: Xeon E5-1650 v3 (Haswell-EP), RDIMM, C612, SSD 870 EVO
// Zdroje: Intel Xeon E5-1600/2600 v3 datasheet vol. 1 + 2 (330783/330784: ring, home agent, IMC, PCU, FIVR, DMI2),
// Intel C610/X99 PCH datasheet 330788, JEDEC DDR4 RCD (DDR4RCD01), Samsung 870 EVO datasheet + KitGuru (řadič MKX).
def('pcie2_ctrl', {
  name: 'Linka PCI Express 2.0 / DMI 2.0 — 5 GT/s, 8b/10b',
  subtitle: 'PCI Express Base Spec 2.0: stejné tři vrstvy jako PCIe 3.0, ale 5 GT/s na pruh a kódování 8b/10b (každý bajt jako 10 bitů, 20 % režie, symboly K pro řízení). DMI 2.0 mezi Xeonem a C612 je takto postavená linka x4 (2 GB/s každým směrem); Quadro K620 má PCIe 2.0 x16.',
  components: [
    blk('tl', 'TRANSAKČNÍ VRSTVA', 50, 50, [], ['TLP'], 'TLP + KREDITY', 210, 80),
    blk('dll', 'LINKOVÁ VRSTVA', 320, 50, ['TLP'], ['DLLP'], 'LCRC + ACK / NAK', 200, 80),
    blk('enc', 'KÓDOVÁNÍ 8b/10b', 580, 50, ['DLLP'], ['SYMBOLY'], 'BĚŽÍCÍ DISPARITA, SYMBOLY K', 220, 80),
    blk('ltssm', 'LTSSM', 320, 170, [], [], 'TRÉNINK, RYCHLOST 2,5 → 5 GT/s', 200, 70),
    blk('lanes', 'PRUHY 5 GT/s', 580, 170, ['SYMBOLY'], [], '', 220, 70),
  ],
  wires: [w('tl.TLP', 'dll.TLP'), w('dll.DLLP', 'enc.DLLP'), w('enc.SYMBOLY', 'lanes.SYMBOLY')],
  drills: { tl: 'cell_decoder', dll: 'cell_parity', enc: 'cell_decoder', ltssm: 'cell_decoder', lanes: 'MUX' },
});

def('hswep_ring', {
  name: 'Kruh + LLC Haswell-EP (LCC die, 8 zastávek)',
  subtitle: 'Datasheet Xeon E5 v3 vol. 2: na každé zastávce jádro + plátek LLC 2,5 MB s agentem CBo (u E5-1650 v3 aktivních 6 jader, 15 MB); na kruh jsou dál připojené Home Agent (koherence + paměť), R2PCIe (PCIe a DMI), R3QPI (QPI – u řady 1600 nevyužito) a Ubox (přerušení, konfigurace). Že má E5-1650 v3 die LCC s jedním kruhem, je neověřené.',
  components: [
    ...[0, 1, 2, 3, 4, 5].map((i) => blk(`stop${i}`, `JÁDRO ${i} + LLC 2,5 MB (CBo)`, 50 + (i % 3) * 240, 50 + Math.floor(i / 3) * 110, ['KRUH'], ['KRUH'], 'SNOOP FILTR, HASH', 220, 85)),
    blk('ha', 'HOME AGENT', 50, 290, ['KRUH'], [], 'KOHERENCE, POŘADÍ ZÁPISŮ DO PAMĚTI', 220, 70),
    blk('r2p', 'R2PCIe', 290, 290, ['KRUH'], [], 'PCIe 3.0 + DMI2', 220, 70),
    blk('r3q', 'R3QPI', 530, 290, ['KRUH'], [], 'U ŘADY 1600 BEZ QPI', 220, 70),
    blk('ubox', 'UBOX', 770, 50, [], [], 'PŘERUŠENÍ, KONFIGURACE', 150, 85),
  ],
  wires: [w('stop0.KRUH', 'stop1.KRUH'), w('stop1.KRUH', 'stop2.KRUH'), w('stop2.KRUH', 'stop5.KRUH'), w('stop5.KRUH', 'stop4.KRUH'), w('stop4.KRUH', 'stop3.KRUH'), w('stop0.KRUH', 'ha.KRUH'), w('stop1.KRUH', 'r2p.KRUH'), w('stop2.KRUH', 'r3q.KRUH')],
  drills: { stop0: 'cell_match', stop1: 'cell_match', stop2: 'cell_match', stop3: 'cell_match', stop4: 'cell_match', stop5: 'cell_match', ha: 'cell_arbiter', r2p: 'cell_arbiter', r3q: 'cell_arbiter', ubox: 'cell_decoder' },
});

def('xeon_imc', {
  name: 'Řadič paměti Haswell-EP — 4 kanály DDR4 ECC',
  subtitle: 'Datasheet Xeon E5 v3: 4 kanály DDR4 po 72 bitech (64 dat + 8 ECC), až 3 moduly na kanál, u E5-1650 v3 DDR4-2133 (68 GB/s). Registrované moduly (RDIMM) s registrem RCD. ECC opraví 1 chybný bit, u modulů x4 i výpadek celého čipu (SDDC); průběžné čištění paměti (patrol scrub) opravuje chyby i bez čtení.',
  components: [
    blk('dec', 'DEKODÉR ADRES', 50, 50, [], ['KANÁL'], 'PROKLÁDÁNÍ 4 KANÁLŮ', 210, 70),
    ...[0, 1, 2, 3].map((i) => blk(`ch${i}`, `KANÁL ${i} · 72 BIT`, 320 + (i % 2) * 240, 50 + Math.floor(i / 2) * 100, ['KANÁL'], [], 'PLÁNOVAČ + ČASOVAČE', 220, 80)),
    blk('ecc', 'ECC + SDDC', 50, 160, [], [], '8 BITŮ KONTROLY NA 64', 210, 70),
    blk('scrub', 'PATROL SCRUB', 50, 260, [], [], 'PRŮBĚŽNÁ OPRAVA', 210, 70),
    blk('phy', 'DDR4 PHY 4 × 72 BIT', 320, 260, [], [], 'DDR4-2133', 460, 70),
  ],
  wires: [0, 1, 2, 3].map((i) => w('dec.KANÁL', `ch${i}.KANÁL`)),
  drills: { dec: 'cell_decoder', ch0: 'cell_arbiter', ch1: 'cell_arbiter', ch2: 'cell_arbiter', ch3: 'cell_arbiter', ecc: 'cell_parity', scrub: 'cell_parity', phy: 'MUX' },
});

def('hsw_pcu', {
  name: 'PCU + FIVR (Haswell-EP) — napájení přímo na čipu',
  subtitle: 'Datasheet Xeon E5 v3: Haswell má integrované spínané regulátory FIVR – deska dodá jen VCCIN ~1,8 V (VID přes SVID) a FIVR na čipu z něj dělá napětí pro každé jádro zvlášť, takže P-stavy jdou nastavit po jádrech. PCU hlídá TDP 140 W (RAPL), turbo do 3,8 GHz, teplotní čidla a C-stavy.',
  components: [
    blk('fw', 'PCU (MIKROŘADIČ + FIRMWARE)', 50, 50, [], ['VID'], 'PŘÍKON, TEPLOTA, ZÁTĚŽ', 230, 80),
    blk('svid', 'SVID → VR DESKY (VCCIN)', 50, 170, ['VID'], [], '~1,8 V DO PATICE', 230, 70),
    ...[0, 1, 2].map((i) => blk(`fivr${i}`, `FIVR JÁDER ${i * 2}–${i * 2 + 1}`, 340 + i * 200, 50, [], [], 'BUCK NA ČIPU, CÍVKY V POUZDŘE', 180, 80)),
    blk('rapl', 'RAPL 140 W', 340, 170, [], [], '', 180, 70),
    blk('dts', 'TEPLOTNÍ ČIDLA', 540, 170, [], [], 'TjMax', 180, 70),
    blk('pll', 'PLL + P-STAVY PO JÁDRECH', 740, 170, [], [], 'TURBO 3,8 GHz', 180, 70),
  ],
  wires: [w('fw.VID', 'svid.VID')],
  drills: { fw: 'FULL_ADDER', svid: 'MUX', fivr0: 'cell_buck', fivr1: 'cell_buck', fivr2: 'cell_buck', rapl: 'cell_mac', dts: 'cell_lt', pll: 'D_FF' },
});

def('ddr4_rcd', {
  name: 'Registr RCD (DDR4 RDIMM) — vyrovnávač adres a hodin',
  subtitle: 'JEDEC DDR4RCD01: registr na RDIMM přijme adresy, příkazy a hodiny z procesoru a pošle je dál čipům DRAM (strana A a B), o takt později. Tím procesor zatěžuje jen 1 vstup místo 18 čipů. PLL vyrovná hodiny, kontrola parity adres hlásí chybu (ALERT_n), řídicí slova RCD nastaví BIOS. Výrobce IDT, typ neověřen.',
  components: [
    blk('in', 'VSTUPY CA + ŘÍZENÍ + CK', 50, 50, [], ['CA'], 'Z PROCESORU (1 ZÁTĚŽ)', 210, 80),
    blk('par', 'KONTROLA PARITY CA', 50, 170, [], [], 'ALERT_n PŘI CHYBĚ', 210, 70),
    blk('reg', 'REGISTR (ZPOŽDĚNÍ 1 TAKT)', 320, 50, ['CA'], ['QA', 'QB'], 'D KLOPNÉ OBVODY', 210, 80),
    blk('pll', 'PLL HODIN', 320, 170, [], [], 'VYROVNÁNÍ FÁZE', 210, 70),
    blk('qa', 'VÝSTUPY STRANA A → D1–D10', 590, 50, ['QA'], [], '', 230, 70),
    blk('qb', 'VÝSTUPY STRANA B → D11–D18', 590, 150, ['QB'], [], '', 230, 70),
    blk('cw', 'ŘÍDICÍ SLOVA RCD', 320, 280, [], [], 'NASTAVUJE BIOS', 210, 70),
  ],
  wires: [w('in.CA', 'reg.CA'), w('reg.QA', 'qa.QA'), w('reg.QB', 'qb.QB')],
  drills: { in: 'cell_lt', par: 'cell_parity', reg: 'D_FF', pll: 'D_FF', qa: 'NOT', qb: 'NOT', cw: 'cell_sram' },
});

def('c612_pch', {
  level: 3,
  name: 'Intel C612 — čipset (PCH) Dellu T5810',
  subtitle: 'Intel C610/X99 datasheet 330788: k procesoru DMI 2.0 x4 (5 GT/s), až 10× SATA 6 Gb/s, USB 3.0 a USB 2.0 přes xHCI, 8 linek PCIe 2.0, SPI flash s BIOSem, LPC, SMBus, MAC Gigabit Ethernet (PHY je na desce zvlášť) a Management Engine 9 (starší generace s jádrem ARC, ne x86). Přesné počty portů vyvedené Dellem neověřeny.',
  components: [
    blk('dmi', 'DMI 2.0 x4 → XEON', 50, 50, [], ['SBĚRNICE'], '5 GT/s, 8b/10b', 200, 70),
    blk('sata', 'SATA AHCI (AŽ 10 PORTŮ)', 330, 50, ['SBĚRNICE'], [], '870 EVO NA HDD0', 210, 70),
    blk('usb', 'xHCI: USB 3.0 + USB 2.0', 330, 140, ['SBĚRNICE'], [], '', 210, 70),
    blk('pcie', 'PCIe 2.0 · 8 LINEK', 330, 230, ['SBĚRNICE'], [], 'SLOTY 3 A 5', 210, 70),
    blk('spi', 'SPI FLASH (BIOS) + LPC', 600, 50, ['SBĚRNICE'], [], '', 210, 70),
    blk('smb', 'SMBus', 600, 140, ['SBĚRNICE'], [], '', 210, 70),
    blk('gbe', 'MAC GIGABIT ETHERNET', 600, 230, ['SBĚRNICE'], [], 'PHY NA DESCE', 210, 70),
    blk('me', 'MANAGEMENT ENGINE 9 (ARC)', 50, 160, [], [], 'FIRMWARE VE SPI FLASH', 200, 80),
    blk('clk', 'HODINY + RTC', 50, 280, [], [], 'BATERIE CR2032', 200, 70),
  ],
  wires: ['sata', 'usb', 'pcie', 'spi', 'smb', 'gbe'].map((k) => w('dmi.SBĚRNICE', `${k}.SBĚRNICE`)),
  drills: { dmi: 'pcie2_ctrl', sata: 'pch_ahci', usb: 'pch_xhci', pcie: 'pcie2_ctrl', spi: 'pch_spi', smb: 'pch_smbus', gbe: 'cell_parity', me: 'FULL_ADDER', clk: 'cell_toggle' },
});

def('samsung_mkx', {
  name: 'Řadič Samsung MKX (S4LR059) — SSD 870 EVO',
  subtitle: 'Samsung 870 EVO datasheet + KitGuru: řadič MKX k disku přes SATA 6 Gb/s, cache LPDDR4 1 GB, V-NAND TLC; ECC, šifrování AES-256 (TCG Opal), TurboWrite (SLC cache). Počet a typ jader (uvádí se 3× ARM Cortex-R4) a počet kanálů NAND neověřeny.',
  components: [
    blk('sata', 'SATA 6 Gb/s (ZAŘÍZENÍ)', 50, 50, [], ['PŘÍKAZY'], 'FIS, NCQ 32 PŘÍKAZŮ', 210, 80),
    blk('cores', 'JÁDRA ARM (NEOVĚŘENO)', 320, 50, ['PŘÍKAZY'], ['FTL'], 'FIRMWARE', 210, 80),
    blk('ftl', 'FTL: MAPOVÁNÍ LBA → STRÁNKA', 320, 170, ['FTL'], ['NAND'], 'WEAR LEVELING, GC', 210, 80),
    blk('dram', 'ŘADIČ LPDDR4 1 GB', 580, 50, [], [], 'TABULKA FTL', 220, 70),
    blk('ecc', 'ECC (LDPC?) + AES-256', 580, 150, ['NAND'], ['DATA'], 'TYP ECC NEOVĚŘEN', 220, 80),
    blk('nand', 'KANÁLY NAND (TOGGLE DDR)', 580, 270, ['DATA'], [], 'POČET NEOVĚŘEN', 220, 70),
    blk('tw', 'TURBOWRITE (SLC CACHE)', 320, 290, [], [], 'RYCHLÝ ZÁPIS, POTOM TLC', 210, 70),
  ],
  wires: [w('sata.PŘÍKAZY', 'cores.PŘÍKAZY'), w('cores.FTL', 'ftl.FTL'), w('ftl.NAND', 'ecc.NAND'), w('ecc.DATA', 'nand.DATA')],
  drills: { sata: 'cell_parity', cores: 'FULL_ADDER', ftl: 'cell_sram', dram: 'cell_arbiter', ecc: 'cell_parity', nand: 'MUX', tw: 'cell_nand' },
});

// ================================================================ SSD 970 EVO Plus (řadič Phoenix) a monitor VA249HE
// Zdroje: NVM Express Base Spec 1.3, JEDEC JESD209-4 (LPDDR4), Toggle DDR / ONFI (rozhraní NAND), VESA/DVI (TMDS),
// obecná stavba scaleru a T-CON monitoru (konkrétní čipy VA249HE nezjištěné – teardown neexistuje).
def('nvme_host', {
  name: 'Rozhraní NVMe 1.3 (PCIe 3.0 x4) — fronty příkazů',
  subtitle: 'NVM Express 1.3: ovladač zapisuje příkazy (64 B) do front v paměti počítače (submission queue) a „zazvoní“ zápisem do registru doorbell; řadič si příkaz přečte DMA přes PCIe, provede ho a výsledek zapíše do fronty dokončení (completion queue) + přerušení MSI-X. Až 64 Ki front po 64 Ki příkazech; Windows používá jednu frontu na jádro CPU.',
  components: [
    blk('pcie', 'PCIe 3.0 x4 (ENDPOINT)', 50, 50, [], ['TLP'], '3500 MB/s ČTENÍ', 210, 80),
    blk('db', 'REGISTRY DOORBELL', 50, 170, [], ['FRONTA'], 'ZÁPIS = NOVÝ PŘÍKAZ', 210, 70),
    blk('sq', 'ČTENÍ SUBMISSION QUEUE (DMA)', 320, 50, ['TLP', 'FRONTA'], ['PŘÍKAZ'], '64 B PŘÍKAZ', 220, 80),
    blk('arb', 'ARBITRÁŽ FRONT', 320, 170, ['PŘÍKAZ'], ['DO FTL'], 'ROUND ROBIN', 220, 70),
    blk('prp', 'PRP / SGL → DMA DAT', 590, 50, [], [], 'ADRESY BUFFERŮ V RAM', 220, 80),
    blk('cq', 'COMPLETION QUEUE + MSI-X', 590, 170, [], [], 'HOTOVO → PŘERUŠENÍ', 220, 70),
  ],
  wires: [w('pcie.TLP', 'sq.TLP'), w('db.FRONTA', 'sq.FRONTA'), w('sq.PŘÍKAZ', 'arb.PŘÍKAZ')],
  drills: { pcie: 'MUX', db: 'cell_sram', sq: 'cell_sram', arb: 'cell_arbiter', prp: 'FULL_ADDER', cq: 'cell_sram' },
});

def('ssd_ftl', {
  name: 'FTL — překlad logických bloků na stránky NAND',
  subtitle: 'Obecná stavba řadiče SSD: NAND nejde přepsat na místě, jen smazat celý blok (stovky stránek) a zapsat stránku jednou. FTL proto mapuje logickou adresu (LBA) na fyzickou stránku, nová data píše jinam a starou stránku označí za neplatnou; úklid (garbage collection) přesune platná data a blok smaže; rozkládání opotřebení (wear leveling) střídá bloky. Mapa leží v LPDDR4 (zhruba 1 B DRAM na 1 KB kapacity). Konkrétní algoritmus Samsung nezveřejňuje.',
  components: [
    blk('map', 'MAPA LBA → STRÁNKA', 50, 50, [], ['FYZ. ADRESA'], 'V LPDDR4', 220, 80),
    blk('alloc', 'ALOKACE VOLNÝCH STRÁNEK', 330, 50, [], ['STRÁNKA'], 'ZÁPIS VŽDY NA NOVÉ MÍSTO', 220, 80),
    blk('valid', 'TABULKA PLATNOSTI', 50, 170, [], [], 'NEPLATNÉ STRÁNKY K ÚKLIDU', 220, 70),
    blk('gc', 'GARBAGE COLLECTION', 330, 170, [], [], 'PŘESUN + SMAZÁNÍ BLOKU', 220, 70),
    blk('wl', 'WEAR LEVELING', 610, 50, [], [], 'POČÍTADLA SMAZÁNÍ BLOKŮ', 220, 70),
    blk('trim', 'TRIM / DEALLOCATE', 610, 150, [], [], 'OS HLÁSÍ SMAZANÉ SOUBORY', 220, 70),
  ],
  wires: [],
  drills: { map: 'cell_sram', alloc: 'cell_arbiter', valid: 'cell_sram', gc: 'cell_lt', wl: 'FULL_ADDER', trim: 'cell_decoder' },
});

def('nand_channel', {
  name: 'Kanál NAND (Toggle DDR) — příkazy, adresy, data',
  subtitle: 'Rozhraní Toggle DDR (Samsung) / ONFI: 8bitová sběrnice DQ sdílená více čipy NAND na kanálu, výběr čipu CE#, signály CLE/ALE určují, zda bajt je příkaz nebo adresa, data se přenáší na obě hrany strobu DQS, R/B# hlásí, že čip ještě programuje/maže. Typické operace: čtení stránky (~desítky µs), zápis stránky (stovky µs), smazání bloku (ms).',
  components: [
    blk('q', 'FRONTA OPERACÍ KANÁLU', 50, 50, [], ['OPERACE'], 'ČTENÍ / ZÁPIS / MAZÁNÍ', 210, 80),
    blk('seq', 'SEKVENCER: PŘÍKAZ · ADRESA · DATA', 320, 50, ['OPERACE'], ['SBĚRNICE'], 'CLE / ALE / WE# / RE#', 240, 80),
    blk('ce', 'VÝBĚR ČIPU CE#', 320, 170, [], [], 'VÍC ČIPŮ NA KANÁL', 240, 70),
    blk('phy', 'DQ[7:0] + DQS (DDR)', 620, 50, ['SBĚRNICE'], [], 'OBĚ HRANY STROBU', 220, 80),
    blk('rb', 'R/B# (ČIP ZANEPRÁZDNĚN)', 620, 170, [], [], 'ČEKÁNÍ NA PROGRAMOVÁNÍ', 220, 70),
  ],
  wires: [w('q.OPERACE', 'seq.OPERACE'), w('seq.SBĚRNICE', 'phy.SBĚRNICE')],
  drills: { q: 'cell_sram', seq: 'cell_decoder', ce: 'cell_decoder', phy: 'MUX', rb: 'cell_lt' },
});

def('lpddr4_ctrl', {
  name: 'Řadič LPDDR4 (cache mapy FTL)',
  subtitle: 'JEDEC JESD209-4: LPDDR4 má 2 nezávislé kanály po 16 bitech na čip, adresy a příkazy jdou po 6bitové sběrnici CA ve více taktech, 8 bank na kanál, napětí 1,1 V. 970 EVO Plus 500 GB má 512 MB LPDDR4 pro mapu FTL.',
  components: [
    blk('q', 'FRONTA Z FTL', 50, 50, [], ['PŘÍKAZ'], '', 200, 70),
    blk('sch', 'PLÁNOVAČ (8 BANK)', 320, 50, ['PŘÍKAZ'], ['CA'], 'OBNOVA, OTEVŘENÉ ŘÁDKY', 210, 70),
    blk('ca', 'SBĚRNICE CA 6 BIT', 590, 50, ['CA'], [], 'PŘÍKAZ VE VÍCE TAKTECH', 210, 70),
    blk('dq', 'DQ 2 × 16 BIT', 590, 150, [], [], '', 210, 70),
  ],
  wires: [w('q.PŘÍKAZ', 'sch.PŘÍKAZ'), w('sch.CA', 'ca.CA')],
  drills: { q: 'cell_sram', sch: 'cell_arbiter', ca: 'MUX', dq: 'MUX' },
});

def('lcd_scaler', {
  level: 3,
  name: 'Scaler monitoru VA249HE — vstupy, přepočet, OSD',
  subtitle: 'Typ scaleru je NEZJIŠTĚNÝ (teardown VA249HE neexistuje); bloky odpovídají obecné stavbě scaleru monitoru: přijímač HDMI (TMDS: vlastní kód 8 → 10 bitů s minimem přechodů, jiný než 8b/10b u PCIe 2.0), trojitý ADC + PLL pro analogové VGA, přepočet rozlišení (u nativních 1920 × 1080 jen průchod), OSD, mikrořadič s firmwarem, výstup LVDS do panelu a PWM jasu podsvícení.',
  components: [
    blk('tmds', 'PŘIJÍMAČ HDMI (TMDS)', 50, 50, [], ['RGB'], '3 DATOVÉ PÁRY + HODINY', 210, 80),
    blk('adc', 'ADC 3× + PLL (VGA)', 50, 170, [], ['RGB'], 'ANALOG → DIGITÁL, NEPOUŽITO', 210, 80),
    blk('mux', 'VÝBĚR VSTUPU', 330, 50, ['RGB'], ['OBRAZ'], 'HDMI / VGA', 190, 70),
    blk('scale', 'PŘEPOČET ROZLIŠENÍ', 330, 150, ['OBRAZ'], ['OBRAZ OUT'], 'ŘÁDKOVÉ BUFFERY, FILTR', 190, 80),
    blk('osd', 'OSD (MENU)', 330, 270, [], [], 'PŘEKRYTÍ OBRAZU', 190, 70),
    blk('mcu', 'MIKROŘADIČ + FIRMWARE', 590, 170, [], [], 'TLAČÍTKA, DDC, ÚSPORA', 210, 70),
    blk('lvds', 'VYSÍLAČ LVDS', 590, 50, ['OBRAZ OUT'], [], 'DO T-CON PANELU', 210, 80),
    blk('pwm', 'PWM / DC JAS PODSVÍCENÍ', 590, 270, [], [], 'FLICKER-FREE', 210, 70),
  ],
  wires: [w('tmds.RGB', 'mux.RGB'), w('adc.RGB', 'mux.RGB'), w('mux.OBRAZ', 'scale.OBRAZ'), w('scale.OBRAZ OUT', 'lvds.OBRAZ OUT')],
  drills: { tmds: 'cell_serdes', adc: 'cell_lt', mux: 'MUX', scale: 'cell_mac', osd: 'cell_sram', mcu: 'ADDER_8BIT', lvds: 'cell_serdes', pwm: 'cell_lt' },
});

def('tcon_panel', {
  level: 3,
  name: 'T-CON + panel VA 1920 × 1080 — od LVDS k pixelu',
  subtitle: 'Obecná stavba panelu s aktivní maticí: T-CON přijme LVDS, upraví gamma (případně overdrive), řídí sloupcové budiče (DAC napětí pro každý subpixel) a řádkové budiče, které po jednom otvírají řádky TFT. 1920 × 1080 × 3 = ~6,2 mil. subpixelů, řádek ~15 µs při 60 Hz. Výrobce panelu (AUO M238HVN01.0?) je jen odhad.',
  components: [
    blk('rx', 'PŘIJÍMAČ LVDS', 50, 50, [], ['PIXELY'], 'Z SCALERU', 200, 70),
    blk('tcon', 'ČASOVÁNÍ (T-CON)', 320, 50, ['PIXELY'], ['ŘÁDEK', 'DATA'], 'GAMMA, OVERDRIVE?', 200, 80),
    blk('src', 'SLOUPCOVÉ BUDIČE (DAC)', 580, 50, ['DATA'], ['NAPĚTÍ'], '5760 VÝSTUPŮ', 220, 80),
    blk('gate', 'ŘÁDKOVÉ BUDIČE', 320, 170, ['ŘÁDEK'], ['OTEVŘENÍ'], '1080 ŘÁDKŮ', 200, 70),
    blk('tft', 'MATICE TFT + KAPALNÉ KRYSTALY VA', 580, 170, ['NAPĚTÍ', 'OTEVŘENÍ'], [], '~6,2 MIL. SUBPIXELŮ', 220, 80),
    blk('blu', 'PODSVÍCENÍ WLED', 50, 170, [], [], 'BÍLÉ LED PO OKRAJI', 200, 70),
  ],
  wires: [w('rx.PIXELY', 'tcon.PIXELY'), w('tcon.DATA', 'src.DATA'), w('tcon.ŘÁDEK', 'gate.ŘÁDEK'), w('src.NAPĚTÍ', 'tft.NAPĚTÍ'), w('gate.OTEVŘENÍ', 'tft.OTEVŘENÍ')],
  drills: { rx: 'cell_serdes', tcon: 'cell_decoder', src: 'cell_mac', gate: 'cell_decoder', tft: 'cell_tft', blu: 'cell_buck' },
});

// ================================================================ napájení, paměťové buňky, flash, motor, Super I/O
// Zdroje: Intel VR13 / IMVP8 (SVID, load-line), aplikační listy vícefázových řadičů (TI, Infineon, uPI), Micron
// „DRAM architecture“ (subarrays, sense amp), Samsung V-NAND whitepaper, JEDEC JESD216 (SFDP, příkazy SPI NOR),
// Nuvoton NCT677x/679x (HW monitor, SmartFan, PECI), IBM PC AT 8042, National PC16550D (UART).
def('vrm_multiphase', {
  level: 3,
  name: 'Vícefázový měnič VRM — CPU / GPU / paměti',
  subtitle: 'Obecná stavba VRM: řadič generuje PWM pro N fází posunutých o 360°/N, každá fáze = budič + horní a dolní MOSFET (často v jednom pouzdře DrMOS) + tlumivka; výstupy se sečtou na velkých kondenzátorech u patice. Řadič měří proud každé fáze (vyrovnává je), drží load-line (napětí mírně klesá se zátěží), při malé zátěži vypíná fáze. Napětí si určuje CPU přes SVID (u GPU přes vlastní rozhraní). Konkrétní řadič a MOSFETy na mé desce a kartě neověřeny.',
  components: [
    blk('ctl', 'ŘADIČ PWM (VÍCEFÁZOVÝ)', 50, 50, [], ['PWM 1…N'], 'SVID / PMBus, LOAD-LINE', 220, 90),
    blk('isense', 'MĚŘENÍ PROUDU FÁZÍ', 50, 180, [], [], 'DCR / IMON, VYROVNÁNÍ', 220, 70),
    ...[0, 1, 2].map((i) => blk(`ph${i}`, `FÁZE ${i + 1}: BUDIČ + MOSFETy`, 330 + (i % 2) * 260, 50 + Math.floor(i / 2) * 110, ['PWM 1…N'], ['UZEL SW'], 'POSUN 360° / N', 230, 90)),
    blk('ind', 'TLUMIVKY + VÝSTUPNÍ KONDENZÁTORY', 590, 160, ['UZEL SW'], [], 'VCORE / NVVDD / MVDD', 230, 90),
    blk('prot', 'OCHRANY: OCP · OVP · TEPLOTA', 50, 290, [], [], 'VYPNUTÍ PŘI CHYBĚ', 220, 70),
    blk('shed', 'VYPÍNÁNÍ FÁZÍ (MALÁ ZÁTĚŽ)', 330, 290, [], [], 'VYŠŠÍ ÚČINNOST', 230, 70),
  ],
  wires: [...[0, 1, 2].map((i) => w('ctl.PWM 1…N', `ph${i}.PWM 1…N`)), ...[0, 1, 2].map((i) => w(`ph${i}.UZEL SW`, 'ind.UZEL SW'))],
  drills: { ctl: 'cell_lt', isense: 'cell_lt', ph0: 'cell_buck', ph1: 'cell_buck', ph2: 'cell_buck', ind: 'cu_lattice', prot: 'cell_lt', shed: 'cell_decoder' },
});

def('dram_bank', {
  name: 'Banka DRAM — subarray, wordline, sense amp',
  subtitle: 'Obecná stavba DRAM (Micron, Samsung): banka se skládá z mnoha subarray; řádkový dekodér zapne hlavní a lokální wordline, celý řádek buněk 1T1C se otevře na bitline nabité na VDD/2, sense amplifiery (dva zpětnovazebně zapojené invertory mezi subarrays) malý rozdíl napětí zesílí na plnou úroveň a zároveň buňky přepíšou zpět (čtení je destruktivní). Sloupcový výběr pak pustí vybrané bity na lokální I/O. Rozměry subarray u konkrétních čipů nezveřejněny.',
  components: [
    blk('rdec', 'ŘÁDKOVÝ DEKODÉR + HLAVNÍ WORDLINE', 50, 50, [], ['MWL'], '', 230, 80),
    blk('lwl', 'LOKÁLNÍ BUDIČE WORDLINE', 50, 170, ['MWL'], ['WL'], 'VPP 2,5 V (NAD VDD)', 230, 70),
    ...[0, 1].map((i) => blk(`sub${i}`, `SUBARRAY ${i}: BUŇKY 1T1C`, 340, 50 + i * 130, ['WL'], ['BL'], 'TRANZISTOR + KONDENZÁTOR', 220, 90)),
    blk('pre', 'PŘEDNABITÍ BL NA VDD/2', 610, 50, [], [], 'PŘED KAŽDÝM ČTENÍM', 220, 70),
    blk('sa', 'SENSE AMPLIFIERY (ŘÁDEK BITŮ)', 610, 140, ['BL'], ['DATA'], 'ZESÍLÍ + PŘEPÍŠOU ZPĚT', 220, 80),
    blk('csl', 'VÝBĚR SLOUPCŮ (CSL) + LOKÁLNÍ I/O', 610, 250, ['DATA'], [], '', 220, 70),
  ],
  wires: [w('rdec.MWL', 'lwl.MWL'), w('lwl.WL', 'sub0.WL'), w('lwl.WL', 'sub1.WL'), w('sub0.BL', 'sa.BL'), w('sub1.BL', 'sa.BL'), w('sa.DATA', 'csl.DATA')],
  drills: { rdec: 'cell_decoder', lwl: 'AND', sub0: 'ddr4_cells', sub1: 'ddr4_cells', pre: 'cell_buck', sa: 'cell_sram', csl: 'MUX' },
});

def('vnand_die', {
  name: 'Čip V-NAND TLC (970 EVO Plus) — roviny, bloky, stránky',
  subtitle: 'Samsung V-NAND whitepaper: buňky s nábojovou pastí (charge trap) jsou naskládané nad sebou ve svislých kanálech – 5. generace 92 vrstev, každá vrstva je jedna wordline. TLC = 3 bity na buňku (8 úrovní prahového napětí). Čte a programuje se po stránkách (~16 KB), maže po blocích. Programování po krocích ISPP (pulz, ověření, pulz…) z napětí ~20 V z nábojových pump. Počet rovin a velikost stránky u tohoto čipu neověřeny.',
  components: [
    blk('if', 'ROZHRANÍ TOGGLE DDR', 50, 50, [], ['PŘÍKAZ'], 'Z ŘADIČE PHOENIX', 210, 70),
    blk('ctl', 'ŘÍDICÍ LOGIKA + ISPP', 50, 160, ['PŘÍKAZ'], ['ADRESA'], 'PULZ → OVĚŘENÍ → PULZ', 210, 80),
    blk('pump', 'NÁBOJOVÉ PUMPY ~20 V', 50, 280, [], [], 'PROGRAMOVÁNÍ A MAZÁNÍ', 210, 70),
    ...[0, 1].map((i) => blk(`plane${i}`, `ROVINA ${i}: BLOKY · 92 VRSTEV`, 320, 50 + i * 130, ['ADRESA'], ['BL'], 'SVISLÉ ŘETĚZCE BUNĚK', 230, 100)),
    blk('xdec', 'DEKODÉR VRSTEV (WORDLINE)', 600, 50, [], [], 'SCHODIŠTĚ KONTAKTŮ', 220, 70),
    blk('pb', 'PAGE BUFFER (~16 KB)', 600, 150, ['BL'], [], 'SENSE + LATCHE 3 BITŮ', 220, 80),
  ],
  wires: [w('if.PŘÍKAZ', 'ctl.PŘÍKAZ'), w('ctl.ADRESA', 'plane0.ADRESA'), w('ctl.ADRESA', 'plane1.ADRESA'), w('plane0.BL', 'pb.BL'), w('plane1.BL', 'pb.BL')],
  drills: { if: 'MUX', ctl: 'cell_lt', pump: 'cell_buck', plane0: 'cell_nand', plane1: 'cell_nand', xdec: 'cell_decoder', pb: 'cell_sram' },
});

def('spi_flash', {
  name: 'SPI flash 128 Mb s BIOSem (deska B360-PLUS)',
  subtitle: 'JEDEC JESD216 + běžné SPI NOR čipy: 4 vodiče (CLK, CS#, MOSI, MISO), příkazy READ 0x03 / FAST READ 0x0B, PAGE PROGRAM 0x02 (stránka 256 B), SECTOR ERASE 0x20 (4 KB), stavový registr s bitem WIP. Buňky NOR s plovoucím hradlem. Na desce UEFI AMI verze 3101; výrobce a typ čipu neověřeny.',
  components: [
    blk('spi', 'ROZHRANÍ SPI (CLK, CS#, MOSI, MISO)', 50, 50, [], ['BAJTY'], 'Z PCH', 230, 80),
    blk('cmd', 'DEKODÉR PŘÍKAZŮ', 340, 50, ['BAJTY'], ['ADRESA'], '0x03, 0x0B, 0x02, 0x20 …', 210, 70),
    blk('sr', 'STAVOVÝ REGISTR (WIP, WEL, OCHRANA)', 340, 150, [], [], '', 210, 70),
    blk('addr', 'ADRESOVÝ ČÍTAČ 24 BIT', 600, 50, ['ADRESA'], ['ŘÁDEK'], '16 MB', 210, 70),
    blk('arr', 'POLE NOR 128 Mb', 600, 150, ['ŘÁDEK'], [], 'PLOVOUCÍ HRADLO', 210, 80),
    blk('hv', 'VYSOKÉ NAPĚTÍ PRO ZÁPIS / MAZÁNÍ', 340, 250, [], [], 'NÁBOJOVÁ PUMPA', 210, 70),
  ],
  wires: [w('spi.BAJTY', 'cmd.BAJTY'), w('cmd.ADRESA', 'addr.ADRESA'), w('addr.ŘÁDEK', 'arr.ŘÁDEK')],
  drills: { spi: 'MUX', cmd: 'cell_decoder', sr: 'cell_sram', addr: 'FULL_ADDER', arr: 'cell_eeprom', hv: 'cell_buck' },
});

def('bldc_driver', {
  level: 3,
  name: 'Řadič jednofázového BLDC motoru ventilátoru',
  subtitle: 'Obecná stavba řadiče ventilátoru (typ ve ventilátoru chladiče i v Case Fan 80 neověřen): Hallova sonda snímá polohu magnetu rotoru, komparátor podle ní přepíná proud mezi cívkami A a B (komutace), střída PWM ze 4. pinu zkracuje dobu sepnutí, výstup tacho dá 2 pulzy na otáčku (otevřený kolektor). Když se rotor zablokuje, ochrana vypne proud a zkouší znovu rozběh.',
  components: [
    blk('hall', 'HALLOVA SONDA + KOMPARÁTOR', 50, 50, [], ['POLOHA'], 'MAGNET ROTORU', 220, 80),
    blk('comm', 'KOMUTACE A / B', 330, 50, ['POLOHA', 'STŘÍDA'], ['SPÍNÁNÍ'], 'PODLE POLOHY ROTORU', 200, 80),
    blk('pwm', 'VSTUP PWM 25 kHz → STŘÍDA', 50, 170, [], ['STŘÍDA'], 'PULL-UP VE VENTILÁTORU', 220, 70),
    blk('drv', 'VÝKONOVÉ TRANZISTORY CÍVEK', 600, 50, ['SPÍNÁNÍ'], [], 'CÍVKA A / CÍVKA B', 220, 80),
    blk('tach', 'TACHO (2 PULZY / OT.)', 330, 170, [], [], 'OTEVŘENÝ KOLEKTOR', 200, 70),
    blk('lock', 'OCHRANA ZABLOKOVÁNÍ', 600, 170, [], [], 'VYPNE A ZKUSÍ ZNOVU', 220, 70),
  ],
  wires: [w('hall.POLOHA', 'comm.POLOHA'), w('pwm.STŘÍDA', 'comm.STŘÍDA'), w('comm.SPÍNÁNÍ', 'drv.SPÍNÁNÍ')],
  drills: { hall: 'cell_lt', comm: 'XOR', pwm: 'cell_lt', drv: 'cell_buck', tach: 'cell_toggle', lock: 'cell_lt' },
});

def('nct_hwm', {
  name: 'HW monitor NCT6796D — ADC napětí, teploty, PECI',
  subtitle: 'Nuvoton NCT679x: multiplexer postupně připojuje vstupy (napětí přes děliče na desce, teplotní diody a termistory) na jeden ADC, výsledky ukládá do registrů a porovnává s mezemi (alarm / SMI#). Teplotu Intel CPU čte digitálně po jednovodičovém rozhraní PECI. Změřeno na mém PC: +3,3 V = 3,344 V, 3VSB = 3,376 V, VTT 1,048 V, Vcore 1,20 V. Rozlišení ADC neověřeno.',
  components: [
    blk('mux', 'MULTIPLEXER VSTUPŮ', 50, 50, [], ['ANALOG'], 'NAPĚTÍ, DIODY, TERMISTORY', 210, 80),
    blk('adc', 'ADC (POSTUPNĚ VŠECHNY VSTUPY)', 320, 50, ['ANALOG'], ['HODNOTA'], 'REFERENCE NA ČIPU', 220, 80),
    blk('regs', 'REGISTRY HODNOT', 600, 50, ['HODNOTA'], [], 'ČTE BIOS A LIBREHWMONITOR', 220, 70),
    blk('lim', 'MEZE + ALARM (SMI#)', 600, 150, [], [], 'PŘEHŘÁTÍ, PODPĚTÍ', 220, 70),
    blk('peci', 'PECI → TEPLOTA CPU', 320, 170, [], [], 'JEDNOVODIČOVÉ, OD INTELU', 220, 70),
  ],
  wires: [w('mux.ANALOG', 'adc.ANALOG'), w('adc.HODNOTA', 'regs.HODNOTA')],
  drills: { mux: 'MUX', adc: 'cell_lt', regs: 'cell_sram', lim: 'cell_lt', peci: 'cell_parity' },
});

def('nct_smartfan', {
  name: 'SmartFan NCT6796D — křivka otáček podle teploty',
  subtitle: 'Nuvoton SmartFan IV (řada NCT677x/679x): pro každý výstup se vybere zdroj teploty (CPU přes PECI, deska), několik bodů křivky teplota → střída nastaví BIOS (u ASUS „Q-Fan“), změna se dělá po krocích s časem náběhu a doběhu. Výstup PWM 25 kHz pro 4pinové ventilátory nebo stejnosměrné napětí pro 3pinové.',
  components: [
    blk('src', 'VÝBĚR TEPLOTY', 50, 50, [], ['TEPLOTA'], 'CPU (PECI) / DESKA', 200, 70),
    blk('curve', 'KŘIVKA: BODY TEPLOTA → STŘÍDA', 320, 50, ['TEPLOTA'], ['CÍL'], 'Q-FAN Z BIOSU', 230, 80),
    blk('step', 'KROKOVÁNÍ (NÁBĚH / DOBĚH)', 320, 170, ['CÍL'], ['STŘÍDA'], 'BEZ SKOKŮ OTÁČEK', 230, 70),
    blk('pwm', 'GENERÁTOR PWM 25 kHz', 610, 50, ['STŘÍDA'], [], 'CPU_FAN, CHA_FAN', 210, 70),
    blk('dc', 'DC REŽIM (3 PIN)', 610, 150, [], [], 'NAPĚTÍ MÍSTO PWM', 210, 70),
  ],
  wires: [w('src.TEPLOTA', 'curve.TEPLOTA'), w('curve.CÍL', 'step.CÍL'), w('step.STŘÍDA', 'pwm.STŘÍDA')],
  drills: { src: 'MUX', curve: 'cell_lt', step: 'FULL_ADDER', pwm: 'cell_lt', dc: 'cell_buck' },
});

def('kbc_8042', {
  name: 'Řadič klávesnice PS/2 (kompatibilní s 8042)',
  subtitle: 'IBM PC AT 8042: CPU čte a zapisuje porty 0x60 (data) a 0x64 (stav/příkaz), řadič komunikuje s klávesnicí a myší po sériové lince PS/2 (hodiny + data, rámec 11 bitů: start, 8 dat, lichá parita, stop) a hlásí příchod bajtu přerušením IRQ1 (klávesnice) / IRQ12 (myš). Na B360-PLUS kombinovaný port PS/2 vzadu (v mém PC nepoužitý, klávesnice je USB).',
  components: [
    blk('ports', 'PORTY 0x60 / 0x64', 50, 50, [], ['BAJT'], 'DATA + STAV', 200, 70),
    blk('buf', 'VSTUPNÍ / VÝSTUPNÍ BUFFER', 320, 50, ['BAJT'], ['RÁMEC'], '', 200, 70),
    blk('ser', 'SÉRIOVÁ LINKA PS/2 (11 BITŮ)', 580, 50, ['RÁMEC'], [], 'START, 8 DAT, PARITA, STOP', 230, 70),
    blk('par', 'KONTROLA PARITY', 580, 150, [], [], 'LICHÁ', 230, 60),
    blk('irq', 'IRQ1 / IRQ12', 320, 150, [], [], 'PŘIŠEL BAJT', 200, 60),
  ],
  wires: [w('ports.BAJT', 'buf.BAJT'), w('buf.RÁMEC', 'ser.RÁMEC')],
  drills: { ports: 'cell_decoder', buf: 'D_FF', ser: 'MUX', par: 'XOR', irq: 'AND' },
});

def('uart_16550', {
  name: 'UART 16550 — sériový port COM',
  subtitle: 'National PC16550D: dělička z hodin 1,8432 MHz dává rychlost (115 200 Bd při děliteli 1), FIFO 16 B na příjem i vysílání, posuvné registry skládají rámec start + 5–8 dat + parita + 1–2 stop bity, stavový registr LSR hlásí prázdný vysílač / přijatá data / chyby. Na B360-PLUS vyvedený na hlavičku COM (převodník úrovní RS-232 na desce).',
  components: [
    blk('regs', 'REGISTRY RBR/THR · LCR · LSR', 50, 50, [], ['BAJT'], '', 220, 70),
    blk('div', 'DĚLIČKA RYCHLOSTI (BAUD)', 50, 160, [], ['TAKT'], 'Z 1,8432 MHz', 220, 70),
    blk('txf', 'FIFO VYSÍLÁNÍ 16 B', 330, 50, ['BAJT'], ['DATA'], '', 200, 70),
    blk('rxf', 'FIFO PŘÍJMU 16 B', 330, 160, [], [], 'PŘERUŠENÍ PŘI NAPLNĚNÍ', 200, 70),
    blk('tsr', 'POSUVNÝ REGISTR TX', 590, 50, ['DATA', 'TAKT'], [], 'START · DATA · PARITA · STOP', 230, 70),
    blk('rsr', 'POSUVNÝ REGISTR RX + VZORKOVÁNÍ', 590, 160, [], [], '16× NADVZORKOVÁNÍ', 230, 70),
  ],
  wires: [w('regs.BAJT', 'txf.BAJT'), w('txf.DATA', 'tsr.DATA'), w('div.TAKT', 'tsr.TAKT')],
  drills: { regs: 'cell_sram', div: 'FULL_ADDER', txf: 'cell_sram', rxf: 'cell_sram', tsr: 'MUX', rsr: 'D_FF' },
});

// ================================================================ zdroj AI PC (Seasonic Core GX-650): řadiče PFC, LLC, supervizor, 5VSB
// Zdroje: obecná stavba podle aplikačních listů (Champion CM6500 – CCM PFC, CU6901 – LLC, Weltrend WT7527 – supervizor,
// Power Integrations / Excelliance – flyback); konkrétní díly zdroje z Cybenetics / noticias3d (viz psu_primary).
def('pfc_controller', {
  name: 'Řadič APFC (CCM) — sinusový odběr ze sítě',
  subtitle: 'Obecná stavba řadiče PFC v režimu spojitého proudu (CCM, např. Champion CM6500): napěťová smyčka drží bulk na ~380 V, násobička z ní a z okamžitého tvaru síťového napětí udělá požadovaný proud, proudová smyčka PWM pak tlumivkou táhne proud stejného tvaru jako napětí – účiník blízko 1. Ochrany: přepětí bulku, podpětí sítě (brown-out). Detail CM6500UNX neověřen.',
  components: [
    blk('vea', 'NAPĚŤOVÁ SMYČKA (BULK 380 V)', 50, 50, [], ['CHYBA'], 'POMALÁ, ŘÁDOVĚ 10 Hz', 230, 80),
    blk('mul', 'NÁSOBIČKA: CHYBA × TVAR SÍTĚ', 330, 50, ['CHYBA'], ['REF PROUDU'], 'SINUSOVÁ REFERENCE', 230, 80),
    blk('cea', 'PROUDOVÁ SMYČKA', 330, 170, ['REF PROUDU'], ['STŘÍDA'], 'PROUD TLUMIVKY', 230, 70),
    blk('pwm', 'PWM KOMPARÁTOR + BUDIČ', 610, 50, ['STŘÍDA'], [], 'NA 2 MOSFETY PFC', 220, 80),
    blk('prot', 'OVP BULKU + BROWN-OUT', 610, 170, [], [], '', 220, 70),
  ],
  wires: [w('vea.CHYBA', 'mul.CHYBA'), w('mul.REF PROUDU', 'cea.REF PROUDU'), w('cea.STŘÍDA', 'pwm.STŘÍDA')],
  drills: { vea: 'cell_lt', mul: 'cell_mac', cea: 'cell_lt', pwm: 'cell_lt', prot: 'cell_lt' },
});

def('llc_controller', {
  name: 'Řadič rezonančního LLC — kmitočtem řízený měnič',
  subtitle: 'Obecná stavba řadiče LLC (např. Champion CU6901): střída je pevně 50 %, výkon se reguluje kmitočtem – VCO ho podle zpětné vazby z výstupu (přes optočlen) posouvá kolem rezonance Lr–Cr. Mrtvá doba mezi spínači mostu dovolí spínat při nulovém napětí (ZVS), proto vysoká účinnost. Měkký start, burst režim při malé zátěži, nadproudová ochrana a ochrana proti kapacitnímu režimu. Detail CU6901VPA neověřen.',
  components: [
    blk('fb', 'ZPĚTNÁ VAZBA (OPTOČLEN)', 50, 50, [], ['CHYBA'], 'Z VÝSTUPU 12 V', 220, 80),
    blk('vco', 'VCO: KMITOČET PODLE CHYBY', 330, 50, ['CHYBA'], ['TAKT'], 'KOLEM REZONANCE Lr–Cr', 230, 80),
    blk('dt', 'MRTVÁ DOBA + 2 VÝSTUPY 50 %', 610, 50, ['TAKT'], [], 'ZVS SPÍNAČŮ MOSTU', 220, 80),
    blk('ss', 'MĚKKÝ START + BURST', 330, 170, [], [], '', 230, 70),
    blk('prot', 'OCP + KAPACITNÍ REŽIM', 610, 170, [], [], '', 220, 70),
  ],
  wires: [w('fb.CHYBA', 'vco.CHYBA'), w('vco.TAKT', 'dt.TAKT')],
  drills: { fb: 'cell_lt', vco: 'D_FF', dt: 'D_FF', ss: 'FULL_ADDER', prot: 'cell_lt' },
});

def('psu_supervisor', {
  name: 'Supervizor zdroje — ochrany, PS_ON#, PWR_OK',
  subtitle: 'Obecná stavba supervizoru ATX (např. Weltrend WT7527): hlídá výstupy +12/+5/+3,3 V proti přepětí a podpětí (GX-650: OVP 13,4 / 5,74 / 3,76 V), nadproud a teplotu; PS_ON# z desky po odrušení zapne hlavní měnič a PWR_OK pustí až s prodlevou 100–500 ms po ustálení (Intel ATX DG). Při chybě zdroj vypne a zablokuje.',
  components: [
    blk('pson', 'VSTUP PS_ON# + ODRUŠENÍ', 50, 50, [], ['ZAPNI'], 'Z DESKY', 210, 70),
    blk('cmp', 'KOMPARÁTORY OVP / UVP', 50, 160, [], ['CHYBA'], '12 / 5 / 3,3 V', 210, 70),
    blk('ocp', 'OCP + TEPLOTA', 50, 260, [], ['CHYBA'], '', 210, 70),
    blk('logic', 'ŘÍZENÍ + ZÁMEK CHYBY', 330, 50, ['ZAPNI', 'CHYBA'], ['BĚŽ'], 'VYPNE A DRŽÍ', 210, 90),
    blk('pg', 'PWR_OK S PRODLEVOU', 600, 50, ['BĚŽ'], [], '100–500 ms', 210, 70),
  ],
  wires: [w('pson.ZAPNI', 'logic.ZAPNI'), w('cmp.CHYBA', 'logic.CHYBA'), w('ocp.CHYBA', 'logic.CHYBA'), w('logic.BĚŽ', 'pg.BĚŽ')],
  drills: { pson: 'D_FF', cmp: 'cell_lt', ocp: 'cell_lt', logic: 'D_FF', pg: 'FULL_ADDER' },
});

def('flyback_ctl', {
  name: 'Pohotovostní měnič 5VSB — flyback',
  subtitle: 'Obecná stavba malého flyback měniče (topologie u GX-650 neověřena): řadič s integrovaným vysokonapěťovým MOSFETem spíná primár transformátoru z ~380 V, v době sepnutí se energie ukládá do jádra a po vypnutí přejde na sekundár; zpětná vazba přes optočlen drží 5 V. Běží pořád, i když je PC vypnuté.',
  components: [
    blk('start', 'ROZBĚH Z VYSOKÉHO NAPĚTÍ', 50, 50, [], [], 'PRVNÍ NAPÁJENÍ ŘADIČE', 220, 70),
    blk('osc', 'OSCILÁTOR + PWM', 330, 50, [], ['SPÍNÁNÍ'], 'PEVNÝ KMITOČET', 210, 70),
    blk('fet', 'VYSOKONAPĚŤOVÝ MOSFET', 600, 50, ['SPÍNÁNÍ'], [], 'NA ČIPU ŘADIČE', 210, 70),
    blk('fb', 'ZPĚTNÁ VAZBA 5 V (OPTOČLEN)', 330, 160, [], [], '', 210, 70),
    blk('prot', 'OCHRANY (PROUD, PŘEPĚTÍ)', 600, 160, [], [], '', 210, 70),
  ],
  wires: [w('osc.SPÍNÁNÍ', 'fet.SPÍNÁNÍ')],
  drills: { start: 'cell_buck', osc: 'D_FF', fet: 'cell_buck', fb: 'cell_lt', prot: 'cell_lt' },
});

// ================================================================ SPD EEPROM modulů DDR4 (JEDEC EE1004 / TSE2004av)
def('spd_ee1004', {
  name: 'SPD EEPROM modulu DDR4 (JEDEC EE1004)',
  subtitle: 'JEDEC EE1004: 512 B EEPROM ve 2 stránkách po 256 B, stránka se volí příkazy SPA0 / SPA1 na sběrnici I²C/SMBus; zápis jde chránit po blocích 128 B. Obsah: typ paměti, organizace, časování (u Fury JEDEC 2666 i profil XMP 2.0), výrobce modulu a čipů, sériové číslo. RDIMM v Dellu mají TSE2004av = totéž + teplotní čidlo. Výrobce SPD čipů neověřen.',
  components: [
    blk('i2c', 'ROZHRANÍ I²C (SCL / SDA)', 50, 50, [], ['BAJTY'], 'ADRESA 0x50–0x57 PODLE SLOTU', 220, 80),
    blk('page', 'VÝBĚR STRÁNKY SPA0 / SPA1', 330, 50, ['BAJTY'], ['ADRESA'], '2 × 256 B', 220, 70),
    blk('arr', 'EEPROM 512 B', 600, 50, ['ADRESA'], [], 'PLOVOUCÍ HRADLO', 210, 80),
    blk('wp', 'OCHRANA ZÁPISU (4 BLOKY)', 330, 160, [], [], 'PŘÍKAZY SWP / CWP', 220, 70),
    blk('ts', 'TEPLOTNÍ ČIDLO (JEN TSE2004 / RDIMM)', 600, 170, [], [], 'FURY UDIMM HO NEMÁ (OBVYKLE)', 210, 80),
  ],
  wires: [w('i2c.BAJTY', 'page.BAJTY'), w('page.ADRESA', 'arr.ADRESA')],
  drills: { i2c: 'cell_decoder', page: 'D_FF', arr: 'cell_eeprom', wp: 'cell_sram', ts: 'cell_lt' },
});

// ================================================================ podjednotky jader x86 (Skylake / Coffee Lake i Haswell), L4,5
// Zdroj: Intel 64 and IA-32 Architectures Optimization Reference Manual 248966 (kap. 2.2 Skylake, 2.4 Haswell).
def('x86_frontend', {
  level: 4.5,
  name: 'Front-end jádra x86 — načtení a dekódování instrukcí',
  subtitle: 'Optimization Manual 248966: prediktor skoků určuje, odkud číst; z L1I (32 KB, 8 cest) jde 16 B za takt do předdekodéru, který najde hranice instrukcí (x86 má 1–15 B), pak fronta instrukcí a dekodéry na µop (Haswell 4 dekodéry = 1 složitý + 3 jednoduché, Skylake až 5 µop/takt). Už dekódované µop drží µop cache (DSB, 1536 µop; Haswell 4 / Skylake 6 µop za takt); instrukce s víc než 4 µop dodá mikrokódová ROM (MSROM). Vše míří do fronty IDQ.',
  components: [
    blk('bpu', 'PREDIKTOR SKOKŮ (BPU)', 50, 50, [], ['ADRESA'], 'BTB, HISTORIE, NÁVRATY', 210, 80),
    blk('itlb', 'ITLB', 50, 170, [], [], 'PŘEKLAD ADRES KÓDU', 210, 60),
    blk('l1i', 'L1I CACHE 32 KB · 8 CEST', 320, 50, ['ADRESA'], ['BAJTY'], '16 B ZA TAKT', 200, 80),
    blk('pd', 'PŘEDDEKODÉR (DÉLKY INSTRUKCÍ)', 320, 170, ['BAJTY'], ['INSTRUKCE'], '1–15 B NA INSTRUKCI', 200, 80),
    blk('iq', 'FRONTA INSTRUKCÍ', 320, 290, ['INSTRUKCE'], [], '', 200, 60),
    blk('dec', 'DEKODÉRY x86 → µOP', 580, 50, ['INSTRUKCE'], ['µOP'], '1 SLOŽITÝ + JEDNODUCHÉ', 210, 80),
    blk('dsb', 'µOP CACHE (DSB) 1536 µOP', 580, 170, [], ['µOP'], 'OBEJDE DEKODÉRY', 210, 70),
    blk('msrom', 'MIKROKÓD (MSROM)', 580, 280, [], [], 'INSTRUKCE > 4 µOP', 210, 60),
    blk('idq', 'FRONTA µOP (IDQ)', 820, 110, ['µOP'], [], 'HASWELL 56 · SKYLAKE 64', 130, 90),
  ],
  wires: [w('bpu.ADRESA', 'l1i.ADRESA'), w('l1i.BAJTY', 'pd.BAJTY'), w('pd.INSTRUKCE', 'iq.INSTRUKCE'), w('pd.INSTRUKCE', 'dec.INSTRUKCE'), w('dec.µOP', 'idq.µOP'), w('dsb.µOP', 'idq.µOP')],
  drills: { bpu: 'cell_match', itlb: 'cell_match', l1i: 'cell_sram', pd: 'cell_decoder', iq: 'cell_sram', dec: 'cell_decoder', dsb: 'cell_match', msrom: 'cell_decoder', idq: 'cell_sram' },
});

def('x86_ooo', {
  level: 4.5,
  name: 'Out-of-order jádro x86 — přejmenování, plánovač, ROB',
  subtitle: 'Optimization Manual 248966: 4 µop za takt projde přejmenováním (tabulka RAT mapuje registry x86 na fyzické; přesuny a nulování „mov eliminace / zero idiom“ se vyřeší bez výpočtu), alokuje se místo v ROB (Haswell 192, Skylake 224) a v plánovači (Haswell 60, Skylake 97). Plánovač pošle µop na port, jakmile má operandy; ROB je pak vyřazuje ve správném pořadí (4 za takt), takže výjimky a chybné predikce jdou vrátit.',
  components: [
    blk('rat', 'PŘEJMENOVÁNÍ (RAT)', 50, 50, [], ['µOP'], 'REGISTRY x86 → FYZICKÉ', 210, 80),
    blk('elim', 'MOV ELIMINACE + ZERO IDIOM', 50, 170, [], [], 'BEZ PORTU', 210, 70),
    blk('alloc', 'ALOKACE (ROB, RS, LB/SB)', 320, 50, ['µOP'], ['ZÁZNAM'], '4 µOP ZA TAKT', 210, 80),
    blk('rs', 'PLÁNOVAČ (RS)', 320, 170, ['ZÁZNAM'], ['PORTY'], 'HASWELL 60 · SKYLAKE 97', 210, 80),
    blk('wake', 'PROBUZENÍ ZÁVISLÝCH µOP', 320, 290, [], [], 'POROVNÁNÍ TAGŮ VÝSLEDKŮ', 210, 70),
    blk('rob', 'ROB (POŘADÍ)', 600, 50, ['ZÁZNAM'], [], 'HASWELL 192 · SKYLAKE 224', 210, 80),
    blk('ret', 'VYŘAZENÍ (RETIRE) 4 / TAKT', 600, 170, [], [], 'ZÁPIS ARCHITEKTURNÍHO STAVU', 210, 70),
    blk('flush', 'OBNOVA PO CHYBNÉ PREDIKCI', 600, 280, [], [], 'ZAHOZENÍ MLADŠÍCH µOP', 210, 70),
  ],
  wires: [w('rat.µOP', 'alloc.µOP'), w('alloc.ZÁZNAM', 'rs.ZÁZNAM'), w('alloc.ZÁZNAM', 'rob.ZÁZNAM')],
  drills: { rat: 'cell_sram', elim: 'cell_match', alloc: 'FULL_ADDER', rs: 'cell_arbiter', wake: 'cell_match', rob: 'cell_sram', ret: 'cell_arbiter', flush: 'cell_lt' },
});

def('x86_memsub', {
  level: 4.5,
  name: 'Paměťový subsystém jádra x86 — L1D, TLB, L2',
  subtitle: 'Optimization Manual 248966: L1D 32 KB, 8 cest, řádek 64 B, za takt 2 čtení + 1 zápis po 32 B. DTLB 64 záznamů (4 KB stránky), sdílená STLB (Haswell 1024, Skylake 1536) a průchod tabulkami stránek při minutí. Load buffer 72, store buffer (Haswell 42, Skylake 56) s přeposíláním zápisů do čtení. Výpadky L1 drží fill buffery, L2 256 KB na jádro, prefetchery L1 i L2.',
  components: [
    blk('agu', 'ADRESY (Z PORTŮ 2/3/7)', 50, 50, [], ['ADRESA'], '', 200, 70),
    blk('dtlb', 'DTLB + STLB', 50, 160, ['ADRESA'], ['FYZ. ADRESA'], 'PŘEKLAD VIRTUÁLNÍ → FYZICKÁ', 200, 80),
    blk('pmh', 'PRŮCHOD TABULEK STRÁNEK', 50, 280, [], [], 'PŘI MINUTÍ TLB', 200, 70),
    blk('lb', 'LOAD BUFFER 72', 310, 50, [], [], '', 200, 60),
    blk('sb', 'STORE BUFFER + PŘEPOSÍLÁNÍ', 310, 140, [], [], 'ZÁPIS → ČTENÍ BEZ CACHE', 200, 70),
    blk('l1d', 'L1D 32 KB · 8 CEST', 570, 50, ['FYZ. ADRESA'], ['VÝPADEK'], '2 ČTENÍ + 1 ZÁPIS ZA TAKT', 210, 80),
    blk('fb', 'FILL BUFFERY (VÝPADKY)', 570, 170, ['VÝPADEK'], ['L2'], '', 210, 60),
    blk('l2', 'L2 256 KB NA JÁDRO', 570, 260, ['L2'], [], 'DÁL KRUH → LLC', 210, 70),
    blk('pf', 'PREFETCHERY L1 + L2', 310, 240, [], [], 'PROUDY A SOUSEDNÍ ŘÁDKY', 200, 70),
  ],
  wires: [w('agu.ADRESA', 'dtlb.ADRESA'), w('dtlb.FYZ. ADRESA', 'l1d.FYZ. ADRESA'), w('l1d.VÝPADEK', 'fb.VÝPADEK'), w('fb.L2', 'l2.L2')],
  drills: { agu: 'FULL_ADDER', dtlb: 'cell_match', pmh: 'FULL_ADDER', lb: 'cell_sram', sb: 'cell_match', l1d: 'cell_sram', fb: 'cell_sram', l2: 'cell_sram', pf: 'cell_lt' },
});

// ================================================================ podjednotky výpočetních bloků GPU (SM Pascal / Ampere, EU Gen9), L4,5
// Zdroje: whitepapery Pascal GP100 a Ampere GA102, Intel Gen9 compute architecture; Oberman & Siu, „A high-performance
// area-efficient multifunction interpolator“ (ARITH 2005, stavba SFU NVIDIA); patenty NVIDIA k operand collectoru.
def('warp_scheduler', {
  level: 4.5,
  name: 'Plánovač warpů (SM NVIDIA) — výběr instrukce každý takt',
  subtitle: 'Whitepapery Pascal / Ampere: warp = 32 vláken se společnou instrukcí. Každý blok SM má buffer instrukcí, scoreboard hlídající nedokončené zápisy registrů a plánovač, který každý takt vybere warp připravený k běhu a pošle jeho instrukci dispečerovi (Pascal 2 dispečery na blok, Ampere 1 × 32 vláken). Rozbíhající se větve řeší maska aktivních vláken; od Volty má každé vlákno vlastní čítač instrukcí.',
  components: [
    blk('ibuf', 'BUFFER INSTRUKCÍ', 50, 50, [], ['INSTR'], 'Z L0 / L1 I-CACHE', 200, 70),
    blk('sb', 'SCOREBOARD', 50, 160, [], ['PŘIPRAVENO'], 'ČEKÁ NA VÝSLEDKY', 200, 70),
    blk('sel', 'VÝBĚR WARPU', 320, 50, ['INSTR', 'PŘIPRAVENO'], ['WARP'], 'NEJSTARŠÍ PŘIPRAVENÝ', 200, 90),
    blk('mask', 'MASKA AKTIVNÍCH VLÁKEN', 320, 180, [], [], 'DIVERGENCE VĚTVÍ', 200, 70),
    blk('disp', 'DISPEČER → JEDNOTKY', 580, 50, ['WARP'], [], 'FP32 / INT / LD/ST / SFU', 220, 80),
  ],
  wires: [w('ibuf.INSTR', 'sel.INSTR'), w('sb.PŘIPRAVENO', 'sel.PŘIPRAVENO'), w('sel.WARP', 'disp.WARP')],
  drills: { ibuf: 'cell_sram', sb: 'cell_match', sel: 'cell_arbiter', mask: 'AND', disp: 'cell_decoder' },
});

def('gpu_regfile', {
  level: 4.5,
  name: 'Registrový soubor SM — banky a sběrač operandů',
  subtitle: 'Whitepapery Pascal / Ampere: 64 Ki registrů × 32 bit = 256 KB na SM, rozdělených mezi bloky. Soubor je z několika bank SRAM s jedním portem; sběrač operandů (operand collector) načítá operandy instrukce postupně z různých bank a když dvě chtějí stejnou banku, čeká se takt (konflikt). Mezipaměť znovupoužití operandů ušetří čtení. Počet bank nezveřejněn.',
  components: [
    ...[0, 1, 2, 3].map((i) => blk(`bank${i}`, `BANKA ${i} (SRAM)`, 50 + i * 200, 50, ['ADRESA'], ['DATA'], '1 PORT', 180, 70)),
    blk('arb', 'ARBITRÁŽ BANK', 50, 170, [], ['ADRESA'], 'KONFLIKT = +1 TAKT', 210, 70),
    blk('oc', 'SBĚRAČ OPERANDŮ', 320, 170, ['DATA'], ['OPERANDY'], 'A, B, C INSTRUKCE', 210, 80),
    blk('reuse', 'CACHE ZNOVUPOUŽITÍ', 600, 170, [], [], 'ŠETŘÍ ČTENÍ BANK', 210, 70),
  ],
  wires: [...[0, 1, 2, 3].map((i) => w('arb.ADRESA', `bank${i}.ADRESA`)), ...[0, 1, 2, 3].map((i) => w(`bank${i}.DATA`, 'oc.DATA'))],
  drills: { bank0: 'cell_sram', bank1: 'cell_sram', bank2: 'cell_sram', bank3: 'cell_sram', arb: 'cell_arbiter', oc: 'D_FF', reuse: 'cell_sram' },
});

def('gpu_l1_smem', {
  level: 4.5,
  name: 'L1 cache + sdílená paměť SM — 32 bank',
  subtitle: 'Whitepapery: sdílená paměť má 32 bank po 4 B, takže 32 vláken warpu ji přečte za takt, pokud každé míří do jiné banky; více vláken do jedné banky (různé adresy) = konflikt, přístupy se serializují. Ampere slučuje L1 a sdílenou paměť do 128 KB na SM (poměr nastavitelný), GP100 má 64 KB sdílené paměti zvlášť. L1 drží data čtená z globální paměti (řádek 128 B).',
  components: [
    blk('agen', 'ADRESY 32 VLÁKEN', 50, 50, [], ['ADRESY'], 'Z JEDNOTKY LD/ST', 210, 70),
    blk('bank', 'ROZDĚLENÍ NA 32 BANK', 320, 50, ['ADRESY'], ['BANKY'], 'KONFLIKT → SERIALIZACE', 210, 80),
    blk('smem', 'SDÍLENÁ PAMĚŤ (32 × 4 B)', 600, 50, ['BANKY'], [], 'AMPERE ČÁST ZE 128 KB', 220, 80),
    blk('tags', 'TAGY L1', 320, 170, [], [], '', 210, 70),
    blk('l1', 'DATA L1 (ŘÁDEK 128 B)', 600, 170, [], [], 'GLOBÁLNÍ PAMĚŤ', 220, 70),
  ],
  wires: [w('agen.ADRESY', 'bank.ADRESY'), w('bank.BANKY', 'smem.BANKY')],
  drills: { agen: 'FULL_ADDER', bank: 'cell_decoder', smem: 'cell_sram', tags: 'cell_match', l1: 'cell_sram' },
});

def('gpu_sfu', {
  level: 4.5,
  name: 'SFU — speciální funkce (sin, cos, 1/x, √x, log₂, 2ˣ)',
  subtitle: 'Oberman & Siu (ARITH 2005, stavba SFU NVIDIA): vstup se rozdělí na horní bity, které vyberou koeficienty z tabulky (ROM), a dolní bity x; výsledek = C0 + C1·x + C2·x² (kvadratická interpolace) se spočítá násobičkami a sčítačkou. Přesnost ~22–23 bitů; argument sin/cos se předtím převede do základního intervalu.',
  components: [
    blk('red', 'REDUKCE ARGUMENTU', 50, 50, [], ['X'], 'SIN/COS DO ZÁKL. INTERVALU', 210, 70),
    blk('rom', 'TABULKA KOEFICIENTŮ C0, C1, C2', 320, 50, ['X'], ['C'], 'ADRESA = HORNÍ BITY', 230, 80),
    blk('sq', 'ČTVEREC x²', 320, 170, ['X'], [], 'DOLNÍ BITY', 230, 70),
    blk('mac', 'C0 + C1·x + C2·x²', 610, 50, ['C'], [], 'NÁSOBIČKY + SČÍTAČKA', 220, 80),
  ],
  wires: [w('red.X', 'rom.X'), w('red.X', 'sq.X'), w('rom.C', 'mac.C')],
  drills: { red: 'cell_mac', rom: 'cell_decoder', sq: 'cell_mac', mac: 'FULL_ADDER' },
});

def('gpu_tex', {
  level: 4.5,
  name: 'Texturovací jednotka — adresy, filtrace, cache',
  subtitle: 'Whitepapery: SM má 4 texturovací jednotky. Z souřadnic (u, v) a derivací spočítá úroveň mipmapy (LOD), adresy texelů, načte je přes cache textur a bilineárně je zprůměruje: 4 sousední texely × váhy podle zlomkové části souřadnic (trilineární = ještě mezi 2 mipmapami, anizotropní = víc vzorků). Formáty a dekomprese bloků (BCn) také tady.',
  components: [
    blk('lod', 'VÝPOČET LOD (MIPMAPA)', 50, 50, [], ['UV'], 'Z DERIVACÍ SOUŘADNIC', 210, 70),
    blk('addr', 'ADRESY 4 TEXELŮ', 320, 50, ['UV'], ['ADRESY'], 'WRAP / CLAMP', 210, 70),
    blk('cache', 'CACHE TEXTUR + DEKOMPRESE BCn', 590, 50, ['ADRESY'], ['TEXELY'], '', 230, 80),
    blk('filt', 'BILINEÁRNÍ FILTR (4 × VÁHA)', 590, 170, ['TEXELY'], [], 'TRI / ANIZO = VÍC VZORKŮ', 230, 80),
  ],
  wires: [w('lod.UV', 'addr.UV'), w('addr.ADRESY', 'cache.ADRESY'), w('cache.TEXELY', 'filt.TEXELY')],
  drills: { lod: 'cell_lt', addr: 'FULL_ADDER', cache: 'cell_sram', filt: 'cell_mac' },
});

def('gen9_eu', {
  level: 4.5,
  name: 'Execution Unit Intel Gen9 (UHD 630) — 7 vláken, 2× SIMD-4',
  subtitle: 'Intel Gen9 whitepaper: EU drží 7 vláken, každé má 128 registrů GRF po 32 B (4 KB) a vlastní architektonické registry. Arbitr vláken každý takt vybere až 4 instrukce z různých vláken a pošle je na 4 jednotky: 2× FPU SIMD-4 (FP32 i INT, FPU0 navíc sin/cos/log/odmocnina), jednotku větvení a jednotku send (zprávy do paměti, sampleru, atomické operace). 2 × 4 × FMA = 16 FP32 operací za takt.',
  components: [
    blk('thr', '7 VLÁKEN: IP + STAV', 50, 50, [], ['INSTR'], 'ARCHITEKTONICKÉ REGISTRY', 210, 80),
    blk('grf', 'GRF 7 × 4 KB', 50, 170, [], ['OPERANDY'], '128 REGISTRŮ × 32 B / VLÁKNO', 210, 80),
    blk('arb', 'ARBITR VLÁKEN (AŽ 4 INSTR / TAKT)', 320, 50, ['INSTR'], ['VYDÁNÍ'], '', 230, 80),
    blk('fpu0', 'FPU0 SIMD-4 + EM', 600, 50, ['VYDÁNÍ', 'OPERANDY'], [], 'FMA, SIN/COS/LOG', 210, 70),
    blk('fpu1', 'FPU1 SIMD-4', 600, 140, ['VYDÁNÍ', 'OPERANDY'], [], 'FMA FP32 / INT', 210, 70),
    blk('br', 'JEDNOTKA VĚTVENÍ', 600, 230, ['VYDÁNÍ'], [], '', 210, 60),
    blk('send', 'JEDNOTKA SEND (PAMĚŤ, SAMPLER)', 320, 180, ['VYDÁNÍ'], [], 'ZPRÁVY MIMO EU', 230, 70),
  ],
  wires: [w('thr.INSTR', 'arb.INSTR'), w('arb.VYDÁNÍ', 'fpu0.VYDÁNÍ'), w('arb.VYDÁNÍ', 'fpu1.VYDÁNÍ'), w('arb.VYDÁNÍ', 'br.VYDÁNÍ'), w('arb.VYDÁNÍ', 'send.VYDÁNÍ'), w('grf.OPERANDY', 'fpu0.OPERANDY'), w('grf.OPERANDY', 'fpu1.OPERANDY')],
  drills: { thr: 'cell_sram', grf: 'cell_sram', arb: 'cell_arbiter', fpu0: 'cell_mac', fpu1: 'FULL_ADDER', br: 'cell_lt', send: 'cell_decoder' },
});

// ================================================================ GPC grafických čipů (L3,5 – mezi die a SM) a ROP
def('ampere_gpc', {
  level: 3.5,
  name: 'GPC Ampere (GA104) — rasterizér, 4 TPC, 16 ROP',
  subtitle: 'GA102 whitepaper (platí i pro GA104): každý GPC má vlastní rasterizér, TPC po 2 SM s jednotkou PolyMorph (načtení vrcholů, teselace, transformace) a 2 oddíly ROP po 8 jednotkách. GA104 má 6 GPC po 4 TPC = 48 SM; RTX 3060 Ti 38 SM a 80 ROP → nejspíš 5 aktivních GPC (odvozeno).',
  components: [
    blk('raster', 'RASTERIZÉR', 50, 50, [], ['FRAGMENTY'], 'TROJÚHELNÍK → PIXELY', 200, 70),
    ...[0, 1, 2, 3].map((i) => blk(`tpc${i}`, `TPC ${i}: 2 SM`, 320 + (i % 2) * 230, 50 + Math.floor(i / 2) * 110, ['FRAGMENTY'], ['BARVY'], 'DVOJKLIK → SM', 210, 90)),
    blk('pme', 'POLYMORPH ENGINE (V KAŽDÉM TPC)', 50, 170, [], [], 'VRCHOLY, TESELACE', 200, 80),
    blk('rop0', 'ROP ODDÍL 0 · 8 ROP', 50, 300, ['BARVY'], [], 'Z-TEST, BLENDING', 200, 70),
    blk('rop1', 'ROP ODDÍL 1 · 8 ROP', 320, 300, ['BARVY'], [], 'Z-TEST, BLENDING', 210, 70),
  ],
  wires: [...[0, 1, 2, 3].map((i) => w('raster.FRAGMENTY', `tpc${i}.FRAGMENTY`)), w('tpc0.BARVY', 'rop0.BARVY'), w('tpc1.BARVY', 'rop1.BARVY')],
  drills: { raster: 'cell_lt', tpc0: 'ampere_sm', tpc1: 'ampere_sm', tpc2: 'ampere_sm', tpc3: 'ampere_sm', pme: 'cell_mac', rop0: 'gpu_rop', rop1: 'gpu_rop' },
});

def('pascal_gpc', {
  level: 3.5,
  name: 'GPC Pascal (GP100) — 5 TPC po 2 SM',
  subtitle: 'Pascal GP100 whitepaper: 6 GPC, každý 5 TPC po 2 SM = 10 SM (P100 PCIe má aktivních 56 SM z 60; které jsou vypnuté, neověřeno). TPC sdílí jednotku PolyMorph; grafické jednotky (rasterizér) Tesla pro výpočty nepoužívá.',
  components: [
    ...[0, 1, 2, 3, 4].map((i) => blk(`tpc${i}`, `TPC ${i}: 2 SM`, 50 + (i % 3) * 240, 50 + Math.floor(i / 3) * 120, ['PRÁCE'], [], 'DVOJKLIK → SM', 220, 90)),
    blk('gd', 'ROZDĚLENÍ PRÁCE V GPC', 530, 170, [], ['PRÁCE'], 'BLOKY VLÁKEN NA SM', 220, 90),
    blk('raster', 'RASTERIZÉR', 50, 300, [], [], 'NA TESLE NEVYUŽITÝ', 220, 70),
  ],
  wires: [0, 1, 2, 3, 4].map((i) => w('gd.PRÁCE', `tpc${i}.PRÁCE`)),
  drills: { tpc0: 'gp100_sm', tpc1: 'gp100_sm', tpc2: 'gp100_sm', tpc3: 'gp100_sm', tpc4: 'gp100_sm', gd: 'cell_arbiter', raster: 'cell_lt' },
});

def('gpu_rop', {
  level: 4.5,
  name: 'ROP — zápis pixelů: Z-test, blending, MSAA',
  subtitle: 'Obecná stavba ROP (Raster Operations) podle whitepaperů NVIDIA: pro každý fragment porovná hloubku se Z-bufferem (zahodí zakryté), smíchá barvu s tou v paměti (alfa blending), u MSAA zpracuje vzorky a výsledek komprimovaně zapíše přes L2 do paměti. Atomické operace nad framebufferem.',
  components: [
    blk('z', 'Z / STENCIL TEST', 50, 50, [], ['PROŠLO'], 'POROVNÁNÍ HLOUBKY', 200, 70),
    blk('blend', 'BLENDING BAREV', 320, 50, ['PROŠLO'], ['BARVA'], 'ALFA, ADITIVNÍ…', 200, 70),
    blk('msaa', 'MSAA VZORKY', 320, 160, [], [], 'VÍC VZORKŮ NA PIXEL', 200, 70),
    blk('comp', 'KOMPRESE + ZÁPIS DO L2', 580, 50, ['BARVA'], [], 'BEZZTRÁTOVÁ', 220, 70),
  ],
  wires: [w('z.PROŠLO', 'blend.PROŠLO'), w('blend.BARVA', 'comp.BARVA')],
  drills: { z: 'cell_lt', blend: 'cell_mac', msaa: 'cell_sram', comp: 'cell_decoder' },
});

// dvojkliky bloků jednotek → buňky L5
for (const sub of Object.values(UNIT_SUBCIRCUITS)) {
  for (const comp of sub.components) if (sub.drills?.[comp.id]) comp.drill = sub.drills[comp.id];
  delete sub.drills;
}

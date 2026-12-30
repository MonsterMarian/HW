# Můj PC – co je zjištěné a co je odhad

Projekt **MŮJ PC** (3. karta v titulní liště Silicon Logic Studio, pohledy ECONOMIC a ANATOMY).
Kusovník: `silicon-logic-studio/src/engine/economic/catalog.js` (`MY_PC_ITEMS`), nabídky: `offers.js` (klíče `my_*`).
Diagnostika proběhla 10. 11. 2026 přes Windows (WMI/CIM, PnP ID, EDID, nvidia-smi, šířka PCIe linek).

**Až něco opravíš:** změň položku v `MY_PC_ITEMS` (`name`, `part`, `dims`, `dimsSrc`, `model`) a nabídky v `offers.js`.
U zdroje/chladiče pak odstraň „(ODHAD)“ z názvu a `dimsSrc` přepiš z `odhad:` na `ověřeno:`.

## Zjištěno softwarem (jisté)

| Díl | Zjištěno | Jak |
| --- | --- | --- |
| CPU | Intel Core i7-9700, 8C/8T, sSpec SRG13 (CPUID 906ED) | WMI Win32_Processor |
| Základní deska | ASUS PRIME B360-PLUS, Rev 1.xx, BIOS 3101 | WMI Win32_BaseBoard |
| RAM | 4× Kingston KHX2666C16/8G (HyperX Fury 8 GB DDR4-2666 CL16) = 32 GB | SPD přes WMI |
| Grafika | ASUS Dual RTX 3060 Ti OC 8 GB GDDR6X (DUAL-RTX3060TI-O8GD6X), v PCIEX16_1, linka x16 | PCI 10DE:24C9, subsystém 1043:88AE + VBIOS 94.04.94.00.85 (TechPowerUp) |
| SSD | Samsung 970 EVO Plus 500 GB, ve slotu **M.2_2** (běží x4, M.2_1 umí jen x2) | Get-PhysicalDisk, šířka PCIe linky |
| Síť / zvuk | Realtek RTL8111H, Realtek ALC887 (na desce) | PnP ID |
| Monitor | ASUS **VA249HE** (EDID AUS24C1, vyroben 2020) – připojený přes HDMI, takže ne VA249NA (ten má DVI + VGA) | EDID + WmiMonitorConnectionParams (11. 11. 2026) |
| Klávesnice | ASUS ROG Strix Flare (původní, Cherry MX) | USB 0B05:1875 |
| USB audio | **mikrofon** (Windows ho vidí jen jako záznamové zařízení), čip C-Media 0D8C:0134 | USB ID, audio endpointy |

## Zjištěno pohledem a metrem (30. 12. 2026)

| Díl | Zjištěno | Jak |
| --- | --- | --- |
| Skříň | **SilentiumPC Armis AR1** (SPC173): 415 × 191 × 368 mm, zdroj nahoře, karta max. 320 mm, chladič 159 mm, zdroj 180 mm | štítek začíná kódem SPC173, porty na čele sedí s fotkou výrobce; změřeno ~400 × 175 × 355 mm bez nožiček a prolisů bočnic (tělo má podle fotek 179 mm) |

| Zdroj | **Seasonic S12II Bronze**, nahoře, ventilátorem dolů, 2× PCIe 8 pin do grafiky | nápis na boku (fotka otevřené skříně) |
| Chladič CPU | **věž SilentiumPC**, 4 heatpipe, 120mm ventilátor k pamětem | znak na horní desce |
| Přední ventilátor | **dokoupený 120mm RGB** zevnitř na čele, značka neznámá | fotka |
| RAM: barva | černé HyperX | fotka |
| Koš na 3,5" | jeden nízký koš (~38 mm) dole vpředu, prázdný | fotka |

Polohy uvnitř skříně jsou odměřené z fotek (`AR1_LAYOUT` v catalog.js, ±5 mm, přední ventilátor ±15 mm).

## Odhady – k opravě

| Díl | Co je v projektu | Proč odhad | Jak zjistit |
| --- | --- | --- | --- |
| **Výkon zdroje** | neuvedený (S12II Bronze má verze 430, 520 a 620 W) | štítek je na fotce rozmazaný | přečíst štítek na boku zdroje |
| Typ chladiče CPU | SilentiumPC Fera 3 HE1224 v2, 125 × 78 × 155 mm | na chladiči je jen znak značky | krabice, účtenka, nebo změřit výšku |
| Skříňové ventilátory | 80 mm vzadu, 1600 ot/min, v CHA_FAN1; přední RGB není ve schématu | zapojení konektorů není na fotkách vidět | podívat se na konektory |
| Grafika: OC / ne-OC | OC (DUAL-RTX3060TI-**O**8GD6X) | ne-OC verze vypadá stejně, VBIOS ukazuje na OC | štítek na kartě |
| Grafika: pořadí výstupů a poloha 2× 8 pin | HDMI + 3× DP, napájení na horní hraně u konce | nenašel jsem foto/výkres | podívat se na kartu |
| Monitor: rámeček a podstavec | podstavec Ø ~205 mm, kulatý | výrobce neuvádí | změřit |
| Klávesnice: spínače, opěrka | Cherry MX (barva neznámá), opěrka ~75 mm | USB ID je stejné pro všechny varianty | sundat klávesu / změřit opěrku |
| **Myš** | obecná drátová RGB herní myš 122 × 68 × 36 mm | USB 30FA:1440 je čínský OEM „INSTANT“ prodávaný pod mnoha značkami | štítek na spodku myši |
| **Mikrofon** | USB mikrofon na trojnožce typu TONOR TC-777 | 0D8C:0134 mají TONOR TC-777/TC310, Auna CM900 aj. | nápis na mikrofonu |
| Reproduktory/sluchátka | nejsou v kusovníku | Windows vidí jen analogový výstup Realtek – co je do něj zapojené, nezjistím | doplnit ručně |
| Výška CPU a plocha IHS | 4,4 mm, IHS 33,5 × 33,5 mm | Intel výkres pouzdra nepublikuje | – |

## Schémata (2. fáze) – neověřené vnitřní detaily

Schéma celého PC je v pohledu SCHEMATIC projektu MŮJ PC (`presets/myPcSystem.js`, modely `devices/myPc.js`),
vnitřky dílů v `engine/myPcSubcircuits.js`. V popiscích bloků je u nejistých údajů „neověřeno“ / „odhad“:

| Kde | Neověřeno | Jak ověřit |
| --- | --- | --- |
| Deska | rozdělení 6 fází VRM, řadič a MOSFETy; na které HSIO linky jsou M.2/sloty/LAN (Super I/O **ověřeno**: Nuvoton NCT6796D, chip ID 0xD423 – LibreHardwareMonitor 11. 11. 2026) | foto desky bez chladičů |
| Grafika | VRM (~8–10 fází, uP9512R?), paměti 8× Micron MT61K256M32JE-19?, pořadí výstupů | GPU-Z (výrobce pamětí), foto PCB |
| i7-9700 | 1,5 MB L3 na jádro (12 MB / 8). Napětí jader **změřeno** 1,19–1,21 V (LibreHardwareMonitor 11. 11. 2026) | – |
| Zdroj | výkon, topologie měniče, IC (řada S12II má podle TechPowerUp skupinovou regulaci) | štítek zdroje |
| SSD | počet pouzder NAND, typ DRAM, PMIC | – |
| RAM | výrobce čipů (SK hynix / Micron) | Thaiphoon Burner nebo HWiNFO (SPD) |
| Monitor | scaler, LED driver, deska zdroje, panel (AUO M238HVN01.0 je odhad) | – |
| Klávesnice | MCU NXP LPC11U37F je jen z výpisu vyhledávače (TechPowerUp), LED drivery | – |
| Myš, mikrofon | MCU, senzor, čip C-Media | rozebrat |

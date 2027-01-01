// What a survivor can wear: real kit from the Soviet Army, modern Russia, the US and the UK, plus whatever turned up after the end.
// Pure data, shared by the server (which only checks ids) and the renderer (src/view/gear.ts draws each `shape`).

/** USSR = Soviet Army / VDV / spetsnaz, RU = Russian Federation, US = United States, UK = United Kingdom, then the rest of the world by region (the item's `era` line names the country), CIV = surplus and scavenged. */
export type Tag = 'USSR' | 'RU' | 'US' | 'UK' | 'NORD' | 'EUR' | 'ASIA' | 'MENA' | 'AFR' | 'AMER' | 'OCE' | 'CIV';
export const TAGS: Tag[] = ['USSR', 'RU', 'US', 'UK', 'NORD', 'EUR', 'ASIA', 'MENA', 'AFR', 'AMER', 'OCE', 'CIV'];
export const TAG_NAME: Record<Tag, string> = { USSR: 'Soviet', RU: 'Russia', US: 'USA', UK: 'Britain', NORD: 'Nordic', EUR: 'Europe', ASIA: 'Asia', MENA: 'Middle East', AFR: 'Africa', AMER: 'Americas', OCE: 'Oceania', CIV: 'Scavenged' };

export type CamoStyle = 'solid' | 'blot' | 'digital' | 'stripe' | 'tiger' | 'chip' | 'leaf' | 'brush' | 'telnyashka' | 'check';
export interface Camo { id: string; name: string; tag: Tag; era: string; base: number; spots: number[]; style: CamoStyle; only?: 'top' | 'pants' }
export const CAMO: Camo[] = [
  { id: 'afghanka', name: 'Afghanka khaki', tag: 'USSR', era: 'Soviet field uniform, Afghanistan 1980s', base: 0xa89a6a, spots: [], style: 'solid' },
  { id: 'm69', name: 'M69 field olive', tag: 'USSR', era: 'Soviet Army 1970s', base: 0x59603b, spots: [], style: 'solid' },
  { id: 'klmk', name: 'KLMK Berezka', tag: 'USSR', era: 'Scout and spetsnaz oversuit, 1960s-80s', base: 0x9aa36a, spots: [0x55602f, 0xc9c48c], style: 'leaf' },
  { id: 'ttsko', name: 'TTsKO "Butan"', tag: 'USSR', era: 'Soviet Army camouflage, 1984-90s', base: 0x8c8a55, spots: [0x4a3b25, 0x5f6b36], style: 'blot' },
  { id: 'amoeba', name: 'Amoeba scout suit', tag: 'USSR', era: 'Red Army razvedchiki, 1940s', base: 0x77804a, spots: [0x3c3a26, 0x55402a], style: 'blot' },
  { id: 'telnyashka', name: 'Telnyashka', tag: 'USSR', era: 'VDV and naval infantry striped shirt', base: 0xe8e8e8, spots: [0x2f4f9a], style: 'telnyashka', only: 'top' },
  { id: 'flora', name: 'VSR-98 Flora', tag: 'RU', era: 'Russian Armed Forces 1998-2011', base: 0x8b8c5a, spots: [0x5c6b3a, 0xa65a4a], style: 'stripe' },
  { id: 'emr', name: 'EMR "Tsifra"', tag: 'RU', era: 'Ratnik-era digital, 2008-', base: 0x7d8455, spots: [0x3d4a2a, 0x4d3a2a, 0xa9a879], style: 'digital' },
  { id: 'gorka', name: 'Gorka-3 canvas', tag: 'RU', era: 'Mountain troops and SOF', base: 0x5d5c3c, spots: [0x47462c], style: 'brush' },
  { id: 'partizan', name: 'SS-Leaf Partizan', tag: 'RU', era: 'Private purchase, spetsnaz and volunteers', base: 0x6b6a45, spots: [0x3b3a24, 0x8a7a52], style: 'leaf' },
  { id: 'surpat', name: 'SURPAT', tag: 'RU', era: 'Russian SOF private purchase, 2010s', base: 0x8a8060, spots: [0x5a5038, 0x3a3a2a, 0x6a7a48], style: 'blot' },
  { id: 'og107', name: 'OG-107 jungle fatigues', tag: 'US', era: 'Vietnam 1960s', base: 0x4e5634, spots: [], style: 'solid' },
  { id: 'tiger', name: 'Tigerstripe', tag: 'US', era: 'MACV-SOG and LRRP, Vietnam', base: 0x6f7a4a, spots: [0x22241a, 0x8f8456], style: 'tiger' },
  { id: 'erdl', name: 'ERDL leaf', tag: 'US', era: 'US forces 1968-81', base: 0x7a8a52, spots: [0x3a2a1e, 0x2a3420, 0x8a7a50], style: 'blot' },
  { id: 'm81', name: 'M81 Woodland', tag: 'US', era: 'BDU 1981-2006', base: 0x6b7b4a, spots: [0x3b2f22, 0x20201a, 0x8a7552], style: 'blot' },
  { id: 'dbdu', name: 'Six-colour desert', tag: 'US', era: '"Chocolate chip", Desert Storm 1991', base: 0xd2c19c, spots: [0x8a6a48, 0xa69a74, 0x1e1e1a, 0xece4d4], style: 'chip' },
  { id: 'dcu', name: 'DCU three-colour desert', tag: 'US', era: 'Somalia to Iraq, 1990s-2000s', base: 0xcdb98d, spots: [0x9a8562, 0x7d6a4c], style: 'blot' },
  { id: 'ucp', name: 'UCP', tag: 'US', era: 'US Army 2005-2019', base: 0x9a9a8a, spots: [0x6e7060, 0xc2c0b0], style: 'digital' },
  { id: 'marpat', name: 'MARPAT woodland', tag: 'US', era: 'USMC 2002-', base: 0x6a7048, spots: [0x3a3a26, 0x2a2a1e, 0x8a7a52], style: 'digital' },
  { id: 'multicam', name: 'MultiCam', tag: 'US', era: 'Afghanistan 2010 onward', base: 0xa08f68, spots: [0x6a6040, 0x4b3c2a, 0xc8b88e], style: 'blot' },
  { id: 'mcblack', name: 'MultiCam Black', tag: 'US', era: 'SOF and tactical police', base: 0x2c2c2a, spots: [0x41413d, 0x1a1a1a], style: 'blot' },
  { id: 'aor1', name: 'AOR1', tag: 'US', era: 'Naval Special Warfare, desert', base: 0xb8a27a, spots: [0x8a7350, 0x5c4a33], style: 'digital' },
  { id: 'aor2', name: 'AOR2', tag: 'US', era: 'Naval Special Warfare, woodland', base: 0x6f7552, spots: [0x3e4430, 0x4f4030, 0x8f8a62], style: 'digital' },
  { id: 'ocp', name: 'OCP Scorpion W2', tag: 'US', era: 'US Army 2019-', base: 0x9a8c66, spots: [0x5e5a3c, 0x6e5640, 0xbcad84], style: 'blot' },
  { id: 'rangergreen', name: 'Ranger Green', tag: 'US', era: 'SOF solid colour', base: 0x4b5236, spots: [], style: 'solid' },
  { id: 'dpm', name: 'DPM temperate', tag: 'UK', era: 'British Army 1968-2010', base: 0x8a8858, spots: [0x4a5a2e, 0x3a2a1e, 0x20201a], style: 'blot' },
  { id: 'ddpm', name: 'Desert DPM', tag: 'UK', era: 'Gulf War to Afghanistan', base: 0xcdb68a, spots: [0x9a6e44, 0xa99a6a], style: 'blot' },
  { id: 'mtp', name: 'MTP', tag: 'UK', era: 'British Army 2010-', base: 0x968a62, spots: [0x5d5a3a, 0x6e5236, 0xb8ab82], style: 'blot' },
  { id: 'denison', name: 'Denison smock', tag: 'UK', era: 'WWII paras and early SAS', base: 0x9e8e5e, spots: [0x5a4a30, 0x6a7040], style: 'brush' },
  { id: 'crw', name: 'SAS black', tag: 'UK', era: 'Counter-terror team, Op Nimrod 1980', base: 0x1e1e22, spots: [], style: 'solid' },
  { id: 'flecktarn', name: 'Flecktarn (surplus)', tag: 'CIV', era: 'Bundeswehr surplus, everywhere now', base: 0x7a7a52, spots: [0x3a4a28, 0x55402c, 0x1e1e18, 0x8a9a5a], style: 'chip' },
  { id: 'flannel', name: 'Red flannel', tag: 'CIV', era: 'What you had on when it started', base: 0x8a2a24, spots: [0x2a1a18], style: 'check', only: 'top' },
  { id: 'hoodie', name: 'Black hoodie', tag: 'CIV', era: 'Scavenged', base: 0x26272a, spots: [], style: 'solid', only: 'top' },
  { id: 'denim', name: 'Jeans', tag: 'CIV', era: 'Scavenged', base: 0x3a4f78, spots: [0x33456a, 0x4a5f88], style: 'leaf', only: 'pants' },
];

export interface Item { id: string; name: string; tag: Tag; era: string; shape: string; color?: number; color2?: number; camo?: string }
const I = (id: string, name: string, tag: Tag, era: string, shape: string, o: Partial<Item> = {}): Item => ({ id, name, tag, era, shape, ...o });
const NONE = (name: string): Item => I('none', name, 'CIV', '', 'none');

export const SLOTS: { id: string; name: string; items: Item[] }[] = [
  { id: 'head', name: 'Headgear', items: [
    NONE('Bare head'),
    I('ssh40', 'SSh-40 steel helmet', 'USSR', 'Red Army, WWII to the 1980s', 'ssh40', { color: 0x55603c }),
    I('ssh68', 'SSh-68 steel helmet', 'USSR', 'Soviet Army 1968-', 'ssh68', { color: 0x4c5a38 }),
    I('ssh68c', 'SSh-68 with TTsKO cover', 'USSR', 'Late Soviet, 1980s', 'ssh68', { camo: 'ttsko' }),
    I('panamka', 'Panamka', 'USSR', 'Soviet bush hat, Afghanistan', 'boonie', { color: 0xa89a6a }),
    I('afgcap', 'Afghanka field cap', 'USSR', 'Soviet M88 cap', 'cap', { color: 0xa89a6a, color2: 0xa89a6a }),
    I('pilotka', 'Pilotka side cap', 'USSR', 'Soviet garrison cap', 'pilotka', { color: 0x6a6a3a, color2: 0xc8102e }),
    I('ushanka', 'Ushanka', 'USSR', 'Winter fur cap with star', 'ushanka', { color: 0x5a4630, color2: 0xc8102e }),
    I('vdvberet', 'VDV blue beret', 'USSR', 'Soviet airborne', 'beret', { color: 0x2f6db5, color2: 0xe8c34a }),
    I('tankhat', 'Tanker helmet (shlemofon)', 'USSR', 'Padded tank crew headset', 'tanker', { color: 0x2a2620 }),
    I('altyn', 'Altyn with visor', 'RU', 'Titanium assault helmet, Alpha and SOF', 'altyn', { color: 0x56603a }),
    I('zsh1', 'ZSh-1-2 with visor', 'RU', 'MVD and spetsnaz assault helmet', 'altyn', { color: 0x2c2e2a }),
    I('6b7', '6B7 in EMR cover', 'RU', 'Russian Army 2000s', 'dome', { camo: 'emr' }),
    I('6b47', '6B47 Ratnik', 'RU', 'Russian Army 2014-', 'dome', { camo: 'emr' }),
    I('6b47flora', '6B47 in Flora cover', 'RU', 'Mixed-issue units', 'dome', { camo: 'flora' }),
    I('spnberet', 'Maroon beret', 'RU', 'Russian spetsnaz, earned in the trials', 'beret', { color: 0x7a1f2b, color2: 0xe8c34a }),
    I('vdvberet2', 'VDV beret, modern', 'RU', 'Russian airborne', 'beret', { color: 0x3a78c0, color2: 0xd8b84a }),
    I('m1', 'M1 steel pot', 'US', 'WWII to Vietnam', 'm1', { color: 0x4e5634 }),
    I('m1net', 'M1 with mitchell cover', 'US', 'Vietnam 1960s', 'm1', { camo: 'erdl' }),
    I('pasgt', 'PASGT "Fritz"', 'US', 'Kevlar helmet, M81 cover, 1980s-2000s', 'pasgt', { camo: 'm81' }),
    I('pasgtd', 'PASGT, desert cover', 'US', 'Desert Storm and Somalia', 'pasgt', { camo: 'dcu' }),
    I('protec', 'ProTec helmet', 'US', 'Delta Force, Mogadishu 1993', 'protec', { color: 0x1f2022 }),
    I('mich', 'MICH 2000', 'US', 'SOF helmet, 2000s', 'mich', { camo: 'multicam' }),
    I('ach', 'ACH in UCP cover', 'US', 'US Army, Iraq', 'mich', { camo: 'ucp' }),
    I('ech', 'ECH in OCP cover', 'US', 'US Army 2019-', 'mich', { camo: 'ocp' }),
    I('fasttan', 'Ops-Core FAST, tan', 'US', 'SOF high-cut helmet', 'fast', { color: 0xa68b5b }),
    I('fastblk', 'Ops-Core FAST, black', 'US', 'SOF high-cut helmet', 'fast', { color: 0x25262a }),
    I('fastrg', 'Ops-Core FAST, ranger green', 'US', 'SOF high-cut helmet', 'fast', { color: 0x4b5236 }),
    I('booniet', 'Boonie, tigerstripe', 'US', 'Vietnam recon', 'boonie', { camo: 'tiger' }),
    I('booniemc', 'Boonie, MultiCam', 'US', 'Afghanistan', 'boonie', { camo: 'multicam' }),
    I('patrolcap', 'Patrol cap, UCP', 'US', 'US Army', 'cap', { camo: 'ucp' }),
    I('8point', '8-point cover, MARPAT', 'US', 'USMC utility cover', 'cap', { camo: 'marpat' }),
    I('ballcap', 'Ball cap with velcro', 'US', 'SOF downtime and long patrols', 'cap', { color: 0x6a6448, color2: 0x6a6448 }),
    I('greenberet', 'Green beret', 'US', 'US Army Special Forces', 'beret', { color: 0x2f4a2c, color2: 0xc8a84a }),
    I('tanberet', 'Tan beret', 'US', '75th Ranger Regiment', 'beret', { color: 0xb8a07a, color2: 0x1e1e1e }),
    I('brodie', 'Brodie Mk II', 'UK', 'British Army, WWII', 'brodie', { color: 0x5a5c3a }),
    I('mk6', 'Mk6 in DPM cover', 'UK', 'British Army 1985-2009', 'mk6', { camo: 'dpm' }),
    I('mk6d', 'Mk6 in desert DPM', 'UK', 'Iraq', 'mk6', { camo: 'ddpm' }),
    I('mk7', 'Mk7 in MTP cover', 'UK', 'British Army 2009-', 'mk6', { camo: 'mtp' }),
    I('sasberet', 'Sand beret', 'UK', 'Special Air Service, winged dagger', 'beret', { color: 0xc9b48a, color2: 0x2a5aa8 }),
    I('paraberet', 'Maroon beret', 'UK', 'Parachute Regiment', 'beret', { color: 0x8a1f3a, color2: 0xc8c8c8 }),
    I('rmberet', 'Green beret', 'UK', 'Royal Marines Commando', 'beret', { color: 0x2a5a32, color2: 0xc8c8c8 }),
    I('bushhat', 'Bush hat, MTP', 'UK', 'British Army, Helmand', 'boonie', { camo: 'mtp' }),
    I('beanie', 'Watch cap', 'CIV', 'Black wool, the universal hat', 'beanie', { color: 0x262628 }),
    I('beanieod', 'OD watch cap', 'CIV', 'Surplus wool', 'beanie', { color: 0x4b5236 }),
    I('headwrap', 'Head wrap, red', 'CIV', 'Tied off a torn shirt', 'headwrap', { color: 0xa82632 }),
    I('headwrapod', 'Head wrap, olive', 'CIV', 'Cravat from a surplus bin', 'headwrap', { color: 0x59603b }),
  ] },
  { id: 'face', name: 'Face', items: [
    NONE('Bare face'),
    I('stubble', 'Stubble', 'CIV', 'Three days without a razor', 'stubble', { color: 0x3b2a1c }),
    I('beard', 'Full beard', 'CIV', 'Operator issue', 'beard', { color: 0x3b2a1c }),
    I('beardg', 'Grey beard', 'CIV', 'Seen it all before', 'beard', { color: 0x8a8580 }),
    I('paint', 'Face paint', 'US', 'Loam and light green, Vietnam to now', 'paint', { color: 0x3b4a28, color2: 0x1e1e16 }),
    I('balablk', 'Balaclava, black', 'UK', 'Counter-terror teams', 'balaclava', { color: 0x1e1e20 }),
    I('balaod', 'Balaclava, olive', 'RU', 'Russian SOF', 'balaclava', { color: 0x4b5236 }),
    I('balaemr', 'Balaclava, EMR', 'RU', 'Ratnik issue', 'balaclava', { camo: 'emr' }),
    I('shemagh', 'Shemagh, sand', 'UK', 'Desert issue since the 1940s', 'shemagh', { color: 0xc9b48a, color2: 0x5a4a3a }),
    I('shemaghg', 'Shemagh, green', 'US', 'Iraq and Afghanistan', 'shemagh', { color: 0x7a8460, color2: 0x2e3324 }),
    I('shemaghbw', 'Shemagh, black and white', 'CIV', 'Picked up in a market', 'shemagh', { color: 0xe2ddd0, color2: 0x1e1e1e }),
    I('bandana', 'Bandana, red', 'CIV', 'Dust and smoke', 'bandana', { color: 0xa82632 }),
    I('bandanaod', 'Bandana, olive', 'US', 'Dust and smoke', 'bandana', { color: 0x59603b }),
    I('skullband', 'Skull neck gaiter', 'US', 'Popular with contractors', 'skull', { color: 0x1e1e20, color2: 0xe8e2cc }),
    I('gp5', 'GP-5 gas mask', 'USSR', 'Civil defence, millions stockpiled', 'gp5', { color: 0x7c8273 }),
    I('pmk', 'PMK gas mask', 'RU', 'Russian Army', 'pmk', { color: 0x2a2c2a }),
    I('m17', 'M17 gas mask', 'US', 'US forces 1960s-90s', 'm17', { color: 0x2a2b2a }),
    I('m50', 'M50 JSGPM', 'US', 'US forces 2009-', 'm50', { color: 0x26272a }),
    I('s10', 'S10 respirator', 'UK', 'British forces 1986-2011', 's10', { color: 0x262626 }),
    I('s6', 'S6 respirator', 'UK', 'SAS, Princes Gate 1980', 's6', { color: 0x1c1c1c }),
  ] },
  { id: 'eyes', name: 'Eyewear', items: [
    NONE('None'),
    I('aviators', 'Aviators', 'US', 'Gold frames, green lenses', 'shades', { color: 0x1e2a1e, color2: 0xb8963a }),
    I('ballistic', 'Ballistic glasses', 'US', 'Wraparound, smoke lenses', 'wrap', { color: 0x151515 }),
    I('ballisticy', 'Ballistic glasses, amber', 'US', 'Low-light lenses', 'wrap', { color: 0xc77d2a }),
    I('goggles', 'ESS goggles', 'UK', 'Dust goggles', 'goggles', { color: 0x2c2c2c }),
    I('tankgog', 'Soviet tanker goggles', 'USSR', 'Rubber frame, round lenses', 'roundgog', { color: 0x2a2a26 }),
    I('pvs7', 'AN/PVS-7', 'US', 'Night vision, 1990s', 'pvs7', { color: 0x2a2d2a }),
    I('pvs14', 'AN/PVS-14', 'US', 'Night vision monocular', 'mono', { color: 0x2a2d2a }),
    I('pvs31', 'AN/PVS-31', 'US', 'Binocular night vision', 'bino', { color: 0x1c1d1f }),
    I('gpnvg', 'GPNVG-18', 'US', 'Four-tube panoramic, SOF', 'quad', { color: 0x1c1d1f }),
    I('1pn138', '1PN138', 'RU', 'Russian night vision binocular', 'bino', { color: 0x2f3527 }),
  ] },
  { id: 'ears', name: 'Headset', items: [
    NONE('None'),
    I('comtac', 'Peltor ComTac, tan', 'US', 'Hearing protection and radio', 'cups', { color: 0x9a845a }),
    I('comtacod', 'Peltor ComTac, olive', 'US', 'Hearing protection and radio', 'cups', { color: 0x4b5236 }),
    I('comtacblk', 'Peltor ComTac, black', 'UK', 'Hearing protection and radio', 'cups', { color: 0x1e1e20 }),
    I('6m2', '6M2 headset', 'RU', 'Ratnik comms set', 'cups', { color: 0x3a3e32 }),
  ] },
  { id: 'top', name: 'Jacket', items: CAMO.filter(c => c.only !== 'pants').map(c => I(c.id, c.name, c.tag, c.era, 'cloth', { camo: c.id })) },
  { id: 'vest', name: 'Vest and rig', items: [
    NONE('No rig'),
    I('lifchik', '"Lifchik" chest rig', 'USSR', 'Home-made then issued, Afghanistan', 'chestrig', { color: 0x8a7e52 }),
    I('beltkit', 'AK pouch and belt', 'USSR', 'Standard Soviet infantry', 'belt', { color: 0x6a6a3a }),
    I('6b3', '6B3 armour', 'USSR', 'Titanium plates, Afghanistan', 'slab', { color: 0x57603c }),
    I('6b5', '6B5 armour', 'USSR', 'Late Soviet, TTsKO cover', 'slab', { camo: 'ttsko' }),
    I('6b43', '6B43 armour', 'RU', 'Ratnik heavy vest', 'bulky', { camo: 'emr' }),
    I('6b45', '6B45 armour', 'RU', 'Ratnik, modular', 'bulky', { camo: 'emr' }),
    I('6sh117', '6Sh117 rig', 'RU', 'Ratnik load carrier', 'carrier', { camo: 'emr' }),
    I('smersh', 'Smersh harness', 'RU', 'Y-harness with AK pouches', 'webbing', { color: 0x4b5236 }),
    I('m1956', 'M1956 LCE', 'US', 'Vietnam web gear', 'webbing', { color: 0x5a5e3a }),
    I('alice', 'ALICE LCE', 'US', 'US forces 1973-2000s', 'webbing', { color: 0x4c5236 }),
    I('pasgtv', 'PASGT vest', 'US', 'Flak vest, 1980s-90s', 'bulky', { camo: 'm81' }),
    I('lbv88', 'LBV-88', 'US', 'Load bearing vest, Desert Storm', 'chestrig', { color: 0x4c5236 }),
    I('otv', 'Interceptor OTV', 'US', 'Iraq 2003', 'bulky', { camo: 'dcu' }),
    I('iotv', 'IOTV', 'US', 'Iraq and Afghanistan', 'bulky', { camo: 'ucp' }),
    I('jpc', 'JPC plate carrier', 'US', 'SOF, lightweight', 'carrier', { color: 0x4b5236 }),
    I('cpc', 'CPC, MultiCam', 'US', 'SOF plate carrier', 'carrier', { camo: 'multicam' }),
    I('ciras', 'CIRAS, coyote', 'US', 'SOCOM, 2000s', 'bulky', { color: 0x8a7350 }),
    I('58pat', '58 pattern webbing', 'UK', 'Cold War British infantry', 'webbing', { color: 0x6a6a44 }),
    I('plce', 'PLCE webbing', 'UK', 'British Army 1980s-2000s', 'webbing', { color: 0x4a5236 }),
    I('osprey', 'Osprey Mk4', 'UK', 'Afghanistan', 'bulky', { camo: 'mtp' }),
    I('sasvest', 'Assault vest, black', 'UK', 'SAS counter-terror team', 'carrier', { color: 0x1c1c1e }),
    I('rhodesian', 'Rhodesian pattern rig', 'CIV', 'Surplus chest rig', 'chestrig', { color: 0x6a6040 }),
    I('bandolier', 'Shell bandolier', 'CIV', 'Shotgun shells across the chest', 'bandolier', { color: 0x5a4030, color2: 0xa8402e }),
  ] },
  { id: 'pack', name: 'Back', items: [
    NONE('Nothing'),
    I('rd54', 'RD-54', 'USSR', 'Airborne assault pack', 'pack', { color: 0x6a6a3a }),
    I('veshmeshok', 'Veshmeshok', 'USSR', 'Canvas duffel sack', 'sack', { color: 0x8a7e52 }),
    I('r159', 'R-159 radio', 'USSR', 'Platoon radio, whip antenna', 'radio', { color: 0x4c5638 }),
    I('6sh118', '6Sh118 rucksack', 'RU', 'Ratnik pack', 'ruck', { camo: 'emr' }),
    I('prc77', 'AN/PRC-77 radio', 'US', 'Vietnam RTO set', 'radio', { color: 0x4e5634 }),
    I('alicepack', 'ALICE pack, medium', 'US', 'US forces 1973-2000s', 'ruck', { color: 0x4c5236 }),
    I('assault', 'Assault pack', 'US', 'MOLLE, three-day', 'pack', { camo: 'multicam' }),
    I('bergen', 'Bergen', 'UK', 'PLCE long-range pack', 'bergen', { camo: 'dpm' }),
    I('clansman', 'Clansman PRC-320', 'UK', 'Long-range HF radio', 'radio', { color: 0x3e4632 }),
    I('hydra', 'Hydration pack', 'CIV', 'Three litres and a prayer', 'hydra', { color: 0x2a2c30 }),
  ] },
  { id: 'pants', name: 'Trousers', items: CAMO.filter(c => c.only !== 'top').map(c => I(c.id, c.name, c.tag, c.era, 'cloth', { camo: c.id })) },
  { id: 'gloves', name: 'Gloves', items: [
    NONE('Bare hands'),
    I('nomex', 'Nomex, black', 'UK', 'Flight and assault gloves', 'gloves', { color: 0x1e1e20 }),
    I('coyote', 'Shooting gloves, coyote', 'US', 'SOF', 'gloves', { color: 0x8a7350 }),
    I('mcgloves', 'Shooting gloves, MultiCam', 'US', 'SOF', 'gloves', { color: 0x9a8a62 }),
    I('olive', 'Gloves, olive', 'RU', 'Ratnik issue', 'gloves', { color: 0x4b5236 }),
    I('wool', 'Wool mittens', 'USSR', 'Winter issue', 'gloves', { color: 0x5a5040 }),
  ] },
  { id: 'boots', name: 'Boots', items: [
    I('black', 'Black leather boots', 'US', 'Garrison and field, Cold War', 'boots', { color: 0x1c1a18 }),
    I('kirza', 'Kirza boots', 'USSR', 'Tarpaulin "kirzachi"', 'tallboots', { color: 0x1e1a16 }),
    I('jungle', 'Jungle boots', 'US', 'Vietnam, canvas sides', 'boots', { color: 0x1c1a18, color2: 0x4e5634 }),
    I('desert', 'Desert boots', 'US', 'Tan suede', 'boots', { color: 0xb59a6e }),
    I('coyoteb', 'Coyote boots', 'US', 'Modern assault boots', 'boots', { color: 0x7a6448 }),
    I('ruboots', 'Ratnik boots', 'RU', 'Russian Army', 'boots', { color: 0x2a2620 }),
    I('sneakers', 'Trainers', 'CIV', 'Spetsnaz wore them in Afghanistan too', 'boots', { color: 0xd8d4ca, color2: 0x2a4a8a }),
  ] },
  { id: 'patch', name: 'Shoulder patch', items: [
    NONE('No patch'),
    I('ussr', 'USSR', 'USSR', 'Hammer and sickle', 'flag', { color: 0xc8102e, color2: 0xf2c400 }),
    I('vdv', 'VDV', 'USSR', 'Airborne wings', 'flag', { color: 0x2f6db5, color2: 0xe8c34a }),
    I('ru', 'Russia', 'RU', 'Tricolour', 'flag3', { color: 0xffffff, color2: 0x1c3f94 }),
    I('us', 'United States', 'US', 'Full colour', 'flagus', { color: 0xb22234, color2: 0x3c3b6e }),
    I('ussub', 'US, subdued', 'US', 'Infrared-friendly', 'flagus', { color: 0x5a5a48, color2: 0x3a3a2c }),
    I('uk', 'United Kingdom', 'UK', 'Union flag', 'flaguk', { color: 0x012169, color2: 0xc8102e }),
    I('blood', 'Blood type', 'CIV', 'O POS, in case', 'flag', { color: 0x2a2a2a, color2: 0xc8102e }),
  ] },
  { id: 'build', name: 'Build', items: [
    I('average', 'Average', 'CIV', '', 'build'), I('slim', 'Slim', 'CIV', '', 'build'), I('strong', 'Strong', 'CIV', '', 'build'), I('heavy', 'Heavy', 'CIV', '', 'build'), I('female', 'Female', 'CIV', '', 'build'),
  ] },
  { id: 'hair', name: 'Hair', items: [
    I('short', 'Short', 'CIV', '', 'short'), I('none', 'Shaved bald', 'CIV', '', 'none'), I('buzz', 'Buzz cut', 'CIV', '', 'buzz'), I('side', 'Side part', 'CIV', '', 'side'), I('messy', 'Messy', 'CIV', '', 'messy'), I('curly', 'Curly', 'CIV', '', 'curly'),
    I('long', 'Long', 'CIV', '', 'long'), I('tail', 'Ponytail', 'CIV', '', 'tail'), I('bun', 'Bun', 'CIV', '', 'bun'), I('mohawk', 'Mohawk', 'CIV', '', 'mohawk'), I('fringe', 'Balding', 'CIV', '', 'fringe'),
  ] },
  { id: 'haircol', name: 'Hair colour', items: [
    I('brown', 'Dark brown', 'CIV', '', 'colour', { color: 0x2f2016 }), I('black', 'Black', 'CIV', '', 'colour', { color: 0x14110f }), I('chestnut', 'Chestnut', 'CIV', '', 'colour', { color: 0x5a3620 }), I('blond', 'Blond', 'CIV', '', 'colour', { color: 0xa9854c }),
    I('red', 'Red', 'CIV', '', 'colour', { color: 0x7e3418 }), I('grey', 'Grey', 'CIV', '', 'colour', { color: 0x7f7c78 }), I('white', 'White', 'CIV', '', 'colour', { color: 0xcfcac2 }),
  ] },
  { id: 'skin', name: 'Skin', items: [
    I('s1', 'Tone 1', 'CIV', '', 'skin', { color: 0xe8c0a0 }), I('s2', 'Tone 2', 'CIV', '', 'skin', { color: 0xc99a76 }),
    I('s3', 'Tone 3', 'CIV', '', 'skin', { color: 0xa87a54 }), I('s4', 'Tone 4', 'CIV', '', 'skin', { color: 0x8a5e3e }),
    I('s5', 'Tone 5', 'CIV', '', 'skin', { color: 0x654230 }), I('s6', 'Tone 6', 'CIV', '', 'skin', { color: 0x4a3024 }),
  ] },
];

/** Loadout stub: picks the gun your survivor holds in the lobby. Spawning with it is a later step. */
export const PRIMARY: { id: 'carbine' | 'rifle' | 'smg' | 'shotgun'; name: string }[] = [
  { id: 'carbine', name: 'M4 Carbine' }, { id: 'smg', name: 'MP5' }, { id: 'shotgun', name: 'R870 Shotgun' }, { id: 'rifle', name: 'Hunting Rifle' },
];

export type Look = Record<string, string>;
export const DEFAULT_LOOK: Look = { head: 'fasttan', face: 'beard', eyes: 'pvs31', ears: 'comtac', top: 'multicam', vest: 'jpc', pack: 'none', pants: 'multicam', gloves: 'coyote', boots: 'coyoteb', patch: 'ussub', skin: 's2', build: 'average', hair: 'short', haircol: 'brown', primary: 'carbine' };
/** Who you are rather than what you wear: kits and random gear leave these alone, and the faction filter does not apply. */
export const PERSON = ['skin', 'build', 'hair', 'haircol'];

/** Whole real-world kits, one click each. */
export const PRESETS: { id: string; name: string; tag: Tag; look: Partial<Look> }[] = [
  { id: 'vdv86', name: 'VDV, Afghanistan 1986', tag: 'USSR', look: { head: 'panamka', face: 'stubble', eyes: 'none', ears: 'none', top: 'telnyashka', vest: 'lifchik', pack: 'rd54', pants: 'afghanka', gloves: 'none', boots: 'sneakers', patch: 'vdv', primary: 'carbine' } },
  { id: 'msv84', name: 'Motor rifles, 1984', tag: 'USSR', look: { head: 'ssh68', face: 'none', eyes: 'none', ears: 'none', top: 'm69', vest: '6b3', pack: 'veshmeshok', pants: 'm69', gloves: 'none', boots: 'kirza', patch: 'ussr', primary: 'carbine' } },
  { id: 'gru88', name: 'GRU spetsnaz, 1988', tag: 'USSR', look: { head: 'afgcap', face: 'none', eyes: 'none', ears: 'none', top: 'klmk', vest: 'lifchik', pack: 'r159', pants: 'klmk', gloves: 'none', boots: 'kirza', patch: 'none', primary: 'carbine' } },
  { id: 'ratnik', name: 'Russian Army, Ratnik', tag: 'RU', look: { head: '6b47', face: 'balaemr', eyes: 'none', ears: '6m2', top: 'emr', vest: '6b45', pack: '6sh118', pants: 'emr', gloves: 'olive', boots: 'ruboots', patch: 'ru', primary: 'carbine' } },
  { id: 'alpha', name: 'Alpha Group assaulter', tag: 'RU', look: { head: 'altyn', face: 'balaod', eyes: 'none', ears: 'none', top: 'gorka', vest: '6sh117', pack: 'none', pants: 'gorka', gloves: 'olive', boots: 'ruboots', patch: 'ru', primary: 'smg' } },
  { id: 'sso', name: 'SSO operator', tag: 'RU', look: { head: 'fastrg', face: 'balaod', eyes: '1pn138', ears: 'comtacod', top: 'surpat', vest: 'smersh', pack: 'assault', pants: 'surpat', gloves: 'olive', boots: 'ruboots', patch: 'ru', primary: 'carbine' } },
  { id: 'nam68', name: 'US Army, Vietnam 1968', tag: 'US', look: { head: 'm1net', face: 'stubble', eyes: 'none', ears: 'none', top: 'og107', vest: 'm1956', pack: 'prc77', pants: 'og107', gloves: 'none', boots: 'jungle', patch: 'none', primary: 'rifle' } },
  { id: 'sog', name: 'MACV-SOG recon, 1969', tag: 'US', look: { head: 'booniet', face: 'paint', eyes: 'none', ears: 'none', top: 'tiger', vest: 'm1956', pack: 'alicepack', pants: 'tiger', gloves: 'none', boots: 'jungle', patch: 'none', primary: 'carbine' } },
  { id: 'storm91', name: 'Desert Storm, 1991', tag: 'US', look: { head: 'pasgtd', face: 'none', eyes: 'goggles', ears: 'none', top: 'dbdu', vest: 'lbv88', pack: 'alicepack', pants: 'dbdu', gloves: 'none', boots: 'desert', patch: 'ussub', primary: 'carbine' } },
  { id: 'moga93', name: 'Delta, Mogadishu 1993', tag: 'US', look: { head: 'protec', face: 'none', eyes: 'ballistic', ears: 'none', top: 'dcu', vest: 'rhodesian', pack: 'none', pants: 'dcu', gloves: 'nomex', boots: 'desert', patch: 'us', primary: 'carbine' } },
  { id: 'oif07', name: 'US Army, Iraq 2007', tag: 'US', look: { head: 'ach', face: 'none', eyes: 'ballistic', ears: 'none', top: 'ucp', vest: 'iotv', pack: 'assault', pants: 'ucp', gloves: 'coyote', boots: 'desert', patch: 'ussub', primary: 'carbine' } },
  { id: 'nsw', name: 'Naval Special Warfare', tag: 'US', look: { head: 'fasttan', face: 'beard', eyes: 'gpnvg', ears: 'comtac', top: 'aor1', vest: 'jpc', pack: 'none', pants: 'aor1', gloves: 'coyote', boots: 'coyoteb', patch: 'ussub', primary: 'carbine' } },
  { id: 'ranger', name: '75th Ranger, 2020', tag: 'US', look: { head: 'fastrg', face: 'none', eyes: 'pvs31', ears: 'comtacod', top: 'ocp', vest: 'cpc', pack: 'assault', pants: 'ocp', gloves: 'mcgloves', boots: 'coyoteb', patch: 'ussub', primary: 'carbine' } },
  { id: 'ni85', name: 'British Army, 1985', tag: 'UK', look: { head: 'mk6', face: 'none', eyes: 'none', ears: 'none', top: 'dpm', vest: '58pat', pack: 'clansman', pants: 'dpm', gloves: 'none', boots: 'black', patch: 'uk', primary: 'rifle' } },
  { id: 'nimrod', name: 'SAS, Princes Gate 1980', tag: 'UK', look: { head: 'none', face: 's6', eyes: 'none', ears: 'none', top: 'crw', vest: 'sasvest', pack: 'none', pants: 'crw', gloves: 'nomex', boots: 'black', patch: 'none', primary: 'smg' } },
  { id: 'b20', name: 'SAS patrol, Gulf 1991', tag: 'UK', look: { head: 'beanie', face: 'shemagh', eyes: 'none', ears: 'none', top: 'ddpm', vest: 'plce', pack: 'bergen', pants: 'ddpm', gloves: 'none', boots: 'desert', patch: 'none', primary: 'carbine' } },
  { id: 'helmand', name: 'Paras, Helmand 2010', tag: 'UK', look: { head: 'mk7', face: 'none', eyes: 'ballistic', ears: 'comtacblk', top: 'mtp', vest: 'osprey', pack: 'bergen', pants: 'mtp', gloves: 'nomex', boots: 'desert', patch: 'uk', primary: 'carbine' } },
  { id: 'survivor', name: 'Survivor', tag: 'CIV', look: { head: 'beanie', face: 'bandana', eyes: 'aviators', ears: 'none', top: 'flannel', vest: 'bandolier', pack: 'hydra', pants: 'denim', gloves: 'none', boots: 'sneakers', patch: 'blood', primary: 'shotgun' } },
  { id: 'scav', name: 'Scavenger', tag: 'CIV', look: { head: 'ushanka', face: 'gp5', eyes: 'none', ears: 'none', top: 'hoodie', vest: '6b3', pack: 'veshmeshok', pants: 'flecktarn', gloves: 'wool', boots: 'kirza', patch: 'none', primary: 'shotgun' } },
];

const SLOT_IDS = new Set(SLOTS.map(s => s.id));
export const slotItems = (slot: string): Item[] => SLOTS.find(s => s.id === slot)?.items ?? [];
export const camoOf = (id: string | undefined) => CAMO.find(c => c.id === id);
/** Keep only known ids; anything else falls back to the default. Safe for whatever a client sends. */
export function sanitizeLook(look: unknown): Look {
  const out: Look = { ...DEFAULT_LOOK };
  if (!look || typeof look !== 'object') return out;
  const l = look as Record<string, unknown>;
  for (const s of SLOT_IDS) { const v = l[s]; if (typeof v === 'string' && slotItems(s).some(i => i.id === v)) out[s] = v; }
  if (typeof l.primary === 'string' && PRIMARY.some(p => p.id === l.primary)) out.primary = l.primary;
  return out;
}
/** Each slot's item for a look. */
export function resolveLook(look: unknown): Record<string, Item> {
  const l = sanitizeLook(look), o: Record<string, Item> = {};
  for (const s of SLOTS) o[s.id] = s.items.find(i => i.id === l[s.id])!;
  return o;
}

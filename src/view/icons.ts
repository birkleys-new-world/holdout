// Small silhouettes for items, used by the inventory and the wheels.
import { ITEMS, type Item, type ItemId } from '../sim/items.ts';

/** Small silhouettes, 20 x 20. */
const ICON: Record<string, string> = {
  mag: 'M6 2h8l-1 16H7z', battery: 'M4 4h3v2h6V4h3v2h2v11H2V6h2zM5 10v1.6h4V10zM12.2 8.8v1.2H11v1.6h1.2v1.2h1.6v-1.2H15V10h-1.2V8.8z', tire: 'M10 1a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM10 5a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM10 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4z', shells: 'M3 6h4v11H3zM8 6h4v11H8zM13 6h4v11h-4zM3 3h4v2H3zM8 3h4v2H8zM13 3h4v2h-4z', bandage: 'M3 8a4 4 0 0 1 8-2h6v8h-6a4 4 0 0 1-8-2zm3 2a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0', medkit: 'M3 5h14v11H3zM9 7v2H7v3h2v2h2v-2h2V9h-2V7z',
  molotov: 'M7 9h6l1 2v8H6v-8zM8 6h4v2H8zM10 0c3 2 2 4 0 5c-2-1-2-3 0-5z',
  frag: 'M6 8a4.5 5 0 1 0 8 0V6h-2V3H8v3H6z', plank: 'M1 5h18v4H1zM1 11h18v4H1z', vest: 'M5 2l2 3h6l2-3 2 5v11H3V7z', pack: 'M7 3h6v2h2v13H5V5h2zM7 10v4h6v-4z', long: 'M1 8h13l1-1h4v2h-4v1h-3l-1 2H9l-1 3H6l1-4-5 2H1z', pistol: 'M2 5h16v4H9l-1 7H4l1-7H2z',
  nails: 'M3 2h4v2H6v12l-1 2-1-2V4H3zM8 2h4v2h-1v12l-1 2-1-2V4H8zM13 2h4v2h-1v12l-1 2-1-2V4h-1z', scrap: 'M2 6l7-4 3 5 6-1-2 10-7 2-2-5-4 1z', cloth: 'M3 4h11l3 3v9H6l-3-3zM6 7v6h8V7z', plate: 'M2 4h16v12H2zM4 6v2h2V6zM14 6v2h2V6zM4 12v2h2v-2zM14 12v2h2v-2z', benchkit: 'M1 5h18v3h-2v9h-2v-5H5v5H3V8H1z', sandbag: 'M2 11h7v5H2zM10 11h8v5h-8zM5 5h9v5H5z',
  knife: 'M2 17l3-5 9-9 3-1-1 4-8 8-2 3zM2 18h3v1H2z', machete: 'M2 18l2-5L14 2l4 1-1 4L7 16l-3 3z', bat: 'M2 17l9-11 4-4 3 3-4 4L4 19z', axe: 'M4 19l8-13 2 1L6 20zM9 2l5-1 5 5-2 4-3-3-4-1z', bottle: 'M8 1h4v5l2 3v10H6V9l2-3z',
  flatkey: 'M6.5 2a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM6.5 4.5a2 2 0 110 4 2 2 0 010-4zM9 8.5L10.500 7l7.5 7.500V18h-3v-2h-2v-2h-1.500z',
  surgkit: 'M2 5h16v12H2zM7 2h6v3h-2V4H9v1H7zM8.5 7.5v2.5H6v2.5h2.5V15h3v-2.5H14V10h-2.5V7.5z', antibiotics: 'M3 3h14v14H3zM5.5 5.5v3h3v-3zM11.5 5.5v3h3v-3zM5.5 11.5v3h3v-3zM11.5 11.5v3h3v-3z', morphine: 'M13 1l6 6-2 2-1-1-7 7H6l-3 4-1-1 4-3v-3l7-7-1-1z',
  splint: 'M4 1h4v18H4zM12 1h4v18h-4zM8 5h4v3H8zM8 12h4v3H8z', pills: 'M5 1h10v4H5zM6 6h8v13H6zM8 10v5h4v-5z',
  suppressor: 'M1 7h13v6H1zM15 8h4v4h-4z', reddot: 'M3 14h14v3H3zM4 3h12v10H4zM6 5v6h8V5zM9 7h2v2H9z', foregrip: 'M3 3h14v4H3zM7 8h6l-1 10H8z', gunlight: 'M1 7h9v6H1zM11 5h4v10h-4zM16 4l3-1v3l-3 1zM16 9h3v2h-3zM16 13l3 1v3l-3-1z',
  wire: 'M10 2a8 8 0 1 0 .1 0zM10 5a5 5 0 1 1-.1 0zM9 0h2v4H9zM9 16h2v4H9zM0 9h4v2H0zM16 9h4v2h-4z', spikes: 'M1 14h18v3H1zM2 13l2-9 2 9zM8 13l2-9 2 9zM14 13l2-9 2 9z', cans: 'M0 3h20v1H0zM2 6h5v9H2zM8 8h5v9H8zM14 6h5v9h-5z',
  closet: 'M4 1h12v17h-2v1h-2v-1H8v1H6v-1H4zM6 3v13h3V3zM11 3v13h3V3z', shelving: 'M2 1h2v18H2zM16 1h2v18h-2zM4 5h12v2H4zM4 10h12v2H4zM4 15h12v2H4zM6 2h4v3H6zM9 8h5v2H9z', gunrack: 'M2 1h16v18H2zM4 3v13h2V3zM9 3v13h2V3zM14 3v13h2V3z',
  ammochest: 'M2 7h16v11H2zM3 4h14v2H3zM8 9h4v3H8z', medchest: 'M3 2h14v16H3zM8.5 5v3.5H5v3h3.5V15h3v-3.5H15v-3h-3.500V5z', barrier: 'M1 5h18v3H1zM1 10h18v3H1zM4 14h3v5H4zM13 14h3v5h-3zM4 2h3v2H4zM13 2h3v2h-3z', hesco: 'M1 5h18v13H1zM3 7v4h4V7zM9 7v4h3V7zM14 7v4h3V7zM3 13v3h4v-3zM9 13v3h3v-3zM14 13v3h3v-3z',
  toolwall: 'M2 2h16v14H2zM5 4v2h1.5v8h2V6H10V4zM14 4a3 3 0 0 0-1 5.8V14h2V9.8A3 3 0 0 0 14 4zM3 17h2v2H3zM15 17h2v2h-2z', machines: 'M1 11h18v3H1zM3 14h2v5H3zM15 14h2v5h-2zM2 5h5v6H2zM7 7h7v2H7zM14 5h4v6h-4z', stretcher: 'M1 8h18v3H1zM4 11h2v5H4zM14 11h2v5h-2zM2 5h5v2H2zM3 16h4v3H3zM13 16h4v3h-4z',
  hammock: 'M1 3h2v16H1zM17 3h2v16h-2zM3 7c3 6 11 6 14 0v3c-3 7-11 7-14 0z', bed: 'M1 5h2v7h16v6h-2v-3H3v3H1zM4 8h5v3H4zM10 9h9v2h-9z', heater: 'M5 7h10v9H5zM8 10v3h4v-3zM6 16h2v3H6zM12 16h2v3h-2zM11 1h3v6h-3z',
  lamp: 'M6 1h8l3 7H3zM9 8h2v9H9zM6 17h8v2H6z', radioset: 'M2 7h16v11H2zM4 9v4h5V9zM12 9h4v1h-4zM12 11h4v1h-4zM12 13h4v1h-4zM14 1h1.5v6H14z', muffler: 'M2 6h16v12H2zM4 8v1.5h7V8zM4 11v1.5h7V11zM4 14v1.5h7V14zM13 1h3v5h-3z',
  fuel: 'M4 5h9l3 3v10H4zM6 2h5v2H6zM7 8l6 7h-2L5 8z', generator: 'M1 3h18v2H1zM2 6h16v4H2zM3 11h7v5H3zM11 11h6v5h-6zM1 17h18v2H1z', keys: 'M6 2a5 5 0 1 0 .1 0zM6 5a2 2 0 1 1-.1 0zM9 10l8 6-1.2 1.6-1.6-1.2-1 1.3-1.6-1.2 1-1.3-4.8-3.6z', rope: 'M10 2a8 7 0 1 0 .1 0zM10 5a5 4 0 1 1-.1 0zM10 7a2.6 2 0 1 0 .1 0zM15 14l4 4-1 1-5-4z', flood: 'M2 2h7v6H2zM11 2h7v6h-7zM9 9h2v5l5 5h-3l-3-3-3 3H4l5-5z',
};
export const icon = (i: Item) => `<svg viewBox="0 0 20 20"><path fill-rule="evenodd" d="${ICON[i.gun ? (i.gun.def.side ? 'pistol' : 'long') : ITEMS[i.id].mag ? 'mag' : i.id === 'r308' || i.id === 'r357' ? 'shells' : i.id.startsWith('vest') ? 'vest' : i.id.startsWith('pack') ? 'pack' : i.id]}"/></svg>`;
/** An item's icon, by kind of item. */
export const svg = (id: ItemId) => icon({ uid: 0, id, n: 1 });
/** The same, without the svg around it. */
export const iconOf = (id: ItemId) => svg(id).replace(/<\/?svg[^>]*>/g, '');

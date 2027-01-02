// No two places in a world share a name: any of them can be an objective.
// A name depends only on the seed, the tile and what was built on it, so every player gets the same one whatever order the map is explored in.
import { Rng } from './rng.ts';

/** Towns beyond the starting one. None of them is a starting-town name (worldgen.ts TOWNS), which is what keeps the two apart. */
export const FAR_TOWNS = ['Белая Гора [White Hill]', 'Озёрный [Lakeside]', 'Полярный [Polar]', 'Снежногорск [Snow Mountain]', 'Медный [Copper Town]', 'Угольный [Coal Town]', 'Туманный [Foggy]', 'Солнечный [Sunny]',
  'Кедровый [Cedar]', 'Лесной [Forest Town]', 'Рудник [The Diggings]', 'Усть-Порт [Port Mouth]', 'Оленье [Deer Crossing]', 'Волчий Брод [Wolf Ford]', 'Глухарь [Grouse]', 'Соболиный [Sable]',
  'Мирный [Peaceful]', 'Дальний [Far End]', 'Крайний [Last Stop]', 'Заречный [Over River]', 'Быстрый Ручей [Swift Brook]', 'Чёрный Мыс [Black Cape]', 'Серебряный Бор [Silver Wood]', 'Ягодное [Berry Field]',
  'Морозный [Frost]', 'Вьюжный [Blizzard]', 'Сиверко [North Wind]', 'Ясная Поляна [Bright Glade]', 'Гранитный [Granite]', 'Никельск [Nickel Town]', 'Торфяной [Peat Town]', 'Светлогорск [Light Hill]',
  'Журавли [Cranes]', 'Лебяжье [Swan Water]', 'Орлиное Гнездо [Eagle Nest]', 'Медвежий Угол [Bear Corner]', 'Красный Яр [Red Bank]', 'Долгий Мох [Long Moss]', 'Ветреный [Windy]', 'Зимовье [Winter Camp]',
  'Перевал [The Pass]', 'Надежда [Hope]', 'Рассвет [Sunrise]', 'Маяк [Beacon]', 'Застава [Outpost]', 'Кордон [Cordon]', 'Факел [Torch]', 'Искра [Spark]'];

/** The tile's place on a square spiral out from the start: 0 for the start, then 1 to 8 round it, and so on. Every tile has its own. */
export function tileNumber(i: number, j: number) {
  const r = Math.max(Math.abs(i), Math.abs(j));
  if (!r) return 0;
  const along = j === -r && i < r ? i + r : i === r && j < r ? 2 * r + j + r : j === r && i > -r ? 4 * r + r - i : 6 * r + r - j;
  return (2 * r - 1) ** 2 + along;
}

const tagged = (name: string, ru: string, en: string) => name.replace(/ \[(.+)\]$/, (_, e) => `${ru} [${e}${en}]`);

/** Rename one tile's places in place. The starting tile keeps its names except where it repeats one itself. */
export function uniqueNames(seed: number, i: number, j: number, pois: { kind: string; name: string }[]) {
  const n = tileNumber(i, j), seen = new Map<string, number>();
  for (const p of pois) {
    if (p.kind === 'mall') continue; // there is one in the world
    if (p.kind === 'town') { // one to a tile at most
      if (!n) continue;
      const towns = new Rng((seed ^ 0x70c4a17) >>> 0).shuffle([...FAR_TOWNS]), round = Math.floor((n - 1) / towns.length), town = towns[(n - 1) % towns.length];
      p.name = round ? tagged(town, `-${round + 1}`, ` ${round + 1}`) : town;
      continue;
    }
    const k = seen.get(p.name) ?? 0; seen.set(p.name, k + 1);
    const ru = (n ? ` №${n}` : '') + (k ? ` ${'БВГДЕЖЗИКЛМНОПРС'[k - 1] ?? k + 1}` : ''), en = (n ? ` No. ${n}` : '') + (k ? ` ${'BCDEFGHIJKLMNOPQ'[k - 1] ?? k + 1}` : '');
    if (en) p.name = tagged(p.name, ru, en);
  }
}

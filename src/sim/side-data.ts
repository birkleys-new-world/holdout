// Side stories and side lore: templates for src/sim/side.ts. Each tile fills them with its own people and places.
// Slots in {braces}. People: first, dim (pet name), pat, sur, fam (family surname), famRu, full, short, son, daughter,
// sonFull, daughterFull, wife, husband, brother, sister, friend, friendF, neighbour, neighbourF, nsur, nsurF.
// Time: wa < wb (ordinal winters, 'second'), Wa/Wb capitalised. Numbers: n1 (2-8), n2 (11-40), n3 (100-899).
// Places: town, here (where this page lies), next (where the next page lies; never on a chain's last page), p0..p3.
// Template pools add their own slots. Writing rules: docs/story/STORY.md (one concrete detail, short, dates relative
// to the fall, the infected are people).
import type { Form } from './story.ts';
import type { PoiKind } from './worldgen.ts';
import type { ContainerKind, ItemId } from './items.ts';

export type Gender = 'm' | 'f';
export interface StepT { form: Form; at: PoiKind[]; title: string; by: string; date?: string; text: string; choice?: { q: string; opts: { label: string; text: string }[] } }
export interface QuestT {
  key: string; title: string; who: Gender; sur?: 'ru' | 'herder' | 'foreign'; pools?: Record<string, string[]>; steps: StepT[];
  /** The cache that appears by the last page. items: [id, min, max], `pick` of them, so each tile's cache differs a little. */
  reward: { kind: ContainerKind; label: string; items: [ItemId, number, number][]; pick: number };
}
export interface LoreT { key: string; form: Form; at: PoiKind[]; title: string; by: string; date?: string; text: string; who?: Gender; sur?: 'ru' | 'herder' | 'foreign'; pools?: Record<string, string[]> }

// ── names ──
/** Men: Russian, English, pet name, then the patronymic made from it: son's and daughter's, English then Russian. */
export const MALE: string[][] = [
  ['Иван', 'Ivan', 'Vanya', 'Ivanovich', 'Ivanovna', 'Иванович', 'Ивановна'],
  ['Пётр', 'Pyotr', 'Petya', 'Petrovich', 'Petrovna', 'Петрович', 'Петровна'],
  ['Сергей', 'Sergei', 'Seryozha', 'Sergeyevich', 'Sergeyevna', 'Сергеевич', 'Сергеевна'],
  ['Алексей', 'Alexei', 'Lyosha', 'Alexeyevich', 'Alexeyevna', 'Алексеевич', 'Алексеевна'],
  ['Николай', 'Nikolai', 'Kolya', 'Nikolayevich', 'Nikolayevna', 'Николаевич', 'Николаевна'],
  ['Михаил', 'Mikhail', 'Misha', 'Mikhailovich', 'Mikhailovna', 'Михайлович', 'Михайловна'],
  ['Андрей', 'Andrei', 'Andryusha', 'Andreyevich', 'Andreyevna', 'Андреевич', 'Андреевна'],
  ['Дмитрий', 'Dmitry', 'Dima', 'Dmitriyevich', 'Dmitriyevna', 'Дмитриевич', 'Дмитриевна'],
  ['Владимир', 'Vladimir', 'Volodya', 'Vladimirovich', 'Vladimirovna', 'Владимирович', 'Владимировна'],
  ['Юрий', 'Yuri', 'Yura', 'Yuryevich', 'Yuryevna', 'Юрьевич', 'Юрьевна'],
  ['Григорий', 'Grigory', 'Grisha', 'Grigoryevich', 'Grigoryevna', 'Григорьевич', 'Григорьевна'],
  ['Василий', 'Vasily', 'Vasya', 'Vasilyevich', 'Vasilyevna', 'Васильевич', 'Васильевна'],
  ['Павел', 'Pavel', 'Pasha', 'Pavlovich', 'Pavlovna', 'Павлович', 'Павловна'],
  ['Константин', 'Konstantin', 'Kostya', 'Konstantinovich', 'Konstantinovna', 'Константинович', 'Константиновна'],
  ['Виктор', 'Viktor', 'Vitya', 'Viktorovich', 'Viktorovna', 'Викторович', 'Викторовна'],
  ['Борис', 'Boris', 'Borya', 'Borisovich', 'Borisovna', 'Борисович', 'Борисовна'],
  ['Анатолий', 'Anatoly', 'Tolya', 'Anatolyevich', 'Anatolyevna', 'Анатольевич', 'Анатольевна'],
  ['Степан', 'Stepan', 'Styopa', 'Stepanovich', 'Stepanovna', 'Степанович', 'Степановна'],
  ['Егор', 'Yegor', 'Yegorka', 'Yegorovich', 'Yegorovna', 'Егорович', 'Егоровна'],
  ['Роман', 'Roman', 'Roma', 'Romanovich', 'Romanovna', 'Романович', 'Романовна'],
  ['Олег', 'Oleg', 'Olezhka', 'Olegovich', 'Olegovna', 'Олегович', 'Олеговна'],
];
export const FEMALE: string[][] = [
  ['Анна', 'Anna', 'Anya'], ['Мария', 'Maria', 'Masha'], ['Ольга', 'Olga', 'Olya'], ['Татьяна', 'Tatyana', 'Tanya'], ['Елена', 'Yelena', 'Lena'],
  ['Наталья', 'Natalya', 'Natasha'], ['Ирина', 'Irina', 'Ira'], ['Светлана', 'Svetlana', 'Sveta'], ['Людмила', 'Lyudmila', 'Lyuda'], ['Галина', 'Galina', 'Galya'],
  ['Валентина', 'Valentina', 'Valya'], ['Нина', 'Nina', 'Ninochka'], ['Зоя', 'Zoya', 'Zoyka'], ['Дарья', 'Darya', 'Dasha'], ['Ксения', 'Kseniya', 'Ksyusha'],
  ['Полина', 'Polina', 'Polya'], ['Тамара', 'Tamara', 'Toma'], ['Евгения', 'Yevgeniya', 'Zhenya'],
];
/** -ов/-ев/-ин only: the women's form and the family place both add -а. None of the main story's families. */
export const SURNAMES: string[][] = [
  ['Попов', 'Popov'], ['Васильев', 'Vasiliev'], ['Павлов', 'Pavlov'], ['Семёнов', 'Semyonov'], ['Голубев', 'Golubev'], ['Виноградов', 'Vinogradov'],
  ['Богданов', 'Bogdanov'], ['Воробьёв', 'Vorobyov'], ['Михайлов', 'Mikhailov'], ['Беляев', 'Belyaev'], ['Тарасов', 'Tarasov'], ['Жуков', 'Zhukov'],
  ['Никитин', 'Nikitin'], ['Соловьёв', 'Solovyov'], ['Баранов', 'Baranov'], ['Ершов', 'Yershov'], ['Ильин', 'Ilyin'], ['Калинин', 'Kalinin'],
  ['Киселёв', 'Kiselyov'], ['Макаров', 'Makarov'], ['Андреев', 'Andreyev'], ['Ковалёв', 'Kovalyov'], ['Ефимов', 'Yefimov'], ['Титов', 'Titov'],
  ['Носков', 'Noskov'], ['Гусев', 'Gusev'], ['Кудрявцев', 'Kudryavtsev'], ['Борисов', 'Borisov'], ['Воронин', 'Voronin'], ['Яковлев', 'Yakovlev'],
  ['Григорьев', 'Grigoriev'], ['Степанов', 'Stepanov'], ['Захаров', 'Zakharov'], ['Зуев', 'Zuev'], ['Тихонов', 'Tikhonov'], ['Крылов', 'Krylov'],
  ['Фролов', 'Frolov'], ['Широков', 'Shirokov'], ['Савельев', 'Saveliev'], ['Блинов', 'Blinov'], ['Куликов', 'Kulikov'], ['Рябов', 'Ryabov'],
];
/** Dolgan and Nganasan families of the Taymyr herding brigades. */
export const HERDERS: string[][] = [['Портнягин', 'Portnyagin'], ['Аксёнов', 'Aksyonov'], ['Чуприн', 'Chuprin'], ['Турдагин', 'Turdagin'], ['Костеркин', 'Kosterkin'], ['Барболин', 'Barbolin'], ['Спиридонов', 'Spiridonov']];
/** GHOST people from other nations: first, last, rank, country. */
export const FOREIGN: string[][] = [
  ['Kenji', 'Arai', 'Sergeant', 'Japan'], ['Marta', 'Wójcik', 'Corporal', 'Poland'], ['Luis', 'Carvalho', 'Sergeant', 'Brazil'], ['Ingrid', 'Solberg', 'Corporal', 'Norway'],
  ['Ji-ho', 'Park', 'Sergeant', 'Korea'], ['Amos', 'Kiprop', 'Corporal', 'Kenya'], ['Owen', 'Leclerc', 'Sergeant', 'Canada'], ['Tomás', 'Riquelme', 'Corporal', 'Chile'], ['Priya', 'Nair', 'Sergeant', 'India'],
];
export const TOWNS = ['Чернореченск [Black River]', 'Холодный Ключ [Cold Spring]', 'Красноборск [Red Pines]', 'Северск [North Town]', 'Каменка [Stony Creek]', 'Тихий Яр [Quiet Ravine]', 'Новая Заря [New Dawn]', 'Ледянск [Ice Town]', 'Дудинка [Dudinka]', 'Хатанга [Khatanga]'];
export const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];

// ── side stories ──
export const QUESTS: QuestT[] = [
  { key: 'papers', title: 'The tin with the lemons', who: 'm',
    reward: { kind: 'crate', label: 'The oilcloth tin', items: [['pistolMag', 1, 1], ['bandage', 2, 4], ['shells', 6, 12], ['cloth', 3, 6]], pick: 2 },
    steps: [
      { form: 'letter', at: ['hamlet', 'farm', 'town', 'cabin'], title: 'Letter to {son}, the first', by: '{full}, to his son', date: '{Wa} winter',
        text: `{son}, if this finds you, you came back for the house, which means you're alive, which means your mother was right and I owe her a rouble.

We went to {next} in the {wa} winter while the road was still open. Your passport isn't in the drawer. Nobody's is. I took all of them, and the deeds, and Grandad's medal, and wrapped them in your mother's oilcloth, the one with the lemons on it.

I'll write where it is when I'm sure. It's too loud here to think.

Papa` },
      { form: 'letter', at: ['farm', 'hamlet', 'logging', 'camp'], title: 'Letter to {son}, nailed inside a door', by: '{full}, to his son',
        text: `{son},

People say the Directorate wants names at the checkpoints now. So the papers matter after all. I'm glad I didn't put them in the stove like {neighbour} told me to.

{daughter} has a cough. {wife} sits with her and sings the one about the black raven, which is not a song for a sick child, but it's the one she knows all the words to.

We're going on to {next}. The tin comes with me until I find ground soft enough to dig. Ground here is iron till June.

Papa` },
      { form: 'note', at: ['cabin', 'ranger', 'fishing', 'farm', 'logging'], title: 'Last letter to {son}', by: '{full}', date: '{Wb} winter',
        text: `{son},

Dug it in by the woodpile, under the flat stone with the white stripe, half a metre down. Took two days because I kept having to stop. Lemons facing up so you know it's ours.

{wife} and {daughter} went ahead to {town} on {neighbour}'s sledge. I'll follow when my leg's better. If I'm not there, don't come back looking. Take the papers and show somebody who you are. That's all a passport ever did.

Papa`,
        choice: { q: 'Under the stone: the lemon oilcloth, the passports, a medal on a faded ribbon.', opts: [
          { label: 'Take the medal', text: 'You put the medal in your chest pocket. The passports go back under the stone, lemons up.' },
          { label: 'Leave the papers and the medal for {son}', text: 'You put the stone back the way he left it, white stripe to the north.' },
        ] } },
    ] },

  { key: 'snares', title: 'The trap line', who: 'm', pools: { fur: ['arctic fox', 'sable', 'hare', 'ermine'] },
    reward: { kind: 'crate', label: 'The box under the bunk', items: [['shells', 8, 16], ['knife', 1, 1], ['bandage', 1, 3], ['r308', 4, 10]], pick: 2 },
    steps: [
      { form: 'journal', at: ['cabin', 'ranger', 'logging'], title: 'Trap line book, front pages', by: '{full}, hunter', date: '{Wa} winter',
        text: `6 Dec. Line checked. Nineteen sets. Two {fur}, one torn up by something bigger. Wire off the old power line holds better than the bought stuff.

Moved the far end of the line out past {next}. Fewer people out there now. Fewer people everywhere.

Tea: one spoon every two days. Sugar gone since November.

For whoever: the line runs north from the stove pipe, blazed trees, notch on the left side.` },
      { form: 'note', at: ['camp', 'fishing', 'logging', 'ranger'], title: 'Scrap tied to a snare post', by: '{short}',
        text: `Sets 12 to 19 sprung and empty. Not animals. Somebody opened them by hand, wire bent back neat, the way I do it.

Bare footprints in the snow, a man's size, toes curled under. Went round every set and let the hares out.

I sat up till light with the rifle and didn't see him. Heard him, though. He was saying my dogs' names, one after another, in the right order.

Going back to {next}.` },
      { form: 'journal', at: ['cabin', 'hamlet', 'herders'], title: 'Trap line book, last entry', by: '{full}', date: '{Wb} winter',
        text: `Pulled the whole line. Shells and the good knife are in the box under the bunk, I'm not taking them where I'm going.

It was {friend}. Old {friend} from the sawmill, who taught me to set a wire when I was nine. He wanted me to know the line was finished. He couldn't say it any other way.

I'm going to walk with him a while. He's lonely. It frightens me less than you'd think.` },
    ] },

  { key: 'ham', title: 'Calling Dikson', who: 'm', pools: { call: ['BKT', 'AXL', 'FQR', 'YDN', 'TMZ', 'GLS'] },
    reward: { kind: 'toolbox', label: 'The radio bench cabinet', items: [['nails', 20, 40], ['scrap', 4, 8], ['knife', 1, 1], ['plate', 1, 1]], pick: 2 },
    steps: [
      { form: 'radio', at: ['town', 'hamlet', 'weather'], title: 'Station log, UA0{call}', by: '{full}, amateur radio', date: '{Wa} winter',
        text: `14.150 MHz. Nothing on twenty metres all week except the Norwegian, who gave me a signal report and then cried for some minutes. Logged him five and nine.

21:00. The weather woman on the station channel again. Wind NNW, pressure falling. I don't log her, she's not a contact, she never answers. I just listen.

Batteries down to two. There's a bank of them at {next} if nobody's carried them off.` },
      { form: 'radio', at: ['radar', 'military', 'weather', 'airstrip'], title: 'Station log, loose page', by: '{short}, UA0{call}',
        text: `Got the batteries. Twelve volts each, heavy as sin, two trips with the sledge.

New contact. A man calling CQ out of Dikson. We talked an hour: his wife's name, his flat number, the bread they used to buy. At the end he asked me to say my name slowly so he could write it down. Nobody's asked me that in years.

He'll call again Thursday. Moving the set to {next}, the roof here drips on the transformer.` },
      { form: 'radio', at: ['garage', 'warehouse', 'cabin', 'compressor'], title: 'Station log, last page', by: '{short}, UA0{call}', date: '{Wb} winter',
        text: `Thursday. Dikson didn't call.
Friday. Didn't call.

Called him every evening since. Gave my name slowly every time, in case he's listening and can't press the key any more.

The set's in the cabinet by the bench, with the spare valves and the wire and the good knife for stripping it. Take what's useful. Call CQ once on 14.150 for me, any evening. Say UA0{call} says hello to Dikson.` },
    ] },

  { key: 'nurse', title: 'Cold store', who: 'f',
    reward: { kind: 'medcab', label: 'The nurse\'s box', items: [['medkit', 1, 1], ['bandage', 2, 4], ['cloth', 2, 5]], pick: 2 },
    steps: [
      { form: 'report', at: ['clinic'], title: 'Ward book, Поликлиника [Clinic]', by: '{full}, ward nurse', date: '{Wa} winter',
        text: `Insulin: {n1} vials Actrapid, out of date since summer. It still works if you give a little more. Don't tell the doctor I wrote that. The doctor's gone anyway.

On it: little {daughterFull} {nsurF}, nine, and old {neighbour}. That's my whole list.

The fridge died with the generator. Insulin wants cold. I'm taking it to {next}, there's a cellar there that keeps two degrees all year. I measured it with the ward thermometer.` },
      { form: 'note', at: ['store', 'gas', 'hamlet', 'town', 'farm'], title: 'Taped to a cellar door', by: 'Nurse {sur}',
        text: `COLD STORE. DO NOT TOUCH. Insulin for a child with diabetes. You won't know how to dose it and it will kill you. It isn't drugs.

(Under it, in pencil, another hand:) Took one jar of the pickles, sorry. Didn't touch your box.

(Under that, the nurse again:) Thank you for writing.

{daughter} has moved to {next} with her mother. The box goes with me.` },
      { form: 'letter', at: ['cabin', 'hamlet', 'farm', 'camp'], title: 'Letter, never sealed', by: '{first}, to {friendF}', date: '{Wb} winter',
        text: `Dear {friendF},

{daughter} died on the fourth of March. It wasn't the insulin. The insulin was fine to the end. She stopped eating when her mother changed. Ten days.

I still have the box: the last vials, needles, swabs, the good dressings from before. I can't throw it out and I can't look at it. I'm leaving it here with the bandages. Somebody will need them.

I'm going to sit with her mother now. She knows me. She still says thank you, more or less.

{first}` },
    ] },

  { key: 'register', title: 'Class register', who: 'f',
    reward: { kind: 'duffel', label: 'The teacher\'s bag', items: [['bandage', 2, 4], ['pack1', 1, 1], ['cloth', 3, 6]], pick: 2 },
    steps: [
      { form: 'report', at: ['town', 'hamlet'], title: 'Class register, class 3 "Б"', by: '{full}, primary teacher', date: '{Wa} winter',
        text: `Present: {sonFull}, {daughterFull}, the Ilyin twins, Kostya, Dasha, little Ruslan. Absent: everyone else, crossed out. I've stopped writing why.

Lesson: the rivers of Krasnoyarsk Krai. Yenisei, Pyasina, Khatanga. Ruslan asked if rivers still run when nobody's there to see them. I said yes. He said how do you know.

School shuts tomorrow. We're walking the children to {next}. The register comes. You don't stop taking the register.` },
      { form: 'note', at: ['hamlet', 'farm', 'camp', 'logging'], title: 'Lesson plan on the back of a map', by: '{short}',
        text: `Day 4 of the walk. Lesson on the march: counting in sevens. Kostya can get to seventy.

Dasha's boots split. Wrapped them in a feed sack and tape. She calls them her potatoes.

{neighbourF}'s husband met us here with the tractor. He says the herders further on take children, they have milk and nobody's had the fever. We go on to {next} in the morning.

I counted the children twice tonight. Seven. Seven.` },
      { form: 'report', at: ['camp', 'herders', 'fishing', 'pier'], title: 'Class register, last page', by: '{full}', date: '{Wb} winter',
        text: `Present: {sonFull}, {daughterFull}, Kostya, Dasha, the Ilyin twins.

Ruslan transferred to the herders' brigade. He likes the dogs and they like him. That's a transfer. I'm writing it down as a transfer.

The register goes in the bag with the chalk and the first-aid things, and I'm leaving it here for whoever teaches next. We go on with the brigade when the ice is hard.

Six present.` },
    ] },

  { key: 'deserter', title: 'Ward 2', who: 'm', pools: { unit: ['the 52nd motor rifle regiment', 'the border detachment', 'the railway guard battalion'] },
    reward: { kind: 'ammobox', label: 'The magazine pouch', items: [['rifleMag', 1, 2], ['pistolMag', 1, 1], ['bandage', 1, 2]], pick: 2 },
    steps: [
      { form: 'report', at: ['military', 'police'], title: 'Statement, unsigned', by: 'Private {full}', date: 'The first weeks',
        text: `I, {first} {pat} {sur}, private of {unit}, make this statement because there is nobody to make it to.

On the eleventh day after the fall our platoon was sent to clear the hospital at {town}. The order said infected. The door said Ward 2, Maternity.

I put my rifle down on the floor of the lorry, got out at the crossroads and walked. Sergeant {nsur} watched me go. He didn't shout. I still think about that.

I spent the first winter at {next}.` },
      { form: 'journal', at: ['cabin', 'hamlet', 'logging', 'farm'], title: 'Diary, soaked and dried', by: '{short}', date: '{Wa} winter',
        text: `Chopped wood for an old woman here for soup. She asked what unit. I said logging. She said, son, nobody walks like that from logging.

I still have the magazine pouch off my webbing. Never threw it away, never went back for the rifle. Two full mags. I keep them in case I decide to be brave about something.

Moving on to {next}. She cried when I left, but she cries at the radio too.` },
      { form: 'note', at: ['gulag', 'mine', 'cabin', 'camp'], title: 'Note under a stone', by: '{short}',
        text: `To whoever.

The pouch is here by the stove, both mags. People say the foreign soldiers are on the peninsula, the ghosts. If you're one of them: I was a soldier for eleven days and then I wasn't. I don't know what that makes me.

I'm going back to {town}. Ward 2. Somebody should go in and sit with them, and it ought to be someone who was told to clear it.` },
    ] },

  { key: 'brothers', title: 'The third car', who: 'm',
    reward: { kind: 'crate', label: 'The feed trough', items: [['shells', 8, 16], ['bandage', 1, 3], ['pistolMag', 1, 1]], pick: 2 },
    steps: [
      { form: 'letter', at: ['police', 'town', 'store'], title: 'Letter in a tobacco tin', by: '{short}, inside the barricade', date: '{Wa} winter',
        text: `{brother},

I saw your hat over the wire today. Grandad's hat, with the ear flap that won't tie. So you're with them, outside.

We have the police station and the well. You have the warehouse and the diesel. {nsur}, who runs things in here, says you'll trade or you'll freeze. I said my brother will trade.

Leave the tin on the roof of the third car. If you write back I'll know you're not one of the ones who changed.

{dim}` },
      { form: 'letter', at: ['warehouse', 'garage', 'gas', 'store'], title: 'Reply, in the same tin', by: '{brother}, outside the barricade',
        text: `{dim}, you idiot,

Of course it's me. Who else would wear that hat.

Diesel for water is fair. Twenty litres for four canisters, Tuesdays, at the third car, nobody armed. Our lot laughed, but they want to wash.

Mama's ring is with me. She'd want you to have it, you were always her favourite, don't argue.

Meet me at {next}, where nobody from either side goes. Bring nothing.` },
      { form: 'note', at: ['farm', 'hamlet', 'camp', 'cabin'], title: 'Note in a feed trough', by: '{dim}',
        text: `{brother}. Waited two days. You didn't come.

Somebody on your side told {nsur} about Tuesdays. There was shooting at the third car. I don't know who. I don't know if.

What I brought is in the trough under the hay: the shells we'd been saving, your half of Mama's things. If you're alive it's yours. If you're not, I don't want it.

I'm going back over the wire. Somebody has to tell them the trade's off.`,
        choice: { q: 'Mama\'s ring is in the hay with the shells, on a length of string.', opts: [
          { label: 'Take it', text: 'The string is long enough to go round your neck. You wear it under your collar.' },
          { label: 'Hang it on the barricade wire', text: 'You walk it back and hang it on the wire, where both sides can see it. Nobody shoots.' },
        ] } },
    ] },

  { key: 'musher', title: 'The sled post', who: 'f', pools: { dog1: ['Buran', 'Pirat', 'Sever'], dog2: ['Belka', 'Laika', 'Naida'], dog3: ['Tuman', 'Zhuchka', 'Dymka'] },
    reward: { kind: 'duffel', label: 'The sled box', items: [['bandage', 1, 3], ['cloth', 3, 6], ['knife', 1, 1], ['pack2', 1, 1]], pick: 2 },
    steps: [
      { form: 'journal', at: ['hamlet', 'herders', 'camp'], title: 'Kennel book', by: '{full}, musher', date: '{Wa} winter',
        text: `Team: {dog1} in lead, {dog2} and {dog3} at swing, four wheel dogs you'd forget the names of. Fed frozen char, one fish each, and the broth.

{dog1} won't eat when the wind's from the north. Stands at the end of the chain looking that way with her hackles up. Something out there she can hear and I can't.

Running fish and post out to {next} once a week. Post! There is no post. People write anyway, and I carry it.` },
      { form: 'note', at: ['fishing', 'pier', 'camp', 'cabin'], title: 'Delivery slip', by: '{short}',
        text: `Delivered: 3 letters, 1 parcel (socks, I could tell), 6 kg char.
Collected: 2 letters for {town}. One has no name on it, only "to whoever is at the school".

{dog3} cut a pad on the ice. Made her a bootee out of a glove. She hates it and keeps eating it.

Next run out to {next}. The ice is grey under the snow and I don't like it.` },
      { form: 'journal', at: ['cabin', 'ranger', 'airstrip', 'hamlet'], title: 'Kennel book, last entry', by: '{full}', date: '{Wb} winter',
        text: `The ice went at the narrows with the wheel dogs on it. I cut the gangline. {dog1}, {dog2}, {dog3} and me on one side, four on the other side of nothing.

Haven't run since. The sled's here, with the spare harness and the box of post nobody collected.

I've let the three go. They hang about the cabin at night anyway, and in the mornings there are bare footprints along with theirs, as if someone takes them walking. I don't ask.`,
        choice: { q: 'The undelivered letters are tied in a bundle with harness cord.', opts: [
          { label: 'Read one', text: 'It says: Mama, we\'re at Uncle\'s, the house is warm, don\'t worry. It\'s dated the week before everything.' },
          { label: 'Leave them tied', text: 'You leave the cord the way she knotted it and put the bundle back on the sled.' },
        ] } },
    ] },

  { key: 'gauge', title: 'River levels', who: 'm',
    reward: { kind: 'locker', label: 'The gauging station locker', items: [['shells', 6, 14], ['bandage', 2, 4], ['r308', 5, 10], ['plank', 3, 6]], pick: 2 },
    steps: [
      { form: 'report', at: ['pier', 'fishing', 'weather'], title: 'Gauge book, post No. {n1}', by: '{full}, hydrologist', date: '{Wa} winter',
        text: `08:00. Staff gauge: under ice, 112 cm. Ice 1.4 m. Air minus 38.

These go nowhere. Krasnoyarsk has been silent since the first autumn. I take them anyway. A river without numbers is just water.

Taymyr-4 used to read my levels after the 21:00 forecast. She still reads the weather. Never the river now.

The second gauge is downstream at {next}.` },
      { form: 'note', at: ['fishing', 'camp', 'compressor', 'pier'], title: 'Page torn from the gauge book', by: '{short}', date: '{Wb} spring',
        text: `Spring flood. Up 3.6 m in two days, the highest I've recorded.

Trees going past. A cow from somebody's farm. Then a man, chest-deep, walking upstream against it, upright. He passed the gauge at 14:10. He looked straight at me and I wrote it down, because that's what I do.

Taking the instruments to {next} before the bank goes.` },
      { form: 'report', at: ['weather', 'cabin', 'ranger', 'pier'], title: 'Last reading', by: '{full}',
        text: `Instruments in the station locker: the current meter, spare tapes, the good thermometer, and what's left of the shells for the bear gun.

The gauge books I put in the weather station's post box. Pointless, she won't come down for them. But that's where readings go.

Last reading: level falling. Ice off. Clear, wind southerly. If you're passing, write it down. Somebody should.` },
    ] },

  { key: 'manifest', title: 'Pallet 3', who: 'm',
    reward: { kind: 'crate', label: 'Pallet 3, under the tarp', items: [['medkit', 1, 1], ['bandage', 2, 4], ['rifleMag', 1, 1], ['pistolMag', 1, 2]], pick: 2 },
    steps: [
      { form: 'report', at: ['airstrip', 'military', 'radar'], title: 'Manifest, relief drop No. {n3}', by: 'Directorate of the Surviving Nations. Received by {full}', date: '{Wb} winter',
        text: `Pallet 1 of 3. Antibiotics (expired, cleared for use), 40 courses. Water tablets. Flour, 200 kg, wet.
Pallet 2 of 3. Radio, Directorate pattern, with codebook. Instructions in English, French and Chinese.
Pallet 3 of 3. NOT RECEIVED. Chute seen drifting east of the strip, towards {next}.

Settlements to report the number of pure persons by radio, weekly.

"Pure" is their word, not mine. – {short}, receiving` },
      { form: 'scrawl', at: ['warehouse', 'military', 'gas', 'farm'], title: 'Marker on cut parachute silk', by: 'Signed: {short}',
        text: `Pallet 3 found here, broken open. Taken: everything with a red cross on it. Left: a box of forms. The Directorate sent forms.

Whoever took it went towards {next}, dragging something heavy. Two runner lines in the snow with footprints between.

Not following. Writing this so the next one knows it wasn't us.` },
      { form: 'note', at: ['camp', 'hamlet', 'compressor', 'cabin'], title: 'Note on a crate lid', by: '{neighbour}',
        text: `To the receiving officer at the strip, whose name we don't know, sorry.

We took pallet 3 because {daughter} had pneumonia and the Directorate's weekly form doesn't have a box for that. She's better. We used six courses.

The rest is under the tarp. We didn't touch the dressings or the rounds. Take it back to your people.

And tell the Directorate we counted ourselves. Five. All pure, apparently.` },
    ] },

  { key: 'tags', title: 'The pathfinder', who: 'm', sur: 'foreign',
    reward: { kind: 'duffel', label: 'The pathfinder\'s cache', items: [['rifleMag', 1, 2], ['bandage', 2, 4], ['plate', 1, 1], ['frag', 1, 1]], pick: 2 },
    steps: [
      { form: 'photo', at: ['airstrip', 'radar', 'military'], title: 'Dog tags on a broken cord', by: 'Stamped steel', date: 'Three winters ago',
        text: `Two tags, the notched kind. {sur}, {first}. A blood group. A service number with the {country} prefix. On the back of one, scratched with a knife point: GHOST-1 PF.

PF: pathfinder. The one who goes in ahead and marks the drop zone.

Wound round the cord, a strip of map in a plastic sleeve, with a pencil line from here to {next}.` },
      { form: 'journal', at: ['camp', 'cabin', 'ranger', 'hamlet'], title: 'Waterproof notebook', by: '{full}, {country}',
        text: `Day 6. Marked the DZ, lit it, nobody came. The plane went over on schedule two nights later and put Hollis's team down thirty k south. Somebody changed the plan and didn't tell the pathfinder. Classic.

Day 11. Rations short. I eat half and write the other half down, so it feels like a meal.

Day 15. The locals here are kind. They have no English and I have no Russian and we do fine with a stub of pencil. They say there's a stove at {next}.` },
      { form: 'journal', at: ['mine', 'gulag', 'logging', 'cabin'], title: 'Waterproof notebook, last page', by: '{full}',
        text: `Day forty-something. Stopped counting when the watch battery went.

Heard Brandt on the GHOST net last night. Not her voice, her fist, the way she sends. Somebody humming in Morse. I answered. Nothing back.

Leaving my kit here: spare mags, dressings, the plate. I won't need the plate where I'm going. I'm going to find my team.

If you're GHOST: hello. Don't let them tell you you're the first.` },
    ] },

  { key: 'cellar', title: 'Baba {dim}\'s cellar', who: 'f', pools: { pickle: ['cucumbers', 'cabbage', 'salted milk-caps', 'lingonberries'] },
    reward: { kind: 'cupboard', label: 'The cellar shelf', items: [['bandage', 2, 4], ['bottle', 1, 3], ['cloth', 2, 5], ['knife', 1, 1]], pick: 2 },
    steps: [
      { form: 'letter', at: ['hamlet', 'farm', 'town'], title: 'Letter to a granddaughter', by: '{short}, "Baba {dim}"', date: '{Wa} winter',
        text: `{daughter}, my little bird,

You'll be grown now. If you're reading this you came home, and the house is a mess, I know, I couldn't keep it with my hands the way they are.

The cellar isn't under this house. Your grandfather dug it somewhere the ground doesn't flood, God rest the stubborn man. Jars of {pickle}, the year you were born and the year after, lids waxed.

I drew you the way and left it with {neighbourF} at {next}, so no thief gets both papers.` },
      { form: 'note', at: ['farm', 'hamlet', 'cabin', 'town'], title: 'Map on the back of a calendar page', by: 'Baba {dim}, in ballpoint',
        text: `The front is May, from a year before the fall: a kitten in a felt boot.

On the back, pressed hard: a square with a chimney, labelled {next}. A well, with an arrow. "From the well forty steps to the birches, then where the fence was, twelve steps left. The hatch is under the rubbish so nobody finds it, don't be squeamish."

In the corner: "Grown-up steps, little bird. Not yours."` },
      { form: 'note', at: ['farm', 'hamlet', 'cabin', 'camp'], title: 'Card inside the cellar hatch', by: 'Baba {dim}',
        text: `If it's you, {daughter}, take it all.

If it isn't, take half and shut the hatch properly, the frost gets in.

Bandages and the iodine on the top shelf. The {pickle} on the left are the good ones. The ones on the right, I wouldn't.` },
    ] },

  { key: 'herd', title: 'The count', who: 'm', sur: 'herder',
    reward: { kind: 'crate', label: 'The brigade sled box', items: [['r308', 5, 12], ['knife', 1, 1], ['shells', 6, 12], ['cloth', 3, 6]], pick: 2 },
    steps: [
      { form: 'journal', at: ['herders', 'camp'], title: 'Brigade book, herd count', by: '{full}, brigade No. {n1}', date: '{Wa} winter',
        text: `Spring corral count: 412 head. Calves 61. Lost to wolves 9, to the bog 3, to the soldiers 14. They paid in cigarettes.

The vet from {town} never came for the ear tags. Marked them myself with a hot nail, my grandfather's mark, a notch and a slit.

The brigade moves to summer pasture past {next}. Mother won't ride the sled. She walks behind with her stick, like she did as a girl.` },
      { form: 'photo', at: ['herders', 'camp', 'fishing', 'airstrip'], title: 'A counting stick', by: 'Larch, cut with a knife',
        text: `A larch stick as long as a forearm, notched in fives. Hundreds of notches on one side, worn smooth with handling.

On the other side, fewer, cut deeper and fresher. Notches for people. Eleven. Then nine. A long gap, then three.

Tied to it with sinew, a cigarette paper: "Going to {next}. Herd scattered. I call them every morning. Some come."` },
      { form: 'journal', at: ['herders', 'weather', 'camp', 'cabin'], title: 'Brigade book, last page', by: '{full}', date: '{Wb} winter',
        text: `Count at {here}: 37 head. They come in at first light when I call, the old way, the sound my grandfather made.

Others come in too, at dusk. People who used to walk with the herd. They stand outside the firelight and make the same sound back at me. The reindeer aren't afraid of them. I've decided not to be.

The brigade's things are in the sled box. Knives, cartridges, Mother's needle case. I won't move again.` },
    ] },

  { key: 'pipe', title: 'Pressure zero', who: 'm',
    reward: { kind: 'toolbox', label: 'The shift tool chest', items: [['nails', 20, 50], ['scrap', 3, 8], ['shells', 6, 12], ['axe', 1, 1]], pick: 2 },
    steps: [
      { form: 'report', at: ['compressor', 'gas', 'warehouse'], title: 'Shift handover log', by: '{full}, shift operator', date: '{Wa} winter',
        text: `Line pressure: 0. Has been 0 since the second autumn. I write 0, sign it and hand over to myself.

Unit 2 bearing knocking. Nobody to fix it. Nobody to burn the gas either.

{friend} from the next station walked over yesterday, forty kilometres along the pipe. He says the pipe's the safest road on the peninsula, they don't climb. We're walking it together to {next}, where the spares were kept.` },
      { form: 'scrawl', at: ['garage', 'gas', 'logging', 'warehouse'], title: 'Chalk on a pipe support', by: 'Two hands, in chalk',
        text: `{dim} + {friend}, day 2. Feet wet. Pipe good.

(Smaller, below:) Spares store cleaned out. Someone with a lorry. Took the filters, left the vodka, so not locals.

(Below that:) On to {next}. {friend}'s cough is worse. Don't wait for us.` },
      { form: 'report', at: ['cabin', 'hamlet', 'compressor', 'camp'], title: 'Handover, last', by: '{short}', date: '{Wb} winter',
        text: `Handover to: whoever.

{friend} stayed at the 40 km valve. He asked me to let him. He's sitting on the pipe with his back to the wind, and he knows where he is, mostly.

The tool chest is here. Spanners, nails, the good wire brush, a box of twelve-bore my brother left. Use them to keep a door shut.

Line pressure: 0.` },
    ] },
];

// ── side lore: loose single pages ──
// ── the dog somebody left ──
export const DOG_NAMES = ['Belka', 'Naida', 'Dymka', 'Zhuchka', 'Taiga', 'Vyuga', 'Umka', 'Sonya'];
/** Found beside a stray, by whoever had her last. {dog} is her name; the rest as for any scrap. */
export const DOG_NOTES: { form: Form; title: string; by: string; text: string }[] = [
  { form: 'note', title: 'Tied to the fence with fishing line', by: '{full}',
    text: `Her name is {dog}. I can't take her on the boat, they count mouths.
She has slept inside our door all her life. A deep bark in bouts means somebody is coming up the road. If she starts screaming and doesn't stop, they are already in the house. Get up.
She hasn't been wrong yet. Please put a roof over her.` },
  { form: 'letter', title: 'For whoever finds {dog}', by: '{short}',
    text: `She won't walk with a stranger until there is a rope in it. Then she will, as far as a house. Once she decides it is hers you will not get her over the step again.
When she barks at the window and you've already seen what she sees, lay your hand on her head. She'll be quiet about the street for a minute. About indoors she will not be quiet for anybody.` },
  { form: 'journal', title: 'Page from a school exercise book', by: '{first}, {here}',
    text: `{dog} woke us again. Barked twice, waited, barked. Twenty minutes later there were three of them at the gate and Papa had the shutters up.
On Sunday it was the other noise, the high one, without a breath in it. One was in the pantry.
Papa says she is worth more than the rifle. Mama says she eats less.` },
  { form: 'note', title: 'Cardboard with a nail hole', by: 'A neighbour of {neighbourF}',
    text: `This is {dog}. She was {neighbourF}'s, and {neighbourF} is not coming back for her.
I tried to keep her but I have no house now, only the truck, and she howls in it. She is a house dog. Give her walls and she will mind them: barking when they come, and a noise you won't mistake when they get in.
Talk to her. She was talked to.` },
];

export const LORE: LoreT[] = [
  { key: 'graffiti', form: 'scrawl', at: ['town', 'garage', 'gas', 'store'], title: 'Spray paint on a garage door', by: 'Unsigned',
    text: `{daughter}: WE WENT TO {town}. MAMA

(Painted over in white. Then, under the white, at a child's height, in marker:) i came back. where` },
  { key: 'postcard', form: 'letter', at: ['town', 'hamlet', 'store', 'cabin'], title: 'Postcard from Norilsk', by: 'To {short}, from {friendF}',
    text: `Picture side: the smelter at night, all lit up. "Greetings from Norilsk!"

Back: Dear {first}, here at last, the flat is small but the heating is mad, we open the window in January. {friend} has a job on the furnace. Come in summer and bring the dog.

The postmark is from two years before the fall. It was pinned over a stove with a sewing needle, the corners gone soft from fingers.` },
  { key: 'ration', form: 'report', at: ['town', 'warehouse', 'police', 'store'], title: 'Ration card', by: 'Settlement council, {town}', date: '{Wa} winter',
    text: `RATION CARD No. {n3}. Holder: {full}. Dependants: {n1}.
Bread 300 g a day. Groats 1 kg a week. Salt as available. Fuel by queue.

On the back, a row of little squares, one purple stamp a week. The stamps stop in the eleventh week. The last square is filled in by hand, in pencil, a neat tick, as if somebody wanted the card to look finished.` },
  { key: 'homework', form: 'note', at: ['town', 'hamlet', 'camp'], title: 'Homework, Russian language', by: '{dim} {sur}, class 2',
    text: `Write five sentences about your family.

1. My family is me, Mama and Barsik.
2. Barsik is a cat but he counts.
3. Mama works at the clinic and comes home very late and smells of bleach.
4. Papa is in the army in the south and he will come back when the road opens.
5.

(The fifth line is empty. In red at the bottom: "Good. Finish at home. 4.")` },
  { key: 'receipt', form: 'note', at: ['store', 'gas'], title: 'Till receipt', by: 'Магазин {famRu}а [{fam}\'s store]', date: 'The week before',
    text: `Bread, white, 2. Milk 3.2%, 1. Batteries AA x8. Batteries AA x8. Batteries AA x8. Candles, all. Vodka 0.5, 1. Chocolate "Alyonka", 1.

Total 4,312 roubles. Cash.

On the back in biro: "the chocolate is for Sonya, don't you dare".` },
  { key: 'parish', form: 'note', at: ['hamlet', 'town'], title: 'Parish notice, nailed to a door', by: 'Church of St Nicholas, {town}', date: 'The first autumn',
    text: `Services suspended until further notice by order of the district.

Confession on request at the side door. Please knock and wait. Please do not come with a fever.

Bread on Sundays for those who need it, from the bakery's last flour. One loaf a household. God sees who takes two.

(Pencilled underneath:) Father, somebody knocked on the side door all night. Was that you inside?` },
  { key: 'freqs', form: 'scrawl', at: ['weather', 'radar', 'military', 'police'], title: 'Frequencies pencilled on a wall', by: 'Several hands',
    text: `4625 — the buzzer, still going
7.000 — nothing
14.150 — Dikson? once
21:00, STATION CHANNEL — the weather lady. Wind NW. ALWAYS.

(A line under it, then a later hand:) she hums now. why does she hum

(Later still, very small:) we hum too, after. it helps` },
  { key: 'texts', form: 'note', at: ['town', 'hamlet', 'cabin'], title: 'Text messages, copied by hand', by: '{short}', who: 'f',
    text: `The phones died in the second month. She kept writing the messages out on squared paper anyway, the way they'd look on a screen, with the time on the right.

Mum where are you the bus didnt come 18:04
Mum the neighbours left 18:31
Its ok I made pasta 20:15
Can you just put one tick so I know you saw it 23:58

Under the last one, two small ticks, in a different pen.` },
  { key: 'paper', form: 'report', at: ['town', 'store', 'police'], title: 'Front page, "Taimyr" weekly', by: '{town} edition', date: 'The first week',
    text: `SITUATION UNDER CONTROL, SAYS GOVERNOR.

Below the fold: Flu season early this year, clinic asks residents to stay home. Ice road to open on schedule. Reindeer race postponed.

Someone has circled the date and written beside it in ballpoint: three days. He had three days.` },
  { key: 'kitchen', form: 'letter', at: ['hamlet', 'farm', 'cabin'], title: 'Note on a kitchen table', by: '{first}, to {husband}', who: 'f',
    text: `{husband},

Soup's on the stove, warm it, don't boil it. Cow's milked. I've gone to {town} to see about Mama.

If I'm not back by Thursday, feed the cow, don't come after me, and for God's sake don't let your brother talk you into the boat.

Your {dim}` },
  { key: 'dog', form: 'note', at: ['town', 'hamlet', 'store', 'gas'], title: 'Notice on a lamp post', by: '{short}', pools: { dog: ['Belka', 'Snezhok', 'Druzhok', 'Kashtanka'] },
    text: `LOST DOG. White, one black ear, answers to {dog}. Very friendly, follows anyone.

Reward: 2 tins of stew.

{short}, flat 4, Lenina 12.

(Pencilled underneath, another hand:) Saw her at {here} with a man who walks barefoot. She looked fed.` },
  { key: 'patient', form: 'report', at: ['clinic'], title: 'Patient card', by: 'Поликлиника [Clinic], {town}', who: 'f', date: 'The first weeks',
    text: `Patient: {full}. Complaint: fever 38.9, headache, "hears things".
Treatment: paracetamol, rest, isolation.

Day 2: fever down. Patient says she can hear her neighbours thinking. Neurology referral (none available).

Day 4: lucid, polite, restrained at her own request. Asks us to write down that she is still here. Written down: still here.` },
  { key: 'sentry', form: 'report', at: ['military', 'radar', 'airstrip'], title: 'Sentry log', by: 'Post No. {n1}, Junior Sergeant {short}', who: 'm', date: '{Wa} winter',
    text: `02:00. Quiet.
02:30. Something walking the wire outside, slowly. Did not challenge.
03:00. It stopped at the gate and gave the password. Last week's password.
03:10. Did not open. It kept saying it. Politely.
04:00. Relief hasn't come. Relief was Private {nsur}, who knew last week's password.` },
  { key: 'tally', form: 'scrawl', at: ['mine'], title: 'Tag board in the lamp room', by: 'Brass tags and chalk',
    text: `Brass tags on hooks, one per miner. On the hook means up, off the hook means down.

Forty hooks. Six tags on them.

Chalked across the board, {Wa} winter: DO NOT SEND THE CAGE DOWN AT NIGHT. THEY KNOCK IN SHIFTS.` },
  { key: 'bunk', form: 'scrawl', at: ['gulag'], title: 'Names cut into a bunk board', by: 'Many hands',
    text: `Old names, cut deep with nails, with dates from the 1950s: Isaev, 1951. Kuchma, ten years. "Mama, I'm alive."

Under them, newer, in ballpoint, the same kind of list: {sur}, {Wa} winter. The {nsur}s and kids. "Mama, we're alive."

People came here because the walls were thick.` },
  { key: 'felling', form: 'report', at: ['logging'], title: 'Work order', by: 'Лесопункт [Logging camp], foreman {short}',
    text: `Felling plan: block 14, larch, 600 cubic metres.
Felled: 0. Crew: {n1} of 22.

Crane fuel siphoned. Whoever did it brought the canister back rinsed, which I respect.

Next shift: chain the saws at night. Not for thieves. The ones from the village come and stand by them as if they want to work.` },
  { key: 'reserve', form: 'note', at: ['ranger', 'cabin'], title: 'Reserve notice', by: 'Taimyrsky Nature Reserve',
    text: `NOTICE. Hunting wild reindeer without a licence is prohibited. Fine up to 500,000 roubles.
Licence desk: closed.

(Across it in marker:) Ranger {sur} has gone to look for the Putorana herd. Help yourself to the stove. Leave wood.` },
  { key: 'synop', form: 'report', at: ['weather'], title: 'Observation sheet', by: 'Station observer {short}', date: '{Wb} winter',
    text: `21:00 local. Wind NW 8 m/s. Visibility 2 km in blowing snow. Pressure 1012, falling. Stratus, eight eighths.

We send ours to Taymyr-4 and she reads them out with hers. Keeps the network honest, she says.

No acknowledgement from Taymyr-4 for nine days now. She's still on air, though. Same forecast every night. Someone should tell her the wind's changed.` },
  { key: 'board', form: 'scrawl', at: ['airstrip'], title: 'Chalk board in the terminal hut', by: 'Several hands',
    text: `ARRIVALS: NORILSK cancelled. KRASNOYARSK cancelled. DUDINKA cancelled.

DEPARTURES: scrubbed out and rewritten in different hands, over and over: "WHEN?" "SOON" "WHO SAID" "THE DIRECTORATE" "WHO IS THAT"` },
  { key: 'catch', form: 'scrawl', at: ['pier', 'fishing'], title: 'Catch tally on a fish box', by: 'Knife marks and pencil',
    text: `Char 6, char 4, whitefish 11, nelma 1 (!!), char 2.

Then the tally stops and someone has written: net came up with a boot in it. Not empty.

Moving the nets downstream.` },
  { key: 'placard', form: 'note', at: ['compressor', 'gas'], title: 'Safety placard', by: 'Gazprom, enamel',
    text: `GAS HAZARD. NO SMOKING. NO OPEN FLAME. NO MOBILE PHONES.

Someone has crossed out the last line with one tidy stroke and written: "No mobile phones. Ha."

Under it, later, smaller: "I miss my phone. I miss the little noise it made."` },
  { key: 'chum', form: 'scrawl', at: ['herders'], title: 'Board inside a chum', by: 'In Dolgan, with Russian underneath', sur: 'herder',
    text: `Guests welcome. The fire is in the middle. Don't step over the hearth. Don't whistle after dark, it calls them.

(A newer line, in the Russian only:) They are ours too. Don't shoot near the chum. – the {fam}s` },
  { key: 'wanted', form: 'report', at: ['police'], title: 'Wanted board', by: 'Ministry of Internal Affairs, {town} district',
    text: `WANTED FOR QUESTIONING. Twelve photographs.

Across every face, in red marker, the same word: FOUND. Written one at a time, in different weeks, going by the marker running dry.

The last face has a question mark.` },
  { key: 'prices', form: 'note', at: ['store'], title: 'Price board', by: 'Cardboard, felt-tip',
    text: `Prices from the day before, neat: bread 54, milk 89, sugar 120.

Crossed out, and under it in a shakier hand: bread, 2 cartridges. Sugar, ask. Batteries, no. Medicine, no. Don't ask about medicine.` },
  { key: 'jobcard', form: 'report', at: ['garage'], title: 'Job card', by: 'Гараж {famRu}а [{fam}\'s garage]',
    text: `Vehicle: UAZ-452 "loaf", grey. Owner: {short}. Fault: starter, brakes pull left.
Work done: starter replaced. Brakes "later".
Customer told: don't take her far.

(Stapled to the back, a note from the owner:) Took her anyway. Had to. I'll pay. Sorry about the brakes, I know what you said.` },
  { key: 'drawing', form: 'photo', at: ['hamlet', 'town', 'camp'], title: 'Drawing pinned to a wall', by: 'Felt-tip on squared paper',
    text: `A house, a sun, a row of stick people holding hands, very tall and thin, their mouths round O's. Written above them, in capitals: SINGING.

In the house, at the window, a small figure, smiling. Labelled "me".

On the back, an adult's hand: "{dim}, age 6. Asked if she could go out and sing with them. Told her when it's warmer."` },
  { key: 'visitors', form: 'journal', at: ['cabin', 'ranger', 'fishing'], title: 'Visitors\' book, hunting cabin', by: 'Several hands',
    text: `{Wa} winter. {short} and son. Two nights. Left matches and 2 kg buckwheat. Thanks for the stove.

Later: no name. Took the buckwheat. Left a knife, a good one.

{Wb} winter. Nobody's signed for a year. I'm signing so the book doesn't think it's on its own. – {first}` },
  { key: 'milk', form: 'note', at: ['farm'], title: 'Milk yield chart', by: 'Хутор {famRu}а [{fam} farm]',
    text: `Cows down the side: Zorka, Burenka, Mashka, Lastochka. Litres per day across.

The numbers fall away over one winter. Then the names are crossed out one by one, all but the last.

A new line in different ink: "Lastochka calved. A heifer. Called her Spring."` },
  { key: 'wedding', form: 'letter', at: ['hamlet', 'town'], title: 'Wedding invitation', by: 'House of Culture, {town}', date: 'The second winter',
    text: `You are invited to the wedding of {daughterFull} and {sonFull}. Saturday, House of Culture. Dancing. Bring a chair.

Across the card in pen: "Did it anyway, in the kitchen, eleven of us. {friendF} played the accordion. Nobody got sick that night."` },
  { key: 'leaflet', form: 'report', at: ['town', 'military', 'airstrip', 'hamlet'], title: 'Leaflet, dropped from the air', by: 'Directorate of the Surviving Nations', date: '{Wb} winter',
    text: `Printed in six languages. Russian is third.

"SURVIVORS: stay where you are. The Directorate is coming. Mark your roof with a white cross. Do not approach infected persons. They are not who they were."

On the back, in pencil: "Yes they are. That's the trouble."` },
  { key: 'hide', form: 'note', at: ['camp', 'hamlet', 'town'], title: 'Rules for hide-and-seek', by: '{dim} and {friend}, in crayon',
    text: `RULES
1. No hiding in the cellar (Mama says).
2. Count to a hundred OUT LOUD.
3. No hiding past the shed.
4. If you hear humming you stop and come in. Then the game is over and nobody won.` },
  { key: 'lorry', form: 'journal', at: ['gas', 'garage', 'warehouse'], title: 'Driver\'s log', by: '{full}, driver', who: 'm', date: 'The first week',
    text: `Dudinka to {town}. Load: diesel, 18 tonnes. Left 06:10.

09:40. Police closing the bridge. Told to turn back. No room to turn a tanker. Sat here.

13:00. Police gone. Bridge open. Nobody on it. Nobody on anything.

The diesel's still in the tank if anybody has a use for it. I've kept a bucket for the stove.` },
  { key: 'days', form: 'scrawl', at: ['cabin', 'hamlet', 'police', 'warehouse'], title: 'Days scratched beside a door', by: 'Scratched with a nail',
    text: `Rows of five-bar gates from the floor to waist height. Several hundred.

At the end, a name with an arrow pointing out of the door: {first} → {town}.

The arrow has been gone over and over until it's a groove.` },
  { key: 'prayer', form: 'note', at: ['hamlet', 'town', 'cabin'], title: 'Names on the back of an icon card', by: 'In pencil',
    text: `To pray for: Mama. Papa. {brother}. Baba Zina. The {nsur}s. Everyone at the school. Everyone in {town}.

The ones outside.

(That last line has been written, crossed out, and written again underneath.)` },
];

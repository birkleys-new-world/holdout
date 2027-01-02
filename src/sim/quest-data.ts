// Every word, number and reward of the quests (quests.ts is the rules). Writing rules: docs/story/STORY.md.
// {next} and {here} in a page are the names of places, filled in when the world is made.
import type { Bill } from './builds.ts';
import type { ItemId } from './items.ts';
import type { GunId } from './config.ts';
import type { PoiKind } from './worldgen.ts';
import type { Doc } from './story.ts';
import type { SideId } from './quests.ts';

/** All distances in metres. wake: a player this near the Butcher and it is there. territory: past this from its lair it gives up (kept inside one path field, 48 m).
 *  rings: how wide the map ring is after one and after two kills looked at. look, work: seconds of E. noise: how far the repair is heard. */
export const QUEST = {
  look: 1.2, work: 7, noise: 40, parts: { battery: 1, scrap: 4 } as Bill,
  butcher: { wake: 46 /* as near as anything else wakes (stream.ts), so the ground under it is solid */, territory: 44, far: 180, kill: [70, 120] as [number, number], rings: [210, 90] },
};

export const MAIN = { name: 'The Weights', goal: 'Find the stolen AI’s weights.', nothing: 'Nothing new to follow yet. Carry on, more turns up as the days pass', over: 'You answered. This story is told' };
/** The main quest, in order. id: the page that completes the step ('' : any first-act page; 'weights', 'end': the choice and the radio). */
export const MAIN_STEPS: { id: string; now: string; done: string }[] = [
  { id: '', now: 'Find out what happened here. Read what people left behind', done: 'Found out what happened here' },
  { id: 'hollis1', now: 'Find the trail of the first Ghost team', done: 'Found the first Ghost team’s trail' },
  { id: 'lev1', now: 'Learn who took the weights', done: 'Learned who took the weights' },
  { id: 'log9', now: 'Find the source of the signal', done: 'Found the source of the signal' },
  { id: 'lev3', now: 'Hear the last tape', done: 'Heard the last tape' },
  { id: 'drive', now: 'Find the drive', done: 'Found the drive' },
  { id: 'weights', now: 'Decide what becomes of the drive', done: 'Decided what becomes of it' },
  { id: 'mast', now: 'Go to the mast', done: 'Went to the mast' },
  { id: 'end', now: 'Answer on any radio', done: 'Answered' },
];

export const SIDE: Record<SideId, { name: string; goal: string; reward: string; warn: string; /** what the voice on the radio says */ radio: string; done: string }> = {
  scientist: { name: 'The Doctor’s Notes', goal: 'Follow a dead doctor’s notes to the last page.', reward: 'How to make first aid kits and painkillers', warn: '',
    radio: 'A woman’s voice, an old recording: “If anyone finds my notes, please read them in order. There is a recipe at the end”', done: 'You have her recipes' },
  butcher: { name: 'The Butcher', goal: 'Find the Butcher’s lair and kill it.', reward: 'How to make body armour, and what it was carrying', warn: 'It is very strong. Go rested and armed, and not alone',
    radio: 'A man, whispering: “Don’t cut through there. It is bigger than a door. It leaves what it catches lying where it falls”', done: 'The Butcher is dead' },
  ghost: { name: 'Silent Team', goal: 'Find out what happened to the Ghost team that stopped answering.', reward: 'How to make a suppressor, and their gear', warn: '',
    radio: 'Directorate traffic: “GHOST-4, respond. GHOST-4, your last position was your camp. Respond”', done: 'You know what happened to GHOST-4' },
  mast: { name: 'Dead Mast', goal: 'Repair the broken radio mast.', reward: 'Every place around here on your map', warn: 'The work is noisy',
    radio: 'Through the static, a recorded voice: “Relay mast offline. Maintenance required. One battery, cable and fittings”', done: 'The mast is working' },
};

/** What looking at a thing says. */
export const LOOK = {
  kill: ['An elk, opened from neck to hip. Nothing has eaten it', 'Another elk, folded the wrong way. The crate beside it was stamped flat in one step', 'A bull elk, antlers snapped off. It was running when it was caught. Drag marks lead away'],
  prints: 'Prints longer than your forearm, pressed deep. They lead somewhere',
  lair: 'Bones, boots and a mattress of torn coats. This is where it sleeps',
  camp: 'The tent is down, two packs still beside it. The fire has been out for months. Someone left notes',
  parts: 'You need a battery and 4 scrap in your pack', fitted: 'The light on the control box turns green',
};

/** Gear in the boxes. gun with its spare ammunition, then the rest. */
export const LOOT: Record<'butcher' | 'ghost', { guns: GunId[]; items: [ItemId, number][] }> = {
  butcher: { guns: ['ak', 'carbine', 'lmg'], items: [['medkit', 1], ['pills', 2], ['frag', 2], ['plate', 3], ['shells', 10], ['akMag', 2], ['rifleMag', 2]] },
  ghost: { guns: ['carbine'], items: [['suppressor', 1], ['rifleMag', 3], ['medkit', 1], ['frag', 2], ['battery', 1], ['bandage', 3]] },
};

/** Where pages and places may go, best first. */
export const AT: Record<'scientist' | 'camp' | 'mast' | 'lair', PoiKind[]> = {
  scientist: ['clinic', 'hospital', 'weather', 'ranger', 'cabin', 'hamlet', 'store', 'farm', 'warehouse', 'gas'],
  camp: ['camp', 'ranger', 'cabin', 'logging', 'herders', 'mine', 'fishing'],
  mast: ['radar', 'weather', 'military', 'airstrip', 'compressor', 'ranger', 'mine'],
  lair: ['logging', 'mine', 'farm', 'herders', 'gulag', 'camp', 'cabin', 'fishing'],
};

type Page = Pick<Doc, 'id' | 'form' | 'title' | 'by' | 'date' | 'text'>;
const side = (q: SideId) => ({ q: `quest-${q}`, title: SIDE[q].name });
const page = (q: SideId, k: number, list: Page[]): Doc => ({ ...list[k], act: 0, at: [], side: side(q), needs: k ? [list[k - 1].id] : undefined, hidden: k === 0 || undefined });

const SCI: Page[] = [
  { id: 'qsci0', form: 'journal', title: 'Field notes, first page', by: 'Доктор И. Лаптева [Dr. I. Lapteva], pharmacologist', date: 'Year 2, October', text: `We were sent to count the sick. There were four of us and a freezer. Now there is me, and the freezer has been a cupboard since August.

Old Mrs. Orlova bit her husband on Sunday. On Monday she asked for her glasses. She could not say the word, so she drew two circles on the wall.

They hurt. I am sure of it now. I am going to find out how much, and what helps. I have taken the ampoules and the scales to {next}.` },
  { id: 'qsci1', form: 'journal', title: 'Field notes, the scales', by: 'Dr. I. Lapteva', date: 'Year 2, December', text: `Willow bark, boiled down, then the white residue dried on a saucer. I weigh it against a kopek coin because the small weights are lost.

Mrs. Orlova took half a coin in bread. She slept lying down for the first time since autumn. Her husband cried in the corridor where she could not see.

My hands are not good. I bit my own cheek in the night. The rest of the work is at {next}.` },
  { id: 'qsci2', form: 'note', title: 'Both recipes', by: 'Dr. I. Lapteva. Large letters, pressed hard', date: 'Year 3, January', text: `FIRST AID. Boil the cloth. Boil it again. Clean spirit in the bottle, not water. Pack the wound, then press and count to three hundred.

PAIN. Bark, one full bottle. Simmer a day. Dry it. Half a coin, never a whole one.

Mr. Orlov, if it is you reading: give me the half coin at nine. I will hold still. I have practised.` },
];

const GHOST: Page[] = [
  { id: 'qgst0', form: 'journal', title: 'Notebook in a mess tin', by: 'Sgt. Dana Ruiz, GHOST-4', date: 'Last winter', text: `Day 6. Radio still answers with our own call sign and nothing else.

Novak built a suppressor out of a fuel filter and a length of curtain rail. He is unbearably pleased. It works.

Day 9. Something walked round the tents at night and stopped at each one. Tanabe says it was counting. We are moving the kit to the treeline before dark. If I am not back for this tin, go that way.` },
  { id: 'qgst1', form: 'letter', title: 'Wrapped in a map case', by: 'Sgt. Dana Ruiz, GHOST-4', date: 'Last winter', text: `Novak was bitten on day 10. This morning he made tea for three, set out the cups, and stood waiting for us to take them. I took mine.

Tanabe and I are walking him south, slowly. He will not carry a weapon, so I am leaving it all here. The box is under the snow beside you. His drawing of the filter is folded in the lid. Make your own. He would like that.

Do not shoot the tall one in the orange scarf.` },
];

export const PAGES: Record<'scientist' | 'ghost', Doc[]> = { scientist: SCI.map((_, k) => page('scientist', k, SCI)), ghost: GHOST.map((_, k) => page('ghost', k, GHOST)) };

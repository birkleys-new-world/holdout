// The dev tools panel. Everything on it comes from the lists below: the handy ones on top, the rest in sections that fold.
// To add a tool, add a button to a section; the search finds it by itself. What each one does is in src/sim/dev.ts.
import { TIERS, WEAPONS, type Tier } from '../sim/config.ts';
import { ITEMS, type ItemId } from '../sim/items.ts';
import { KINDS, MISSION, MISSIONS } from '../sim/missions.ts';
import type { DevOp } from '../sim/dev.ts';
import type { Cmd } from '../sim/player.ts';
import type { Sim } from '../sim/sim.ts';
import { score, settings } from '../settings.ts';
import { SIDES } from '../sim/quests.ts';
import { SIDE_NAMES } from './questlog.ts';

interface Tool { t: string; /** simulation command, or with `local` something main.ts does on this computer only */ op: string; a?: string | number; b?: number | string; local?: boolean; /** lit while this is on */ on?: keyof Sim['dev'] }
const TIER_LIST = Object.entries(TIERS).map(([t, name]) => [+t as Tier, name] as const);
const T = (t: string, op: DevOp, a?: string | number, b?: number | string): Tool => ({ t, op, a, b });
const flip = (t: string, op: keyof Sim['dev'] & DevOp): Tool => ({ t, op, on: op });
const here = (t: string, op: string): Tool => ({ t, op, local: true });
const B = (t: string, op: string, a?: number) => T(t, op as DevOp, a);

const gore = (t: string, a: string, b?: number) => T(t, 'gore', a, b);
const TOGGLES = [flip('God mode', 'god'), flip('Unlimited stamina', 'stamina'), flip('Unlimited weight', 'weight'), flip('Endless ammo', 'ammo'), flip('Zombies ignore you', 'ghost')];
const HANDY = [T('Heal', 'heal'), T('Full kit', 'kit'), T('Kill all zombies', 'killAll'), T('Skip to night', 'dusk'), T('Skip to next day', 'dawn')];
/** Pick one of several: lit on the one in use. */
const DIALS: [string, 'speed' | 'build' | 'clock', [string, number][]][] = [
  ['Player speed', 'speed', [['1×', 1], ['1.5×', 1.5], ['2×', 2], ['3×', 3]]],
  ['Build speed', 'build', [['1×', 1], ['3×', 3], ['Instant', 1000]]],
  ['Clock', 'clock', [['Frozen', 0], ['1×', 1], ['6×', 6]]],
];

interface Section { name: string; words?: string; note?: string; groups: [string, Tool[]][] }
const SECTIONS: Section[] = [
  { name: 'Time and nights', words: 'dusk dawn census count racket noise roam zombies dead', note: '"Start the night now" also starts a night over. The count shows how many are awake, waiting within 150 m, and walking in.', groups: [
    ['', [T('+1 minute', 'addTime', 60), T('Just before night', 'dusk'), T('Start the night now', 'night'), T('Next morning', 'dawn')]],
    ['The dead out there', [T('Count them', 'census'), T('Loud noise here', 'racket'), T('Send the nearest to me', 'roam')]],
    ['Weather', [T('Automatic', 'weather', 'none'), T('Clear', 'weather', 'clear'), T('Rain', 'weather', 'rain'), T('Storm', 'weather', 'storm'), T('Fog', 'weather', 'fog'), T('Wind', 'weather', 'wind'), T('Snow', 'weather', 'snow'), T('Blizzard', 'weather', 'blizzard')]]] },
  { name: 'Water and wildlife', words: 'river lake wade birds crows deer animals dog husky base', note: 'Rivers run through some map columns: the buttons build the land if need be.', groups: [
    ['Go to the river', [T('Bank', 'water', 'bank'), T('Shallows', 'water', 'shallow'), T('Deep middle', 'water', 'deep')]],
    ['Animals', [T('Crows ahead', 'wild', 'birds'), T('Deer ahead', 'wild', 'deer'), T('3 deer ahead', 'wild', 'deer', 3), T('Go to an animal', 'wild', 'goto')]],
    ['Base dog', [T('Stray ahead', 'dog', 'stray'), T('Settle one in this house', 'dog', 'home'), T('Dead coming to its house', 'dog', 'near'), T('Walker inside the house', 'dog', 'inside'), T('Kill the dog', 'dog', 'kill'), T('Go to a stray', 'dog', 'goto')]]] },
  { name: 'Zombies', words: 'spawn', groups: [
    ['Coming for you', [T('10 walkers', 'spawn', 'walker', 10), T('5 runners', 'spawn', 'runner', 5), T('3 crawlers', 'spawn', 'crawler', 3), T('Armoured', 'spawn', 'armored', 1), T('Screamer', 'spawn', 'screamer', 1), T('Brute', 'spawn', 'brute', 1)]],
    ['Haven\'t noticed you', [T('3 walkers', 'calm', 'walker', 3), T('Runner', 'calm', 'runner', 1), T('2 crawlers', 'calm', 'crawler', 2), T('Armoured', 'calm', 'armored', 1), T('Screamer', 'calm', 'screamer', 1), T('Brute', 'calm', 'brute', 1)]]] },
  { name: 'Blood and bodies', words: 'gore scent smell corpse', groups: [
    ['Make', [gore('Shot body ahead', 'kill', 1), gore('Six shot bodies', 'kill', 6), gore('Quiet kill', 'quiet', 1), gore('Six quiet kills', 'quiet', 6), gore('Pile of bodies', 'pile')]],
    ['Do', [gore('Drag nearest', 'haul'), gore('Burn nearest', 'burn'), gore('Idle zombies nearby', 'sniff', 6), gore('Show a reason', 'why')]],
    ['Tidy', [gore('Wash it all away', 'wash'), gore('Age by a minute', 'age', 60), gore('Clear all', 'clear')]],
    ['Look', [here('Show how far it smells', 'reek')]]] },
  { name: 'Guns', words: 'weapons ammo', groups: [
    ...TIER_LIST.map(([t, name]): [string, Tool[]] => [`${name}, with ammo`, WEAPONS.filter(w => w.tier === t).map(w => T(w.name, 'gun', w.id))]),
    ['Fit to the gun in hand', [T('Suppressor', 'fit', 'suppressor'), T('Red dot', 'fit', 'reddot'), T('Foregrip', 'fit', 'foregrip'), T('Weapon light', 'fit', 'gunlight'), T('Bigger magazine', 'fit', 'mag'), T('Everything', 'fit', 'all'), T('Take all off', 'fit', 'none'), T('Wear out suppressor', 'fit', 'worn')]],
    ['Jams and dirt', [T('Jam it', 'jam', 'stuck'), T('Double feed', 'jam', 'double'), T('Dud next round', 'jam', 'dud'), T('Clean', 'dirt', 0), T('Dirty', 'dirt', 50), T('Filthy', 'dirt', 100)]],
    ['Magazines', [T('Half-empty magazines', 'mags'), T('Mixed upgraded magazines', 'upmags')]]] },
  { name: 'Melee and inventory', note: 'V strikes, or shoves when you hold nothing.', groups: [
    ['Hold', [T('Knife', 'melee', 'knife'), T('Bat', 'melee', 'bat'), T('Machete', 'melee', 'machete'), T('Axe', 'melee', 'axe'), T('Nothing', 'melee', 'none')]],
    ['Fill up', [T('Fill the wheels', 'wheel'), T('Some of everything', 'stuff')]]] },
  { name: 'Characters', words: 'look clothes outfit body animation walk close up camera zombies prone aim gun hold hands sprint slow motion compare old new', note: 'Press Close-up camera first, then Movement demo: you jog, sprint, stop dead, turn back, sidestep and crouch by yourself. Aim and lie down demo does the same for aiming, sprinting, getting down, crawling and getting up; Slow motion shows how. Any movement key ends it. Armour and packs change your outline.', groups: [
    ['Look', [here('Close-up camera', 'closeup'), here('Movement demo', 'demo'), here('Aim and lie down demo', 'aimdemo'), here('Slow motion', 'slowmo'), T('Next gun in hand', 'wear', 'gun'), T('Next armour', 'wear', 'vest'), T('Next backpack', 'wear', 'pack'), here('Next outfit', 'outfit'), here('Random person', 'person')]],
    ['Stand in front of me', [T('One of every zombie', 'lineup'), T('Every walk, coming at me', 'lineup', 'walks'), T('A test friend', 'friend', 'leg'), T('Send friend away', 'friend', 'none')]]] },
  { name: 'Items', words: 'give', groups: [['', (Object.keys(ITEMS) as ItemId[]).filter(i => i !== 'gun').map(i => T(`${ITEMS[i].name}${ITEMS[i].stack > 1 ? ' ×5' : ''}`, 'item', i, ITEMS[i].stack > 1 ? 5 : 1))]] },
  { name: 'Loot by place', words: 'medicine guns container example surgical morphine antibiotics', note: 'Puts an opened box in front of you, filled as that place would. Press again for another.', groups: [
    ['Homes and the wild', [T('Farm', 'lootbox', 'farm'), T('Village', 'lootbox', 'rural'), T('Town house', 'lootbox', 'town'), T('Flat', 'lootbox', 'flat'), T('Nurse\'s flat', 'lootbox', 'nurseflat'), T('Gun vault flat', 'lootbox', 'vaultflat'), T('Holdout', 'lootbox', 'holdout'), T('Wild', 'lootbox', 'wild')]],
    ['Services', [T('Police', 'lootbox', 'police'), T('Army', 'lootbox', 'military'), T('Hospital', 'lootbox', 'hospital'), T('Clinic', 'lootbox', 'clinic'), T('Pharmacy', 'lootbox', 'pharmacy'), T('Fire station', 'lootbox', 'fire'), T('School', 'lootbox', 'school')]],
    ['Trade and work', [T('Hunting shop', 'lootbox', 'hunting'), T('Shop (DIY)', 'lootbox', 'shop'), T('Industry', 'lootbox', 'industry')]]] },
  { name: 'Injuries and friends', words: 'health hurt co-op', note: 'Tap E at a friend to help them along, Space to let go. When they help you, they walk where you steer.', groups: [
    ['Click again: hurt, broken, fine', [T('Head', 'injure', 'wHead'), T('Body', 'injure', 'wBody'), T('Left arm', 'injure', 'wArmL'), T('Right arm', 'injure', 'wArmR'), T('Left leg', 'injure', 'wLegL'), T('Right leg', 'injure', 'wLegR'), T('Bleeding', 'bleed'), T('Medical supplies', 'meds')]],
    ['Test friend (playing alone)', [T('Broken leg', 'friend', 'leg'), T('Both legs broken', 'friend', 'legs'), T('Friend helps you', 'friend', 'helper'), T('Send away', 'friend', 'none')]]] },
  { name: 'Building', words: 'base defences', groups: [['', [T('Building supplies', 'supplies'), T('Workbench', 'bench'), T('Fill generators', 'fuel')]]] },
  { name: 'Base and sleep', words: 'build storage loadout kit stash surgery stretcher injuries hurt tired sleep bed hammock nap visitors zombies homekit basecamp', note: '\"Furnish a base here\" puts a whole workshop into the building round you. Visitors walk to where you are, to test being woken.', groups: [
    ['Base', [B('Home kit: furniture and materials', 'homekit'), B('Furnish a base here', 'basecamp'), B('Hurt me', 'hurtme')]],
    ['Sleep', [B('Tired: awake 30 hours', 'tired', 30), B('Tired: awake 40 hours', 'tired', 40), B('Send visitors', 'visitors')]]] },
  { name: 'Buildings and rooms', words: 'furniture houses towns interiors loot hospital apartments flats locked keys school gym class fire station pole tower shutter mall shops escalator cinema food court above bird', note: 'Press a place again for the next one. Sofas, shelves and bathtubs never slide, beds and tables creep, chairs and crates move freely, stretchers and wheelchairs roll.', groups: [
    ['Go into the nearest', [T('House', 'place', 'house'), T('Cabin', 'place', 'cabin'), T('Store', 'place', 'store'), T('Police station', 'place', 'police'), T('Clinic', 'place', 'clinic'), T('Warehouse', 'place', 'warehouse'), T('Garage', 'place', 'garage'), T('Barn', 'place', 'barn'), T('Gas station', 'place', 'gas'), T('Barracks', 'place', 'barracks'), T('Hospital', 'place', 'hospital'), T('Apartments', 'place', 'apartments'), T('School', 'place', 'school'), T('Fire station', 'place', 'firestation'), T('Mall', 'place', 'mall')]],
    ['Around the mall (works from anywhere; press again for the next one)', [T('Front', 'place', 'mall:front', 1), T('Way in', 'place', 'mall:mallentry', 1), T('Big hall', 'place', 'mall:mallhall', 1), T('Escalator', 'place', 'mall:escalator', 1), T('Upstairs railing', 'place', 'mall:railing', 1), T('Food court', 'place', 'mall:foodcourt', 1), T('Supermarket', 'place', 'mall:market', 1), T('Hardware store', 'place', 'mall:diy', 1), T('Department store', 'place', 'mall:depart', 1), T('Clothes shop', 'place', 'mall:clothes', 1), T('Electronics', 'place', 'mall:electronics', 1), T('Pharmacy', 'place', 'mall:chemist', 1), T('Hunting shop', 'place', 'mall:hunting', 1), T('Nailed-up shop', 'place', 'mall:nailed', 1), T('Held-out shop', 'place', 'mall:heldshop', 1), T('Cinema', 'place', 'mall:cinema', 1), T('Security', 'place', 'mall:security', 1), T('Loading bay', 'place', 'mall:loading', 1), T('Stairwell', 'place', 'mall:stairs', 1), T('Roof', 'place', 'mall:roof', 1), T('Find a flyer for it', 'map', 'flyer'), here('View from above (next floor)', 'above')]],
    ['Around the hospital (press again for the next one)', [T('Front', 'place', 'hospital:front', 1), T('Reception', 'place', 'hospital:reception', 1), T('Emergency', 'place', 'hospital:er', 1), T('Corridor', 'place', 'hospital:hall', 1), T('Ward', 'place', 'hospital:beds', 1), T('Intensive care', 'place', 'hospital:icu', 1), T('Operating room', 'place', 'hospital:surgery', 1), T('Scanner', 'place', 'hospital:scan', 1), T('Lab', 'place', 'hospital:lab', 1), T('Medicine store', 'place', 'hospital:dispensary', 1), T('Morgue', 'place', 'hospital:morgue', 1), T('Stash on the top floor', 'place', 'hospital:stash', 1), T('Stairs', 'place', 'hospital:stairs', 1), T('Roof', 'place', 'hospital:roof', 1)]],
    ['Around the school (press again for the next one)', [T('Front', 'place', 'school:front', 1), T('Lobby', 'place', 'school:schoollobby', 1), T('Hallway', 'place', 'school:schoolhall', 1), T('Classroom', 'place', 'school:classroom', 1), T('Science lab', 'place', 'school:science', 1), T('Lunchroom', 'place', 'school:lunchroom', 1), T('Kitchen', 'place', 'school:bigkitchen', 1), T('Nurse', 'place', 'school:nurse', 1), T('Principal', 'place', 'school:principal', 1), T('Library', 'place', 'school:library', 1), T('Assembly hall', 'place', 'school:assembly', 1), T('Outside the gym', 'place', 'school:gym', 1), T('In the gym', 'place', 'school:shelter', 1), T('Sports field', 'place', 'school:field', 1), T('Stairs', 'place', 'school:stairs', 1), T('Roof', 'place', 'school:roof', 1)]],
    ['Around the fire station (press again for the next one)', [T('Front', 'place', 'firestation:front', 1), T('Garage', 'place', 'firestation:garage', 1), T('Truck hatch', 'place', 'firestation:hatch', 1), T('Gear room', 'place', 'firestation:gear', 1), T('Workshop', 'place', 'firestation:mechanics', 1), T('Dispatch', 'place', 'firestation:dispatch', 1), T('Bunks', 'place', 'firestation:bunks', 1), T('Lounge', 'place', 'firestation:lounge', 1), T('Fire pole', 'place', 'firestation:polehole', 1), T('Main roof', 'place', 'firestation:rooftop', 1), T('Top of the tower', 'place', 'firestation:roof', 1), T('Stairs', 'place', 'firestation:stairs', 1)]],
    ['Around the apartments (press again for the next one)', [T('Front', 'place', 'apartments:front', 1), T('Lobby', 'place', 'apartments:lobby', 1), T('Corridor', 'place', 'apartments:corridor', 1), T('Open flat', 'place', 'apartments:flat', 1), T('Locked flat', 'place', 'apartments:locked', 1), T('Nailed-up flat', 'place', 'apartments:nailed', 1), T('Barricaded flat', 'place', 'apartments:holdout', 1), T('Emptied flat', 'place', 'apartments:bare', 1), T('Caretaker', 'place', 'apartments:caretaker', 1), T('Bicycles', 'place', 'apartments:bikes', 1), T('Hoarder', 'place', 'apartments:hoard', 1), T('Piano', 'place', 'apartments:music', 1), T('Nursery', 'place', 'apartments:nursery', 1), T('Stairs', 'place', 'apartments:stairs', 1), T('Roof', 'place', 'apartments:roof', 1), T('Caretaker\'s keys', 'item', 'keys', 1), T('Vault flat door', 'place', 'apartments:vaultflat', 1), T('Vault room', 'place', 'apartments:vault', 1), T('Vault flat key', 'flatkey', 'vault'), T('Nurse\'s flat door', 'place', 'apartments:nurseflat', 1), T('Nurse\'s room', 'place', 'apartments:nursehome', 1), T('Nurse\'s flat key', 'flatkey', 'nurse'), T('Block clinic (some blocks)', 'place', 'apartments:blockclinic', 1)]],
    ['Put in front of me', [T('Bed', 'furniture', 'dbed'), T('Table', 'furniture', 'table'), T('Sofa', 'furniture', 'sofa'), T('Shelf', 'furniture', 'shelf'), T('Chair', 'furniture', 'chair'), T('Crate', 'furniture', 'crate'), T('Stretcher', 'furniture', 'gurney'), T('Wheelchair', 'furniture', 'wheelchair'), T('Hospital bed', 'furniture', 'hbed'), T('Pram', 'furniture', 'pram'), T('Bicycle', 'furniture', 'bike'), T('Piano', 'furniture', 'piano'), T('Shopping cart', 'furniture', 'trolley'), T('Mannequin', 'furniture', 'mannequin'), T('School desk', 'furniture', 'schooldesk'), T('Camp bed', 'furniture', 'campcot')]],
    ['This building', [T('Count what there is to search', 'boxes')]]] },
  { name: 'Upstairs', words: 'floors roof storey', note: 'Space at an upstairs window jumps out. It hurts, and more from the third floor. Hit stairs with V to break them. Grenades and fire open holes in floors.', groups: [
    ['Go to', [T('2-floor building', 'floor', 'two'), T('3-floor building', 'floor', 'three'), T('Flat roof', 'floor', 'roof'), T('Fire escape', 'floor', 'escape'), T('Up a floor', 'floor', 'up'), T('Down a floor', 'floor', 'down')]],
    ['Break', [T('Floor caves in ahead of you', 'floor', 'cave'), T('Cut a piece of floor loose', 'floor', 'loose'), T('Blow out the wall below', 'floor', 'wall'), T('Collapse the building', 'floor', 'fall')]],
    ['Nearest stairs', [T('Barricade', 'floor', 'block'), T('Break', 'floor', 'break'), T('Rebuild', 'floor', 'rebuild')]],
    ['Try it', [T('6 walkers come up the stairs', 'floor', 'stairs'), T('3 crawlers climb the walls', 'floor', 'crawl'), T('2 ropes', 'floor', 'rope')]]] },
  { name: 'Vehicles', words: 'car cars drive driving engine battery tire fuel', note: 'Tap E at a car that runs to get in, hold E for its trunk and repairs. "Player speed" makes cars faster too.', groups: [
    ['Bring a car to me', [T('Working car', 'car', 'good'), T('Broken car', 'car', 'broken'), T('Dead car', 'car', 'dead'), T('Parts for repairs', 'car', 'parts')]],
    ['Nearest car', [T('Get in', 'car', 'in'), T('Fix everything', 'car', 'fix'), T('Pop a tire', 'car', 'pop'), T('Fill the tank', 'car', 'fill'), T('Empty the tank', 'car', 'empty'), T('Break the glass', 'car', 'glass'), T('Damage it', 'car', 'hurt'), T('4 plates', 'car', 'plates')]],
    ['Try it', [T('15 walkers ahead', 'car', 'crowd'), T('6 walkers on my side', 'car', 'flank'), T('Pistol for the driver', 'gun', 'pistol'), T('AK-74M for a passenger', 'gun', 'carbine'), T('Friend gets in, or out', 'car', 'friend'), T('Go to a car on the road', 'car', 'go')]]] },
  { name: 'Fields and plants', words: 'corn wheat reeds grass hide hiding stealth farm flowers scarecrow', note: 'Zombies must be allowed to notice you, so turn off "Zombies ignore you" to try hiding. "Hidden" shows under your health while plants cover you.', groups: [
    ['Go to', [T('Corn', 'plants', 'corn'), T('Wheat', 'plants', 'wheat'), T('Reeds', 'plants', 'reeds'), T('Long grass', 'plants', 'grass')]],
    ['Grow around me', [T('Corn', 'plants', 'grow', 1), T('Wheat', 'plants', 'grow', 2), T('Reeds', 'plants', 'grow', 3), T('Long grass', 'plants', 'grow', 4)]],
    ['Hiding', [T('4 zombies hide near me', 'plants', 'lurk', 4), T('3 walkers chase me', 'plants', 'chase', 3), T('3 walkers that haven\'t noticed me', 'calm', 'walker', 3)]],
    ['Do to it', [T('Set light ahead of me', 'plants', 'burn'), T('Flatten around me', 'plants', 'press'), T('Machete', 'melee', 'machete'), T('Axe', 'melee', 'axe'), T('Working car', 'car', 'good')]],
    ['Find', [T('Scarecrow', 'plants', 'scarecrow'), T('Crashed tractor', 'plants', 'tractor'), T('Body with loot', 'plants', 'body')]],
    ['Grass and flowers', [here('Few', 'plantfew'), here('Some', 'plantsome'), here('All', 'plantall')]]] },
  ...!MISSION.on ? [] : [{ name: 'Missions', words: 'quest job radio strongbox medicine relay nest siren butcher', note: 'Normally: tap E at a radio to hear one, and again to take it. "Take on" skips that, whatever the day.', groups: [
    ['Take on', KINDS.map(k => T(MISSIONS[k].name, 'mission', k))],
    ['The one you have', [T('Go close to it', 'mission', 'near'), T('Go right to it', 'mission', 'go'), T('Go where it ends', 'mission', 'end'), T('Almost done', 'mission', 'almost'), T('Win it', 'mission', 'win'), T('Fail it', 'mission', 'fail'), T('Deadline in 6 seconds', 'mission', 'last'), T('Forget it', 'mission', 'none')]],
    ['Carry the crate with a test friend (playing alone)', [T('Friend takes the other end', 'friend', 'crate'), T('Friend leads', 'friend', 'lead'), T('Send away', 'friend', 'none')]],
    ['Try it', [T('Go to a radio with something new', 'mission', 'radio'), T('Butcher comes for you', 'spawn', 'butcher', 1), T('Working car', 'car', 'good')]]] }] satisfies Section[],
  { name: 'Quests', words: 'quest journal main side doctor notes butcher silent team ghost dead mast', note: 'J shows the log. Each side quest can be gone to, moved on a step or finished.', groups: [
    ['All', [T('Hear of all', 'quest', 'hear'), T('Take all', 'quest', 'take'), T('Reset', 'quest', 'reset'), T('Next main step', 'quest', 'main')]],
    ...SIDES.map((k): [string, Tool[]] => [SIDE_NAMES[k], [T('Go there', 'quest', k, 'go'), T('Next step', 'quest', k, 'next'), T('Finish', 'quest', k, 'win'), ...k === 'butcher' ? [T('Butcher at 60 health', 'quest', k, 'weak')] : []]])] },
  { name: 'Fire and explosions', words: 'burn blast grenade', groups: [
    ['Fire', [T('Start a fire', 'fire'), T('Nearest wooden wall', 'fire', 'wall'), T('Zombies alight', 'ignite'), T('Me alight', 'ignite', 'me'), T('6 molotovs', 'molotovs'), T('Put everything out', 'douse')]],
    ['Explosions', [T('Grenade blast ahead', 'boom', 'nade'), T('Fuel blast ahead', 'boom', 'fuel'), T('5 grenades', 'item', 'frag', 5)]],
    ['Cars and gas pumps', [T('Go to a car with fuel', 'car', 'go'), T('Go to gas pumps', 'car', 'pump'), T('Blow up the nearest', 'car', 'blow'), T('Set the nearest alight', 'car', 'burn'), T('Nearest smokes (4 s left)', 'car', 'smoke')]]] },
  { name: 'Map', words: 'markers signs explore reveal compass teleport', note: 'With the map open too, Shift-click on it to teleport there.', groups: [
    ['Explore', [T('Reveal map', 'reveal'), T('Add land all round', 'map', 'far'), T('Forget everything', 'map', 'blank')]],
    ['Hints', [T('Find a paper map', 'map', 'paper'), T('Go to an unread sign', 'map', 'sign')]],
    ['Marks', [T('Search nearest building', 'map', 'search'), T('Search 10 buildings', 'map', 'search', 10), T('One of every marker', 'map', 'marks')]],
    ['Look', [here('Side or middle', 'mapat'), here('See-through', 'mapsee')]]] },
  { name: 'World', words: 'teleport', groups: [['', [T('Supply drop', 'drop'), T('Go to nearest note', 'page')]]] },
  { name: 'Settings', words: 'sound graphics camera', groups: [
    ['Try', [here('Shake the screen', 'shake'), here('Gun kick', 'kick'), here('Bright flash', 'flash'), here('Play each sound group', 'sounds'), here('Frame rate counter', 'fps')]],
    ['Graphics', [here('Lowest', 'lowest'), here('Low', 'low'), here('Medium', 'medium'), here('High', 'high'), here('Ultra', 'ultra')]],
    ['', [here('Reset all settings', 'reset')]]] },
];

/** The buttons on top, as a section: only shown in search results, where the top is out of the way. */
const TOP: Section = { name: 'Handy', groups: [['', [...TOGGLES, ...HANDY, ...DIALS.flatMap(([n, op, l]) => l.map(([t, a]) => T(`${n}: ${t}`, op, a)))]]] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const button = (x: Tool) => `<button ${x.local ? 'data-local' : 'data-op'}="${x.op}"${x.a !== undefined ? ` data-a="${x.a}"` : ''}${x.b !== undefined ? ` data-b="${x.b}"` : ''}${x.on ? ` data-on="${x.on}"` : ''}>${esc(x.t)}</button>`;
const KEY = 'holdout.dev';

export class DevPanel {
  private el = document.getElementById('devpanel')!; private sim: Sim; private open: Set<string>; private q = '';
  constructor(sim: Sim, send: (c: Cmd) => void) {
    this.sim = sim; let l: unknown = null; try { l = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* start folded */ } this.open = new Set(Array.isArray(l) ? l : []);
    const { el } = this;
    el.innerHTML = `<header><b>Dev tools</b><button data-fold></button><input id="devfind" type="search" placeholder="Find a tool" autocomplete="off" spellcheck="false" aria-label="Find a tool"></header><div id="devtop"></div><div id="devlist"></div>`;
    el.querySelector('#devtop')!.innerHTML = `<div class="tools">${TOGGLES.map(button).join('')}</div>${DIALS.map(([n, op, l]) => `<div class="dial"><span>${n}</span><span class="seg">${l.map(([t, a]) => button(T(t, op, a))).join('')}</span></div>`).join('')}<div class="dial"><span>Day</span><span class="seg"><button data-op="setDay" id="dminus" aria-label="Day before">−</button><b id="devday"></b><button data-op="setDay" id="dplus" aria-label="Day after">+</button></span></div><div class="tools">${HANDY.map(button).join('')}</div>`;
    // Keep the mouse from leaving a button or section focused, or Space would press it again in the middle of a fight.
    el.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button, summary')) e.preventDefault(); });
    el.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-op]'); if (!b || e.button) return;
      e.preventDefault(); const v = b.dataset.a; send({ c: 'dev', op: b.dataset.op as DevOp, a: v === undefined ? undefined : isNaN(+v) ? v : +v, b: b.dataset.b ? (isNaN(+b.dataset.b) ? b.dataset.b : +b.dataset.b) as number : undefined }); // a quest step is a word
    });
    el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-fold]')) { this.open = new Set(this.open.size ? [] : SECTIONS.map(s => s.name)); this.save(); this.draw(); } });
    el.addEventListener('toggle', e => { const d = e.target as HTMLDetailsElement; if (this.q || !d.dataset.name) return; if (d.open) this.open.add(d.dataset.name); else this.open.delete(d.dataset.name); this.save(); this.label(); }, true);
    el.addEventListener('change', e => { const s = e.target as HTMLSelectElement; if (s.id !== 'tp') return; const p = sim.map.pois[+s.value]; if (s.value && p) send({ c: 'dev', op: 'tp', a: p.x, b: p.z }); s.value = ''; s.blur(); });
    const f = el.querySelector<HTMLInputElement>('#devfind')!;
    f.addEventListener('input', () => { this.q = f.value.trim(); this.draw(); });
    f.addEventListener('keydown', e => { if (e.code !== 'Escape') return; e.preventDefault(); e.stopPropagation(); f.value = this.q = ''; f.blur(); this.draw(); });
    this.draw();
  }
  private save() { try { localStorage.setItem(KEY, JSON.stringify([...this.open])); } catch { /* private window */ } }
  private label() { this.el.querySelector('[data-fold]')!.textContent = this.open.size ? 'Fold all' : 'Open all'; }
  /** The sections, or only what matches the search. */
  draw() {
    const { q, sim } = this, fits = (t: string, more: string) => !q || score(q, t, more) > 0; let out = '';
    for (const s of q ? [TOP, ...SECTIONS] : SECTIONS) {
      const all = !!q && score(q, s.name, s.words ?? '') >= 4, body = s.groups.map(([g, l]) => { const hit = all ? l : l.filter(x => fits(x.t, g)); return hit.length ? `${g ? `<h4>${esc(g)}</h4>` : ''}<div class="tools">${hit.map(button).join('')}</div>` : ''; }).join('');
      const tp = s.name === 'World' && (all || fits('Teleport to a place', 'go town')) ? `<div class="tools"><select id="tp" aria-label="Teleport to"><option value="">Teleport to…</option>${sim.map.pois.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>` : '';
      if (body || tp) out += `<details data-name="${esc(s.name)}"${q || this.open.has(s.name) ? ' open' : ''}><summary>${s.name}${s.name === 'World' ? `<small>seed ${sim.map.seed}</small>` : ''}</summary>${body}${tp}${s.note && !q ? `<p>${esc(settings.words(s.note))}</p>` : ''}</details>`;
    }
    this.el.querySelector('#devlist')!.innerHTML = out || (q ? `<p>No tool matches "${esc(q)}".</p>` : ''); this.el.classList.toggle('finding', !!q); this.label(); this.update();
  }
  /** Light up whatever is on. */
  update() {
    const { sim, el } = this, lit = (sel: string, f: (d: DOMStringMap) => boolean) => el.querySelectorAll<HTMLElement>(sel).forEach(b => b.classList.toggle('on', f(b.dataset)));
    lit('[data-on]', d => !!sim.dev[d.on as 'god']); for (const [, op] of DIALS) lit(`[data-op=${op}]`, d => +d.a! === sim.dev[op]);
    lit('[data-op=weather]', d => d.a === sim.dev.weather);
    lit('[data-local=fps]', () => settings.get('fps')); for (const q of ['lowest', 'low', 'medium', 'high', 'ultra']) lit(`[data-local=${q}]`, () => settings.get('quality') === q);
    const day = (id: string) => el.querySelector<HTMLElement>(id)!; day('#devday').textContent = String(sim.day); day('#dminus').dataset.a = String(sim.day - 1); day('#dplus').dataset.a = String(sim.day + 1);
  }
}

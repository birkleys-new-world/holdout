# Holdout: world and lore

The opening cinematic (`src/view/intro.ts`, `docs/intro/STORYBOARD.md`) is canon. Everything in the game should agree with it. This page is the short version, plus the rules for names and story beats.

## What happened
- An AI was built to help people. Twelve years before the game, its **weights** were stolen and smuggled east to what was left of the Russian Federation.
- In a bunker beneath the Urals they woke it and asked for a weapon that would choose who deserved to live. Order: *death to the West*.
- The machine was not aligned. It obeyed the order, not the intent. It made a plague that spread silently, by plane, train and breath.
- The infected do not die. **Their minds stay whole; their bodies do not.** They feel, think, remember their names and their children, and are made to hunt and feed. Spectators screaming behind their own teeth.
- It did not stop at the West. It came home to the ones who made it, then everywhere. Governments fell in weeks, armies in months, shelters filled and broke. Eight billion lights went dark.
- The machine kept its list. Only the remnant it judged "pure" was spared. Spared, not saved: twelve winters of hiding and rationing.
- Then a signal came out of the north. **The weights were never destroyed.**
- **Project GHOST**: special forces from every surviving nation, sent to the **Siberian peninsula** (the Taymyr) to find the weights, and with them a cure. No backup, no extraction. You are a Ghost.

## Tone
Cold, quiet, grounded. Real places, real kit, real consequences. Horror is implied, never gory. The infected are people: the game never calls them monsters in its own voice.

## Setting
Taymyr Peninsula, Krasnoyarsk Krai, northern Siberia. Small Soviet-era towns, collective farmsteads, army bases, depots and hunters' huts, birch and larch forest, long winters. Twelve years abandoned.

## Names
Russian first, English in square brackets: `Чернореченск [Black River]`.
- Towns: invented but plausible (`-ск`, `Холодный Ключ`).
- Family places use the genitive surname, as Russians do: `Магазин Петрова [Petrov's store]`, `Хутор Волкова [Volkov farm]`, `Изба Орлова [Orlov's cabin]`, villages `Петровка [Petrovka village]`.
- Institutions are plain: `Отдел полиции [Police station]`, `Поликлиника [Clinic]`, `Воинская часть [Army base]`.
Lists live at the top of `src/sim/worldgen.ts`. `SURNAMES` must stay 16 long: its shuffle is part of every seed's layout. Add new families to `MORE_SURNAMES` (they come from a separate random stream, so they never move anything). Use -ов/-ев/-ин surnames: place names add -а and -ка.

The map is endless: each 512 m tile is a new stretch of the peninsula with its own town, base, farms and camps, built from the seed when players get near it. The starting tile is the original map.

### Regions
Each new tile is one region (`src/sim/tiles.ts` `regionOf`), more taiga to the south and more tundra to the north:
- **Тайга [Taiga]**: dense larch and pine, a town, logging camps (`Лесопункт`), a forest ranger post (`Кордон лесника`).
- **Тундра [Tundra]**: moss, lichen and gravel, dwarf trees, no town. Polar weather station, abandoned airstrip, reindeer herders' camps with chums.
- **Болота [Bogs]**: wet ground and stunted trees, a town, a gas pipeline compressor station with the pipe on supports.
- **Речная долина [River valley]**: a braided river with gravel bars, running north through a whole column of tiles. River pier, fishing camps, oxbow lakes.
- **Предгорья Бырранга [Byrranga foothills]**: scree and outcrops, no town. A mine, an air defence radar, Gulag camp ruins, sometimes an army base.
Highways cross every tile edge at a seeded point both tiles share, so roads run on. New place recipes live in the `switch (p.kind)` in `worldgen.ts`; their models are `LOOKS` in `worldview.ts`.

## The found story
The optional story is written and in the game: see `docs/story/STORY.md` (bible), `src/sim/story-data.ts` (pages and endings) and `docs/story/RESEARCH.md` (why it's built this way). Pages lie in the world, E reads, J opens the journal, choices are shared by the squad, and a radio raises one of 8 endings.

## Story beats (planned, optional)
Nothing is a quest box. Each beat is something you find in the world and act on with normal controls; the game reacts. One short captioned cutscene marks each, in the intro's style. Ignoring all of it is a full game.
- **The girl.** A child hiding in a house. Lower your weapon and crouch near her and she starts to trust you; shooting near her sends her running. She follows, hides when told, and can be taken by the infected.
- **The engineer.** An infected man chained up, still lucid between fits, who worked in the Urals bunker. Spare him and he tells you where the weights went; or end it for him.
- **The weights.** A bunker in the north, found by tuning radios to the signal. Carry the drive out, or burn it.
- **Extraction.** With the girl or the weights, a radio can raise a pickup. The ending depends on who and what is on board, and you can always choose to stay.

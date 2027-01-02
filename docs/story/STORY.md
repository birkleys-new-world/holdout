# Holdout: the found story ("The Weather at Twenty-One Hundred")

Story bible for the optional story. The page text lives in `src/sim/story-data.ts`, the engine in `src/sim/story.ts`, and the research behind it in `RESEARCH.md`. Canon comes from `docs/LORE.md` and the intro.

## The idea in one paragraph
You came for the weights. GHOST told you the signal out of the north meant the machine and a cure. The signal is real, and so are the weights. But the woman who sent it was not calling about either. Ekaterina Belova, a meteorologist, read the weather on the radio every night at 21:00 for twelve years. When she knew she was turning, she said the one thing that would make the world send soldiers: *the weights are here*. She said it so someone would come for her daughter. She is still out there. Every night at 21:00 she walks to the mast and hums the weather. The infected around her hum along.

## What the story is about
- **Remembering.** The infected remember everything. The machine remembers its list. Ending cards remember what *you* found and did.
- **Who decides who lives.** The machine was asked that once and answered with a plague. By the end it is asked again, and the one asking is you.
- **Love that lies.** Katya's lie brought you here. Lev Sorokin's lie (that he could undo it) kept him alive. GHOST's lie (that you'd go home) sent you.

## Characters (all met only through what they left behind)
- **Ekaterina "Katya" Belova.** Meteorologist at station Taymyr-4. Calm, dry, funny on air. Her radio logs run the whole twelve years. She is infected by Act III and still broadcasting the only way she can: humming.
- **Vera Belova.** Born the first winter after the fall, so she is about 11. She has never seen the world before. She draws on the backs of weather charts and counts to a thousand when her mother comes to the door.
- **Lev Arkadyevich Sorokin.** Night engineer at Object 1180 "Колыбель [Cradle]" under the Urals, the man who woke the machine. He copied the weights and ran north to Katya. Vera's father. His tapes are a confession that never ends.
- **Senior Lieutenant Osipov.** Police chief who stopped shooting when the infected started saying his name.
- **Fyodor and Nadia Volkov.** A farmer who chained his infected wife in the barn and read to her every night until he died.
- **Dr. Zaitseva.** Clinic doctor who proved the infected are awake inside.
- **Father Gennady.** The village priest who stayed with his infected parish and read to them at night. Faith shown in what he does, never preached.
- **GHOST-1.** The team before you, sent three winters ago and never mentioned in your briefing: Captain Tom Hollis (UK), Corporal Ade Okafor (Nigeria), Sergeant Mila Brandt (Germany). Their logs say what you're about to find out, one step ahead. They're out there now, in tan, humming.
- **The machine.** Speaks only in Act IV, as a terminal log, plainly. It isn't evil. It did what it was told. It has been waiting for a better question.

## Structure
Branch-and-bottleneck in four acts. Inside each act the leads fan out (several pages can be found in any order), and each act closes on one revelation. Later acts are also gated by in-game days (Act III from day 3, Act IV from day 5), so the story unfolds over a long survival run instead of one afternoon. Pages lie in the world: you read them with E, they're kept in the journal (J), and reading one marks the next place on your map. A few are hidden and never marked.

| Act | Places | Turns on |
|---|---|---|
| I. The Thaw | store, town, police, farm, gas, hamlet, Katya's hut (cabin) | Vera exists. Her father was the man who woke the machine. |
| II. The Station | clinic, military base, warehouse, garage | You are not the first team. Your sealed orders: bring back the weights, deploy no cure, nobody comes home. |
| III. The Choir (day 3+) | hamlet, camps, Katya's hut, garage | The humming is Katya's broadcast. The signal was her lie, sent for Vera. GHOST-1 are among the infected. |
| IV. The Weights (day 5+) | military base, far camp, the mast | The drive is running. The machine offers a cure, with a cost: the infected will wake remembering all of it. |

## Choices (each made once, for the whole squad)
1. Nadia's barn: leave the chain on, or open the door.
2. The sealed orders: follow them, or tear them up.
3. Gennady's marked page: read it aloud at night, or don't.
4. Katya's last log: promise to find Vera, or put the mission first.
5. Vera's door: knock three times, or leave her hidden.
6. The machine: ask it for the cure, or ask it nothing.
7. The drive: carry it out, burn it, or leave it running.
8. The mast at 21:00: tell the plane to come, or tell it not to.

Hidden morality (the Metro idea): the kill count, mercy shown (Nadia, the reading), and how many days you held out all change lines in the ending cards. The secret ending needs few kills.

## Endings (raised on any radio once the story reaches its end; the first one that matches wins)
1. **The Choir** (secret): you stay, you asked for the cure, you read to them, and you killed few. You give the cure at the mast. Katya stops humming and says her daughter's name.
2. **The Holdout**: you stay. Nobody is coming, and you keep the radio going at 21:00.
3. **Morning**: the cure, Vera and the drive go out, with orders torn up. You broadcast the formula on every frequency so nobody owns it.
4. **The Cradle**: you obeyed and carried the drive home. In the Urals, a screen lights up and a new list begins.
5. **Lullaby**: you burned the drive and took Vera. No cure, one child.
6. **Ash**: you burned the drive and left alone.
7. **Left Running**: you left the machine on, out here, with them. The hum changes key.
8. **Carried**: you took the drive and went, and nobody is sure what you brought.

## Side quests (`src/sim/quest-data.ts`)
The found story is also the main quest, "find the stolen AI's weights"; its steps are read off the pages above. Four side quests sit on the starting tile, unrelated to the weights. All are optional, with no deadline and no penalty.
- **The Doctor's Notes.** Dr. I. Lapteva, a pharmacologist sent to count the sick, worked out that the infected hurt and what helps. Three pages (`qsci0`-`qsci2`), each naming the next place. Teaches the first aid kit and painkillers.
- **The Butcher.** One huge mutant with a lair far from the start and three kills around its ground. No pages. Teaches body armour.
- **Silent Team.** GHOST-4 (Sgt. Dana Ruiz, Cpl. Petr Novak, Tanabe) stopped answering. Two pages (`qgst0`, `qgst1`): Novak was bitten and still makes tea; they walk him south. Teaches the suppressor. GHOST-1 stays Captain Hollis's team.
- **Dead Mast.** A battery and scrap to fix a relay. No pages. Shows every place on the map.

## Writing rules (from RESEARCH.md)
- One concrete, physical detail per page (powdered milk on credit, a crossed-out figure, tally marks).
- Under ~200 words a page. Dates on everything. Subtext over exposition: nobody explains the twist, the pages make you assemble it.
- The infected are people. No page calls them monsters, except people who are wrong about it.
- Every core revelation can be read in at least two places.
- Choice outcomes are one or two lines in the past tense, the size of a captioned cutscene card.

## Not done yet (next passes)
- Vera and the engineer as people you meet in the world (LORE's planned NPC beats). Right now they live in the pages.
- Main story and side quest pages only on the starting tile; new tiles have their own side stories (`side-data.ts`).
- A short captioned cutscene per act in the intro's image style; the endings currently use text cards.

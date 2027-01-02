# Holdout (working title)

A tactical top-down 3D zombie survival game. Runs in the browser: TypeScript, Three.js for rendering, Rapier for physics.

## Windows app (for friends)

You download it once; after that it updates itself.

1. Download `Holdout-windows-x64.zip` from the project's [releases page](https://github.com/birkleys-new-world/holdout/releases) (or get it from the person hosting).
2. Right-click it, **Extract All**, open the `Holdout` folder and double-click `Holdout.exe`. Nothing is installed; delete the folder to remove it.
3. Windows will probably say it protected your PC from an unknown publisher, because the app is not signed. If you got it from someone you trust, press **More info**, then **Run anyway**.

- **Join:** paste the host's link under **Join with a link**. On the same wifi, the game also shows up under **Games on this wifi** once the host has ticked **Play on this wifi**.
- **Host:** press **Host a game**, pick a name, and send friends the link from the lobby. A friends link over the internet needs cloudflared, which is not included: run `winget install Cloudflare.cloudflared` once. Without it, wifi play still works.
- If Windows asks about the firewall, allow it on **private** networks (the lobby text mentions Node.js; in the app it is Holdout).
- **Ctrl+Shift+Home** goes back to the home screen, **F11** is full screen.
- The home screen names your graphics card and warns if the game would be drawn without it.
- **Updates:** at start the app asks GitHub for a newer release and downloads it (about 180 MB) while you are on the home screen; it pauses while you play or host. Press **Restart and update** when it says the version is ready, or it is applied the next time you start. If the new version does not come up, the old one is put back. Your settings are kept, and so are your own files in the folder. Keep the folder somewhere you can write to (not Program Files). If something goes wrong, send `%APPDATA%\Holdout\update.log`. A copy from before version 0.2.0 has to be downloaded again by hand.
- The app ships only `public/intro/music.ogg` as intro music; without that file the intro plays silent.

To build it: `npm install` here, then `npm install` and `npm run pack` in `desktop/`. The zip lands in `desktop/out/`.

### Making a release

1. Raise `version` in `package.json` (and the two matching lines at the top of `package-lock.json`), commit and push.
2. Tag that commit `vX.Y.Z` with the same number and push the tag. CI tests it, including a real update on Windows, and publishes the release only if everything passes. Installed apps then pick it up.

Only a full release counts (not a draft or pre-release), and the app never goes back to an older one. The `.sha256` file protects against broken downloads. It does not protect against someone who controls the GitHub repo or its releases: they could publish any program with a matching checksum, and the app is not signed. Keep that account safe.

## Run it

On Windows, double-click `Setup.bat`: it installs Node, Git, cloudflared and the game files, then starts hosting.

By hand:

```
npm install
npm run dev      # then open http://localhost:5199
npm test         # headless checks of the simulation
npm run build    # type-check and produce dist/
```

## Play with friends

One person hosts; friends only need a browser. Once, on the host's PC:

```
winget install Cloudflare.cloudflared
```

Then double-click `Host game.cmd` (or `npm run host`). Your own page opens as the host, and after a few seconds the lobby shows a link to send to your friends. Keep the host window open while you play; closing it ends the game. The link is new every time.

- 2 to 4 players, joining late is fine, and reloading the page puts you back in your own body.
- Keep your own `#host=` address to yourself: whoever has it can start games and use the dev tools. Friends get the `#join=` link.
- `npm run host -- --local` hosts without a public link, for testing with several tabs.

### On the same wifi

In the host's lobby, tick **Play on this wifi** (off until you do; your browser remembers it, and `npm run host -- --lan` starts with it on). It works with or without the public link.

- A friend with only a browser opens `http://holdout.local:5200` and presses **Join** under Local games. If that name doesn't open, use the number address shown next to it (like `http://192.168.1.20:5200`). The name works on Windows 10 or newer, macOS and iOS.
- A friend who has the game installed and running sees your game under Local games on their own menu.
- The first time, Windows may ask about Node.js: allow it on **private** networks. If you missed it, allow Node.js in Windows Defender Firewall, and check your wifi is set to Private, not Public.
- Guest wifi, and many school, hotel and office networks, stop devices from seeing each other (client isolation). Use the public link there.
- Anyone on that wifi can see and join your game while the switch is on, so leave it off on networks you don't trust.
- Two hosts on one wifi share the name `holdout.local`: use the number addresses.

The menu also has an optional **Tutorial** (short lessons on the keys and features) and a **Shooting range**. Both work alone or while you wait in the co-op lobby, where you stay connected and can ready up from the bar at the top; the game starting closes them.

## How it is organised

- `src/sim/` is the whole game with no graphics: movement, guns, ballistics, zombies, destruction, loot, the day and night cycle. It advances in fixed 60 Hz steps from plain `PlayerInput` objects, and runs in Node (that is how the tests work).
- `src/net/` is co-op: `room.ts` is the server's side of a game, `replica.ts` the browser's copy (prediction, smoothing), `protocol.ts` what they say to each other, `lobby.ts` the connection and lobby screen, `lan.ts` the Local games list. `server/main.ts` is the program a host runs, and `server/lan.ts` its same-wifi side.
- `src/view/` draws the simulation and plays sound. It only reads state and reacts to events.
- `src/sim/config.ts` holds nearly all balance numbers: weapons, materials, zombie types, player speeds.
- `src/sim/worldgen.ts` builds a world from a seed: roads, the town, farms, cabins, camps, forest and loot. `src/sim/items.ts` holds items and loot tables.
- `src/sim/stream.ts` wakes physics and zombies in 32 m chunks around players, so the world can be 512 m across.

## Testing quickly

Press `` ` `` or F1 in game for dev tools: skip time, set the day, start the night, count the dead nearby, make a loud noise, spawn zombies, hand out gear, god mode, reveal the map, teleport. With the panel open, Shift-click on the map teleports there. The buttons are lists in `src/view/devpanel.ts`; what they do is in `src/sim/dev.ts`. The main menu takes a seed, and `#seed=4` in the address does the same.

`CYCLE` in `config.ts` sets day and night length, `NIGHT` what the dark does to the dead, and `DEAD` how many there are and where. `BOARD_HP`, `BRACE_HP` and `REPAIR_HP` in `structures.ts` set how long defences hold.

Settings and keys live in `src/settings.ts`. Add a line to `SETTINGS` and read it with `opt('name')`, or a line to `ACTIONS` for a key: the menu (`src/view/settingsmenu.ts`), the search and saving pick it up by themselves. Game code always uses an action's original key name, and on-screen text can say `<kbd>R</kbd>` or "press R"; both are swapped for the player's own key.

Keep game rules out of `view/`, and put world changes behind `sim.auth`: in co-op only the server decides them.

## The base dog
One stray waits on the starting map, a good walk from the start, with a note from its last owner close by; about one later map tile in three has another. It whines when you are near. **E** takes it on the rope, and **E** again lets go. Lead it into a building where you have placed a workbench and it settles there for good: it never goes out again, unless you put a workbench in another building and hold **E** on it to move house.

At home it warns you by ear. Slow, deep, separate barks: something is coming. Fast, frantic barking without a gap: they are in the house. Barking is a noise like any other and can bring the dead. Tap **E** to hush it for a minute; it still sounds the alarm if they get in. Zombies in the house can kill it, and then it is gone. It needs no food. You can have one at a time.

Numbers are in `DOG` in `src/sim/config.ts`, the rules in `src/sim/dog.ts`, the calls in `src/view/dogcalls.ts`. `sim.dogs.warning` is `''`, `'coming'` or `'inside'` on every copy of the game, for sleep to use. The dev tools have a "Base dog" row under "Water and wildlife", and `node tools/dogsheet.ts out.png` draws every pose without a browser.

## The base, and sleep

Put a workbench down indoors, then furniture round it. The build menu (Tab, then Build) sorts everything by what it is for and shows what is still locked.

- **Workshop:** the bench is level 1, a tool wall near it makes level 2, a machine shop as well makes level 3.
- **Storage:** shelves, closets, a gun rack, an ammo chest and a medical cabinet hold far more than furniture you find. Everything has a weight limit. Crafting at the bench pays from your pack and then all of them. **Put everything away** sorts what you aren't keeping into the right places. Built storage can be smashed; what was in it spills out.
- **Loadouts:** at a gun rack, **Save** what you are carrying in one of three slots. **Wear** swaps to it in one click and says what is missing.
- **Surgery:** hold E at the operating stretcher, for yourself or a friend beside it. It takes a bandage or 2 cloth and sets every injury right.
- **Sleep:** after a long while awake you slow down and your aim wanders. Hold E at a hammock or bed; it tells you the ways in first. Any key gets you up. Time runs faster while you sleep, until something dangerous is near, and the dead nearby can find you. Noise wakes you. A full night leaves you with a steadier hand.
- Also: timber and earth-filled walls, a lamp, a wood stove, a radio set for the forecast, and a housing that quietens the generator.

The rules are in `src/sim/base.ts` and `src/sim/sleep.ts`, the numbers (`STORE`, `SURGERY`, `SLEEP`) in `src/sim/config.ts`, the furniture models in `src/view/basegeo.ts` (`node tools/basesheet.ts out.png` draws them all).

## Water and wildlife

Rivers and lakes can be waded, never swum, and nobody drowns. The deeper it is, the slower players and zombies move; you can't sprint or lie down out in the middle. Splashing is heard further than footsteps (creep or walk slowly to keep it down; rain covers some of it), water puts out fire and hides the smell of blood, and roads over rivers stay dry. Numbers are in `WADE` in `src/sim/water.ts`.

Crows and deer are there for atmosphere and stealth only: there is no hunting, meat or loot. Crows burst up if you get close and the racket brings zombies; deer freeze, watch you, then crash away. Gunshots clear the area. Far calls, small birds that go quiet when the dead are near, rustles and eyes in the dark are sound and picture only. Numbers are in `WILD` in `src/sim/wildlife.ts`; the dev tools have a "Water and wildlife" section.

## Blood and bodies

Every dead zombie leaves a body and blood, and other zombies smell it. A quiet takedown carries about 8 metres and is gone in a minute and a half; one shot zombie about 13; six in one place 25 to 30, for several minutes. Wind carries it further downwind, and rain washes it out fast, but only outdoors. It never makes new zombies: the ones already about come to look, nose around, then lose interest. Tap E on a body to drag it somewhere else (the blood stays), or hold E with a fuel can or a molotov to burn it and the pile around it. A line on screen says why zombies near you are coming, and a gauge shows how bad it smells. Numbers are in `GORE` in `src/sim/config.ts`, rules in `src/sim/gore.ts`; the dev tools have a "Blood and bodies" section.

## Roadmap

### Phase 1: combat prototype (done)
Movement, three guns with staged reloads, projectile ballistics, hit zones, dismemberment, ragdolls, destructible buildings, line of sight, noise, barricades.

### Phase 1.5: open world (done)
Seeded random worlds, day and night, searching and limited carry weight, map, special locations, supply drops, nailing doors shut, dev tools.

### Phase 2: co-op (done)
Server on the host's PC, join by link, predicted movement and shots, downed and revive, gear bags, radio rescue, reduced friendly fire, pings, spectating. Radio rescue numbers are in `src/sim/rescue.ts`, downed time is `DOWN` in `sim.ts`.

### Movement overhaul (done)
Weighty movement: momentum on starting, stopping and turning, gear weight that slows and tires you, gun sway and inertia, planted feet, lean (hold Alt + A/D), prone (Z), slow walk (X). No stumbles. How each gun is held (hands, stock, sights) is in `src/view/hold.ts`; lying down and crawling in `src/view/prone.ts`. Numbers are in `PLAYER` in `src/sim/config.ts` and `act()` in `src/sim/player.ts`; footwork is `stepFeet` in `src/view/actors.ts`.

### Phase 3: a base worth keeping (in progress)
1. Base building (done): break up furniture for planks, nails, scrap and cloth; a workbench indoors or on a flat roof makes a house your base; metal plates, wall mending, sandbags, barbed wire, spike strips and cans on a string within 18 m of it. Costs and strengths are in `src/sim/builds.ts`, plate strength is in `src/sim/structures.ts`.
2. Power and light (done): fuel siphoned from cars and gas pumps, a noisy generator, up to four floodlights on cables. Run times, cable length and noise are in `POWER`, the light cone in `FLOOD`, both in `src/sim/builds.ts`.
3. Nights (done): nothing is spawned to attack you. The dead are already in the world, and any that reach you walked there. After dark they are faster, tougher and hit harder. The first nights are calm. There are more of them where there are more buildings, and more the further out you go, so a remote hut is safer than a house in town. Noise and light bring them; stay quiet, dark and out of sight and a night can pass without an attack. Numbers are in `NIGHT` and `DEAD` in `src/sim/config.ts`. Fog, storms and lightning are ordinary weather, by day or night (`src/sim/weather.ts`).
4. On hold: saving (hardcore, one life per save) and light food and water

Endless for now. A radio tower could become a way to win later.

### Phase 4: depth (in progress)
Melee weapons are done. The rest, in order:
1. New zombie types (done): the screamer calls the others and sends the near ones into a frenzy, the crawler lies in wait in the grass and slips under wire, the armoured one wears riot gear that has to be broken or bypassed. Numbers are in `ZOMBIES`, `SCREAM` and `ARMOR` in `src/sim/config.ts`.
2. Suppressors, attachments and more guns (done): revolver, double barrel, AKM and PKM (twelve more Russian guns came later, in four tiers: Crude, Civilian, Service, Military); suppressors that burn out, red dots, foregrips, weapon lights and bigger magazines, fitted from the pack. Numbers are in `WEAPONS` and `ATTACH` in `src/sim/config.ts`, finds in `rareFinds` in `src/sim/items.ts`.
3. Injuries by body part (done): hits land on a part of the body. Legs slow you, arms shake your aim, the body costs stamina, the head blurs your sight. Bandages see to light wounds, splints to broken limbs, painkillers dull it all for a while, and friends can treat each other. A friend with a broken leg can be helped along (tap E), or dragged if both are broken. Rules and numbers are in `src/sim/injuries.ts` and `src/sim/carry.ts`.
4. Malfunctions and magazine repacking (done): guns get dirty as they fire and jam more the longer they are neglected; R clears a jam, cloth cleans the gun, and L combines half-empty magazines. Rules and numbers are in `src/sim/upkeep.ts`.
5. Fire that spreads (done): molotovs made from bottles, cloth and fuel (hold G to choose them); wooden walls, planks, doors, furniture, floors and dry grass burn, while brick, stone, metal plates and sandbags stop it. Burning zombies carry it. Hold E to beat small flames out, lie down when you are on fire, and rain puts it out. Barrels and fuelled generators go up. Cars and gas pumps blow up from grenades, or after a while in a fire: a car with fuel in it is thrown and flips, and the wreck stays as an obstacle. Black smoke and a rising hiss mean it goes up in about four seconds (`src/sim/wrecks.ts`). Rules and numbers are in `src/sim/fire.ts`.
6. Multi-storey buildings (done): many houses, stores, police stations and clinics have a second floor and a few a third, with the best finds at the top; stairs, jumping out of windows (it hurts), shooting down into the street, zombies that take the stairs and crawlers that climb the walls to upstairs windows. How it works, and why nothing else had to change, is at the top of `src/sim/floors.ts`; drawing is in `src/view/storeys.ts`. Floors come down in one-metre squares when the walls under them go, spreading from the damage, and a staircase breaks with the floor at its top. Grenades and fire open holes in floors that people, zombies, shots and grenades go through; stairs can be broken (explosives, or a melee weapon on the inside ones), barricaded and rebuilt; flat-roofed buildings with an upstairs have a roof to stand on; three-floor buildings have a fire escape; a rope (4 cloth, no bench) hangs from an upstairs window, a ledge or a roof. Pieces of floor cut off from every wall fall, and broken stairs leave a mark. The upper floors and the roof lift away when you are within a metre of a building, or when it stands between you and the camera (`near` in `src/view/storeys.ts`). Everyone in co-op needs the same version.

Controls added along the way: hold Q for medicine and defences, hold G to choose what G throws (`src/view/wheel.ts`), click the middle mouse button to aim down at the ground or the street and again to stop, 4 to ping, hold R for the magazine with the most rounds. The melee weapon has its own slot; how each one swings is in `src/view/swing.ts`. The inventory page is `src/view/pack.ts`.

Every feature comes with buttons in the dev tools (F1) for trying it at once.

The map (M) is `src/view/map.ts`: drag, wheel, click for markers, right click to remove. It sits beside you or in the middle, solid or see-through (settings `mapat`, `mapsee`, `mapfade`). A new kind of thing on it is one entry in `LAYERS` there; a new marker is one line in `MARKS` (`src/sim/atlas.ts`) and one icon in `src/view/mapicons.ts`. What the squad knows (markers, Xs, signs, paper maps) lives in `src/sim/atlas.ts` and is shared in co-op.

### Phase 5: world and polish
- Vehicles (done): over half the cars are dead for good but can be stripped, nearly all the rest need repairs, and about one in a hundred just runs. Hold E at a car for its trunk and repairs (engine, battery, each tire, fuel, steel plates), tap E to get in once it runs, up to four of you. W and S drive, A and D steer, Space is the handbrake, F the headlights, V the horn. To shoot from any seat, hold right click to lean out of your window (the driver only with a pistol, and they cannot steer meanwhile): you cover your side, the front and the back, but not across the car, and zombies can grab you out there (`LEAN` in `src/sim/cars.ts`). Tires pop on spikes, wire, bullets and hard crashes; weak walls give way to a fast car; every zombie you hit slows you and wears the car; at zero it burns and blows up with most of its trunk. Every number for how it drives and what it survives is in `CAR` at the top of `src/sim/cars.ts`, repairs in `JOBS`; the looks are in `src/view/cars.ts`.
- Quests: one main quest (find the stolen AI’s weights) and four side quests (a dead scientist’s notes, a huge mutant called the Butcher, a silent Ghost team, a broken radio mast), plus the side stories. Nothing has a deadline and leaving a side quest costs nothing. You hear of side quests from a quiet radio or by finding things; take one on in the journal to put it on the map, compass and screen.
- Missions (switched off: `MISSION.on` in `src/sim/missions.ts`. Radios still call for rescue and end the story): six kinds, a new one at most every two days. Tap E at any radio to hear one, tap again to take it, and be done by nightfall the next day. The strongbox (it has an alarm), heavy medicine (carry the crate, faster with a friend at the other end, or put it in a car), dead air (guard a relay), and three hard ones: the nest, the siren and the Butcher. Failing only loses the reward. Rules, places and rewards are in `src/sim/missions.ts`
- Fields and plants (done): corn hides you standing, wheat and reeds crouched, long grass only lying down, and zombies are hidden in it the same way. Ones that haven't noticed you can't see you, but still hear and smell you; ones chasing you search where they lost you. Plants sway and rustle for anyone moving through, quieter if you creep. Feet and wheels leave trails, a machete or axe cuts a way, and fire runs through a whole field but stops at cut ground. Scarecrows, crashed tractors and bodies with loot are out there. Rules are in `src/sim/plants.ts`, where they grow in `src/sim/fields.ts`, how they look in `src/view/plants.ts`
- Towns and rooms (done): every town has its own streets (`src/sim/towns.ts`), woods run on across the 512 m tiles, and rooms are laid out like real ones, upstairs too (`src/sim/rooms.ts`; add a kind of room in `furnish`). More to search, but about as much to find as before. Heavy furniture stays put, beds and tables creep, chairs and crates move: `hold` in `PROPS` in `src/sim/sim.ts`, rules in `src/sim/furniture.ts`.
- Big buildings (hospital, apartments, school, fire station, and one far-off mall in every world): planned storey by storey in `src/sim/plans.ts` (walls, doors, rooms, stairwells), placed by `BIGS` in `src/sim/worldgen.ts`, furnished by role in `src/sim/rooms.ts`. Flats can be locked: force the door (loud), or find the caretaker's keys on the ground floor. One of each on the starting map, and one in about a third of the later towns' tiles.
- More building types
- Settings menu: sound, graphics, camera, holding or pressing, every key, and a search bar (done)
- Characters and animation: people and the dead are smooth bodies (`src/view/body.ts`, dressed in `src/view/people.ts`, armour in `src/view/armor.ts`). Survivors move by matching recorded motion (`src/view/motion.ts`), the dead walk recorded walks (`src/sim/walks.ts`), so aim and hits agree in co-op. `tools/motion.ts` turns recordings into `public/motion.bin` and `src/sim/gaits.ts`.
- Desktop build for distribution

## Recorded movement

- Walking, crouching, limping and the walks of the dead are adapted from the [100STYLE dataset](https://www.ianxmason.com/100style/) by Ian Mason and others, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): shortened, blended and fitted to this game's characters.
- Running, and getting down on the ground and up again, are adapted from the [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/), created with funding from NSF EIA-0196217.

## Music

- Intro: *Night on Bald Mountain* by Modest Mussorgsky, performed by the Skidmore College Orchestra, courtesy of Musopen ([public domain](https://commons.wikimedia.org/wiki/File:Modest_Mussorgsky_-_night_on_bald_mountain.ogg)), edited for length.

## Sounds

All CC0 (free to use, no credit required). Kept in `src/assets/sfx`, about 1.3 MB in total.

- Gunshots: [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library).
- Zombies, footsteps, impacts, doors and reloads: CC0 packs from [OpenGameArt](https://opengameart.org).

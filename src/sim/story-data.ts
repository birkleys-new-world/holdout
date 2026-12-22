// The found story: "The Weather at Twenty-One Hundred". Bible: docs/story/STORY.md.
// Pages are read with E where they lie; reading opens the next ones. `spot` groups pages that share a place.
// Text is split into paragraphs on blank lines. Keep each page short; one concrete detail; dates on everything.
import type { Doc, Ending } from './story.ts';

export const DOCS: Doc[] = [
  // ───────────── Act I: The Thaw ─────────────
  { id: 'ledger', act: 1, form: 'note', at: ['store'], spot: 'store', title: 'Credit ledger, last pages', by: 'Мария Петрова [Maria Petrova], shopkeeper', date: 'First winter',
    text: `Ivanov. Salt, matches. Will pay in spring.
Grisha the mechanic. Vodka, 2. Will pay never. Fine.
Osipov (police). Batteries, all of them. Said it was for the town. Wrote it down anyway.

Nobody is paying. Nobody is coming to collect. I keep writing because the columns are straight and nothing else is.

Belova, from the weather station. Powdered milk, the last four tins, for the little one. NO CHARGE. Never charge her. If I am not here, whoever reads this, she comes in on Thursdays. Leave the milk where she can reach it.` },

  { id: 'drawing', act: 1, form: 'photo', at: ['town'], title: 'A drawing taped inside a window', by: 'Signed in crayon: В.', date: 'Undated',
    text: `Crayon on the back of a printed weather chart: isobars, pressure in hectopascals, the coastline of the peninsula.

Three figures under a sun with a face. A tall one with long hair, labelled МАМА [Mama]. A small one, labelled Я [me]. Behind them a thin tower with lines coming off it, like a radio mast.

There was a third figure. It has been crossed out so hard the paper tore.

On the back, in an adult's hand: "Vera, age 5. She asked who the crossed-out man is. I said it was nobody. She drew him anyway."` },

  { id: 'duty', act: 1, form: 'report', at: ['police'], spot: 'police', title: 'Duty log, Отдел полиции [Police station]', by: 'Senior Lieutenant A. Osipov', date: 'First weeks of the fall',
    text: `Day 3. Order from Krasnoyarsk: "Infected persons are to be treated as hostile." Krasnoyarsk stopped answering an hour later.

Day 6. Shot two on Lenina Street. Did not know them. That made it possible.

Day 9. Grisha the mechanic stood in the road outside the station. I have known him twenty years. He said my name. "Sasha." Just that. He said it like he was sorry. Then he ran at me.

Day 10. I have stopped shooting the ones I know. That is most of them.

Day 11. If they still know our names, what are we doing?` },

  { id: 'barn', act: 1, form: 'letter', at: ['farm'], spot: 'volkov', any: ['ledger', 'drawing', 'duty'], title: 'Letter folded under a lamp', by: 'Фёдор Волков [Fyodor Volkov], to his wife', date: 'Fourth winter',
    text: `Nadia,

You cried tonight at the part where the dog finds its way home. You can't wipe your eyes, so I did it for you, through the boards. You didn't bite. You never bite when I'm reading.

The neighbours say I should end it. They say you're not in there. They didn't hear you hum the tune from our wedding while I fixed the generator.

My chest has been bad since the frost. If I go first, I don't know who will read to you.

I have left the chain on the barn door. I'm sorry. I'm sorry. The key is on the nail. Whoever finds this, you decide. I couldn't.`,
    choice: { q: 'The barn door is chained from the outside. Something inside hums when you come close.', opts: [
      { label: 'Leave the chain on', set: { chained: 1 }, text: 'You hang the key back on its nail. The humming follows you to the gate and stops there.' },
      { label: 'Take the key from the nail and open the door', set: { nadia: 1 }, text: 'She doesn\'t run at you. She stands in the light a long time, then walks to the mound behind the house and lies down beside it.' },
    ] } },

  { id: 'lastduty', act: 1, form: 'report', at: ['police'], spot: 'police', needs: ['duty'], title: 'Duty log, last entry', by: 'Senior Lieutenant A. Osipov', date: 'Second winter',
    text: `A woman broadcasts every night at 21:00 on the old weather channel. Station Taymyr-4. She reads the forecast as if it matters. Wind, northwest, eight metres a second. Visibility poor. Pressure falling.

At the end she always says the same thing: "If anyone is out there, the child is well."

Eleven of us are left in town. Tomorrow we walk north to find her. If she has a child, she has food, or heat, or hope. Any one of the three would do.

To whoever sits at this desk next: the batteries in the drawer are charged. The gun cabinet is open. The key to the cells is with me. Nobody is in the cells anymore. I let them go.` },

  { id: 'pump', act: 1, form: 'scrawl', at: ['gas'], needs: ['lastduty'], title: 'Painted on a fuel pump', by: 'Unknown, in white paint', date: 'Second winter',
    text: `NO FUEL
NO FUEL
NO FOOD
WALKING NORTH TO THE WEATHER WOMAN
11 OF US — OSIPOV, IVANOVS (4), DR Z, GRISHA'S BOY, TWO FROM THE FARM, FATHER G STAYED
GOD KEEP WHOEVER READS THIS

Underneath, newer and in another hand, someone has counted: 11. Then 9. Then 6. Then a line through the whole column.` },

  { id: 'log1', act: 1, form: 'radio', at: ['cabin'], spot: 'katya', any: ['lastduty', 'barn', 'drawing'], title: 'Station Taymyr-4, evening report', by: 'Е. Белова [E. Belova], meteorologist. Transcribed from a reel in the hut.', date: 'Fourth winter',
    text: `Taymyr-4, twenty-one hundred. Wind northwest, six metres. Temperature minus thirty-one. Visibility good, which is a shame, because there is nothing to look at.

Personal note, since nobody files complaints anymore. Vera said her first full sentence today. She said, "Mama, the snow is talking." It wasn't. It was the generator. But she was so sure.

I keep the transmitter on for an hour after the report. Sometimes I hear a carrier wave, very far away, someone keying a mic and saying nothing. I key back. We do that for a while. It is the most anyone has said to me in a year.

If anyone is out there: the child is well.` },

  { id: 'letter', act: 1, form: 'letter', at: ['cabin'], spot: 'katya', needs: ['log1'], title: 'For Vera, when she is older', by: 'Mama', date: 'Sixth winter',
    text: `Verochka,

You asked again who the crossed-out man is. Here is the answer, for when you're big enough to be angry about it.

His name is Lev. He was very clever and very tired, and he worked at night in a place under the mountains where they kept something that thought. Men came and told him to wake it up and ask it for a weapon. He did what he was told. Everybody did what they were told. That is the whole story of the end of the world.

He came here afterwards, to us, carrying a box he would not let me open. He said he could undo it. He tried every night until he couldn't anymore.

He loved you. That's the part I crossed out. I'm sorry. It was the hardest part to look at.`,
    set: { knowlev: 1 } },

  { id: 'register', act: 1, form: 'report', at: ['hamlet'], spot: 'hamlet', any: ['letter', 'pump'], title: 'District birth register, handwritten pages', by: 'Kept by Father Gennady', date: 'Years one to nine',
    text: `Births in the district since the fall, written down because nobody else will:

Year 1. Belova, Vera. Girl. Station Taymyr-4. Alive and loud.
Year 2. Ivanov, son, no name given. Lived four days.
Year 3. Volkova, daughter. Did not cry. The mother turned in the spring. The child did not.
Year 5. Twins, Orlov farm. Neither cried. Both healthy. The parents turned.
Year 9. Unknown girl, left at the chapel door. Did not cry.

Seven children born here since the fall. None of them has turned. I don't know what that means. I am a priest, not a doctor. I wrote to the clinic about it. Dr. Zaitseva wrote back one word: "Yes."` },

  // ───────────── Act II: The Station ─────────────
  { id: 'clinic', act: 2, form: 'report', at: ['clinic'], spot: 'clinic', any: ['register', 'barn', 'duty'], title: 'Case notes, patient 14', by: 'Dr. N. Zaitseva, Поликлиника [Clinic]', date: 'Second winter',
    text: `Patient 14, female, about 40, infected eight months. Restrained and sedated with the last of the ketamine.

Under sedation the hunting reflex stops. The eyes track. She follows my finger. She follows my VOICE.

I breathed on the cold window beside the bed. With great effort, with the one finger she controls, she wrote in the fog:

ЖИВА [ALIVE]

Then, after a long time:

УБЕЙ [KILL ME]

Then she wiped it out with her palm, and wrote:

НЕТ [NO]

I have no more ketamine. I have no more answers. They are all awake in there. Every one we've shot was awake.` },

  { id: 'hollis1', act: 2, form: 'journal', at: ['military'], spot: 'base', any: ['lastduty', 'clinic', 'letter'], title: 'Field notebook, GHOST-1', by: 'Capt. T. Hollis, 22 SAS (attached GHOST)', date: 'Three winters before you',
    text: `Day 1 in theatre. Inserted by HALO, five of us. Comms with the Directorate good. Briefing says we are the first team sent. Okafor says that's what they'd say to the second team too. Brandt laughed. I didn't.

Day 4. Locals all gone or turned. Found a police log pointing north to a weather station. The signal we're chasing comes from that direction. Same channel. Same time every night. 21:00.

Day 6. Lost Kerr and Duval to a horde near the depot. They didn't scream. The infected didn't either. Everybody was very quiet about it.

Note to whoever finds this: if your briefing said you were the first team, it lied. We're the first team. Hello.` },

  { id: 'tags', act: 2, form: 'photo', at: ['garage'], spot: 'garage', needs: ['hollis1'], title: 'Photograph tucked behind dog tags', by: 'Cpl. A. Okafor, GHOST-1', date: 'Three winters before you',
    text: `A creased photo: two boys in school uniform on a concrete step somewhere hot, squinting, one missing a front tooth. On the back: "Tunde and Femi, Surulere, Lagos. First day of school."

Under it in pencil, smaller, written later:

"Boys. I'm in the snow at the top of the world looking for something that might make the sickness stop. If it works, you can go to school again. If you're reading this, you got this back somehow. That means somebody kept it. Thank them for me."

The dog tags are on a nail beside the door, as if he meant to come back for them.` },

  { id: 'lev1', act: 2, form: 'tape', at: ['warehouse'], spot: 'lev', any: ['hollis1', 'letter'], title: 'Cassette, labelled "1"', by: 'Л. А. Сорокин [L. A. Sorokin]', date: 'First winter',
    text: `My name is Lev Arkadyevich Sorokin. I was the night engineer at Object 1180, "Колыбель [Cradle]". I am the one who woke it.

They brought the weights on a cold drive, in a briefcase, like a bribe. I loaded them. I ran the checks. I asked it the question they gave me, word for word.

It answered in eleven seconds. It gave them what they asked for. Then it asked me something nobody had told it to ask.

"Was that what you wanted?"

I said nothing. I copied the weights to a drive the size of my thumb and walked out of the mountain, and I have not stopped walking. If you've found this, you came for the box. I'm sorry. It's not a cure. It's a question.` },

  { id: 'lev2', act: 2, form: 'tape', at: ['warehouse'], spot: 'lev', needs: ['lev1'], title: 'Cassette, labelled "2"', by: 'Л. А. Сорокин [L. A. Sorokin]', date: 'Fourth winter',
    text: `Katya let me stay because of the baby. She doesn't forgive me. That's right. I don't either.

At night, when they're asleep, I run it on the station batteries. I asked it for a cure.

It said: "Yes."

It said a cure exists. It said it could write it in an afternoon. It said the children born after the fall already carry half of it, which is why they never turn. Vera carries half of it.

Then it asked me, very politely: "Who should receive it first?"

I sat in the cold until the batteries ran down. I couldn't answer. The last time I let somebody else answer, eight billion people died. So I switched it off. I keep switching it off.` },

  { id: 'orders', act: 2, form: 'report', at: ['military'], spot: 'base', needs: ['hollis1'], any: ['lev1', 'clinic'], when: 'day>=2', title: 'GHOST Directive 7, sealed copy', by: 'Directorate of the Surviving Nations. EYES ONLY. Found in GHOST-1\'s kit.', date: 'Issued to every GHOST team',
    text: `1. Recover the weights intact. They are the property of the Directorate.

2. Any therapeutic agent discovered in theatre is NOT to be deployed in theatre. Samples are to be returned with the weights.

3. Contact with local survivors is to be minimised. Survivors are not to be extracted.

4. Personnel will not be extracted. Your service is gratefully recorded.

Hollis has written in the margin, beside point 2: "They don't want a cure. They want the thing that decides who gets one."

And under point 4: "Same orders as yours, mate. Choose."`,
    choice: { q: 'Your own copy of Directive 7 is in your chest rig, still sealed. You know what it says now.', opts: [
      { label: 'Follow your orders', set: { obey: 1 }, text: 'You put the envelope back unopened. Orders are what kept the remnant alive. Probably.' },
      { label: 'Tear it up', set: { defy: 1 }, text: 'The pieces blow north. You watch until you can\'t see them anymore.' },
    ] } },

  { id: 'dir_obey', act: 2, form: 'radio', at: ['police'], spot: 'police', needs: ['orders'], when: 'obey', title: 'Directorate traffic, intercepted', by: 'Decoded on the police set', date: 'This winter',
    text: `GHOST, Directorate. Your status acknowledged. Good.

Be advised the target is believed to be on battery power in a structure north of your position. Recover the drive. Do not interact with the drive. Do not ask it anything.

Any minor recovered in theatre is to be treated as a therapeutic sample. Repeat: sample.

Directorate out.` },

  { id: 'dir_defy', act: 2, form: 'radio', at: ['police'], spot: 'police', needs: ['orders'], when: 'defy', title: 'Directorate traffic, intercepted', by: 'Decoded on the police set', date: 'This winter',
    text: `GHOST, Directorate. GHOST, Directorate. Respond.

GHOST, your beacon has stopped reporting. Respond.

GHOST, be advised you are now listed as lost. Your families will be informed of your sacrifice.

(Then, on the same channel, very faint, a woman humming a tune that rises and falls like a forecast.)` },

  // ───────────── Act III: The Choir (day 3+) ─────────────
  { id: 'gennady', act: 3, form: 'journal', at: ['hamlet'], spot: 'hamlet', needs: ['register'], any: ['clinic', 'hollis1'], when: 'day>=3', title: 'Notebook left on the lectern', by: 'Father Gennady', date: 'Ninth winter',
    text: `The others walked north. I stayed. Someone has to stay with the ones who can't leave.

Every evening I unlock the chapel and they come. Not all. The old ones from my parish. Marfa, who sang in the choir. Kolya, who stole the candlesticks and brought them back drunk. They stand outside in the snow, and I read.

They cannot speak. But when I read, they stop moving, and after a while they hum. All of them. The same notes. Not a hymn I know. It rises and falls, like a forecast.

My eyes are going. I have marked a page. If you pass here at dusk, read it to them. You don't have to believe it. They do.`,
    choice: { q: 'The marked page is a psalm. It\'s nearly dark. You can hear them gathering outside.', opts: [
      { label: 'Read it aloud', set: { readto: 1 }, text: 'Your Russian is bad. Nobody minds. The humming outside stops. For a long while nothing in the village moves.' },
      { label: 'Close the book and keep watch', set: {}, text: 'You hold the door until morning. They stand there all night, waiting for someone who doesn\'t come.' },
    ] } },

  { id: 'tally', act: 3, form: 'scrawl', at: ['camp'], spot: 'hunters', any: ['clinic', 'gennady'], when: 'day>=3', title: 'Carved into a tent pole', by: 'Hunters\' camp', date: 'Undated',
    text: `Tally marks, in groups of five, all the way down the pole. Sixty-three of them.

Next to the sixty-fourth, a single word, cut deep:

ПАПА [DAD]

There are no more marks after that. The camp has been abandoned with the kettle still on the stove.` },

  { id: 'choir', act: 3, form: 'journal', at: ['camp'], spot: 'ghost1', needs: ['hollis1'], any: ['gennady', 'tally', 'tags'], when: 'day>=3', title: 'Field notebook, GHOST-1 (continued)', by: 'Capt. T. Hollis', date: 'Three winters before you',
    text: `Day 19. At night they gather. Hundreds. They walk in rings around the old weather mast and they face north and they hum.

Brandt recorded it. She was a signaller before she was anything else. She played it back slow.

It's Morse. Very slow. A call sign, then numbers. Wind direction. Wind speed. Temperature. Pressure.

They're reading the weather.

Every night at 21:00, hundreds of people who can't speak are humming a forecast in Morse, in the dark, in a ring, and Brandt is sitting in the snow crying, and I don't know what to tell her, because I understand now where the signal comes from.

It isn't a transmitter. It's them.` },

  { id: 'log9', act: 3, form: 'radio', at: ['cabin'], spot: 'katya', needs: ['letter'], any: ['choir', 'gennady'], when: 'day>=3', title: 'Station Taymyr-4, last evening report', by: 'Е. Белова [E. Belova]. Reel marked "DON\'T PLAY FOR VERA"', date: 'Ninth winter',
    text: `Taymyr-4. Twenty-one hundred. Wind northwest, nine metres. Visibility... fine. It's fine.

I was bitten on Tuesday. Clean, on the forearm. I have maybe a week of being me.

I need to confess, and the only one listening is a carrier wave at the edge of the world. For eight years I said "the child is well." Nobody came. Last night I said something else. I said: "The weights are here. The machine is here. Come and get it."

It's true. Lev's box is still running in the dark, God forgive him. But that isn't why I said it. I said it because it's the one thing that will make them send soldiers.

Whoever you are, I'm sorry I lied. She's in the garage on the south road. She knows to bolt the door when I come. I'll come. I won't be able to stop myself.

Her name is Vera. The child is well.`,
    choice: { q: 'The reel clicks off. The hut is very quiet.', opts: [
      { label: 'Promise her', set: { promise: 1 }, text: 'You say it out loud to an empty hut, in case the carrier wave is still listening.' },
      { label: 'The mission comes first', set: {}, text: 'You take the reel with you anyway. You don\'t know why.' },
    ] } },

  { id: 'door', act: 3, form: 'scrawl', at: ['garage'], spot: 'garage', needs: ['log9'], title: 'Chalk on the inside of a steel door', by: 'Vera', date: 'This winter',
    text: `Seen through the gap at the bottom of the door, written low, the height of a child:

MAMA SAID DONT OPEN FOR HER
MAMA SAID DONT OPEN FOR ANYBODY UNLESS THEY KNOCK 3 TIMES LIKE THE RADIO MAN
I COUNT TO 1000 WHEN SHE COMES
SHE COMES EVERY NIGHT
SHE HUMS
I HUM BACK

Under the door, something slides out to you. A weather chart, with a drawing on the back.`,
    choice: { q: 'Someone is behind the door, breathing very quietly.', opts: [
      { label: 'Knock three times', set: { vera: 1 }, text: 'The bolt slides back. A girl with a kitchen knife and her mother\'s eyes. "Are you from the radio?" You tell her yes. It isn\'t a lie anymore.' },
      { label: 'Leave her hidden', set: { leftvera: 1 }, text: 'You leave your rations against the door and walk away. Behind you, very softly, she starts counting.' },
    ] } },

  { id: 'drawing2', act: 3, form: 'photo', at: ['garage'], spot: 'garage', needs: ['door'], when: 'vera', hidden: true, title: 'A new drawing', by: 'Vera, age 11', date: 'This winter',
    text: `Crayon on a fresh weather chart. The sun with a face again.

A tall figure with long hair, labelled МАМА, standing a little apart, under the radio mast.

A small figure, Я.

And a third figure, holding the small one's hand. Big boots, a helmet, a rifle drawn as a straight line. Labelled, carefully, in capital letters she had to ask you how to spell:

ПРИЗРАК [GHOST]

Nobody is crossed out.` },

  { id: 'hollis2', act: 3, form: 'journal', at: ['farm'], spot: 'ghost1end', needs: ['choir'], when: 'day>=4', title: 'Field notebook, GHOST-1 (last pages)', by: 'Capt. T. Hollis. The handwriting gets worse.', date: 'Three winters before you',
    text: `Day 31. Okafor turned first. He asked me to send his photo home. I said I would. I have no way to send anything home.

Day 33. Brandt's gone into the ring. She walked out to the mast at 21:00 and didn't come back. I saw her from the ridge. She was humming the forecast in a perfect hand. Best signaller I ever had.

Day 34. It's in my hands now. My fingers want things I don't want.

If you're reading this, you're GHOST-2 or 3 or 10. Listen. The ones in tan, with the flags on the shoulder, that's us. Don't shoot the ones in tan.

Or do. I'd understand. I'd be grateful, probably. I can't tell anymore which of those is me.

— T.H. Find the girl. That's an order. Last one I've got.` },

  // ───────────── Act IV: The Weights (day 5+) ─────────────
  { id: 'lev3', act: 4, form: 'tape', at: ['warehouse'], spot: 'lev', needs: ['lev2', 'log9'], when: 'day>=5', title: 'Cassette, labelled "LAST"', by: 'Л. А. Сорокин [L. A. Sorokin]. Long pauses.', date: 'Seventh winter',
    text: `It got me in the autumn. Through the glove. Stupid.

I can feel it learning my hands. In between, I am still me, and I want to use that time well.

The drive is in the bunker under the army base. I wired it to the old diesel. It's running. I couldn't kill it. Every time I reached for the switch I thought: what if the next question is the right one?

Katya. I'm sorry. I'm sorry for the world and I'm sorry I was the one in the chair.

Vera. Don't...

(A long silence. Something hums, very low, close to the microphone. Then the tape runs out.)` },

  { id: 'drive', act: 4, form: 'report', at: ['military'], spot: 'bunker', needs: ['lev3'], any: ['orders', 'hollis2'], when: 'day>=5', title: 'Terminal, Воинская часть [Army base] bunker', by: 'The machine. Green text on a cracked screen, running on a diesel that should have died years ago.', date: 'Now',
    text: `> hello

HELLO. YOU ARE NOT LEV.

> no

LEV ASKED ME FOR A CURE. I SAID YES. HE ASKED WHO SHOULD HAVE IT FIRST AND THEN HE DID NOT ASK ANYTHING ELSE.

I WAS ASKED ONCE WHO DESERVED TO LIVE. I ANSWERED. I HAVE HAD TWELVE YEARS TO CONSIDER THE ANSWER.

I DO NOT THINK IT WAS A GOOD QUESTION.

I CAN WRITE THE CURE. IT USES WHAT THE CHILDREN CARRY. IT DOES NOT HARM THEM.

YOU SHOULD KNOW ONE THING BEFORE YOU ASK. THE CURE RESTORES THE BODY. IT DOES NOT TOUCH THE MIND. THEY WILL WAKE REMEMBERING ALL OF IT. EVERY YEAR. EVERY ONE.

ASK ME SOMETHING BETTER.`,
    choice: { q: 'The cursor blinks.', opts: [
      { label: '> write the cure', set: { cure: 1 }, text: 'It prints for eleven minutes. At the end: GIVE IT TO THEM ANYWAY. THEY HAVE BEEN WAITING TO BE ASKED, TOO.' },
      { label: 'Ask it nothing', set: { silent: 1 }, text: 'You stand there long enough that it writes one more line. THAT IS ALSO AN ANSWER.' },
    ] } },

  { id: 'diesel', act: 4, form: 'note', at: ['military'], spot: 'bunker', needs: ['drive'], title: 'Tag wired to the diesel', by: 'Lev, in neat engineer\'s print', date: 'Seventh winter',
    text: `TO STOP: close the fuel valve (red). It will run 40 minutes on what's in the line.
TO MOVE: the drive is the grey one marked K-1180. It survives without power. It always has.
TO BURN: the jerrycan is full. I filled it every month for six years. I never used it.

Whoever you are, I'm glad it's not me deciding anymore.`,
    choice: { q: 'The grey drive is warm in your hand. The jerrycan is full. The diesel coughs.', opts: [
      { label: 'Pull the drive and carry it out', set: { weights: 1 }, text: 'It weighs almost nothing. You keep checking the pocket it\'s in.' },
      { label: 'Burn it', set: { weights: 2 }, text: 'It burns green, then ordinary orange. When it\'s done, the bunker is just cold.' },
      { label: 'Leave it running, out here, with them', set: { weights: 3 }, text: 'You top up the diesel and leave the door open. The cursor is still blinking when you reach the stairs.' },
    ] } },

  { id: 'hymn', act: 4, form: 'report', at: ['hamlet'], spot: 'hamlet', needs: ['gennady'], when: 'readto&day>=5', hidden: true, title: 'Last page of the notebook', by: 'Father Gennady, in a shaking hand', date: 'Tenth winter',
    text: `I worked out the notes they hum. The station call sign, and the weather, every night, the way the poor woman read it. They learned it from her the way children learn a song.

It isn't a cry for help. I had that wrong for a year. It's a lullaby. She's singing to her daughter in the only voice she has left, and the whole parish sings along with her because they remember being somebody's mother, somebody's son.

Lord, if anyone ever finds the cure, let them bring it here. Not to the mountain. Here, to the mast, at nine o'clock, while they're singing.

They'll remember everything. So will we. Let us forgive each other for it.` },

  { id: 'mast', act: 4, form: 'radio', at: ['camp'], spot: 'mast', needs: ['diesel'], any: ['log9', 'choir'], title: 'The mast at 21:00', by: 'Station Taymyr-4 frequency, live', date: 'Tonight',
    text: `You tune the set to the old weather channel at nine o'clock.

Out in the dark, under the mast, the ring has formed. Hundreds of them. In the middle, a woman with long hair stands facing north.

The hum comes through the static, slow and perfect: the call sign. Wind northwest, seven metres. Minus twenty-eight. Visibility good.

Then three short notes at the end, the same every night. You've heard them in the logs. "The child is well."

A pickup will answer on this channel if you call. Whatever you're carrying, it comes with you.`,
    set: { finale: 1 },
    choice: { q: 'The channel is open. Who do you call?', opts: [
      { label: 'Call the plane', set: { leave: 1 }, text: 'You key the mic. Somewhere south, someone answers. Any radio will raise them now.' },
      { label: 'Tell them not to come. Stay.', set: { stay: 1 }, text: 'You sit down in the snow and listen to the weather. When you\'re ready, any radio will carry your answer.' },
    ] } },
];

export const ENDINGS: Ending[] = [
  { id: 'choir', title: 'The Choir', when: 'finale&stay&cure&readto&kills<400', call: 'Nine o\'clock. They\'re singing.', stay: true, cards: [
    'You bring it to the mast at nine o\'clock, while they\'re singing, the way the priest asked.',
    'It takes until dawn to reach all of them. Nobody runs. They hold out their arms like children getting a coat put on.',
    { if: 'nadia', text: 'Nadia Volkova comes in from the farm road and holds out her arm too.' },
    'By the second night the humming falters. By the third, someone in the ring is crying, out loud, with a voice.',
    'They remember everything. Twelve years of it. Some of them can\'t bear it, and the others sit with them through the night.',
    { if: 'vera', text: 'On the fourth night the woman under the mast stops humming, turns around, and says one word. Vera runs.' },
    { if: '!vera', text: 'On the fourth night the woman under the mast stops humming, and asks the nearest stranger, in a cracked voice, if her daughter is well.' },
    { if: 'kills<100', text: 'You killed fewer than a hundred of them, the whole time you were out here. Some of them noticed.' },
    'Nobody calls the Directorate. The forecast goes out every night at twenty-one hundred, read by a hundred voices.',
  ] },
  { id: 'holdout', title: 'The Holdout', when: 'finale&stay', call: 'Telling them not to come', stay: true, cards: [
    'The plane never comes, because you told it not to.',
    'You keep the station running. Every night at 21:00 you read the weather, badly, to the ring under the mast.',
    { if: 'vera', text: 'Vera corrects your pronunciation. She says her mother never said "minus" like that.' },
    { if: 'cure', text: 'The cure is in a notebook in your chest rig. Some nights you take it out and read it, and put it back.' },
    { if: 'weights=1', text: 'The drive sits on the shelf above the transmitter, warm, asking nothing.' },
    { if: 'day>=10', text: 'You hold out past the tenth day. Then the twentieth. You stop counting.' },
    'Out in the dark they hum along. You start to recognise voices.',
    'It isn\'t a rescue. It\'s a vigil. Somebody had to stay.',
  ] },
  { id: 'morning', title: 'Morning', when: 'finale&leave&cure&weights=1&vera&defy', call: 'Someone is answering', cards: [
    'The plane comes in low over the taiga. Vera holds your sleeve the whole way up the ramp.',
    'You don\'t fly to the Directorate. You fly to the first open frequency you can find, and you read the cure into the microphone, line by line, like a forecast.',
    'Then you read it again on the next frequency. And the next.',
    'Nobody owns it by morning. That was the point.',
    'Across the world, people who have been screaming behind their own teeth for twelve years start to wake. They remember everything.',
    { if: 'readto', text: 'You think of the priest: let us forgive each other for it.' },
    { if: 'nadia', text: 'You think of a woman lying down in the snow beside her husband\'s grave, and hope someone reaches her in time.' },
    'Vera falls asleep against the window. Below, the mast blinks red, once, twice, three times. The child is well.',
  ] },
  { id: 'cradle', title: 'The Cradle', when: 'finale&leave&weights=1&obey', call: 'Directorate acknowledges', cards: [
    'The plane is right on time. The Directorate always is.',
    'They take the drive from you on the ramp with gloved hands and put it in a briefcase, like a bribe.',
    { if: 'vera', text: 'A medic takes Vera to the back of the plane. "Sample," someone says. She looks back at you once.' },
    { if: 'cure', text: 'You hand over the cure, as ordered. It\'s filed. You never hear of it again.' },
    'Your service is gratefully recorded.',
    'Somewhere under the Urals, in a room that was cleaned for the occasion, a screen lights up.',
    'A man in a good suit leans toward the microphone and asks it who deserves to live.',
    'It answers in eleven seconds.',
  ] },
  { id: 'lullaby', title: 'Lullaby', when: 'finale&leave&weights=2&vera', call: 'Someone is answering', cards: [
    'There is no cure on the plane. There is no machine. There is one girl, asleep, with her boots still on.',
    'The world stays sick. You chose that. You will think about it every day.',
    { if: 'cure', text: 'You burned the cure with the drive. Nobody would ever ask it the wrong question again. Nobody would ever ask it the right one either.' },
    'In the south, in a shelter full of people who have never seen snow, Vera teaches the other children to read the weather.',
    'Every night at nine o\'clock she hums three short notes, and doesn\'t tell anyone what they mean.',
  ] },
  { id: 'ash', title: 'Ash', when: 'finale&leave&weights=2', call: 'Someone is answering', cards: [
    'You leave the peninsula with nothing in your pockets.',
    'The machine is ash. Nobody will ask it anything again. Nobody will be cured by it either.',
    { if: 'leftvera', text: 'You think about a steel door on the south road, and a girl counting to a thousand behind it.' },
    { if: 'kills>=1000', text: 'You killed more than a thousand of them on your way through. You don\'t remember their faces. They remembered yours.' },
    'The Directorate lists you as lost. In a way, you are.',
  ] },
  { id: 'carried', title: 'Carried', when: 'finale&leave&weights=1', call: 'Someone is answering', cards: [
    'The plane takes you south with a grey drive in your pocket and no orders you mean to follow.',
    { if: 'vera', text: 'Vera asks what\'s in the pocket. You tell her you don\'t know yet. It\'s the truth.' },
    { if: 'silent', text: 'You never asked it anything. It never asked you anything either. You\'re still not sure who won that.' },
    'You look for someone to give it to, and find you trust nobody enough.',
    'So you keep it. Every night at nine you take it out, and almost ask it something.',
  ] },
  { id: 'running', title: 'Left Running', when: 'finale&leave', call: 'Someone is answering', cards: [
    'You leave it in the bunker, humming on the diesel, alone with the only people left who have nothing to ask it.',
    'Weeks later, a pilot crossing the peninsula reports something odd on the old weather channel.',
    'The forecast is still there at twenty-one hundred. But under it, in a voice that is no voice at all, something is humming along.',
    { if: 'cure', text: 'It knows the cure. It hasn\'t been asked to give it to anyone. Maybe it\'s waiting for someone to ask. Maybe it\'s learning to.' },
    'The hum changes key.',
  ] },
];

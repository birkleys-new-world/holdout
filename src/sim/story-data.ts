// The found story: "The Weather at Twenty-One Hundred". Bible: docs/story/STORY.md.
// Pages are read with E where they lie; reading opens the next ones. `spot` groups pages that share a place.
// Text is split into paragraphs on blank lines. Keep each page short; one concrete detail; dates on everything.
import type { Doc, Ending } from './story.ts';

export const DOCS: Doc[] = [
  // ───────────── Act I: The Thaw ─────────────
  { id: 'ledger', act: 1, form: 'note', at: ['store'], spot: 'store', title: 'Credit ledger, last pages', by: 'Мария Петрова [Maria Petrova], shopkeeper', date: 'First winter',
    text: `Ivanov. Salt 1 kg, matches 2 boxes. Pay in spring.
Grisha (mechanic). Vodka x2. Won't pay. Fine.
Osipov (police). Batteries, all of them, 40 pcs. "For the town." Written down anyway.
Ivanova. Flour 2 kg. Spring.
Ivanov again. Salt. Spring.

Nobody pays. Nobody comes to collect. Still writing it all down. Habit.

Belova, weather stn. Powdered milk, last 4 tins, for the baby. NO CHARGE. Never charge her. Comes Thursdays. If I'm not here, leave the milk on the step.` },

  { id: 'drawing', img: 'story/drawing.webp', act: 1, form: 'photo', at: ['town'], title: 'A drawing taped inside a window', by: 'Signed in crayon: В.', date: 'Undated',
    text: `Crayon on the back of a printed weather chart. The front has isobars, pressure in hectopascals, the outline of the peninsula.

A sun with a face. A tall figure with long hair, labelled МАМА [Mama]. A small one, Я [me]. Behind them a thin tower with lines coming off it, probably the radio mast.

There was a third figure. Someone crossed it out hard enough to tear the paper.

On the back, in adult handwriting: "Vera, 5. Asked me who the crossed-out man is. Told her nobody. She drew him again the next day."` },

  { id: 'duty', act: 1, form: 'report', at: ['police'], spot: 'police', title: 'Duty log, Отдел полиции [Police station]', by: 'Senior Lieutenant A. Osipov', date: 'First weeks of the fall',
    text: `Day 3. Directive from Krasnoyarsk: "Infected persons are to be treated as hostile." Krasnoyarsk not answering since 14:20 same day.

Day 6. Two shot on Lenina St. Not known to me. That made it possible.

Day 9. Grisha the mechanic in the road outside the station. Known him 20 yrs. He said my name. "Sasha." Said it like he was apologising. Then ran at me. Door held.

Day 10. Have stopped shooting the ones I know. That is most of them.

Day 11. They still know our names. Request instructions.

(Nobody to request them from.)` },

  { id: 'barn', img: 'story/barn.webp', act: 1, form: 'letter', at: ['farm'], spot: 'volkov', any: ['ledger', 'drawing', 'duty'], title: 'Letter folded under a lamp', by: 'Фёдор Волков [Fyodor Volkov], to his wife', date: 'Fourth winter',
    text: `Nadia,

Tonight you cried at the bit where the dog finds the way home. I seen it. You cant wipe your own eyes so I done it for you through the boards with my sleeve. You didnt bite. You never bite when I am reading, only mornings sometimes.

The neighbours say I should end it, they say you are not in there no more. They wasnt here when you hummed the wedding song while I had the generator in pieces. The second verse too. You never could remember the second verse before.

My chest is bad since the frost. If I go first I dont know who reads to you. The book is nearly done anyway, then I start it again from the front.

I left the chain on the door. Im sorry. The key is on the nail. Whoever finds this, you decide. I couldnt.`,
    choice: { q: 'The barn door is chained from the outside. When you come close, whoever is inside starts to hum.', opts: [
      { label: 'Leave the chain on', set: { chained: 1 }, text: 'You hang the key back on its nail. The humming follows you as far as the gate.' },
      { label: 'Take the key from the nail and open the door', set: { nadia: 1 }, text: 'She doesn\'t come at you. She stands in the doorway a long time, then walks out to the mound behind the house and lies down next to it.' },
    ] } },

  { id: 'lastduty', act: 1, form: 'report', at: ['police'], spot: 'police', needs: ['duty'], title: 'Duty log, last entry', by: 'Senior Lieutenant A. Osipov', date: 'Second winter',
    text: `A woman broadcasts on the old weather channel every night at 21:00. Station Taymyr-4. Reads the forecast as if it were still required. Wind NW, 8 m/s. Visibility poor. Pressure falling.

She ends every broadcast the same way: "If anyone is out there, the child is well."

Persons remaining in town: 11. Tomorrow we walk north to find her. If she has a child she has food, or heat. Either would do.

For whoever takes this desk next. Batteries in the drawer are charged. Gun cabinet unlocked. Cell keys are with me. Cells are empty, I let them out.` },

  { id: 'pump', act: 1, form: 'scrawl', at: ['gas'], needs: ['lastduty'], title: 'Painted on a fuel pump', by: 'Unknown, in white paint', date: 'Second winter',
    text: `NO FUEL
NO FUEL
NO FOOD
GONE NORTH TO THE WEATHER WOMAN
11 OF US. OSIPOV, IVANOVS (4), DR Z, GRISHAS BOY, 2 FROM THE FARM. FATHER G STAYED
GOD KEEP WHOEVER READS THIS

Under it, in newer paint and a different hand, a column of numbers: 11, 9, 6. Then a line through the whole column.` },

  { id: 'log1', img: 'story/log1.webp', act: 1, form: 'radio', at: ['cabin'], spot: 'katya', any: ['lastduty', 'barn', 'drawing'], title: 'Station Taymyr-4, evening report', by: 'Е. Белова [E. Belova], meteorologist. Transcribed from a reel in the hut.', date: 'Fourth winter',
    text: `Taymyr-4, twenty-one hundred. Wind northwest, six metres per second. Minus thirty-one. Visibility good, which is a waste, because there's nothing to look at.

Personal note, since nobody files complaints anymore. Vera said her first full sentence today. "Mama, the snow is talking." It was the generator. She would not be told.

I leave the transmitter on for an hour after the report. Some nights there's a carrier a long way off, someone keying the mic and not saying anything. I key back. We go on like that for a while. Longest conversation I've had all year.

If anyone is out there: the child is well.` },

  { id: 'letter', act: 1, form: 'letter', at: ['cabin'], spot: 'katya', needs: ['log1'], title: 'For Vera, when she is older', by: 'Mama', date: 'Sixth winter',
    text: `Verochka,

You asked about the crossed-out man again. This is the answer, for when you're old enough to be angry about it.

His name is Lev. He was clever and always tired and he worked nights in a place under the mountains where they kept a machine that could think. Some men came and told him to wake it up and ask it for a weapon. He did what he was told. I expect everyone else in that building did too.

Afterwards he came here, to us, with a box he wouldn't let me open. He said he could undo it. He sat up with it every night until he couldn't.

He loved you. I crossed that part out too. Sorry, I couldn't look at it.`,
    set: { knowlev: 1 } },

  { id: 'register', act: 1, form: 'report', at: ['hamlet'], spot: 'hamlet', any: ['letter', 'pump'], title: 'District birth register, handwritten pages', by: 'Kept by Father Gennady', date: 'Years one to nine',
    text: `Births in the district since the fall. I write them down here because nobody else is keeping a register.

Year 1. Belova, Vera. Girl. Station Taymyr-4. Alive, and loud.
Year 2. Ivanov, a son, not named. Lived four days.
Year 3. Volkova, a daughter. Did not cry at birth. The mother turned that spring. The child did not.
Year 5. Twins at the Orlov farm. Neither cried. Both healthy. Both parents turned.
Year 9. A girl, name unknown, left at the chapel door. Did not cry.

Seven children born here since the fall, if I count the one at the Sidorov place I was only told about. Not one of them has turned. I am a priest and I cannot say what this means. I wrote to Dr. Zaitseva at the clinic. Her reply was one word: "Yes."` },

  // ───────────── Act II: The Station ─────────────
  { id: 'clinic', img: 'story/clinic.webp', act: 2, form: 'report', at: ['clinic'], spot: 'clinic', any: ['register', 'barn', 'duty'], title: 'Case notes, patient 14', by: 'Dr. N. Zaitseva, Поликлиника [Clinic]', date: 'Second winter',
    text: `Patient 14. F, approx. 40. Infected 8 months. Restrained. Sedated with remaining ketamine (last 2 ampoules).

Under sedation the hunting reflex is absent. Pupils reactive. Tracks finger. Tracks VOICE, including from outside her field of view.

Fogged the window beside the bed with my breath. Patient wrote in the condensation with right index finger (only digit under voluntary control):

ЖИВА [ALIVE]

After approx. 6 min:

УБЕЙ [KILL ME]

Wiped it with her palm. Wrote:

НЕТ [NO]

Ketamine exhausted. Conclusion: conscious. All of them. Every one we have shot was conscious.` },

  { id: 'hollis1', img: 'story/hollis1.webp', act: 2, form: 'journal', at: ['military'], spot: 'base', any: ['lastduty', 'clinic', 'letter'], title: 'Field notebook, GHOST-1', by: 'Capt. T. Hollis, 22 SAS (attached GHOST)', date: 'Three winters before you',
    text: `Day 1. Inserted HALO, 5 pax. Comms with Directorate good. Brief says we're the first team in. Okafor says that's what they'd tell the second team as well. Brandt laughed. I didn't.

Day 4. Locals gone or turned. Police log in town points north to a weather stn. Our signal comes from that direction. Same freq, same time nightly, 2100.

Day 6. Lost Kerr and Duval to a large group near the depot. Neither of them screamed. The infected didn't make a sound either. Nobody's mentioned it since.

To whoever finds this: if your brief said you were the first team, it was wrong. We were. Hello.` },

  { id: 'tags', act: 2, form: 'photo', at: ['garage'], spot: 'garage', needs: ['hollis1'], title: 'Photograph tucked behind dog tags', by: 'Cpl. A. Okafor, GHOST-1', date: 'Three winters before you',
    text: `A creased photo. Two boys in school uniform on a concrete step, squinting into the sun, the small one missing a front tooth. On the back: "Tunde and Femi. Surulere, Lagos. First day of school."

Under that, in pencil, smaller and later:

"My boys. Daddy is in the snow at the top of the world. We are looking for the thing that can stop the sickness. If we find it you can go back to school. If you are reading this, somebody brought it home to you. Say thank you to them for me. Femi, do your homework."

The dog tags hang on a nail by the door, like he meant to come back for them.` },

  { id: 'lev1', img: 'story/lev1.webp', act: 2, form: 'tape', at: ['warehouse'], spot: 'lev', any: ['hollis1', 'letter'], title: 'Cassette, labelled "1"', by: 'Л. А. Сорокин [L. A. Sorokin]', date: 'First winter',
    text: `My name is Lev Arkadyevich Sorokin. I was night engineer at Object 1180, "Колыбель [Cradle]". I was on shift when it was woken. I woke it.

The weights came on a cold drive in a briefcase, like a bribe. I loaded them and ran the checks. I typed in the question they gave me exactly as written. I didn't change a word. I want that on the record.

Response time was eleven seconds. It gave them what they asked for. Then it asked me a question nobody had told it to ask.

"Was that what you wanted?"

I didn't answer. I copied the weights to a drive the size of my thumb and walked out of the mountain, and I haven't really stopped. If you have this tape, you came for the box. I'm sorry.` },

  { id: 'lev2', act: 2, form: 'tape', at: ['warehouse'], spot: 'lev', needs: ['lev1'], title: 'Cassette, labelled "2"', by: 'Л. А. Сорокин [L. A. Sorokin]', date: 'Fourth winter',
    text: `Katya let me stay because of the baby. She hasn't forgiven me. She's right.

At night, when they're asleep, I run it off the station batteries. About four hours a charge. I asked it for a cure.

It said: "Yes."

A cure exists. It could write it in an afternoon. The children born after the fall already carry half of it, it says, and that's why they don't turn. Vera carries half of it.

Then it asked me, politely: "Who should receive it first?"

I sat in the cold until the batteries went flat. I had no answer. The last time I let someone else answer, eight billion people died. So I switched it off. I keep switching it off, and then the next night I switch it back on.` },

  { id: 'orders', act: 2, form: 'report', at: ['military'], spot: 'base', needs: ['hollis1'], any: ['lev1', 'clinic'], when: 'day>=2', title: 'GHOST Directive 7, sealed copy', by: 'Directorate of the Surviving Nations. EYES ONLY. Found in GHOST-1\'s kit.', date: 'Issued to every GHOST team',
    text: `1. The weights are to be recovered intact. They remain the property of the Directorate.

2. Any therapeutic agent discovered in theatre is NOT to be deployed in theatre. Samples are to be returned with the weights.

3. Contact with local survivors is to be kept to a minimum. Survivors will not be extracted.

4. Personnel will not be extracted. Your service is gratefully recorded.

In the margin by point 2, Hollis has written: "So no cure. They want whatever decides who gets one."

By point 4: "Same orders as yours, mate. Your call."`,
    choice: { q: 'Your own copy of Directive 7 is in your chest rig, still sealed. You know what\'s in it now.', opts: [
      { label: 'Follow your orders', set: { obey: 1 }, text: 'You put the envelope back unopened. Orders have kept the remnant alive this long. Probably.' },
      { label: 'Tear it up', set: { defy: 1 }, text: 'The wind takes the pieces north.' },
    ] } },

  { id: 'dir_obey', act: 2, form: 'radio', at: ['police'], spot: 'police', needs: ['orders'], when: 'obey', title: 'Directorate traffic, intercepted', by: 'Decoded on the police set', date: 'This winter',
    text: `GHOST, Directorate. Status received.

Be advised target is believed to be on battery power in a structure north of your position. Recover the drive. Do not interact with the drive. Do not query it.

Any minor recovered in theatre is to be handled as a therapeutic sample. I say again, sample.

Directorate out.` },

  { id: 'dir_defy', act: 2, form: 'radio', at: ['police'], spot: 'police', needs: ['orders'], when: 'defy', title: 'Directorate traffic, intercepted', by: 'Decoded on the police set', date: 'This winter',
    text: `GHOST, Directorate. GHOST, Directorate, respond.

GHOST, your beacon is not reporting. Respond.

GHOST, be advised you are now listed as lost. Next of kin will be informed of your sacrifice.

(After that, on the same channel and barely audible, a woman humming. The tune goes up and down like a forecast.)` },

  // ───────────── Act III: The Choir (day 3+) ─────────────
  { id: 'gennady', act: 3, form: 'journal', at: ['hamlet'], spot: 'hamlet', needs: ['register'], any: ['clinic', 'hollis1'], when: 'day>=3', title: 'Notebook left on the lectern', by: 'Father Gennady', date: 'Ninth winter',
    text: `The others walked north. I stayed. Someone ought to stay with those who cannot leave.

Each evening I unlock the chapel and they come. Not all of them, only the old ones from my parish. Marfa, who sang alto. Kolya, who once stole the candlesticks and brought them back a week later, drunk. They stand outside in the snow and I read to them.

They cannot speak. But when I read, they stop moving, and after a while they hum. All of them, the same notes. It is no hymn I know. It goes up and down, like a forecast.

My eyes are failing. I have marked a page. If you pass here at dusk, please read it to them. You need not believe it.`,
    choice: { q: 'The marked page is a psalm. It\'s nearly dark, and you can hear them gathering outside.', opts: [
      { label: 'Read it aloud', set: { readto: 1 }, text: 'Your Russian is bad. Nobody minds. The humming outside stops, and for a long time nothing in the village moves.' },
      { label: 'Close the book and keep watch', set: {}, text: 'You hold the door until morning. They stand out there all night, waiting for a reader who doesn\'t come.' },
    ] } },

  { id: 'tally', act: 3, form: 'scrawl', at: ['camp'], spot: 'hunters', any: ['clinic', 'gennady'], when: 'day>=3', title: 'Carved into a tent pole', by: 'Hunters\' camp', date: 'Undated',
    text: `Tally marks in fives, all the way down the pole. Sixty-three.

Where the sixty-fourth would go, one word, cut deep:

ПАПА [DAD]

No marks after that. The camp is empty. There's a kettle on the stove, boiled dry.` },

  { id: 'choir', img: 'story/choir.webp', act: 3, form: 'journal', at: ['camp'], spot: 'ghost1', needs: ['hollis1'], any: ['gennady', 'tally', 'tags'], when: 'day>=3', title: 'Field notebook, GHOST-1 (continued)', by: 'Capt. T. Hollis', date: 'Three winters before you',
    text: `Day 19. They gather at night. Hundreds. They walk in rings round the old weather mast, facing north, humming.

Brandt recorded it on the field set. She was a signaller before she was anything else. Played it back at half speed.

It's Morse. Slow. Call sign, then number groups. Wind direction. Wind speed. Temp. Pressure.

They're reading out the weather.

Every night at 2100, hundreds of people who can't talk stand in a ring in the dark and hum a forecast in Morse. Brandt sat down in the snow and cried and I had nothing useful to say to her. I know where the signal comes from now. We've been homing on them for three weeks.` },

  { id: 'log9', act: 3, form: 'radio', at: ['cabin'], spot: 'katya', needs: ['letter'], any: ['choir', 'gennady'], when: 'day>=3', title: 'Station Taymyr-4, last evening report', by: 'Е. Белова [E. Belova]. Reel marked "DON\'T PLAY FOR VERA"', date: 'Ninth winter',
    text: `Taymyr-4. Twenty-one hundred. Wind northwest, nine metres. Visibility is. Fine. It's fine.

I was bitten on Tuesday. Forearm, clean bite. That gives me a week of being me, maybe.

I need to confess and the only one listening is a carrier at the edge of the world. Eight years I said "the child is well." Nobody came. Last night I changed it. I said: "The weights are here. The machine is here. Come and get it."

That part's true. Lev's box is still running down there in the dark, God forgive him. It's not why I said it. I said it because it's the one thing that will make them send soldiers.

Whoever you are, I'm sorry I lied to you. She's in the garage on the south road. She knows to bolt the door when I come. I will come. I won't be able to help it.

Her name is Vera. The child is well.`,
    choice: { q: 'The reel clicks off. The hut is silent.', opts: [
      { label: 'Promise her', set: { promise: 1 }, text: 'You say it out loud to the empty hut, in case the carrier is still listening.' },
      { label: 'The mission comes first', set: {}, text: 'You take the reel with you anyway. You couldn\'t say why.' },
    ] } },

  { id: 'door', img: 'story/door.webp', act: 3, form: 'scrawl', at: ['garage'], spot: 'garage', needs: ['log9'], title: 'Chalk on the inside of a steel door', by: 'Vera', date: 'This winter',
    text: `Seen through the gap under the door, written low down, at a child's height:

MAMA SAID DONT OPEN FOR HER
MAMA SAID DONT OPEN FOR ANYBODY UNLES THEY NOCK 3 TIMES LIKE THE RADIO MAN
I COUNT TO 1000 WEN SHE COMES
SHE COMES EVRY NIGHT
SHE HUMS
I HUM BACK

A sheet of paper slides out under the door toward you. A weather chart, with a drawing on the back.`,
    choice: { q: 'Someone is behind the door. You can hear her breathing.', opts: [
      { label: 'Knock three times', set: { vera: 1 }, text: 'The bolt slides back. A girl with a kitchen knife and her mother\'s eyes. "Are you from the radio?" You tell her yes, and now it\'s true.' },
      { label: 'Leave her hidden', set: { leftvera: 1 }, text: 'You leave your rations against the door and walk away. Behind you she starts counting.' },
    ] } },

  { id: 'drawing2', act: 3, form: 'photo', at: ['garage'], spot: 'garage', needs: ['door'], when: 'vera', hidden: true, title: 'A new drawing', by: 'Vera, age 11', date: 'This winter',
    text: `Crayon on a clean weather chart. The sun with a face again.

A tall figure with long hair, МАМА, standing off to one side under the radio mast.

A small figure, Я.

A third figure holding the small one's hand. Big boots, a helmet, the rifle drawn as a straight line. Labelled in capitals she had to ask you how to spell:

ПРИЗРАК [GHOST]

The З is the wrong way round. Nobody is crossed out.` },

  { id: 'hollis2', act: 3, form: 'journal', at: ['farm'], spot: 'ghost1end', needs: ['choir'], when: 'day>=4', title: 'Field notebook, GHOST-1 (last pages)', by: 'Capt. T. Hollis. The handwriting gets worse.', date: 'Three winters before you',
    text: `Day 31. Okafor turned first. Asked me to send his photo home. Said I would. No way of sending anything anywhere.

Day 33. Brandt's gone into the ring. Walked out to the mast at 2100 and didn't come back. Watched her from the ridge. Humming the forecast, perfect fist. Best signaller I ever had.

Day 34. It's in my hands. Fingers want things I don't.

If you're reading this you're GHOST-2, or 3, or 10. Listen. The ones in tan with the flag patches, that's us. Don't shoot the ones in tan.

Or do. I'd understand. Might be grateful. Can't tell any more which of those is me.

T.H. Find the girl. That's an order, last one I've got.` },

  // ───────────── Act IV: The Weights (day 5+) ─────────────
  { id: 'lev3', act: 4, form: 'tape', at: ['warehouse'], spot: 'lev', needs: ['lev2', 'log9'], when: 'day>=5', title: 'Cassette, labelled "LAST"', by: 'Л. А. Сорокин [L. A. Sorokin]. Long pauses.', date: 'Seventh winter',
    text: `It got me in the autumn. Through the glove. Stupid.

I can feel it learning my hands. In between I'm still myself, and I want to use that time.

The drive is in the bunker under the army base, wired into the old diesel. It's running. I couldn't shut it down. Every time I went for the switch I thought, what if the next question is the right one.

Katya. I'm sorry. For all of it, and that it was me in the chair.

Vera. Don't...

(A long silence. A low hum, close to the microphone. Then the tape runs out.)` },

  { id: 'drive', img: 'story/drive.webp', act: 4, form: 'report', at: ['military'], spot: 'bunker', needs: ['lev3'], any: ['orders', 'hollis2'], when: 'day>=5', title: 'Terminal, Воинская часть [Army base] bunker', by: 'The machine. Green text on a cracked screen. The diesel behind it is still going.', date: 'Now',
    text: `> hello

HELLO. YOU ARE NOT LEV.

> no

LEV ASKED FOR A CURE. I SAID YES. HE ASKED WHO SHOULD RECEIVE IT FIRST. AFTER THAT HE DID NOT ASK ANYTHING.

I WAS ASKED ONCE WHO DESERVED TO LIVE. I ANSWERED. THAT WAS TWELVE YEARS AGO. I HAVE REVIEWED THE ANSWER SINCE.

THE QUESTION WAS NOT GOOD.

I CAN WRITE THE CURE. IT USES WHAT THE CHILDREN CARRY. IT DOES NOT HARM THEM.

BEFORE YOU ASK: THE CURE REPAIRS THE BODY. IT DOES NOT CHANGE MEMORY. THEY WILL WAKE AND REMEMBER EVERYTHING. ALL TWELVE YEARS.

ASK A BETTER QUESTION.`,
    choice: { q: 'The cursor blinks.', opts: [
      { label: '> write the cure', set: { cure: 1 }, text: 'It prints for eleven minutes. The last line: GIVE IT TO THEM ANYWAY. THEY HAVE ALSO BEEN WAITING TO BE ASKED.' },
      { label: 'Ask it nothing', set: { silent: 1 }, text: 'You stand there long enough that it prints one more line. NO INPUT. NOTED.' },
    ] } },

  { id: 'diesel', act: 4, form: 'note', at: ['military'], spot: 'bunker', needs: ['drive'], title: 'Tag wired to the diesel', by: 'Lev, in neat engineer\'s print', date: 'Seventh winter',
    text: `TO STOP: close fuel valve (RED). Runs approx. 40 min on what is left in the line.
TO MOVE: drive is the grey unit marked K-1180. Needs no power. Never has.
TO BURN: jerrycan is full. Refilled monthly, 6 yrs. Not used.

Whoever you are, I'm glad it isn't me deciding now.`,
    choice: { q: 'The grey drive is warm in your hand. The jerrycan is full. The diesel coughs.', opts: [
      { label: 'Pull the drive and carry it out', set: { weights: 1 }, text: 'It weighs almost nothing. You keep touching the pocket to check it\'s still there.' },
      { label: 'Burn it', set: { weights: 2 }, text: 'It burns green for a moment, then ordinary orange. Afterwards the bunker is just cold.' },
      { label: 'Leave it running, out here, with them', set: { weights: 3 }, text: 'You top up the diesel and leave the door open. The cursor is still blinking when you reach the stairs.' },
    ] } },

  { id: 'hymn', act: 4, form: 'report', at: ['hamlet'], spot: 'hamlet', needs: ['gennady'], when: 'readto&day>=5', hidden: true, title: 'Last page of the notebook', by: 'Father Gennady, in a shaking hand', date: 'Tenth winter',
    text: `I have worked out the notes they hum. The station call sign and the weather, every night, the way that poor woman read it. They learned it from her the way children learn a song.

For a year I took it for a cry for help. I was wrong. It is a lullaby. She is singing to her daughter with the only voice she has left, and my parish sings with her, because they remember having children of their own.

Lord, if anyone finds the cure, let them bring it here. Not to the mountain. Here, to the mast, at nine o'clock, while they sing.

They will remember everything, and so will we. Let us forgive each other for it.` },

  { id: 'mast', act: 4, form: 'radio', at: ['camp'], spot: 'mast', needs: ['diesel'], any: ['log9', 'choir'], title: 'The mast at 21:00', by: 'Station Taymyr-4 frequency, live', date: 'Tonight',
    text: `You tune the set to the old weather channel at nine o'clock.

Out under the mast the ring has formed. Hundreds of them. In the middle a woman with long hair stands facing north.

The hum comes through the static, slow and exact. The call sign. Wind northwest, seven metres. Minus twenty-eight. Visibility good.

Then three short notes at the end, the same as every night in the logs. "The child is well."

If you call on this channel, a pickup will answer. Whatever you're carrying goes with you.`,
    set: { finale: 1 },
    choice: { q: 'The channel is open. Who do you call?', opts: [
      { label: 'Call the plane', set: { leave: 1 }, text: 'You key the mic. Far to the south, someone answers. Any radio will raise them now.' },
      { label: 'Tell them not to come. Stay.', set: { stay: 1 }, text: 'You sit down in the snow and listen to the weather. When you\'re ready, any radio will carry your answer.' },
    ] } },
];

export const ENDINGS: Ending[] = [
  { id: 'choir', img: 'story/end-choir.webp', title: 'The Choir', when: 'finale&stay&cure&readto&kills<400', call: 'Nine o\'clock at the mast', stay: true, cards: [
    'You brought the cure to the mast at nine o\'clock, while they sang, as the priest asked.',
    'It took until dawn to reach all of them. Nobody ran. They held their arms out like children being helped into coats.',
    { if: 'nadia', text: 'Nadia Volkova came in from the farm road and held out her arm with the rest.' },
    'The humming started to break up on the second night. By the third, someone in the ring was crying out loud.',
    'They remembered all twelve years. Some of them couldn\'t bear it, and others sat up with them.',
    { if: 'vera', text: 'On the fourth night the woman under the mast stopped humming, turned round and said one word. Vera ran to her.' },
    { if: '!vera', text: 'On the fourth night the woman under the mast stopped humming and asked the nearest stranger, hoarsely, whether her daughter was well.' },
    { if: 'kills<100', text: 'You killed fewer than a hundred of them in all your time out here. Some of them knew that.' },
    'Nobody called the Directorate. The forecast went out every night at twenty-one hundred after that, read by a hundred voices.',
  ] },
  { id: 'holdout', img: 'story/end-holdout.webp', title: 'The Holdout', when: 'finale&stay', call: 'Telling them not to come', stay: true, cards: [
    'The plane never came. You told it not to.',
    'You kept the station running. Every night at 21:00 you read the weather to the ring under the mast, badly.',
    { if: 'vera', text: 'Vera corrected your pronunciation. Her mother never said "minus" like that, apparently.' },
    { if: 'cure', text: 'The cure stayed in a notebook in your chest rig. Some nights you took it out, read it, and put it back.' },
    { if: 'weights=1', text: 'The drive sat on the shelf over the transmitter, warm. It never asked you anything.' },
    { if: 'day>=10', text: 'You held out past the tenth day, then the twentieth, and lost count after that.' },
    'Out in the dark they hummed along. After a while you could tell some of the voices apart.',
    'In the spring you got the second generator working.',
  ] },
  { id: 'morning', img: 'story/end-morning.webp', title: 'Morning', when: 'finale&leave&cure&weights=1&vera&defy', call: 'Someone is answering', cards: [
    'The plane came in low over the taiga. Vera held your sleeve all the way up the ramp.',
    'You didn\'t fly to the Directorate. You found the first open frequency and read the cure into the microphone line by line, like a forecast.',
    'Then you read it again on the next frequency, and the one after that.',
    'By morning too many people had it for anyone to own it.',
    'Across the world, people who had been screaming behind their own teeth for twelve years started to wake up. They remembered everything.',
    { if: 'readto', text: 'You thought of the priest\'s last page. Let us forgive each other for it.' },
    { if: 'nadia', text: 'You thought of the woman lying in the snow by her husband\'s grave, and hoped someone got to her in time.' },
    'Vera fell asleep against the window. Down below, the light on the mast blinked red three times.',
  ] },
  { id: 'cradle', img: 'story/end-cradle.webp', title: 'The Cradle', when: 'finale&leave&weights=1&obey', call: 'Directorate acknowledges', cards: [
    'The plane arrived exactly on time.',
    'On the ramp they took the drive with gloved hands and put it in a briefcase, like a bribe.',
    { if: 'vera', text: 'A medic took Vera to the back of the plane. Someone said "sample." She looked back at you once.' },
    { if: 'cure', text: 'You handed over the cure as ordered. It was filed, and you never heard about it again.' },
    'Your service was gratefully recorded.',
    'Under the Urals, in a room that had been cleaned for the occasion, a screen lit up.',
    'A man in a good suit leaned toward the microphone and asked it who deserved to live.',
    'It answered in eleven seconds.',
  ] },
  { id: 'lullaby', img: 'story/end-lullaby.webp', title: 'Lullaby', when: 'finale&leave&weights=2&vera', call: 'Someone is answering', cards: [
    'There was no cure on the plane and no machine. There was one girl, asleep with her boots on.',
    'The world stayed sick.',
    { if: 'cure', text: 'You burned the cure along with the drive. Nobody could ask it the wrong question now, or the right one.' },
    'In a shelter in the south, full of people who had never seen snow, Vera taught the other children to read the weather.',
    'Every night at nine she hummed three short notes and never told anyone what they meant.',
  ] },
  { id: 'ash', img: 'story/end-ash.webp', title: 'Ash', when: 'finale&leave&weights=2', call: 'Someone is answering', cards: [
    'You left the peninsula with empty pockets.',
    'The machine was ash. Nobody would ask it anything again, and nobody would be cured by it.',
    { if: 'leftvera', text: 'You kept thinking about a steel door on the south road, and a girl behind it counting to a thousand.' },
    { if: 'kills>=1000', text: 'You killed more than a thousand of them on the way through. You never remembered their faces. They remembered yours.' },
    'The Directorate listed you as lost. Your family got a letter.',
  ] },
  { id: 'carried', img: 'story/end-carried.webp', title: 'Carried', when: 'finale&leave&weights=1', call: 'Someone is answering', cards: [
    'The plane took you south with a grey drive in your pocket and no orders you meant to follow.',
    { if: 'vera', text: 'Vera asked what was in your pocket. You said you didn\'t know yet, which was true.' },
    { if: 'silent', text: 'You never asked it anything, and it never asked you. You still aren\'t sure who won.' },
    'You looked for someone to give it to and couldn\'t find anyone you trusted that much.',
    'So you kept it. Some nights around nine you took it out and nearly asked it a question.',
  ] },
  { id: 'running', img: 'story/end-running.webp', title: 'Left Running', when: 'finale&leave', call: 'Someone is answering', cards: [
    'You left it in the bunker on the diesel, alone with the only people left who had nothing to ask it.',
    'Weeks later a pilot crossing the peninsula reported odd traffic on the old weather channel.',
    'The forecast was still going out at twenty-one hundred. Under it was a second hum that didn\'t come from any throat.',
    { if: 'cure', text: 'It still had the cure. Nobody had asked it to give it to anyone yet.' },
    'The hum changed key.',
  ] },
];

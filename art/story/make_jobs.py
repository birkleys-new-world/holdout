"""Builds jobs.json for the found-story illustrations (Style Forge, low quality)."""
import json, os

S = ("Painterly digital matte painting, cold desaturated palette of grey-blue, slate and bone white with one faint warm amber light, "
     "heavy overcast Siberian Arctic winter, blowing snow, soft muted brushwork, film grain, bleak and quiet, horror implied not shown, "
     "no gore, no blood, the infected are ordinary people in worn winter clothes, wide cinematic framing. "
     "no text, no letters, no logos, no watermark. Subject: ")
SUBJ = {
    'drawing': "a child's crayon drawing taped inside a frosted window of an abandoned wooden house; a mother, a child and a thin radio mast; one figure scribbled out; snowy empty village street beyond the glass.",
    'barn': "inside a dim wooden barn at night, a man in a sheepskin coat sits on a stool reading a book by an oil lamp to a woman standing silently behind boarded slats, her face in shadow.",
    'log1': "a small meteorologist's hut on the tundra at dusk, one warm lit window, an old reel-to-reel radio transmitter on a desk inside, a thin radio mast behind with a red light, endless snow.",
    'clinic': "a cold abandoned Soviet clinic room, an empty restraint bed beside a fogged window with a faint finger-drawn smear in the condensation, grey daylight, medical cart with empty ampoules.",
    'hollis1': "five special forces soldiers in white winter camouflage walking in single file across a snowy plain toward a ruined Soviet army base, seen from behind, small against the landscape.",
    'lev1': "a cassette tape and an old portable cassette recorder on a frosted metal workbench in a dark warehouse, a single bare bulb, breath-fog cold, an engineer's tools nearby.",
    'choir': "at night hundreds of silent people in ragged winter coats walking in slow concentric rings around a tall steel weather mast with a blinking red light, all facing north, seen from a distant ridge.",
    'door': "a heavy steel garage door in a snowy ruined town at night, a thin line of lamp light under the door, small fresh footprints in the snow leading to it, a lone figure standing far off in the dark.",
    'drive': "a cracked old CRT terminal glowing green in a concrete bunker, a grey hard drive plugged in beside it, a diesel generator behind with a warm amber indicator, cables, cold breath in the air.",
    'end-choir': "dawn over a snowy tundra, a crowd of people around a tall radio mast slowly sitting down in the snow and holding each other, strangers wrapping blankets around them, pale hopeful light.",
    'end-holdout': "a lonely lit weather station hut under a radio mast at night, a figure at the window with a microphone, a ring of distant silhouettes standing in the snow outside, listening.",
    'end-morning': "a transport plane flying low over snowy taiga at first light, inside its window a girl asleep against the glass, far below a radio mast blinking red, soft dawn.",
    'end-cradle': "a sterile underground room beneath mountains, a man in a good suit leaning toward a microphone before a large glowing screen, a briefcase open on the table, cold clinical light.",
    'end-lullaby': "a crowded underground shelter in a warmer southern place, a young girl in a big coat sitting with other children, pointing at a hand-drawn weather chart on the wall, a single lamp.",
    'end-ash': "a burning metal barrel in the snow at the edge of a frozen airstrip, grey smoke rising, a lone soldier walking away toward a waiting plane, empty-handed.",
    'end-carried': "a soldier in winter gear sitting alone in a dim plane cabin at night, holding a small grey hard drive in an open palm, looking at it, window showing dark clouds.",
    'end-running': "an empty concrete bunker at night, a green terminal screen still glowing, a diesel generator running, snow drifting in through an open blast door, no one there.",
}
jobs = [{"name": f"holdout-story-{k}", "prompt": S + v, "count": 1, "width": 1536, "height": 1024,
         "quality": "low", "model": "gpt-image-2.5-flare", "folder": "Holdout story"} for k, v in SUBJ.items()]
json.dump(jobs, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jobs.json'), 'w'), indent=1)
print(len(jobs))

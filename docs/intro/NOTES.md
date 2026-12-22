# Intro and music notes

## Opening cinematic (built)
- Code: `src/view/intro.ts` (the `SHOTS` table holds every cut, caption and timing). Runs 4:18, cut to the Murphy test track.
- When: a new solo game plays it on Start (not Resume). In co-op it plays for everyone when the host starts the world; the world waits until players finish it. Late joiners skip it. Also under **Watch intro** on the main menu.
- Skip: Enter (or Esc). In co-op every player has to press Enter; the corner shows `2/3 pressed Enter`. Server side: `skip` votes in `src/net/room.ts`, test `test/intro.test.ts`.
- Shots: `public/intro/shots/*.webp`, 64 stills (constructivist for the fall, briefing look for the Ghosts, no plane/parachute). Prompts: `art/intro/jobs.json`, `art/intro2/jobs.json`.
- **27 shots are placeholders** (copies of other shots) because the OpenAI account behind Style Forge ran out of credits mid-batch. List: `public/intro/PLACEHOLDERS.txt`. Top up and regenerate those names from `art/intro2/jobs.json`, convert to webp, overwrite; no code change needed.
- Fonts: Oswald (captions) and Share Tech Mono (briefing lines), both SIL OFL, bundled in `public/intro/fonts/`.
- Check a cut: add `#introAt=95` to the address. Shareable video: `python3 tools/render_intro.py` writes `docs/intro/intro-preview.mp4` from the same SHOTS table.

## Music slot
Drop one file into `public/intro/` named `music.mp3` (or `music.mp4`, `.m4v`, `.m4a`, `.ogg`, `.webm`, `.wav`) and commit it. It plays under the intro automatically and fades out at the end. For an `.mp4` only the soundtrack is used. With no file the intro runs silent.

Licence check before committing a track: it must be public domain, CC0, or a licence we hold. "In the House - In a Heartbeat" (John Murphy) is copyrighted and needs a sync licence.

## Lobby music (decided, not built yet)
- **Gathering Darkness** by Kevin MacLeod (incompetech.com), CC BY 4.0. Use it for the main menu / lobby.
- Required credit: "Gathering Darkness" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/
- Its biggest drop-and-surge is around 2:55; loop from the start for the menu.

## Other options considered
Holst *Mars* (attribution recording), Dvořák *New World* finale (PD), Wagner *Valkyries* (PD), Verdi *Dies Irae* (CC BY-SA), Mussorgsky *Night on Bald Mountain* (PD, draft edit in this folder, not used), MacLeod *Ossuary 5 - Rest*, *Five Armies*, *Long Note Four*, *Heroic Age* (CC BY 4.0).

## Voice-over (not built)
Recommended: TTS briefing voice with a radio filter, ~70 s for the script. Would go in as `public/intro/voice.mp3` with a small change to `intro.ts`.

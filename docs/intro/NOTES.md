# Intro and music notes

## Opening cinematic (built)
- Code: `src/view/intro.ts` (the `SHOTS` table holds every cut, caption and timing). Runs 4:18, cut to `public/intro/music.ogg`.
- When: a new solo game plays it on Start (not Resume). In co-op it plays for everyone when the host starts the world; the world waits until players finish it. Late joiners skip it. Also under **Watch intro** on the main menu.
- Skip: Enter (or Esc). In co-op every player has to press Enter; the corner shows `2/3 pressed Enter`. Server side: `skip` votes in `src/net/room.ts`, test `test/intro.test.ts`.
- Shots: `public/intro/shots/*.webp`, 64 stills (constructivist for the fall, briefing look for the Ghosts, no plane/parachute). Prompts: `art/intro/jobs.json`, `art/intro2/jobs.json`.
- Fonts: Oswald (captions) and Share Tech Mono (briefing lines), both SIL OFL, bundled in `public/intro/fonts/`.
- Check a cut: add `#introAt=95` to the address. Shareable video: `python3 tools/render_intro.py` writes `docs/intro/intro-preview.mp4` from the same SHOTS table (big, and not kept in git).

## Music
- `public/intro/music.ogg`: Mussorgsky, *Night on Bald Mountain*, Skidmore College Orchestra via Musopen, marked public domain: https://commons.wikimedia.org/wiki/File:Modest_Mussorgsky_-_night_on_bald_mountain.ogg
- Remake or re-cut it: `python3 tools/intro_music.py <recording.ogg>`. It also prints the accents to time shots against.
- To swap it, keep ONE `music.*` file in `public/intro/` (mp3, mp4, m4v, m4a, ogg, webm or wav). With none the intro runs silent.
- Only commit music that is public domain, CC0, or licensed to us. No YouTube downloads, not even as a test: git keeps every file forever.

## Lobby music (decided, not built yet)
- **Gathering Darkness** by Kevin MacLeod (incompetech.com), CC BY 4.0. Use it for the main menu / lobby.
- Required credit: "Gathering Darkness" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/
- Its biggest drop-and-surge is around 2:55; loop from the start for the menu.

## Other options considered
Holst *Mars* (attribution recording), Dvořák *New World* finale (PD), Wagner *Valkyries* (PD), Verdi *Dies Irae* (CC BY-SA), Mussorgsky *Night on Bald Mountain* (PD, the one we use), MacLeod *Ossuary 5 - Rest*, *Five Armies*, *Long Note Four*, *Heroic Age* (CC BY 4.0).

## Voice-over (not built)
Recommended: TTS briefing voice with a radio filter, ~70 s for the script. Would go in as `public/intro/voice.mp3` with a small change to `intro.ts`.

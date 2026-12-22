# Intro and music notes

## Opening cinematic (built)
- Code: `src/view/intro.ts`. Plays on first launch (after a "Project Ghost, click to begin" card, which browsers need before sound), then from **Watch intro** on the main menu. Co-op guests (`#join=` links) never get it automatically.
- Hold any key or mouse button for 0.8 s to skip. Runs 4:18, cut to the Murphy test track (testing only: it needs a licence or a replacement before release; a new track means retiming `SHOTS`).
- Shots: `public/intro/shots/*.webp` (20 low-poly stills, constructivist for Acts I-II, intel-briefing for Act III). Prompts in `art/intro/jobs.json`, contact sheet `art/intro/sheet.jpg`. Made through Birkley.OS Style Forge (gpt-image low quality, $0.10 for the set).
- Timings and lines: the `SHOTS` table at the top of `intro.ts`. Change `at` (seconds) to retime cuts to the music.
- Check a shot quickly: open the game with `#introAt=95` in the address to start at 1:35.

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

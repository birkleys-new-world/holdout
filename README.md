# Holdout (Godot)

Top-down tactical zombie survival, rebuilt in Godot 4.8 (GDScript). The web version in `Documents\Holdout` is unchanged.

**Play:** double-click `Play.cmd`. **Edit:** `Open in Godot.cmd`. **Tests:** `Run tests.cmd`.

## Milestone 1: the core (this build)
- Movement as settled in the web version: quick walking, weighty turning, sprint, crouch, prone (Z), slow walk (X), lean (hold Alt + A/D), vaulting (Space), planted feet, gun sway that settles when you hold still.
- Guns: M9, MP5, M4, R870, hunting rifle. Real reload steps (mag out, stow or drop, mag in, rack), you only roughly know how full a magazine is unless you check (T), bullets with travel time and drop, wall penetration, ricochets, screen punch per gun.
- Zombies: walkers, runners (run only at night), brutes. They hear and see you, path round walls, climb through windows, bash doors and walls, flinch from hits, lose limbs and crawl, and fall as ragdolls.
- Destructible walls (brick, concrete, wood, siding, drywall, sandbags) that collapse when unsupported; doors (E), glass, grenades (G).
- Line of sight: what your character can't see is veiled and zombies there aren't drawn. Leaning moves your eyes.
- Test area: `scenes/main.tscn`, made by `tools/make_test_area.py`. Edit it in Godot freely; walls are `Wall` nodes (see the notes at the top of `scripts/wall.gd`).

Dev keys: F1 help, F2 more zombies, F3 god mode, F4 infinite ammo, Enter to restart after dying.

## Layout
- `scripts/config.gd`: every tuning number.
- `scripts/player.gd`, `zombie.gd`, `ballistics.gd`, `wall.gd`, `grid.gd`: the rules.
- `scripts/player_view.gd`, `gun_models.gd`, `fx.gd`, `sfx.gd`, `hud.gd`, `vision.gd`: looks and sound.
- `scripts/world.gd`: the tick order, controls and camera.
- Sounds are generated in code; drop `sounds/<name>.wav` in to replace one (names in `sfx.gd`).

## Next phases
Open world generation, day/night, loot and inventory, fortifying, then co-op over the Cloudflare tunnel, then an exported .exe.

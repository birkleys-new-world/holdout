class_name Gun
extends RefCounted
## One gun and its state: rounds in the magazine (or tube), one in the chamber, and the fire mode.

var id := "pistol"
var def: Dictionary
var mag := 0          # rounds in the magazine or tube; -1 when the magazine is out
var chamber := true
var mode := 0

static func make(gun_id: String) -> Gun:
	var g := Gun.new()
	g.id = gun_id; g.def = Config.WEAPONS[gun_id]
	g.mag = g.def.capacity; g.chamber = gun_id != "hands"
	return g

func has_mag() -> bool: return mag >= 0
func fire_mode() -> String: return def.modes[mode]

class_name PlayerInput
extends RefCounted
## Everything a player asks for in one tick. Plain data, so co-op can later send it over the network.

var move := Vector2.ZERO      # world x, z; length <= 1
var aim := Vector3(0, 1.3, 5) # point in the world being aimed at
var fire := false
var ads := false
var sprint := false
var crouch := false
var prone := false
var slow := false
var lean := 0.0               # -1 left, 1 right
var reload := false
var check := false
var mode := false
var shove := false
var nade := false
var light := false
var use := false
var bandage := false
var vault := false
var slot := -1

func duplicate_input() -> PlayerInput:
	var o := PlayerInput.new()
	for p in ["move", "aim", "fire", "ads", "sprint", "crouch", "prone", "slow", "lean", "reload", "check", "mode", "shove", "nade", "light", "use", "bandage", "vault", "slot"]:
		o.set(p, get(p))
	return o

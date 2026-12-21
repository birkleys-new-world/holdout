extends Node
## The running match: who is in it, and how its parts talk. Reachable from any script as Game.

## Everything the look-and-sound side reacts to: shots, impacts, blood, sounds, messages.
## e.t says what happened; the rest of the keys depend on it.
signal event(e: Dictionary)

var rng := RandomNumberGenerator.new()
var players: Array = []      # Player
var zombies: Array = []      # Zombie
var grid: Grid
var world: Node3D            # where spawned things go
var ballistics: Ballistics
var tick := 0
var time := 0.0
var shooter: Node = null     # who fired the bullet being processed, for kill credit
var kills := 0
var night := false           # runners run at night
var light := 1.0              # daylight 0..1: how far zombies see
var god := false             # dev: no damage
var infinite_ammo := false   # dev
## Where the last loud noise was. Alert zombies head there.
var noise_at := {"x": 0.0, "z": 0.0, "t": 0.0}

func emit(e: Dictionary) -> void:
	event.emit(e)

func say(p: Node, text: String) -> void:
	emit({"t": "msg", "p": p, "text": text})

func sound(id: String, at: Vector3, who: Node = null) -> void:
	emit({"t": "sound", "id": id, "pos": at, "p": who})

func space() -> PhysicsDirectSpaceState3D:
	return world.get_world_3d().direct_space_state

## A physics ray. Returns {} on a miss, else Godot's hit dictionary (position, normal, collider, shape).
func cast_ray(from: Vector3, dir: Vector3, length: float, mask: int, exclude: Array[RID] = []) -> Dictionary:
	var q := PhysicsRayQueryParameters3D.create(from, from + dir * length, mask, exclude)
	q.hit_back_faces = false
	return space().intersect_ray(q)

## Line of sight between two points: only opaque things block it.
func can_see(a: Vector3, b: Vector3) -> bool:
	if a.distance_to(b) < 0.3: return true
	return space().intersect_ray(PhysicsRayQueryParameters3D.create(a, b, Config.MASK_SIGHT)).is_empty()

## Zombies within earshot who aren't already after someone come and look.
func noise(x: float, z: float, radius: float) -> void:
	var heard := false
	for zb in zombies:
		if Vector2(zb.position.x - x, zb.position.z - z).length() < radius:
			heard = true
			if not zb.aware: zb.alert = maxf(zb.alert, 12.0)
	if heard and (noise_at.t <= 0.0 or radius > 6.0): noise_at = {"x": x, "z": z, "t": 12.0}

func nearest_player(x: float, z: float) -> Array:
	var best: Node = null; var bd := 1e9
	for p in players:
		if not p.alive: continue
		var d := Vector2(p.position.x - x, p.position.z - z).length()
		if d < bd: bd = d; best = p
	return [best, bd]

## Who a zombie goes for: the nearest living player.
func prey(x: float, z: float) -> Array:
	return nearest_player(x, z)

func hurt_player(p: Player, dmg: float, bleed: float, dx: float, dz: float) -> void:
	if not p.alive or dmg < 0.5 or god: return
	if p.vest:
		var v: Dictionary = Config.ITEMS[p.vest.id]
		p.vest.dura -= dmg; dmg *= 1.0 - v.block; bleed *= 0.5
		if p.vest.dura <= 0: p.vest = null; say(p, "Your armour is ruined")
	p.hp -= dmg; p.pain = minf(1.0, p.pain + dmg / 30.0)
	p.vel.x += dx * 1.6; p.vel.z += dz * 1.6
	if rng.randf() < bleed: p.bleed = mini(3, p.bleed + 1)
	emit({"t": "hurt", "p": p, "dmg": dmg, "dx": dx, "dz": dz})
	emit({"t": "blood", "pos": p.position + Vector3(0, 1.2, 0), "dir": Vector3(dx, 0, dz), "amount": 0.6})
	if p.hp <= 0: kill_player(p)

func kill_player(p: Player) -> void:
	p.alive = false; p.hp = 0
	emit({"t": "dead", "p": p})

func step_world(dt: float) -> void:
	tick += 1; time += dt
	noise_at.t = maxf(0.0, noise_at.t - dt)

class_name Zombie
extends CharacterBody3D
## A zombie: senses, chasing, attacking, breaking in. Bullets hit its body parts (see Rig), not a capsule.
## Ported from the web version's zombies.ts.

const SHADER := preload("res://shaders/zombie.gdshader")
enum { CLOTH, SKIN, DARK }

var type := "walker"
var def: Dictionary
var zid := 0
var alive := true
var yaw := 0.0
var scale_k := 1.0
var hp := 125.0
var limb := {}
var mask := Rig.ALL
var crawl := false
var top_speed := 1.2
var vel := Vector3.ZERO
var aware := false
var sees := false
var alert := 0.0
var lost := 0.0
var attack_t := 0.0
var target := ""          # "player" or "structure"
var bash_cell := -1
var struck := false
var stagger := 0.0
var stagger_amt := 0.0
var flinch := 0.0
var flinch_amt := 0.0
var fdx := 0.0
var fdz := 0.0
var twist := 0.0
var phase := 0.0
var gait := 0.0
var raise := 0.0
var climb = null          # {t, from, to}
var wander_yaw := 0.0
var wander_t := 0.0
var stuck := 0.0
var groan_t := 3.0
var path := PackedVector2Array()
var path_t := 0.0
var pose := Rig.Pose.new()
var fade := 0.0           # 0 hidden .. 1 seen: zombies out of your sight are not drawn
var parts: Array = []     # MeshInstance3D per body part
var look := {}

static var _meshes := {}

func setup(kind: String, at: Vector3, id: int) -> void:
	type = kind; def = Config.ZOMBIES[kind]; zid = id
	var r := Game.rng
	scale_k = def.scale * (0.95 + float(id * 7919 % 101) / 1000.0)
	hp = def.hp; limb = {"head": def.head, "armL": def.limb, "armR": def.limb, "legL": def.limb, "legR": def.limb}
	top_speed = r.randf_range(def.speed[0], def.speed[1])
	yaw = r.randf_range(-3, 3); wander_yaw = yaw; phase = r.randf_range(0, 6); groan_t = r.randf_range(1, 8)
	position = at

func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	collision_layer = Config.L_ZOMBIE; collision_mask = Config.L_SOLID | Config.L_PLAYER | Config.L_ZOMBIE
	var rad := 0.36 if type == "brute" else 0.25
	var cs := CollisionShape3D.new(); var cap := CapsuleShape3D.new(); cap.radius = rad; cap.height = 1.64; cs.shape = cap; cs.position.y = 0.9
	add_child(cs)
	_make_look()
	var mat := ShaderMaterial.new(); mat.shader = SHADER
	for i in Rig.PARTS:
		var mi := MeshInstance3D.new(); mi.mesh = mesh_for(i); mi.material_override = mat; mi.top_level = true
		mi.set_instance_shader_parameter("cloth", look.cloth); mi.set_instance_shader_parameter("skin", look.skin)
		mi.set_instance_shader_parameter("pants", look.pants); mi.set_instance_shader_parameter("blood", look.blood)
		add_child(mi); parts.append(mi)
	pose_now()
	draw_pose(pose)

func _make_look() -> void:
	var r := RandomNumberGenerator.new(); r.seed = zid * 48271 + 1
	var cloths := [0x3b3f33, 0x4d3a2c] if type == "brute" else [0x6f2f2a, 0x74622e, 0x7a4426] if type == "runner" else [0x4a5560, 0x5d5446, 0x3f4f3c, 0x6a5f58, 0x40465a, 0x707060, 0x5a3f3f, 0x7a7468]
	look = {
		"cloth": Kit.col(cloths[r.randi() % cloths.size()]),
		"skin": Color.from_hsv(r.randf_range(0.1, 0.2), r.randf_range(0.25, 0.45), r.randf_range(0.2, 0.32)),
		"pants": Kit.col([0x2b303a, 0x39322a, 0x2d3329, 0x44403a, 0x232326][r.randi() % 5]),
		"blood": r.randf_range(0.15, 0.62),
	}

## Body part meshes. Vertex colour red, green, blue mark clothes, skin and dark cloth; the shader paints them per zombie.
static func mesh_for(part: int) -> Mesh:
	var key: String = ["head", "chest", "pelvis", "uarm", "farm", "uarm", "farm", "thigh", "shin", "thigh", "shin"][part]
	if _meshes.has(key): return _meshes[key]
	var C := Color(1, 0, 0); var S := Color(0, 1, 0); var D := Color(0, 0, 1)
	var k := Kit.new()
	match key:
		"head": k.box(0.185, 0.235, 0.205, 0, 0.005, 0, S).box(0.13, 0.08, 0.1, 0, -0.085, 0.06, S).box(0.195, 0.11, 0.2, 0, 0.085, -0.02, D).box(0.04, 0.05, 0.04, 0, 0, 0.11, S)
		"chest": k.box(0.4, 0.3, 0.23, 0, 0.07, 0, C).box(0.33, 0.28, 0.2, 0, -0.1, 0, C).box(0.11, 0.09, 0.11, 0, 0.22, 0.01, S)
		"pelvis": k.box(0.33, 0.22, 0.21, 0, 0, 0, D)
		"uarm": k.box(0.125, 0.3, 0.13, 0, 0, 0, C)
		"farm": k.box(0.1, 0.17, 0.1, 0, 0.075, 0, C).box(0.08, 0.15, 0.08, 0, -0.04, 0, S).box(0.065, 0.12, 0.09, 0, -0.13, 0.01, S)
		"thigh": k.box(0.165, 0.42, 0.175, 0, 0, 0, D)
		"shin": k.box(0.125, 0.4, 0.135, 0, 0.02, 0, D).box(0.11, 0.09, 0.26, 0, -0.18, 0.05, D)
	_meshes[key] = k.build()
	return _meshes[key]

func pose_input() -> Dictionary:
	var s := sin(yaw); var c := cos(yaw)
	return {"id": zid, "scale": scale_k, "phase": phase, "gait": gait, "raise": raise,
		"attack": attack_t / def.attack if attack_t > 0 else 0.0, "stagger": stagger_amt, "crawl": crawl,
		"climb": climb.t if climb else 0.0, "flinch_z": (fdx * s + fdz * c) * flinch_amt, "flinch_x": (fdx * c - fdz * s) * flinch_amt, "twist": twist * flinch_amt}

## The pose bullets are tested against, at the zombie's current position.
func pose_now() -> Rig.Pose:
	Rig.pose_zombie(pose, position.x, position.z, yaw, pose_input())
	return pose

func draw_pose(p: Rig.Pose) -> void:
	var wide := 1.28 if type == "brute" else 0.92 if type == "runner" else 1.0
	for i in Rig.PARTS:
		var mi: MeshInstance3D = parts[i]
		mi.visible = bool(mask & (1 << i)) and fade > 0.02
		if mi.visible:
			mi.global_transform = Transform3D(Basis(p.q[i]).scaled_local(Vector3(scale_k * wide, scale_k, scale_k * wide)), p.p[i])
			mi.set_instance_shader_parameter("fade", fade)

func stagger_hit(t: float, ix: float, iz: float) -> void:
	if climb: return
	stagger = maxf(stagger, t); attack_t = 0
	vel += Vector3(ix, 0, iz) / def.mass

const GROUP := {Rig.HEAD: "head", Rig.UARM_L: "armL", Rig.FARM_L: "armL", Rig.UARM_R: "armR", Rig.FARM_R: "armR",
	Rig.THIGH_L: "legL", Rig.SHIN_L: "legL", Rig.THIGH_R: "legR", Rig.SHIN_R: "legR"}

## A bullet or blast hits a body part. dir: travel direction of what hit it.
func damage(part: int, dmg: float, dir: Vector3, impulse: float, blast: bool, at = null) -> void:
	if not alive or not (mask & (1 << part)): return
	pose_now()
	var pos: Vector3 = at if at != null else pose.p[part]
	var g: String = GROUP.get(part, "")
	Game.emit({"t": "blood", "pos": pos, "dir": dir, "amount": clampf(dmg / 45, 0.35, 1.4)})
	hp -= dmg * (1.0 if g == "head" or g == "" else 0.5)
	if not aware: aware = true; lost = 0
	var head := false
	if g != "":
		limb[g] -= dmg
		if limb[g] <= 0:
			if g == "head":
				head = true; hp = 0
				if dmg >= 40 or blast: mask &= ~(1 << Rig.HEAD); Game.emit({"t": "sever", "pos": pos, "head": true})
			elif g == "armL" or g == "armR":
				var u := Rig.UARM_L if g == "armL" else Rig.UARM_R; var f := Rig.FARM_L if g == "armL" else Rig.FARM_R
				_sever(Rig.bit([u, f]) if part == u or blast else Rig.bit([f]), dir, part)
			else:
				var t := Rig.THIGH_L if g == "legL" else Rig.THIGH_R; var s := Rig.SHIN_L if g == "legL" else Rig.SHIN_R
				_sever(Rig.bit([t, s]) if part == t or blast else Rig.bit([s]), dir, part)
				if not crawl: # lost a leg: it drags itself on
					crawl = true; climb = null; attack_t = 0; stagger = 0.7
	if hp <= 0: _die(part, dir, impulse, head); return
	var heavy: float = def.mass / 75.0
	if not climb:
		var leg := g == "legL" or g == "legR"
		if blast:
			stagger = maxf(stagger, clampf(dmg / 110, 0, 0.9) / (heavy * heavy))
			if dmg > 30 * heavy: attack_t = 0
		else:
			# A bullet rocks it back the way the shot was going, but it keeps coming.
			var add := clampf(dmg / 70, 0, 1) / heavy * (1.4 if leg else 1.0); var l := Vector2(dir.x, dir.z).length()
			if l < 1e-4: l = 1.0
			var k := add / (flinch + add)
			fdx += (dir.x / l - fdx) * k; fdz += (dir.z / l - fdz) * k
			var s := sin(yaw); var c := cos(yaw); var off := clampf(((pos.x - position.x) * c - (pos.z - position.z) * s) / 0.16, -1, 1)
			twist += (-off * (fdx * s + fdz * c) - twist) * k
			flinch = minf(1.0, flinch + add)
			if attack_t > 0 and not struck: attack_t = maxf(0.001, attack_t - dmg / 220 / heavy) # spoils the swing for a moment
		vel += Vector3(dir.x, 0, dir.z) * impulse / def.mass

func _sever(m: int, dir: Vector3, part: int) -> void:
	m &= mask
	if not m: return
	mask &= ~m
	Ragdoll.spawn(pose, m, scale_k, type, look, vel + Vector3(dir.x * 2, 1.5, dir.z * 2), part, Vector3.ZERO)
	Game.emit({"t": "sever", "pos": pose.p[part], "head": false})

func _die(part: int, dir: Vector3, impulse: float, head: bool) -> void:
	alive = false
	pose_now()
	Ragdoll.spawn(pose, mask, scale_k, type, look, vel * 0.8, part, dir * minf(impulse * 1.6, 420))
	Game.zombies.erase(self)
	Game.kills += 1
	if Game.shooter: Game.shooter.kills += 1
	Game.emit({"t": "kill", "type": type, "pos": position, "head": head})
	queue_free()

# --- one tick -------------------------------------------------------------------------------------------

func _set_v(v: Vector3, accel: float, dt: float) -> void:
	vel = vel.move_toward(v, accel * dt)

func _turn(to: float, rate: float, dt: float) -> void:
	yaw = U.wrap(yaw + clampf(U.wrap(to - yaw), -rate * dt, rate * dt))

func step(dt: float) -> void:
	var r := Game.rng
	stagger_amt = U.approach(stagger_amt, minf(1.0, stagger * 1.6) if stagger > 0 else 0.0, dt * 6)
	flinch = maxf(0.0, flinch - dt * 2.2); flinch_amt = U.approach(flinch_amt, flinch, dt * (14.0 if flinch > flinch_amt else 4.0))
	var pr: Array = Game.prey(position.x, position.z); var p: Player = pr[0]; var d: float = pr[1]
	var fast := type == "runner" and Game.night # runners only run after dark

	groan_t -= dt
	if groan_t <= 0:
		groan_t = r.randf_range(4.0 if aware else 7.0, 14.0)
		Game.emit({"t": "groan", "pos": position, "kind": type, "mood": "alert" if aware else "idle"})

	if climb:
		climb.t += dt / (0.65 if fast else 1.35)
		var k := minf(1.0, climb.t)
		position = climb.from.lerp(climb.to, U.ease(k))
		raise = U.approach(raise, 1, dt * 3); gait = 0
		if k >= 1: climb = null; vel = Vector3.ZERO; path = PackedVector2Array(); path_t = 0.0 # plan afresh from the far side
		pose_now(); return

	# Senses, spread across ticks.
	if (Game.tick + zid) % 12 == 0:
		sees = false
		if p:
			var ang := absf(U.wrap(atan2(p.position.x - position.x, p.position.z - position.z) - yaw))
			var sight_range := maxf(17.0 if p.light else 11.0, 22.0 * Game.light) * (0.45 if p.prone > 0.5 else 0.6 if p.crouch > 0.5 else 1.0) * (1.4 if aware else 1.0)
			if d < sight_range and (d < 2 or ang < 1.1 or aware): sees = Game.can_see(position + Vector3(0, 1.55, 0), p.head()) # lean out and they can see your head
		if sees:
			if not aware: aware = true; Game.emit({"t": "groan", "pos": position, "kind": type, "mood": "alert"}); groan_t = r.randf_range(3, 7)
			lost = 0
		elif aware:
			lost += 0.2
			if lost > 9: aware = false; alert = 6
	alert = maxf(0.0, alert - dt)

	var sp := Vector2(vel.x, vel.z).length()
	gait = U.approach(gait, 1.0 if crawl else clampf(sp / 1.3, 0, 2), dt * 6)
	phase += sp * dt * (7.0 if crawl else 2.5 if sp > 2.5 else 3.4) / scale_k
	raise = U.approach(raise, 1.0 if aware and d < 9 else 0.1, dt * 1.6)

	if stagger > 0: stagger -= dt; _set_v(Vector3.ZERO, 7, dt); _move(dt); return

	var reach: float = def.reach * (0.95 if crawl else 1.0)
	if attack_t > 0:
		var hit_at: float = def.attack * 0.45
		attack_t += dt
		if target == "player" and p:
			_turn(atan2(p.position.x - position.x, p.position.z - position.z), 4, dt)
			if not struck and attack_t > hit_at:
				struck = true
				var ang := absf(U.wrap(atan2(p.position.x - position.x, p.position.z - position.z) - yaw))
				if d < reach + 0.3 and ang < 0.9 and not p.climb:
					var arms := (0.5 if mask & (1 << Rig.FARM_L) else 0.0) + (0.5 if mask & (1 << Rig.FARM_R) else 0.0)
					var dmg: float = def.dmg * r.randf_range(0.8, 1.25) * (0.45 + 0.55 * arms) * (0.6 if crawl else 1.0)
					Game.hurt_player(p, dmg, 0.4 if type == "brute" else 0.2, (p.position.x - position.x) / (d + 0.01), (p.position.z - position.z) / (d + 0.01))
					p.grabbed = maxf(p.grabbed, 0.5 if arms > 0 else 0.0)
					Game.sound("hit", p.position)
		elif not struck and attack_t > hit_at:
			struck = true; _bash(def.structure * r.randf_range(0.8, 1.2))
		_set_v(Vector3.ZERO, 8, dt)
		if attack_t >= def.attack: attack_t = 0; target = ""
		_move(dt); return

	if aware and p and d < reach and (sees or Game.can_see(position + Vector3(0, 1.2, 0), p.position + Vector3(0, 1.2, 0))):
		attack_t = 0.001; target = "player"; struck = false
		if r.randf() < 0.45: Game.emit({"t": "groan", "pos": position, "kind": type, "mood": "attack"})
		_move(dt); return

	# Steering
	var goal := Vector2.ZERO; var go := false; var speed := top_speed
	var grid := Game.grid
	var dest = null
	if aware and p: dest = p.position
	elif alert > 0 and Game.noise_at.t > 0: dest = Vector3(Game.noise_at.x, 0, Game.noise_at.z)
	if aware and sees and p and d < 14 and grid.clear_line(position.x, position.z, p.position.x, p.position.z):
		goal = Vector2(p.position.x - position.x, p.position.z - position.z); go = true
	elif dest != null:
		path_t -= dt
		if path_t <= 0 or path.is_empty():
			path = grid.path(position, dest); path_t = 0.4 + r.randf() * 0.2
		# drop waypoints already reached, but never a window, door or wall in the way: that has to be dealt with first
		while path.size() > 1 and Vector2(path[0].x - position.x, path[0].y - position.z).length() < 0.45 and grid.obstacle(grid.cell_at(path[0].x, path[0].y)) == "free": path.remove_at(0)
		if path.size():
			var nx := path[0]; var c := grid.cell_at(nx.x, nx.y); var ob := grid.obstacle(c)
			goal = Vector2(nx.x - position.x, nx.y - position.z); go = true
			if ob != "free":
				var close := goal.length() < (0.95 if type == "brute" else 0.78)
				if close and ob == "vault" and not crawl and type != "brute" and _start_climb(c): pose_now(); return
				if close:
					attack_t = 0.001; target = "structure"; struck = false; bash_cell = c
					if aware: lost = 0.0 # breaking in to get at you keeps it on your trail
					_turn(atan2(goal.x, goal.y), 6, dt); _move(dt); return
			elif path.size() > 1 and grid.obstacle(grid.cell_at(path[1].x, path[1].y)) == "free":
				goal = Vector2(path[1].x - position.x, path[1].y - position.z) # look one cell further for smoother lines
	if not go and aware and p and d > 3: goal = Vector2(p.position.x - position.x, p.position.z - position.z); go = true
	if not go and not aware: # wander
		wander_t -= dt
		if wander_t <= 0: wander_t = r.randf_range(2, 7); wander_yaw = 99.0 if r.randf() < 0.4 else r.randf_range(-3.1, 3.1)
		if wander_yaw < 10:
			goal = Vector2(sin(wander_yaw), cos(wander_yaw)); speed *= 0.4; go = true
			if not grid.is_open(position.x + goal.x * 0.8, position.z + goal.y * 0.8): wander_t = 0; go = false
	if not aware and alert > 0: speed *= 0.8
	if type == "runner":
		if not fast: speed *= 0.36
		elif not aware: speed *= 0.3
	if crawl: speed = minf(0.75, speed * 0.5)
	if not go: _set_v(Vector3.ZERO, 5, dt); stuck = 0; _move(dt); return

	var want_yaw := atan2(goal.x, goal.y)
	_turn(want_yaw, 7.0 if fast else 3.6, dt)
	var align := clampf(cos(U.wrap(want_yaw - yaw)), 0.15, 1)
	var lurch := 1.0 if fast else 0.8 + 0.3 * sin(phase * 2 + zid)
	speed *= 1 - 0.45 * flinch
	var dir := goal.normalized()
	_set_v(Vector3(dir.x, 0, dir.y) * speed * align * lurch, (9.0 if fast else 6.0) * (1 - 0.5 * flinch), dt)
	_move(dt)

func _move(dt: float) -> void:
	velocity = Vector3(vel.x, 0, vel.z)
	move_and_slide()
	position.y = 0
	vel = Vector3(velocity.x, 0, velocity.z) # walls and crowds slow it down
	pose_now()

func _start_climb(cell: int) -> bool:
	var grid := Game.grid
	var col: Array = grid.cells[cell]; var b: Grid.Block = col[0] if col[0] else col[1]
	var sx := signf(grid.cell_x(cell) - position.x) if b.axis == "z" else 0.0
	var sz := signf(grid.cell_z(cell) - position.z) if b.axis == "x" else 0.0
	var to := Vector3(grid.cell_x(cell) + sx * 0.6, 0, grid.cell_z(cell) + sz * 0.6)
	if not grid.is_open(to.x, to.z): return false
	for o in Game.zombies:
		if o != self and o.climb and o.climb.to.distance_to(to) < 0.45: return true # wait for your turn
	var w = grid.windows.get(cell)
	if w: w.break_glass(Vector3(sx, 0, sz))
	climb = {"t": 0.0, "from": position, "to": to}
	yaw = atan2(sx, sz)
	return true

func _bash(dmg: float) -> void:
	var grid := Game.grid; var c := bash_cell; var ob := grid.obstacle(c)
	if ob == "free" or ob == "solid": return
	var f := U.fwd(yaw); var mat := "wood"
	if ob == "door":
		var door: Door = grid.doors[c]; mat = door.mat; door.damage(dmg, f)
	else:
		var col: Array = grid.cells.get(c, [])
		var b = null
		for row in [2, 1, 3, 0]:
			if col.size() and col[row]: b = col[row]; break
		if b:
			mat = b.mat; b.wall.damage_block(b, dmg * (1.6 if type == "brute" else 0.6), f)
			if type == "brute":
				for o in [col[0], col[1], col[3]]:
					if o and o.alive: o.wall.damage_block(o, dmg, f)
	Game.emit({"t": "bash", "pos": grid.cell_pos(c), "mat": mat})

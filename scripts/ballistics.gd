class_name Ballistics
extends Node
## Bullets are real projectiles: travel time, gravity, drag, wall penetration, over-penetration and ricochets.
## Ported from the web version's ballistics.ts. Grenades live here too.

var shots: Array = []      # {pos, vel, damage, pen, structural, impulse, life, owner, bounces}
var nades: Array = []      # {body, fuse, owner}

func launch(owner: Node, weapon: String, from: Vector3, yaw: float, pitch: float, spread: float, seed: int) -> void:
	var d: Dictionary = Config.WEAPONS[weapon]; var r := RandomNumberGenerator.new(); r.seed = seed
	for i in d.pellets:
		var y := yaw + U.gauss(r) * spread; var p := pitch + U.gauss(r) * spread * 0.6; var v: float = d.muzzle_vel * r.randf_range(0.98, 1.02)
		shots.append({"pos": from, "vel": Vector3(sin(y) * cos(p), sin(p), cos(y) * cos(p)) * v, "damage": d.damage, "pen": d.pen,
			"structural": d.structural, "impulse": d.impulse, "life": 0.5, "owner": owner, "bounces": 0})

## Nearest zombie body part along a ray: {z, t, part} or {}.
static func pick_zombie(o: Vector3, dir: Vector3, max_t: float, skip: Array = []) -> Dictionary:
	var best := max_t; var hit := {}
	for zb in Game.zombies:
		if zb in skip: continue
		var c: Vector3 = zb.position + Vector3(0, 1, 0)
		var t := clampf((c - o).dot(dir), 0, best)
		if (o + dir * t - c).length_squared() > 2.6 * zb.scale_k * zb.scale_k: continue
		var h := Rig.ray_pose(zb.pose, zb.scale_k, zb.mask, o, dir, best)
		if h[1] >= 0 and h[0] < best: best = h[0]; hit = {"z": zb, "t": h[0], "part": h[1]}
	return hit

func step(dt: float) -> void:
	for i in range(shots.size() - 1, -1, -1):
		var s: Dictionary = shots[i]
		Game.shooter = s.owner
		s.life -= dt
		s.vel.y -= 9.81 * dt
		s.vel *= 1 - 0.55 * dt
		var start: Vector3 = s.pos
		var speed: float = s.vel.length()
		var left := speed * dt; var alive: bool = s.life > 0
		var skip := []; var ignore: Array[RID] = []
		for guard in 10:
			if not alive or left <= 0.001: break
			var d: Vector3 = s.vel.normalized()
			var wall := Game.cast_ray(s.pos, d, left, Config.MASK_BULLET, ignore)
			var wt: float = (wall.position - s.pos).length() if wall else left
			var zh := pick_zombie(s.pos, d, wt, skip)
			if zh:
				s.pos += d * zh.t; left -= zh.t
				skip.append(zh.z)
				zh.z.damage(zh.part, s.damage, d, s.impulse, false, s.pos)
				s.pen -= 17; s.damage *= 0.62; s.impulse *= 0.5
				if s.pen <= 0: alive = false
				continue
			if not wall: s.pos += d * left; break
			s.pos = wall.position; left -= wt
			var col: Object = wall.collider
			ignore.append(wall.rid)
			var n: Vector3 = wall.normal
			var mat := "concrete"; var kind := ""
			if col.has_meta("block"): kind = "block"; mat = col.get_meta("block").mat
			elif col.has_meta("window"): kind = "glass"; mat = "glass"
			elif col.has_meta("door"): kind = "door"; mat = col.get_meta("door").mat
			elif col.has_meta("ground"): kind = "ground"; mat = col.get_meta("ground")
			Game.emit({"t": "impact", "pos": s.pos, "normal": n, "mat": mat, "dir": d})
			match kind:
				"block": var b: Grid.Block = col.get_meta("block"); b.wall.damage_block(b, s.structural, d)
				"glass": col.get_meta("window").break_glass(d)
				"door": col.get_meta("door").damage(s.structural, d)
				_: alive = false; break
			var m: Dictionary = Config.MATERIALS[mat]
			if m.hard and absf(d.dot(n)) < 0.35 and s.bounces < 2 and Game.rng.randf() < 0.7:
				s.bounces += 1
				s.vel = s.vel.bounce(n) * 0.55
				s.vel.x += Game.rng.randf_range(-1, 1) * speed * 0.04; s.vel.z += Game.rng.randf_range(-1, 1) * speed * 0.04
				s.damage *= 0.45; s.pen *= 0.4; left *= 0.55
				Game.emit({"t": "ricochet", "pos": s.pos})
				continue
			if s.pen > m.pen: # punches through, losing energy to the material
				var k: float = 1 - m.pen / s.pen
				s.pen -= m.pen; s.damage *= 0.45 + 0.55 * k; s.vel *= 0.6 + 0.4 * k
			else: alive = false
		Game.emit({"t": "trace", "a": start, "b": s.pos})
		var np: Array = Game.nearest_player(s.pos.x, s.pos.z)
		if not alive or np[1] > 85 or s.pos.y < -1: shots.remove_at(i)
	Game.shooter = null
	_step_nades(dt)

# --- grenades -------------------------------------------------------------------------------------------

func throw_grenade(owner: Node, at: Vector3, v: Vector3) -> void:
	var b := RigidBody3D.new()
	b.collision_layer = Config.L_DEBRIS; b.collision_mask = Config.L_SOLID | Config.L_GROUND | Config.L_SHOOTABLE
	b.mass = 0.4; b.continuous_cd = true; b.angular_damp = 1.5; b.linear_damp = 0.15
	var pm := PhysicsMaterial.new(); pm.bounce = 0.35; pm.friction = 0.9; b.physics_material_override = pm
	var cs := CollisionShape3D.new(); var sp := SphereShape3D.new(); sp.radius = 0.05; cs.shape = sp; b.add_child(cs)
	b.add_child(Kit.mesh_node(Kit.new().box(0.09, 0.11, 0.09, 0, 0, 0, 0x3a4a2c).cyl(0.02, 0.02, 0.05, 0, 0.07, 0, 0x8d8d80).build(), Kit.material(0.6)))
	Game.world.add_child(b)
	b.global_position = at; b.linear_velocity = v; b.angular_velocity = Vector3(8, 3, 5)
	nades.append({"body": b, "fuse": 3.0, "owner": owner})
	Game.emit({"t": "nade", "pos": at})

func _step_nades(dt: float) -> void:
	for i in range(nades.size() - 1, -1, -1):
		var nd: Dictionary = nades[i]
		nd.fuse -= dt
		if nd.fuse > 0: continue
		var b: RigidBody3D = nd.body; var at := b.global_position
		b.queue_free(); nades.remove_at(i)
		explode(Vector3(at.x, maxf(0.25, at.y), at.z), 6.5, 300.0, nd.owner)

func explode(at: Vector3, r: float, dmg: float, owner: Node = null) -> void:
	Game.shooter = owner
	Game.emit({"t": "explosion", "pos": at, "r": r})
	Game.noise(at.x, at.z, 60)
	var grid := Game.grid
	for b in grid.blocks_near(grid.cell_at(at.x, at.z), int(ceil((r * 0.6 + 0.5) / Config.CELL))):
		if not b.alive: continue
		var d: float = (b.pos - at).length()
		if d < r * 0.6: b.wall.damage_block(b, dmg * 1.5 * pow(1 - d / (r * 0.6), 1.1), (b.pos - at) / (d + 0.1) * 2)
	for w in grid.windows.values():
		if w.glass and Vector2(w.pos.x - at.x, w.pos.z - at.z).length() < r * 1.8: w.break_glass()
	for d in grid.doors.values().duplicate():
		if not d.alive: continue
		var c: Vector3 = d.centre(); var k := Vector2(c.x - at.x, c.z - at.z).length()
		if k < r * 0.8: d.damage(dmg * 1.6 * (1 - k / (r * 0.8)), (c - at) / (k + 0.1))
	for rd in Ragdoll.all:
		if is_instance_valid(rd): rd.push(at, 10, r)
	Game.emit({"t": "blast", "pos": at, "r": r})
	var parts := [Rig.CHEST, Rig.THIGH_L, Rig.THIGH_R, Rig.UARM_L, Rig.UARM_R, Rig.SHIN_L, Rig.SHIN_R, Rig.HEAD]
	for zb in Game.zombies.duplicate():
		var d := Vector2(zb.position.x - at.x, zb.position.z - at.z).length()
		if d > r: continue
		var cover := 1.0 if Game.can_see(at + Vector3(0, 0.3, 0), zb.position + Vector3(0, 1.2, 0)) else 0.35
		var f := (1 - d / r) * cover
		var dir := Vector3((zb.position.x - at.x) / (d + 0.1), 0.5, (zb.position.z - at.z) / (d + 0.1))
		var hits := 4 if f > 0.45 else 2 if f > 0.2 else 1
		for i in hits:
			if zb.alive: zb.damage(parts[Game.rng.randi() % parts.size()], dmg * f * 1.2, dir, 620 * f, true)
	for p in Game.players:
		var d := Vector2(p.position.x - at.x, p.position.z - at.z).length()
		if d < r and p.alive:
			var y := 0.3 if p.prone > 0.5 else 0.8 if p.crouch > 0.5 else 1.3
			var cover := 1.0 if Game.can_see(at + Vector3(0, 0.3, 0), p.position + Vector3(0, y, 0)) else 0.2
			Game.hurt_player(p, 130 * pow(1 - d / r, 1.4) * cover, 0.5, (p.position.x - at.x) / (d + 0.1), (p.position.z - at.z) / (d + 0.1))
	Game.shooter = null

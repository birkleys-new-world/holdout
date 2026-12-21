class_name Fx
extends Node3D
## Looks only: sparks, dust, blood, tracers, casings, glass, rubble, explosions. Reacts to Game events.

const MAX_SPECKS := 1500
const MAX_DECALS := 160
const MAX_DEBRIS := 90

## Screen shake from explosions, 0..1. The camera reads it.
var shake := 0.0

# Specks: tiny particles simulated here and drawn with one MultiMesh.
var _pos := PackedVector3Array()
var _vel := PackedVector3Array()
var _life := PackedFloat32Array()
var _size := PackedFloat32Array()
var _col: Array[Color] = []
var _drag := PackedFloat32Array()
var _grav := PackedFloat32Array()
var _mm: MultiMesh
var _tracers: Array = []    # {node, t}
var _decals: Array = []
var _debris: Array = []
var _lights: Array = []     # {light, t, dur, energy}
var _decal_tex: Array = []
var _chunk_mat: StandardMaterial3D
var _casing_mesh: Mesh
var _shell_mesh: Mesh
var _glass_mesh: Mesh
var _tracer_mat: StandardMaterial3D
var r := RandomNumberGenerator.new()

func _ready() -> void:
	var mmi := MultiMeshInstance3D.new()
	_mm = MultiMesh.new(); _mm.transform_format = MultiMesh.TRANSFORM_3D; _mm.use_colors = true
	var bm := BoxMesh.new(); bm.size = Vector3.ONE
	var m := ShaderMaterial.new(); m.shader = preload("res://shaders/speck.gdshader")
	bm.material = m
	_mm.mesh = bm; _mm.instance_count = MAX_SPECKS; _mm.visible_instance_count = 0
	mmi.multimesh = _mm; mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mmi.extra_cull_margin = 10000
	add_child(mmi)
	_chunk_mat = Kit.material(0.9)
	_casing_mesh = Kit.new().cyl(0.0045, 0.0045, 0.022, 0, 0, 0, 0xc9a24a, PI / 2, 0, 0, 6).build()
	_shell_mesh = Kit.new().cyl(0.0095, 0.0095, 0.06, 0, 0, 0, 0xa8302b, PI / 2, 0, 0, 6).build()
	var gl := StandardMaterial3D.new(); gl.albedo_color = Color(0.75, 0.88, 0.92, 0.5); gl.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; gl.roughness = 0.05
	var gm := BoxMesh.new(); gm.size = Vector3(0.07, 0.005, 0.05); gm.material = gl; _glass_mesh = gm
	_tracer_mat = StandardMaterial3D.new(); _tracer_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_tracer_mat.albedo_color = Color(1, 0.85, 0.55, 0.7); _tracer_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; _tracer_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	for i in 4: _decal_tex.append(_blood_tex(i))
	Game.event.connect(_on)

func _blood_tex(seed: int) -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	var g := RandomNumberGenerator.new(); g.seed = seed * 101 + 7
	var blobs := []
	for i in 7: blobs.append([Vector2(32 + g.randf_range(-14, 14), 32 + g.randf_range(-14, 14)), g.randf_range(5, 14)])
	for y in 64:
		for x in 64:
			var a := 0.0
			for b in blobs: a = maxf(a, 1.0 - (Vector2(x, y) - b[0]).length() / b[1])
			a = clampf(a * 3.0, 0, 1)
			img.set_pixel(x, y, Color(0.32, 0.02, 0.015, a * 0.92))
	return ImageTexture.create_from_image(img)

func speck(at: Vector3, v: Vector3, life: float, size: float, c: Color, drag := 1.0, grav := 9.8) -> void:
	c = c.srgb_to_linear() if c.a >= 0.99 else Color(c.srgb_to_linear(), 0.5)
	if _pos.size() >= MAX_SPECKS:
		var k := r.randi() % MAX_SPECKS
		_pos[k] = at; _vel[k] = v; _life[k] = life; _size[k] = size; _col[k] = c; _drag[k] = drag; _grav[k] = grav
		return
	_pos.append(at); _vel.append(v); _life.append(life); _size.append(size); _col.append(c); _drag.append(drag); _grav.append(grav)

func _spray(at: Vector3, dir: Vector3, n: int, speed: float, cone: float, life: float, size: float, c: Color, drag := 1.0, grav := 9.8) -> void:
	for i in n:
		var d := (dir + Vector3(r.randf_range(-1, 1), r.randf_range(-1, 1), r.randf_range(-1, 1)) * cone).normalized()
		speck(at, d * speed * r.randf_range(0.4, 1.1), life * r.randf_range(0.6, 1.3), size * r.randf_range(0.6, 1.4), c, drag, grav)

func blood_decal(at: Vector3, size: float) -> void:
	var d := Decal.new()
	d.texture_albedo = _decal_tex[r.randi() % _decal_tex.size()]
	d.size = Vector3(size, 0.6, size)
	d.cull_mask = 1
	add_child(d)
	d.global_position = Vector3(at.x, 0.05, at.z); d.rotation.y = r.randf() * TAU
	_decals.append(d)
	if _decals.size() > MAX_DECALS: _decals.pop_front().queue_free()

func chunk(at: Vector3, size: Vector3, c: Color, v: Vector3, mesh: Mesh = null) -> void:
	var b := RigidBody3D.new()
	b.collision_layer = Config.L_DEBRIS; b.collision_mask = Config.L_SOLID | Config.L_GROUND | Config.L_DEBRIS
	b.mass = maxf(0.05, size.x * size.y * size.z * 1600)
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = size.max(Vector3.ONE * 0.02); cs.shape = sh; b.add_child(cs)
	var mi := MeshInstance3D.new()
	if mesh: mi.mesh = mesh
	else:
		var bm := BoxMesh.new(); bm.size = size; mi.mesh = bm
		var m := StandardMaterial3D.new(); m.albedo_color = c; m.roughness = 0.9; mi.material_override = m
	b.add_child(mi)
	add_child(b)
	b.global_position = at; b.linear_velocity = v
	b.angular_velocity = Vector3(r.randf_range(-9, 9), r.randf_range(-9, 9), r.randf_range(-9, 9))
	_debris.append({"b": b, "t": 0.0})
	if _debris.size() > MAX_DEBRIS:
		var o: Dictionary = _debris.pop_front(); o.b.queue_free()

func flash_light(at: Vector3, c: Color, energy: float, rng: float, dur: float) -> void:
	var l := OmniLight3D.new(); l.light_color = c; l.light_energy = energy; l.omni_range = rng; l.shadow_enabled = false
	add_child(l); l.global_position = at
	_lights.append({"light": l, "t": 0.0, "dur": dur, "energy": energy})

func _on(e: Dictionary) -> void:
	match e.t:
		"shot":
			var w: Dictionary = Config.WEAPONS[e.weapon]
			flash_light(e.pos + e.dir * 0.1, Color(1, 0.75, 0.45), 2.5 + w.shake * 8, 7, 0.06)
			_spray(e.pos, e.dir, 5, 5.0, 0.35, 0.08, 0.02, Color(1, 0.7, 0.35, 0.5), 2, 0)
		"trace":
			var a: Vector3 = e.a; var b: Vector3 = e.b; var l := a.distance_to(b)
			if l < 0.4: return
			var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.012, 0.012, 1); mi.mesh = bm
			mi.material_override = _tracer_mat; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			add_child(mi)
			var tail := a.lerp(b, maxf(0.0, 1 - 9.0 / l))
			mi.global_transform = Transform3D(Basis.looking_at(b - tail, Vector3.UP if absf((b - tail).normalized().y) < 0.99 else Vector3.RIGHT).scaled_local(Vector3(1, 1, tail.distance_to(b))), (tail + b) / 2)
			_tracers.append({"node": mi, "t": 0.04})
		"impact":
			var n: Vector3 = e.normal
			match e.mat:
				"brick", "concrete":
					var c: Color = Config.MATERIALS[e.mat].color
					_spray(e.pos, n, 7, 3.5, 0.6, 0.6, 0.03, c.lightened(0.15))
					_spray(e.pos, n, 4, 0.8, 0.8, 0.9, 0.05, Color(c.lightened(0.15), 1), 3, 0.3)
				"metal": _spray(e.pos, n, 8, 6, 0.5, 0.25, 0.015, Color(1, 0.8, 0.4, 0.5))
				"wood", "siding", "drywall":
					_spray(e.pos, n, 6, 3, 0.6, 0.7, 0.03, Config.MATERIALS[e.mat].color.lightened(0.2))
				"glass": pass
				_: _spray(e.pos, n, 6, 2.5, 0.5, 0.6, 0.035, Color(0.36, 0.3, 0.2), 1.5)
		"ricochet": _spray(e.pos, Vector3.UP, 6, 5, 1, 0.2, 0.012, Color(1, 0.85, 0.5, 0.5))
		"blood":
			var amt: float = e.amount
			_spray(e.pos, e.dir.normalized() if e.dir.length() > 0.01 else Vector3.UP, int(6 + amt * 10), 3.2, 0.55, 0.8, 0.03, Color(0.45, 0.02, 0.02), 0.6)
			if r.randf() < 0.55 + amt * 0.3: blood_decal(e.pos + Vector3(e.dir.x, 0, e.dir.z) * r.randf_range(0.3, 1.1), 0.5 + amt * 0.6)
		"sever":
			_spray(e.pos, Vector3.UP, 22, 3.5, 0.9, 1.0, 0.04, Color(0.4, 0.02, 0.02), 0.5)
			blood_decal(e.pos, 1.1)
		"kill": blood_decal(e.pos + Vector3(r.randf_range(-0.4, 0.4), 0, r.randf_range(-0.4, 0.4)), 1.3)
		"casing":
			var y: float = e.yaw; var side := Vector3(-cos(y), 0, sin(y)) # out to the right
			chunk(e.pos, Vector3(0.02, 0.02, 0.03) if not e.shell else Vector3(0.03, 0.03, 0.06), Color.GOLD,
				side * r.randf_range(1.5, 2.6) + Vector3(0, r.randf_range(1.6, 2.6), 0), _shell_mesh if e.shell else _casing_mesh)
		"mag_drop":
			chunk(e.pos + Vector3(0, 1.0, 0), Vector3(0.03, 0.14, 0.06), Color(0.2, 0.21, 0.22), Vector3(0, -0.5, 0))
		"glass":
			var yaw: float = e.yaw; var along := Vector3(cos(yaw), 0, -sin(yaw)); var d: Vector3 = e.dir
			for i in 14:
				var p: Vector3 = e.pos + along * r.randf_range(-0.5, 0.5) * e.width + Vector3(0, r.randf_range(-0.45, 0.45), 0)
				chunk(p, Vector3(0.07, 0.005, 0.05), Color.WHITE, d * r.randf_range(0.5, 3) + Vector3(r.randf_range(-0.6, 0.6), r.randf_range(0, 1.5), r.randf_range(-0.6, 0.6)), _glass_mesh)
			_spray(e.pos, d if d.length() > 0.1 else Vector3.UP, 20, 3, 0.8, 0.5, 0.015, Color(0.85, 0.95, 1))
		"block_break":
			var b: Grid.Block = e.b; var c: Color = e.color; var d: Vector3 = e.dir
			var n := 2 if e.collapse else 3
			for i in n:
				var s := b.half * Vector3(r.randf_range(0.5, 0.9), r.randf_range(0.6, 1.0), 1.6)
				chunk(b.pos + Vector3(r.randf_range(-0.15, 0.15), r.randf_range(-0.1, 0.1), r.randf_range(-0.1, 0.1)), s.min(Vector3.ONE * 0.3), c,
					d * r.randf_range(0.5, 2) + Vector3(r.randf_range(-0.8, 0.8), r.randf_range(0, 1.2), r.randf_range(-0.8, 0.8)))
			_spray(b.pos, Vector3.UP, 12, 1.2, 1, 1.2, 0.06, Color(c.lightened(0.1), 1), 2.5, 0.3)
		"door_break":
			var yaw: float = e.yaw; var c := Color("59656b") if e.mat == "metal" else Color("6b4a30")
			for i in 4:
				var along: Vector3 = Vector3(cos(yaw), 0, -sin(yaw)) * (i + 0.5) / 4.0 * e.width
				chunk(e.hinge + along + Vector3(0, r.randf_range(0.4, 1.6), 0), Vector3(e.width / 4.0, 0.45, 0.05), c, e.dir * 3 + Vector3(0, 1, 0))
		"explosion":
			shake = minf(1.0, shake + 0.9)
			flash_light(e.pos + Vector3(0, 1, 0), Color(1, 0.65, 0.35), 18, 16, 0.25)
			_spray(e.pos, Vector3.UP, 60, 13, 1.2, 0.35, 0.05, Color(1, 0.7, 0.3, 0.5), 3, 2)
			_spray(e.pos, Vector3.UP, 40, 3, 1, 2.4, 0.3, Color(0.25, 0.23, 0.2), 2.5, -0.4)
			_spray(e.pos, Vector3.UP, 30, 7, 1, 1.2, 0.05, Color(0.3, 0.25, 0.18), 0.8)
		"collapse": shake = minf(1.0, shake + 0.15)

func _process(dt: float) -> void:
	shake = maxf(0.0, shake - dt * 1.6)
	var i := 0
	while i < _pos.size():
		_life[i] -= dt
		if _life[i] <= 0:
			var last := _pos.size() - 1
			_pos[i] = _pos[last]; _vel[i] = _vel[last]; _life[i] = _life[last]; _size[i] = _size[last]; _col[i] = _col[last]; _drag[i] = _drag[last]; _grav[i] = _grav[last]
			_pos.resize(last); _vel.resize(last); _life.resize(last); _size.resize(last); _col.resize(last); _drag.resize(last); _grav.resize(last)
			continue
		var v := _vel[i]
		v.y -= _grav[i] * dt
		v *= exp(-_drag[i] * dt)
		var p := _pos[i] + v * dt
		if p.y < 0.01: p.y = 0.01; v = Vector3(v.x * 0.3, -v.y * 0.15, v.z * 0.3)
		_pos[i] = p; _vel[i] = v
		_mm.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * _size[i] * minf(1.0, _life[i] * 4 + 0.3)), p))
		_mm.set_instance_color(i, _col[i])
		i += 1
	_mm.visible_instance_count = _pos.size()
	for k in range(_tracers.size() - 1, -1, -1):
		_tracers[k].t -= dt
		if _tracers[k].t <= 0: _tracers[k].node.queue_free(); _tracers.remove_at(k)
	for k in range(_lights.size() - 1, -1, -1):
		var l: Dictionary = _lights[k]; l.t += dt
		if l.t >= l.dur: l.light.queue_free(); _lights.remove_at(k)
		else: l.light.light_energy = l.energy * (1 - l.t / l.dur)
	for k in range(_debris.size() - 1, -1, -1):
		var d: Dictionary = _debris[k]; d.t += dt
		if d.t > 4 and not d.b.freeze and d.b.linear_velocity.length_squared() < 0.01:
			d.b.freeze = true; d.b.collision_layer = 0; d.b.collision_mask = 0 # settled: stays as scenery

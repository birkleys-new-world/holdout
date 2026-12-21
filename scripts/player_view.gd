class_name PlayerView
extends Node3D
## Draws a Player: planted feet, weight shift, lean, prone, and hands that act out every reload step.
## Ported from the web version's PlayerView.

const BLK := 0x1d1f21
var player: Player
var pose := Rig.Pose.new()
var parts: Array = []
var guns := {}
var worn := {}
var light: SpotLight3D
var flash: MeshInstance3D
var flash_t := 0.0
var dead_t := 0.0
var gun_pos := Vector3.ZERO
var gun_q := Quaternion.IDENTITY
var muzzle := Vector3.ZERO
## How far the walk has dropped the hips, and the sideways weight shift: the camera rides on these.
var bob := 0.0
var shift := Vector3.ZERO
var _feet := [{}, {}]
var _last_foot := 1
var _planted := false
var _dip := 0.0
var _tilt := 0.0
var _low := 0.0

func _init(p: Player) -> void:
	player = p

func _ready() -> void:
	var mat := Kit.material(0.8)
	var sh := 0x4a5140; var pn := 0x3c3a33; var sk := 0xb98d6c; var gl := 0x26282a
	var kits := [
		Kit.new().box(0.18, 0.23, 0.2, 0, 0, 0, sk).box(0.235, 0.17, 0.26, 0, 0.07, -0.005, 0x3f4636).box(0.2, 0.03, 0.05, 0, 0.03, 0.125, 0x1a1c1d).box(0.04, 0.05, 0.05, 0, 0.12, 0.125, BLK).box(0.05, 0.09, 0.1, 0.11, -0.01, 0, gl).box(0.05, 0.09, 0.1, -0.11, -0.01, 0, gl),
		Kit.new().box(0.39, 0.3, 0.22, 0, 0.07, 0, sh).box(0.32, 0.26, 0.2, 0, -0.1, 0, sh).box(0.03, 0.3, 0.02, 0, 0.02, 0.11, 0x2b2f24),
		Kit.new().box(0.33, 0.2, 0.21, 0, 0, 0, pn).box(0.36, 0.06, 0.24, 0, 0.07, 0, 0x2a2822).box(0.07, 0.14, 0.1, -0.19, -0.02, 0, 0x2a2822),
		Kit.new().box(0.12, 0.3, 0.13, 0, 0, 0, sh), Kit.new().box(0.1, 0.22, 0.1, 0, 0.05, 0, sh).box(0.075, 0.13, 0.085, 0, -0.11, 0, gl),
		Kit.new().box(0.12, 0.3, 0.13, 0, 0, 0, sh), Kit.new().box(0.1, 0.22, 0.1, 0, 0.05, 0, sh).box(0.075, 0.13, 0.085, 0, -0.11, 0, gl),
		Kit.new().box(0.165, 0.42, 0.175, 0, 0, 0, pn).box(0.05, 0.15, 0.12, 0.09, 0.02, 0, 0x48443a), Kit.new().box(0.125, 0.4, 0.135, 0, 0.02, 0, pn).box(0.12, 0.12, 0.27, 0, -0.17, 0.05, 0x2b2520),
		Kit.new().box(0.165, 0.42, 0.175, 0, 0, 0, pn), Kit.new().box(0.125, 0.4, 0.135, 0, 0.02, 0, pn).box(0.12, 0.12, 0.27, 0, -0.17, 0.05, 0x2b2520),
	]
	for k in kits:
		var m := Kit.mesh_node(k.build(), mat); m.top_level = true; add_child(m); parts.append(m)
	var wk := {
		"vest1": Kit.new().box(0.34, 0.38, 0.27, 0, -0.02, 0, 0x2b3138).box(0.2, 0.05, 0.02, 0, 0.08, 0.14, 0x8e9499),
		"vest2": Kit.new().box(0.36, 0.4, 0.3, 0, -0.02, 0, 0x6d6048).box(0.08, 0.13, 0.05, -0.1, -0.1, 0.16, 0x57503c).box(0.08, 0.13, 0.05, 0, -0.1, 0.16, 0x57503c).box(0.08, 0.13, 0.05, 0.1, -0.1, 0.16, 0x57503c),
		"pack1": Kit.new().box(0.28, 0.34, 0.15, 0, 0.03, -0.19, 0x8a3038).box(0.2, 0.14, 0.06, 0, -0.04, -0.28, 0x6f252c),
		"pack2": Kit.new().box(0.31, 0.44, 0.2, 0, 0.05, -0.21, 0x3a5f6e).box(0.22, 0.18, 0.08, 0, -0.04, -0.33, 0x2c4a56).cyl(0.05, 0.05, 0.32, 0, 0.29, -0.2, 0xa8793c, 0, 0, PI / 2),
		"pack3": Kit.new().box(0.38, 0.48, 0.24, 0, 0.04, -0.23, 0x565c3e).box(0.13, 0.22, 0.09, -0.11, -0.04, -0.37, 0x464b32).box(0.13, 0.22, 0.09, 0.11, -0.04, -0.37, 0x464b32).cyl(0.06, 0.06, 0.4, 0, 0.31, -0.2, 0x454a33, 0, 0, PI / 2),
	}
	for k in wk:
		var m := Kit.mesh_node(wk[k].build(), mat); m.top_level = true; m.visible = false; add_child(m); worn[k] = m
	for id in ["carbine", "shotgun", "pistol", "smg", "rifle", "hands"]:
		var g := GunModels.make(id); g.root.top_level = true; add_child(g.root); guns[id] = g
	light = SpotLight3D.new()
	light.light_color = Color(1, 0.94, 0.83); light.light_energy = 0.0; light.spot_range = 30; light.spot_angle = 30; light.spot_attenuation = 0.9; light.spot_angle_attenuation = 0.6
	light.shadow_enabled = true; light.top_level = true
	add_child(light)
	var fl := Kit.new()
	for i in 5:
		var a := i * 1.257
		fl.cyl(0, 0.05, 0.34, sin(a) * 0.09, cos(a) * 0.09, 0.1, Color.WHITE, PI / 2 - cos(a) * 0.7, sin(a) * 0.7, 0, 5)
	fl.cyl(0, 0.07, 0.6, 0, 0, 0.28, Color.WHITE, PI / 2, 0, 0, 6)
	var fm := StandardMaterial3D.new(); fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; fm.albedo_color = Color(1, 0.75, 0.4, 0.85)
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; fm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	flash = Kit.mesh_node(fl.build(), fm); flash.top_level = true; flash.visible = false; flash.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(flash)

func fire(big: bool) -> void:
	flash_t = 0.045; flash.scale = Vector3.ONE * (1.5 if big else 1.0)

# --- legs -------------------------------------------------------------------------------------------------

## Two-bone IK for a leg: the ankle goes to target, the knee bends forward over the foot, the foot points along yaw.
func _leg_ik(up: int, lo: int, target: Vector3, yaw: float) -> void:
	var a := 0.41; var b := 0.42
	var s := Rig.joint_world(pose, up, 1)
	var dv := target - s
	var d := clampf(dv.length(), 0.1, a + b - 0.003); dv = dv.normalized()
	var ca := clampf((a * a + d * d - b * b) / (2 * a * d), -1, 1); var sa := sqrt(1 - ca * ca)
	var pl := Vector3(sin(yaw), 0.15, cos(yaw)); pl = (pl - dv * pl.dot(dv)).normalized()
	var knee := s + dv * ca * a + pl * sa * a; var ankle := s + dv * d
	var qy := Quaternion(Vector3.UP, yaw); var qi := qy.inverse()
	var v := (knee - s).normalized()
	pose.p[up] = s + v * 0.205; pose.q[up] = qy * Quaternion(Vector3.DOWN, qi * v)
	v = (ankle - knee).normalized()
	pose.p[lo] = knee + v * 0.21; pose.q[lo] = qy * Quaternion(Vector3.DOWN, qi * v)

## Two-bone IK for an arm: the hand reaches target, the elbow bends towards pole.
func _reach(up: int, fore: int, target: Vector3, pole: Vector3) -> void:
	var a := 0.285; var b := 0.3
	var s := Rig.joint_world(pose, up, 1)
	var dv := target - s
	var d := clampf(dv.length(), 0.08, a + b - 0.004); dv = dv.normalized()
	var ca := clampf((a * a + d * d - b * b) / (2 * a * d), -1, 1); var sa := sqrt(1 - ca * ca)
	var pl := (pole - dv * pole.dot(dv)).normalized()
	var elbow := s + dv * ca * a + pl * sa * a
	var v := (elbow - s).normalized(); pose.q[up] = Quaternion(Vector3.DOWN, v); pose.p[up] = s + v * 0.14
	v = (s + dv * d - elbow).normalized(); pose.q[fore] = Quaternion(Vector3.DOWN, v); pose.p[fore] = elbow + v * 0.15

func _new_foot() -> Dictionary:
	return {"x": 0.0, "z": 0.0, "yaw": 0.0, "ax": 0.0, "az": 0.0, "ayaw": 0.0, "t": -1.0, "dur": 0.3, "lift": 0.0}

## Plant and swing the feet. Moving, they take turns, each landing half a step ahead of the hips; standing, they shuffle back under you.
func _step_feet(x: float, z: float, yaw: float, v: Vector3, cr: float, dt: float) -> void:
	var r := U.right(yaw); var f := U.fwd(yaw); var sp := Vector2(v.x, v.z).length()
	var hx := func(i: int) -> float: return x + r.x * (0.11 if i else -0.11) + f.x * cr * (-0.24 if i else 0.12)
	var hz := func(i: int) -> float: return z + r.z * (0.11 if i else -0.11) + f.z * cr * (-0.24 if i else 0.12)
	var stride := clampf(0.3 + 0.17 * sp, 0.3, 1.2)
	var dur := clampf(stride / sp, 0.2, 0.55) if sp > 0.25 else 0.26
	var lead := dur * 0.5 if sp > 0.25 else 0.0
	if _feet[0].is_empty(): _feet = [_new_foot(), _new_foot()]
	if not _planted or Vector2(_feet[0].x - x, _feet[0].z - z).length() > 2.5:
		for i in 2: _feet[i].x = hx.call(i); _feet[i].z = hz.call(i); _feet[i].yaw = yaw; _feet[i].t = -1.0; _feet[i].lift = 0.0
		_planted = true
	var swinging := false
	for i in 2:
		var ft: Dictionary = _feet[i]
		if ft.t < 0: continue
		ft.t += dt / ft.dur
		var k := minf(1.0, ft.t); var e := U.ease(k)
		var tx: float = hx.call(i) + v.x * lead; var tz: float = hz.call(i) + v.z * lead
		ft.x = ft.ax + (tx - ft.ax) * e; ft.z = ft.az + (tz - ft.az) * e; ft.yaw = ft.ayaw + U.wrap(yaw - ft.ayaw) * e
		ft.lift = sin(k * PI) * (0.05 + 0.035 * minf(sp, 5))
		if ft.t >= 1: ft.t = -1.0; ft.lift = 0.0; _dip += 0.004 + sp * 0.006
		else: swinging = true
	if swinging: return
	var nxt := -1
	if sp > 0.25: nxt = 1 - _last_foot
	else:
		var worst := 0.13
		for i in 2:
			var e: float = Vector2(_feet[i].x - hx.call(i), _feet[i].z - hz.call(i)).length() + absf(U.wrap(_feet[i].yaw - yaw)) * 0.25
			if e > worst: worst = e; nxt = i
	if nxt < 0: return
	var ft: Dictionary = _feet[nxt]; ft.t = 0.0; ft.dur = dur; ft.ax = ft.x; ft.az = ft.z; ft.ayaw = ft.yaw; _last_foot = nxt

# --- every tick --------------------------------------------------------------------------------------------

func update(dt: float, time: float) -> void:
	var p := player
	var x0 := p.position.x; var z0 := p.position.z; var yaw := p.yaw
	var flat := not p.alive
	var sn := sin(p.phase); var cs := cos(p.phase); var g := clampf(p.speed / 3, 0, 1.5); var cr := p.crouch; var run := 1 - p.gun_ready
	var pr := 0.0 if flat else p.prone
	var up := sin(minf(1.0, p.climb.t / p.climb.dur) * PI) if p.climb else 0.0
	# The legs follow the direction of travel, the torso follows the gun.
	var mv := U.wrap(atan2(p.vel.x, p.vel.z) - yaw) if Vector2(p.vel.x, p.vel.z).length() > 0.3 else 0.0
	var back := absf(mv) > 1.9; var hip_yaw := U.wrap(mv + PI) * 0.6 if back else mv * 0.55
	dead_t = minf(1.0, dead_t + dt * 2.2) if flat else maxf(0.0, dead_t - dt * 2.5)
	var dd := dead_t * dead_t
	var leg_yaw := yaw + hip_yaw * (1 - cr * 0.5) * (1 - pr)
	# On your feet, each foot stays planted until its turn to step; the hips ride on whatever the legs can reach.
	var upright: bool = not flat and not p.climb and pr < 0.02; var base := minf(0.92, 0.95 - cr * 0.34)
	var x := x0; var z := z0; var hip_y: float
	if upright:
		_step_feet(x0, z0, leg_yaw, p.vel, cr, dt)
		var r := U.right(leg_yaw); var lim := base; var sh := Vector3.ZERO
		for i in 2:
			var ft: Dictionary = _feet[i]
			var h := Vector2(ft.x - (x0 + r.x * (0.09 if i else -0.09)), ft.z - (z0 + r.z * (0.09 if i else -0.09))).length()
			lim = minf(lim, sqrt(maxf(0.0, 0.82 * 0.82 - h * h)) + 0.02 + ft.lift + 0.08)
			if ft.t < 0 and _feet[1 - i].t >= 0: sh = Vector3((ft.x - x0) * 0.25, 0, (ft.z - z0) * 0.25) # weight over the planted foot
		shift += (sh - shift) * minf(1.0, dt * 10)
		_dip *= exp(-dt * 9)
		hip_y = maxf(lim, base - 0.065) - _dip; bob = base - hip_y # past that dip the foot just rolls off the toe
		x += shift.x; z += shift.z
	else:
		_planted = false; bob = 0; shift = Vector3.ZERO
		hip_y = (0.95 - cr * 0.34 - absf(sn) * 0.03 * g + up * 0.8) * (1 - dd) + 0.14 * dd
		hip_y += (0.17 - hip_y) * pr
	# Leaning tips the upper body so the head moves out by lean.
	var lean_a := asin(clampf(p.lean / 0.62, -0.9, 0.9)) * (1 - pr)
	Rig.set_root(pose, x, hip_y, z, leg_yaw, (0.05 + run * 0.15 + up * 0.5 + dd * 1.5) * (1 - pr) + pr * 1.45)
	Rig.set_joint(pose, Rig.CHEST, (0.1 + cr * 0.35 + run * 0.16 + p.ads * 0.05) * (1 - pr) - pr * 0.28, (-hip_yaw * (1 - cr * 0.5) + 0.22 * (1 - run) * (1 - dd)) * (1 - pr), lean_a, 1)
	Rig.set_joint(pose, Rig.HEAD, (-0.1 - cr * 0.3 - run * 0.1) * (1 - pr) - pr * 0.85, -0.2 * (1 - run) * (1 - pr), p.ads * -0.12 - lean_a * 0.5, 1)
	if upright:
		for i in 2:
			var ft: Dictionary = _feet[i]
			_leg_ik(Rig.THIGH_R if i else Rig.THIGH_L, Rig.SHIN_R if i else Rig.SHIN_L, Vector3(ft.x, 0.02 + ft.lift, ft.z), ft.yaw)
	elif pr > 0.02 and not p.climb: # getting down, lying flat, crawling
		var kk := g * pr
		Rig.set_joint(pose, Rig.THIGH_L, -1.25 * (1 - pr) + 0.04 - sn * 0.12 * kk, 0, 0.1 * pr, 1); Rig.set_joint(pose, Rig.SHIN_L, 1.6 * (1 - pr) + 0.15 + maxf(0.0, -cs) * 0.6 * kk, 0, 0, 1)
		Rig.set_joint(pose, Rig.THIGH_R, -0.9 * (1 - pr) + 0.04 + sn * 0.12 * kk, 0, -0.1 * pr, 1); Rig.set_joint(pose, Rig.SHIN_R, 1.3 * (1 - pr) + 0.15 + maxf(0.0, cs) * 0.6 * kk, 0, 0, 1)
	else:
		var amp := 0.5 * g + run * 0.2
		Rig.set_joint(pose, Rig.THIGH_L, -sn * amp - cr * 1.15 - up * 1.3, 0, 0.05, 1); Rig.set_joint(pose, Rig.SHIN_L, 0.08 + maxf(0.0, -cs) * 0.8 * g + cr * 1.5 + up * 1.4, 0, 0, 1)
		Rig.set_joint(pose, Rig.THIGH_R, sn * amp - cr * 0.35 - up * 0.5, 0, -0.05, 1); Rig.set_joint(pose, Rig.SHIN_R, 0.08 + maxf(0.0, cs) * 0.8 * g + cr * 1.25 + up * 1.2, 0, 0, 1)

	# Gun placement
	var gun := p.gun(); var gm: Dictionary = guns[gun.id]
	for k in guns: guns[k].root.visible = k == gun.id and p.alive
	var gy := p.gun_y(); var sw := sin(minf(1.0, p.swap / gun.def.t.swap) * PI) if p.swap > 0 else 0.0
	_tilt += ((1.0 if p.reload else 0.0) - _tilt) * minf(1.0, dt * 9)
	_low += (maxf(1.0 if p.action else 0.0, run) - _low) * minf(1.0, dt * 9)
	var push := sin((0.65 - p.shove_t) / 0.35 * PI) if p.shove_t > 0.3 else 0.0; var chk := 1.0 if p.check_t > 0 else 0.0
	var gyaw := yaw + U.wrap(p.gun_yaw - p.yaw) * (1 - _low) + _low * 0.75 + push * 1.1
	var pitch := -p.gun_pitch * (1 - _low) + _low * 0.65 - p.blocked * 1.1 - _tilt * 0.22 + sw * 1.1
	gun_q = Quaternion.from_euler(Vector3(pitch, gyaw, -_tilt * 0.4 - chk * 0.7))
	var hold: float = gm.hold - p.kick * (0.035 + gun.def.shake * 0.28) - _tilt * 0.06 - _low * 0.06 + push * 0.22 - p.blocked * 0.1
	var side := -0.1 + _low * 0.06 - p.lean
	var f := U.fwd(yaw); var rt := Vector3(f.z, 0, -f.x) # world vector to the left of facing, as the web version used
	gun_pos = Vector3(x + f.x * hold + rt.x * side, gy + p.ads * 0.04 - _low * 0.16 - sw * 0.2 + up * 0.7 + sin(time * 1.8) * 0.004, z + f.z * hold + rt.z * side)
	var root: Node3D = gm.root
	root.global_transform = Transform3D(Basis(gun_q), gun_pos)
	var local := func(v: Vector3) -> Vector3: return gun_q * v + gun_pos
	muzzle = local.call(Vector3(0, 0.03, gm.len))

	# Hands. The left hand acts out the current reload step.
	var pouch := Vector3(x + f.x * 0.14 + rt.x * 0.18, hip_y + 0.16, z + f.z * 0.14 + rt.z * 0.18)
	var grip: Vector3 = local.call(gm.grip); var mag_w: Vector3 = local.call(gm.mag_at); var rack_w: Vector3 = local.call(gm.rack)
	var mag_vis: bool = gun.def.feed == "mag" and gun.mag >= 0; var hl := grip
	var mag_off := 0.0; var pump_off := 0.0
	if p.pump > 0:
		var k := clampf(1 - p.pump / gun.def.t.pump, 0, 1); pump_off = 0.0 if k < 0.25 else -sin((k - 0.25) / 0.75 * PI) * 0.11
		if gun.id == "rifle": hl = rack_w
		hl += gun_q * Vector3(0, 0, pump_off)
	if p.reload:
		var st: Dictionary = p.reload.steps[p.reload.i]; var k := clampf(p.reload.t / st.dur, 0, 1)
		match st.name:
			"out", "drop":
				hl = grip.lerp(mag_w, U.ease(minf(1.0, k * 1.8))); mag_off = U.ease(clampf(k * 2 - 1, 0, 1)) * (0.5 if st.name == "drop" else 0.14)
				if st.name == "out": hl.y -= mag_off
			"stow": hl = mag_w.lerp(pouch, U.ease(k)); mag_vis = false
			"in":
				hl = pouch if k < 0.3 else pouch.lerp(mag_w, U.ease((k - 0.3) / 0.7)); mag_vis = k > 0.82
			"rack":
				hl = rack_w + gun_q * Vector3(0, 0, -sin(k * PI) * 0.1)
				if gm.pump: pump_off = -sin(k * PI) * 0.11
			"shell":
				var u := 1 - U.ease(k / 0.4) if k < 0.4 else U.ease((k - 0.4) / 0.6); hl = pouch.lerp(mag_w, u)
			_: hl = grip.lerp(mag_w, U.ease(k))
	if p.throw_t > 0.2: hl = Vector3(x + f.x * 0.5 + rt.x * 0.25, gy + 0.35 - (0.7 - p.throw_t), z + f.z * 0.5 + rt.z * 0.25)
	if p.action: var bb := sin(time * 11) * 0.06; hl = Vector3(x + f.x * 0.42 + rt.x * (0.1 + bb), gy - 0.1 + bb, z + f.z * 0.42 + rt.z * (0.1 + bb))
	if gm.mag: gm.mag.visible = mag_vis; gm.mag.position.y = -mag_off
	if gm.pump: gm.pump.position.z = pump_off
	if p.alive:
		_reach(Rig.UARM_R, Rig.FARM_R, local.call(Vector3(0, -0.06, -0.01)), Vector3(-rt.x * 0.8 - f.x * 0.2, -0.75, -rt.z * 0.8 - f.z * 0.2))
		_reach(Rig.UARM_L, Rig.FARM_L, hl, Vector3(rt.x * 0.6, -0.9, rt.z * 0.6))
	else:
		Rig.set_joint(pose, Rig.UARM_L, -2.2, 0, 0.5, 1); Rig.set_joint(pose, Rig.FARM_L, -0.4, 0, 0, 1)
		Rig.set_joint(pose, Rig.UARM_R, -0.4, 0, -0.5, 1); Rig.set_joint(pose, Rig.FARM_R, -0.3, 0, 0, 1)
	for k in worn:
		var m: MeshInstance3D = worn[k]
		m.visible = (p.pack and p.pack.id == k) or (p.vest and p.vest.id == k)
		if m.visible: m.global_transform = Transform3D(Basis(pose.q[Rig.CHEST]), pose.p[Rig.CHEST])
	for i in Rig.PARTS: parts[i].global_transform = Transform3D(Basis(pose.q[i]), pose.p[i])

	light.light_energy = 14.0 if p.alive and p.light else 0.0
	var aim_dir := gun_q * Vector3(0, -0.13, 1)
	light.global_transform = Transform3D(Basis.looking_at(aim_dir, Vector3.UP), muzzle + Vector3(0, 0.02, 0))
	flash_t -= dt; flash.visible = flash_t > 0
	if flash.visible: flash.global_transform = Transform3D(Basis(gun_q).scaled_local(flash.scale), muzzle)

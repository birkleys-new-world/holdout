class_name Ragdoll
extends Node3D
## A falling body (or a severed limb): one rigid body per part, jointed like the skeleton.
## Settled bodies freeze and stay as scenery; the oldest go when there are too many.

const MAX_LIVE := 22
const MAX_BODIES := 150
static var all: Array = []

var bodies: Array = []   # RigidBody3D or null per part
var age := 0.0
var frozen := false

static func spawn(pose: Rig.Pose, mask: int, scale: float, type: String, look: Dictionary, vel: Vector3, hit: int, impulse: Vector3) -> Ragdoll:
	var rd := Ragdoll.new()
	Game.world.add_child(rd)
	var r := Game.rng
	var mat := ShaderMaterial.new(); mat.shader = Zombie.SHADER
	var wide := 1.28 if type == "brute" else 0.92 if type == "runner" else 1.0
	for i in Rig.PARTS:
		if not (mask & (1 << i)): rd.bodies.append(null); continue
		var b := RigidBody3D.new()
		b.collision_layer = Config.L_RAGDOLL; b.collision_mask = Config.L_SOLID | Config.L_GROUND
		b.mass = maxf(0.5, 950.0 * (Rig.HALF[i] as Vector3).x * (Rig.HALF[i] as Vector3).y * (Rig.HALF[i] as Vector3).z * 8.0 * scale * scale * scale)
		b.linear_damp = 0.15; b.angular_damp = 2.2; b.continuous_cd = i < 3
		var pm := PhysicsMaterial.new(); pm.friction = 0.85; pm.bounce = 0.02; b.physics_material_override = pm
		var cs := CollisionShape3D.new(); var box := BoxShape3D.new()
		box.size = Vector3(Rig.HALF[i].x * scale * 2, Rig.HALF[i].y * scale * 0.92 * 2, Rig.HALF[i].z * scale * 2); cs.shape = box
		b.add_child(cs)
		var mi := MeshInstance3D.new(); mi.mesh = Zombie.mesh_for(i); mi.material_override = mat
		mi.scale = Vector3(scale * wide, scale, scale * wide)
		for k in ["cloth", "skin", "pants"]: mi.set_instance_shader_parameter(k, look[k])
		mi.set_instance_shader_parameter("blood", minf(1.0, look.blood + 0.12))
		b.add_child(mi)
		rd.add_child(b)
		b.global_transform = Transform3D(Basis(pose.q[i]), Vector3(pose.p[i].x, maxf(pose.p[i].y, 0.08), pose.p[i].z))
		b.linear_velocity = vel
		b.angular_velocity = Vector3(r.randf_range(-1, 1), r.randf_range(-1, 1), r.randf_range(-1, 1))
		rd.bodies.append(b)
	for j in Rig.JOINTS:
		var a: RigidBody3D = rd.bodies[j[1]]; var c: RigidBody3D = rd.bodies[j[0]]
		if not a or not c: continue
		var jt := ConeTwistJoint3D.new()
		var at: Vector3 = a.global_transform * (j[2] * scale)
		var hinge: bool = j[0] in [Rig.FARM_L, Rig.FARM_R, Rig.SHIN_L, Rig.SHIN_R, Rig.CHEST]
		jt.set_param(ConeTwistJoint3D.PARAM_SWING_SPAN, 0.9 if hinge else 1.1)
		jt.set_param(ConeTwistJoint3D.PARAM_TWIST_SPAN, 0.15 if hinge else 0.5)
		rd.add_child(jt)
		# twist axis (joint X) runs down the child limb
		jt.global_transform = Transform3D(c.global_basis * Basis(Vector3(0, 0, 1), -PI / 2), at)
		jt.node_a = jt.get_path_to(a); jt.node_b = jt.get_path_to(c)
	var target: RigidBody3D = rd.bodies[hit] if hit >= 0 and rd.bodies[hit] else rd.bodies[Rig.CHEST]
	if not target:
		for b in rd.bodies:
			if b: target = b; break
	if target and impulse != Vector3.ZERO: target.apply_central_impulse(impulse)
	all.append(rd)
	_cap()
	return rd

static func _cap() -> void:
	var live := 0; var total := 0
	for i in range(all.size() - 1, -1, -1):
		if not is_instance_valid(all[i]): all.remove_at(i); continue
		var rd: Ragdoll = all[i]
		total += 1
		if not rd.frozen: live += 1
		if (live > MAX_LIVE and rd.age > 1.8) or live > MAX_LIVE * 3: rd.freeze()
	while all.size() > MAX_BODIES:
		var old: Ragdoll = all.pop_front(); old.queue_free()

func _physics_process(dt: float) -> void:
	if frozen: return
	age += dt
	var moving := false
	for b in bodies:
		if b and not b.sleeping and b.linear_velocity.length_squared() > 0.01: moving = true
	if (age > 2.5 and not moving) or age > 9: freeze()

## Stop simulating; the body stays where it lies.
func freeze() -> void:
	if frozen: return
	frozen = true
	for c in get_children():
		if c is Joint3D: c.queue_free()
	for b in bodies:
		if b: b.freeze = true; b.collision_layer = 0; b.collision_mask = 0

## Throw it about (explosions).
func push(from: Vector3, k: float, radius: float) -> void:
	if frozen: return
	for b in bodies:
		if not b: continue
		var d: Vector3 = b.global_position - from + Vector3(0, 0.6, 0); var l: float = d.length() + 0.05
		if l > radius * 1.2: continue
		var f: float = k * b.mass * (1 - l / (radius * 1.2))
		b.apply_central_impulse(d / l * f + Vector3.UP * f * 0.25)

@tool
class_name Rig
## One skeleton shared by animation, bullet hit-testing and ragdolls, so what you see is what you hit.
## Yaw 0 faces +Z. Positive pitch (x rotation) leans a torso forwards and swings a hanging limb backwards.

enum { HEAD, CHEST, PELVIS, UARM_L, FARM_L, UARM_R, FARM_R, THIGH_L, SHIN_L, THIGH_R, SHIN_R }
const PARTS := 11
const ALL := (1 << PARTS) - 1

static func bit(parts: Array) -> int:
	var m := 0
	for p in parts: m |= 1 << p
	return m

## Half sizes of each part's hit box.
const HALF := [
	Vector3(0.095, 0.13, 0.11), Vector3(0.19, 0.23, 0.12), Vector3(0.165, 0.12, 0.115),
	Vector3(0.055, 0.15, 0.06), Vector3(0.045, 0.17, 0.05), Vector3(0.055, 0.15, 0.06), Vector3(0.045, 0.17, 0.05),
	Vector3(0.08, 0.21, 0.085), Vector3(0.06, 0.22, 0.07), Vector3(0.08, 0.21, 0.085), Vector3(0.06, 0.22, 0.07),
]
## [child, parent, joint position in the parent's frame, child centre relative to the joint]
const JOINTS := [
	[CHEST, PELVIS, Vector3(0, 0.1, 0), Vector3(0, 0.23, 0)],
	[HEAD, CHEST, Vector3(0, 0.23, 0), Vector3(0, 0.14, 0.012)],
	[UARM_L, CHEST, Vector3(0.235, 0.17, 0), Vector3(0, -0.14, 0)],
	[FARM_L, UARM_L, Vector3(0, -0.145, 0), Vector3(0, -0.16, 0)],
	[UARM_R, CHEST, Vector3(-0.235, 0.17, 0), Vector3(0, -0.14, 0)],
	[FARM_R, UARM_R, Vector3(0, -0.145, 0), Vector3(0, -0.16, 0)],
	[THIGH_L, PELVIS, Vector3(0.09, -0.08, 0), Vector3(0, -0.205, 0)],
	[SHIN_L, THIGH_L, Vector3(0, -0.205, 0), Vector3(0, -0.21, 0)],
	[THIGH_R, PELVIS, Vector3(-0.09, -0.08, 0), Vector3(0, -0.205, 0)],
	[SHIN_R, THIGH_R, Vector3(0, -0.205, 0), Vector3(0, -0.21, 0)],
]
static var _joint_of: Array = []

static func joint_of(part: int) -> Array:
	if _joint_of.is_empty():
		_joint_of.resize(PARTS)
		for j in JOINTS: _joint_of[j[0]] = j
	return _joint_of[part]

class Pose:
	var p: Array[Vector3] = []
	var q: Array[Quaternion] = []
	func _init() -> void:
		p.resize(Rig.PARTS); q.resize(Rig.PARTS)
		for i in Rig.PARTS: p[i] = Vector3.ZERO; q[i] = Quaternion.IDENTITY
	func copy_from(o: Pose) -> Pose:
		for i in Rig.PARTS: p[i] = o.p[i]; q[i] = o.q[i]
		return self

static func set_root(pose: Pose, x: float, y: float, z: float, yaw: float, pitch: float, roll := 0.0) -> void:
	pose.p[PELVIS] = Vector3(x, y, z)
	pose.q[PELVIS] = Quaternion.from_euler(Vector3(pitch, yaw, roll))

## Rotate a part about its joint.
static func set_joint(pose: Pose, part: int, rx: float, ry: float, rz: float, s: float) -> void:
	var j: Array = joint_of(part)
	var pq: Quaternion = pose.q[j[1]]
	pose.q[part] = pq * Quaternion.from_euler(Vector3(rx, ry, rz))
	pose.p[part] = pose.p[j[1]] + pq * (j[2] * s) + pose.q[part] * (j[3] * s)

static func joint_world(pose: Pose, part: int, s: float) -> Vector3:
	var j: Array = joint_of(part)
	return pose.p[j[1]] + pose.q[j[1]] * (j[2] * s)

## attack: 0..1 swing progress. climb: 0..1 vault progress. Flinch is recoil from a bullet in body space.
static func pose_zombie(pose: Pose, x: float, z: float, yaw: float, a: Dictionary) -> void:
	var s: float = a.scale
	var sn := sin(a.phase as float); var cs := cos(a.phase as float)
	var k := float((int(a.id) * 7919) % 100) / 100.0 - 0.5 # per-zombie asymmetry
	var swing := sin(minf(1.0, a.attack * 1.6) * PI) if a.attack > 0.0 else 0.0
	if a.crawl:
		set_root(pose, x, 0.15 * s, z, yaw, 1.48, sn * 0.12)
		set_joint(pose, CHEST, -0.22 - swing * 0.3, 0, -sn * 0.15, s)
		set_joint(pose, HEAD, -0.95, k * 0.5, 0, s)
		set_joint(pose, UARM_L, -2.5 + sn * 0.45, 0, 0.3, s)
		set_joint(pose, FARM_L, -0.5 - sn * 0.4, 0, 0, s)
		set_joint(pose, UARM_R, -2.5 - sn * 0.45 - swing * 0.4, 0, -0.3, s)
		set_joint(pose, FARM_R, -0.5 + sn * 0.4, 0, 0, s)
		set_joint(pose, THIGH_L, 0.05 + sn * 0.1, 0, 0.12, s)
		set_joint(pose, SHIN_L, 0.2, 0, 0, s)
		set_joint(pose, THIGH_R, 0.05 - sn * 0.1, 0, -0.12, s)
		set_joint(pose, SHIN_R, 0.2, 0, 0, s)
		return
	var g: float = a.gait
	var up := sin(a.climb * PI)
	var run := maxf(0.0, g - 1.0)
	var fz: float = a.flinch_z; var fx: float = a.flinch_x; var tw: float = a.twist; var st: float = a.stagger
	var hip := 0.95 - absf(sn) * 0.03 * g - run * 0.04
	set_root(pose, x, (hip + up * 0.85) * s, z, yaw + sn * 0.1 * g, 0.06 + run * 0.15 + up * 0.6 + fz * 0.14, cs * 0.05 * g + k * 0.06 - fx * 0.12)
	set_joint(pose, CHEST, 0.2 + k * 0.12 + swing * 0.5 - st * 0.75 + run * 0.12 + fz * 0.7, -sn * 0.16 * g + tw * 0.75, k * 0.2 - cs * 0.05 * g - fx * 0.5, s)
	set_joint(pose, HEAD, -0.12 + st * 0.5 - swing * 0.2 - fz * 0.45, k * 0.5 - tw * 0.3, k * 0.55 + fx * 0.35 + sn * 0.07, s)
	var r: float = a.raise
	var lift := -1.25 * r - swing * 0.75
	set_joint(pose, UARM_L, lift - sn * 0.25 * (1 - r) + sn * 0.1 + k * 0.3 + st * 0.6 - absf(fz) * 0.35, 0, 0.14 - r * 0.12 + st * 0.5, s)
	set_joint(pose, FARM_L, -0.25 - 0.2 * r + swing * 0.1, 0, 0, s)
	set_joint(pose, UARM_R, lift + sn * 0.25 * (1 - r) - sn * 0.1 - k * 0.45 + st * 0.6 - absf(fz) * 0.35, 0, -0.14 + r * 0.12 - st * 0.5, s)
	set_joint(pose, FARM_R, -0.3 - 0.25 * r + swing * 0.1, 0, 0, s)
	var amp := 0.42 * minf(1.0, g) + run * 0.35
	set_joint(pose, THIGH_L, -sn * amp - up * 1.4, 0, 0.03, s)
	set_joint(pose, SHIN_L, 0.1 + maxf(0.0, -cs) * 0.75 * minf(1.5, g) + up * 1.5, 0, 0, s)
	set_joint(pose, THIGH_R, sn * amp - up * 0.6, 0, -0.03, s)
	set_joint(pose, SHIN_R, 0.1 + maxf(0.0, cs) * 0.75 * minf(1.5, g) + up * 1.2, 0, 0, s)

## Ray against every body part (oriented boxes). Returns [distance, part] or [-1, -1].
static func ray_pose(pose: Pose, scale: float, mask: int, o: Vector3, d: Vector3, max_t: float) -> Array:
	var best := max_t; var hit := -1
	for i in PARTS:
		if not (mask & (1 << i)): continue
		var iq: Quaternion = pose.q[i].inverse()
		var ro: Vector3 = iq * (o - pose.p[i])
		var rd: Vector3 = iq * d
		var h: Vector3 = HALF[i] * scale + Vector3.ONE * 0.015
		var t0 := 0.0; var t1 := best; var ok := true
		for ax in 3:
			var p0: float = ro[ax]; var dd: float = rd[ax]; var hh: float = h[ax]
			if absf(dd) < 1e-7:
				if absf(p0) > hh: ok = false; break
				continue
			var a := (-hh - p0) / dd; var b := (hh - p0) / dd
			if a > b: var tmp := a; a = b; b = tmp
			t0 = maxf(t0, a); t1 = minf(t1, b)
		if ok and t0 <= t1 and t0 < best:
			best = t0; hit = i
	return [best, hit] if hit >= 0 else [-1.0, -1]

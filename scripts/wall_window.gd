@tool
class_name WallWindow
extends RefCounted
## A pane of glass in a wall. It stops bullets and walkers but not sight. Shoot it, vault through it, or it shatters.

var cells: Array = []
var pos := Vector3.ZERO
var yaw := 0.0
var width := 1.0
var glass := true
var pane: StaticBody3D

func setup(w: Node, centre: Vector3, y: float, len: float, at: Array) -> void:
	cells = at; width = len; yaw = y; pos = Vector3(centre.x, 0, centre.z)
	pane = StaticBody3D.new(); pane.set_meta("window", self); pane.set_meta("generated", true)
	pane.collision_layer = Config.L_SOLID; pane.collision_mask = 0
	var cs := CollisionShape3D.new(); var box := BoxShape3D.new(); box.size = Vector3(len, Config.ROW_H * 2, 0.03); cs.shape = box
	pane.add_child(cs)
	var mi := MeshInstance3D.new(); var q := BoxMesh.new(); q.size = Vector3(len, Config.ROW_H * 2, 0.02); mi.mesh = q
	var m := StandardMaterial3D.new(); m.albedo_color = Color(0.62, 0.78, 0.85, 0.22); m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.roughness = 0.05; m.metallic_specular = 0.9; mi.material_override = m; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pane.add_child(mi)
	w.add_child(pane)
	pane.top_level = true
	pane.global_transform = Transform3D(Basis(Vector3.UP, y), pos + Vector3(0, Config.ROW_H * 3, 0))

func break_glass(dir := Vector3.ZERO) -> void:
	if not glass: return
	glass = false
	if pane: pane.queue_free(); pane = null
	Game.emit({"t": "glass", "pos": pos + Vector3(0, Config.ROW_H * 3, 0), "yaw": yaw, "width": width, "dir": dir})
	Game.noise(pos.x, pos.z, 14)

@tool
class_name Door
extends StaticBody3D
## A hinged door. It swings away from whoever opens it. Bullets and zombies can break it.

const HEIGHT := 1.92
var cells: Array = []
var width := 1.0
var base_yaw := 0.0
var open := 0.0      # current swing, radians
var target := 0.0    # where it is swinging to
var hp := 190.0
var max_hp := 190.0
var alive := true
var mat := "wood"
var wall: Node

func setup(w: Node, hinge: Vector3, yaw: float, len: float, material: String, at: Array) -> void:
	wall = w; width = len; base_yaw = yaw; mat = material; cells = at
	hp = 420.0 if mat == "metal" else 190.0; max_hp = hp
	set_meta("door", self); set_meta("generated", true)
	var cs := CollisionShape3D.new(); var box := BoxShape3D.new(); box.size = Vector3(len, HEIGHT, 0.07); cs.shape = box
	cs.position = Vector3(len / 2, HEIGHT / 2, 0)
	add_child(cs)
	var k := Kit.new()
	var metal := mat == "metal"
	k.box(len - 0.03, HEIGHT - 0.03, 0.06, len / 2, HEIGHT / 2, 0, 0x59656b if metal else 0x6b4a30)
	if metal: k.box(len - 0.2, 0.2, 0.08, len / 2, HEIGHT / 2 - 0.75, 0, 0x7b858a)
	else:
		for y in [-0.45, 0.42]: k.box(len - 0.3, 0.6, 0.075, len / 2, HEIGHT / 2 + y, 0, 0x7d5839)
	k.cyl(0.03, 0.03, 0.16, len - 0.1, HEIGHT / 2, 0, 0xb79b55, PI / 2)
	add_child(Kit.mesh_node(k.build(), Kit.material(0.7)))
	w.add_child(self)
	top_level = true
	global_transform = Transform3D(Basis(Vector3.UP, yaw), Vector3(hinge.x, 0, hinge.z))
	_layers()

func _layers() -> void:
	collision_layer = (Config.L_SOLID if target == 0.0 else Config.L_SHOOTABLE) | Config.L_OPAQUE
	collision_mask = 0

## Middle of the doorway (not of the swinging panel).
func centre() -> Vector3:
	return Transform3D(Basis(Vector3.UP, base_yaw), global_position) * Vector3(width / 2, 0, 0)

func toggle(from: Vector3) -> void:
	if not alive: return
	if target != 0.0:
		var c := centre()
		for z in Game.zombies:
			if Vector2(z.position.x - c.x, z.position.z - c.z).length() < 0.6: return # don't close on somebody
		for p in Game.players:
			if p.alive and Vector2(p.position.x - c.x, p.position.z - c.z).length() < 0.5: return
		target = 0.0
	else:
		var local := Transform3D(Basis(Vector3.UP, base_yaw), global_position).affine_inverse() * from
		target = signf(local.z if local.z != 0.0 else 1.0) * 1.65 # swing away from whoever opens it
	_layers()
	for c in cells: Game.grid.refresh(c)
	Game.emit({"t": "door", "pos": global_position, "open": target != 0.0})
	Game.noise(global_position.x, global_position.z, 5)

func damage(dmg: float, dir: Vector3) -> void:
	if not alive: return
	hp -= dmg
	if hp > 0: return
	alive = false
	for c in cells: Game.grid.doors.erase(c); Game.grid.refresh(c)
	Game.emit({"t": "door_break", "pos": centre(), "dir": dir, "mat": mat, "yaw": base_yaw + open, "hinge": global_position, "width": width})
	Game.noise(global_position.x, global_position.z, 14)
	queue_free()

func update(dt: float) -> void:
	if not alive or open == target: return
	open = U.approach(open, target, 5.0 * dt)
	rotation.y = base_yaw + open

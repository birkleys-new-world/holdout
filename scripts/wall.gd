@tool
class_name Wall
extends Node3D
## A straight wall of breakable blocks, 2.4 m high (5 rows of 0.48 m), running along this node's X axis.
## Place it with 0.5 m snapping and turn it in 90° steps. Two walls may share their corner cell.
##
## pattern: one character per 0.5 m cell, starting at this node's origin. Missing characters mean solid wall.
##   .  solid wall        D  door (doors next to each other make one wide door)
##   W  window (glass)    L  low wall you can vault
##   O  open doorway      _  nothing

@export_range(1, 200) var length := 8:
	set(v): length = v; _preview()
@export_enum("brick", "concrete", "drywall", "wood", "metal", "siding", "sandbag") var material := "brick":
	set(v): material = v; _preview()
@export var pattern := "":
	set(v): pattern = v; _preview()
## Multiplies the material's colour.
@export var tint := Color.WHITE:
	set(v): tint = v; _preview()

const SHADER := preload("res://shaders/wall.gdshader")
const KIND := {"brick": 1.0, "concrete": 2.0, "wood": 3.0, "siding": 3.0, "sandbag": 4.0}

var blocks: Array = []        # Grid.Block
var doors: Array = []         # Door
var windows: Array = []       # WallWindow
var _mm: MultiMeshInstance3D
var _grid: Grid
var _built := false

func _ready() -> void:
	add_to_group("walls")
	if Engine.is_editor_hint(): _preview()

func _preview() -> void:
	if Engine.is_editor_hint() and is_inside_tree(): build(null)

func char_at(i: int) -> String:
	return pattern[i] if i < pattern.length() else "."

func rows_for(c: String) -> Array:
	match c:
		"D", "O": return [4]
		"W": return [0, 1, 4]
		"L": return [0, 1]
		"_": return []
	return [0, 1, 2, 3, 4]

## Make the blocks. With a grid (in the game) they are solid and breakable; without one (in the editor) just a preview.
func build(grid: Grid) -> void:
	_grid = grid
	for n in get_children():
		if n.has_meta("generated"): n.free()
	blocks.clear(); doors.clear(); windows.clear()
	var t := global_transform
	var along_x := absf(t.basis.x.x) > 0.5
	var axis := "x" if along_x else "z"
	var thin: float = Config.THICKNESS.get(material, 0.13)
	var half := Vector3(0.25, Config.ROW_H / 2, thin) if along_x else Vector3(thin, Config.ROW_H / 2, 0.25)
	var m: Dictionary = Config.MATERIALS[material]
	for i in length:
		var at: Vector3 = t * Vector3(i * Config.CELL, 0, 0)
		at = Vector3(snappedf(at.x, Config.CELL), 0, snappedf(at.z, Config.CELL))
		for r in rows_for(char_at(i)):
			var b := Grid.Block.new()
			b.row = r; b.axis = axis; b.mat = material; b.hp = m.hp; b.max_hp = m.hp; b.wall = self
			b.pos = at + Vector3(0, (r + 0.5) * Config.ROW_H, 0); b.half = half
			if grid:
				b.cell = grid.cell_at(at.x, at.z)
				if b.cell < 0: continue
				if not grid.add_block(b):
					var old: Grid.Block = grid.cells[b.cell][r]
					if old.axis == "+" and old.wall: old.wall.reshape(old)
					continue
			blocks.append(b)
	_make_openings(t, along_x)
	_make_visuals()
	if grid:
		for b in blocks: _make_body(b)
	_built = true

func _make_openings(t: Transform3D, along_x: bool) -> void:
	var i := 0
	while i < length:
		var c := char_at(i)
		if c != "D" and c != "W": i += 1; continue
		var j := i
		while j < length and char_at(j) == c: j += 1
		var start: Vector3 = t * Vector3((i - 0.5) * Config.CELL, 0, 0)
		var cells := []
		if _grid:
			for k in range(i, j):
				var at: Vector3 = t * Vector3(k * Config.CELL, 0, 0)
				cells.append(_grid.cell_at(at.x, at.z))
		var yaw := atan2(-t.basis.x.z, t.basis.x.x)
		if c == "D":
			var d := Door.new()
			d.setup(self, start, yaw, (j - i) * Config.CELL, "metal" if material == "metal" else "wood", cells)
			doors.append(d)
			if _grid:
				for cl in cells: _grid.doors[cl] = d; _grid.refresh(cl)
		else:
			var w := WallWindow.new()
			w.setup(self, t * Vector3((i + j - 1) * 0.5 * Config.CELL, 0, 0), yaw, (j - i) * Config.CELL, cells)
			windows.append(w)
			if _grid:
				for cl in cells: _grid.windows[cl] = w
		i = j

func _make_visuals() -> void:
	_mm = MultiMeshInstance3D.new(); _mm.set_meta("generated", true); _mm.top_level = true
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true; mm.use_custom_data = true
	var box := BoxMesh.new(); box.size = Vector3.ONE
	var mat := ShaderMaterial.new(); mat.shader = SHADER
	box.material = mat
	mm.mesh = box; mm.instance_count = blocks.size()
	_mm.multimesh = mm
	add_child(_mm)
	_mm.global_transform = Transform3D.IDENTITY
	var base: Color = Config.MATERIALS[material].color * tint
	var r := RandomNumberGenerator.new(); r.seed = hash(name) ^ length
	for k in blocks.size():
		var b: Grid.Block = blocks[k]
		b.index = k
		mm.set_instance_color(k, base.darkened(r.randf_range(-0.04, 0.08)))
		_place(b)

func _place(b: Grid.Block) -> void:
	var mm := _mm.multimesh
	if not b.alive: mm.set_instance_transform(b.index, Transform3D(Basis.from_scale(Vector3.ZERO), b.pos)); return
	mm.set_instance_transform(b.index, Transform3D(Basis.from_scale(b.half * 2.0), b.pos))
	mm.set_instance_custom_data(b.index, Color(KIND.get(b.mat, 0.0), 1.0 - b.hp / b.max_hp, 0, 0))

func _make_body(b: Grid.Block) -> void:
	var body := StaticBody3D.new(); body.set_meta("block", b); body.set_meta("generated", true)
	body.collision_layer = Config.L_SOLID | Config.L_OPAQUE; body.collision_mask = 0
	var cs := CollisionShape3D.new(); var shape := BoxShape3D.new(); shape.size = b.half * 2.0; cs.shape = shape
	body.add_child(cs); add_child(body)
	body.global_transform = Transform3D(Basis.IDENTITY, b.pos)
	b.body = body

## A block that became a corner post: make it fill its cell.
func reshape(b: Grid.Block) -> void:
	if b.body: (b.body.get_child(0) as CollisionShape3D).shape.size = b.half * 2.0
	if _mm: _place(b)

func damage_block(b: Grid.Block, dmg: float, dir: Vector3) -> void:
	if not b.alive: return
	b.hp -= dmg
	if b.hp <= 0: break_block(b, dir, false)
	else: _place(b)

func break_block(b: Grid.Block, dir: Vector3, collapse: bool) -> void:
	if not b.alive: return
	b.alive = false
	if b.body: b.body.queue_free(); b.body = null
	_place(b)
	_grid.cells[b.cell][b.row] = null; _grid.refresh(b.cell)
	Game.emit({"t": "block_break", "b": b, "collapse": collapse, "dir": dir, "color": _mm.multimesh.get_instance_color(b.index)})
	var w = _grid.windows.get(b.cell)
	if w: w.break_glass(dir) # losing the frame takes the pane with it
	if not collapse:
		var fell := _grid.unsupported_near(b.cell)
		for o in fell: o.wall.break_block(o, Vector3.ZERO, true)
		if fell.size(): Game.emit({"t": "collapse", "n": fell.size(), "pos": b.pos})

func update(dt: float) -> void:
	for i in range(doors.size() - 1, -1, -1):
		if is_instance_valid(doors[i]) and doors[i].alive: doors[i].update(dt)
		else: doors.remove_at(i)

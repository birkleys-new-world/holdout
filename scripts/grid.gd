@tool
class_name Grid
extends RefCounted
## The map as 0.5 m cells: which wall blocks, doors and windows stand where, what a walker can get through,
## and paths for zombies. Cell centres sit on multiples of 0.5 m, so walls placed with 0.5 m snapping line up.

class Block:
	var cell: int; var row: int; var axis: String; var mat: String
	var hp: float; var max_hp: float; var alive := true
	var pos: Vector3; var half: Vector3
	var body: StaticBody3D; var wall: Node; var index: int

var x0: int; var z0: int; var w: int; var h: int
var cells := {}        # cell -> Array of 5 Block-or-null
var doors := {}        # cell -> Door
var windows := {}      # cell -> WallWindow
var astar := AStarGrid2D.new()

func _init(min_x: float, min_z: float, max_x: float, max_z: float) -> void:
	x0 = roundi(min_x / Config.CELL); z0 = roundi(min_z / Config.CELL)
	w = roundi(max_x / Config.CELL) - x0 + 1; h = roundi(max_z / Config.CELL) - z0 + 1
	astar.region = Rect2i(0, 0, w, h)
	astar.cell_size = Vector2(Config.CELL, Config.CELL)
	astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	astar.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	astar.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	astar.update()

func cell_at(x: float, z: float) -> int:
	var cx := roundi(x / Config.CELL) - x0; var cz := roundi(z / Config.CELL) - z0
	return -1 if cx < 0 or cz < 0 or cx >= w or cz >= h else cz * w + cx

func cell_x(c: int) -> float: return (c % w + x0) * Config.CELL
func cell_z(c: int) -> float: return (c / w + z0) * Config.CELL
func cell_pos(c: int) -> Vector3: return Vector3(cell_x(c), 0, cell_z(c))
func cell_id(c: int) -> Vector2i: return Vector2i(c % w, c / w)

## Put a block in. A second wall through the same cell makes it a solid corner post instead.
func add_block(b: Block) -> bool:
	var col: Array = cells.get(b.cell, [])
	if col.is_empty(): col.resize(Config.ROWS); cells[b.cell] = col
	var old: Block = col[b.row]
	if old:
		if old.axis != b.axis and old.axis != "+" and Config.MATERIALS[old.mat].hard:
			old.axis = "+"; old.half = Vector3(0.25, old.half.y, 0.25)
		return false
	col[b.row] = b
	refresh(b.cell)
	return true

## What stands in this cell, from a walker's point of view.
func obstacle(c: int) -> String:
	if c < 0: return "solid"
	var d = doors.get(c)
	if d and d.alive and d.target == 0.0: return "door"
	var col: Array = cells.get(c, [])
	if col.is_empty(): return "free"
	if col[2] or col[3]: return "wall"
	if col[0] or col[1]:
		var b: Block = col[0] if col[0] else col[1]
		return "wall" if b.axis == "+" else "vault"
	return "free"

func is_open(x: float, z: float) -> bool:
	var c := cell_at(x, z)
	return c >= 0 and obstacle(c) == "free"

## Keep the zombie pathfinder in step with what stands in a cell.
func refresh(c: int) -> void:
	var id := cell_id(c); var o := obstacle(c)
	astar.set_point_solid(id, o == "wall" or o == "solid")
	astar.set_point_weight_scale(id, {"door": 8.0, "vault": 3.0}.get(o, 1.0))

## A path of world points from a to b, through doors and windows if need be (zombies break or climb them).
func path(a: Vector3, b: Vector3) -> PackedVector2Array:
	var ca := cell_at(a.x, a.z); var cb := cell_at(b.x, b.z)
	if ca < 0 or cb < 0: return PackedVector2Array()
	var ids := astar.get_id_path(cell_id(ca), cell_id(cb), true)
	var out := PackedVector2Array()
	for id in ids: out.append(Vector2((id.x + x0) * Config.CELL, (id.y + z0) * Config.CELL))
	return out

## Straight walkable line between two points (no walls, doors or windows in between)?
## width: half the body width that has to fit, so corners don't snag shoulders.
func clear_line(ax: float, az: float, bx: float, bz: float, width := 0.3) -> bool:
	var d := Vector2(bx - ax, bz - az).length(); var n := int(ceil(d / 0.2))
	if d < 0.01: return true
	var px := -(bz - az) / d * width; var pz := (bx - ax) / d * width
	for i in range(1, n):
		var t := float(i) / n
		var x := ax + (bx - ax) * t; var z := az + (bz - az) * t
		for k in [0.0, -1.0, 1.0]:
			if obstacle(cell_at(x + px * k, z + pz * k)) != "free": return false
	return true

func blocks_near(c: int, r: int) -> Array:
	var out := []
	for dz in range(-r, r + 1):
		for dx in range(-r, r + 1):
			var col: Array = cells.get(c + dx + dz * w, [])
			for b in col:
				if b: out.append(b)
	return out

## Blocks hold if they connect to the ground with at most 3 cells of sideways span. Returns those that don't.
func unsupported_near(c: int) -> Array:
	var near := blocks_near(c, 7)
	var best := {}; var levels := [[], [], [], []]
	var inside := {}
	for b in near: inside[b] = true
	for b in near:
		if b.row == 0: best[b] = 0; levels[0].append(b)
		# blocks at the edge of the search lean on what lies beyond it
		elif absi(b.cell % w - c % w) >= 7 or absi(b.cell / w - c / w) >= 7: best[b] = 0; levels[0].append(b)
	for d in 4:
		var q: Array = levels[d]; var i := 0
		while i < q.size():
			var b: Block = q[i]; i += 1
			if best[b] < d: continue
			for step in [[b.cell, b.row + 1, d], [b.cell, b.row - 1, d + 1], [b.cell + 1, b.row, d + 1], [b.cell - 1, b.row, d + 1], [b.cell + w, b.row, d + 1], [b.cell - w, b.row, d + 1]]:
				var nd: int = step[2]
				if nd > 3 or step[1] < 0 or step[1] >= Config.ROWS: continue
				var col: Array = cells.get(step[0], [])
				if col.is_empty(): continue
				var n: Block = col[step[1]]
				if not n or not inside.has(n): continue
				if not best.has(n) or best[n] > nd: best[n] = nd; levels[nd].append(n)
	var out := []
	for b in near:
		if not best.has(b): out.append(b)
	return out

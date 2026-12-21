@tool
class_name Kit
## Builds a model out of coloured boxes and cylinders, like the web version's models. Chain the calls, then build().

var st := SurfaceTool.new()
var any := false

func _init() -> void:
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

static func col(c: Variant) -> Color:
	return c if c is Color else Color.hex((int(c) << 8) | 0xff)

func _quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3, color: Color) -> void:
	st.set_color(color); st.set_normal(n)
	# Godot faces are clockwise from the front
	for v in [a, c, b, a, d, c]: st.add_vertex(v)
	any = true

## w, h, d: full size. x, y, z: centre. rx, ry, rz: rotation (YXZ, like the rig).
func box(w: float, h: float, d: float, x: float, y: float, z: float, c: Variant, rx := 0.0, ry := 0.0, rz := 0.0) -> Kit:
	var b := Basis.from_euler(Vector3(rx, ry, rz))
	var o := Vector3(x, y, z); var e := Vector3(w, h, d) * 0.5; var color := col(c)
	var P := func(sx: float, sy: float, sz: float) -> Vector3: return o + b * Vector3(sx * e.x, sy * e.y, sz * e.z)
	_quad(P.call(-1, -1, 1), P.call(1, -1, 1), P.call(1, 1, 1), P.call(-1, 1, 1), b * Vector3.BACK, color)      # +z
	_quad(P.call(1, -1, -1), P.call(-1, -1, -1), P.call(-1, 1, -1), P.call(1, 1, -1), b * Vector3.FORWARD, color) # -z
	_quad(P.call(1, -1, 1), P.call(1, -1, -1), P.call(1, 1, -1), P.call(1, 1, 1), b * Vector3.RIGHT, color)      # +x
	_quad(P.call(-1, -1, -1), P.call(-1, -1, 1), P.call(-1, 1, 1), P.call(-1, 1, -1), b * Vector3.LEFT, color)   # -x
	_quad(P.call(-1, 1, 1), P.call(1, 1, 1), P.call(1, 1, -1), P.call(-1, 1, -1), b * Vector3.UP, color)         # +y
	_quad(P.call(-1, -1, -1), P.call(1, -1, -1), P.call(1, -1, 1), P.call(-1, -1, 1), b * Vector3.DOWN, color)   # -y
	return self

## A cylinder standing along y (before rotation). rt, rb: top and bottom radius.
func cyl(rt: float, rb: float, h: float, x: float, y: float, z: float, c: Variant, rx := 0.0, ry := 0.0, rz := 0.0, seg := 10) -> Kit:
	var b := Basis.from_euler(Vector3(rx, ry, rz)); var o := Vector3(x, y, z); var color := col(c)
	for i in seg:
		var a0 := TAU * i / seg; var a1 := TAU * (i + 1) / seg
		var d0 := Vector3(sin(a0), 0, cos(a0)); var d1 := Vector3(sin(a1), 0, cos(a1))
		var bot0 := o + b * (d0 * rb + Vector3.DOWN * h * 0.5); var bot1 := o + b * (d1 * rb + Vector3.DOWN * h * 0.5)
		var top0 := o + b * (d0 * rt + Vector3.UP * h * 0.5); var top1 := o + b * (d1 * rt + Vector3.UP * h * 0.5)
		_quad(bot0, bot1, top1, top0, b * ((d0 + d1).normalized()), color)
		_tri(o + b * (Vector3.UP * h * 0.5), top0, top1, b * Vector3.UP, color)
		_tri(o + b * (Vector3.DOWN * h * 0.5), bot1, bot0, b * Vector3.DOWN, color)
	return self

func _tri(a: Vector3, b: Vector3, c: Vector3, n: Vector3, color: Color) -> void:
	st.set_color(color); st.set_normal(n)
	for v in [a, c, b]: st.add_vertex(v)

func build() -> ArrayMesh:
	if not any: box(0.001, 0.001, 0.001, 0, 0, 0, Color.BLACK)
	return st.commit()

## A material that shows the colours baked into a Kit mesh.
static func material(rough := 0.8, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true; m.vertex_color_is_srgb = true
	m.roughness = rough; m.metallic = metal
	return m

static func mesh_node(m: Mesh, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); mi.mesh = m; mi.material_override = mat
	return mi

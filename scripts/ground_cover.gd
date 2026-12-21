class_name GroundCover
extends MultiMeshInstance3D
## Grass tufts scattered over open ground in clumps, swaying a little in the wind. Kept off walls.

const SHADER := preload("res://shaders/grass.gdshader")

static func tuft() -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var r := RandomNumberGenerator.new(); r.seed = 5
	for i in 7:
		var a := r.randf() * TAU; var lean := r.randf_range(0.15, 0.45); var h := r.randf_range(0.14, 0.3); var w := r.randf_range(0.012, 0.02)
		var base := Vector3(r.randf_range(-0.05, 0.05), 0, r.randf_range(-0.05, 0.05))
		var out := Vector3(sin(a), 0, cos(a)); var side := Vector3(cos(a), 0, -sin(a))
		var tip := base + out * lean * h + Vector3.UP * h
		var mid := base + out * lean * h * 0.35 + Vector3.UP * h * 0.55
		# colour channel r: 0 at the root, 1 at the tip (the shader shades and sways by it)
		var pts := [[base - side * w, 0.0], [base + side * w, 0.0], [mid + side * w * 0.7, 0.55], [mid - side * w * 0.7, 0.55]]
		for q in [[0, 1, 2], [0, 2, 3]]:
			for k in q: st.set_color(Color(pts[k][1], 0, 0)); st.set_normal(Vector3.UP); st.add_vertex(pts[k][0])
		for k in [3, 2]: st.set_color(Color(pts[k][1], 0, 0)); st.set_normal(Vector3.UP); st.add_vertex(pts[k][0])
		st.set_color(Color(1, 0, 0)); st.set_normal(Vector3.UP); st.add_vertex(tip)
	return st.commit()

func build(grid: Grid, half: float, seed := 3) -> void:
	var r := RandomNumberGenerator.new(); r.seed = seed
	var noise := FastNoiseLite.new(); noise.seed = seed; noise.frequency = 0.08
	var pts: Array[Transform3D] = []; var cols: Array[Color] = []
	var step := 0.45
	var z := -half
	while z < half:
		var x := -half
		while x < half:
			var px := x + r.randf_range(-0.2, 0.2); var pz := z + r.randf_range(-0.2, 0.2)
			x += step
			var n := noise.get_noise_2d(px, pz)
			if n < -0.15 or r.randf() > 0.35 + n: continue
			var near := false
			for o in [Vector2(0, 0), Vector2(0.3, 0), Vector2(-0.3, 0), Vector2(0, 0.3), Vector2(0, -0.3)]:
				var c := grid.cell_at(px + o.x, pz + o.y)
				if c >= 0 and grid.cells.has(c): near = true; break
			if near: continue
			var s := r.randf_range(1.0, 2.0) * (1.0 + maxf(0.0, n) * 0.9)
			pts.append(Transform3D(Basis(Vector3.UP, r.randf() * TAU).scaled(Vector3(s, s * r.randf_range(0.8, 1.3), s)), Vector3(px, 0, pz)))
			# custom colour per tuft: greener in the clumps, drier at the edges
			cols.append(Color(0.2, 0.23, 0.11).lerp(Color(0.33, 0.3, 0.18), clampf(0.5 - n + r.randf_range(-0.2, 0.2), 0, 1)).srgb_to_linear())
		z += step
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_custom_data = true
	mm.mesh = tuft(); mm.instance_count = pts.size()
	for i in pts.size(): mm.set_instance_transform(i, pts[i]); mm.set_instance_custom_data(i, cols[i])
	multimesh = mm
	var mat := ShaderMaterial.new(); mat.shader = SHADER
	material_override = mat
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	extra_cull_margin = 2.0

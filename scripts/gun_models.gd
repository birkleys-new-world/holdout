class_name GunModels
## The guns, built from boxes. Each has anchor points the hands and reload animations use:
## grip (left hand), mag_at (magazine well), rack (charging handle or bolt), hold (how far forward it's held), len (muzzle).

const BLK := 0x1d1f21
const GRY := 0x34383a
const WD := 0x5b3d26

static func make(id: String) -> Dictionary:
	var body := Kit.new(); var mag = null; var pump = null; var o := {}
	match id:
		"carbine":
			body.box(0.045, 0.075, 0.24, 0, 0.02, 0.06, BLK).box(0.05, 0.06, 0.24, 0, 0.025, 0.3, GRY).cyl(0.011, 0.011, 0.2, 0, 0.03, 0.5, BLK, PI / 2) \
				.cyl(0.016, 0.016, 0.05, 0, 0.03, 0.59, BLK, PI / 2).box(0.035, 0.1, 0.045, 0, -0.055, -0.02, BLK, 0.3).box(0.035, 0.05, 0.14, 0, 0.015, -0.13, BLK) \
				.box(0.04, 0.11, 0.08, 0, -0.005, -0.21, GRY).box(0.035, 0.05, 0.07, 0, 0.085, 0.07, BLK).box(0.03, 0.03, 0.09, 0.04, 0.03, 0.36, GRY)
			mag = Kit.new().box(0.026, 0.16, 0.06, 0, -0.08, 0.105, GRY, 0.18)
			o = {"grip": Vector3(0, -0.015, 0.3), "mag_at": Vector3(0, -0.09, 0.1), "rack": Vector3(0.03, 0.05, -0.05), "hold": 0.31, "len": 0.6}
		"shotgun":
			body.box(0.045, 0.07, 0.22, 0, 0.015, 0.04, BLK).cyl(0.015, 0.015, 0.52, 0, 0.035, 0.4, BLK, PI / 2).cyl(0.014, 0.014, 0.42, 0, 0, 0.35, GRY, PI / 2) \
				.box(0.04, 0.06, 0.2, 0, -0.03, -0.13, WD, -0.22).box(0.042, 0.1, 0.1, 0, -0.06, -0.24, WD)
			pump = Kit.new().box(0.05, 0.05, 0.17, 0, -0.002, 0.34, WD)
			o = {"grip": Vector3(0, -0.01, 0.34), "mag_at": Vector3(0, -0.05, 0.08), "rack": Vector3(0, -0.01, 0.26), "hold": 0.33, "len": 0.67}
		"pistol":
			body.box(0.032, 0.035, 0.2, 0, 0.03, 0.07, BLK).box(0.028, 0.02, 0.16, 0, 0.005, 0.06, GRY).box(0.03, 0.11, 0.045, 0, -0.045, -0.01, BLK, 0.2)
			mag = Kit.new().box(0.02, 0.1, 0.03, 0, -0.055, -0.012, GRY, 0.2)
			o = {"grip": Vector3(0.02, -0.05, 0.01), "mag_at": Vector3(0, -0.12, -0.01), "rack": Vector3(0, 0.05, 0.02), "hold": 0.5, "len": 0.2}
		"smg":
			body.box(0.045, 0.08, 0.26, 0, 0.02, 0.06, BLK).box(0.055, 0.065, 0.16, 0, 0.005, 0.25, BLK).cyl(0.012, 0.012, 0.12, 0, 0.035, 0.36, GRY, PI / 2) \
				.box(0.035, 0.1, 0.045, 0, -0.06, -0.03, BLK, 0.3).box(0.015, 0.015, 0.2, 0.02, 0.02, -0.16, GRY).box(0.015, 0.015, 0.2, -0.02, 0.02, -0.16, GRY) \
				.box(0.04, 0.1, 0.03, 0, 0, -0.26, BLK).box(0.02, 0.03, 0.02, 0, 0.075, 0.3, BLK)
			mag = Kit.new().box(0.024, 0.17, 0.045, 0, -0.09, 0.13, GRY, 0.28)
			o = {"grip": Vector3(0, -0.02, 0.25), "mag_at": Vector3(0, -0.1, 0.12), "rack": Vector3(0.03, 0.05, 0.2), "hold": 0.34, "len": 0.42}
		"rifle":
			body.box(0.045, 0.05, 0.34, 0, -0.005, 0.12, WD).box(0.04, 0.06, 0.16, 0, -0.03, -0.12, WD, -0.22).box(0.042, 0.11, 0.14, 0, -0.06, -0.25, WD) \
				.cyl(0.014, 0.011, 0.62, 0, 0.035, 0.45, BLK, PI / 2).box(0.035, 0.035, 0.2, 0, 0.03, 0.04, BLK).cyl(0.022, 0.022, 0.24, 0, 0.095, 0.06, BLK, PI / 2) \
				.cyl(0.03, 0.022, 0.06, 0, 0.095, 0.2, BLK, PI / 2).box(0.015, 0.04, 0.015, 0, 0.07, 0.0, BLK).box(0.015, 0.04, 0.015, 0, 0.07, 0.12, BLK)
			pump = Kit.new().cyl(0.008, 0.008, 0.07, -0.045, 0.03, -0.03, 0xa4a8aa, 0, 0, PI / 2).cyl(0.014, 0.014, 0.02, -0.08, 0.02, -0.03, 0xa4a8aa, 0, 0, PI / 2)
			o = {"grip": Vector3(0, -0.02, 0.28), "mag_at": Vector3(0, 0.05, 0.06), "rack": Vector3(-0.05, 0.03, 0.02), "hold": 0.33, "len": 0.76}
		_:
			o = {"grip": Vector3(0.18, -0.02, 0.02), "mag_at": Vector3.ZERO, "rack": Vector3.ZERO, "hold": 0.4, "len": 0.1}
	var mat := Kit.material(0.45, 0.4)
	var root := Node3D.new()
	root.add_child(Kit.mesh_node(body.build(), mat))
	o.root = root
	o.mag = null; o.pump = null
	if mag: o.mag = Kit.mesh_node(mag.build(), mat); root.add_child(o.mag)
	if pump: o.pump = Kit.mesh_node(pump.build(), mat); root.add_child(o.pump)
	return o

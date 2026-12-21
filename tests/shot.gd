extends Node
## Opens the test area, plays a few seconds (walk, shoot, a grenade), and saves screenshots to tests/shots/.
func _ready() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://tests/shots"))
	var w = load("res://scenes/main.tscn").instantiate(); add_child(w)
	var p: Player = w.player
	var zs := []
	for i in 4: zs.append(w.spawn_zombie("walker", Vector3(-3 + i * 2, 0, 3)))
	for z in zs: z.aware = true
	var n := [0]
	w.override = func(i: PlayerInput) -> void:
		n[0] += 1
		i.aim = zs[0].position + Vector3(0, 1.2, 0) if is_instance_valid(zs[0]) else p.position + Vector3(0, 1.3, -6)
		i.fire = n[0] > 60 and n[0] % 14 == 0 and n[0] < 200
		i.lean = 1.0 if n[0] > 220 else 0.0
	for k in 100: await get_tree().process_frame
	_save("1_start")
	for k in 140: await get_tree().process_frame
	_save("2_shooting")
	Game.ballistics.explode(Vector3(-5, 0.3, 1.5), 6.5, 300.0)
	for k in 8: await get_tree().process_frame
	_save("3_blast")
	for k in 120: await get_tree().process_frame
	_save("4_after")
	# by the second house, looking at its wall: inside should be dark except through windows and the door
	for z in Game.zombies.duplicate(): z.queue_free()
	Game.zombies.clear()
	p.position = Vector3(8.5, 0, -2.5); p.vel = Vector3.ZERO
	w.override = func(i: PlayerInput) -> void: i.aim = Vector3(8.5, 1.3, -9)
	for k in 90: await get_tree().process_frame
	_save("5_vision")
	w.override = func(i: PlayerInput) -> void: i.aim = Vector3(8.5, 1.3, -9); i.prone = true
	for k in 200: await get_tree().process_frame
	_save("6_prone")
	w.override = func(i: PlayerInput) -> void: i.aim = Vector3(4, 1.3, -9)
	w.lighting.hour = 6.8; w.lighting.apply()
	for k in 90: await get_tree().process_frame
	_save("7_dawn")
	w.lighting.day = 0.0; Game.light = 0.0; w.lighting.apply(); p.light = true
	for k in 240: await get_tree().process_frame
	_save("8_night")
	get_tree().quit()

func _save(name: String) -> void:
	get_viewport().get_texture().get_image().save_png("res://tests/shots/%s.png" % name)

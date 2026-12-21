extends Node
## Headless gameplay tests. Run: Godot --headless --path . res://tests/tests.tscn
## Each test loads the test area fresh, drives the player through World.override, and checks the result.

var world: Node3D
var passed := 0
var failed := 0
var drive: Callable = func(_i): pass

func _ready() -> void:
	await _run_all()
	print("\n%d passed, %d failed" % [passed, failed])
	get_tree().quit(1 if failed else 0)

func _fresh(zombies := 0) -> void:
	if world: world.queue_free(); await get_tree().process_frame
	Game.rng.seed = 1234 # same zombies every run, so results repeat
	world = load("res://scenes/main.tscn").instantiate()
	world.zombie_count = zombies; world.runners = 0; world.brutes = 0
	add_child(world)
	world.override = func(i: PlayerInput) -> void: drive.call(i)
	drive = func(_i): pass
	await ticks(2)

func ticks(n: int) -> void:
	for k in n: await get_tree().physics_frame

func check(name: String, ok: bool, info := "") -> void:
	if ok: passed += 1; print("  ok   ", name)
	else: failed += 1; print("  FAIL ", name, "  ", info)

func _run_all() -> void:
	print("Holdout tests")
	# --- movement
	await _fresh()
	var p: Player = world.player
	var start := p.position
	drive = func(i: PlayerInput) -> void: i.move = Vector2(1, 0); i.aim = p.position + Vector3(5, 1.3, 0)
	await ticks(60)
	var walked := p.position.x - start.x
	check("walks about 3 m/s", walked > 2.3 and walked < 3.3, "walked %.2f m in 1 s" % walked)
	drive = func(i: PlayerInput) -> void: i.move = Vector2(1, 0); i.sprint = true; i.aim = p.position + Vector3(5, 1.3, 0)
	start = p.position; await ticks(60)
	check("sprints faster", p.position.x - start.x > walked + 1.0, "%.2f m" % (p.position.x - start.x))
	drive = func(i: PlayerInput) -> void: i.aim = p.position + Vector3(5, 1.3, 0)
	await ticks(30)
	check("a sprint bleeds off and stops", p.speed < 0.05, "speed %.2f" % p.speed)
	# lean
	var eye := p.head()
	drive = func(i: PlayerInput) -> void: i.lean = 1.0; i.aim = p.position + Vector3(0, 1.3, -6)
	await ticks(50)
	var out := Vector2(p.head().x - p.position.x, p.head().z - p.position.z).length()
	check("leaning moves the head out ~0.4 m", out > 0.3 and out < 0.45, "%.2f" % out)
	drive = func(i: PlayerInput) -> void: i.prone = true; i.aim = p.position + Vector3(0, 0.3, -6)
	await ticks(110)
	check("prone lowers the eyes", p.head().y < 0.5, "eye %.2f" % p.head().y)
	drive = func(i: PlayerInput) -> void: i.prone = true; i.move = Vector2(0, -1); i.aim = p.position + Vector3(0, 0.3, -6)
	start = p.position; await ticks(60)
	check("prone crawls slowly", start.distance_to(p.position) < 0.8 and start.distance_to(p.position) > 0.2, "%.2f m" % start.distance_to(p.position))
	# walls block walking
	await _fresh()
	p = world.player
	p.position = Vector3(-6, 0, 1.2)
	drive = func(i: PlayerInput) -> void: i.move = Vector2(0, -1); i.aim = p.position + Vector3(0, 1.3, -5)
	await ticks(90)
	check("the brick wall stops you", p.position.z > 0.15, "z %.2f" % p.position.z)
	# --- guns
	await _fresh()
	p = world.player; p.position = Vector3(0, 0, 14); p.yaw = PI
	var g := p.gun()
	check("starts with a loaded pistol (15+1) and 8 spare mags", g.id == "pistol" and g.mag == 15 and g.chamber and p.spare() == 8, "%s %d %d" % [g.id, g.mag, p.spare()])
	var z: Zombie = world.spawn_zombie("walker", Vector3(0, 0, 9)); z.yaw = 0
	var hp0 := z.hp
	var aim_at := Vector3(0, 1.25, 9)
	var n := [0]
	drive = func(i: PlayerInput) -> void:
		i.aim = aim_at; n[0] += 1; i.fire = n[0] > 20 and n[0] % 12 == 0
	await ticks(30)
	check("a pistol shot hits the zombie", z.hp < hp0 or not z.alive, "hp %.0f" % z.hp)
	await ticks(150)
	check("enough shots kill it", not is_instance_valid(z) or not z.alive)
	check("its body falls as a ragdoll", Ragdoll.all.size() > 0)
	# reload
	drive = func(i: PlayerInput) -> void: i.aim = aim_at; i.reload = true
	await ticks(2)
	drive = func(i: PlayerInput) -> void: i.aim = aim_at
	await ticks(130)
	check("reload: fresh magazine in, old one kept", g.mag == 15 and p.spare() == 8 and p.reload == null, "mag %d spare %d" % [g.mag, p.spare()])
	# shooting through a wall
	await _fresh()
	p = world.player; p.guns[0] = Gun.make("rifle"); p.guns[0].mag = 4; p.cur = 0
	p.position = Vector3(-6, 0, 3)
	z = world.spawn_zombie("walker", Vector3(-6, 0, -2)); z.yaw = PI
	hp0 = z.hp; n[0] = 0
	drive = func(i: PlayerInput) -> void:
		i.aim = Vector3(-6, 1.25, -2); n[0] += 1; i.fire = n[0] == 40
	await ticks(60)
	check("a rifle round goes through a brick wall and hits", not is_instance_valid(z) or z.hp < hp0, "hp %.0f" % (z.hp if is_instance_valid(z) else -1.0))
	# breaking blocks
	var grid: Grid = Game.grid
	var alive_before := 0
	for c in grid.cells.values():
		for b in c: if b and b.alive: alive_before += 1
	Game.ballistics.explode(Vector3(-6, 0.3, 0.5), 6.5, 300.0)
	await ticks(5)
	var alive_after := 0
	for c in grid.cells.values():
		for b in c: if b and b.alive: alive_after += 1
	check("a grenade blast knocks a hole in the wall", alive_after < alive_before - 3, "%d -> %d blocks" % [alive_before, alive_after])
	# doors
	await _fresh()
	p = world.player
	var door: Door = null
	for d in Game.grid.doors.values(): if d.wall.name == "A_South": door = d
	var dc := door.centre()
	p.position = Vector3(dc.x, 0, dc.z + 1.1)
	drive = func(i: PlayerInput) -> void: i.aim = Vector3(dc.x, 1.3, dc.z - 3); i.use = true
	await ticks(2)
	drive = func(i: PlayerInput) -> void: i.aim = Vector3(dc.x, 1.3, dc.z - 3)
	await ticks(40)
	check("E opens the door", door.target != 0.0 and absf(door.open) > 1.0, "open %.2f" % door.open)
	drive = func(i: PlayerInput) -> void: i.move = Vector2(0, -1); i.aim = p.position + Vector3(0, 1.3, -5)
	await ticks(80)
	check("walk through the open door", p.position.z < dc.z - 0.4, "z %.2f door z %.2f" % [p.position.z, dc.z])
	# vault
	await _fresh()
	p = world.player; p.position = Vector3(-2, 0, 7.9)
	drive = func(i: PlayerInput) -> void: i.move = Vector2(0, -1); i.aim = p.position + Vector3(0, 1.3, -5); i.vault = Game.tick % 20 == 0
	await ticks(90)
	check("Space vaults the low wall", p.position.z < 6.4, "z %.2f" % p.position.z)
	# zombies chase
	await _fresh()
	p = world.player; p.position = Vector3(0, 0, 14)
	z = world.spawn_zombie("walker", Vector3(0, 0, 4)); z.yaw = 0; z.aware = true; z.top_speed = 1.5
	var d0 := z.position.distance_to(p.position)
	drive = func(i: PlayerInput) -> void: i.aim = p.position + Vector3(0, 1.3, 5)
	await ticks(180)
	check("a zombie closes in on you", z.position.distance_to(p.position) < d0 - 2.5, "%.1f -> %.1f" % [d0, z.position.distance_to(p.position)])
	await ticks(60 * 8)
	check("and hurts you when it reaches you", p.hp < 100, "hp %.0f" % p.hp)
	# paths round walls
	await _fresh()
	p = world.player; p.position = Vector3(-6, 0, -6) # inside house A, back room
	z = world.spawn_zombie("walker", Vector3(-6, 0, 4)); z.aware = true; z.top_speed = 1.6
	await ticks(60 * 14)
	check("a zombie climbs in through a window", z.position.z < -0.5, "zombie at %s" % z.position)
	await ticks(60 * 25)
	check("then breaks through the inner door to reach you", p.hp < 100 or z.position.z < -4.5, "zombie at %s, door hp %s" % [z.position, Game.grid.doors.values().map(func(d): return d.hp)])

extends Node3D
## The test area: runs the match each physics tick in a fixed order, reads your controls, and moves the camera.

## Half the size of the playable square, metres.
@export var area := 40.0
## Zombies placed at the start, at the ZombieSpawns markers (cycled) or around the edge.
@export var zombie_count := 14
@export var runners := 2
@export var brutes := 1
@export_range(0.0, 1.0) var daylight := 1.0
## Time of day for the light: 6 is dawn, 13 midday, 19.5 dusk.
@export_range(0.0, 24.0, 0.25) var hour := 10.0

var player: Player
var view: PlayerView
var fx: Fx
var sfx: Sfx
var hud: Hud
var vision: Vision
var lighting: Lighting
var post: ColorRect
var walls: Array = []
@onready var cam: Camera3D = $Camera3D

var zoom := 22.0
var crouch := false
var prone := false
var walk := false
var slot := -1
var aim := Vector3(0, 1.3, 5)
var focus := Vector3.ZERO
var punch := {"x": 0.0, "z": 0.0, "jitter": 0.0, "t": 0.0}
var _ray_o := Vector3.ZERO
var _ray_d := Vector3.FORWARD
var next_id := 1

func _ready() -> void:
	Game.world = self
	Game.zombies.clear(); Game.players.clear(); Game.kills = 0; Game.tick = 0; Game.time = 0.0
	Game.light = daylight; Game.night = daylight < 0.3
	Game.grid = Grid.new(-area, -area, area, area)
	for w in get_tree().get_nodes_in_group("walls"): w.build(Game.grid); walls.append(w)
	Game.ballistics = Ballistics.new(); add_child(Game.ballistics)
	player = Player.new(); player.name = "Player"
	add_child(player)
	player.position = $PlayerSpawn.position if has_node("PlayerSpawn") else Vector3.ZERO
	player.yaw = PI
	Game.players.append(player)
	view = PlayerView.new(player); add_child(view)
	fx = Fx.new(); add_child(fx)
	sfx = Sfx.new(); add_child(sfx)
	hud = Hud.new(); add_child(hud)
	lighting = Lighting.new(); add_child(lighting)
	lighting.hour = hour; lighting.day = daylight
	lighting.setup($Environment, $Sun)
	var grass := GroundCover.new(); add_child(grass); grass.build(Game.grid, area)
	var post_layer := CanvasLayer.new(); post_layer.layer = 0; add_child(post_layer)
	post = ColorRect.new(); post.set_anchors_preset(Control.PRESET_FULL_RECT); post.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pm := ShaderMaterial.new(); pm.shader = preload("res://shaders/post.gdshader"); post.material = pm
	post_layer.add_child(post)
	vision = Vision.new(); add_child(vision)
	vision.attach(cam)
	Game.event.connect(_on_event)
	cam.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF # moved by hand every frame
	focus = player.position
	var spots: Array = get_node("ZombieSpawns").get_children() if has_node("ZombieSpawns") else []
	for i in zombie_count + runners + brutes:
		var kind := "brute" if i < brutes else "runner" if i < brutes + runners else "walker"
		var at: Vector3
		if spots.size(): at = (spots[i % spots.size()] as Node3D).global_position + Vector3(Game.rng.randf_range(-1.5, 1.5), 0, Game.rng.randf_range(-1.5, 1.5))
		else: at = _edge_spot()
		spawn_zombie(kind, at)
	Input.mouse_mode = Input.MOUSE_MODE_HIDDEN

func spawn_zombie(kind: String, at: Vector3) -> Zombie:
	var z := Zombie.new(); z.setup(kind, at, next_id); next_id += 1
	add_child(z); Game.zombies.append(z)
	return z

func _edge_spot() -> Vector3:
	for i in 40:
		var a := Game.rng.randf() * TAU; var r := Game.rng.randf_range(area * 0.55, area * 0.9)
		var at := Vector3(sin(a) * r, 0, cos(a) * r)
		if Game.grid.is_open(at.x, at.z) and at.distance_to(player.position) > 14: return at
	return Vector3(area * 0.8, 0, 0)

# --- controls ------------------------------------------------------------------------------------------------

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.pressed:
		if e.button_index == MOUSE_BUTTON_WHEEL_UP: zoom = clampf(zoom - 1.4, 12, 29)
		if e.button_index == MOUSE_BUTTON_WHEEL_DOWN: zoom = clampf(zoom + 1.4, 12, 29)
	if e.is_action_pressed("crouch"): crouch = not crouch; prone = false
	if e.is_action_pressed("prone"):
		prone = not prone
		if prone: crouch = false
	if e.is_action_pressed("slow_walk"): walk = not walk
	for i in 3:
		if e.is_action_pressed("slot_%d" % (i + 1)): slot = i
	if e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_F1: hud.toggle_help()
			KEY_F2:
				for i in 6: spawn_zombie("walker", _edge_spot())
			KEY_F3: Game.god = not Game.god; hud.message("God mode " + ("on" if Game.god else "off"))
			KEY_F4: Game.infinite_ammo = not Game.infinite_ammo; hud.message("Infinite ammo " + ("on" if Game.infinite_ammo else "off"))
			KEY_ENTER:
				if not player.alive: get_tree().reload_current_scene()
	if e.is_action_pressed("pause"): get_tree().paused = not get_tree().paused; hud.set_paused(get_tree().paused)

func read_input() -> PlayerInput:
	var i := PlayerInput.new()
	# Holding Alt, A and D lean instead of stepping sideways.
	var alt := Input.is_action_pressed("lean_mod")
	var side := Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
	var mv := Vector2(0.0 if alt else side, Input.get_action_strength("move_down") - Input.get_action_strength("move_up"))
	i.move = mv.normalized() if mv.length() > 0 else Vector2.ZERO
	i.lean = side if alt else 0.0
	i.crouch = crouch; i.prone = prone; i.slow = walk; i.slot = slot; slot = -1
	i.fire = Input.is_action_pressed("fire"); i.ads = Input.is_action_pressed("aim"); i.sprint = Input.is_action_pressed("sprint")
	i.reload = Input.is_action_pressed("reload"); i.check = Input.is_action_pressed("check_mag"); i.mode = Input.is_action_pressed("fire_mode")
	i.shove = Input.is_action_pressed("shove"); i.nade = Input.is_action_pressed("grenade"); i.light = Input.is_action_pressed("flashlight")
	i.use = Input.is_action_pressed("use"); i.bandage = Input.is_action_pressed("bandage"); i.vault = Input.is_action_pressed("vault")
	# Aim at whatever the cursor covers: a limb if it's on a zombie you can see, else level with the gun.
	var skip := []
	for z in Game.zombies:
		if z.fade < 0.4: skip.append(z)
	var hit := Ballistics.pick_zombie(_ray_o, _ray_d, 60, skip)
	var gy := player.gun_y()
	if hit: aim = _ray_o + _ray_d * (hit.t + 0.05)
	elif absf(_ray_d.y) > 1e-4: aim = _ray_o + _ray_d * ((gy - _ray_o.y) / _ray_d.y)
	i.aim = aim
	return i

## Set by tests and tools to drive the player instead of the keyboard.
var override: Callable

# --- the tick -----------------------------------------------------------------------------------------------

func _physics_process(dt: float) -> void:
	var inp := read_input()
	if override.is_valid(): override.call(inp)
	player.step(inp, dt)
	for z in Game.zombies.duplicate():
		if is_instance_valid(z) and z.alive: z.step(dt)
	Game.ballistics.step(dt)
	for w in walls: w.update(dt)
	Game.step_world(dt)
	view.update(dt, Game.time)
	var h := player.head()
	for z in Game.zombies:
		var seen := not player.alive or vision.can_see_point(h, player.yaw, z.position)
		z.fade = clampf(z.fade + (dt * 9 if seen else -dt * 4), 0, 1)
		z.draw_pose(z.pose)

func _on_event(e: Dictionary) -> void:
	if e.t == "shot" and e.p == player:
		view.fire(e.weapon == "shotgun" or e.weapon == "rifle")
		var k: float = Config.WEAPONS[e.weapon].shake
		punch.x -= e.dir.x * k; punch.z -= e.dir.z * k; punch.jitter += k * 0.5
	if e.t == "dead" and e.p == player: hud.dead(Game.kills, Game.time)

# --- camera ---------------------------------------------------------------------------------------------------

func _process(dt: float) -> void:
	var p := player
	var at := p.get_global_transform_interpolated().origin if p.is_inside_tree() else p.position
	# Camera leads towards the cursor; shouldering the weapon lets you look further out.
	var lead := 0.16 + p.ads * 0.2 if p.alive else 0.0
	var k := 1 - exp(-dt * 7)
	var lx := clampf((aim.x - at.x) * lead, -6, 6); var lz := clampf((aim.z - at.z) * lead, -5, 5)
	focus.x += (at.x + lx - focus.x) * k; focus.z += (at.z + lz - focus.z) * k
	var el := 1.07; var dist := zoom; var zs := dist / 22.0
	var steady := Transform3D(Basis.from_euler(Vector3(-el + 0.02, 0, 0)), Vector3(focus.x, sin(el) * dist + 0.8, focus.z + cos(el) * dist))
	cam.global_transform = steady
	var mp := get_viewport().get_mouse_position()
	_ray_o = cam.project_ray_origin(mp); _ray_d = cam.project_ray_normal(mp)
	# Gunshot punch: the camera jumps back along the shot and settles. Aim uses the steady camera above.
	punch.t += dt
	var jx: float = (punch.x + sin(punch.t * 97) * punch.jitter) * zs; var jz: float = (punch.z + cos(punch.t * 83) * punch.jitter) * zs
	var roll: float = sin(punch.t * 71) * punch.jitter * 0.045
	var settle := exp(-dt * 11); punch.x *= settle; punch.z *= settle; punch.jitter *= exp(-dt * 9)
	var s: float = fx.shake * fx.shake * 0.42
	var sh := func() -> float: return (randf() - 0.5) * 2 * s
	# Body sway: the camera rides a little on your weight shift, your footfalls and your lean.
	var body := p.alive; var lean := p.lean if body else 0.0
	var bx: float = (view.shift.x * 0.5 - cos(p.yaw) * lean * 0.45) * zs if body else 0.0
	var bz: float = (view.shift.z * 0.5 + sin(p.yaw) * lean * 0.45) * zs if body else 0.0
	cam.global_transform = Transform3D(Basis.from_euler(Vector3(-el + 0.02, 0, sh.call() * 0.015 + roll + lean * 0.02)),
		steady.origin + Vector3(jx + bx + sh.call(), sh.call() * 0.5 - (view.bob * 0.6 * zs if body else 0.0), jz + bz + sh.call()))
	vision.update_view(p.head(), p.yaw, p.alive)
	hud.update_hud(p, mp, cam, dt)
	var pm: ShaderMaterial = post.material
	pm.set_shader_parameter("pain", clampf(p.pain + hud.hurt, 0, 1) if p.alive else 0.0)
	pm.set_shader_parameter("low", clampf((35.0 - p.hp) / 35.0, 0, 1) if p.alive else 1.0)

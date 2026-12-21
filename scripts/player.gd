class_name Player
extends CharacterBody3D
## A survivor. step() runs one tick of rules from a PlayerInput; PlayerView draws the result.
## Ported from the web version's player.ts, so the numbers and feel match.

const P := Config.PLAYER

var id := 1
var alive := true
var vel := Vector3.ZERO       # intended velocity, x and z
var yaw := 0.0
var aim_yaw := 0.0
var aim_dist := 5.0
var yaw_vel := 0.0            # turning speed: turns build up and settle
var gun_yaw := 0.0            # where the barrel really points, after lag, sway and recoil
var gun_pitch := 0.0
var hp := 100.0
var stamina := 100.0
var winded := false
var bleed := 0
var pain := 0.0
var crouch := 0.0             # 0 standing .. 1 crouched
var prone := 0.0              # 0 standing .. 1 lying flat
var lean := 0.0               # metres the head is out to the side, + to the right
var ads := 0.0                # shouldering the gun
var gun_ready := 1.0          # gun up and ready to fire
var blocked := 0.0            # muzzle pushed up against a wall
var steady := 0.0             # grows while you hold still
var phase := 0.0
var speed := 0.0
var light := false
var kg := 0.0                 # everything carried
var muzzle := Vector3.ZERO

var inv: Array = []           # items: {id, n, rounds?}
var pack = null               # worn backpack item, or null
var vest = null               # worn vest item, or null
var guns: Array = [null, null, null] # two long guns, then a sidearm
var cur := 2
var next_gun := -1
var cool := 0.0
var pump := 0.0
var swap := 0.0
var reload = null             # {steps: [{name, dur}], i, t} or null
var recoil_yaw := 0.0
var recoil_pitch := 0.0
var bloom := 0.0
var spread := 0.0
var kick := 0.0
var check_t := 0.0
var known := 3.0              # seconds left knowing how full the magazine is
var shove_t := 0.0
var throw_t := 0.0
var grabbed := 0.0
var action = null             # {kind, t, dur}
var climb = null              # {t, dur, from, to}
var interact = null           # the door you'd open with E
var use_t := 0.0
var step_dist := 0.0
var n := 0                    # ticks run
var last := PlayerInput.new()
var kills := 0

static var NONE := Gun.make("hands")

func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	collision_layer = Config.L_PLAYER
	collision_mask = Config.L_SOLID | Config.L_ZOMBIE
	if get_child_count() == 0:
		var cs := CollisionShape3D.new(); var cap := CapsuleShape3D.new()
		cap.radius = P.radius; cap.height = 1.64; cs.shape = cap; cs.position.y = 0.9
		add_child(cs)
	if inv.is_empty():
		for i in 8: inv.append({"id": "pistolMag", "n": 1, "rounds": 15})
		inv.append({"id": "bandage", "n": 2}); inv.append({"id": "frag", "n": 2})
	if guns[2] == null: guns[2] = Gun.make("pistol")

func gun() -> Gun: return guns[cur] if guns[cur] else NONE

func count(item_id: String) -> int:
	var c := 0
	for it in inv:
		if it.id == item_id: c += it.n
	return c

func consume(item_id: String) -> bool:
	for it in inv:
		if it.id == item_id:
			it.n -= 1
			if it.n <= 0: inv.erase(it)
			return true
	return false

func spare() -> int: return count(gun().def.ammo)

func carried() -> float:
	var s := 0.0
	for it in inv: s += Config.ITEMS[it.id].kg * it.n
	for g in guns:
		if g: s += g.def.kg
	if pack: s += Config.ITEMS[pack.id].kg
	if vest: s += Config.ITEMS[vest.id].kg
	return s

func _stance(up: float, crouched: float, flat: float) -> float:
	var s := up + (crouched - up) * crouch
	return s + (flat - s) * prone
func eye_y() -> float: return _stance(P.eye, P.eye_crouch, P.eye_prone)
func gun_y() -> float: return _stance(P.gun_y, P.gun_y_crouch, P.gun_y_prone)
## Where your eyes are: leaning moves them out to the side while your feet stay put.
func head() -> Vector3: return position + U.right(yaw) * lean + Vector3(0, eye_y(), 0)

func _say(text: String) -> void: Game.say(self, text)
func _snd(sound_id: String) -> void: Game.sound(sound_id, position, self)

# --- reloading -------------------------------------------------------------------------------------

func _mag_steps(fast: bool) -> Array:
	var g := gun(); var t: Dictionary = g.def.t; var s := []
	if g.has_mag():
		if fast: s.append({"name": "drop", "dur": t.out * 0.6})
		else: s.append({"name": "out", "dur": t.out}); s.append({"name": "stow", "dur": t.stow})
	s.append({"name": "in", "dur": t["in"]})
	if not g.chamber: s.append({"name": "rack", "dur": t.rack})
	return s

func _press_reload() -> void:
	var g := gun()
	if swap > 0 or climb or g.id == "hands": return
	var ammo := spare(); var nm: String = Config.ITEMS[g.def.ammo].name.to_lower()
	if reload: # second tap: dump the magazine instead of saving it
		if g.def.feed == "mag" and reload.i == 0 and reload.steps[0].name == "out":
			reload.steps = _mag_steps(true); reload.t = minf(reload.t, reload.steps[0].dur * 0.9); _say("Speed reload")
		return
	action = null
	if g.def.feed == "tube":
		if g.mag >= g.def.capacity and g.chamber: _say("Fully loaded"); return
		if not ammo and not (g.mag > 0 and not g.chamber): _say("No %s left" % nm); return
		reload = {"steps": [{"name": "open", "dur": g.def.t.out}], "i": 0, "t": 0.0}
		return
	if not g.chamber and g.mag > 0 and pump <= 0: reload = {"steps": [{"name": "rack", "dur": g.def.t.rack}], "i": 0, "t": 0.0}; return
	if not ammo: _say("No spare %ss" % nm); return
	if g.mag == g.def.capacity and g.chamber: _say("Magazine is full"); return
	reload = {"steps": _mag_steps(false), "i": 0, "t": 0.0}

func _finish_step(step: Dictionary) -> void:
	var g := gun()
	match step.name:
		"out": _snd("magout")
		"stow":
			if g.mag >= 0: inv.append({"id": g.def.ammo, "n": 1, "rounds": g.mag})
			g.mag = -1
		"drop":
			_snd("magout")
			if g.mag > 0: Game.emit({"t": "mag_drop", "pos": position + U.fwd(yaw) * 0.3, "rounds": g.mag, "ammo": g.def.ammo})
			g.mag = -1
		"in":
			var best = null # the fullest magazine goes in first
			for it in inv:
				if it.id == g.def.ammo and (best == null or it.rounds > best.rounds): best = it
			if best:
				g.mag = best.rounds
				if Game.infinite_ammo: best.rounds = g.def.capacity
				else: inv.erase(best)
			known = 2.5; _snd("magin")
		"rack":
			if not g.chamber and g.mag > 0: g.mag -= 1; g.chamber = true
			_snd("rack")
		"open", "shell":
			if step.name == "shell":
				g.mag += 1; _snd("shell"); known = 2.5
				if not Game.infinite_ammo: consume(g.def.ammo)
			if g.mag < g.def.capacity and spare() > 0: reload.steps.append({"name": "shell", "dur": g.def.t.shell})
			elif not g.chamber: reload.steps.append({"name": "rack", "dur": g.def.t.rack})

func _shoot() -> void:
	var g := gun(); var d := g.def; var r := RandomNumberGenerator.new(); r.seed = hash([id, n])
	# Start the trace at the shoulder, not the muzzle, or a zombie pressed against you could not be hit.
	var from: Vector3 = muzzle - U.fwd(yaw) * (d.barrel - 0.15)
	Game.ballistics.launch(self, g.id, from, gun_yaw, gun_pitch, d.spread + spread * 0.4 if d.pellets > 1 else spread, r.randi())
	Game.emit({"t": "shot", "p": self, "weapon": g.id, "pos": muzzle, "dir": Vector3(sin(gun_yaw), sin(gun_pitch), cos(gun_yaw))})
	var brace := (1 - 0.3 * crouch) * (1 - 0.25 * ads) * (1 - 0.4 * prone)
	recoil_pitch += d.recoil_pitch * brace * r.randf_range(0.8, 1.2)
	recoil_yaw += d.recoil_yaw * brace * r.randf_range(-1, 1)
	bloom = minf(0.09, bloom + d.recoil_pitch * 0.55 * brace)
	kick = 1.0; known = 0.0
	cool = 60.0 / d.rpm
	g.chamber = false
	if Game.infinite_ammo and g.mag >= 0 and g.mag < 2: g.mag = d.capacity
	if d.t.pump > 0: pump = d.t.pump
	else:
		if g.mag > 0: g.mag -= 1; g.chamber = true
		Game.emit({"t": "casing", "pos": position + U.fwd(yaw) * 0.45 + Vector3(0, muzzle.y, 0), "yaw": yaw, "shell": false})
	Game.noise(position.x, position.z, d.noise)

# --- the world around you -----------------------------------------------------------------------------

func find_interact():
	var f := U.fwd(yaw); var best = null; var bs := 1.75
	for d in Game.grid.doors.values():
		if not d.alive: continue
		var c: Vector3 = d.centre(); var dx := c.x - position.x; var dz := c.z - position.z
		if absf(dx) > 2 or absf(dz) > 2: continue
		var dist := Vector2(dx, dz).length(); var s := dist - (dx * f.x + dz * f.z) / (dist + 0.01) * 0.45
		if dist < 1.9 and s < bs: bs = s; best = d
	return best

func _try_vault(dir: Vector2) -> void:
	dir = dir.normalized()
	var grid := Game.grid
	var dd := 0.35
	while dd < 1.0:
		var c := grid.cell_at(position.x + dir.x * dd, position.z + dir.y * dd); dd += 0.15
		if c < 0 or grid.obstacle(c) != "vault": continue
		var col: Array = grid.cells[c]; var b: Grid.Block = col[0] if col[0] else col[1]
		var sx := signf(grid.cell_x(c) - position.x) if b.axis == "z" else 0.0
		var sz := signf(grid.cell_z(c) - position.z) if b.axis == "x" else 0.0
		var to := Vector3(grid.cell_x(c) + sx * 0.6 if sx else position.x, 0, grid.cell_z(c) + sz * 0.6 if sz else position.z)
		if not grid.is_open(to.x, to.z): continue
		var w = grid.windows.get(c)
		if w and w.glass: w.break_glass(Vector3(dir.x, 0, dir.y)); Game.hurt_player(self, 6, 0.35, 0, 0)
		if not alive: return
		climb = {"t": 0.0, "dur": 0.62 + (0.35 if winded else 0.0), "from": position, "to": to}
		reload = null; action = null; stamina -= 9
		_snd("vault"); Game.noise(position.x, position.z, 5)
		return

func _shove() -> void:
	shove_t = 0.65; stamina -= 13; reload = null; action = null; grabbed = 0
	_snd("shove")
	var k := 0
	for z in Game.zombies:
		var d := Vector2(z.position.x - position.x, z.position.z - position.z); var l := d.length() + 0.01
		if l > 1.65 or absf(U.wrap(atan2(d.x, d.y) - yaw)) > 1.1: continue
		z.stagger_hit(0.2 if z.type == "brute" else 1.1, d.x / l * 360, d.y / l * 360)
		k += 1
		if k >= 5: break

func _throw_nade() -> void:
	if not count("frag"): _say("No grenades left"); return
	if throw_t > 0: return
	consume("frag"); throw_t = 0.7; reload = null; action = null
	var dist := clampf(aim_dist, 2, 17); var vy := 4.2; var air := (vy + sqrt(vy * vy + 2 * 9.81 * 1.5)) / 9.81; var v := dist * 0.86 / air
	var at := position + U.fwd(yaw) * 0.35 + Vector3(0, 1.5, 0)
	Game.ballistics.throw_grenade(self, at, Vector3(sin(aim_yaw) * v + vel.x * 0.3, vy, cos(aim_yaw) * v + vel.z * 0.3))
	_snd("pin")

func _heal() -> void:
	if action or climb: return
	if not count("bandage"): _say("No bandages left"); return
	if not bleed and hp > 92: _say("Not hurt"); return
	action = {"kind": "bandage", "t": 0.0, "dur": 2.4}; reload = null; _snd("bandage")

## Walk the body along its velocity, sliding along whatever is in the way.
func _travel(dt: float) -> void:
	var before := position
	velocity = Vector3(vel.x, 0, vel.z)
	move_and_slide()
	position.y = 0
	speed = Vector2(position.x - before.x, position.z - before.z).length() / dt

# --- one tick -------------------------------------------------------------------------------------------

func step(inp: PlayerInput, dt: float) -> void:
	n += 1
	if not alive: return
	var L := last; var g := gun(); var time := n * dt
	var hit := func(k: String) -> bool: return bool(inp.get(k)) and not bool(L.get(k))

	# Condition
	if bleed > 0:
		hp -= bleed * 0.75 * dt
		if n % 50 == 0: Game.emit({"t": "blood", "pos": position + Vector3(0, 0.5, 0), "dir": Vector3.DOWN, "amount": 0.15})
		if hp <= 0: Game.kill_player(self); return
	pain = maxf(0.0, pain - dt * 0.8)
	grabbed = maxf(0.0, grabbed - dt)
	cool -= dt; shove_t -= dt; throw_t -= dt; known -= dt
	kick = maxf(0.0, kick - dt * 9)

	# Weight: everything you carry, guns and armour included.
	kg = carried()
	var heavy := clampf((kg - 6) / 34, 0, 1)

	# Aim: the body turns towards the cursor with inertia. It speeds up into a turn and slows out of it,
	# at a rate set by the gun, your load and your stance.
	var to_aim := Vector2(inp.aim.x - position.x, inp.aim.z - position.z)
	aim_dist = to_aim.length()
	aim_yaw = atan2(to_aim.x, to_aim.y) if aim_dist > 0.15 else yaw
	var rate: float = g.def.turn_rate * (1 - 0.3 * ads) * (1 - 0.35 * pain) * (1 - 0.3 * heavy)
	if prone > 0.3: rate = minf(rate, 1.8)
	var spin := rate * 6.5 * (1 - 0.3 * heavy)
	var err := U.wrap(aim_yaw - yaw); var ae := absf(err)
	yaw_vel = U.approach(yaw_vel, signf(err) * minf(rate, minf(ae * 11, sqrt(2 * spin * ae) * 0.9)), spin * dt)
	yaw = U.wrap(yaw + yaw_vel * dt)

	# Stance
	var moving := inp.move.length() > 0.1
	var fwd := (inp.move.x * sin(yaw) + inp.move.y * cos(yaw)) / inp.move.length() if moving else 0.0
	if stamina <= 0: winded = true
	if stamina > 30: winded = false
	var want_prone: bool = inp.prone and not climb
	prone = U.approach(prone, 1.0 if want_prone else 0.0, dt * (1.15 if want_prone else 0.95))
	var shifting := prone > 0.02 and prone < 0.98; var upright := prone < 0.02; var busy := shifting
	var sprinting: bool = inp.sprint and moving and upright and not inp.slow and not winded and fwd > 0.25 and not inp.ads and not action and grabbed <= 0 and not climb
	crouch = U.approach(crouch, 1.0 if inp.crouch and not sprinting and not want_prone else 0.0, dt * 5)
	ads = U.approach(ads, 1.0 if inp.ads and not reload and swap <= 0 and not action and not busy else 0.0, dt * 5.5)
	gun_ready = U.approach(gun_ready, 0.0 if sprinting or climb or busy else 1.0, dt * (8.0 if sprinting or busy else 4.0))
	stamina = clampf(stamina + dt * (-11 * (1 + heavy * 0.8) if sprinting else (7.0 if moving else 13.0) * (1 - 0.35 * heavy)), 0, P.stamina)

	# Leaning: head and gun move out to the side while the feet stay behind cover. Never through a wall.
	var reach_out: float = (P.lean + (P.lean_crouch - P.lean) * crouch) * (1 - 0.75 * prone)
	var lt := 0.0 if sprinting or climb or busy else clampf(inp.lean, -1, 1) * reach_out
	if lt != 0.0:
		var sd := signf(lt)
		var h := Game.cast_ray(position + Vector3(0, eye_y() - 0.2, 0), U.right(yaw) * sd, absf(lt) + 0.17, Config.MASK_BULLET)
		if h: lt = sd * maxf(0.0, (h.position - position).length() - 0.17)
	lean = U.approach(lean, lt, dt * 2.4)

	if climb:
		climb.t += dt
		var k := minf(1.0, climb.t / climb.dur); var s := U.ease(k)
		position = climb.from.lerp(climb.to, s)
		vel = Vector3.ZERO; speed = 0
		if k >= 1: climb = null
	else:
		var top: float = P.sprint
		if not sprinting:
			top = P.walk + (P.ads - P.walk) * ads
			top = minf(top, P.walk + (P.crouch - P.walk) * crouch)
			if inp.slow: top = minf(top, P.slow * (1 - 0.3 * crouch))
			top += (P.prone - top) * prone
			if shifting: top *= 0.3
		top *= (1 - 0.12 * heavy) * g.def.weight * (0.72 + 0.28 * clampf(hp / 60, 0, 1)) * (0.75 if fwd < -0.2 else 1.0)
		if absf(lean) > 0.05: top *= 0.75
		if grabbed > 0: top *= 0.45
		if action: top *= 0.4
		if reload: top *= 0.82
		var want := Vector3(inp.move.x, 0, inp.move.y) * top
		# Momentum: quick to start and stop walking; a sprint builds and bleeds off more slowly.
		var sp := Vector2(vel.x, vel.z).length(); var fast: bool = sp > P.walk + 0.2
		var gain := moving and want.length() > sp - 0.05 and want.dot(vel) >= -0.01
		var a: float = (P.sprint_accel if fast else P.accel) if gain else (P.sprint_decel if fast else P.decel)
		vel = vel.move_toward(want, a * (1 - 0.15 * heavy) * dt)
		_travel(dt)
		phase += speed * dt * 2.5 * (-1.0 if fwd < -0.2 else 1.0)
		step_dist += speed * dt
		if step_dist > (1.5 if sprinting else 0.7 if prone > 0.5 else 0.95):
			step_dist = 0
			var loud := (11.0 if sprinting else 0.6 if prone > 0.5 else 0.9 if inp.slow else 1.2 if crouch > 0.5 else 2.5 if speed < 2 else 6.0) * (1 + heavy * 0.4)
			Game.noise(position.x, position.z, loud)
			Game.emit({"t": "step", "pos": position, "loud": loud, "p": self})
	if hit.call("vault") and not climb and upright and not busy:
		_try_vault(inp.move if moving else Vector2(sin(yaw), cos(yaw)))

	# Gun geometry: where the barrel really points, including lag, sway and recoil.
	var gy := gun_y()
	var f := U.fwd(yaw)
	var o := position + U.right(yaw) * (0.1 + lean) # the gun rides on the right side, and leans out with you
	muzzle = Vector3(o.x + f.x * g.def.barrel, gy, o.z + f.z * g.def.barrel)
	var md := Vector2(inp.aim.x - muzzle.x, inp.aim.z - muzzle.z)
	var far: bool = aim_dist > g.def.barrel + 0.5
	# Wait for the body to come round before converging on the cursor.
	var converge := clampf(U.wrap(atan2(md.x, md.y) - aim_yaw), -0.2, 0.2) if far and absf(err) < 0.5 else 0.0
	# Sway: hands are never quite still. Tiredness, pain, load and movement make it worse; holding still lets it settle.
	var calm := speed < 0.3 and absf(yaw_vel) < 0.4 and not busy
	steady = U.approach(steady, 1.0 if calm else 0.0, dt * (0.9 if calm else 3.0))
	var tired: float = 1 - stamina / P.stamina
	var sway := (1 - 0.6 * ads) * (1 - 0.4 * crouch) * (1 - 0.65 * prone) * (1 - 0.5 * steady) * 0.0065 \
		* (1 + pain * 3 + (2.0 if winded else 0.0) + tired * 1.2 + speed * 0.3 + heavy * 0.6 + absf(lean) * 0.8)
	var sw_x := sin(time * 1.3) * 0.6 + sin(time * 2.9 + 1.7) * 0.3 + sin(time * 0.53 + 4) * 0.4
	var sw_y := sin(time * 1.9 + 0.6) * 0.5 + sin(time * 3.7 + 2.2) * 0.25 + (sin(time * 4.2) * 0.7 if winded else 0.0)
	# Inertia: the gun trails behind a fast turn, a heavy one more.
	var drag: float = yaw_vel * (0.012 + (1.06 - g.def.weight) * 0.12) * (1 + heavy * 0.5)
	recoil_pitch *= exp(-7 * dt); recoil_yaw *= exp(-8 * dt); bloom *= exp(-4.5 * dt)
	gun_yaw = yaw - drag + converge + recoil_yaw + sw_x * sway
	gun_pitch = (clampf(atan2(inp.aim.y - gy, md.length()), -0.9, 0.5) if far else 0.0) + recoil_pitch + sw_y * sway * 0.6 - absf(drag) * 0.15
	spread = g.def.spread * (2.6 - 1.6 * ads) * (1 - 0.25 * crouch) * (1 - 0.35 * prone) + speed * 0.011 * (1 - 0.4 * ads) + bloom + pain * 0.03 + (1 - steady) * 0.003
	# A long barrel needs room: up against a wall the muzzle is forced up.
	var wall := Game.cast_ray(Vector3(o.x, gy, o.z), f, g.def.barrel, Config.MASK_BULLET & ~Config.L_GROUND)
	blocked = U.approach(blocked, 1.0 if wall else 0.0, dt * 7)

	# Switching
	if inp.slot >= 0 and inp.slot != L.slot and inp.slot < 3 and inp.slot != cur and not climb:
		if not guns[inp.slot]: _say("Nothing in that slot")
		else: next_gun = inp.slot; swap = guns[inp.slot].def.t.swap; reload = null; action = null; check_t = 0; _snd("swap")
	if swap > 0:
		var nxt: Gun = guns[next_gun if next_gun >= 0 else cur] if guns[next_gun if next_gun >= 0 else cur] else NONE
		var half: float = nxt.def.t.swap / 2
		swap -= dt
		if next_gun >= 0 and swap < half: cur = next_gun; next_gun = -1; pump = 0; known = 2
	g = gun()
	var mode := g.fire_mode()

	# Reload state machine: interrupt it halfway and the gun stays in that state.
	if hit.call("reload"): _press_reload()
	if reload and sprinting: reload = null
	if reload:
		if g.def.feed == "tube" and hit.call("fire") and g.chamber: reload = null
		else:
			reload.t += dt
			if reload.t >= reload.steps[reload.i].dur:
				_finish_step(reload.steps[reload.i]); reload.t = 0.0; reload.i += 1
				if reload.i >= reload.steps.size(): reload = null
	if pump > 0:
		var was := pump; pump -= dt
		if was > 0.34 and pump <= 0.34:
			_snd("pump"); Game.emit({"t": "casing", "pos": position + f * 0.4 + Vector3(0, gy, 0), "yaw": yaw, "shell": g.id == "shotgun"})
		if pump <= 0 and g.mag > 0 and not g.chamber: g.mag -= 1; g.chamber = true

	# Fire
	var can_fire: bool = swap <= 0 and not reload and not action and not climb and gun_ready > 0.85 and blocked < 0.5 and shove_t <= 0.2 and throw_t <= 0 and check_t <= 0 and not busy
	if g == NONE:
		if hit.call("fire"): inp.shove = true
	elif inp.fire and can_fire and cool <= 0 and pump <= 0 and (mode == "AUTO" or not L.fire):
		if g.chamber: _shoot()
		else:
			cool = 0.25
			if not L.fire: _snd("dry"); _say("Chamber empty: press R" if g.mag > 0 else "Empty: press R")
	if hit.call("mode") and g.def.modes.size() > 1: g.mode = (g.mode + 1) % g.def.modes.size(); _snd("click")
	if hit.call("check") and not reload and swap <= 0 and check_t <= 0: check_t = 0.9; _snd("click")
	if check_t > 0:
		check_t -= dt
		if check_t <= 0: known = 5
	if hit.call("light"): light = not light; _snd("click")

	if hit.call("shove") and shove_t <= 0 and not climb and stamina > 8 and upright and not busy: _shove()
	if hit.call("nade") and not climb: _throw_nade()
	if hit.call("bandage"): _heal()

	# Doors: E opens and closes the one in front of you.
	interact = null if climb else find_interact()
	if interact and hit.call("use") and not action: interact.toggle(position)
	if action:
		var mv: bool = moving and action.kind != "bandage"
		action.t += dt
		if mv: action = null
		elif action.t >= action.dur:
			if action.kind == "bandage" and consume("bandage"): bleed = 0; hp = minf(P.hp, hp + 25)
			action = null
	last = inp.duplicate_input()

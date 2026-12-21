class_name Hud
extends CanvasLayer
## On-screen info: health, stamina, the gun and how full it feels, messages, the cursor, help and death screens.

var root: Control
var info: Label
var gun_l: Label
var msg_l: Label
var hint_l: Label
var help: Label
var big: Label
var cursor: Control
var msgs: Array = []    # {text, t}
var cur_pos := Vector2.ZERO
var cur_size := 10.0
var hurt := 0.0
var shade: ColorRect

func _ready() -> void:
	root = Control.new(); root.set_anchors_preset(Control.PRESET_FULL_RECT); root.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(root)
	shade = ColorRect.new(); shade.set_anchors_preset(Control.PRESET_FULL_RECT); shade.color = Color(0.5, 0, 0, 0); shade.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(shade)
	info = _label(Vector2(24, -96), 17, Control.PRESET_BOTTOM_LEFT)
	gun_l = _label(Vector2(-380, -96), 17, Control.PRESET_BOTTOM_RIGHT); gun_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; gun_l.size.x = 356
	msg_l = _label(Vector2(-300, 70), 18, Control.PRESET_CENTER_TOP); msg_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; msg_l.size.x = 600
	hint_l = _label(Vector2(-300, -170), 16, Control.PRESET_CENTER_BOTTOM); hint_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; hint_l.size.x = 600
	help = _label(Vector2(24, 24), 15, Control.PRESET_TOP_LEFT)
	help.text = "WASD move   Shift sprint   X slow walk   C crouch   Z prone\nAlt + A/D lean   Mouse aim   Left fire   Right shoulder\nR reload (tap twice to drop the mag)   T check mag   B fire mode\n1 2 3 weapons   V shove   G grenade   F flashlight   E door   Space vault   H bandage\nWheel zoom   Esc pause   F1 hide help   F2 more zombies   F3 god mode   F4 infinite ammo"
	big = _label(Vector2(-400, -60), 34, Control.PRESET_CENTER); big.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; big.size.x = 800
	cursor = Control.new(); cursor.mouse_filter = Control.MOUSE_FILTER_IGNORE; cursor.set_anchors_preset(Control.PRESET_FULL_RECT); root.add_child(cursor)
	cursor.draw.connect(_draw_cursor)
	Game.event.connect(_on)

func _label(at: Vector2, size: int, preset: int) -> Label:
	var l := Label.new(); l.set_anchors_preset(preset); l.position += at
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8)); l.add_theme_constant_override("shadow_offset_x", 1); l.add_theme_constant_override("shadow_offset_y", 1)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(l)
	return l

func toggle_help() -> void: help.visible = not help.visible
func message(t: String) -> void: msgs.append({"text": t, "t": 3.0})
func set_paused(on: bool) -> void: big.text = "PAUSED" if on else ""
func dead(kills: int, time: float) -> void:
	big.text = "YOU DIED\n%d kills in %d:%02d\nPress Enter to try again" % [kills, int(time) / 60, int(time) % 60]

func _on(e: Dictionary) -> void:
	if e.t == "msg" and (e.p == null or e.p == Game.players[0]): message(e.text)
	if e.t == "hurt" and e.p == Game.players[0]: hurt = minf(1.0, hurt + e.dmg / 25.0)

## Without checking you only know roughly how full the magazine is, by its weight.
static func feel(g: Gun) -> String:
	if g.mag < 0: return "no magazine"
	var k := float(g.mag) / maxf(1.0, g.def.capacity)
	if g.mag == 0: return "empty"
	if k < 0.25: return "feels light"
	if k < 0.7: return "about half"
	return "feels full"

func update_hud(p: Player, mouse: Vector2, cam: Camera3D, dt: float) -> void:
	var g := p.gun()
	var bars := func(v: float, n := 20) -> String: return "■".repeat(int(round(clampf(v, 0, 1) * n))) + "·".repeat(n - int(round(clampf(v, 0, 1) * n)))
	info.text = "HP  %s %d%s\nSTA %s%s\n%s  %.1f kg" % [bars.call(p.hp / 100.0), int(maxf(0, p.hp)), "   BLEEDING" if p.bleed > 0 else "",
		bars.call(p.stamina / 100.0), "  winded" if p.winded else "",
		"PRONE" if p.prone > 0.5 else "CROUCHED" if p.crouch > 0.5 else "STANDING", p.kg]
	if g.id == "hands": gun_l.text = "Empty hands"
	else:
		var rounds: String
		if g.def.feed == "tube": rounds = "%d in the tube" % g.mag if p.known > 0 or p.reload else "?"
		elif p.known > 0: rounds = ("%d / %d" % [g.mag, g.def.capacity]) if g.mag >= 0 else "no magazine"
		else: rounds = feel(g)
		var spare := p.spare()
		var spare_s := ("%d mags" % spare) if g.def.feed == "mag" else ("%d rounds" % spare)
		var step := ""
		if p.reload: step = "  " + str(p.reload.steps[p.reload.i].name).to_upper() + "…"
		gun_l.text = "%s  [%s]%s\n%s%s\n%s   grenades %d   bandages %d" % [g.def.name, g.fire_mode(), "" if g.chamber else "  (chamber empty)", rounds, step, spare_s, p.count("frag"), p.count("bandage")]
	var s := ""
	for i in range(msgs.size() - 1, -1, -1):
		msgs[i].t -= dt
		if msgs[i].t <= 0: msgs.remove_at(i)
	for m in msgs.slice(-3): s += m.text + "\n"
	msg_l.text = s
	hint_l.text = ("E  %s door" % ("close" if p.interact.target != 0.0 else "open")) if p.interact and p.alive else ""
	hurt = maxf(0.0, hurt - dt * 1.5)
	shade.color.a = 0.0 # the hurt tint is drawn by the post shader
	cur_pos = mouse
	# The circle shows the real spread at the distance you're aiming.
	var at := p.muzzle + Vector3(sin(p.gun_yaw), 0, cos(p.gun_yaw)) * p.aim_dist
	var side := at + Vector3(cos(p.gun_yaw), 0, -sin(p.gun_yaw)) * p.aim_dist * tan(p.spread * 2)
	if cam and not cam.is_position_behind(at): cur_size = clampf(cam.unproject_position(at).distance_to(cam.unproject_position(side)), 4, 120)
	cursor.queue_redraw()

func _draw_cursor() -> void:
	var c := Color(1, 1, 1, 0.85)
	cursor.draw_arc(cur_pos, cur_size, 0, TAU, 32, Color(1, 1, 1, 0.35), 1.5)
	for d in [Vector2.RIGHT, Vector2.LEFT, Vector2.UP, Vector2.DOWN]: cursor.draw_line(cur_pos + d * 3, cur_pos + d * 8, c, 2)

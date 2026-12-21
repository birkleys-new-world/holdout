class_name Sfx
extends Node3D
## Sounds, made from code at start-up (no audio files needed yet). Swap any of them for a recorded .wav later:
## put it in sounds/<name>.wav and it is used instead.

const RATE := 22050
var bank := {}           # name -> Array of AudioStreamWAV variants
var pool: Array = []
var next := 0
var listener: AudioListener3D
var r := RandomNumberGenerator.new()
var _impact_t := 0.0

func _ready() -> void:
	r.seed = 99
	for w in ["carbine", "shotgun", "pistol", "smg", "rifle"]: bank["shot_" + w] = [_shot(w)]
	bank["click"] = [_click(3000, 0.03)]
	bank["dry"] = [_click(1800, 0.05)]
	bank["magout"] = [_mech([0.0, 0.09], 0.16, 2200)]
	bank["magin"] = [_mech([0.0, 0.05, 0.11], 0.18, 1900)]
	bank["rack"] = [_mech([0.0, 0.12], 0.22, 1500)]
	bank["pump"] = [_mech([0.0, 0.14], 0.24, 900)]
	bank["shell"] = [_mech([0.0], 0.1, 2500)]
	bank["swap"] = [_slide(0.25, 0.25)]
	bank["vault"] = [_slide(0.35, 0.5)]
	bank["shove"] = [_thump(0.18, 90, 0.7)]
	bank["hit"] = [_thump(0.16, 70, 0.9)]
	bank["pin"] = [_click(4200, 0.06)]
	bank["bandage"] = [_slide(0.9, 0.3)]
	bank["door"] = [_creak()]
	bank["bash"] = [_thump(0.3, 110, 1.0), _thump(0.3, 95, 1.0)]
	bank["bash_hard"] = [_thump(0.25, 160, 0.8)]
	bank["glass"] = [_glass()]
	bank["boom"] = [_boom()]
	bank["crumble"] = [_crumble()]
	bank["impact"] = [_tick(0.05, 0.5), _tick(0.05, 0.35)]
	bank["step"] = [_tick(0.09, 0.15), _tick(0.09, 0.12)]
	bank["groan_idle"] = [_groan(1.3, 85, 0.25), _groan(1.5, 70, 0.2), _groan(1.1, 100, 0.3)]
	bank["groan_alert"] = [_groan(0.9, 130, 0.5), _groan(0.8, 150, 0.55)]
	bank["groan_attack"] = [_groan(0.5, 170, 0.8)]
	bank["groan_brute"] = [_groan(1.4, 52, 0.5)]
	for k in bank.keys():
		var f := "res://sounds/%s.wav" % k
		if ResourceLoader.exists(f): bank[k] = [load(f)]
	for i in 40:
		var p := AudioStreamPlayer3D.new(); p.unit_size = 6; p.max_distance = 90; p.bus = "Master"
		p.attenuation_model = AudioStreamPlayer3D.ATTENUATION_INVERSE_DISTANCE
		add_child(p); pool.append(p)
	listener = AudioListener3D.new(); add_child(listener); listener.make_current()
	Game.event.connect(_on)

func play(name: String, at: Vector3, vol_db := 0.0, pitch := 1.0) -> void:
	if not bank.has(name): return
	var v: Array = bank[name]
	var p: AudioStreamPlayer3D = pool[next]; next = (next + 1) % pool.size()
	p.stream = v[r.randi() % v.size()]
	p.volume_db = vol_db; p.pitch_scale = pitch * r.randf_range(0.94, 1.06)
	p.global_position = at
	p.play()

func _on(e: Dictionary) -> void:
	match e.t:
		"shot":
			var w: String = e.weapon
			play("shot_" + w, e.pos, 2.0 if w == "rifle" or w == "shotgun" else 0.0)
		"sound": play(e.id, e.pos, -4.0)
		"impact":
			if _impact_t <= 0: _impact_t = 0.03; play("impact", e.pos, -10.0, 1.4 if e.mat in ["metal", "concrete", "brick"] else 0.9)
		"ricochet": play("click", e.pos, -6.0, 1.8)
		"glass": play("glass", e.pos, -2.0)
		"explosion": play("boom", e.pos, 6.0)
		"collapse", "block_break": play("crumble", e.pos if e.has("pos") else e.b.pos, -6.0)
		"door": play("door", e.pos, -6.0)
		"door_break": play("bash", e.pos, 2.0, 0.7)
		"bash": play("bash_hard" if e.mat in ["metal", "brick", "concrete"] else "bash", e.pos, -3.0)
		"groan":
			var name: String = "groan_brute" if e.kind == "brute" else "groan_" + str(e.mood)
			play(name, e.pos + Vector3(0, 1.5, 0), -6.0 if e.mood == "idle" else -2.0, 1.25 if e.kind == "runner" else 1.0)
		"step":
			if e.p and e.p == Game.players[0]: play("step", e.pos, -14.0 + clampf(e.loud, 0, 11) * 0.8, 1.0)
		"hurt": play("hit", e.p.position + Vector3(0, 1.3, 0), 0.0, 0.8)
		"blood": pass

func _process(dt: float) -> void:
	_impact_t -= dt
	if Game.players.size():
		var p: Node3D = Game.players[0]
		# Ears sit above the player, facing the same way as the camera (north), so left and right match the screen.
		listener.global_transform = Transform3D(Basis.IDENTITY.rotated(Vector3.UP, PI), p.global_position + Vector3(0, 3, 0))

# --- making the sounds ---------------------------------------------------------------------------------------

func _wav(buf: PackedFloat32Array) -> AudioStreamWAV:
	var peak := 0.001
	for s in buf: peak = maxf(peak, absf(s))
	var bytes := PackedByteArray(); bytes.resize(buf.size() * 2)
	for i in buf.size(): bytes.encode_s16(i * 2, int(clampf(buf[i] / peak * 0.9, -1, 1) * 32000))
	var w := AudioStreamWAV.new(); w.format = AudioStreamWAV.FORMAT_16_BITS; w.mix_rate = RATE; w.stereo = false; w.data = bytes
	return w

func _buf(dur: float) -> PackedFloat32Array:
	var b := PackedFloat32Array(); b.resize(int(dur * RATE)); return b

## Filtered noise with a decay; k is the low-pass amount (0..1, lower is duller).
func _noise(b: PackedFloat32Array, start: float, dur: float, k: float, decay: float, amp := 1.0) -> void:
	var lp := 0.0; var i0 := int(start * RATE)
	for i in int(dur * RATE):
		if i0 + i >= b.size(): break
		var t := float(i) / RATE
		lp += (r.randf_range(-1, 1) - lp) * k
		b[i0 + i] += lp * exp(-t * decay) * amp

func _tone(b: PackedFloat32Array, start: float, dur: float, f0: float, f1: float, decay: float, amp := 1.0) -> void:
	var ph := 0.0; var i0 := int(start * RATE); var n := int(dur * RATE)
	for i in n:
		if i0 + i >= b.size(): break
		var t := float(i) / RATE
		ph += TAU * lerpf(f0, f1, float(i) / n) / RATE
		b[i0 + i] += sin(ph) * exp(-t * decay) * amp

func _shot(w: String) -> AudioStreamWAV:
	var big := w == "rifle" or w == "shotgun"
	var b := _buf(1.1 if big else 0.7)
	_noise(b, 0, 0.012, 0.9, 10, 1.4) # crack
	_noise(b, 0, 1.0, 0.25 if big else 0.4, 7.0 if big else 11.0, 1.0)
	_noise(b, 0, 1.0, 0.05, 4.5 if big else 6.0, 2.2 if big else 1.4) # boom
	_tone(b, 0, 0.3, 90 if big else 140, 45, 14, 0.9 if big else 0.5)
	_noise(b, 0.08, 0.9, 0.08, 3.5, 0.25) # tail off the surroundings
	return _wav(b)

func _click(f: float, dur: float) -> AudioStreamWAV:
	var b := _buf(dur + 0.02)
	_noise(b, 0, dur, 0.9, 140, 0.7); _tone(b, 0, dur, f, f * 0.9, 120, 0.6)
	return _wav(b)

func _mech(at: Array, dur: float, f: float) -> AudioStreamWAV:
	var b := _buf(dur + 0.05)
	_noise(b, 0, dur, 0.35, 12, 0.25)
	for t in at: _noise(b, t, 0.04, 0.85, 110, 1.0); _tone(b, t, 0.04, f, f * 0.8, 90, 0.5)
	return _wav(b)

func _slide(dur: float, k: float) -> AudioStreamWAV:
	var b := _buf(dur)
	var lp := 0.0
	for i in b.size():
		var t := float(i) / b.size(); lp += (r.randf_range(-1, 1) - lp) * k
		b[i] = lp * sin(t * PI) * (0.6 + 0.4 * sin(t * 37))
	return _wav(b)

func _thump(dur: float, f: float, k: float) -> AudioStreamWAV:
	var b := _buf(dur)
	_tone(b, 0, dur, f, f * 0.5, 22, 1.0); _noise(b, 0, dur, 0.2 * k, 25, 0.9)
	return _wav(b)

func _tick(dur: float, k: float) -> AudioStreamWAV:
	var b := _buf(dur); _noise(b, 0, dur, k, 60, 1.0); return _wav(b)

func _creak() -> AudioStreamWAV:
	var b := _buf(0.6)
	var ph := 0.0
	for i in b.size():
		var t := float(i) / RATE
		ph += TAU * (180 + 60 * sin(t * 9)) / RATE
		b[i] = (fmod(ph, TAU) / TAU - 0.5) * sin(t / 0.6 * PI) * (0.5 + 0.5 * sin(t * 140))
	_noise(b, 0.45, 0.15, 0.3, 30, 0.8)
	return _wav(b)

func _glass() -> AudioStreamWAV:
	var b := _buf(1.0)
	_noise(b, 0, 0.6, 0.95, 9, 0.8)
	for i in 26: _tone(b, r.randf_range(0, 0.55), 0.2, r.randf_range(2500, 6500), r.randf_range(2500, 6500), 30, r.randf_range(0.15, 0.4))
	return _wav(b)

func _boom() -> AudioStreamWAV:
	var b := _buf(2.6)
	_noise(b, 0, 0.03, 0.9, 30, 1.2)
	_noise(b, 0, 2.6, 0.04, 2.2, 2.5); _noise(b, 0, 1.5, 0.3, 5, 0.6)
	_tone(b, 0, 1.2, 55, 30, 3.5, 1.2)
	for i in 10: _noise(b, r.randf_range(0.2, 1.4), 0.08, 0.6, 40, 0.15) # debris
	return _wav(b)

func _crumble() -> AudioStreamWAV:
	var b := _buf(1.0)
	_noise(b, 0, 1.0, 0.08, 4, 0.9)
	for i in 12: _noise(b, r.randf_range(0, 0.7), 0.06, 0.5, 50, 0.5)
	return _wav(b)

func _groan(dur: float, f: float, rough: float) -> AudioStreamWAV:
	var b := _buf(dur)
	var ph := 0.0; var lp := 0.0; var lp2 := 0.0
	var wob := r.randf_range(3, 6)
	for i in b.size():
		var t := float(i) / RATE; var k := t / dur
		var freq := f * (1 + 0.12 * sin(t * wob) - 0.2 * k) * (1 + r.randf_range(-rough, rough) * 0.05)
		ph += TAU * freq / RATE
		var saw := fmod(ph, TAU) / TAU * 2 - 1 + r.randf_range(-1, 1) * rough * 0.6
		lp += (saw - lp) * 0.12; lp2 += (lp - lp2) * 0.3
		b[i] = lp2 * minf(1.0, k * 6) * minf(1.0, (1 - k) * 3)
	return _wav(b)

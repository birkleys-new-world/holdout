class_name Lighting
extends Node
## Sun, sky light, fog and colour, following the clock the same way as the web version:
## a cool blue moon at night, a low orange sun at dawn and dusk, warm white at midday.
## On top of that, Godot adds bounce light (SDFGI), soft contact shadows and ambient occlusion.

## Hour of the day, 0..24. Daytime runs 6 to 20.
var hour := 10.0
## 0 night .. 1 full day.
var day := 1.0

var env: Environment
var sun: DirectionalLight3D
var sky_mat: ProceduralSkyMaterial

func setup(e: WorldEnvironment, s: DirectionalLight3D) -> void:
	sun = s
	env = e.environment
	# Sky only lights the scene (the camera looks down, so you never see it): blue from above, earth from below.
	sky_mat = ProceduralSkyMaterial.new()
	var sky := Sky.new(); sky.sky_material = sky_mat
	env.sky = sky
	env.background_mode = Environment.BG_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	# Film-like response, as in the web version (ACES, exposure 1.25), a little less saturated.
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.0
	env.adjustment_enabled = true
	env.adjustment_saturation = 0.88
	env.adjustment_contrast = 1.12
	# Bloom, like the web version's (strength 0.42, threshold 1.1).
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.glow_strength = 1.0
	env.glow_bloom = 0.0
	env.glow_hdr_threshold = 1.1
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	# Fog in the distance, measured from the camera (34-75 m at night, 42-115 m by day).
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_density = 1.0
	env.fog_sky_affect = 0.0
	# Godot extras: light bouncing off walls and ground, contact shadows in corners, soft occlusion.
	env.sdfgi_enabled = true
	env.sdfgi_use_occlusion = true
	env.sdfgi_cascades = 3
	env.sdfgi_min_cell_size = 0.15
	env.sdfgi_energy = 0.9
	env.ssao_enabled = true
	env.ssao_radius = 1.4
	env.ssao_intensity = 2.2
	env.ssao_power = 1.6
	env.ssao_detail = 0.6
	env.ssil_enabled = true
	env.ssil_radius = 3.0
	env.ssil_intensity = 0.7
	# The sun: soft-edged shadows that sharpen near what casts them.
	sun.shadow_enabled = true
	sun.light_angular_distance = 0.6
	sun.shadow_blur = 1.2
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 1.2
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = 60.0
	sun.directional_shadow_blend_splits = true
	sun.light_bake_mode = Light3D.BAKE_DYNAMIC
	apply()

static func _mix(a: int, b: int, k: float) -> Color:
	return Kit.col(a).lerp(Kit.col(b), clampf(k, 0, 1))

## Set everything from hour and day. Call when either changes.
func apply() -> void:
	var k := day
	var t := (hour - 6.0) / 14.0 if hour >= 6.0 and hour <= 20.0 else 0.3
	var low := 1.0 - minf(1.0, sin(clampf(t, 0.02, 0.98) * PI) * 1.5) # 1 when the sun is near the horizon
	sun.light_color = _mix(0x9db8e6, 0xfff0d8, k * 1.6).lerp(Kit.col(0xff9a55), low * 0.75 * minf(1.0, k * 3))
	sun.light_energy = 0.9 + 0.75 * k
	# Sun direction: it crosses the sky east to west, from a little north, so shadows fall towards the camera.
	var dx := (0.5 - t) * 34.0 if k > 0.02 else -13.0
	var dz := 13.0 if k > 0.02 else -9.0
	var from := Vector3(dx, 26.0 - absf(dx) * 0.35, -dz)
	sun.global_transform = Transform3D(Basis.looking_at(-from.normalized(), Vector3.UP if absf(from.normalized().y) < 0.99 else Vector3.FORWARD), Vector3.ZERO)
	var top := _mix(0x6a86b0, 0xb4c6d8, k); var ground := _mix(0x34342a, 0x57523e, k)
	sky_mat.sky_top_color = top; sky_mat.sky_horizon_color = top.lerp(ground, 0.35)
	sky_mat.ground_bottom_color = ground; sky_mat.ground_horizon_color = top.lerp(ground, 0.65)
	sky_mat.sky_energy_multiplier = 1.0; sky_mat.ground_energy_multiplier = 1.0
	env.ambient_light_energy = 0.6 - 0.12 * k
	env.ambient_light_sky_contribution = 1.0
	var bg := _mix(0x070a0e, 0x8d979c, k).lerp(Kit.col(0xa87a58), low * 0.35 * k)
	env.background_color = bg
	env.fog_light_color = bg
	env.fog_depth_begin = 34.0 + 8.0 * k # the camera sits ~25 m away: start beyond that
	env.fog_depth_end = 75.0 + 40.0 * k
	env.sdfgi_energy = 0.3 + 0.45 * k

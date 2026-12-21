shader_type spatial;
// Effect specks. Colour alpha below 1 marks a glowing one (sparks, fire); the rest are lit like anything else (dust, blood).
render_mode cull_disabled, shadows_disabled;
varying float glow;
void vertex() { glow = COLOR.a < 0.99 ? 1.0 : 0.0; }
void fragment() {
	vec3 c = COLOR.rgb;
	ALBEDO = c * (1.0 - glow);
	EMISSION = c * glow * 4.0;
	ROUGHNESS = 0.9;
}

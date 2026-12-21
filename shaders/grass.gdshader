shader_type spatial;
// Grass blades: dark at the root, lighter at the tip, lit as if facing up, bending in a gentle wind.
render_mode cull_disabled;

varying float tip;
varying vec3 tint;

void vertex() {
	tip = COLOR.r;
	tint = INSTANCE_CUSTOM.rgb; // each tuft's own colour
	vec3 wp = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float t = TIME * 1.3 + wp.x * 0.25 + wp.z * 0.18;
	float w = (sin(t) * 0.6 + sin(t * 2.3 + 1.7) * 0.25) * 0.06 * tip * tip;
	VERTEX.x += w; VERTEX.z += w * 0.5;
	NORMAL = (inverse(MODEL_MATRIX) * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
}

void fragment() {
	ALBEDO = tint * mix(0.45, 1.15, tip);
	ROUGHNESS = 0.9;
	BACKLIGHT = vec3(0.25, 0.3, 0.1);
}

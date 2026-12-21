shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled;
// Darkens whatever your character can't see. dist_tex holds, for each direction around your eyes,
// how far you can see before something opaque gets in the way.

uniform sampler2D dist_tex : filter_linear, repeat_enable;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform vec3 eye;
uniform float yaw;
uniform float cone = 0.0;
uniform float strength = 1.0;
uniform float day = 1.0;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

float wrap_angle(float a) { return atan(sin(a), cos(a)); }

void fragment() {
	float depth = texture(depth_tex, SCREEN_UV).r;
	vec4 ndc = vec4(SCREEN_UV * 2.0 - 1.0, depth, 1.0);
	vec4 view = INV_PROJECTION_MATRIX * ndc; view.xyz /= view.w;
	vec3 world = (INV_VIEW_MATRIX * vec4(view.xyz, 1.0)).xyz;
	vec2 d = world.xz - eye.xz;
	float l = length(d);
	float a = atan(d.x, d.y);
	float seen = texture(dist_tex, vec2((a + PI) / TAU, 0.5)).r;
	// past the first thing in the way: hidden (with a soft edge, and a little leeway for the wall face itself)
	float hidden = smoothstep(seen + 0.25, seen + 0.7, l);
	if (cone > 0.5) hidden = max(hidden, smoothstep(1.2, 1.4, abs(wrap_angle(a - yaw))) * smoothstep(2.5, 3.5, l));
	hidden *= strength;
	if (depth <= 0.0) hidden = 0.0;
	// a cool dark veil: you can still make out the layout, but not what's moving in it
	ALBEDO = vec3(0.015, 0.02, 0.03);
	ALPHA = hidden * mix(0.82, 0.55, day); // by day you can still make out the shapes, as in the web version
}

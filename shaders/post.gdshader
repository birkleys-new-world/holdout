shader_type canvas_item;
// Final touches over the whole picture, as in the web version: vignette, film grain,
// red at the edges when hurt, colour draining away when badly hurt.

uniform sampler2D screen_tex : hint_screen_texture, filter_linear;
uniform float pain = 0.0;
uniform float low = 0.0;

float h(vec2 p, float t) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + t) * 43758.5453); }

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 e = uv - 0.5;
	e.x *= SCREEN_PIXEL_SIZE.y / SCREEN_PIXEL_SIZE.x * 0.75; // keep the vignette round-ish on wide screens
	float r = dot(e, e);
	vec3 c = texture(screen_tex, uv).rgb;
	float g = dot(c, vec3(0.33));
	c = mix(c, vec3(g), low * 0.65);
	c *= 1.0 - r * 0.75;
	c += (h(floor(FRAGCOORD.xy), fract(TIME * 7.3) * 91.0) - 0.5) * 0.028;
	c = mix(c, vec3(0.34, 0.02, 0.01), clamp((pain * 0.7 + low * 0.3) * smoothstep(0.1, 0.5, r), 0.0, 0.6));
	COLOR = vec4(c, 1.0);
}

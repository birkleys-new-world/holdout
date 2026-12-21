shader_type spatial;
// Zombie skin, clothes and blood. Vertex colour marks the zone (red: clothes, green: skin, blue: dark cloth);
// each zombie sets its own colours. fade: 0..1, dithered so zombies out of sight melt away.

instance uniform vec3 cloth : source_color = vec3(0.3);
instance uniform vec3 skin : source_color = vec3(0.35, 0.33, 0.25);
instance uniform vec3 pants : source_color = vec3(0.17);
instance uniform float blood = 0.3;
instance uniform float fade = 1.0;

varying vec3 lpos;

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vnoise(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void vertex() {
	lpos = VERTEX + vec3(blood * 17.0);
}

void fragment() {
	if (fade < 0.99 && hash(vec3(floor(FRAGCOORD.xy), 1.0)) > fade) discard;
	vec3 c = COLOR.r > 0.5 ? cloth : COLOR.g > 0.5 ? skin : pants;
	float n = vnoise(lpos * 13.0) * 0.65 + vnoise(lpos * 37.0) * 0.35;
	float bl = smoothstep(1.0 - blood * 0.75, 1.08 - blood * 0.7, n + 0.18);
	c *= 0.72 + 0.5 * vnoise(lpos * 26.0);
	c = mix(c, vec3(0.06, 0.006, 0.004), bl * 0.9);
	ALBEDO = c;
	ROUGHNESS = mix(0.85, 0.35, bl);
}

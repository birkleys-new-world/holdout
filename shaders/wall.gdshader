shader_type spatial;
// Wall blocks. Per block: COLOR is the base colour, INSTANCE_CUSTOM.x the pattern
// (0 plain, 1 brick, 2 concrete, 3 boards, 4 sandbags) and INSTANCE_CUSTOM.y the damage (0..1).

varying vec3 wpos;
varying vec3 wnrm;
varying flat float kind;
varying flat float dmg;

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vnoise(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	kind = INSTANCE_CUSTOM.x;
	dmg = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec3 c = COLOR.rgb;
	float u = abs(wnrm.x) > 0.5 ? wpos.z : wpos.x;
	float v = wpos.y;
	bool top = wnrm.y > 0.5;
	float grain = vnoise(wpos * 9.0) * 0.6 + vnoise(wpos * 31.0) * 0.4;
	if (kind > 0.5 && kind < 1.5 && !top) { // brick courses with mortar
		float row = floor(v / 0.08);
		float bu = fract(u / 0.24 + mod(row, 2.0) * 0.5), bv = fract(v / 0.08);
		float mortar = (bu < 0.05 || bv < 0.14) ? 1.0 : 0.0;
		c *= 0.82 + 0.3 * hash(vec3(floor(u / 0.24 + mod(row, 2.0) * 0.5), row, 0.0));
		c = mix(c, vec3(0.55, 0.53, 0.5), mortar * 0.85);
	} else if (kind > 2.5 && kind < 3.5 && !top) { // boards
		float b = fract(v / 0.16);
		c *= 0.85 + 0.25 * hash(vec3(floor(v / 0.16), 1.0, 0.0)) - (b < 0.06 ? 0.35 : 0.0);
	} else if (kind > 3.5) {
		c *= 0.8 + 0.25 * vnoise(wpos * vec3(6.0, 14.0, 6.0));
	}
	c *= 0.86 + 0.24 * grain;
	if (top) c *= 0.7;
	// Damage: chipped, darker patches spreading as it weakens.
	float chips = smoothstep(1.0 - dmg * 0.8, 1.05 - dmg * 0.75, vnoise(wpos * 11.0) * 0.7 + vnoise(wpos * 37.0) * 0.3 + 0.1);
	c = mix(c, c * 0.35, chips);
	ALBEDO = c;
	ROUGHNESS = 0.92;
}

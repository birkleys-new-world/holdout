@tool
class_name U
## Small maths helpers used everywhere.

static func wrap(a: float) -> float:
	return atan2(sin(a), cos(a))

static func approach(v: float, t: float, d: float) -> float:
	return minf(t, v + d) if v < t else maxf(t, v - d)

## Roughly normal, as in the web version: sum of three uniforms.
static func gauss(r: RandomNumberGenerator) -> float:
	return (r.randf() + r.randf() + r.randf() - 1.5) / 1.5 * 1.4

static func ease(k: float) -> float:
	return k * k * (3.0 - 2.0 * k)

## Forward vector for a yaw: yaw 0 faces +Z.
static func fwd(yaw: float) -> Vector3:
	return Vector3(sin(yaw), 0.0, cos(yaw))

## Right-hand side for a yaw.
static func right(yaw: float) -> Vector3:
	return Vector3(-cos(yaw), 0.0, sin(yaw))

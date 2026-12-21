class_name Vision
extends Node
## What your character can see. Each frame it casts rays all around from your eyes and keeps how far each one gets;
## a screen shader darkens everything beyond, and zombies there are not drawn. Leaning out moves your eyes.

const RAYS := 360
const MAX := 60.0
## When true, you only see in front of you (about 150°), as in the dark.
var cone := false
var dist := PackedFloat32Array()
var eye := Vector3.ZERO
var yaw := 0.0
var _img: Image
var _tex: ImageTexture
var _mat: ShaderMaterial
var _quad: MeshInstance3D

func _ready() -> void:
	dist.resize(RAYS); dist.fill(MAX)
	_img = Image.create(RAYS, 1, false, Image.FORMAT_RF)
	_tex = ImageTexture.create_from_image(_img)

func attach(cam: Camera3D) -> void:
	_quad = MeshInstance3D.new()
	var q := QuadMesh.new(); q.size = Vector2(2, 2); _quad.mesh = q
	_mat = ShaderMaterial.new(); _mat.shader = preload("res://shaders/vision.gdshader")
	_mat.set_shader_parameter("dist_tex", _tex)
	_quad.material_override = _mat
	_quad.extra_cull_margin = 16384
	_quad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	cam.add_child(_quad)

func update_view(at: Vector3, facing: float, alive: bool) -> void:
	eye = at; yaw = facing
	var space := Game.space()
	var q := PhysicsRayQueryParameters3D.new(); q.collision_mask = Config.MASK_SIGHT
	for i in RAYS:
		var a := (float(i) + 0.5) / RAYS * TAU - PI
		q.from = at; q.to = at + Vector3(sin(a), 0, cos(a)) * MAX
		var h := space.intersect_ray(q)
		var d: float = (h.position - at).length() if h else MAX
		dist[i] = d
		_img.set_pixel(i, 0, Color(d, 0, 0))
	_tex.update(_img)
	_mat.set_shader_parameter("eye", at)
	_mat.set_shader_parameter("yaw", facing)
	_mat.set_shader_parameter("cone", 1.0 if cone else 0.0)
	_mat.set_shader_parameter("strength", 1.0 if alive else 0.0)
	_mat.set_shader_parameter("day", Game.light)

## The same test the shader makes, for one point.
func can_see_point(at: Vector3, facing: float, p: Vector3) -> bool:
	var d := Vector2(p.x - at.x, p.z - at.z)
	var l := d.length()
	if l < 1.0: return true
	var a := atan2(d.x, d.y)
	if cone and l > 3 and absf(U.wrap(a - facing)) > 1.32: return false
	var i := clampi(int((a + PI) / TAU * RAYS), 0, RAYS - 1)
	return l < dist[i] + 0.3

# Writes scenes/main.tscn: the milestone-1 test area. Edit the scene in Godot afterwards if you like;
# rerunning this script overwrites it.
import math, os
here = os.path.dirname(os.path.abspath(__file__))
walls = []  # (name, x, z, along "x" or "z", length cells, material, pattern)
def wall(name, x, z, axis, n, mat, pat=""):
    walls.append((name, x, z, axis, n, mat, pat))

# House A: brick, 8 x 8 m, x -10..-2, z -8..0
wall("A_South", -10, 0, "x", 17, "brick", "....WWW....DD....")
wall("A_North", -10, -8, "x", 17, "brick", "...WWW.....WWW...")
wall("A_West", -10, -8, "z", 17, "brick", "......WWW........")
wall("A_East", -2, -8, "z", 17, "brick", ".....DD....WWW...")
wall("A_Inner", -10, -4, "x", 17, "drywall", ".....DD..........")
# House B: wood siding, 7 x 6 m, x 5..12, z -12..-6
wall("B_South", 5, -6, "x", 15, "siding", "...WW...DD...WW")
wall("B_North", 5, -12, "x", 15, "siding", "....WWW....WW..")
wall("B_West", 5, -12, "z", 13, "siding", "....WWW......")
wall("B_East", 12, -12, "z", 13, "wood", "..DD....WW...")
# Low walls to vault and a sandbag nest
wall("Low_1", -4, 7, "x", 9, "concrete", "LLLLLLLLL")
wall("Low_2", 6, 3, "z", 7, "brick", "LLLLLLL")
wall("Bags_W", 14, 6, "z", 5, "sandbag", "LLLLL")
wall("Bags_N", 14, 6, "x", 5, "sandbag", "LLLLL")
wall("Ruin", -16, 10, "x", 11, "brick", "...__..O...")

spawns = [(-24, -20), (22, -24), (26, 14), (-26, 18), (0, -28), (-30, -2), (30, -6), (8, 28)]

out = ['[gd_scene load_steps=12 format=3]', '',
 '[ext_resource type="Script" path="res://scripts/world.gd" id="1"]',
 '[ext_resource type="Script" path="res://scripts/wall.gd" id="2"]', '',
 '[sub_resource type="ProceduralSkyMaterial" id="sky_mat"]',
 'sky_top_color = Color(0.36, 0.5, 0.68, 1)', 'sky_horizon_color = Color(0.68, 0.7, 0.7, 1)',
 'ground_bottom_color = Color(0.2, 0.19, 0.16, 1)', 'ground_horizon_color = Color(0.6, 0.6, 0.58, 1)', '',
 '[sub_resource type="Sky" id="sky"]', 'sky_material = SubResource("sky_mat")', '',
 '[sub_resource type="Environment" id="env"]',
 'background_mode = 2', 'sky = SubResource("sky")', 'ambient_light_source = 3', 'ambient_light_energy = 0.75',
 'tonemap_mode = 3', 'tonemap_white = 6.0', 'ssao_enabled = true', 'ssao_radius = 1.2', 'ssao_intensity = 1.6',
 'glow_enabled = true', 'glow_intensity = 0.35', 'glow_bloom = 0.04', 'adjustment_enabled = true', 'adjustment_saturation = 0.85', 'adjustment_contrast = 1.06', '',
 '[sub_resource type="FastNoiseLite" id="noise"]', 'frequency = 0.02', 'fractal_octaves = 4', '',
 '[sub_resource type="Gradient" id="ramp"]', 'offsets = PackedFloat32Array(0, 0.45, 0.7, 1)',
 'colors = PackedColorArray(0.11, 0.12, 0.07, 1, 0.17, 0.17, 0.1, 1, 0.22, 0.19, 0.13, 1, 0.27, 0.23, 0.17, 1)', '',
 '[sub_resource type="FastNoiseLite" id="bump_noise"]', 'frequency = 0.15', 'fractal_octaves = 3', '',
 '[sub_resource type="NoiseTexture2D" id="ground_nrm"]', 'width = 512', 'height = 512', 'seamless = true', 'as_normal_map = true', 'bump_strength = 4.0', 'noise = SubResource("bump_noise")', '',
 '[sub_resource type="NoiseTexture2D" id="ground_tex"]', 'width = 512', 'height = 512', 'seamless = true', 'noise = SubResource("noise")',
 'color_ramp = SubResource("ramp")', '',
 '[sub_resource type="StandardMaterial3D" id="ground_mat"]', 'albedo_texture = SubResource("ground_tex")', 'roughness = 0.97', 'normal_enabled = true', 'normal_scale = 0.8', 'normal_texture = SubResource("ground_nrm")', 'uv1_scale = Vector3(6, 6, 6)', '',
 '[sub_resource type="PlaneMesh" id="ground_mesh"]', 'size = Vector2(100, 100)', 'material = SubResource("ground_mat")', '',
 '[sub_resource type="BoxShape3D" id="ground_shape"]', 'size = Vector3(100, 1, 100)', '',
 '[node name="World" type="Node3D"]', 'script = ExtResource("1")', '',
 '[node name="Environment" type="WorldEnvironment" parent="."]', 'environment = SubResource("env")', '',
 '[node name="Sun" type="DirectionalLight3D" parent="."]',
 'transform = Transform3D(0.766, -0.4924, 0.4132, 0, 0.6428, 0.766, -0.6428, -0.5868, 0.4924, 0, 20, 0)',
 'light_color = Color(1, 0.95, 0.86, 1)', 'light_energy = 1.3', 'shadow_enabled = true', 'directional_shadow_max_distance = 70.0', '',
 '[node name="Camera3D" type="Camera3D" parent="."]', 'transform = Transform3D(1, 0, 0, 0, 0.48, 0.877, 0, -0.877, 0.48, 0, 20, 10)',
 'fov = 36.0', 'near = 0.5', 'far = 250.0', '',
 '[node name="Ground" type="StaticBody3D" parent="."]', 'collision_layer = 128', 'collision_mask = 0', 'metadata/ground = "grass"', '',
 '[node name="Shape" type="CollisionShape3D" parent="Ground"]', 'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -0.5, 0)', 'shape = SubResource("ground_shape")', '',
 '[node name="Mesh" type="MeshInstance3D" parent="Ground"]', 'mesh = SubResource("ground_mesh")', '',
 '[node name="PlayerSpawn" type="Marker3D" parent="."]', 'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 2, 0, 10)', '',
 '[node name="Walls" type="Node3D" parent="."]', '']
for (name, x, z, axis, n, mat, pat) in walls:
    # along z: local X turned to point at +z (rotation -90 degrees about Y)
    basis = "1, 0, 0, 0, 1, 0, 0, 0, 1" if axis == "x" else "0, 0, -1, 0, 1, 0, 1, 0, 0"
    out += [f'[node name="{name}" type="Node3D" parent="Walls"]', f'transform = Transform3D({basis}, {x}, 0, {z})',
            'script = ExtResource("2")', f'length = {n}', f'material = "{mat}"', f'pattern = "{pat}"', '']
out += ['[node name="ZombieSpawns" type="Node3D" parent="."]', '']
for i, (x, z) in enumerate(spawns):
    out += [f'[node name="Spawn{i+1}" type="Marker3D" parent="ZombieSpawns"]', f'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, {x}, 0, {z})', '']
open(os.path.join(here, '..', 'scenes', 'main.tscn'), 'w', newline='\n').write('\n'.join(out))
print("wrote scenes/main.tscn with", len(walls), "walls")

extends SceneTree
func _init() -> void:
	var pose := Rig.Pose.new()
	Rig.pose_zombie(pose, 0, 0, 0.3, {"id": 3, "scale": 1.0, "phase": 0.5, "gait": 1.0, "raise": 0.5, "attack": 0.0, "flinch_z": 0.0, "flinch_x": 0.0, "twist": 0.0, "stagger": 0.0, "crawl": false, "climb": 0.0})
	print("head ", pose.p[Rig.HEAD], " hit ", Rig.ray_pose(pose, 1.0, Rig.ALL, Vector3(0, 1.7, -3), Vector3(0, 0, 1), 10.0))
	print(Config.WEAPONS.carbine.name, " ", U.wrap(7.0))
	quit()

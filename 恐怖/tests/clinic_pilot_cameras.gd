extends SceneTree
## Matched environmental R5 reference camera, NOT a recording of physical play.
## Run in an isolated profile and private non-input desktop only.
const World := preload("res://scripts/world.gd")
const Missions := preload("res://scripts/missions.gd")
const Player := preload("res://scripts/player.gd")
const SHOTS := [
 ["entrance", Vector3(0,1.68,26.89), Vector3(0,2.26,8.6), true],
 ["threshold", Vector3(-9.40,1.62,16.65), Vector3(.12,1.96,8.67), false],
 ["desk", Vector3(-1.91,1.62,12.1), Vector3(.04,1.83,8.70), true],
 ["dark", Vector3(2.95,1.62,-2.40), Vector3(-.35,1.21,-11.4), false],
 ["bright", Vector3(4.60,1.62,14.5), Vector3(7.65,2.36,16.66), false],
 ["return", Vector3(.43,1.62,-5.0), Vector3(0,2.17,8.7), false],
 ["patient-low", Vector3(0,0.96,12.42), Vector3(0,1.46,9.72), false],
]
func _initialize(): call_deferred("_run")
func _run():
	var w := World.new()
	root.add_child(w)
	w.build(1,{})
	var m := Missions.new()
	m.begin(1)
	w.sync_state(m.snapshot())
	var player := Player.new()
	Player.install_inputs()
	root.add_child(player)
	player.set_physics_process(false)
	player.set_process_unhandled_input(false)
	player.camera.fov=76
	var out := OS.get_environment("CLINIC_CAPTURE_DIR")
	if not DirAccess.dir_exists_absolute(out): quit(3); return
	for row in SHOTS:
		player.global_position=Vector3.ZERO
		player.camera.global_position=row[1]
		player.camera.look_at(row[2],Vector3.UP)
		player.set_beam(row[3],false)
		await process_frame
		await RenderingServer.frame_post_draw
		await RenderingServer.frame_post_draw
		var frame := root.get_texture().get_image()
		if not frame or frame.is_empty(): quit(4); return
		var file: String = out.path_join(str(row[0])+".png")
		if frame.save_png(file)!=OK: quit(5); return
		print("CLINIC_GL ",row[0]," ",frame.get_size()," ",row[1]," ",row[2]," fov76  torch=",row[3])
	m.free(); player.free(); w.free()
	quit()


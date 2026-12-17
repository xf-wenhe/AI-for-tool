extends SceneTree
## Off-screen visual check, only for a nonvisible --wid host with Dummy audio.
## Left half: idle listening. Right half: warning, iris and reeds open.
const World := preload("res://scripts/world.gd")
const Form := preload("res://scripts/stalker_form.gd")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if DisplayServer.get_name() == "headless" or "offscreen" not in OS.get_cmdline_user_args():
		quit(2)
		return
	var view := SubViewport.new()
	view.own_world_3d = true
	view.size = Vector2i(588,680)
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	view.msaa_3d = Viewport.MSAA_4X
	root.add_child(view)
	var level := World.new()
	view.add_child(level)
	level.build(1,{})
	level.configure({"reduced_motion":true})
	var camera := Camera3D.new()
	view.add_child(camera)
	camera.fov = 50.0
	camera.position = Vector3(4,1.62,13.3)
	camera.look_at(Vector3(4,1.13,10),Vector3.UP)
	camera.current = true
	var lamp := SpotLight3D.new()
	lamp.light_color = Color("ffeac6")
	lamp.light_energy = 4.8
	lamp.spot_range = 23.5
	lamp.spot_angle = 38.0
	lamp.spot_attenuation = 1.05
	lamp.position = Vector3(.135,-.09,.02)
	camera.add_child(lamp)
	var body := Node3D.new()
	body.position = Vector3(4,0,10)
	body.rotation.y = PI -.15
	view.add_child(body)
	var model := Form.new()
	body.add_child(model)
	model.configure(true,false)
	var pair := Image.create(1176,680,false,Image.FORMAT_RGB8)
	for frame in 2:
		model.animate(1.0,float(frame),0.0)
		await process_frame
		RenderingServer.force_draw(false)
		await RenderingServer.frame_post_draw
		var shot := view.get_texture().get_image()
		if not shot or shot.is_empty():
			quit(3)
			return
		shot.convert(Image.FORMAT_RGB8)
		pair.blit_rect(shot,Rect2i(0,0,588,680),Vector2i(frame * 588,0))
	var error := pair.save_png("res://tests/stalker-preview.png")
	print("STALKER thumbnail: ",error_string(error))
	quit(0 if error == OK else 1)

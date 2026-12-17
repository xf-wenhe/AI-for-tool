extends SceneTree
## Draw only the optional level's own viewport under the hidden QA host.
## No desktop/window capture, system sound or live player profile.
const World := preload("res://scripts/world.gd")
const Space := preload("res://assets/world/ghost_station.gd")
const Player := preload("res://scripts/player.gd")
var bad := 0


func _initialize() -> void:
	call_deferred("_render")


func _render() -> void:
	if OS.get_cmdline_user_args()!=PackedStringArray(["offscreen"]) or DisplayServer.get_name()=="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	var viewport := SubViewport.new()
	viewport.own_world_3d = true
	viewport.size = Vector2i(1280,720)
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(viewport)
	var world := World.new()
	viewport.add_child(world)
	var scene := Space.new()
	var plan := scene.build(world)
	Player.install_inputs()
	var player := Player.new()
	viewport.add_child(player)
	player.set_physics_process(false)
	player.place(plan.spawn,plan.yaw)
	var camera: Camera3D = player.camera
	camera.current = true
	await physics_frame
	await physics_frame
	var observations := {}
	var views := []
	for i in 4:
		var id: String = Space.SITES[i]
		var data := scene.survey(world,id,[player.get_rid()])
		if data.is_empty():
			bad += 1
		observations[id] = data
		var at: Vector3 = plan.probes[id] + Vector3.UP*(.925 if i%2 else 1.585)
		var subject: Vector3 = Vector3.UP*1.29
		views.append([id,at,subject,i%2==1])
	views.append_array([
		["relay",Vector3(5.65,6.22,6.65),Vector3(0,6.6,0),false],
		["approach",Vector3(28.,1.62,68.),Vector3(0,3.7,68.),true],
		["silhouette",Vector3(17.2,1.62,-68.),Vector3(0,6.3,-68.),false],
		["missing",Vector3(63.93,1.62,0),Vector3(0,1.29,0),false]
	])
	scene.sync(world,{"readings":observations})
	var sheet := Image.create(1280,1440,false,Image.FORMAT_RGB8)
	for i in views.size():
		var sample: Array = views[i]
		var low: bool = sample[3]
		viewport.size = Vector2i(800,450) if low else Vector2i(1280,720)
		viewport.msaa_3d = Viewport.MSAA_DISABLED if low else Viewport.MSAA_2X
		if low:
			viewport.scaling_3d_scale = .80
		else:
			viewport.scaling_3d_scale = 1.
		world.configure({"performance":low,"reduced_motion":true})
		player.configure({"performance":low,"reduced_motion":true,"look":1.,"invert":false,"brightness":.82 if low else 1.,"fov":76.})
		player.set_beam(not low,false)
		player.global_position = sample[1]-camera.position
		camera.look_at(sample[2],Vector3.UP)
		for k in 3:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var shot := viewport.get_texture().get_image()
		if shot==null or shot.is_empty():
			bad += 1
			continue
		if shot.get_size()!=viewport.size:
			bad+=1
		shot.convert(Image.FORMAT_RGB8)
		if shot.save_png("res://tests/ghost_station_%s.png"%sample[0])!=OK:
			bad += 1
		shot.resize(640,360,Image.INTERPOLATE_BILINEAR)
		sheet.blit_rect(shot,Rect2i(0,0,640,360),Vector2i((i%2)*640,(i/2)*360))
		print("GHOST SHOT ",sample[0]," actual=",viewport.size," economy=",low," calls=",viewport.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)," primitives=",viewport.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME))
	if sheet.save_png("res://tests/ghost_station_contact.png")!=OK:
		bad+=1
	viewport.free()
	await process_frame
	print("GHOST FRAMES ", "PASS" if bad==0 else "FAIL")
	quit(0 if bad==0 else 1)

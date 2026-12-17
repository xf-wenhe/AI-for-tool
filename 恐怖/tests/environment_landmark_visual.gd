extends SceneTree
## Hidden viewport QA only. The still comparison is for A/B review, not a
## screenshot slot. Uses a real Player camera and only this game's renderer.
const Fixture := preload("res://tests/environment_landmark_fixture.gd")
const Keeper := preload("res://scripts/player.gd")
var failures := 0


func _initialize() -> void:
	call_deferred("_draw")


func _draw() -> void:
	if OS.get_cmdline_user_args()!=PackedStringArray(["offscreen"]) or DisplayServer.get_name()=="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	Keeper.install_inputs()
	var view := SubViewport.new()
	view.own_world_3d=true
	view.size=Vector2i(800,450)
	view.msaa_3d=Viewport.MSAA_DISABLED
	view.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	root.add_child(view)
	var names := ["","hood","carriage","yoke"]
	var route := Image.create(1600,1350,false,Image.FORMAT_RGB8)
	var stations := Image.create(1600,1350,false,Image.FORMAT_RGB8)
	for chapter in range(1,4):
		var marks: Array=Fixture.STOPS[chapter]
		for flag in 2:
			var w := Fixture.new()
			w.dress=bool(flag)
			view.add_child(w)
			var data := w.build(chapter,{})
			w.configure({"performance":true,"reduced_motion":true})
			w.sync_state({"pressure":4,"active":["pump_a"],"archive_fault":false})
			var p := Keeper.new()
			view.add_child(p)
			p.set_physics_process(false)
			p.configure({"performance":true,"reduced_motion":true,"brightness":1.,"fov":76.,"look":1.,"invert":false})
			p.set_beam(false,false)
			p.camera.current=true
			await physics_frame
			await physics_frame
			for test in 2:
				var point: Vector3 = marks[0] if not test else data.probes[marks[2]]
				var look: Vector3 = marks[1] if not test else data.targets[marks[2]]-(point+Vector3.UP*Keeper.EYE)
				p.place(point,atan2(-look.x,-look.z),atan2(look.y,Vector2(look.x,look.z).length()))
				p.scan()
				if test and p.target_id!=marks[2]:
					printerr("LANDMARK ray expected ",marks[2]," got ",p.target_id)
					failures+=1
				for tick in 2:
					await process_frame
					RenderingServer.force_draw(false)
					await RenderingServer.frame_post_draw
				var image := view.get_texture().get_image()
				if image==null or image.is_empty() or image.get_size()!=Vector2i(800,450):
					failures+=1
					continue
				image.convert(Image.FORMAT_RGB8)
				var sheet := stations if test else route
				sheet.blit_rect(image,Rect2i(0,0,800,450),Vector2i(800*flag,450*(chapter-1)))
				print("LANDMARK SHOT component=",names[chapter]," art=",flag," station=",test," target=",p.target_id,
					" calls=",view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME),
					" primitives=",view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME))
			p.free()
			w.free()
			await process_frame
	if route.save_png("res://tests/environment_landmark_routes.png")!=OK:
		failures+=1
	if stations.save_png("res://tests/environment_landmark_stations.png")!=OK:
		failures+=1
	view.free()
	await process_frame
	print("LANDMARK IMAGES ", "PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)

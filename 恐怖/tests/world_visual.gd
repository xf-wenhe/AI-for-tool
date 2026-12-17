extends SceneTree
## For an invisible --wid host and Dummy audio only. Samples are captured from
## the game's own render target. No desktop, camera or user session is sampled.
const WorldScene := preload("res://scripts/world.gd")
const ANGLES := [
	[[Vector3(0,1.62,28.5),Vector3(2,4.31,2)],[Vector3(16,3.56,-23),Vector3(16,5.45,-41)]],
	[[Vector3(4.11,1.62,18.42),Vector3(-1.15,1.47,-1.0)],[Vector3(17,1.62,14),Vector3(25.92,1.63,13.5)]],
	[[Vector3(-17,6.62,-2.07),Vector3(2.6,5.83,-6.54)],[Vector3(-0.44,1.62,-20.73),Vector3(-4.3,1.64,-27.86)],
	[Vector3(43.72,1.62,0),Vector3(56,4.69,0)],[Vector3(63,-3.18,0),Vector3(57,-1.82,0)],
	[Vector3(52.17,0.24,-10.97),Vector3(56.1,2.22,0)]],
	[[Vector3(20,8.22,-15.17),Vector3(-7.42,3.48,0.71)],[Vector3(0,1.62,20.21),Vector3(-13,3.41,5.3)]],
	[[Vector3(-12.17,38.82,13.47),Vector3(4.32,40.74,4.11)],[Vector3(13,2.24,8),Vector3(11,10.48,-12)]]
]
const FRAMES := ["dock","clinic","archive","pumps","tower"]
var failed := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if DisplayServer.get_name() == "headless" or "offscreen" not in args:
		quit(2)
		return
	var view := SubViewport.new()
	view.own_world_3d = true
	view.size = Vector2i(1024,576)
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(view)
	var camera := Camera3D.new()
	view.add_child(camera)
	camera.fov = 74
	camera.near = 0.045
	camera.far = 650
	camera.current = true
	var beam := SpotLight3D.new()
	beam.light_color = Color("ffeac6")
	beam.light_energy = 4.8
	beam.spot_range = 23.5
	beam.spot_angle = 38
	beam.spot_attenuation = 1.05
	beam.position = Vector3(0.135,-0.09,0.02)
	camera.add_child(beam)
	if args.has("instruments"):
		await _instruments(view,camera,beam)
		view.free()
		quit(0 if failed==0 else 1)
		return
	if args.has("echo"):
		await _echo(view,camera,beam)
		view.free()
		quit(0 if failed==0 else 1)
		return
	if args.has("reflection"):
		await _reflection(view,camera,beam)
		if not args.has("crossing"):
			view.free()
			quit(0 if failed==0 else 1)
			return
		beam.visible = true
	if args.has("ferry"):
		await _ferry(view,camera,beam)
		view.free()
		quit(0 if failed==0 else 1)
		return
	if args.has("aftermath") or args.has("crossing"):
		await _aftermath(view,camera,args.has("crossing"))
		view.free()
		quit(0 if failed==0 else 1)
		return
	var sheet := Image.create(1024,1440,false,Image.FORMAT_RGB8)
	for i in 5:
		if args.size()>1 and not args.has(str(i)):
			continue
		var world := WorldScene.new()
		view.add_child(world)
		var then := Time.get_ticks_msec()
		world.build(i,{})
		world.sync_state({"completed":["tower_lens","tower_relay"],"channel":"air","machinery":true})
		var millis := Time.get_ticks_msec() - then
		var geometry := world.find_children("*","MultiMeshInstance3D",false,false)
		var pieces := 0
		for item in geometry:
			pieces += item.multimesh.instance_count
		print("kit %s build=%dms batches=%d pieces=%d" % [FRAMES[i],millis,geometry.size(),pieces])
		for angle: int in ANGLES[i].size():
			var low: int = angle%2
			view.msaa_3d = Viewport.MSAA_DISABLED if low else Viewport.MSAA_2X
			beam.shadow_enabled = not bool(low)
			world.configure({"performance":bool(low),"reduced_motion":false})
			camera.position = ANGLES[i][angle][0]
			camera.look_at(ANGLES[i][angle][1],Vector3.UP)
			for j in 3:
				await process_frame
				RenderingServer.force_draw(false)
				await RenderingServer.frame_post_draw
			var shot := view.get_texture().get_image()
			if not shot or shot.is_empty():
				failed += 1
				continue
			shot.convert(Image.FORMAT_RGB8)
			var calls := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
			var primitives := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
			var label: String = FRAMES[i] + ["","-low","-well","-well-low","-well-side"][angle]
			var error := shot.save_png("res://tests/world-%s.png" % label)
			print("shot %s calls=%d primitives=%d save=%s" % [label,calls,primitives,error_string(error)])
			if error != OK:
				failed += 1
			if args.size()==1 and angle<2:
				shot.resize(512,288,Image.INTERPOLATE_BILINEAR)
				sheet.blit_rect(shot,Rect2i(0,0,512,288),Vector2i(low*512,i*288))
		world.free()
		await process_frame
	if args.size()==1:
		if sheet.save_png("res://tests/world-contact.png") != OK:
			failed += 1
	view.free()
	quit(0 if failed == 0 else 1)


func _aftermath(view: SubViewport,camera: Camera3D,crossing: bool) -> void:
	var shots := [
		[1,"occupied",Vector3(-20.32,1.62,-11.23),Vector3(-25,1.59,-13.52),{}],
		[1,"rescued",Vector3(-20.32,1.62,-11.23),Vector3(-25,1.59,-13.52),{"completed":["clinic_help"],"rescued":true}],
		[3,"direct",Vector3(4.96,1.62,-40.85),Vector3(5.87,1.78,-43.77),{"pressure":7,"cooled":false}],
		[3,"cooled",Vector3(4.96,1.62,-40.85),Vector3(5.87,1.78,-43.77),{"pressure":7,"cooled":true}],
		[4,"seal",Vector3(-10.72,38.82,12.4),Vector3(0,41.33,0),{"completed":["tower_lens"],"channel":"seal"}],
		[4,"air",Vector3(-10.72,38.82,12.4),Vector3(0,41.33,0),{"completed":["tower_lens"],"channel":"air"}],
		[4,"proof",Vector3(-10.72,38.82,12.4),Vector3(0,41.33,0),{"completed":["tower_lens"],"channel":"proof"}],
		[4,"selector",Vector3(5.12,32.62,-6.49),Vector3(8,32.88,-6.49),{"channel":"proof","rescued":true,"route":"cooled"}],
		[4,"paper",Vector3(4.85,32.62,-14),Vector3(4.8,32.64,-16.78),{"route":"cooled"}],
		[4,"roll",Vector3(-4.85,32.62,-14),Vector3(-4.72,32.52,-16.77),{"rescued":true}]
	]
	if crossing:
		shots = shots.slice(0,2)+[
			[3,"entry",Vector3(-13.86,1.62,1.5),Vector3(-21.65,2.73,1.5),{}],
			[3,"plate",Vector3(-18.86,1.62,1.5),Vector3(-24.2,1.68,1.5),{"machinery":true}],
			[3,"fail",Vector3(-21.093,1.62,1.5),Vector3(-24.28,2.19,1.5),{"machinery":true}],
			[3,"second",Vector3(-24.26,0.96,1.5),Vector3(-29.71,1.75,1.5),{"machinery":true}],
			[3,"third",Vector3(-29.7,1.62,1.5),Vector3(-34.52,1.95,1.5),{"machinery":true}],
			[3,"reward",Vector3(-35.41,1.62,1.5),Vector3(-38.29,1.86,1.5),{"machinery":true}],
			[3,"back",Vector3(-38.28,1.62,2.63),Vector3(-34.66,2.1,1.5),{"completed":["pump_trace"]}],
			[3,"nook",Vector3(-24.62,1.62,1.93),Vector3(-24.5,1.46,-2.81),{"completed":["pump_trace"]}]
		]
	var comparison := Image.create(1024,1440,false,Image.FORMAT_RGB8)
	var index := -1
	var world: Node3D
	for j in shots.size():
		var data: Array = shots[j]
		if data[0]!=index:
			if world:
				world.free()
			index = data[0]
			world = WorldScene.new()
			view.add_child(world)
			world.build(index,{})
			world.configure({"performance":true,"reduced_motion":true})
		world.sync_state(data[4])
		if crossing and index==3:
			match data[1]:
				"plate":
					world.challenge_tick(.35,Vector3(-18.86,0,1.5))
				"fail":
					world.challenge_step(Vector3(-21.093,0,1.5),1.0)
				"second":
					world.challenge_tick(0.03,Vector3(-18.86,0,1.5))
					world.challenge_step(Vector3(-21.77,0,1.5),0.1)
					world.challenge_tick(3.2,Vector3(-24.26,0,1.5))
				"third":
					world.challenge_step(Vector3(-27,0,1.5),0.1)
					world.challenge_tick(2.2,Vector3(-29.71,0,1.5))
				"reward":
					world.challenge_step(Vector3(-32.45,0,1.5),0.43)
					world.challenge_tick(1.7,Vector3(-34.33,0,1.5))
		camera.position = data[2]
		camera.look_at(data[3],Vector3.UP)
		for tick in 2:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var pixels: Image = view.get_texture().get_image()
		if not pixels or pixels.is_empty():
			failed += 1
			continue
		pixels.convert(Image.FORMAT_RGB8)
		var error := pixels.save_png("res://tests/world-state-%s.png" % data[1])
		print("state ",data[1]," saved=",error_string(error))
		if error!=OK:
			failed += 1
		pixels.resize(512,288,Image.INTERPOLATE_BILINEAR)
		comparison.blit_rect(pixels,Rect2i(0,0,512,288),Vector2i((j%2)*512,floori(j/2.0)*288))
	if comparison.save_png("res://tests/world-crossing.png" if crossing else "res://tests/world-states.png")!=OK:
		failed += 1
	world.free()


func _ferry(view: SubViewport,camera: Camera3D,beam: SpotLight3D) -> void:
	var shots: Array = [
		["deckhouse",Vector3(0,1.62,38),Vector3(-1.18,1.65,31.06),{},true],
		["fork",Vector3(0,1.62,25.603),Vector3(0,2.26,16.4),{},true],
		["rigging",Vector3(-2,1.62,16.5),Vector3(-3.1,3.68,3.2),{},false],
		["spray",Vector3(-11,1.62,13.73),Vector3(-11,1.551,6.37),{"warning":true},true],
		["wheel",Vector3(-3.18,1.62,-11.54),Vector3(-6,1.47,-14.81),{"tide":"east"},true],
		["corridor",Vector3(5.5,1.62,-12.81),Vector3(5.5,1.63,-5.4),{"wheel":true,"route":"wheel"},true],
		["bascule",Vector3(0,1.62,13.85),Vector3(0,2.4,4.82),{"bridge":true,"route":"bridge"},true],
		["bow",Vector3(0,5.82,-32.75),Vector3(0,8.17,-42.6),{"horn":true,"sounder":true},false],
		["wire",Vector3(4.7,5.82,-36.37),Vector3(7.68,5.98,-42),{"horn":false,"sounder":true,"seen_sounder":true},true],
		["aft",Vector3(-10,5.82,-33.47),Vector3(0,2.7,14.2),{"tide":"east"},false],
		["helm",Vector3(0,1.62,37.83),Vector3(0,1.85,42.23),{"verified":true},true],
		["vessel",Vector3(31,17.9,-32.57),Vector3(-2,3.21,-5.68),{},false]
	]
	var comparison := Image.create(1024,1728,false,Image.FORMAT_RGB8)
	var world := WorldScene.new()
	view.add_child(world)
	world.build_ferry({"title":"背潮渡船"})
	world.configure({"performance":true,"reduced_motion":true})
	if not world.ferry:
		failed+=1
		return
	for j in shots.size():
		var data: Array = shots[j]
		world.sync_state(data[3])
		camera.position = data[1]
		camera.look_at(data[2],Vector3.UP)
		beam.visible = data[4]
		for tick in 2:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var pixels: Image = view.get_texture().get_image()
		if not pixels or pixels.is_empty():
			failed+=1
			continue
		pixels.convert(Image.FORMAT_RGB8)
		var error := pixels.save_png("res://tests/world-ferry-%s.png" % data[0])
		var calls := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		var primitives := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
		print("ferry ",data[0]," saved=",error_string(error)," draw_calls=",calls," prims=",primitives)
		if error!=OK:
			failed+=1
		pixels.resize(512,288,Image.INTERPOLATE_BILINEAR)
		comparison.blit_rect(pixels,Rect2i(0,0,512,288),Vector2i((j%2)*512,floori(j/2.0)*288))
	if comparison.save_png("res://tests/world-ferry.png")!=OK:
		failed+=1
	world.free()


func _baseline(view: SubViewport,camera: Camera3D,beam: SpotLight3D) -> void:
	# A/B the tower with no projection using the same layout, optics, weather,
	# transforms, camera and renderer. Avoid modifying any production setting.
	var empty := WorldScene.new()
	view.add_child(empty)
	empty.chapter=4
	empty.prepare_kit()
	empty._climate()
	WorldScene.LAYOUTS[4].build(empty)
	empty._batch()
	empty.aftermath=WorldScene.Aftermath.new(empty)
	empty.sync_state({"completed":["tower_lens","tower_relay"],"channel":"air"})
	empty.set_process(false)
	for shot in [
		["rail",Vector3(-13.0,38.82,12.43),Vector3(-13,38.37,29.54),true,false],
		["cost",Vector3(-12.17,38.82,13.47),Vector3(4.32,40.74,4.11),false,true],
		["base",Vector3(13,2.24,8),Vector3(11,10.48,-12),true,false]
	]:
		empty.configure({"performance":shot[4],"reduced_motion":false})
		camera.position=shot[1]
		camera.look_at(shot[2],Vector3.UP)
		beam.visible=shot[3]
		for i in 2:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var draws := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		var faces := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
		print("baseline ",shot[0]," draw_calls=",draws," prims=",faces)
	empty.free()


func _reflection(view: SubViewport,camera: Camera3D,beam: SpotLight3D) -> void:
	await _baseline(view,camera,beam)
	var shots := [
		["ascent",Vector3(-13,36.96,4.0),Vector3(-13,38.30,29.8),false,false],
		["rail",Vector3(-13.0,38.82,12.43),Vector3(-13,38.37,29.54),true,false],
		["lamp",Vector3(-13.0,38.82,12.43),Vector3(-13,38.37,29.54),false,true],
		["turn",Vector3(-11.18,38.82,14.21),Vector3(-14,38.51,29.36),true,false],
		["low",Vector3(-12.15,38.82,15.46),Vector3(-12.39,38.22,29.32),true,true],
		["still",Vector3(-13.0,38.82,12.43),Vector3(-13,38.37,29.54),false,true],
		["cost",Vector3(-12.17,38.82,13.47),Vector3(4.32,40.74,4.11),false,true],
		["base",Vector3(13,2.24,8),Vector3(11,10.48,-12),true,false]
	]
	var comparison := Image.create(1024,1152,false,Image.FORMAT_RGB8)
	var world := WorldScene.new()
	view.add_child(world)
	world.build(4,{})
	world.sync_state({"completed":["tower_lens","tower_relay"],"channel":"air"})
	world.set_process(false)
	var projection = world.return_light
	for j in shots.size():
		var data: Array = shots[j]
		world.configure({"performance":data[4],"reduced_motion":data[0]=="still"})
		camera.position = data[1]
		camera.look_at(data[2],Vector3.UP)
		beam.visible = data[3]
		for i in 144:
			projection.tick(1./60.,camera.position-Vector3.UP*1.62,data[0]!="lamp",data[0]=="low")
		for tick in 3:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var pixels: Image = view.get_texture().get_image()
		if not pixels or pixels.is_empty():
			failed+=1
			continue
		pixels.convert(Image.FORMAT_RGB8)
		var error := pixels.save_png("res://tests/world-return-%s.png" % data[0])
		var calls := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		var primitives := view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
		print("return ",data[0]," saved=",error_string(error)," draw_calls=",calls," prims=",primitives)
		if error!=OK:
			failed+=1
		pixels.resize(512,288,Image.INTERPOLATE_BILINEAR)
		comparison.blit_rect(pixels,Rect2i(0,0,512,288),Vector2i((j%2)*512,floori(j/2.0)*288))
	if comparison.save_png("res://tests/world-return.png")!=OK:
		failed+=1
	world.free()


func _echo(view: SubViewport,camera: Camera3D,beam: SpotLight3D) -> void:
	var fixture: Node3D = WorldScene.new()
	view.add_child(fixture)
	if fixture.build_echo_relay().is_empty():
		failed+=1
		fixture.free()
		return
	var shots := [
		["machine",Vector3(0,1.62,10),Vector3(0,1.52,12.34),{},{}],
		["chamber",Vector3(0,1.62,10),Vector3(-1,2.11,0),{"phase":"take"},{}],
		["west",Vector3(-7,1.62,8.33),Vector3(-7,2.37,-1),{"phase":"take"},{}],
		["east",Vector3(7,1.62,8.33),Vector3(7,2.37,-1),{"phase":"take"},{}],
		["walk",Vector3(6.16,1.62,9.9),Vector3(-4.96,1.49,6.33),{"phase":"play","source":"echo_west"},
			{"visible":true,"label":"正在复走","point":Vector3(-3.54,0.01,10.0)}],
		["press",Vector3(6.84,1.62,-1.17),Vector3(-6.81,1.54,-1.07),{"phase":"held","source":"echo_west","pressed":true},
			{"visible":true,"label":"已压闸","point":Vector3(-7,0.01,-1.07)}],
		["preview",Vector3(7,1.62,4.3),Vector3(7,1.59,-1.07),{"phase":"play","source":"echo_east"},
			{"visible":true,"label":"位置预告，尚未压闸","point":Vector3(7,0.01,-1.07)}],
		["manual",Vector3(-7,1.62,2.86),Vector3(-7,1.81,-3),{"phase":"held","source":"echo_west","manual":true,"pressed":true},{}],
		["open",Vector3(0,1.62,7.88),Vector3(0,1.99,-3),{"gate_open":true,"source":"echo_west"},{}],
		["frame",Vector3(0,1.62,0.78),Vector3(-0.21,1.96,-4.1),{"gate_open":true,"source":"echo_west"},{}]
	]
	var comparison:=Image.create(1024,1440,false,Image.FORMAT_RGB8)
	for j in shots.size():
		var data: Array=shots[j]
		fixture.configure({"performance":true,"reduced_motion":j>=6})
		fixture.sync_echo(data[3],data[4])
		camera.position=data[1]
		camera.look_at(data[2],Vector3.UP)
		beam.visible=j!=4 and j!=5
		for i in 2:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var pixels: Image=view.get_texture().get_image()
		if not pixels or pixels.is_empty():
			failed+=1
			continue
		pixels.convert(Image.FORMAT_RGB8)
		var error:=pixels.save_png("res://tests/world-echo-%s.png" % data[0])
		var draws:=view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		var prims:=view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
		print("echo ",data[0]," saved=",error_string(error)," draw_calls=",draws," prims=",prims)
		if error!=OK:
			failed+=1
		pixels.resize(512,288,Image.INTERPOLATE_BILINEAR)
		comparison.blit_rect(pixels,Rect2i(0,0,512,288),Vector2i((j%2)*512,floori(j/2.0)*288))
	if comparison.save_png("res://tests/world-echo.png")!=OK:
		failed+=1
	fixture.free()


func _instruments(view: SubViewport,camera: Camera3D,beam: SpotLight3D) -> void:
	var mission=preload("res://scripts/missions.gd").new()
	var near_tape := Vector3(-4.3,1.62,-25.95)
	var tape_aim := Vector3(-5.117,1.58,-28.3)
	var near_west := Vector3(-14.65,1.62,5.3)
	var west_aim := Vector3(-17.31,2.71,5.3)
	var shots := [
		["dark",0,Vector3(4.73,1.62,-20.62),Vector3(4.77,1.5,-24.1),[]],
		["crew",0,Vector3(4.73,1.62,-20.62),Vector3(4.77,1.5,-24.1),["power","key"]],
		["loud",0,Vector3(0,1.62,-27.76),Vector3(0,1.57,-29.42),["power","key","radio","log"]],
		["quiet",0,Vector3(0,1.62,-27.76),Vector3(0,1.57,-29.42),["power","key","log","radio"]],
		["blank",2,near_tape,tape_aim,[]],
		["fault",2,near_tape,tape_aim,["b","a"]],
		["ordered",2,near_tape,tape_aim,["b","c","a","deck"]],
		["reverse",2,Vector3(-5.18,.96,-25.8),tape_aim,["log","a","c","b","deck"]],
		["empty",3,near_west,west_aim,[]],
		["seven",3,near_west,west_aim,["a","b"]],
		["overload",3,Vector3(14.65,1.62,5.3),Vector3(17.31,2.71,5.3),["a","b","c","cool"]],
		["upper",3,Vector3(-4.45,8.22,-18.79),Vector3(-4.45,9.38,-21.89),["cool","b","c"]]
	]
	var comparison:=Image.create(1024,1728,false,Image.FORMAT_RGB8)
	var room
	for j in shots.size():
		var data: Array=shots[j]
		if room==null or room.chapter!=data[1]:
			if room!=null:
				room.free()
			room=WorldScene.new()
			view.add_child(room)
			room.build(data[1],{})
		mission.begin(data[1])
		for id in data[4]:
			mission.interact({0:"dock_",2:"archive_",3:"pump_"}[data[1]]+id)
		room.configure({"performance":j%2==1,"reduced_motion":j%2==1})
		room.sync_state(mission.snapshot())
		camera.position=data[2]
		camera.look_at(data[3],Vector3.UP)
		beam.visible=not j in [7,11]
		for k in 2:
			await process_frame
			RenderingServer.force_draw(false)
			await RenderingServer.frame_post_draw
		var pixels: Image=view.get_texture().get_image()
		if not pixels or pixels.is_empty():
			failed+=1
			continue
		pixels.convert(Image.FORMAT_RGB8)
		var error:=pixels.save_png("res://tests/world-instruments-%s.png" % data[0])
		var draws:=view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		print("instruments ",data[0]," saved=",error_string(error)," draw_calls=",draws)
		if error!=OK:
			failed+=1
		pixels.resize(512,288,Image.INTERPOLATE_BILINEAR)
		comparison.blit_rect(pixels,Rect2i(0,0,512,288),Vector2i((j%2)*512,floori(j/2.0)*288))
	if comparison.save_png("res://tests/world-instruments.png")!=OK:
		failed+=1
	room.free()
	mission.free()

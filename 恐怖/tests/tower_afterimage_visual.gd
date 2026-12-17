extends SceneTree
## Private game viewport only. Matched positions from tower_afterimage_walk;
## no desktop capture, no save root, no station controls or caption changes.
const Rig := preload("res://tests/tower_afterimage_fixture.gd")
const Keeper := preload("res://scripts/player.gd")
const Missions := preload("res://scripts/missions.gd")
const FEET := [Vector3(17.63729,.00018,12.7601),Vector3(12.03955,6.200109,-16.64125),Vector3(17.64307,.000839,6.215878)]
const FACES := [Vector3(.725466,-.675183,-.13352),Vector3(.211722,-.753869,-.621978),Vector3(.695547,-.705861,.134068)]
const STATIONS := ["tower_lens","tower_exit"]
var errors := 0
var view: SubViewport
var calls := 0
var tris := 0


func _initialize() -> void:
	call_deferred("_draw")


func _check(ok: bool, why: String) -> void:
	if not ok:
		printerr("WARD ",why)
		errors+=1


func _shot() -> Image:
	for frame in 2:
		await process_frame
		RenderingServer.force_draw(false)
		await RenderingServer.frame_post_draw
	var pic := view.get_texture().get_image()
	_check(pic!=null and not pic.is_empty() and pic.get_size()==view.size,"bad own viewport")
	calls=view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
	tris=view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
	pic.convert(Image.FORMAT_RGB8)
	return pic


func _draw() -> void:
	if not "offscreen" in OS.get_cmdline_user_args() or DisplayServer.get_name()=="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	Keeper.install_inputs()
	view=SubViewport.new()
	view.own_world_3d=true
	view.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	root.add_child(view)
	var m := Missions.new()
	view.add_child(m)
	m.begin(4)
	var before := m.snapshot()
	m.interact("tower_lens")
	var after := m.snapshot()
	for low in [true,false]:
		var options := {"performance":low,"reduced_motion":low,"brightness":.82 if low else 1.,"fov":76.,"look":1.,"invert":false}
		var size := Vector2i(800,450) if low else Vector2i(1280,720)
		view.size=size
		view.msaa_3d=Viewport.MSAA_DISABLED if low else Viewport.MSAA_2X
		view.scaling_3d_scale=.8 if low else 1.
		var w := Rig.new()
		view.add_child(w)
		var level := w.rig()
		w.set_process(false)
		_check(w.native!=("prototype" in OS.get_cmdline_user_args()),"wrong fixture type")
		var p := Keeper.new()
		view.add_child(p)
		p.set_physics_process(false)
		p.configure(options)
		p.set_beam(false,false)
		p.camera.current=true
		await physics_frame
		await physics_frame
		var sheet := Image.create(size.x*2,size.y*3,false,Image.FORMAT_RGB8)
		var stations := Image.create(size.x*2,size.y*2,false,Image.FORMAT_RGB8)
		w.apply(options,before)
		var frames := 0
		for i in (5 if low else 3):
			var at_station := i>=3
			var id: String = STATIONS[i-3] if at_station else ""
			var loc: Vector3 = level.probes[id] if at_station else FEET[i]
			var eye := loc+Vector3.UP*Keeper.EYE
			var aim: Vector3 = level.targets[id]-eye if at_station else FACES[i]
			p.place(loc,atan2(-aim.x,-aim.z),atan2(aim.y,Vector2(aim.x,aim.z).length()))
			p.scan()
			_check(p.target_id==id,"interaction ray expected "+id+" got "+p.target_id)
			w.apply(options,before)
			# A/B control: detached test asset, mounted but no lens, then
			# completed lens from a real Mission snapshot. Same eye throughout.
			w.remove_child(w.ward)
			var reference := await _shot()
			var old := Vector2i(calls,tris)
			w.add_child(w.ward)
			var blank := await _shot()
			_check(Vector2i(calls,tris)==old,"draws added before installing")
			if low:
				_check(blank.get_data()==reference.get_data(),"render changed before installing")
			w.apply(options,after)
			if not low:
				# Step the real beacon at 60 Hz to one bright and one dim return.
				var end: int = [192,471,565][i]
				while frames<end:
					w._process(1./60.)
					frames+=1
			w.remove_child(w.ward)
			var activated := await _shot()
			var stock := Vector2i(calls,tris)
			w.add_child(w.ward)
			var present := await _shot()
			var change := Vector2i(calls,tris)-stock
			print("WARD SHOT low=",low," face=",i," ray=",p.target_id," pre=",old," activated=",stock," delta=",change)
			if at_station:
				_check(present.get_data()==activated.get_data(),"station view altered: "+id)
			var target := stations if at_station else sheet
			var row := i-3 if at_station else i
			target.blit_rect(blank,Rect2i(Vector2i.ZERO,size),Vector2i(0,size.y*row))
			target.blit_rect(present,Rect2i(Vector2i.ZERO,size),Vector2i(size.x,size.y*row))
			if not at_station:
				_check(change.x==2 and blank.get_data()!=present.get_data(),"new asset invisible at "+str(i))
			if not at_station and not low:
				_check(present.save_png("res://tests/tower_afterimage_face%d.png"%i)==OK,"save full shot")
		_check(sheet.save_png("res://tests/tower_afterimage_"+("low" if low else "high")+".png")==OK,"save comparison")
		if low:
			_check(stations.save_png("res://tests/tower_afterimage_stations.png")==OK,"station sheet")
		p.free()
		w.free()
		await process_frame
	view.free()
	await process_frame
	print("WARD VISUAL ", "PASS" if errors==0 else "FAIL")
	quit(0 if errors==0 else 1)

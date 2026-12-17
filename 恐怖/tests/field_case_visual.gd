extends SceneTree
## Source-only material inspection; these are fixture snapshots, not a story
## walkthrough. Uses the real camera and ordinary reach ray in built worlds.
## Render to the child window's own buffer only. Never read a desktop or save.
const World := preload("res://scripts/world.gd")
const Player := preload("res://scripts/player.gd")
const Model := preload("res://scripts/field_case_model.gd")
const OPTIONS := {"brightness":1.0,"fov":76.0,"look":1.0,"invert":false,"reduced_motion":true,"performance":true}
var output := ""
var count := 0
var bad := 0
var actor
var world
var card := Model.new()


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var folder := OS.get_environment("FIELDCASE_SHOTS")
	if not folder.is_absolute_path() or not folder.get_file().begins_with("fieldcase_shots_") or folder!=OS.get_environment("APPDATA") or folder!=OS.get_environment("LOCALAPPDATA") or DisplayServer.get_name()=="headless" or not OS.get_cmdline_user_args().has("offscreen"):
		quit(2)
		return
	output = folder.path_join("frames")
	if DirAccess.dir_exists_absolute(output) or DirAccess.make_dir_recursive_absolute(output)!=OK:
		quit(3)
		return
	RenderingServer.set_render_loop_enabled(false)
	Player.install_inputs()
	actor = Player.new()
	root.add_child(actor)
	actor.set_physics_process(false)
	actor.set_process_unhandled_input(false)
	actor.configure(OPTIONS)
	for c in 5:
		world = World.new()
		root.add_child(world)
		world.build(c,{})
		world.configure(OPTIONS)
		card.restore(c,{"chapter":c,"field_case":card.snapshot()})
		await physics_frame
		await physics_frame
		if c<4:
			var key: String = Model.PARTS[c]
			await _take(key,"before")
			card.interact(key)
			await _take(key,"after")
		else:
			await _take(Model.PRESS,"lid")
			card.interact(Model.PRESS)
			await _take(Model.LEFT,"down")
			await _take(Model.PRESS,"setting")
			await _take(Model.RIGHT,"out")
			card.interact(Model.LEFT)
			await _take(Model.LEFT,"side")
			card.interact(Model.LEFT)
			card.interact(Model.RIGHT)
			await _take(Model.PRESS,"setup")
			await _take(Model.RIGHT,"paper")
			card.interact(Model.PRESS)
			await _take(Model.PRESS,"ink")
			actor.set_beam(false,false)
			await _take(Model.PRESS,"night")
			actor.set_beam(true,false)
			card.interact(Model.LEFT)
			card.interact(Model.PRESS)
			await _take(Model.LEFT,"hanging")
			card.interact(Model.RIGHT)
			card.interact(Model.PRESS)
			await _take(Model.RIGHT,"retired")
		world.free()
		await process_frame
	actor.free()
	print("FIELD_GALLERY ", "PASS" if bad==0 and count==19 else "FAIL",
		" snapshots=",count," errors=",bad," adapter=",RenderingServer.get_video_adapter_name())
	quit(0 if bad==0 and count==19 else 1)


func _take(id: String, variant: String) -> void:
	var area := world.find_child(id,true,false) as Area3D
	var delta: float = 1.53 if variant!="lid" else 2.67
	var feet := area.global_position-Vector3.UP*1.315+area.global_basis.z*delta
	actor.place(feet,area.global_basis.get_euler().y,atan2(1.315-Player.EYE,delta))
	world.sync_state({"chapter":world.chapter,"field_case":card.snapshot()})
	# Label3D rebuilds glyph geometry through the deferred queue.
	await process_frame
	actor.scan()
	if actor.target_id!=id:
		push_error("contact missed "+id+": "+actor.target_id)
		bad += 1
		return
	RenderingServer.force_draw(false)
	RenderingServer.force_sync()
	var snap := root.get_texture().get_image()
	var tag := id+"_"+variant
	if not snap or snap.is_empty() or snap.save_png(output.path_join(tag+".png"))!=OK:
		push_error("save failed "+tag)
		bad += 1
		return
	count += 1
	print("FIELD_SHOT ",tag," ",snap.get_size()," ",actor.target_label)

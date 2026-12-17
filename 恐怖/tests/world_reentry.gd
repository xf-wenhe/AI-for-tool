extends "res://tests/world_crossing_live.gd"
## True in-game QA, including W/C/F/E, gated objectives and on-disk re-entry.
## One fixture pose per scenario; thereafter only a real checkpoint may place
## the player. This script never opens the regular profile.
const NORTH := Vector3.FORWARD
var resumed := 0
var lamp_changes := 0
var farthest := 0.0
var reached := 0


func _run() -> void:
	game = Game.new()
	game.isolated=true
	root.add_child(game)
	await process_frame
	if not _check(game.storage.directory.begins_with("user://qa/session_") and game.checkpoint.is_empty(),"QA profile only"):
		quit(1)
		return
	game.options.story_mode=true
	game.options.performance=true
	var selection := OS.get_cmdline_user_args()
	for map in [3,2,1,0,4]:
		if not selection.is_empty() and not selection.has(str(map)):
			continue
		var start := metres
		match map:
			3: await _bridge()
			2: await _well()
			1: await _beds()
			0: await _dock()
			4: await _tower()
		print("REENTRY map=",map," m=",snappedf(metres-start,0.1)," resumes=",resumed," errors=",errors)
		if errors:
			break
	print("REENTRY m=",snappedf(metres,0.1)," goals=",reached," E=",interactions," F=",lamp_changes,
			" max_frame=",snappedf(farthest,.0001)," reloads=",resumed," errors=",errors)
	game._home()
	await game._drain_audio()
	game.queue_free()
	await process_frame
	quit(0 if errors==0 else 1)


func _start_map(index: int,foot:=Vector3.INF) -> void:
	var state := {}
	if foot.is_finite():
		state["pose"]=[foot.x,foot.y+.05,foot.z,0.,0.]
	game._start(index,state)
	await _wait_frames(9)
	_check(game.mode=="play" and game.chapter==index,"wrong selected chapter")
	_check(game.player.is_on_floor(),"missing footing")


func _reload() -> void:
	if errors:
		return
	var before: Vector3=game.player.position
	var beam: bool=game.player.light_on
	_key(KEY_F,true)
	_key(KEY_F,false)
	await _wait_frames(3)
	lamp_changes+=1
	_check(game.player.light_on!=beam,"F did not change light")
	var shutters := {}
	for id in game.world.gates:
		shutters[id]=game.world.gates[id].visible
	var status: Dictionary=game.mission.snapshot().duplicate(true)
	game._save(false)
	var serial := _serial()
	var saved: Dictionary=game.storage.checkpoint(5)
	if not _check(not saved.is_empty() and saved.chapter==game.chapter,"bad QA checkpoint"):
		return
	game._start(int(saved.chapter),saved)
	await _wait_frames(10)
	_check(_serial()==serial,"opening a checkpoint wrote again")
	_check(before.distance_to(game.player.position)<0.093 and game.player.is_on_floor(),"restore position drift")
	_check(game.player.light_on!=beam,"beam changed at restore")
	for id in shutters:
		_check(game.world.gates[id].visible==shutters[id],"shutter changed after restore "+id)
	_check(game.mission.snapshot().completed==status.completed,"changed interactable set")
	_check(game.mission.snapshot().active==status.active,"changed switch positions")
	resumed+=1


func _reach(id: String,low:=false,use:=true) -> void:
	if errors:
		return
	var person=game.player
	var center: Vector3=game.level.probes[id]
	var destination: Vector3=game.level.targets[id]
	var marker:=Vector3.ZERO
	var near:=false
	var stalled:=0
	var seen: Dictionary={}
	var peak:=0.0
	var origin: Vector3=person.position
	_key(KEY_C,low)
	_key(KEY_W,true)
	for frame in 6500:
		var p: Vector3=person.position
		marker=game.world.waypoint_for(p,id)
		if p.distance_to(center)<.93:
			near=true
			break
		var direction:=marker-p
		person.rotation.y=atan2(-direction.x,-direction.z)
		await physics_frame
		if game.mode!="play":
			_check(false,"unexpected mode "+game.mode)
			break
		var stride:float=person.position.distance_to(p)
		peak=maxf(peak,stride)
		metres+=stride
		stalled=stalled+1 if stride<.001 else 0
		if frame%60==0:
			var cell:=p.snapped(Vector3.ONE*.43)
			seen[cell]=int(seen.get(cell,0))+1
			if int(seen[cell])>3:
				break
		if stalled>8:
			break
	_key(KEY_W,false)
	await _wait_frames(15)
	_key(KEY_C,false)
	await _wait_frames(14)
	farthest=maxf(peak,farthest)
	if not _check(near and peak<0.13,"route %s from %s stopped %s aiming %s" % [id,origin,person.position,marker]):
		return
	person.camera.look_at(destination,Vector3.UP)
	person.scan()
	if not _check(person.target_id==id,"station ray "+id):
		return
	reached+=1
	if use:
		# The game keeps yaw on CharacterBody3D and only pitch on the camera.
		# Restore this convention after the independent world ray above.
		person.camera.rotation = Vector3.ZERO
		await _use(id)


func _bridge() -> void:
	# Approaching the far end of the raised bridge from the west before
	# unlocking it must guide the player back, not through the interlock.
	await _start_map(3,Vector3(-30,6.6,2))
	await _go(Vector3(24.93,6.6,2))
	_check(game.world.gates.pump_link.visible,"bridge should be shut")
	await _touch_gate(false)
	await _backtrack()
	await _go(Vector3(24.93,6.6,2))
	await _reload()
	await _touch_gate(true)
	await _reach("pump_a")
	await _reach("pump_link")
	if errors:
		return
	_check(not game.world.gates.pump_link.visible,"interlock refused")
	await _reload()
	await _go(Vector3(30,6.6,2))
	await _go(Vector3(-30,6.6,2))
	await _reach("pump_c",true,false)


func _touch_gate(low: bool) -> void:
	if errors:
		return
	var keeper = game.player
	var door: StaticBody3D = game.world.gates.pump_link
	keeper.rotation.y = -PI/2
	_key(KEY_C,low)
	_key(KEY_W,true)
	var limit := -INF
	for i in 68:
		var previous: Vector3 = keeper.position
		await physics_frame
		metres+=previous.distance_to(keeper.position)
		limit=maxf(limit,keeper.position.x)
	_key(KEY_W,false)
	_key(KEY_C,false)
	await _wait_frames(18)
	_check(is_equal_approx(door.position.x,25.87) and door.visible and door.collision_layer!=0,"gate position/collision changed")
	_check(limit>25.32 and limit<25.51,"could pass locked shutter, max_x=%s" % limit)
	var sign: Vector3=game.world.waypoint_for(keeper.position,"pump_a")
	_check(sign.x<keeper.position.x,"arrow did not send player west")
	print("SHUTTER low=",low," max_x=",limit," waypoint=",sign)


func _backtrack() -> void:
	if errors:
		return
	var keeper = game.player
	_key(KEY_W,true)
	for tick in 1190:
		var prior: Vector3=keeper.position
		if prior.x < -28.82:
			break
		var delta: Vector3=game.world.waypoint_for(prior,"pump_a")-prior
		keeper.rotation.y=atan2(-delta.x,-delta.z)
		await physics_frame
		metres+=prior.distance_to(keeper.position)
	_key(KEY_W,false)
	await _wait_frames(18)
	_check(keeper.position.x < -28.82 and game.world.gates.pump_link.visible,"failed westward return with shutter still closed")
	print("SHUTTER west_return=",keeper.position)


func _well() -> void:
	await _start_map(2,Vector3(44.5,0,0))
	await _go(Vector3(44.5,0,-11))
	await _go(Vector3(47,0,-11))
	await _go(Vector3(65,-4.8,-11))
	await _go(Vector3(68,-4.8,-11))
	await _go(Vector3(68,-4.8,0))
	await _reach("archive_echo",true)
	await _reload()
	await _reach("archive_deck",false,false)
	var before:=metres
	await _reach("archive_exit",false,false)
	var detour:=metres-before
	await _reach("archive_log")
	if errors:
		return
	_check(not game.world.gates.archive_log.visible,"missing archive shortcut")
	await _reload()
	await _reach("archive_deck",true,false)
	before=metres
	await _reach("archive_exit",false,false)
	_check(detour>metres-before+16.0,"not using shorter open route")


func _beds() -> void:
	await _start_map(1)
	await _reach("clinic_sign")
	await _reach("clinic_gate")
	_check(game.world.gates.clinic_gate.visible,"early isolation bypass")
	await _reach("clinic_a")
	await _reach("clinic_b")
	await _reach("clinic_help",true)
	await _reload()
	await _reach("clinic_c")
	await _reach("clinic_gate")
	if errors:
		return
	_check(not game.world.gates.clinic_gate.visible,"isolation refused")
	await _reload()
	await _reach("clinic_exit",false,false)


func _dock() -> void:
	await _start_map(0)
	await _reach("dock_log",true)
	await _reach("dock_power")
	await _reload()
	await _reach("dock_key")
	await _reach("dock_radio")
	await _reload()
	await _reach("dock_exit",false,false)


func _tower() -> void:
	await _start_map(4)
	await _reach("tower_lens")
	await _reach("tower_relay")
	await _reload()
	await _reach("tower_log",true)
	await _reach("tower_signal")
	await _reload()
	await _reach("tower_exit",false,false)


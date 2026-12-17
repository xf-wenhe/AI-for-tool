extends SceneTree
## Real chapter physics, fresh checksum-valid QA profiles only.
## --headless --audio-driver Dummy --fixed-fps 60 --script res://tests/restore_pose_physical.gd
const Game := preload("res://scripts/game.gd")
const Keeper := Game.Player
const CLOCK := 38.75
const YAW := .71
const PITCH := -.16
var app
var errors := 0
var checks := 0
var resumed := 0
var returned := 0
var retries := 0
var points := 0
var slopes := 0
var gates := 0
var saved_steps := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(value: bool, line: String) -> bool:
	checks += 1
	if not value:
		errors += 1
		if errors < 22:
			printerr("RESTORE FAILED ",line)
	return value


func _frames(count: int) -> void:
	for i in count:
		await physics_frame


func _hashes() -> Dictionary:
	var result := {}
	for name in DirAccess.get_files_at(app.storage.directory):
		result[name] = FileAccess.get_sha256(app.storage.directory+name)
	return result


func _key(code: Key, pressed: bool) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = pressed
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _enter(expected: String) -> void:
	await process_frame
	var button = root.gui_get_focus_owner()
	_check(button is Button and button.text.contains(expected),"real menu focus "+expected)
	_key(KEY_ENTER,true)
	_key(KEY_ENTER,false)
	await process_frame


func _seed(chapter: int, p: Vector3, opened := false) -> bool:
	app._home()
	var completed := ["dock_power","dock_log","dock_key"]
	if opened:
		completed.append("clinic_gate")
	var mission := {"chapter":chapter,"completed":completed,"active":["pump_b"] if chapter==3 else []}
	var value := {"chapter":chapter,"mission":mission,"seconds":CLOCK,"lamp":false,
		"pose":[p.x,p.y,p.z,YAW,PITCH]}
	if not _check(app.storage.save_checkpoint(value),"valid generational write"):
		return false
	app.checkpoint=app.storage.checkpoint(5)
	var row: Dictionary = app.storage._latest("checkpoint")
	var raw: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(app.storage._path("checkpoint",row.slot)))
	return _check(raw.data.sha256_text()==raw.checksum and app.checkpoint.chapter==chapter and
		app.checkpoint.mission.completed==completed,"real JSON, SHA and inventory")


func _chapter(index: int, p: Vector3, fallback: bool, label: String, opened:=false, low:=false) -> void:
	if not _seed(index, p, opened):
		return
	var baseline := _hashes()
	var memory: Dictionary = app.checkpoint.duplicate(true)
	app._home()
	await _enter("继续值班")
	if not _check(app.mode==Game.PLAY and app.chapter==index,label+"/resume"):
		return
	var tries := 3 if label=="outer void" else 1
	for num in tries:
		if num:
			app._caught()
			await _enter("回到最近的记录点")
			retries+=1
		var keeper = app.player
		var target: Vector3 = app.level.spawn if fallback else p
		_check(keeper.position.distance_to(target)<.08,label+"/first "+str(keeper.position))
		_check((app.ui._message.text.contains("入口"))==fallback,label+"/message")
		_check(app.stalker._spawn.distance_to(target)<.025,label+"/initial grace position")
		_check(keeper.crouched==low,label+"/height")
		if low:
			_check(is_equal_approx(keeper.camera.position.y,Keeper.LOW_EYE),label+"/eye")
		if not fallback:
			_check(is_equal_approx(keeper.rotation.y,YAW) and is_equal_approx(keeper.camera.rotation.x,PITCH),label+"/look")
		_check(not keeper.light_on and app.playing_time >= CLOCK and app.playing_time < CLOCK+1.,label+"/metadata")
		var state:Dictionary=app.mission.snapshot()
		_check(state.completed==memory.mission.completed and state.active==memory.mission.active,label+"/progress")
		if index==1:
			_check(app.world.gates.clinic_gate.visible!=opened,label+"/shutter")
		await _frames(139 if tries>1 else 20)
		_check(app.mode==Game.PLAY and keeper.is_on_floor() and app.chapter==index,label+"/stable")
		_check(Vector2(keeper.position.x-target.x,keeper.position.z-target.z).length()<.025,label+"/no depenetration")
		_check(baseline==_hashes() and memory==app.checkpoint,label+"/no writes")
		if fallback:
			returned+=1
		else:
			resumed+=1
	if low and label=="low opening":
		# Existing archive ramp: walk out into clear headroom, no forced
		# permanent crouch or input state inherited from the save.
		_key(KEY_W,true)
		await _frames(53)
		_key(KEY_W,false)
		await _frames(15)
		_check(not app.player.crouched and app.player.is_on_floor(),label+"/walk out")
		_check(_hashes()==baseline,label+"/exit untouched")


func _round_trip(label: String) -> void:
	var before: Vector3=app.player.position
	app._save(false)
	var files := _hashes()
	var saved: Dictionary=app.storage.checkpoint(5)
	_check(absf(saved.pose[1]-before.y-.015)<.0001,label+"/on-floor lift")
	app.checkpoint = saved
	app._decide("reload")
	await _frames(12)
	_check(app.mode==Game.PLAY and app.player.is_on_floor() and not app._pose_fallback,label+"/loaded")
	_check(app.player.position.distance_to(before)<.025,label+"/position drift "+str(app.player.position)+" from "+str(before))
	_check(_hashes()==files and app.checkpoint==saved,label+"/disk re-entry readonly")
	saved_steps+=1


func _survey(index: int) -> void:
	app._start(index)
	await _frames(12)
	var world = app.world
	var room: Dictionary=app.level
	var avatar = app.player
	var prior := _hashes()
	for id in room.probes:
		var p: Vector3=room.probes[id]
		_check(app._restore_pose([p.x,p.y,p.z,0.,0.]),"station "+str(index)+"/"+id+" at "+str(p))
		points+=1
	for gate in world.gates:
		var p: Vector3=world.gates[gate].position+Vector3.UP*.015
		_check(not app._restore_pose([p.x,p.y,p.z,0.,0.]),"closed "+gate)
		world.sync_state({"completed":[gate]})
		_check(app._restore_pose([p.x,p.y,p.z,0.,0.]),"open "+gate+" at "+str(p))
		world.sync_state(app.mission.snapshot())
		gates+=1
	var first := Vector3.INF
	for walk in room.walks:
		if walk.size()!=2 or absf(walk[0].y-walk[1].y)<1.:
			continue
		for t in [.01,.25,.5,.75,.99]:
			var feet: Vector3=walk[0].lerp(walk[1],t)+Vector3.UP*.12
			avatar.place(feet,0.)
			await _frames(14)
			if not _check(avatar.is_on_floor(),"ramp fixture "+str(feet)):
				continue
			var p: Vector3=avatar.position
			if first==Vector3.INF and t==.5:
				first=p
			_check(app._restore_pose([p.x,p.y+.015,p.z,0.,0.]),"ramp "+str(index)+"/"+str(t)+" at "+str(p))
			slopes+=1
	_check(_hashes()==prior,"survey does not persist")
	if first.is_finite():
		avatar.place(first+Vector3.UP*.02,0.)
		await _frames(10)
		await _round_trip("slope "+str(index))
	var cover: Vector3=room.probes.hide
	app.player.place(cover,0.)
	app.player.set_cover(true)
	await _frames(16)
	_check(app.player.crouched and app.player.is_on_floor(),"crouched cover fixture")
	await _round_trip("locker "+str(index))
	_check(not app.player.hidden_from_enemy,"cover not reactivated by restore")
	var light: Vector3=room.probes.save
	app.player.place(light,0.)
	await _frames(16)
	await _round_trip("lamp "+str(index))
	print("PHYSICAL chapter=",index," stations=",points," slopes=",slopes," open_close=",gates," disk=",saved_steps," errors=",errors)


func _run() -> void:
	if DisplayServer.get_name()!="headless":
		quit(2)
		return
	app=Game.new()
	app.isolated=true
	root.add_child(app)
	await process_frame
	if not _check(app.storage.directory.begins_with("user://qa/session_%d_"%OS.get_process_id())
			and app.checkpoint.is_empty() and _hashes().is_empty(),"isolated fresh profile"):
		quit(2)
		return
	print("QA_DIR ",ProjectSettings.globalize_path(app.storage.directory))
	app.options.story_mode=true
	await _chapter(0,Vector3(200,.015,200),true,"outer void")
	await _chapter(0,Vector3(3.6,.015,30),true,"rail center")
	await _chapter(0,Vector3(-22,.015,4),true,"shed wall")
	await _chapter(0,Vector3(0,32,30),true,"high air")
	await _chapter(0,Vector3(0,-.2,30),true,"under slab")
	await _chapter(0,Vector3(3.247,.015,30),false,"flush rail")
	await _chapter(0,Vector3(0,.2,30),false,"short drop")
	await _chapter(0,Vector3(0,0,30),false,"zero offset")
	await _chapter(1,Vector3(0,.015,-26),true,"closed shutter")
	await _chapter(1,Vector3(0,.015,-26),false,"opened shutter",true)
	await _chapter(2,Vector3(24,.015,16.5),false,"low opening",false,true)
	await _chapter(2,Vector3(24,.015,17.31),false,"bias ceiling",false,true)
	await _chapter(2,Vector3(24,.015,17.6),true,"below crouch space")
	await _chapter(3,Vector3(-500,4,-100),true,"retain pressure")
	await _chapter(4,Vector3(0,.015,0),true,"tower core")
	for chapter in 5:
		await _survey(chapter)
	app._home()
	await app._drain_audio()
	app.queue_free()
	await process_frame
	print("STILLWATER_RESTORE checks=",checks," accepted=",resumed," fallback=",returned,
			" reloads=",retries," stations=",points," slopes=",slopes," gates=",gates,
			" disk=",saved_steps," errors=",errors)
	quit(1 if errors else 0)

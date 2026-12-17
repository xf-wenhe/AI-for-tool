extends SceneTree
## Full-game regression for 借声栈道. In-process Godot keyboard events only.
## One QA-only checkpoint at entrance; no reposition until true restore.
## godot --headless --fixed-fps 60 --path . --script res://tests/world_crossing_live.gd
const Game := preload("res://scripts/game.gd")
const Bridge := preload("res://assets/world/reprise.gd")
const TRACE := "pump_trace"
const ORIGIN := Vector3(-18.53,0.04,1.5)

var game
var errors := 0
var steps := 0
var interactions := 0
var metres := 0.0
var alerts := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool,info: String) -> bool:
	checks += 1
	if not ok:
		errors += 1
		printerr("BRIDGE LIVE FAIL ",info)
	return ok


func _key(code: Key,down: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _wait_frames(n: int) -> void:
	for i in n:
		await physics_frame


func _serial() -> int:
	return int(game.storage._latest("checkpoint").get("serial",0))


func _contact(_weight: float) -> void:
	steps += 1
	if game.world.crossing.phase==Bridge.Run.SPOILED:
		alerts += 1


func _go(goal: Vector3,low := false) -> void:
	if errors:
		return
	var player = game.player
	var origin: Vector3 = player.position
	var last := origin
	_key(KEY_C,low)
	_key(KEY_W,true)
	var close := false
	for frame in 1400:
		var motion: Vector3 = goal-player.position
		motion.y = 0.0
		if motion.length()<=(0.135 if low else 0.31):
			close = true
			break
		player.rotation.y = atan2(-motion.x,-motion.z)
		await physics_frame
		var stride: float = last.distance_to(player.position)
		if not _check(stride<0.18 and game.mode=="play","unexpected relocation or stop"):
			break
		metres += stride
		last = player.position
	_key(KEY_W,false)
	await _wait_frames(16)
	_key(KEY_C,false)
	await _wait_frames(13)
	if not _check(close and player.position.distance_to(goal)<0.42,
			"blocked from %s to %s near %s" % [origin,goal,player.position]):
		return
	if game.world.crossing!=null:
		print("BRIDGE LIVE at=",player.position," low=",low," phase=",game.world.crossing.phase," count=",game.world.crossing.count," serial=",_serial())


func _use(id: String) -> void:
	if errors:
		return
	while Time.get_ticks_msec()-game._last_input<=210:
		await process_frame
	var p = game.player
	var to: Vector3 = game.level.targets[id]-p.camera.global_position
	p.rotation.y = atan2(-to.x,-to.z)
	p.camera.rotation.x = atan2(to.y,Vector2(to.x,to.z).length())
	p.scan()
	# While hidden the native scanner intentionally returns no world target.
	var leaving: bool = p.hidden_from_enemy and id=="hide_reprise" and p.target_id.is_empty()
	if not _check(p.target_id==id or leaving,"wanted %s, saw %s" % [id,p.target_id]):
		return
	var before: int = game._last_input
	_key(KEY_E,true)
	_key(KEY_E,false)
	_check(game._last_input>before,"E input ignored")
	interactions += 1
	if game.mode=="details":
		game._back()
	await _wait_frames(5)


func _run() -> void:
	game = Game.new()
	game.isolated = true
	root.add_child(game)
	await process_frame
	if not _check(game.storage.directory.begins_with("user://qa/session_") and game.checkpoint.is_empty(),"save namespace"):
		quit(1)
		return
	game.options.story_mode = true
	game._start(3,{"pose":[ORIGIN.x,ORIGIN.y,ORIGIN.z,PI/2,0.0],"lamp":false})
	await _wait_frames(12)
	if _check(game.mode=="play" and game.chapter==3 and game.stalker!=null,"enter pumps"):
		await _trial()
	print("BRIDGE LIVE checks=",checks," keys_E=",interactions," steps=",steps," metres=",snappedf(metres,0.1)," errors=",errors)
	game._home()
	await game._drain_audio()
	game.queue_free()
	await process_frame
	quit(0 if errors==0 else 1)


func _trial() -> void:
	game.player.footstep.connect(_contact)
	var bridge = game.world.crossing
	game._save(false)
	var first := _serial()
	var baseline: Dictionary = game.mission.snapshot().duplicate(true)
	var mark: Vector3 = game.level.probes[TRACE]
	_check(first>0 and bridge.phase==Bridge.Run.ARMED and not bridge.machinery,"east baseline")
	# Ordinary movement with machinery stopped must fail without a checkpoint.
	await _go(Vector3(-24.5,0,1.5))
	_check(alerts>0 and bridge.phase==Bridge.Run.SPOILED,"no alarm on audible footfall")
	await _go(Vector3(-24.5,0,-1.02))
	await _use("hide_reprise")
	_check(game.player.hidden_from_enemy,"alcove did not hide")
	await _wait_frames(45)
	await _use("hide_reprise")
	_check(not game.player.hidden_from_enemy,"alcove did not release")
	await _go(Vector3(-24.5,0,1.5))
	await _go(mark)
	_check(not game.world.guard_use(TRACE).is_empty(),"bad crossing reached reward")
	await _use(TRACE)
	_check(_serial()==first and game.mission.snapshot()==baseline,"failed E changed campaign")
	if errors:
		return
	# East reset, crouch through the three copper sections, then press E.
	await _go(ORIGIN)
	_check(bridge.phase==Bridge.Run.ARMED and bridge.count==0,"return reset")
	await _go(mark,true)
	_check(bridge.phase==Bridge.Run.LISTENABLE and bridge.count==3 and game.world.guard_use(TRACE)=="","no reward")
	_check(_serial()==first and game.mission.snapshot()==baseline,"changed checkpoint before pressing E")
	await _use(TRACE)
	var saved: Dictionary = game.storage.checkpoint(5)
	_check(_serial()==first+1 and TRACE in saved.mission.completed,"record checkpoint missing")
	_check(saved.mission.pressure==baseline.pressure and saved.mission.active==baseline.active,"pressure changed")
	_check(game.mission_status.journal.contains("湿鞋回放"),"journal not updated")
	if errors:
		return
	# Tear down game session then instantiate fresh scene from the real QA slot.
	game._start(3,saved)
	await _wait_frames(12)
	_check(game.world.crossing.phase==Bridge.Run.RECORDED and game.world.guard_use(TRACE)=="","restore lost memory")
	_check(game.player.position.distance_to(mark)<0.43 and game.mission_status.journal.contains("湿鞋回放"),"restore position/log")
	game.player.footstep.connect(_contact)
	await _go(Vector3(-14,0,1.5))
	_check(_serial()==first+1 and game.world.crossing.phase==Bridge.Run.RECORDED,"return overwrote record")
	_check(game.mission_status.target!="pump_trace","optional route became mandatory")

	# A previously solved recording must never consume a main valve, alter
	# pressure arithmetic or displace the normal objective on either bank.
	await _go(game.level.probes["pump_a"])
	await _use("pump_a")
	var pressure: Dictionary = game.mission.snapshot()
	_check(pressure.pressure==4 and pressure.machinery and TRACE in pressure.completed,"first valve after reward")
	await _go(Vector3(0,0,5.3))
	await _go(game.level.probes["pump_b"])
	await _use("pump_b")
	pressure = game.mission.snapshot()
	_check(pressure.pressure==7 and not pressure.cooled and TRACE in pressure.completed,"direct 4+3 after reward")
	_check(game.mission_status.target=="pump_exit" and _serial()==first+3,"normal main objective and saves")

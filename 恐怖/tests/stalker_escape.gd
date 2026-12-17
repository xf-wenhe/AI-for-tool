extends SceneTree
## Live in-engine chase, not a synthetic sensor trace. No system input, save or
## desktop access. Run with --headless --audio-driver Dummy --fixed-fps 60.
class Session:
	extends "res://scripts/game.gd"

	# Harness only replaces title bootstrap and disk persistence. All actual
	# gameplay, engine input, collision, locker ray, capture and audio are stock.
	func _ready() -> void:
		isolated = true
		process_mode = Node.PROCESS_MODE_ALWAYS
		Player.install_inputs()
		options = Storage.DEFAULTS.duplicate()
		ui = Interface.new()
		add_child(ui)
		audio = _module(SOUND)
		add_child(audio)
		audio.caption.connect(_caption)
		_start(1,{"pose":[9.01,.06,17.5,0.0,0.0]})

	func _save(_announce := true) -> void:
		push_error("unexpected save during encounter test")


var app: Session
var cues: Array[String] = []
var lines: Array[String] = []
var failed := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(condition: bool, note: String) -> void:
	checks += 1
	if not condition:
		failed += 1
		printerr("STALKER ESCAPE FAIL ",note," ",app.mode, " player=",app.player.position,
			" actor=",app.stalker.position," ",app.stalker.status()," cues=",cues," lines=",lines)


func _key(code: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _frames(count: int) -> void:
	for frame in count:
		await physics_frame


func _tap(code: Key) -> void:
	_key(code,true)
	await _frames(2)
	_key(code,false)
	await _frames(1)


func _run() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		quit(2)
		return
	app = Session.new()
	root.add_child(app)
	app.stalker.cue.connect(func(event): cues.append(event))
	app.audio.caption.connect(func(value): lines.append(value))
	await _frames(408)
	_check(app.mode == "play" and app.player.is_on_floor() and app.audio.valid(),"real clinic session")
	# Stage a reproducible encounter in the ward doorway. No position changes
	# by the test after this; both bodies move under their real controllers.
	app.stalker.position = Vector3(9.01,0.0,19.82)
	app.stalker.rotation.y = 0.0
	app.stalker.alert(app.player.position)
	await _frames(65)
	_check(app.stalker.status().mode == "warning" and "chase" in cues,"head start")
	await _tap(KEY_ESCAPE)
	var before: float = app.stalker.status().elapsed
	await _frames(72)
	_check(app.mode == "pause" and app.stalker.status().elapsed == before,"pause suspends warning")
	await _tap(KEY_ESCAPE)
	_key(KEY_SHIFT,true)
	_key(KEY_W,true)
	await _frames(31)
	await _tap(KEY_F)
	_check(not app.player.light_on and app.player.noise > .9,"lamp off while running")
	for i in 75:
		if app.player.position.z <= 10.1:
			break
		await physics_frame
	_key(KEY_W,false)
	_key(KEY_SHIFT,false)
	await _frames(9)
	_check(app.player.target_id == "hide_clinic_b" and app.player.position.z < 10.1,"physical locker interaction ray")
	_check(app.stalker.status().mode == "chase" and app.player.stamina < .90,"running gained separation")
	await _tap(KEY_E)
	await _frames(10)
	_check(app.player.hidden_from_enemy and app.player.crouched and app.player.noise == 0.0,"E enters silent cover")
	_check(app.stalker.status().mode == "search","searching last known location")
	await _frames(127)
	_check(cues.size() == 4 and cues[2].begins_with("echo_") and cues[3].begins_with("echo_"),"two copied actions")
	var copies := 0
	for caption in lines:
		if "柜外" in caption:
			copies += 1
	_check(copies == 1,"one caption, not two overlapping warnings")
	for i in 230:
		if "lost" in cues:
			break
		await physics_frame
	_check("lost" in cues and not lines.is_empty() and "渐远" in lines.back(),"retreat caption")
	_key(KEY_C,true)
	_key(KEY_S,true)
	await _frames(136)
	_key(KEY_S,false)
	_key(KEY_C,false)
	await _frames(12)
	_check(app.mode == "play" and not app.player.hidden_from_enemy and not app.player.light_on,
		"movement exits locker and preserves lamp state")
	_check(app.player.position.z > 13.1 and app.stalker.status().mode == "disengage",
		"crouch-walk away before pursuit is possible")
	print("STALKER ESCAPE checks=",checks," failed=",failed," cues=",cues," captions=",lines)
	await app._drain_audio()
	app.queue_free()
	# --fixed-fps is virtual time; the native Dummy mixer still runs on wall time.
	var retired := Time.get_ticks_msec() + 330
	while Time.get_ticks_msec() < retired:
		OS.delay_msec(5)
		await process_frame
	quit(0 if failed == 0 else 1)

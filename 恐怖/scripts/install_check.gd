extends Node

# Local integrity check for the shipped executable. Only runs on explicit request.
# Uses native input dispatch, the real title menu, physics, and an isolated save slot.
var app
var _failed := false
var _graphics := false
var _started := Time.get_ticks_msec()


func _process(_delta: float) -> void:
	if Time.get_ticks_msec() - _started > 70000 and not _failed:
		_fail("timeout")


func _phase(label: String) -> void:
	var item := {
		"stage": label, "ms": Time.get_ticks_msec(), "mode": app.mode,
		"chapter": -1 if app.practice else app.chapter, "frame": Engine.get_physics_frames()
	}
	if app.player:
		var p: Vector3 = app.player.global_position
		item.position = [snappedf(p.x, .01), snappedf(p.y, .01), snappedf(p.z, .01)]
		item.ray = app.player.target_id
		item.target = app.mission_status.get("target", "")
		item.crouch = app.player.crouched
	print("STILLWATER_PHASE ", JSON.stringify(item))


func _fail(reason: String) -> void:
	if _failed:
		return
	_failed = true
	push_error("STILLWATER_INSTALL_FAIL: " + reason)
	await app._drain_audio()
	get_tree().quit(2)


func _key(code: Key, pressed: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = pressed
	Input.parse_input_event(event)


func _tap(code: Key) -> void:
	_key(code, true)
	Input.flush_buffered_events()
	await get_tree().process_frame
	_key(code, false)
	Input.flush_buffered_events()
	await get_tree().process_frame


func _steps(count: int) -> void:
	for _i in count:
		await get_tree().physics_frame


func _snapshot(key: String) -> void:
	if not _graphics:
		return
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	if not image or image.is_empty() or image.save_png(app.storage.directory + key + ".png") != OK:
		_fail("viewport_readback/" + key)


func _ready_to_play(label: String, started: int) -> bool:
	# All headless checks use the same immediate, no-surface path as before.
	if not _graphics:
		return app.mode == "play"
	if app.session != null or app.mode != "loading":
		return false
	var card := 0
	var hidden := 0
	var draws := 0
	for _i in 64:
		await RenderingServer.frame_post_draw
		var now := Time.get_ticks_usec()
		if app.mode != "loading":
			if card == 0 or draws != app.Arrival.WARM_DRAWS or app.mode != "play":
				return false
			print("STILLWATER_ARRIVAL_FRAME ", JSON.stringify({"scene":label,
				"feedback_ms":(card-started)/1000., "scene_ms":(hidden-started)/1000.,
				"ready_ms":(now-started)/1000., "draws":draws}))
			return true
		if not app._arrival or not app._arrival.is_visible_in_tree() or not get_tree().paused:
			return false
		if card == 0:
			card = now
			if app.session:
				return false
			var image := get_viewport().get_texture().get_image()
			if not image or image.is_empty() or image.save_png(app.storage.directory + label + "-card.png") != OK:
				return false
		if app.player:
			if app.player.can_process() or app.audio.can_process():
				return false
			draws += 1
			if hidden == 0:
				hidden = now
	return false


func run(application, full := true) -> void:
	app = application
	process_mode = Node.PROCESS_MODE_ALWAYS
	if not app.isolated or not app.storage.directory.begins_with("user://qa/session_"):
		_fail("save isolation")
		return
	_graphics = DisplayServer.get_name() != "headless"
	print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(app.storage.directory))
	await get_tree().process_frame
	if app.mode != "home" or not app.checkpoint.is_empty() or not app.ui._focus:
		_fail("title menu")
		return
	_phase("title")
	if OS.get_cmdline_user_args().has("--check-menu-focus"):
		var focus = app._module("res://scripts/menu_focus_check.gd")
		if not focus or _graphics or not full:
			_fail("menu focus preflight")
			return
		var steady: bool = await focus.run(app,_phase)
		if not steady:
			_fail("menu focus")
			return
	if OS.get_cmdline_user_args().has("--check-bindings"):
		var keyboard = app._module("res://scripts/input_binding_check.gd")
		if not keyboard or _graphics or not full:
			_fail("binding preflight")
			return
		add_child(keyboard)
		var rebound: bool = await keyboard.run(app,_phase)
		keyboard.queue_free()
		if not rebound:
			_fail("bindings")
			return
	if OS.get_cmdline_user_args().has("--check-save-recovery"):
		var trial = app._module("res://scripts/recovery_check.gd")
		if not trial or _graphics or not full:
			_fail("recovery preflight")
			return
		add_child(trial)
		var recovered: bool = await trial.run(app, _phase)
		trial.queue_free()
		if not recovered:
			_fail("save recovery")
			return
	if OS.get_cmdline_user_args().has("--check-watch"):
		var watch = app._module("res://scripts/watch_install_check.gd")
		if not watch:
			_fail("watch module missing")
			return
		add_child(watch)
		var verified: bool = await watch.run(app, _phase)
		watch.queue_free()
		if not verified:
			_fail("watch")
			return
	await _snapshot("01-title")
	app._decide("options")
	app._option_changed("look", 1.25)
	app._option_changed("reduced_motion", true)
	await get_tree().process_frame
	_phase("options")
	await _snapshot("02-options")
	await _tap(KEY_ESCAPE)
	if app.mode != "home" or app.storage.preferences().look != 1.25:
		_fail("options round trip")
		return
	var started := Time.get_ticks_usec()
	app._decide("drill")
	if _graphics and not await _ready_to_play("practice", started):
		_fail("rehearsal loading")
		return
	await _steps(9)
	if not app.player or not app.player.is_on_floor():
		_fail("rehearsal collision")
		return
	var spawn: Vector3 = app.player.global_position
	_phase("practice/spawn")
	await _snapshot("03-drill")
	_key(KEY_W, true)
	await _steps(24)
	_key(KEY_W, false)
	await _steps(10)
	if app.player.global_position.z >= spawn.z - .8 or app.player.target_id != "panel":
		_fail("walking / interaction ray: " + str(app.player.target_id))
		return
	_phase("practice/panel")
	await _tap(KEY_E)
	if not app.mission.snapshot().completed.has("panel"):
		_fail("interact %s %s %s %s" % [app.mode, app._last_input, app.player.target_id, app.mission.snapshot()])
		return
	await _tap(KEY_F)
	if app.player.light_on:
		_fail("lamp")
		return
	await _tap(KEY_J)
	if app.mode != "details" or not get_tree().paused:
		_fail("journal pause")
		return
	_phase("practice/log")
	await _snapshot("04-log")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	if app.mode != "pause" or not get_tree().paused:
		_fail("pause")
		return
	await _tap(KEY_ESCAPE)
	_key(KEY_C, true)
	await _steps(12)
	if not app.player.crouched or get_tree().paused:
		_fail("crouch / resume")
		return
	_key(KEY_C, false)
	await _steps(4)
	if app.player.crouched:
		_fail("uncrouch")
		return
	if OS.get_cmdline_user_args().has("--walk-practice"):
		var course = load("res://scripts/practice_route.gd").new()
		var passed: bool = await course.run(app, _phase)
		course.release()
		if not passed:
			_fail("continuous rehearsal walk")
			return
		await _snapshot("04b-practice-exit")
	app._home()
	if not app.storage.checkpoint(5).is_empty():
		_fail("rehearsal affected campaign save")
		return
	print("STILLWATER_PRACTICE_OK")
	if OS.get_cmdline_user_args().has("--check-pad"):
		var controls = load("res://scripts/controller_check.gd").new()
		if not await controls.run(app, _phase):
			_fail("synthetic controller test")
			return
	if full:
		for path in [app.WORLD, app.MISSION, app.ENEMY, app.SOUND, "res://assets/world/dock.gd",
				"res://assets/world/clinic.gd", "res://assets/world/archive.gd", "res://assets/world/pumps.gd", "res://assets/world/tower.gd"]:
			if not ResourceLoader.exists(path):
				_fail("resource missing: " + path)
				return
		started = Time.get_ticks_usec()
		app._decide("new")
		if _graphics and not await _ready_to_play("campaign", started):
			_fail("campaign loading")
			return
		await _steps(24)
		if app.mode != "play" or not app.player or not app.player.is_on_floor():
			_fail("campaign spawn")
			return
		if not app.audio or not app.audio.has_method("valid") or not app.audio.valid() or not app.stalker or app.mission_status.get("objective", "").is_empty():
			_fail("campaign modules")
			return
		_phase("campaign/spawn")
		await _snapshot("05-dock")
		if app.storage.checkpoint(5).is_empty():
			_fail("first checkpoint")
			return
		var before: Vector3 = app.player.global_position
		app._save()
		app._save()
		app._home()
		app.checkpoint = app.storage.checkpoint(5)
		started = Time.get_ticks_usec()
		app._decide("continue")
		if _graphics and not await _ready_to_play("resume", started):
			_fail("continue loading")
			return
		await _steps(20)
		if app.mode != "play" or not app.player or app.player.global_position.distance_to(before) > .26:
			_fail("campaign checkpoint round trip")
			return
		_phase("campaign/reload")
		app._home()
		await get_tree().process_frame
	if not _failed:
		await app._drain_audio()
		_phase("audio/drained")
		if full:
			print("STILLWATER_INSTALL_OK")
		get_tree().quit()

extends SceneTree

# Hardware-independent control, door clearance, settings and recovery cases.
var app
var failures := []
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, note: String) -> void:
	checks += 1
	if not ok:
		failures.append(note)
		printerr("CORE_FAIL: ", note)


func _ticks(count: int) -> void:
	for _i in count:
		await physics_frame


func _key(code: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _press(code: Key) -> void:
	_key(code, true)
	await process_frame
	_key(code, false)
	await process_frame


func _run() -> void:
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await process_frame
	var slot = app.storage
	if not slot.directory.begins_with("user://qa/session_"):
		quit(2)
		return
	print("CORE_QA=", ProjectSettings.globalize_path(slot.directory))
	_check(app.mode == "home" and not paused, "initial home")
	_check(app.audio and app.audio.valid(), "audio clips")
	_check(app.storage.save_preferences({"fov": 9., "look": 123., "volume": -22.}), "preferences writable")
	var normalized: Dictionary = slot.preferences()
	_check(normalized.fov == 62. and normalized.look == 3. and normalized.volume == 0., "bounds")
	_check(not normalized.night_mode and normalized.imitations, "old preferences keep audio and imitation defaults")
	_check(not normalized.deep_watch, "legacy options never increase difficulty")
	app._decide("options")
	await process_frame
	var keys := ["subtitles", "invert", "reduced_motion", "wayfinder", "high_contrast", "fullscreen", "story_mode", "performance", "night_mode", "imitations", "deep_watch", "toggle_crouch"]
	var toggles: Array = app.ui._page.find_children("*", "Button", true, false)
	var index := 0
	for toggle in toggles:
		if not toggle.toggle_mode:
			continue
		var key: String = keys[index]
		var before = app.options[key]
		toggle.button_pressed = not before
		_check(app.options[key] != before, "toggle " + key)
		index += 1
	_check(index == keys.size(), "all accessibility toggles")
	await _press(KEY_ESCAPE)
	_check(app.mode == "home" and slot.preferences().performance, "options persist on escape")
	_check(slot.preferences().night_mode and not slot.preferences().imitations, "sound options saved independently")
	_check(slot.preferences().deep_watch and slot.preferences().story_mode, "story supersedes saved challenge")
	_check(not normalized.toggle_crouch and slot.preferences().toggle_crouch, "legacy hold and opt-in toggle")
	app._option_changed("toggle_crouch",false) # retain the original hold-through-door case
	app._decide("drill")
	await _ticks(8)
	var player = app.player
	_check(root.msaa_3d == Viewport.MSAA_DISABLED and not player.torch.shadow_enabled, "performance mode")
	_check(absf(player.camera.fov - app.options.fov) < .01, "field of view")
	var yaw: float = player.rotation.y
	_key(KEY_RIGHT, true)
	await _ticks(8)
	_key(KEY_RIGHT, false)
	_check(player.rotation.y < yaw, "arrow look")
	player.aim(Vector2(.0, 6.0))
	_check(is_equal_approx(player.camera.rotation.x, 1.46), "invert and clamp pitch")
	player.place(Vector3(.0, .05, -1.52), 0.)
	await _ticks(5)
	_key(KEY_W, true)
	await _ticks(33)
	_check(player.global_position.z > -2.57 and player.global_position.z < -2.2, "cannot walk through lintel")
	_key(KEY_C, true)
	await _ticks(17)
	_key(KEY_W, false)
	await _ticks(4)
	_key(KEY_C, false)
	await _ticks(4)
	_check(player.global_position.z < -2.72 and player.crouched, "low ceiling prevents standing")
	_key(KEY_W, true)
	await _ticks(38)
	_key(KEY_W, false)
	await _ticks(9)
	_check(player.global_position.z < -3.73 and not player.crouched, "clears passage and stands")
	var still: Vector3 = player.global_position
	await _press(KEY_ESCAPE)
	_key(KEY_W, true)
	await _ticks(14)
	_key(KEY_W, false)
	_check(paused and player.global_position.is_equal_approx(still), "pause stops physics")
	await _press(KEY_ESCAPE)
	var hide: Vector3 = app.level.probes.hide
	player.place(hide, 0.)
	await _ticks(7)
	_check(player.target_id == "hide", "hide station ray")
	await _press(KEY_E)
	await _ticks(7)
	_check(player.hidden_from_enemy and not player.light_on and player.noise == 0., "cover state")
	await _ticks(23)
	_key(KEY_W, true)
	await _ticks(4)
	_key(KEY_W, false)
	_check(not player.hidden_from_enemy and player.light_on, "restore lamp after cover")
	for item in ["panel", "bell1", "bell2", "bell3", "bell1", "exit"]:
		var at: Vector3 = app.level.probes[item]
		player.place(at, 0., -.18)
		await _ticks(4)
		_check(player.target_id == item, "reach " + item)
		app._use()
		if item == "bell1" and app.mode != "ending":
			_check(app.mission.snapshot().completed.size() in [1, 4], "wrong chime reset")
	_check(app.mode == "ending", "practice victory")
	app._home()
	_check(slot.checkpoint(5).is_empty(), "no rehearsal checkpoint leak")
	for n in 3:
		_check(slot.save_checkpoint({"chapter": n, "mission": {"completed": ["fixture"]}}), "write generation %s" % n)
	_check(slot.checkpoint(5).chapter == 2, "latest save")
	# Simulated interrupted write confined to this process's per-run test directory.
	var corrupt := FileAccess.open(slot._path("checkpoint", 1), FileAccess.WRITE)
	corrupt.store_string("{")
	corrupt.close()
	_check(slot.checkpoint(5).chapter == 1, "recover from truncated newest checkpoint")
	_check(slot.save_checkpoint({"chapter": 3, "mission": {}}) and slot.checkpoint(5).chapter == 3, "write after recovery")
	_check(slot.checkpoint(2).chapter == 1, "skip unsupported newest without hiding older chapter")
	_check(slot.checkpoint(1).is_empty(), "reject both outside chapter range")
	_check(not app._pose_valid([0., INF, .0, 1., .2]), "invalid pose guard")
	_check(not app._pose_valid([0., "1", .0, 1., .2]), "pose type guard")
	await app._drain_audio()
	print("STILLWATER_CORE_REGRESSION checks=", checks, " errors=", failures.size())
	quit(0 if failures.is_empty() else 1)

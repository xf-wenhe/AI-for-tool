extends Node
## QA-only, launched explicitly via -- --walk-campaign [--witness | --air].
## No pose assignments, player controller calls, clock edits, collisions bypassed,
## hidden progression writes, pre-built checkpoints, menu callbacks or chapter jumps.
## Run at 60 fixed FPS for faster-than-real-time simulation; game physics unchanged.
const WITNESS := [
	["dock_log", "dock_key", "dock_power", "dock_radio", "dock_radio", "dock_key", "dock_radio", "dock_exit"],
	["clinic_sign", "clinic_a", "clinic_b", "clinic_c", "clinic_help", "clinic_gate",
		"clinic_gate", "clinic_a", "clinic_gate", "clinic_exit"],
	["archive_echo", "archive_log", "archive_a", "archive_c", "archive_b", "archive_deck",
		"archive_deck", "archive_c", "archive_deck", "archive_exit"],
	["pump_link", "pump_link", "pump_a", "pump_c", "pump_link", "pump_a",
		"pump_cool", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_log", "tower_log", "tower_signal",
		"tower_signal", "tower_signal", "tower_exit"]
]
const LIMIT_PER_LEG := 8400
const MOTION := [KEY_W, KEY_A, KEY_S, KEY_D, KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN, KEY_SHIFT, KEY_C]
var game
var witness := false
var air := false
var normal := false
var failed := false
var _held := {}
var _spawn_chapter := -1
var _prior := Vector3.ZERO
var _distance := 0.
var _peak := 0.
var _steps := 0
var _actions := 0
var _downs := 0
var _footfalls := 0
var _checks := 0
var _cue_log := {}
var _run_until := 0
var _last_e := -1000
var _start_ms := 0
var _action := ""


func _fail(reason: String) -> bool:
	if not failed:
		failed = true
		_phase("failure", {"reason": reason, "goal": _action})
		push_error("STILLWATER_WALK_FAIL " + reason)
	return false


func _phase(stage: String, extra: Dictionary = {}) -> void:
	var p := Vector3.ZERO
	var ray := ""
	if is_instance_valid(game.player):
		p = game.player.global_position
		ray = game.player.target_id
	var packet := {
		"stage": stage, "chapter": game.chapter, "frame": Engine.get_physics_frames(),
		"ms": Time.get_ticks_msec(), "position": [snappedf(p.x, .01), snappedf(p.y, .01), snappedf(p.z, .01)],
		"mode": game.mode, "target": game.mission_status.get("target", ""), "ray": ray,
		"metres": snappedf(_distance, .01), "actions": _actions
	}
	packet.merge(extra, true)
	print("STILLWATER_PHASE ", JSON.stringify(packet))


func _physics_process(_delta: float) -> void:
	if failed or not is_instance_valid(game) or game.mode != "play" or not is_instance_valid(game.player):
		return
	var p: Vector3 = game.player.global_position
	if game.chapter != _spawn_chapter:
		if game.chapter != _spawn_chapter + 1 or p.distance_to(game.level.spawn) > .36:
			_fail("unexpected chapter spawn")
			return
		_spawn_chapter = game.chapter
		_run_until = 0
		_prior = p
		game.player.footstep.connect(_footstep)
		if game.stalker and game.stalker.has_signal("cue"):
			game.stalker.cue.connect(_cue)
		_phase("spawn", {"objective": game.mission_status.objective})
	var stride := p.distance_to(_prior)
	_prior = p
	_distance += stride
	_peak = maxf(_peak, stride)
	_steps += 1
	if stride > .32:
		_fail("discontinuous movement %.3fm per physics tick" % stride)


func _footstep(_weight: float) -> void:
	_footfalls += 1


func _cue(event: String) -> void:
	_cue_log[event] = int(_cue_log.get(event, 0)) + 1
	if normal:
		if event in ["listen", "chase"]:
			_run_until = _steps + 390
		elif event == "lost":
			_run_until = 0
		_phase("heard", {"sound": event, "goal": _action})


func _key(code: Key, down: bool) -> void:
	if _held.get(code, false) == down:
		return
	_held[code] = down
	var key := InputEventKey.new()
	key.physical_keycode = code
	key.keycode = code
	key.pressed = down
	Input.parse_input_event(key)
	Input.flush_buffered_events()
	if down:
		_downs += 1


func _release() -> void:
	for key in MOTION:
		_key(key, false)


func _tap(code: Key) -> void:
	_key(code, true)
	await get_tree().process_frame
	_key(code, false)
	await get_tree().process_frame


func _menu(label: String) -> bool:
	await get_tree().process_frame
	for item in game.ui.find_children("*", "Button", true, false):
		if item.is_visible_in_tree() and item.text.contains(label) and not item.disabled:
			item.grab_focus()
			await _tap(KEY_ENTER)
			return true
	return _fail("button unavailable: " + label)


func _wait_for_playable_arrival() -> void:
	# This QA driver also records real engine frames in a hidden native window.
	# Wait for the normal loading cover to retire; no player input or scene edits.
	var deadline := Time.get_ticks_msec() + 15000
	while game.mode == "loading" and Time.get_ticks_msec() < deadline:
		await get_tree().process_frame


func _prepare() -> bool:
	if not game.isolated or not game.storage.directory.begins_with("user://qa/session_") or not game.checkpoint.is_empty():
		return _fail("QA must use isolated fresh save data")
	print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(game.storage.directory))
	await get_tree().process_frame
	if game.mode != "home":
		return _fail("title menu missing")
	_phase("home", {"witness": witness, "normal": normal, "air": air})
	if not normal:
		if not await _menu("设置与辅助功能"):
			return false
		if game.mode != "settings":
			return _fail("settings did not open")
		if not game.options.story_mode and not await _menu("剧情模式"):
			return false
		await _tap(KEY_ESCAPE)
		if game.mode != "home" or not game.storage.preferences().story_mode:
			return _fail("story mode selection failed")
	if not await _menu("开始新故事"):
		return false
	for frame in range(8):
		await get_tree().physics_frame
	await _wait_for_playable_arrival()
	if game.mode != "play" or game.chapter != 0 or game.practice:
		return _fail("failed to start campaign")
	return true


func _steer(toward: Vector3, travel: bool) -> void:
	var yaw := atan2(-toward.x, -toward.z)
	var pitch := 0. if travel else atan2(toward.y, Vector2(toward.x, toward.z).length())
	var turn := wrapf(yaw - float(game.player.rotation.y), -PI, PI)
	var tilt := pitch - float(game.player.camera.rotation.x)
	var threshold := .017
	_key(KEY_LEFT, turn > threshold)
	_key(KEY_RIGHT, turn < -threshold)
	_key(KEY_UP, tilt > threshold)
	_key(KEY_DOWN, tilt < -threshold)
	# Keep moving through the tower landing if a pursuit starts on the stair.
	# A/D strafe while turning; otherwise stop before each sharp bend.
	var evade: bool = normal and game.chapter == 4 and _steps < _run_until and travel
	var sector := roundi(turn * 4. / PI)
	if normal and game.chapter > 0:
		_key(KEY_C, _steps >= _run_until and travel)
		_key(KEY_SHIFT, _steps < _run_until and travel)
	_key(KEY_A, evade and sector >= 1 and sector <= 3)
	_key(KEY_D, evade and sector <= -1 and sector >= -3)
	_key(KEY_S, evade and absi(sector) >= 3)
	_key(KEY_W, absi(sector) <= 1 if evade else travel and absf(turn) < .095)


func _approach(id: String) -> bool:
	var avatar = game.player
	if id not in game.level.probes or id not in game.level.targets:
		return _fail("world missing objective " + id)
	var probe: Vector3 = game.level.probes[id]
	var target: Vector3 = game.level.targets[id]
	var last: Vector3 = avatar.global_position
	var previous := Vector3.INF
	for tick in range(LIMIT_PER_LEG):
		await get_tree().physics_frame
		if failed:
			return false
		if game.mode != "play":
			return _fail("lost control during walk to %s (%s)" % [id, game.mode])
		var p: Vector3 = avatar.global_position
		var marker: Vector3 = game.world.waypoint_for(p, id)
		if tick > 0 and tick % 420 == 0:
			if last.distance_to(p) < .47:
				return _fail("blocked on %s at %s, marker %s, probe %s, ray %s" % [id, p, marker, probe, avatar.target_id])
			last = p
		var close := p.distance_to(probe) < .86
		if close:
			var ray: Vector3 = target - avatar.camera.global_position
			if previous.distance_to(p) < .003 and avatar.target_id == id:
				_release()
				_phase("aim", {"goal": id, "ticks": tick})
				return true
			_steer(ray, false)
		else:
			_steer(marker - p, true)
		previous = p
	return _fail("leg exceeds physics budget at " + id)


func _activate(id: String) -> bool:
	var level: int = game.chapter
	while Time.get_ticks_msec() - _last_e < 210:
		# The game's use debounce is wall-clock based, even under --fixed-fps.
		OS.delay_msec(2)
		await get_tree().process_frame
	if game.mode != "play" or game.player.target_id != id:
		return _fail("lost aim on " + id)
	var before: Dictionary = game.mission.snapshot()
	_last_e = Time.get_ticks_msec()
	await _tap(KEY_E)
	_actions += 1
	if game.mode == "details":
		await _tap(KEY_ESCAPE)
	if id == "tower_exit":
		if game.mode != "ending":
			return _fail("no ending after final decision")
		var final_save: Dictionary = game.storage.checkpoint(5)
		if "tower_exit" in final_save.mission.completed:
			return _fail("terminal state overwrote replay slot")
		return true
	if id.ends_with("_exit"):
		await _wait_for_playable_arrival()
	if game.mode != "play":
		return _fail("unexpected mode after E: %s" % game.mode)
	var after: Dictionary = game.mission.snapshot()
	if after == before:
		return _fail("no change after E: " + id)
	if id.ends_with("_exit") and game.chapter != level + 1:
		return _fail("chapter did not advance at " + id)
	var disk: Dictionary = game.storage.checkpoint(5)
	if disk.get("chapter") != game.chapter or disk.mission != JSON.parse_string(JSON.stringify(after)):
		return _fail("not saved after " + id)
	_checks += 1
	_phase("interaction", {"id": id, "old_chapter": level, "reading": after.last, "objective": game.mission_status.objective})
	return true


func _take_cover(id: String) -> bool:
	# Optional ordinary-difficulty tactic, not an invulnerability flag: aim at
	# a real locker, enter with E, listen for retreat and exit with E.
	if not await _approach(id):
		return false
	while Time.get_ticks_msec() - _last_e < 210:
		OS.delay_msec(2)
		await get_tree().process_frame
	if game.mode != "play" or game.player.target_id != id:
		return _fail("lost aim on cover " + id)
	_last_e = Time.get_ticks_msec()
	await _tap(KEY_E)
	if not game.player.hidden_from_enemy:
		return _fail("locker entry rejected " + id)
	_phase("cover", {"id": id})
	var heard: int = _cue_log.get("lost", 0)
	for count in range(900):
		await get_tree().physics_frame
		if count > 120 and _cue_log.get("lost", 0) > heard:
			break
	if game.mode != "play" or not game.player.hidden_from_enemy:
		return _fail("lost cover before exit " + id)
	while Time.get_ticks_msec() - _last_e < 210:
		OS.delay_msec(2)
		await get_tree().process_frame
	_last_e = Time.get_ticks_msec()
	await _tap(KEY_E)
	_phase("exit_cover", {"id": id})
	# The retreat cue is the opportunity to cross the next exposed flight.
	_run_until = _steps + 390
	if game.player.hidden_from_enemy:
		return _fail("locker exit rejected " + id)
	return true


func _play() -> bool:
	if not await _prepare():
		return false
	for chapter in range(5):
		var distance := _distance
		var start := _steps
		var count := 0
		if game.chapter != chapter or game.stalker == null:
			return _fail("missing campaign chapter " + str(chapter))
		if game.player.light_on:
			await _tap(KEY_F)
		if game.player.light_on:
			return _fail("lamp input not applied")
		while game.chapter == chapter and game.mode == "play":
			if count >= 20 or (witness and count >= WITNESS[chapter].size()):
				return _fail("unexpected progression loop " + str(chapter))
			_action = WITNESS[chapter][count] if witness else game.mission_status.target
			if normal and not witness and chapter == 0 and count == 0:
				_action = "dock_log" # Read the real maintenance slip before calling.
			if normal and not witness and _action == "archive_a" and "archive_log" not in game.mission.snapshot().completed:
				_action = "archive_log" # Earn the wet tunnel bypass after leaving the high stacks.
			if air and _action == "tower_exit" and game.mission.snapshot().channel == "seal":
				_action = "tower_signal"
			if normal and _action == "tower_signal" and "tower_signal" not in game.mission.snapshot().completed:
				if not await _take_cover("hide_tower_4"):
					return false
			if not await _approach(_action):
				return false
			if not await _activate(_action):
				return false
			count += 1
		if witness and count != WITNESS[chapter].size():
			return _fail("skipped optional stage " + str(chapter))
		_phase("chapter_pass", {"completed_chapter": chapter, "legs": count, "chapter_metres": snappedf(_distance-distance,.01),
			"chapter_ticks": _steps-start})
	if game.mode != "ending" or _spawn_chapter != 4:
		return _fail("incomplete campaign")
	var state: Dictionary = game.mission.snapshot()
	var ending: String = game.mission_status.ending
	if witness:
		if ending != "第七个名字" or not state.echoes.mixed or not state.rescued or state.route != "cooled" or "archive_echo" not in state.completed:
			return _fail("missing optional decisions")
		if not game.mission_status.ending_text.contains("第八下"):
			return _fail("hidden epilogue missing")
	elif ending != ("所有船只请回答" if air else "没有回音的海") or state.echoes.mixed or state.rescued or state.route != "direct":
		return _fail("regular route failed")
	if _distance < 500. or _peak > .32 or _footfalls < 250:
		return _fail("continuous walking counters failed")
	_phase("ending", {"name": ending, "channel": state.channel, "recovered": state.echoes.samples.size(),
		"rescued": state.rescued, "pump": state.route, "footfalls": _footfalls, "key_downs": _downs,
		"peak_metres_per_tick": snappedf(_peak,.001), "saved": _checks, "enemy_cues": _cue_log,
		"physics_ticks": _steps, "play_seconds": snappedf(game.playing_time,.01), "wall_ms": Time.get_ticks_msec()-_start_ms})
	return true


func run(application) -> void:
	game = application
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_physics_priority = 100
	witness = OS.get_cmdline_user_args().has("--witness")
	normal = OS.get_cmdline_user_args().has("--normal-watch")
	air = not witness and OS.get_cmdline_user_args().has("--air")
	_start_ms = Time.get_ticks_msec()
	var replay := OS.get_cmdline_user_args().has("--replay-roundtrip")
	var ferry := OS.get_cmdline_user_args().has("--ferry-after-clear")
	var echo_test := OS.get_cmdline_user_args().has("--echo-after-clear")
	var well_test := OS.get_cmdline_user_args().has("--blindwell-after-clear")
	var post_credit := ferry or echo_test or well_test
	var ok := false
	if int(ferry) + int(replay) + int(echo_test) + int(well_test) > 1:
		_fail("choose a single post-credits flow")
	elif post_credit and (not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id())):
		_fail("post-credits diagnostic requires an isolated run")
	else:
		ok = await _play()
	_release()
	if ok and not failed and replay:
		# End the primary route's movement counters before deliberate menu-level
		# transitions. Player/world physics and the game's own input stay active.
		set_physics_process(false)
		var script = load("res://scripts/roundtrip_check.gd")
		if script and script.can_instantiate():
			var verifier = script.new()
			ok = await verifier.run(game)
		else:
			ok = _fail("post-credits verifier unavailable")
	if ok and not failed and post_credit:
		set_physics_process(false)
		var check_path := "res://scripts/echo_after_clear.gd" if echo_test else "res://scripts/ferry_after_clear.gd"
		var script = load("res://scripts/blindwell_after_clear.gd" if well_test else check_path)
		if script and script.can_instantiate():
			var crossing = script.new()
			add_child(crossing)
			ok = await crossing.verify(game)
		else:
			ok = _fail("room verifier unavailable")
	await game._drain_audio()
	if ok and not failed:
		print("STILLWATER_WALK_OK route=", "witness" if witness else ("air" if air else "guide"), " difficulty=", "normal" if normal else "story")
	get_tree().quit(0 if ok and not failed else 2)

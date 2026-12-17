extends SceneTree
## Game-level mission test for title/continue, camera-ray interactions, real save
## slots (isolated QA namespace), world changes, respawn and replays.
## Station probes fast-forward movement. tests/world_routes.gd checks traversal.
## godot --headless --path . --script res://tests/mission_integration.gd
## Append -- --real-input for paced E keypresses dispatched via Godot Input.

const Game := preload("res://scripts/game.gd")
const ENDINGS := ["没有回音的海", "所有船只请回答", "第七个名字"]
const CIRCUIT := [
	["dock_log", "dock_key", "dock_power", "dock_radio", "dock_radio", "dock_key", "dock_radio", "dock_exit"],
	["clinic_sign", "clinic_a", "clinic_b", "clinic_c", "clinic_help", "clinic_gate", "clinic_gate", "clinic_a", "clinic_gate", "clinic_exit"],
	["archive_echo", "archive_log", "archive_a", "archive_c", "archive_b", "archive_deck", "archive_deck", "archive_c", "archive_deck", "archive_exit"],
	["pump_link", "pump_link", "pump_a", "pump_c", "pump_link", "pump_a", "pump_cool", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_log", "tower_log", "tower_signal"]
]

var game
var paced := OS.get_cmdline_user_args().has("--real-input")
var failed := false
var probes := 0
var writes := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(value: bool, detail: String) -> bool:
	checks += 1
	if not value:
		failed = true
		push_error("MISSION_INTEGRATION_FAIL " + detail)
	return value


func _settle(frames := 3) -> void:
	for step in range(frames):
		await physics_frame


func _run() -> void:
	game = Game.new()
	game.isolated = true
	root.add_child(game)
	await process_frame
	if not _check(game.storage.directory.begins_with("user://qa/session_") and game.checkpoint.is_empty(), "save isolation"):
		quit(1)
		return
	game._decide("new")
	await _settle()
	if _check(game.mode == "play" and game.chapter == 0 and game.mission != null, "new campaign"):
		await _optional_route()
	if not failed:
		await _other_route()
	print("MISSION_INTEGRATION checks=%d station_rays=%d saved=%d status=%s" % [checks, probes, writes, "FAIL" if failed else "PASS"])
	game._home()
	await game._drain_audio()
	game.queue_free()
	await process_frame
	quit(1 if failed else 0)


func _verify_fixture_state() -> bool:
	var progress: Dictionary = game.mission.snapshot()
	for id in game.world.gates:
		var barrier: StaticBody3D = game.world.gates[id]
		var open: bool = id in progress.completed or id in progress.active
		if not _check(barrier.visible != open and (barrier.collision_layer == 0) == open, "gate state " + id):
			return false
	for id in game.mission.spec(game.chapter).ids:
		if not _check(id in game.level.targets and id in game.level.probes, "missing fixture " + id):
			return false
	return _check(game.mission_status.target in game.level.targets, "invalid objective marker")


func _use(id: String, expect_save := true) -> bool:
	if paced:
		await _settle(2)
		while Time.get_ticks_msec() - game._last_input <= 205:
			await process_frame
	if not _check(game.mode == "play" and id in game.level.probes, "wrong scene or missing probe %s / %s" % [game.mode, id]):
		return false
	var player = game.player
	var eye: Vector3 = game.level.probes[id] + Vector3.UP * player.EYE
	var to: Vector3 = game.level.targets[id] - eye
	player.place(game.level.probes[id], atan2(-to.x, -to.z), atan2(to.y, Vector2(to.x, to.z).length()))
	player.scan()
	if not _check(player.target_id == id, "ray wanted %s got %s" % [id, player.target_id]):
		return false
	probes += 1
	var before: int = game.chapter
	if paced:
		var previous: int = game._last_input
		for down in [true, false]:
			var key := InputEventKey.new()
			key.physical_keycode = KEY_E
			key.keycode = KEY_E
			key.pressed = down
			Input.parse_input_event(key)
			Input.flush_buffered_events()
		if not _check(game._last_input > previous, "E input not delivered: " + id):
			return false
	else:
		game._use()
	if not id.ends_with("_exit") and game.mission.snapshot().echoes.listening and id not in ["pump_a", "pump_b", "pump_c", "pump_cool"]:
		var receiver: AudioStreamPlayer = game.audio._receiver if game.audio.has_method("play_pattern") else game.mission._receiver
		if not _check(receiver != null and receiver.playing and receiver.bus == game.audio._bus, "unrouted sample " + id):
			return false
		if not _check(receiver.stream.get_length() > 1.6 and game.mission_status.journal.contains("原拍"), "no audible/transcribed pattern " + id):
			return false
	if game.mode == "details":
		game._back()
	if id == "tower_exit":
		if not _check(game.mode == "ending", "did not enter ending view"):
			return false
		var pending: Dictionary = game.storage.checkpoint(5)
		return _check("tower_exit" not in pending.mission.completed, "terminal state overwrote replay slot")
	if not _check(game.mode == "play", "unexpected mode after %s: %s" % [id, game.mode]):
		return false
	if id.ends_with("_exit") and not _check(game.chapter == before + 1, "no transition from " + id):
		return false
	if not _verify_fixture_state():
		return false
	if expect_save:
		var on_disk: Dictionary = game.storage.checkpoint(5)
		if not _check(on_disk.get("chapter") == game.chapter, "wrong saved chapter at " + id):
			return false
		if not _check(on_disk.mission == JSON.parse_string(JSON.stringify(game.mission.snapshot())), "wrong saved state at %s: %s vs %s" % [id, on_disk.mission, game.mission.snapshot()]):
			return false
		writes += 1
	return true


func _reload(failure: bool) -> bool:
	var expected: Dictionary = game.storage.checkpoint(5)
	if failure:
		game._caught()
		if not _check(game.mode == "caught", "lost-signal screen"):
			return false
		game._decide("reload")
	else:
		game._home()
		game.checkpoint = game.storage.checkpoint(5)
		game._decide("continue")
	await _settle(6)
	if not _check(game.mode == "play" and game.chapter == expected.chapter, "resume wrong level"):
		return false
	var xyz := Vector3(expected.pose[0], expected.pose[1], expected.pose[2])
	if not _check(game.player.global_position.distance_to(xyz) < .3, "bad checkpoint position"):
		return false
	return _check(JSON.parse_string(JSON.stringify(game.mission.snapshot())) == expected.mission, "lost saved decisions") and _verify_fixture_state()


func _optional_route() -> void:
	for chapter in range(5):
		if not _check(game.chapter == chapter, "bad chapter index") or not _verify_fixture_state():
			return
		if not await _use("save"):
			return
		if chapter == 0:
			if not await _use("dock_radio", false) or not _check("dock_radio" not in game.mission.snapshot().completed, "powered too early"):
				return
		if chapter == 1:
			if not await _use("clinic_help", false) or not _check(not game.mission.snapshot().rescued, "rescued too early"):
				return
		if chapter == 2:
			if not await _use("archive_c", false) or not _check(game.mission.snapshot().archive_fault, "wrong tape no fault"):
				return
			if not await _use("archive_deck") or not _check(not game.mission.snapshot().archive_fault, "fault failed reset"):
				return
		if chapter == 3:
			# A direct ray at the west recorder, without crossing the plates, must
			# not grant the discovery, pressure, samples or a new checkpoint.
			var before_plate: Dictionary = game.mission.snapshot()
			var earlier: Dictionary = game.storage.checkpoint(5)
			if not await _use("pump_trace", false):
				return
			if not _check(before_plate == game.mission.snapshot() and earlier == game.storage.checkpoint(5), "unearned west recorder"):
				return
			for id in ["pump_a", "pump_b", "pump_c"]:
				if not await _use(id, id != "pump_c"):
					return
			if not _check(game.mission.snapshot().pressure == 9, "expected overload"):
				return
			for id in ["pump_a", "pump_b", "pump_c"]:
				if not await _use(id):
					return
		for id in CIRCUIT[chapter]:
			if not await _use(id):
				return
			if id in ["clinic_help", "archive_c", "pump_link", "tower_signal"]:
				if not await _reload(id == "clinic_help" or id == "pump_link"):
					return
			if id == "dock_radio" and not _check(game.mission.snapshot().quiet_dock, "not quiet"):
				return
			if id == "tower_log" and not _check(game.mission.snapshot().evidence, "lost prior evidence"):
				return
			if id.ends_with("_exit"):
				await _settle()
		print("MISSION_INTEGRATION optional chapter=%d" % chapter)
	if not _check(game.mission.snapshot().echoes.mixed and game.mission.snapshot().echoes.samples.size() == 4, "missing field recordings"):
		return
	game._journal()
	if not _check(game.mode == "details" and game.mission_status.journal.contains("隔离室 · 应答"), "journal records"):
		return
	game._back()
	for n in range(3):
		if n > 0:
			game._decide("reload")
			await _settle()
			if not await _use("tower_signal"):
				return
		if not await _use("tower_exit"):
			return
		var title: String = game.mission_status.ending
		if not _check(title == ENDINGS[n] and game.mission_status.ending_text.contains("第八下"), "wrong ending " + title):
			return
		print("MISSION_INTEGRATION ending=%s" % title)


func _other_route() -> void:
	game._home()
	game._decide("new")
	if not _check(game.mode == "details", "new game confirmation"):
		return
	game._decide("confirm_new")
	await _settle()
	if not _check(game.mission.snapshot().completed.is_empty(), "new game carried rescue"):
		return
	for step in range(40):
		var id: String = game.mission_status.target
		if not await _use(id):
			return
		if id == "tower_exit":
			var data: Dictionary = game.mission.snapshot()
			_check(not data.quiet_dock and not data.rescued and not data.evidence and data.route == "direct", "route bleed")
			_check(game.mission_status.ending == ENDINGS[0] and not game.mission_status.ending_text.contains("第八下"), "regular ending")
			print("MISSION_INTEGRATION recommended path actions=%d" % (step + 1))
			return
		if id.ends_with("_exit"):
			await _settle()
	_check(false, "HUD directed campaign exceeded action limit")

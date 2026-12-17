extends "res://scripts/ferry_after_clear.gd"

## Independent post-credit diagnostic. Reuses only keyboard steering, hash
## checks and navigation helpers. No profile seeding or campaign writes. The
## normal launcher must have reached a real ending in this process already.
const R := preload("res://scripts/echo_relay.gd")
const MODES := ["十七秒留影", "辅助留影", "机械锁存"]
var prefs := {}
var full := true
var actor := 0
var branches := 0
var drawing := 0
var still_frames := 0
var timed_out := false
var last_pose := Vector3.ZERO


func _physics_process(_delta: float) -> void:
	if not is_instance_valid(game) or failed or game.mode != "play" or not game.echoing:
		return
	var p: Vector3 = game.player.global_position
	if actor != game.player.get_instance_id():
		if p.distance_to(game.level.spawn) > .36:
			_fail("unexpected room spawn")
			return
		actor = game.player.get_instance_id()
		_prior = p
		game.player.footstep.connect(_footstep)
	var stride := p.distance_to(_prior)
	_prior = p
	_distance += stride
	_peak = maxf(_peak, stride)
	_steps += 1
	if stride > .32:
		_fail("discontinuous step")
	var state: Dictionary = game.mission_status
	var room = game.world.echo_room
	if state.retained_capacity > 341 or not game.mission.snapshot().is_empty():
		_fail("trace limit or serialization")
	if state.manual and (room.ghost.visible or state.retained_capacity != 0):
		_fail("mechanical mode retained positions")
	if not state.timer.is_empty() and state.timer != game.ui.gauge.chapter:
		_fail("HUD time and relay time diverged")
	if state.phase == "play" and not state.pressed:
		if not room.ghost.visible:
			_fail("missing visible replay")
		if game.options.reduced_motion:
			if not room.ghost_label.text.contains("尚未"):
				_fail("static marker implies early press")
			still_frames += 1
		elif room.ghost.position.distance_to(last_pose) > .001:
			drawing += 1
		last_pose = room.ghost.position


func _focus_label() -> String:
	var control := get_viewport().gui_get_focus_owner()
	return control.text if control is Button else ""


func _seal() -> bool:
	_records = _fingerprints()
	_primary = game.checkpoint.duplicate(true)
	_archive_seed = game.archive.chapter(5)
	prefs = game.options.duplicate(true)
	var main := false
	var shelf := false
	var configured := false
	for file in _records:
		main = main or file.begins_with("checkpoint.")
		shelf = shelf or file.begins_with("case_archive.v1.")
		configured = configured or file.begins_with("preferences.")
	if not main or not shelf or (not configured and not OS.get_cmdline_user_args().has("--normal-watch")) or _archive_seed.is_empty() or _primary.is_empty():
		return _fail("missing checkpoint, archive or preference baseline")
	_phase("echo_baseline", {"hashes":_records, "full":full, "prefs_digest":JSON.stringify(prefs).sha256_text()})
	return _unchanged("profile baseline")


func _arrive() -> bool:
	for n in 900:
		await get_tree().process_frame
		if game.mode != "loading":
			return game.mode == "play"
	return _fail("loading timeout")


func _prepare_profile() -> bool:
	if not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()):
		return _fail("post-credit test requires a process-scoped profile")
	if game.mode != "ending" or game.chapter != 4 or game.practice or game.ferry or game.echoing or game.replaying:
		return _fail("not a real main-story ending")
	if "tower_exit" not in game.mission.snapshot().completed or not game.archive.unlocked():
		return _fail("ending did not unlock the archive")
	if not _seal() or _primary.chapter != 4 or _primary.mission != _archive_seed.mission or "tower_exit" in _primary.mission.completed:
		return _fail("earned bookmark differs from main")
	# Accelerated menu transitions can reach the room inside the preceding
	# tower interaction's 190 ms debounce. Honor it across this handoff.
	_last_e = game._last_input
	return await _menu("返回主菜单") and await _menu("潮汐档案")


func _choose(choice: int) -> bool:
	if game.mode == "archive":
		if not _focus_label().contains("重访章节"):
			return _fail("unexpected archive focus")
		await _tap(KEY_RIGHT)
		if not _focus_label().contains("背潮渡船"):
			return _fail("ferry entry unreachable")
		await _tap(KEY_RIGHT)
		if not _focus_label().contains("退影室"):
			return _fail("darkroom not third archive choice")
		await _tap(KEY_ENTER)
	if game.mode != "darkroom" or not _focus_label().contains(MODES[0]):
		return _fail("mode selector missing")
	if not await _menu(MODES[choice]) or not await _arrive():
		return _fail("room failed to start")
	for tick in 5:
		await get_tree().physics_frame
	if not game.echoing or game.ferry or game.replaying or game.practice or game.stalker or not game.world.echo_room:
		return _fail("not a standalone real room")
	var s: Dictionary = game.mission_status
	if s.phase != "idle" or s.assist != (choice == 1) or s.record_path != (choice != 2):
		return _fail("mode selector mismatch")
	if game.options != prefs or game.world.gates.paired.collision_layer == 0:
		return _fail("previous run leaked into new room")
	return _unchanged("arrival")


func _use_relay(id: String, expected: String) -> bool:
	_action = id
	var dest: Vector3 = game.level.probes[id]
	for i in 800:
		await get_tree().physics_frame
		if failed or game.mode != "play":
			return _fail("lost player")
		var delta: Vector3 = dest - game.player.global_position
		if delta.length() > .68:
			_steer(delta, true)
			continue
		if game.player.target_id != id or game.player.velocity.length() > .03:
			_steer(game.level.targets[id] - game.player.camera.global_position, false)
			continue
		_release()
		if Time.get_ticks_msec() - _last_e < 210:
			OS.delay_msec(3)
			continue
		if game.world.echo_zone(game.player.global_position) != id:
			return _fail("zone mismatch " + id)
		_last_e = Time.get_ticks_msec()
		await _tap(KEY_E)
		_actions += 1
		if game.mission_status.phase != expected:
			return _fail("E %s expected %s, saw %s" % [id, expected, game.mission_status.phase])
		return _unchanged(id)
	return _fail("blocked approaching " + id)


func _frozen(key: Key) -> bool:
	await _tap(key)
	if game.mode != ("pause" if key == KEY_ESCAPE else "details"):
		return _fail("pause or log did not open")
	var relay = game.mission.relay
	var state: Dictionary = relay.status()
	var view: Dictionary = relay.projection()
	var seconds: float = game.playing_time
	for frame in 1080:
		await get_tree().physics_frame
	if not state.paused or state != relay.status() or view != relay.projection() or game.playing_time != seconds:
		return _fail("clock or image advanced in pause")
	await _tap(KEY_ESCAPE)
	if game.mode != "play" or relay.status().paused:
		return _fail("pause did not resume")
	return _unchanged("paused")


func _retry_paths() -> bool:
	if not await _choose(0) or not await _use_relay(R.SPOOL, "take"):
		return false
	if not await _frozen(KEY_J):
		return false
	for i in 1050:
		await get_tree().physics_frame
	if game.mission_status.phase != "idle" or game.mission_status.retained_capacity != 0:
		return _fail("missed first take not recoverable")
	timed_out = true
	if not await _use_relay(R.SPOOL, "take"):
		return false
	var old = game.mission.relay
	await _tap(KEY_ESCAPE)
	if not await _menu("重新选择玩法") or game.mode != "details" or _focus_label() != "取消":
		return _fail("restart default unsafe")
	await _tap(KEY_ENTER)
	if game.mode != "pause" or old.status().phase != "take":
		return _fail("cancelled restart lost memory")
	if not await _menu("重新选择玩法") or not await _menu("重新选择玩法"):
		return false
	if game.mode != "darkroom" or old.status().phase != "off" or old.status().retained_capacity:
		return _fail("restart retained take")
	if not await _choose(0) or not await _use_relay(R.SPOOL, "take"):
		return false
	old = game.mission.relay
	await _tap(KEY_ESCAPE)
	if not await _menu("清空轨迹") or not await _menu("改用机械锁存"):
		return false
	if not old.status().manual or old.status().retained_capacity != 0 or not _unchanged("purge"):
		return _fail("mid-run erasure")
	if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
		return false
	if game.mode != "archive" or game.echoing or old.status().phase != "off":
		return _fail("abandon did not clear")
	return _unchanged("abandoned")


func _still() -> bool:
	await _tap(KEY_ESCAPE)
	if not await _menu("设置与辅助功能"):
		return false
	for key in 5:
		await _tap(KEY_DOWN)
	if not _focus_label().contains("减少镜头晃动"):
		return _fail("motion toggle not keyboard accessible")
	await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	if game.mode != "play" or not game.options.reduced_motion:
		return _fail("static mode not applied")
	return _unchanged("temporary static mode")


func _walk_pair(choice: int, side: float, deliberate_retry := false) -> bool:
	if not await _choose(choice):
		return false
	var static_view := choice == 1 and side > 0.
	if static_view and not await _still():
		return false
	var origin := _distance
	var start := _steps
	var first := R.WEST if side < 0 else R.EAST
	var second := R.EAST if side < 0 else R.WEST
	var bend := Vector3(7 * side, 0, 10)
	var opposite := Vector3(-7 * side, 0, 10)
	if not await _use_relay(R.SPOOL, "take"):
		return false
	if choice == 1:
		for i in 1070:
			await get_tree().physics_frame
		if game.mission_status.phase != "take" or not game.mission_status.timer.contains("不限时"):
			return _fail("assist recording expired")
	if not await _via(bend) or not await _use_relay(first, "held" if choice == 2 else "play"):
		return false
	var pressed_at := _steps
	if game.mission_status.source != first or game.world.gates.paired.collision_layer == 0:
		return _fail("wrong first contact or open shutter")
	if choice == 0 and side < 0 and not await _frozen(KEY_ESCAPE):
		return false
	if choice == 1 or deliberate_retry:
		for i in 1070:
			await get_tree().physics_frame
		if game.mission_status.phase != ("retry" if choice == 0 else "held"):
			return _fail("wrong post-playback timeout policy")
	if not await _via(bend) or not await _via(opposite):
		return false
	if deliberate_retry and not await _use_relay(second, "held"):
		return false
	if not await _use_relay(second, "open"):
		return false
	var synced_at := _steps
	var state: Dictionary = game.mission_status
	if not state.gate_open or state.retained_capacity or game.world.gates.paired.collision_layer != 0:
		return _fail("gate and memory did not change together")
	if choice == 0 and state.aligned != deliberate_retry:
		return _fail("timed route or recovery changed")
	if not await _via(opposite) or not await _via(Vector3(0,0,10)) or not await _use_relay(R.EXIT, "done"):
		return false
	if game.mode != "ending" or not _visible("换一种玩法"):
		return _fail("missing room ending")
	branches += 1
	_phase("echo_end", {"choice":choice, "first":first, "static":static_view, "aligned":state.aligned,
		"walk":snappedf(_distance - origin, .01), "take":snappedf((pressed_at - start)/60., .01),
		"play":snappedf((synced_at - pressed_at)/60., .01)})
	var old = game.mission.relay
	if side < 0:
		if not await _menu("换一种玩法") or game.mode != "darkroom":
			return _fail("change mode after win")
	else:
		await _tap(KEY_ESCAPE)
		if game.mode != "archive":
			return _fail("escape after win")
	if game.echoing or game.options != prefs or old.status().phase != "off":
		return _fail("released session not isolated")
	return _unchanged("post credits")


func _verify() -> bool:
	if not await _prepare_profile() or not await _retry_paths():
		return false
	for choice in 3:
		for side in [-1., 1.]:
			if not await _walk_pair(choice, side):
				return false
	if not await _walk_pair(0, 1., true):
		return false
	if branches != 7 or not timed_out or drawing < 30 or still_frames < 60 or _distance < 420. or _footfalls < 220:
		return _fail("route coverage too low")
	await _tap(KEY_ESCAPE)
	if not await _menu("继续值班") or not await _arrive():
		return _fail("resume from archive")
	if game.echoing or game.options != prefs or game.chapter != _primary.chapter or game.mission.snapshot() != _primary.mission:
		return _fail("original campaign did not resume")
	_phase("echo_return", {"hashes":_fingerprints(), "branches":branches, "steps":_footfalls,
		"checks":_checks, "prefs_digest":JSON.stringify(game.options).sha256_text()})
	return _unchanged("main continue")


func verify(application) -> bool:
	game = application
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_physics_priority = 100
	_start_ms = Time.get_ticks_msec()
	var ok := await _verify()
	_release()
	set_physics_process(false)
	if ok and not failed:
		print("STILLWATER_ECHO_AFTER_CLEAR_OK branches=%d metres=%.2f max_step=%.4f actions=%d steps=%d motion=%d static=%d integrity=%d" %
			[branches, _distance, _peak, _actions, _footfalls, drawing, still_frames, _checks])
	return ok and not failed

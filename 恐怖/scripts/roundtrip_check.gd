extends RefCounted
## Strictly post-win QA. No direct focus manipulation or synthetic game state.
## This helper only reads the active QA run and dispatches Godot keyboard events.
## The player's actual chapter/save/ending handlers own every write.
var game
var folder := ""
var checks := 0
var keys := 0
var failure := ""
var main_hashes := []
var main_data := {}
var case_hashes := []
var original := ""
var collected := ""
var _down := {}
var _walked := 0.
var _stride := 0.


func _check(ok: bool, problem: String) -> bool:
	checks += 1
	if not ok and failure.is_empty():
		failure = problem
	return ok


func _focus() -> String:
	var owner: Control = game.get_viewport().gui_get_focus_owner()
	return owner.text if owner is Button and owner.is_visible_in_tree() else ""


func _hashes(key: String) -> Array:
	var values := []
	for slot in 2:
		var path := folder + key + "." + str(slot) + ".json"
		values.append(FileAccess.get_sha256(path) if FileAccess.file_exists(path) else "")
	return values


func _trace(stage: String) -> void:
	print("STILLWATER_ROUNDTRIP_PHASE ", JSON.stringify({
		"stage":stage, "main":original, "collected":collected, "key_downs":keys,
		"checkpoint_sha256":_hashes("checkpoint"), "archive_sha256":_hashes("case_archive.v1"),
		"mode":game.mode, "replay":game.replaying, "chapter":game.chapter,
		"checks":checks, "metres":snappedf(_walked,.01), "max_step":snappedf(_stride,.001)
	}))


func _intact(before_opt_in := true) -> bool:
	if not _check(_hashes("checkpoint") == main_hashes and game.checkpoint == main_data, "main checkpoint changed"):
		return false
	return _check(not before_opt_in or _hashes("case_archive.v1") == case_hashes, "unrequested archive write")


func _key(code: Key, down: bool) -> void:
	if _down.get(code, false) == down:
		return
	_down[code] = down
	if down:
		keys += 1
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _release() -> void:
	for code in [KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN, KEY_W]:
		_key(code, false)


func _tap(code: Key) -> void:
	_key(code, true)
	await game.get_tree().process_frame
	_key(code, false)
	await game.get_tree().process_frame
	await game.get_tree().process_frame


func _walk_use(id: String) -> bool:
	if not _check(id in game.level.probes and id in game.level.targets, "unknown fixture " + id):
		return false
	var point: Vector3 = game.level.probes[id]
	var actor = game.player
	var previous: Vector3 = actor.global_position
	for tick in 3600:
		await game.get_tree().physics_frame
		if not _check(game.mode == "play" and game.replaying, "interrupted en route to " + id):
			return false
		var pos: Vector3 = actor.global_position
		var stride := previous.distance_to(pos)
		_walked += stride
		_stride = maxf(_stride, stride)
		if not _check(stride <= .32, "discontinuous step to " + id):
			return false
		previous = pos
		var close := point.distance_to(pos) < .86
		if close and stride < .003 and actor.target_id == id:
			_release()
			if Time.get_ticks_msec() - game._last_input <= 210:
				OS.delay_msec(3)
				continue
			var before: int = game._last_input
			await _tap(KEY_E)
			if game.mode == "details":
				await _tap(KEY_ESCAPE)
			return _check(game._last_input > before and _intact(), "activation " + id)
		var aim: Vector3 = game.level.targets[id] - actor.camera.global_position if close else game.world.waypoint_for(pos, id) - pos
		var yaw := wrapf(atan2(-aim.x, -aim.z) - actor.rotation.y, -PI, PI)
		var pitch := atan2(aim.y, Vector2(aim.x, aim.z).length()) if close else .0
		var tilt := pitch - float(actor.camera.rotation.x)
		_key(KEY_LEFT,yaw > .017)
		_key(KEY_RIGHT,yaw < -.017)
		_key(KEY_UP,tilt > .017)
		_key(KEY_DOWN,tilt < -.017)
		_key(KEY_W,not close and absf(yaw) < .095)
	return _check(false, "walk budget " + id)


func _bookmarks() -> bool:
	if not _check(game.mode == "home" and _focus().begins_with("继续值班"), "home focus"):
		return false
	await _tap(KEY_DOWN)
	if not _check(_focus().begins_with("潮汐档案"), "shelf not unlocked"):
		return false
	await _tap(KEY_ENTER)
	if not _check(game.mode == "archive" and _focus() == "重访章节", "shelf navigation"):
		return false
	await _tap(KEY_END)
	if not _check(game.ui._navigation._scroll.scroll_vertical > 0, "shelf scroll"):
		return false
	await _tap(KEY_HOME)
	await _tap(KEY_ENTER)
	if not _check(game.mode == "bookmarks" and _focus() == game.archive.title(0), "first bookmark"):
		return false
	_trace("bookmarks")
	return true


func _leave() -> bool:
	await _tap(KEY_ESCAPE)
	if not _check(game.mode == "pause", "pause after dock interaction"):
		return false
	for attempt in 2:
		for _n in 5:
			await _tap(KEY_DOWN)
		if not _check(_focus() == "返回主菜单", "leave option"):
			return false
		await _tap(KEY_ENTER)
		if not _check(game.mode == "details" and _focus() == "取消", "protect unsaved replay"):
			return false
		if attempt == 0:
			await _tap(KEY_ESCAPE)
			if not _check(game.mode == "pause" and game.replaying, "cancel abandonment"):
				return false
			continue
		await _tap(KEY_RIGHT)
		if not _check(_focus().begins_with("放弃并返回"), "abandon confirmation"):
			return false
		await _tap(KEY_ENTER)
	if not _check(game.mode == "home" and not game.replaying and game.replay_checkpoint.is_empty(), "revisit not discarded"):
		return false
	_trace("discarded")
	return _intact()


func _run() -> bool:
	if not _check(game.mode == "ending" and not game.replaying and game.archive.unlocked(), "no first clear"):
		return false
	main_data = game.checkpoint.duplicate(true)
	main_hashes = _hashes("checkpoint")
	case_hashes = _hashes("case_archive.v1")
	if not _check(main_hashes[0].length() == 64 and main_hashes[1].length() == 64 and main_hashes[0] != main_hashes[1], "both save generations required"):
		return false
	original = main_data.mission.channel
	if not _check(original in ["seal","air","proof"] and game.archive.chapter(5).mission.channel == original, "original choice"):
		return false
	_trace("before")
	await _tap(KEY_ESCAPE)
	if not await _bookmarks():
		return false
	await _tap(KEY_ENTER)
	if not _check(game.mode == "play" and game.replaying and game.chapter == 0 and game.mission.snapshot().completed.is_empty(), "start dock replay"):
		return false
	var spawn: Vector3 = game.player.global_position
	if not await _walk_use("save"):
		return false
	if not _check(game.replay_checkpoint.chapter == 0 and spawn.distance_to(game.player.global_position) > 2.0, "manual replay checkpoint"):
		return false
	_trace("dock_save")
	if not await _leave() or not await _bookmarks():
		return false
	for i in range(1,6):
		await _tap(KEY_DOWN)
		if not _check(_focus() == game.archive.title(i), "bookmark %d" % i):
			return false
	await _tap(KEY_ENTER)
	if not _check(game.mode == "play" and game.replaying and game.chapter == 4 and game.mission.snapshot().channel == original, "last broadcast"):
		return false
	if not await _walk_use("tower_signal"):
		return false
	collected = game.mission.snapshot().channel
	if not _check(collected != original and game.replay_checkpoint.mission.channel == collected, "choice unchanged"):
		return false
	if not await _walk_use("tower_exit"):
		return false
	if not _check(game.mode == "ending" and _walked > 12. and game.mission_status.ending != "", "second ending"):
		return false
	_trace("pending")
	await _tap(KEY_RIGHT)
	await _tap(KEY_RIGHT)
	if not _check(_focus() == "收录本次结局" and _intact(), "consent button"):
		return false
	await _tap(KEY_ENTER)
	if not _check(game.mode == "archive" and not game.replaying and game.archive.summary().contains("结局 2/3"), "archive-only collect"):
		return false
	var saved := _hashes("case_archive.v1")
	if not _check(saved != case_hashes and saved[0].length() == 64 and saved[1].length() == 64 and game.archive.chapter(5).mission.channel == original and _intact(false), "shelf isolation"):
		return false
	_trace("recorded")
	await _tap(KEY_ESCAPE)
	if not _check(_focus().begins_with("继续值班"), "resume focus"):
		return false
	await _tap(KEY_ENTER)
	if not _check(game.mode == "play" and not game.replaying and game.chapter == 4 and game.mission.snapshot().channel == original, "main continuation"):
		return false
	if not _check(_hashes("case_archive.v1") == saved and _intact(false), "resume integrity"):
		return false
	_trace("after")
	await _tap(KEY_ESCAPE)
	return _check(game.mode == "pause", "rest after verification")


func run(application) -> bool:
	game = application
	folder = game.storage.directory
	var args := OS.get_cmdline_user_args()
	if not game.isolated or not args.has("--walk-campaign") or not args.has("--replay-roundtrip") or not folder.begins_with("user://qa/session_" + str(OS.get_process_id()) + "_"):
		printerr("STILLWATER_ROUNDTRIP_FAIL isolated campaign required")
		return false
	var ok := await _run()
	_release()
	if not ok:
		printerr("STILLWATER_ROUNDTRIP_FAIL ", failure)
		return false
	print("STILLWATER_ROUNDTRIP_OK main=", original, " collected=", collected)
	return true

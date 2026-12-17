extends "res://tests/replay.gd"
## Lifecycle, gate, caption, keyboard and profile tests. Camera probes bypass
## travel here; see ferry_walk.gd for real movement and timing through all routes.
var before := {}
var prefs := {}
var closing := false


func _bytes() -> Dictionary:
	var files := {}
	for name in DirAccess.get_files_at(folder):
		files[name] = FileAccess.get_sha256(folder + name)
	return files


func _clean(where: String) -> void:
	_check(before == _bytes(), where + "/on disk")
	_check(app.checkpoint == baseline and not app.replaying and app.replay_checkpoint.is_empty(), where + "/slots")


func _down(n: int) -> void:
	for j in n:
		await _tap(KEY_DOWN)


func _board() -> bool:
	if app.mode == "home":
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
	if not _check(app.mode == "archive" and _focus() == "重访章节","archive entry"):
		return false
	await _tap(KEY_RIGHT)
	_check(_focus().contains("背潮渡船"),"keyboard ferry entry")
	await _tap(KEY_ENTER)
	await _settle()
	if not _check(app.mode == "play" and app.ferry and not app.practice and app.stalker == null,"independent session"):
		return false
	_clean("board")
	_check(app.mission_status.target == "ferry_phone" and not app.mission.snapshot().phone, "fresh first clue")
	if app.audio.has_method("set_ferry"):
		_check(app.audio._ferry, "ferry soundscape")
	return true


func _abandon() -> void:
	if not await _board():
		return
	app._save()
	app._load_checkpoint()
	app._decide("confirm_new")
	app._decide("replay_2")
	app._decide("record_replay")
	_check(app.ferry and app.mode == "play", "stale campaign controls not active")
	_clean("stale action")
	await _tap(KEY_F11)
	_check(app.options.fullscreen != prefs.fullscreen, "temporary fullscreen")
	_clean("fullscreen")
	await _tap(KEY_ESCAPE)
	_layout("pause",7)
	_check(_focus() == "继续登船", "initial pause focus")
	await _down(3)
	await _tap(KEY_ENTER)
	_layout("ferry options",11)
	_check(app.mode == "settings", "options")
	await _tap(KEY_LEFT)
	_check(app.options.volume < prefs.volume, "temporary volume")
	await _tap(KEY_ESCAPE)
	_check(app.mode == "pause", "settings return")
	_clean("settings")
	await _down(3)
	await _tap(KEY_ENTER)
	app._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
	await _settle()
	_check(app.mode == "details" and _focus() == "取消" and not app._close_pending, "close confirmation")
	await _tap(KEY_ESCAPE)
	_check(app.mode == "pause", "close cancel")
	await _down(6)
	await _tap(KEY_ENTER)
	_check(app.mode == "details" and _focus() == "取消", "leave confirmation")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	_check(app.mode == "archive" and not app.ferry and not app.session, "back to shelf")
	_check(app.options == prefs, "temporary options restored")
	if app.audio.has_method("set_ferry"):
		_check(not app.audio._ferry and app.audio.can_process(), "restore previous soundscape")
	_clean("left")


func _story() -> void:
	if not await _board():
		return
	_use("ferry_phone")
	_check(app.mission.snapshot().phone, "phone connected")
	await _tap(KEY_ESCAPE)
	await _down(4)
	await _tap(KEY_ENTER)
	_check(app.mode == "pause" and app.mission_status.tide_hold, "freeze")
	await _tap(KEY_ESCAPE)
	_check(app.ui.gauge.chapter.contains("固定"), "fixed tide on HUD")
	_use("ferry_bridge")
	_use("ferry_voice")
	_check(app.mission.snapshot().preview == "", "missing clue gate")
	_use("ferry_horn")
	_check(app.mission.snapshot().seen_sounder and not app.mission.snapshot().verified, "first test")
	_use("ferry_sounder")
	_check(not app.mission.snapshot().horn and not app.mission.snapshot().sounder, "both cut")
	_use("ferry_horn")
	_check(app.mission.snapshot().verified, "contradictory recordings")
	await _tap(KEY_J)
	_check(app.mode == "details" and app.mission_status.journal.contains(app.mission.REVEAL),"transcript")
	await _tap(KEY_END)
	_check(app.ui._navigation._scroll.scroll_vertical > 0,"journal keyboard scroll")
	await _tap(KEY_ESCAPE)
	_use("ferry_silent")
	_use("ferry_voice")
	_check(app.mission.snapshot().preview == "voice" and app.mode == "play", "change preview")
	_use("ferry_voice")
	await _settle()
	_layout("ferry ending",2)
	_check(app.mode == "ending" and app.mission_status.ending == "岸上有两个我","voice ending")
	var text: Label = app.ui._navigation._scroll.get_child(0)
	var coda: String = app.audio.ending_caption()
	_check(not coda.is_empty() and text.text.contains(coda), "ferry coda transcript")
	_clean("ending")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _settle()
	_check(app.ferry and app.mode == "play" and not app.mission_status.tide_hold and not app.mission.snapshot().phone, "new sailing")
	_clean("restart")


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_" + str(OS.get_process_id()) + "_") and DirAccess.get_files_at(folder).is_empty(), "fresh QA profile"):
		quit(3)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(folder))
	app._decide("ferry")
	app._start(0,{},false,true)
	_check(app.mode == "home" and not app.session and not app.ferry, "locked before credits")
	await _campaign()
	prefs = app.options.duplicate(true)
	_check(app.storage.save_preferences(prefs), "synthetic preferences")
	before = _bytes()
	if errors == 0:
		await _abandon()
	if errors == 0:
		await _story()
	if errors == 0:
		# Exercise an actual accepted close, not just a call to _drain_audio.
		await _tap(KEY_F11)
		app._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await _settle()
		await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		_check(app.mode == "exiting" and app._close_pending,"accepted exit")
		_clean("closing")
		if errors == 0:
			closing = true
			return
	await app._drain_audio()
	print("FERRY_SESSION_FAIL errors=",errors)
	quit(1)


func _finalize() -> void:
	if closing:
		_check(_bytes() == before, "post-close byte comparison")
		print("STILLWATER_FERRY_SESSION checks=",checks," rays=",rays," errors=",errors)

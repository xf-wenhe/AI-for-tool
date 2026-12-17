extends "res://tests/ferry_walk.gd"
## Quick source-only QA archive fixture, plus stale-action and WM close tests.
## Full unseeded command: --headless --fixed-fps 60 -- --walk-campaign --blindwell-after-clear
func _launch() -> void:
	var app:=Application.new()
	app.isolated=true
	root.add_child(app)
	var runner:=ShaftWalk.new()
	runner.process_mode=Node.PROCESS_MODE_ALWAYS
	runner.process_physics_priority=100
	root.add_child(runner)
	await runner.run_source(app)


class ShaftWalk:
	extends "res://scripts/blindwell_after_clear.gd"

	const Quick:=preload("res://tests/ferry_walk.gd")

	func _prepare_profile() -> bool:
		if not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()):
			return _fail("non-isolated profile")
		if game.archive.unlocked() or _visible("盲井回路") or not _fingerprints().is_empty():
			return _fail("unexpected initial data")
		if not await _menu("设置与辅助功能"):
			return false
		await _tap(KEY_LEFT)
		await _tap(KEY_ESCAPE)
		var fixture:=Quick.FerryDriver.new()
		fixture.game=game
		fixture.process_mode=Node.PROCESS_MODE_ALWAYS
		get_tree().root.add_child(fixture)
		var ready_profile:=await fixture._unlock()
		fixture.queue_free()
		return ready_profile and _seal()

	func _state_guard() -> bool:
		# Only in this isolated test, verify malicious/stale menu actions
		# cannot save, redirect a run, or commit an unreviewed terminal.
		game._save()
		game._load_checkpoint()
		for cmd in ["record_replay","ferry","echo_manual","new","confirm_new","replay_5","blindwell_confirm","quit","archive"]:
			game._decide(cmd)
		if game.mode!="play" or not _unchanged("stale"):
			return _fail("leaked out of session")
		return true

	func _from_options() -> bool:
		game._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await get_tree().process_frame
		if game.mode!="details" or _focus_label()!="取消":
			return _fail("unsafe close")
		await _tap(KEY_ENTER)
		return true

	func run_source(application) -> void:
		game=application
		full=false
		_start_ms=Time.get_ticks_msec()
		var passed:=await _verify()
		_release()
		set_physics_process(false)
		game._destroy_session()
		await game._drain_audio()
		print("BLINDWELL_SESSION success=",passed and not failed," full=",full," doors=",branches,
			" distance=",snappedf(_distance,.01)," peak=",snappedf(_peak,.001)," height=",[low,high],
			" E=",_actions," rays=",rays," steps=",_footfalls," integrity=",_checks)
		get_tree().quit(0 if passed and not failed else 2)

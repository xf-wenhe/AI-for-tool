extends "res://tests/ferry_walk.gd"
## --headless --path . --fixed-fps 60 --quit-after 160000 --script res://tests/echo_session_walk.gd
## Add -- --from-campaign to avoid the quick archive seed and actually walk
## the full five-chapter story before entering the darkroom. QA profile only.
## All movement, E interactions, submenu navigation, and recovery are keys.

func _launch() -> void:
	var app := Application.new()
	app.isolated = true
	root.add_child(app)
	var runner := SessionWalk.new()
	runner.process_mode = Node.PROCESS_MODE_ALWAYS
	runner.process_physics_priority = 100
	root.add_child(runner)
	await runner.run_source(app)


class SessionWalk:
	extends "res://scripts/echo_after_clear.gd"

	const CampaignWalk := preload("res://scripts/walk_campaign.gd")
	const Quick := preload("res://tests/ferry_walk.gd")

	func _prepare_profile() -> bool:
		if not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()):
			return _fail("non-isolated profile")
		if game.archive.unlocked() or _visible("退影室") or not _fingerprints().is_empty():
			return _fail("expected fresh QA profile")
		if not full:
			# Seed only the fast fixture's archive. Establish a real settings file
			# first so an accidental preference write changes a known digest.
			if not await _menu("设置与辅助功能"):
				return false
			await _tap(KEY_LEFT)
			await _tap(KEY_ESCAPE)
			var fixture := Quick.FerryDriver.new()
			fixture.game = game
			fixture.process_mode = Node.PROCESS_MODE_ALWAYS
			get_tree().root.add_child(fixture)
			var ready_profile := await fixture._unlock()
			fixture.queue_free()
			return ready_profile and _seal()
		var campaign := CampaignWalk.new()
		campaign.process_mode = Node.PROCESS_MODE_ALWAYS
		campaign.process_physics_priority = 100
		get_tree().root.add_child(campaign)
		campaign.game = game
		campaign._start_ms = Time.get_ticks_msec()
		var passed := await campaign._play()
		campaign._release()
		campaign.set_physics_process(false)
		campaign.queue_free()
		if not passed:
			return _fail("missing earned main ending")
		return await super._prepare_profile()

	func run_source(application) -> void:
		game = application
		full = "--from-campaign" in OS.get_cmdline_user_args()
		_start_ms = Time.get_ticks_msec()
		var ok := await _verify()
		_release()
		await game._drain_audio()
		if ok and not failed:
			print("STILLWATER_ECHO_SESSION_OK full=%s branches=%d metres=%.2f max_step=%.4f actions=%d steps=%d motion=%d static=%d integrity=%d" %
				[full, branches, _distance, _peak, _actions, _footfalls, drawing, still_frames, _checks])
		get_tree().quit(0 if ok and not failed else 2)

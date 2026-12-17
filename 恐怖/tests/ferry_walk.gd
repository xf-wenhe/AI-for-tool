extends SceneTree
## Source-only integration. No export hook, profile reuse, injected transforms,
## control callbacks or direct changes to the side session. The public main-story
## model supplies an earned QA-only archive seed; all subsequent ferry movement,
## E interactions, menus, restarts and abandonment use the actual game controls.
## --headless --fixed-fps 60 --quit-after 68000 --script res://tests/ferry_walk.gd

const Application := preload("res://scripts/game.gd")


func _initialize() -> void:
	call_deferred("_launch")


func _launch() -> void:
	var app := Application.new()
	app.isolated = true
	root.add_child(app)
	var driver := FerryDriver.new()
	driver.process_mode = Node.PROCESS_MODE_ALWAYS
	driver.process_physics_priority = 100
	root.add_child(driver)
	await driver.run_fixture(app)


class FerryDriver:
	extends "res://scripts/ferry_after_clear.gd"

	const MainStory := preload("res://scripts/missions.gd")

	func _unlock() -> bool:
		if not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()):
			return _fail("QA profile required")
		if game.archive.unlocked() or not game.checkpoint.is_empty() or _visible("背潮渡船") or _visible("潮汐档案"):
			return _fail("post-clear content on fresh profile")
		print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(game.storage.directory))
		# A real start yields a real main save that must survive every detour.
		if not await _menu("开始新故事"):
			return false
		await _tap(KEY_ESCAPE)
		if game.mode != "pause" or game.checkpoint.is_empty() or game.archive.unlocked():
			return _fail("initial save or archive gate")
		if not await _menu("返回主菜单") or game.mode != "details":
			return _fail("initial leave confirmation")
		var scenario := MainStory.new()
		var state := {}
		var before := {}
		var result := {}
		for index in 5:
			scenario.begin(index, state)
			for step in 24:
				before = {"chapter": index, "mission": scenario.snapshot()}
				result = scenario.interact(scenario.status().target)
				if result.advance:
					break
			state = scenario.snapshot()
		scenario.free()
		if not result.advance or not game.archive.finish(before, result, 0.0):
			return _fail("QA model did not earn a valid ending")
		if not await _menu("返回主菜单") or game.mode != "home":
			return _fail("could not return to menu")
		if not _seal():
			return false
		if not await _menu("潮汐档案") or game.mode != "archive":
			return _fail("archive not enabled after verified clear")
		return _unchanged("isolation setup")

	func run_fixture(application) -> void:
		game = application
		_start_ms = Time.get_ticks_msec()
		var success := await _unlock()
		if success:
			success = await _verify_routes()
		_release()
		await game._drain_audio()
		if success and not failed:
			print("STILLWATER_FERRY_WALK_OK metres=%.2f max_step=%.4f actions=%d steps=%d tides=%d variants=%d integrity=%d" %
				[_distance, _peak, _actions, _footfalls, _tide_changes, _endings.size(), _checks])
		get_tree().quit(0 if success and not failed else 2)

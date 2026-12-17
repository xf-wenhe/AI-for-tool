extends SceneTree

# Repeated lifecycle changes with a live mixer. Use ordinary game actions; no muting,
# immediate process termination, or manual stream manipulation in this test.
var app
var mode := "mixed"
var count := 12


func _initialize() -> void:
	call_deferred("_run")


func _wait(n: int) -> void:
	for _i in range(n):
		await physics_frame


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if not args.is_empty():
		mode = args[0]
	if args.size() > 1:
		count = clampi(int(args[1]), 1, 40)
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await process_frame
	if not app.audio or not app.audio.valid() or not app.storage.directory.begins_with("user://qa/session_"):
		quit(3)
		return
	app._decide("new")
	await _wait(12)
	var started := Time.get_ticks_msec()
	for i in range(count):
		if app.mode != "play" or not app.audio.valid():
			push_error("RAPID_TEST_FAIL lifecycle %d" % i)
			quit(1)
			return
		app.player.set_beam(not app.player.light_on)
		app._sound("switch")
		app._sound("radio")
		await _wait(3)
		var action: String = ["caught", "home", "pause", "reload"][i % 4] if mode == "mixed" else mode
		match action:
			"caught":
				app._caught()
				if count < 16:
					await _wait(3)
				app._decide("reload")
			"home":
				app._pause()
				app._decide("return")
				app._decide("home")
				if count < 16:
					await _wait(3)
				app._decide("continue")
			"pause":
				app._pause()
				await _wait(3)
				app._resume()
			"reload":
				app._pause()
				app._decide("reload")
			_:
				await _wait(3)
		await _wait(4)
	var resources := Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)
	print("RAPID_TEST transitions=", count, " mode=", mode, " elapsed_ms=", Time.get_ticks_msec() - started, " resources=", resources)
	if mode == "pause" or mode == "mixed":
		app._pause()
	elif mode == "home":
		app._home()
	app._exit()

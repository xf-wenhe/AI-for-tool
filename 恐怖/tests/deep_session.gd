extends SceneTree
## QA-only source harness: never start from a chapter fixture or save file.
const Main := preload("res://scripts/game.gd")
const Walk := preload("res://tests/deep_prototype.gd")


func _initialize() -> void:
	call_deferred("_launch")


func _launch() -> void:
	if DisplayServer.get_name() != "headless" or "--walk-campaign" in OS.get_cmdline_user_args() or "--check-install" in OS.get_cmdline_user_args():
		quit(2)
		return
	var app := Main.new()
	app.isolated = true
	root.add_child(app)
	var driver := Walk.new()
	driver.process_mode = Node.PROCESS_MODE_ALWAYS
	driver.process_physics_priority = 100
	root.add_child(driver)
	await driver.run(app)

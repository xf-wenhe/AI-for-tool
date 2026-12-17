extends SceneTree
## New source-only QA profile. No seeded cases, entry shortcuts or synthetic ray
## areas. A missing official world contact fails, even if the model would work.
const Main := preload("res://scripts/game.gd")
const Walk := preload("res://tests/field_case_walk.gd")


func _initialize() -> void:
	call_deferred("_start")


func _start() -> void:
	var args := OS.get_cmdline_user_args()
	if DisplayServer.get_name()!="headless" or (not args.is_empty() and args!=PackedStringArray(["--field-story"])):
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

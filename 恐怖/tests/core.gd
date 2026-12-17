extends SceneTree
# Run with Godot --headless --path . --script res://tests/core.gd


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var game = load("res://Main.tscn").instantiate()
	game.isolated = true
	root.add_child(game)
	var test = load("res://scripts/install_check.gd").new()
	game.add_child(test)
	test.run(game, false)

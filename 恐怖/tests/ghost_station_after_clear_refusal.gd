extends SceneTree
## Invoke only with invalid arguments. Isolation is forced even if a
## regression accepts a standalone modifier as an ordinary game launch.
const Main := preload("res://scripts/game.gd")


func _initialize() -> void:
	call_deferred("_probe")


func _probe() -> void:
	if DisplayServer.get_name()!="headless":
		quit(3)
		return
	var app := Main.new()
	app.isolated = true
	root.add_child(app)
	if app._close_pending and app.storage==null and app.archive==null and app.ui==null and app.audio==null:
		print("STILLWATER_GHOST_REFUSED storage=none archive=none ui=none audio=none")
		return
	printerr("STILLWATER_GHOST_INVALID_GUARD")
	quit(3)

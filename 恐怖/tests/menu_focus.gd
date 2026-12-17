extends SceneTree
## Headless, synthetic input; use the same 34 checks as the optional native
## --check-install --check-menu-focus diagnostic, not a second copy of them.
const Game := preload("res://scripts/game.gd")
const Probe := preload("res://scripts/menu_focus_check.gd")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if DisplayServer.get_name()!="headless" or not OS.get_cmdline_user_args().is_empty():
		quit(3)
		return
	var app := Game.new()
	app.isolated = true
	root.add_child(app)
	await process_frame
	var probe := Probe.new()
	var passed := await probe.exercise(app)
	await app._drain_audio()
	quit(0 if passed else 1)

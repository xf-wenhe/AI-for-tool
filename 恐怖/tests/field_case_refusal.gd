extends SceneTree
## Negative launch probe. Pass an invalid --field-case flag combination only.
## Force isolation even if a broken guard accidentally falls through.
const Main := preload("res://scripts/game.gd")


func _initialize() -> void:
	call_deferred("_probe")


func _probe() -> void:
	var args := OS.get_cmdline_user_args()
	if DisplayServer.get_name()!="headless" or not args.has("--field-case"):
		quit(3)
		return
	var app := Main.new()
	app.isolated = true
	root.add_child(app)
	# The real app must have already called quit(2) synchronously from _ready.
	if app._close_pending and app.storage==null and app.archive==null and app.ui==null and app.audio==null:
		print("STILLWATER_FIELD_CASE_REFUSED storage=none archive=none ui=none audio=none")
		return
	printerr("STILLWATER_FIELD_CASE_INVALID_GUARD")
	quit(3)

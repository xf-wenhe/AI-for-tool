extends SceneTree
## No seed path. A full campaign on a fresh QA profile is mandatory.
## --headless --fixed-fps 60 --quit-after 190000 --script res://tests/ghost_station_after_clear_source.gd
## Add -- --ordinary for a non-Story main campaign.
const Main := preload("res://scripts/game.gd")
const Route := preload("res://tests/ghost_station_after_clear.gd")


func _initialize() -> void:
	call_deferred("_start")


func _start() -> void:
	var args := OS.get_cmdline_user_args()
	if DisplayServer.get_name()!="headless" or (not args.is_empty() and args!=PackedStringArray(["--ordinary"])):
		quit(2)
		return
	var app := Main.new()
	app.isolated=true
	root.add_child(app)
	var route := Route.new()
	route.process_mode=Node.PROCESS_MODE_ALWAYS
	root.add_child(route)
	var ok := await route.from_fresh(app)
	await app._drain_audio()
	if ok:
		print("STILLWATER_GHOST_SOURCE_OK unseeded=true ordinary=",args.has("--ordinary"))
	quit(0 if ok else 2)

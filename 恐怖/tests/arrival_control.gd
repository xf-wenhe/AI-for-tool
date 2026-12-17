extends SceneTree
## State-machine test without a window. It explicitly drives submission events;
## only cold_windows.ps1 measures genuine GL presentations.
class Arrival:
	extends "res://scripts/arrival.gd"
	# Headless Window.mode is always minimized. Exercise both transitions.
	var minimized := false
	func _minimized() -> bool:
		return minimized

var app
var checks := 0
var errors := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, reason: String) -> void:
	checks += 1
	if not ok:
		printerr("ARRIVAL_FAIL ", reason)
		errors += 1


func _arm() -> void:
	app._set_mode(app.LOADING)
	app._destroy_session()
	app._arrival = Arrival.new()
	app._arrival.prepare(0,{},true,false,false)
	app.ui.cover(app._arrival)


func _run() -> void:
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await process_frame
	_arm()
	var card: Arrival = app._arrival
	_check(card.is_visible_in_tree() and card.font != null and paused, "cover")
	_check(not app.audio.can_process() and app.player == null,"before construction")
	app._load_step()
	_check(app.session == null, "cannot build early")
	card._submitted()
	app._load_step()
	_check(app.practice and app.player != null and not app.player.can_process(), "room hidden")
	for _n in Arrival.WARM_DRAWS - 1:
		card._submitted()
		app._load_step()
		_check(app.mode == "loading" and app.playing_time == 0. and paused, "no early play")
	card._submitted()
	app._load_step()
	_check(not paused and app.mode == "play" and app._arrival == null, "admit")
	_arm()
	app._arrival._last_draw = Time.get_ticks_msec() - Arrival.NO_DRAW_MS - 1
	app._load_step()
	_check(app.mode == "loading" and app._arrival.pause_on_arrival, "lost surface")
	app._arrival._last_draw = Time.get_ticks_msec() - Arrival.NO_DRAW_MS - 1
	app._load_step()
	_check(paused and app.mode == "pause" and app._arrival == null, "no draw fallback")
	_arm()
	var key := InputEventKey.new()
	key.keycode = KEY_ESCAPE
	key.physical_keycode = KEY_ESCAPE
	key.pressed = true
	app._input(key)
	app._arrival._submitted()
	app._load_step()
	for _n in Arrival.WARM_DRAWS:
		app._arrival._submitted()
	app._load_step()
	_check(app.mode == "pause" and app.playing_time == 0., "cancel before control")
	_arm()
	app._arrival.minimized = true
	app._load_step()
	app._load_step()
	_check(paused and app.mode=="pause", "minimize safety")
	_arm()
	app._home()
	_check(app.mode == "home" and not app.session and app._arrival == null, "cancelled transition")
	_check(DirAccess.get_files_at(app.storage.directory).is_empty(),"practice left no campaign state")
	await app._drain_audio()
	print("STILLWATER_ARRIVAL checks=",checks," errors=",errors)
	quit(0 if errors==0 else 1)

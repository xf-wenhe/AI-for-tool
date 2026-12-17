extends SceneTree
## Input-only navigation through long records, including an unplug event handler.
var app
var errors := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _assert(ok: bool, subject: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		printerr("ACCESS_FAIL: ", subject)


func _wait(n: int) -> void:
	for _i in n:
		await physics_frame


func _axis(axis: JoyAxis, value: float) -> void:
	var event := InputEventJoypadMotion.new()
	event.device = 12
	event.axis = axis
	event.axis_value = value
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _key(key: Key) -> void:
	for on in [true, false]:
		var event := InputEventKey.new()
		event.keycode = key
		event.physical_keycode = key
		event.pressed = on
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await process_frame


func _run() -> void:
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await process_frame
	await _key(KEY_DOWN)
	await _key(KEY_ENTER)
	if app.mode != "play" or not app.practice:
		push_error("Keyboard title navigation failed")
		quit(2)
		return
	await _wait(9)
	await _key(KEY_J)
	_assert(app.mode == "details" and paused, "journal from keyboard")
	await _key(KEY_TAB)
	_assert(app.mode == "play", "close journal with tab")
	var page := "值班记录  /  塔内传回第七声回铃。\n".repeat(52)
	app._details("LOG / 07", "值班日志", page, "play")
	await _wait(5)
	var scroll: ScrollContainer = app.ui._navigation._scroll
	_assert(scroll.get_v_scroll_bar().max_value > 900., "long article has overflow")
	await _key(KEY_PAGEDOWN)
	_assert(scroll.scroll_vertical >= 345, "page down")
	var previous := scroll.scroll_vertical
	await _key(KEY_END)
	_assert(scroll.scroll_vertical > previous + 300, "end")
	await _key(KEY_HOME)
	_assert(scroll.scroll_vertical == 0, "home")
	await _key(KEY_DOWN)
	_assert(scroll.scroll_vertical > 40, "down scroll")
	_axis(JOY_AXIS_RIGHT_Y, .9)
	await _wait(18)
	_assert(app.ui.gauge.pad and scroll.scroll_vertical > 145, "right stick scroll")
	_axis(JOY_AXIS_RIGHT_Y, .0)
	await _wait(4)
	previous = scroll.scroll_vertical
	_axis(JOY_AXIS_LEFT_Y, -.92)
	await _wait(3)
	_axis(JOY_AXIS_LEFT_Y, .0)
	_assert(scroll.scroll_vertical < previous, "left stick scroll")
	_axis(JOY_AXIS_RIGHT_Y, .86)
	await _wait(4)
	app._controller_changed(12, false)
	previous = scroll.scroll_vertical
	await _wait(9)
	_assert(not app.ui.gauge.pad and scroll.scroll_vertical == previous, "unplug stops scrolling")
	_axis(JOY_AXIS_RIGHT_Y, .0)
	await _key(KEY_ESCAPE)
	_axis(JOY_AXIS_RIGHT_X, -.75)
	await _wait(3)
	_axis(JOY_AXIS_RIGHT_X, .0)
	app._controller_changed(12, false)
	_assert(app.mode == "pause" and paused, "active controller lost safely")
	await _key(KEY_ESCAPE)
	_assert(app.mode == "play" and not paused, "keyboard resume after controller loss")
	app._home()
	await app._drain_audio()
	print("STILLWATER_ACCESS checks=",checks," errors=",errors)
	quit(0 if errors == 0 else 1)

extends RefCounted

# Runs only in the isolated installation diagnostic. Events go through the actual
# application's InputMap and native GUI focus system, never the Windows desktop.
const DEVICE := 12
var app
var failures := []
var checks := 0
var _phase: Callable


func _expect(condition: bool, key: String) -> bool:
	checks += 1
	if not condition:
		failures.append(key)
		printerr("STILLWATER_PAD_FAIL ", key)
	return condition


func _button(key: JoyButton, down: bool) -> void:
	var event := InputEventJoypadButton.new()
	event.device = DEVICE
	event.button_index = key
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _press(key: JoyButton) -> void:
	_button(key, true)
	await app.get_tree().process_frame
	_button(key, false)
	await app.get_tree().process_frame


func _axis(axis: JoyAxis, value: float) -> void:
	var event := InputEventJoypadMotion.new()
	event.device = DEVICE
	event.axis = axis
	event.axis_value = value
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _ticks(count: int) -> void:
	for _i in count:
		await app.get_tree().physics_frame


func _focus() -> Control:
	return app.get_viewport().gui_get_focus_owner()


func run(application, trace := Callable()) -> bool:
	app = application
	_phase = trace
	if not app.isolated or app.mode != "home" or not app.checkpoint.is_empty():
		return false
	await app.get_tree().process_frame
	var initial := _focus()
	_axis(JOY_AXIS_LEFT_Y, .08)
	await _ticks(3)
	_expect(_focus() == initial, "home deadzone")
	_axis(JOY_AXIS_LEFT_Y, .87)
	await _ticks(3)
	_axis(JOY_AXIS_LEFT_Y, 0.)
	_expect(_focus() != initial and app.ui.gauge.pad, "stick navigation")
	await _press(JOY_BUTTON_DPAD_DOWN)
	await _press(JOY_BUTTON_DPAD_DOWN)
	await _press(JOY_BUTTON_A)
	if not _expect(app.mode == "settings" and _focus() is HSlider, "settings and initial focus"):
		return false
	var before: float = app.options.volume
	await _press(JOY_BUTTON_DPAD_RIGHT)
	_expect(app.options.volume > before, "volume adjustment")
	await _press(JOY_BUTTON_DPAD_LEFT)
	_expect(is_equal_approx(app.options.volume, before), "volume restoration")
	for _i in 4:
		await _press(JOY_BUTTON_DPAD_DOWN)
	if _expect(_focus() is Button and _focus().toggle_mode, "toggle focus"):
		var toggle: Button = _focus()
		var original := toggle.button_pressed
		await _press(JOY_BUTTON_A)
		_expect(toggle.button_pressed != original, "activate toggle")
		await _press(JOY_BUTTON_A)
		_expect(toggle.button_pressed == original, "reset toggle")
	await _press(JOY_BUTTON_B)
	if not _expect(app.mode == "home", "settings return"):
		return false
	await _press(JOY_BUTTON_DPAD_DOWN)
	await _press(JOY_BUTTON_A)
	for _i in 64:
		if app.mode != "loading":
			break
		await app.get_tree().process_frame
	if not _expect(app.mode == "play" and app.practice and app.player != null, "enter practice"):
		return false
	if _phase.is_valid():
		_phase.call("pad/practice")
	await _ticks(8)
	var player = app.player
	var start: Vector3 = player.global_position
	_axis(JOY_AXIS_LEFT_Y, -.12)
	await _ticks(6)
	_expect(start.distance_to(player.global_position) < .015, "movement deadzone")
	_axis(JOY_AXIS_LEFT_Y, -.97)
	await _ticks(26)
	_axis(JOY_AXIS_LEFT_Y, .0)
	await _ticks(12)
	_expect(player.global_position.z < start.z - 1., "left stick movement")
	if not _expect(player.target_id == "panel" and app.ui.gauge.prompt.contains("A"), "context prompt"):
		return false
	while Time.get_ticks_msec() - app._last_input < 205:
		await app.get_tree().process_frame
	await _press(JOY_BUTTON_A)
	_expect("panel" in app.mission.snapshot().completed, "interact with A")
	await _press(JOY_BUTTON_Y)
	_expect(not player.light_on, "light with Y")
	_button(JOY_BUTTON_B, true)
	await _ticks(8)
	_expect(player.crouched, "crouch with B")
	_button(JOY_BUTTON_B, false)
	await _ticks(6)
	_expect(not player.crouched, "release B")
	var heading: float = player.rotation.y
	_axis(JOY_AXIS_RIGHT_X, .86)
	_axis(JOY_AXIS_RIGHT_Y, .36)
	await _ticks(13)
	_axis(JOY_AXIS_RIGHT_X, .0)
	_axis(JOY_AXIS_RIGHT_Y, .0)
	_expect(player.rotation.y < heading - .12 and player.camera.rotation.x < -.02, "right stick camera")
	_button(JOY_BUTTON_LEFT_SHOULDER, true)
	_axis(JOY_AXIS_LEFT_X, 1.)
	await _ticks(18)
	_expect(player.stamina < .999 and player.global_position.x > .32, "sprint with LB")
	_axis(JOY_AXIS_LEFT_X, .0)
	_button(JOY_BUTTON_LEFT_SHOULDER, false)
	await _ticks(14)
	await _press(JOY_BUTTON_BACK)
	if not _expect(app.mode == "details" and app.get_tree().paused, "View opens diary"):
		return false
	_button(JOY_BUTTON_B, true)
	await _ticks(8)
	_expect(not player.crouched, "dismiss diary without crouching")
	_button(JOY_BUTTON_B, false)
	await _ticks(2)
	_expect(app.mode == "play", "resume from diary")
	await _press(JOY_BUTTON_START)
	if not _expect(app.mode == "pause", "Menu pauses"):
		return false
	await _press(JOY_BUTTON_DPAD_DOWN)
	await _press(JOY_BUTTON_A)
	_expect(app.mode == "details", "open diary from pause")
	await _press(JOY_BUTTON_B)
	_expect(app.mode == "pause", "return to pause")
	await _press(JOY_BUTTON_A)
	_expect(app.mode == "play", "A resumes")
	if _phase.is_valid():
		_phase.call("pad/resume")
	await _press(JOY_BUTTON_START)
	for _i in 5:
		await _press(JOY_BUTTON_DPAD_DOWN)
	await _press(JOY_BUTTON_A)
	if not _expect(app.mode == "details", "exit confirmation"):
		return false
	await _press(JOY_BUTTON_DPAD_RIGHT)
	await _press(JOY_BUTTON_A)
	_expect(app.mode == "home" and app.checkpoint.is_empty(), "return home without campaign changes")
	print("STILLWATER_PAD_CHECKS=", checks, " failures=", failures.size())
	if failures.is_empty():
		print("STILLWATER_PAD_OK")
	return failures.is_empty()

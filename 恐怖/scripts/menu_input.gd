extends RefCounted

# Let native buttons and sliders own activation. Handle menu navigation here so
# holding a stick, a D-pad or a keyboard can scroll long records predictably.
const BUTTONS := {
	JOY_BUTTON_DPAD_LEFT: SIDE_LEFT, JOY_BUTTON_DPAD_RIGHT: SIDE_RIGHT,
	JOY_BUTTON_DPAD_UP: SIDE_TOP, JOY_BUTTON_DPAD_DOWN: SIDE_BOTTOM
}

var _owner: CanvasLayer
var _scroll: ScrollContainer
var _next_move := 0
var _direction := -1
var _axis := -1
var _scroll_axis := 0.
var _fraction := 0.
var _focused := true
var _held := {}
var _stale := {}


func _init(layer: CanvasLayer) -> void:
	_owner = layer


func reset(scroll: ScrollContainer = null) -> void:
	_scroll = scroll
	# Key-up may go to gameplay after a page closes. Don't mistake that old
	# page's presses for held bindings the next time the window loses focus.
	_held.clear()
	if _focused:
		_stale.clear()
	stop_motion()


func stop_motion() -> void:
	_next_move = 0
	_direction = -1
	_axis = -1
	_fraction = 0.
	_scroll_axis = .0


# Menu repeat is clock-driven. A background window may never get a button-up
# or centred stick, so don't carry a pending repeat through an Alt+Tab.
func application_focus(focused: bool) -> void:
	_focused = focused
	if not focused:
		_stale.merge(_held,true)
		_held.clear()
		stop_motion()


func suppress(event: InputEvent) -> bool:
	# Distinguish sources so a different pad can immediately navigate. Retire
	# old releases without activating a button that was armed before blur.
	var id: Vector3i
	var value: int
	if event is InputEventKey:
		var code: Key = event.physical_keycode if event.physical_keycode else event.keycode
		id = Vector3i(0,event.device,code)
		value = int(event.pressed)
	elif event is InputEventMouseButton:
		id = Vector3i(1,event.device,event.button_index)
		value = int(event.pressed)
	elif event is InputEventJoypadButton:
		id = Vector3i(2,event.device,event.button_index)
		value = int(event.pressed)
	elif event is InputEventJoypadMotion:
		if event.axis not in [JOY_AXIS_LEFT_X,JOY_AXIS_LEFT_Y,JOY_AXIS_RIGHT_Y]:
			return not _focused
		id = Vector3i(3,event.device,event.axis)
		var center := .23 if event.axis == JOY_AXIS_RIGHT_Y else .31
		value = 0 if absf(event.axis_value) <= center else int(signf(event.axis_value))
	else:
		return not _focused
	if value == 0:
		_held.erase(id)
		var stale := _stale.erase(id)
		return stale or not _focused
	if not _focused:
		_stale[id] = value
		return true
	if event is InputEventKey and event.echo:
		return not _held.has(id)
	if (event is InputEventJoypadMotion or event is InputEventJoypadButton) and _stale.get(id) == value:
		return true
	_stale.erase(id)
	_held[id] = value
	return false


func _overflow() -> bool:
	if not is_instance_valid(_scroll):
		return false
	var bar := _scroll.get_v_scroll_bar()
	return bar.max_value > bar.page + 1.


func _step(side: int) -> void:
	if _overflow() and side in [SIDE_TOP, SIDE_BOTTOM]:
		_scroll.scroll_vertical += -59 if side == SIDE_TOP else 59
		return
	var item := _owner.get_viewport().gui_get_focus_owner()
	if item == null:
		if is_instance_valid(_owner._focus):
			_owner._focus.grab_focus()
		return
	if item is HSlider and side in [SIDE_LEFT, SIDE_RIGHT]:
		item.value += item.step * (-1. if side == SIDE_LEFT else 1.)
		return
	var next := item.find_valid_focus_neighbor(side)
	if is_instance_valid(next):
		next.grab_focus()


func _move(side: int, axis: int) -> void:
	if side == _direction and axis == _axis:
		return
	_direction = side
	_axis = axis
	_step(side)
	_next_move = Time.get_ticks_msec() + 374


func process(delta: float) -> void:
	if _direction != -1 and Time.get_ticks_msec() >= _next_move:
		_step(_direction)
		_next_move = Time.get_ticks_msec() + 112
	if not is_zero_approx(_scroll_axis) and _overflow():
		_fraction += _scroll_axis * 517. * delta
		var line := int(_fraction)
		_scroll.scroll_vertical += line
		_fraction -= line


func handle(event: InputEvent) -> bool:
	if event is InputEventJoypadButton and BUTTONS.has(event.button_index):
		var side: int = BUTTONS[event.button_index]
		if event.pressed:
			_move(side, -1)
		elif _direction == side:
			_direction = -1
		return true
	if event is InputEventJoypadMotion:
		if event.axis == JOY_AXIS_RIGHT_Y:
			_scroll_axis = event.axis_value if absf(event.axis_value) > .23 else .0
			return true
		if event.axis not in [JOY_AXIS_LEFT_X, JOY_AXIS_LEFT_Y]:
			return false
		var amount: float = event.axis_value
		if absf(amount) < .31:
			if _axis == event.axis:
				_direction = -1
				_axis = -1
		elif absf(amount) > .59:
			if event.axis == JOY_AXIS_LEFT_X:
				_move(SIDE_LEFT if amount < 0. else SIDE_RIGHT, event.axis)
			else:
				_move(SIDE_TOP if amount < 0. else SIDE_BOTTOM, event.axis)
		return true
	if event is InputEventKey and event.pressed and _overflow():
		match event.keycode:
			KEY_UP: _step(SIDE_TOP)
			KEY_DOWN: _step(SIDE_BOTTOM)
			KEY_PAGEUP: _scroll.scroll_vertical -= 367
			KEY_PAGEDOWN: _scroll.scroll_vertical += 367
			KEY_HOME: _scroll.scroll_vertical = 0
			KEY_END: _scroll.scroll_vertical = int(_scroll.get_v_scroll_bar().max_value)
			_: return false
		return true
	return false

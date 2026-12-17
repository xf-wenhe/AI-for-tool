extends SceneTree

# App-local input only. This does not look for or drive a hardware controller.
var game


func _initialize() -> void:
	call_deferred("_run")


func _button(label: String, key: int, pad := false) -> void:
	for down in [true, false]:
		var event: InputEvent
		if pad:
			event = InputEventJoypadButton.new()
			event.device = 12
			event.button_index = key
		else:
			event = InputEventKey.new()
			event.physical_keycode = key
			event.keycode = key
		event.pressed = down
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await process_frame
	var owner := root.gui_get_focus_owner()
	var node := "-"
	if owner != null:
		node = owner.text if owner is Button else owner.get_class()
	print("PROBE ", label, " mode=",game.mode, " focus=",node)


func _run() -> void:
	game = load("res://Main.tscn").instantiate()
	game.isolated = true
	root.add_child(game)
	await process_frame
	for action in ["ui_accept","ui_cancel","ui_up","ui_down","ui_left","ui_right"]:
		var names := []
		for k in InputMap.action_get_events(action):
			names.append(k.as_text())
		print(action, " ", names)
	var focused := root.gui_get_focus_owner()
	print("PROBE home=", focused.text if focused else "unfocused")
	await _button("Down", KEY_DOWN)
	await _button("Enter", KEY_ENTER)
	await _button("J", KEY_J)
	var scroll = game.ui._page.find_child("*", true, false) if game.ui._page else null
	print("PROBE journal root=", scroll)
	await _button("Escape", KEY_ESCAPE)
	await _button("Escape", KEY_ESCAPE)
	await _button("D-pad down", JOY_BUTTON_DPAD_DOWN, true)
	await _button("A", JOY_BUTTON_A, true)
	await _button("B", JOY_BUTTON_B, true)
	game._home()
	game._decide("options")
	await _button("Up", KEY_UP)
	await _button("Pad Up", JOY_BUTTON_DPAD_UP, true)
	await _button("B", JOY_BUTTON_B, true)
	await game._drain_audio()
	quit()

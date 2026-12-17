extends SceneTree
const Keys := preload("res://scripts/input_bindings.gd")
const Player := preload("res://scripts/player.gd")
var errors := 0
var checks := 0


func _check(condition: bool, what: String) -> void:
	checks += 1
	if not condition:
		errors += 1
		printerr("INPUT_BINDINGS_FAIL ",what)


func _event(code: Key, pressed := true) -> InputEventKey:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = KEY_L
	event.pressed = pressed
	return event


func _send(code: Key, pressed: bool) -> void:
	Input.parse_input_event(_event(code,pressed))
	Input.flush_buffered_events()


func _fixed() -> Dictionary:
	var keep := {}
	for action in InputMap.get_actions():
		if not (action.begins_with("sw_") or action.begins_with("ui_")):
			continue
		var rows := []
		for ev in InputMap.action_get_events(action):
			if ev is InputEventKey and Keys.supported(ev.physical_keycode) and Keys.DEFAULTS.has(action.trim_prefix("sw_")):
				continue
			rows.append(ev.as_text())
		keep[action] = [rows, InputMap.action_get_deadzone(action)]
	return keep


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	for invalid in [null, [], 1, "W", {"forward":true}, {"forward":KEY_ESCAPE},
			{"use": KEY_CTRL}, {"use": KEY_SHIFT}, {"back":"83"}, {"light": 65.5},
			{"left": INF}, {"right": NAN}, {"up": KEY_Q}, {"left":KEY_W}, {1:KEY_Q},
			{"log": KEY_TAB}, {"use": KEY_SPACE}, {"light": KEY_F11}, {"use": KEY_UP}]:
		_check(Keys.compact(invalid).is_empty(),"reject " + str(invalid))
	for code in [KEY_ESCAPE, KEY_SPACE, KEY_ENTER, KEY_TAB, KEY_F11, KEY_CTRL, KEY_META, KEY_ALT, KEY_LEFT, KEY_HOME]:
		_check(Keys.from_event(_event(code))==KEY_NONE,"reserve "+str(code))
	var shift := _event(KEY_SHIFT)
	shift.shift_pressed = true
	_check(Keys.from_event(shift)==KEY_SHIFT,"Shift alone")
	var key := _event(KEY_Q)
	_check(Keys.from_event(key)==KEY_Q,"physical Q not logical L")
	for attr in ["alt_pressed","meta_pressed","ctrl_pressed","shift_pressed","echo"]:
		key.set(attr,true)
		_check(Keys.from_event(key)==KEY_NONE,"reject "+attr)
		key.set(attr,false)
	key.pressed = false
	_check(Keys.from_event(key)==KEY_NONE,"keyup not candidate")
	for a in Keys.DEFAULTS:
		for b in Keys.DEFAULTS:
			if a == b:
				continue
			var draft := Keys.new()
			_check(draft.request(a,Keys.DEFAULTS[b]) == "conflict" and not draft.changed() and draft.conflict()==b,"conflict offered")
			_check(draft.request(a,KEY_2)=="pending","no silent pending replacement")
			draft.resolve(false)
			_check(not draft.changed() and draft.snapshot()==Keys.DEFAULTS,"cancel untouched")
			draft.request(a,Keys.DEFAULTS[b])
			draft.resolve(true)
			var result := draft.snapshot()
			_check(draft.changed() and result[a]==Keys.DEFAULTS[b] and result[b]==Keys.DEFAULTS[a],"symmetric swap")
			_check(Keys.normalize(JSON.parse_string(JSON.stringify(result))) == result,"json round trip")
			result.erase(a)
			_check(draft.snapshot().has(a),"no alias")
			draft.reset()
			_check(not draft.changed() and draft.conflict().is_empty(),"reset to defaults")
	Player.install_inputs()
	var fixed := _fixed()
	for action in Keys.DEFAULTS:
		_check(Keys._primary(action).physical_keycode == Keys.DEFAULTS[action],"factory primary "+action)
	var custom := {"forward":KEY_Q,"use":KEY_F,"light":KEY_E,"log":KEY_5,"sprint":KEY_4,"crouch":KEY_SHIFT}
	var active := Keys.normalize(custom)
	_check(Keys.apply(custom) and active.forward == KEY_Q,"custom profile")
	for index in 6:
		_check(Keys.apply(custom),"repeat")
		_check(_fixed()==fixed,"preserve all aliases, non-keyboard controls, menu and deadzones")
		for action in Keys.DEFAULTS:
			_check(Keys._primary(action).physical_keycode == active[action],action+" after repeat")
	_send(KEY_W,true)
	_check(not Input.is_action_pressed("sw_forward"),"W no longer moves")
	_send(KEY_W,false)
	_send(KEY_Q,true)
	_check(Input.is_action_pressed("sw_forward"),"Q now moves")
	_check(Keys.apply({}),"reset while Q held")
	_check(not Input.is_action_pressed("sw_forward"),"no stuck Q on reset")
	_send(KEY_Q,false)
	_send(KEY_W,true)
	_check(Input.is_action_pressed("sw_forward"),"W restored")
	_send(KEY_W,false)
	_check(_fixed()==fixed,"reset keeps all nonprimary controls")
	# Refuse a partial rebind when an action has another owner.
	var extra := _event(KEY_P)
	extra.keycode = KEY_NONE
	InputMap.action_add_event("sw_log",extra)
	_check(not Keys.apply(custom) and Keys._primary("forward").physical_keycode==KEY_W,"failed preflight changes nothing")
	InputMap.action_erase_event("sw_log",extra)
	print("INPUT_BINDING_UNIT checks=",checks," failures=",errors)
	quit(0 if errors==0 else 1)

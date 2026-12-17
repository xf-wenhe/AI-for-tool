extends RefCounted
## Self-contained settings subpage. Until Apply, neither the live InputMap nor
## the profile is touched. The parent owns when settings are saved to disk.
const Keys := preload("res://scripts/input_bindings.gd")
var _host
var _ui
var _draft: Keys
var _stage := ""
var _target := "forward"
var _in_menu := false
var _reason: Label


func _init(host) -> void:
	_host = host


func open() -> void:
	_ui = _host.ui
	_draft = Keys.new(_host.options.get("bindings"))
	_in_menu = _host._return_to == _host.HOME
	_host._set_mode(_host.REBIND)
	_grid("forward")


func _grid(focus: String, status := "") -> void:
	_stage = "grid"
	_reason = null
	var frame: Control = _ui._book_page("SYSTEM   /   03", "键盘设置", _in_menu)
	var note := "选择动作后按新键。按标准键盘位置识别字母、数字或 Shift，不支持组合键。"
	_ui._locate(_ui._text(frame,note,20,_ui.COOL),0.,0.,0,131,1000,44)
	var values := _draft.snapshot()
	var items: Array = Keys.DEFAULTS.keys() + ["defaults","cancel","apply"]
	var footer := {"defaults":"恢复默认","cancel":"取消     [ Esc ]","apply":"应用按键"}
	var buttons: Array[Button] = []
	for i in items.size():
		var action: String = items[i]
		var label: String = footer.get(action,"")
		if i < 9:
			label = Keys.LABELS[action] + "       /       " + Keys.label(values[action])
		var button: Button = _ui._button(frame,label,"bind_" + action,focus == action)
		button.custom_minimum_size = Vector2(292.,55.)
		var y := 187 + 82 * (i / 3) if i < 9 else 598
		_ui._locate(button,0.,0.,341 * (i % 3),y,319,61)
		buttons.append(button)
	for i in buttons.size():
		var b := buttons[i]
		if i >= 3:
			b.focus_neighbor_top = b.get_path_to(buttons[i-3])
		if i < 9:
			b.focus_neighbor_bottom = b.get_path_to(buttons[i+3])
		if i % 3 > 0:
			b.focus_neighbor_left = b.get_path_to(buttons[i-1])
		if i % 3 < 2:
			b.focus_neighbor_right = b.get_path_to(buttons[i+1])
	var fallback := "固定备用键     /     空格或左键调查    ·    Ctrl 蹲行    ·    Tab 日志    ·    方向键环视"
	_ui._locate(_ui._text(frame,fallback,19,_ui.DIM),0.,0.,0,452,1004,44)
	if status.is_empty():
		status = "有尚未应用的改动。" if _draft.changed() else "菜单、Esc、F11、鼠标和手柄不受影响。"
	_ui._locate(_ui._text(frame,status,20,_ui.ACCENT),0.,0.,0,514,1004,45)


func _capture(action: String) -> void:
	_stage = "listen"
	_target = action
	_ui.details("KEY   /   INPUT","按下新键   ·   " + Keys.LABELS[action],
		"当前按键   /   " + Keys.label(_draft.snapshot()[action]) + "\n\n可选字母 A–Z、数字 0–9 或 Shift。按 Esc 取消。",
		_in_menu,[["bind_back","取消     [ Esc ]"]])
	_reason = _ui._navigation._scroll.get_child(0)


func intercept(event: InputEvent) -> bool:
	if not event is InputEventKey:
		return false
	if _stage != "listen":
		return event.is_action_pressed("sw_fullscreen")
	if not event.pressed or event.echo:
		return true
	if event.physical_keycode == KEY_ESCAPE or event.keycode == KEY_ESCAPE:
		cancel()
		return true
	var code := Keys.from_event(event)
	var result := _draft.request(_target,code)
	match result:
		"conflict":
			var other := _draft.conflict()
			_stage = "offer"
			var current := Keys.label(_draft.snapshot()[_target])
			var next := Keys.label(code)
			var text: String = next + " 已用于「" + Keys.LABELS[other] + "」。\n\n交换后：\n「" + Keys.LABELS[_target] + "」使用 " + next + "\n「" + Keys.LABELS[other] + "」使用 " + current
			_ui.details("KEY   /   CONFLICT","交换按键？",text,_in_menu,
				[["bind_back","取消"],["bind_swap","确认交换"]])
		"same","changed":
			_grid(_target)
		_:
			_reason.text = "这个按键或组合键不可用。\n\n请按单个字母、数字或 Shift。按 Esc 取消。"
	return true


func lose_focus() -> void:
	if _stage == "listen":
		cancel()


func cancel() -> void:
	if _stage == "grid":
		if not _draft.changed():
			_leave()
		else:
			_stage = "discard"
			_ui.details("KEY   /   CANCEL","放弃按键改动？","尚未应用的按键改动不会保留。",_in_menu,
				[["bind_back","继续编辑"],["bind_discard","放弃改动"]])
	else:
		_draft.resolve(false)
		_grid("cancel" if _stage == "discard" else _target)


func choose(action: String) -> void:
	if action in ["bind_cancel","bind_back"] and (_stage != "grid" or action == "bind_cancel"):
		cancel()
	elif action == "bind_swap" and _stage == "offer":
		_draft.resolve(true)
		_grid(_target,"已交换，应用后生效。")
	elif action == "bind_discard" and _stage == "discard":
		_leave()
	elif _stage == "grid" and action.begins_with("bind_"):
		var id := action.trim_prefix("bind_")
		if id in Keys.DEFAULTS:
			_capture(id)
		elif id == "defaults":
			_draft.reset()
			_grid("defaults","已恢复默认布局，应用后生效。")
		elif id == "apply":
			var profile := Keys.compact(_draft.snapshot())
			if not Keys.apply(profile):
				_grid("apply","当前输入配置无法更新，原按键未改变。")
				return
			if profile.is_empty():
				_host.options.erase("bindings")
			else:
				_host.options["bindings"] = profile
			_host._apply()
			_leave()


func _leave() -> void:
	_draft = null
	_stage = ""
	_reason = null
	_host._set_mode(_host.OPTIONS)
	_ui.settings(_host.options,_in_menu)
	_ui.focus_bindings()


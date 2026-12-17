extends RefCounted
## Real first settings slider, real native input routing and monotonic repeat
## timers. Synthetic app-focus notifications, never Windows focus/messages.
## No OS cursor capture, no hardware requirement, no personal preferences.
const PAD := 12
const NEW_PAD := 13
var app
var checks := 0
var errors := 0
var folder := ""
var slider: HSlider
var _report: Callable


func _stage(key: String) -> void:
	if _report.is_valid():
		_report.call("menu_focus/"+key)


func _check(ok: bool, label: String) -> bool:
	checks += 1
	if not ok:
		errors += 1
		printerr("MENU_FOCUS_FAIL ",label)
	return ok


func _wait(ms: int) -> void:
	var until := Time.get_ticks_msec() + ms
	while Time.get_ticks_msec() < until:
		OS.delay_msec(4)
		await app.get_tree().process_frame
	await app.get_tree().process_frame


func _focus(focused: bool) -> void:
	# Only this game's tree. The app itself stays isolated for its whole life.
	app.propagate_notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN if focused else Node.NOTIFICATION_APPLICATION_FOCUS_OUT)


func _feed(ev: InputEvent) -> void:
	Input.parse_input_event(ev)
	Input.flush_buffered_events()


func _button(button: JoyButton, down: bool, pad := PAD) -> void:
	var event := InputEventJoypadButton.new()
	event.device = pad
	event.button_index = button
	event.pressed = down
	_feed(event)


func _axis(axis: JoyAxis, value: float) -> void:
	var event := InputEventJoypadMotion.new()
	event.device = PAD
	event.axis = axis
	event.axis_value = value
	_feed(event)


func _key(down: bool, echo := false, code := KEY_RIGHT) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = down
	event.echo = echo
	_feed(event)


func _held(source: String, down: bool) -> void:
	match source:
		"pad": _button(JOY_BUTTON_DPAD_RIGHT,down)
		"stick": _axis(JOY_AXIS_LEFT_X,.89 if down else 0.)
		"key": _key(down)


func _settings(source: String) -> void:
	var initial := slider.value
	_held(source,true)
	await app.get_tree().process_frame
	var first := slider.value
	_check(first > initial,source+" initial press")
	await _wait(438)
	var before := slider.value
	if source!="key":
		_check(before > first,source+" focused repeat works")
	_focus(false)
	# A blocked release cannot be assumed. Ignore incoming events including
	# another device while Windows is delivering background controller data.
	_button(JOY_BUTTON_DPAD_LEFT,true,NEW_PAD)
	_button(JOY_BUTTON_DPAD_LEFT,false,NEW_PAD)
	_key(true,false,KEY_LEFT)
	_key(false,false,KEY_LEFT)
	if source=="stick":
		_axis(JOY_AXIS_LEFT_X,.91)
	await _wait(379)
	var away := slider.value
	_check(is_equal_approx(away,before),source+" repeat while unfocused")
	_focus(true)
	if source=="stick":
		_axis(JOY_AXIS_LEFT_X,.86)
	elif source=="pad":
		_button(JOY_BUTTON_DPAD_RIGHT,true)
	await _wait(282)
	var returned := slider.value
	_check(is_equal_approx(returned,away),source+" stale repeat after focus")
	if source=="key":
		_key(true,true)
		await app.get_tree().process_frame
		_check(is_equal_approx(returned,slider.value),"keyboard stale OS echo on refocus")
	_held(source,false)
	await app.get_tree().process_frame
	print("MENU_FOCUS source=",source," initial=%.2f first=%.2f before=%.2f away=%.2f returned=%.2f echo=%.2f" % [initial,first,before,away,returned,slider.value])
	var after := slider.value
	_held(source,true)
	await app.get_tree().process_frame
	_check(slider.value > after,source+" fresh press works")
	if source=="key":
		var fresh := slider.value
		_key(true,true)
		await app.get_tree().process_frame
		_check(slider.value>fresh,"keyboard repeat works after fresh press")
	_held(source,false)
	await app.get_tree().process_frame
	slider.value = initial
	_check(app.get_viewport().gui_get_focus_owner()==slider and is_equal_approx(app.options.volume,initial),source+" restored original")


func _disconnect() -> void:
	var initial := slider.value
	_button(JOY_BUTTON_DPAD_RIGHT,true)
	await app.get_tree().process_frame
	var old := slider.value
	app._controller_changed(PAD,false)
	await _wait(435)
	_check(is_equal_approx(old,slider.value) and not app.ui.gauge.pad,"disconnect clears repeat")
	app._controller_changed(NEW_PAD,true)
	_button(JOY_BUTTON_DPAD_LEFT,true,NEW_PAD)
	_button(JOY_BUTTON_DPAD_LEFT,false,NEW_PAD)
	_button(JOY_BUTTON_DPAD_RIGHT,false)
	await app.get_tree().process_frame
	_check(app.ui.gauge.pad and app._active_pad==NEW_PAD and is_equal_approx(initial,slider.value),"new controller in opposite direction")
	slider.value = initial


func _background_menu() -> void:
	var prior: Dictionary = app.options.duplicate(true)
	_focus(false)
	for key in [KEY_F11,KEY_TAB,KEY_ESCAPE]:
		_key(true,false,key)
		_key(false,false,key)
	for button in [JOY_BUTTON_B,JOY_BUTTON_START,JOY_BUTTON_A]:
		_button(button,true)
		_button(button,false)
	await app.get_tree().process_frame
	_focus(true)
	await app.get_tree().process_frame
	_check(app.mode=="settings" and app.options==prior and app.get_viewport().gui_get_focus_owner()==slider,"ignore unfocused menu shortcuts")
	_check(DirAccess.get_files_at(folder).is_empty(),"no implicit preference write")


func _scroll() -> void:
	app._home()
	app._details("READING","记录","潮水经过第七声铃。\n".repeat(100),app.HOME)
	await _wait(80)
	var box: ScrollContainer = app.ui._navigation._scroll
	_axis(JOY_AXIS_RIGHT_Y,.94)
	await _wait(140)
	var before := box.scroll_vertical
	_check(before>0,"journal stick scroll before focus loss")
	_focus(false)
	await _wait(164)
	var away := box.scroll_vertical
	_check(away==before,"journal drift in background")
	_focus(true)
	_axis(JOY_AXIS_RIGHT_Y,.91)
	await _wait(142)
	var returned := box.scroll_vertical
	_check(returned==away,"journal drift on refocus")
	_axis(JOY_AXIS_RIGHT_Y,0.)
	_axis(JOY_AXIS_RIGHT_Y,-.9)
	await _wait(90)
	_axis(JOY_AXIS_RIGHT_Y,0.)
	_check(box.scroll_vertical < returned,"journal fresh input works")
	print("MENU_FOCUS source=scroll before=",before," away=",away," returned=",returned," fresh=",box.scroll_vertical)


func _page_handoff() -> void:
	# A pad can be released while playing, where the menu no longer owns it.
	# A later loss of focus must not fence that old press against a new page.
	app._home()
	await app.get_tree().process_frame
	_button(JOY_BUTTON_DPAD_RIGHT,true)
	app._decide("drill")
	await app.get_tree().process_frame
	_button(JOY_BUTTON_DPAD_RIGHT,false)
	if not _check(app.mode==app.PLAY and app.practice,"enter gameplay, release direction there"):
		return
	app._pause()
	app._decide("options")
	await _wait(48)
	var current := app.get_viewport().gui_get_focus_owner() as HSlider
	if not _check(is_instance_valid(current),"new settings page"):
		return
	var initial := current.value
	_focus(false)
	_focus(true)
	_button(JOY_BUTTON_DPAD_RIGHT,true)
	_button(JOY_BUTTON_DPAD_RIGHT,false)
	await app.get_tree().process_frame
	_check(current.value>initial,"old page does not swallow fresh pad input")
	current.value = initial


func run(application, report: Callable) -> bool:
	var args := OS.get_cmdline_user_args()
	if args.size()!=2 or "--check-install" not in args or "--check-menu-focus" not in args:
		return false
	if not application._diagnostic or not report.is_valid():
		return false
	_report = report
	if not await exercise(application):
		return false
	print("STILLWATER_MENU_FOCUS_OK checks=",checks," profile=unchanged pointer=unchanged session=",folder.trim_suffix("/").get_file())
	return true


func _fresh() -> bool:
	var prefix := "user://qa/session_%d_"%OS.get_process_id()
	var suffix := folder.trim_prefix(prefix).trim_suffix("/")
	return app.isolated and app.storage.last_error==OK and app.storage.directory==folder \
		and folder==prefix+suffix+"/" and suffix.is_valid_int() and int(suffix)>0 and suffix==str(int(suffix)) \
		and DirAccess.dir_exists_absolute(folder) and DirAccess.get_files_at(folder).is_empty()


func exercise(application) -> bool:
	if DisplayServer.get_name()!="headless" or not application.isolated or application.mode!="home" \
			or not application.checkpoint.is_empty() or not application.storage or application._walk_campaign:
		return false
	app = application
	folder = app.storage.directory
	if not _check(_fresh(),"fresh QA profile"):
		return false
	var original: Dictionary = app.options.duplicate(true)
	var mouse := Input.mouse_mode
	var back: String = app._return_to
	var last: int = app._last_input
	var clock: float = app.playing_time
	var previous: int = app.chapter
	var device: int = app._active_pad
	var showing_pad: bool = app.ui.gauge.pad
	_stage("start")
	app._decide("options")
	await _wait(32)
	slider = app.get_viewport().gui_get_focus_owner() as HSlider
	if _check(slider!=null and app.mode=="settings","first settings slider"):
		for source in ["pad","stick","key"]:
			await _settings(source)
			_stage(source)
		await _disconnect()
		_stage("reconnect")
		await _background_menu()
		_stage("shortcuts")
		await _scroll()
		_stage("scroll")
		await _page_handoff()
		_stage("handoff")
	app._home()
	app._return_to = back
	app._last_input = last
	app.playing_time = clock
	app.chapter = previous
	app._active_pad = device
	app.ui.set_device(showing_pad)
	await app.get_tree().process_frame
	_check(original==app.options and _fresh() and app.mode=="home","QA read only")
	_check(mouse==Input.mouse_mode and app.checkpoint.is_empty(),"no pointer or campaign changes")
	print("MENU_FOCUS checks=",checks," errors=",errors)
	if errors!=0 or checks!=34:
		return false
	_stage("restore")
	return true

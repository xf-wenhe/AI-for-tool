extends Node
## Opt-in native headless check. A separate launch can replay ONLY the known
## synthetic preferences generated here. No caller-supplied file path is used.
const Store := preload("res://scripts/save_store.gd")
const Keys := preload("res://scripts/input_bindings.gd")
const CUSTOM := {"forward":KEY_Q,"crouch":KEY_K,"light":KEY_E,"use":KEY_F,"log":KEY_L}
const RESTART := "STILLWATER_QA_BINDINGS"
var game
var _phase: Callable
var _keys := {}
var _held := {}
var _metres := .0
var _checks := 0


func _fresh(slot) -> bool:
	var path: String = slot.directory
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	var suffix := path.trim_prefix(prefix).trim_suffix("/")
	return slot.last_error == OK and path == prefix + suffix + "/" and suffix.is_valid_int() and int(suffix) > 0 \
		and suffix == str(int(suffix)) and DirAccess.dir_exists_absolute(path) and DirAccess.get_files_at(path).is_empty()


func _ok(condition: bool, reason: String) -> bool:
	_checks += 1
	if not condition:
		printerr("STILLWATER_BINDINGS_FAIL ",reason," mode=",game.mode," focus=",_focus())
	return condition


func _focus() -> String:
	var button := get_viewport().gui_get_focus_owner()
	return button.text if button is Button else ""


func _event(code: Key, down: bool) -> void:
	if down:
		_held[code] = true
	else:
		_held.erase(code)
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _tap(code: Key) -> void:
	for down in [true,false]:
		_event(code,down)
		await get_tree().process_frame
	await get_tree().process_frame


func _hold(code: Key, frames: int) -> void:
	_event(code,true)
	for i in frames:
		await get_tree().physics_frame
	_event(code,false)
	await get_tree().physics_frame


func _find(text: String) -> bool:
	for i in 12:
		if _focus().contains(text):
			await _tap(KEY_ENTER)
			return true
		await _tap(KEY_DOWN)
	return _ok(false,"no button "+text)


func _edit() -> bool:
	if not await _find("设置与辅助功能"):
		return false
	await _tap(KEY_UP)
	if not _ok(_focus()=="键盘设置","settings shortcut"):
		return false
	await _tap(KEY_ENTER)
	if not _ok(game.mode == "bindings" and _focus().begins_with("前进"),"open grid"):
		return false
	await _tap(KEY_ENTER)
	await _tap(KEY_Q)
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	if not _ok(_focus().begins_with("手电"),"light focus"):
		return false
	await _tap(KEY_ENTER)
	await _tap(KEY_E)
	if not _ok(_focus()=="取消" and game._keyboard._draft.conflict()=="use","swap offered"):
		return false
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _tap(KEY_RIGHT)
	await _tap(KEY_RIGHT)
	if not _ok(_focus().begins_with("值班日志"),"journal focus"):
		return false
	await _tap(KEY_ENTER)
	await _tap(KEY_L)
	await _tap(KEY_UP)
	if not _ok(_focus().begins_with("蹲行"),"crouch focus"):
		return false
	await _tap(KEY_ENTER)
	await _tap(KEY_K)
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	if not _ok(_focus()=="应用按键" and game._keyboard._draft.snapshot()==_keys
			and Keys._primary("use").physical_keycode == KEY_E,"changes staged"):
		return false
	await _tap(KEY_ENTER)
	if not _ok(game.mode=="settings" and _focus()=="键盘设置","applied"):
		return false
	await _tap(KEY_ESCAPE)
	return _ok(game.mode=="home" and game.storage.preferences()==game.options and game.options.get("bindings")==_keys,"persisted")


func _restore(encoded: String) -> bool:
	if encoded.length() > 4096 or encoded.length() < 80:
		return false
	var raw := Marshalls.base64_to_raw(encoded)
	var text := raw.get_string_from_utf8()
	var expected: Dictionary = Store.DEFAULTS.duplicate()
	expected["bindings"] = _keys
	var body := JSON.stringify({"serial":1,"value":expected})
	var known := JSON.stringify({"schema":Store.SCHEMA,"checksum":body.sha256_text(),"data":body})
	if text != known or raw != known.to_utf8_buffer() or not _fresh(game.storage):
		return false
	var file := FileAccess.open(game.storage._path("preferences",1),FileAccess.WRITE)
	if not file:
		return false
	file.store_buffer(raw)
	file.close()
	game.options = game.storage.preferences()
	if game.options != expected or not Keys.apply(game.options.get("bindings")):
		return false
	game._apply()
	return true


func _exercise(restart: bool) -> bool:
	if restart:
		if not _ok(_restore(OS.get_environment(RESTART)),"only accept exact synthetic preferences"):
			return false
	else:
		if not await _edit():
			return false
	_phase.call("bindings/restored" if restart else "bindings/edited")
	if not await _find("岸检站演练"):
		return false
	for i in 12:
		await get_tree().physics_frame
	if not _ok(game.mode=="play" and game.practice and game.player.is_on_floor()
			and game.ui.gauge.journal_key=="L" and game.world._gate_sign.text.contains("K / Ctrl"),"rehearsal labels"):
		return false
	var origin: Vector3 = game.player.global_position
	await _hold(KEY_W,15)
	if not _ok(game.player.global_position.distance_to(origin)<.05,"old W still moving"):
		return false
	await _hold(KEY_Q,23)
	for i in 10:
		await get_tree().physics_frame
	_metres = origin.distance_to(game.player.global_position)
	if not _ok(_metres > .8 and game.player.target_id=="panel" and game.ui.gauge.prompt.begins_with("[ F ]"),"movement / prompt"):
		return false
	_phase.call("bindings/move")
	await _tap(KEY_E)
	if not _ok(not game.player.light_on and game.mission.snapshot().completed.is_empty(),"E now only lamp"):
		return false
	await _tap(KEY_F)
	if not _ok(not game.player.light_on and game.mission.snapshot().completed.has("panel"),"F now only use"):
		return false
	await _tap(KEY_C)
	if not _ok(not game.player.crouched,"old crouch"):
		return false
	_event(KEY_K,true)
	for i in 4:
		await get_tree().physics_frame
	var low: bool = game.player.crouched
	_event(KEY_K,false)
	await _tap(KEY_J)
	if not _ok(low and game.mode=="play","new crouch and old J"):
		return false
	await _tap(KEY_L)
	if not _ok(game.mode=="details" and game.ui._navigation._scroll.get_child(0).text.contains("按 F 躲藏"),"L journal and swapped advice"):
		return false
	await _tap(KEY_ESCAPE)
	await _tap(KEY_TAB)
	if not _ok(game.mode=="details","fixed journal fallback"):
		return false
	_phase.call("bindings/used")
	await _tap(KEY_ESCAPE)
	return true


func run(application, report: Callable) -> bool:
	var args := OS.get_cmdline_user_args()
	if args.size()!=2 or "--check-install" not in args or "--check-bindings" not in args:
		return false
	return await exercise(application,report,OS.has_environment(RESTART))


func exercise(application, report: Callable, restart := false) -> bool:
	game = application
	_phase = report
	if DisplayServer.get_name()!="headless" or not game.isolated or not _fresh(game.storage) or game.mode!="home":
		return false
	process_mode = Node.PROCESS_MODE_ALWAYS
	var original = game.storage
	var archive = game.archive
	var settings: Dictionary = game.options.duplicate(true)
	if not game.checkpoint.is_empty() or not game.options.get("bindings",{}).is_empty():
		return false
	_keys = Keys.normalize(CUSTOM)
	var temp := Store.new(true)
	if not _fresh(temp) or temp.directory==original.directory:
		return false
	game.storage = temp
	game.archive = game.CaseArchive.new(temp.directory)
	var last: int = game._last_input
	var previous: String = game._return_to
	var ok := await _exercise(restart)
	for code in _held.keys():
		_event(code,false)
	game._home()
	game.storage = original
	game.archive = archive
	game.options = settings
	game.playing_time = 0.
	game._last_input = last
	game._return_to = previous
	if not Keys.apply(settings.get("bindings")):
		return false
	game._apply()
	game._home()
	await get_tree().process_frame
	if not ok or not _fresh(original) or not game.checkpoint.is_empty() or Keys._primary("forward").physical_keycode!=KEY_W:
		return false
	if DirAccess.get_files_at(temp.directory)!=PackedStringArray(["preferences.1.json"]):
		return false
	_phase.call("bindings/defaults")
	var sha := FileAccess.get_sha256(temp._path("preferences",1))
	print("STILLWATER_BINDINGS_OK mode=", "restore" if restart else "edit", " session=",temp.directory.trim_suffix("/").get_file(),
		" sha256=",sha," metres=%.2f" % _metres," checks=",_checks)
	return true


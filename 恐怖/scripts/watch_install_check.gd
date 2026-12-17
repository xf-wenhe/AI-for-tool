extends Node
## Explicit --check-install --check-watch only. Staged campaign starts, then
## regular keyboard input, full authored patrols and physics. Not a speedrun.
const Slot := preload("res://scripts/save_store.gd")
var _game
var _phase: Callable
var _held := {}
var _events: Array[String] = []
var _hints: Array[String] = []
var _strides := 0


func _fail(where: String) -> bool:
	printerr("STILLWATER_WATCH_FAIL ",where," cues=",_events," hints=",_hints)
	return false


func _fresh(path: String) -> bool:
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	if not path.begins_with(prefix) or not path.ends_with("/"):
		return false
	var suffix := path.trim_prefix(prefix).trim_suffix("/")
	return suffix.is_valid_int() and DirAccess.dir_exists_absolute(path) and DirAccess.get_files_at(path).is_empty()


func run(application, report: Callable) -> bool:
	var args := OS.get_cmdline_user_args()
	if "--check-install" not in args or "--check-watch" not in args or "--walk-campaign" in args:
		return _fail("flags")
	if not application.isolated or not application._diagnostic or not _fresh(application.storage.directory):
		return _fail("refuse nonisolated profile")
	if application.mode != "home" or not application.checkpoint.is_empty() or application.options.deep_watch or application.options.story_mode:
		return _fail("fresh defaults")
	process_mode = Node.PROCESS_MODE_ALWAYS
	_game = application
	_phase = report
	# Keep even the enclosing installation test's preference generations pristine.
	var original = application.storage
	var options: Dictionary = application.options.duplicate(true)
	var transient := Slot.new(true)
	if transient.last_error != OK or transient.directory == original.directory or not _fresh(transient.directory):
		return _fail("scratch profile")
	application.storage = transient
	var ok := await _exercise()
	for key in _held.keys():
		_key(key,false)
	application._home()
	application.storage = original
	application.options = options
	application._apply()
	await get_tree().process_frame
	if not ok:
		return false
	if not _fresh(original.directory) or not application.checkpoint.is_empty() or transient.preferences() != options:
		return _fail("save or settings leak")
	for path in DirAccess.get_files_at(transient.directory):
		if path not in ["preferences.0.json","preferences.1.json"]:
			return _fail("unexpected scratch save")
	_phase.call("watch/defaults-restored")
	print("STILLWATER_WATCH_OK profile=isolated counterplays=2 story=override settings=restored")
	return true


func _key(code: Key, down: bool) -> void:
	if down:
		_held[code] = true
	else:
		_held.erase(code)
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _tap(code: Key) -> void:
	_key(code,true)
	await get_tree().process_frame
	_key(code,false)
	await get_tree().process_frame
	await get_tree().process_frame


func _ticks(count: int) -> void:
	for i in count:
		await get_tree().physics_frame


func _activate(label: String) -> bool:
	for i in 16:
		var focus := get_viewport().gui_get_focus_owner()
		if focus is Button and focus.text.contains(label):
			await _tap(KEY_ENTER)
			return true
		await _tap(KEY_DOWN)
	return _fail("keyboard focus " + label)


func _toggle(label: String) -> bool:
	if _game.mode == "play":
		await _tap(KEY_ESCAPE)
	if _game.mode not in ["pause","home"] or not await _activate("设置"):
		return _fail("settings entry")
	if _game.mode != "settings" or not await _activate(label):
		return _fail("setting " + label)
	return true


func _start(index: int, pose: Array, lamp: bool) -> bool:
	# Valid saved pose bypasses initial checkpoint creation. No player or
	# Listener transform, sensor, sound or mission is overridden after spawn.
	_game._start(index,{"pose":pose,"lamp":lamp})
	for i in 300:
		if _game.mode != "loading":
			break
		await get_tree().process_frame
	return _game.mode == "play" and _game.chapter == index and _game.player != null and _game.stalker != null


func _stage(index: int) -> bool:
	var clinic := index == 1
	var pose := [0.,.05,5.55,0.,0.] if clinic else [9.,.05,4.8,0.,0.]
	if not await _start(index,pose,not clinic):
		return _fail("load chapter %d" % index)
	var actor = _game.stalker
	if not _game._watch_active or not actor.has_method("watch_status") or not actor.watch_status().active:
		return _fail("watch not loaded")
	_events.clear()
	_hints.clear()
	_strides = 0
	actor.cue.connect(func(event): _events.append(event))
	actor.watch_note.connect(func(line): _hints.append(line))
	_game.player.footstep.connect(func(weight):
		if weight > .8:
			_strides += 1)
	await _tap(KEY_J)
	var hint: String = actor.watch_hint()
	var found := false
	for label in _game.ui._page.find_children("*","Label",true,false):
		if label.text.contains(hint) and label.text.contains("深夜值守"):
			found = true
	if not found or not hint.contains("脚步" if clinic else "手电"):
		return _fail("journal clue")
	await _tap(KEY_ESCAPE)
	await _ticks(8)
	var direction := KEY_D if clinic else KEY_W
	_key(direction,true)
	await _ticks(74)
	_key(direction,false)
	for i in 410:
		if actor.status().grace <= 0.0:
			break
		await get_tree().physics_frame
	return _game.mode == "play" and _game.player.is_on_floor() and actor.status().grace <= 0.0


func _exercise() -> bool:
	if not await _toggle("深夜值守"):
		return false
	await _tap(KEY_ESCAPE)
	var prefs: Dictionary = _game.storage.preferences()
	if _game.mode != "home" or not prefs.deep_watch or prefs.night_mode or prefs.story_mode:
		return _fail("independent opt-in")
	_phase.call("watch/opt-in")
	if not await _stage(1) or not await _reverse():
		return _fail("clinic")
	if not await _toggle("深夜值守"):
		return false
	if _game.options.deep_watch or _game._watch_active or _game.stalker.watch_status().active:
		return _fail("live disable")
	await _tap(KEY_ENTER)
	if not _game.options.deep_watch or _game._watch_active or _game.stalker.watch_status().active:
		return _fail("activation must wait for next load")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	_phase.call("watch/live-disable")
	if not await _stage(2) or not await _dark():
		return _fail("archive")
	if not await _toggle("剧情模式"):
		return false
	if not _game.options.story_mode or not _game.options.deep_watch or not _game.stalker.status().story or _game._watch_active:
		return _fail("live story override")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	if not await _start(1,[0.,.05,5.55,0.,0.],true):
		return _fail("story reload")
	if _game.stalker.has_method("watch_hint") or not _game.stalker.status().story:
		return _fail("story must load standard Listener")
	_phase.call("watch/story")
	_game._home()
	await get_tree().process_frame
	if not await _toggle("剧情模式") or not await _activate("深夜值守"):
		return _fail("restore controls")
	await _tap(KEY_ESCAPE)
	return _game.mode == "home" and not _game.options.deep_watch and not _game.options.story_mode


func _reverse() -> bool:
	_key(KEY_SHIFT,true)
	_key(KEY_S,true)
	for i in 85:
		if _strides >= 3:
			break
		await get_tree().physics_frame
	_key(KEY_SHIFT,false)
	_key(KEY_S,false)
	var turn: float = _game.player.position.z
	var guess := Vector3.INF
	_key(KEY_C,true)
	_key(KEY_W,true)
	for i in 88:
		await get_tree().physics_frame
		if not guess.is_finite():
			guess = _game.stalker.watch_status().projection
	_key(KEY_W,false)
	_key(KEY_C,false)
	var escaped: float = _game.player.position.z
	if _strides != 3 or not guess.is_finite() or guess.z < turn+.5 or escaped > turn-1.5:
		return _fail("stride projection: %d %.2f %s %.2f" % [_strides,turn,guess,escaped])
	if _game.mode != "play" or _events != ["listen"] or _hints != [_game.stalker.watch_hint()]:
		return _fail("cadence cue")
	_phase.call("watch/reverse")
	return true


func _dark() -> bool:
	for i in 150:
		if _game.stalker.status().mode == "warning":
			break
		await get_tree().physics_frame
	if _game.stalker.status().mode != "warning" or not _game.player.light_on:
		return _fail("no warning")
	var bearing: Vector3 = (_game.player.position-_game.stalker.position).normalized()
	_key(KEY_F,true)
	_key(KEY_C,true)
	_key(KEY_W,true)
	await _ticks(2)
	_key(KEY_F,false)
	await _ticks(68)
	_key(KEY_W,false)
	_key(KEY_D,true)
	await _ticks(97)
	_key(KEY_D,false)
	var turned := false
	for i in 295:
		await get_tree().physics_frame
		if _game.stalker.watch_status().second_look:
			var front: Vector3 = -_game.stalker.global_basis.z
			var actual: Vector3 = (_game.player.position-_game.stalker.position).normalized()
			if front.dot(bearing) > .995 and front.dot(actual) < .99:
				turned = true
		if _game.stalker.status().mode == "disengage":
			break
	_key(KEY_C,false)
	if _game.mode != "play" or _game.player.light_on or not turned:
		return _fail("missing stale second look")
	if _events != ["listen","chase","lost"] or _hints != [_game.stalker.watch_hint()]:
		return _fail("retreat cue")
	_phase.call("watch/lamp-off")
	return true

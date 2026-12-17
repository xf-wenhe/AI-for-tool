extends "res://scripts/walk_campaign.gd"
## --headless --fixed-fps 60 -- --walk-campaign --deep-watch
## No-seed, headless five-chapter Deep Watch proof. Movement decisions use only
## a fixed route, the player's own pose, footfalls and audible/visible cues.
## Actor diagnostics are read solely to measure and validate, never to steer.
var _journals := 0
var _notes := 0
var _loud_steps := 0
var _predictions := 0
var _looks := 0
var _covers := 0
var _checked := 0
var _seen_guess := false
var _seen_look := false
var _prefs: Dictionary
var _last_actor := -1


func _menu(label: String) -> bool:
	# Never focus a hidden control or invoke a callback.
	for i in 18:
		await get_tree().process_frame
		var node := get_viewport().gui_get_focus_owner()
		if node is Button and node.is_visible_in_tree() and not node.disabled and node.text.contains(label):
			await _tap(KEY_ENTER)
			return true
		await _tap(KEY_DOWN)
	return _fail("no keyboard path to " + label)


func _prepare() -> bool:
	var folder: String = game.storage.directory
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	if not game.isolated or not folder.begins_with(prefix) or not folder.ends_with("/") or not folder.trim_prefix(prefix).trim_suffix("/").is_valid_int():
		return _fail("require process-local QA profile")
	if not DirAccess.dir_exists_absolute(folder) or not DirAccess.get_files_at(folder).is_empty() or game.archive.unlocked() or not game.checkpoint.is_empty():
		return _fail("profile must be pristine")
	_prefs = game.options.duplicate(true)
	if _prefs.deep_watch or _prefs.story_mode or _prefs.night_mode or game.mode != "home":
		return _fail("require ordinary defaults and home")
	_prefs.deep_watch = true
	if not await _menu("设置与辅助功能") or game.mode != "settings":
		return _fail("unreachable title settings")
	if not await _menu("深夜值守") or game.options != _prefs:
		return _fail("opt-in changed another setting")
	await _tap(KEY_ESCAPE)
	if game.mode != "home" or game.storage.preferences() != _prefs:
		return _fail("deep watch preference did not persist")
	_phase("deep_opt_in", {"story": game.options.story_mode, "deep": game.options.deep_watch, "mix": game.options.night_mode})
	return await super._prepare()


func _footstep(weight: float) -> void:
	super._footstep(weight)
	if weight > .8:
		_loud_steps += 1


func _note(text: String) -> void:
	_notes += 1
	_phase("deep_hint", {"hint": text})


func _physics_process(dt: float) -> void:
	super._physics_process(dt)
	if failed or not is_instance_valid(game) or game.mode != "play":
		return
	var actor = game.stalker
	if _last_actor != game.chapter:
		if _last_actor+1 != game.chapter or not actor or not actor.has_method("watch_status") or actor.status().story or not game._watch_active:
			_fail("unexpected chapter or default Listener")
			return
		_last_actor = game.chapter
		actor.watch_note.connect(_note)
		_seen_guess = false
		_seen_look = false
	var trace: Dictionary = actor.watch_status()
	if trace.active != (game.chapter != 0) or game.options.story_mode or not game.options.deep_watch:
		_fail("invalid Deep Watch latch")
		return
	if trace.projection.is_finite() and not _seen_guess:
		_seen_guess = true
		_predictions += 1
		_phase("deep_projection", {"destination": str(trace.projection)})
	if trace.second_look and not _seen_look:
		_seen_look = true
		_looks += 1
		_phase("deep_second_look")


func _chapter_log() -> bool:
	var hint: String = game.stalker.watch_hint()
	var chapter: int = game.chapter
	if chapter != _checked or game.storage.preferences() != _prefs or not game._watch_active:
		return _fail("watch setting or chapter mismatch")
	await _tap(KEY_J)
	var found := false
	for label in game.ui.find_children("*","Label",true,false):
		if label.is_visible_in_tree() and label.text.contains("深夜值守") and label.text.contains(hint):
			found = true
	if game.mode != "details" or found != (chapter > 0):
		return _fail("incorrect watch journal")
	if found:
		if not hint.contains("脚步" if chapter in [1,3] else "手电"):
			return _fail("wrong local counterplay advice")
		_journals += 1
	_checked += 1
	_phase("deep_chapter", {"advice":hint,"deep":game.options.deep_watch,"story":game.options.story_mode})
	await _tap(KEY_ESCAPE)
	return game.mode == "play"


func _straight(key: Key, boundary: float, low := false) -> bool:
	_key(KEY_C, low)
	_key(key, true)
	for i in 900:
		await get_tree().physics_frame
		if failed or game.mode != "play":
			return _fail("blocked before corridor " + str(key))
		var p: Vector3 = game.player.global_position
		if (key == KEY_W and p.z <= boundary) or (key == KEY_A and p.x <= boundary) or (key == KEY_D and p.x >= boundary) or (key == KEY_S and p.z >= boundary):
			_key(key,false)
			return true
	return _fail("missed corridor turn " + str(boundary))


func _rest(ticks: int) -> bool:
	for i in ticks:
		await get_tree().physics_frame
		if failed or game.mode != "play":
			return _fail("interrupted during counterplay")
	return true


func _clinic() -> bool:
	# Walk north of reception. Leave a false trail west, then go south.
	if not await _straight(KEY_W,14.1) or not await _straight(KEY_D,3.75) or not await _straight(KEY_W,.35):
		return false
	if not await _rest(105):
		return false
	var count := _loud_steps
	_key(KEY_SHIFT,true)
	_key(KEY_A,true)
	for i in 86:
		await get_tree().physics_frame
		if _loud_steps >= count + 3:
			break
	_key(KEY_SHIFT,false)
	_key(KEY_A,false)
	_phase("deep_turn", {"steps":_loud_steps-count})
	if not await _straight(KEY_S,4.5,true) or not await _straight(KEY_A,-4.1,true) or not await _straight(KEY_S,13.85,true):
		return false
	_release()
	return await _rest(4)


func _archive() -> bool:
	# Approach the west ramp with a light, then break sight to the south.
	if not await _straight(KEY_W,25.25) or not await _straight(KEY_A,-17.8):
		return false
	await _tap(KEY_F)
	if not game.player.light_on or not await _rest(128):
		return false
	_key(KEY_SHIFT,true)
	if not await _straight(KEY_A,-22.8):
		return false
	_key(KEY_SHIFT,false)
	var previous: int = _cue_log.get("chase",0)
	for i in 148:
		if _cue_log.get("chase",0) > previous:
			break
		await get_tree().physics_frame
	_phase("deep_shade", {"warning":_cue_log.get("chase",0)>previous})
	_key(KEY_F,true)
	_key(KEY_C,true)
	_key(KEY_S,true)
	var escaped := await _rest(2)
	_key(KEY_F,false)
	if not escaped:
		return false
	if not await _straight(KEY_S,28.9,true) or not await _straight(KEY_D,-18.8,true):
		return false
	if not await _rest(320):
		return false
	_release()
	return not game.player.light_on


func _approach(id: String) -> bool:
	if game.chapter == _checked:
		if not await _chapter_log():
			return _fail("journal missing")
		if game.chapter == 1 and not await _clinic():
			return _fail("clinic counterplay")
		if game.chapter == 2 and not await _archive():
			return _fail("archive counterplay")
	return await super._approach(id)


func _cue(event: String) -> void:
	super._cue(event)
	if event == "lost" and game.player.hidden_from_enemy:
		_covers += 1


func _take_cover(id: String) -> bool:
	var before_save: Dictionary = game.storage.checkpoint(5)
	if not await super._take_cover(id):
		return false
	if game.storage.checkpoint(5) != before_save:
		return _fail("locker changed checkpoint")
	return true


func _allowed(args: PackedStringArray) -> bool:
	# A distinct proof, never an accidental modifier of another diagnostic.
	return args.size() == 2 and "--walk-campaign" in args and "--deep-watch" in args


func _proof() -> bool:
	normal = true
	_start_ms = Time.get_ticks_msec()
	var ok := await _play()
	_release()
	if not ok or failed:
		return false
	var disk: Dictionary = game.storage.checkpoint(5)
	if _checked != 5 or _journals != 4 or _covers < 1 or _actions != 24 or _checks != 23:
		return _fail("chapter, locker or E coverage")
	if not game.archive.unlocked() or game.storage.preferences() != _prefs or disk.get("chapter") != 4:
		return _fail("post-clear archive or profile mismatch")
	if disk.mission.channel != "seal" or "tower_exit" in disk.mission.completed:
		return _fail("official checkpoint must remain before the final confirmation")
	return true


func run(application) -> void:
	game = application
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_physics_priority = 100
	var ok := false
	if DisplayServer.get_name() != "headless" or not game._walk_campaign or not _allowed(OS.get_cmdline_user_args()):
		_fail("require only --walk-campaign --deep-watch in a headless diagnostic")
	else:
		ok = await _proof()
	await game._drain_audio()
	if ok and not failed:
		print("STILLWATER_DEEP_WATCH_OK chapters=%d journals=%d covers=%d actions=%d metres=%.2f max_step=%.4f steps=%d predictions=%d looks=%d notes=%d" %
			[_checked,_journals,_covers,_actions,_distance,_peak,_footfalls,_predictions,_looks,_notes])
		print("STILLWATER_WALK_OK route=guide difficulty=deep")
	get_tree().quit(0 if ok and not failed else 2)

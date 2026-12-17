extends SceneTree
## Real GUI focus and mission probes, not a traversal test. Only damage synthetic
## test data after proving the directory belongs to this isolated process.
const Game := preload("res://scripts/game.gd")
const Archive := preload("res://scripts/case_archive.gd")
var app
var errors := 0
var checks := 0
var folder := ""
var main_signature := ""
var shelf_signature := ""
var baseline := {}
var rays := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(value: bool, note: String) -> bool:
	checks += 1
	if not value:
		errors += 1
		printerr("REPLAY_FAIL ", note)
	return value


func _settle(frames := 3) -> void:
	for _frame in frames:
		await process_frame


func _focus() -> String:
	var item := root.gui_get_focus_owner()
	return item.text if item is Button else ""


func _tap(code: Key) -> void:
	for down in [true, false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = down
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await process_frame
	await _settle(2)


func _pad(code: JoyButton) -> void:
	for down in [true, false]:
		var event := InputEventJoypadButton.new()
		event.device = 11
		event.button_index = code
		event.pressed = down
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await process_frame
	await _settle(2)


func _layout(key: String, count: int) -> void:
	var buttons: Array = app.ui._page.find_children("*", "Button", true, false)
	var bounds := Rect2(Vector2.ZERO, app.ui._screen.size)
	_check(count == buttons.size(), "%s/button count %s" % [key,buttons.size()])
	var last := Rect2()
	for b: Button in buttons:
		var area: Rect2 = b.get_global_rect()
		_check(bounds.encloses(area) and not last.intersects(area), "%s/button %s" % [key,b.text])
		var type: Font = b.get_theme_font("font")
		var width := type.get_string_size(b.text,HORIZONTAL_ALIGNMENT_LEFT,-1,b.get_theme_font_size("font_size")).x
		_check(width + 41. <= b.size.x, "%s/caption %s" % [key,b.text])
		last = area
	if key in ["home", "bookmarks"]:
		for note in app.ui._page.get_children():
			if note is Label and note.anchor_top == 1:
				_check(last.end.y <= note.get_global_rect().position.y - 4., key + "/footer")


func _hash(key: String) -> String:
	var result := ""
	for slot in 2:
		var path := folder + key + "." + str(slot) + ".json"
		if FileAccess.file_exists(path):
			result += str(slot) + ":" + FileAccess.get_sha256(path)
	return result


func _intact(key: String, shelf := true) -> void:
	_check(main_signature == _hash("checkpoint"), key + "/disk main")
	_check(baseline == app.checkpoint, key + "/memory main")
	if shelf:
		_check(shelf_signature == _hash("case_archive.v1"), key + "/shelf")
	for path in DirAccess.get_files_at(folder):
		_check(path.begins_with("preferences.") or path.begins_with("checkpoint.") or path.begins_with("case_archive.v1."), key + "/unexpected slot " + path)


func _use(id: String) -> bool:
	if not _check(app.mode == "play" and id in app.level.probes, "probe/" + id):
		return false
	var at: Vector3 = app.level.probes[id]
	var delta: Vector3 = app.level.targets[id] - at - Vector3.UP * app.player.EYE
	app.player.place(at, atan2(-delta.x,-delta.z), asin(delta.normalized().y))
	app.player.scan()
	if not _check(app.player.target_id == id, "ray/" + id):
		return false
	rays += 1
	app._use()
	if app.mode == "details":
		app._back()
	return true


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_" + str(OS.get_process_id()) + "_") and DirAccess.get_files_at(folder).is_empty(), "fresh QA profile"):
		quit(3)
		return
	print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(folder))
	await _campaign()
	if errors == 0:
		await _revisits()
	if errors == 0:
		await _opt_in()
	if errors == 0:
		await _rollback()
	app._home()
	await app._drain_audio()
	print("STILLWATER_REPLAY checks=",checks," rays=",rays," errors=",errors)
	quit(0 if errors == 0 else 1)


func _campaign() -> void:
	_check(not app.archive.unlocked() and _focus() == "开始新故事", "locked initial")
	app._decide("archive")
	_check(app.mode == "home" and not app.replaying, "forced open denied")
	await _settle()
	await _tap(KEY_ENTER)
	await _settle()
	for _n in 36:
		if app.mode != "play":
			break
		var id: String = app.mission_status.target
		_check(not app.archive.unlocked() and _hash("case_archive.v1").is_empty(), "no premature shelf")
		if not _use(id):
			return
		if id.ends_with("_exit"):
			await _settle()
	if not _check(app.mode == "ending" and app.archive.unlocked(), "first ending"):
		return
	_check(app.archive.summary().contains("结局 1/3"), "one unlocked")
	_check(app.archive.chapter(5).mission.channel == "seal", "original channel")
	main_signature = _hash("checkpoint")
	shelf_signature = _hash("case_archive.v1")
	baseline = app.checkpoint.duplicate(true)
	_check(not main_signature.is_empty() and not shelf_signature.is_empty(), "signatures")
	await _tap(KEY_ESCAPE)
	_layout("home",7)
	_check(_focus().begins_with("继续值班"), "primary resume first")
	await _tap(KEY_DOWN)
	_check(_focus().begins_with("潮汐档案"), "open shelf")
	await _tap(KEY_ENTER)
	_check(app.mode == "archive" and _focus() == "重访章节", "shelf")
	_layout("archive",7)
	var order := ["重访章节", "背潮渡船", "退影室", "盲井回路", "空站群", "留灯房", "主菜单"]
	for i in range(1,order.size()):
		await _tap(KEY_RIGHT)
		_check(app.mode=="archive" and _focus()==order[i], "shelf right: "+order[i])
	for i in range(order.size()-2,-1,-1):
		await _tap(KEY_LEFT)
		_check(app.mode=="archive" and _focus()==order[i], "shelf left: "+order[i])
	await _tap(KEY_END)
	_check(app.ui._navigation._scroll.scroll_vertical > 20, "long story shelf")
	await _tap(KEY_ENTER)
	_layout("bookmarks",7)
	_check(app.mode == "bookmarks" and _focus().begins_with("01"), "first bookmark")
	await _pad(JOY_BUTTON_B)
	_check(app.mode == "archive", "B to shelf")
	await _pad(JOY_BUTTON_B)
	_check(app.mode == "home", "B to title")


func _open(index: int) -> bool:
	await _pad(JOY_BUTTON_DPAD_DOWN)
	await _pad(JOY_BUTTON_A)
	await _pad(JOY_BUTTON_A)
	if not _check(app.mode == "bookmarks", "bookmarks from home " + str(index)):
		return false
	for step in index:
		await _pad(JOY_BUTTON_DPAD_DOWN)
	_check(_focus() == app.archive.title(index), "bookmark " + str(index))
	await _pad(JOY_BUTTON_A)
	await _settle()
	return _check(app.mode == "play" and app.replaying and app.chapter == mini(index,4), "start " + str(index))


func _revisits() -> void:
	for i in 5:
		if not await _open(i):
			return
		var step := "chapter " + str(i)
		_check(app.replay_checkpoint.chapter == i and app.ui.gauge.chapter.begins_with("重访"), step + "/identity")
		if i == 0:
			_check(app.mission.snapshot().completed.is_empty(), "no future facts")
			_use("dock_log")
			for id in ["dock_power", "dock_key", "dock_radio", "dock_exit"]:
				_use(id)
			await _settle()
			_check(app.chapter == 1 and app.replay_checkpoint.chapter == 1 and app.mission.snapshot().quiet_dock, "replay handoff")
		if i == 3:
			var prior: Dictionary = app.replay_checkpoint.duplicate(true)
			_use("pump_trace")
			_check(prior == app.replay_checkpoint and "pump_trace" not in app.mission.snapshot().completed, "bridge gate")
		_use("save")
		_intact(step + "/save")
		var expected: Dictionary = app.replay_checkpoint.duplicate(true)
		app._caught()
		app._decide("home")
		await _settle()
		_check(app.mode == "details" and _focus() == "取消", step + "/death confirm")
		await _tap(KEY_ESCAPE)
		_check(app.mode == "caught", step + "/death cancel")
		await _tap(KEY_ENTER)
		await _settle()
		_check(app.mode == "play" and app.replay_checkpoint == expected and app.chapter == expected.chapter, step + "/respawn")
		app._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await _settle()
		_check(app.mode == "details" and _focus() == "取消" and not app._close_pending, step + "/close confirm")
		await _tap(KEY_ESCAPE)
		_check(app.mode == "pause", step + "/return from close")
		if i == 0:
			app._decide("options")
			await _settle()
			_check(root.gui_get_focus_owner() is HSlider, "settings focus")
			for _j in 8:
				await _tap(KEY_DOWN)
			_check(_focus().contains("夜间音效"), "night setting reachable")
			await _tap(KEY_ENTER)
			await _tap(KEY_RIGHT)
			_check(_focus().contains("抄声者复诵"), "echo setting reachable")
			await _tap(KEY_ENTER)
			await _tap(KEY_ESCAPE)
			var option: Dictionary = app.storage.preferences()
			_check(option.night_mode and not option.imitations and option.subtitles and app.audio._night, "accessibility preferences")
			_check(not app.stalker.status().imitations and app.options.subtitles, "mimic suppressed independently")
		app._decide("return")
		await _settle()
		_check(app.mode == "details" and _focus() == "取消", step + "/return confirm")
		await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		_check(app.mode == "home" and not app.replaying and app.replay_checkpoint.is_empty(), step + "/memory cleared")
		_intact(step + "/left")


func _opt_in() -> void:
	if not await _open(5):
		return
	_check(app.mission.snapshot().channel == "seal", "pre-terminal broadcast")
	_use("tower_signal")
	_use("tower_exit")
	await _settle()
	_check(app.mode == "ending" and app.mission_status.ending == "所有船只请回答", "changed path")
	_layout("ending",3)
	var caption: String = app.audio.ending_caption()
	var story: Label = app.ui._navigation._scroll.get_child(0)
	_check(not caption.is_empty() and story.text.contains(caption), "ending transcript")
	_intact("before opt-in")
	await _tap(KEY_ESCAPE)
	_check(app.mode == "details" and _focus() == "取消", "unconfirmed ending protected")
	await _tap(KEY_ESCAPE)
	_check(app.mode == "ending", "ending restored")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _settle()
	_check(app.mode == "play" and app.replaying and app.mission.snapshot().channel == "air", "reload pending ending")
	_use("tower_exit")
	await _settle()
	_intact("after in-memory reload")
	await _pad(JOY_BUTTON_DPAD_RIGHT)
	await _pad(JOY_BUTTON_DPAD_RIGHT)
	_check(_focus() == "收录本次结局", "opt-in focus")
	await _pad(JOY_BUTTON_A)
	_check(app.mode == "archive" and not app.replaying and app.replay_checkpoint.is_empty(), "explicit shelf return")
	_intact("after opt-in",false)
	var reopened := Archive.new(folder)
	_check(shelf_signature != _hash("case_archive.v1") and reopened.summary().contains("结局 2/3"), "re-opened shelf")
	_check(reopened.chapter(5).mission.channel == "seal", "replay does not change published basis")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ENTER)
	await _settle()
	_check(not app.replaying and app.mode == "play" and app.mission.snapshot().channel == "seal", "main resume")
	_intact("resume",false)
	app._home()


func _damage(path: String) -> void:
	if not path.begins_with(folder) or not folder.begins_with("user://qa/session_" + str(OS.get_process_id()) + "_"):
		_check(false, "unisolated damage test")
		return
	var file := FileAccess.open(path,FileAccess.WRITE)
	file.store_string("{")
	file.close()


func _rollback() -> void:
	# The first completion creates slot 1, opt-in creates slot 0.
	_damage(folder + "case_archive.v1.0.json")
	_check(Archive.new(folder).summary().contains("结局 1/3"), "shelf rollback")
	_intact("shelf damage",false)
	_damage(folder + "case_archive.v1.1.json")
	app._home()
	await _settle()
	_check(not app.archive.unlocked() and _focus().begins_with("继续值班"), "unreadable shelf keeps continue")
	_intact("both shelf slots damaged",false)
	var latest := int(app.storage._latest("checkpoint").serial)
	_damage(folder + "checkpoint." + str(latest % 2) + ".json")
	var older: Dictionary = app.storage.checkpoint(5)
	_check(not older.is_empty() and older.chapter == 4 and app.storage._latest("checkpoint").serial == latest - 1, "main fallback")
	app.checkpoint = older
	app._home()
	await _settle()
	await _tap(KEY_ENTER)
	_check(app.mode == "play" and not app.replaying and app.chapter == 4, "playable fallback")

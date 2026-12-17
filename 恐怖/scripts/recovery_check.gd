extends Node
## Explicit headless --check-install --check-save-recovery only. The fixture is
## built in this process, never populated from a player's installed profile.
const Store := preload("res://scripts/save_store.gd")
var checks := 0
var failures := 0
var generations := 0
var _evidence_rows: Array[Dictionary] = []


func _check(ok: bool, why: String) -> bool:
	checks += 1
	if not ok:
		failures += 1
		printerr("RECOVERY_FAIL ",why)
	return ok


func _session(path: String) -> bool:
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	var ticks := path.trim_prefix(prefix).trim_suffix("/")
	return path == prefix + ticks + "/" and ticks.is_valid_int() and int(ticks) > 0 and ticks == str(int(ticks))


func _fresh(slot) -> bool:
	return _check(slot.last_error == OK and _session(slot.directory)
		and DirAccess.dir_exists_absolute(slot.directory) and DirAccess.get_files_at(slot.directory).is_empty()
		and DirAccess.get_directories_at(slot.directory).is_empty(), "strict QA-only fixture")


func _bytes(slot) -> Dictionary:
	var files := {}
	for name in DirAccess.get_files_at(slot.directory):
		files[name] = FileAccess.get_sha256(slot.directory + name)
	return files


func _fixture(slot, value: Dictionary, serial: float, schema: int, key := "checkpoint") -> bool:
	if not _session(slot.directory) or key not in ["checkpoint","preferences"] or FileAccess.file_exists(slot._path(key,0)):
		return false
	var body := JSON.stringify({"serial":serial, "value":value})
	var path: String = slot._path(key,0)
	var file := FileAccess.open(path,FileAccess.WRITE)
	if not _check(file != null,"create synthetic generation"):
		return false
	file.store_string(JSON.stringify({"schema":schema,"checksum":body.sha256_text(),"data":body}))
	file.close()
	var wrapped: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	generations += 1
	return _check(wrapped.data.sha256_text()==wrapped.checksum,"synthetic checksum")


func _enter() -> void:
	for down in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_ENTER
		event.physical_keycode = KEY_ENTER
		event.pressed = down
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await get_tree().process_frame


func _recover(app, kind: String, report: Callable) -> bool:
	# Each slot is fresh, belongs to this PID, and is never a user-supplied path.
	var transient := Store.new(true)
	if not _fresh(transient) or not _check(transient.directory != app.storage.directory,"fresh sibling"):
		return false
	var future := kind == "future"
	var legacy := {"chapter":0,"mission":{"completed":["dock_power"]}}
	var newer := {"chapter":0,"mission":{"chapter":0 if future else 1,"completed":["dock_key"]}}
	if not _check(transient.save_checkpoint(legacy),"legacy write"):
		return false
	if not _fixture(transient,newer,2.,Store.SCHEMA + int(future)):
		return false
	var before := _bytes(transient)
	# Retain only the synthetic incoming envelope so the external verifier can
	# check both its SHA-256 and the mismatch even after it has been replaced.
	var incoming := FileAccess.get_file_as_string(transient._path("checkpoint",0))
	app.storage = transient
	app.archive = app.CaseArchive.new(transient.directory)
	app.checkpoint = transient.checkpoint(5)
	app._home()
	await get_tree().process_frame
	var focus := get_viewport().gui_get_focus_owner()
	if not _check(focus is Button and focus.text.contains("继续值班") and not app.checkpoint.has("pose")
		and app.checkpoint.get("mission",{}) == legacy.mission and transient.damaged_checkpoint
		and transient.protected_keys.has("checkpoint") == future and _bytes(transient) == before,"real Continue offered"):
		return false
	await _enter()
	for i in 18:
		await get_tree().physics_frame
	var resumed := _bytes(transient)
	if not _check(app.mode == "play" and app.chapter == 0 and app.player and app.player.is_on_floor()
		and app.mission_status.get("target","") == "dock_key" and app.mission.snapshot().completed == ["dock_power"]
		and before == resumed,"legacy progress resumed; generation hashes untouched"):
		return false
	if report.is_valid():
		report.call("recovery/" + kind)
	app._save()
	var after := _bytes(transient)
	if future:
		if not _check(app._save_error and transient.last_error == ERR_UNAVAILABLE and app.ui._stamp.text.contains("只读")
			and before == after,"newer schema protected"):
			return false
		app._home()
		app._decide("new")
		await get_tree().process_frame
		focus = get_viewport().gui_get_focus_owner()
		if not _check(app.mode == "details" and focus is Button and focus.text == "取消","read-only new guard"):
			return false
		app._decide("back")
		if not _check(app.mode == "home" and _bytes(transient) == before,"newer after cancel"):
			return false
	else:
		var reloaded := transient.checkpoint(5)
		if not _check(not app._save_error and after.size() == 2 and before["checkpoint.1.json"] == after["checkpoint.1.json"]
			and before["checkpoint.0.json"] != after["checkpoint.0.json"] and reloaded.get("pose",[]).size() == 5
			and reloaded.mission.completed == ["dock_power"] and not transient.damaged_checkpoint,"only bad generation replaced"):
			return false
	_evidence_rows.append({"case":kind, "session":transient.directory.trim_suffix("/").get_file(),
		"incoming":incoming,"before":before,"resumed":resumed,"after":after})
	app._home()
	return true


func _exercise(app, report := Callable()) -> bool:
	if not app.isolated or DisplayServer.get_name() != "headless" or app.mode != "home" or app.session:
		return false
	if not _fresh(app.storage) or not app.checkpoint.is_empty() or not app.replay_checkpoint.is_empty() or app.archive.unlocked():
		return false
	process_mode = Node.PROCESS_MODE_ALWAYS
	var baseline = app.storage
	var archive = app.archive
	var checkpoint: Dictionary = app.checkpoint
	var clock: float = app.playing_time
	var chapter: int = app.chapter
	var failed: bool = app._save_error
	var last_input: int = app._last_input
	var previous: String = app._return_to
	var settings: Dictionary = app.options.duplicate(true)
	var ok := await _recover(app,"rollback",report)
	if ok:
		ok = await _recover(app,"future",report)
	app._home()
	app.storage = baseline
	app.archive = archive
	app.checkpoint = checkpoint
	app.playing_time = clock
	app.chapter = chapter
	app._save_error = failed
	app._last_input = last_input
	app._return_to = previous
	app._home()
	await get_tree().process_frame
	return ok and _fresh(baseline) and _check(app.mode == "home" and not app.session and app.options == settings
		and app.storage == baseline and app.archive == archive and app.checkpoint.is_empty() and not archive.unlocked()
		and _evidence_rows.size() == 2 and _evidence_rows[0].session != _evidence_rows[1].session,"install baseline untouched")


func run(app, report: Callable) -> bool:
	var flags := OS.get_cmdline_user_args()
	if "--check-install" not in flags or "--check-save-recovery" not in flags or "--walk-campaign" in flags or not app._diagnostic:
		return false
	if not await _exercise(app,report) or failures != 0:
		return false
	for row in _evidence_rows:
		print("STILLWATER_RECOVERY_PHASE ",JSON.stringify(row))
	report.call("recovery/restored")
	print("STILLWATER_RECOVERY_OK rollback=preserved future=readonly continue=keyboard baseline=restored")
	return true

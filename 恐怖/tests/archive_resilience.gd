extends "res://tests/replay.gd"
## Fresh slots from this test process only. Check two independent hazards:
## archive and replay when main is unreadable, and bad shelf/valid main.
const Slot := preload("res://scripts/save_store.gd")
const Guard := preload("res://scripts/recovery_check.gd")
var _guard := Guard.new()
var _shelf := {}
var _primary := {}


func _next() -> bool:
	app._home()
	var temporary := Slot.new(true)
	if not _check(_guard._fresh(temporary) and temporary.directory != folder,"new profile"):
		return false
	folder = temporary.directory
	app.storage = temporary
	app.archive = Archive.new(folder)
	if not _check(app.archive._slots._write("case_archive",_shelf.duplicate(true)),"real prior shelf"):
		return false
	return true


func _mark() -> void:
	baseline = app.storage.checkpoint(5)
	app.checkpoint = baseline.duplicate(true)
	main_signature = _hash("checkpoint")
	shelf_signature = _hash("case_archive.v1")
	app._home()
	await _settle()


func _bad_primary(kind: String) -> void:
	if not _next():
		return
	if kind != "lost" and not _check(app.storage.save_checkpoint(_primary),"seed main"):
		return
	var damaged := _primary.duplicate(true)
	if kind != "future":
		damaged.mission.chapter = 0
	if not _guard._fixture(app.storage,damaged,2.,2 if kind == "future" else 1):
		return
	await _mark()
	_check(app.mode == "home" and app.storage.damaged_checkpoint and app.archive.unlocked(),kind + "/isolated shelf")
	_check((kind == "future") == app.storage.protected_keys.has("checkpoint"),kind + "/read-only")
	_check((kind == "lost") == baseline.is_empty(),kind + "/main fallback")
	if kind != "lost":
		_check(_focus().begins_with("继续值班"),kind + "/focus")
		await _tap(KEY_DOWN)
	_check(_focus().begins_with("潮汐档案"),kind + "/archive reachable")
	await _tap(KEY_ENTER)
	await _tap(KEY_ENTER)
	await _tap(KEY_ENTER)
	await _settle()
	if not _check(app.mode == "play" and app.replaying and app.chapter == 0,kind + "/bookmark"):
		return
	_use("dock_power")
	_use("save")
	_intact(kind + "/replay autosave")
	await _tap(KEY_ESCAPE)
	app._decide("return")
	await _settle()
	_check(_focus() == "取消",kind + "/discard default")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	_check(app.mode == "home" and not app.replaying and app.replay_checkpoint.is_empty(),kind + "/home")
	_intact(kind + "/discard")
	if kind != "lost":
		await _tap(KEY_ENTER)
		_check(app.mode == "play" and app.chapter == 4 and not app.replaying and app.mission.snapshot().channel == "seal",kind + "/Continue")
		_intact(kind + "/recovered primary")
		if kind == "future":
			_use("tower_exit")
			await _settle()
			_check(app.mode == "ending",kind + "/finish")
			_intact(kind + "/read-only final")
	app._home()
	print("ARCHIVE_PRIMARY ",kind," checks=",checks," errors=",errors)


func _bad_shelf(kind: String) -> void:
	if not _next() or not _check(app.storage.save_checkpoint(_primary),"seed main"):
		return
	# Compare like for like: chapter() normalizes JSON marker maps and replays mission restoration.
	var prior: Dictionary = app.archive.chapter(5)
	if not _check(not prior.is_empty() and prior.mission.channel=="seal",kind+"/baseline replay available"):
		return
	var damaged := _shelf.duplicate(true)
	match kind:
		"chapter": damaged.basis.mission.chapter = 1
		"pose": damaged.basis.pose = [0, {}, 0, 0, 0]
		"revision": damaged.revision = 500
		"future":
			if not _guard._fixture(app.archive._slots,damaged,2.,2):
				_check(false, "future envelope")
				return
	if kind != "future" and not _check(app.archive._slots._write("case_archive",damaged),"simulate bad shelf"):
		return
	await _mark()
	_check(app.archive.unlocked() and _focus().begins_with("继续值班"),kind + "/continue intact")
	_check(app.archive.chapter(5) == prior,kind + "/recover pre-choice")
	for index in 5:
		_check(not app.archive.chapter(index).is_empty(),kind + "/bookmark " + str(index))
	_intact(kind + "/reads")
	if kind in ["chapter","pose"]:
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
		await _tap(KEY_ENTER)
		await _tap(KEY_ENTER)
		if not _check(app.mode=="play" and app.replaying and app.chapter==0,kind+"/opened recovered shelf via keyboard"):
			return
		app._pause()
		app._decide("return")
		await _settle()
		await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		_check(app.mode=="home" and _focus().begins_with("继续值班"),kind+"/discard back")
		_intact(kind+"/discard recovered shelf")
	if kind in ["revision","future"]:
		var prompt := _primary.duplicate(true)
		prompt.mission.completed.append("dock_log")
		_check(not app.archive.remember(prompt),kind + "/prevent overwrite")
		_intact(kind + "/unwritable shelf")
	await _tap(KEY_ENTER)
	_check(app.mode == "play" and app.chapter == 4 and not app.replaying and app.mission.snapshot().channel == "seal",kind + "/main continue")
	_intact(kind + "/resume")
	app._home()
	print("ARCHIVE_SHELF ",kind," checks=",checks," errors=",errors)


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	app.add_child(_guard)
	await _settle()
	if not _check(_guard._fresh(app.storage),"fresh QA user"):
		quit(2)
		return
	folder = app.storage.directory
	print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(folder))
	await _campaign()
	if errors == 0:
		_shelf = app.archive._read()
		_primary = app.storage.checkpoint(5)
		for kind in ["lost","rollback","future"]:
			await _bad_primary(kind)
		for kind in ["revision","future","chapter","pose"]:
			await _bad_shelf(kind)
	app._home()
	await app._drain_audio()
	print("STILLWATER_RESILIENCE checks=",checks," rays=",rays," errors=",errors)
	quit(0 if errors == 0 else 1)

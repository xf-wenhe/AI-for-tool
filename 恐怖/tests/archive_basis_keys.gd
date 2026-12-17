extends "res://tests/replay.gd"
## --headless --fixed-fps 60 --script res://tests/archive_basis_keys.gd
## First earn one clear by walking from the title, then add a checked-but-bad
## synthetic generation to that isolated session only. All subsequent reads,
## visits, aborts and main resumes go through regular menu key events.
const Walk := preload("res://scripts/deep_walk.gd")
var prior := {}
var pose := Vector3.ZERO
var prefs := ""
var first_file := ""
var older_hash := ""
var visits := 0
var resumes := 0


func _valid_dir() -> bool:
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	return app.isolated and folder == app.storage.directory and folder == app.archive._slots.directory and folder.begins_with(prefix) and folder.trim_prefix(prefix).trim_suffix("/").is_valid_int()


func _leave() -> bool:
	await _tap(KEY_ESCAPE)
	if not _check(app.mode == "pause","pause by keyboard"):
		return false
	for i in 5:
		await _tap(KEY_DOWN)
	if not _check(_focus() == "返回主菜单", "return key"):
		return false
	await _tap(KEY_ENTER)
	if not _check(app.mode == "details" and _focus() == "取消", "cancel by default"):
		return false
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	return _check(app.mode == "home" and not app.replaying and _focus().begins_with("继续值班"),"main first")


func _sealed(phase: String) -> bool:
	_intact(phase)
	_check(FileAccess.get_sha256(first_file) == older_hash,phase + "/older remains byte-identical")
	_check(_hash("preferences") == prefs, phase + "/preferences")
	return errors == 0


func _visit(index: int) -> bool:
	if not _check(app.mode == "home" and _focus().begins_with("继续值班"),"revisit gate"):
		return false
	await _tap(KEY_DOWN)
	if not _check(_focus().begins_with("潮汐档案"),"archive reachable"):
		return false
	await _tap(KEY_ENTER)
	if not _check(app.mode == "archive" and _focus() == "重访章节","archive default"):
		return false
	await _tap(KEY_ENTER)
	for i in index:
		await _tap(KEY_DOWN)
	if not _check(app.mode == "bookmarks" and _focus() == app.archive.title(index),"bookmark selection"):
		return false
	await _tap(KEY_ENTER)
	if not _check(app.mode == "play" and app.replaying and app.chapter == mini(index,4),"older shelf reaches episode"):
		return false
	if index == 5:
		_check(app.player.global_position.distance_to(pose) < .1,"older physical position, not fresh entry")
		_check(app.mission.snapshot().channel == "seal","earlier preview")
	elif index == 0:
		_check(app.mission.snapshot().completed.is_empty(),"clean first chapter")
	await _tap(KEY_J)
	_check(app.mode == "details","journal")
	await _tap(KEY_ESCAPE)
	if not await _leave():
		return false
	visits += 1
	return _sealed("after revisit " + str(index))


func _exercise(kind: String) -> bool:
	if not _check(_valid_dir(),"profile before synthetic generation"):
		return false
	var bad := prior.duplicate(true)
	match kind:
		"chapter": bad.basis.mission.chapter = 2
		"pose": bad.basis.pose = [0,{},0,0,0]
		"future": bad.revision = 501
	if not _check(app.archive._slots._write("case_archive",bad),kind+"/insert generation"):
		return false
	shelf_signature = _hash("case_archive.v1")
	if not _sealed(kind + "/before keyboard use"):
		return false
	if not await _visit(0) or not await _visit(5):
		return false
	if kind == "future":
		var attempted := baseline.duplicate(true)
		attempted.mission.completed.append("pump_trace")
		_check(not app.archive.remember(attempted),"future generation rejected write")
	await _tap(KEY_ENTER)
	if not _check(app.mode == "play" and app.chapter == 4 and not app.replaying and app.mission.snapshot().channel == "seal","real main Continue"):
		return false
	_check(app.player.global_position.distance_to(pose) < .1,"main pose")
	resumes += 1
	if not await _leave():
		return false
	if not _sealed(kind + "/after Continue"):
		return false
	print("STILLWATER_ARCHIVE_RESUME ",kind," visits=",visits," resumes=",resumes," protected=",shelf_signature)
	return true


func _run() -> void:
	if DisplayServer.get_name() != "headless" or not OS.get_cmdline_user_args().is_empty():
		quit(2)
		return
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(_valid_dir() and DirAccess.get_files_at(folder).is_empty(),"fresh process-local profile"):
		quit(2)
		return
	var driver := Walk.new()
	driver.process_mode = Node.PROCESS_MODE_ALWAYS
	driver.process_physics_priority = 100
	root.add_child(driver)
	driver.game = app
	var ready := await driver._proof()
	driver.set_physics_process(false)
	driver.queue_free()
	if _check(ready and app.mode == "ending","real clear required"):
		await _tap(KEY_ESCAPE)
		baseline = app.checkpoint.duplicate(true)
		prior = app.archive._read()
		var source: Array = prior.basis.pose
		pose = Vector3(source[0],source[1],source[2])
		main_signature = _hash("checkpoint")
		prefs = _hash("preferences")
		first_file = folder + "case_archive.v1.1.json"
		older_hash = FileAccess.get_sha256(first_file)
		if _check(older_hash.length() == 64 and not main_signature.is_empty() and not prefs.is_empty(),"official first shelf, main and settings"):
			for kind in ["chapter","pose","future"]:
				if not await _exercise(kind):
					break
	await app._drain_audio()
	print("STILLWATER_ARCHIVE_KEYS checks=",checks," visits=",visits," resumes=",resumes," errors=",errors)
	quit(0 if errors == 0 and visits == 6 and resumes == 3 else 1)

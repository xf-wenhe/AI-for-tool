extends SceneTree
## Exercise the same keyboard-and-hashes module used in the Windows package,
## then supplement it with source-only malformed input and metadata variations.
const Game := preload("res://scripts/game.gd")


class Matrix:
	extends "res://scripts/recovery_check.gd"

	var original := {}


	func _case(label: String, incoming: Dictionary, serial:=2., schema:=1) -> void:
		var slot := Store.new(true)
		if not _fresh(slot) or not _check(slot.save_checkpoint(original),"seed") or not _fixture(slot,incoming,serial,schema):
			return
		var before := _bytes(slot)
		var recovered := slot.checkpoint(5)
		_check(before==_bytes(slot),label+"/read-only")
		_check(recovered==original,label+"/older usable")
		var replacement := original.duplicate(true)
		replacement.seconds = 24.75
		if schema>Store.SCHEMA:
			_check(not slot.save_checkpoint(replacement) and before==_bytes(slot),label+"/no overwrite")
			return
		_check(slot.save_checkpoint(replacement) and slot.checkpoint(5)==replacement,label+"/next save")
		_check(before["checkpoint.1.json"]==_bytes(slot)["checkpoint.1.json"],label+"/keep prior bytes")


	func _evidence() -> void:
		for out in [-1, 5, 1.5, "2"]:
			var candidate := original.duplicate(true)
			candidate.chapter = out
			_case("chapter "+str(out),candidate)
		for invalid in [null, [], "wrong", {"chapter":1}, {"chapter":"0"}, {"active":42}, {"completed":{}}]:
			var candidate := original.duplicate(true)
			candidate.mission = invalid
			_case("mission "+str(invalid),candidate)
		var candidate := original.duplicate(true)
		candidate.seconds = 18.
		_case("fractional serial",candidate,2.5)
		_case("future schema",candidate,2.,Store.SCHEMA+1)
		var legacy := Store.new(true)
		if not _fresh(legacy):
			return
		_check(legacy.save_checkpoint({"chapter":2,"mission":{}}) and legacy.checkpoint(5).chapter==2,"missing optional fields")
		_check(legacy.save_checkpoint({"chapter":3,"mission":{"completed":[]}}) and legacy.checkpoint(5).chapter==3,"marker-only history")
		var options := Store.new(true)
		if not _fresh(options):
			return
		_check(options.save_preferences({"look":1.25}),"options sentinel")
		if not _fixture(options,{"look":1.9},2.,Store.SCHEMA+1,"preferences"):
			return
		var history := _bytes(options)
		_check(options.preferences().look==1.25 and history==_bytes(options),"settings readable via old generation")
		_check(not options.save_preferences({"look":1.6}) and history==_bytes(options),"future settings protected")


	func _runtime(app) -> void:
		# Use the real home/Continue handlers. Swap both QA objects together;
		# the ordinary directory is never referenced in this suite.
		for fault in ["empty","unreadable","pose","missing-clock"]:
			app._home()
			var store := Store.new(true)
			if not _fresh(store):
				return
			app.storage = store
			app.archive = Game.CaseArchive.new(store.directory)
			var v := original.duplicate(true)
			if fault == "unreadable":
				v.chapter = -1
			if fault == "pose":
				v.pose[1] = -200.
			if fault == "missing-clock":
				v.seconds = {"bad":1}
				v.lamp = [0]
			if fault != "empty" and not _fixture(store,v,2.,Store.SCHEMA):
				return
			var before := _bytes(store)
			app.checkpoint = store.checkpoint(5)
			app._home()
			await get_tree().process_frame
			_check(_bytes(store)==before,fault+"/menu never writes")
			if fault in ["empty","unreadable"]:
				_check(app.checkpoint.is_empty() and store.damaged_checkpoint == (fault=="unreadable"),fault+"/distinguish blank")
				if fault=="unreadable":
					app._decide("new")
					await get_tree().process_frame
					_check(app.mode=="details" and get_viewport().gui_get_focus_owner().text=="取消",fault+"/cancel first")
					app._decide("back")
					_check(_bytes(store)==before and app.mode=="home",fault+"/cancel untouched")
				continue
			app._decide("continue")
			for i in 18:
				await get_tree().physics_frame
			_check(app.mode=="play" and app.player.is_on_floor() and app.chapter==0,fault+"/safe entry")
			_check(_bytes(store)==before,fault+"/resume never writes")
			if fault=="missing-clock":
				_check(app.playing_time < 2. and app.player.light_on,"metadata repaired in memory")
			app._home()


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var app := Game.new()
	app.isolated = true
	root.add_child(app)
	var matrix := Matrix.new()
	app.add_child(matrix)
	await process_frame
	if not matrix._fresh(app.storage):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(app.storage.directory))
	var isolated := await matrix._exercise(app)
	if not matrix._check(isolated, "keyboard rollback and future schema"):
		await app._drain_audio()
		quit(2)
		return
	app._start(0)
	for _i in 9:
		await physics_frame
	matrix.original = app.storage.checkpoint(5)
	var original := matrix.original
	if matrix._check(not original.is_empty() and original.mission.chapter==0 and original.pose.size()==5 and app.player.is_on_floor(),"real dock original"):
		matrix._evidence()
		await matrix._runtime(app)
	app._home()
	await app._drain_audio()
	print("STILLWATER_RECOVERY checks=",matrix.checks," fixtures=",matrix.generations," errors=",matrix.failures)
	quit(0 if matrix.failures==0 else 1)

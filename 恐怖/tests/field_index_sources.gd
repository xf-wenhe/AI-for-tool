extends "res://tests/case_archive_test.gd"
## Isolated source-of-truth experiment. Does not change the game or build.
## godot --headless --fixed-fps 60 --script res://tests/field_index_sources.gd


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or not OS.get_cmdline_user_args().is_empty():
		quit(2)
		return
	var a := Store.new(true)
	var b := Store.new(true)
	for store in [a,b]:
		if not store.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()) \
				or store.last_error != OK or not DirAccess.get_files_at(store.directory).is_empty():
			quit(2)
			return
	if a.directory == b.directory:
		quit(2)
		return
	var first := Archive.new(a.directory)
	var second := Archive.new(b.directory)
	regular = _journey(REGULAR)
	var log_route := REGULAR.duplicate(true)
	log_route[0].insert(0,"dock_log")
	var with_log := _journey(log_route)
	for shelf in [first,second]:
		_check(shelf.remember(regular.checkpoint) and not shelf.unlocked(),"a tower bookmark is not a clear")
		_check(shelf.finish(regular.checkpoint,regular.response,801.),"main ending")
		_check(shelf._read().records.size() == 13 and shelf._read().samples.is_empty(),"basic pool")
	var bookmark := first.chapter(5)
	# A: the log is found in a subsequent main run. The explicitly accepted
	# replay does not find it. B: only the explicitly accepted replay finds it.
	var early := Campaign.new()
	early.begin(0)
	early.interact("dock_log")
	_check(first.remember({"chapter":0,"mission":early.snapshot()}),"later main automatic discovery")
	early.free()
	_check(first.finish(regular.checkpoint,regular.response,411.,true),"A accepted replay")
	_check(second.finish(with_log.checkpoint,with_log.response,411.,true),"B accepted replay")
	var row := first._read()
	_check("dock_log" in row.records and "dock_log" not in bookmark.mission.completed,"not the same run")
	_check(first.chapter(5) == bookmark and second.chapter(5) == bookmark,"immutable bookmark")
	_check(row == second._read(),"no per-record provenance in v1")
	print("FIELD_INDEX_PROVENANCE different_sources_same_payload=",row == second._read(),
		" pooled_records=",row.records.size()," quiet_basis=",bookmark.mission.quiet_dock)
	var before := _hashes(a,"case_archive.v1")
	proof = _journey(COMPLETE)
	_check(_hashes(a,"case_archive.v1") == before and first._read() == row,"in-memory alone adds nothing")
	_check(first.finish(proof.checkpoint,proof.response,288.,true),"explicit detour opt-in")
	var rich := first._read()
	_check(rich.records.size() == 20 and rich.samples.size() == 4 and "pump_trace" not in rich.records,"optional finds, no unearned walkway")
	_check(first.chapter(5) == bookmark and bookmark.mission.route == "direct" and bookmark.mission.echoes.samples.is_empty(),"pool cannot replace route")
	before = _hashes(a,"case_archive.v1")
	for i in 3:
		_check(first.unlocked() and not first.summary().is_empty() and first._read() == rich,"stable reads")
		_check(_hashes(a,"case_archive.v1") == before,"read changed archive")
	print("FIELD_INDEX_POOL records=",rich.records.size()," samples=",rich.samples.size(),
		" book_route=",first.chapter(5).mission.route," opted_route=",proof.checkpoint.mission.route)
	# A valid checksum is an integrity check, not semantic validation of
	# every optional pooled ID. Demonstrate exactly what v1 readers admit.
	var odd := row.duplicate(true)
	odd.records.append_array(["dock_log",null,42,{},"not_an_item"])
	odd.samples = ["pump_link"]
	_check(second._slots._write("case_archive",odd),"synthetic legacy slot")
	var pair := _hashes(b,"case_archive.v1")
	var observed := second._read()
	_check(second.chapter(5) == bookmark and not observed.is_empty(),"base still valid")
	_check(pair == _hashes(b,"case_archive.v1"),"read healed an optional payload")
	print("FIELD_INDEX_UNTRUSTED pool_members_accepted=",observed.get("records",[]).size(),
		" orphan_sample=","pump_link" in observed.get("samples",[])," source=","pump_link" in observed.get("records",[]))
	for store in [a,b]:
		_check(_hashes(store,"checkpoint") == ["",""] and _hashes(store,"preferences") == ["",""],"unrelated writes")
	print("FIELD_INDEX_SOURCES checks=",checks," errors=",errors)
	quit(0 if errors == 0 else 1)

extends SceneTree
## The actual Missions / SaveStore / CaseArchive handoff, without gameplay
## scenes. Never use the live profile, UI, or authored post-clear rooms.
const Campaign := preload("res://scripts/missions.gd")
const Field := preload("res://scripts/field_case_model.gd")
const Library := preload("res://scripts/case_archive.gd")
const Store := preload("res://scripts/save_store.gd")
const L := Field.LEFT
const R := Field.RIGHT
const P := Field.PRESS
const ON := [
	["dock_log","dock_key","dock_power","dock_radio","dock_radio"],
	["clinic_sign","clinic_a","clinic_b","clinic_c","clinic_help","clinic_gate","clinic_gate"],
	["archive_echo","archive_log","archive_a","archive_c","archive_b","archive_deck","archive_deck"],
	["pump_link","pump_link"],
	["tower_lens","tower_relay","tower_log","tower_log","tower_signal"]
]
const OFF := [
	["dock_key","dock_radio","dock_exit"],
	["clinic_a","clinic_gate","clinic_exit"],
	["archive_c","archive_deck","archive_exit"],
	["pump_a","pump_c","pump_link","pump_a","pump_cool","pump_b","pump_exit"]
]
var checks := 0
var failures := 0
var endings := 0
var saves := 0


func _initialize() -> void:
	for selection in ["seal","air","proof"]:
		_exercise(selection)
	_bad_data()
	print("FIELD_BRIDGE ", "PASS" if failures==0 else "FAIL", " checks=",checks,
		" genuine_endings=",endings," qa_writes=",saves," errors=",failures)
	quit(0 if failures==0 else 1)


func _check(test: bool, label: String) -> bool:
	checks+=1
	if not test:
		failures+=1
		if failures<8:
			push_error("FIELD_BRIDGE_FAIL "+label)
	return test


func _plain(data: Dictionary) -> Dictionary:
	var other := data.duplicate(true)
	other.erase(Field.KEY)
	return other


func _checkpoint(s: Campaign) -> Dictionary:
	var snapshot := s.snapshot()
	return {"chapter":snapshot.chapter,"seconds":10.25,"mission":snapshot,"lamp":false}


func _persist(store: Store, s: Campaign) -> void:
	var value := _checkpoint(s)
	if not _check(store.save_checkpoint(value),"QA write"):
		return
	saves+=1
	var loaded := store.checkpoint(5)
	# SaveStore explicitly normalizes the outer chapter back to an int.
	var expected: Dictionary = JSON.parse_string(JSON.stringify(value))
	expected.chapter = int(expected.chapter)
	_check(expected==loaded,"disk state mismatch")
	var resumed := Campaign.new()
	resumed.begin(loaded.chapter,loaded.mission)
	_check(resumed.snapshot()==s.snapshot(),"campaign resume mismatch")
	_check(resumed.status().journal==s.status().journal,"resume log mismatch")
	resumed.free()


func _hashes(store: Store, include_shelf := false) -> Dictionary:
	var out := {}
	for path in DirAccess.get_files_at(store.directory):
		if not path.begins_with("case_archive") or include_shelf:
			out[path]=FileAccess.get_sha256(store.directory+path)
	return out


func _same(s: Campaign, b: Campaign, tag: String) -> void:
	_check(_plain(s.snapshot())==b.snapshot(),"unrelated main data leaked / "+tag)
	var public := s.status()
	var base := b.status()
	for key in ["target","objective","optional","last","ending","ending_text"]:
		_check(public[key]==base[key],"changed "+key+" / "+tag)
	_check("空工牌　/　私记" not in base.journal,"spoiler in untouched run")


func _series(s: Campaign, b: Campaign, id: String) -> void:
	_check(s.interact(id)==b.interact(id),"changed main response / "+id)
	_same(s,b,id)


func _exercise(channel: String) -> void:
	var store := Store.new(true)
	if not _check(store.last_error==OK and store.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()),"expected test-local profile"):
		return
	var shelf := Library.new(store.directory)
	var s := Campaign.new()
	var b := Campaign.new()
	for c in 5:
		s.begin(c,s.snapshot() if c>0 else {})
		b.begin(c,b.snapshot() if c>0 else {})
		_same(s,b,"arrival")
		_check(not shelf.unlocked(),"spoiler before true ending")
		for id in ON[c]:
			_series(s,b,id)
		if c==4:
			break
		_check(s.snapshot().echoes.listening,"expected active receiver")
		_check(not s.interact(P).checkpoint and not s.snapshot().get(Field.KEY,{}).has("edge"),"premature press")
		var part: String = Field.PARTS[c]
		var note := s.interact(part)
		_check(note.checkpoint and note.event=="clue" and not note.has("pattern"),"case lost to main receiver")
		_check(not s.interact(part).checkpoint and s.status().journal.count(Field.NOTES[c][1])==1,"duplicate collection")
		_check(s.snapshot().echoes.listening and s.snapshot().echoes.samples.size()==c,"receiver consumed")
		_same(s,b,part)
		_persist(store,s)
		for id in OFF[c]:
			_series(s,b,id)
		var completed := s.snapshot()
		_check(not s.interact(part).checkpoint and s.snapshot()==completed,"accepted after exit")
	_check(s.snapshot().echoes.samples.size()==4 and s.snapshot().echoes.mixed and s.snapshot().evidence and s.snapshot().rescued,"main eligibility not earned")
	if channel in ["air","proof"]:
		_series(s,b,"tower_signal")
	if channel=="proof":
		_series(s,b,"tower_signal")
	_check(s.snapshot().channel==channel,"unexpected channel")
	_persist(store,s)
	var original := _hashes(store)
	var touched := s.interact(R)
	_check(touched.checkpoint and Field.PRINT not in s.status().journal,"opening state")
	_check(not s.interact(P).checkpoint and "卡住" in s.interact(P).message,"wrong press committed")
	_check(not s.interact(L).checkpoint,"attempt wrote disk")
	_check(_hashes(store)==original,"model wrote a file")
	_check(s.snapshot()[Field.KEY].edge==1,"manual orientation missing")
	_persist(store,s)
	_check(not s.interact(L).checkpoint and not s.interact(P).checkpoint,"uninked face")
	_check(not s.interact(R).checkpoint and s.interact(P).checkpoint,"successful print")
	_check(s.status().journal.contains(Field.PRINT) and s.status().journal.contains("柜子里伸出来"),"full observation never recovered")
	_same(s,b,"printed")
	_persist(store,s)
	var stationary := s.snapshot()
	var inspection := s.interact(R)
	_check(not inspection.checkpoint and "待选" in s.status().journal and stationary==s.snapshot(),"preview committed")
	var resumed := Campaign.new()
	resumed.begin(4,stationary)
	_check("待选" not in resumed.status().journal and not resumed.interact(P).checkpoint,"restored uncommitted preview")
	resumed.free()
	_series(s,b,"tower_lens")
	_check(not s.interact(P).checkpoint and "待选" not in s.status().journal,"stale preview after unrelated interaction")
	for pair in [[L,"keep"],[R,"retire"],[R,""],[L,"keep"]]:
		var before := s.snapshot()
		_check(not s.interact(pair[0]).checkpoint and before==s.snapshot(),"selection persisted without stamp")
		_check(s.interact(P).checkpoint and s.snapshot()[Field.KEY].stamp==pair[1],"choice mismatch")
		_same(s,b,pair[1])
		_persist(store,s)
	var main := _hashes(store)
	var saved := store.checkpoint(5)
	var result := s.interact("tower_exit")
	_check(result==b.interact("tower_exit") and result.advance and result.ending_text.contains("第八下"),"main ending lost bonus / changed")
	_check(shelf.finish(saved,result,80.),"archive rejected true ending")
	_check(shelf.unlocked() and _hashes(store)==main,"finish touched main")
	_check("空工牌　/　私记" not in shelf.summary() and Field.PRINT not in shelf.summary(),"private note in public shelf")
	endings+=1
	var baseline := _hashes(store,true)
	for bookmark in 6:
		var start := shelf.chapter(bookmark)
		if not _check(not start.is_empty(),"missing bookmark "+str(bookmark)):
			continue
		var field: Dictionary = start.mission.get(Field.KEY,{})
		if bookmark==0:
			_check(not start.mission.has(Field.KEY),"new campaign imported mysteries")
		elif bookmark==5:
			_check(field.stamp=="keep" and field.seen==Field.PARTS,"canonical pre-choice missing")
		else:
			_check(field.seen==Field.PARTS.slice(0,bookmark) and not field.has("phase"),"bookmark time leak %s" % bookmark)
	_check(_hashes(store,true)==baseline,"chapter review wrote data")
	var final_bookmark := shelf.chapter(5)
	s.begin(4,final_bookmark.mission)
	s.interact(R)
	s.interact(P)
	_check(s.snapshot()[Field.KEY].stamp=="retire","replay choice did not change")
	var replay := _checkpoint(s)
	var alternate := s.interact("tower_exit")
	_check(_hashes(store,true)==baseline,"transient replay replaced disk")
	_check(alternate==result and shelf.finish(replay,alternate,89.,true),"explicit replay archive merge")
	_check(_hashes(store)==main and shelf.chapter(5)==final_bookmark and shelf.chapter(5).mission[Field.KEY].stamp=="keep","replay contaminated basis")
	_check("空工牌　/　私记" not in shelf.summary(),"private replay note merged")
	s.begin(0,{})
	_check(not s.snapshot().has(Field.KEY) and "空工牌　/　私记" not in s.status().journal,"fresh career leak")
	s.free()
	b.free()


func _bad_data() -> void:
	var s := Campaign.new()
	var ref := Campaign.new()
	for original in [{"v":2,"seen":["unpublished"],"frozen":{"secret":"NOTFORUI"}},{"v":1,"seen":Field.PARTS.duplicate(),"additional":"NOTFORUI"}]:
		var prior := {"field_case":original}
		var ordinary := {}
		for c in 5:
			s.begin(c,prior)
			ref.begin(c,ordinary)
			var probe: String = P if c==4 else Field.PARTS[c]
			_check(not s.interact(probe).checkpoint,"opaque event accepted")
			_check("NOTFORUI" not in s.status().journal and ref.status()==s.status(),"opaque field publicly shown")
			_check(s.snapshot()[Field.KEY]==original,"opaque content altered")
			for id in ON[c]:
				_series(s,ref,id)
			if c<4:
				for id in OFF[c]:
					_series(s,ref,id)
			prior=s.snapshot()
			ordinary=ref.snapshot()
		_check(prior[Field.KEY]==original and s.interact("tower_exit")==ref.interact("tower_exit"),"future version masks ending")
	s.free()
	ref.free()

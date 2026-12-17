extends SceneTree
## Model, campaign bridge and QA-save envelope checks only. No world/UI,
## user profile, preferences, audio or GPU.
const Model := preload("res://scripts/field_case_model.gd")
const Story := preload("res://scripts/missions.gd")
const Slots := preload("res://scripts/save_store.gd")
const MAIN := [
	["dock_key","dock_power","dock_radio","dock_exit"],
	["clinic_a","clinic_b","clinic_c","clinic_b","clinic_gate","clinic_exit"],
	["archive_b","archive_c","archive_a","archive_deck","archive_exit"],
	["pump_a","pump_b","pump_exit"],
	["tower_lens","tower_relay","tower_signal"]
]
const L := Model.LEFT
const R := Model.RIGHT
const P := Model.PRESS
const PREFIX := [P,L,L,R,P]
var checks := 0
var issues := 0
var states := 0
var transitions := 0
var max_to_stamp := 0
var writes := 0


func _check(ok: bool, detail: String) -> bool:
	checks += 1
	if not ok:
		issues += 1
		if issues < 9:
			push_error("FIELD_FAIL "+detail)
	return ok


func _initialize() -> void:
	for mask in 16:
		var entry := _campaign(mask)
		_graph(entry)
		_rewind(entry)
	_examples()
	_damage()
	_envelopes()
	print("FIELD_CASE ", "PASS" if issues==0 else "FAIL",
		" subsets=16 states=",states," edges=",transitions," max_controls_to_stamp=",max_to_stamp,
		" qa_writes=",writes," checks=",checks," issues=",issues)
	quit(0 if issues==0 else 1)


func _new(index: int, saved: Dictionary) -> Model:
	var model := Model.new()
	model.restore(index,saved)
	return model


func _merge(progress: Dictionary, model: Model) -> Dictionary:
	var out := progress.duplicate(true)
	out.erase(Model.KEY)
	var note := model.snapshot()
	if not note.is_empty():
		out[Model.KEY] = note
	return out


func _campaign(mask: int) -> Dictionary:
	# Carry notes alongside the real campaign's own state; compare every
	# untouched main field against the same baseline with no side inputs.
	var story := Story.new()
	var reference := Story.new()
	var state := {}
	var stable := {}
	var acquired: Array = []
	for c in 5:
		story.begin(c,state)
		reference.begin(c,stable)
		var model := _new(c,state)
		_check(model.project().seen==acquired,"encounter order or cross-level carry")
		_check(model.journal().is_empty()==acquired.is_empty(),"unexpected hint before discovery")
		_check(model.interact("badge_not_a_device").is_empty(),"unknown action")
		if c<4:
			_check(model.interact(P).is_empty(),"tower from a different chapter")
			if mask & (1<<c):
				var id: String = Model.PARTS[c]
				var prior := story.snapshot()
				var goal: String = story.status().target
				var seen := model.interact(id)
				acquired.append(id)
				_check(seen.checkpoint and not seen.advance and seen.ending=="" and seen.event=="clue","fresh discovery")
				_check(seen.message.contains(Model.NOTES[c][1]),"no text for muted mode")
				_check(not model.interact(id).checkpoint,"reread creates a duplicate save")
				_check(story.interact(id)==seen and story.snapshot()==_merge(prior,model) and story.status().target==goal,"story or compass changed")
				_check(story.interact(id)==model.interact(id) and model.journal() in story.status().journal, "reread or log mismatch")
				_check(model.journal().contains(Model.TRACES[c+1]),"missing physical lead")
			for i in range(c+1,4):
				_check(not model.journal().contains(Model.NOTES[i][1]),"future evidence leaked")
		for action in MAIN[c]:
			_check(model.interact(action).is_empty(),"model intercepted "+action)
			_check(story.interact(action)==reference.interact(action),"changed main reply")
		stable = reference.snapshot()
		_check(story.snapshot()==_merge(stable,model),"main state changed")
		state = _merge(stable,model)
		var raw := JSON.stringify(state)
		var restored := _new(c, JSON.parse_string(raw))
		_check(restored.project()==model.project() and restored.journal()==model.journal(),"JSON resume")
		_check(raw==JSON.stringify(state),"restore changed input")
		if acquired.is_empty():
			_check(state==stable and not state.has(Model.KEY),"unvisited side key")
	_check(story.interact("tower_exit")==reference.interact("tower_exit"),"changed ending")
	story.free()
	reference.free()
	return state


func _act(entry: Dictionary, actions: Array) -> Model:
	var model := _new(4,entry)
	for id in actions:
		if id == "resume":
			model = _new(4,_merge(entry,model))
		else:
			model.interact(id)
	return model


func _key(model: Model) -> String:
	return JSON.stringify([model.snapshot(),model._pending])


func _graph(entry: Dictionary) -> void:
	# Enumerate logical states, including transient actuator intents invisible
	# in the save. From every state independently prove both final choices
	# and the absence of a stamp are reachable; no forced order or timeouts.
	var queue: Array = [[]]
	var paths := {_key(_new(4,entry)):[]}
	var reached := {}
	var edges := {}
	while not queue.is_empty():
		var path: Array = queue.pop_front()
		var source := _act(entry,path)
		var src := _key(source)
		var image := source.snapshot()
		reached[src] = source.project().stamp
		edges[src] = []
		_check(source.journal().length()<530,"log grew unbounded")
		_check(source.journal().contains(Model.PRINT)==(source.project().phase=="printed"),"mystery exposed early")
		_check((source.private_note()=="")==(source.project().stamp==""),"premature reveal")
		_check(_new(4,_merge(entry,source)).project()==source.project(),"resume changed scene")
		for id in [L,R,P,"tower_signal","resume"]:
			var next := _act(entry,path)
			if id=="resume":
				next = _new(4,_merge(entry,next))
				_check(next._pending.is_empty(),"resume retained pending stamp")
			else:
				var result := next.interact(id)
				if id=="tower_signal":
					_check(result.is_empty() and next.snapshot()==image and next._pending.is_empty(),"foreign E swallowed / committed")
				else:
					var moving_only: bool = source.project().phase=="setting" and id!=P
					_check(result.checkpoint==(next.snapshot()!=image and not moving_only),"automatic save policy")
					_check(not result.advance and result.ending=="" and result.ending_text=="","changed outcome")
					_check(not result.has("pattern") and result.event in ["inspect","clue","switch","latch"],"sample/alarm conflict")
					_check(result.message.length()<=90 and result.message.length()>=5,"onsite message bounds")
					if reached[src]!=next.project().stamp:
						_check(id==P and not source._pending.is_empty(),"nonconsensual stamp")
			var dest := _key(next)
			edges[src].append(dest)
			transitions+=1
			if not paths.has(dest):
				paths[dest] = path+[id]
				queue.append(path+[id])
	_check(paths.size()==18,"unexpected state count: %d"%paths.size())
	states+=paths.size()
	for wanted in ["keep","retire",""]:
		var distance := {}
		for src in reached:
			if reached[src]==wanted:
				distance[src]=0
		for radius in 15:
			var extension := distance.duplicate()
			for src in reached:
				if src in extension:
					continue
				# No need to leave the scene or reload to proceed.
				for dst in edges[src].slice(0,3):
					if dst in distance:
						extension[src]=radius+1
						max_to_stamp=maxi(max_to_stamp,radius+1)
						break
			distance=extension
			if distance.size()==reached.size():
				break
		_check(distance.size()==reached.size(),"unreachable choice "+wanted)


func _rewind(entry: Dictionary) -> void:
	var final := _act(entry,PREFIX+[L,P])
	var saved := _merge(entry,final)
	_check(final.project().stamp=="keep","canonical choice")
	for index in 5:
		var replay := saved.duplicate(true)
		if index==0:
			replay={}
		else:
			replay.chapter=index-1
		var start := _new(index,replay)
		var expected: Array = []
		for c in index:
			if Model.PARTS[c] in final.project().seen:
				expected.append(Model.PARTS[c])
		_check(start.project().seen==expected,"replay pulls future evidence")
		_check(start.project().phase=="idle" and start.private_note()=="","replay leaked later choices")
	_check(_new(4,saved).project()==final.project(),"last official bookmark lost stamp")
	if final.project().whole:
		_check(final.journal().contains("第三只手") or final.journal().contains("柜子里伸出来"),"complete overlap detail absent")


func _examples() -> void:
	var model := _new(4,{})
	_check(model.journal().is_empty(),"unseen clues")
	var first := model.interact(R)
	_check(first.message.contains("断绳") or first.message.contains("吊绳"),"missing tactile instruction")
	_check(not model.project().paper,"an unseen selector moved")
	_check(model.interact(P).message.contains("卡住"),"edge diagnosis")
	model.interact(L)
	model.interact(L)
	_check(model.interact(P).message.contains("白的"),"face diagnosis")
	model.interact(R)
	_check(model.interact(P).message.contains("林岚已归"),"no signed trace")
	var before := model.snapshot()
	model.interact(R)
	_check(model.journal().contains("待选") and before==model.snapshot(),"pending persisted")
	model.interact(R)
	_check(before==model.snapshot() and not model.journal().contains("待选"),"preview cancel")
	model.interact(R)
	model.interact(L)
	_check(model.interact(P).checkpoint and model.project().stamp=="keep","wrong preview committed")
	model.interact(R)
	_check(model.interact(P).checkpoint and model.project().stamp=="retire","wrong choice after change")
	_check(model.private_note().contains("当面") or model.private_note().contains("见人"),"private note inaccessible")
	model.interact(R)
	model.interact(P)
	_check(model.snapshot()==before and model.private_note()=="","takeback failed")
	model.restore(0,{})
	_check(model.snapshot().is_empty() and model.journal()=="","new run leak")


func _damage() -> void:
	var raw := _act({"chapter":4,"field_case":{"v":1,"seen":Model.PARTS.duplicate()}},PREFIX+[R,P]).snapshot()
	for defect in [
		{"phase":"idle"},{"phase":[]},{"phase":"setting"},{"paper":false},{"paper":"true"},
		{"stamp":["retire"]},{"stamp":"proof"},{"edge":3},{"edge":2.6},{"edge":-2},{"edge":INF},
		{"edge":true},{"edge":NAN},{"seen":42},{"seen":["badge_cuff","badge_hook"]}
	]:
		var broken := raw.duplicate(true)
		broken.merge(defect,true)
		var state := _new(4,{"chapter":4,"field_case":broken})
		_check(state.project().phase=="idle" and (defect.has("seen") or state.project().whole),"bad selector granted stamp or lost prior facts")
		_check(state.interact(P).checkpoint,"bad metadata blocked retrial")
	for broken in [0,[],{},null,"1",{"v":"1"},{"v":0},{"seen":["badge_hook"]},{"v":1,"seen":{}},{"v":1,"seen":[1,2,3,4,5]}]:
		_check(_new(2,{"chapter":2,"field_case":broken}).snapshot().is_empty(),"invalid metadata accepted")
	var dirty := {"chapter":1,"field_case":{"v":1,"seen":["badge_die","badge_hook","badge_hook",42]}}
	var clean := _new(2,dirty)
	_check(clean.project().seen==["badge_hook"],"invalid evidence retained")
	var copy := clean.snapshot()
	copy.seen.clear()
	_check(clean.project().seen==["badge_hook"],"save alias")
	copy=clean.project()
	copy.seen.clear()
	_check(clean.project().seen==["badge_hook"],"presentation alias")
	for extra in [{"v":2,"future":{"key":[1,false]}},{"v":1,"new_key":"future","seen":["badge_die"]}]:
		var encoded := JSON.stringify(extra)
		var held := _new(4,{"chapter":4,"field_case":extra})
		_check(not held.project().available and held.journal().is_empty(),"read unsupported")
		_check(not held.interact(P).checkpoint and held.interact("tower_exit").is_empty(),"future mutated or blocked exit")
		var copy2 := held.snapshot()
		copy2.clear()
		_check(JSON.stringify(held.snapshot())==encoded and JSON.stringify(extra)==encoded,"future lost data")


func _files(slots: Slots) -> Dictionary:
	var files := {}
	for k in ["checkpoint","preferences"]:
		for i in 2:
			var f := slots._path(k,i)
			if FileAccess.file_exists(f):
				files[f]=FileAccess.get_sha256(f)
	return files


func _write(slots: Slots, mission: Dictionary) -> bool:
	var ok := slots.save_checkpoint({"chapter":4,"mission":mission,"lamp":true,"seconds":42.})
	if ok:
		writes+=1
	return _check(ok,"isolated checkpoint write")


func _envelopes() -> void:
	var slots := Slots.new(true)
	if not _check(slots.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()) and slots.last_error==OK,"QA isolation"):
		return
	var old := _campaign(0)
	if not _write(slots,old):
		return
	var before := _files(slots)
	# Compare like with like after decoding: Godot reads every JSON number as float.
	# An int 4 and float 4.0 have distinct spellings during stringification.
	var opened := slots.checkpoint(5)
	var model := _new(4,opened.mission)
	_check(_merge(opened.mission,model)==opened.mission and _files(slots)==before,"read changed old user bytes")
	model = _act(old,PREFIX+[L,P])
	model.interact(R)
	if not _write(slots,_merge(old,model)):
		return
	var data := slots.checkpoint(5)
	var current := _new(4,data.mission)
	_check(current.project().stamp=="keep" and not current.journal().contains("待选"),"preview survives real save")
	data.mission.erase(Model.KEY)
	_check(JSON.stringify(opened.mission)==JSON.stringify(data.mission),"main payload changed")
	# A future note must survive regular writes to a known envelope.
	var future := old.duplicate(true)
	future[Model.KEY]={"v":2,"note":[1.5,"preserve",{"unread":true}]}
	if not _write(slots,future):
		return
	var checked := slots.checkpoint(5)
	var opaque := _new(4,checked.mission)
	_check(not opaque.interact(P).checkpoint and not opaque.project().available,"unknown revision accepted")
	if not _write(slots,_merge(checked.mission,opaque)):
		return
	_check(JSON.stringify(slots.checkpoint(5).mission[Model.KEY])==JSON.stringify(checked.mission[Model.KEY]),"future body changed on re-save")
	# Check outer-schema protection and dual-generation fallback using
	# only this invocation's four writes, never a real player's profile.
	var recent := slots._latest("checkpoint")
	var path := slots._path("checkpoint",recent.slot)
	var header: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	header.schema=2
	var file := FileAccess.open(path, FileAccess.WRITE)
	if not _check(file!=null,"isolated future fixture"):
		return
	file.store_string(JSON.stringify(header))
	file.close()
	var freeze := _files(slots)
	_check(not slots.checkpoint(5).is_empty() and slots.protected_keys.has("checkpoint"),"older generation not protected")
	_check(not slots.save_checkpoint(opened) and _files(slots)==freeze,"protected generation overwritten")

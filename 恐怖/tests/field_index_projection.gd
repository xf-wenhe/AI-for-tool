extends "res://tests/case_archive_test.gd"
## Pure projection: no profile or files. Derive inputs from the mission rules.
const Index := preload("res://scripts/field_index.gd")
const Book := preload("res://scripts/mission_book.gd")
const HEAD := "证物索引　/　卷尾对照"
const ALL := ["dock_radio","clinic_b","archive_a","dock_key","tower_lens","clinic_a","clinic_c","archive_deck"]
const NAMES := ["七下","左手套","杯沿"]
const BAD := [null,{},[false],false,-1,2.5,"not_an_id"]


func _initialize() -> void:
	regular = _journey(REGULAR)
	proof = _journey(COMPLETE)
	var plain := _row(regular)
	var full := _row(proof)
	_masks(plain)
	_variants(plain,full)
	_hazards(plain,full)
	print("FIELD_INDEX_PROJECTION masks=256 checks=",checks," errors=",errors)
	quit(0 if checks > 1300 and not errors else 1)


func _row(run: Dictionary) -> Dictionary:
	var basis := Archive.Slots.playable_basis(run.checkpoint)
	var ids := []
	for id in basis.mission.completed:
		if id in Book.RECORDS:
			ids.append(id)
	return {"kind":"stillwater.case","revision":1,"basis":basis,"records":ids,
		"samples":basis.mission.echoes.samples.duplicate(),"endings":{basis.mission.channel:{"main":true}}}


func _leaf(row: Dictionary) -> String:
	var before := row.duplicate(true)
	var view := Index.compose(row,row.basis)
	var leaf: String = view.leaf
	_check(row == before,"mutated input")
	_check(leaf.length() <= 370 and leaf.count("\n") <= 8,"compact fold")
	for spoiler in ["第七个名字","没有回音的海","所有船只请回答","第八下","广播台","塔顶","潮尺","长·","短·","阀","倒着接","先去","还差","tower_","DO_NOT_RENDER"]:
		_check(spoiler not in leaf,"spoiler/raw echo: "+spoiler)
	return leaf


func _masks(plain: Dictionary) -> void:
	# Positive and negative combinations, including sharing a single record.
	for mask in 256:
		var row := plain.duplicate(true)
		var records := []
		for i in ALL.size():
			if mask & (1 << i):
				records.append(ALL[i])
		row.records = records
		var leaf := _leaf(row)
		var hits := 0
		for i in NAMES.size():
			var bitset: int = [7,26,224][i]
			var visible := (mask & bitset) == bitset
			_check(("　"+NAMES[i]+"\n" in leaf) == visible,"missing or revealed %d/%d" % [mask,i])
			hits += int(visible)
		_check(leaf.is_empty() == (hits == 0),"empty index announced")
		_check(leaf.count("书签　") == hits and "合卷" not in leaf,"wrong book attribution")


func _variants(plain: Dictionary, full: Dictionary) -> void:
	var base := _leaf(plain)
	_check(base.begins_with(HEAD) and "喇叭响过　03 正接　04 主泵直排" in base,"main route")
	_check("右手" not in base and "黑匣" not in base and "桥那头" not in base and "铃井" not in base,"no optional reveal")
	var complete := _leaf(full)
	_check("听筒　03 倒接　04 冷却排水" in complete and "合卷" not in complete,"earned alternate legs")
	_check("02:09" in complete and "毛玻璃" in complete and "两次下班" in complete,"all stronger cards")
	var merged := plain.duplicate(true)
	merged.records = full.records.duplicate()
	merged.samples = full.samples.duplicate()
	merged.records.reverse()
	var collage := _leaf(merged)
	_check(collage.count("合卷　") == 3 and "重访" not in collage,"no invented replay provenance")
	_check("喇叭响过　03 正接　04 主泵直排" in collage and "倒接" not in collage,"no route from pool")
	merged.records.erase("archive_log")
	merged.records.erase("clinic_help")
	merged.samples.clear()
	var alt := _leaf(merged)
	_check(alt.count("合卷　") == 3 and "铃井" in alt and "桥那头" in alt and "黑匣" in alt,"alternate evidence")
	merged.records.erase("tower_log")
	merged.records.erase("clinic_gate")
	merged.samples = ["clinic_gate"]
	var orphan := _leaf(merged)
	_check("两次下班" not in orphan and orphan.count("合卷　") == 2,"orphan sample suppressed")
	merged.records.append("clinic_gate")
	var recognized := _leaf(merged)
	_check("两次下班" in recognized and recognized.count("合卷　") == 3,"sample + source and pair")
	merged.records.erase("clinic_a")
	_check("两次下班" not in _leaf(merged),"sample missing corroboration")
	# Raw bookkeeping fields may contradict route. Use only the ordered facts.
	var late := full.duplicate(true)
	var done: Array = late.basis.mission.completed
	done.erase("dock_log")
	done.insert(done.find("dock_exit"),"dock_log")
	done.erase("archive_log")
	late.basis.mission.active = ["pump_cool","pump_a"]
	var partial := _leaf(late)
	_check("喇叭响过" in partial and "听筒" not in partial and "接" not in partial and "排水" not in partial,"late log / unproved legs")
	late.basis.mission.active = ["pump_b","pump_c","pump_cool","pump_link"]
	_check("冷却排水" in _leaf(late),"maintenance bridge is not a valve")


func _hazards(plain: Dictionary, full: Dictionary) -> void:
	var base := _leaf(plain)
	for value in BAD:
		for key in ["kind","revision","records","samples","endings"]:
			var row := plain.duplicate(true)
			row[key] = value
			if key == "samples" and value is Array:
				_check(_leaf(row) == base,"malformed sample member")
			else:
				_check(_leaf(row) == "","bad shelf "+key)
		for key in ["completed","channel"]:
			var row := plain.duplicate(true)
			row.basis.mission[key] = value
			_check(_leaf(row).is_empty(),"bad mission "+key)
		var other := plain.duplicate(true)
		other.endings.seal.main = value
		_check(_leaf(other).is_empty(),"requires a genuine main ending marker")
	var excessive := full.duplicate(true)
	excessive.samples.resize(9)
	_check(_leaf(excessive).is_empty(),"too many samples")
	excessive.samples.clear()
	excessive.records.resize(129)
	_check(_leaf(excessive).is_empty(),"too many record IDs")
	var odd := plain.duplicate(true)
	odd.records.append_array(BAD + ["dock_radio","DO_NOT_RENDER","x".repeat(900),"echo:clinic_gate"])
	odd.samples = BAD
	odd.basis.mission.last = "DO_NOT_RENDER"
	odd.endings.seal.text = "DO_NOT_RENDER"
	_check(_leaf(odd) == base,"foreign and duplicate entries")
	var visible := Index.compose(odd,odd.basis)
	_check(visible.records.size() == 13 and visible.samples.is_empty(),"safe counts")
	visible.records.clear()
	_check(_leaf(odd) == base,"fresh detached view")
	for sample in [["dock_radio","dock_key"],["clinic_gate","clinic_a"],["archive_deck","archive_c"],["pump_link",""]]:
		for id in sample:
			if id.is_empty():
				continue
			var gap := full.duplicate(true)
			gap.records.erase(id)
			var known := Index.compose(gap,gap.basis)
			_check(sample[0] not in known.samples and known.samples.size() == 3,"missing pair "+id)
	odd.basis.mission.completed.append("tower_exit")
	_check(_leaf(odd).is_empty(),"terminal basis")
	_check(Index.compose({},{}).leaf.is_empty() and Index.compose(plain,{}).leaf.is_empty(),"locked")

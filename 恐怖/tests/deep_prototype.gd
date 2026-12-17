extends "res://scripts/deep_walk.gd"
## Extra source-only assertions on the recorded route. The production runner
## does not require exactly one activation of each teaching cue to declare a
## fair clear. This stricter fixed-60 fixture catches drift in the two detours.
var _phases: Array[Dictionary] = []


func _phase(stage: String, extra: Dictionary = {}) -> void:
	super._phase(stage,extra)
	_phases.append({"stage":stage,"chapter":game.chapter,"fields":extra.duplicate(true)})


func _check_flags() -> bool:
	var required := PackedStringArray(["--walk-campaign","--deep-watch"])
	if not _allowed(required) or not _allowed(PackedStringArray(["--deep-watch","--walk-campaign"])):
		return _fail("required pair")
	for flag in ["--normal-watch","--witness","--air","--echo-after-clear","--ferry-after-clear",
			"--replay-roundtrip","--check-install","--save","--deep-watch","--walk-campaign"]:
		var extra := required.duplicate()
		extra.append(flag)
		if _allowed(extra) or _allowed(PackedStringArray([flag])):
			return _fail("unexpected modifier " + flag)
	return true


func _check_events() -> bool:
	var chapters: Array[int] = []
	var manuals: Array[int] = []
	var examples: Array[String] = []
	for packet in _phases:
		match packet.stage:
			"chapter_pass": chapters.append(packet.fields.completed_chapter)
			"deep_chapter":
				if packet.fields.deep and not packet.fields.story:
					manuals.append(packet.chapter)
			"deep_turn":
				if packet.chapter == 1 and packet.fields.steps == 3:
					examples.append("turn")
			"deep_projection":
				if packet.chapter == 1:
					examples.append("cadence")
			"deep_shade":
				if packet.chapter == 2 and packet.fields.warning:
					examples.append("shade")
			"deep_second_look":
				if packet.chapter == 2:
					examples.append("glint")
			"cover","exit_cover":
				if packet.chapter == 4 and packet.fields.id == "hide_tower_4":
					examples.append(packet.stage)
	if chapters != [0,1,2,3,4] or manuals != chapters:
		return _fail("missing continuous chapter checks")
	if examples != ["turn","cadence","shade","glint","cover","exit_cover"] or _notes < 2:
		return _fail("missing examples " + str(examples))
	return true


func run(application) -> void:
	game = application
	var ok := _check_flags() and await _proof() and _check_events()
	await game._drain_audio()
	if ok and not failed:
		print("STILLWATER_DEEP_SESSION_OK cadence=clinic glint=archive retreat=tower chapters=5 phases=",_phases.size())
	get_tree().quit(0 if ok and not failed else 2)

extends SceneTree
## Run: godot --headless --path . --script res://tests/case_archive_test.gd
## Every file read, write and simulated truncation is isolated from user saves.
const Store := preload("res://scripts/save_store.gd")
const Archive := preload("res://scripts/case_archive.gd")
const Campaign := preload("res://scripts/missions.gd")
const REGULAR := [
	["dock_power", "dock_key", "dock_radio", "dock_exit"],
	["clinic_a", "clinic_b", "clinic_c", "clinic_b", "clinic_gate", "clinic_exit"],
	["archive_b", "archive_c", "archive_a", "archive_deck", "archive_exit"],
	["pump_a", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_signal", "tower_exit"]
]
const COMPLETE := [
	["dock_log", "dock_key", "dock_power", "dock_radio", "dock_radio", "dock_key", "dock_radio", "dock_exit"],
	["clinic_b", "clinic_sign", "clinic_help", "clinic_c", "clinic_a", "clinic_gate", "clinic_gate", "clinic_a", "clinic_gate", "clinic_exit"],
	["archive_echo", "archive_log", "archive_a", "archive_c", "archive_b", "archive_deck", "archive_deck", "archive_c", "archive_deck", "archive_exit"],
	["pump_link", "pump_link", "pump_a", "pump_c", "pump_link", "pump_a", "pump_cool", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_log", "tower_log", "tower_signal", "tower_signal", "tower_signal", "tower_exit"]
]

var checks := 0
var errors := 0
var regular := {}
var proof := {}
var air := {}


func _initialize() -> void:
	regular = _journey(REGULAR)
	proof = _journey(COMPLETE)
	var broadcast := REGULAR.duplicate(true)
	broadcast[4].insert(3, "tower_signal")
	air = _journey(broadcast)
	_lifecycle()
	_corruption()
	print("CASE_ARCHIVE_TEST checks=%d errors=%d" % [checks, errors])
	quit(0 if errors == 0 and checks > 140 else 2)


func _check(ok: bool, reason: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		push_error("CASE_ARCHIVE_FAIL: " + reason)


func _journey(route: Array) -> Dictionary:
	var controller := Campaign.new()
	var carry := {}
	var starts := []
	var before := {}
	var result := {}
	for chapter in range(5):
		controller.begin(chapter, carry)
		starts.append(controller.snapshot())
		for i in range(route[chapter].size()):
			before = {"chapter": chapter, "mission": controller.snapshot(), "seconds": 931.25,
				"lamp": false, "pose": [6.02, 31.0, -6.49, -1.57, -.16]}
			result = controller.interact(route[chapter][i])
			_check(result.advance == (i == route[chapter].size() - 1), "journey step " + route[chapter][i])
		carry = controller.snapshot()
	controller.free()
	return {"checkpoint": before, "response": result, "starts": starts, "terminal": carry}


func _hashes(store: RefCounted, prefix: String) -> Array:
	if not store.directory.begins_with("user://qa/session_"):
		_check(false, "non-QA read")
		return []
	var files: Array = []
	for idx in range(2):
		var path: String = store.directory + prefix + ".%d.json" % idx
		files.append(FileAccess.get_sha256(path) if FileAccess.file_exists(path) else "")
	return files


func _damage(store: RefCounted, slot: int) -> void:
	if not store.directory.begins_with("user://qa/session_"):
		_check(false, "non-QA simulation")
		return
	var path: String = store.directory + "case_archive.v1.%d.json" % slot
	var file := FileAccess.open(path, FileAccess.WRITE)
	file.store_string("{")
	file.close()


func _matches(archive, run: Dictionary) -> void:
	for n in 5:
		var save: Dictionary = archive.chapter(n)
		_check(save.get("chapter") == n and not save.has("pose"), "wrong chapter or inherited pose %d" % n)
		_check(save.get("mission") == run.starts[n], "not the real start-of-chapter facts for %d" % n)
		_check(not archive.title(n).is_empty(), "missing unlocked title")
	var final: Dictionary = archive.chapter(5)
	_check(final.chapter == 4 and final.mission == run.checkpoint.mission, "final decision incorrectly restored")
	_check(final.pose == run.checkpoint.pose and not final.lamp, "pose or lamp mismatch")
	final.mission.completed.clear()
	_check(archive.chapter(5).mission.completed.size() > 4, "mutable alias to final slot")
	_check(archive.title(5).contains("广播"), "final choice label")


func _lifecycle() -> void:
	var store := Store.new(true)
	var other := Store.new(true)
	if not store.directory.begins_with("user://qa/session_") or not other.directory.begins_with("user://qa/session_"):
		_check(false, "missing isolated namespace")
		return
	_check(store.directory != other.directory, "shared independent stores")
	_check(store.save_checkpoint(regular.checkpoint) and store.save_checkpoint(air.checkpoint), "QA sentinel checkpoints")
	_check(store.save_preferences({"look": .8}), "QA options sentinel")
	var main := _hashes(store, "checkpoint")
	var preferences := _hashes(store, "preferences")
	# A and B are two live contexts over one shelf; each call must merge from
	# current disk, not overwrite a newer answer from a stale in-memory copy.
	var a := Archive.new(store.directory)
	var b := Archive.new(store.directory)
	var isolated := Archive.new(other.directory)
	_check(not a.unlocked() and not b.unlocked(), "premature unlock")
	_check(not a.summary().contains("没有回音") and a.title(4).is_empty(), "spoilers visible while locked")
	_check(a.remember(regular.checkpoint), "normal saves before finale are harmless")
	_check(not b.unlocked() and b.chapter(4).is_empty(), "mere pre-confirm checkpoint unlocked shelf")
	_check(not a.finish(proof.checkpoint, proof.response, 0., true), "replay bootstrapped locked shelf")
	_check(not a.finish(regular.checkpoint, {"advance": true, "event": "chime"}, 0.), "tutorial unlock")
	_check(not a.finish(regular.checkpoint, proof.response, 0.), "false ending accepted")
	var terminal: Dictionary = regular.checkpoint.duplicate(true)
	terminal.mission = regular.terminal
	_check(not a.finish(terminal, regular.response, 0.), "terminal state overwrote pre-choice")
	var fake: Dictionary = regular.checkpoint.duplicate(true)
	fake.mission.completed.erase("pump_exit")
	_check(not a.finish(fake, regular.response, 0.), "skipped chapter unlocked")
	fake = regular.checkpoint.duplicate(true)
	fake.mission.channel = "proof"
	_check(not a.finish(fake, proof.response, 0.), "forged proof decision")
	_check(_hashes(store, "case_archive.v1") == ["", ""], "write before genuine clear")
	_check(a.finish(regular.checkpoint, regular.response, 931.25), "initial unlock")
	_check(b.unlocked() and not isolated.unlocked(), "concurrent stale context or leaked profile")
	_matches(b, regular)
	_check(a.chapter(-1).is_empty() and a.chapter(6).is_empty(), "bad chapter index")
	_check(a.title(8).is_empty(), "bad chapter title")
	_check(not a.summary().contains("第七个名字") and not a.summary().contains("失名的留言"), "unearned chapter reveal")
	var first := _hashes(store, "case_archive.v1")
	_check(a.remember(regular.checkpoint), "idempotent remember")
	_check(first == _hashes(store, "case_archive.v1"), "rewrote unchanged discoveries")
	# A complete in-memory replay, with no archive opt-in, must be inert.
	var private_play := _journey(COMPLETE)
	_check(first == _hashes(store, "case_archive.v1") and not b.summary().contains("第八下"), "implicit replay credit")
	_check(b.finish(private_play.checkpoint, private_play.response, 723., true), "opt-in not accepted")
	_check(a.summary().contains("第八下") and a.summary().contains("失名的留言") and a.summary().contains("重访"), "new discoveries not visible")
	_matches(a, regular)
	_check(a.finish(air.checkpoint, air.response, 550.), "second main clear")
	_check(b.summary().contains("结局 3/3") and b.summary().contains("第七个名字"), "stale writer lost earlier finding")
	_matches(b, air)
	_check(b.finish(proof.checkpoint, proof.response, 710.), "updated official baseline")
	_matches(a, proof)
	_check(a.summary().contains("主线及重访"), "origin labels")
	_check(main == _hashes(store, "checkpoint"), "touched main checkpoints")
	_check(preferences == _hashes(store, "preferences"), "touched preferences")
	_check(other.checkpoint(5).is_empty() and not isolated.unlocked(), "other isolated profile modified")


func _corruption() -> void:
	var store := Store.new(true)
	if not store.directory.begins_with("user://qa/session_"):
		_check(false, "non-QA write")
		return
	var first := Archive.new(store.directory)
	_check(first.finish(regular.checkpoint, regular.response, 4.), "first generation")
	_check(first.finish(air.checkpoint, air.response, 7.), "second generation")
	var pair := _hashes(store, "case_archive.v1")
	_check("" not in pair and pair[0] != pair[1], "independent checksum generations")
	_damage(store, 0)
	var recovered := Archive.new(store.directory)
	_check(recovered.unlocked() and recovered.summary().contains("结局 1/3"), "failed fallback")
	_matches(recovered, regular)
	_check(recovered.finish(proof.checkpoint, proof.response, 8., true), "failed healing overwrite")
	_check(first.summary().contains("第七个名字"), "stale context after healing")
	_damage(store, 0)
	_damage(store, 1)
	var damaged := _hashes(store, "case_archive.v1")
	_check(not first.unlocked() and first.chapter(5).is_empty(), "corrupt fields escaped")
	_check(not first.finish(air.checkpoint, air.response, 20.), "two-corrupt silent reset")
	_check(damaged == _hashes(store, "case_archive.v1"), "corrupt archive changed")
	# A newer schema must not be overwritten by an older executable.
	var newer := Store.new(true)
	if not newer.directory.begins_with("user://qa/session_"):
		_check(false, "non-QA upgrade simulation")
		return
	var old := Archive.new(newer.directory)
	_check(old.finish(regular.checkpoint, regular.response, 99.), "upgrade setup")
	_check(old._slots._write("case_archive", {"revision": 500}), "upgrade simulation")
	var protected := _hashes(newer, "case_archive.v1")
	_check(not old.finish(air.checkpoint, air.response, 6.), "unknown schema overwritten")
	_check(protected == _hashes(newer, "case_archive.v1"), "protected generations mutated")

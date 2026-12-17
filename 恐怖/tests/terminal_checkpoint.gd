extends "res://tests/replay.gd"
## A chapter's committed exit is transient handoff state, not a playable save.
## Keep older handoff facts in later chapters while rejecting an in-chapter softlock.
const Store := preload("res://scripts/save_store.gd")
const Campaign := preload("res://scripts/missions.gd")
const Proof := preload("res://tests/case_archive_test.gd")
const Guard := preload("res://scripts/recovery_check.gd")


func _run() -> void:
	var controller := Campaign.new()
	var helper := Guard.new()
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	app.add_child(helper)
	await _settle()
	if not _check(helper._fresh(app.storage),"strict install isolation"):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(app.storage.directory))
	var passed := 0
	var blocked := 0
	var carried := {}
	for chapter in Proof.REGULAR.size():
		var slot := Store.new(true)
		if not helper._fresh(slot):
			errors += 1
			break
		controller.begin(chapter,carried)
		var before := {}
		for id in Proof.REGULAR[chapter]:
			before = {"chapter":chapter, "mission":controller.snapshot()}
			var effect := controller.interact(id)
			if effect.advance != (id == Campaign.EXITS[chapter]):
				errors += 1
		carried = controller.snapshot()
		var terminal := {"chapter":chapter,"mission":carried}
		if not slot.save_checkpoint(before):
			errors += 1
			break
		# Compare the complete normalized snapshot, not integer fields before JSON encoding.
		var last_playable := slot.checkpoint(5)
		if not helper._fixture(slot,terminal,2.,Store.SCHEMA):
			errors += 1
			break
		var hashes := helper._bytes(slot)
		var chosen := slot.checkpoint(5)
		if chosen.is_empty() or chosen.chapter != chapter or hashes != helper._bytes(slot):
			errors += 1
			break
		controller.begin(chapter,chosen.mission)
		var reply := controller.interact(Campaign.EXITS[chapter])
		if reply.advance and chosen == last_playable and slot._latest("checkpoint").serial == 1:
			passed += 1
		else:
			blocked += 1
			printerr("TERMINAL_LOCK chapter=",chapter," event=",reply.event," exit=",Campaign.EXITS[chapter])
		if slot.save_checkpoint(terminal) or helper._bytes(slot) != hashes:
			errors += 1
		# Activate the real menu and real scene collider before moving to the next fixture.
		# A probe is used only to reach the station; this is not a traversal test.
		app._home()
		app.storage = slot
		app.archive = Archive.new(slot.directory)
		app.checkpoint = slot.checkpoint(5)
		app._home()
		await _settle()
		_check(_focus().begins_with("继续值班"),"continue offered")
		await _tap(KEY_ENTER)
		await _settle(9)
		if not _check(app.mode == "play" and app.chapter == chapter and app.player.is_on_floor()
				and app.mission.snapshot().completed == before.mission.completed and helper._bytes(slot) == hashes,"resume preserves prior facts"):
			break
		if not _use(Campaign.EXITS[chapter]):
			break
		await _settle()
		_check(hashes["checkpoint.1.json"] == helper._bytes(slot)["checkpoint.1.json"],"prior generation unchanged")
		if chapter < 4:
			var next := slot.checkpoint(5)
			_check(app.mode == "play" and app.chapter == chapter+1 and next.chapter == chapter+1
				and Campaign.EXITS[chapter] in next.mission.completed and not slot.damaged_checkpoint,"valid handoff retained")
		else:
			_check(app.mode == "ending" and app.archive.unlocked() and slot.checkpoint(5) == chosen,"final pre-choice retained")
		app._home()
	controller.free()
	await app._drain_audio()
	print("TERMINAL_CHECKPOINT recovered=",passed," blocked=",blocked," rays=",rays," checks=",checks," errors=",errors)
	quit(0 if passed==5 and blocked==0 and rays==5 and errors==0 else 1)

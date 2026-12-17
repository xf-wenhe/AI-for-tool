extends "res://tests/case_archive_test.gd"
## A valid checksum does not mean an archive can produce playable bookmarks.
## Create every malformed envelope in a fresh, isolated test profile.
const INVALID := ["chapter", "pose_type", "pose_size", "pose_bounds", "pose_below", "proof"]


func _initialize() -> void:
	regular = _journey(REGULAR)
	proof = _journey(COMPLETE)
	for kind in INVALID:
		_latest_invalid(kind)
	_missing_pose()
	_both_invalid()
	print("STILLWATER_ARCHIVE_BASIS cases=",INVALID.size()+2," checks=",checks," errors=",errors)
	quit(0 if errors == 0 else 1)


func _isolated(store: RefCounted) -> bool:
	var prefix := "user://qa/session_%d_" % OS.get_process_id()
	if store.last_error != OK or not store.directory.begins_with(prefix) or not DirAccess.get_files_at(store.directory).is_empty():
		_check(false,"refuse any nonfresh profile")
		return false
	return true


func _latest_invalid(kind: String) -> void:
	var s := Store.new(true)
	if not _isolated(s):
		return
	_check(s.save_checkpoint(regular.checkpoint) and s.save_preferences({"look":.75}),kind + ": primary sentinel")
	var main := _hashes(s,"checkpoint")
	var options := _hashes(s,"preferences")
	var a := Archive.new(s.directory)
	_check(a.finish(regular.checkpoint,regular.response,9.),kind + ": earlier genuine shelf")
	var original: Dictionary = a.chapter(5)
	var original_text: String = a.summary()
	var corrupted: Dictionary = a._read()
	# Isolate the field under test: the rest of the official snapshot is valid.
	match kind:
		"chapter": corrupted.basis.mission.chapter = 1
		"pose_type": corrupted.basis.pose[1] = {}
		"pose_size": corrupted.basis.pose.pop_back()
		"pose_bounds": corrupted.basis.pose[0] = 9e6
		"pose_below": corrupted.basis.pose[1] = -33.0
		"proof":
			corrupted.basis.mission.channel = "proof"
			corrupted.endings.proof = corrupted.endings.seal.duplicate(true)
	_check(a._slots._write("case_archive",corrupted),kind + ": insert checksummed inconsistent generation")
	var before := _hashes(s,"case_archive.v1")
	var b := Archive.new(s.directory)
	var available := 0
	for i in 6:
		if not b.chapter(i).is_empty():
			available += 1
	var restored: bool = b.unlocked() and b.chapter(5) == original and b.summary() == original_text
	print("ARCHIVE_BASIS ",kind," visible=",b.unlocked()," playable=",available," prior=",restored)
	_check(available == 6 and restored,kind + ": fresh menu must use older playable generation")
	_check(a.chapter(5) == original,kind + ": existing instance agrees")
	_check(_hashes(s,"case_archive.v1") == before,kind + ": reads must not mutate either generation")
	_check(b.finish(proof.checkpoint,proof.response,12.,true),kind + ": legitimate opt-in replay repairs only bad side")
	var after := _hashes(s,"case_archive.v1")
	_check(before[1] == after[1] and before[0] != after[0],kind + ": healthy generation retained")
	_check(a.chapter(5) == original and a.summary().contains("第七个名字"),kind + ": healed shelf merges findings, not replay pose")
	_check(main == _hashes(s,"checkpoint") and options == _hashes(s,"preferences"),kind + ": primary untouched")


func _missing_pose() -> void:
	# Legacy omission is supported; an explicit corrupt pose is not equivalent.
	var s := Store.new(true)
	if not _isolated(s):
		return
	var a := Archive.new(s.directory)
	var old: Dictionary = regular.checkpoint.duplicate(true)
	old.erase("pose")
	_check(a.finish(old,regular.response,8.),"legacy no-pose shelf")
	var bookmark: Dictionary = a.chapter(5)
	_check(not bookmark.is_empty() and not bookmark.has("pose"),"legacy starts from chapter entrance")


func _both_invalid() -> void:
	var s := Store.new(true)
	if not _isolated(s):
		return
	var a := Archive.new(s.directory)
	_check(a.finish(regular.checkpoint,regular.response,9.),"construct old basis")
	var bad: Dictionary = a._read()
	bad.basis.mission.chapter = 2
	_check(a._slots._write("case_archive",bad),"malformed newer slot")
	_damage(s,1)
	var before := _hashes(s,"case_archive.v1")
	_check(not a.unlocked() and a.chapter(0).is_empty(),"zero usable revisions must stay closed")
	_check(not a.finish(regular.checkpoint,regular.response,11.),"no silent reset")
	_check(before == _hashes(s,"case_archive.v1"),"preserve unusable pair")

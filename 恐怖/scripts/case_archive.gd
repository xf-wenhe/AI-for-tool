extends RefCounted
## Optional completed-case shelf. A replay NEVER persists its playable state.
## Only an explicit "收录本次结局" may merge discoveries from a replay.
## No caller receives a mutable reference to the baseline or a main save.

const Storage := preload("res://scripts/save_store.gd")
const Campaign := preload("res://scripts/missions.gd")
const Book := preload("res://scripts/mission_book.gd")
const Echoes := preload("res://scripts/mission_echoes.gd")
const KEY := "case_archive"
const CHOICE := 5
const CHANNELS := ["seal", "air", "proof"]
const REQUIRED := ["dock_exit", "clinic_exit", "archive_exit", "pump_exit",
	"tower_lens", "tower_relay", "tower_signal"]

# Inherit only the checksum, atomic replacement and alternating generations.
# The additional revision lives inside the checksummed body. No path generated
# by these slots can refer to checkpoint or preferences.
class Slots:
	extends "res://scripts/save_store.gd"

	var incompatible := false

	func _path(_key: String, slot: int) -> String:
		return directory + "case_archive.v1.%d.json" % slot

	func _record(key: String, slot: int) -> Dictionary:
		var item := super._record(key, slot)
		if item.is_empty():
			return {}
		var v: Dictionary = item.value
		var rev = v.get("revision")
		if not (rev is float or rev is int) or rev != 1:
			incompatible = true
			return {}
		if v.get("kind") != "stillwater.case" or not v.get("basis") is Dictionary:
			return {}
		if not v.get("records") is Array or not v.get("samples") is Array or not v.get("endings") is Dictionary:
			return {}
		if v.endings.is_empty() or v.endings.size() > 3 or v.records.size() > 128 or v.samples.size() > 8:
			return {}
		for code in v.endings:
			var result = v.endings[code]
			if code not in ["seal", "air", "proof"] or not result is Dictionary:
				return {}
			if not result.get("title") is String or not result.get("text") is String:
				return {}
			if not result.get("main") is bool or not result.get("replay") is bool or not result.get("mixed") is bool:
				return {}
			if not (result.main or result.replay) or result.title.length() > 32 or result.text.length() > 2048:
				return {}
		# Validate before serial comparison, not only after the newest
		# record is selected. A bad bookmark cannot mask the prior shelf.
		var seed := playable_basis(v.basis)
		if seed.is_empty() or seed.mission.channel not in v.endings:
			return {}
		return item


	static func playable_basis(checkpoint: Dictionary) -> Dictionary:
		var c = checkpoint.get("chapter")
		var m = checkpoint.get("mission")
		if not (c is int or c is float) or c != 4 or not m is Dictionary or not m.get("completed") is Array:
			return {}
		# Earliest partial checkpoints omitted the redundant chapter index.
		var local_chapter = m.get("chapter", c)
		if not (local_chapter is int or local_chapter is float) or local_chapter != c:
			return {}
		for id in REQUIRED:
			if id not in m.completed:
				return {}
		if "tower_exit" in m.completed or m.get("channel") not in CHANNELS:
			return {}
		var clean := Campaign.new()
		clean.begin(4, m)
		var state := clean.snapshot()
		clean.free()
		if state.channel != m.channel:
			return {}
		var result := {"chapter": 4, "mission": state, "seconds": 0.0, "lamp": true}
		if checkpoint.get("lamp") is bool:
			result.lamp = checkpoint.lamp
		var pose = checkpoint.get("pose")
		# An omitted pose starts at the chapter entrance. A supplied pose
		# must be one the controller can restore, not a silent fallback.
		if checkpoint.has("pose"):
			if not pose is Array or pose.size() != 5:
				return {}
			for n in pose:
				if not (n is float or n is int) or not is_finite(n) or absf(n) > 5000.:
					return {}
			if pose[1] < -32.:
				return {}
			result["pose"] = pose.duplicate()
		return result


var _slots := Slots.new()
var _enabled := false
var _blocked := false


func _init(profile_dir: String) -> void:
	_enabled = profile_dir == "user://" or (
		profile_dir.begins_with("user://qa/session_") and profile_dir.ends_with("/")
		and ".." not in profile_dir and "\\" not in profile_dir)
	if _enabled:
		_slots.directory = profile_dir


func _read() -> Dictionary:
	if not _enabled:
		return {}
	# Re-read on every operation. A second menu/session may have recorded
	# another ending since this object was constructed.
	_slots.incompatible = false
	var row: Dictionary = _slots._latest(KEY)
	_blocked = _slots.incompatible or (row.is_empty() and (
		FileAccess.file_exists(_slots._path(KEY, 0)) or FileAccess.file_exists(_slots._path(KEY, 1))))
	return row.get("value", {}).duplicate(true)


func _write(next: Dictionary) -> bool:
	if not _enabled or _blocked:
		return false
	return _slots._write(KEY, next)


func unlocked() -> bool:
	return not _read().is_empty()


func _learn(v: Dictionary, mission: Dictionary) -> bool:
	var changed := false
	var completed = mission.get("completed", [])
	if completed is Array:
		for id in Book.RECORDS:
			if id in completed and id not in v.records:
				v.records.append(id)
				changed = true
	var echoes = mission.get("echoes")
	if echoes is Dictionary and echoes.get("samples") is Array:
		for item in Echoes.CARDS:
			if item.source in echoes.samples and item.source not in v.samples:
				v.samples.append(item.source)
				changed = true
	return changed


func remember(checkpoint: Dictionary) -> bool:
	# For normal saves only. Before the first ending the main checkpoint already
	# contains this information; do not even create a shelf until it is earned.
	var v := _read()
	if v.is_empty():
		return not _blocked and _enabled
	if not checkpoint.get("mission") is Dictionary:
		return false
	return _write(v) if _learn(v, checkpoint.mission) else true


func finish(checkpoint: Dictionary, response: Dictionary, seconds: float, replay := false) -> bool:
	# Verify the real pre-confirmation choice against the same mission logic.
	# A tutorial, truncated run or replay cannot bootstrap the archive.
	if not response.get("advance") is bool or not response.advance or response.get("event") != "ending":
		return false
	var seed := Slots.playable_basis(checkpoint)
	if seed.is_empty():
		return false
	var check := Campaign.new()
	check.begin(4, seed.mission)
	var result := check.interact("tower_exit")
	check.free()
	if not result.advance or response.get("ending") != result.ending or response.get("ending_text") != result.ending_text:
		return false
	var v := _read()
	if _blocked or (replay and v.is_empty()):
		return false
	if v.is_empty():
		v = {"revision": 1, "kind": "stillwater.case", "basis": {}, "records": [], "samples": [], "endings": {}}
	if not replay:
		v.basis = seed
	_learn(v, seed.mission)
	var key: String = seed.mission.channel
	var prior: Dictionary = v.endings.get(key, {})
	var has_bonus: bool = seed.mission.echoes.mixed
	var preserve := bool(prior.get("mixed", false)) and not has_bonus
	var duration := int(clampf(seconds, 0., 31536000.)) if is_finite(seconds) else 0
	v.endings[key] = {
		"title": result.ending, "text": prior.text if preserve else result.ending_text,
		"mixed": has_bonus or preserve, "seconds": duration, "main": not replay or prior.get("main", false),
		"replay": replay or prior.get("replay", false)
	}
	return _write(v)


func chapter(index: int) -> Dictionary:
	if index < 0 or index > CHOICE:
		return {}
	var v := _read()
	if v.is_empty():
		return {}
	var seed := Slots.playable_basis(v.basis)
	if seed.is_empty():
		return {}
	if index == CHOICE:
		return seed
	# The end-of-run snapshot preserves all earlier facts in encounter order.
	# Re-enter through the real cross-chapter handoff: filter the previous
	# chapter's legal IDs, switches and samples, never union the shelf's finds.
	var saved: Dictionary = seed.mission
	if index == 0:
		saved = {}
	else:
		saved.chapter = index - 1
	var clean := Campaign.new()
	clean.begin(index, saved)
	var state := clean.snapshot()
	clean.free()
	return {"chapter": index, "mission": state, "seconds": 0., "lamp": true}


func title(index: int) -> String:
	if index < 0 or index > CHOICE or not unlocked():
		return ""
	if index == CHOICE:
		return "最后的广播选择"
	return "%02d　%s" % [index + 1, Book.CHAPTERS[index].title]


func summary() -> String:
	var v := _read()
	if v.is_empty():
		return "完成一次值班后，才可查阅潮汐档案。"
	var view := preload("res://scripts/field_index.gd").compose(v, Slots.playable_basis(v.basis))
	var text: Array = [
		"结局 %d/3　　现场记录 %d/%d　　回声采样 %d/4" % [v.endings.size(), view.records.size(), Book.RECORDS.size(), view.samples.size()],
		"章节书签保留最近一次主线结局前的决定。重访不覆盖主线；只有主动收录重访结局，才会带回新记录。"
	]
	if not view.leaf.is_empty():
		text[1] += "卷尾有证物索引。"
	for code in CHANNELS:
		if code not in v.endings:
			continue
		var entry: Dictionary = v.endings[code]
		var source := "主线及重访" if entry.main and entry.replay else ("主线" if entry.main else "重访")
		text.append("「%s」　/　%s\n%s" % [entry.title, source, entry.text])
	for item in Echoes.CARDS:
		if item.source in view.samples:
			text.append("回声　/　" + item.place + "\n" + item.memory)
	for level in Book.CHAPTERS:
		for id in level.ids:
			if id in view.records and id in Book.RECORDS:
				var card: Array = Book.RECORDS[id]
				text.append("%s　/　%s\n%s\n%s" % [level.title, card[0], card[1], card[2]])
	if not view.leaf.is_empty():
		text.append(view.leaf)
	return "\n\n".join(text)

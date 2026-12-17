extends RefCounted

# Two alternating generations. Never discard the previous good save just to begin writing.
const SCHEMA := 1
const Keys := preload("res://scripts/input_bindings.gd")
const Book := preload("res://scripts/mission_book.gd")
const Campaign := preload("res://scripts/missions.gd")
const MAX_BYTES := 4 * 1024 * 1024
const DEFAULTS := {
	"volume": 0.76, "look": 1.0, "fov": 76.0, "brightness": 1.0,
	"invert": false, "reduced_motion": false, "subtitles": true,
	"high_contrast": false, "fullscreen": false, "wayfinder": true, "story_mode": false, "performance": false,
	"night_mode": false, "imitations": true, "deep_watch": false, "toggle_crouch": false
}

var directory := "user://"
var last_error: Error = OK
var protected_keys := {}
var damaged_checkpoint := false


func _init(isolated := false) -> void:
	if isolated:
		directory = "user://qa/session_%s_%s/" % [OS.get_process_id(), Time.get_ticks_usec()]
		last_error = DirAccess.make_dir_recursive_absolute(directory)


func _path(key: String, slot: int) -> String:
	assert(key in ["checkpoint", "preferences"])
	return directory + key + ".%s.json" % slot


func _decoded(text: String) -> Variant:
	# A truncated newest generation is recoverable, not a script error.
	var reader := JSON.new()
	if reader.parse(text) != OK:
		return null
	return reader.data


func _valid_checkpoint(value: Dictionary, chapter_count: int) -> bool:
	var index = value.get("chapter")
	if not (index is float or index is int) or not is_finite(index):
		return false
	if index < 0 or index >= chapter_count or index != int(index):
		return false
	var progress = value.get("mission")
	if not progress is Dictionary:
		return false
	# The first version wrote partial progress maps. Only validate fields that
	# exist; never require later optional discoveries in an older checkpoint.
	var own = progress.get("chapter", index)
	if not (own is float or own is int) or own != index:
		return false
	var completed = progress.get("completed", [])
	if not completed is Array or not progress.get("active", []) is Array:
		return false
	# Crossing a chapter exit locks its interactions. That handoff belongs to
	# the following chapter, never to a resumed copy of the completed map.
	return index >= Campaign.EXITS.size() or Campaign.EXITS[int(index)] not in completed


func _record(key: String, slot: int) -> Dictionary:
	var path := _path(key, slot)
	if not FileAccess.file_exists(path):
		return {}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null or file.get_length() > MAX_BYTES:
		protected_keys[key] = true
		return {}
	var wrapped = _decoded(file.get_as_text())
	file.close()
	if not wrapped is Dictionary:
		return {}
	var version = wrapped.get("schema")
	if not (version is float or version is int):
		return {}
	if version > SCHEMA:
		protected_keys[key] = true
		return {}
	if version != SCHEMA:
		return {}
	var body = wrapped.get("data")
	if not body is String or body.sha256_text() != wrapped.get("checksum"):
		return {}
	var data = _decoded(body)
	if not data is Dictionary or not data.get("value") is Dictionary:
		return {}
	if not (data.get("serial") is float or data.get("serial") is int):
		return {}
	if not is_finite(data.serial) or data.serial < 1 or data.serial >= 9007199254740991.:
		return {}
	if data.serial != int(data.serial):
		return {}
	# The current file's position, not a possibly stale serial parity, decides
	# which generation must survive the next write.
	return {"value":data.value, "serial":int(data.serial), "slot":slot}


func _latest(key: String, chapter_count := -1) -> Dictionary:
	var count := Book.CHAPTERS.size() if chapter_count < 0 else chapter_count
	protected_keys.erase(key)
	var a := _record(key, 0)
	var b := _record(key, 1)
	if key == "checkpoint":
		if not a.is_empty() and not _valid_checkpoint(a.value, count):
			a = {}
		if not b.is_empty() and not _valid_checkpoint(b.value, count):
			b = {}
		# Do not present a damaged profile as the first launch of a new game.
		damaged_checkpoint = (a.is_empty() and FileAccess.file_exists(_path(key, 0))) or (b.is_empty() and FileAccess.file_exists(_path(key, 1)))
	if not a.has("serial") and not b.has("serial"):
		return {}
	return a if a.get("serial", 0) > b.get("serial", 0) else b


func _write(key: String, value: Dictionary) -> bool:
	var previous := _latest(key)
	if protected_keys.has(key):
		last_error = ERR_UNAVAILABLE
		return false
	if key == "checkpoint" and not _valid_checkpoint(value, Book.CHAPTERS.size()):
		last_error = ERR_INVALID_DATA
		return false
	var next_slot := 1 - int(previous.get("slot",0))
	if previous.is_empty() and FileAccess.file_exists(_path(key, 1)) and not FileAccess.file_exists(_path(key, 0)):
		next_slot = 0
	var serial := int(previous.get("serial",0)) + 1
	if serial % 2 != next_slot:
		serial += 1
	if serial >= 9007199254740991:
		last_error = ERR_OUT_OF_MEMORY
		return false
	var path := _path(key, next_slot)
	var pending := path + ".writing"
	var payload := JSON.stringify({"serial": serial, "value": value})
	var text := JSON.stringify({"schema": SCHEMA, "checksum": payload.sha256_text(), "data": payload})
	if text.to_utf8_buffer().size() > MAX_BYTES:
		last_error = ERR_OUT_OF_MEMORY
		return false
	var file := FileAccess.open(pending, FileAccess.WRITE)
	if file == null:
		last_error = FileAccess.get_open_error()
		return false
	file.store_string(text)
	file.flush()
	last_error = file.get_error()
	file.close()
	if last_error != OK:
		return false
	last_error = DirAccess.rename_absolute(pending, path)
	if last_error == OK and key == "checkpoint":
		damaged_checkpoint = false
	return last_error == OK


func _normalize_options(raw: Dictionary) -> Dictionary:
	var options := DEFAULTS.duplicate()
	for key in DEFAULTS:
		var value = raw.get(key)
		if DEFAULTS[key] is bool:
			if value is bool:
				options[key] = value
		elif value is float or value is int:
			if is_finite(value):
				options[key] = float(value)
	var profile := Keys.compact(raw.get("bindings"))
	if not profile.is_empty():
		options["bindings"] = profile
	options.volume = clampf(options.volume, 0.0, 1.0)
	options.look = clampf(options.look, 0.15, 3.0)
	options.fov = clampf(options.fov, 62.0, 100.0)
	options.brightness = clampf(options.brightness, 0.7, 1.6)
	return options


func preferences() -> Dictionary:
	return _normalize_options(_latest("preferences").get("value", {}))


func save_preferences(options: Dictionary) -> bool:
	return _write("preferences", _normalize_options(options))


func checkpoint(chapter_count: int) -> Dictionary:
	if chapter_count < 1:
		return {}
	var value: Dictionary = _latest("checkpoint", chapter_count).get("value", {})
	if value.is_empty():
		return {}
	value.chapter = int(value.chapter)
	# Salvage optional metadata separately from the actual mission.
	var seconds = value.get("seconds",0.)
	if not (seconds is float or seconds is int) or not is_finite(seconds) or seconds < 0:
		value.seconds = 0.
	if not value.get("lamp",true) is bool:
		value.lamp = true
	return value


func save_checkpoint(value: Dictionary) -> bool:
	return _write("checkpoint", value)

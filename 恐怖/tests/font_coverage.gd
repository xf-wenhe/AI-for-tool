extends SceneTree

const BUNDLED := preload("res://assets/core/NotoSansCJKsc-Regular.otf")
const CONTENT := ["res://scripts", "res://assets/world"]
const SHAPING := "潮闸码头，深井门诊。沉档库·低水动力厅：「第七回铃井」"

func _init() -> void:
	call_deferred("_check")

func _wide(code: int) -> bool:
	return (code >= 0x2e80 and code <= 0x9fff) or (code >= 0xff00 and code <= 0xffef)

func _read_scripts(dir_name: String, required: Dictionary) -> void:
	for entry in DirAccess.get_files_at(dir_name):
		if entry.get_extension() != "gd":
			continue
		var script := FileAccess.get_file_as_string(dir_name + "/" + entry)
		for i in script.length():
			var code := script.unicode_at(i)
			if _wide(code):
				required[code] = true

func _check() -> void:
	var required := {}
	for path in CONTENT:
		_read_scripts(path, required)
	var misses: Array[String] = []
	for code in required:
		if not BUNDLED.has_char(code):
			misses.append("%s U+%04X" % [String.chr(code), code])
	var available := BUNDLED.get_rids()
	var fake := SystemFont.new()
	fake.font_names = PackedStringArray(["Stillwater QA nonexistent system font"])
	fake.allow_system_fallback = false
	fake.fallbacks = [BUNDLED]
	var line := TextLine.new()
	line.add_string(SHAPING, fake, 24)
	var glyphs := TextServerManager.get_primary_interface().shaped_text_get_glyphs(line.get_rid())
	var from_bundle := 0
	for glyph in glyphs:
		var start: int = glyph.get("start", -1)
		if start >= 0 and start < SHAPING.length() and _wide(SHAPING.unicode_at(start)):
			if glyph.get("font_rid") in available and int(glyph.get("index", 0)) > 0:
				from_bundle += 1
	var expected := 0
	for i in SHAPING.length():
		if _wide(SHAPING.unicode_at(i)):
			expected += 1
	print("STILLWATER_FONT coverage=", required.size(), " missing=", misses,
		" bundled_shape=", from_bundle, "/", expected)
	quit(0 if misses.is_empty() and required.size() > 300 and from_bundle == expected else 1)

extends RefCounted

## Physical key positions, not localized text. Keep keyboard aliases and every
## non-keyboard binding intact; only these nine primary events may be replaced.
const DEFAULTS := {
	"forward": KEY_W, "back": KEY_S, "left": KEY_A, "right": KEY_D,
	"sprint": KEY_SHIFT, "crouch": KEY_C, "light": KEY_F, "use": KEY_E, "log": KEY_J
}
const LABELS := {
	"forward":"前进", "back":"后退", "left":"向左", "right":"向右",
	"sprint":"奔跑", "crouch":"蹲行", "light":"手电", "use":"调查", "log":"值班日志"
}
# These are aliases, NOT alternatives for conflict swapping.
const FIXED := {"crouch":KEY_CTRL, "use":KEY_SPACE, "log":KEY_TAB}
const HINT_PHRASES := [
	["WASD 移动，鼠标转向","{move}"], ["W A S D","{walk}"],
	["按住 Shift","按住 {sprint}"], ["Ctrl / C","Ctrl / {crouch}"],
	["按住 C 或 Ctrl","按住 {low}"], ["按 E","按 {use}"], ["再按一次 E","再按一次 {use}"],
	["按 F","按 {light}"], ["E / 空格","{use} / 空格"], ["F   开关手电","{light}   开关手电"],
	["J / Tab","{log} / Tab"], ["J 或手柄 View","{log} 或手柄 View"]
]

var _initial := {}
var _draft := {}
var _first := ""
var _second := ""


static func supported(value: Variant) -> bool:
	if not (value is float or value is int) or not is_finite(value):
		return false
	return ((value >= KEY_A and value <= KEY_Z) or (value >= KEY_0 and value <= KEY_9)
		or value == KEY_SHIFT) and value == int(value)


static func from_event(event: InputEventKey) -> int:
	if not event.pressed or event.echo or event.alt_pressed or event.meta_pressed or event.ctrl_pressed:
		return KEY_NONE
	var code := event.physical_keycode
	if event.shift_pressed and code != KEY_SHIFT:
		return KEY_NONE
	return code if supported(code) else KEY_NONE


static func label(code: int) -> String:
	if code == KEY_SHIFT:
		return "Shift"
	return String.chr(code) if supported(code) else "?"


static func normalize(raw: Variant) -> Dictionary:
	# A version-1 preferences file can omit bindings. Reject malformed or
	# colliding maps as one unit, not as partial conflicting substitutions.
	if not raw is Dictionary or raw.size() > DEFAULTS.size():
		return DEFAULTS.duplicate()
	var result := DEFAULTS.duplicate()
	for action in raw:
		if not action is String or not DEFAULTS.has(action) or not supported(raw[action]):
			return DEFAULTS.duplicate()
		result[action] = int(raw[action])
	var used := {}
	for code in result.values():
		if used.has(code):
			return DEFAULTS.duplicate()
		used[code] = true
	return result


static func compact(raw: Variant) -> Dictionary:
	var valid := normalize(raw)
	return {} if valid == DEFAULTS else valid


# Only key names use ASCII word boundaries: Chinese text can directly
# follow a key, but "按 E" must never partially consume "按 Esc" or "按 Enter".
static func _word_char(text: String, offset: int) -> bool:
	if offset < 0 or offset >= text.length():
		return false
	var ch := text.unicode_at(offset)
	return ch == 95 or (ch >= 48 and ch <= 57) or (ch >= 65 and ch <= 90) or (ch >= 97 and ch <= 122)


static func _phrase(text: String, cue: String, replacement: String) -> String:
	var pos := text.find(cue)
	if pos < 0:
		return text
	var check_left := _word_char(cue,0)
	var check_right := _word_char(cue,cue.length()-1)
	var start := 0
	var result := ""
	while pos >= 0:
		var after := pos + cue.length()
		if not ((check_left and _word_char(text,pos-1)) or (check_right and _word_char(text,after))):
			result += text.substr(start,pos-start) + replacement
			start = after
		pos = text.find(cue,after)
	return result + text.substr(start)


# Replace only instructional phrases in authored content. Intermediate tokens
# avoid applying a swap twice when one new binding is another action's old key.
static func hints(words: String, keys: Dictionary, pad: bool) -> String:
	var line := words
	for phrase in HINT_PHRASES:
		line = _phrase(line,phrase[0],phrase[1])
	if pad:
		line = line.replace("[ Esc ]","[ B ]")
	var names := {}
	for action in DEFAULTS:
		names[action] = label(keys.get(action,DEFAULTS[action]))
	names.walk = "%s %s %s %s" % [names.forward,names.left,names.back,names.right]
	var movement: String = "WASD" if names.walk == "W A S D" else names.walk
	names.move = "左摇杆移动，右摇杆转向" if pad else movement + " 移动，鼠标转向"
	names.low = "B" if pad else names.crouch + " 或 Ctrl"
	if pad and "手柄   /   " not in words and "手柄 View" not in words:
		names.sprint = "LB"
		names.use = "A"
		names.light = "Y"
	return line.format(names)


static func _primary(action: String) -> InputEventKey:
	var key := StringName("sw_" + action)
	if not InputMap.has_action(key):
		return null
	var prior: InputEventKey
	for event in InputMap.action_get_events(key):
		if not event is InputEventKey:
			continue
		if FIXED.get(action) == event.physical_keycode:
			continue
		if prior or not supported(event.physical_keycode) or event.ctrl_pressed or event.meta_pressed or event.alt_pressed or event.shift_pressed:
			return null
		prior = event
	return prior


static func apply(raw: Variant) -> bool:
	var keys := normalize(raw)
	var edits := {}
	for action in DEFAULTS:
		var prior := _primary(action)
		if not prior:
			return false
		if prior.physical_keycode != keys[action]:
			edits[action] = prior
	# No changes before the entire InputMap is verified. Never rebuild an
	# action: that would erase mouse, controller events or analog deadzones.
	for action in edits:
		var key := StringName("sw_" + action)
		var replacement := InputEventKey.new()
		replacement.physical_keycode = keys[action]
		Input.action_release(key)
		InputMap.action_erase_event(key,edits[action])
		InputMap.action_add_event(key,replacement)
	return true


func _init(profile: Variant = null) -> void:
	_initial = normalize(profile)
	_draft = _initial.duplicate()


func snapshot() -> Dictionary:
	return _draft.duplicate()


func changed() -> bool:
	return _draft != _initial


func reset() -> void:
	resolve(false)
	_draft = DEFAULTS.duplicate()


func request(action: String, code: int) -> String:
	if not _first.is_empty():
		return "pending"
	if not DEFAULTS.has(action) or not supported(code):
		return "reserved"
	if _draft[action] == code:
		return "same"
	for name in _draft:
		if _draft[name] == code:
			_first = action
			_second = name
			return "conflict"
	_draft[action] = code
	return "changed"


func conflict() -> String:
	return _second


func resolve(accept: bool) -> void:
	if accept and not _first.is_empty():
		var previous: int = _draft[_first]
		_draft[_first] = _draft[_second]
		_draft[_second] = previous
	_first = ""
	_second = ""


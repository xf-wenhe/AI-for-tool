extends CanvasLayer

signal decision(action: String)
signal option_changed(key: String, value: Variant)

const Navigation := preload("res://scripts/menu_input.gd")
const Gauge := preload("res://scripts/instrument.gd")
const Keys := preload("res://scripts/input_bindings.gd")
const Tide := preload("res://assets/core/tide.gdshader")
const Visor := preload("res://assets/core/visor.gdshader")
const WHITE := Color("#f2efdf")
const ACCENT := Color("#ffb875")
const COOL := Color("#9bd3cf")
const DARK := Color("#081921")
const DIM := Color("#9eb5b9")

var gauge
var _screen: Control
var _type: SystemFont
var _book: SystemFont
var _art: ColorRect
var _veil: ColorRect
var _mask: ColorRect
var _page: Control
var _game: Control
var _message: Label
var _caption: Label
var _stamp: Label
var _timer := 0.0
var _caption_timer := 0.0
var _stamp_timer := 0.0
var _subtitles := true
var _focus: Control
var _pad := false
var _keys := Keys.DEFAULTS.duplicate()
var _toggle_crouch := false
var _bindings_button: Button
var _instruction: Label
var _message_raw := ""
var _navigation := Navigation.new(self)
var _book_frame: Control
var _menu_heading: Label
var _nameplate: Label
var _intro: Label
var _stack: VBoxContainer
var _title_screen := false


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_type = SystemFont.new()
	_type.font_names = PackedStringArray(["Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI"])
	_type.fallbacks = [preload("res://assets/core/NotoSansCJKsc-Regular.otf")]
	_book = SystemFont.new()
	_book.font_names = PackedStringArray(["SimSun", "Noto Serif CJK SC", "Microsoft YaHei UI"])
	_book.font_weight = 700
	_book.fallbacks = [preload("res://assets/core/NotoSansCJKsc-Regular.otf")]
	_screen = Control.new()
	_screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_screen)
	var theme := Theme.new()
	theme.default_font = _type
	theme.default_font_size = 20
	_screen.theme = theme
	_screen.resized.connect(_adapt)
	_art = _color(_screen, Color.WHITE)
	_art.material = ShaderMaterial.new()
	_art.material.shader = Tide
	_game = _blank(_screen)
	_mask = _color(_game, Color.WHITE)
	_mask.material = ShaderMaterial.new()
	_mask.material.shader = Visor
	gauge = Gauge.new()
	gauge.typeface = _type
	_game.add_child(gauge)
	gauge.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_message = _text(_game, "", 22, WHITE)
	_message.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_message.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_locate(_message, .5, 1., -425, -241, 850, 102)
	_caption = _text(_game, "", 18, COOL)
	_caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_locate(_caption, .5, 1., -400, -116, 800, 44)
	_stamp = _text(_game, "", 17, ACCENT)
	_stamp.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_locate(_stamp, 1., .0, -464, 77, 417, 36)
	_game.visible = false
	_veil = _color(_screen, Color(.008, .03, .045, .82))


func _blank(parent: Node) -> Control:
	var node := Control.new()
	parent.add_child(node)
	node.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return node


func _color(parent: Node, color: Color) -> ColorRect:
	var node := ColorRect.new()
	node.color = color
	parent.add_child(node)
	node.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return node


func _text(parent: Node, value: String, points: int, color: Color) -> Label:
	var label := Label.new()
	label.text = value
	label.add_theme_font_size_override("font_size", points)
	label.add_theme_color_override("font_color", color)
	label.add_theme_color_override("font_shadow_color", Color(.0, .025, .038, .9))
	label.add_theme_constant_override("shadow_offset_y", 2)
	label.add_theme_constant_override("shadow_outline_size", 3)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(label)
	return label


func _locate(node: Control, x: float, y: float, dx: float, dy: float, w: float, h: float) -> void:
	node.anchor_left = x
	node.anchor_right = x
	node.anchor_top = y
	node.anchor_bottom = y
	node.offset_left = dx
	node.offset_right = dx + w
	node.offset_top = dy
	node.offset_bottom = dy + h


func _surface(base: Color, edge: Color) -> StyleBoxFlat:
	var panel := StyleBoxFlat.new()
	panel.bg_color = base
	panel.border_color = edge
	panel.border_width_left = 3
	panel.content_margin_left = 21
	panel.content_margin_right = 20
	return panel


func _button(parent: Node, title: String, key: String, main: bool) -> Button:
	var b := Button.new()
	b.set_meta("binding_label", title)
	b.text = _binding_text(title)
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.custom_minimum_size = Vector2(385, 52)
	b.add_theme_font_size_override("font_size", 21)
	b.add_theme_stylebox_override("normal", _surface(Color(.02, .083, .104, .79), Color("#427275")))
	b.add_theme_stylebox_override("hover", _surface(Color("#214249"), COOL))
	b.add_theme_stylebox_override("pressed", _surface(COOL, WHITE))
	b.add_theme_stylebox_override("focus", _surface(ACCENT, WHITE))
	b.add_theme_color_override("font_color", WHITE)
	b.add_theme_color_override("font_hover_color", WHITE)
	b.add_theme_color_override("font_focus_color", DARK)
	b.add_theme_color_override("font_hover_pressed_color", DARK)
	b.add_theme_color_override("font_pressed_color", DARK)
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.pressed.connect(func(): decision.emit(key))
	b.mouse_entered.connect(func():
		if not _pad:
			b.grab_focus())
	parent.add_child(b)
	if main:
		_focus = b
		b.grab_focus()
	return b


func _binding_text(words: String) -> String:
	if _toggle_crouch:
		# Rewrite authored instructions before resolving the actual device/keys.
		words = words.replace("按住 Ctrl / C   蹲行","按 Ctrl / C   切换蹲行").replace("B 蹲行","B 切换蹲行")
		words = words.replace("按住 C 或 Ctrl 蹲下","按 {low} 切换蹲行，").replace("按住 C 或 Ctrl 穿过","按 {low} 切换蹲行，穿过")
	return Keys.hints(words,_keys,_pad)


func set_device(controller: bool) -> void:
	if _pad == controller:
		return
	_pad = controller
	if not controller:
		_navigation.stop_motion()
	gauge.pad = controller
	_message.text = _binding_text(_message_raw)
	if not is_instance_valid(_page):
		return
	if is_instance_valid(_instruction):
		_instruction.visible = controller
	for label in _page.find_children("*","Label",true,false):
		if label.has_meta("help_text"):
			label.text = _binding_text(label.get_meta("help_text"))
	for item in _page.find_children("*", "Button", true, false):
		if item.has_meta("binding_label"):
			item.text = _binding_text(item.get_meta("binding_label"))


func menu_input(event: InputEvent) -> bool:
	return is_instance_valid(_page) and _navigation.handle(event)


func _clear() -> void:
	_navigation.reset()
	if is_instance_valid(_page):
		_page.hide()
		_page.queue_free()
	_page = null
	_focus = null
	_book_frame = null
	_menu_heading = null
	_nameplate = null
	_intro = null
	_stack = null


func _panel(home: bool, shade: bool) -> void:
	_clear()
	_game.hide()
	_art.visible = home
	_veil.visible = shade
	_page = _blank(_screen)
	_page.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_adapt()
	_instruction = _text(_page, "方向键 / 左摇杆  选择       A  确认       B  返回", 17, COOL)
	_instruction.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_locate(_instruction, 1., .0, -590, 21, 541, 32)
	_instruction.visible = _pad


func _adapt() -> void:
	if not is_instance_valid(_page) or _screen.size.x < 1. or _screen.size.y < 1.:
		return
	# Preserve button and body font sizes where possible. Only extreme logical
	# windows need a uniform fallback after the compact arrangement is exhausted.
	var fit := minf(1., minf(_screen.size.x / 1090., _screen.size.y / 636.))
	_page.scale = Vector2.ONE * fit
	_page.size = _screen.size / fit
	if is_instance_valid(_book_frame):
		_book_frame.pivot_offset = Vector2(504., 341.)
		var book_scale := minf(1., (_page.size.y - 65.) / 682.)
		_book_frame.scale = Vector2.ONE * book_scale
	if not is_instance_valid(_stack):
		return
	var compact := _page.size.y < 772.
	var x := .086
	var title_size := 66 if compact else 86
	_nameplate.add_theme_font_size_override("font_size", title_size if _title_screen else 54)
	_locate(_menu_heading, x, .5, 2, -301 if compact else -309, 810, 29)
	_locate(_nameplate, x, .5, -3, -273, minf(1200, _page.size.x * .9), 79 if compact else 110)
	_locate(_intro, x, .5, 2, -187 if compact else -144, 702 if _title_screen else 936, 66 if compact else 76)
	_locate(_stack, x, .5, 0, -110 if compact else -45, 385, 44)


func menu(heading: String, title: String, description: String, entries: Array, home := false, footer := "") -> void:
	_panel(home, not home)
	var x := .086
	_title_screen = home
	_menu_heading = _text(_page, heading, 18, ACCENT)
	_nameplate = _text(_page, title, 86 if home else 58, WHITE)
	_nameplate.add_theme_font_override("font", _book)
	_intro = _text(_page, description, 20, COOL)
	_intro.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_intro.add_theme_constant_override("line_spacing", 6)
	_stack = VBoxContainer.new()
	var dense := entries.size() > 6
	_stack.add_theme_constant_override("separation", 7 if dense else 8)
	_page.add_child(_stack)
	for entry in entries:
		var button := _button(_stack, entry[1], entry[0], _focus == null)
		if dense:
			button.custom_minimum_size.y = 44
	_adapt()
	if home:
		var radio := _text(_page, "●    87.4   MHz      /      CH  07", 17, ACCENT)
		radio.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		_locate(radio, 1., 1., -511, -69, 440, 30)
	_locate(_text(_page, footer, 16, DIM), x, 1., 0, -70, 954, 36)


func _book_page(heading: String, title: String, home: bool) -> Control:
	_panel(home, true)
	var frame := Control.new()
	_page.add_child(frame)
	_locate(frame, .5, .5, -504, -341, 1008, 682)
	_locate(_text(frame, heading, 17, ACCENT), .0, .0, 0, 0, 880, 30)
	_locate(_text(frame, title, 43, WHITE), .0, .0, 0, 30, 950, 68)
	var line := _color(frame, Color(.47, .77, .75, .44))
	_locate(line, .0, .0, 0, 104, 1008, 1)
	_book_frame = frame
	_adapt()
	return frame


func details(heading: String, title: String, body: String, home := false, entries: Array = []) -> void:
	var frame := _book_page(heading, title, home)
	var scroll := ScrollContainer.new()
	_navigation.reset(scroll)
	_instruction.text = "右摇杆  滚动       A  确认       B  返回"
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	frame.add_child(scroll)
	_locate(scroll, .0, .0, 0, 128, 1008, 438)
	var content := _text(scroll, _binding_text(body), 22, WHITE)
	content.set_meta("help_text",body)
	content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	content.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content.add_theme_constant_override("line_spacing", 9)
	var buttons := HBoxContainer.new()
	frame.add_child(buttons)
	_locate(buttons, .0, .0, 0, 613, 994, 55)
	buttons.add_theme_constant_override("separation", 18)
	if entries.is_empty():
		_button(buttons, "返回      [ Esc ]", "back", true)
	else:
		for item in entries:
			var b := _button(buttons, item[1], item[0], _focus == null)
			b.custom_minimum_size.x = minf(385., floorf((994. - 18. * (entries.size() - 1)) / entries.size()))


func settings(values: Dictionary, home: bool, transient := false, print_room := false, temporary_title := "") -> void:
	var heading := "设置与辅助功能  /  仅本次登船" if transient else "设置与辅助功能"
	if print_room:
		heading = "设置与辅助功能  /  " + (temporary_title if not temporary_title.is_empty() else "仅本次退影")
	var frame := _book_page("SYSTEM   /   02", heading, home)
	var first: HSlider
	var last: HSlider
	var knobs := [
		["volume", "主音量", 0., 1., .01], ["look", "转向灵敏度", .15, 3., .05],
		["fov", "视野角度", 62., 100., 1.], ["brightness", "画面曝光", .7, 1.6, .05]
	]
	var i := 0
	for item in knobs:
		var option: String = item[0]
		var y := 136 + 58 * i
		_locate(_text(frame, item[1], 20, WHITE), .0, .0, 0, y, 215, 40)
		var slide := HSlider.new()
		if not first:
			first = slide
		last = slide
		slide.min_value = item[2]
		slide.max_value = item[3]
		slide.step = item[4]
		slide.value = values[option]
		frame.add_child(slide)
		_locate(slide, .0, .0, 246, y, 587, 32)
		var current := _text(frame, _amount(option, slide.value), 20, COOL)
		_locate(current, .0, .0, 896, y, 112, 36)
		slide.value_changed.connect(func(value):
			current.text = _amount(option, value)
			option_changed.emit(option, value))
		i += 1
	i = 0
	for item in [["subtitles", "环境音字幕"], ["invert", "反转视角纵轴"], ["reduced_motion", "减少镜头晃动"],
			["wayfinder", "目标方位指引"], ["high_contrast", "高对比仪表"], ["fullscreen", "全屏   [ F11 ]"], ["story_mode", "剧情模式（降低追逐压力）"], ["performance", "性能模式（降低阴影与分辨率）"],
			["night_mode", "夜间音效（减小音量落差）"], ["imitations", "抄声者复诵（模仿声响）"],
			["deep_watch", "深夜值守（下次载入，剧情优先）"],
			["toggle_crouch", "按一下切换蹲伏（%s / Ctrl / 手柄 B）" % Keys.label(_keys.crouch)]]:
		if (transient and item[0] == "deep_watch") or (print_room and item[0] in ["story_mode","imitations"]):
			continue
		var option: String = item[0]
		var tick := Button.new()
		var words: String = item[1]
		tick.toggle_mode = true
		tick.button_pressed = values.get(option,false)
		tick.text = ("[ 开 ]    " if tick.button_pressed else "[ 关 ]    ") + words
		tick.alignment = HORIZONTAL_ALIGNMENT_LEFT
		tick.add_theme_color_override("font_color", WHITE)
		tick.add_theme_color_override("font_pressed_color", COOL)
		tick.add_theme_color_override("font_hover_pressed_color", WHITE)
		tick.add_theme_stylebox_override("normal", _surface(Color("#10232d"), DIM))
		tick.add_theme_stylebox_override("pressed", _surface(Color("#183b40"), COOL))
		tick.add_theme_stylebox_override("hover", _surface(Color("#28414b"), ACCENT))
		tick.add_theme_stylebox_override("hover_pressed", _surface(Color("#28414b"), ACCENT))
		tick.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		frame.add_child(tick)
		if i == 0:
			# The wide exposure slider otherwise lands on the right column at
			# some scale factors. Always enter at the first reading-order item.
			last.focus_neighbor_bottom = last.get_path_to(tick)
		_locate(tick, .0, .0, 515 * (i % 2), 357 + 44 * (i / 2), 487, 39)
		tick.toggled.connect(func(value):
			tick.text = ("[ 开 ]    " if value else "[ 关 ]    ") + words
			option_changed.emit(option, value))
		i += 1
	var close := _button(frame, "返回      [ Esc ]" if transient else "保存并返回      [ Esc ]", "back", true)
	_locate(close, .0, .0, 0 if transient else 515, 361 + 44 * ceili(i / 2.), 487, 52)
	if not transient:
		_bindings_button = _button(frame,"键盘设置","keyboard",false)
		_bindings_button.custom_minimum_size = Vector2(216,49)
		_locate(_bindings_button,0.,0.,778,39,224,54)
		first.focus_neighbor_top = first.get_path_to(_bindings_button)
		_bindings_button.focus_neighbor_bottom = _bindings_button.get_path_to(first)
	_focus = first
	first.grab_focus()


func focus_bindings() -> void:
	if is_instance_valid(_bindings_button) and _bindings_button.is_visible_in_tree():
		_focus = _bindings_button
		_bindings_button.grab_focus()


func _amount(key: String, value: float) -> String:
	match key:
		"volume":
			return "%d%%" % roundi(value * 100)
		"fov":
			return "%d°" % value
		_:
			return "%.2f ×" % value


func configure(options: Dictionary) -> void:
	_keys = Keys.normalize(options.get("bindings"))
	_toggle_crouch = options.get("toggle_crouch",false)
	gauge.journal_key = Keys.label(_keys.log)
	_message.text = _binding_text(_message_raw)
	_subtitles = options.subtitles
	_art.material.set_shader_parameter("still_frame", options.reduced_motion)
	_mask.material.set_shader_parameter("still_frame", options.reduced_motion)
	gauge.contrast = options.high_contrast
	if not _subtitles:
		_caption.text = ""


func cover(panel: Control) -> void:
	_clear()
	_art.hide()
	_veil.hide()
	_game.hide()
	panel.font = _type
	_screen.add_child(panel)


func hud() -> void:
	_clear()
	_art.hide()
	_veil.hide()
	_game.show()


func notice(value: String, duration := 4.5) -> void:
	_message_raw = value
	_message.text = _binding_text(value)
	_timer = duration


func subtitle(value: String, duration := 2.4) -> void:
	if _subtitles:
		_caption.text = value
		_caption_timer = duration


func stamp(value: String, duration := 2.6) -> void:
	_stamp.text = value
	_stamp_timer = duration


func update_hud(player, tension: float, next_point: Variant) -> void:
	gauge.threat = tension
	gauge.noise = player.noise
	gauge.stamina = player.stamina
	gauge.exhausted = player.exhausted
	gauge.beam = player.light_on
	gauge.hiding = player.hidden_from_enemy
	gauge.crouching = player.crouched
	gauge.interact = not player.target_id.is_empty()
	var key := "[ A ]   " if _pad else "[ %s ]   " % Keys.label(_keys.use)
	gauge.prompt = key + "离开藏身处" if player.hidden_from_enemy else key + player.target_label if gauge.interact else ""
	gauge.bearing = -player.rotation.y
	if next_point is Vector3:
		var vector: Vector3 = next_point - player.global_position
		gauge.target_distance = vector.length()
		gauge.marker_height = vector.y
		gauge.marker = wrapf(atan2(vector.x, -vector.z) - gauge.bearing, -PI, PI)
	else:
		gauge.target_distance = -1.
	_mask.material.set_shader_parameter("threat", tension)
	_mask.material.set_shader_parameter("hidden", player.hidden_from_enemy)


func _process(delta: float) -> void:
	if not _game.visible:
		_navigation.process(delta)
		return
	_timer = maxf(0., _timer - delta)
	_message.modulate.a = clampf(_timer * 2.4, .0, 1.)
	_caption_timer = maxf(0., _caption_timer - delta)
	_caption.modulate.a = clampf(_caption_timer * 3.6, .0, 1.)
	_stamp_timer = maxf(0., _stamp_timer - delta)
	_stamp.modulate.a = clampf(_stamp_timer * 3., .0, 1.)

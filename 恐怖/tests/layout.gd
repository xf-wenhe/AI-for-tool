extends SceneTree
## Run headlessly. Vary the game's own window and Godot content scale only.
## This never changes the system DPI setting.
var app
var errors := 0
var checks := 0
var label := ""
var bounds: Rect2
var capture := false


func _initialize() -> void:
	call_deferred("_run")


func _wait(frames := 3) -> void:
	for _n in frames:
		await process_frame


func _check(ok: bool, note: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		printerr("LAYOUT_FAIL ", label, " ", note)


func _tap(code: Key) -> void:
	for down in [true, false]:
		var ev := InputEventKey.new()
		ev.physical_keycode = code
		ev.keycode = code
		ev.pressed = down
		Input.parse_input_event(ev)
		Input.flush_buffered_events()
		await process_frame


func _page(role: String) -> void:
	var page: Control = app.ui._page
	var focus := root.gui_get_focus_owner()
	_check(is_instance_valid(focus) and page.is_ancestor_of(focus), role + "/focus")
	var entries := page.find_children("*", "Button", true, false)
	for button in entries:
		if not button.is_visible_in_tree():
			continue
		var r: Rect2 = button.get_global_rect()
		_check(bounds.encloses(r), "%s/button %s %s" % [role, button.text, r])
		var font: Font = button.get_theme_font("font")
		var width := font.get_string_size(button.text, HORIZONTAL_ALIGNMENT_LEFT, -1, button.get_theme_font_size("font_size")).x
		_check(width + 37. <= button.size.x, "%s/fit %s" % [role, button.text])
	var records := page.find_children("*", "Label", true, false)
	for text in records:
		if not text.is_visible_in_tree() or text.text.is_empty() or text.get_parent() is ScrollContainer:
			continue
		var r: Rect2 = text.get_global_rect()
		_check(r.position.y >= -.5 and r.end.y < bounds.end.y + .5, "%s/text %s %s" % [role, text.text.left(9), r])
		if role in ["home", "pause"] and text.get_parent() == page and text.anchor_top == 1.:
			var last: Rect2 = entries[-1].get_global_rect()
			_check(last.end.y <= r.position.y - 5., "%s/footer overlap %.1f > %.1f" % [role, last.end.y, r.position.y])


func _shot(role: String) -> void:
	if not capture:
		return
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	_check(image != null and not image.is_empty(), role + "/pixels")
	if image:
		var path: String = app.storage.directory + role + ".png"
		_check(image.save_png(path) == OK, role + "/saved")


func _sample(pixels: Vector2i, factor: float) -> void:
	root.size = pixels
	root.content_scale_factor = factor
	await _wait(4)
	bounds = Rect2(Vector2.ZERO, app.ui._screen.size)
	label = "%s x%s" % [pixels, factor]
	print("LAYOUT ", label, " window=", root.size, " logical=", bounds.size)
	app.checkpoint = {"chapter": 4}
	app._home()
	await _wait()
	_page("home")
	await _shot("home")
	app._decide("options")
	await _wait()
	_page("options")
	await _shot("options")
	app._back()
	app._decide("help")
	await _wait()
	_page("help")
	app._home()
	app._decide("drill")
	for _i in 64:
		if app.mode != app.LOADING:
			break
		await process_frame
	_check(app.mode == app.PLAY, "practice presentation")
	await _wait()
	app._pause()
	await _wait()
	_page("pause")
	await _shot("pause")
	app._decide("journal")
	await _wait()
	_page("journal")
	await _shot("journal")
	app._home()
	app.chapter = 4
	app._advance({"ending": "所有船只请回答", "ending_text": "潮水没有替她回答。远处响起第七声铃。\n".repeat(52) + "最后一行。"})
	await _wait()
	_page("ending")
	await _shot("ending")
	var scroll: ScrollContainer = app.ui._navigation._scroll
	var body: Label = scroll.get_child(0)
	_check(body.text.contains("最后一行。") and body.get_line_count() >= 53, "journal content")
	await _tap(KEY_END)
	var bar := scroll.get_v_scroll_bar()
	_check(absf(scroll.scroll_vertical - (bar.max_value - bar.page)) < 2., "last journal line reachable")
	await _shot("last-line")
	var buttons: Array = app.ui._page.find_children("*", "Button", true, false)
	_check(root.gui_get_focus_owner() == buttons[0], "ending initial focus")
	await _tap(KEY_RIGHT)
	_check(root.gui_get_focus_owner() == buttons[1], "ending right focus")
	await _tap(KEY_LEFT)
	_check(root.gui_get_focus_owner() == buttons[0], "ending left focus")
	app._home()


func _run() -> void:
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await _wait()
	capture = DisplayServer.get_name() != "headless" and OS.get_cmdline_user_args().has("--capture-ui")
	if capture:
		print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(app.storage.directory))
		await _sample(root.size, 1.25)
	else:
		for size in [Vector2i(800, 450), Vector2i(1366, 768)]:
			for factor in [1.0, 1.25]:
				await _sample(size, factor)
	await app._drain_audio()
	print("STILLWATER_LAYOUT checks=", checks, " errors=", errors)
	quit(0 if errors == 0 else 1)

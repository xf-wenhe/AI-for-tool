extends "res://tests/layout.gd"


func _take(name: String) -> void:
	await _wait()
	_page(name)
	await _shot(name)


func _sample(pixels: Vector2i, factor: float) -> void:
	root.size = pixels
	root.content_scale_factor = factor
	await _wait(4)
	bounds = Rect2(Vector2.ZERO,app.ui._screen.size)
	label = "%s x%s" % [pixels,factor]
	print("LAYOUT ",label," window=",root.size," logical=",bounds.size)
	app._home()
	app._decide("options")
	await _wait()
	await _tap(KEY_UP)
	await _take("options")
	await _tap(KEY_ENTER)
	await _take("grid")
	await _tap(KEY_ENTER)
	await _take("capture")
	await _tap(KEY_F11)
	await _take("invalid")
	_check(not app.options.fullscreen,"F11 reserved")
	await _tap(KEY_S)
	await _take("confirm")
	_check(root.gui_get_focus_owner().text=="取消","explicit swap")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	await _take("discard")
	_check(root.gui_get_focus_owner().text=="继续编辑","confirm before discarding")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	_check(app.mode=="home" and not app.options.has("bindings"),"no stale mapping")

extends SceneTree
## --headless --audio-driver Dummy --fixed-fps 60 --script res://tests/toggle_crouch.gd
## Scoped only to a new isolated profile. Native Godot inputs, not an OS or hardware keyboard.
const MainStory := preload("res://scripts/missions.gd")
const Store := preload("res://scripts/save_store.gd")
var app
var checks := 0
var issues := 0


func _initialize() -> void:
	call_deferred("_run")


func _ok(pass_: bool,text: String) -> bool:
	checks+=1
	if not pass_:
		issues+=1
		printerr("CROUCH_FAIL ",text," mode=",app.mode," focus=",_focus())
	return pass_


func _focus() -> String:
	var node := root.gui_get_focus_owner()
	return node.text if node is Button else ""


func _ticks(n := 4) -> void:
	for i in n:
		await physics_frame


func _key(code: Key, down: bool, repeat := false) -> void:
	var e := InputEventKey.new()
	e.keycode = code
	e.physical_keycode = code
	e.pressed = down
	e.echo = repeat
	Input.parse_input_event(e)
	Input.flush_buffered_events()


func _pad(code: JoyButton, down: bool) -> void:
	var e := InputEventJoypadButton.new()
	e.device = 12
	e.button_index = code
	e.pressed = down
	Input.parse_input_event(e)
	Input.flush_buffered_events()


func _tap(code: Key) -> void:
	_key(code,true)
	await process_frame
	_key(code,false)
	await process_frame
	await _ticks(2)


func _press(code: JoyButton) -> void:
	_pad(code,true)
	await process_frame
	_pad(code,false)
	await process_frame
	await _ticks(2)


func _seal() -> Dictionary:
	var hashes := {}
	for file in DirAccess.get_files_at(app.storage.directory):
		hashes[file] = FileAccess.get_sha256(app.storage.directory+file)
	return hashes


func _bounds() -> void:
	var others := []
	var area := Rect2(Vector2.ZERO,app.ui._screen.size)
	for button in app.ui._page.find_children("*","Button",true,false):
		if not button.is_visible_in_tree():
			continue
		var rect: Rect2 = button.get_global_rect()
		_ok(area.encloses(rect),"edge "+button.text)
		var font: Font = button.get_theme_font("font")
		var width := font.get_string_size(button.text,HORIZONTAL_ALIGNMENT_LEFT,-1,button.get_theme_font_size("font_size")).x
		_ok(width+41<=button.size.x,"text width "+button.text)
		for other: Rect2 in others:
			_ok(not other.intersects(rect),"intersects "+button.text)
		others.append(rect)


func _toggle(from_shelf := false) -> bool:
	app._decide("options")
	await _ticks()
	if not _ok(app.mode=="settings" and root.gui_get_focus_owner() is HSlider,"options"):
		return false
	_bounds()
	for i in (8 if from_shelf else 9):
		if from_shelf:
			await _press(JOY_BUTTON_DPAD_DOWN)
		else:
			await _tap(KEY_DOWN)
	if not from_shelf:
		if not _ok(_focus().contains("深夜值守"),"legacy grid stays in place"):
			return false
		await _tap(KEY_RIGHT)
	if not _ok(_focus().contains("按一下切换蹲伏"),"new control"):
		return false
	var before: bool = app.options.toggle_crouch
	if from_shelf:
		await _press(JOY_BUTTON_A)
	else:
		await _tap(KEY_ENTER)
	_ok(before!=app.options.toggle_crouch and (not app.player or app.player._toggle_crouch!=before),"live apply")
	if from_shelf:
		await _press(JOY_BUTTON_B)
	else:
		await _tap(KEY_ESCAPE)
	return _ok(app.mode==app.PAUSE,"back from options")


func _hold() -> bool:
	_ok(not app.options.toggle_crouch and not app.storage.preferences().toggle_crouch,"hold default")
	var invalid := Store.new(true)
	_ok(invalid._write("preferences",{"volume":.36}) and not invalid.preferences().toggle_crouch,"legacy settings")
	_ok(invalid._write("preferences",{"toggle_crouch":"false"}) and not invalid.preferences().toggle_crouch,"invalid string")
	app._decide("drill")
	await _ticks()
	if not _ok(app.practice and app.mode==app.PLAY and not app.player.crouched,"clean start"):
		return false
	for key in [KEY_C,KEY_CTRL]:
		_key(key,true)
		await _ticks()
		_ok(app.player.crouched,"hold "+str(key))
		_key(key,false)
		await _ticks()
		_ok(not app.player.crouched,"release "+str(key))
	_pad(JOY_BUTTON_B,true)
	await _ticks()
	_ok(app.player.crouched,"hold B")
	_pad(JOY_BUTTON_B,false)
	await _ticks()
	_ok(not app.player.crouched and app.world._gate_sign.text=="按住 C / Ctrl 或手柄 B 通过","hold label")
	await _tap(KEY_ESCAPE)
	if not await _toggle():
		return false
	if not _ok(app.storage.preferences().toggle_crouch and app.world._gate_sign.text=="按 C / Ctrl 或手柄 B 切换蹲行","preference + dynamic gate"):
		return false
	await _tap(KEY_ESCAPE)
	return true


func _presses() -> void:
	var p = app.player
	_key(KEY_C,true)
	await _ticks()
	_ok(p.crouched,"first press")
	for i in 5:
		_key(KEY_C,true,true)
		await _ticks()
		_ok(p.crouched,"typematic")
	_key(KEY_C,true)
	await _ticks()
	_ok(p.crouched,"duplicate down")
	_key(KEY_C,false)
	await _ticks()
	_ok(p.crouched,"release stays low")
	_key(KEY_CTRL,true)
	_key(KEY_CTRL,false)
	await _ticks()
	_ok(not p.crouched,"short Ctrl tap stands")
	_pad(JOY_BUTTON_B,true)
	_pad(JOY_BUTTON_B,true)
	await _ticks()
	_ok(p.crouched,"duplicate B")
	_pad(JOY_BUTTON_B,false)
	await _ticks()
	_ok(p.crouched,"release B stays low")
	await _tap(KEY_J)
	_ok(app.mode==app.DETAILS,"open log")
	_pad(JOY_BUTTON_B,true)
	await _ticks()
	_ok(app.mode==app.PLAY and p.crouched,"B backs out without standing")
	_pad(JOY_BUTTON_B,false)
	await _ticks()
	await _press(JOY_BUTTON_B)
	_ok(not p.crouched,"fresh B stands")
	await _tap(KEY_ESCAPE)
	_key(KEY_C,true)
	await _tap(KEY_ESCAPE)
	_key(KEY_C,true,true)
	await _ticks()
	_ok(not p.crouched,"held before resume is not a press")
	_key(KEY_C,true)
	await _ticks()
	_ok(not p.crouched,"same held key resent after pause")
	_key(KEY_C,false)
	await _tap(KEY_C)
	_ok(p.crouched,"fresh press after menu")
	_key(KEY_CTRL,true)
	_pad(JOY_BUTTON_B,true)
	_key(KEY_CTRL,false)
	await _ticks()
	_ok(not p.crouched,"one action edge despite concurrent Ctrl/B")
	_pad(JOY_BUTTON_B,false)
	await _ticks()
	await _press(JOY_BUTTON_B)
	_ok(p.crouched,"all released before next gesture")
	await _tap(KEY_ESCAPE)
	_pad(JOY_BUTTON_B,true)
	await _ticks()
	_ok(app.mode==app.PLAY and p.crouched,"held B resumes without motion")
	_pad(JOY_BUTTON_B,false)
	await _ticks()
	await _tap(KEY_ESCAPE)
	if await _toggle():
		await _tap(KEY_ESCAPE)
		_ok(not p.crouched and not app.options.toggle_crouch,"live disable clears intent")
		await _tap(KEY_ESCAPE)
		if await _toggle():
			await _tap(KEY_ESCAPE)
			_ok(not p.crouched,"enable does not recall stale latch")


func _geometry() -> void:
	var p = app.player
	p.place(Vector3(.0,.05,-1.52),0.)
	await _ticks()
	await _tap(KEY_C)
	_key(KEY_W,true)
	_key(KEY_SHIFT,true)
	await _ticks(46)
	_key(KEY_W,false)
	_key(KEY_SHIFT,false)
	await _ticks(5)
	_ok(p.global_position.z < -2.8 and p.global_position.z > -3.39 and p.crouched and p.stamina>.99,"crouch through lintel not sprint")
	await _tap(KEY_C)
	await _ticks(12)
	_ok(p.crouched and not p._crouch_requested and is_equal_approx(p._capsule.shape.height,p.LOW_HEIGHT),"safe obstructed stand")
	_key(KEY_W,true)
	await _ticks(32)
	_key(KEY_W,false)
	await _ticks(7)
	_ok(p.global_position.z < -3.8 and not p.crouched,"retry stand when clear")
	p.place(app.level.probes.hide,0.)
	await _ticks(8)
	_ok(p.target_id=="hide","cover ray")
	await _tap(KEY_C)
	_ok(p.crouched,"low before cover")
	await _tap(KEY_E)
	await _ticks()
	_ok(p.hidden_from_enemy and p.crouched and not p._crouch_requested,"cover consumes prior intent")
	_key(KEY_C,true)
	await _ticks(27)
	_key(KEY_W,true)
	await _ticks(10)
	_key(KEY_W,false)
	await _ticks()
	_ok(not p.hidden_from_enemy and not p.crouched,"leave cover, old C ignored")
	_key(KEY_C,false)
	await _ticks()


func _rebind() -> bool:
	await _tap(KEY_ESCAPE)
	app._decide("options")
	await _ticks()
	for code in [KEY_UP,KEY_ENTER,KEY_DOWN,KEY_RIGHT,KEY_RIGHT,KEY_ENTER]:
		await _tap(code)
	if not _ok(app.mode==app.REBIND and app._keyboard._stage=="listen" and app._keyboard._target=="crouch","capture key"):
		return false
	_key(KEY_K,true)
	await _ticks(2)
	for code in [KEY_DOWN,KEY_DOWN,KEY_ENTER,KEY_ESCAPE,KEY_ESCAPE]:
		await _tap(code)
	if not _ok(app.mode==app.PLAY and app.options.bindings.crouch==KEY_K and app.storage.preferences()==app.options,"apply K"):
		return false
	_key(KEY_K,true,true)
	await _ticks()
	_ok(not app.player.crouched,"capture/repeat cannot toggle")
	_key(KEY_K,false)
	await _ticks()
	await _tap(KEY_C)
	_ok(not app.player.crouched,"old primary inactive")
	await _tap(KEY_K)
	_ok(app.player.crouched,"remapped K")
	await _tap(KEY_CTRL)
	_ok(not app.player.crouched,"fixed Ctrl")
	_ok(app.world._gate_sign.text.contains("按 K / Ctrl"),"gate label")
	var help: String = app.ui._binding_text(app.HELP)
	_ok(help.contains("按 Ctrl / K   切换蹲行") and help.contains("B 切换蹲行") and not help.contains("按住 Ctrl"),"rebound help")
	var journal: String = app.ui._binding_text(app.mission_status.journal)
	_ok(journal.contains("按 K 或 Ctrl 切换蹲行，穿过低门"),"rebound tutorial")
	app.ui.set_device(true)
	_ok(app.ui._binding_text(app.mission_status.journal).contains("按 B 切换蹲行"),"pad tutorial")
	app.ui.set_device(false)
	return true


func _annex() -> void:
	var scene := MainStory.new()
	var state := {}
	var before := {}
	var result := {}
	for index in 5:
		scene.begin(index,state)
		for step in 24:
			before = {"chapter": index, "mission": scene.snapshot()}
			result = scene.interact(scene.status().target)
			if result.advance:
				break
		state = scene.snapshot()
	scene.free()
	if not _ok(app.archive.finish(before,result,0.),"QA model unlock"):
		return
	app._archive_menu()
	var baseline := _seal()
	var options: Dictionary = app.options.duplicate(true)
	app._decide("ghost_station")
	app._decide("ghost_start")
	await _ticks()
	if not _ok(app.ghost_station and app.mode==app.PLAY and not app.player.crouched,"annex entry"):
		return
	await _tap(KEY_K)
	_ok(app.player.crouched,"annex latch")
	await _tap(KEY_ESCAPE)
	if not await _toggle(true):
		return
	await _tap(KEY_ESCAPE)
	_ok(not app.player.crouched and not app.options.toggle_crouch and app.storage.preferences()==options,"annex transient disable")
	app._archive_menu()
	_ok(app.options==options and app.storage.preferences()==options and baseline==_seal(),"no preferences or archive writes")


func _run() -> void:
	if DisplayServer.get_name()!="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	await _ticks()
	if not app.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()) or not _seal().is_empty():
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(app.storage.directory))
	if await _hold():
		await _presses()
		await _geometry()
		if await _rebind():
			app._home()
			_key(KEY_K,true)
			app._start(0,{})
			await _ticks()
			_key(KEY_K,true)
			await _ticks()
			_ok(not app.player.crouched,"new session rejects previous held alias")
			_key(KEY_K,false)
			await _ticks()
			await _tap(KEY_K)
			app._save()
			var prior: Dictionary = app.storage.checkpoint(5)
			_ok(app.player.crouched and not JSON.stringify(prior).contains("crouch"),"no stance in checkpoint")
			app._load_checkpoint()
			await _ticks()
			_ok(not app.player.crouched and app.options.toggle_crouch,"fresh session clears intent")
			app._home()
			await _annex()
	app._home()
	await app._drain_audio()
	print("STILLWATER_CROUCH checks=",checks," errors=",issues)
	quit(0 if issues==0 and checks>=495 else 1)

extends "res://tests/replay.gd"
const Keys := preload("res://scripts/input_bindings.gd")
const Verify := preload("res://scripts/input_binding_check.gd")


func _visit() -> bool:
	app._decide("options")
	await _settle()
	await _tap(KEY_UP)
	if not _check(_focus()=="键盘设置","keyboard page button"):
		return false
	await _tap(KEY_ENTER)
	return _check(app.mode=="bindings" and _focus().begins_with("前进"),"grid")


func _temporary() -> void:
	if not await _visit():
		return
	_layout("rebind",12)
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	_check(app._keyboard._target=="back" and app._keyboard._stage=="listen","backwards is not cancel")
	await _tap(KEY_F11)
	_check(not app.options.fullscreen and app._keyboard._stage=="listen","ignore reserved full-screen")
	await _tap(KEY_TAB)
	_check(app._keyboard._stage=="listen","Tab reserved")
	await _tap(KEY_ESCAPE)
	_check(app._keyboard._stage=="grid" and _focus().begins_with("后退"),"escape listen")
	await _tap(KEY_ENTER)
	await _tap(KEY_W)
	_check(_focus()=="取消" and app._keyboard._draft.conflict()=="forward","swap default cancel")
	_layout("swap",2)
	await _tap(KEY_ENTER)
	_check(not app._keyboard._draft.changed(),"reject swap")
	await _tap(KEY_ENTER)
	await _tap(KEY_Z)
	_check(app._keyboard._draft.changed() and Keys._primary("back").physical_keycode==KEY_S,"draft without applying")
	await _tap(KEY_ESCAPE)
	_check(_focus()=="继续编辑","dirty cancel default retains")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	_check(_focus()=="键盘设置" and not app.options.has("bindings") and Keys._primary("back").physical_keycode==KEY_S,"discard")
	await _tap(KEY_ESCAPE)
	_check(not app.storage.preferences().has("bindings") and app.mode=="home","no profile leak")


func _token_boundaries(custom: Dictionary) -> void:
	var reserved := "按 Esc、按 Enter、按 EXIT、按 E2、按 E_ping、按 F1、按 F11、按 F_0、按 Fn、再按一次 Esc"
	var words := "FREE / 空格，OFF   开关手电，标记 J / Table，Ctrl / Ctrl，读数 A_W A S D"
	var tokens := "按 E调查，按 E 调查，按 E/空格，[按 E]或按 F[灯]，按 E按 F，再按一次 E。"
	for pad in [false,true]:
		var use := "A" if pad else "F"
		var lamp := "Y" if pad else "E"
		var actual := Keys.hints(tokens,custom,pad)
		var expected := "按 %s调查，按 %s 调查，按 %s/空格，[按 %s]或按 %s[灯]，按 %s按 %s，再按一次 %s。" % [use,use,use,use,lamp,use,lamp,use]
		_check(actual==expected,"adjacent key tokens "+str(pad))
		_check(Keys.hints(reserved,custom,pad)==reserved,"keep reserved key names "+str(pad))
		_check(Keys.hints(words,custom,pad)==words,"keep ASCII identifiers "+str(pad))
	_check(Keys.hints("按 E",custom,false)=="按 F" and Keys.hints("按 F",custom,true)=="按 Y","end of string")
	app.options = app.storage.preferences()
	_check(Keys.apply(app.options.get("bindings")),"apply saved custom mapping")
	app._apply()
	if not await _visit():
		return
	await _tap(KEY_ENTER)
	if not _check(app._keyboard._stage=="listen","capture after swap"):
		return
	_check(app._keyboard._reason.text.contains("按 Esc 取消。"),"show actual cancel key after rebind")
	app.ui.set_device(true)
	_check(app._keyboard._reason.text.contains("按 Esc 取消。") and _focus().contains("[ B ]"),"controller does not corrupt Esc")
	app.ui.set_device(false)
	await _tap(KEY_ESCAPE)
	_check(app._keyboard._stage=="grid","actual cancel key works")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	_check(app.mode=="home" and app.storage.preferences().get("bindings")==custom,"cancel retains saved mapping")


func _exercise() -> void:
	var independent = app.Storage.new(true)
	if not _check(independent.directory!=folder and DirAccess.get_files_at(independent.directory).is_empty(),"independent profile"):
		return
	app.storage = independent
	app.archive = Archive.new(independent.directory)
	var runner := Verify.new()
	app.add_child(runner)
	var result: bool = await runner.exercise(app,func(_phase): pass)
	if not _check(result,"native exercise"):
		return
	_check(Keys._primary("use").physical_keycode==KEY_E and not Input.is_action_pressed("sw_forward"),"post-check defaults")
	if not await _visit():
		return
	await _tap(KEY_ENTER)
	await _tap(KEY_Q)
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	_check(_focus()=="恢复默认","reset reachable")
	await _tap(KEY_ENTER)
	await _tap(KEY_RIGHT)
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	_check(app.mode=="home" and not app.storage.preferences().has("bindings") and Keys._primary("forward").physical_keycode==KEY_W,"reset defaults")
	var custom := Keys.normalize(Verify.CUSTOM)
	var names := Keys.hints(app.HELP,custom,false)
	_check(names.contains("Q A S D") and names.contains("F / 空格") and names.contains("E   开关手电") and names.contains("L / Tab")
			and names.contains("Ctrl / K"),"help text")
	_check(Keys.hints("按 E 调查，按 F 手电",custom,false)=="按 F 调查，按 E 手电","swap-safe formatting")
	_check(Keys.hints("按 E 调查，按 F 手电",custom,true)=="按 A 调查，按 Y 手电","controller labels")
	_check(app.storage.save_preferences({"bindings":{"forward":KEY_ESCAPE}}) and not app.storage.preferences().has("bindings"),"reserved settings recovery")
	_check(app.storage.save_preferences({"bindings":{"light":KEY_E}}) and not app.storage.preferences().has("bindings"),"duplicate settings recovery")
	_check(app.storage.save_preferences({"bindings":custom}) and app.storage.preferences().get("bindings")==custom,"valid settings")
	await _token_boundaries(custom)
	_check(app.storage.checkpoint(5).is_empty() and not app.archive.unlocked(),"no progression")
	runner.queue_free()


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_"%OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(),"fresh QA profile"):
		quit(3)
		return
	print("INPUT_BINDING_VIEW pixels=",root.size," scale=",root.content_scale_factor)
	await _temporary()
	if errors == 0:
		await _exercise()
	app._home()
	await app._drain_audio()
	print("INPUT_BINDING_VIEW checks=",checks," failures=",errors)
	quit(0 if errors==0 else 1)

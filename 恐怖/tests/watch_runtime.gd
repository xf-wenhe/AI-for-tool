extends "res://tests/replay.gd"
## Input-driven settings and journal lifecycle. The campaign chapter is staged
## after toggling preferences, not represented as continuous movement coverage.

func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_" % OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(),"fresh, local profile"):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(folder))
	_check(not app.options.deep_watch and not app.options.story_mode, "default")
	# No challenge can be activated by old, non-boolean or corrupted fields.
	for unknown in [null,1,"true",["yes"]]:
		_check(app.storage.save_preferences({"deep_watch":unknown}) and not app.storage.preferences().deep_watch,"malformed option")
	app._start(1)
	await _settle()
	_check(not app.stalker.has_method("watch_hint"),"default listener")
	var ordinary: String = _hash("checkpoint")
	await _preferences()
	_layout("watch-screen",14)
	_check(_focus().contains("深夜值守"),"watch focus")
	await _tap(KEY_ENTER)
	_check(app.options.deep_watch and not app.stalker.has_method("watch_hint"),"opt-in deferred")
	await _pad(JOY_BUTTON_DPAD_RIGHT)
	_check(_focus().contains("按一下切换蹲伏") and not app.options.toggle_crouch,"new neighbour remains off")
	await _pad(JOY_BUTTON_DPAD_DOWN)
	_check(_focus().begins_with("保存并返回"),"save reached via virtual pad")
	await _tap(KEY_ENTER)
	_check(app.mode=="pause" and app.storage.preferences().deep_watch and not app.storage.preferences().night_mode,"distinct from night mix")
	await _reload()
	_check(app._watch_active and app.stalker.has_method("watch_hint"),"challenge factory")
	if app.stalker.has_method("watch_hint"):
		_check(app.stalker.watch_status().active and app.stalker.watch_hint().contains("脚步"),"first watch")
		await _journal_match("脚步",true)
		await _preferences()
		await _tap(KEY_ENTER)
		_check(not app.options.deep_watch and not app._watch_active and not app.stalker.watch_status().active,"live disable")
		await _tap(KEY_ENTER)
		_check(app.options.deep_watch and not app.stalker.watch_status().active,"reenable waits")
		await _tap(KEY_ESCAPE)
		await _tap(KEY_ESCAPE)
		await _journal_match("脚步",false)
		await _tap(KEY_ESCAPE)
		await _reload()
		_check(app.stalker.watch_status().active,"new load applies")
		await _preferences()
		await _tap(KEY_UP)
		await _tap(KEY_UP)
		_check(_focus().contains("剧情模式"),"story focus")
		await _tap(KEY_ENTER)
		_check(app.options.story_mode and app.options.deep_watch and app.stalker.status().story and not app.stalker.watch_status().active,"live Story wins")
		await _tap(KEY_ESCAPE)
		await _reload()
		_check(not app.stalker.has_method("watch_hint") and app.stalker.status().story,"story factory")
		_check(ordinary==_hash("checkpoint"),"preferences and reload retain both saves")
		await _preferences()
		await _tap(KEY_UP)
		await _tap(KEY_UP)
		await _tap(KEY_ENTER)
		_check(not app.options.story_mode and not app.stalker.status().story and not app._watch_active,"story release delayed challenge")
		await _tap(KEY_ESCAPE)
		await _reload()
		_check(app._watch_active and app.stalker.watch_status().active,"next load reactivates")
		for chapter in [0,2,3,4]:
			app._start(chapter)
			await _settle()
			var hint: String = app.stalker.watch_hint()
			_check(hint.is_empty() if chapter==0 else hint.contains("脚步" if chapter==3 else "手电"),"chapter %d" % chapter)
		await _journal_match("手电",true)
		app._home()
		app._decide("drill")
		await _settle()
		_check(app.practice and not app._watch_active and not app.stalker,"training unmodified")
	app._home()
	await app._drain_audio()
	print("STILLWATER_WATCH_RUNTIME checks=",checks," errors=",errors)
	quit(0 if errors==0 else 1)


func _journal_match(word: String, visible: bool) -> void:
	await _tap(KEY_J)
	var journal := ""
	for label in app.ui._page.find_children("*","Label",true,false):
		if label.text.contains("深夜值守   /   "):
			journal += label.text
	_check(app.mode == "details" and (journal.contains(word) if visible else journal.is_empty()), "journal hint " + word)
	await _tap(KEY_ESCAPE)
	_check(app.mode == "play","journal resume")


func _preferences() -> void:
	await _tap(KEY_ESCAPE)
	for _step in 3:
		await _tap(KEY_DOWN)
	await _tap(KEY_ENTER)
	_check(app.mode=="settings" and root.gui_get_focus_owner() is HSlider,"settings via pause")
	for _step in 9:
		await _tap(KEY_DOWN)
	_check(_focus().contains("深夜值守"), "down-column focus")


func _reload() -> void:
	_check(app.mode=="pause","reload pause")
	for _step in 4:
		await _tap(KEY_DOWN)
	_check(_focus().contains("记录点"),"reload focus")
	await _tap(KEY_ENTER)
	await _settle()
	_check(app.mode=="play" and app.chapter==1,"loaded clinic")


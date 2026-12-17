extends SceneTree
## Integrated, isolated source / external PCK test. Synthetic Godot input and
## Dummy output only. The archive gate is seeded with a real model ending.
const Game := preload("res://scripts/game.gd")
const Campaign := preload("res://scripts/missions.gd")
const LABEL := "留下值班回声"
var app
var failures := 0
var checks := 0
var armed := 0
var triggered := 0
var muted := 0
var saved := 0
var callouts: Array[Vector3]=[]
var words: Array[String]=[]


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, where: String) -> bool:
	checks+=1
	if not ok:
		failures+=1
		if failures<16:
			printerr("SHIFT_SESSION_FAIL ",where," mode=",app.mode," focus=",_focus())
	return ok


func _focus() -> String:
	var item:=root.gui_get_focus_owner()
	return item.text if item is Button else ""


func _hashes() -> Dictionary:
	var files: Dictionary={}
	for path in DirAccess.get_files_at(app.storage.directory):
		files[path]=FileAccess.get_sha256(app.storage.directory+path)
	return files


func _tick(n:=1) -> void:
	for i in n:
		await physics_frame


func _press(code: Key,down: bool) -> void:
	var key:=InputEventKey.new()
	key.keycode=code
	key.physical_keycode=code
	key.pressed=down
	Input.parse_input_event(key)
	Input.flush_buffered_events()


func _tap(code: Key) -> void:
	for down in [true,false]:
		_press(code,down)
		await process_frame
	await process_frame


func _pad(code: JoyButton) -> void:
	for down in [true,false]:
		var btn:=InputEventJoypadButton.new()
		btn.device=13
		btn.button_index=code
		btn.pressed=down
		Input.parse_input_event(btn)
		Input.flush_buffered_events()
		await process_frame
	await process_frame


func _click(button:Button) -> void:
	var point:=button.get_global_rect().get_center()
	var move:=InputEventMouseMotion.new()
	move.position=point
	move.global_position=point
	root.push_input(move,true)
	for down in [true,false]:
		var event:=InputEventMouseButton.new()
		event.button_index=MOUSE_BUTTON_LEFT
		event.position=point
		event.global_position=point
		event.pressed=down
		root.push_input(event,true)
		await process_frame
	await process_frame


func _journal_text() -> String:
	return app.ui._navigation._scroll.get_child(0).text


func _prepare(style: String) -> bool:
	app._home()
	app.options.story_mode=style=="pad"
	app.options.deep_watch=style=="mouse"
	app.options.imitations=false
	app.options.high_contrast=true
	app.options.reduced_motion=true
	app.options.night_mode=true
	app.options.volume=0.0
	var assigned := {"log":KEY_K} if style=="rebound" else {}
	if not _check(Game.Keys.apply(assigned),"bind"): return false
	app.options.bindings=assigned
	app._start(1)
	await _tick(15)
	if not _check(app.stalker.shift_call_block()=="entry" and not app.storage.checkpoint(5).has("shift_call_spent"),"default absent"):
		return false
	await _tap(KEY_TAB)
	_check("稍后" in _journal_text() and not app._shift_offered,"safe entry")
	app._decide("shift_call")
	_check(not app.stalker.shift_call_spent,"forged entry")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_F)
	_press(KEY_C,true)
	_press(KEY_W,true)
	await _tick(135)
	_press(KEY_W,false)
	await _tick(279)
	_press(KEY_C,false)
	await _tick(6)
	if not _check(app.mode==Game.PLAY and not app.player.light_on and app.stalker.shift_call_block().is_empty(),"real clinic approach"):
		print("TRACE player=",app.player.position," status=",app.stalker.status())
		return false
	return true


func _offer(style: String) -> bool:
	var before:=_hashes()
	var memory: Dictionary=app.checkpoint.duplicate(true)
	app._decide("shift_call")
	_check(not app.stalker.shift_call_spent and not app._shift_line,"direct rejected")
	if style=="pad":
		await _pad(JOY_BUTTON_BACK)
	elif style=="pause":
		await _tap(KEY_ESCAPE)
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
	elif style=="rebound":
		await _tap(KEY_J)
		_check(app.mode=="play","old key inactive")
		await _tap(KEY_K)
	else:
		await _tap(KEY_J)
	if not _check(app.mode=="details" and _focus().begins_with("返回") and app._shift_offered,style+"/journal"):
		return false
	var buttons:=app.ui._page.find_children("*","Button",true,false) as Array
	if not _check(buttons.size()==2 and LABEL in buttons[1].text and "本章一次" in _journal_text(),style+"/choice"):
		return false
	for b: Button in buttons:
		var rect:=b.get_global_rect()
		var font:=b.get_theme_font("font")
		_check(Rect2(Vector2.ZERO,app.ui._screen.size).encloses(rect) and
			font.get_string_size(b.text,HORIZONTAL_ALIGNMENT_LEFT,-1,21).x+41<=rect.size.x,style+"/bounds")
	if style=="key":
		await _tap(KEY_ENTER)
		_check(app.mode=="play" and not app.stalker.shift_call_spent,"default return")
		await _tap(KEY_J)
		await _tap(KEY_RIGHT)
		app._notification(Game.NOTIFICATION_APPLICATION_FOCUS_OUT)
		await _tap(KEY_ENTER)
		app._decide("shift_call")
		_check(app.mode=="details" and not app.stalker.shift_call_spent,"blur cannot consume")
		app._notification(Game.NOTIFICATION_APPLICATION_FOCUS_IN)
		await _tap(KEY_ESCAPE)
		app._details("EVENT","临时页面","非日志",app.PLAY)
		app._decide("shift_call")
		_check(app.mode=="details" and not app.stalker.shift_call_spent,"unrelated page")
		await _tap(KEY_ESCAPE)
		await _tap(KEY_J)
	app.stalker.shift_call_at.connect(func(place):callouts.append(place))
	callouts.clear()
	words.clear()
	if style=="pad":
		await _pad(JOY_BUTTON_DPAD_RIGHT)
		_check(LABEL in _focus(),"pad focus")
		await _pad(JOY_BUTTON_A)
	elif style=="mouse":
		await _click(buttons[1])
	else:
		await _tap(KEY_RIGHT)
		_check(LABEL in _focus(),"key focus")
		await _tap(KEY_ENTER)
	if not _check(app.mode=="play" and app.stalker.shift_call_spent and app._shift_line and "4 秒" in app._shift_line.text,style+"/armed"):
		return false
	armed+=1
	var label: Rect2=app._shift_line.get_global_rect()
	_check(Rect2(Vector2.ZERO,app.ui._screen.size).encloses(label) and label.position.y>128 and
		not label.intersects(app.ui._message.get_global_rect()) and not label.intersects(app.ui._stamp.get_global_rect()),"HUD separate")
	_check(before==_hashes() and memory==app.checkpoint,style+"/no write")
	app._decide("shift_call")
	_check(app.stalker.shift_call_left>3.7 and app.stalker.shift_call_left<=4.,"duplicate press ignored")
	return true


func _wait_and_leave() -> void:
	var before:=_hashes()
	var at:Vector3=app.player.global_position
	await _tick(18)
	await _tap(KEY_ESCAPE)
	var rest:float=app.stalker.shift_call_left
	await _tick(258)
	_check(app.mode=="pause" and app.stalker.shift_call_left==rest and callouts.is_empty(),"pause stops timer")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_TAB)
	rest=app.stalker.shift_call_left
	_check("合上日志" in _journal_text() and not app._shift_offered,"only pending")
	app._decide("shift_call")
	await _tick(30)
	_check(app.mode=="details" and rest==app.stalker.shift_call_left,"journal cannot restart")
	await _tap(KEY_ESCAPE)
	_press(KEY_C,true)
	_press(KEY_D,true)
	await _tick(83)
	_press(KEY_D,false)
	var digits:={}
	for n in 300:
		await _tick()
		if not app._shift_line: break
		var text:String=app._shift_line.text
		digits[text]=true
		if text.contains("已响"): break
	_press(KEY_C,false)
	if not _check(callouts.size()==1 and app._shift_line and app._shift_line.text.contains("已响"),"exactly one signal"):
		return
	triggered+=1
	_check(at.distance_to(app.player.position)>1.8 and at.distance_to(callouts[0]-Vector3.UP*.75)<.03,"stationary 3D source")
	_check(digits.size()>=3 and before==_hashes(),"visible countdown no writes")
	await _tick(119)
	_check(app._shift_line==null and app.stalker.shift_call_spent,"discard confirmation")
	await _tap(KEY_TAB)
	_check(not app._shift_offered and "本章已经用过" in _journal_text(),"spent line")
	await _tap(KEY_ESCAPE)
	_check(_hashes()==before and callouts.size()==1,"before old reload")
	app._decide("reload")
	await _tick(15)
	_check(not app.stalker.shift_call_spent and _hashes()==before,"pre-use checkpoint rewind")


func _post_save() -> void:
	app._save(false)
	var files:=_hashes()
	var data:Dictionary=app.storage.checkpoint(5)
	_check(data.get("shift_call_spent")==true and not data.mission.has("shift_call_spent"),"single top-level boolean")
	_check(not JSON.stringify(data).contains("shift_call_left") and not JSON.stringify(data).contains("call_origin"),"no stored timer")
	saved+=1
	app.checkpoint=data
	app._decide("reload")
	await _tick(260)
	_check(app.stalker.shift_call_spent and app.stalker.shift_call_left==0 and not app._shift_line,"no pending restore")
	_check(files==_hashes() and callouts.is_empty(),"no previous-generation signal")
	data.shift_call_spent="true"
	app._start(1,data)
	await _tick(3)
	_check(not app.stalker.shift_call_spent and files==_hashes(),"reject non-bool")


func _audio() -> void:
	var mix=app.audio
	_check(mix.valid() and mix._assets.size()==80 and AudioServer.is_bus_mute(AudioServer.get_bus_index(mix._bus)),"existing mix muted")
	var from:Vector3=app.player.camera.global_position-app.player.camera.global_basis.x*4.
	mix.set_chapter(1)
	words.clear()
	mix.play_at("shift_call",from)
	var voice=mix._world[0]
	_check(voice.stream==mix._assets.knock and voice.global_position==from and is_equal_approx(voice.pitch_scale,.78),"spatial knock alias")
	_check(is_equal_approx(voice.volume_db,-9.) and words.size()==1 and "左侧" in words[0] and "你留下" in words[0],"muted direction / night")
	mix.set_chapter(1)
	words.clear()
	mix.play_at("chase",from)
	mix.play_at("shift_call",from)
	_check(words.size()==1 and not "你留下" in words[0],"danger caption first")
	mix.set_chapter(1)
	words.clear()
	mix.play_pattern("lss")
	mix.play_at("shift_call",from)
	_check(words.size()==1 and "长" in words[0],"clue first")
	mix.set_chapter(1)
	mix.set_captions(false)
	words.clear()
	mix.play_at("shift_call",from)
	_check(words.is_empty(),"optional subtitles")
	mix.set_captions(true)
	muted+=1


func _clinic() -> void:
	# No body staging: enter the real lobby, walk along the side of the desk
	# and withdraw into the corridor. Capture the actual patrol's detour.
	if not await _prepare("walk"):return
	_press(KEY_C,true)
	_press(KEY_D,true)
	await _tick(119)
	_press(KEY_D,false)
	await _tick(6)
	_press(KEY_W,true)
	await _tick(325)
	_press(KEY_W,false)
	await _tick(7)
	for i in 360:
		if absf(app.stalker.position.z)<.4 and app.stalker.position.x<8.75:
			break
		await _tick()
	var origin:Vector3=app.player.global_position
	var before:=_hashes()
	print("SHIFT_WALK at=",origin," listener=",app.stalker.position," mode=",app.stalker.status().mode)
	if not await _offer("walk"):
		_press(KEY_C,false)
		return
	var prior:Vector3=app.stalker.position
	var peak:=0.
	var during:={}
	var voice:=false
	var heard_at:=Vector3.INF
	var redirected:=false
	_press(KEY_S,true)
	for n in 615:
		if n==214:_press(KEY_S,false)
		await _tick()
		peak=maxf(peak,prior.distance_to(app.stalker.position))
		prior=app.stalker.position
		var status:Dictionary=app.stalker.status()
		during[status.mode]=true
		if not callouts.is_empty() and not heard_at.is_finite():
			heard_at=prior
			redirected=status.mode=="investigate" and status.memory.distance_to(origin)<.03
			for layer in app.audio._world:
				if layer.stream==app.audio._assets.knock and layer.global_position.distance_to(callouts[0])<.03:
					voice=true
		if status.mode=="search" and n>=214:
			break
	_press(KEY_S,false)
	_press(KEY_C,false)
	if _check(voice and callouts.size()==1 and "shift_call" in app.audio._last,"played by original game world pool"):
		triggered+=1
	_check(words.any(func(line):return "你留下的值班回声" in line),"real direction line independent of mute")
	_check(redirected and origin.distance_to(heard_at)>6.,"real detour at signal")
	_check(origin.distance_to(app.player.position)>6.8 and origin.distance_to(prior)<1.55,"real separation")
	_check(peak<.111 and "search" in during and "warning" not in during and "chase" not in during,"no warp or free pursuit")
	_check(before==_hashes() and app.mode=="play","live effect, no write")
	print("SHIFT_WALK release=",heard_at," finished=",prior," player=",app.player.position," peak=",snappedf(peak,.001)," modes=",during.keys()," words=",words)


func _future() -> void:
	var slot := Game.Storage.new(true)
	if not _check(slot.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()),"future QA"):
		return
	app._home()
	app.storage=slot
	app.archive=Game.CaseArchive.new(slot.directory)
	if not await _prepare("pause"):return
	var fd:=FileAccess.open(slot._path("checkpoint",0),FileAccess.WRITE)
	fd.store_string(JSON.stringify({"schema":Game.Storage.SCHEMA+1,"data":"untouched"}))
	fd.close()
	var before:=_hashes()
	app.checkpoint=slot.checkpoint(5)
	_check(slot.protected_keys.has("checkpoint"),"future protected")
	if not await _offer("pause"):return
	app._save(false)
	_check(app._save_error and before==_hashes() and app.checkpoint.shift_call_spent,"only in memory on failure")
	app._home()
	await _tick(270)
	_check(before==_hashes() and callouts.is_empty(),"no stale action")


func _locked_rooms() -> void:
	var state:Dictionary={}
	var last:Dictionary={}
	var model:=Campaign.new()
	var outcome:Dictionary={}
	for c in 5:
		model.begin(c,state)
		for _i in 25:
			last={"chapter":c,"mission":model.snapshot()}
			outcome=model.interact(model.status().target)
			if outcome.advance:break
		state=model.snapshot()
	model.free()
	if not _check(app.archive.finish(last,outcome,0.),"QA shelf"):return
	var files:=_hashes()
	for path in [["bookmarks","replay_1"],["ferry"],["echo","echo_manual"],["blindwell","blindwell_start"],["ghost_station","ghost_start"],["drill"]]:
		if path[0]=="drill":app._home()
		else:app._archive_menu()
		for act in path:app._decide(act)
		await _tick(12)
		if not _check(app.mode=="play" and not app._can_use_shift_call(),"isolated "+str(path)):
			return
		await _tap(KEY_TAB)
		_check(not app._shift_offered and not "值班回声" in _journal_text(),"room unaffected")
		app._decide("shift_call")
		_check(app.mode=="details" and not app._shift_line and _hashes()==files,"forgery cannot cross modes")
		await _tap(KEY_ESCAPE)
		app._home()
		await _tick(2)
	_check(_hashes()==files,"all independent books byte-stable")


func _run() -> void:
	if DisplayServer.get_name()!="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	root.size=Vector2i(800,450)
	root.content_scale_factor=1.25
	app=Game.new()
	app.isolated=true
	root.add_child(app)
	await _tick(3)
	if not _check(app.storage.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()) and _hashes().is_empty(),"isolated"):
		quit(2)
		return
	print("SHIFT_QA ",ProjectSettings.globalize_path(app.storage.directory))
	app.audio.caption.connect(func(text):words.append(text))
	for style in ["key","pad","mouse","rebound"]:
		if not await _prepare(style):break
		if not await _offer(style):break
		match style:
			"key":
				await _wait_and_leave()
				_audio()
			"pad": await _post_save()
			"mouse":
				app._caught()
				app._decide("reload")
				await _tick(260)
				_check(not app.stalker.shift_call_spent and callouts.is_empty(),"death clears")
			"rebound":
				app._start(2)
				await _tick(255)
				_check(app.chapter==2 and not app.stalker.shift_call_spent and callouts.is_empty(),"chapter clears")
		print("SHIFT_SESSION input=",style," checks=",checks," errors=",failures)
	if failures==0:
		await _clinic()
		await _locked_rooms()
		await _future()
	app._home()
	await app._drain_audio()
	app.queue_free()
	await process_frame
	print("SHIFT_SESSION checks=",checks," armed=",armed," sounds=",triggered," mix=",muted," saved=",saved," errors=",failures)
	quit(0 if failures==0 and armed==6 and triggered==2 and muted==1 and saved==1 else 1)

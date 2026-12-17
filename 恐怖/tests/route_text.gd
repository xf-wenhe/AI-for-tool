extends "res://tests/replay.gd"
## Isolated source-only UI proof. Real keyboard/pad menus throughout. Chapter
## transitions use the existing direct ray probe helper, not a walking claim.
const Route := preload("res://scripts/route_text.gd")
const BUTTON := "当章路线 · 纯文字"
const PLACES := ["配电工棚","净区门","阅览桥","维护桥","灯室西门"]
var reads := 0
var stable := 0
var denied := 0
var toggles := 0


func _material() -> String:
	var text := ""
	for node: Label in app.ui._page.find_children("*","Label",true,false):
		if node.has_meta("help_text"):
			text += node.text
	return text


func _buttons() -> Array:
	var result := []
	if not is_instance_valid(app.ui._page):
		return result
	for b: Button in app.ui._page.find_children("*","Button",true,false):
		result.append(b.text)
	return result


func _bytes() -> Dictionary:
	var hashes := {}
	for path in DirAccess.get_files_at(folder):
		hashes[path] = FileAccess.get_sha256(folder+path)
	return hashes


func _deny(key: String) -> void:
	var before := [app.mode,app.ui._page,_focus(),_buttons(),_bytes()]
	_check(not BUTTON in _buttons(),key+"/hidden")
	app._decide("route_text")
	_check(before == [app.mode,app.ui._page,_focus(),_buttons(),_bytes()],key+"/reject delayed action")
	denied += 1


func _move(key: Key, pad_key: JoyButton, use_pad: bool) -> void:
	if use_pad:
		await _pad(pad_key)
	else:
		await _tap(key)


func _route(index: int, use_pad: bool, switch_video := false) -> void:
	var nameplate := "replay" if app.replaying else "main"
	var key := "%s/%d" % [nameplate,index]
	if not _check(app.mode==app.PLAY and app.chapter==index and not app._transient() and not app.practice,key+"/ready"):
		return
	_deny(key+"/playing")
	var settings: Dictionary = app.options.duplicate(true)
	var trace: Dictionary = app.mission.snapshot().duplicate(true)
	var saved: Dictionary = app.replay_checkpoint.duplicate(true)
	var start := _bytes()
	await _move(KEY_ESCAPE,JOY_BUTTON_START,use_pad)
	if not _check(app.mode==app.PAUSE and paused,key+"/paused"):
		return
	var position: Vector3 = app.player.global_position
	var seconds: float = app.playing_time
	_deny(key+"/pause")
	for step in 2:
		await _move(KEY_DOWN,JOY_BUTTON_DPAD_DOWN,use_pad)
	if not _check(_focus()=="操作说明",key+"/help focus"):
		return
	await _move(KEY_ENTER,JOY_BUTTON_A,use_pad)
	_layout(key+"/guide",2)
	_check(_buttons().size()==2 and _buttons()[1]==BUTTON and _focus().begins_with("返回"),key+"/default button")
	var help := _material()
	_check(help.contains("剧情模式") and not help.contains(Route.NOTE),key+"/base")
	await _move(KEY_RIGHT,JOY_BUTTON_DPAD_RIGHT,use_pad)
	if not _check(_focus()==BUTTON,key+"/route focus "+_focus()):
		return
	await _move(KEY_ENTER,JOY_BUTTON_A,use_pad)
	_layout(key+"/panel",1)
	_check(app.mode==app.DETAILS and paused and _focus().begins_with("返回操作说明"),key+"/leaf")
	_check(_material()==Route.page(index) and _material().contains(PLACES[index]),key+"/current")
	_check(app.ui._book_frame.get_global_rect().size.y<=app.ui._screen.size.y,key+"/compact height")
	for note: Label in app.ui._page.find_children("*","Label",true,false):
		if note.has_meta("help_text"):
			var area := note.get_global_rect()
			_check(Rect2(Vector2.ZERO,app.ui._screen.size).encloses(area),key+"/compact body")
	_check(app.ui._navigation._scroll.get_v_scroll_bar().max_value <= app.ui._navigation._scroll.size.y+1., key+"/body fully visible")
	for other in 5:
		if other!=index:
			_check(not _material().contains(PLACES[other]),key+"/no other chapter")
	_deny(key+"/leaf")
	await _tap(KEY_J)
	_check(_material()==Route.page(index) and paused,key+"/no log shortcut")
	_check(start==_bytes(),key+"/entry SHA")
	if switch_video:
		var ids := [_hash("checkpoint"),_hash("case_archive.v1")]
		for i in 2:
			await _tap(KEY_F11)
			_check(app.options.fullscreen==(settings.fullscreen if i else not settings.fullscreen),key+"/F11 toggled")
			_check(app.mode==app.DETAILS and _material()==Route.page(index) and paused,key+"/F11 preserved page")
			_check(ids==[_hash("checkpoint"),_hash("case_archive.v1")],key+"/F11 progress SHA")
			toggles += 1
		# An explicit F11 saves preferences as usual. Never classify this as
		# a write by the reader; restart the all-files comparison here.
		start = _bytes()
	await _settle(4)
	if index==4 and not switch_video:
		await _move(KEY_ENTER,JOY_BUTTON_A,use_pad)
	else:
		await _move(KEY_ESCAPE,JOY_BUTTON_B,use_pad)
	_check(app.mode==app.DETAILS and _material()==help and _focus().begins_with("返回"),key+"/parent restored")
	await _move(KEY_ESCAPE,JOY_BUTTON_B,use_pad)
	_check(app.mode==app.PAUSE and paused and _focus().begins_with("继续"),key+"/pause restored")
	_check(seconds==app.playing_time and app.player.global_position==position,key+"/no elapsed")
	_check(saved==app.replay_checkpoint and trace==app.mission.snapshot(),key+"/no game state")
	_check(app.options==settings,key+"/difficulty and controls stable")
	if _check(start==_bytes(),key+"/exit SHA"):
		stable += 1
	await _move(KEY_ESCAPE,JOY_BUTTON_B,use_pad)
	_check(app.mode==app.PLAY and not paused and not app.player.crouched,key+"/resumed")
	reads += 1
	print("ROUTE_READ ",key," pad=",use_pad," width=",root.size.x," stable_files=",start.size()," paused_s=",seconds)


func _exclude() -> void:
	_deny("home")
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	await _tap(KEY_ENTER)
	_check(app.mode==app.DETAILS and _buttons().size()==1,"home help unchanged")
	_deny("home_help")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_DOWN)
	await _tap(KEY_ENTER)
	_check(app.practice and app.mode==app.PLAY,"drill")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_DOWN)
	await _tap(KEY_DOWN)
	await _tap(KEY_ENTER)
	_check(app.mode==app.DETAILS and _buttons().size()==1,"drill help unchanged")
	_deny("practice_help")
	await _tap(KEY_ESCAPE)
	_check(app.mode==app.PAUSE,"drill back")
	app._home()
	await _settle()


func _first() -> void:
	await _tap(KEY_ENTER)
	await _settle()
	for index in 5:
		await _tap(KEY_J)
		_check(app.mode==app.DETAILS,"journal before route "+str(index))
		_deny("journal "+str(index))
		await _tap(KEY_ESCAPE)
		await _route(index,index%2==1)
		if errors:
			return
		for step in 11:
			if app.mode!=app.PLAY or app.chapter!=index:
				break
			if not _use(app.mission_status.target):
				return
			await _settle()
	_check(app.mode==app.END and app.archive.unlocked(),"earned archive")
	_deny("ending")
	await _tap(KEY_ESCAPE)
	main_signature = _hash("checkpoint")
	shelf_signature = _hash("case_archive.v1")
	baseline = app.checkpoint.duplicate(true)


func _again() -> void:
	for index in 5:
		if not await _open(index):
			return
		await _route(index,index%2==0)
		if errors:
			return
		if index==4:
			await _route(index,false,true)
			var prefs := _hash("preferences")
			_check(not prefs.is_empty(),"persisted synthetic preferences")
			await _route(index,true)
			_check(prefs==_hash("preferences"),"ordinary read on existing preferences")
		_intact("after playback "+str(index))
		await _tap(KEY_ESCAPE)
		for press in 5:
			await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
		_check(app.mode==app.DETAILS and _focus()=="取消","discard confirm")
		_deny("discard")
		await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		_check(app.mode==app.HOME and not app.replaying,"discard returned")


func _rooms() -> void:
	for index in range(1,5):
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
		_check(app.mode==app.RECORDS,"archive")
		for step in index:
			await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		if index>1:
			_deny("annex-card"+str(index))
			await _tap(KEY_ENTER)
		await _settle()
		if not _check(app.mode==app.PLAY and app._transient(),"optional room "+str(index)):
			return
		await _tap(KEY_ESCAPE)
		_deny("annex-pause"+str(index))
		if index==1:
			await _tap(KEY_DOWN)
			await _tap(KEY_DOWN)
			await _tap(KEY_ENTER)
			_check(app.mode==app.DETAILS,"ferry manual")
			_deny("ferry help")
		else:
			await _tap(KEY_DOWN)
			await _tap(KEY_ENTER)
			_deny("annex log"+str(index))
		app._home()
		await _settle()
		_intact("after optional "+str(index))


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_" % OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(),"isolated empty QA"):
		quit(3)
		return
	_check(Route.page(-1).is_empty() and Route.page(5).is_empty(),"bounds")
	for index in 5:
		var text := Route.page(index)
		_check(text.count("。")==3 and text.length()<90,"short")
		for forbidden in ["回铃","时码","密封","联锁操作","加压","结局","广播台","选择预案","胶片"]:
			_check(not text.contains(forbidden),"no spoilers "+forbidden)
	await _exclude()
	if not errors:
		await _first()
	if not errors:
		await _again()
	if not errors:
		await _rooms()
	_check(reads==12 and stable==12 and toggles==2 and denied>=56,"coverage")
	app._home()
	await app._drain_audio()
	print("ROUTE_TEXT checks=",checks," errors=",errors," rays=",rays," pages=",reads," stable=",stable," rejected=",denied," F11=",toggles)
	quit(1 if errors else 0)

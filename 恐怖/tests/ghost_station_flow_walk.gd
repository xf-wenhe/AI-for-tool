extends SceneTree
## Scope: integrated source with a pre-earned QA shelf. Not native export proof.
## Godot --headless --fixed-fps 60 --quit-after 96000 --script res://tests/ghost_station_flow_walk.gd
const Host := preload("res://scripts/game.gd")


class Run:
	extends "res://tests/ferry_walk.gd".FerryDriver
	const Flow := preload("res://scripts/ghost_station_flow.gd")
	const Site := preload("res://assets/world/ghost_station.gd")
	var original := {}
	var outcomes := []
	var _unit := 0
	var _uses := 0
	var _mouse_uses := 0
	var _dark := false
	var _sounded := 0


	func _phase(label: String, info: Dictionary = {}) -> void:
		if label=="failure":
			printerr("GHOST_FLOW_FAIL ",info," mode=",game.mode," focus=",_name())
		elif label=="ferry_baseline":
			print("GHOST_FLOW_BASELINE ",JSON.stringify(info.hashes))


	func _name() -> String:
		var b := get_viewport().gui_get_focus_owner()
		return b.text if b is Button else ""


	func _physics_process(_dt: float) -> void:
		if failed or not is_instance_valid(game) or game.mode!="play" or not game.ghost_station:
			return
		var p: Vector3 = game.player.global_position
		if _unit!=game.player.get_instance_id():
			if p.distance_to(Site.START)>.36:
				_fail("bad entry")
			_unit = game.player.get_instance_id()
			_prior = p
			game.player.footstep.connect(_footstep)
		var step := p.distance_to(_prior)
		_distance += step
		_peak = maxf(_peak,step)
		_prior = p
		if step>.118 or p.y<-.6 or p.y>6.2 or game.stalker or game.ferry or game.blindwell or game.echoing:
			_fail("area or movement invariant")


	func _fits(count: int) -> bool:
		var buttons: Array = game.ui._page.find_children("*","Button",true,false)
		if buttons.size()!=count:
			return _fail("menu count "+str(count))
		var rect := Rect2(Vector2.ZERO,game.ui._screen.size)
		var previous := Rect2()
		for button: Button in buttons:
			var b := button.get_global_rect()
			var font := button.get_theme_font("font")
			var width := font.get_string_size(button.text,HORIZONTAL_ALIGNMENT_LEFT,-1,button.get_theme_font_size("font_size")).x
			if not rect.encloses(b) or previous.intersects(b) or width+41.>button.size.x:
				return _fail("cropped or overlapping "+button.text)
			previous = b
		return true


	func _remap() -> bool:
		if not await _menu("设置与辅助功能"):
			return false
		for code in [KEY_UP,KEY_ENTER,KEY_DOWN,KEY_DOWN,KEY_ENTER,KEY_E,KEY_RIGHT,KEY_ENTER,KEY_DOWN,KEY_RIGHT,KEY_RIGHT,KEY_ENTER,KEY_ESCAPE]:
			await _tap(code)
		original = game.options.duplicate(true)
		return (game.mode=="home" and game.storage.preferences()==original and original.get("bindings",{}).get("use")==KEY_F) or _fail("remapping did not persist")


	func _board(index: int) -> bool:
		if game.mode=="archive":
			if not _fits(7) or not await _menu("空站群"):
				return false
		await get_tree().process_frame
		if game.mode!=Flow.CARD or not _fits(5):
			return _fail("card")
		await _tap(KEY_F11)
		if game.options!=original or not _unchanged("card"):
			return _fail("card leaked preferences")
		if not await _menu(Flow.WATCHES[index]+"巡站"):
			return false
		for frame in 6:
			await get_tree().physics_frame
		if game.mode!="play" or not game.ghost_station or game.level.stations.size()!=10 or Site.HUB_TARGET in game.level.stations:
			return _fail("not a standalone visit")
		if game.mission.watch!=index or not game.mission_status.readings.is_empty() or not game.mission.snapshot().is_empty():
			return _fail("previous scene bled through")
		return _unchanged("boarding")


	func _modal() -> bool:
		if not await _board(0):
			return false
		game._save()
		game._load_checkpoint()
		for action in ["record_replay","ferry","echo_manual","new","confirm_new","replay_5","blindwell","ghost_confirm_lamp","quit","archive"]:
			game._decide(action)
		game.mission.use("ghost_hub")
		game.mission.use("ghost_east")
		if game.mode!="play" or not game.mission_status.readings.is_empty() or not _unchanged("stale"):
			return _fail("stale action")
		await _tap(KEY_ESCAPE)
		if not await _menu("设置与辅助功能") or _visible("键盘设置"):
			return _fail("profile menu exposed")
		await _tap(KEY_LEFT)
		await _tap(KEY_F11)
		if original==game.options or not _unchanged("in-memory preferences"):
			return _fail("options were not transient")
		game._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await get_tree().process_frame
		if game.mode!="details" or _name()!="取消":
			return _fail("unsafe close")
		await _tap(KEY_ENTER)
		if game.mode!="pause" or not await _menu("重选班次") or _name()!="取消":
			return _fail("restart guard")
		await _tap(KEY_ESCAPE)
		if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
			return false
		return (game.mode=="archive" and not game.ghost_station and original==game.options and _unchanged("abandon")) or _fail("leaked options")


	func _target(id: String, mouse := false) -> bool:
		_action = id
		if _dark:
			_key(KEY_C,true)
		if not await _approach(id):
			return false
		if _dark:
			_key(KEY_C,true)
		while Time.get_ticks_msec()-game._last_input<207:
			OS.delay_msec(3)
			await get_tree().process_frame
		if not game.ui.gauge.prompt.begins_with("[ F ]") or game.player.target_id!=id or not game.mission.room.near(id,game.player.global_position):
			return _fail("ray or custom key label "+id)
		if mouse:
			for down in [true,false]:
				var event := InputEventMouseButton.new()
				event.button_index = MOUSE_BUTTON_LEFT
				event.pressed = down
				Input.parse_input_event(event)
				Input.flush_buffered_events()
				await get_tree().process_frame
			_mouse_uses+=1
		else:
			await _tap(KEY_F)
		_uses += 1
		return _unchanged("interaction "+id)


	func _hub() -> bool:
		if game.mission_status.target!=Site.HUB_TARGET:
			return _fail("bearing spoiled or no guide")
		for tick in 6250:
			await get_tree().physics_frame
			var p: Vector3 = game.player.global_position
			if game.mission.room.at_hub(p):
				_release()
				if _dark:
					_key(KEY_C,true)
				await get_tree().physics_frame
				return game.mission_status.target=="" or _fail("guide did not stop at hub")
			_steer(game.world.waypoint_for(p,Site.HUB_TARGET)-p,true)
		return _fail("no hub")


	func _walk(index: int) -> bool:
		var start := _distance
		_dark = index==1
		if not await _board(index):
			return false
		if _dark:
			await _tap(KEY_E)
			_key(KEY_C,true)
		var answer := ""
		for i in ([0,3,2,1] if _dark else [0,1,2,3]):
			var id: String = Site.SITES[i]
			if not await _target(id,i==2):
				return false
			var rows: Dictionary = game.mission_status.readings
			var entry: Dictionary = rows.get(id,{})
			if not Flow.valid_reading(entry) or game.player.light_on==_dark:
				return _fail("readback "+id)
			if game.mission.acoustic and game.mission.acoustic.voices.has(id):
				if not game.ui._caption.text.begins_with("〔"):
					return _fail("caption "+id)
				_sounded+=1
			if entry.reflection.size()==2:
				if answer!="":
					return _fail("multiple missing marks")
				answer=Site.BEARINGS[i]
			if i==0:
				await _tap(KEY_J)
				var t: float = game.playing_time
				var state: Dictionary = game.mission_status.duplicate(true)
				for n in 45:
					await get_tree().physics_frame
				if game.mode!="details" or not state.paused or state!=game.mission_status or t!=game.playing_time or not state.journal.contains(entry.caption):
					return _fail("journal not frozen")
				await _tap(KEY_ESCAPE)
		if answer.is_empty() or not await _hub():
			return _fail("missing reading")
		if not await _target(Site.BEARINGS[0]) or game.mission_status.bearing!="" or game.mission_status.readings.size()!=4:
			return _fail("wrong report destroyed data")
		if not await _target(answer) or game.mission_status.bearing!=answer:
			return _fail("correct report rejected")
		var alt: String = Site.ENDS[1-index]
		if not await _target(alt) or _name()!="先不决定" or game.mission_status.preview!=alt:
			return _fail("missing preview")
		game._decide(Flow.DECISIONS[index])
		if game.mode!="details" or game.mission.result!="":
			return _fail("unrelated confirm worked")
		await _tap(KEY_ESCAPE)
		if game.mode!="play" or game.mission_status.preview!="":
			return _fail("preview not cancelled")
		var end: String=Site.ENDS[index]
		if not await _target(end) or not await _menu("确认遮灯" if _dark else "确认留灯"):
			return false
		if game.mode!="ending" or game.mission.result!=end or not _unchanged("outcome "+end):
			return _fail("outcome mismatch")
		outcomes.append(end)
		print("GHOST_FLOW_ROUTE watch=",index," bearing=",answer," metres=",snappedf(_distance-start,.01)," result=",end)
		_release()
		if index==0:
			if not await _menu("重选班次") or game.mode!=Flow.CARD:
				return _fail("terminal retry")
		else:
			await _tap(KEY_ESCAPE)
			if game.mode!="archive":
				return _fail("exit to archive")
		return (game.options==original and _unchanged("offboard")) or _fail("settings not restored")


	func exercise(host) -> bool:
		game=host
		await get_tree().process_frame
		Flow.open(game)
		game._decide(Flow.START)
		if game.mode!="home" or not game.isolated or not _fingerprints().is_empty():
			return _fail("fresh archive guard")
		if not await _remap() or not await _unlock() or not await _modal():
			return false
		for i in 2:
			if not await _walk(i):
				return false
		if not await _menu("主菜单") or not await _menu("继续值班") or game.chapter!=0:
			return _fail("original continue")
		return not failed and _distance>950. and outcomes==Site.ENDS and _unchanged("continue")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if DisplayServer.get_name()!="headless" or not OS.get_cmdline_user_args().is_empty():
		quit(3)
		return
	root.size=Vector2i(800,450)
	root.content_scale_factor=1.25
	var app:=Host.new()
	app.isolated=true
	root.add_child(app)
	var walker:=Run.new()
	walker.process_mode=Node.PROCESS_MODE_ALWAYS
	walker.process_physics_priority=100
	root.add_child(walker)
	var ok:=await walker.exercise(app)
	walker._release()
	walker.set_physics_process(false)
	app._destroy_session()
	await app._drain_audio()
	print("GHOST_FLOW_SESSION pass=",ok," outcomes=",walker.outcomes," metres=",snappedf(walker._distance,.01)," peak=",snappedf(walker._peak,.0001)," uses=",walker._uses," mouse=",walker._mouse_uses," footsteps=",walker._footfalls," hashes=",walker._checks," captions=",walker._sounded)
	quit(0 if ok else 2)

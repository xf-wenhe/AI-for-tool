extends SceneTree
## Source only: use an earned model shelf in a fresh test PID after remapping
## F/E. Real play and menus use InputEvents, never pose/solution assignment.
## The separate --lightroom-after-clear runner tests the unseeded campaign.
const Host := preload("res://scripts/game.gd")


class Run:
	extends "res://tests/ghost_station_flow_walk.gd".Run
	const RoomFlow := preload("res://scripts/lightroom_flow.gd")
	var pad_uses := 0
	var cancels := 0
	var visits := 0
	var log_reads := 0
	var did_quit := false


	func _phase(label: String, info: Dictionary = {}) -> void:
		if label=="failure":
			printerr("ROOM_LIGHT_FAIL ",info," mode=",game.mode," focus=",_name()," status=",game.mission_status)
		elif label=="ferry_baseline":
			print("ROOM_LIGHT_BASELINE ",JSON.stringify(info.hashes))


	func _physics_process(_dt: float) -> void:
		if failed or not is_instance_valid(game) or game.mode!="play" or not game.lightroom:
			return
		var p: Vector3 = game.player.global_position
		if _unit!=game.player.get_instance_id():
			if p.distance_to(game.level.spawn)>.35:
				_fail("non-entry spawn")
			_unit = game.player.get_instance_id()
			visits+=1
			_prior = p
			game.player.footstep.connect(_footstep)
		var step := _prior.distance_to(p)
		_distance += step
		_peak = maxf(_peak,step)
		_prior = p
		if step>.125 or p.y<-.2 or p.y>.15 or game.stalker or game.echoing or game.ghost_station or game.ferry or game.blindwell:
			_fail("movement or session isolation")


	func _device(code: int, mouse := false) -> void:
		for state in [true,false]:
			var event
			if mouse:
				event = InputEventMouseButton.new()
			else:
				event = InputEventJoypadButton.new()
				event.device = 6
			event.button_index = code
			event.pressed = state
			Input.parse_input_event(event)
			Input.flush_buffered_events()
			await get_tree().process_frame


	func _enter() -> bool:
		if game.mode=="archive" and (not _fits(7) or not await _menu("留灯房")):
			return false
		for f in 6:
			await get_tree().physics_frame
		if game.mode!="play" or not game.lightroom or not game._transient() or game.options!=original:
			return _fail("incorrect admission or preferences")
		if not game.mission.snapshot().is_empty() or game.level.stations.size()!=4 or game.mission_status.turns!=[0,0,0]:
			return _fail("old room state leaked")
		return _unchanged("entered")


	func _modal() -> bool:
		for invalid in [[0,{},"lightroom_old"], [1,{},game.LIGHT_VISIT], [0,game.checkpoint,game.LIGHT_VISIT]]:
			game._queue_session(invalid[0],invalid[1],false,false,false,invalid[2])
			if game.mode!="archive" or game.session or not _unchanged("malformed choice"):
				return _fail("unsafe internal visit")
		if not await _enter():
			return false
		game._save()
		game._load_checkpoint()
		for action in ["record_replay","ferry","echo_manual","new","confirm_new","replay_5","blindwell","ghost_station","lightroom","shift_call","lightroom_start","light_open_shore","quit","archive","reload"]:
			game._decide(action)
		game.mission.use("light_plate_1")
		if game.mode!="play" or game.mission_status.turns!=[0,0,0] or not _unchanged("stale actions"):
			return _fail("stale action consumed")
		await _device(JOY_BUTTON_START)
		if game.mode!="pause" or not await _menu("设置与辅助功能") or _visible("键盘设置"):
			return _fail("temporary settings")
		await _tap(KEY_LEFT)
		var now: Dictionary = game.options.duplicate(true)
		game._notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
		await _tap(KEY_F11)
		await _device(JOY_BUTTON_B)
		if game.options!=now or game.mode!="settings":
			return _fail("background control")
		game._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
		await _tap(KEY_F11)
		if game.options.fullscreen==original.fullscreen or game.options.volume==original.volume or not _unchanged("temporary"):
			return _fail("settings and fullscreen")
		game._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await get_tree().process_frame
		if game.mode!="details" or _name()!="取消":
			return _fail("unsafe close")
		await _device(JOY_BUTTON_B)
		if game.mode!="pause" or not await _menu("重新入室") or _name()!="取消":
			return _fail("no restart guard")
		await _tap(KEY_ESCAPE)
		if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
			return false
		if game.mode!="archive" or game.lightroom or game.options!=original or not _unchanged("released"):
			return _fail("abandon")
		if not await _enter():
			return false
		await _device(JOY_BUTTON_BACK)
		await _device(JOY_BUTTON_B)
		game._controller_changed(6,false)
		await get_tree().process_frame
		if game.mode!="pause" or not await _menu("重新入室") or not await _menu("重新入室"):
			return _fail("controller removal restart")
		return true


	func _walk_to(id: String) -> bool:
		_action = id
		var p: Vector3 = game.level.probes[id]
		var t: Vector3 = game.level.targets[id]
		for tick in 620:
			await get_tree().physics_frame
			if game.mode!="play" or failed:
				return _fail("lost motion "+id)
			var gap: Vector3 = p-game.player.global_position
			if gap.length()>.25:
				_steer(gap,true)
			elif game.player.target_id==id and game.player.velocity.length()<.02:
				_release()
				await get_tree().physics_frame
				if game.player.target_id==id:
					return true
			else:
				_steer(t-game.player.camera.global_position,false)
		return _fail("no valid ray "+id+" "+str(game.player.global_position))


	func _press(id: String, how: String) -> bool:
		if not await _walk_to(id):
			return false
		while Time.get_ticks_msec()-game._last_input<207:
			OS.delay_msec(4)
			await get_tree().process_frame
		if game.player.target_id!=id or game.mode!="play":
			return _fail("stale ray")
		await _tap(KEY_HOME)
		if not game.ui.gauge.prompt.begins_with("[ F ]"):
			return _fail("missing rebound hint "+game.ui.gauge.prompt)
		match how:
			"mouse":
				await _device(MOUSE_BUTTON_LEFT,true)
				_mouse_uses+=1
			"pad":
				await _device(JOY_BUTTON_A)
				pad_uses+=1
			"alternate":
				await _tap(KEY_SPACE)
			_:
				await _tap(KEY_F)
		_uses+=1
		return _unchanged(id)


	func _logbook() -> bool:
		await _tap(KEY_TAB)
		var before: Dictionary = game.mission_status.duplicate(true)
		var time: float = game.playing_time
		if game.mode!="details" or not before.paused or not game.mission.work.suspended:
			return _fail("log freeze")
		if not before.journal.contains("第5行") or not before.journal.contains("门片") or not before.journal.contains("入口"):
			return _fail("missing nonvisual information")
		await _tap(KEY_END)
		if game.ui._navigation._scroll.scroll_vertical < 20:
			return _fail("log not scrollable")
		await _tap(KEY_F)
		if game.playing_time!=time or game.mission_status!=before:
			return _fail("read changed progress")
		await _tap(KEY_J)
		log_reads+=1
		return game.mode=="play" and not game.mission.work.suspended


	func _solve(ending: String) -> bool:
		if not await _enter():
			return false
		await _tap(KEY_E)
		if game.player.light_on or game.mission_status.turns!=[0,0,0]:
			return _fail("old primary not properly rebound")
		if not await _logbook():
			return false
		var handle: String = RoomFlow.HANDLE
		if ending=="shore":
			if not await _press(handle,"keyboard") or game.mode!="play" or game.mission_status.preview!="":
				return _fail("locked gate")
		var wanted := "岸门通" if ending=="shore" else "衣柜通"
		for n in 3:
			var id: String = RoomFlow.KNOBS[n]
			var turns := 0
			while not _aligned(n,wanted):
				if turns>=3:
					return _fail("no visible matching pins")
				var prev: int = game.mission_status.turns[n]
				if not await _press(id, ["pad","mouse","keyboard","alternate"][_uses%4]):
					return false
				if game.mission_status.turns[n]!=(prev+1)%4:
					return _fail("lost or doubled step")
				turns+=1
		if game.mission_status.target!=handle:
			return _fail("no route from clues")
		if not await _press(handle,"pad") or _name()!="先不决定" or game.mission_status.preview!=ending:
			return _fail("preview")
		game._decide("light_open_coat" if ending=="shore" else "light_open_shore")
		if game.mode!="details" or game.mission_status.result!="":
			return _fail("wrong exit confirmation")
		if ending=="shore":
			game._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
			await get_tree().process_frame
			game._decide("light_open_shore")
			if _name()!="取消" or game.mode!="details" or game.mission_status.preview!="":
				return _fail("stale door after close")
			await _tap(KEY_ESCAPE)
			await _tap(KEY_ESCAPE)
		else:
			await _device(JOY_BUTTON_B)
		cancels+=1
		if game.mode!="play" or game.mission_status.preview!="" or not await _press(handle,"mouse"):
			return _fail("cancel and retry")
		await _tap(KEY_J)
		cancels+=1
		if game.mode!="play" or game.mission_status.preview!="" or not await _press(handle,"alternate"):
			return _fail("log and retry")
		if not await _menu("确认开门") or game.mode!="ending" or game.mission_status.result!=ending:
			return _fail("did not finish")
		outcomes.append(ending)
		if ending=="shore":
			if not await _menu("再走一次") or game.mode!="play":
				return _fail("retry")
		else:
			await _tap(KEY_ESCAPE)
			if game.mode!="archive" or game.options!=original or game.lightroom:
				return _fail("release finale")
		return _unchanged(ending)


	func _aligned(n: int, goal: String) -> bool:
		var reading: String = game.mission.work.reading(n)
		return reading.contains("入口通") and reading.contains(goal) and game.mission_status.journal.contains(reading)


	func exercise(host) -> bool:
		game=host
		await get_tree().process_frame
		game._decide("lightroom")
		game._decide("lightroom_start")
		game._queue_session(0,{},false,false,false,game.LIGHT_VISIT)
		if game.mode!="home" or game.session or not game.isolated or not _fingerprints().is_empty():
			return _fail("fresh guard")
		if not await _remap() or not await _unlock() or not await _modal():
			return false
		if not await _solve("shore") or not await _solve("coat"):
			return false
		await _tap(KEY_ESCAPE)
		if not await _menu("继续值班") or game.chapter!=0 or not _unchanged("continue"):
			return _fail("resume main")
		await _tap(KEY_ESCAPE)
		if not await _menu("返回主菜单") or not await _menu("返回主菜单") or not await _menu("潮汐档案") or not await _enter():
			return false
		await _tap(KEY_F11)
		game._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
		await get_tree().process_frame
		if not await _menu("退出游戏"):
			return _fail("close from play")
		did_quit = game._close_pending and game.mode=="exiting" and not game.session and not game.lightroom
		return did_quit and game.options==original and _unchanged("quit") and pad_uses>0 and _mouse_uses>0 and _distance>25. and _footfalls>10


func _initialize() -> void:
	call_deferred("_launch")


func _launch() -> void:
	if DisplayServer.get_name()!="headless" or not OS.get_cmdline_user_args().is_empty():
		quit(3)
		return
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	var app := Host.new()
	app.isolated = true
	root.add_child(app)
	var walker := Run.new()
	walker.process_mode = Node.PROCESS_MODE_ALWAYS
	walker.process_physics_priority = 100
	root.add_child(walker)
	var ok := await walker.exercise(app)
	walker._release()
	walker.set_physics_process(false)
	print("ROOM_LIGHT_SESSION pass=",ok," results=",walker.outcomes," visits=",walker.visits,
		" metres=",snappedf(walker._distance,.01)," peak=",snappedf(walker._peak,.0001),
		" steps=",walker._footfalls," actions=",walker._uses," mouse=",walker._mouse_uses,
		" pad=",walker.pad_uses," journals=",walker.log_reads," cancelled=",walker.cancels,
		" hashes=",walker._checks," safe_quit=",walker.did_quit)
	if not app._close_pending:
		app._destroy_session()
		await app._drain_audio()
		quit(2)
	elif not ok:
		quit(2)
	# In the success path only the real confirmed close can end this process.

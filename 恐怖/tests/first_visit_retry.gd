extends SceneTree
## First encounter: take the wrong door, get caught, try a gentler continuation.
## Run with the official Godot 4.5.1 console executable and:
## --headless --audio-driver Dummy --fixed-fps 60 --quit-after 65000
## --main-pack <absolute StillwaterSignal.pck> --script <absolute path of this file>
## Uses stock shipped physics, menus, rays, AI and storage, with only a private QA
## slot. A keyboard walker supplies ordinary directional events for approach only.
## No actor placement, scene switching, progress injection, save editing or alert().

var app
var walk
var held := {}
var failures := 0
var checks := 0
var captions: Array[String] = []
var cues: Array[String] = []
var distance := 0.0
var peak_stride := 0.0
var prior_position := Vector3.INF
var prior_id := 0
var stage := "cold"
var last_interact := -1000

func _initialize() -> void:
	call_deferred("_run")

func _trace(label: String) -> void:
	var packet := {"stage":label,"mode":app.mode,"frame":Engine.get_physics_frames(),
		"metres":snappedf(distance,.01),"story":app.options.story_mode,"volume":app.options.volume}
	if is_instance_valid(app.player):
		packet.merge({"actor":app.stalker.status().mode,"cover":app.player.hidden_from_enemy,
			"ray":app.player.target_id,"beam":app.player.light_on,"time":snappedf(app.playing_time,.01),
			"prompt":app.ui.gauge.prompt,"caption":app.ui._caption.text,
			"position":str(app.player.global_position.snapped(Vector3.ONE*.01))})
	print("FIRST_VISIT ", JSON.stringify(packet))

func _require(ok: bool, reason: String) -> bool:
	checks += 1
	if not ok:
		failures += 1
		printerr("FIRST_VISIT_FAIL ",stage," ",reason)
		_trace(reason)
	return ok

func _observe() -> void:
	if not is_instance_valid(app) or app.mode!="play" or not is_instance_valid(app.player):
		return
	var now: Vector3=app.player.global_position
	if app.player.get_instance_id()!=prior_id:
		prior_id=app.player.get_instance_id()
		prior_position=now
	var stride := now.distance_to(prior_position)
	distance+=stride
	peak_stride=maxf(stride,peak_stride)
	prior_position=now

func _key(code: Key, down: bool) -> void:
	if held.get(code,false)==down:
		return
	held[code]=down
	var e:=InputEventKey.new()
	e.physical_keycode=code
	e.keycode=code
	e.pressed=down
	Input.parse_input_event(e)
	Input.flush_buffered_events()

func _frames(n: int) -> void:
	for _i in n:
		await physics_frame

func _tap(code: Key) -> void:
	if code==KEY_E:
		while Time.get_ticks_msec()-last_interact<216:
			OS.delay_msec(2)
			await process_frame
		last_interact=Time.get_ticks_msec()
	_key(code,true)
	await process_frame
	_key(code,false)
	await process_frame

func _select(label: String) -> bool:
	await process_frame
	var seen := []
	for _i in 25:
		var b=root.gui_get_focus_owner()
		if b is Button and b.text.contains(label) and b.is_visible_in_tree() and not b.disabled:
			await _tap(KEY_ENTER)
			return true
		seen.append(b.text if b is Button else str(b))
		await _tap(KEY_TAB)
	return _require(false,"unreachable menu: "+label+" focus="+str(seen))

func _start() -> bool:
	stage="title"
	if not _require(app.mode=="home" and app.checkpoint.is_empty() and app.isolated and
			app.storage.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()),"isolated profile"):
		return false
	if not await _select("设置与辅助功能"):
		return false
	if not _require(app.mode=="settings" and root.gui_get_focus_owner() is HSlider,"volume slider"):
		return false
	for _i in 85:
		if app.options.volume==0.0:
			break
		await _tap(KEY_LEFT)
	await _tap(KEY_ESCAPE)
	if not _require(app.mode=="home" and app.options.volume==0. and app.options.subtitles and
			not app.options.story_mode,"muted ordinary difficulty using original settings menu"):
		return false
	if not await _select("开始新故事"):
		return false
	await _frames(10)
	if not _require(app.mode=="play" and app.chapter==0 and not app.practice,"new story"):
		return false
	app.audio.caption.connect(func(line): captions.append(line))
	app.stalker.cue.connect(func(event): cues.append(event))
	_trace("fresh muted start")
	return true

func _cover(id: String, ordinary_start: bool) -> bool:
	stage="accidental-shelter" if ordinary_start else "retry-shelter"
	if not await walk._approach(id):
		return _require(false,"locker cannot be reached")
	var old: Dictionary=app.storage.checkpoint(5)
	var lamp: bool=app.player.light_on
	await _tap(KEY_E)
	await _frames(5)
	if not _require(app.player.hidden_from_enemy and not app.player.light_on and
			app.ui.gauge.prompt.contains("离开藏身处"),"prompt on genuine shelter entry"):
		return false
	await _tap(KEY_F)
	_key(KEY_W,true)
	await _frames(5)
	_key(KEY_W,false)
	if not _require(app.player.hidden_from_enemy and app.player.noise==0. and
			not app.player.light_on,"brief accidental movement must not exit or relight"):
		return false
	await _tap(KEY_J)
	var t: float=app.playing_time
	await _frames(72)
	if not _require(app.mode=="details" and paused and app.playing_time==t,"sheltered journal safety"):
		return false
	await _tap(KEY_J)
	await _frames(33)
	_trace(stage+" hidden")
	if ordinary_start:
		_key(KEY_S,true)
		await _frames(18)
		_key(KEY_S,false)
	else:
		await _tap(KEY_E)
	await _frames(6)
	_trace(stage+" exit")
	return _require(not app.player.hidden_from_enemy and app.player.light_on==lamp and
			not app.ui.gauge.prompt.contains("离开藏身处") and app.ui._message.text.contains("已离开") and
			old==app.storage.checkpoint(5),"stale shelter prompt, lamp or unwanted save")

func _take_shift() -> bool:
	if not await _cover("hide",true):
		return false
	stage="guided"
	if not _require(cues.is_empty() and app.stalker.status().mode=="dormant","false alarm before encounter"):
		return false
	for _i in 3:
		var destination: String=app.mission_status.target
		if not await walk._approach(destination):
			return _require(false,"guided approach")
		await _tap(KEY_E)
		if app.mode=="details":
			await _tap(KEY_ESCAPE)
		if not _require(app.mode=="play" and destination in app.storage.checkpoint(5).mission.completed,
				"real E must make a reusable checkpoint"):
			return false
	_trace("first live alert")
	return _require(app.stalker.status().mode!="dormant" and not app.options.story_mode,
			"ordinary encounter did not activate")

func _encounter() -> bool:
	# Walk out where the lighting is bright. No target placement/knowledge of
	# the patrol route is used; wait for a real cue rather than frame timing.
	for _i in 125:
		if app.stalker.status().mode in ["warning","chase"]:
			break
		walk._steer(Vector3.FORWARD,false)
		await physics_frame
		if absf(app.player.rotation.y)<.018:
			break
	walk._release()
	# On the second pass, head back through the common yard. Standing in
	# the doorway after an unalarmed reload need not attract any attention.
	var stop_z:=8.0 if stage=="reduce-pressure" else -11.8
	_key(KEY_SHIFT,true)
	_key(KEY_S,true)
	for _i in 480:
		if app.mode!="play" or app.player.global_position.z>=stop_z or app.stalker.status().mode in ["warning","chase"]:
			break
		await physics_frame
	_key(KEY_S,false)
	_key(KEY_SHIFT,false)
	for _i in 5400:
		if app.mode!="play" or app.stalker.status().mode in ["warning","chase"]:
			break
		await physics_frame
	await _frames(3)
	_trace("warning heard" if cues.has("chase") else "still no cue")
	return _require(app.mode=="play" and app.stalker.status().mode in ["warning","chase"] and
			cues.has("chase") and app.ui._caption.text.contains("追") and app.ui._caption_timer>0.0,
			"live warning must reach the muted player via visible caption; recent cues="+str(cues))

func _ordinary_loss() -> bool:
	stage="learn-by-mistake"
	var before: Dictionary=app.storage.checkpoint(5)
	if not await _encounter():
		return false
	await _tap(KEY_J)
	var frozen: Vector3=app.stalker.global_position
	var t: float=app.playing_time
	await _frames(180)
	if not _require(app.mode=="details" and paused and frozen==app.stalker.global_position and
			app.playing_time==t,"journal during warning advanced the simulation"):
		return false
	await _tap(KEY_ESCAPE)
	for _i in 960:
		if app.mode=="caught":
			break
		await physics_frame
	await process_frame
	_trace("ordinary loss after deliberate wait")
	var button=root.gui_get_focus_owner()
	if not _require(app.mode=="caught" and button is Button and button.text.contains("回到最近") and
			before==app.storage.checkpoint(5),"no clear retry or overwritten progress"):
		return false
	await _tap(KEY_ENTER)
	await _frames(12)
	var pose: Array=before.pose
	var recorded:=Vector3(pose[0],pose[1],pose[2])
	if not _require(app.mode=="play" and app.player.global_position.distance_to(recorded)<.1 and
			app.player.light_on==before.lamp and before==app.storage.checkpoint(5) and
			app.stalker.status().grace>5.5 and app.ui._caption.text.is_empty(),
			"retry must restore lamp, position, save and protection without stale chase caption"):
		return false
	cues.clear()
	app.stalker.cue.connect(func(event): cues.append(event))
	await _frames(474)
	_trace("retry without movement")
	if not _require(app.mode=="play" and not cues.has("chase") and app.ui.gauge.threat<.05,
			"repeat capture or false warning while deciding after retry"):
		return false
	await _tap(KEY_F)
	return _require(not app.player.light_on,"light key ignored after retry")

func _story_retry() -> bool:
	if not await _cover("hide_radio",false):
		return false
	stage="reduce-pressure"
	# Return to the same room rather than steering along an optimal path.
	if not await walk._approach("dock_radio"):
		return _require(false,"failed to return from the shelter")
	if not app.player.light_on:
		await _tap(KEY_F)
	if not await _encounter():
		return false
	await _tap(KEY_ESCAPE)
	var t: float=app.playing_time
	var frozen: Vector3=app.stalker.global_position
	if not await _select("设置与辅助功能") or not await _select("剧情模式"):
		return false
	await _tap(KEY_ESCAPE)
	await _frames(65)
	if not _require(app.mode=="pause" and app.options.story_mode and app.storage.preferences().story_mode
			and app.stalker.status().story and app.options.volume==0.0 and t==app.playing_time and
			frozen==app.stalker.global_position,"switching difficulty must be immediate but remain paused"):
		return false
	await _tap(KEY_ESCAPE)
	var reached:=false
	for _i in 1140:
		if app.mode!="play" or app.stalker.status().mode=="disengage":
			break
		if app.stalker.status().mode=="chase":
			reached=true
		await physics_frame
	await _frames(4)
	_trace("after changing difficulty")
	if not _require(reached and app.mode=="play" and cues.has("lost") and app.stalker.status().mode=="disengage",
			"recovered without a second death after switching difficulty"):
		return false
	await _tap(KEY_ESCAPE)
	if not await _select("返回主菜单"):
		return false
	await _tap(KEY_ESCAPE)
	if not _require(app.mode=="pause","cancel return from a scare should keep game paused"):
		return false
	if not await _select("返回主菜单") or not await _select("返回主菜单"):
		return false
	if not _require(app.mode=="home" and root.gui_get_focus_owner() is Button,"main menu after retry"):
		return false
	if not await _select("继续值班"):
		return false
	await _frames(9)
	_trace("continued after detour")
	return _require(app.mode=="play" and app.options.story_mode and app.stalker.status().story and
			not app.player.hidden_from_enemy and app.stalker.status().grace>5.5 and app.options.volume==0.0
			and distance>60. and peak_stride<.22,"resume after near miss lost controls or checkpoint")

func _run() -> void:
	if DisplayServer.get_name()!="headless" or AudioServer.get_driver_name()!="Dummy" or not OS.get_cmdline_user_args().is_empty():
		printerr("FIRST_VISIT_REFUSED headless / Dummy only")
		quit(2)
		return
	app=load("res://Main.tscn").instantiate()
	app.isolated=true
	root.add_child(app)
	await process_frame
	walk=load("res://scripts/walk_campaign.gd").new()
	walk.game=app
	root.add_child(walk)
	walk.set_physics_process(false) # keyboard helper only, never the player or world
	physics_frame.connect(_observe)
	var ok:=await _start()
	if ok:
		ok=await _take_shift()
	if ok:
		ok=await _ordinary_loss()
	if ok:
		ok=await _story_retry()
	physics_frame.disconnect(_observe)
	walk._release()
	for key in held.keys():
		_key(key,false)
	print("FIRST_VISIT_RESULT ",JSON.stringify({"ok":ok,"checks":checks,"failures":failures,
		"metres":distance,"max_stride":peak_stride,"captions":captions.size(),"cues":cues}))
	await app._drain_audio()
	quit(0 if ok and failures==0 else 1)

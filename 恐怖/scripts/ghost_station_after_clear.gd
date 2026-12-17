extends "res://scripts/ferry_after_clear.gd"
## Explicit headless QA only: --walk-campaign --ghost-after-clear
## No API writes to gameplay, optics, profile, settings, clock, controls
## or state. Complete a real campaign in the SAME isolated process.
## Answers come exclusively from the visible text on the journal's J page.
const SITES := ["ghost_south","ghost_east","ghost_north","ghost_west"]
const SIDES := ["南","东","北","西"]
const DRUMS := ["ghost_bearing_south","ghost_bearing_east","ghost_bearing_north","ghost_bearing_west"]
const LAMPS := ["ghost_keep","ghost_shade"]
const WORDS := ["留灯","遮灯"]
const WATCH := ["初更巡站","二更巡站","三更巡站","四更巡站"]
const HUB := "ghost_hub"
const SIGNS := ["雾环","主灯","双叉"]
var _actor := 0
var _prefs := {}
var _bindings := ""
var _watch := 0
var _quiet := false
var _attempt := 0
var _rereads := 0
var _wrong := 0
var _solution := ""
var _answers := {}
var _journals := 0
var _matched := 0
var _silent := 0
var _returned := 0
var _refused := 0
var _cancelled := 0
var _audio_bus := -1


func _physics_process(_delta: float) -> void:
	if failed or not is_instance_valid(game) or not game.get("ghost_station") or game.mode!="play":
		return
	var p: Vector3 = game.player.global_position
	if _actor!=game.player.get_instance_id():
		if p.distance_to(game.level.spawn)>.36:
			_fail("unexpected station spawn")
			return
		_actor = game.player.get_instance_id()
		_prior = p
		game.player.footstep.connect(_footstep)
		_attempt+=1
	var stride := _prior.distance_to(p)
	_prior=p
	_steps+=1
	_distance+=stride
	_peak=maxf(_peak,stride)
	if stride>.15:
		_fail("station displacement %.3f in one tick"%stride)
	if game.mission_status.get("target","") in DRUMS+LAMPS or game.player.hidden_from_enemy:
		_fail("spoiler target or hidden player")


func _events() -> String:
	# Include all currently assigned keyboard, controller axis, controller
	# button and mouse events, including fixed aliases and deadzones.
	var map := {}
	for action in InputMap.get_actions():
		if not str(action).begins_with("sw_") and action not in [&"ui_accept",&"ui_cancel"]:
			continue
		var entries := []
		for e in InputMap.action_get_events(action):
			var identity := [e.get_class(),e.device,e.as_text()]
			if e is InputEventKey:
				identity.append(e.physical_keycode)
			if e is InputEventJoypadMotion:
				identity.append_array([e.axis,e.axis_value])
			if e is InputEventJoypadButton or e is InputEventMouseButton:
				identity.append(e.button_index)
			entries.append(identity)
		map[str(action)]=[InputMap.action_get_deadzone(action),entries]
	if map.size()<16:
		return ""
	return JSON.stringify(map).sha256_text()


func _intact(note: String, restored := false) -> bool:
	if not _unchanged(note) or _bindings!=_events():
		return _fail("binding, profile or main changed at "+note)
	if restored and (game.options!=_prefs or AudioServer.is_bus_mute(_audio_bus)!=(_prefs.volume==0.)):
		return _fail("preferences or application bus not restored at "+note)
	return true


func _digest(stage: String) -> void:
	_phase(stage,{"hashes":_fingerprints(),"preferences":JSON.stringify(game.options).sha256_text(),
		"bindings":_events(),"checks":_checks,"entries":_attempt,"footfalls":_footfalls,
		"physics_ticks":_steps,"key_downs":_downs,"max_step":snappedf(_peak,.0001)})


func _baseline() -> bool:
	if DisplayServer.get_name()!="headless" or not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()):
		return _fail("new process-scoped headless test required")
	if game.mode!="ending" or game.chapter!=4 or game.practice or game.ferry or game.echoing or game.blindwell or game.ghost_station or game.replaying:
		return _fail("not a main ending")
	if not game.archive.unlocked() or "tower_exit" not in game.mission.snapshot().completed:
		return _fail("the main story was not finished")
	_records=_fingerprints()
	_primary=game.checkpoint.duplicate(true)
	_archive_seed=game.archive.chapter(5)
	_prefs=game.options.duplicate(true)
	_bindings=_events()
	_audio_bus=AudioServer.get_bus_index(game.audio._bus)
	if _bindings.is_empty() or _audio_bus<=0 or _primary.is_empty() or _archive_seed.is_empty():
		return _fail("missing parent state")
	if _primary.chapter!=4 or _primary.mission!=_archive_seed.mission or "tower_exit" in _primary.mission.completed:
		return _fail("missing genuine pre-confirm checkpoint")
	if not _records.has("checkpoint.0.json") or not _records.has("checkpoint.1.json"):
		return _fail("missing two checkpoint generations")
	var archive := false
	var settings := false
	for f in _records:
		archive=archive or f.begins_with("case_archive.v1.")
		settings=settings or f.begins_with("preferences.")
	if not archive or (_prefs.story_mode and not settings):
		return _fail("missing generated archive/settings records")
	_last_e=game._last_input
	_digest("ghost_baseline")
	return _intact("true ending",true) and await _menu("返回主菜单") and await _menu("潮汐档案")


func _focus() -> String:
	var item := get_viewport().gui_get_focus_owner()
	return item.text if item is Button and item.is_visible_in_tree() and not item.disabled else ""


func _page_text() -> String:
	var scroller = game.ui._navigation._scroll
	return scroller.get_child(0).text if is_instance_valid(scroller) else ""


func _card() -> bool:
	if game.mode=="archive":
		if not _focus().contains("重访章节"):
			return _fail("archive default changed")
		for name_ in ["背潮渡船","退影室","盲井回路","空站群"]:
			await _tap(KEY_RIGHT)
			if not _focus().contains(name_):
				return _fail("archive focus: "+name_+" saw "+_focus())
		await _tap(KEY_ENTER)
	if game.mode!="ghost_card" or game.session or game.ghost_station or not _focus().contains(WATCH[0]):
		return _fail("missing station card")
	await _tap(KEY_F11)
	if game.mode!="ghost_card" or not _intact("card F11",true):
		return false
	_phase("ghost_card",{"entry":_attempt+1,"focus":_focus(),"protected":true})
	return true


func _open_watch(index: int) -> bool:
	if not await _card():
		return false
	_watch=index
	_quiet=false
	_solution=""
	if not await _menu(WATCH[index]):
		return false
	await _wait_for_playable_arrival()
	for i in 6:
		await get_tree().physics_frame
	if game.mode!="play" or not game.ghost_station or game.stalker or game.practice or game.echoing or game.blindwell or game.ferry:
		return _fail("station was not independent")
	var s: Dictionary=game.mission.status()
	if s.target!=SITES[0] or s.paused or not s.readings.is_empty() or s.bearing!="" or s.preview!="" or game.mission.result!="":
		return _fail("a prior patrol leaked progress")
	if not game.mission.snapshot().is_empty() or game.mission.watch!=index or HUB in game.level.stations or HUB not in game.level.targets:
		return _fail("unexpected checkpoint, shift or hub type")
	for id in SITES+DRUMS+LAMPS:
		if id not in game.level.stations or id not in game.level.probes or id not in game.level.targets:
			return _fail("missing station "+id)
	_digest("ghost_entry")
	return _intact("arrival",true)


func _options_for_route(quiet: bool) -> bool:
	await _tap(KEY_ESCAPE)
	if game.mode!="pause" or not await _menu("设置与辅助功能") or game.mode!="settings" or _visible("键盘设置"):
		return _fail("not transient settings")
	if not get_viewport().gui_get_focus_owner() is HSlider:
		return _fail("volume is not first")
	if quiet:
		for tick in 101:
			if game.options.volume<=0.:
				break
			await _tap(KEY_LEFT)
	for n in 3:
		await _tap(KEY_DOWN)
	for n in 2:
		await _tap(KEY_LEFT if quiet else KEY_RIGHT)
	if quiet:
		for n in 2:
			await _tap(KEY_DOWN)
		if not _focus().contains("减少镜头晃动"):
			return _fail("temporary motion option")
		await _tap(KEY_ENTER)
		await _tap(KEY_DOWN)
		if not _focus().contains("高对比仪表"):
			return _fail("temporary contrast option")
		await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	if game.mode!="pause":
		return _fail("settings did not return to pause")
	await _tap(KEY_ESCAPE)
	if game.mode!="play" or game.mission_status.paused:
		return _fail("settings did not resume")
	if quiet:
		await _tap(KEY_F)
	_quiet=quiet
	var o: Dictionary=game.options
	if not o.subtitles or o.high_contrast!=quiet or o.reduced_motion!=quiet or (o.volume==0.)!=quiet or game.player.light_on==quiet:
		return _fail("brightness/contrast/mute route not applied")
	if (o.brightness<_prefs.brightness)!=quiet or o.brightness==_prefs.brightness or AudioServer.is_bus_mute(_audio_bus)!=quiet:
		return _fail("exposure or in-game audio bus mismatch")
	_phase("ghost_options",{"watch":_watch,"lamp":game.player.light_on,"brightness":o.brightness,"contrast":o.high_contrast,
		"still":o.reduced_motion,"volume":o.volume,"subtitles":o.subtitles,"muted":AudioServer.is_bus_mute(_audio_bus)})
	return _intact("temporary settings")


func _journal(infer := false) -> bool:
	_release()
	await _tap(KEY_J)
	await get_tree().process_frame
	if game.mode!="details" or not game.mission_status.paused:
		return _fail("journal did not pause")
	var body := _page_text()
	var s: Dictionary=game.mission.status()
	if not s.paused or s.objective not in body:
		return _fail("journal heading or state")
	var time: float=game.playing_time
	var pos: Vector3=game.player.global_position
	var scroller: ScrollContainer=game.ui._navigation._scroll
	var limit: int=ceili(scroller.get_v_scroll_bar().max_value-scroller.get_v_scroll_bar().page)
	if limit>3:
		await _tap(KEY_END)
		if scroller.scroll_vertical<limit-3:
			return _fail("journal lower rows clipped")
		await _tap(KEY_HOME)
	var decoded := {}
	var candidate := ""
	for row: String in body.split("\n\n"):
		var lines := row.split("\n")
		if lines.size()<3:
			continue
		for side in 4:
			if lines[0]!=SIDES[side]+"站":
				continue
			var id: String=SITES[side]
			if id in decoded or lines[1]!="塔上　雾环 · 主灯 · 双叉" or not lines[2].begins_with("倒影　"):
				return _fail("missing or ambiguous journal row "+id)
			var lower := lines[2].trim_prefix("倒影　").split(" · ",false)
			if lower.size() not in [2,3]:
				return _fail("unreadable lower register")
			var cursor := -1
			for glyph in lower:
				if SIGNS.find(glyph)<=cursor:
					return _fail("unknown or repeated symbol")
				cursor=SIGNS.find(glyph)
			decoded[id]=Array(lower)
			if lower.size()==2:
				if candidate!="":
					return _fail("ambiguous lower register")
				candidate=DRUMS[side]
	if decoded.size()!=s.readings.size():
		return _fail("unread stations disclosed or readings omitted")
	for id in decoded:
		if id not in s.readings or decoded[id]!=s.readings[id].reflection:
			return _fail("printed and on-screen measurements disagree")
	if infer:
		if decoded.size()!=4 or candidate=="" or (_solution!="" and _solution!=candidate):
			return _fail("no stable answer in four journal rows")
		_solution=candidate
	for frame in (200 if infer else 54):
		await get_tree().physics_frame
	if game.playing_time!=time or game.mission.status()!=s or pos!=game.player.global_position:
		return _fail("simulation moved during pause")
	_journals+=1
	_phase("ghost_journal",{"watch":_watch,"registers":decoded,"deduced":_solution,"timing_frozen":true})
	await _tap(KEY_ESCAPE)
	if game.mode!="play" or game.mission_status.paused:
		return _fail("journal did not close")
	return _intact("journal")


func _ray(length: float, omit: RID=RID()) -> Dictionary:
	var cam: Camera3D=game.player.camera
	var q := PhysicsRayQueryParameters3D.create(cam.global_position,cam.global_position-cam.global_basis.z*length)
	var excluded: Array[RID]=[game.player.get_rid()]
	if omit.is_valid():
		excluded.append(omit)
	q.exclude=excluded
	q.collide_with_areas=true
	return cam.get_world_3d().direct_space_state.intersect_ray(q)


func _trigger() -> bool:
	while Time.get_ticks_msec()-_last_e<210:
		OS.delay_msec(2)
		await get_tree().process_frame
	if game.mode!="play":
		return _fail("lost player before action")
	var before: int=game._last_input
	_last_e=Time.get_ticks_msec()
	await _tap(KEY_E)
	_actions+=1
	if game._last_input<=before:
		return _fail("physical E ignored")
	return _intact("E "+_action)


func _reject(occluded: bool) -> bool:
	# No synthetic collision. At spawn the south ruler is too far away. At
	# the right jamb the solid upright is in front of the same ruler. A
	# second read-only query proves what lies behind the first blocker.
	var site: Node3D=game.level.stations[SITES[0]]
	_action="occluded" if occluded else "too_far"
	if occluded and not await _via(Vector3(2.85,0,62.75)):
		return false
	var measured := false
	for frame in 315:
		await get_tree().physics_frame
		var front := _ray(game.player.REACH)
		if occluded and not front.is_empty() and front.collider==game.world._body:
			measured=_ray(game.player.REACH,front.rid).get("collider")==site
		elif not occluded and front.is_empty():
			measured=_ray(13.).get("collider")==site
		if measured and game.player.target_id=="":
			_release()
			break
		var point: Vector3=site.global_position+Vector3(1.012,1.35,0.) if occluded else game.level.targets[SITES[0]]
		if occluded:
			point.z+=.013*float((frame/34)%7-3)
		_steer(point-game.player.camera.global_position,false)
	if not measured or game.player.target_id!="" or occluded!=game.mission.room.near(SITES[0],game.player.global_position):
		return _fail("could not establish "+_action+" at "+str(game.player.global_position))
	var before: Dictionary=game.mission.status()
	if not await _trigger() or game.mission.status()!=before:
		return _fail("invalid E read a gauge")
	_refused+=1
	_phase("ghost_rejected",{"case":_action,"distance":snappedf(site.global_position.distance_to(game.player.global_position),.01),"station":SITES[0]})
	return true


func _contact(id: String) -> bool:
	_action=id
	_key(KEY_C,_quiet)
	if not await _approach(id):
		return false
	_key(KEY_C,_quiet)
	while Time.get_ticks_msec()-_last_e<210:
		OS.delay_msec(2)
		await get_tree().process_frame
	await get_tree().physics_frame
	var p: Vector3=game.player.global_position
	var visible := _ray(game.player.REACH)
	if game.mode!="play" or game.player.target_id!=id or visible.get("collider")!=game.level.stations[id] or not game.mission.room.near(id,p):
		return _fail("camera ray or distance failed: "+id)
	if game.player.light_on==_quiet or game.player.crouched!=_quiet:
		return _fail("posture at "+id)
	var gap: float=game.player.camera.global_position.distance_to(visible.position)
	if not await _trigger():
		return false
	_matched+=1
	_silent+=int(_quiet)
	_phase("ghost_use",{"watch":_watch,"contact":id,"range":snappedf(gap,.001),"low":_quiet,
		"readings":game.mission_status.readings.size(),"bearing":game.mission_status.bearing,"preview":game.mission_status.preview})
	return true


func _read_site(i: int) -> bool:
	var id: String=SITES[i]
	var previous: Dictionary=game.mission.status().readings
	if not await _contact(id):
		return false
	var found: Dictionary=game.mission_status.readings
	if game.mode!="play" or not found.has(id) or found.size()!=previous.size()+int(id not in previous):
		return _fail("station count "+id)
	for key in previous:
		if previous[key]!=found[key]:
			return _fail("reread changed previous observation")
	if id in previous:
		_rereads+=1
	var gauge: String=game.mission.room.gauges[id].text
	var caption: String=found[id].caption
	var ambience: String=game.ui._caption.text
	if gauge!=caption or caption not in game.ui._message.text or found[id].direct!=SIGNS:
		return _fail("meter and usable text disagree")
	if ambience.is_empty() or game.ui._caption_timer<=0.:
		return _fail("missing separate ambience caption")
	_phase("ghost_read",{"watch":_watch,"site":id,"reread":id in previous,"measurement":caption,"subtitle":ambience})
	return true


func _hub(full: bool) -> bool:
	_key(KEY_C,_quiet)
	if full and game.mission_status.target!=HUB:
		return _fail("four observations did not guide to neutral desk")
	for frame in 7800:
		await get_tree().physics_frame
		if failed or game.mode!="play":
			return _fail("no control on ramp")
		var p: Vector3=game.player.global_position
		if game.mission.room.at_hub(p):
			_release()
			for coast in 12:
				await get_tree().physics_frame
			if full and game.mission_status.target!="":
				return _fail("bearing, lamp or stale target at desk")
			_phase("ghost_hub",{"watch":_watch,"complete":full,"marker":game.mission_status.target})
			return true
		var marker: Vector3=game.world.waypoint_for(p,HUB)
		_steer(marker-p,true)
	return _fail("neutral compass failed")


func _report() -> bool:
	var prior: Dictionary=game.mission.status().readings
	if _solution not in DRUMS or _solution in _answers or prior.size()!=4:
		return _fail("station shifts do not have unique readable answers")
	# One wrong guess and a premature lamp, then check the visible rows again.
	var wrong: String=DRUMS[(DRUMS.find(_solution)+1)%4]
	for rejected in [wrong,LAMPS[1]]:
		if not await _contact(rejected):
			return false
		if game.mode!="play" or game.mission_status.bearing!="" or game.mission_status.preview!="" or game.mission_status.target!="" or game.mission_status.readings!=prior:
			return _fail("incorrect bearing or early lamp disclosed answer")
		if ("重报" if rejected==wrong else "报位") not in game.ui._message.text:
			return _fail("wrong report lacks corrective feedback")
	if not await _journal(true) or not await _contact(_solution):
		return false
	if game.mission_status.bearing!=_solution or game.mission_status.readings!=prior or game.mission_status.target!="":
		return _fail("could not recover from wrong report")
	_wrong+=1
	_answers[_solution]=_watch
	_phase("ghost_report",{"watch":_watch,"incorrect":wrong,"correct":_solution,"retained":prior.size()})
	return true


func _decide_lamp(choice: int) -> bool:
	var rejected: String=LAMPS[1-choice]
	var final_id: String=LAMPS[choice]
	if not await _contact(rejected):
		return false
	if game.mode!="details" or _focus()!="先不决定" or game.mission_status.preview!=rejected or game.mission.result!="":
		return _fail("preview must not auto-confirm")
	var frozen: Dictionary=game.mission.status()
	for frame in 30:
		await get_tree().physics_frame
	if frozen!=game.mission.status() or not frozen.paused:
		return _fail("preview advanced")
	await _tap(KEY_ENTER if _quiet else KEY_ESCAPE)
	if game.mode!="play" or game.mission_status.preview!="" or game.mission.result!="" or game.mission_status.bearing!=_solution:
		return _fail("stale lamp after cancelling")
	_cancelled+=1
	if not await _contact(final_id):
		return false
	if game.mode!="details" or _focus()!="先不决定" or game.mission_status.preview!=final_id:
		return _fail("second lamp incorrect")
	if not await _menu("确认"+WORDS[choice]):
		return false
	if game.mode!="ending" or game.mission.result!=final_id or not _visible("重选班次") or "主线和档案未改变" not in _page_text():
		return _fail("uncommitted or incorrect station ending")
	_endings.append(final_id)
	return _intact("confirmed station ending")


func _released(mode: String) -> bool:
	await get_tree().process_frame
	if game.mode!=mode or game.ghost_station or game.session or game.player or game.mission:
		return _fail("stale room on return to "+mode)
	if not _intact("session cleanup",true):
		return false
	_returned+=1
	_digest("ghost_released")
	return true


func _abandon() -> bool:
	if not await _open_watch(0) or not await _reject(false) or not await _reject(true):
		return false
	if not await _read_site(0) or not await _journal() or not await _hub(false):
		return false
	if not await _contact(DRUMS[0]) or game.mission_status.bearing!="" or "四站" not in game.ui._message.text:
		return _fail("early bearing accepted")
	if not await _options_for_route(true):
		return false
	var current: Dictionary=game.mission.status().readings
	await _tap(KEY_ESCAPE)
	for label in ["重选班次","返回潮汐档案"]:
		if not await _menu(label) or game.mode!="details" or _focus()!="取消":
			return _fail("cancel is not first: "+label)
		await _tap(KEY_ENTER)
		if game.mode!="pause" or game.mission_status.readings!=current or not _intact("cancel return"):
			return _fail("cancel did not preserve patrol")
	if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
		return false
	return await _released("archive")


func _patrol(index: int) -> bool:
	if not await _open_watch(index) or not await _options_for_route(index%2==1):
		return false
	var start := _distance
	var count := _actions
	var order := [0,3,2,1] if _quiet else [0,1,2,3]
	for i in order:
		if not await _read_site(i):
			return false
		if i==0 and (not await _read_site(i) or not await _journal()):
			return false
		if i==2:
			var readings: Dictionary=game.mission.status().readings
			await _tap(KEY_ESCAPE)
			var t: float=game.playing_time
			for frame in 90:
				await get_tree().physics_frame
			if game.mode!="pause" or game.playing_time!=t or game.mission_status.readings!=readings:
				return _fail("mid-route pause")
			await _tap(KEY_ESCAPE)
	if not await _journal(true) or not await _hub(true) or not await _report():
		return false
	if not await _decide_lamp(int(index in [1,2])):
		return false
	var length := _distance-start
	if length<470. or _actions-count!=10:
		return _fail("incomplete circuit")
	_phase("ghost_end",{"watch":index,"correct":_solution,"order":order,"quiet":_quiet,"result":game.mission.result,
		"walk":snappedf(length,.01),"physical_keys":_actions-count,"first_cancelled":true})
	if index in [0,2]:
		if not await _menu("重选班次"):
			return false
		return await _released("ghost_card")
	if index==1:
		await _tap(KEY_ESCAPE)
	elif not await _menu("返回潮汐档案"):
		return false
	return await _released("archive")


func _audit() -> bool:
	if not await _baseline() or not await _abandon():
		return false
	for index in 4:
		if not await _patrol(index):
			return false
	if _attempt!=5 or _returned!=5 or _matched!=42 or _refused!=2 or _rereads!=4 or _journals!=13 or _wrong!=4 or _silent!=20 or _cancelled!=4:
		return _fail("station action or lifecycle coverage")
	if _actions!=44 or _answers.size()!=4 or _distance<1950. or _footfalls<780 or _endings!=[LAMPS[0],LAMPS[1],LAMPS[1],LAMPS[0]]:
		return _fail("missing patrol proof")
	await _tap(KEY_ESCAPE)
	if game.mode!="home" or not await _menu("继续值班"):
		return _fail("cannot resume parent")
	await _wait_for_playable_arrival()
	for frame in 10:
		await get_tree().physics_frame
	if game.mode!="play" or game.chapter!=4 or game.ghost_station or game.mission.snapshot()!=_primary.mission or game.player.light_on!=_primary.lamp:
		return _fail("parent checkpoint changed")
	if not _intact("continued parent",true):
		return false
	_digest("ghost_return")
	return true


func verify(application) -> bool:
	game=application
	process_mode=Node.PROCESS_MODE_ALWAYS
	process_physics_priority=100
	_start_ms=Time.get_ticks_msec()
	var ok := await _audit()
	_release()
	set_physics_process(false)
	if ok and not failed:
		print("STILLWATER_GHOST_AFTER_CLEAR_OK shifts=4 entries=%d returns=%d metres=%.2f max_step=%.4f actions=%d rays=%d silent=%d blocked=%d recoveries=%d cancelled=%d journals=%d steps=%d integrity=%d" %
			[_attempt,_returned,_distance,_peak,_actions,_matched,_silent,_refused,_wrong,_cancelled,_journals,_footfalls,_checks])
	return ok and not failed


class Tour:
	extends "res://scripts/walk_campaign.gd"

	func _menu(label: String) -> bool:
		# Follow the actual branch of neighbours, including the setting
		# sliders. Do not override the focus owner or emit a button signal.
		for i in 18:
			await get_tree().process_frame
			var button := get_viewport().gui_get_focus_owner()
			if button is Button and button.is_visible_in_tree() and not button.disabled and button.text.contains(label):
				await _tap(KEY_ENTER)
				return true
			await _tap(KEY_DOWN)
		return _fail("campaign menu "+label)


func _ordinary() -> bool:
	return false


func from_fresh(app) -> bool:
	game=app
	process_mode=Node.PROCESS_MODE_ALWAYS
	if DisplayServer.get_name()!="headless" or not app.isolated or not app.storage.directory.begins_with("user://qa/session_%d_"%OS.get_process_id()):
		return _fail("station diagnostic needs an isolated new headless process")
	if app.archive.unlocked() or not _fingerprints().is_empty() or not app.checkpoint.is_empty():
		return _fail("profile is not empty before the campaign")
	var campaign := Tour.new()
	campaign.process_mode=Node.PROCESS_MODE_ALWAYS
	campaign.process_physics_priority=100
	get_tree().root.add_child(campaign)
	campaign.game=app
	campaign.normal=_ordinary()
	campaign._start_ms=Time.get_ticks_msec()
	var ok := await campaign._play()
	campaign._release()
	campaign.set_physics_process(false)
	if not ok or campaign.failed:
		return false
	return await verify(app)


func run(application) -> void:
	var args := OS.get_cmdline_user_args()
	if not application._walk_campaign or args!=PackedStringArray(["--walk-campaign","--ghost-after-clear"]):
		get_tree().quit(2)
		return
	var ok := await from_fresh(application)
	await application._drain_audio()
	if ok:
		print("STILLWATER_WALK_OK route=guide difficulty=story")
	get_tree().quit(0 if ok else 2)

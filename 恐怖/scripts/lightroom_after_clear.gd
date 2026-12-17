extends "res://scripts/ghost_station_after_clear.gd"
## Headless-only, fresh profile, --walk-campaign --lightroom-after-clear.
## Reuse the unseeded five-chapter keyboard tour, profile identity, settings
## and input checks. Neither the answer tuples nor any save data are supplied.
const RoomFlow := preload("res://scripts/lightroom_flow.gd")
const Plates := preload("res://scripts/lightroom_glass.gd")
const ACTION_IDS := ["light_plate_0","light_plate_1","light_plate_2","light_handle"]
var _route := ""
var _engravings := []
var _shown := []
var _revised := 0


func _physics_process(_delta: float) -> void:
	if failed or not is_instance_valid(game) or not game.get("lightroom") or game.mode!="play":
		return
	var p: Vector3 = game.player.global_position
	if _actor!=game.player.get_instance_id():
		if p.distance_to(game.level.spawn)>.34:
			_fail("unexpected room spawn")
			return
		_actor=game.player.get_instance_id()
		_prior=p
		game.player.footstep.connect(_footstep)
		_attempt+=1
	var stride := _prior.distance_to(p)
	_prior=p
	_steps+=1
	_distance+=stride
	_peak=maxf(_peak,stride)
	if stride>.15 or game.player.hidden_from_enemy:
		_fail("discontinuous travel in room: %.4f"%stride)


func _phase(stage: String, extra: Dictionary = {}) -> void:
	if stage=="ghost_options":
		extra.erase("watch")
		stage="lightroom_options"
	extra["visit"]=_attempt
	super._phase(stage,extra)


func _digest(stage: String) -> void:
	# The common main-finale verifier calls _digest before leaving the tower.
	if stage=="ghost_baseline":
		stage="lightroom_baseline"
	_phase(stage,{"hashes":_fingerprints(),"preferences":JSON.stringify(game.options).sha256_text(),
		"bindings":_events(),"route":_route,"steps":_footfalls,"rays":_matched,
		"journals":_journals,"peak":snappedf(_peak,.0001),"cancelled":_cancelled,
		"checks":_checks,"endings":_endings,"key_downs":_downs,"physics_ticks":_steps})


func _enter_room(route:String) -> bool:
	_route=route
	_quiet=false
	_engravings.clear()
	if game.mode!="archive" or not _focus().contains("重访章节"):
		return _fail("not the unlocked archive")
	if not await _menu("留灯房"):
		return false
	await _wait_for_playable_arrival()
	for frame in 8:
		await get_tree().physics_frame
	if game.mode!="play" or not game.lightroom or game.ghost_station or game.practice or game.replaying or game.stalker or game.ferry or game.echoing or game.blindwell:
		return _fail("not a separate optical room")
	var s:Dictionary=game.mission.status()
	if s.turns!=[0,0,0] or s.paused or s.preview!="" or s.result!="" or not game.mission.snapshot().is_empty():
		return _fail("nonempty optical visit")
	if game.level.stations.keys()!=ACTION_IDS or _attempt!=_returned+1 or not _intact("room entry",true):
		return _fail("entry points or parent state")
	_digest("lightroom_entry")
	return await _options_for_route(route!="shore")


func _go(place:Vector3) -> bool:
	for frame in 610:
		await get_tree().physics_frame
		if game.mode!="play" or failed:
			return _fail("walk interrupted")
		var delta:Vector3=place-game.player.global_position
		delta.y=0.
		if delta.length()<.22:
			_release()
			for stop in 10:
				await get_tree().physics_frame
			return place.distance_to(game.player.global_position)<.42 or _fail("coast overshoot")
		_steer(delta,true)
	return _fail("aisle blocked before "+str(place))


func _face(pos:Vector3) -> bool:
	for frame in 245:
		await get_tree().physics_frame
		var delta:Vector3=pos-game.player.camera.global_position
		if delta.normalized().dot(-game.player.camera.global_basis.z)>.99925:
			_release()
			for extra in 3:
				await get_tree().physics_frame
			return true
		_steer(delta,false)
	return _fail("cannot aim at "+str(pos))


func _physical(id:String) -> bool:
	_action=id
	if not await _face(game.level.targets[id]):
		return false
	while Time.get_ticks_msec()-_last_e<210:
		OS.delay_msec(2)
		await get_tree().process_frame
	var hit := _ray(game.player.REACH)
	if game.mode!="play" or game.player.target_id!=id or hit.get("collider")!=game.level.stations[id]:
		return _fail("real camera did not reach "+id)
	var gap:float=game.player.camera.global_position.distance_to(hit.position)
	if gap<=0. or gap>=game.player.REACH or game.player.light_on==_quiet:
		return _fail("interaction range/beam")
	var before:Array=game.mission_status.turns.duplicate()
	if not await _trigger():
		return false
	var n:=RoomFlow.KNOBS.find(id)
	if n>=0:
		before[n]=(before[n]+1)%4
	if game.mission_status.turns!=before:
		return _fail("one key should rotate one quarter of one wheel")
	_matched+=1
	_silent+=int(_quiet)
	_phase("lightroom_use",{"contact":id,"range":snappedf(gap,.001),"quiet":_quiet,"turns":before,"preview":game.mission_status.preview})
	return true


func _read_book() -> bool:
	_release()
	await _tap(KEY_J)
	await get_tree().process_frame
	if game.mode!="details" or not game.mission_status.paused:
		return _fail("glass journal did not pause")
	var text := _page_text()
	var s:Dictionary=game.mission.status()
	var time:float=game.playing_time
	var feet:Vector3=game.player.global_position
	if s.objective not in text or not s.paused or Plates.RULES[2] not in text:
		return _fail("missing instruction or journal title")
	var scroller:ScrollContainer=game.ui._navigation._scroll
	var limit:int=ceili(scroller.get_v_scroll_bar().max_value-scroller.get_v_scroll_bar().page)
	if limit>3:
		await _tap(KEY_END)
		if scroller.scroll_vertical<limit-3:
			return _fail("end of journal inaccessible")
		await _tap(KEY_HOME)
	# Only use the human-readable transcript for deciding when to stop.
	# Each dial must physically show the same three independent readings.
	var lines:=text.split("\n")
	_engravings.clear()
	var bright:=0
	for n in 3:
		var row:=""
		for raw in lines:
			if raw.begins_with(Plates.NAMES[n]+"  刻缺朝"):
				row=raw
				break
		var metal:String=game.mission.room.dials[n].text
		if metal.is_empty() or not row.ends_with(metal):
			return _fail("physical and text-only readings disagree")
		var registers:=[]
		for glyph in Plates.MOUTHS:
			if row.contains(glyph+"通")==row.contains(glyph+"挡"):
				return _fail("ambiguous pair")
			registers.append(row.contains(glyph+"通"))
		_engravings.append(registers)
	for y in 5:
		var found:=false
		for line in lines:
			if not line.begins_with("第%d行："%(y+1)):
				continue
			found=true
			var columns:=line.get_slice("：",1)
			for x in 5:
				var visible:=columns.contains(str(x+1))
				if visible!=game.mission.room.soles[y*5+x].visible:
					return _fail("written footprints differ from wall")
				bright+=int(visible)
		if not found:
			return _fail("missing footprint row")
	for frame in 24:
		await get_tree().physics_frame
	if game.playing_time!=time or feet!=game.player.global_position or game.mission.status()!=s:
		return _fail("journal advanced the visit")
	_journals+=1
	_phase("lightroom_journal",{"registers":_engravings,"rows":5,"apertures":bright,"timing_frozen":true})
	await _tap(KEY_ESCAPE)
	if game.mode!="play" or game.mission_status.paused:
		return _fail("reading did not return to play")
	return _intact("glass log")


func _stand_at_gate() -> bool:
	if not await _go(Vector3(2.25,0.,-4.04)):
		return false
	return await _go(game.level.probes[RoomFlow.HANDLE])


func _inspect(destination:String) -> bool:
	var room=game.mission.room
	if not await _go(room.VIEW) or not await _face(room.WALL):
		return false
	var total := 0
	var eye:Vector3=game.player.camera.global_position
	for spot in 25:
		var cell:Vector3=room.cell(spot)
		var query:=PhysicsRayQueryParameters3D.create(eye,cell,1)
		query.exclude=[game.player.get_rid()]
		var front:Dictionary=game.player.get_world_3d().direct_space_state.intersect_ray(query)
		if not front.is_empty() and absf(front.position.z-cell.z)>.20:
			return _fail("sight blocked at wall cell "+str(spot))
		if not game.player.camera.is_position_in_frustum(cell):
			return _fail("wall out of frame")
		total+=int(room.soles[spot].visible)
	if total!=7 or game.mission_status.target!=RoomFlow.HANDLE:
		return _fail("finished path not acknowledged")
	_shown.append(destination)
	_phase("lightroom_projection",{"destination":destination,"sight":25,"apertures":total,"quiet":_quiet})
	return true


func _solve(destination:String) -> bool:
	if not await _go(Vector3(2.25,0.,game.player.global_position.z)):
		return false
	var outlet:=1 if destination=="shore" else 2
	if not await _read_book():
		return false
	for n in 3:
		var id:String=RoomFlow.KNOBS[n]
		if not await _go(game.level.probes[id]):
			return false
		for step in 3:
			if _engravings[n][0] and _engravings[n][outlet]:
				break
			if not await _physical(id) or not await _read_book():
				return false
		if not (_engravings[n][0] and _engravings[n][outlet]):
			return _fail("pin pair not attainable")
	return await _inspect(destination)


func _open_door(destination:String,commit:bool) -> bool:
	if not await _physical(RoomFlow.HANDLE):
		return false
	var stamp: Array=game.mission_status.turns.duplicate()
	if game.mode!="details" or not game.mission_status.paused or game.mission_status.preview!=destination or _focus()!="先不决定":
		return _fail("no safe door preview")
	if Plates.PREVIEW[destination][1] not in _page_text():
		return _fail("missing human preview")
	if not commit:
		await _tap(KEY_ESCAPE if _quiet else KEY_ENTER)
		if game.mode!="play" or game.mission_status.preview!="" or not game.mission_status.result.is_empty() or game.mission_status.turns!=stamp:
			return _fail("preview change leaked")
		_cancelled+=1
		return _intact("cancel preview")
	if not await _menu("确认开门"):
		return false
	if game.mode!="ending" or game.mission.status().result!=destination or Plates.ENDINGS[destination][1] not in _page_text():
		return _fail("wrong room finale")
	_endings.append(destination)
	_phase("lightroom_ending",{"destination":destination,"title":Plates.ENDINGS[destination][0],"quiet":_quiet})
	return await _menu("返回潮汐档案")


func _back_at_archive() -> bool:
	await get_tree().process_frame
	if game.mode!="archive" or game.lightroom or game.session or game.player or game.mission or not _intact("archive",true):
		return _fail("room leaked after return")
	_returned+=1
	_digest("lightroom_return")
	return true


func _leave_test() -> bool:
	if not await _enter_room("abandon"):
		return false
	var handle:String=RoomFlow.HANDLE
	if not await _face(game.level.targets[handle]):
		return false
	if game.player.target_id!="" or not _ray(game.player.REACH).is_empty() or _ray(16.).get("collider")!=game.level.stations[handle]:
		return _fail("door distance control")
	var before:Dictionary=game.mission.status()
	if not await _trigger() or game.mission.status()!=before:
		return _fail("distant door answered")
	_refused+=1
	if not await _stand_at_gate() or not await _physical(handle):
		return false
	if game.mode!="play" or game.mission_status.preview!="" or game.mission_status.turns!=before.turns:
		return _fail("unfinished path opened")
	_refused+=1
	if not await _go(Vector3(2.25,0.,-4.04)) or not await _go(game.level.probes[RoomFlow.KNOBS[2]]):
		return false
	if not await _physical(RoomFlow.KNOBS[2]) or not await _read_book():
		return false
	var stamp: Array=game.mission_status.turns.duplicate()
	await _tap(KEY_ESCAPE)
	for label in ["重新入室","返回潮汐档案"]:
		if not await _menu(label) or game.mode!="details" or _focus()!="取消":
			return _fail("cancel not default")
		await _tap(KEY_ENTER)
		if game.mode!="pause" or game.mission_status.turns!=stamp or not _intact("cancel leave"):
			return _fail("cancel erased glass")
	if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
		return false
	return await _back_at_archive()


func _finish_visit(destination:String) -> bool:
	if not await _enter_room(destination) or not await _solve("shore") or not await _stand_at_gate() or not await _open_door("shore",false):
		return false
	if destination=="coat":
		if not await _solve("coat") or not await _stand_at_gate():
			return false
		_revised+=1
	if not await _open_door(destination,true):
		return false
	return await _back_at_archive()


func _audit() -> bool:
	if not await _baseline() or not await _leave_test():
		return false
	for ending in ["shore","coat"]:
		if not await _finish_visit(ending):
			return false
	if _attempt!=3 or _returned!=3 or _endings!=["shore","coat"] or _shown!=["shore","shore","coat"] or _revised!=1:
		return _fail("missing room visit")
	if _cancelled!=2 or _refused!=2 or _matched<20 or _actions!=_matched+1 or _journals<17 or _distance<45. or _silent<13:
		return _fail("incomplete optics coverage")
	await _tap(KEY_ESCAPE)
	if game.mode!="home" or not await _menu("继续值班"):
		return _fail("resume parent")
	await _wait_for_playable_arrival()
	for frame in 10:
		await get_tree().physics_frame
	if game.mode!="play" or game.chapter!=4 or game.lightroom or game.mission.snapshot()!=_primary.mission or game.player.light_on!=_primary.lamp:
		return _fail("main did not resume")
	if not _intact("original tower",true):
		return false
	_route="tower"
	_digest("lightroom_complete")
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
		print("STILLWATER_LIGHTROOM_AFTER_CLEAR_OK routes=3 endings=2 metres=%.2f max_step=%.4f actions=%d rays=%d silent=%d blocked=%d cancelled=%d journals=%d steps=%d integrity=%d" %
			[_distance,_peak,_actions,_matched,_silent,_refused,_cancelled,_journals,_footfalls,_checks])
	return ok and not failed


func run(application) -> void:
	var args := OS.get_cmdline_user_args()
	if not application._walk_campaign or args!=PackedStringArray(["--walk-campaign","--lightroom-after-clear"]):
		get_tree().quit(2)
		return
	var ok := await from_fresh(application)
	await application._drain_audio()
	if ok:
		print("STILLWATER_WALK_OK route=guide difficulty=story")
	get_tree().quit(0 if ok else 2)

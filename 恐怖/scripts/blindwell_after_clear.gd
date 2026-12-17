extends "res://scripts/echo_after_clear.gd"
## Optional verifier for --walk-campaign --blindwell-after-clear. Reuse only
## isolated archive checks, real key steering and modal navigation. The parent
## must already have walked to the main ending in the same process.
const M:=preload("res://scripts/blindwell_circuit.gd")
const UPPER_W:=Vector3(-9.5,5.4,11.75)
const UPPER_E:=Vector3(9.5,5.4,11.75)
const LOWER_W:=Vector3(-9.5,0,-12)
const LOWER_E:=Vector3(9.5,0,-12)
const MID:=Vector3(0,0,-12)
var rays:=0
var trip_count:=0
var low:=INF
var high:=-INF

func _physics_process(_dt: float) -> void:
	if failed or not is_instance_valid(game) or game.mode!="play" or not game.blindwell:
		return
	var p: Vector3=game.player.global_position
	if actor!=game.player.get_instance_id():
		if game.level.spawn.distance_to(p)>.36:
			_fail("wrong spawn")
		actor=game.player.get_instance_id()
		_prior=p
		game.player.footstep.connect(_footstep)
	var stride:=_prior.distance_to(p)
	_distance+=stride
	_prior=p
	_peak=maxf(_peak,stride)
	low=minf(low,p.y)
	high=maxf(high,p.y)
	_steps+=1
	if stride>.25 or p.y<-.5 or p.y>5.74:
		_fail("unexpected displacement")
	if not game.mission.snapshot().is_empty() or game.stalker or game.ferry or game.echoing:
		_fail("other runtime active")

func _station(id: String) -> bool:
	_action=id
	if not await _via(game.level.probes[id]):
		return false
	for i in 500:
		await get_tree().physics_frame
		if failed or game.mode!="play":
			return _fail("not playing at "+id)
		if game.player.target_id!=id or game.player.velocity.length()>.025:
			_steer(game.level.targets[id]-game.player.camera.global_position,false)
			continue
		_release()
		if Time.get_ticks_msec()-game._last_input<208:
			OS.delay_msec(3)
			continue
		var old: Dictionary=game.mission_status.duplicate(true)
		var page: bool=id in M.TERMINALS or (id in M.DESKS and old.pressure<2)
		await _tap(KEY_E)
		_actions+=1
		if page:
			if game.mode!="details" or not game.mission_status.paused:
				return _fail("missing review "+id)
			if id in M.DESKS:
				await _tap(KEY_ESCAPE)
		elif game.mission_status.ports==old.ports:
			return _fail("tap failed "+id)
		for gate in game.world.gates:
			var door: StaticBody3D=game.world.gates[gate]
			var at:=door.position+Vector3.UP*1.45
			var query:=PhysicsRayQueryParameters3D.create(at+Vector3.BACK*.5,at-Vector3.BACK*.5)
			var hit:=door.get_world_3d().direct_space_state.intersect_ray(query)
			var open: bool=gate in game.mission_status.gates
			if hit.is_empty()!=open or door.visible==open:
				return _fail("gate mismatch "+gate)
			rays+=1
		return _unchanged(id)
	return _fail("no ray to "+id)

func _steps_to(path: Array) -> bool:
	for point in path:
		if point is String:
			if not await _station(point):
				return false
		elif not await _via(point):
			return false
	return true

func _well() -> bool:
	if game.mode=="archive":
		if _focus_label()!="重访章节" or not await _menu("盲井回路"):
			return _fail("missing archive route")
	if game.mode!="well_card" or _focus_label()!="接通井口":
		return _fail("blind well card")
	if not await _menu("接通井口") or not await _arrive():
		return false
	if game.mission.sound.voices.size()!=5 or not game.mission.sound.voices.bed.playing:
		return _fail("room voices missing")
	if not game.blindwell or game.audio._echo_room or game.mission_status.ports!=[0,0,0,0]:
		return _fail("dirty entry")
	return _unchanged("arrival")

func _return_test() -> bool:
	if not await _well():
		return false
	if not _state_guard():
		return false
	await _tap(KEY_ESCAPE)
	if not await _menu("设置与辅助功能") or _visible("键盘按键"):
		return _fail("unexpected settings")
	await _tap(KEY_LEFT)
	await _tap(KEY_F11)
	if game.options==prefs:
		return _fail("temporary options never changed")
	if not await _from_options():
		return false
	if game.mode!="pause" or not await _menu("重新下井") or _focus_label()!="取消":
		return _fail("restart not guarded")
	await _tap(KEY_ESCAPE)
	if not await _menu("返回潮汐档案") or not await _menu("返回潮汐档案"):
		return false
	if game.mode!="archive" or game.blindwell or game.options!=prefs:
		return _fail("temporary state leaked")
	return _unchanged("abandoned")

func _pass(id: String) -> bool:
	if not await _well() or not await _via(UPPER_W):
		return false
	var start:=_distance
	for i in 145:
		await get_tree().physics_frame
		_steer(Vector3.FORWARD,true)
	_release()
	if absf(game.player.global_position.y-5.4)>.07:
		return _fail("fell at gate")
	if game.player.global_position.z<8.72 or game.player.global_position.z>9.15:
		return _fail("did not touch closed west gate")
	if not await _steps_to([UPPER_W,M.INDEX,M.A,M.B]):
		return false
	if game.mission_status.gates!=[M.WEST]:
		return _fail("expected only west route")
	# Deliberately descend with crossed feeds. Recover a double failure
	# downstairs, return via the only live slope, then open its opposite.
	if not await _steps_to([UPPER_W,LOWER_W,M.C,LOWER_W,LOWER_E,M.D]):
		return false
	if game.mission_status.pressure!=2 or game.mission_status.target!=M.TRACE:
		return _fail("wrong-floor fuse")
	trip_count+=1
	await _tap(KEY_J)
	var phase: Dictionary=game.mission_status.duplicate(true)
	var t: float=game.playing_time
	for i in 70:
		await get_tree().physics_frame
	if game.mode!="details" or game.mission_status!=phase or game.playing_time!=t:
		return _fail("journal advances")
	await _tap(KEY_ESCAPE)
	if not await _steps_to([LOWER_E,MID,M.TRACE,M.TRACE,MID,LOWER_W,UPPER_W,M.B]):
		return false
	if game.mission_status.terminal!=M.SIX or game.mission_status.memos!=3:
		return _fail("evidence or route lost")
	if not await _steps_to([UPPER_E,LOWER_E]):
		return false
	var x: float=-4.
	if id==M.SEVEN:
		x=4.
		if not await _steps_to([M.D,LOWER_E,LOWER_W,M.C,LOWER_W]):
			return false
		if game.mission_status.terminal!=M.SEVEN:
			return _fail("swapped outlets did not swap physical doors")
	if not await _steps_to([Vector3(x,0,-12),Vector3(x,0,-20),id]):
		return false
	if _focus_label()!="先不接通":
		return _fail("accidental commit possible")
	await _tap(KEY_ENTER)
	if game.mode!="play" or not await _station(id) or not await _menu("确认送出"):
		return _fail("cancel was not reversible")
	if game.mode!="ending" or game.mission_status.ending!=id or game.player.global_position.z>-21.:
		return _fail("no physical ending")
	var cue: String="shore" if id==M.SIX else "relief"
	if not game.mission.sound.voices[cue].playing or game.mission.sound.voices.bed.playing:
		return _fail("incorrect closing cue")
	branches+=1
	_phase("blindwell_end",{"last":id,"metres":snappedf(_distance-start,.01),"rays":rays})
	var old=game.mission.relay
	if id==M.SIX:
		if not await _menu("重新下井") or game.mode!="well_card":
			return _fail("restart card")
	else:
		await _tap(KEY_ESCAPE)
		if game.mode!="archive":
			return _fail("did not return")
	if old.status().active or game.blindwell or game.options!=prefs:
		return _fail("retained session")
	return _unchanged("post ending")

func _verify() -> bool:
	if not await _prepare_profile() or not await _return_test():
		return false
	for id in M.TERMINALS:
		if not await _pass(id):
			return false
	await _tap(KEY_ESCAPE)
	if not await _menu("继续值班") or not await _arrive():
		return false
	if game.chapter!=_primary.chapter or game.mission.snapshot()!=_primary.mission or game.options!=prefs:
		return _fail("campaign did not resume")
	return _unchanged("resume") and branches==2 and trip_count==2 and rays>=80 and low<.1 and high>=5.4 and _distance>290.

func _state_guard() -> bool:
	return _unchanged("room ready")


func _from_options() -> bool:
	await _tap(KEY_ESCAPE)
	return game.mode=="pause"


func verify(application) -> bool:
	game=application
	process_mode=Node.PROCESS_MODE_ALWAYS
	process_physics_priority=100
	_start_ms=Time.get_ticks_msec()
	var ok:=await _verify()
	_release()
	set_physics_process(false)
	if ok and not failed:
		_phase("blindwell_return",{"hashes":_fingerprints(),"steps":_footfalls,"branches":branches,
			"rays":rays,"height":[low,high],"checks":_checks,"peak":snappedf(_peak,.001)})
		print("STILLWATER_BLINDWELL_AFTER_CLEAR_OK doors=",branches," distance=",snappedf(_distance,.01),
			" peak=",snappedf(_peak,.001)," E=",_actions," rays=",rays," steps=",_footfalls," integrity=",_checks)
	return ok and not failed

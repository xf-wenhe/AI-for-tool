extends SceneTree
## Standalone 60 Hz course + real controller foot contact simulation.
## No campaign checkpoint is touched. No OS input is injected.
const WorldScene := preload("res://scripts/world.gd")
const Keeper := preload("res://scripts/player.gd")
const Crossing := preload("res://assets/world/reprise.gd")
const DT := 1.0/60.0
var kit: Node3D
var walker: CharacterBody3D
var bridge
var errors := 0
var alarms := 0
var cues := {}
var touched := 0
var metres := 0.0


func _initialize() -> void:
	call_deferred("_run")


func _check(passed: bool,line: String) -> void:
	if not passed:
		errors+=1
		printerr("BRIDGE FAIL ",line," p=",walker.position," phase=",bridge.phase," n=",bridge.count)


func _run() -> void:
	Keeper.install_inputs()
	kit = WorldScene.new()
	root.add_child(kit)
	kit.prepare_kit()
	kit.slab(-39,-35,-12,22,0,"iron")
	kit.slab(-19,19,-12,22,0,"grate")
	bridge = Crossing.new()
	bridge.build(kit)
	kit._batch()
	walker = Keeper.new()
	root.add_child(walker)
	walker.set_physics_process(false)
	walker.footstep.connect(_footstep)
	await physics_frame
	await physics_frame
	_validate_rules()
	# 1. Ordinary walking over unmasked copper: one alarm; no reward.
	_reset(false)
	_go(Vector3(-24.5,0,1.5))
	_check(alarms==1 and bridge.phase==Crossing.Run.SPOILED,"audible unmasked walk")
	_check(not bridge.guard("pump_trace").is_empty(),"premature playback")
	_go(Vector3(-24.5,0,-1.02))
	_scan("hide_reprise")
	walker.set_cover(true)
	_stop(31)
	_check(walker.hidden_from_enemy,"real hide logic")
	walker.set_cover(false)
	_go(Vector3(-24.5,0,1.5))
	_go(Vector3(-18.55,0,1.5))
	_check(bridge.phase==Crossing.Run.ARMED and alarms==1,"east reset and alarm dedupe")
	# 2. Same run, crouched all the way. The first, middle and last plate
	# must all have emitted a real low-intensity step; no manual success flag.
	_go(Vector3(-36.31,0,1.5),true)
	_scan("pump_trace")
	_check(bridge.phase==Crossing.Run.LISTENABLE and bridge.count==3 and alarms==1,"quiet recovery")
	_check(bridge.guard("pump_trace").is_empty(),"playback enabled")
	bridge.sync({"completed":["pump_trace"]})
	_check(bridge.phase==Crossing.Run.RECORDED and bridge.guard("pump_trace").is_empty(),"record persistence")
	# 3. Walk during the masked beats on three plates without crouching.
	_reset(true)
	_go(Vector3(-24.3,0,1.5))
	_wait_for_next_beat()
	_go(Vector3(-29.7,0,1.5))
	_wait_for_next_beat()
	_go(Vector3(-36.31,0,1.5))
	_check(bridge.phase==Crossing.Run.LISTENABLE and alarms==0,"timed ordinary walk")
	_check(cues.get("machinery",0)>=2 and cues.get("latch",0)>=2,"distinct safe / unsafe sounds")
	# 4. Sprinting is too loud even with machines running.
	_reset(true)
	_go(Vector3(-36.31,0,1.5),false,true)
	_check(alarms==1 and bridge.guard("pump_trace")!="","sprint and leaving")
	# 5. Walking above the bridge, and the established route at x=-14,
	# cannot arm or fail the side activity.
	_reset(false)
	for i in 120:
		var p := Vector3(-18.0-i*0.15,6.6,1.5)
		bridge.tick(DT,p)
		_consume(bridge.step(p,1.0))
		p = Vector3(-14.0,0,-11.0+i*0.2)
		bridge.tick(DT,p)
		_consume(bridge.step(p,1.0))
	_check(bridge.phase==Crossing.Run.OUTSIDE and alarms==0,"nearby primary path isolation")
	print("BRIDGE contacts=",touched," real_distance=",snappedf(metres,0.1)," errors=",errors)
	_release()
	walker.free()
	kit.free()
	quit(0 if errors==0 else 1)


func _validate_rules() -> void:
	var m = Crossing.new()
	m.sync({"machinery":true})
	_check(not m.guard("pump_trace").is_empty() and m.guard("pump_exit").is_empty(),"specific guard only")
	m.tick(0.0,Vector3(-18.61,0,1.5))
	m.tick(2.49,Vector3(-21.5,0,1.5))
	m.step(Vector3(-21.5,0,1.5),0.43)
	m.step(Vector3(-21.6,0,1.5),0.43)
	_check(m.count==1,"repeat footprint does not stack")
	m.tick(0.02,Vector3(-24.3,0,1.5))
	_check(not m.safe_beat(),"safe window ends")
	m.step(Vector3(-27,0,1.5),0.10)
	_check(m.count==2,"crouch in gap")
	m.tick(0.01,Vector3(-32.5,0,1.5))
	var alarm: Dictionary = m.step(Vector3(-32.5,0,1.5),0.43)
	_check(alarm.get("alert",false) and m.phase==Crossing.Run.SPOILED,"late third plate audible")
	m.tick(0.01,Vector3(-18.6,0,1.5))
	_check(m.count==0 and m.phase==Crossing.Run.ARMED,"return clears partial")
	m.tick(0.01,Vector3(-27,0,1.5))
	m.step(Vector3(-27,0,1.5),0.10)
	m.step(Vector3(-32.5,0,1.5),0.10)
	m.tick(0.01,Vector3(-34.44,0,1.5))
	_check(not m.guard("pump_trace").is_empty(),"skipping first plate")
	m.tick(0.01,Vector3(-14,0,-8))
	_check(m.phase==Crossing.Run.OUTSIDE and m.count==0,"abandon")
	m.tick(1.0,Vector3(-36.4,0,1.5))
	_check(not m.guard("pump_trace").is_empty(),"west wall bypass")
	m.sync({"completed":["pump_trace"]})
	_check(m.guard("pump_trace").is_empty(),"cold restore")


func _reset(power: bool) -> void:
	_release()
	bridge.sync({"completed":["pump_trace"]})
	bridge.sync({"completed":[],"machinery":false})
	bridge.sync({"machinery":power})
	alarms = 0
	cues.clear()
	walker.place(Vector3(-18.52,0.042,1.5),PI/2,0)
	_stop(4)


func _consume(result: Dictionary) -> void:
	if result.get("alert",false):
		alarms+=1
	var cue: String = result.get("cue","")
	if not cue.is_empty():
		cues[cue]=int(cues.get(cue,0))+1


func _footstep(weight: float) -> void:
	touched+=1
	_consume(bridge.step(walker.position,weight))


func _tick() -> void:
	var p := walker.position
	walker._physics_process(DT)
	metres += p.distance_to(walker.position)
	_consume(bridge.tick(DT,walker.position))


func _release() -> void:
	for action in ["sw_forward","sw_crouch","sw_sprint"]:
		Input.action_release(action)


func _stop(ticks: int) -> void:
	_release()
	for i in ticks:
		_tick()


func _go(p: Vector3,crouch := false,run := false) -> void:
	var delta := p-walker.position
	walker.rotation.y = atan2(-delta.x,-delta.z)
	if crouch:
		Input.action_press("sw_crouch")
	if run:
		Input.action_press("sw_sprint")
	Input.action_press("sw_forward")
	for tick in 1200:
		var dist := Vector2(walker.position.x-p.x,walker.position.z-p.z).length()
		if dist < (0.81 if run else (0.13 if crouch else 0.31)):
			break
		_tick()
	_stop(20)
	_check(walker.position.distance_to(p)<0.37,"walk to %s" % p)


func _wait_for_next_beat() -> void:
	for i in 420:
		if bridge.safe_beat() and bridge.clock<0.08:
			return
		_tick()
	_check(false,"re-enter machinery window")


func _scan(id: String) -> void:
	walker.camera.look_at(kit.targets[id],Vector3.UP)
	walker.scan()
	_check(walker.target_id==id,"ray "+id)


extends SceneTree
## Synthetic arena for the optional in-game sound only. No audio device/input capture.
const Listener := preload("res://scripts/stalker.gd")
const Watch := preload("res://scripts/stalker_watch.gd")
const Keeper := preload("res://scripts/player.gd")
const LOOP := [Vector3.ZERO,Vector3(0,0,22),Vector3(22,0,22),Vector3(22,0,0)]
const MARK := Vector3(0,0,-13)
var keeper: Keeper
var actor: Listener
var wall: StaticBody3D
var places: Array[Vector3] = []
var noises: Array[String] = []
var caught := 0
var checks := 0
var failures := 0
var attempts := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, reason: String) -> bool:
	checks += 1
	if not ok:
		failures += 1
		if failures < 18:
			printerr("SHIFT_RULES_FAIL ",reason," ",actor.status())
	return ok


func _box(center: Vector3, size: Vector3) -> StaticBody3D:
	var body := StaticBody3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	var shell := CollisionShape3D.new()
	shell.shape = shape
	body.position = center
	body.add_child(shell)
	root.add_child(body)
	return body


func _stage_keeper(feet: Vector3) -> void:
	keeper.set_cover(false)
	keeper.place(feet+Vector3.UP*.02,0.)
	keeper.velocity=Vector3.DOWN*2.
	keeper.move_and_slide()
	keeper.velocity=Vector3.ZERO
	keeper.set_beam(false,false)
	keeper.noise=0.
	_check(keeper.is_on_floor() and feet.distance_to(keeper.position)<.022,"feet fixture")


func _start(chapter: int, story:=false, mimic:=true) -> void:
	wall.collision_layer = 0
	_stage_keeper(Vector3(0,0,-30))
	actor.configure({"deep_watch":true,"story_mode":story,"imitations":mimic})
	actor.setup(keeper,LOOP,chapter)
	actor.position=Vector3.ZERO
	actor.rotation.y=PI
	actor._index=1
	# Pin only the patrol's idle delay so distances remain exact until a cue.
	actor._linger=12.
	places.clear()
	noises.clear()
	caught=0


func _ready_at(feet: Vector3) -> void:
	for tick in 395:
		actor._physics_process(1./60.)
	_stage_keeper(feet)
	actor._physics_process(1./60.)


func _trial(tag: String, hz: int, expected: bool) -> void:
	var chapter := 3 if tag in ["pump","cooled","running"] else 2 if tag in ["floor","fault"] else 1
	_start(chapter,tag=="story",tag!="muted mimic")
	var target := MARK
	match tag:
		"cooled": actor.sync_state({"machinery":true,"cooled":true})
		"running": actor.sync_state({"machinery":true})
		"wall": wall.collision_layer=1
		"floor": target=Vector3(5,5,-13)
		"rescue":
			actor.sync_state({"rescued":true})
			target=Vector3(0,0,-15.5)
		"fault":
			actor.sync_state({"archive_fault":true})
			target=Vector3(0,0,-19.)
		"far": target=Vector3(0,0,-25.)
	_ready_at(target)
	var at:=keeper.position
	if not _check(actor.arm_shift_call(),"arm "+tag):
		return
	attempts+=1
	_check(not actor.arm_shift_call() and actor.shift_call_spent and actor.shift_call_block()=="pending","double press")
	_stage_keeper(Vector3(8,0,-30))
	if tag=="cover": keeper.set_cover(true)
	var dt:=1./hz
	for i in 4*hz-1:
		actor._physics_process(dt)
	_check(places.is_empty() and actor.shift_call_left>0. and actor.shift_call_left<dt*1.1,"silent through penultimate tick "+tag)
	var old:=actor.status().memory as Vector3
	var real_alarm:=Vector3(8.,0.,-8.)
	match tag:
		"sight":
			_stage_keeper(Vector3(0,0,4))
			keeper.set_beam(true,false)
		"heard":
			_stage_keeper(Vector3(4,0,-3))
			keeper.noise=1.
		"alarm": actor.alert(real_alarm)
		"warning": actor._set_mode(Listener.Mode.WARNING)
		"chase": actor._set_mode(Listener.Mode.CHASE)
		"retire": actor._set_mode(Listener.Mode.DISENGAGE)
		"protection": actor._grace=1.
		"fresh":
			actor._last=real_alarm
			actor._set_mode(Listener.Mode.INVESTIGATE)
		"search": actor._set_mode(Listener.Mode.SEARCH)
	var prior:=actor.position
	actor._physics_process(dt)
	_check(places.size()==1 and places[0].is_equal_approx(at+Vector3.UP*.75),"source is not live player "+tag)
	_check(not actor.arm_shift_call() and actor.shift_call_left==0 and actor.shift_call_block()=="spent","consumed "+tag)
	_check(prior.distance_to(actor.position)<=.1101,"never warp "+tag)
	var result:=actor.status()
	if expected:
		_check(result.mode=="investigate" and result.memory.is_equal_approx(at),"heard local call "+tag)
		_check(not result.visible and not result.heard and result.focus==0.0 and caught==0,"no false sensory report "+tag)
		_check(noises==["listen"] and actor._memory._tape.is_empty(),"no fake imitation")
		var last:=actor.position
		var maximum:=0.
		for i in hz*9:
			actor._physics_process(dt)
			maximum=maxf(maximum,actor.position.distance_to(last))
			last=actor.position
			if actor.status().mode=="search":
				break
		_check(actor.status().mode=="search" and at.distance_to(last)<1.55 and maximum<=.1101,"normal approach "+tag)
		_check(caught==0 and not noises.has("chase") and places.size()==1,"no forced contact "+tag)
	else:
		_check(not result.memory.is_equal_approx(at),"false attraction "+tag)
		match tag:
			"sight","heard":
				_check(result.memory.is_equal_approx(keeper.position) and (result.visible if tag=="sight" else result.heard),"live evidence "+tag)
			"alarm","fresh":
				_check(result.mode=="investigate" and result.memory==real_alarm,"preserve alarm")
			"chase","warning","retire":
				_check(result.mode==("disengage" if tag=="retire" else tag) and result.memory==old,"existing state "+tag)
			_:
				_check(result.mode=="patrol" and result.memory==old and noises.is_empty(),"filtered "+tag)
		for i in hz:
			actor._physics_process(dt)
		_check(places.size()==1 and not actor.status().memory.is_equal_approx(at),"no delayed retry "+tag)
	actor.reset_patrol()
	_check(actor.shift_call_spent and not actor.arm_shift_call(),"no refund on patrol reset")


func _unavailable() -> void:
	_start(0)
	_check(actor.shift_call_block()=="dormant" and not actor.arm_shift_call(),"quiet dock")
	actor.sync_state({"completed":["dock_radio","dock_log"],"quiet_dock":true})
	_check(not actor.arm_shift_call(),"quiet handoff")
	_start(1)
	_check(actor.shift_call_block()=="entry" and not actor.arm_shift_call(),"grace")
	_ready_at(MARK)
	keeper.set_cover(true)
	_check(actor.shift_call_block()=="cover" and not actor.arm_shift_call(),"locker")
	keeper.set_cover(false)
	keeper.place(Vector3(0,4,-13),0.)
	keeper.move_and_slide()
	_check(actor.shift_call_block()=="floor" and not actor.arm_shift_call(),"unsupported")
	_stage_keeper(MARK)
	for mode in [Listener.Mode.WARNING,Listener.Mode.CHASE,Listener.Mode.DISENGAGE,Listener.Mode.CAUGHT]:
		actor._set_mode(mode)
		_check(actor.shift_call_block()=="busy" and not actor.arm_shift_call(),"locked posture")
	actor._set_mode(Listener.Mode.PATROL)
	actor.alert(Vector3.ZERO)
	_check(not actor.arm_shift_call() and not actor.shift_call_spent,"pending alarm did not consume")
	_start(1)
	_ready_at(MARK)
	_check(actor.arm_shift_call(),"cross-chapter setup")
	_start(2)
	for i in 280:
		actor._physics_process(1./60.)
	_check(not actor.shift_call_spent and actor.shift_call_left==0. and places.is_empty(),"new chapter canceled")


func _run() -> void:
	if DisplayServer.get_name()!="headless":
		quit(2)
		return
	Keeper.install_inputs()
	_box(Vector3(0,-.25,0),Vector3(100,.5,100))
	_box(Vector3(5,4.8,-13),Vector3(4,.4,4))
	wall=_box(Vector3(0,2,-6),Vector3(50,4,.3))
	keeper=Keeper.new()
	root.add_child(keeper)
	keeper.set_physics_process(false)
	await physics_frame
	await physics_frame
	for implementation in [Listener,Watch]:
		actor=implementation.new()
		root.add_child(actor)
		actor.set_physics_process(false)
		actor.cue.connect(func(kind):noises.append(kind))
		actor.caught.connect(func():caught+=1)
		actor.shift_call_at.connect(func(at):places.append(at))
		_unavailable()
		for hz in [30,60,120]:
			for trial in ["pass","cover","pump","fault","search","muted mimic"]:
				_trial(trial,hz,true)
			for trial in ["story","cooled","running","wall","floor","rescue","far","sight","heard",
					"alarm","warning","chase","retire","protection","fresh"]:
				_trial(trial,hz,false)
		actor.free()
	print("SHIFT_RULES checks=",checks," activations=",attempts," errors=",failures)
	quit(0 if failures==0 and attempts==126 else 1)

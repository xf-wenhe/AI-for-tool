extends SceneTree
## Local-only projection test. No recording. Real Keeper lamp and footstep
## contacts are followed through the 1.7 second queue, then compared against
## static and varied physics-rate inputs. Run with --headless --fixed-fps 60.
const Keeper := preload("res://scripts/player.gd")
const World := preload("res://scripts/world.gd")
const Return := preload("res://assets/world/return_light.gd")
const DT := 1.0/60.0
var world: Node3D
var echo
var actor: CharacterBody3D
var failed := 0
var contacts := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_test")


func _check(value: bool,why: String) -> void:
	checks+=1
	if not value and failed<12:
		failed+=1
		printerr("RETURN LIGHT FAIL ",why)


func _test() -> void:
	Keeper.install_inputs()
	world = World.new()
	root.add_child(world)
	var level: Dictionary = world.build(4,{})
	var original: int = world._body.get_child_count()
	if "return_light" in world and world.get("return_light")!=null:
		echo = world.get("return_light")
	else:
		echo = Return.new(world)
		world._batch()
	_check(world._body.get_child_count()==original,"projection added collision")
	_check(level.targets.size()==level.probes.size(),"stations changed")
	world.set_process(false)
	for hz in [20,30,60,144]:
		_test_time(hz)
	var here := Vector3(-13,37.2,13.5)
	echo.configure(true)
	for tick in 500:
		echo.tick(DT,here+Vector3(tick*0.02,0,-0.13),bool(tick%2),false)
		echo.footstep(1.0)
	_check(echo.figure.visible and echo.figure.position==Return.STILL_AT,"static symbol moved")
	_check(echo._contacts.is_empty() and echo.sampled==0 and echo.lamp.visible,"static events")
	_check(echo.nameplate.text.contains("静帧"),"static caption")
	echo.configure(false)
	actor = Keeper.new()
	actor.name = "Keeper"
	root.add_child(actor)
	actor.set_physics_process(false)
	actor.footstep.connect(_step)
	actor.place(Vector3(-13,31.04,-11.81),PI,0.0)
	actor.set_beam(false,false)
	await physics_frame
	await physics_frame
	# Real forward movement on the final exterior flight. One light change
	# then silence long enough to return even the most recent physical step.
	var walked := 0.0
	var changed := -1
	var first_lit := -1
	Input.action_press("sw_forward")
	for tick in 610:
		if tick==216:
			actor.set_beam(true,false)
			changed=tick
		if actor.position.z>12.74:
			Input.action_release("sw_forward")
		var before: Vector3 = actor.position
		actor._physics_process(DT)
		walked+=before.distance_to(actor.position)
		echo.watch(root,DT)
		if echo.delayed.z>0.5 and first_lit<0:
			first_lit=tick
	Input.action_release("sw_forward")
	_check(actor.position.y>37.1 and actor.position.z>12.74,"failed ascent "+str(actor.position))
	_check(contacts>10 and contacts==echo.echoes,"delayed contacts %s/%s" % [echo.echoes,contacts])
	_check(absi(first_lit-changed-102)<=3,"actual delayed lamp frames "+str(first_lit-changed))
	_check(absf(echo.figure.position.x-actor.position.x)<0.05 and echo.lamp.visible,"body or lamp")
	echo.tick(DT,Vector3(0,0,0),true,false)
	_check(echo._contacts.is_empty() and not echo.figure.visible and echo.sampled==0,"no rail leak on descent")
	print("RETURN LIGHT real_distance=",snappedf(walked,.01)," contacts=",contacts," lamp_frames=",first_lit-changed," checks=",checks," failures=",failed)
	actor.free()
	world.free()
	quit(0 if failed==0 else 1)


func _step(_weight: float) -> void:
	contacts+=1


func _test_time(hz: int) -> void:
	echo.configure(true)
	echo.configure(false)
	var dt := 1.0/hz
	var lit := -1.0
	var unlit := -1.0
	var pulse := -1.0
	var first_low := -1.0
	var peak := 0
	for frame in 7*hz:
		var t := float(frame)/hz
		if frame==hz:
			echo.footstep(.43)
		echo.tick(dt,Vector3(-15+t,36,12.5),t>=0.5 and t<2.7,t>1.68)
		peak=maxi(peak,echo.sampled)
		if t<Return.DELAY-0.05:
			_check(not echo.figure.visible,"premature lookalike")
		if echo.echoes==1 and pulse<0:
			pulse=t
		if echo.delayed.z>0.5 and lit<0:
			lit=t
		if echo.delayed.z<0.5 and lit>=0 and unlit<0:
			unlit=t
		if echo.delayed.w>0.5 and first_low<0:
			first_low=t
		if t>1.88:
			_check(absf(echo.figure.position.x-(-15+t-1.7))<0.075,"position drift")
	_check(absf(lit-2.2) < 0.08 and absf(unlit-4.4) < 0.08,"lamp phase")
	_check(absf(pulse-2.7) < 0.08 and absf(first_low-3.38) < 0.08,"contact or crouch phase")
	_check(peak<=Return.LIMIT and echo.echoes==1,"unbounded queue")
	print("RETURN LIGHT hz=",hz," delay=",snappedf(lit-0.5,.001)," release=",snappedf(unlit-2.7,.001)," queue_high=",peak)


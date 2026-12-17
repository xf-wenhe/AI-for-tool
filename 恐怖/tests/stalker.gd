extends SceneTree
## Deterministic stealth regression. No editor, input emulation or save data.
## Godot --headless --fixed-fps 60 --path . --script res://tests/stalker.gd
const Player := preload("res://scripts/player.gd")
const Listener := preload("res://scripts/stalker.gd")
const DT := 1.0 / 60.0
const LOOP := [Vector3.ZERO, Vector3(0,0,-24), Vector3(11,0,-24), Vector3(11,0,0)]
var player: Player
var actor: Listener
var cues: Array[String] = []
var captures := 0
var failures := 0
var checks := 0
var peak := 0.0


func _initialize() -> void:
	call_deferred("_run")


func _block(center: Vector3, size: Vector3) -> StaticBody3D:
	var body := StaticBody3D.new()
	var shape := BoxShape3D.new()
	var collider := CollisionShape3D.new()
	shape.size = size
	collider.shape = shape
	body.add_child(collider)
	body.position = center
	root.add_child(body)
	return body


func _start(chapter := 1, grace := true, story := false) -> void:
	player.place(Vector3(0,0,21),0.0)
	player.set_cover(false)
	player.crouched = false
	player.set_beam(false,false)
	actor.configure({"story_mode":story, "reduced_motion":story, "high_contrast":story})
	actor.setup(player, LOOP, chapter)
	cues.clear()
	captures = 0
	peak = 0.0
	if grace:
		_wait(6.65)


func _ahead(distance: float) -> Vector3:
	return actor.position - actor.global_basis.z * distance


func _wait(seconds: float, until := "") -> float:
	for i in ceili(seconds / DT):
		actor._physics_process(DT)
		if until != "" and actor.status().mode == until:
			return float(i + 1) * DT
	return seconds


func _check(ok: bool, message: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("STALKER FAIL ",message,"\n actor=",actor.position," player=",player.position,
			" state=",actor.status()," cues=",cues," captures=",captures)


func _run() -> void:
	Player.install_inputs()
	_block(Vector3(0,-.2,0),Vector3(80,.4,80))
	player = Player.new()
	root.add_child(player)
	player.set_physics_process(false)
	actor = Listener.new()
	root.add_child(actor)
	actor.set_physics_process(false)
	actor.cue.connect(func(event): cues.append(event))
	actor.caught.connect(func(): captures += 1)
	actor.threat.connect(func(value): peak = maxf(peak,value))
	await physics_frame
	await physics_frame

	_start(0)
	_check(not actor.visible and actor.status().mode == "dormant","dock must not spawn before the call")
	actor.sync_state({"completed":["dock_log","dock_radio"],"quiet_dock":true})
	actor.alert(player.position)
	_wait(2)
	_check(cues.is_empty() and not actor.visible,"log protects first passage")
	actor.sync_state({"completed":["dock_radio"],"quiet_dock":false})
	actor.alert(player.position)
	_wait(.2)
	_check(actor.visible and cues == ["listen"],"unmuted radio activates the Listener")

	_start(1,false)
	player.position = _ahead(3.0)
	player.noise = 1.0
	actor.alert(player.position)
	_wait(6.45)
	_check(cues.is_empty() and captures == 0,"respawn grace lasts at least 6.45 seconds")
	_wait(.2)
	_check(cues == ["listen"],"deferred alarm honored after grace")
	_start(1)
	_check(actor.position.distance_to(Vector3.ZERO) > 8.5,"patrol really moves")
	player.position = _ahead(8.0)
	player.crouched = true
	player.noise = 0.1
	_wait(.25)
	_check(not actor.status().visible and not actor.status().heard,"quiet crouch reduces silhouette and footfall")
	player.set_beam(true,false)
	_wait(.1)
	_check(actor.status().visible,"lamp reveals a crouched visitor")
	player.position = _ahead(-5.0)
	player.set_beam(false,false)
	player.noise = 0.43
	_wait(.08)
	_check(actor.status().heard and not actor.status().visible and cues == ["listen"],"footstep behind turns it to investigate")
	_start(1)
	player.position = _ahead(-12.0)
	player.noise = .43
	_wait(.12)
	_check(cues.is_empty(),"walking out of earshot")
	player.noise = 1.0
	_wait(.06)
	_check(cues == ["listen"],"sprinting warns from farther away")
	_start(1)
	actor.sync_state({"rescued":true})
	_check(actor.status().hearing < 1.0,"rescue improves future stealth")
	_start(2)
	actor.sync_state({"archive_fault":true})
	_check(actor.status().hearing > 1.0,"wrong reel strengthens hearing")
	actor.sync_state({"archive_fault":false})
	_check(actor.status().hearing == 1.0,"deck reset lifts the fault")
	_start(3)
	actor.sync_state({"machinery":true,"cooled":true})
	player.position = _ahead(-11.0)
	player.noise = 1.0
	_wait(.08)
	_check(not actor.status().heard,"pumps mask running")
	actor.sync_state({"machinery":false,"pressure":11})
	_wait(.08)
	_check(actor.status().heard,"overpressure removes sound cover")

	for chapter in range(1,5):
		_start(chapter)
		player.position = _ahead(3.3)
		var notice := _wait(3.0,"warning")
		_check(cues == ["listen","chase"] and actor.status().mode == "warning",
			"promote sight to warning, chapter %s" % chapter)
		var held := actor.position
		_wait(Listener.WARNING[chapter] - .08)
		_check(captures == 0 and actor.position.is_equal_approx(held),"warning is stationary; no instant catch")
		var pursuit := _wait(2.0,"caught")
		_wait(.5)
		_check(captures == 1 and peak >= .83 and peak <= 1.0,"catch exactly once after warning")
		print("STALKER encounter chapter=",chapter," notice=",snappedf(notice,.01)," chase_to_contact=",snappedf(pursuit,.01))

	_start(4)
	player.position = _ahead(4.7)
	_wait(4.0,"chase")
	_check(actor.status().mode == "chase","pursuit starts")
	var memory: Vector3 = actor.status().memory
	player.set_cover(true)
	player.position = Vector3(-14,0,11)
	_wait(1)
	_check(actor.status().mode == "search" and actor.status().memory == memory,"locker hides location, drops pursuit")
	_wait(9.0,"disengage")
	_check(cues == ["listen","chase","echo_reel","echo_reel","lost"] and captures == 0,"distinct loss cue and no camping")
	_wait(7.0,"patrol")
	_check(actor.status().mode == "patrol" and actor.position.distance_to(memory)>7.0,"safe time to leave")
	player.set_cover(false)
	player.position = _ahead(1.5)
	_wait(.5)
	_check(not actor.status().visible and captures == 0,"brief locker exit protection")

	# The Listener copies only game actions actually perceived in an encounter.
	_start(1)
	player.position = _ahead(5.2)
	player.footstep.emit(.43)
	_wait(.51)
	player.set_beam(true)
	_wait(3.0,"chase")
	player.set_cover(true)
	_wait(.75)
	_check(cues == ["listen","chase"],"imitation waits for silence in cover")
	_wait(.21)
	_check(cues == ["listen","chase","echo_step"],"first copied footstep")
	_wait(.28)
	_check(cues.size() == 3,"preserve timing of distinct player actions")
	_wait(.28)
	_check(cues == ["listen","chase","echo_step","echo_lamp"],"second copied switch follows at observed cadence")
	_wait(7.0)
	_check(cues.size() == 5 and cues.back() == "lost" and captures == 0,"two copies then an honest exit cue")

	_start(2)
	actor.sync_state({"archive_fault":true})
	player.position = _ahead(5.1)
	player.footstep.emit(.43)
	_wait(4.0,"chase")
	player.set_cover(true)
	_wait(2.3)
	_check(cues == ["listen","chase","echo_step","echo_reel"],"archive fault corrupts the second copy")
	_start(1)
	player.position = _ahead(4.0)
	player.footstep.emit(.43)
	_wait(4.0,"chase")
	player.set_cover(true)
	_wait(.97)
	player.set_cover(false)
	_wait(.6)
	_check(cues == ["listen","chase","echo_step"],"leaving cover cancels unanswered sound")
	_start(1)
	player.position = _ahead(-17.0)
	player.footstep.emit(.43)
	player.set_beam(true)
	_wait(.75)
	player.position = _ahead(5.1)
	_wait(4.0,"chase")
	player.set_cover(true)
	_wait(2.3)
	_check(cues == ["listen","chase"],"cannot copy sounds it never perceived")
	_start(4)
	actor.configure({"imitations":false})
	player.position = _ahead(4.5)
	player.footstep.emit(.43)
	_wait(4.0,"chase")
	player.set_cover(true)
	_wait(7.0)
	_check(cues == ["listen","chase","lost"],"optional imitations can be disabled independently")

	_start(4,true,true)
	player.position = _ahead(1.0)
	_wait(5.5,"disengage")
	_check(captures == 0 and actor.status().mode == "disengage" and "chase" in cues,
		"story mode remains tense without a forced reload")

	_start(1)
	var barrier := _block(_ahead(1.0) + Vector3.UP * 1.4,Vector3(80,2.8,.25))
	await physics_frame
	await physics_frame
	player.position = _ahead(2.3)
	player.set_beam(true,false)
	player.noise = 1.0
	var wall_z := barrier.position.z
	actor.alert(player.position)
	_wait(4.0)
	_check(not actor.status().visible and captures == 0 and "chase" not in cues and actor.position.z > wall_z+.32,
		"closed door blocks sight, traversal, and contact")
	barrier.collision_layer = 0
	barrier.collision_mask = 0
	actor.sync_state({"completed":["clinic_gate"]})
	await physics_frame
	await physics_frame
	_wait(8.0,"caught")
	_check(captures == 1 and "chase" in cues,"opened shutter is traversable")
	barrier.free()
	_start(2)
	var cart := _block(_ahead(3.0) + Vector3.UP * .5,Vector3(2.2,1,.72))
	await physics_frame
	await physics_frame
	player.position = _ahead(6.0)
	var max_x := 0.0
	for i in 360:
		actor._physics_process(DT)
		max_x = maxf(max_x,absf(actor.position.x))
	_check(captures == 1 and max_x > 1.4,"walk around a low cart, not through it")
	cart.free()
	_start(4)
	var rail := _block(_ahead(.56) + Vector3.UP * .53,Vector3(80,1.06,.11))
	await physics_frame
	await physics_frame
	player.position = _ahead(1.1)
	_wait(4.0)
	_check(captures == 0 and actor.position.z > rail.position.z + .31,"cannot catch through a railing")
	rail.free()
	_start(1)
	_check(actor._paths.step(Vector3(0,0,-39.99),Vector3(0,0,-40.08)) == Vector3(0,0,-39.99),
		"no stepping into open water")
	actor.setup(player,[],3)
	_wait(.8)
	_check(actor.status().mode == "dormant","empty patrol disables encounter")
	print("STALKER checks=",checks," failures=",failures)
	quit(0 if failures == 0 else 1)

extends SceneTree
## QA: walk off the nominal guide into side bays, then follow the compass
## back to a real mission station. No save files, no menus or real input.
## A fixture starts exactly at its documented probe before motion starts.
## Use --headless --fixed-fps 60 --script res://tests/world_detours.gd -- 3 5.
## Index 5 here is the independent ferry, not a campaign save slot.
const World := preload("res://scripts/world.gd")
const Keeper := preload("res://scripts/player.gd")
const U := Vector3.UP
const FIXED := 1./60.
var speed := Keeper.WALK
var low := false
var world
var body
var targets: Dictionary
var probes: Dictionary
var attempts := 0
var failures := 0
var ignored := 0
var metres := 0.0
var reported := 0


func _initialize() -> void:
	call_deferred("_test")


func _test() -> void:
	Keeper.install_inputs()
	var ids := OS.get_cmdline_user_args()
	var matrix := "matrix" in ids
	if matrix:
		ids.remove_at(ids.find("matrix"))
	for group in (24 if matrix else 6):
		var chapter := group%6
		var open := group<12
		low = group%12>=6
		speed = Keeper.SNEAK if low else Keeper.WALK
		if not ids.is_empty() and not ids.has(str(chapter)):
			continue
		world=World.new()
		root.add_child(world)
		var data: Dictionary = world.build_ferry({}) if chapter==5 else world.build(chapter,{})
		world.sync_state({"completed":world.gates.keys() if open else []})
		body=Keeper.new()
		root.add_child(body)
		body.set_physics_process(false)
		targets=data.targets
		probes=data.probes
		await physics_frame
		await physics_frame
		if low:
			body._change_height(true)
			body.camera.position.y = Keeper.LOW_EYE
		var start_attempts := attempts
		var start_issues := failures
		var start_metres := metres
		reported=0
		for id: String in probes:
			if id.begins_with("save") or id.begins_with("hide"):
				continue
			for heading in 8:
				_walk(id,heading)
		print("DRIFT map=",chapter," open=",open," low=",low," runs=",attempts-start_attempts," metres=",snappedf(metres-start_metres,.1)," blocked=",failures-start_issues)
		body.free()
		world.free()
		await process_frame
	print("DRIFT runs=",attempts," too_near=",ignored," metres=",snappedf(metres,.1)," blocked=",failures)
	quit(1 if failures else 0)


func _advance(delta: Vector3) -> float:
	var gravity := -0.1 if body.is_on_floor() else maxf(-15.,body.velocity.y-20.*FIXED)
	body.velocity=Vector3(delta.x,0,delta.z).normalized()*speed+U*gravity
	var before: Vector3=body.position
	body.move_and_slide()
	var step: float=before.distance_to(body.position)
	metres+=step
	return step


func _walk(id: String,heading: int) -> void:
	var start: Vector3=probes[id]
	var target: Vector3=targets[id]
	var out := Basis(U,heading*TAU/8.0+0.183)*(start-target)
	body.place(start,0.0)
	for i in ceili(6.33/(speed*FIXED)):
		if _advance(out)<0.001 and i>4:
			break
	var outset: Vector3=body.position
	if outset.distance_to(start)<1.58:
		ignored+=1
		return
	attempts+=1
	var still := 0
	var visits := {}
	var marker := Vector3.ZERO
	for i in 1000:
		var current: Vector3=body.position
		if current.distance_to(target)<3.36:
			body.camera.look_at(target,U)
			body.scan()
			if body.target_id==id:
				return
		marker=world.waypoint_for(current,id)
		if i%25==0:
			var cell := current.snapped(Vector3.ONE*0.41)
			visits[cell]=int(visits.get(cell,0))+1
			if visits[cell]>=4:
				break
		if _advance(marker-current)<0.0001:
			still+=1
		else:
			still=0
		if still>7:
			break
	failures+=1
	if reported<7:
		printerr("DRIFT BLOCK ",id," h=",heading," from=",outset," stalled=",body.position," marker=",marker)
		reported+=1


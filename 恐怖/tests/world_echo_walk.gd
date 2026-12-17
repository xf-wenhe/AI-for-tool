extends SceneTree
## Standalone fixture with real W/turn/E samples and mission projections.
## Also covers low-motion preview, mechanical mode and post-open shutter.
const Route := preload("res://tests/echo_relay_route.gd")
const Keeper := preload("res://scripts/player.gd")
const Rig := preload("res://scripts/world.gd")
const Relay := preload("res://scripts/echo_relay.gd")
var failed := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_test")


func _check(ok: bool,line: String) -> void:
	checks+=1
	if not ok:
		failed+=1
		printerr("ECHO ROOM FAIL ",line)


func _test() -> void:
	Keeper.install_inputs()
	for side in [-1.,1.]:
		var runner := Route.Walk.new()
		runner.world.free()
		runner.world=Rig.new()
		runner.process_physics_priority=100
		root.add_child(runner)
		var success := await runner.cross(side,false)
		_check(success,"controller route "+str(side))
		if success:
			_check(runner.elapsed.size()==4 and float(runner.elapsed[2])<=13.0,"less than four seconds to spare")
		runner.stop()
		runner.queue_free()
		await process_frame
	for mode in [0,1,2]:
		await _cases(mode)
	print("ECHO ROOM checks=",checks," failures=",failed)
	quit(0 if failed==0 else 1)


func _cases(mode: int) -> void:
	var kit := Rig.new()
	root.add_child(kit)
	var plan: Dictionary = kit.build_echo_relay()
	var model := Relay.new()
	var still := mode==1
	var manual := mode==2
	model.begin(still,not manual)
	kit.configure({"reduced_motion":still,"performance":true})
	kit.sync_echo(model.status(),model.projection(still))
	await physics_frame
	await physics_frame
	var room=kit.echo_room
	_check(room!=null,"room attached")
	_check(not room.ghost.visible and room.ghost.find_children("*","CollisionObject3D",true,false).is_empty(),"colliding delayed actor")
	_check(kit.echo_zone(plan.spawn)==Relay.SPOOL and kit.echo_zone(Vector3(0.,0.,7.))=="","spool zone")
	_check(kit.echo_zone(Vector3(-7.,1.,-1.07))=="" and kit.echo_zone(Vector3(-5.26,0.,-1.07))=="","range bounds")
	for id in [Relay.WEST,Relay.EAST,Relay.SPOOL,Relay.EXIT]:
		_check(kit.echo_zone(plan.probes[id])==id and plan.stations[id].get_meta("id")==id,"zone "+id)
	_check(_blocked(kit),"sealed door open at start")
	model.tick(.016,plan.spawn,Relay.SPOOL)
	model.interact(Relay.SPOOL)
	model.tick(2.0,Vector3(-7.,0.,10.),"")
	model.tick(3.0,plan.probes[Relay.WEST],Relay.WEST)
	model.interact(Relay.WEST)
	model.tick(.73,plan.probes[Relay.WEST],Relay.WEST)
	kit.sync_echo(model.status(),model.projection(still))
	if manual:
		_check(not room.ghost.visible and room._pressed[Relay.WEST].visible,"mechanical latch")
		_check(room._status[Relay.WEST].text=="机械锁存","mechanical cue")
	elif still:
		_check(room.ghost.visible and room.ghost_label.text.contains("尚未"),"static preview")
		_check(not room._pressed[Relay.WEST].visible and not model.status().pressed,"premature static press")
	else:
		_check(room.ghost.visible and not room.ghost_label.text.contains("已压闸"),"moving projection")
	model.tick(5.5,plan.probes[Relay.EAST],Relay.EAST)
	kit.sync_echo(model.status(),model.projection(still))
	_check(room._pressed[Relay.WEST].visible and not room._pressed[Relay.EAST].visible,"one held pad")
	_check(_blocked(kit),"premature physical release")
	if still:
		model.tick(19.,plan.probes[Relay.EAST],Relay.EAST)
		kit.sync_echo(model.status(),model.projection(still))
		_check(model.status().phase=="held" and room.ghost_label.text.contains("已压闸"),"assist hold")
	var line := PhysicsRayQueryParameters3D.create(Vector3(7,1.62,-1.07),Vector3(-7,1.62,-1.07))
	_check(kit.get_world_3d().direct_space_state.intersect_ray(line).is_empty(),"lateral sight line blocked")
	model.interact(Relay.EAST)
	kit.sync_echo(model.status(),model.projection(still))
	_check(room._exposed[Relay.WEST].visible and not room._exposed[Relay.EAST].visible,"wrong developed contact sheet")
	_check(not _blocked(kit) and not room.ghost.visible and room.ghost.position==Vector3.ZERO,"release and clear")
	_check(model.status().retained_capacity==0 and kit.gates.paired.collision_layer==0,"memory and latch")
	model.release()
	kit.free()
	await process_frame


func _blocked(kit: Node3D) -> bool:
	var q := PhysicsRayQueryParameters3D.create(Vector3(0,1.62,6.2),Vector3(0,1.62,2.3))
	var hit: Dictionary = kit.get_world_3d().direct_space_state.intersect_ray(q)
	return not hit.is_empty()


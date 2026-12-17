extends SceneTree
## Exercise every physical shutter in both directions and three lateral
## tracks. These are isolated fixtures, including the back side of initially
## inaccessible shutters. This does not grant mission or profile progress.
const World:=preload("res://scripts/world.gd")
const Keeper:=preload("res://scripts/player.gd")
const PLAN:=[1,2,3,5,6] # clinic, archive, pumps, ferry, echo room
const U:=Vector3.UP
var errors:=0
var locks:=0
var bodies:=0
var rays:=0
var clearance:=10.
var keeper
var world


func _initialize() -> void:
	call_deferred("_run")


func _assert(ok: bool,why: String) -> void:
	if not ok:
		errors+=1
		if errors<10:
			printerr("GATE PROOF ",why)


func _run() -> void:
	Keeper.install_inputs()
	for route in PLAN:
		world=World.new()
		root.add_child(world)
		match route:
			5: world.build_ferry({})
			6: world.build_echo_relay()
			_: world.build(route,{})
		world.configure({"performance":true,"reduced_motion":true})
		locks+=world.gates.size()
		keeper=Keeper.new()
		root.add_child(keeper)
		keeper.set_physics_process(false)
		for opened in [false,true]:
			if route==6:
				world.sync_echo({"gate_open":opened},{})
			else:
				world.sync_state({"completed":world.gates.keys() if opened else []})
			await physics_frame
			await physics_frame
			for low in [false,true]:
				keeper._change_height(low)
				_assert(keeper.crouched==low,"height mismatch")
				for lock: StaticBody3D in world.gates.values():
					_assert(lock.visible!=opened,"visible "+str(lock.name))
					for side in [-1.,1.]:
						for lateral in [-1.,0.,1.]:
							_push(lock,side,lateral,opened,low)
		print("GATE PROOF map=",route," locks=",world.gates.size()," checks=",bodies," errors=",errors)
		keeper.free()
		world.free()
		await process_frame
	_assert(locks==9 and bodies==216 and rays==216,"test count")
	print("GATE PROOF locks=",locks," sweeps=",bodies," rays=",rays," min_closed_offset=",snappedf(clearance,.001)," errors=",errors)
	quit(1 if errors else 0)


func _push(lock: StaticBody3D,side: float,lateral: float,opened: bool,low: bool) -> void:
	var block: BoxShape3D=lock.get_child(0).shape
	var offset:=minf(block.size.x*0.5-0.63,1.95)
	var origin:=lock.global_position+lock.global_basis.x*lateral*offset
	var n:=lock.global_basis.z*side
	var eye:=origin+U*(Keeper.LOW_EYE if low else Keeper.EYE)
	var info:="%s side=%d lane=%d opened=%s low=%s"%[lock.name,int(side),int(lateral),opened,low]
	var ray:=PhysicsRayQueryParameters3D.create(eye+n*.72,eye-n*.72)
	ray.exclude=[keeper.get_rid()]
	var hit:=root.world_3d.direct_space_state.intersect_ray(ray)
	_assert(hit.is_empty() if opened else hit.get("collider")==lock,"ray "+info)
	rays+=1
	keeper.place(origin+n*1.17+U*.033,0.)
	var speed: float=Keeper.SNEAK if low else Keeper.WALK
	var contact:=false
	for i in ceili(2.43*60./speed):
		keeper.velocity=-n*speed-U*.12
		keeper.move_and_slide()
		for j in keeper.get_slide_collision_count():
			if keeper.get_slide_collision(j).get_collider()==lock:
				contact=true
		var d: float=n.dot(keeper.position-origin)
		if opened and d<-.79:
			break
		if not opened:
			clearance=minf(clearance,d)
			if d<.414:
				break
	var depth: float=n.dot(keeper.position-origin)
	var valid: bool=not contact and depth<-.77 if opened else contact and depth>=.414
	_assert(valid,info+" contact="+str(contact)+" d="+str(depth))
	bodies+=1

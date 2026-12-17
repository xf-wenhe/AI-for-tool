extends "res://tests/world_routes.gd"
## --headless --audio-driver Dummy --fixed-fps 60 --path . --script res://tests/ghost_station_routes.gd
## Existing world/player APIs only. Place only at the entrance per course.
const Scene := preload("res://assets/world/ghost_station.gd")
const I := Scene.SITES
const B := Scene.BEARINGS
const OUT := Scene.ENDS
const FIGURES := ["雾环","主灯","双叉"]
const SPOILS := [0,2,1,0]
const HOLD := Vector3.UP
class MeasuredWorld:
	extends "res://scripts/world.gd"
	var extent := AABB()
	var pieces := 0
	var degenerate := 0
	func _batch(parent: Node3D = null) -> void:
		# The serverless Dummy renderer returns identity transforms for
		# MultiMeshes. Audit inputs before handing them to the real batcher.
		for group in _parts:
			var mesh: Mesh = _primitive(group.split(":")[0])
			for t: Transform3D in _parts[group]:
				var aabb: AABB = t*mesh.get_aabb()
				if not aabb.is_finite() or not aabb.has_volume():
					degenerate += 1
				extent = extent.merge(aabb)
				pieces += 1
		super(parent)


var island
var signals := 0
var first_checks := 0


func _test() -> void:
	Player.install_inputs()
	for key in [1,0,2,3]:
		avatar = Player.new()
		world = MeasuredWorld.new()
		root.add_child(world)
		island = Scene.new()
		if not island.build(world,{"omission":5}).is_empty() or world._body!=null:
			_fail("invalid optional index must not touch world")
		var started := Time.get_ticks_msec()
		plan = island.build(world,{"omission":key})
		var elapsed := Time.get_ticks_msec()-started
		if not island.build(world).is_empty() or not Scene.new().build(world).is_empty():
			_fail("re-entry must reject a live World")
		world.configure({"performance":key%2==1,"reduced_motion":key<2})
		world.sync_state({})
		island.sync(world,{})
		root.add_child(avatar)
		avatar.set_physics_process(false)
		avatar.place(plan.spawn,plan.yaw)
		distance = 0
		scans = 0
		seen.clear()
		await physics_frame
		await physics_frame
		_registrations(key)
		_paths(key)
		if key==1:
			_audit(elapsed)
			_verify_anchors(-1)
		print("GHOST STATION variant=",key," physical_m=",snappedf(distance,.01)," visited=",seen.size()," issues=",failures)
		avatar.free()
		world.free()
		await physics_frame
		if failures:
			break
	print("GHOST STATION ", "PASS" if failures==0 else "FAIL", " observation_pairs=",signals," registration_rays=",signals*22," physical_inputs=",first_checks)
	quit(0 if failures==0 else 1)


func _audit(ms: int) -> void:
	var ids := {}
	var buckets := world.find_children("*","MultiMeshInstance3D",true,false) as Array
	var count := 0
	var faces := 0
	var bounds: AABB = world.extent
	for part: MultiMeshInstance3D in buckets:
		var buffer := part.multimesh
		count += buffer.instance_count
		faces += buffer.instance_count * buffer.mesh.get_faces().size()/3
	if world.pieces!=count or world.degenerate or bounds.size.y<55.:
		_fail("incomplete mesh accounting or degenerate ornament")
	var lights: int = world.find_children("*","OmniLight3D",true,false).size()
	var signs: int = world.find_children("*","Label3D",true,false).size()
	var bodies := world.find_children("*","CollisionObject3D",true,false) as Array
	for body: CollisionObject3D in bodies:
		if body.has_meta("id"):
			var id: String = body.get_meta("id")
			if body.get_meta("label")=="" or ids.has(id) or not plan.targets.has(id) or not plan.probes.has(id):
				_fail("bad interaction registration "+id)
			ids[id] = true
	var floor_bounds := AABB()
	for point: Vector3 in world.course.anchors:
		floor_bounds = floor_bounds.expand(point)
	if ids.size()!=10 or lights>7 or signs>66 or buckets.size()>650:
		_fail("size/budget check")
	if floor_bounds.size.x<152. or floor_bounds.size.z<152. or floor_bounds.size.y<4.5:
		_fail("route bounds too small")
	if bounds.size.x>390. or bounds.size.z>390. or bounds.size.y>82.:
		_fail("runaway decoration")
	if not plan.probes.has(Scene.HUB_TARGET) or not plan.targets.has(Scene.HUB_TARGET) or plan.stations.has(Scene.HUB_TARGET):
		_fail("generic desk marker must be a path only")
	if not island.at_hub(Scene.HUB_POINT) or island.near(Scene.HUB_TARGET,Scene.HUB_POINT) or island.at_hub(plan.spawn):
		_fail("relay hub boundary registered as an answer")
	for id: String in plan.stations:
		var body: Node3D = plan.stations[id]
		if not island.near(id,plan.probes[id]) or island.near(id,plan.probes[id]+Vector3.UP*1.31) or island.near(id,Vector3.INF):
			_fail("unexpected proximity "+id)
		if not island.near(id,body.position+body.basis*Vector3(.68,0.,3.30)) or island.near(id,body.position+body.basis*Vector3(0.,0.,4.6)):
			_fail("unsupported reach or far spoof "+id)
	if plan.patrol[0].distance_to(plan.spawn)<100. or avatar.test_move(avatar.global_transform,Vector3(0,0,-.09)):
		_fail("entrance unsafe")
	print("GHOST KIT build_ms=",ms," decals+frames=",count," static_multimeshes=",buckets.size()," static_faces=",faces,
		" signs=",signs," lights=",lights," ids=",ids.size()," physical_bounds=",floor_bounds," scenery_bounds=",bounds)


func _registrations(key: int) -> void:
	var walls := root.world_3d.direct_space_state
	var omit: Array[RID] = [avatar.get_rid()]
	var snapshots := {}
	for side in 4:
		var name: String = I[side]
		var required := FIGURES.duplicate()
		if key==side:
			required.erase(FIGURES[SPOILS[key]])
		var summary: Dictionary = island.survey(world,name,omit)
		if summary.is_empty() or summary.direct!=FIGURES or summary.reflection!=required:
			_fail("bad fixed optics at %s: %s (want %s)"%[name,summary,required])
		snapshots[name] = summary
		for posture in [Player.EYE,Player.LOW_EYE]:
			for dx in [-.41,0.,.41]:
				for dz in [-.14,0.,.14]:
					var eye: Vector3 = plan.probes[name]+Vector3(dx,posture-.035,dz).rotated(HOLD,side*PI*.5)
					var found: Dictionary = island.optics.read(walls,side,eye,omit)
					signals+=1
					if found.is_empty() or found.direct!=FIGURES or found.reflection!=required:
						if failures<6:
							var misses := []
							for low in 2:
								for group in 3:
									for p: Vector3 in island.optics.pins[side][low][group]:
										var expected := Vector3i(side,low,group if not (key==side and low==1 and group==SPOILS[key]) else -1)
										var test: Vector3i = island.optics.hit(walls,eye,p,omit)
										if test!=expected:
											misses.append([expected,test,p])
							_fail("posture %s %s was %s misses %s"%[name,eye,found,misses])
					var query := PhysicsRayQueryParameters3D.create(eye,plan.targets[name])
					query.exclude = omit
					query.collide_with_areas = true
					var scan := walls.intersect_ray(query)
					if scan.is_empty() or scan.collider!=plan.stations[name]:
						_fail("sight ruler not accessible from "+name)
	island.sync(world,{"readings":snapshots,"bearing":B[key],"preview":OUT[key%2]})
	for side in 4:
		if island.gauges[I[side]].text!=snapshots[I[side]].get("caption","unread"):
			_fail("status board stale")
	island.sync(world,{})
	if island.gauges[I[0]].text.contains("倒影"):
		_fail("future visit leaked observation")


func _paths(key: int) -> void:
	var route := []
	if key==1:
		route = [I[0],I[1],I[2],I[3],B[key],OUT[0]]
	elif key==0:
		route = [I[0],I[3],I[2],I[1],B[2],B[key],OUT[1]]
	elif key==2:
		route = [I[0],I[1],I[3],I[2],B[0],B[1],B[key],B[3],OUT[1],OUT[0]]
	else:
		route = [I[0],I[2],I[1],I[3],B[0],B[key],OUT[0],OUT[1]]
	for id: String in route:
		var prev := seen.size()
		_follow(id)
		if seen.size()!=prev+1:
			_fail("cannot follow "+id)
			return
		if id in I:
			var omit: Array[RID] = [avatar.get_rid()]
			var mark: Dictionary = island.survey(world,id,omit)
			if mark.is_empty():
				_fail("beam obstructed while inspecting "+id)
		first_checks+=1
	if key==1 and (distance<475. or distance>570.):
		_fail("preferred survey route outside nominal scale %.2f"%distance)
	if key==3:
		# Verify each covered bypass and both sides of every ascent.
		for i in 4:
			var pivot := Basis(HOLD,PI*.5*i)
			var z0 := pivot*Vector3(14.5,0,68.)
			_follow(I[i])
			if not _reach(pivot*Vector3(0,0,68.)) or not _reach(z0):
				_fail("could not reach shelter")
			var y: float = Scene.Pier.SHELTER[i]
			for point: Vector3 in [Vector3(14.5,0,76.),Vector3(17,0,76.),Vector3(24,y,76.),
					Vector3(28,y,76.),Vector3(35,0,76.),Vector3(37.5,0,76.),Vector3(37.5,0,68.)]:
				if not _reach(pivot*point):
					_fail("could not use shelter %d at %s"%[i,avatar.position])
					return
			_follow(B[(i+1)%4])

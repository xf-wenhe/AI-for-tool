extends "res://tests/world_routes.gd"
## Without flags the real mounted evidence is mandatory. The opt-in
## --draft-mounts only tests placement against an UNMODIFIED older level.
## Never mutate mission, player saves, guidance, geometry or project metadata.
## Existing route suite is inherited read-only for physics, station rays,
## baseline compass runs and graph support. Not a gameplay session.
const U := Vector3.UP
const RIG := [
	[["badge_hook", Vector3(11.81,0,9.24), -PI/2]],
	[["badge_cuff", Vector3(-13.55,0,-2.72), 0.]],
	[["badge_rim", Vector3(46.84,0,-5.35), -PI/2]],
	[["badge_die", Vector3(34.84,6.6,2), -PI/2]],
	[["badge_press", Vector3(0,31,8.73), PI],
	["badge_left", Vector3(3,31,8.73), PI],
	["badge_right", Vector3(-3,31,8.73), PI]]
]
const DETOURS := [
	[Vector3(10.6,0,13), "badge_hook",Vector3(10.6,0,13)],
	[Vector3(-17,0,14),Vector3(-17,0,0),"badge_cuff",Vector3(-17,0,0),Vector3(-17,0,14)],
	[Vector3(44.5,0,0),"badge_rim",Vector3(44.5,0,0)],
	[Vector3(30,6.6,2),"badge_die",Vector3(30,6.6,2)],
	[Vector3(-5.71,31,6.79),"badge_right","badge_press","badge_left","badge_press",Vector3(-5.71,31,6.79)]
]
const VIA := [Vector3(0,0,13),"clinic_a", Vector3(48.4,0,0),"pump_link","hide_lamp"]
var draft := OS.get_cmdline_user_args().has("--draft-mounts")
var regions := {}
var samples := 0
var sight := 0
var trace := 0.0
var returns := 0
var entry_scan := 0


func _test() -> void:
	Player.install_inputs()
	for c in 5:
		world = WorldScene.new()
		root.add_child(world)
		plan = world.build(c,{})
		avatar = Player.new()
		root.add_child(avatar)
		avatar.set_physics_process(false)
		avatar.place(plan.spawn,plan.yaw)
		distance = 0.
		scans = 0
		seen.clear()
		regions.clear()
		await physics_frame
		await physics_frame
		if not _preflight(c):
			break
		for item in RIG[c]:
			_take_region(item[0],item[1],item[2])
		if regions.size() != RIG[c].size():
			avatar.free()
			world.free()
			break
		await physics_frame
		_validate_empty_space(c)
		var pivot: int = ROUTES[c].find(VIA[c])
		if pivot == -1:
			_fail("missing route turn %d" % c)
			break
		_run(ROUTES[c].slice(0,pivot+1))
		var start := distance
		_visit(c)
		var extra := distance-start
		_run(ROUTES[c].slice(pivot+1))
		if scans != plan.stations.size():
			_fail("unvisited original devices %d/%d" % [scans,plan.stations.size()])
		trace += distance
		print("FIELD_DETOUR chapter=%d m=%.2f detour_section_m=%.2f baseline_hits=%d overlay_hits=%d" % [
			c+1,distance,extra,scans,regions.size()])
		avatar.place(plan.spawn,plan.yaw)
		seen.clear()
		distance = 0.
		world.sync_state({"completed":[]})
		await physics_frame
		_guide(c)
		if seen.size() != GUIDE[c].split(" ").size():
			_fail("stock guide path changed")
		print("FIELD_DEFAULT chapter=%d guide_m=%.2f stations=%d" % [c+1,distance,seen.size()])
		_verify_anchors(c)
		await _recover(c)
		avatar.free()
		world.free()
		await physics_frame
	print("FIELD_DRAFT " if draft else "FIELD_SITES ", "PASS" if failures==0 else "FAIL",
		" checks=",samples, " physical_rays=",sight," traced_m=",snappedf(trace,.01)," return_probes=",returns, " original_aim=",entry_scan," issues=",failures)
	quit(0 if failures==0 else 1)


func _take_region(id: String, p: Vector3, yaw: float) -> void:
	var area := world.find_child(id,true,false) as Area3D
	if draft and area == null:
		_add_region(id,p,yaw)
		return
	if draft or area == null:
		_fail("missing real mount or mixed draft mode: "+id)
		return
	var tag := area.get_parent()
	if tag.get_meta("id","")!=id or str(tag.get_meta("label","")).is_empty():
		_fail("missing contact metadata: "+id)
		return
	if area.collision_mask!=0 or area.collision_layer!=4 or area.monitorable or area.monitoring:
		_fail("unexpected ray collision setup: "+id)
	if not area.global_position.is_equal_approx(p+U*1.35) or not area.global_basis.is_equal_approx(Basis(U,yaw)):
		_fail("mount pose differs: "+id)
	var collision := area.get_child(0) as CollisionShape3D
	if not collision or not collision.shape is BoxShape3D or not collision.shape.size.is_equal_approx(Vector3(1.04,1.02,.12)):
		_fail("mount shape differs: "+id)
		return
	regions[id]=area


func _add_region(id: String, p: Vector3, yaw: float) -> void:
	# Area layer 4 is visible to Player.scan but not standing and crouching
	# capsule queries. Do not use station() here; it creates a solid pedestal.
	var area := Area3D.new()
	area.name = id
	area.set_meta("id",id)
	area.set_meta("label",id)
	area.monitoring = false
	area.monitorable = false
	area.collision_layer = 4
	area.collision_mask = 0
	area.position = p+U*1.35
	area.rotation.y = yaw
	var shape := BoxShape3D.new()
	shape.size = Vector3(1.04,1.02,.12)
	var collision := CollisionShape3D.new()
	collision.shape = shape
	area.add_child(collision)
	world.add_child(area)
	regions[id] = area


func _validate_empty_space(c: int) -> void:
	var space := root.world_3d.direct_space_state
	var existing := PhysicsShapeQueryParameters3D.new()
	existing.exclude = [avatar.get_rid()]
	for item in RIG[c]:
		var area: Area3D = regions[item[0]]
		existing.transform = area.global_transform
		existing.shape = area.get_child(0).shape
		if not space.intersect_shape(existing,1).is_empty():
			_fail("mount intersects old collision geometry: "+item[0])
		var _floor: Vector3 = item[1]
		var tangent := area.global_basis.x
		var out := area.global_basis.z
		for x in [-.50,0.,.50]:
			for d in [1.5,1.93,2.42]:
				var p: Vector3 = _floor+out*d+tangent*x
				var grounding := PhysicsRayQueryParameters3D.create(p+U*.11,p-U*.13)
				grounding.exclude = [avatar.get_rid()]
				var hit := space.intersect_ray(grounding)
				if hit.is_empty() or hit.normal.y<.94:
					_fail("unsupported approach "+item[0])
				# A stricter capsule than gameplay: +12 cm radial clearance.
				var shape := CapsuleShape3D.new()
				shape.height = Player.HEIGHT
				shape.radius = Player.RADIUS+.12
				existing.shape = shape
				existing.transform = Transform3D(Basis.IDENTITY,p+U*(Player.HEIGHT*.5+.03))
				if not space.intersect_shape(existing,1).is_empty():
					_fail("narrow approach "+item[0])
				for height in [Player.EYE, Player.LOW_EYE]:
					var ray := PhysicsRayQueryParameters3D.create(p+U*height,area.global_position)
					ray.exclude = [avatar.get_rid()]
					ray.collide_with_areas = true
					var found := space.intersect_ray(ray)
					if found.get("collider") != area:
						_fail("occluded "+item[0]+" at "+str(p))
					samples+=1
		print("FIELD_SITE id=",item[0]," foot=",item[1]," probe=",_floor+out*1.93,
			" yaw_deg=",snappedf(rad_to_deg(item[2]),.1))


func _visit(c: int) -> void:
	for step in DETOURS[c]:
		if step is Vector3:
			if not _reach(step):
				_fail("detour blocked at %s to %s" % [avatar.position,step])
				return
			continue
		var area: Area3D = regions[step]
		var probe := area.global_position-U*1.35+area.global_basis.z*1.93
		if not _reach(probe):
			_fail("probe blocked at %s to %s" % [avatar.position,probe])
			return
		for low in [false,true]:
			avatar._change_height(low)
			avatar.camera.position.y = Player.LOW_EYE if low else Player.EYE
			avatar.camera.look_at(area.global_position,U)
			avatar.scan()
			if avatar.target_id != step or avatar.crouched != low:
				_fail("missed contact "+step+" actual "+avatar.target_id)
			sight+=1
		avatar._change_height(false)
		avatar.camera.position.y = Player.EYE

func _recover(c: int) -> void:
	# Separate recovery tests, NOT part of traced distance above. Place the
	# actor at each candidate probe, feed the original compass each real
	# destination in turn and ensure it can rejoin the graph without editing
	# the guide. Include lateral errors to expose bad closest-edge snapbacks.
	var before := returns
	var scanned := entry_scan
	for id in plan.stations:
		var p: Vector3 = plan.probes[id]
		for h in [Player.EYE,Player.LOW_EYE]:
			var from: Vector3 = p+U*h
			var ray := PhysicsRayQueryParameters3D.create(from,from+from.direction_to(plan.targets[id])*Player.REACH)
			ray.exclude = [avatar.get_rid()]
			ray.collide_with_areas = true
			if root.world_3d.direct_space_state.intersect_ray(ray).get("collider") != plan.stations[id]:
				_fail("covered existing input "+id)
			entry_scan+=1
	for item in RIG[c]:
		var area: Area3D = regions[item[0]]
		var exact := area.global_position-U*1.315+area.global_basis.z*1.93
		var goals: PackedStringArray = GUIDE[c].split(" ")
		for id in goals:
			for offset in [-.46,0.,.46]:
				avatar.place(exact+area.global_basis.x*offset,area.rotation.y)
				seen.clear()
				if id=="clinic_exit":
					seen.append("clinic_gate")
				world.sync_state({"completed":seen})
				await physics_frame
				_follow(id)
				if not id in seen:
					_fail("failed to resume "+item[0]+" to "+id)
				returns+=1
	print("FIELD_RESUME chapter=%d contact_returns=%d original_rays=%d" % [c+1,returns-before,entry_scan-scanned])

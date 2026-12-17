extends SceneTree
## Godot_v4.5.1-stable_win64_console.exe --headless --fixed-fps 60 --path . --script res://tests/world_routes.gd
## Append -- 0 2 for selected zero-based chapters. No teleportation along a run:
## descend/ascend slopes with the real capsule and move_and_slide(), then use
## the player's actual camera ray. Does not depend on editor navigation meshes.
const WorldScene := preload("res://scripts/world.gd")
const Player := preload("res://scripts/player.gd")
const Missions := preload("res://scripts/missions.gd")
const ROUTES := [
	["save",Vector3(0,0,30),"hide",Vector3(0,0,19),Vector3(0,0,13),Vector3(-12,0,13),Vector3(-12,0,6),
	Vector3(-16,0,5.8), "dock_log",Vector3(-12,0,6),Vector3(-9,0,6),Vector3(-9,0,-8.23),
	"dock_power", "hide_shed",Vector3(-9,0,-8.23),Vector3(-9,0,-6),Vector3(-4,0,-6),Vector3(0,0,-6),
	Vector3(10.6,0,-6),Vector3(10.6,0,5.1),"dock_key","hide_load",Vector3(19,0,0),Vector3(0,0,0),
	Vector3(0,0,-25),"hide_radio",Vector3(0,0,-25),"dock_radio",Vector3(0,0,-12),Vector3(16,0,-12),
	Vector3(16,0,-16),Vector3(16,3.5,-29),"dock_exit"],
	["save","hide","clinic_sign",Vector3(-9,0,14),"hide_clinic_a",Vector3(-9,0,14),"clinic_a",
	Vector3(9,0,14),"hide_clinic_b",Vector3(9,0,14),"clinic_b",Vector3(17,0,14),Vector3(17,0,-14),
	"clinic_c",Vector3(9,0,-14),"hide_clinic_c",Vector3(9,0,-14),Vector3(-9,0,-14),"hide_quarantine",
	Vector3(-9,0,-14),"clinic_help",Vector3(-17,0,-14),Vector3(-17,0,-23),"clinic_gate",Vector3(0,0,-23),
	Vector3(0,0,-34),Vector3(0,4.8,-44),"clinic_exit"],
	["save","hide",Vector3(0,0,25),Vector3(-24,0,25),Vector3(-24,0,22),Vector3(-24,5,6),"hide_upper_0",
	Vector3(-24,5,-2),Vector3(-15,5,-2),"archive_b",Vector3(-15,5,-17.5),Vector3(15,5,-17.5),"archive_c",
	Vector3(15,5,-2),Vector3(24,5,-2),"hide_upper_2",Vector3(24,5,6),Vector3(24,0,22),Vector3(24,0,25),Vector3(10.57,0,25),
	"hide_wet",Vector3(10.57,0,0),Vector3(44.5,0,0),Vector3(48.4,0,0),Vector3(44.5,0,0),Vector3(44.5,0,-11),
	Vector3(47,0,-11),Vector3(65,-4.8,-11),Vector3(68,-4.8,-11),Vector3(68,-4.8,0),"archive_echo",Vector3(68,-4.8,0),
	Vector3(68,-4.8,11),Vector3(65,-4.8,11),Vector3(47,0,11),Vector3(44.5,0,11),Vector3(44.5,0,0),Vector3(10.57,0,0),
	"archive_log",Vector3(10.57,0,-21.65),Vector3(-10.57,0,-21.65),"archive_a","hide_dry",
	Vector3(-10.57,0,-21.65),Vector3(-4.3,0,-21.65),"archive_deck",Vector3(0,0,-25.7),Vector3(0,0,-32),"archive_exit"],
	["save","hide",Vector3(0,0,31),Vector3(0,0,5.3),"pump_a",Vector3(-14.655,0,1.5),Vector3(-24.5,0,1.5),
	"hide_reprise",Vector3(-24.5,0,1.5),"pump_trace",Vector3(-14.655,0,1.5),"hide_engine",Vector3(-14,0,5.3),
	"pump_b","hide_pipe",Vector3(14,0,-6),Vector3(14,0,32),Vector3(30,0,32),Vector3(30,0,28),Vector3(30,6.6,8),
	"pump_link",Vector3(30,6.6,2),"hide_gantry_2",Vector3(30,6.6,2),Vector3(-30,6.6,2),"hide_gantry_0",
	Vector3(-30,6.6,-17),Vector3(-4.45,6.6,-17),"pump_c",Vector3(0,6.6,-19),Vector3(0,6.6,-22),Vector3(0,0,-36),
	Vector3(0,0,-37),Vector3(-19,0,-37),Vector3(-19,0,-31.5),"pump_cool",Vector3(-19,0,-31.5),Vector3(-19,0,-37),
	Vector3(0,0,-37),"pump_exit"],
	["save","hide","tower_lens",Vector3(13,0,13.5),Vector3(13,0,10),Vector3(13,6.2,-10),
	"hide_tower_1",Vector3(13,6.2,-13.5),Vector3(9,6.2,-13.5),Vector3(-9,12.4,-13.5),Vector3(-13,12.4,-13.5),
	"hide_tower_2",Vector3(-13,12.4,-13.5),Vector3(-13,12.4,-26.96),"tower_relay","hide_relay",
	Vector3(-13,12.4,-19.81),Vector3(-13,12.4,-10),Vector3(-13,18.6,10),"hide_tower_3",Vector3(-13,18.6,13.5),
	Vector3(-9,18.6,13.5),Vector3(9,24.8,13.5),Vector3(13,24.8,13.5),"hide_tower_4",Vector3(13,24.8,10),
	Vector3(13,31,-10),Vector3(13,31,-13.5),Vector3(6,31,-13.5),"tower_signal","tower_log","hide_lamp",
	Vector3(-6,31,-13.5),Vector3(-13,31,-13.5),Vector3(-13,31,-10),Vector3(-13,37.2,10),Vector3(-13,37.2,13.5),"tower_exit"]
]
const REQUIRED := [
	"dock_power dock_key dock_log dock_radio dock_exit",
	"clinic_a clinic_b clinic_c clinic_sign clinic_help clinic_gate clinic_exit",
	"archive_a archive_b archive_c archive_log archive_echo archive_deck archive_exit",
	"pump_a pump_b pump_c pump_cool pump_link pump_trace pump_exit",
	"tower_lens tower_relay tower_log tower_signal tower_exit"
]
const GUIDE := [
	"dock_power dock_key dock_radio dock_exit",
	"clinic_a clinic_b clinic_c clinic_b clinic_gate clinic_exit",
	"archive_b archive_c archive_a archive_deck archive_exit",
	"pump_a pump_b pump_exit",
	"tower_lens tower_relay tower_signal tower_exit tower_signal tower_exit"
]
var avatar
var world
var plan: Dictionary
var distance := 0.0
var scans := 0
var failures := 0
var seen: Array[String] = []


func _initialize() -> void:
	call_deferred("_test")


func _test() -> void:
	Player.install_inputs()
	var selection := OS.get_cmdline_user_args()
	for chapter in 5:
		if selection.size() > 0 and not selection.has(str(chapter)):
			continue
		if chapter >= ROUTES.size():
			_fail("Missing chapter route %s" % chapter)
			continue
		world = WorldScene.new()
		root.add_child(world)
		plan = world.build(chapter,{})
		avatar = Player.new()
		root.add_child(avatar)
		avatar.set_physics_process(false)
		avatar.place(plan.spawn,plan.yaw)
		distance = 0.0
		scans = 0
		seen.clear()
		await physics_frame
		await physics_frame
		if _preflight(chapter):
			_run(ROUTES[chapter])
		for id in plan.stations:
			if not seen.has(id):
				_fail("not physically visited: %s" % id)
		print("WORLD ROUTE chapter=%d walked=%.1fm scans=%d/%d patrol=%d issues=%d" % [
			chapter,distance,scans,plan.stations.size(),plan.patrol.size(),failures])
		# Independent run from the entry, no station teleporting. This time take
		# only the moving compass as guidance, skipping the optional shortcuts.
		avatar.place(plan.spawn,plan.yaw)
		seen.clear()
		distance = 0
		world.sync_state({"completed":seen})
		await physics_frame
		_guide(chapter)
		print("WORLD GUIDE chapter=%d walked=%.1fm reached=%d issues=%d" % [chapter,distance,seen.size(),failures])
		if chapter in [2,3]:
			avatar.place(plan.spawn,plan.yaw)
			seen.clear()
			distance = 0
			world.sync_state({"completed":seen})
			await physics_frame
			var alternate := "pump_a pump_c pump_a pump_b pump_cool pump_exit" if chapter==3 else "archive_echo archive_log archive_a archive_c archive_b archive_deck archive_exit"
			_follow(alternate)
			print("WORLD ALTERNATE chapter=%d walked=%.1fm reached=%d issues=%d" % [chapter,distance,seen.size(),failures])
		_verify_state(chapter)
		_verify_anchors(chapter)
		if chapter in [1,3,4]:
			_verify_branches(chapter)
		avatar.free()
		world.free()
		await physics_frame
	print("WORLD ROUTES ", "PASS" if failures == 0 else "FAIL: %d" % failures)
	quit(0 if failures == 0 else 1)


func _preflight(chapter: int) -> bool:
	var unique := {}
	for body in world.find_children("*","CollisionObject3D",true,false):
		if not body.has_meta("id"):
			continue
		var id: String = body.get_meta("id")
		if unique.has(id) or str(body.get_meta("label","")).is_empty():
			_fail("Duplicate or blank fixture: " + id)
			return false
		unique[id] = body
	for id in REQUIRED[chapter].split(" "):
		if not unique.has(id):
			_fail("Missing mission fixture: " + id)
			return false
	if unique.size() != plan.targets.size() or not unique.has("save") or not unique.has("hide"):
		_fail("Mismatch in fixture membership")
		return false
	var enemy_distance: float = plan.spawn.distance_to(plan.patrol[0])
	if enemy_distance < 12.0:
		_fail("Patrol spawn too near the player: %.1f m" % enemy_distance)
		return false
	var shape := CapsuleShape3D.new()
	shape.radius = Player.RADIUS
	shape.height = Player.HEIGHT
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = shape
	query.exclude = [avatar.get_rid()]
	query.transform = Transform3D(Basis.IDENTITY, plan.spawn + Vector3.UP * Player.HEIGHT/2.0)
	if not root.world_3d.direct_space_state.intersect_shape(query,1).is_empty():
		_fail("player spawn intersects fixed geometry")
		return false
	return true


func _run(route: Array) -> void:
	for waypoint in route:
		var is_station := waypoint is String
		var point: Vector3 = plan.probes[waypoint] if is_station else waypoint
		if not _reach(point):
			_fail("cannot reach %s %s; stopped at %s" % [waypoint,point,avatar.position])
			return
		if not is_station:
			continue
		avatar.camera.look_at(plan.targets[waypoint],Vector3.UP)
		avatar.scan()
		if avatar.target_id != waypoint:
			_fail("ray expected %s, detected '%s' from %s" % [waypoint,avatar.target_id,avatar.position])
		else:
			scans += 1
			seen.append(waypoint)
			world.sync_state({"completed":seen, "active":[]})


func _reach(point: Vector3) -> bool:
	for frame in 1600:
		var before: Vector3 = avatar.position
		var delta := point - before
		if absf(delta.y) < 0.23 and Vector2(delta.x,delta.z).length() < 0.085:
			return true
		var gravity := -0.10 if avatar.is_on_floor() else maxf(-15.0,avatar.velocity.y-20.0/60.0)
		avatar.velocity = Vector3(delta.x,0,delta.z).normalized()*Player.WALK + Vector3.UP*gravity
		avatar.move_and_slide()
		distance += before.distance_to(avatar.position)
		if frame > 4 and before.distance_to(avatar.position) < 0.00001:
			return false
	return false


func _guide(chapter: int) -> void:
	_follow(GUIDE[chapter])


func _follow(names: String) -> void:
	for id in names.split(" "):
		var best := INF
		var stuck := 0
		for frame in 6200:
			var before: Vector3 = avatar.position
			var to_target: Vector3 = plan.targets[id]
			var marker: Vector3 = world.waypoint_for(before,id)
			avatar.camera.look_at(to_target,Vector3.UP)
			avatar.scan()
			if avatar.target_id == id and before.distance_to(plan.probes[id]) < 1.19:
				seen.append(id)
				world.sync_state({"completed":seen})
				break
			var delta := marker-before
			var gravity := -0.10 if avatar.is_on_floor() else maxf(-15.0,avatar.velocity.y-20.0/60.0)
			avatar.velocity = Vector3(delta.x,0,delta.z).normalized()*Player.WALK + Vector3.UP*gravity
			avatar.move_and_slide()
			distance += before.distance_to(avatar.position)
			stuck = stuck+1 if before.distance_to(avatar.position)<0.0001 else 0
			best = minf(before.distance_to(to_target),best)
			if frame == 6199 or stuck > 5:
				_fail("compass %s blocked at %s aiming %s closest=%.1f" % [id,before,marker,best])
				return


func _verify_state(chapter: int) -> void:
	world.configure({"performance":true,"reduced_motion":true})
	if world._moon.shadow_enabled or world._motion:
		_fail("performance/reduced motion not applied")
	world.configure({"performance":false,"reduced_motion":false})
	if not world._motion or world._moon.shadow_enabled != (chapter==0 or chapter==4):
		_fail("performance/motion restore failed")
	for id in world.gates:
		var panel: StaticBody3D = world.gates[id]
		world.sync_state({"completed":[]})
		if not panel.visible or panel.collision_layer==0:
			_fail("unearned path is open: "+id)
		world.sync_state({"completed":[id]})
		if panel.visible or panel.collision_layer>0:
			_fail("unlocked path remains obstructed: "+id)
	match chapter:
		0:
			world.sync_state({"completed":["dock_power"]})
			if world._power_lights.size()!=6 or not world._power_lights[0].visible:
				_fail("six work lamps did not activate")
		2:
			world.sync_state({"archive_fault":true})
			if world._status.archive_deck[1].text!="!":
				_fail("no jam marker")
			world.sync_state({"archive_fault":false})
			if world._status.archive_deck[1].text=="!":
				_fail("jam marker stuck")
		3:
			world.sync_state({"pressure":9,"active":["pump_a","pump_b","pump_c"]})
			for sign in world._gauges:
				if not sign.text.contains("过载"):
					_fail("no overload sign")
			world.sync_state({"pressure":7,"active":["pump_a","pump_b"]})
			for sign in world._gauges:
				if sign.text.contains("过载") or not sign.text.contains("7 / 7"):
					_fail("pressure sign not reset")
		4:
			world.sync_state({"channel":"proof"})
			for sign in world._gauges:
				if not sign.text.contains("公开时码"):
					_fail("end channel differs from monitor")


func _verify_anchors(chapter: int) -> void:
	# Independent audit of all graph edges, not just objectives reached on a
	# particular playthrough. Lift the sample capsule by 0.09m to avoid reporting
	# valid footholds on sloped surfaces as penetrations; probe the floor too.
	world.sync_state({"completed":world.gates.keys()})
	var space := root.world_3d.direct_space_state
	var body := PhysicsShapeQueryParameters3D.new()
	var shape := CapsuleShape3D.new()
	shape.radius = Player.RADIUS
	shape.height = Player.HEIGHT
	body.shape = shape
	body.exclude = [avatar.get_rid()]
	var ray := PhysicsRayQueryParameters3D.new()
	ray.exclude = [avatar.get_rid()]
	var visited := 0
	for edge: Vector2i in world.course.edges:
		var a: Vector3 = world.course.anchors[edge.x]
		var b: Vector3 = world.course.anchors[edge.y]
		var count := ceili(a.distance_to(b) / 0.43)
		for j in range(count+1):
			var foot := a.lerp(b,float(j)/count)
			ray.from = foot + Vector3.UP*0.29
			ray.to = foot - Vector3.UP*0.29
			var hit := space.intersect_ray(ray)
			if hit.is_empty() or hit.normal.y < 0.72:
				_fail("graph floor break at %s between %s and %s" % [foot,a,b])
				break
			body.transform = Transform3D(Basis.IDENTITY,foot+Vector3.UP*1.0)
			if not space.intersect_shape(body,1).is_empty():
				_fail("graph obstacle at %s between %s and %s" % [foot,a,b])
				break
			visited += 1
	if chapter == 2:
		# From the lip the lower recorder should be visible; the two floor
		# baffles must hide a person, with a clear lane around each end.
		ray.from = Vector3(49.24,1.62,0)
		ray.to = plan.targets.archive_echo
		var hit := space.intersect_ray(ray)
		if not hit.is_empty() and hit.collider != plan.stations.archive_echo:
			_fail("well overlook cannot see the recorder: %s" % hit.position)
		for side: int in [-1,1]:
			ray.from = Vector3(65.97,-3.18,8*side)
			ray.to = Vector3(65.97,-3.18,4*side)
			if space.intersect_ray(ray).is_empty():
				_fail("well baffle does not block sight")
			ray.from = Vector3(68,-3.18,8*side)
			ray.to = Vector3(68,-3.18,4*side)
			if not space.intersect_ray(ray).is_empty():
				_fail("well return lane blocked")
	print("WORLD GRAPH chapter=%d edges=%d clearance_samples=%d" % [chapter,world.course.edges.size(),visited])


func _verify_branches(chapter: int) -> void:
	var campaign := Missions.new()
	campaign.begin(chapter,{})
	var before := failures
	var cases := 0
	if chapter == 1:
		campaign.interact("clinic_help")
		_branch(campaign,["occupied"])
		for id in ["clinic_a","clinic_c","clinic_help"]:
			campaign.interact(id)
		_branch(campaign,["departed"])
		campaign.begin(1,{})
		_branch(campaign,["occupied"])
		cases = 3
	elif chapter == 3:
		_branch(campaign,["pending"])
		campaign.interact("pump_a")
		campaign.interact("pump_b")
		_branch(campaign,["wet"])
		campaign.interact("pump_c")
		_branch(campaign,["overload"])
		campaign.interact("pump_a")
		_branch(campaign,["pending"])
		campaign.interact("pump_cool")
		_branch(campaign,["dry"])
		cases = 5
	else:
		# Go through the real cross-chapter handoffs; a made-up 'rescued' or
		# 'route' value in a save is not permitted to fabricate an outcome.
		for witness in [false,true]:
			campaign.begin(1,{})
			if witness:
				for id in ["clinic_a","clinic_c","clinic_help"]:
					campaign.interact(id)
			campaign.begin(2,campaign.snapshot())
			if witness:
				campaign.interact("archive_log")
			campaign.begin(3,campaign.snapshot())
			var valves: Array = ["pump_cool","pump_c","pump_b"] if witness else ["pump_a","pump_b"]
			for id in valves:
				campaign.interact(id)
			campaign.interact("pump_exit")
			campaign.begin(4,campaign.snapshot())
			for id in ["tower_lens","tower_relay","tower_log"]:
				campaign.interact(id)
			var expected: Array = ["dry","witness"] if witness else ["wet","missing"]
			_branch(campaign,expected,true)
			cases += 1
			var modes: Array = ["seal","air","proof","seal"] if witness else ["seal","air","seal"]
			for mode in modes:
				campaign.interact("tower_signal")
				_branch(campaign,expected+[mode],mode=="air")
				cases += 1
	campaign.free()
	print("WORLD CONSEQUENCES chapter=%d actual_and_reloaded=%d mismatch=%d" % [chapter,cases,failures-before])


func _branch(campaign: Node, expected: Array, beam := false) -> void:
	var snapshot: Dictionary = campaign.snapshot()
	var saved: Dictionary = JSON.parse_string(JSON.stringify(snapshot))
	world.sync_state(snapshot)
	var check := Missions.new()
	check.begin(int(saved.chapter),saved)
	var viewport := SubViewport.new()
	viewport.own_world_3d = true
	root.add_child(viewport)
	var cold := WorldScene.new()
	viewport.add_child(cold)
	cold.build(int(saved.chapter),{})
	cold.configure({"performance":true,"reduced_motion":true})
	cold.sync_state(check.snapshot())
	for scene in [world,cold]:
		var actual := []
		for key in scene.aftermath.layers:
			var layer: Node3D = scene.aftermath.layers[key]
			if layer.get_child_count()==0 or not layer.find_children("*","CollisionObject3D",true,false).is_empty():
				_fail("empty or gameplay-affecting branch: "+key)
			if layer.is_visible_in_tree():
				actual.append(key)
		for part in scene.signal_optics:
			if part.visible!=beam:
				_fail("optics wrong for %s" % [expected])
		if actual.size()!=expected.size() or not actual.all(func(id): return expected.has(id)):
			_fail("replay needs %s got %s" % [expected,actual])
		if scene.targets.size()!=plan.targets.size():
			_fail("cosmetic change altered active id count")
	viewport.free()
	check.free()


func _fail(reason: String) -> void:
	failures += 1
	printerr("WORLD FAIL: ",reason)


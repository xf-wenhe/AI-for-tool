extends "res://tests/world_routes.gd"
## No menus or IO: 3 physical passages and 3 compass-only routes, plus
## capsule/headroom probes, both sides of all locks and real tide state.
const Passage := preload("res://scripts/ferry_mission.gd")
const ZONES := [
	[Vector3(0,0,38),"stern"],[Vector3(0,0,0),""],[Vector3(5.5,0,0),""],
	[Vector3(-11,0,0),"west"],[Vector3(11,0,-9.89),"east"],
	[Vector3(-11,0,10.09),""],[Vector3(-11,4.2,0),""],[Vector3(7.93,0,0),""]
]
var story
var wet := false
var was_on_weather_deck := false


func _test() -> void:
	Player.install_inputs()
	for lap in 8:
		story = Passage.new()
		root.add_child(story)
		story.begin()
		world = WorldScene.new()
		root.add_child(world)
		plan = world.build_ferry(story.spec())
		world.configure({"performance":lap%2==0,"reduced_motion":lap%2==1})
		world.sync_state(story.snapshot())
		avatar = Player.new()
		root.add_child(avatar)
		avatar.set_physics_process(false)
		avatar.place(plan.spawn,plan.yaw)
		distance = 0
		seen.clear()
		scans = 0
		wet = false
		was_on_weather_deck = false
		await physics_frame
		await physics_frame
		_before()
		var side := [0,-1,1][lap%3] as int
		if lap<3:
			_passage(side)
		elif lap<6:
			_compass(side)
		else:
			_detour(-1 if lap==6 else 1)
		print("FERRY MAP lap=",lap," weather=",side," scans=",scans," metres=",snappedf(distance,0.1)," issues=",failures)
		if lap==0:
			_verify_anchors(-1)
		world.free()
		avatar.free()
		story.free()
		if failures:
			break
	print("FERRY MAP ", "PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)


func _before() -> void:
	for pair in ZONES:
		if world.tide_zone(pair[0])!=pair[1]:
			_fail("zone at %s" % pair[0])
	for id in Passage.IDS:
		if not id in plan.targets or not id in plan.stations or not id in plan.probes:
			_fail("missing station "+id)
	if plan.targets.size()!=7:
		_fail("wrong station count")
	if world.ferry.wet_layers.east.visible or not world.ferry.wet_layers.west.visible:
		_fail("initial tide visual")
	for id in world.gates:
		_obstructed(id,true)
	if avatar.test_move(avatar.global_transform,Vector3(0,0,-0.03)):
		_fail("spawn overlaps")


func _obstructed(id: String,closed: bool) -> void:
	var door: StaticBody3D = world.gates[id]
	for offset in [-1.0,1.0]:
		var center := door.position+Vector3.UP*1.37
		var ray := PhysicsRayQueryParameters3D.create(center+Vector3.BACK*offset,center-Vector3.BACK*offset)
		ray.exclude = [avatar.get_rid()]
		var hit := root.world_3d.direct_space_state.intersect_ray(ray)
		if (not hit.is_empty())!=closed or door.visible!=closed:
			_fail("wrong shutter %s desired closed=%s hit=%s" % [id,closed,hit])


func _operate(id: String) -> void:
	avatar.camera.look_at(plan.targets[id],Vector3.UP)
	avatar.scan()
	if avatar.target_id!=id:
		_fail("ray wanted %s saw %s" % [id,avatar.target_id])
		return
	var answer: Dictionary = story.interact(id)
	if answer.get("event","")=="locked":
		_fail("mission refused %s: %s" % [id,answer])
	scans += 1
	seen.append(id)
	var state: Dictionary = story.snapshot()
	world.sync_state(state)
	for item in [["ferry_horn",state.horn],["ferry_sounder",state.sounder]]:
		if (world._status[item[0]][1].text=="OK")!=item[1]:
			_fail("stale circuit lamp: "+item[0])
	if id in ["ferry_bridge","ferry_wheel"]:
		_obstructed("ferry_fore",false)
		_obstructed("ferry_bridge",id!="ferry_bridge")
		_obstructed("ferry_wheel",id!="ferry_wheel")
		# Full tide reversal, warning, and freeze cannot move an open shutter.
		story.tick(20.1,"")
		world.sync_state(story.snapshot())
		if not world.ferry.notices.back().text.contains("即将换舷"):
			_fail("no four-second deck advisory")
		story.tick(4.1,"")
		world.sync_state(story.snapshot())
		if not world.ferry.wet_layers.east.visible or world.ferry.wet_layers.west.visible:
			_fail("visual did not swap")
		story.set_tide_hold(true)
		world.sync_state(story.snapshot())
		_obstructed("ferry_fore",false)
		_obstructed(id,false)


func _route(points: Array) -> void:
	for item in points:
		if failures:
			return
		var p: Vector3 = plan.probes[item] if item is String else item
		if not _reach(p):
			_fail("route blocked at %s aiming %s" % [avatar.position,p])
			return
		var sector: String = world.tide_zone(avatar.position)
		story.tick(0.01,sector)
		world.sync_state(story.snapshot())
		if sector in ["west","east"]:
			was_on_weather_deck = true
			wet = story.snapshot().wet
		if item is String:
			_operate(item)


func _passage(side: int) -> void:
	_route(["ferry_phone",Vector3(0,0,34.19),Vector3(0,0,28.48)])
	if side==0:
		_route(["ferry_bridge",Vector3(0,0,28.48),Vector3(0,0,12),Vector3(0,0,-12.88)])
	else:
		_route([Vector3(0,0,14),Vector3(side*11,0,14),Vector3(side*11,0,5),
			Vector3(side*11,0,-12.88),"ferry_wheel",Vector3(0,0,-12.88)])
	if was_on_weather_deck!=(side!=0) or wet!=(side<0):
		_fail("wet zone choice did not match")
	_route([Vector3(0,0,-17.52),Vector3(side*10,0,-17.52),Vector3(side*10,0,-19),
		Vector3(side*10,4.2,-32),Vector3(side*10,4.2,-35),Vector3(-6,4.2,-35),
		"ferry_horn","ferry_sounder","ferry_horn",Vector3(-6,4.2,-35),
		Vector3(-side*10,4.2,-35),Vector3(-side*10,4.2,-32),Vector3(-side*10,0,-19),
		Vector3(-side*10,0,-17.52),Vector3(0,0,-17.52),Vector3(0,0,-12.88)])
	if side!=0:
		_route([Vector3(5.5,0,-12.88),Vector3(5.5,0,14)])
	_route([Vector3(0,0,14),Vector3(0,0,40.45),"ferry_voice","ferry_silent","ferry_silent"])
	if story.snapshot().ending!="silent":
		_fail("passage failed to finish")


func _compass(side: int) -> void:
	_follow("ferry_phone")
	if side==0:
		_follow("ferry_bridge")
	else:
		_run([Vector3(0,0,34.19),Vector3(0,0,14),Vector3(11*side,0,14),Vector3(11*side,0,8)])
		_follow("ferry_wheel")
	_follow("ferry_horn ferry_sounder ferry_horn ferry_silent ferry_voice")
	scans = seen.size()
	if scans!=7:
		_fail("wrong compass count")


func _detour(side: int) -> void:
	# A player who passes the phone to explore the boat before taking the
	# call should never be guided through the timber rear wall or the mast.
	_run([Vector3(0,0,36.04),Vector3(11.6*side,0,36.04),Vector3(11.6*side,0,44.03),Vector3(0,0,44.03)])
	_follow("ferry_phone ferry_bridge")
	_run([Vector3(0,0,28.48),Vector3(0,0,-19),Vector3(0,4.2,-32),Vector3(0,4.2,-35),Vector3(13.02*side,4.2,-35),
		Vector3(13.02*side,4.2,-47.17),Vector3(0,4.2,-47.17)])
	_follow("ferry_sounder ferry_horn ferry_silent")
	scans = seen.size()
	if scans!=5:
		_fail("detour count")


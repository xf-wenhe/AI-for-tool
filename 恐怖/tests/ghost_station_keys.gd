extends SceneTree
## A physical input check of the independent geometry, NOT a mission/ending
## or an integrated menu check. One spawn, then only the normal player
## controller and compass: W, arrow keys, C, F, E. No camera writes.
const World := preload("res://scripts/world.gd")
const Space := preload("res://assets/world/ghost_station.gd")
const Player := preload("res://scripts/player.gd")


class Driver:
	extends "res://scripts/walk_campaign.gd"
	var mode := "play"
	var chapter := 0
	var level
	var mission_status := {"objective":"测四站，上中塔"}
	var world
	var player
	var stalker = null
	var station
	var measurements := {}
	var hits := []
	var crouch_hits := 0
	var dim_hits := 0
	var arrived := false

	func _find_hub() -> bool:
		for frame in 6150:
			await get_tree().physics_frame
			var p: Vector3 = player.global_position
			if station.at_hub(p):
				_release()
				if index_crouches:
					_key(KEY_C,true)
				arrived = true
				return true
			var marker: Vector3 = world.waypoint_for(p,station.HUB_TARGET)
			_steer(marker-p,true)
		return _fail("generic relay bearing failed")

	var index_crouches := false

	func _unhandled_input(e: InputEvent) -> void:
		if not e.is_action_pressed("sw_use"):
			return
		var id: String = player.target_id
		if id not in level.stations or not station.near(id,player.global_position):
			_fail("key did not arrive at a ruler or drum")
			return
		if id in station.SITES:
			var omit: Array[RID] = [player.get_rid()]
			var trace: Dictionary = station.survey(world,id,omit)
			if trace.is_empty():
				_fail("measurement not visible through window")
				return
			measurements[id]=trace
			station.sync(world,{"readings":measurements})
		hits.append(id)
		crouch_hits+=int(player.crouched)
		dim_hits+=int(not player.light_on)

	func tour(index: int) -> bool:
		game=self
		index_crouches=index==1
		# Ordinary readable stand first. Second route shuts off the lamp and
		# remains crouched from vestibule to terminal, no alignment shortcut.
		if index==1:
			await _tap(KEY_F)
			_key(KEY_C,true)
		var order := [0,1,2,3] if index==0 else [0,3,2,1]
		var ids := []
		for i in order:
			ids.append(station.SITES[i])
		ids.append(station.BEARINGS[0])
		ids.append(station.BEARINGS[1])
		ids.append(station.ENDS[index])
		for id: String in ids:
			if hits.size()==4 and not await _find_hub():
				return false
			_action=id
			if index==1:
				_key(KEY_C,true)
			if not await _approach(id):
				return false
			if index==1:
				_key(KEY_C,true)
			var before := hits.size()
			await _tap(KEY_E)
			if hits.size()!=before+1 or hits.back()!=id:
				return _fail("E did not read "+id)
		_release()
		print("GHOST KEYS route=",index," walked=",snappedf(_distance,.01)," m max/tick=",snappedf(_peak,.0001),
			" hub=",arrived," E=",hits.size()," crouching=",crouch_hits," lamp_off=",dim_hits," footsteps=",_footfalls," keydowns=",_downs)
		return arrived and hits.size()==7 and measurements.size()==4 and _peak<.119 and _distance>475. and not failed and (index==0 or (crouch_hits==7 and dim_hits==7))

	func _phase(_stage: String,_extra: Dictionary = {}) -> void:
		pass


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	Player.install_inputs()
	var all_ok := true
	for index in 2:
		var driver := Driver.new()
		driver.station=Space.new()
		driver.world=World.new()
		root.add_child(driver.world)
		driver.level=driver.station.build(driver.world)
		driver.world.configure({"performance":index==1,"reduced_motion":index==1})
		driver.player=Player.new()
		root.add_child(driver.player)
		driver.player.configure({"look":1.,"invert":false,"reduced_motion":index==1,"performance":index==1,"fov":76.,"brightness":.82 if index==1 else 1.})
		driver.player.place(driver.level.spawn,driver.level.yaw)
		root.add_child(driver)
		if not await driver.tour(index):
			all_ok=false
		driver._release()
		driver.world.free()
		driver.player.free()
		driver.free()
		await physics_frame
		if not all_ok:
			break
	print("GHOST KEYS ", "PASS" if all_ok else "FAIL")
	quit(0 if all_ok else 1)

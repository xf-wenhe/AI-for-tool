extends SceneTree
## Genuine reachable faces using the mission, body, key inputs and compass.
## This is not a campaign or save test: start from the normal chapter spawn,
## no enemy or UI, then _only_ arrow/W/E/F events until relay response.
const Rig := preload("res://tests/tower_afterimage_fixture.gd")
const Player := preload("res://scripts/player.gd")
const Missions := preload("res://scripts/missions.gd")


class Driver:
	extends "res://scripts/walk_campaign.gd"
	var mode := "play"
	var chapter := 0
	var level
	var world: Rig
	var player: Player
	var mission: Missions
	var mission_status := {"objective":"北塔"}
	var stalker = null
	var settings := {}
	var hits := []
	var views := 0

	func _phase(_stage: String,_extra: Dictionary = {}) -> void:
		pass

	func _unhandled_input(e: InputEvent) -> void:
		if not e.is_action_pressed("sw_use"):
			return
		var id := player.target_id
		var event := mission.interact(id)
		if id!=_action or not event.checkpoint or not mission.snapshot().completed.has(id):
			_fail("bad mission use "+id)
			return
		hits.append(id)
		world.apply(settings,mission.snapshot())

	func _reach(x: float,z: float) -> bool:
		var target := Vector2(x,z)
		for frame in 690:
			await get_tree().physics_frame
			var d := target-Vector2(player.position.x,player.position.z)
			if d.length()<.28:
				_release()
				for tick in 12:
					await get_tree().physics_frame
				return true
			_steer(Vector3(d.x,0.,d.y),true)
		return _fail("blocked "+str(target)+" at "+str(player.position))

	func _see(i: int) -> bool:
		for frame in 160:
			await get_tree().physics_frame
			var d: Vector3 = Rig.LOOK[i]-player.camera.global_position
			if d.normalized().dot(-player.camera.global_basis.z)>.99965:
				_release()
				var clear := 0
				for idx: int in ([3,4,5] if i==1 else [0,1,2]):
					var point: Vector3 = Rig.Candidate.pose(idx)*Vector3(0.,1.079,-.935)
					var ray := PhysicsRayQueryParameters3D.create(player.camera.global_position,point)
					ray.exclude=[player.get_rid()]
					if player.camera.is_position_in_frustum(point) and player.get_world_3d().direct_space_state.intersect_ray(ray).is_empty():
						clear+=1
				print("WARD INPUT face=",i," at=",player.position," eye=",player.camera.global_position,
					" dir=",-player.camera.global_basis.z," grounded=",player.is_on_floor()," pillows=",clear)
				if not player.is_on_floor() or not world.ward.visible or player.light_on or clear!=3:
					return _fail("sightline or controls at "+str(player.position))
				views+=1
				return true
			_steer(d,false)
		return _fail("no view "+str(i))

	func _use(id: String) -> bool:
		_action=id
		if not await _approach(id):
			return false
		await _tap(KEY_E)
		return not failed and not hits.is_empty() and hits.back()==id

	func tour() -> bool:
		game=self
		await _tap(KEY_F)
		if world.ward.visible or not await _use("tower_lens"):
			return false
		for step in [Vector2(0,13.47),Vector2(17.71,12.76),0,Vector2(17.64,6.24),2,
					Vector2(17.60,13.52),Vector2(13.,13.50),Vector2(13,10.),Vector2(13.,-10.),
					Vector2(13.,-13.47),Vector2(12.03,-16.75),1,Vector2(13.,-13.47)]:
			if step is Vector2:
				if not await _reach(step.x,step.y):
					return false
			elif not await _see(step):
				return false
		if not await _use("tower_relay"):
			return false
		print("WARD PHYSICAL low=",settings.performance," walked=",snappedf(_distance,.01),"m max=",_peak,
			" views=",views," E=",hits," steps=",_footfalls," keydowns=",_downs)
		return not failed and views==3 and _peak<.115 and hits==["tower_lens","tower_relay"]


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	Player.install_inputs()
	var ok := true
	for low in [false,true]:
		var d := Driver.new()
		d.world=Rig.new()
		root.add_child(d.world)
		d.level=d.world.rig()
		d.mission=Missions.new()
		root.add_child(d.mission)
		d.mission.begin(4)
		d.settings={"look":1.,"invert":false,"reduced_motion":low,"performance":low,"fov":76.,"brightness":.82 if low else 1.}
		d.world.apply(d.settings,d.mission.snapshot())
		d.player=Player.new()
		root.add_child(d.player)
		d.player.configure(d.settings)
		d.player.place(d.level.spawn,d.level.yaw)
		root.add_child(d)
		if d.world.native==("prototype" in OS.get_cmdline_user_args()) or not await d.tour():
			ok=false
		d._release()
		d.world.free()
		d.player.free()
		d.mission.free()
		d.free()
		await physics_frame
		if not ok:
			break
	print("WARD INPUT ", "PASS" if ok else "FAIL")
	quit(0 if ok else 1)

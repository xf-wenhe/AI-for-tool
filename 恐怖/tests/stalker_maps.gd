extends SceneTree
## Runs the actual patrol circuits on world collision, with no editor bake or campaign save.
## Godot --headless --fixed-fps 60 --path . --script res://tests/stalker_maps.gd [-- 0 1 ...]
const World := preload("res://scripts/world.gd")
const Player := preload("res://scripts/player.gd")
const Actor := preload("res://scripts/stalker.gd")
const Mission := preload("res://scripts/missions.gd")
const DT := 1.0 / 60.0
var problems := 0
var captures := 0
var player: Player
var actor: Actor
var world: World
var missions: Mission
var data: Dictionary
var chapter: int


func _initialize() -> void:
	call_deferred("_run")


func _check(cond: bool, message: String) -> void:
	if not cond:
		problems += 1
		printerr("STALKER MAP FAIL ",chapter," ",message," at ",actor.global_position," state=",actor.status())


func _run() -> void:
	Player.install_inputs()
	var selected := OS.get_cmdline_user_args()
	for index in 5:
		if not selected.is_empty() and not selected.has(str(index)):
			continue
		chapter = index
		world = World.new()
		root.add_child(world)
		missions = Mission.new()
		root.add_child(missions)
		missions.begin(index,{})
		data = world.build(index,missions.spec(index))
		player = Player.new()
		root.add_child(player)
		player.set_physics_process(false)
		player.place(data.spawn,data.yaw)
		actor = Actor.new()
		root.add_child(actor)
		actor.set_physics_process(false)
		actor.setup(player,data.patrol,index)
		actor.caught.connect(func(): captures += 1)
		_apply_state()
		await physics_frame
		await physics_frame
		if index == 0:
			_dock()
		_patrol()
		_exposure()
		actor.free()
		player.free()
		world.free()
		missions.free()
		await physics_frame
	print("STALKER MAPS ", "PASS" if problems == 0 else "FAIL: %d" % problems)
	quit(0 if problems == 0 else 1)


func _apply_state() -> void:
	var snapshot := missions.snapshot()
	world.sync_state(snapshot)
	actor.sync_state(snapshot)


func _dock() -> void:
	for frame in 600:
		actor._physics_process(DT)
	_check(not actor.visible, "dormant before radio")
	for id in ["dock_power", "dock_key", "dock_radio"]:
		player.place(data.probes[id],0.0)
		var response := missions.interact(id)
		_apply_state()
		if id == "dock_radio":
			_check(response.get("event","") == "alarm", "radio alarm required without log")
			actor.alert(player.position)
	var start := actor.position
	var nearest := 200.0
	for frame in 840:
		actor._physics_process(DT)
		nearest = minf(nearest, actor.position.distance_to(player.position))
		if captures > 0:
			break
	_check(actor.visible and captures == 1,"open radio must draw the Listener into room")
	print("STALKER dock alarm from=",start," player=",player.position," closest=",nearest)
	captures = 0
	player.place(data.spawn,0.0)
	actor.reset_patrol()


func _patrol() -> void:
	var points: Array = data.patrol
	player.set_cover(true)
	actor.alert(Vector3.INF)
	var seen := {}
	var distance := 0.0
	var highest := actor.position.y
	var lowest := highest
	var max_stall := 0.0
	var elapsed := 0
	var watch := Time.get_ticks_usec()
	for frame in 24000:
		var previous := actor.position
		var current: int = actor.status().waypoint
		actor._physics_process(DT)
		distance += previous.distance_to(actor.position)
		highest = maxf(highest,actor.position.y)
		lowest = minf(lowest,actor.position.y)
		max_stall = maxf(max_stall,actor.status().stalled)
		if actor.status().stalled > .15 and actor.status().stalled < .17:
			print("STALKER hold at ",actor.position," next=",points[current]," plan=",actor._route)
		elapsed = frame + 1
		if current != actor.status().waypoint:
			var gap := actor.position.distance_to(points[current])
			if gap > 0.19 and not seen.has(current):
				_check(false,"missed waypoint %s %s gap=%.2f" % [current,points[current],gap])
			seen[current] = true
		if seen.size() == points.size():
			break
		if frame % 7 == 0:
			if not actor._paths.clear_pose(actor.position) or not actor._paths.floor_point(actor.position).is_finite():
				_check(false, "inside solid or over water at frame %s" % frame)
				break
	var cost := Time.get_ticks_usec() - watch
	_check(captures == 0, "must not detect a covered player")
	_check(seen.size() == points.size(), "patrol never returned")
	_check(max_stall < 0.10, "patrol repeatedly stuck")
	print("STALKER route chapter=%d points=%d/%d travel=%.1fm vertical=%.1fm peak_stall=%.2f frames=%d simulation_ms=%d" % [
		chapter,seen.size(),points.size(),distance,highest-lowest,max_stall,elapsed,cost/1000])


func _exposure() -> void:
	# Use the real spawn & reorientation, then walk into an exposed part of the
	# circuit. Never require a catch without the warning state first.
	player.set_cover(false)
	player.place(data.spawn,0.0)
	actor.reset_patrol()
	_apply_state()
	for frame in 405:
		actor._physics_process(DT)
	_check(captures == 0 and player.position.distance_to(actor.position) > 4.0, "unsafe spawn")
	var points: Array = data.patrol
	var placed := false
	for frame in 1200:
		var next: Vector3 = points[actor.status().waypoint]
		if actor.position.distance_to(next) > 5.0 and actor._paths.connected(actor.position,next):
			var start := actor.position.move_toward(next,3.5)
			var floor_pos := actor._paths.floor_point(start)
			if floor_pos.is_finite() and actor._paths.clear_pose(floor_pos):
				player.place(floor_pos,0.0)
				placed = true
				break
		actor._physics_process(DT)
	_check(placed, "no open encounter approach on patrol")
	var warnings := 0
	for frame in 390:
		actor._physics_process(DT)
		if actor.status().mode == "warning":
			warnings += 1
		if captures > 0:
			break
	_check(warnings >= 55 and captures == 1, "expected exposure, warning and a single catch")
	captures = 0

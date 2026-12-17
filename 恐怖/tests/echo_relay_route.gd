extends SceneTree
## --headless --path . --fixed-fps 60 --script res://tests/echo_relay_route.gd
## Add -- --draft-rig for the QA blockout, never a substitute for the final map.
## Real player, arrow keys, W, camera ray and E. No menus, saves or pose resets.
const Player := preload("res://scripts/player.gd")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	Player.install_inputs()
	var draft := "--draft-rig" in OS.get_cmdline_user_args()
	for first in [-1., 1.]:
		var rig := Walk.new()
		rig.process_physics_priority = 100
		root.add_child(rig)
		var ok := await rig.cross(first, draft)
		rig.stop()
		rig.queue_free()
		await process_frame
		if not ok:
			quit(2)
			return
	print("ECHO_RELAY_DRAFT_OK" if draft else "ECHO_RELAY_MAP_OK")
	quit()


class Walk:
	extends "res://scripts/walk_campaign.gd"
	const Relay := preload("res://scripts/echo_relay.gd")
	var world = preload("res://scripts/world.gd").new()
	var relay := Relay.new()
	var player = Player.new()
	var plan := {}
	var mock := false
	var still := false
	var stamp := 0
	var elapsed := []
	var echo_frames := 0
	var desired := ""

	func _blockout() -> Dictionary:
		world.prepare_kit()
		world.slab(-10, 10, -5, 14, 0)
		for s in [-1., 1.]:
			world.wall_z(s * 3, -5, 7, 0, 3.)
			world.station(Relay.WEST if s < 0. else Relay.EAST, "闸", Vector3(s * 7, 0, -3))
		world.station(Relay.SPOOL, "退影机", Vector3(0, 0, 12.2), PI)
		world.station(Relay.EXIT, "出口", Vector3(0, 0, -3))
		world.gate("paired", Vector3(0, 0, 4), 6., 3.)
		return {"spawn": Vector3(0, .04, 10), "yaw": PI, "targets": world.targets, "probes": world.probes}

	func _zone(p: Vector3) -> String:
		if not mock:
			return world.echo_zone(p)
		for id in plan.probes:
			if p.distance_to(plan.probes[id]) < 1.7:
				return id
		return ""

	func _physics_process(delta: float) -> void:
		if not game or failed:
			return
		var p: Vector3 = player.global_position
		var stride := p.distance_to(_prior)
		_peak = maxf(_peak, stride)
		_prior = p
		_distance += stride
		_steps += 1
		relay.tick(delta, p, _zone(p))
		var ghost := relay.projection(still)
		if ghost.visible:
			echo_frames += 1
		if not mock:
			world.sync_echo(relay.status(), ghost)

	func _input(event: InputEvent) -> void:
		if not game or not event.is_action_pressed("sw_use"):
			return
		if desired.is_empty() or player.target_id != desired or desired != _zone(player.global_position):
			return
		if relay.interact(desired).get("changed", false):
			_actions += 1
			elapsed.append(snappedf((_steps - stamp) / 60., .01))
			stamp = _steps
			if mock:
				world.sync_state({"completed": ["paired"] if relay.status().gate_open else []})

	func _leg(point: Vector3, id := "") -> bool:
		desired = id
		for i in 800:
			await get_tree().physics_frame
			var offset: Vector3 = point - player.global_position
			if offset.length() > .68:
				_steer(offset, true)
			elif id.is_empty():
				_release()
				return true
			elif player.target_id != id or player.velocity.length() > .03:
				_steer(plan.targets[id] - player.camera.global_position, false)
			else:
				_release()
				var before := _actions
				await _tap(KEY_E)
				if _actions == before + 1:
					return true
				break
		push_error("Blocked on %s at %s; wanted %s, hit %s" % [point, player.global_position, id, player.target_id])
		return false

	func cross(s: float, draft: bool) -> bool:
		add_child(world)
		mock = draft
		still = s > 0.
		if not draft and not world.has_method("build_echo_relay"):
			printerr("ECHO_RELAY_MAP_PENDING: map not connected; --draft-rig is QA blockout only.")
			return false
		plan = _blockout() if mock else world.build_echo_relay()
		world.configure({"reduced_motion": still, "performance": true})
		add_child(player)
		player.place(plan.spawn, plan.yaw)
		_prior = plan.spawn
		game = self
		relay.begin()
		var a := Relay.WEST if s < 0 else Relay.EAST
		var b := Relay.EAST if s < 0 else Relay.WEST
		var bend := Vector3(7 * s, 0, 10)
		var back := Vector3(-7 * s, 0, 10)
		for leg in [Relay.SPOOL, bend, a, bend, back, b, back, Vector3(0,0,10), Relay.EXIT]:
			if leg is Vector3:
				if not await _leg(leg):
					return false
			elif not await _leg(plan.probes[leg], leg):
				return false
		var state := relay.status()
		print("ECHO_ROUTE draft=", mock, " first=", a, " static=", still, " E=", _actions, " metres=", snappedf(_distance, .01),
			" peak=", snappedf(_peak, .001), " seconds=", elapsed, " echo_frames=", echo_frames)
		return state.finished and not state.aligned and _actions == 4 and _peak < .32 and echo_frames > 100

	func stop() -> void:
		_release()
		relay.release()
		game = null

extends RefCounted

# Optional install diagnostic: only synthesized keyboard events. No teleporting,
# direct camera/transform edits, scripted interactions or mission state writes.
var app
var travel := 0.
var _previous := Vector3.ZERO
var _held := {}
var _frames := 0
var _trace: Callable
var _next_use := 0


func _key(code: Key, down: bool) -> void:
	if _held.get(code, false) == down:
		return
	_held[code] = down
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func release() -> void:
	for code in _held:
		_key(code, false)


func _tick() -> void:
	await app.get_tree().physics_frame
	var next: Vector3 = app.player.global_position
	travel += next.distance_to(_previous)
	_previous = next
	_frames += 1


func _aim(point: Vector3) -> float:
	var d: Vector3 = point - app.player.global_position
	var offset := wrapf(atan2(-d.x, -d.z) - app.player.rotation.y, -PI, PI)
	_key(KEY_LEFT, offset > .03)
	_key(KEY_RIGHT, offset < -.03)
	return absf(offset)


func _walk(point: Vector3) -> bool:
	var goal := Vector2(point.x, point.z)
	for _i in 450:
		var pos: Vector3 = app.player.global_position
		var distance := goal.distance_to(Vector2(pos.x, pos.z))
		if distance < (.25 if app.player.crouched else .43):
			release_horizontal()
			for _frame in 11:
				await _tick()
			return true
		var angle := _aim(point)
		_key(KEY_W, angle < .16)
		await _tick()
	print("WALK_BLOCKED position=", app.player.global_position, " destination=", point)
	return false


func release_horizontal() -> void:
	_key(KEY_W, false)
	_key(KEY_LEFT, false)
	_key(KEY_RIGHT, false)


func _chime(id: String) -> bool:
	if not await _walk(app.level.probes[id]):
		return false
	for _frame in 190:
		if _aim(app.level.targets[id]) <= .032 and app.player.target_id == id:
			release_horizontal()
			# --fixed-fps accelerates physics, not the real input debounce clock.
			while Time.get_ticks_msec() < _next_use:
				await _tick()
			_next_use = Time.get_ticks_msec() + 205
			_key(KEY_E, true)
			await _tick()
			_key(KEY_E, false)
			await _tick()
			if _trace.is_valid():
				_trace.call("practice/" + id)
			print("WALK_STATION ", id, " pos=", app.player.global_position)
			if id == "exit":
				return app.mode == "ending"
			return app.mission.snapshot().completed.has(id)
		await _tick()
	print("WALK_MISSED ", id, " pos=", app.player.global_position, " seen=", app.player.target_id)
	return false


func run(application, trace: Callable = Callable()) -> bool:
	app = application
	_trace = trace
	if not app.isolated or not app.practice or app.mode != "play":
		return false
	_previous = app.player.global_position
	_next_use = Time.get_ticks_msec() + 205
	_key(KEY_DOWN, true)
	for _frame in 6:
		await _tick()
	_key(KEY_DOWN, false)
	if not await _walk(Vector3(4.2, .0, 8.55)):
		return false
	for id in ["bell2", "bell3", "bell1"]:
		if not await _chime(id):
			return false
	if not await _walk(Vector3(.0, .0, 2.95)):
		return false
	_key(KEY_C, true)
	if not await _walk(Vector3(.0, .0, -4.95)):
		return false
	if not app.player.crouched:
		return false
	if _trace.is_valid():
		_trace.call("practice/low_gate")
	_key(KEY_C, false)
	await _tick()
	if not await _chime("exit"):
		return false
	print("STILLWATER_WALK_OK metres=%.2f ticks=%d" % [travel, _frames])
	return true

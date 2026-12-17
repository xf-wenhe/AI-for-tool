extends Node3D
## 抄声者 / The Listener. It knows a last heard / seen point, never a hidden
## player's location. Catch is gated on a readable warning and fresh sight.

signal threat(amount: float)
signal caught
signal cue(event: String)
signal shift_call_at(source: Vector3)

const Paths := preload("res://scripts/stalker_paths.gd")
const Memory := preload("res://scripts/stalker_memory.gd")
const Form := preload("res://scripts/stalker_form.gd")
enum Mode {PATROL, INVESTIGATE, SEARCH, WARNING, CHASE, DISENGAGE, CAUGHT}
const SIGHT := [8.5, 9.5, 10.5, 11.0, 12.5]
const HEARING := [17.0, 20.5, 22.0, 24.0, 25.5]
const PURSUIT := [4.25, 4.58, 4.76, 5.09, 5.27]
const WARNING := [1.55, 1.35, 1.15, 1.10, 1.0]

# One optional chapter-local sound. No sample capture or player tracking.
var shift_call_spent := false
var shift_call_left := 0.
var _call_origin := Vector3.INF
var _player: CharacterBody3D
var _patrol := PackedVector3Array()
var _chapter := 0
var _paths: Paths
var _shape: Form
var _mode := Mode.PATROL
var _index := 0
var _awake := false
var _story := false
var _reduced := false
var _contrast := false
var _memory := Memory.new()
var _imitations := true
var _mask := 1.0
var _fault := false
var _spawn := Vector3.ZERO
var _safe_start := true
var _grace := 0.0
var _in_cover := false
var _alarm := Vector3.INF
var _last := Vector3.ZERO
var _search_point := Vector3.ZERO
var _search_yaw := 0.0
var _seen := false
var _heard := false
var _distance := 0.0
var _focus := 0.0
var _pressure := 0.0
var _elapsed := 0.0
var _lost := 0.0
var _linger := 0.0
var _stalled := 0.0
var _sound_lockout := 0.0
var _route := PackedVector3Array()
var _goal := Vector3.INF
var _replan := 0.0


func setup(player: CharacterBody3D, patrol: Array, chapter: int) -> void:
	shift_call_spent = false
	shift_call_left = 0.
	_call_origin = Vector3.INF
	_player = player
	_memory.bind(player)
	_chapter = clampi(chapter, 0, SIGHT.size() - 1)
	_patrol.clear()
	for point in patrol:
		if point is Vector3 and point.is_finite():
			_patrol.append(point)
	_paths = Paths.new(player, _patrol)
	if not _shape:
		_shape = Form.new()
		add_child(_shape)
	_shape.configure(_reduced, _contrast)
	_awake = _chapter > 0 and not _patrol.is_empty()
	_fault = false
	_mask = 1.0
	reset_patrol()


func configure(options: Dictionary) -> void:
	_story = bool(options.get("story_mode", false))
	_imitations = bool(options.get("imitations", true))
	if not _imitations:
		_memory.clear()
	_reduced = bool(options.get("reduced_motion", false))
	_contrast = bool(options.get("high_contrast", false))
	if _shape:
		_shape.configure(_reduced, _contrast)


func reset_patrol() -> void:
	_memory.clear()
	_spawn = _player.global_position
	_safe_start = true
	_in_cover = false
	_grace = 6.5
	_sound_lockout = 0.0
	_focus = 0.0
	_pressure = 0.0
	_linger = 0.0
	_last = _spawn
	_alarm = Vector3.INF
	_seen = false
	_heard = false
	_set_mode(Mode.PATROL)
	visible = _awake
	threat.emit(0.0)
	if not _patrol.is_empty():
		_place_on_route(_spawn)


func _place_on_route(origin: Vector3) -> void:
	# Keep the first encounter within the chapter rather than across its map.
	var best := INF
	for i in _patrol.size():
		var span := _patrol[i].distance_to(origin)
		var cost := absf(span - 21.0) + maxf(0.0, 14.0 - span) * 3.0
		if cost < best:
			best = cost
			_index = i
	global_position = _patrol[_index]
	_index = (_index + 1) % _patrol.size()
	_face(_patrol[_index] - global_position, 1.0)


func sync_state(snapshot: Dictionary) -> void:
	if not _paths or _patrol.is_empty():
		return
	# Some mission steps change shutter collision layers in this physics frame.
	_paths.invalidate()
	_route.clear()
	_replan = 0.0
	if _chapter == 0:
		var active: bool = "dock_radio" in snapshot.get("completed", []) and not snapshot.get("quiet_dock", false)
		if active and not _awake:
			_place_on_route(_player.global_position)
		_awake = active
		visible = active
		if not active:
			_pressure = 0.0
			_alarm = Vector3.INF
			threat.emit(0.0)
	_fault = _chapter == 2 and bool(snapshot.get("archive_fault", false))
	_mask = 0.84 if snapshot.get("rescued", false) else 1.0
	if _chapter == 3 and snapshot.get("machinery", false):
		_mask *= 0.38 if snapshot.get("cooled", false) else 0.53
	if _fault:
		_mask *= 1.20


func alert(source: Vector3) -> void:
	# An alarm attracts attention even behind a wall; it cannot grant sight.
	if _awake and _mode != Mode.CAUGHT and source.is_finite():
		_alarm = source
		_safe_start = false


func shift_call_block() -> String:
	if not _awake or not is_instance_valid(_player):
		return "dormant"
	if shift_call_left > 0.:
		return "pending"
	if shift_call_spent:
		return "spent"
	if _player.get("hidden_from_enemy"):
		return "cover"
	if not _player.is_on_floor():
		return "floor"
	if _grace > 0. or _safe_start:
		return "entry"
	if _mode not in [Mode.PATROL, Mode.INVESTIGATE, Mode.SEARCH] or _alarm.is_finite():
		return "busy"
	return ""


func arm_shift_call() -> bool:
	if not shift_call_block().is_empty():
		return false
	shift_call_spent = true
	shift_call_left = 4.
	_call_origin = _player.global_position
	return true


func _tick_shift_call(dt: float) -> void:
	shift_call_left -= dt
	if shift_call_left > .000001:
		return
	shift_call_left = 0.
	var feet := _call_origin
	_call_origin = Vector3.INF
	var sound := feet + Vector3.UP * .75
	shift_call_at.emit(sound)
	# The cue always plays, but it is not a sighting, a new player footstep
	# or a mission alarm. Current evidence and danger take precedence.
	if _seen or _heard or _alarm.is_finite() or _grace > 0. or _safe_start:
		return
	if _mode not in [Mode.PATROL, Mode.INVESTIGATE, Mode.SEARCH]:
		return
	if _mode == Mode.INVESTIGATE and _elapsed < .42:
		return
	var span := feet.distance_to(global_position)
	var reach: float = HEARING[_chapter] * _mask * .82 * (.63 if _story else 1.)
	if span >= reach or absf(feet.y - global_position.y) >= 4.6:
		return
	if span >= reach * .39 and not _paths.sight(global_position + Vector3.UP * 1.72, sound):
		return
	_last = feet
	_set_mode(Mode.INVESTIGATE)


func status() -> Dictionary:
	return {
		"mode": Mode.keys()[_mode].to_lower() if _awake else "dormant",
		"threat": _pressure, "visible": _seen, "heard": _heard, "focus": _focus,
		"memory": _last, "grace": _grace, "waypoint": _index, "elapsed": _elapsed,
		"story": _story, "imitations": _imitations, "hearing": _mask, "stalled": _stalled
	}


func _sense(dt: float) -> void:
	_distance = global_position.distance_to(_player.global_position)
	_seen = false
	_heard = false
	var hidden := bool(_player.get("hidden_from_enemy"))
	if _in_cover and not hidden:
		_grace = maxf(_grace, 0.68)
	_in_cover = hidden
	if _player.global_position.distance_to(_spawn) > 3.5:
		_safe_start = false
	if hidden or _grace > 0.0 or _safe_start or _mode == Mode.DISENGAGE:
		_focus = 0.0
		return
	var low := bool(_player.get("crouched"))
	var lamp := bool(_player.get("light_on"))
	var noise := clampf(float(_player.get("noise")), 0.0, 1.0)
	var from_eye := global_position + Vector3.UP * 1.72
	var to_eye := _player.global_position + Vector3.UP * (0.93 if low else 1.55)
	var offset := _player.global_position - global_position
	var forward := -global_basis.z
	var heading := Vector3(offset.x, 0.0, offset.z).normalized()
	var range_m: float = SIGHT[_chapter] * (0.61 if low else 1.0)
	if lamp:
		# A torch directed into the bell is more visible than a receding one.
		range_m += 8.5 if _player.global_basis.z.dot(heading) > 0.69 else 5.25
	if _fault:
		range_m *= 1.16
	var hearing: float = HEARING[_chapter] * _mask * noise * (0.63 if _story else 1.0)
	var cone := 0.56 if _mode == Mode.PATROL else 0.21
	if _mode in [Mode.WARNING, Mode.CHASE]:
		range_m += 5.0
		cone = -0.24
	var clear := _distance <= maxf(hearing, range_m) and _paths.sight(from_eye, to_eye)
	_seen = clear and _distance <= range_m and (forward.dot(heading) >= cone or _distance < 1.65)
	_heard = noise > 0.16 and _distance < hearing * (1.0 if clear else 0.39) and absf(offset.y) < 4.6
	if _seen:
		var strength := (1.84 - 1.06 * clampf(_distance / range_m, 0.0, 1.0))
		strength *= 0.61 if low and not lamp else 1.0
		strength *= 0.50 if _story else 1.0
		_focus = minf(1.0, _focus + dt * strength)
	else:
		_focus = maxf(0.0, _focus - dt * 0.84)


func _set_mode(next: Mode) -> void:
	_mode = next
	_elapsed = 0.0
	_lost = 0.0
	_stalled = 0.0
	_route.clear()
	_goal = Vector3.INF
	_replan = 0.0
	match next:
		Mode.INVESTIGATE:
			if _sound_lockout <= 0.0:
				cue.emit("listen")
				_sound_lockout = 3.8
		Mode.WARNING:
			cue.emit("chase")
		Mode.SEARCH:
			_search_point = _last
			_search_yaw = rotation.y
			_focus = minf(_focus, 0.29)
		Mode.DISENGAGE:
			_memory.clear()
			_focus = 0.0
			_index = _away_point(_last)
			cue.emit("lost")


func _away_point(memory: Vector3) -> int:
	# Weight reachable, nearby places away from the last known location.
	var best := INF
	var chosen := _index
	for i in _patrol.size():
		var p := _patrol[i]
		var score := global_position.distance_to(p) + maxf(0.0, 11.0 - memory.distance_to(p)) * 2.6
		if score < best:
			best = score
			chosen = i
	return chosen


func _face(dir: Vector3, factor: float) -> void:
	if absf(dir.x) + absf(dir.z) > 0.001:
		rotation.y = lerp_angle(rotation.y, atan2(-dir.x, -dir.z), minf(1.0, factor))


func _walk(goal: Vector3, speed: float, dt: float, reach := 0.32) -> bool:
	var at := global_position
	if at.distance_to(goal) <= reach:
		_stalled = 0.0
		return true
	if _replan <= 0.0 and (_route.is_empty() or _goal.distance_to(goal) > 0.38):
		_route = _paths.route(at, goal)
		_goal = goal
		_replan = 0.16 if not _route.is_empty() else 0.55
	while not _route.is_empty() and at.distance_to(_route[0]) < minf(0.075, reach * 0.75):
		_route.remove_at(0)
	if not _route.is_empty():
		var next := _route[0]
		_face(next - at, dt * 9.5)
		var motion := at.move_toward(next, minf(0.11, dt * speed))
		global_position = _paths.step(at, motion)
	if at.distance_squared_to(global_position) > 0.000001:
		_stalled = 0.0
	else:
		_stalled += dt
		if _replan <= 0.0:
			_route.clear()
			_replan = 0.27
	return false


func _patrol_step(dt: float) -> void:
	if _linger > 0.0:
		_linger -= dt
		_face(_patrol[_index] - global_position, dt * 3.5)
		return
	if _safe_start and _distance < 6.5 and _patrol[_index].distance_to(_spawn) < 6.5:
		_index = _away_point(_spawn)
	# Reach the centre of an authored corner before turning: some walkways
	# pass posts with a few centimetres to spare.
	if _walk(_patrol[_index], 1.32 + 0.09 * _chapter, dt, 0.018) or _stalled > 1.1:
		_index = (_index + 1) % _patrol.size()
		_linger = 0.52 if _index % 3 == 0 else 0.12
		_stalled = 0.0
		_route.clear()
		_replan = 0.0


func _track(dt: float) -> void:
	# Lock onto a signal, not a live transform. Neither contact nor proximity
	# alone is enough to promote a sound to a chase.
	if _alarm.is_finite() and _grace <= 0.0:
		if _mode not in [Mode.WARNING, Mode.CHASE]:
			_last = _alarm
			_set_mode(Mode.INVESTIGATE)
		_alarm = Vector3.INF
	if _seen or _heard:
		_last = _player.global_position
		_lost = 0.0
		if _mode in [Mode.PATROL, Mode.SEARCH] and (_heard or _focus > 0.20):
			_set_mode(Mode.INVESTIGATE)
	elif _mode in [Mode.CHASE, Mode.WARNING, Mode.INVESTIGATE]:
		_lost += dt
	if _focus >= 1.0 and _seen and _mode not in [Mode.WARNING, Mode.CHASE]:
		_set_mode(Mode.WARNING)

	match _mode:
		Mode.PATROL:
			_patrol_step(dt)
		Mode.INVESTIGATE:
			if _elapsed < 0.42:
				_face(_last - global_position, dt * 6.6)
				return
			var arrived := _walk(_last, 2.75 + _chapter * 0.17, dt, 1.48)
			if arrived:
				_face(_last - global_position, dt * 6.2)
			if not _seen and (arrived or _stalled > 1.25 or _lost > 11.5):
				_set_mode(Mode.SEARCH)
		Mode.WARNING:
			_face(_last - global_position, dt * 7.0)
			var warning: float = WARNING[_chapter] * (1.65 if _story else 1.0)
			if _elapsed >= warning:
				_set_mode(Mode.CHASE if _seen else Mode.SEARCH)
		Mode.CHASE:
			if _stalled > 1.15:
				# Looking across a railing is not a reason to repeat the warning forever.
				_set_mode(Mode.DISENGAGE)
				return
			if _in_cover or _lost > 2.55:
				_set_mode(Mode.SEARCH)
				return
			if _seen and _distance < 1.17 and _paths.connected(global_position, _last):
				if _story:
					_set_mode(Mode.DISENGAGE)
				else:
					_set_mode(Mode.CAUGHT)
					caught.emit()
				return
			var rate: float = 3.02 if _story else PURSUIT[_chapter]
			if _walk(_last, rate, dt, 0.75) and not _seen:
				_set_mode(Mode.SEARCH)
		Mode.SEARCH:
			# It watches the last signal first, then listens in a slow arc.
			# If the player reaches a locker it never enters or camps there.
			if _elapsed < 1.9 and _stalled < 0.62:
				_walk(_search_point, 1.64, dt, 1.72)
				_search_yaw = rotation.y
			else:
				rotation.y = _search_yaw + sin((_elapsed - 1.9) * 1.68) * 1.48
			if _elapsed > 4.4 + 0.36 * _chapter:
				_set_mode(Mode.DISENGAGE)
		Mode.DISENGAGE:
			var arrived := _walk(_patrol[_index], 2.58, dt)
			if arrived or _stalled > 0.85:
				_index = (_index + 1) % _patrol.size()
				_route.clear()
				_replan = 0.0
				_stalled = 0.0
			if (_elapsed > 3.8 and global_position.distance_to(_last) > 7.4) or _elapsed > 6.9:
				_set_mode(Mode.PATROL)


func _physics_process(delta: float) -> void:
	if not is_instance_valid(_player) or _mode == Mode.CAUGHT:
		return
	_grace = maxf(0.0, _grace - delta)
	if not _awake:
		_memory.advance(delta,false)
		return
	_elapsed += delta
	_replan -= delta
	_sound_lockout -= delta
	_sense(delta)
	_memory.advance(delta, _imitations and (_seen or _heard) and _chapter > 0)
	var before := global_position
	if shift_call_left > 0.:
		_tick_shift_call(delta)
	_track(delta)
	if _mode == Mode.CAUGHT:
		return
	if _imitations and _chapter > 0:
		var echo := _memory.answer(_in_cover, _mode == Mode.SEARCH,
			global_position.distance_to(_last) < 10.0, 4.4 + 0.36 * _chapter - _elapsed,
			_fault or _chapter == 4)
		if not echo.is_empty():
			cue.emit(echo)
	var tension := 0.0
	match _mode:
		Mode.INVESTIGATE: tension = 0.45 + 0.25 * _focus
		Mode.WARNING, Mode.CHASE: tension = 1.0
		Mode.SEARCH: tension = 0.48
		Mode.DISENGAGE: tension = 0.13
	_shape.animate(delta, tension, before.distance_to(global_position) / maxf(delta, 0.0001))
	var near := clampf(1.0 - _distance / 18.5, 0.0, 1.0)
	var intensity := maxf(near * 0.28, tension * (0.72 + near * 0.28))
	if _in_cover:
		intensity *= 0.61
	var value := move_toward(_pressure, intensity, delta * (1.75 if intensity > _pressure else 0.47))
	if not is_equal_approx(value, _pressure):
		_pressure = value
		threat.emit(value)

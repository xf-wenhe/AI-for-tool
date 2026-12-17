extends "res://scripts/stalker.gd"
## Optional late watch. All sight, contact, grace windows, travel and pursuit
## remain in the base Listener. Only investigate destinations and search yaw
## can be varied. Old settings and Story intentionally take the base path.
signal watch_note(text: String)

const Trace := preload("res://scripts/stalker_watch_trace.gd")
const STEP_HINT := "它会顺着三声等拍的脚步多查一步。蹲下，换个方向。"
const LAMP_HINT := "它会回看手电最后照亮的方向。关灯，绕到侧面。"
var _trace := Trace.new()
var _watch := false
var _show_notes := true
var _pending_step := false
var _announced := false
var _guess := Vector3.INF
var _turn := Vector3.ZERO
var _checking := false
var _arc: Trace.ReturnArc


func setup(player: CharacterBody3D, patrol: Array, chapter: int) -> void:
	if is_instance_valid(_player) and _player.has_signal("footstep") and _player.is_connected("footstep",_on_foot):
		_player.disconnect("footstep",_on_foot)
	super.setup(player,patrol,chapter)
	if _chapter in [1,3] and player.has_signal("footstep"):
		player.connect("footstep",_on_foot)


func configure(options: Dictionary) -> void:
	super.configure(options)
	_show_notes = bool(options.get("subtitles",true))
	var requested: Variant = options.get("deep_watch",false)
	var enabled: bool = requested is bool and requested and not _story
	if _watch != enabled:
		_clear_watch()
		_watch = enabled


func reset_patrol() -> void:
	_clear_watch()
	super.reset_patrol()


func alert(source: Vector3) -> void:
	if source.is_finite():
		_clear_watch()
	super.alert(source)


func watch_hint() -> String:
	if not _watch or not _awake or _chapter == 0:
		return ""
	return STEP_HINT if _chapter in [1,3] else LAMP_HINT


func watch_status() -> Dictionary:
	# Keep the original status() shape for old QA and difficulty comparisons.
	return {"active":not watch_hint().is_empty(), "projection":_guess, "bearing":_turn,
		"second_look":_checking, "captions":_show_notes}


func _on_foot(weight: float) -> void:
	if _watch and weight > 0.16:
		_pending_step = true


func _drop_guess() -> void:
	if _guess.is_finite():
		_guess = Vector3.INF
		_route.clear()
		_replan = 0.0


func _clear_watch() -> void:
	# Disabling or entering cover mid-turn must not snap back to the angle the
	# original sweep would have reached while this detour was active.
	if _checking and _mode == Mode.SEARCH:
		_search_yaw = rotation.y - sin((_elapsed - 1.9) * 1.68) * 1.48
	_trace.clear()
	_drop_guess()
	_turn = Vector3.ZERO
	_arc = null
	_checking = false
	_announced = false
	_pending_step = false


func _note() -> void:
	if not _announced and _show_notes:
		_announced = true
		watch_note.emit(watch_hint())


func _sense(dt: float) -> void:
	super._sense(dt)
	if not _watch or _chapter == 0:
		return
	if _grace > 0.0 or _safe_start or _in_cover or _mode == Mode.DISENGAGE or _alarm.is_finite():
		_clear_watch()
		return
	_trace.advance(dt)
	if _chapter in [1,3]:
		# The base hearing radius, pressure mask, rescue bonus and wall test
		# are the upper bound. Never learn a rhythm across a wall or between floors.
		if _pending_step and _heard:
			var foot := _player.global_position
			var level := Vector3.UP * 0.76
			if absf(foot.y-global_position.y) < 0.8 and _paths.sight(global_position + level, foot + level):
				_trace.hear_step(foot)
		_pending_step = false
		if _heard or _seen:
			_drop_guess()
		elif _mode in [Mode.CHASE, Mode.INVESTIGATE] and _lost == 0.0:
			_try_guess()
	else:
		var direction := Vector3.ZERO
		if _seen and bool(_player.get("light_on")):
			direction = _player.global_position - global_position
			direction.y = 0.0
		_trace.watch_lamp(dt,_seen,direction)


func _try_guess() -> void:
	var possible := _trace.take_prediction(_last)
	if not possible.is_finite():
		return
	var floor_pos := _paths.floor_point(possible)
	if not floor_pos.is_finite() or not _paths.clear_pose(floor_pos):
		return
	if not _paths.connected(_last,floor_pos) or not _paths.connected(global_position,floor_pos):
		return
	_guess = floor_pos
	_route.clear()
	_replan = 0.0
	_note()


func _walk(goal: Vector3, speed: float, dt: float, reach := 0.32) -> bool:
	if _guess.is_finite() and _mode in [Mode.CHASE, Mode.INVESTIGATE]:
		return super._walk(_guess,speed,dt,reach)
	return super._walk(goal,speed,dt,reach)


func _set_mode(next: Mode) -> void:
	super._set_mode(next)
	if not _watch:
		return
	_checking = false
	_turn = Vector3.ZERO
	_arc = null
	_drop_guess()
	if next == Mode.SEARCH and not _in_cover and _chapter in [2,4]:
		_turn = _trace.take_bearing()
	elif next in [Mode.DISENGAGE, Mode.CAUGHT, Mode.PATROL]:
		_clear_watch()


func _track(dt: float) -> void:
	super._track(dt)
	if _turn.is_zero_approx() or _mode != Mode.SEARCH or _elapsed < 1.9:
		return
	# The approach is over. Choose one unwrapped arc, not a new shortest
	# direction each tick (which flips at ±PI). Rejoin before normal retreat.
	if _arc == null:
		_arc = Trace.ReturnArc.new(_search_yaw,_turn,4.4 + 0.36 * _chapter)
	if _elapsed >= _arc.rejoin:
		_arc = null
		_checking = false
		_turn = Vector3.ZERO
	elif _elapsed >= Trace.ReturnArc.TURN_AT:
		_checking = true
		rotation.y = _arc.yaw(_elapsed)
		_note()

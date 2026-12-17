extends RefCounted
## Two short-lived, lossy observations. This module has no access to the
## character, camera, microphone, world or pathfinder, only accepted samples.
const BEAT_MIN := 0.20
const BEAT_MAX := 0.63
const MAX_STEP_AGE := 0.72
const LIGHT_HOLD := 0.46
const MAX_LIGHT_AGE := 3.7
var _elapsed := 0.0
var _foot_at := -100.0
var _gap := 0.0
var _foot := Vector3.INF
var _stride := Vector3.ZERO
var _extra := Vector3.INF
var _shine := 0.0
var _dark := 0.0
var _lit_at := -100.0
var _bearing := Vector3.ZERO


func clear() -> void:
	_elapsed = 0.0
	forget_steps()
	forget_light()


func advance(dt: float) -> void:
	_elapsed += dt
	if _foot.is_finite() and _elapsed - _foot_at > MAX_STEP_AGE:
		forget_steps()
	if not _bearing.is_zero_approx() and _elapsed - _lit_at > MAX_LIGHT_AGE:
		forget_light()


func forget_steps() -> void:
	_foot = Vector3.INF
	_foot_at = -100.0
	_gap = 0.0
	_stride = Vector3.ZERO
	_extra = Vector3.INF


func hear_step(at: Vector3) -> void:
	# Require *three* audible footfalls at roughly the same tempo and direction.
	# Alternating sprint and walk, turning or missing one beat breaks the chain.
	if not at.is_finite():
		return
	var period := _elapsed - _foot_at
	var stride := at - _foot if _foot.is_finite() else Vector3.ZERO
	_foot_at = _elapsed
	_foot = at
	_extra = Vector3.INF
	if period < BEAT_MIN or period > BEAT_MAX or absf(stride.y) > 0.42:
		_gap = 0.0
		_stride = Vector3.ZERO
		return
	stride.y = 0.0
	var span := stride.length()
	if span < 0.82 or span > 2.18:
		_gap = 0.0
		_stride = Vector3.ZERO
		return
	if _gap > 0.0 and absf(period - _gap) <= 0.085 and absf(_stride.length() - span) < 0.30:
		if _stride.normalized().dot(stride.normalized()) > 0.88:
			_extra = at + stride.limit_length(2.05)
	_gap = period
	_stride = stride


func take_prediction(memory: Vector3) -> Vector3:
	# Never extrapolate a turn from live position. Cancel stale tracks when a
	# more recent observation invalidates the straight line.
	var guessed := Vector3.INF
	if _extra.is_finite() and memory.distance_to(_foot) < 1.6:
		var residual := memory - _foot
		if residual.dot(_stride.normalized()) > -0.4 and _extra.distance_to(memory) > 0.45:
			guessed = _extra
	forget_steps()
	return guessed


func forget_light() -> void:
	_bearing = Vector3.ZERO
	_lit_at = -100.0
	_shine = 0.0
	_dark = 0.0


func watch_lamp(dt: float, visible: bool, bearing: Vector3) -> void:
	# Vector3.ZERO means not illuminated, never a new location. An observed
	# dark interval clears the glint. Occlusion simply leaves a stale heading.
	if not visible:
		_shine = 0.0
		_dark = 0.0
		return
	if bearing.is_zero_approx():
		_shine = 0.0
		_dark += dt
		if _dark >= 0.23:
			forget_light()
		return
	_dark = 0.0
	_shine += dt
	if _shine >= LIGHT_HOLD:
		_bearing = bearing.normalized()
		_lit_at = _elapsed


func take_bearing() -> Vector3:
	var remembered := _bearing
	forget_light()
	return remembered

## Freeze each angular branch exactly once at the start of the stationary
## search sweep. The preceding approach can turn around a physical corner.
## The normal sweep y(t) = 1.48 sin(1.68(t-1.9)) bounds both our speeds.
class ReturnArc:
	const PEAK_RATE := 1.48 * 1.68
	const RETURN_AT := 3.63
	const TURN_AT := 2.10
	var rejoin := 0.0
	var _origin := 0.0
	var _destination := 0.0
	var _resume := 0.0
	var _turn_time := 0.0

	func _init(scan_yaw: float, bearing: Vector3, duration: float) -> void:
		rejoin = duration - 0.10
		_origin = scan_yaw + sin((TURN_AT - 1.9) * 1.68) * 1.48
		var target := atan2(-bearing.x,-bearing.z)
		_destination = _origin + angle_difference(_origin,target)
		_turn_time = maxf(0.48,absf(_destination - _origin) / PEAK_RATE)
		var normal := scan_yaw + sin((rejoin - 1.9) * 1.68) * 1.48
		_resume = _destination + angle_difference(_destination,normal)

	func yaw(seconds: float) -> float:
		if seconds < RETURN_AT:
			var progress := clampf((seconds - TURN_AT) / _turn_time,0.0,1.0)
			return lerpf(_origin,_destination,progress)
		var progress := clampf((seconds - RETURN_AT) / (rejoin - RETURN_AT),0.0,1.0)
		return lerpf(_destination,_resume,progress)

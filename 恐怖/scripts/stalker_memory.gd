extends RefCounted
## A two-symbol tape, never an audio recording. Only gameplay events perceived
## by the Listener enter the buffer. A failed archive splice / final broadcast
## can corrupt one symbol. Playback is presentation, never a source of threat.

var _queued: Array[String] = []
var _tape: Array[String] = []
var _playback: Array[String] = []
var _clock := 0.0
var _last := -100.0
var _interval := 0.55
var _next := 0.0
var _used := false
var _owner: CharacterBody3D


func bind(player: CharacterBody3D) -> void:
	if _owner != player:
		if is_instance_valid(_owner):
			if _owner.is_connected("footstep",_step):
				_owner.disconnect("footstep",_step)
			if _owner.is_connected("switched_light",_switch):
				_owner.disconnect("switched_light",_switch)
		_owner = player
		if player.has_signal("footstep"):
			player.connect("footstep",_step)
		if player.has_signal("switched_light"):
			player.connect("switched_light",_switch)
	clear()


func clear() -> void:
	_tape.clear()
	_playback.clear()
	_queued.clear()
	_clock = 0.0
	_last = -100.0
	_interval = 0.55
	_next = 0.0
	_used = false


func _step(weight: float) -> void:
	if weight > 0.16:
		_queued.append("echo_step")


func _switch(_illuminated: bool) -> void:
	_queued.append("echo_lamp")


func advance(dt: float, perceived: bool) -> void:
	_clock += dt
	if perceived:
		for symbol in _queued:
			var gap := _clock - _last
			if gap < 0.12:
				continue
			if gap > 4.0:
				_tape.clear()
			if not _tape.is_empty():
				_interval = clampf(gap,0.29,0.90)
			_last = _clock
			_tape.append(symbol)
			if _tape.size() > 2:
				_tape.pop_front()
	_queued.clear()


func answer(in_cover: bool, searching: bool, nearby: bool, time_left: float, splice: bool) -> String:
	if not in_cover or not searching:
		_playback.clear()
		return ""
	if not _used and nearby and time_left >= 2.1:
		_used = true
		if _clock - _last <= 14.0:
			_playback.assign(_tape)
		if _playback.is_empty() and splice:
			_playback.append("echo_reel")
		if not _playback.is_empty():
			if _playback.size() == 1:
				_playback.append(_playback[0])
			if splice:
				_playback[1] = "echo_reel"
			_next = _clock + 0.83
	if not _playback.is_empty() and _clock >= _next:
		_next = _clock + _interval
		return _playback.pop_front()
	return ""

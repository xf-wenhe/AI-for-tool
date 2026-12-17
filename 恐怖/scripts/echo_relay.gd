extends RefCounted
## 退影室 / 17 秒回声. Standalone logic only. No scene lookup, renderer,
## device access, physics control, file IO, save schema or wall-clock timer.
## tick() receives *only* the user's avatar's in-game feet and physical zone.
## E on the central spool starts a take. The only action encoded is the
## chosen contact and its timestamp; no recorded input is ever executed.

const SPOOL := "echo_spool"
const WEST := "echo_west"
const EAST := "echo_east"
const EXIT := "echo_exit"
const PADS := [WEST, EAST]
const ZONES := ["", SPOOL, WEST, EAST, EXIT]
const SECONDS := 17.0
const RATE := 20
const FRAMES := 340
const CAPACITY := FRAMES + 1
const EPS := 0.000001

var _phase := "off"
var _zone := ""
var _source := ""
var _paused := false
var _assist := false
var _enabled := true
var _manual := false
var _unlimited := false
var _renew := false
var _aligned := false
var _elapsed := 0.0
var _first := 0
var _contact := 0
var _points := PackedVector3Array()
var _feet := Vector3.ZERO


func begin(assist := false, record_path := true) -> void:
	release()
	_phase = "idle"
	_assist = assist
	_enabled = record_path


func release() -> void:
	_erase()
	_phase = "off"
	_zone = ""
	_source = ""
	_paused = false
	_assist = false
	_enabled = false
	_manual = false
	_unlimited = false
	_renew = false
	_aligned = false


func _erase() -> void:
	_points.clear()
	_feet = Vector3.ZERO
	_elapsed = 0.0
	_first = 0
	_contact = 0


func set_paused(value: bool) -> void:
	_paused = value


func set_assist(value: bool) -> void:
	_assist = value
	# A take granted unlimited time remains valid until its last contact.
	# Do not discard over-17s footage on switching assistance off.
	if _phase == "take" and value:
		_unlimited = true
	elif _phase == "retry" and value:
		_phase = "held"
		_aligned = true


func set_record_path(value: bool) -> void:
	if value and not _enabled and _zone == SPOOL:
		_zone = "" # Require current position from a fresh tick, never reuse an erased one.
	_enabled = value
	if value:
		# Explicitly start a *new* take to record again, never retroactively.
		return
	_erase()
	if _phase == "take":
		_manual = true
	elif _phase in ["play", "held", "retry"]:
		_manual = true
		_phase = "held"


func _other() -> String:
	return EAST if _source == WEST else WEST


func _name(id: String) -> String:
	return "西闸" if id == WEST else "东闸"


func _answer(text: String, cue := "switch") -> Dictionary:
	return {"message": text, "event": cue, "changed": true}


func _denied(text: String) -> Dictionary:
	return {"message": text, "event": "locked", "changed": false}


func _start() -> Dictionary:
	var origin := _feet
	_erase()
	_phase = "take"
	_source = ""
	_renew = false
	_aligned = false
	_unlimited = _assist
	_manual = not _enabled
	if _manual:
		return _answer("轨迹关闭。两侧改用机械锁，走到任意一侧扣闸即可。不计时。")
	_feet = origin
	_points.resize(CAPACITY)
	_points[0] = origin
	if _unlimited:
		return _answer("辅助已开。走到任意一侧扣闸，不限时。底片只保留最近十七秒。")
	return _answer("开始留影。十七秒内走到任意一侧扣闸。不用往回走，余下的时间会用站姿补齐。")


func _sample(delta: float, feet: Vector3) -> void:
	# Resample on an exact 20 Hz grid. Deterministic under variable delta;
	# even a multi-minute gap touches no more than 341 samples.
	var end := _elapsed + delta
	var final := floori(end * RATE + EPS)
	var first := maxi(floori(_elapsed * RATE + EPS) + 1, final - FRAMES)
	for frame in range(first, final + 1):
		var fraction := clampf((float(frame) / RATE - _elapsed) / delta, 0., 1.)
		_points[frame % CAPACITY] = _feet.lerp(feet, fraction)
	_elapsed = end
	_feet = feet
	# Keep absolute counters small in a long assisted session. Whole-ring
	# subtraction preserves the physical slot for every sample still in use.
	if _elapsed > 2. * CAPACITY / RATE:
		_elapsed = float(CAPACITY) / RATE + fposmod(_elapsed, float(CAPACITY) / RATE)


func tick(delta: float, feet: Vector3, zone := "") -> Dictionary:
	if _paused or _phase in ["off", "done"]:
		return {}
	if not is_finite(delta) or delta < 0.0 or not feet.is_finite() or zone not in ZONES:
		_zone = ""
		_renew = false
		return {}
	_zone = zone
	if _zone != SPOOL:
		_renew = false
	elif _enabled and _phase != "open" and (_phase != "take" or _manual):
		# A re-take may start while a different reel is still playing. Capture
		# the visible control's current origin before processing that playback.
		_feet = feet
	if _phase == "take" and not _manual:
		if not _unlimited and _elapsed + delta >= SECONDS - EPS:
			_erase()
			_phase = "idle"
			return _answer("没有扣下闸，底片已清空。回中央重录，或开启辅助去掉时限。", "locked")
		if delta > 0.0:
			_sample(minf(delta, 3600.0), feet)
		else:
			_feet = feet
	elif _phase == "play":
		var prior := _pressed()
		_elapsed = minf(_elapsed + delta, SECONDS)
		if _elapsed >= SECONDS - EPS:
			_elapsed = SECONDS
			if _assist:
				_phase = "held"
				return _answer("终帧已保持，回声正压住" + _name(_source) + "。另一侧可随时扣闸。", "chime")
			_phase = "retry"
			return _answer("错过了同步。底片还在。到对侧可直接定格；回原侧可重新放映。", "locked")
		if not prior and _pressed():
			return _answer("回声已压住" + _name(_source) + "。在" + _name(_other()) + "扣闸。", "chime")
	return {}


func _pressed() -> bool:
	return _phase == "held" or (_phase == "play" and _elapsed * RATE + EPS >= _contact)


func _press(id: String) -> Dictionary:
	_source = id
	_renew = false
	if _manual:
		_phase = "held"
		return _answer(_name(id) + "已机械锁存。前往" + _name(_other()) + "。")
	# Preserve the true contact point on a non-grid frame. The remainder of
	# the 17 s clip references this same sample, not made-up movement.
	var end := ceili(_elapsed * RATE - EPS)
	_contact = mini(FRAMES, maxi(0, end))
	_first = maxi(0, end - FRAMES)
	_points[end % CAPACITY] = _feet
	_feet = Vector3.ZERO
	_elapsed = 0.
	_phase = "play"
	return _answer("回声开始复走。你去" + _name(_other()) + "。若先到，操作一次可定格在扣闸那帧，再操作一次合闸。", "chime")


func interact(id: String) -> Dictionary:
	if _paused or _phase in ["off", "done"]:
		return _denied("退影机已停止。")
	if id.is_empty() or id != _zone:
		return _denied("请靠近对应的控制台。")
	if _phase == "open":
		if id != EXIT:
			return _denied("两闸已锁存。走中央出口，不必再录。")
		_phase = "done"
		var ending := "西边的空相框里，站着一个背对我的人。" if _source == WEST else "东边的空相框里，我看见自己还没走进来。"
		var finish := _answer(ending, "exit")
		finish["finished"] = true
		return finish
	if id == EXIT:
		return _denied("两边的闸要同时扣下。出口还没有开。")
	if id == SPOOL:
		if _phase != "idle" and not _renew:
			_renew = true
			return _answer("在这里再次操作将清空本卷并重来。直接走开可保留底片。", "inspect")
		return _start()
	if _phase == "idle":
		return _denied("先到中央退影机开始。")
	if _phase == "take":
		return _press(id)
	if id == _source:
		if _manual:
			return _denied("这一侧已机械锁存。请去" + _name(_other()) + "。")
		_phase = "play"
		_elapsed = 0.
		_aligned = false
		return _answer("从头放映同一张底片。你去" + _name(_other()) + "。")
	if not _pressed():
		_elapsed = float(_contact) / RATE
		_phase = "held"
		_aligned = true
		return _answer("已定格到回声扣闸的那一帧。再操作一次合闸，不用等。", "chime")
	_phase = "open"
	_erase()
	return _answer("两闸同时落下。中央出口打开了。底片上的人先我一步走了出去。", "exit")


func projection(reduced_motion := false) -> Dictionary:
	# A view-only pose for a non-colliding silhouette. Never expose the array.
	# A static preview is NOT a live press. The controller must differentiate
	# "位置预告" from "已压闸" and must not treat the projection as a body.
	if _manual or _phase not in ["play", "held"] or _points.is_empty():
		return {"visible": false, "pressed": false, "label": ""}
	var frame := float(_contact) if reduced_motion else minf(_elapsed * RATE, float(_contact))
	var lo := floori(frame)
	var hi := mini(_contact, lo + 1)
	var p: Vector3 = _points[(_first + lo) % CAPACITY]
	if hi != lo:
		p = p.lerp(_points[(_first + hi) % CAPACITY], frame - lo)
	var label := "已压闸" if _pressed() else ("位置预告，尚未压闸" if reduced_motion else "正在复走")
	return {"visible": true, "point": p, "pressed": _pressed(), "label": label}


func _clock_text() -> String:
	if _phase in ["off", "idle", "open", "done"]:
		return ""
	if _manual:
		return "机械锁存　不计时"
	if _phase == "take":
		if _unlimited:
			return "不限时　只保留最近十七秒"
		return "本次留影剩余 %.1f 秒" % (SECONDS - _elapsed)
	if _phase in ["play", "held", "retry"]:
		var actor := "本人：" + (_name(_zone) if _zone in PADS else "途中")
		var echo := "回声：" + _name(_source)
		if _phase == "retry":
			return actor + "　回声：可重放"
		if _phase == "held":
			return actor + "　" + echo + "已保持"
		if not _pressed():
			return actor + "　" + echo + "还需 %.1f 秒" % (float(_contact) / RATE - _elapsed)
		if _assist:
			return actor + "　" + echo + "已保持"
		return actor + "　" + echo + "剩余 %.1f 秒" % (SECONDS - _elapsed)
	return ""


func _goal() -> Array:
	if _phase == "off" or _phase == "done":
		return ["", "已离开退影室"]
	if _phase == "open":
		return [EXIT, "通过中央出口"]
	if _renew:
		return [SPOOL, "再次操作重录，或走开保留"]
	if _phase == "idle":
		return [SPOOL, "在中央退影机开始"]
	if _phase == "take":
		return [EAST if _zone == EAST else WEST, "走到任意一侧，扣下第一闸"]
	if _pressed():
		return [_other(), "在" + _name(_other()) + "合闸"]
	return [_other(), "到" + _name(_other()) + "，提前或错过都能定格"]


func status() -> Dictionary:
	var goal := _goal()
	var body := "两条通道各有一闸。先在中央退影机开始，走到任意一边扣闸。让回声替你留在那里，自己走到另一边同时合闸。"
	body += "\n\n这台机器只在本次留影中暂存游戏里的脚底位置和扣闸时刻。合闸或离开后清空。关闭轨迹可用机械锁存，不必计时。"
	body += "\n\n先到或错过都没关系。在对侧操作一次，定格回声，再操作一次合闸。原侧可重放。回中央连续操作两次才会重录。"
	body += "\n\n辅助模式不限录制时间，只保留最近十七秒，放映末帧会保持。静态预告不代表已经扣闸，请看计时提示。"
	return {
		"phase": _phase, "objective": goal[1], "target": goal[0], "journal": body,
		"timer": _clock_text(), "paused": _paused, "assist": _assist,
		"record_path": _enabled, "manual": _manual, "retained_capacity": _points.size(),
		"source": _source, "pressed": _pressed(), "aligned": _aligned,
		"gate_open": _phase in ["open", "done"], "finished": _phase == "done"
	}

extends SceneTree
## Standalone puzzle QA. Generated in-game positions only. No player instance,
## audio, camera, rendering, navigation script, project settings or save access.
## godot --headless --path . --script res://tests/echo_relay_test.gd

const Relay := preload("res://scripts/echo_relay.gd")
const SPOOL := Relay.SPOOL
const WEST := Relay.WEST
const EAST := Relay.EAST
const EXIT := Relay.EXIT
const A := Vector3(-15, .2, -7)
const B := Vector3(17, .2, -7)
const O := Vector3(1, .2, 9)
const X := Vector3(1, .2, -11)
const P := {SPOOL: O, WEST: A, EAST: B, EXIT: X}
const JITTER := [.008, .034, .012, .003, .110, .042, .006, .036]
var relay := Relay.new()
var checks := 0
var failures := 0
var routes := 0


func _initialize() -> void:
	_rejections()
	_realtime()
	_retries()
	_retake()
	_assistance()
	_opt_out()
	_adversarial()
	relay.release()
	print("ECHO_RELAY_TEST checks=%d branches=%d errors=%d" % [checks, routes, failures])
	quit(0 if failures == 0 and checks > 1000 else 2)


func _check(value: bool, name: String) -> void:
	checks += 1
	if not value:
		failures += 1
		if failures <= 20:
			push_error("ECHO_RELAY: " + name)


func _use(id: String, valid := true) -> Dictionary:
	var before := relay.status()
	var reply := relay.interact(id)
	_check(reply.changed == valid, "interaction result %s / %s" % [id, before.phase])
	_check(not reply.message.is_empty() and reply.message.length() <= 80, "caption length")
	for key in ["checkpoint", "advance", "chapter", "mission"]:
		_check(not reply.has(key), "story dispatch leaked into puzzle")
	if not valid:
		_check(relay.status() == before, "rejected action mutated state %s" % id)
	_check(relay.status().retained_capacity <= 341, "pose buffer overflow")
	return reply


func _here(zone: String, dt := 0.0) -> Dictionary:
	return relay.tick(dt, P[zone], zone)


func _start(assist := false, enabled := true) -> void:
	relay.begin(assist, enabled)
	_here(SPOOL)
	_use(SPOOL)
	_check(relay.status().phase == "take" and relay.status().retained_capacity == (341 if enabled else 0), "failed to arm")


func _drive(start: Vector3, end: Vector3, duration: float, sequence: Array) -> void:
	var t := 0.0
	var frame := 0
	while t < duration - .000000001:
		var step := minf(sequence[frame % sequence.size()], duration - t)
		t += step
		relay.tick(step, start.lerp(end, t / duration))
		frame += 1


func _record(first: String, duration := 5.0, sequence := [.05], assist := false) -> void:
	_start(assist)
	_drive(O, P[first], duration, sequence)
	_here(first)
	_use(first)
	_check(relay.status().phase == "play" and relay.status().source == first, "take not sealed")
	_check(relay.status().target == (EAST if first == WEST else WEST), "wrong counterpart")


func _finish(second: String) -> void:
	_here(second)
	_check(relay.status().pressed, "attempted to finish without echo")
	_use(second)
	_check(relay.status().gate_open and relay.status().target == EXIT, "gate did not open")
	_check(relay.status().retained_capacity == 0 and not relay.projection().visible, "retained track at gate")
	_use(second, false)
	_here(EXIT)
	_check(_use(EXIT).get("finished", false), "missing isolated terminal event")
	_use(EXIT, false)
	_check(relay.status().finished and relay.status().gate_open, "terminal state")
	routes += 1


func _rejections() -> void:
	relay.release()
	_use(SPOOL, false)
	relay.begin()
	_use(SPOOL, false)
	for id in [WEST, EAST, EXIT]:
		_here(id)
		_use(id, false)
	_here(SPOOL)
	for id in ["", "tower_exit", "save", "ferry_silent", WEST, "echo_EAST"]:
		_use(id, false)
	relay.tick(.2, O, "bogus")
	_use(SPOOL, false)
	for bad in [INF, -INF, NAN, -1.]:
		_here(SPOOL)
		relay.tick(bad, O, SPOOL)
		_use(SPOOL, false)
	_here(SPOOL)
	relay.tick(.1, Vector3.INF, SPOOL)
	_use(SPOOL, false)
	_start()
	var missed := _here(WEST, 17.1)
	_check(missed.message.contains("清空") and relay.status().phase == "idle", "missed take")
	_check(not relay.projection().visible and relay.status().retained_capacity == 0, "missed take retained data")
	_use(WEST, false)
	_here(SPOOL)
	_use(SPOOL)
	_here(EAST, 1.)
	_use(EAST)
	_use(WEST, false)
	_here(EXIT)
	_use(EXIT, false)
	_check(not relay.status().gate_open, "early exit")


func _realtime() -> void:
	for first in [WEST, EAST]:
		var other := EAST if first == WEST else WEST
		for sequence in [[1. / 24], [1. / 30], [1. / 60], [1. / 144], JITTER]:
			_record(first, 5., sequence)
			var moving := relay.projection()
			var fixed := relay.projection(true)
			_check(moving.point.distance_to(O) < .001, "first sample")
			_check(fixed.label.contains("尚未") and not fixed.pressed and fixed.point.distance_to(P[first]) < .001, "premature static echo")
			_check(not relay.status().timer.is_empty(), "no timing text")
			_drive(P[first], P[other], 2.5, JITTER)
			var midpoint: Vector3 = O.lerp(P[first], .5)
			_check(relay.projection().point.distance_to(midpoint) < .001, "resampling drift")
			_check(relay.projection(true) == fixed, "moving reduced-motion preview")
			var tamper := relay.projection()
			tamper.point = Vector3.INF
			_check(relay.projection().point.distance_to(midpoint) < .001, "mutable replay reference")
			_here(other, 2.499)
			_check(not relay.status().pressed, "early press")
			_here(other, .001)
			_check(relay.status().pressed and relay.projection(true).pressed, "missed exact press")
			_check(relay.projection().point.distance_to(P[first]) < .001, "wrong relay position")
			_here(other, 3.0)
			_check(relay.projection().point.distance_to(P[first]) < .001, "stationary padding moved")
			_check(not relay.status().aligned, "normal timing marked as skipped")
			_finish(other)


func _retries() -> void:
	_start()
	_here(WEST, 3.2)
	relay.set_paused(true)
	var held := relay.status()
	relay.tick(999., B, EAST)
	_check(held == relay.status(), "pause advanced record")
	_use(WEST, false)
	relay.set_paused(false)
	_use(WEST)
	relay.tick(.5, O)
	relay.set_paused(true)
	var marker := relay.projection()
	relay.tick(95., B, EAST)
	_check(marker == relay.projection(), "pause advanced playback")
	relay.set_paused(false)
	_here(EAST)
	_use(EAST)
	_check(relay.status().phase == "held" and relay.status().aligned, "early skip did not align")
	_here(EAST, 68.)
	_finish(EAST)
	_record(EAST, 16.987, JITTER)
	_here(WEST, 25.)
	_check(relay.status().phase == "retry" and not relay.projection().visible, "timeout not recoverable")
	_use(WEST)
	_check(relay.status().aligned and relay.status().pressed, "late alignment")
	_finish(WEST)
	_record(WEST, 4., JITTER)
	_here(WEST, 17.)
	_use(WEST)
	_check(relay.projection().point.distance_to(O) < .001, "replay from source failed")
	_here(EAST, 7.)
	_finish(EAST)


func _retake() -> void:
	_record(WEST)
	_here(SPOOL, .65)
	_use(SPOOL)
	_check(relay.status().target == SPOOL and relay.projection().visible, "first reset destroyed take")
	relay.tick(.01, O)
	_check(relay.status().target == EAST, "did not cancel confirmation")
	_here(SPOOL, 1.)
	_use(SPOOL)
	_use(SPOOL)
	_check(relay.status().phase == "take" and not relay.projection().visible, "retake remained visible")
	_here(EAST, 4.)
	_use(EAST)
	_check(relay.projection().point.distance_to(O) < .001, "new take used stale origin")
	_here(WEST, 5.)
	_finish(WEST)


func _assistance() -> void:
	_record(EAST, 70., JITTER, true)
	_check(relay.projection().point.distance_to(O.lerp(B, 53. / 70.)) < .003, "rolling window lost origin")
	_here(WEST, 8.5)
	_check(relay.projection().point.distance_to(O.lerp(B, 61.5 / 70.)) < .003, "ring wrap wrong midpoint")
	_here(WEST, 300.)
	_check(relay.status().pressed and relay.projection().point.distance_to(B) < .001, "assisted final hold")
	_finish(WEST)
	_start()
	_here(WEST, 16.)
	relay.set_assist(true)
	_here(WEST, 1800.)
	_check(relay.status().phase == "take" and relay.status().retained_capacity == 341, "long assisted take")
	relay.set_assist(false)
	_here(WEST, 2.4)
	_use(WEST)
	_here(EAST, 40.)
	relay.set_assist(true)
	_check(relay.status().pressed, "assist did not recover expired play")
	_finish(EAST)


func _opt_out() -> void:
	_start(false, false)
	_here(WEST, 6000.)
	_use(WEST)
	_check(not relay.projection().visible and relay.status().pressed and relay.status().retained_capacity == 0, "disabled trace recorded")
	_use(WEST, false)
	_finish(EAST)
	_record(EAST)
	relay.set_record_path(false)
	_check(relay.status().source == EAST and relay.status().pressed and relay.status().retained_capacity == 0, "purge lost valid contact")
	relay.set_record_path(true)
	_check(not relay.projection().visible, "resurrected erased path")
	_finish(WEST)
	_start()
	relay.tick(2., A)
	relay.set_record_path(false)
	_check(relay.status().retained_capacity == 0, "take not purged on disabling")
	_here(EAST)
	_use(EAST)
	_finish(WEST)
	_start(false, false)
	_here(SPOOL)
	relay.set_record_path(true)
	_use(SPOOL, false)
	_here(SPOOL)
	_use(SPOOL)
	_use(SPOOL)
	_here(EAST, 4.)
	_use(EAST)
	_check(relay.projection().point.distance_to(O) < .001, "fresh capture after opt-out")
	_record(WEST)
	relay.release()
	_check(not relay.projection().visible and relay.status().retained_capacity == 0 and relay.status().source.is_empty(), "release retained projection")


func _adversarial() -> void:
	# Reach a deterministic mixture of awkward states, then finish from each
	# without any clock progression. No save restoration, time skip or hidden
	# controller mutations; use the same published assist and E interactions.
	var rng := RandomNumberGenerator.new()
	rng.seed = 170617
	for run in 100:
		_start(run % 3 == 0, run % 7 != 0)
		for turn in 20:
			var id: String = [SPOOL, WEST, EAST][rng.randi_range(0,2)]
			_here(id, rng.randf_range(.0, 21.))
			match rng.randi_range(0, 6):
				0: relay.set_assist(not relay.status().assist)
				1: relay.set_record_path(not relay.status().record_path)
				_: relay.interact(id)
			if relay.status().gate_open:
				break
		for attempt in 8:
			var now := relay.status()
			if now.finished:
				break
			var target: String = now.target
			_check(target in [SPOOL, WEST, EAST, EXIT], "invalid recovery guide")
			_here(target)
			relay.interact(target)
		_check(relay.status().finished and relay.status().retained_capacity == 0, "stuck after random run %d" % run)
		routes += 1

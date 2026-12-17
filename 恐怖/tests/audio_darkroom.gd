extends SceneTree
## Game-internal Dummy mixer only. No hardware, microphone, desktop or saved sessions.
const Audio := preload("res://scripts/audio.gd")
const Relay := preload("res://scripts/echo_relay.gd")
var relay := Relay.new()
var mix := Audio.new()
var tap := AudioEffectCapture.new()
var captions: Array[String] = []
var tests := 0
var errors := 0


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		printerr("Use --headless --audio-driver Dummy")
		quit(2)
		return
	call_deferred("_run")


func check(ok: bool, label: String) -> void:
	tests += 1
	if not ok:
		errors += 1
		push_error("PRINT_MIX " + label)


func _sync() -> void:
	var state := relay.status()
	mix.sync_echo({"phase": state.phase, "manual": state.manual or not state.record_path,
		"source": state.source, "pressed": state.pressed})


func _reply(response: Dictionary) -> void:
	if not response.is_empty():
		_sync()
		mix.play_event(response.event)


func _act(station: String) -> void:
	relay.tick(0., Vector3.ZERO, station)
	_reply(relay.interact(station))
	mix._process(.12)


func _tick(delta: float) -> void:
	_reply(relay.tick(delta, Vector3.ZERO, ""))
	if mix.can_process():
		mix._process(delta)


func _level(label: String, seconds: float, bound := .50) -> float:
	await create_timer(seconds).timeout
	var n := tap.get_frames_available()
	check(n > 512, "empty mixer")
	var peak := 0.
	for frame in tap.get_buffer(n):
		peak = maxf(peak, maxf(absf(frame.x), absf(frame.y)))
	check(peak <= bound, "excess peak: " + label)
	print("PRINT_MIX %s frames=%d peak=%.6f" % [label, n, peak])
	return peak


func _run() -> void:
	var count := AudioServer.bus_count
	var slot := AudioServer.get_bus_effect_count(0)
	tap.buffer_length = 2.
	AudioServer.add_bus_effect(0, tap)
	mix.process_mode = Node.PROCESS_MODE_PAUSABLE
	root.add_child(mix)
	mix.caption.connect(func(text: String): captions.append(text))
	mix.set_process(false)
	mix.set_volume(1.)
	var camera := Camera3D.new()
	root.add_child(camera)
	camera.current = true
	camera.global_position = Vector3(56., 1.5, 0.)  # Would trigger the archive well.
	for mode in ["timed", "assist", "manual", "convert"]:
		await _session(mode)
		mix.set_echo_room(false)
		mix.set_menu(true)
		mix._process(2.)
		check(not mix._echo_room and mix._beds.signal.playing, "return to title")
		check(not mix._print_motor.playing and not mix._print_answer.playing, "stale print audio")
	mix.set_echo_room(true)
	mix.set_ferry(true)
	mix._process(1.)
	check(mix._ferry and not mix._echo_room and mix._ferry_beds.ferry_keel.playing, "crossing")
	mix.set_echo_room(true)
	mix._process(1.)
	check(not mix._ferry and not mix._ferry_beds.ferry_keel.playing, "crossing did not fade")
	mix.set_chapter(4)
	mix.sync_state({"chapter": 4, "channel": "air"})
	mix.set_echo_room(true)
	mix._process(.85)
	mix.set_echo_room(false)
	check(mix._channel == "air" and mix._chapter == 4, "coda/slot changed")
	mix.set_echo_room(true)
	mix._process(.3)
	mix.play_event("switch")
	mix.shutdown()
	for player in mix.get_children():
		check(not player.playing, "quit while printing")
	var deadline := Time.get_ticks_msec() + 330
	while Time.get_ticks_msec() < deadline:
		OS.delay_msec(3)
		await process_frame
	mix.queue_free()
	camera.queue_free()
	await process_frame
	await process_frame
	AudioServer.remove_bus_effect(0, slot)
	check(AudioServer.bus_count == count, "bus leaked")
	print("PRINT_MIX tests=%d errors=%d" % [tests, errors])
	quit(0 if errors == 0 else 1)


func _session(mode: String) -> void:
	var manual := mode == "manual"
	var assist := mode == "assist"
	var first := Relay.EAST if assist else Relay.WEST
	var other := Relay.WEST if assist else Relay.EAST
	captions.clear()
	relay.begin(assist, not manual)
	mix.set_chapter(2)
	mix.set_echo_room(true)
	mix.set_night_mode(assist or manual)
	_sync()
	mix.play_event("start")
	mix._process(6.)
	check(mix.valid() and mix._print_motor.playing, "motor unavailable")
	check(not mix._well.playing and not mix._beds.spool.playing, "archive leaked through")
	check(mix._print_motor.stream.loop_mode == AudioStreamWAV.LOOP_FORWARD, "motor loop")
	if mode == "timed":
		await create_timer(.2).timeout
		mix._print_motor.seek(6.59)
		await create_timer(.58).timeout
		check(mix._print_motor.playing and mix._print_motor.get_playback_position() < 1., "loop turn")
		mix.set_muted(true)
		await create_timer(.15).timeout
		tap.clear_buffer()
		_act(Relay.SPOOL)
		check(captions.back().contains("走片开始"), "mute hid caption")
		await _level("muted latch", .25, .000001)
		mix.set_muted(false)
	else:
		_act(Relay.SPOOL)
	check(mix._print_direct.stream == mix._assets["print_clamp" if manual else "print_latch"], "first contact")
	_tick(2.73)
	_act(first)
	if mode == "convert":
		relay.set_record_path(false)
		_sync()
		_tick(3.)
		check(not mix._print_answer.playing and mix._print_manual, "erasing left a phantom cue")
	elif manual:
		check(mix._print_direct.stream == mix._assets.print_clamp, "manual used timed strike")
		check(mix._print_direct.volume_db < -10. and not mix._print_answer.playing, "manual not softer")
		check(captions.back().contains("机械锁"), "missing alternate caption")
	else:
		check(mix._print_direct.stream == mix._assets.print_latch, "dry physical strike")
		_tick(2.72)
		check(not mix._print_answer.playing, "premature projected strike")
		paused = true
		relay.set_paused(true)
		check(not mix.can_process(), "room mixer must inherit the gameplay pause")
		await create_timer(.17).timeout
		tap.clear_buffer()
		_tick(10.)
		await _level("paused " + mode, .21, .000001)
		check(not mix._print_answer.playing, "projection advanced on pause")
		paused = false
		relay.set_paused(false)
		tap.clear_buffer()
		_tick(.04)
		check(mix._print_answer.playing and mix._print_answer.stream == mix._assets.print_contact, "projection")
		check(captions.back().contains("东闸" if assist else "西闸"), "wrong side")
		var pressure := await _level("projected " + mode, .42, .337 if assist else .50)
		check(pressure > .03, "delayed contact inaudible")
		if assist:
			var shown := captions.size()
			_tick(17.)
			check(captions.size() == shown, "held last frame wrongly played another contact")
	_act(other)
	check(mix._print_direct.stream == mix._assets.print_gates, "simultaneous gates")
	_act(Relay.EXIT)
	check(mix._print_direct.stream == mix._assets.print_expose, "incorrect final shutter")
	mix._process(1.1)
	check(not mix._print_motor.playing and mix.ending_caption().contains("快门"), "motor after ending")
	if mode == "timed":
		await create_timer(1.1).timeout
		tap.clear_buffer()
		await _level("final silence", .36, .000001)
	for text in captions:
		check(not text.contains("井") and not text.contains("船"), "non-room caption")
	relay.release()

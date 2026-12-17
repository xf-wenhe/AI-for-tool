extends SceneTree

## No real output. Run without --fixed-fps, with --headless --audio-driver Dummy.
const Mix := preload("res://scripts/audio.gd")
const Crossing := preload("res://scripts/ferry_mission.gd")
var mix: Mix
var voyage: Crossing
var camera: Camera3D
var tap: AudioEffectCapture
var messages: Array[String] = []
var errors := 0
var checks := 0


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		printerr("Ferry audio QA requires the headless Dummy driver.")
		quit(2)
		return
	call_deferred("_run")


func check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		push_error("FERRY_AUDIO: " + label)


func _run() -> void:
	var before := AudioServer.bus_count
	var slot := AudioServer.get_bus_effect_count(0)
	tap = AudioEffectCapture.new()
	tap.buffer_length = 1.7
	AudioServer.add_bus_effect(0, tap)
	camera = Camera3D.new()
	root.add_child(camera)
	camera.current = true
	voyage = Crossing.new()
	root.add_child(voyage)
	mix = Mix.new()
	root.add_child(mix)
	mix.caption.connect(func(text: String): messages.append(text))
	mix.set_process(false)
	mix.set_volume(1.)
	mix.set_chapter(4)
	mix.sync_state({"chapter": 4, "channel": "proof"})
	for end in ["voice", "silent"]:
		await _sailing(end)
		mix.set_ferry(false)
		check(mix._chapter == 4 and mix._channel == "proof", "replaced main chapter or ending")
		check(not mix._ferry_direct.playing and not mix._ferry_alert.playing, "retained ferry voice")
		mix._process(1.)
		for source in mix._ferry_beds.values():
			check(not source.playing, "offboarding did not clear source")
		check(mix._beds.beacon.playing and mix._beds.tide.playing, "main ambience did not return")
	mix.set_menu(true)
	mix.set_ferry(true)
	mix.sync_state(voyage.snapshot())
	mix._process(.5)
	mix.set_menu(true)
	mix._process(1.)
	check(not mix._ferry and mix._beds.signal.playing and not mix._ferry_beds.ferry_keel.playing, "menu transition")
	mix.set_ferry(true)
	mix._process(.5)
	mix.set_chapter(2)
	mix._process(1.)
	check(not mix._ferry and not mix._ferry_beds.ferry_ring.playing, "no forced ferry after load")
	for i in 10:
		mix.set_ferry(true)
		mix._process(.1)
		mix.play_event("radio")
		mix.set_ferry(false)
	mix.set_ferry(true)
	mix._process(.2)
	mix.play_event("chime")
	mix.shutdown()
	for node in mix.get_children():
		check(not node.playing, "audio running after termination")
	var until := Time.get_ticks_msec() + 340
	while Time.get_ticks_msec() < until:
		OS.delay_msec(3)
		await process_frame
	mix.queue_free()
	camera.queue_free()
	voyage.queue_free()
	await process_frame
	await process_frame
	AudioServer.remove_bus_effect(0, slot)
	check(AudioServer.bus_count == before, "bus leak")
	print("FERRY_AUDIO checks=%d errors=%d" % [checks, errors])
	quit(0 if errors == 0 else 1)


func _sailing(branch: String) -> void:
	var night := branch == "silent"
	mix.set_night_mode(night)
	mix.set_ferry(true)
	voyage.begin()
	camera.global_position = Vector3(0., 1.6, 38.)
	messages.clear()
	mix.sync_state(voyage.snapshot())
	mix.play_event("start")
	mix._process(5.)
	check(mix._ferry and mix._ferry_beds.ferry_ring.playing, "no waiting telephone")
	check(not mix._well.playing and not mix._beds.tide.playing, "story bed on ferry")
	check(mix._ferry_beds.ferry_west.global_position == Vector3(-13.85, .56, 0.), "west anchor")
	check(mix._ferry_beds.ferry_east.global_position == Vector3(13.85, .56, 0.), "east anchor")
	for key in Mix.FERRY_BEDS:
		var source = mix._ferry_beds[key]
		check(source.stream.loop_mode == AudioStreamWAV.LOOP_FORWARD, "invalid ferry loop")
		check(source.bus == mix._bus, "loop bypassed game volume")
	_use("phone", "line")
	mix._process(1.)
	check(not mix._ferry_beds.ferry_ring.playing, "phone still ringing after pickup")
	camera.global_position = Vector3(0., 1.6, 0.)
	mix._ferry_direct.stop()
	mix._process(1.)
	var west := await _level("flood west", .59)
	check(west.x > west.y * 1.17, "west did not read clearly")
	_tick(20., "east")
	check(mix._ferry_alert.stream == mix._assets.ferry_warning, "missing 4s warning")
	check(messages.back().contains("东舷"), "incorrect warning direction")
	voyage.set_tide_hold(true)
	mix.sync_state(voyage.snapshot())
	_tick(51., "east")
	check(mix._ferry_state.tide == "west", "hold ignored")
	voyage.set_tide_hold(false)
	_tick(4., "west")
	check(mix._ferry_state.tide == "east", "failed tide update")
	check(mix._ferry_alert.stream == mix._assets.ferry_wet, "no wet imprint")
	mix._ferry_alert.stop()
	mix._process(1.7)
	var east := await _level("flood east", .59)
	check(east.y > east.x * 1.17, "east did not read clearly")
	_tick(24., "east")
	check(mix._ferry_alert.stream == mix._assets.ferry_crossing, "wrong change cue")
	check(messages.back().contains("西舷有水"), "wrong change transcript")
	mix.set_muted(true)
	_use("wheel", "wheel")
	check(messages.back().contains("手轮"), "muted wheel lost captions")
	var silent := await _level("muted wheel", .21)
	check(silent.z < .000001, "mute bypass")
	mix.set_muted(false)
	_use("bridge", "bridge")
	camera.global_position = Vector3(6., 5.8, -40.5)
	_use("horn", "sonar")
	check(messages.back().contains("两下"), "sonar subtitle")
	paused = true
	var pause_level := await _level("paused sonar", .28)
	check(pause_level.z < .000001, "paused ferry leak")
	paused = false
	_use("sounder", "cut")
	_use("horn", "paper")
	check(messages.back().contains("纸带"), "missing comparison text")
	_use("sounder", "line")
	_use("horn", "sonar")
	var clue := await _level("underwater answer", .97)
	check(clue.x > .028 and clue.z < (.337 if night else .6), "inaudible answer or overload")
	_use(branch, "line" if branch == "voice" else "cut")
	check(mix._ending.is_empty(), "preview played ending")
	_use(branch, branch)
	check(mix._ending == "end" and not mix.ending_caption().is_empty(), "no ferry ending")
	mix._process(.98)
	var coda := await _level("ferry " + branch, .62)
	check(coda.x > .013 and coda.y > .013, "missing coda")
	for text in messages:
		check(not text.contains("井") and not text.contains("档案"), "non-ferry subtitle: " + text)


func _use(id: String, expected: String) -> void:
	var result := voyage.interact("ferry_" + id)
	mix.sync_state(voyage.snapshot())
	mix.play_event(result.event)
	mix._process(.24)
	check(mix._ferry_direct.stream == mix._assets["ferry_" + expected], "wrong sound at " + id)
	check(mix._ferry_direct.playing and mix._ferry_direct.bus == mix._bus, "unrouted switch " + id)


func _tick(delta: float, zone: String) -> void:
	var update := voyage.tick(delta, zone)
	mix.sync_state(voyage.snapshot())
	if not update.get("event", "").is_empty():
		mix.play_event(update.event)
	mix._process(.34)


func _level(tag: String, seconds: float) -> Vector3:
	await create_timer(.13).timeout
	tap.clear_buffer()
	await create_timer(seconds).timeout
	var n := tap.get_frames_available()
	if n < 512:
		return Vector3.ZERO
	var sum := Vector2.ZERO
	var peak := 0.
	for frame in tap.get_buffer(n):
		sum += frame * frame
		peak = maxf(peak, maxf(absf(frame.x), absf(frame.y)))
	var result := Vector3(sqrt(sum.x / n), sqrt(sum.y / n), peak)
	print("FERRY_AUDIO %s L/R %.4f %.4f peak %.4f" % [tag, result.x, result.y, result.z])
	return result

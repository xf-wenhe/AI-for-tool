extends SceneTree

# Run with --headless --audio-driver Dummy --script res://tests/audio_checks.gd.
# All signal measurements stay inside this isolated test process.
const Mix = preload("res://scripts/audio.gd")
var mix: Mix
var messages: Array[String] = []
var failures := 0
var tap: AudioEffectCapture


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		printerr("Audio QA only runs headlessly with the Dummy audio driver.")
		quit(2)
		return
	call_deferred("_run")


func verify(ok: bool, what: String) -> void:
	if not ok:
		failures += 1
		push_error(what)


func _run() -> void:
	var before := AudioServer.bus_count
	var cam := Camera3D.new()
	root.add_child(cam)
	cam.current = true
	var index := AudioServer.get_bus_effect_count(0)
	tap = AudioEffectCapture.new()
	tap.buffer_length = 3.
	AudioServer.add_bus_effect(0, tap)
	mix = Mix.new()
	root.add_child(mix)
	mix.caption.connect(func(text: String): messages.append(text))
	mix.set_process(false)
	var bus := AudioServer.get_bus_index(mix._bus)
	verify(bus > 0 and AudioServer.bus_count == before + 1, "expected isolated audio bus")
	verify(mix.valid() and mix._assets.size() == 80 and mix._beds.size() == 9, "missing WAV resources")
	verify(AudioServer.get_bus_effect(bus, 0) is AudioEffectHardLimiter, "safety limiter")
	for key in mix._assets:
		var clip: AudioStreamWAV = mix._assets[key]
		verify(clip.mix_rate == 24000 and clip.format == AudioStreamWAV.FORMAT_16_BITS,
			"not 24 kHz PCM, pin import and re-import: " + key)
		if key not in mix._beds and key not in ["well_bed", "print_motor"] and key not in Mix.FERRY_BEDS:
			verify(clip.loop_mode == AudioStreamWAV.LOOP_DISABLED, "one-shot looped: " + key)
			continue
		verify(clip.loop_mode == AudioStreamWAV.LOOP_FORWARD and clip.loop_begin == 0, "not looping: " + key)
		var pcm := clip.data
		var stride := 4 if clip.stereo else 2
		verify(clip.loop_end * stride == pcm.size(), "loop range: " + key)
		for ch in range(0, stride, 2):
			var jump := pcm.decode_s16(ch) - pcm.decode_s16(pcm.size() - stride + ch)
			verify(absi(jump) <= 5, "lossy seam: %s, %s" % [key, jump])

	mix.set_menu(true)
	mix._process(1.5)
	verify(mix._beds.signal.playing and mix._beds.tide.playing, "menu soundscape")
	mix.set_volume(1.)
	var menu := await _measure("menu", .43)
	verify(menu.x > .005 and menu.y > .005 and menu.z < .8, "menu has no audible stereo field")
	mix.set_volume(.25)
	verify(absf(AudioServer.get_bus_volume_db(bus) + 12.0412) < .01, "linear volume scaling")
	mix.set_volume(0.)
	verify(AudioServer.is_bus_mute(bus), "zero level must be true mute")
	var silent := await _measure("volume 0", .22)
	verify(silent.z < .000001, "muted samples still audible")
	mix.set_muted(true)
	mix.set_volume(1.)
	verify(AudioServer.is_bus_mute(bus), "mute independent from level")
	mix.set_muted(false)
	verify(not AudioServer.is_bus_mute(bus), "unmute")

	for i in 5:
		mix.set_chapter(i)
		mix._process(2.)
		verify(mix._beds[Mix.ROOMS[i]].playing, "chapter layer not started")
		mix.set_threat(1.)
		mix._process(1.75)
		verify(mix._beds.pulse.playing and mix._beds.strain.playing, "no pursuit layers")
		var levels := await _measure(Mix.ROOMS[i] + " / danger", .21)
		verify(levels.x > .005 and levels.y > .005 and levels.z < .8, "unsafe or silent chapter")
		mix.set_threat(0.)
		mix._process(3.)
		mix._process(3.)
		verify(not mix._beds.pulse.playing and not mix._beds.strain.playing, "pursuit never receded")

	for layer in mix._beds.values():
		layer.stop()
	for key in Mix.GAINS:
		mix.set_chapter(2)
		mix.play_event(key)
		verify(mix._local[0].playing, "missing local event: " + key)
	mix.set_chapter(0)
	mix.play_event("ending")
	mix.play_event("end")
	verify(mix._local[0].playing and not mix._local[1].playing, "double ending")
	mix.set_chapter(0)
	mix.play_event("start")
	mix.play_event("advance")
	verify(mix._local[0].stream == mix._assets.advance and not mix._local[1].playing, "entry cues doubled")

	mix.set_chapter(0)
	messages.clear()
	mix.set_captions(false)
	mix.play_event("radio")
	verify(messages.is_empty(), "disabled caption")
	mix.set_captions(true)
	mix.set_chapter(0)
	mix.set_muted(true)
	mix.play_at("listen", Vector3(-5., 0., 0.))
	mix.play_event("locked")
	verify(messages.size() == 1 and messages.back().contains("左侧"), "muted danger caption lost")
	mix.set_muted(false)
	mix.set_chapter(0)
	messages.clear()
	mix.play_at("echo_step", Vector3.BACK * 7.)
	mix.play_at("echo_lamp", Vector3.BACK * 7.)
	mix.play_at("echo_reel", Vector3.BACK * 7.)
	verify(messages.size() == 1 and messages.back().contains("器材柜外"), "echo captions repeated")
	var raw: PackedByteArray = mix._assets.radio.data
	var reversed: PackedByteArray = mix._reverse_radio.data
	verify(raw.size() == reversed.size() and raw.decode_s16(2200) == reversed.decode_s16(raw.size() - 2202), "radio not reversed")
	mix.set_chapter(0)
	mix.play_at("chase", Vector3.RIGHT * 6.)
	verify(messages.back().contains("右侧"), "wrong right caption")
	var right := await _measure("chase / right", .62)
	verify(right.y > .001 and right.y > right.x * 1.23, "3D pan did not favor right")
	mix.set_chapter(0)
	mix.play_at("chase", Vector3.LEFT * 6.)
	var left := await _measure("chase / left", .62)
	verify(left.x > .001 and left.x > left.y * 1.23, "3D pan did not favor left")
	mix.set_chapter(0)
	mix.play_at("lost", Vector3.BACK * 5.)
	verify(messages.back().contains("身后"), "wrong rear caption")
	mix.set_chapter(0)
	for event in ["alarm", "radio", "machinery", "chime", "rescue", "lamp", "clue", "sprint", "chase"]:
		mix.play_event(event)
	var crowded := await _measure("9 concurrent voices", .52)
	verify(crowded.x > .02 and crowded.z < .81, "stress test: silence or clipping")
	await _night_test()
	await _copper_test(cam)
	# Force a final churn touching all voice types immediately before shutdown.
	for i in 16:
		mix.set_chapter(i % 5)
		mix.play_event("start")
		mix.play_at("echo_step", Vector3.LEFT * 3.)
		mix.play_pattern("lsl")
		mix._process(.016)
	mix.shutdown()
	mix.shutdown()
	mix.play_event("lamp")
	verify(not mix.is_processing() and AudioServer.is_bus_mute(bus), "shutdown")
	for player in mix.get_children():
		verify(not player.playing, "sound alive after shutdown")
	var deadline := Time.get_ticks_msec() + 330
	while Time.get_ticks_msec() < deadline:
		OS.delay_msec(3)
		await process_frame
	mix.queue_free()
	cam.queue_free()
	await process_frame
	await process_frame
	AudioServer.remove_bus_effect(0, index)
	verify(AudioServer.bus_count == before, "did not release own audio bus")
	print("Stillwater sound QA: %d issues; 5 chapters, %d events + ending + 5 pulse calls." % [failures, Mix.GAINS.size()])
	quit(0 if failures == 0 else 1)


func _night_test() -> void:
	var regular := Vector3.ZERO
	var normal_call := Vector3.ZERO
	for enabled in [false, true]:
		mix.set_chapter(0)
		mix.set_night_mode(enabled)
		mix._rng.seed = 47
		verify(is_equal_approx(mix._limiter.ceiling_db, -9.5 if enabled else -2.), "night ceiling")
		for event in ["alarm", "radio", "machinery", "chime", "rescue", "lamp", "clue", "sprint", "chase"]:
			mix.play_event(event)
		var level := await _measure("night / stress" if enabled else "normal / stress", .79)
		if enabled:
			verify(level.z <= .337 and level.z < regular.z * .8, "night ceiling ineffective")
		else:
			regular = level
		mix.set_chapter(3)
		mix.set_threat(1.)
		mix._process(1.7)
		mix.play_pattern("sll")
		mix._process(.48)
		verify(mix._receiver.volume_db == -3. and mix._receiver.pitch_scale == 1., "clue changed at night")
		level = await _measure("night / clue" if enabled else "normal / clue", 1.28)
		verify(level.x > .026 and level.y > .026, "masked clue")
		if enabled:
			verify(level.x > normal_call.x * .66 and level.x < normal_call.x * 1.34, "night clue imbalance")
		else:
			normal_call = level
		for bed in mix._beds.values():
			bed.stop()
	mix.set_night_mode(false)
	mix.set_chapter(0)


func _copper_test(cam: Camera3D) -> void:
	mix.set_chapter(2)
	messages.clear()
	cam.global_position = Vector3(30., 6.6, 0.)
	mix._process(.8)
	verify(not mix._well.playing, "well leaked onto archive loft")
	cam.global_position = Vector3(49., 1.62, 0.)
	mix._process(1.2)
	await physics_frame
	verify(mix._well.playing and mix._well.global_position == Mix.WELL_MOUTH, "wrong copper emitter")
	verify(mix._well_gain > .59, "cavity no louder than threshold")
	# Let the first physics mix actually start before trying to seek the 3D emitter.
	await create_timer(.72).timeout
	var bowl := await _measure("copper well", .48)
	mix._process(1.27)
	verify(bowl.y > .01 and bowl.y > bowl.x * 1.09 and bowl.z < .7, "copper not localised")
	verify(messages.size() == 1 and messages.back().contains("井口"), "missing entrance caption")
	mix._well.seek(5.32)
	await create_timer(.33).timeout
	mix._process(.33)
	verify(messages.size() == 2 and messages.back().contains("第七下"), "missing seventh caption")
	mix._process(.1)
	verify(messages.size() == 2, "repeated missing-beat caption")
	mix._well.seek(13.82)
	await create_timer(.57).timeout
	verify(mix._well.playing and mix._well.get_playback_position() < 1.2, "well did not wrap")
	cam.global_position = Vector3(58., -3.18, .1)
	mix._process(.2)
	verify(mix._well.playing and mix._well_gain > .59, "lower spiral out of range")
	mix.play_event("well")
	mix.set_volume(0.)
	for code in Mix.PATTERNS:
		mix.play_pattern(code)
		verify(mix._receiver.playing and mix._receiver.stream == mix._assets["pulse_" + code], "pattern missing")
		verify(mix._receiver.bus == mix._bus and messages.back().contains(Mix.PATTERNS[code]), "silent captions")
		var clip: AudioStreamWAV = mix._receiver.stream
		verify(clip.data.size() == 80640 and clip.loop_mode == AudioStreamWAV.LOOP_DISABLED, "not 3 slots")
	mix.play_pattern("bogus")
	verify(mix._receiver.stream == mix._assets.pulse_lsl, "unknown pattern interrupted a call")
	mix._process(.24)
	verify(mix._well_gain < .1, "bell masking receiver")
	var muted := await _measure("muted receiver & well", .19)
	verify(muted.z < .000001, "spatial mute leak")
	mix.set_volume(1.)
	mix.play_event("pulse_lss")
	verify(mix._receiver.stream == mix._assets.pulse_lss, "alias failed")
	mix.process_mode = Node.PROCESS_MODE_PAUSABLE
	paused = true
	var silence := await _measure("paused receiver & well", .27)
	verify(silence.z < .000001, "pause leak")
	paused = false
	mix.play_pattern("SLL")
	var receiver := await _measure("receiver & ducked well", .82)
	verify(receiver.x > .03 and receiver.y > .03 and receiver.z < .62, "call level")
	cam.global_position = Vector3(28., 6.6, 0.)
	mix._process(1.2)
	verify(not mix._well.playing and not mix._inside_well, "did not leave cavity")
	mix.set_chapter(3)
	cam.global_position = Vector3(50., 0., 0.)
	mix._process(.3)
	verify(not mix._well.playing and not mix._receiver.playing, "chapter change leak")
	mix.set_chapter(2)
	mix._process(.51)
	mix.play_pattern("lss")
	mix.play_event("caught")
	verify(not mix._receiver.playing, "call survived death")
	mix.set_menu(true)
	verify(not mix._well.playing, "well audible from title")


func _measure(label: String, seconds: float) -> Vector3:
	await create_timer(.09).timeout
	tap.clear_buffer()
	await create_timer(seconds).timeout
	var count := tap.get_frames_available()
	verify(count > 512, "no audio frames on Dummy driver: " + label)
	if count == 0:
		return Vector3.ZERO
	var frames := tap.get_buffer(count)
	var sum := Vector2.ZERO
	var peak := 0.
	for frame in frames:
		sum += frame * frame
		peak = maxf(peak, maxf(absf(frame.x), absf(frame.y)))
	var levels := Vector3(sqrt(sum.x / count), sqrt(sum.y / count), peak)
	print("%-22s %6d frames RMS L/R %.6f %.6f  peak %.6f" % [label, count, levels.x, levels.y, peak])
	return levels

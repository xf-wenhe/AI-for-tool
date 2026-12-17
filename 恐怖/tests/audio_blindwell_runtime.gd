extends SceneTree
## Dummy-only measurement of this game's own internal bus. No devices, captures
## outside the test process, desktop, microphone, or writes to player profiles.
## Windows: point APPDATA to <project>/tests/audio_blindwell_qa for this process.
## --headless --audio-driver Dummy --script res://tests/audio_blindwell_runtime.gd
## No --fixed-fps: the Dummy mixer advances in real time, even when paused.
const App := preload("res://scripts/game.gd")
const Mixer := preload("res://scripts/audio.gd")
const Voice := preload("res://scripts/blindwell_sound.gd")
const Integrity := preload("res://tests/audio_blindwell.gd")
var checks := 0
var errors := 0
var tap := AudioEffectCapture.new()
var sources := {}


class FakeBus:
	extends RefCounted
	var _bus := &"Master"


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		printerr("BLIND MIX requires --headless --audio-driver Dummy")
		quit(2)
		return
	call_deferred("_run")


func _check(flag: bool, note: String) -> void:
	checks += 1
	if not flag:
		errors += 1
		push_error("BLIND MIX " + note)


func _digest(clip: AudioStreamWAV) -> String:
	var sha := HashingContext.new()
	sha.start(HashingContext.HASH_SHA256)
	sha.update(clip.data)
	return sha.finish().hex_encode()


func _originals(tag: String) -> void:
	for key: String in sources:
		var clip: AudioStreamWAV = sources[key]
		_check(_digest(clip) == Integrity.DIGEST[key], tag + " changed samples: " + key)
		_check(clip.loop_mode == AudioStreamWAV.LOOP_DISABLED, tag + " enabled loop: " + key)


func _wait(seconds: float) -> void:
	# Initial asset loading can make the next SceneTree delta exceed the
	# entire observation window, but the Dummy mixer's clock is independent.
	var until := Time.get_ticks_msec() + ceili(1000. * seconds)
	while Time.get_ticks_msec() < until:
		await process_frame


func _probe(label: String, seconds: float, lower: float, upper: float) -> void:
	tap.clear_buffer()
	await _wait(seconds)
	var deadline := Time.get_ticks_msec() + 650
	while tap.get_frames_available() < 2048 and Time.get_ticks_msec() < deadline:
		await process_frame
	var n := tap.get_frames_available()
	var peak := 0.
	for pair in tap.get_buffer(n):
		peak = maxf(peak, maxf(absf(pair.x), absf(pair.y)))
	print("BLIND MIX %s n=%d peak=%.7f" % [label, n, peak])
	_check(n >= 512, "no output blocks: " + label)
	_check(is_finite(peak) and peak >= lower and peak <= upper, "peak: " + label)


func _missing() -> void:
	var silent := Voice.new()
	root.add_child(silent)
	var missing := FakeBus.new()
	silent.prepare(null)
	silent.prepare(missing)
	missing._bus = &"AbsentFixture"
	silent.prepare(missing)
	_check(silent.voices.is_empty() and silent.get_child_count() == 0, "invalid bus reached Master")
	for cue in Voice.LEVEL:
		_check(not silent.play(cue), "played without dedicated bus: " + str(cue))
	silent.release()
	silent.free()


func _standalone() -> void:
	var camera := Camera3D.new()
	root.add_child(camera)
	camera.current = true
	camera.position = Vector3(0., 1.9, 3.)
	var aux := Mixer.new()
	aux.process_mode = Node.PROCESS_MODE_PAUSABLE
	root.add_child(aux)
	aux.set_process(false) # Only the five new clips may reach this test's meter.
	aux.set_volume(1.)
	var bus := AudioServer.get_bus_index(aux._bus)
	_check(bus > 0 and aux.valid(), "missing parent mixer")
	var voice := Voice.new()
	root.add_child(voice)
	voice.process_mode = Node.PROCESS_MODE_PAUSABLE
	voice.prepare(aux)
	voice.prepare(aux)
	_check(voice.voices.size() == 5 and voice.get_child_count() == 5, "duplicate preparation")
	var sibling := Voice.new()
	root.add_child(sibling)
	sibling.prepare(aux)
	_check(sibling.voices.bed.stream != voice.voices.bed.stream, "shared mutable bed clone")
	for key in [voice, sibling]:
		for name_key: String in Voice.LEVEL:
			var player = key.voices[name_key]
			_check(player.bus == aux._bus and player.max_polyphony == 1, "bus or polyphony " + name_key)
			_check(_digest(player.stream) == Integrity.DIGEST[name_key], "sample mismatch: " + name_key)
			if name_key != "bed":
				_check(player.stream == sources[name_key], "not using imported shared PCM: " + name_key)
		_check(key.voices.bed.stream != sources.bed and key.voices.bed.stream.loop_end == 288000, "bad bed clone")
	sibling.voices.bed.stream.loop_begin = 123
	_check(voice.voices.bed.stream.loop_begin == 0 and sources.bed.loop_begin == 0, "mutated other bed")
	sibling.release()
	sibling.free()
	_originals("sibling release")
	var bed: AudioStreamPlayer3D = voice.voices.bed
	var cable: AudioStreamPlayer3D = voice.voices.cable
	_check(voice.play("bed"), "bed failed")
	var ready_by := Time.get_ticks_msec() + 1400
	while bed.get_playback_position() < .03 and Time.get_ticks_msec() < ready_by:
		await process_frame
	await _probe("bed", .25, .001, .38)
	var where := bed.get_playback_position()
	_check(voice.play("bed") and where > .03, "bed did not advance")
	await _wait(.075)
	_check(bed.get_playback_position() > where, "second bed start rewound loop")
	bed.seek(11.89)
	await _wait(.30)
	_check(bed.playing and bed.get_playback_position() < 1., "12-second loop failed")
	for pressure in range(-1, 4):
		var pos := Vector3(1, 1.94, 0.)
		_check(voice.play("tap", pressure, pos), "tap failed")
		_check(is_equal_approx(voice.voices.tap.pitch_scale, 1. - .08 * clampi(pressure, 0, 2)), "pitch")
		_check(voice.voices.tap.position == pos, "wrong spatial anchor")
	await _probe("tap + bed", .2, .008, .45)
	_check(voice.play("cable"), "cable failed")
	await _probe("cable + bed", .29, .008, .45)
	paused = true
	await _wait(.14)
	var fixed := Vector2(bed.get_playback_position(), cable.get_playback_position())
	_check(bed.stream_paused and cable.stream_paused and fixed.y > .05, "no paused 3D stream")
	await _probe("paused", .18, 0., .000001)
	var held := Vector2(bed.get_playback_position(), cable.get_playback_position())
	_check(held.distance_to(fixed) < .015, "cursor advanced on pause")
	paused = false
	await _probe("resumed", .2, .005, .45)
	_check(bed.get_playback_position() > held.x + .04 and cable.get_playback_position() > held.y + .04, "resume")
	print("BLIND MIX pause start=", fixed, " held=", held, " resumed=", Vector2(bed.get_playback_position(), cable.get_playback_position()))
	_check(voice.play("tap", 1, Vector3.ZERO), "reroute")
	await _wait(.07)
	_check(not cable.playing, "reroute left previous cable playing")
	aux.set_muted(true)
	await _wait(.13)
	voice.play("cable")
	await _probe("muted cable", .17, 0., .000001)
	aux.set_volume(0.)
	aux.set_muted(false)
	_check(AudioServer.is_bus_mute(bus), "zero volume cleared mute")
	voice.play("tap")
	await _probe("zero tap", .16, 0., .000001)
	aux.set_volume(1.)
	_check(not AudioServer.is_bus_mute(bus), "could not restore volume")
	for cue in ["shore", "relief"]:
		var night: bool = cue == "relief"
		aux.set_night_mode(night)
		voice.configure(night)
		for key in voice.voices:
			var player = voice.voices[key]
			var db := float(Voice.LEVEL[key]) - (3. if night else 0.)
			_check(is_equal_approx(player.volume_db, db), "night trim " + str(key))
			if player is AudioStreamPlayer3D:
				_check(is_equal_approx(player.max_db, db), "3D near cap " + str(key))
		paused = true # END: only the chosen 2D outcome should be live in this bank.
		_check(voice.play(cue), "missing " + cue)
		await _probe(cue, .42, .008, .33 if night else .46)
		for key in voice.voices:
			_check(voice.voices[key].playing == (cue == key), "outcome stacked: " + str(key))
		_check(voice.voices[cue].get_playback_position() > .15, "silent end page: " + cue)
		paused = false
	voice.release()
	voice.prepare(aux)
	_check(voice.voices.is_empty() and not voice.play("bed"), "retired bank resurrected")
	for child in voice.get_children():
		_check(not child.playing and child.stream == null, "stale handle")
	await _wait(.15)
	await _probe("after release", .14, 0., .000001)
	voice.free()
	camera.free()
	aux.shutdown()
	await _wait(.34)
	aux.free()
	await process_frame
	_originals("standalone")


func _application(before: int) -> void:
	# Enter the real application session directly; archive navigation and
	# solving the circuit are independently covered by blindwell_session.gd.
	var app := App.new()
	app.isolated = true
	root.add_child(app)
	_check(app.storage.directory.begins_with("user://qa/session_"), "profile not isolated")
	var settings: Dictionary = app.options.duplicate(true)
	var old_bank: WeakRef
	var old_players: Array[WeakRef] = []
	var bus := AudioServer.get_bus_index(app.audio._bus)
	for visit in 3:
		app._queue_session(0, {}, false, false, false, App.WellFlow.START)
		_check(app.mode == app.PLAY and app.blindwell, "failed game entry")
		var voice = app.mission.sound
		await _wait(.17)
		_check(voice.voices.size() == 5 and voice.voices.bed.playing, "blind session missing bed")
		_check(AudioServer.bus_count == before + 1 and AudioServer.get_bus_index(app.audio._bus) == bus, "bus count changed")
		_check(app.audio._beds.turbine.playing and not app.audio._echo_room and not app.audio._ferry, "wrong ambient mix")
		_check(not old_bank or old_bank.get_ref() == null, "bank leaked into next visit")
		for old in old_players:
			_check(old.get_ref() == null, "old child leaked into next visit")
		old_players.clear()
		old_bank = weakref(voice)
		for player in voice.voices.values():
			old_players.append(weakref(player))
			_check(player.playing == (player == voice.voices.bed), "stale non-bed on entry")
		voice.play("cable")
		await _wait(.18)
		app._pause()
		await _wait(.135)
		_check(app.mode == app.PAUSE and app.mission_status.paused and paused, "lost gameplay pause")
		await _probe("game paused " + str(visit), .125, 0., .000001)
		app.options.volume = 0.
		app.options.night_mode = true
		app._apply()
		_check(AudioServer.is_bus_mute(bus) and is_equal_approx(voice.voices.cable.max_db, -9.), "temporary settings")
		app._resume()
		await _probe("game resumed muted " + str(visit), .155, 0., .000001)
		app.options.volume = 1.
		app._apply()
		await _probe("game resumed " + str(visit), .17, .002, .338)
		if visit < 2:
			app._set_mode(app.END)
			var cue := "shore" if visit == 0 else "relief"
			_check(voice.play(cue), "game ending did not play")
			await _probe("game " + cue, .205, .005, .338)
			_check(voice.voices[cue].get_playback_position() > .045, "frozen game ending")
		else:
			app._pause()
		app._home() # leave during an actual playback or pause; no forced stop
		_check(not app.blindwell and app.options == settings and not app.session, "settings leaked")
		_check(voice.voices.is_empty() and not voice.play("bed"), "bank not released at departure")
		_check(is_equal_approx(AudioServer.get_bus_volume_db(bus), linear_to_db(float(settings.volume))), "lost previous volume")
		_originals("exit " + str(visit))
	await _wait(.15)
	_check(old_bank.get_ref() == null, "last bank still alive")
	for old in old_players:
		_check(old.get_ref() == null, "last player still alive")
	await app._drain_audio()
	app.free()
	await process_frame
	_check(AudioServer.bus_count == before, "app bus leaked")


func _run() -> void:
	var initial := AudioServer.bus_count
	var slot := AudioServer.get_bus_effect_count(0)
	tap.buffer_length = 2.
	AudioServer.add_bus_effect(0, tap)
	var imported := 0
	for cue: String in Integrity.DIGEST:
		var path := "res://assets/audio/blindwell_" + cue + ".wav"
		var info := ConfigFile.new()
		if info.load(path + ".import") != OK or not FileAccess.file_exists(str(info.get_value("remap", "path", ""))):
			printerr("Import the project before verifying shared PCM: ", path)
			AudioServer.remove_bus_effect(0, slot)
			quit(2)
			return
		sources[cue] = ResourceLoader.load(path)
		if sources[cue] == null:
			printerr("Missing Blind Well PCM: ", path)
			AudioServer.remove_bus_effect(0, slot)
			quit(2)
			return
		imported += 1
	print("BLIND MIX imported=", imported)
	_originals("input")
	_missing()
	await _standalone()
	_check(AudioServer.bus_count == initial, "standalone bus leaked")
	await _application(initial)
	await _wait(.12)
	await _probe("post game", .13, 0., .000001)
	AudioServer.remove_bus_effect(0, slot)
	_check(AudioServer.get_bus_effect_count(0) == slot, "meter not removed")
	_originals("final")
	print("BLIND MIX visits=3 checks=%d errors=%d" % [checks, errors])
	quit(0 if errors == 0 else 1)

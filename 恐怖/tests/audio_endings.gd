extends SceneTree
## Actual Game -> restored Mission -> tower ray -> ending view -> mixer.
## Run with --headless --audio-driver Dummy --script res://tests/audio_endings.gd
const Game := preload("res://scripts/game.gd")
const TITLES := {"seal": "没有回音的海", "air": "所有船只请回答", "proof": "第七个名字"}
const SOURCES := ["dock_radio", "clinic_gate", "archive_deck", "pump_link"]
const DONE := ["dock_radio", "dock_key", "clinic_gate", "clinic_a", "clinic_help",
	"archive_deck", "archive_c", "archive_log", "pump_link",
	"tower_lens", "tower_relay", "tower_log", "tower_signal"]
var game
var errors := 0
var tap: AudioEffectCapture


func _initialize() -> void:
	if DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		printerr("Audio QA requires the headless Dummy mixer.")
		quit(2)
		return
	call_deferred("_run")


func check(ok: bool, label: String) -> void:
	if not ok:
		errors += 1
		push_error("Coda: " + label)


func _run() -> void:
	var before := AudioServer.bus_count
	game = Game.new()
	game.isolated = true
	root.add_child(game)
	await process_frame
	if not game.storage.directory.begins_with("user://qa/session_"):
		push_error("Isolated test session unavailable.")
		quit(1)
		return
	var slot := AudioServer.get_bus_effect_count(0)
	tap = AudioEffectCapture.new()
	tap.buffer_length = 1.7
	AudioServer.add_bus_effect(0, tap)
	for branch in TITLES:
		for mixed in [false, true]:
			await _route(branch, mixed)
	var audio = game.audio
	audio.set_chapter(4)
	audio.sync_state({"chapter": 4, "channel": "air", "echoes": {"samples": ["dock_radio"], "mixed": true}})
	check(not audio._afterword, "partial collection must not play the extra stroke")
	audio.set_captions(false)
	check(audio.ending_caption() == "", "subtitles toggle")
	audio.sync_state({"chapter": 4, "channel": "invalid"})
	audio.play_event("end")
	check(audio._local[0].stream == audio._assets.end, "legacy ending fallback")
	game._home()
	await game._drain_audio()
	game.queue_free()
	await process_frame
	await process_frame
	AudioServer.remove_bus_effect(0, slot)
	check(AudioServer.bus_count == before, "bus leak")
	print("CODA_QA: 6 endings through game, %d failures" % errors)
	quit(0 if errors == 0 else 1)


func _route(branch: String, mixed: bool) -> void:
	var state := {"chapter": 4, "completed": DONE.duplicate(), "channel": branch,
		"echoes": {"samples": SOURCES.duplicate(), "mixed": mixed}}
	game.options.subtitles = true
	game.options.night_mode = mixed
	game.options.volume = .87
	game._start(4, {"mission": state})
	await physics_frame
	await physics_frame
	var audio = game.audio
	check(audio._channel == branch and audio._night == mixed, "state/settings not routed")
	check(audio._afterword == mixed, "mix flag not routed")
	check(audio._ending == "", "restoring a choice should not play it")
	var station: Vector3 = game.level.probes.tower_exit
	var to: Vector3 = game.level.targets.tower_exit - station - Vector3.UP * game.player.EYE
	game.player.place(station, atan2(-to.x, -to.z), atan2(to.y, Vector2(to.x, to.z).length()))
	game.player.scan()
	check(game.player.target_id == "tower_exit", "no tower hit")
	game._use()
	check(game.mode == "ending" and game.mission_status.ending == TITLES[branch], "incorrect outcome")
	check(game.mission_status.ending_text.contains("第八下") == mixed, "mission epilogue")
	check(audio.ending_caption().contains("第八响") == mixed, "extra stroke transcript")
	var voice: AudioStreamPlayer = audio._local[0]
	check(voice.playing and not audio._local[1].playing and voice.bus == audio._bus, "missing/doubled coda")
	var base: AudioStreamWAV = audio._assets["coda_" + branch]
	var full: AudioStreamWAV = voice.stream
	var expected := base.data
	if mixed:
		expected.append_array(audio._assets.coda_eight.data)
	check(full.stereo and full.data == expected, "audio does not match selected branch")
	check(full.loop_mode == AudioStreamWAV.LOOP_DISABLED, "ending must not loop")
	var energy := await _level()
	check(energy.x > .005 and energy.y < .64, "silent or overloaded actual coda")
	if mixed:
		voice.seek(base.get_length() + .92)
		var extra := await _level()
		check(extra.x > .005 and extra.y < .46, "missing or overloaded eighth reply")
	print("CODA_ROUTE %s extra=%s %.2fs rms=%.5f peak=%.5f" % [
		branch, mixed, full.get_length(), energy.x, energy.y])
	game._home()
	check(not voice.playing and audio._channel == "" and not audio._afterword, "leaked after Home")
	await process_frame


func _level() -> Vector2:
	await create_timer(.12).timeout
	tap.clear_buffer()
	await create_timer(.52).timeout
	var n := tap.get_frames_available()
	if n < 512:
		return Vector2.ZERO
	var sum := 0.
	var peak := 0.
	for pair in tap.get_buffer(n):
		sum += pair.length_squared()
		peak = maxf(peak, maxf(absf(pair.x), absf(pair.y)))
	return Vector2(sqrt(sum / (n * 2.)), peak)

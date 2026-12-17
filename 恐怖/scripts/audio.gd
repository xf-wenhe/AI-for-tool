extends Node

## Stillwater Signal. All generators run offline, never in the game/audio thread.
## One bounded mix for the lifetime of a game, independent of the system volume.
signal caption(text: String)

const ROOT := "res://assets/audio/"
const ROOMS := ["rain", "ward", "spool", "turbine", "beacon"]
const SEA := [.36, .069, .14, .10, .32]
const SURFACES := ["wet", "tile", "wet", "grate", "grate"]
const DETAIL := [["hull", "drain"], ["drain", "carriage"], ["carriage", "knock"],
	["hiss", "knock"], ["insulator", "hull"]]
const WELL_MOUTH := Vector3(56., 2.33, 0.)
const PATTERNS := {
	"lss": "长 / 短 / 短", "sls": "短 / 长 / 短", "ssl": "短 / 短 / 长",
	"sll": "短 / 长 / 长", "lsl": "长 / 短 / 长"
}
# Keys are the mission model's stable values, never a translated ending title.
const CODAS := {
	"seal": "封存闸落下，指示灯在寂静中响了两轮",
	"air": "呼叫从不同方向传来，断电后仍在复述",
	"proof": "纸带上七次落针，最后一声没有消失"
}
# Night mode never boosts gain or changes clue timing, pitch or panning.
const NIGHT_TRIM := {"shift_call": 2., "caught": 6., "chase": 4., "listen": 2., "lost": 2., "alarm": 5.,
	"sprint": 3., "machinery": 4., "switch": 2., "exit": 2., "knock": 2., "hull": 2.}
# Optional crossing: separate state, no synthetic sixth chapter or save flags.
const FERRY_BEDS := ["ferry_keel", "ferry_west", "ferry_east", "ferry_ring"]
const FERRY_POS := {
	"ferry_west": Vector3(-13.85, .56, 0.), "ferry_east": Vector3(13.85, .56, 0.),
	"ferry_ring": Vector3(-1.82, 1.2, 32.26)
}
const FERRY_GAIN := {
	"line": -6., "sonar": -3., "paper": -8., "cut": -9., "wheel": -6., "bridge": -7.,
	"wet": -6., "warning": -7., "crossing": -9., "voice": -5., "silent": -5.
}
const FERRY_CAPTION := {
	"line": "值班线 · 两段几乎相同的呼叫声", "sonar": "水听器 · 船底向上敲了两下",
	"paper": "扬声器 · 只有空白纸带滑过", "cut": "接线器咔哒一声，电流中断",
	"wheel": "应急手轮 · 棘齿转过，侧门锁定", "bridge": "中桥电机转动，钢板落定",
	"wet": "湿鞋踏上甲板，船底慢半拍跟了一步",
	"voice": "引航灯响了两声，相同的呼叫从两边传来",
	"silent": "话筒拔下，只剩两舷的浪声"
}
const STEPS := ["footstep", "sprint", "sneak"]
const ECHO := ["echo_step", "echo_lamp", "echo_reel"]
const HUNTER := ["listen", "chase", "lost", "echo_step", "echo_lamp", "echo_reel"]
const GAINS := {
	"well": -4., "shift_call": -7.,
	"menu": -15., "start": -9., "footstep": -8.5, "sprint": -5., "sneak": -17.,
	"lamp": -10., "hide": -9., "save": -11., "caught": -4., "advance": -8., "end": -7.,
	"inspect": -10., "switch": -7., "locked": -9., "radio": -8., "alarm": -7.,
	"clue": -9., "rescue": -6., "machinery": -5., "chime": -8., "exit": -6.,
	"echo_step": -5., "echo_lamp": -5., "echo_reel": -9.,
	"listen": -3., "chase": -2., "lost": -4., "valve": -7., "breath": -11., "latch": -9.,
	"hull": -12., "drain": -14., "carriage": -15., "knock": -14., "insulator": -13., "hiss": -13.
}
const SUBTITLES := {
	"shift_call": "你留下的值班回声响了",
	"well": "井底 · 铜舌撞在软垫上，只剩一声闷响",
	"echo_step": "器材柜外 · 它在学你的脚步，等它走远", "echo_lamp": "柜外 · 有东西在模仿开关声",
	"echo_reel": "柜外 · 倒转的答录", "listen": "三声轻响，有东西在听", "chase": "急促的脚步追了上来", "lost": "重脚步渐远，趁现在离开",
	"alarm": "三声警报", "radio": "电台里一阵沙沙声", "hide": "金属柜轻响",
	"locked": "锁舌卡住", "switch": "继电器吸合", "clue": "纸页翻动，响起一声短铃",
	"rescue": "呼吸声逐渐平稳", "machinery": "机组开始轰鸣", "valve": "阀门转动，蒸汽逸出",
	"chime": "三声铃响，停了一拍，又响了一声", "exit": "重门滑开", "save": "记录器响了两声",
	"caught": "信号中断", "latch": "门闩弹开"
}
const COOLDOWN := {"well": 1.4, "alarm": .9, "radio": 1.25, "chime": 1.45, "machinery": .85,
	"locked": .32, "end": 3., "caught": 1.1, "listen": 1., "chase": 1., "lost": 1.}

# 退影室: the relay alone decides *when* a second contact occurs. No sampled
# path, frame buffer, microphone, capture or independent countdown in this mix.
const PRINT_GAINS := {"latch": -8., "contact": -6., "clamp": -10., "gates": -7., "expose": -7.}
var _echo_room := false
var _print_phase := "idle"
var _print_side := ""
var _print_manual := false
var _print_pressed := false
var _print_answered := false
var _print_motor := AudioStreamPlayer.new()
var _print_direct := AudioStreamPlayer.new()
var _print_answer := AudioStreamPlayer.new()

var _ferry := false
var _ferry_state := {}
var _ferry_beds := {}
var _ferry_direct := AudioStreamPlayer.new()
var _ferry_alert := AudioStreamPlayer.new()
var _receiver := AudioStreamPlayer.new()
var _well := AudioStreamPlayer3D.new()
var _inside_well := false
var _well_caption := 0
var _well_gain := 0.
var _night := false
var _limiter := AudioEffectHardLimiter.new()
var _channel := ""
var _afterword := false
var _bus: StringName
var _assets := {}
var _requested := 0
var _reverse_radio: AudioStreamWAV
var _echo_until := 0.
var _beds := {}
var _local: Array[AudioStreamPlayer] = []
var _world: Array[AudioStreamPlayer3D] = []
var _rng := RandomNumberGenerator.new()
var _chapter := 0
var _menu := true
var _volume := .76
var _muted := false
var _shutting_down := false
var _captions := true
var _target := 0.
var _danger := 0.
var _time := 0.
var _last := {}
var _take := 0
var _ending := ""
var _duck_until := 0.
var _warning_until := 0.
var _still_until := 0.
var _detail_at := 0.
var _detail_index := 0


func _ready() -> void:
	_rng.randomize()
	_bus = StringName("Stillwater_%s" % get_instance_id())
	var slot := AudioServer.bus_count
	AudioServer.add_bus()
	AudioServer.set_bus_name(slot, _bus)
	AudioServer.set_bus_send(slot, &"Master")
	set_night_mode(_night)
	_limiter.release = .16
	AudioServer.add_bus_effect(slot, _limiter)
	_apply_level()
	_receiver.bus = _bus
	_receiver.volume_db = -3.
	add_child(_receiver)
	_setup_ferry()
	_setup_print()
	for branch in CODAS:
		_load_clip("coda_" + branch)
	_load_clip("coda_eight")
	for pattern in PATTERNS:
		_load_clip("pulse_" + pattern)
	_well.bus = _bus
	_well.unit_size = 18.
	_well.panning_strength = .85
	_well.volume_db = -80.
	add_child(_well)
	_well.global_position = WELL_MOUTH
	var bowl := _load_clip("well_bed")
	if bowl:
		bowl.loop_begin = 0
		bowl.loop_end = roundi(bowl.get_length() * bowl.mix_rate)
		bowl.loop_mode = AudioStreamWAV.LOOP_FORWARD
		_well.stream = bowl
	for key in ROOMS + ["tide", "signal", "pulse", "strain"]:
		var clip := _load_clip(key)
		if clip == null:
			continue
		clip.loop_begin = 0
		clip.loop_end = roundi(clip.get_length() * clip.mix_rate)
		clip.loop_mode = AudioStreamWAV.LOOP_FORWARD
		var layer := AudioStreamPlayer.new()
		layer.bus = _bus
		layer.stream = clip
		layer.volume_db = -90.
		add_child(layer)
		_beds[key] = layer
	for key in GAINS:
		if key not in STEPS and key not in ECHO and key != "shift_call":
			_load_clip(key)
	_reverse_radio = _backmask(_assets.get("radio"))
	for surface in ["wet", "tile", "grate"]:
		for take in range(1, 4):
			_load_clip(surface + str(take))
	for i in 9:
		var voice := AudioStreamPlayer.new()
		voice.bus = _bus
		add_child(voice)
		_local.append(voice)
	for i in 6:
		var source := AudioStreamPlayer3D.new()
		source.bus = _bus
		source.unit_size = 12.
		source.panning_strength = 1.1
		add_child(source)
		_world.append(source)


func _load_clip(key: String) -> AudioStreamWAV:
	_requested += 1
	var path := ROOT + key + ".wav"
	var clip: AudioStreamWAV
	if ResourceLoader.exists(path):
		clip = load(path) as AudioStreamWAV
	elif FileAccess.file_exists(path):
		# Also support running an unimported source checkout headlessly.
		clip = AudioStreamWAV.load_from_file(path)
	if clip == null:
		push_error("Cannot load sound: " + path)
		return null
	_assets[key] = clip
	return clip


func _backmask(source: AudioStreamWAV) -> AudioStreamWAV:
	# Reverse samples, not bytes. Never mutate the shared imported radio asset.
	if source == null or source.format != AudioStreamWAV.FORMAT_16_BITS or source.stereo:
		return null
	var data := source.data
	var reversed := PackedByteArray()
	reversed.resize(data.size())
	for i in range(0, data.size(), 2):
		reversed.encode_s16(data.size() - i - 2, data.decode_s16(i))
	var result := AudioStreamWAV.new()
	result.format = AudioStreamWAV.FORMAT_16_BITS
	result.mix_rate = source.mix_rate
	result.data = reversed
	return result


func valid() -> bool:
	if not is_node_ready() or _shutting_down or AudioServer.get_bus_index(_bus) <= 0:
		return false
	if _requested != _assets.size() or _reverse_radio == null or _beds.size() != ROOMS.size() + 4:
		return false
	if _print_motor.stream == null or _print_motor.stream != _assets.get("print_motor"):
		return false
	if _ferry_beds.size() != FERRY_BEDS.size():
		return false
	if _well.stream == null or _well.stream != _assets.get("well_bed"):
		return false
	for clip: AudioStreamWAV in _assets.values():
		if clip.mix_rate != 24000 or clip.format != AudioStreamWAV.FORMAT_16_BITS or clip.get_length() <= 0.:
			return false
	for key in _assets:
		if key.begins_with("coda_") and not _assets[key].stereo:
			return false
	return true


func shutdown() -> void:
	# Stop before quitting so the mixer gets a chance to release its playback handles.
	if _shutting_down:
		return
	_shutting_down = true
	set_process(false)
	set_muted(true)
	_reset_scene()
	for layer in _beds.values():
		layer.stop()


func _exit_tree() -> void:
	shutdown()
	var slot := AudioServer.get_bus_index(_bus)
	if slot > 0:
		AudioServer.remove_bus(slot)


func set_volume(linear: float) -> void:
	_volume = clampf(linear, 0., 1.) if is_finite(linear) else 0.
	_apply_level()


func set_muted(muted: bool) -> void:
	_muted = muted
	_apply_level()


func _apply_level() -> void:
	var slot := AudioServer.get_bus_index(_bus)
	if slot > 0:
		AudioServer.set_bus_mute(slot, _muted or _volume <= 0.)
		AudioServer.set_bus_volume_db(slot, linear_to_db(maxf(.00001, _volume)))


func set_night_mode(enabled: bool) -> void:
	_night = enabled
	# Per-game limiter only. The receiver peaks below -11 dB unattenuated,
	# so it remains intelligible without increasing the player's set level.
	_limiter.ceiling_db = -9.5 if enabled else -2.


func set_captions(enabled: bool) -> void:
	_captions = enabled


func set_threat(amount: float) -> void:
	_target = clampf(amount, 0., 1.) if is_finite(amount) else 0.


func set_menu(enabled: bool) -> void:
	_menu = enabled
	if enabled:
		_ferry = false
		_echo_room = false
		_reset_scene()


func set_chapter(chapter: int) -> void:
	_ferry = false
	_echo_room = false
	_chapter = clampi(chapter, 0, ROOMS.size() - 1)
	_menu = false
	_reset_scene()


func set_ferry(enabled: bool) -> void:
	# The host controls pausing. No timer survives a restart and no chapter
	# slot, outcome, profile option or story progress is consumed by this trip.
	if _shutting_down or enabled == _ferry:
		return
	_ferry = enabled
	if enabled:
		_echo_room = false
		_menu = false
	_reset_scene(false)


func sync_state(state: Dictionary) -> void:
	if _echo_room:
		return
	if _ferry:
		# The mission is the only tide clock, including pause/hold. Copy values
		# rather than retaining a reference to a short-lived scene.
		_ferry_state = state.duplicate(false)
		return
	# Snapshot is sanitized by the mission system; a saved radio choice can
	# change many times before the final trigger. A preview is never an ending.
	_channel = ""
	_afterword = false
	if _chapter != 4 or state.get("chapter", -1) != 4:
		return
	var channel := str(state.get("channel", ""))
	if not CODAS.has(channel):
		return
	_channel = channel
	var echoes = state.get("echoes", {})
	if not echoes is Dictionary or echoes.get("mixed", false) != true:
		return
	var sources = echoes.get("samples", [])
	if sources is Array:
		_afterword = "dock_radio" in sources and "clinic_gate" in sources and \
				"archive_deck" in sources and "pump_link" in sources


func ending_caption() -> String:
	if _echo_room:
		return "〔快门落下，放映机停止〕" if _captions and _print_phase == "done" else ""
	if _ferry:
		var ending := str(_ferry_state.get("ending", ""))
		if _captions and ending in ["voice", "silent"]:
			return "〔" + str(FERRY_CAPTION[ending]) + "〕"
		return ""
	if not _captions or not CODAS.has(_channel):
		return ""
	var tail := "；停顿后传来第八响" if _afterword else ""
	return "〔" + str(CODAS[_channel]) + tail + "〕"


func _append_eighth(coda: AudioStreamWAV) -> AudioStreamWAV:
	# Both stems have silence at their boundaries. Concatenating PCM once at
	# the ending is sample-accurate and cannot leave a timer alive after Home.
	var tail: AudioStreamWAV = _assets.get("coda_eight")
	if not tail or not tail.stereo or not coda.stereo or tail.mix_rate != coda.mix_rate:
		return coda
	if tail.format != AudioStreamWAV.FORMAT_16_BITS or tail.format != coda.format:
		return coda
	var frames := coda.data
	frames.append_array(tail.data)
	var joined := AudioStreamWAV.new()
	joined.format = coda.format
	joined.mix_rate = coda.mix_rate
	joined.stereo = true
	joined.data = frames
	return joined


func _reset_scene(reset_branch := true) -> void:
	# Don't carry a dying enemy, an old pursuit or a late caption across a reload.
	for voice in _world:
		voice.stop()
	for voice in _local:
		voice.stop()
	_receiver.stop()
	_well.stop()
	_inside_well = false
	_well_gain = 0.
	_well_caption = 0
	_ferry_direct.stop()
	_ferry_alert.stop()
	_ferry_state.clear()
	_print_direct.stop()
	_print_answer.stop()
	_print_phase = "idle"
	_print_manual = false
	_print_side = ""
	_print_pressed = false
	_print_answered = false
	if _echo_room or _shutting_down:
		_print_motor.stop()
	if _ferry or _shutting_down:
		for layer in _ferry_beds.values():
			layer.stop()
	_last.clear()
	_ending = ""
	if reset_branch:
		_channel = ""
		_afterword = false
	_target = 0.
	_danger = 0.
	_duck_until = 0.
	_warning_until = 0.
	_echo_until = 0.
	_still_until = 0.
	_detail_at = _time + _rng.randf_range(8., 16.)
	_detail_index = _rng.randi_range(0, 1)


func play_pattern(pattern: String) -> void:
	# Each sample has its own precise 3 x 560 ms timeline. Replaying replaces,
	# never layers, the previous answer; no delayed callbacks survive a load.
	var code := pattern.to_lower()
	var key := "pulse_" + code
	if _shutting_down or not is_node_ready() or not PATTERNS.has(code) or not _assets.has(key):
		return
	_receiver.stop()
	_receiver.stream = _assets[key]
	_receiver.play()
	_duck_until = maxf(_duck_until, _time + 1.78)
	for voice in _local:
		if voice.playing and voice.stream in [_assets.get("chime"), _assets.get("radio"),
				_assets.get("well"), _assets.get("clue"), _assets.get("machinery")]:
			voice.volume_db = minf(voice.volume_db, -25.)
	if _captions and _time >= _warning_until:
		caption.emit("〔回声 · " + str(PATTERNS[code]) + "〕")


func play_event(event: String) -> void:
	play_at(event, Vector3.INF)


func play_at(event: String, position: Vector3) -> void:
	if event.begins_with("pulse_"):
		play_pattern(event.trim_prefix("pulse_"))
		return
	if event == "ending":
		event = "end"
	if event == "end" and _ending == "end":
		return
	if _echo_room and not _shutting_down and is_node_ready() and _play_print(event):
		return
	if _ferry and not _shutting_down and is_node_ready() and _play_ferry(event):
		return
	if _shutting_down or not GAINS.has(event) or not is_node_ready():
		return
	if _time - float(_last.get(event, -100.)) < float(COOLDOWN.get(event, .11)):
		return
	_last[event] = _time
	var camera := get_viewport().get_camera_3d()
	var spatial := position.is_finite() and camera != null
	if event in ["caught", "end"]:
		_receiver.stop()
		_ending = event
		_target = 0.
		for voice in _world:
			voice.stop()
	if event == "end":
		for voice in _local:
			voice.stop()
		var text := ending_caption()
		if not text.is_empty():
			caption.emit(text)
	if event == "advance":
		# A chapter transition fires both start and advance in the same frame.
		for voice in _local:
			if voice.stream == _assets.get("start"):
				voice.stop()
	if event in HUNTER or event in ["alarm", "radio", "chime", "rescue", "machinery", "well"]:
		var hold := 2.55 if event in ["radio", "chime", "well"] else 1.25
		_duck_until = maxf(_duck_until, _time + hold)
	if event == "lost":
		_echo_until = 0.
	var repeat_echo := event in ECHO and _time < _echo_until
	if event in ECHO:
		_echo_until = _time + 3.
	if _captions and SUBTITLES.has(event) and not repeat_echo:
		if event in HUNTER or event == "caught":
			_warning_until = _time + 1.7
		elif _time < _warning_until or (_receiver.playing and event != "alarm"):
			# A player's own light or switch must not instantly replace a danger cue.
			_emit_voice(event, position, spatial)
			return
		var prefix := _direction(camera, position) if spatial else ""
		caption.emit("〔" + prefix + str(SUBTITLES[event]) + "〕")
	_emit_voice(event, position, spatial)


func _direction(camera: Camera3D, position: Vector3) -> String:
	var offset := position - camera.global_position
	if offset.length() < 1.1:
		return "近处 · "
	var right := camera.global_basis.x
	var back := right.cross(Vector3.UP)
	var angle := atan2(offset.dot(right), -offset.dot(back))
	var compass := ["前方", "右前方", "右侧", "右后方", "身后", "左后方", "左侧", "左前方"]
	var direction: String = compass[posmod(roundi(angle * 4. / PI), 8)]
	if absf(offset.y) > 3. and absf(offset.y) > offset.length() * .49:
		direction = "上方" if offset.y > 0. else "下方"
	return direction + " · "


func _emit_voice(event: String, position: Vector3, spatial: bool) -> void:
	var key := event
	var pitch := 1.
	if event == "end" and CODAS.has(_channel) and _assets.has("coda_" + _channel):
		key = "coda_" + _channel
	elif event == "shift_call":
		# A distinct pitch of the existing knock, not a pursuit or tape clue.
		key = "knock"
		pitch = .78
	elif event == "echo_step":
		key = SURFACES[_chapter] + str(_take + 1)
		pitch = .705
	elif event == "echo_lamp":
		key = "lamp"
		pitch = .56
	elif event == "echo_reel":
		key = "radio"
		pitch = 1.21
	elif event in STEPS:
		_take = (_take + _rng.randi_range(1, 2)) % 3
		var surface: String = "tile" if _echo_room else SURFACES[_chapter]
		if _ferry:
			surface = "grate"
			var camera := get_viewport().get_camera_3d()
			if camera:
				var deck := camera.global_position
				var side := "west" if deck.x < 0. else "east"
				if absf(deck.z) <= 10. and absf(deck.x) >= 8. and side == _ferry_state.get("tide", "west"):
					surface = "wet"
		key = surface + str(_take + 1)
		pitch = _rng.randf_range(.93, 1.055)
		if event == "sneak":
			pitch *= .86
	elif event in ["lamp", "switch", "hide", "locked", "inspect"] or event in HUNTER:
		pitch = _rng.randf_range(.962, 1.038)
	if not _assets.has(key):
		return
	var stream: AudioStreamWAV = _assets[key]
	if event == "echo_reel" and _reverse_radio != null:
		stream = _reverse_radio
	var gain: float = GAINS[event]
	if key.begins_with("coda_"):
		gain = -4.5
		if _afterword:
			stream = _append_eighth(stream)
	if _night:
		gain -= float(NIGHT_TRIM.get(event, 0.))
	if _receiver.playing and event not in HUNTER and event not in ["alarm", "caught", "end"]:
		gain -= 12.
	# Reserved last pool slots keep danger and story cues audible during button spam.
	var priority := event in HUNTER or event in ["alarm", "caught", "end", "advance", "radio"]
	if spatial:
		var source := _world.back() as AudioStreamPlayer3D
		for i in range(_world.size() - 1):
			if not _world[i].playing:
				source = _world[i]
				break
		if source == _world.back() and not priority:
			return
		source.stream = stream
		source.global_position = position
		source.max_db = gain
		source.volume_db = gain
		source.pitch_scale = pitch
		source.play()
	else:
		var voice := _local.back() as AudioStreamPlayer
		for i in range(_local.size() - 1):
			if not _local[i].playing:
				voice = _local[i]
				break
		if voice == _local.back() and not priority:
			return
		voice.stream = stream
		voice.volume_db = gain
		voice.pitch_scale = pitch
		voice.play()


func _process(delta: float) -> void:
	_time += delta
	var active := not _menu and _ending.is_empty()
	var target := _target if active else 0.
	_danger = move_toward(_danger, target, delta * (1.4 if target > _danger else .44))
	var story := active and not _ferry and not _echo_room
	var proximity := _well_proximity() if story and _chapter == 2 else 0.
	if story and not _inside_well and _time >= _detail_at and _time > _duck_until and _danger < .13:
		_room_detail()
	var duck := .28 if _time < _duck_until else 1.
	if _receiver.playing:
		duck = .09
	if _time < _still_until:
		duck *= .16
	if not _ending.is_empty():
		duck *= .045 if _ending == "caught" else (.0 if _channel == "seal" else .12)
	# Suction before the chase: remove the weather instead of piling on gain.
	var room_level := duck * (1. - .79 * _danger) * (.81 if _night else 1.)
	_update_ferry(delta, room_level)
	_update_print(delta, room_level)
	if _ferry or _echo_room:
		room_level = 0.
	_update_well(delta, proximity, room_level)
	room_level *= 1. - .69 * proximity
	for key in _beds:
		var layer: AudioStreamPlayer = _beds[key]
		var amount := 0.
		if key == "tide":
			amount = (.24 if _menu else float(SEA[_chapter])) * room_level
		elif key == "signal":
			amount = .42 if _menu else 0.
		elif key == "pulse":
			amount = .74 * smoothstep(.23, .94, _danger)
			layer.pitch_scale = .92 + .65 * _danger
		elif key == "strain":
			amount = .51 * smoothstep(.09, .78, _danger) * (.55 + .45 * duck)
		elif key == ROOMS[_chapter] and not _menu and not _ferry and not _echo_room:
			amount = .43 * room_level
		if key in ["pulse", "strain"]:
			if _receiver.playing:
				amount *= .48
			if _night:
				amount *= .60
		if not layer.playing:
			if amount < .0001:
				continue
			layer.volume_db = -90.
			layer.play()
		var current := layer.volume_linear
		var response := 7.5 if amount < current and duck < 1. else 1.9
		var level := lerpf(current, amount, 1. - exp(-delta * response))
		if level <= .0001 and amount < .0001:
			layer.stop()
		else:
			layer.volume_linear = maxf(level, .00003)


func _well_proximity() -> float:
	# The upper archive ends at x=30. Both lower spirals and the upper lip
	# remain inside the same cavity even as the player's elevation changes.
	var camera := get_viewport().get_camera_3d()
	if camera == null:
		return 0.
	var x := camera.global_position.x
	if x > 32.5 and not _inside_well:
		_inside_well = true
		_well_caption = 0
		_still_until = 0.
	elif x < 30. and _inside_well:
		_inside_well = false
		_detail_at = _time + 6.
	return smoothstep(31., 41., x) if _inside_well else 0.


func _update_well(delta: float, proximity: float, room_level: float) -> void:
	if _well.stream == null:
		return
	var level := .69 * proximity * room_level
	var rate := 16. if _receiver.playing or level <= .0001 else 5.
	_well_gain = lerpf(_well_gain, level, 1. - exp(-delta * rate))
	if _well_gain < .0001:
		if _well.playing:
			_well.stop()
		return
	_well.volume_db = linear_to_db(_well_gain)
	# Preserve the duck even when standing directly under the 3D source.
	_well.max_db = _well.volume_db
	if not _well.playing:
		_well.play()
	if not _captions or proximity < .19 or _time < maxf(_duck_until, _warning_until) or _danger > .18:
		return
	var position := _well.get_playback_position()
	if _well_caption == 0 and position >= .84 and position <= 3.1:
		_well_caption = 1
		caption.emit("〔回铃井 · 铜铃声从井口传来〕")
	elif _well_caption < 2 and position >= 5.4 and position <= 7.7:
		_well_caption = 2
		caption.emit("〔铜铃响了六次，第七下只剩一声闷响〕")


func _room_detail() -> void:
	# A quiet event in world space, not tied to camera rotation. Never fake a chase.
	var camera := get_viewport().get_camera_3d()
	if camera:
		var anchor := Vector3(0., 0., -14.).rotated(Vector3.UP, _rng.randf_range(-PI, PI))
		play_at(DETAIL[_chapter][_detail_index % 2], camera.global_position + anchor)
	_detail_index += 1
	if _detail_index % 3 == 0:
		_still_until = _time + _rng.randf_range(1.2, 2.2)
	_detail_at = _time + _rng.randf_range(14., 31.)


func _setup_ferry() -> void:
	for voice in [_ferry_direct, _ferry_alert]:
		voice.bus = _bus
		add_child(voice)
	for cue in FERRY_GAIN:
		_load_clip("ferry_" + cue)
	for key in FERRY_BEDS:
		var clip := _load_clip(key)
		if clip == null:
			continue
		clip.loop_begin = 0
		clip.loop_end = roundi(clip.get_length() * clip.mix_rate)
		clip.loop_mode = AudioStreamWAV.LOOP_FORWARD
		var source
		if FERRY_POS.has(key):
			source = AudioStreamPlayer3D.new()
			source.unit_size = 13. if key != "ferry_ring" else 9.
			source.panning_strength = 1.
		else:
			source = AudioStreamPlayer.new()
		source.bus = _bus
		source.stream = clip
		source.volume_db = -80.
		add_child(source)
		if FERRY_POS.has(key):
			source.global_position = FERRY_POS[key]
		_ferry_beds[key] = source


func _play_ferry(event: String) -> bool:
	var cue := ""
	var words := ""
	var alert := false
	match event:
		"start":
			if _captions:
				caption.emit("〔船尾 · 无人接听的值班线正在响〕")
			return true
		"radio":
			cue = "line"
		"latch":
			cue = "wheel"
		"machinery":
			cue = "bridge"
		"knock":
			cue = "sonar"
		"hull", "well":
			cue = "wet"
			alert = true
		"switch":
			cue = "cut"
		"inspect", "clue":
			var camera := get_viewport().get_camera_3d()
			var sounder := bool(_ferry_state.get("sounder", true))
			if event == "inspect" and (sounder or (camera and camera.global_position.z > -27.)):
				return false  # Repeat inspection away from the listening instruments.
			cue = "sonar" if sounder else "paper"
			if event == "clue":
				words = str(FERRY_CAPTION[cue]) + "。两张纸带已对上"
		"chime":
			alert = true
			var west: bool = _ferry_state.get("tide", "west") == "west"
			if _ferry_state.get("warning", false):
				cue = "warning"
				words = "三声预告 · 潮水即将转到" + ("东舷" if west else "西舷")
			else:
				cue = "crossing"
				words = "换舷 · " + ("西舷有水，东舷干燥" if west else "东舷有水，西舷干燥")
		"end":
			cue = str(_ferry_state.get("ending", ""))
			if cue not in ["voice", "silent"]:
				return true
			_ending = "end"
			_target = 0.
			_ferry_alert.stop()
		_:
			return false
	var key := "ferry_" + cue
	if _time - float(_last.get(key, -10.)) < .11:
		return true
	_last[key] = _time
	if _captions and _time >= _warning_until:
		if words.is_empty():
			words = FERRY_CAPTION.get(cue, "")
		caption.emit("〔" + words + "〕")
	if not _assets.has(key):
		return true
	# A/B tests replace one another instantly. A swell warning has its own
	# voice so it cannot terminate a clue, and cannot imitate the caller.
	var player := _ferry_alert if alert else _ferry_direct
	var trim := 3. if _night and cue in ["bridge", "wheel", "warning", "wet"] else 0.
	player.stop()
	player.stream = _assets[key]
	player.volume_db = float(FERRY_GAIN[cue]) - trim
	player.play()
	return true


func _update_ferry(delta: float, room: float) -> void:
	var live := _ferry and _ending.is_empty()
	var wet_key := "ferry_" + str(_ferry_state.get("tide", "west"))
	var duck := .28 if _ferry_direct.playing else .56 if _ferry_alert.playing else 1.
	for key in _ferry_beds:
		var source = _ferry_beds[key]
		var amount := 0.
		if live:
			if key == "ferry_keel":
				amount = .395
			elif key == "ferry_ring":
				amount = 0. if _ferry_state.get("phone", false) else .42
			else:
				amount = .605 if key == wet_key else .086
			amount *= room * duck
		if not source.playing:
			if amount < .0001:
				continue
			source.volume_db = -80.
			source.play()
		var current: float = source.volume_linear
		var rate := 4.2
		if amount < current and (not live or duck < 1. or key == "ferry_ring"):
			rate = 17.
		var gain := lerpf(current, amount, 1. - exp(-delta * rate))
		if gain < .00014 and amount < .0001:
			source.stop()
			continue
		source.volume_db = linear_to_db(maxf(.0001, gain))
		if source is AudioStreamPlayer3D:
			# Cap close-up gain so the two wake sources still obey their mix.
			source.max_db = source.volume_db


func _setup_print() -> void:
	for player in [_print_direct, _print_answer, _print_motor]:
		player.bus = _bus
		add_child(player)
	for name_key in PRINT_GAINS:
		_load_clip("print_" + name_key)
	var motor := _load_clip("print_motor")
	if motor:
		motor.loop_begin = 0
		motor.loop_end = roundi(motor.get_length() * motor.mix_rate)
		motor.loop_mode = AudioStreamWAV.LOOP_FORWARD
		_print_motor.stream = motor
		_print_motor.volume_db = -90.


func set_echo_room(enabled: bool) -> void:
	if _shutting_down or enabled == _echo_room:
		return
	_echo_room = enabled
	if enabled:
		_menu = false
		_ferry = false
	_reset_scene(false)


func sync_echo(status: Dictionary) -> void:
	if not _echo_room or _shutting_down:
		return
	_print_phase = str(status.get("phase", "idle"))
	_print_manual = bool(status.get("manual", false))
	_print_pressed = bool(status.get("pressed", false))
	_print_side = str(status.get("source", ""))
	if not _print_pressed or _print_manual or _print_phase in ["idle", "take", "retry"]:
		_print_answered = false
		_print_answer.stop()


func _play_print(event: String) -> bool:
	if _ending == "end":
		return true
	var cue := "latch"
	var trim := 0.
	var words := ""
	var side := "西闸" if _print_side == "echo_west" else "东闸"
	match event:
		"start":
			words = "退影机 · 齿轮空转"
			cue = ""
		"switch", "chime":
			if _print_manual:
				cue = "clamp"
				words = side + " · 机械锁轻轻扣住" if _print_phase == "held" else "机械锁已接通"
			elif _print_phase == "take":
				words = "退影机 · 走片开始"
			elif _print_pressed:
				if _print_answered:
					# The assisted end-frame hold isn't another played contact.
					return true
				_print_answered = true
				cue = "contact"
				words = side + " · 放映中的回声压住了闸"
			else:
				words = side + " · 闸扣响了一声，开始放映"
		"locked", "inspect":
			cue = "clamp"
			trim = 4.
			words = "机械阻挡声" if event == "locked" else "卷盘轻响"
		"exit", "end":
			if _print_phase == "done" or event == "end":
				_ending = "end"
				cue = "expose"
				words = "快门落下，放映机停止"
				_print_answer.stop()
				for voice in _local:
					voice.stop()
			else:
				cue = "gates"
				words = "两闸同时扣住，中央出口打开"
		_:
			return false
	if _captions:
		caption.emit("〔" + words + "〕")
	if cue.is_empty() or not _assets.has("print_" + cue):
		return true
	var player := _print_answer if cue == "contact" else _print_direct
	player.stop()
	player.stream = _assets["print_" + cue]
	player.volume_db = float(PRINT_GAINS[cue]) - trim - (2.5 if _night else 0.)
	player.play()
	return true


func _update_print(delta: float, room: float) -> void:
	var power := 0.
	if _echo_room and _ending.is_empty():
		power = .215
		if _print_manual:
			power = .12
		elif _print_phase in ["take", "play"]:
			power = .39
		elif _print_phase == "open":
			power = .094
		if _print_answer.playing or _print_direct.playing:
			power *= .43
		power *= room
	if not _print_motor.playing:
		if power < .0001 or not _print_motor.stream:
			return
		_print_motor.volume_db = -90.
		_print_motor.play()
	var level := _print_motor.volume_linear
	var speed := 20. if power < level else 3.7
	level = lerpf(level, power, 1. - exp(-delta * speed))
	if level < .0001 and power == 0.:
		_print_motor.stop()
	else:
		_print_motor.volume_linear = maxf(level, .00005)

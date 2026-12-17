extends Node
## 空站群 · optional atmospheric layer, never a source of puzzle state.
## Four fixed physical origins. No clue, omission, error count or unused
## bearing reaches this mixer; a shelter always makes the same sound.
const SITES := ["ghost_south","ghost_east","ghost_north","ghost_west"]
const ENDINGS := ["ghost_keep","ghost_shade"]
const BED := "ghost_bed"
const LEVEL := {
	"ghost_bed":-10.0, "ghost_south":-6.0, "ghost_east":-6.5,
	"ghost_north":-6.0, "ghost_west":-6.0, "ghost_keep":-5.5, "ghost_shade":-5.5
}
const CAPTION := {
	"ghost_bed":"潮水从栈桥底下漫过，木板发出低响",
	"ghost_south":"风穿过停用的雾笛，空腔里拖出低鸣",
	"ghost_east":"水珠落在铜尺上，沿着刻度滑下",
	"ghost_north":"系绳忽然绷紧，球皮在棚顶轻拍",
	"ghost_west":"风杯空转，雨衣的下摆擦过铁架",
	"ghost_keep":"灯丝的低鸣渐渐平稳，风还在吹",
	"ghost_shade":"遮片擦过灯罩，风声退到玻璃外"
}
const RATE := 24000
const BED_FRAMES := 14 * RATE
var voices := {}
var _bus: StringName
var _owner_id := 0
var _mode := ""
var _retired := false
var _attached := false
var _subtitles := true
var _night := false
var _last_end := ""
var _bed_started := false


func _clip(id: String) -> AudioStreamWAV:
	if not LEVEL.has(id):
		return null
	var path := "res://assets/audio/ghost_station_"+id.trim_prefix("ghost_")+".wav"
	# A raw source checkout can lack its .sample cache. In a packaged game
	# there is only the imported resource, never a filename supplied by a save.
	var clip: AudioStreamWAV
	if OS.has_feature("editor") and FileAccess.file_exists(path):
		clip = AudioStreamWAV.load_from_file(path)
	elif ResourceLoader.exists(path):
		clip = ResourceLoader.load(path) as AudioStreamWAV
	if not clip or clip.format != AudioStreamWAV.FORMAT_16_BITS or clip.mix_rate != RATE:
		return null
	if clip.stereo != (id not in SITES) or clip.loop_mode != AudioStreamWAV.LOOP_DISABLED:
		return null
	if id == BED:
		if clip.data.size() != BED_FRAMES*4:
			return null
		clip = clip.duplicate()
		clip.loop_begin = 0
		clip.loop_end = BED_FRAMES
		clip.loop_mode = AudioStreamWAV.LOOP_FORWARD
	return clip


func _has_bus() -> bool:
	if _retired or not _attached or not is_instance_id_valid(_owner_id):
		return false
	var controller = instance_from_id(_owner_id)
	return controller != null and controller._bus == _bus and AudioServer.get_bus_index(_bus)>0


func attach(game, host: Node, anchors: Dictionary) -> void:
	if _retired or _attached or not is_instance_valid(host) or not is_instance_valid(game):
		return
	# Even a silent or unsupported mix remains owned by the session.
	if not get_parent():
		host.add_child(self)
	if get_parent()!=host:
		dispose()
		return
	var audio = game.audio
	if not is_instance_valid(audio) or not "_bus" in audio or AudioServer.get_bus_index(audio._bus)<=0:
		return
	_bus = audio._bus
	_owner_id = audio.get_instance_id()
	_attached = true
	if not _has_bus():
		dispose()
		return
	# A missing bus must never silently reroute an old voice to Master.
	if audio is Node:
		audio.tree_exiting.connect(dispose,CONNECT_ONE_SHOT)
	AudioServer.bus_layout_changed.connect(_verify_bus)
	if AudioServer.has_signal("bus_renamed"):
		AudioServer.connect("bus_renamed",_verify_bus)
	for id in LEVEL:
		var spatial: bool = id in SITES
		var target = anchors.get(id)
		if spatial and (not target is Vector3 or not target.is_finite()):
			continue
		var clip := _clip(id)
		if not clip:
			continue
		var player
		if spatial:
			player = AudioStreamPlayer3D.new()
			player.unit_size = 3.6
			player.max_distance = 19.0
			player.panning_strength = .61
		else:
			player = AudioStreamPlayer.new()
		# Committed ending tones may finish over the modal end card. All
		# gameplay sounds obey both the SceneTree pause and explicit mode.
		player.process_mode = Node.PROCESS_MODE_ALWAYS if id in ENDINGS else Node.PROCESS_MODE_PAUSABLE
		player.name = id
		player.bus = _bus
		player.stream = clip
		player.max_polyphony = 1
		add_child(player)
		if spatial:
			player.global_position = target
		voices[id] = player
	apply_options(game.options)
	scene_mode(str(game.mode) if _mode.is_empty() else _mode)


func _verify_bus(_from: Variant = null, _to: Variant = null) -> void:
	if not _has_bus():
		dispose()


func apply_options(options: Dictionary) -> void:
	_subtitles = options.get("subtitles",true)
	_night = options.get("night_mode",false)
	# Overall volume, silence and the limiter belong to the existing game bus.
	for id in voices:
		var player = voices[id]
		player.volume_db = float(LEVEL[id]) - (3.0 if _night else 0.0)
		if player is AudioStreamPlayer3D:
			player.max_db = player.volume_db


func scene_mode(mode: String) -> void:
	if _retired:
		return
	_mode = mode
	if not _attached:
		return
	if not _has_bus():
		dispose()
		return
	if mode == "ending":
		_bed_started = false
		for id in voices:
			if id not in ENDINGS:
				voices[id].stop()
		return
	if mode in ["loading","home","archive","exiting","exit"]:
		_bed_started = false
		for player in voices.values():
			player.stop()
		return
	for id in voices:
		var player = voices[id]
		if id in ENDINGS:
			player.stop()
		elif player.playing or player.stream_paused:
			player.stream_paused = mode != "play"
	# During pause the decoder retains its position even though playing can
	# be false for one mix quantum. Never restart that bed on a resume.
	if mode=="play" and voices.has(BED) and not _bed_started and _last_end.is_empty():
		voices[BED].play()
		_bed_started = true


func cue(id: String) -> String:
	if not _has_bus() or not voices.has(id):
		return ""
	if id in ENDINGS:
		if _mode!="ending" or not _last_end.is_empty():
			return ""
		_last_end = id
		for key in voices:
			voices[key].stop()
	elif _mode!="play" or not _last_end.is_empty():
		return ""
	elif id in SITES:
		for other in SITES:
			if other!=id and voices.has(other):
				voices[other].stop()
	var voice = voices[id]
	# Examining an unchanged gauge repeatedly cannot stack voices.
	if id!=BED and not voice.playing and not voice.stream_paused:
		voice.play()
	return str(CAPTION[id]) if _subtitles else ""


func dispose() -> void:
	if _retired:
		return
	_retired = true
	if AudioServer.bus_layout_changed.is_connected(_verify_bus):
		AudioServer.bus_layout_changed.disconnect(_verify_bus)
	if AudioServer.has_signal("bus_renamed") and AudioServer.is_connected("bus_renamed",_verify_bus):
		AudioServer.disconnect("bus_renamed",_verify_bus)
	for player in voices.values():
		player.stop()
		player.stream = null
	voices.clear()
	_owner_id = 0


func _exit_tree() -> void:
	dispose()

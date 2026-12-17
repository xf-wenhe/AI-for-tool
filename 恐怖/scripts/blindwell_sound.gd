extends Node
## Supplemental one-session voices. Route through the existing, user-controlled
## game mix or stay silent; never fall back to an unmuted system/Master output.
const LEVEL := {"bed":-9.,"tap":-6.,"cable":-6.,"shore":-5.,"relief":-5.}
const WORDS := {"tap":"接线棘爪扣响","cable":"六下后，缆线又迟响一下",
	"shore":"六声岸铃逐一升起，纸上划过最后一笔","relief":"岸铃只响了一声，纸筒倒吐六道压痕"}
var voices := {}
var _mix: StringName
var _retired := false


func _clip(key: String) -> AudioStreamWAV:
	if not LEVEL.has(key):
		return null
	var file := "res://assets/audio/blindwell_" + key + ".wav"
	# A source checkout can have import metadata but no generated .sample yet.
	# Packed builds use the editor-imported PCM, never loose external files.
	if OS.has_feature("editor") and FileAccess.file_exists(file):
		var sample:="res://.godot/imported/"+file.get_file()+"-"+file.md5_text()+".sample"
		if not ResourceLoader.exists(file) or not FileAccess.file_exists(sample):
			return AudioStreamWAV.load_from_file(file)
	return load(file) as AudioStreamWAV if ResourceLoader.exists(file) else null


func prepare(audio) -> void:
	if _retired or not voices.is_empty() or not is_instance_valid(audio) or not "_bus" in audio:
		return
	_mix = audio._bus
	if AudioServer.get_bus_index(_mix) <= 0:
		return
	for key in LEVEL:
		var clip := _clip(key)
		if clip == null:
			continue
		var voice
		if key in ["shore","relief"]:
			voice=AudioStreamPlayer.new()
			voice.process_mode=Node.PROCESS_MODE_ALWAYS
		else:
			voice=AudioStreamPlayer3D.new()
			voice.position=Vector3(0,1.9,0)
			voice.unit_size=12. if key=="bed" else (16. if key=="cable" else 3.)
			voice.max_distance=52.
			voice.panning_strength=.66
			voice.max_db=float(LEVEL[key])
		if key=="bed":
			clip=clip.duplicate()
			clip.loop_begin=0
			clip.loop_end=roundi(clip.get_length()*clip.mix_rate)
			clip.loop_mode=AudioStreamWAV.LOOP_FORWARD
		voice.stream=clip
		voice.bus=_mix
		voice.volume_db=float(LEVEL[key])
		add_child(voice)
		voices[key]=voice


func configure(night: bool) -> void:
	for key in voices:
		var voice = voices[key]
		voice.volume_db=float(LEVEL[key])-(3. if night else 0.)
		if voice is AudioStreamPlayer3D:
			voice.max_db=voice.volume_db


func play(key: String, pressure := 0, at := Vector3.ZERO) -> bool:
	if _retired or not voices.has(key) or AudioServer.get_bus_index(_mix)<=0:
		return false
	if key in ["shore","relief"]:
		for voice in voices.values():
			voice.stop()
	if key in ["tap","cable"] and voices.has("cable"):
		voices.cable.stop()
	var voice=voices[key]
	if key=="tap":
		voice.position=at
		voice.pitch_scale=1.-.08*clampi(pressure,0,2)
	if key!="bed" or not voice.playing:
		voice.play()
	return true


func release() -> void:
	_retired=true
	for voice in voices.values():
		voice.stop()
		voice.stream=null
	voices.clear()

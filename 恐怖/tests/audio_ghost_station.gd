extends SceneTree
## Source fixture only. Dummy driver + game-owned bus meter, never speakers,
## desktop audio, cameras or microphones. No files except own test log.
## --headless --audio-driver Dummy --max-fps 90 --script res://tests/audio_ghost_station.gd
## Append -- --imported after PCM import to verify the actual decoder cache too.
const Mixer := preload("res://scripts/audio.gd")
const Sound := preload("res://scripts/ghost_station_sound.gd")
const HASH := {
	"ghost_bed":"f86b7f7cdfadffd971774ce7c872dfd377fa9501f70f950e838fd57ed354c70b",
	"ghost_south":"cdc96b1fbc933ab5b35100f665ef9fdfecdf4d4a2849d22a560d6c97effd0339",
	"ghost_east":"7fc45c225d39a1ab0c0677cbcc3d6bb9f85b4714d2e14fe88ab2d920c232b7fd",
	"ghost_north":"4ed8d1478bdd84f1f3c97e4af2f7d9c4cfe24a1e82711b9478423b2b88c9f046",
	"ghost_west":"fd88232d2c06feddaa58d4234d20fc3ecf89cacd21c357f7d23d68c077563467",
	"ghost_keep":"093b0fb9fd871a2ce25b5292de5bd720d38d678737e394600ec4ba7db7340dbd",
	"ghost_shade":"47bde4ae8d951bfc6acddd52b5750cdf33df33156699f6cd22c02872703932c9"
}
const ORIGINS := {"ghost_south":Vector3(0,1.2,62.14),"ghost_east":Vector3(62.14,1.2,0),
	"ghost_north":Vector3(0,1.2,-62.14),"ghost_west":Vector3(-62.14,1.2,0)}
var errors := 0
var checks := 0
var scoped := 0
var loaded := false
var owners := {}
var audio
var host: Node
var camera: Camera3D
var bus: int


class Shell extends Node:
	var audio
	var mode := "loading"
	var options := {"night_mode":false,"subtitles":true}


class StandIn extends Node:
	var _bus: StringName = &"Master"


func _initialize() -> void:
	if DisplayServer.get_name()!="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	var args := OS.get_cmdline_user_args()
	loaded = args.has("--imported")
	if not args.is_empty() and args!=PackedStringArray(["--imported"]):
		quit(3)
		return
	call_deferred("_run")


func _check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		push_error("STATION MIX "+label)


func _digest(clip: AudioStreamWAV) -> String:
	var hash := HashingContext.new()
	hash.start(HashingContext.HASH_SHA256)
	hash.update(clip.data)
	return hash.finish().hex_encode()


func _wait(sec: float) -> void:
	var deadline := Time.get_ticks_msec()+ceili(sec*1000.)
	while Time.get_ticks_msec()<deadline:
		await process_frame


func _meter(tag: String, sec: float, audible: bool) -> void:
	var level := -250.
	var deadline := Time.get_ticks_msec()+ceili(sec*1000.)
	while Time.get_ticks_msec()<deadline:
		await process_frame
		level = maxf(level,maxf(AudioServer.get_bus_peak_volume_left_db(bus,0),
			AudioServer.get_bus_peak_volume_right_db(bus,0)))
	print("STATION_MIX meter=",tag," dB=",snappedf(level,.01))
	_check(level< -8.0,"excess loudness "+tag)
	_check((level> -65.) if audible else (level< -85.),"unexpected meter "+tag)


func _source() -> void:
	for id in HASH:
		var path := "res://assets/audio/ghost_station_"+str(id).trim_prefix("ghost_")+".wav"
		var clip: AudioStreamWAV = AudioStreamWAV.load_from_file(path)
		_check(clip!=null and _digest(clip)==HASH[id],"raw bits "+id)
		if loaded:
			_check(ResourceLoader.exists(path),"import missing "+id)
			clip = load(path) as AudioStreamWAV
			_check(clip!=null and _digest(clip)==HASH[id],"import differs "+id)
		if clip:
			owners[id] = clip
			_check(clip.format==AudioStreamWAV.FORMAT_16_BITS and clip.mix_rate==24000,"PCM format "+id)
			_check(clip.stereo==(id not in Sound.SITES),"channels "+id)
			_check(clip.loop_mode==AudioStreamWAV.LOOP_DISABLED,"global loop "+id)


func _silent() -> void:
	var blank := Shell.new()
	root.add_child(blank)
	for missing in [true,false]:
		var off := Sound.new()
		if not missing:
			blank.audio = StandIn.new()
			blank.add_child(blank.audio)
		off.attach(blank,blank,ORIGINS)
		off.scene_mode("play")
		_check(off.get_parent()==blank and off.voices.is_empty(),"safe master prohibition")
		_check(off.cue("ghost_south").is_empty(),"absent mix")
		off.dispose()
		off.dispose()
		off.free()
	blank.free()


func _visitor(chosen: String) -> void:
	var shell := Shell.new()
	shell.audio = audio
	host.add_child(shell)
	var sound := Sound.new()
	sound.scene_mode("loading")
	sound.attach(shell,shell,ORIGINS)
	sound.attach(shell,shell,ORIGINS)
	_check(sound.voices.size()==7 and sound.get_child_count()==7,"duplicate attach")
	if sound.voices.size()!=7:
		shell.free()
		return
	_check(sound.cue("ghost_bed")=="" and not sound.voices.ghost_bed.playing,"played before admission")
	for id in HASH:
		var voice = sound.voices[id]
		var clip: AudioStreamWAV = voice.stream
		_check(voice.bus==audio._bus and voice.max_polyphony==1,"routing "+id)
		_check(_digest(clip)==HASH[id] and clip!=owners[id],"session stream "+id)
		_check((voice is AudioStreamPlayer3D)==ORIGINS.has(id),"spatial voice "+id)
		if ORIGINS.has(id):
			_check(voice.global_position.is_equal_approx(ORIGINS[id]),"origin "+id)
		if id=="ghost_bed":
			_check(clip.loop_mode==AudioStreamWAV.LOOP_FORWARD and clip.loop_begin==0 and clip.loop_end==336000,"loop frames")
		else:
			_check(clip.loop_mode==AudioStreamWAV.LOOP_DISABLED,"cue loop "+id)
	var bed: AudioStreamPlayer = sound.voices.ghost_bed
	sound.scene_mode("play")
	await _meter("wind",.21,true)
	_check(sound.cue("ghost_keep").is_empty() and sound.cue("ghost_bearing_east").is_empty() and sound.cue("ghost_wrong").is_empty(),"sound leaked an answer")
	_check(not sound.cue("ghost_bed").is_empty() and bed.get_playback_position()>.04,"ambient restarted")
	var before_pause: Vector2
	for id in Sound.SITES:
		camera.global_position = ORIGINS[id]+Vector3(0,.32,1.93)
		var caption := sound.cue(id)
		_check(caption==Sound.CAPTION[id],"missing caption "+id)
		for spoiler in ["少一","答案","正确","错误","东","南","西","北","留灯","遮灯"]:
			_check(not caption.contains(spoiler),"caption revealed outcome "+id)
		await _meter(id,.27,true)
		var voice: AudioStreamPlayer3D = sound.voices[id]
		_check(voice.playing and voice.get_playback_position()>.06,"station cursor "+id)
		var elapsed := voice.get_playback_position()
		sound.cue(id)
		_check(voice.get_playback_position()>=elapsed-.015,"restart overlap "+id)
		if id=="ghost_south":
			sound.scene_mode("pause")
			paused = true
			await _wait(.11)
			_check(bed.stream_paused and voice.stream_paused,"pause streams")
			before_pause = Vector2(bed.get_playback_position(),voice.get_playback_position())
			sound.scene_mode("details")
			_check(sound.cue("ghost_north")=="" and sound.cue(chosen)=="","paused cue")
			await _meter("pause",.18,false)
			var held := Vector2(bed.get_playback_position(),voice.get_playback_position())
			_check(held.distance_to(before_pause)<.016,"pause drift")
			sound.scene_mode("play")
			paused = false
			await _meter("resume",.17,true)
			print("STATION_PAUSE was=",before_pause," held=",held," resumed=",Vector2(bed.get_playback_position(),voice.get_playback_position())," flags=",bed.stream_paused,voice.stream_paused)
			_check(bed.get_playback_position()>held.x+.03 and voice.get_playback_position()>held.y+.03,"lost resume")
		for other in Sound.SITES:
			_check(sound.voices[other].playing==(other==id),"stale other voice "+other)
		scoped += 1
	audio.set_volume(0.)
	sound.apply_options({"night_mode":true,"subtitles":true})
	_check(AudioServer.is_bus_mute(bus) and not sound.cue("ghost_west").is_empty(),"zero volume caption")
	sound.apply_options({"night_mode":true,"subtitles":false})
	_check(sound.cue("ghost_west").is_empty() and sound.voices.ghost_west.playing,"subtitles switch")
	for id in sound.voices:
		var player = sound.voices[id]
		_check(is_equal_approx(player.volume_db,float(Sound.LEVEL[id])-3.),"night trim "+id)
		if player is AudioStreamPlayer3D:
			_check(is_equal_approx(player.max_db,player.volume_db),"near gain "+id)
	await _wait(.12)
	await _meter("muted",.14,false)
	audio.set_volume(1.)
	sound.apply_options({"night_mode":chosen=="ghost_shade","subtitles":true})
	sound.scene_mode("details")
	paused = true
	sound.scene_mode("ending")
	_check(sound.cue(chosen)==Sound.CAPTION[chosen],"outcome caption")
	await _meter(chosen,.36,true)
	_check(sound.cue("ghost_keep").is_empty() and sound.cue("ghost_shade").is_empty(),"outcome replay")
	for id in sound.voices:
		_check(sound.voices[id].playing==(id==chosen),"end bleed "+id)
	_check(sound.voices[chosen].get_playback_position()>.13,"end cursor")
	sound.scene_mode("archive")
	sound.dispose()
	sound.dispose()
	sound.attach(shell,shell,ORIGINS)
	_check(sound.voices.is_empty() and sound.cue("ghost_south")=="","reused released mix")
	for player in sound.get_children():
		_check(not player.playing and player.stream==null,"post-release handles")
	paused = false
	await _wait(.16)
	await _meter("return",.12,false)
	shell.free()


func _loss() -> void:
	var shell := Shell.new()
	host.add_child(shell)
	shell.audio = audio
	shell.mode = "play"
	var quiet := Sound.new()
	quiet.attach(shell,shell,{"ghost_west":Vector3(NAN,0,0)})
	_check(quiet.voices.size()==3 and quiet.cue("ghost_west").is_empty(),"missing location")
	var sibling := Sound.new()
	sibling.attach(shell,shell,ORIGINS)
	_check(quiet.voices.ghost_bed.stream!=sibling.voices.ghost_bed.stream,"bed alias")
	await _wait(.07)
	# Removing this game's own bus owner must stop both independent banks.
	audio.free()
	_check(quiet.voices.is_empty() and sibling.voices.is_empty(),"bus removed with live sounds")
	shell.free()


func _run() -> void:
	var original := AudioServer.bus_count
	_source()
	_silent()
	if errors:
		quit(1)
		return
	host = Node.new()
	root.add_child(host)
	camera = Camera3D.new()
	host.add_child(camera)
	camera.current = true
	audio = Mixer.new()
	host.add_child(audio)
	audio.set_process(false)
	audio.set_volume(1.)
	bus = AudioServer.get_bus_index(audio._bus)
	_check(bus>0 and audio.valid(),"existing game bus")
	for ending in Sound.ENDINGS:
		await _visitor(ending)
		_check(AudioServer.bus_count==original+1,"mix modified bus count")
	await _loss()
	host.free()
	await _wait(.21)
	_check(AudioServer.bus_count==original,"bus ownership")
	for id in HASH:
		_check(_digest(owners[id])==HASH[id] and owners[id].loop_mode==AudioStreamWAV.LOOP_DISABLED,"changed shared resource")
	print("AUDIO_GHOST_STATION ", "PASS" if errors==0 and scoped==8 else "FAIL",
		" imported=",loaded," checks=",checks," cues=",scoped," issues=",errors)
	quit(0 if errors==0 and scoped==8 else 1)

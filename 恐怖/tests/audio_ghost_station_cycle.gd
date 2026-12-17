extends SceneTree
## Full wall-clock loop audit. Use the stock Godot console with --headless
## --audio-driver Dummy --max-fps 90. No seek, camera, original player data,
## capture, input or resource writes. Can also run outside an exported PCK
## via --main-pack <path> --script <absolute path here> -- --pck.
const Sound := preload("res://scripts/ghost_station_sound.gd")
const Audio := preload("res://scripts/audio.gd")
const HASH := {
	"ghost_bed":"f86b7f7cdfadffd971774ce7c872dfd377fa9501f70f950e838fd57ed354c70b",
	"ghost_south":"cdc96b1fbc933ab5b35100f665ef9fdfecdf4d4a2849d22a560d6c97effd0339",
	"ghost_east":"7fc45c225d39a1ab0c0677cbcc3d6bb9f85b4714d2e14fe88ab2d920c232b7fd",
	"ghost_north":"4ed8d1478bdd84f1f3c97e4af2f7d9c4cfe24a1e82711b9478423b2b88c9f046",
	"ghost_west":"fd88232d2c06feddaa58d4234d20fc3ecf89cacd21c357f7d23d68c077563467",
	"ghost_keep":"093b0fb9fd871a2ce25b5292de5bd720d38d678737e394600ec4ba7db7340dbd",
	"ghost_shade":"47bde4ae8d951bfc6acddd52b5750cdf33df33156699f6cd22c02872703932c9"
}
const SITES := {"ghost_south":Vector3(0,1,62),"ghost_east":Vector3(62,1,0),
	"ghost_north":Vector3(0,1,-62),"ghost_west":Vector3(-62,1,0)}
const BED := "ghost_bed"
var checks := 0
var errors := 0
var bus: int
var packed := false


class Host extends Node:
	var audio
	var mode := "loading"
	var options := {"night_mode":false,"subtitles":true}


func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	packed = args == PackedStringArray(["--pck"])
	if (not args.is_empty() and not packed) or DisplayServer.get_name()!="headless" or AudioServer.get_driver_name()!="Dummy":
		quit(2)
		return
	call_deferred("_run")


func _level() -> float:
	return maxf(AudioServer.get_bus_peak_volume_left_db(bus,0),AudioServer.get_bus_peak_volume_right_db(bus,0))


func _wall(sec: float) -> void:
	var limit := Time.get_ticks_msec()+ceili(sec*1000.)
	while Time.get_ticks_msec()<limit:
		await process_frame


func _check(ok: bool, why: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		if errors<12:
			push_error("GHOST CYCLE "+why)


func _bits(bank: Sound) -> void:
	for id in HASH:
		var file := "res://assets/audio/ghost_station_"+str(id).trim_prefix("ghost_")+".wav"
		if packed:
			_check(not FileAccess.file_exists(file) and ResourceLoader.exists(file),"expected packaged PCM, not a loose source: "+id)
		var hash := HashingContext.new()
		hash.start(HashingContext.HASH_SHA256)
		var sample: AudioStreamWAV = bank.voices[id].stream
		hash.update(sample.data)
		_check(hash.finish().hex_encode()==HASH[id],"mismatched PCM: "+id)
		_check((id==BED)==(sample.loop_mode==AudioStreamWAV.LOOP_FORWARD),"loop leaked: "+id)
		if id==BED:
			var raw := sample.data
			_check(raw.slice(0,4)==raw.slice(raw.size()-4),"left or right seam")
			_check(sample.loop_begin==0 and sample.loop_end==336000 and is_equal_approx(sample.get_length(),14.),"wrong loop boundaries")


func _lapse(bank: Sound) -> bool:
	var bed: AudioStreamPlayer = bank.voices[BED]
	var start := Time.get_ticks_msec()
	var threshold := start+24100
	var prior := 0.
	var pause_seen := false
	var wrapped := false
	var before_wrap := 0.
	var after_wrap := 0.
	var head_peak := -200.
	var tail_peak := -200.
	var top := -200.
	bank.scene_mode("play")
	while Time.get_ticks_msec()<threshold:
		await process_frame
		var pos := bed.get_playback_position()
		var gain := _level()
		top = maxf(gain,top)
		if not pause_seen and pos>13.48:
			# Match the real ordering: mission.set_paused, then SceneTree pause.
			bank.scene_mode("pause")
			paused = true
			await _wall(.15)
			var held := bed.get_playback_position()
			_check(bed.stream_paused and held>=13.4 and held<14.0,"missed near-edge pause")
			bank.scene_mode("settings")
			bank.apply_options({"night_mode":true,"subtitles":false})
			await _wall(.225)
			var later := bed.get_playback_position()
			_check(_level()< -85. and absf(held-later)<.012,"audio moved in paused settings")
			_check(bank.cue("ghost_east").is_empty(),"sound accepted under overlay")
			bank.scene_mode("play")
			paused = false
			pause_seen = true
			prior = later
			print("GHOST_HOLD position=",held," after=",later)
			continue
		if pos<prior-.8:
			_check(prior>13.70 and pos<.30 and pause_seen and not wrapped,"unexpected restart")
			wrapped = true
			before_wrap = prior
			after_wrap = pos
		if pos>=13.83:
			tail_peak = maxf(tail_peak,gain)
		if wrapped:
			head_peak = maxf(head_peak,gain)
			if pos>.31:
				break
		prior = pos
	var elapsed := (Time.get_ticks_msec()-start)*.001
	print("GHOST_CYCLE seconds=",elapsed," position=",before_wrap," -> ",after_wrap,
		" tail_db=",tail_peak," head_db=",head_peak," peak_db=",top)
	_check(pause_seen and wrapped and bed.playing and elapsed>13.8,"no uninterrupted full pass")
	_check(tail_peak> -65. and head_peak> -65. and top< -16.,"mute or clipping at seam")
	return wrapped


func _run() -> void:
	var count := AudioServer.bus_count
	var host := Host.new()
	root.add_child(host)
	host.audio = Audio.new()
	host.add_child(host.audio)
	host.audio.set_process(false)
	host.audio.set_volume(1.)
	bus = AudioServer.get_bus_index(host.audio._bus)
	var bank := Sound.new()
	bank.attach(host,host,SITES)
	if bus<=0 or not host.audio.valid() or bank.voices.size()!=7:
		push_error("GHOST CYCLE missing parent mix or streams")
		host.free()
		quit(1)
		return
	_bits(bank)
	if errors==0:
		await _lapse(bank)
	bank.scene_mode("exiting")
	bank.dispose()
	await _wall(.17)
	_check(_level()< -85. and bank.voices.is_empty(),"return tail")
	host.free()
	await _wall(.16)
	_check(AudioServer.bus_count==count,"leaked app bus")
	print("AUDIO_GHOST_CYCLE ", "PASS" if errors==0 else "FAIL", " packed=",packed,
		" checks=",checks," issues=",errors)
	quit(0 if errors==0 else 1)

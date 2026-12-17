extends SceneTree
## Import integrity only. No playback, no bus mutation or runtime boot.
## --headless --audio-driver Dummy --script res://tests/audio_blindwell.gd
const DETAILS := {
	"bed":[288000,false],
	"cable":[65760,false],
	"tap":[9360,false],
	"shore":[129600,true],
	"relief":[132480,true]
}
const DIGEST := {
	"bed":"7e62d2738ede318c3ccc88659704fdea2965c86fc5be63a764cd84ffd3488fa5",
	"cable":"e91f9aae152bd025fb55ec59cfc0936aad7a46e792061e754ac46ca485efc1f5",
	"relief":"321c61240913afe0c77e7ec3529d0c385e0e57a8894afda847a783d0aab63171",
	"shore":"4830cfadb61c1d63bb82a6ab1334afa6448812af3560a5619c84fe141c0e57a0",
	"tap":"b56ca31a9cd5f5ee30ac390ce7aff982f6a3bb88b3fdbdb1e6d8535b2d45b4e3"
}
var problems:=0
var checks:=0


func _require(value:bool,note:String) -> void:
	checks+=1
	if not value:
		problems+=1
		printerr("BLIND WELL IMPORT ",note)


func _initialize() -> void:
	for cue:String in DETAILS:
		var path:="res://assets/audio/blindwell_"+cue+".wav"
		_require(ResourceLoader.exists(path),cue+" not imported")
		if not ResourceLoader.exists(path):
			continue
		var source:=ResourceLoader.load(path) as AudioStreamWAV
		_require(source!=null,cue+" not a wave")
		if source==null:
			continue
		var frames:int=DETAILS[cue][0]
		var stereo:bool=DETAILS[cue][1]
		_require(source.stereo==stereo,cue+" channels")
		_require(source.format==AudioStreamWAV.FORMAT_16_BITS,cue+" PCM")
		_require(source.mix_rate==24000,cue+" sample rate")
		_require(absf(source.get_length()-frames/24000.)<.00001,cue+" duration")
		_require(source.data.size()==frames*(4 if stereo else 2),cue+" sample bytes")
		var sha:=HashingContext.new()
		sha.start(HashingContext.HASH_SHA256)
		sha.update(source.data)
		_require(sha.finish().hex_encode()==DIGEST[cue],cue+" imported sample integrity")
		_require(source.loop_mode==AudioStreamWAV.LOOP_DISABLED,cue+" source loop enabled")
		if cue=="bed":
			var copy:=source.duplicate() as AudioStreamWAV
			copy.loop_begin=0
			copy.loop_end=frames
			copy.loop_mode=AudioStreamWAV.LOOP_FORWARD
			_require(copy.loop_end==288000 and copy.loop_begin==0 and copy.loop_mode==AudioStreamWAV.LOOP_FORWARD,"bed endpoint")
			_require(source.loop_mode==AudioStreamWAV.LOOP_DISABLED,"mutated shared resource")
	print("BLIND WELL IMPORT checks=",checks," problems=",problems)
	quit(0 if problems==0 else 1)

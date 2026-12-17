extends SceneTree
## Read only this game's own viewport. All input comes from the shipped walking
## diagnostic's keyboard driver, plus deliberate holds and two physical keys.
## Capture is selective: fast-forward unsampled frames at unchanged 60-Hz physics.
const MAIN := preload("res://Main.tscn")
const SIZE := Vector2i(1920, 1080)
const CAP := 2300 * 1024 * 1024
# Name, chapter, first tick after spawn, frame count. Every other physics tick.
const CUTS := [
	["breakwater",0,32,99], ["switch",0,1000,135],
	["hospital",1,364,126], ["archive",2,534,159],
	["turbines",3,122,93], ["gauge",3,666,123],
	["tower",4,494,137],
]
const SAMPLE := [["sample",0,66,30]]
var app
var driver
var phase := ""
var dest := ""
var pending := []
var recorded := []
var frames := 0
var size := 0
var started := 0
var rendering := 0
var _done := false
var _draw := false
var _previous := -1
var _clips := []


class Operator:
	extends "res://scripts/walk_campaign.gd"

	var spawn_at := -1
	var events := []

	func stamp() -> int:
		return Engine.get_physics_frames() - spawn_at

	func _signal_event(kind: String, value: Variant) -> void:
		events.append([game.chapter,stamp(),kind,value])

	func _phase(stage: String, extra: Dictionary = {}) -> void:
		if stage == "spawn":
			spawn_at = Engine.get_physics_frames()
		super._phase(stage,extra)

	func _footstep(weight: float) -> void:
		_signal_event("step", weight)
		super._footstep(weight)

	func _cue(event: String) -> void:
		_signal_event("cue", event)
		super._cue(event)

	func _key(code: Key, down: bool) -> void:
		if _held.get(code,false) != down and is_instance_valid(game) and game.mode == game.PLAY:
			if code == KEY_E and down:
				_signal_event("use", game.player.target_id)
			elif code == KEY_F and down:
				_signal_event("lamp", not game.player.light_on)
			elif code == KEY_C:
				_signal_event("low", down)
		super._key(code,down)

	func _steer(toward: Vector3, travel: bool) -> void:
		super._steer(toward,travel)
		if game.chapter == 2 and spawn_at >= 0:
			_key(KEY_C,travel and stamp() >= 636 and stamp() < 863)

	func _wait_ticks(duration: int) -> void:
		for i in duration:
			await get_tree().physics_frame

	func _activate(id: String) -> bool:
		if id == "dock_power":
			await _wait_ticks(9)
			await _tap(KEY_F)
			await _wait_ticks(38)
		elif id == "pump_a":
			await _wait_ticks(22)
		elif id == "clinic_a":
			await _wait_ticks(26)
		if not await super._activate(id):
			return false
		if id == "dock_power":
			await _wait_ticks(105)
			await _tap(KEY_F)
		elif id == "pump_a":
			await _wait_ticks(78)
		return true


func _initialize() -> void:
	call_deferred("_start")


func _abort(msg: String) -> void:
	_done = true
	push_error("TRAILER: " + msg)
	quit(3)


func _start() -> void:
	dest = OS.get_environment("STILLWATER_TRAILER_ROOT").replace("\\","/").simplify_path()
	phase = OS.get_environment("STILLWATER_TRAILER_PHASE")
	var own := ProjectSettings.globalize_path("res://build").replace("\\","/").simplify_path()
	if dest.get_base_dir().to_lower() != own.to_lower() or not dest.get_file().begins_with("trailer-") \
			or dest != OS.get_environment("APPDATA").replace("\\","/") or dest != OS.get_environment("LOCALAPPDATA").replace("\\","/") \
			or phase not in ["route","pilot","take"] or (DisplayServer.get_name() == "headless") != (phase == "route") \
			or AudioServer.get_driver_name() != "Dummy" or Engine.physics_ticks_per_second != 60 or not OS.get_cmdline_user_args().is_empty():
		_abort("only a fresh, dedicated child profile and Dummy driver are permitted")
		return
	_clips = SAMPLE if phase == "pilot" else CUTS
	var folder := dest.path_join("frames")
	if DirAccess.dir_exists_absolute(folder) or DirAccess.make_dir_recursive_absolute(folder) != OK:
		_abort("output exists")
		return
	RenderingServer.set_render_loop_enabled(false)
	started = Time.get_ticks_msec()
	app = MAIN.instantiate()
	app.isolated = true
	root.add_child(app)
	driver = Operator.new()
	app.add_child(driver)
	process_frame.connect(_observe)
	driver.run(app)


func _observe() -> void:
	if _draw or not is_instance_valid(app):
		return
	if app.mode == app.LOADING and phase != "route":
		RenderingServer.force_draw(false)
		return
	if _done or app.mode != app.PLAY or not is_instance_valid(app.player) or app.chapter != driver._spawn_chapter:
		return
	if _previous == Engine.get_physics_frames():
		return
	_previous = Engine.get_physics_frames()
	var tick: int = driver.stamp()
	for clip in _clips:
		if app.chapter != clip[1] or tick < clip[2]:
			continue
		var offset: int = tick - clip[2]
		if offset % 2 or offset >= clip[3] * 2:
			continue
		if app.options.performance or not is_equal_approx(root.scaling_3d_scale,1.) or not root == app.get_viewport():
			_abort("invalid source viewport")
			return
		var p: Vector3 = app.player.global_position
		var e: Vector3 = app.player.camera.global_basis.z
		recorded.append([clip[0],tick,[p.x,p.y,p.z],[e.x,e.y,e.z],app.player.target_id,app.player.crouched,app.player.light_on,app.tension])
		if phase != "route":
			_draw = true
			if not _capture():
				return
			_draw = false
		frames += 1
		if offset == (clip[3]-1)*2:
			print("TRAILER_CUT ", clip[0], " total=", frames, " ms=", Time.get_ticks_msec()-started)
			if clip == _clips.back():
				_finish()
		break


func _put(image: Image, path: String) -> void:
	if image.save_png(path) != OK:
		push_error("TRAILER: failed to save original game pixels")


func _reap() -> bool:
	var job: Array = pending.pop_front()
	WorkerThreadPool.wait_for_task_completion(job[0])
	var f := FileAccess.open(job[1],FileAccess.READ)
	if not f or f.get_length() < 25000:
		_abort("incomplete frame")
		return false
	size += f.get_length()
	f.close()
	if size > CAP:
		_abort("scratch budget exhausted")
		return false
	return true


func _capture() -> bool:
	if pending.size() >= 2 and not _reap():
		return false
	var begin := Time.get_ticks_msec()
	RenderingServer.force_draw(false, 1./30.)
	RenderingServer.force_sync()
	var img := root.get_texture().get_image()
	if not img or img.is_empty() or img.get_size() != SIZE:
		_abort("not native 1920 x 1080")
		return false
	var file := dest.path_join("frames/%05d.png" % frames)
	pending.append([WorkerThreadPool.add_task(_put.bind(img,file)),file])
	rendering += Time.get_ticks_msec()-begin
	return true


func _finish() -> void:
	_done = true
	while not pending.is_empty():
		if not _reap():
			return
	var expected := 0
	for shot in _clips:
		expected += shot[3]
	if frames != expected or driver.failed:
		_abort("missing walk frames")
		return
	var data := {"schema":1,"phase":phase,"fps":30,"physics":60,"width":SIZE.x,"height":SIZE.y,
		"cuts":_clips,"observations":recorded,"events":driver.events,"bytes":size,
		"draw_ms":rendering,"elapsed_ms":Time.get_ticks_msec()-started,"renderer":RenderingServer.get_video_adapter_name()}
	var f := FileAccess.open(dest.path_join("trace.json"),FileAccess.WRITE)
	if not f:
		_abort("trace write")
		return
	f.store_string(JSON.stringify(data))
	f.close()
	print("TRAILER_FRAMES phase=",phase," count=",frames," draw_ms=",rendering," bytes=",size)

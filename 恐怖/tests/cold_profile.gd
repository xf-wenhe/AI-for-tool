extends SceneTree
## One isolated process and one never-yet-drawn level per case. This does not
## erase driver/OS shader caches. It measures scene entry in a fresh Godot game.
## Physical mouse capture is intentionally disabled on this hidden test host.
const NAMES := ["dock","clinic","archive","pumps","tower","ferry"]
const MODEL := preload("res://scripts/missions.gd")
const WINDOW := Vector2i(1280,720)
const CAPTURE_US := 2_000_000
var app
var index := -1
var economy := false
var staging := false
var issues := 0
var branch := ""
var mouse_mode: int
var title_us := 0
var title_stage_us := 0
var init_us := 0


func _initialize() -> void:
	init_us = Time.get_ticks_usec()
	call_deferred("_run")


func _check(ok: bool, reason: String) -> bool:
	if not ok:
		issues += 1
		printerr("COLD_FAIL ",branch,"/",reason)
	return ok


func _key(code: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _tap(code: Key) -> void:
	_key(code,true)
	_key(code,false)


func _settle(count := 3) -> void:
	for _i in count:
		await process_frame


func _focus() -> String:
	var focus := root.gui_get_focus_owner()
	return focus.text if focus is Button else ""


func _archive() -> bool:
	# Model-only input to the archive validator; never call a game world before
	# timing. All six cases enter via their actual post-credits GUI buttons.
	var scenario := MODEL.new()
	var state := {}
	var before := {}
	var result := {}
	for n in 5:
		scenario.begin(n,state)
		for step in 24:
			before = {"chapter":n,"mission":scenario.snapshot()}
			result = scenario.interact(scenario.status().target)
			if result.advance:
				break
		state = scenario.snapshot()
	scenario.free()
	if not _check(result.advance and app.archive.finish(before,result,0.), "staging archive"):
		return false
	app._home()
	await _settle(5)
	if not _check(_focus().begins_with("潮汐档案"),"open archive"):
		return false
	_tap(KEY_ENTER)
	await _settle()
	if index == 5:
		_tap(KEY_RIGHT)
		await _settle()
		return _check(_focus().contains("背潮渡船"),"ferry focus")
	_tap(KEY_ENTER)
	await _settle()
	for _i in index:
		_tap(KEY_DOWN)
		await _settle()
	return _check(_focus() == app.archive.title(index),"bookmark focus")


func _quantile(a: Array, q: float) -> float:
	var sorted := a.duplicate()
	sorted.sort()
	return sorted[maxi(ceili(sorted.size()*q)-1,0)]/1000.


func _released() -> void:
	_key(KEY_W,false)
	_key(KEY_RIGHT,false)


func _pause_check() -> void:
	var actor = app.player
	var at: Vector3 = actor.global_position
	var yaw: float = actor.rotation.y
	var light: bool = actor.light_on
	_tap(KEY_ESCAPE)
	await _settle()
	_check(app.mode == "pause" and paused,"pause")
	_key(KEY_W,true)
	_key(KEY_RIGHT,true)
	var motion := InputEventMouseMotion.new()
	motion.relative = Vector2(105,-52)
	motion.screen_relative = motion.relative
	Input.parse_input_event(motion)
	Input.flush_buffered_events()
	await _settle(6)
	_released()
	_check(at.distance_to(actor.global_position) < .002 and absf(yaw-actor.rotation.y)<.002, "paused motion")
	_tap(KEY_ESCAPE)
	await _settle(6)
	_check(app.mode == "play" and not paused,"resume")
	_check(at.distance_to(actor.global_position) < .002 and absf(yaw-actor.rotation.y)<.002, "resumed drift")
	_tap(KEY_F)
	await _settle()
	_check(actor.light_on != light,"flashlight after resume")
	_tap(KEY_F)
	_check(actor.light_on == light,"flashlight restored")
	_check(Input.mouse_mode == mouse_mode and mouse_mode != Input.MOUSE_MODE_CAPTURED,"desktop capture")


func _measure() -> void:
	await process_frame
	var entered := Time.get_ticks_usec()
	_tap(KEY_ENTER)
	var scheduled := Time.get_ticks_usec()
	var feedback := 0
	var behind := 0
	var presented := 0
	var warmed := 0
	var sample_render := OS.get_cmdline_user_args().has("--sample-render")
	var eyes := Transform3D.IDENTITY
	var preview_ms := []
	var last_ms := 0
	var held_position := Vector3.INF
	var expected_actor := 0.
	var entering_time := 0.
	if not staging:
		_check(app.mode == "loading" and app._arrival != null and app.session == null,"ticket before world")
		_tap(KEY_F)
		_tap(KEY_E)
		for frame in 62:
			await RenderingServer.frame_post_draw
			var drawn := Time.get_ticks_usec()
			if app.mode != "loading":
				presented = drawn
				break
			var cover = app._arrival
			_check(cover != null and cover.is_visible_in_tree() and paused,"opaque ticket")
			_check(not app.audio.can_process() and mouse_mode==Input.mouse_mode, "audio and pointer held")
			if feedback == 0:
				feedback = drawn
				_check(app.session == null, "pre-world signal")
				if OS.get_cmdline_user_args().has("--ticket-shot"):
					var ticket := root.get_texture().get_image()
					_check(ticket.save_png(app.storage.directory+"arrival.png")==OK,"ticket image")
			if app.player:
				_check(not app.player.can_process() and app.player.light_on,"player held")
				if warmed == 0:
					behind = drawn
					eyes = app.player.camera.transform
					held_position = app.player.global_position
					entering_time = app.playing_time
					expected_actor = app.stalker.status().elapsed if app.stalker else 0.
					_tap(KEY_F)
					_key(KEY_W,true)
				else:
					_check(held_position == app.player.global_position and entering_time == app.playing_time,"world frozen")
					if app.stalker:
						_check(expected_actor == float(app.stalker.status().elapsed), "enemy frozen")
				if last_ms > 0:
					preview_ms.append((drawn-last_ms)/1000.)
				last_ms = drawn
				if sample_render:
					# Test rendering while covered. No motion of player, input,
					# clock, story, or reading of any system-level camera.
					var offsets := [-8.,-15.,8.,15.,0.,0.]
					var angle: float = deg_to_rad(offsets[warmed])
					app.player.camera.transform = eyes if angle == 0. else Transform3D(Basis(Vector3.UP,angle)*eyes.basis,eyes.origin)
				warmed += 1
				if warmed == 2:
					_key(KEY_W,false)
		_key(KEY_W,false)
		_check(warmed == 6 and feedback > 0 and presented > behind and behind > feedback,"submission count")
		_check(eyes.is_equal_approx(app.player.camera.transform),"eye restored")
	var playable := Time.get_ticks_usec()
	if not _check(app.mode == "play" and (app.ferry if index == 5 else (app.replaying and app.chapter == index)), "launch"):
		return
	var actor = app.player
	var floor_start: Vector3 = actor.global_position
	var yaw0: float = actor.rotation.y
	var start_tick := Engine.get_physics_frames()
	var first := 0
	var response := 0
	var released := 0
	var released_yaw := 0.
	var micros := []
	var draws := []
	var ticks := []
	var prior := 0
	var press := Time.get_ticks_usec()
	_key(KEY_W,true)
	_key(KEY_RIGHT,true)
	for frame in 640:
		if staging:
			await process_frame
		else:
			await RenderingServer.frame_post_draw
		var stamp := Time.get_ticks_usec()
		var tick := Engine.get_physics_frames() - start_tick
		if first == 0:
			first = stamp
		else:
			micros.append(stamp - prior)
		prior = stamp
		ticks.append(tick)
		if not staging:
			draws.append(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME))
		var step: Vector3 = actor.global_position - floor_start
		if response == 0 and absf(actor.rotation.y-yaw0)>.001 and Vector2(step.x,step.z).length() > .001:
			response = stamp
		if released == 0 and tick >= 9:
			released_yaw = actor.rotation.y
			_released()
			released = stamp
		if (staging and tick > 56) or (not staging and stamp-first >= CAPTURE_US and tick >= 30):
			break
	_released()
	_check(released > 0 and response > 0 and response <= released,"keyboard response")
	_check(actor.is_on_floor() and app.mode == "play" and app.ui.gauge.visible,"simulation")
	_check(actor.camera.current and actor.light_on and actor.torch.visible,"camera light")
	_check(actor.torch.shadow_enabled == not economy and is_equal_approx(root.scaling_3d_scale,.8 if economy else 1.),"quality")
	_check(not Input.is_action_pressed("sw_forward") and not Input.is_action_pressed("sw_look_right"),"release")
	_check(absf(actor.rotation.y-released_yaw)<.002 and Vector2(actor.velocity.x,actor.velocity.z).length()<.005,"stopped on release")
	await _pause_check()
	if staging:
		print("COLD_STAGED ",branch," ticks=",ticks[-1]," release=",released>0)
		return
	if not _check(prior-first >= CAPTURE_US and micros.size()>8 and draws.max()>1,"rendered samples"):
		return
	var metrics := {
		"sample":sample_render,"preview_ms":preview_ms,
		"case":branch,"size":str(root.size),"adapter":RenderingServer.get_video_adapter_name(),
		"engine_init_ms":init_us/1000.,"title_control_ms":title_stage_us/1000.,"title_post_ms":title_us/1000.,
		"api":RenderingServer.get_video_adapter_api_version(),"nominal_cap":Engine.max_fps,
		"setup_ms":(scheduled-entered)/1000.,"to_first_ms":(presented-entered)/1000.,
		"feedback_ms":(feedback-entered)/1000.,"first_hidden_ms":(behind-entered)/1000.,"warm_draws":warmed,
		"submit_first_ms":(first-playable)/1000.,"input_to_motion_ms":(response-press)/1000.,
		"launch_to_motion_ms":(response-entered)/1000.,"window_ms":(prior-first)/1000.,
		"p50_ms":_quantile(micros,.5),"p95_ms":_quantile(micros,.95),"p99_ms":_quantile(micros,.99),
		"largest_ms":micros.max()/1000.,"slow_16ms":micros.filter(func(t):return t>16667).size(),
		"stalls_50ms":micros.filter(func(t):return t>50000).size(),"n":micros.size()
	}
	print("COLD_METRICS ",JSON.stringify(metrics))
	metrics["frame_us"]=micros
	metrics["draws"]=draws
	metrics["ticks"]=ticks
	var file := FileAccess.open(app.storage.directory+"cold.json",FileAccess.WRITE)
	if _check(file != null,"result output"):
		file.store_string(JSON.stringify(metrics))
		file.close()


func _check_interrupt() -> void:
	# No device or OS focus changes. Use the app's own pause/confirmation and
	# window-event handlers while the second boarding is still drawing its card.
	_tap(KEY_ESCAPE)
	await _settle()
	for i in (5 if app.ferry else 4):
		_tap(KEY_DOWN)
		await _settle(2)
	_tap(KEY_ENTER)
	if app.ferry:
		await _settle()
		_tap(KEY_RIGHT)
		await _settle(2)
		_tap(KEY_ENTER)
	_check(app.mode == "loading", "second arrival")
	_tap(KEY_ESCAPE)
	for _n in 70:
		await process_frame
		if app.mode!="loading":
			break
	_check(app.mode=="pause" and app.playing_time==0. and app._arrival==null, "pending pause")
	_check(not app.audio.can_process() and not app.player.can_process(), "suspended after arrival")
	_check(Input.mouse_mode==mouse_mode, "no pointer capture")


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	staging = args.has("--stage-controls")
	economy = args.has("--economy")
	for arg in args:
		if arg.begins_with("--scene="):
			index = NAMES.find(arg.trim_prefix("--scene="))
	if index < 0 or (not staging and (DisplayServer.get_name()=="headless" or not args.has("--cold-gl"))):
		quit(3)
		return
	branch = NAMES[index] + ("/economy" if economy else "/default")
	mouse_mode = Input.mouse_mode
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(app.storage.directory))
	if not _check(app.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()),"isolation"):
		quit(3)
		return
	app.options.performance = economy
	app._apply()
	if not staging:
		_check(root.size == WINDOW and DisplayServer.window_get_vsync_mode()==DisplayServer.VSYNC_DISABLED,"viewport")
	if not staging:
		title_stage_us = Time.get_ticks_usec()
		await RenderingServer.frame_post_draw
		title_us = Time.get_ticks_usec()
		_check(app.mode == "home" and app.ui._art.is_visible_in_tree() and _focus() == "开始新故事", "actual title drawn")
	if await _archive():
		await _measure()
		if issues==0 and OS.get_cmdline_user_args().has("--ticket-shot"):
			await _check_interrupt()
	_released()
	_check(not FileAccess.file_exists(app.storage.directory+"checkpoint.1.json"),"no main checkpoint")
	await app._drain_audio()
	print("STILLWATER_COLD ",branch," errors=",issues)
	quit(0 if issues==0 else 1)

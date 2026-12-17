extends SceneTree
## QA-only. Stage the real avatar at expensive viewpoints, never as route proof.
## No GPU wait/readback in the timed interval. Each post-draw interval includes
## simulation, CPU submission plus driver backpressure, not GPU timestamp queries.
const VIEWS := [
	["dock", Vector3(0, 1.62, 28.5), Vector3(2, 4.31, 2)],
	["clinic", Vector3(4.11, 1.62, 18.42), Vector3(-1.15, 1.47, -1)],
	["archive", Vector3(-17, 6.62, -2.07), Vector3(2.6, 5.83, -6.54)],
	["pumps", Vector3(20, 8.22, -15.17), Vector3(-7.42, 3.48, .71)],
	["tower", Vector3(-10.72, 38.82, 12.4), Vector3(0, 41.33, 0)]
]
const WARM := 28
const N := 108
var app
var reports := []
var invalid := 0
var staging := false
var log_dir: String


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, note: String) -> void:
	if not ok:
		invalid += 1
		printerr("PROFILE_FAIL ", note)


func _run() -> void:
	staging = OS.get_cmdline_user_args().has("--verify-staging")
	if not staging and (DisplayServer.get_name() == "headless" or not OS.get_cmdline_user_args().has("--profile-gl")):
		quit(3)
		return
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	log_dir = app.storage.directory
	print("STILLWATER_QA_DIR=", ProjectSettings.globalize_path(log_dir))
	_check(log_dir.begins_with("user://qa/session_"), "unisolated profile")
	if not staging:
		print("PROFILE_DEVICE ", RenderingServer.get_video_adapter_name(), " ", RenderingServer.get_video_adapter_api_version(),
			" size=", root.size, " vsync=", DisplayServer.window_get_vsync_mode(), " cap=", Engine.max_fps)
		_check(root.size == Vector2i(1280, 720), "resolution")
		_check(DisplayServer.window_get_vsync_mode() == DisplayServer.VSYNC_DISABLED, "vsync")
	var started := Time.get_ticks_msec()
	for i in VIEWS.size():
		# Counterbalance the first setting across chapters to reduce order bias.
		for turn in 2:
			await _sample(i, (i + turn) % 2 == 1)
	app._home()
	await app._drain_audio()
	if not staging:
		var raw := FileAccess.open(log_dir + "profile.json", FileAccess.WRITE)
		_check(raw != null, "write samples")
		if raw:
			raw.store_string(JSON.stringify({"adapter":RenderingServer.get_video_adapter_name(),
				"engine":Engine.get_version_info().string, "warm":WARM, "samples":N, "cases":reports}))
			raw.close()
	print("STILLWATER_", "STAGING" if staging else "PROFILE", " cases=", reports.size(), " errors=", invalid,
		" seconds=", (Time.get_ticks_msec() - started) / 1000.)
	quit(0 if invalid == 0 else 1)


func _p(a: Array, q: float) -> float:
	var sorted := a.duplicate()
	sorted.sort()
	return sorted[ceili(a.size() * q) - 1]


func _sample(i: int, economy: bool) -> void:
	var eye: Vector3 = VIEWS[i][1]
	var offset: Vector3 = (VIEWS[i][2] - eye).normalized()
	var pose := [eye.x, eye.y - 1.62 + .02, eye.z, atan2(-offset.x, -offset.z), asin(offset.y)]
	var mission := {"chapter":i}
	if i == 4:
		mission["completed"] = ["tower_lens","tower_relay","tower_signal"]
		mission["channel"] = "air"
	if i == 3:
		mission["active"] = ["pump_a","pump_b"]
	app.options.performance = economy
	var entered := Time.get_ticks_usec()
	app._start(i, {"pose":pose,"mission":mission,"lamp":true})
	for _i in 64:
		if app.mode != app.LOADING:
			break
		await process_frame
	_check(app.mode == app.PLAY, "level presentation")
	var staged := Time.get_ticks_usec()
	var warm_us := []
	var name := "%s/%s" % [VIEWS[i][0], "economy" if economy else "default"]
	_check(app.audio.valid() and app.stalker != null and app.ui.gauge.visible, name + "/modules")
	_check(app.player.torch.visible and app.player.torch.shadow_enabled == not economy, name + "/light")
	_check(is_equal_approx(root.scaling_3d_scale, .8 if economy else 1.), name + "/scale")
	_check(root.msaa_3d == (Viewport.MSAA_DISABLED if economy else Viewport.MSAA_2X), name + "/AA")
	if i == 4:
		_check(app.mission.snapshot().channel == "air", name + "/branch")
	if staging:
		for _frame in 18:
			await physics_frame
	else:
		var prior := staged
		for _frame in WARM:
			await RenderingServer.frame_post_draw
			var stamp := Time.get_ticks_usec()
			warm_us.append(stamp - prior)
			prior = stamp
	var real: Vector3 = app.player.camera.global_position
	_check(real.distance_to(eye) < .25 and app.player.is_on_floor(), "%s/footing %s" % [name, real])
	_check(-app.player.camera.global_basis.z.dot(offset) > .999, name + "/sight")
	if staging:
		print("STAGED ", name, " eye=", real)
		reports.append(name)
		return
	var micros := []
	var draws := []
	var primitives := []
	var then := Time.get_ticks_usec()
	for _frame in N:
		await RenderingServer.frame_post_draw
		var now := Time.get_ticks_usec()
		micros.append(now - then)
		then = now
		draws.append(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME))
		primitives.append(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
	var span: float = micros.reduce(func(a,b): return a+b, 0) / 1000000.
	var median := _p(micros, .5) / 1000.
	var tail := _p(micros, .95) / 1000.
	var calls := _p(draws, .5)
	_check(calls > 0 and _p(primitives,.5) > 0 and span > 0., name + "/counters")
	_check(app.mode == app.PLAY and real.distance_to(app.player.camera.global_position) < .25, name + "/simulation")
	var setup_us := staged - entered
	var spike_frames := micros.filter(func(dt): return dt > 16667).size()
	print("PROFILE_LOAD %s setup_ms=%.2f first_post_ms=%.2f warm_max_ms=%.2f slow_frames=%d" %
		[name, setup_us/1000., (setup_us + warm_us[0])/1000., warm_us.max()/1000., spike_frames])
	print("PROFILE_CASE %s frames=%d avg_fps=%.2f p50_ms=%.2f p95_ms=%.2f worst_ms=%.2f draws_p50=%d draws_p95=%d prim_p50=%d" %
		[name, N, N/span, median, tail, micros.max()/1000., calls, _p(draws,.95), _p(primitives,.5)])
	reports.append({"case":name,"eye":str(real),"p50_ms":median,"p95_ms":tail,"avg_fps":N/span,
		"setup_us":setup_us,"warm_us":warm_us,"slow_frames":spike_frames,
		"frame_us":micros,"draws":draws,"primitives":primitives})

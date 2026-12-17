extends SceneTree
## Source-only integrated GL fixture. The QA shelf is model-earned, viewpoints
## are posed. This is not path completion, export testing or a frame-rate promise.
## No screenshots, focus changes, audio hardware or desktop instrumentation.
const Story := preload("res://scripts/missions.gd")
const Station := preload("res://assets/world/ghost_station.gd")
const SIZES := [Vector2i(800,450),Vector2i(1280,720),Vector2i(1920,1080)]
const WARM := 20
const SAMPLES := 60
const EXTRA := [
	["relay", Vector3(5.65,6.22,6.65),Vector3(0,6.6,0)],
	["approach", Vector3(28.,1.62,68.),Vector3(0,3.7,68.)],
	["silhouette", Vector3(17.2,1.62,-68.),Vector3(0,6.3,-68.)]
]
var app
var staging := true
var low := false
var profile := ""
var rows := []
var errors := 0
var launch := {}


func _initialize() -> void:
	call_deferred("_run")


func _require(ok: bool, text: String) -> bool:
	if not ok:
		printerr("GHOST_PERF_FAIL ",text)
		errors+=1
	return ok


func _allowed() -> bool:
	staging = DisplayServer.get_name()=="headless"
	var host := OS.get_environment("STILLWATER_GHOST_TEST_HOST")
	var user_args := OS.get_cmdline_user_args()
	if AudioServer.get_driver_name()!="Dummy":
		return false
	if staging:
		return user_args==PackedStringArray(["--stage-ghost"])
	if user_args!=PackedStringArray(["--profile-ghost"]) or not host.is_valid_int() or host.to_int()<=0:
		return false
	if root.size not in SIZES or DisplayServer.window_get_vsync_mode()!=DisplayServer.VSYNC_DISABLED:
		return false
	var local := ProjectSettings.globalize_path("user://").replace("\\","/").to_lower()
	var scope := ProjectSettings.globalize_path("res://build/qa-ghost-perf-").replace("\\","/").to_lower()
	return local.begins_with(scope) and local.trim_suffix("/").ends_with("/stillwatersignal")


func _seed() -> bool:
	var scene := Story.new()
	var state := {}
	var prior := {}
	var result := {}
	for index in 5:
		scene.begin(index,state)
		for step in 24:
			prior = {"chapter":index, "mission":scene.snapshot()}
			result = scene.interact(scene.status().target)
			if result.advance:
				break
		state = scene.snapshot()
	scene.free()
	return result.advance and app.archive.finish(prior,result,0.) and app.archive.unlocked()


func _files() -> Dictionary:
	var hashes := {}
	for file in DirAccess.get_files_at(profile):
		hashes[file] = FileAccess.get_sha256(profile+file)
	return hashes


func _run() -> void:
	if not _allowed():
		printerr("GHOST_PERF_REFUSED")
		quit(2)
		return
	if not staging:
		var blank := []
		for frame in 24:
			await RenderingServer.frame_post_draw
			if frame>=3:
				blank.append(Time.get_ticks_usec())
		var frame_ms := []
		for i in 20:
			frame_ms.append((blank[i+1]-blank[i])*.001)
		launch.blank_frame_ms = _percentiles(frame_ms)
	var boot := Time.get_ticks_usec()
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	profile = app.storage.directory
	if not _require(app.isolated and profile.begins_with("user://qa/session_%d_"%OS.get_process_id()) and _files().is_empty(),"fresh isolated profile"):
		await app._drain_audio()
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(profile))
	if not staging:
		await RenderingServer.frame_post_draw
		launch.title_first_ms = (Time.get_ticks_usec()-boot)*.001
	var start := Time.get_ticks_msec()
	if _require(_seed(),"pre-earned fixture"):
		var baseline := _files()
		low = root.size==SIZES[0]
		app.options.performance = low
		app._apply()
		if not staging:
			print("GHOST_PERF_DEVICE ",RenderingServer.get_video_adapter_name()," ",RenderingServer.get_video_adapter_api_version(),
				" target=",root.size," cap=",Engine.max_fps," vsync=",DisplayServer.window_get_vsync_mode())
		await _scene()
		app._home()
		_require(not app.ghost_station and not app.session and app.mode==app.HOME and not baseline.is_empty() and baseline==_files(),"profile changed or scene remained attached")
	await app._drain_audio()
	_require(rows.size()==7,"camera count")
	if not staging and errors==0:
		var output := FileAccess.open(profile+"ghost_frames.json",FileAccess.WRITE)
		if _require(output!=null,"raw file"):
			var meta := {"adapter":RenderingServer.get_video_adapter_name(),"api":RenderingServer.get_video_adapter_api_version(),
				"engine":Engine.get_version_info().string,"cap":Engine.max_fps,"window":str(root.size),"low":low,
				"warm":WARM,"samples":SAMPLES,"launch":launch,"views":rows}
			output.store_string(JSON.stringify(meta))
			output.close()
	if errors==0:
		print("GHOST_PERF_","STAGE_OK" if staging else "OK"," cases=",rows.size()," captured=",0 if staging else rows.size()*SAMPLES,
			" elapsed_s=",(Time.get_ticks_msec()-start)/1000.)
	quit(0 if errors==0 else 1)


func _scene() -> void:
	app._archive_menu()
	app._decide("ghost_station")
	var start := Time.get_ticks_usec()
	app._decide("ghost_start")
	if not staging:
		await RenderingServer.frame_post_draw
		launch.after_decide_ms = (Time.get_ticks_usec()-start)*.001
		launch.first_mode = app.mode
	for frame in 128:
		if app.mode!=app.LOADING:
			break
		await process_frame
	if not _require(app.ghost_station and app.mode==app.PLAY and app.mission.watch==0 and app.stalker==null and app.ui.gauge.visible and app.audio.valid() and app.mission.acoustic!=null,"modules"):
		return
	if not staging:
		await RenderingServer.frame_post_draw
		launch.play_first_ms = (Time.get_ticks_usec()-start)*.001
		print("GHOST_PERF_LAUNCH ",JSON.stringify(launch))
	app.player.set_beam(true,false)
	_require(app.player.torch.visible and app.player.torch.shadow_enabled==not low,"torch")
	_require(is_equal_approx(root.scaling_3d_scale,.8 if low else 1.) and root.msaa_3d==(Viewport.MSAA_DISABLED if low else Viewport.MSAA_2X),"tier")
	_require(is_equal_approx(app.player.camera.fov,76.) and not app.options.reduced_motion,"camera")
	var views := []
	for site in Station.SITES:
		var eye: Vector3 = app.level.probes[site]+Vector3.UP*1.585
		# Enable the same four recorded gauges as the isolated geometry reference,
		# this time using the reachable station interaction and real current camera.
		_pose(eye,app.level.targets[site])
		for step in 12:
			await physics_frame
		app.player.scan()
		if not _require(app.player.target_id==site,"probe "+site):
			return
		app.mission.use(site)
		if not _require(app.mission_status.readings.has(site),"reading "+site):
			return
		views.append(["missing" if site=="ghost_east" else site,eye,Vector3.UP*1.29])
	views.append_array(EXTRA)
	_require(views[1][1].distance_to(Vector3(63.93,1.62,0))<.005,"east anchor")
	if not staging:
		RenderingServer.viewport_set_measure_render_time(root.get_viewport_rid(),true)
	for view in views:
		await _sample(view[0],view[1],view[2])
	if not staging:
		RenderingServer.viewport_set_measure_render_time(root.get_viewport_rid(),false)


func _pose(eye: Vector3,target: Vector3) -> void:
	var heading := (target-eye).normalized()
	app.player.place(eye-Vector3.UP*1.60,atan2(-heading.x,-heading.z),asin(heading.y))


func _check_camera(label: String, eye: Vector3,target: Vector3) -> bool:
	var camera: Camera3D = app.player.camera
	var direction := (target-eye).normalized()
	return _require(app.mode==app.PLAY and app.player.is_on_floor() and camera.current and camera.global_position.distance_to(eye)<.04 and
		-camera.global_basis.z.dot(direction)>.99999 and app.mission_status.readings.size()==4 and not app.player.crouched and
		app.player.light_on and app.ui.gauge.visible,label+"/view "+str(camera.global_position))


func _percentiles(series: Array, allow_zero := false) -> Array:
	var ascending := series.duplicate()
	ascending.sort()
	if ascending.is_empty() or (ascending[0]<=0. and not allow_zero) or not is_finite(ascending.back()):
		return [] # An unavailable GPU timer is never reported as zero cost.
	return [ascending[ceili(.50*ascending.size())-1],ascending[ceili(.95*ascending.size())-1]]


func _sample(label: String, eye: Vector3, target: Vector3) -> void:
	_pose(eye,target)
	for frame in WARM:
		if staging:
			await physics_frame
		else:
			await RenderingServer.frame_post_draw
	if not _check_camera(label,eye,target):
		return
	if staging:
		print("GHOST_PERF_POSE ",label," ",app.player.camera.global_position)
		rows.append(label)
		return
	var rid := root.get_viewport_rid()
	var raw := {"frame_ms":[],"render_cpu_ms":[],"setup_cpu_ms":[],"render_gpu_ms":[],"visible":[],"visible_prim":[],"shadow":[],"total":[],"total_prim":[]}
	var previous := Time.get_ticks_usec()
	for frame in SAMPLES:
		await RenderingServer.frame_post_draw
		var stamp := Time.get_ticks_usec()
		raw.frame_ms.append((stamp-previous)*.001)
		previous = stamp
		# Timers may be asynchronously delayed; aggregate within each warmed view.
		# CPU/GPU intervals overlap. CPU renderer is not whole-game CPU time.
		raw.render_cpu_ms.append(RenderingServer.viewport_get_measured_render_time_cpu(rid))
		raw.setup_cpu_ms.append(RenderingServer.get_frame_setup_time_cpu())
		raw.render_gpu_ms.append(RenderingServer.viewport_get_measured_render_time_gpu(rid))
		raw.visible.append(root.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME))
		raw.visible_prim.append(root.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME))
		raw.shadow.append(root.get_render_info(Viewport.RENDER_INFO_TYPE_SHADOW,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME))
		raw.total.append(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME))
		raw.total_prim.append(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
	_check_camera(label,eye,target)
	var stats := {}
	for key in raw:
		stats[key] = _percentiles(raw[key],key=="shadow")
	for required in ["frame_ms","visible","visible_prim","total","total_prim"]:
		_require(not stats[required].is_empty(),label+"/"+required)
	print("GHOST_PERF_CASE ",label," p50_p95=",JSON.stringify(stats))
	rows.append({"id":label,"eye":str(eye),"actual":str(app.player.camera.global_position),"target":str(target),"p50_p95":stats,"raw":raw})

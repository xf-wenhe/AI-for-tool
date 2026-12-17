extends "res://tests/ghost_station_performance.gd"
## Two-point, counterbalanced A/B/C. Never changes project preferences.
## 720 is the default reference; the 1080 scale85 arm retains both 2x AA and
## lamp shadows. The existing performance option at 0.8 also simplifies world effects.
## Two blocks of 60 samples per cell, each preceded by 20 rendered warmup frames.
## Screenshot readback, telemetry storage and extra optical rays are outside sampling.
const Flow := preload("res://scripts/ghost_station_flow.gd")
const VIEWS := ["missing","relay"]
const TREATMENTS := ["default","performance","scale85"]
var sweep := false
var repeated := []
var hud := {}
var initial_rows := {}
var shots := {}


func _run() -> void:
	sweep = root.size==SIZES[2] or DisplayServer.get_name()=="headless"
	if not _allowed() or (not staging and root.size==SIZES[0]):
		printerr("GHOST_AB_REFUSED")
		quit(2)
		return
	app = load("res://Main.tscn").instantiate()
	app.isolated = true
	root.add_child(app)
	profile = app.storage.directory
	if not _require(app.isolated and profile.begins_with("user://qa/session_%d_"%OS.get_process_id()) and _files().is_empty(),"fresh isolated profile"):
		await app._drain_audio()
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(profile))
	var started := Time.get_ticks_msec()
	if _require(_seed(),"earned QA archive"):
		var baseline := _files()
		var settings: Dictionary = app.options.duplicate(true)
		if not staging:
			print("GHOST_AB_DEVICE ",RenderingServer.get_video_adapter_name()," ",RenderingServer.get_video_adapter_api_version(),
				" target=",root.size," cap=",Engine.max_fps," vsync=",DisplayServer.window_get_vsync_mode())
			await RenderingServer.frame_post_draw
		await _scene()
		app._home()
		_require(not app.session and not app.ghost_station and app.options==settings and app.mode==app.HOME and baseline==_files(),"profile or session leak")
	await app._drain_audio()
	var groups := 6 if sweep else 2
	_require(repeated.size()==2*groups and (staging or shots.size()==groups) and rows.is_empty(),"incomplete arms")
	if errors==0 and not staging:
		_write(groups)
	if errors==0:
		print("GHOST_AB_","STAGE_OK" if staging else "OK"," groups=",groups," blocks=",repeated.size()," shots=",shots.size(),
			" measured=",0 if staging else repeated.size()*SAMPLES," elapsed_s=",(Time.get_ticks_msec()-started)*.001)
	quit(0 if errors==0 else 1)


func _write(groups: int) -> void:
	var summary := {}
	for item in repeated:
		var key: String = item.id
		if not summary.has(key):
			summary[key] = item.raw.duplicate(true)
		else:
			for metric in item.raw:
				summary[key][metric].append_array(item.raw[metric])
	_require(summary.size()==groups,"pooled groups")
	for key in summary:
		for metric in summary[key]:
			var values: Array = summary[key][metric]
			_require(values.size()==2*SAMPLES,"pooled samples")
			summary[key][metric] = _percentiles(values,metric=="shadow")
		print("GHOST_AB_GROUP ",key," p50_p95=",JSON.stringify(summary[key]))
	var output := FileAccess.open(profile+"ghost_ab.json",FileAccess.WRITE)
	if _require(output!=null,"raw file"):
		output.store_string(JSON.stringify({"adapter":RenderingServer.get_video_adapter_name(),"api":RenderingServer.get_video_adapter_api_version(),
			"engine":Engine.get_version_info().string,"cap":Engine.max_fps,"window":str(root.size),"warm":WARM,
			"samples":SAMPLES,"blocks":repeated,"summary":summary,"hud":hud,"optics":initial_rows,"screens":shots}))
		output.close()


func _check_data(label: String) -> void:
	if initial_rows.is_empty():
		initial_rows = app.mission_status.readings.duplicate(true)
	var reading: Dictionary = app.mission_status.readings
	_require(reading.size()==4 and reading==initial_rows,"four original readings")
	var omit: Array[RID] = [app.player.get_rid()]
	for site in Station.SITES:
		var optical: Dictionary = app.mission.room.survey(app.world,site,omit)
		_require(Flow.valid_reading(optical) and optical==reading[site],"optical mismatch "+site)
	_require(reading.ghost_east.reflection==["雾环","主灯"],"unexpected shift")
	app.player.scan()
	var gauge = app.ui.gauge
	var stamped := [str(gauge.size),gauge.chapter,gauge.objective,gauge.prompt,app.player.target_id]
	if not hud.has(label):
		hud[label] = stamped
	_require(hud[label]==stamped and gauge.is_visible_in_tree() and gauge.chapter.contains("空站群") and gauge.objective!="","HUD drift "+label)
	if label=="missing":
		_require(app.player.target_id=="ghost_east" and gauge.prompt.begins_with("[ E ]"),"east ruler target")
	else:
		_require(app.mission.room.at_hub(app.player.global_position),"relay platform")


func _image(key: String) -> void:
	# Game-owned viewport only. No readback is part of the timed intervals.
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	if not _require(image!=null and not image.is_empty() and image.get_size()==root.size,"native output size"):
		return
	var lit := 0
	var bright := 0
	for y in 24:
		for x in 40:
			var luma := image.get_pixel(int((x+.5)*root.size.x/40.),int((y+.5)*root.size.y/24.)).get_luminance()
			if luma>.08:
				lit+=1
			if luma>.50:
				bright+=1
	_require(lit>160 and bright>=2,"dark frame "+key)
	var name := key+".png"
	# The hidden launcher already verified and redirected APPDATA to a fresh
	# build/qa-ghost-perf-* tree; keep stills wholly outside the save directory.
	var path := OS.get_environment("APPDATA").path_join("viewport")+"/"
	if not _require(path.replace("\\","/").to_lower().begins_with(ProjectSettings.globalize_path("res://build/qa-ghost-perf-ab-").replace("\\","/").to_lower()),"private QA root"):
		return
	_require(DirAccess.make_dir_recursive_absolute(path)==OK and image.save_png(path+name)==OK,"write viewport")
	shots[key] = {"file":name,"sha":FileAccess.get_sha256(path+name),"lit":lit,"bright":bright}
	print("GHOST_AB_SHOT ",key," ",str(root.size)," lit=",lit," bright=",bright)


func _sample(label: String, eye: Vector3, target: Vector3) -> void:
	if label not in VIEWS:
		return
	# Drop the ephemeral 5.6s "last simulated visit" banner and subtitle from
	# stacking four fixture reads. Leave the real HUD, compass and prompts active.
	app.ui.notice("",0.)
	app.ui.subtitle("",0.)
	var arms := ["default"]
	if sweep:
		arms = TREATMENTS.duplicate()
		if label=="relay":
			arms = ["scale85","default","performance"]
	for pass_ in 2:
		if pass_:
			arms.reverse()
		for arm in arms:
			var economical: bool = arm=="performance"
			var scale := .8 if economical else (.85 if arm=="scale85" else 1.)
			app.options.performance = economical
			app._apply()
			if arm=="scale85":
				root.scaling_3d_scale = scale
			var key: String = label+"-"+arm
			_require(is_equal_approx(root.scaling_3d_scale,scale) and app.player.torch.shadow_enabled!=economical and
				root.msaa_3d==(Viewport.MSAA_DISABLED if economical else Viewport.MSAA_2X),"tier "+key)
			await super._sample(key,eye,target)
			if rows.is_empty():
				return
			_check_data(label)
			var item = rows.pop_back()
			if not staging:
				item["pass"] = pass_
				item["scale"] = scale
				item["economy"] = economical
				item["msaa"] = root.msaa_3d
				item["shadow"] = app.player.torch.shadow_enabled
				if pass_==1:
					await _image(key)
			repeated.append(item)

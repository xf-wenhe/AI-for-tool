extends SceneTree
## Controller-level Watch checks, no gameplay transform edits after initial setup.
## --headless --audio-driver Dummy --fixed-fps 30 --script res://tests/stalker_watch_input.gd
## Add "-- routes" to also simulate all 85 unmodified patrol anchors.
const Player := preload("res://scripts/player.gd")
const Watch := preload("res://scripts/stalker_watch.gd")
const World := preload("res://scripts/world.gd")
var actor: Watch
var player: Player
var cues: Array[String] = []
var hints: Array[String] = []
var checks := 0
var failed := 0
var captures := 0
var strides := 0
var anchors := 0
var chapter := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, note: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("WATCH LIVE FAIL ",chapter," ",note," player=",player.position," actor=",actor.position,
			" ",actor.status()," ",actor.watch_status()," cues=",cues," hints=",hints)


func _key(code: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = down
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _ticks(frames: int) -> void:
	for i in frames:
		await physics_frame


func _run() -> void:
	if DisplayServer.get_name() != "headless":
		quit(2)
		return
	Player.install_inputs()
	var routes := "routes" in OS.get_cmdline_user_args()
	for index in 5:
		if index == 0 and not routes:
			continue
		chapter = index
		var world := World.new()
		root.add_child(world)
		var data := world.build(index,{})
		world.configure({"reduced_motion":true})
		player = Player.new()
		actor = Watch.new()
		root.add_child(player)
		root.add_child(actor)
		player.set_physics_process(false)
		actor.set_physics_process(false)
		actor.configure({"deep_watch":true,"subtitles":chapter in [1,2],"imitations":false,
			"reduced_motion":true,"high_contrast":true})
		actor.cue.connect(func(event): cues.append(event))
		actor.watch_note.connect(func(line): hints.append(line))
		actor.caught.connect(func(): captures += 1)
		player.footstep.connect(func(weight):
			if weight > .8:
				strides += 1)
		await _ticks(2)
		captures = 0
		cues.clear()
		hints.clear()
		strides = 0
		if routes:
			_route(data)
		if chapter in [1,3]:
			await _footsteps()
		elif chapter in [2,4]:
			await _torch()
		if routes and chapter == 4:
			_check(anchors == 85,"all original patrol vertices")
		actor.free()
		player.free()
		world.free()
		await _ticks(2)
	print("WATCH LIVE checks=",checks," anchors=",anchors," errors=",failed)
	quit(0 if failed == 0 else 1)


func _route(data: Dictionary) -> void:
	player.place(data.spawn,0.0)
	player.set_cover(true)
	actor.setup(player,data.patrol,chapter)
	actor.sync_state({"completed":["dock_radio"]})
	var seen := {}
	var blocked := false
	var longest := 0.0
	for i in 22000:
		var next := actor._index
		actor._physics_process(1./60.)
		longest = maxf(longest,actor._stalled)
		if actor._index != next:
			if actor.position.distance_to(data.patrol[next]) > .08:
				blocked = true
				break
			seen[next] = true
		if seen.size() == data.patrol.size():
			break
	_check(not blocked and seen.size() == data.patrol.size() and longest < .1,"patrol loop on shipped collision")
	_check(captures == 0 and cues.is_empty() and hints.is_empty(),"no false detection on patrol")
	anchors += seen.size()
	print("WATCH patrol chapter=",chapter," anchors=",seen.size()," max_stall=",longest)
	player.set_cover(false)


func _stage(origin: Vector3, patrol: Array, direction: Key, lit: bool) -> void:
	player.place(origin,0.0)
	player.set_beam(lit,false)
	actor.setup(player,patrol,chapter)
	player.set_physics_process(true)
	actor.set_physics_process(true)
	await _ticks(10)
	_key(direction,true)
	await _ticks(74)
	_key(direction,false)
	await _ticks(314)
	_check(player.is_on_floor() and player.position.distance_to(origin) > 4.0,"walk out of protected spawn")
	_check(actor.status().grace <= 0.0 and captures == 0,"ready with legitimate grace protection")


func _footsteps() -> void:
	var clinic := chapter == 1
	var x := 4.0 if clinic else -14.0
	var origin := Vector3(x,.04,1.05 if clinic else 2.05)
	await _stage(origin,[Vector3(x,0,-16),Vector3(x,0,14)],KEY_S,false)
	_key(KEY_SHIFT,true)
	_key(KEY_S,true)
	for i in 90:
		if strides >= 3:
			break
		await physics_frame
	_key(KEY_S,false)
	_key(KEY_SHIFT,false)
	_key(KEY_C,true)
	_key(KEY_W,true)
	var guess := Vector3.INF
	var pivot := player.position
	var furthest := pivot.z
	for i in 88:
		await physics_frame
		var current: Vector3 = actor.watch_status().projection
		if current.is_finite() and not guess.is_finite():
			guess = current
		furthest = maxf(furthest,player.position.z)
	_key(KEY_W,false)
	_key(KEY_C,false)
	_check(strides == 3 and guess.is_finite(),"three sprint inputs trigger one prediction")
	_check(player.position.z < pivot.z - 1.55 and guess.z > furthest + .5,"crouch and reverse leaves a wrong destination")
	_check(not actor.status().visible and "listen" in cues and captures == 0,"audible, not an unavoidable capture")
	_check((hints == [Watch.STEP_HINT] if clinic else hints.is_empty()),"conditional cadence hint")
	print("WATCH footsteps chapter=",chapter," turn=",pivot," guess=",guess," finish=",player.position)


func _torch() -> void:
	var archive := chapter == 2
	if archive:
		await _stage(Vector3(9,.04,4.8),[Vector3(9,0,25),Vector3(9,0,-21.6)],KEY_W,true)
	else:
		await _stage(Vector3(6.2,.04,14.2),[Vector3(-16,0,14.2),Vector3(14,0,14.2)],KEY_D,true)
	for i in 140:
		if actor.status().mode == "warning":
			break
		await physics_frame
	_check(actor.status().mode == "warning" and player.light_on,"sustained light is seen")
	var remembered := (player.position - actor.position).normalized()
	_key(KEY_F,true)
	_key(KEY_C,true)
	_key(KEY_W if archive else KEY_D,true)
	await _ticks(2)
	_key(KEY_F,false)
	await _ticks(68)
	_key(KEY_W if archive else KEY_D,false)
	_key(KEY_D if archive else KEY_S,true)
	await _ticks(97)
	_key(KEY_D if archive else KEY_S,false)
	var second := false
	var aligned := false
	for i in 300:
		await physics_frame
		if actor.watch_status().second_look:
			second = true
			aligned = aligned or remembered.dot(-actor.global_basis.z) > .995
		if actor.status().mode == "disengage":
			break
	_key(KEY_C,false)
	_check(not player.light_on and second and aligned,"crouch and extinguish, stale second look")
	_check(cues == ["listen","chase","lost"] and captures == 0,"light-off escape without locker, real retreat")
	_check((hints == [Watch.LAMP_HINT] if archive else hints.is_empty()),"conditional lamp hint")
	print("WATCH light chapter=",chapter," second=",second," recalled=",aligned," finish=",player.position," cues=",cues)

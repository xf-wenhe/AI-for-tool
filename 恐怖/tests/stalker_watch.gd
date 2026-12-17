extends SceneTree
## Standalone opt-in difficulty checks. No save system, desktop or microphone.
## --headless --audio-driver Dummy --fixed-fps 60 --script res://tests/stalker_watch.gd
const Standard := preload("res://scripts/stalker.gd")
const Watch := preload("res://scripts/stalker_watch.gd")
const Trace := preload("res://scripts/stalker_watch_trace.gd")
const Player := preload("res://scripts/player.gd")
const LOOP := [Vector3.ZERO,Vector3(0,0,-24),Vector3(11,0,-24),Vector3(11,0,0)]
const STEP := 1.0/60
var player: Player
var base: Standard
var watch: Watch
var notes: Array[String] = []
var cues: Array[String] = []
var ordinary_cues: Array[String] = []
var checks := 0
var failures := 0
var compared := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, reason: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("WATCH FAIL ",reason," ",watch.status()," ",watch.watch_status())


func _piece(at: Vector3, size: Vector3) -> StaticBody3D:
	var body := StaticBody3D.new()
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	collision.shape = shape
	body.add_child(collision)
	body.position = at
	root.add_child(body)
	return body


func _run() -> void:
	Player.install_inputs()
	_piece(Vector3(0,-.2,0),Vector3(100,.4,100))
	player = Player.new()
	base = Standard.new()
	watch = Watch.new()
	for node in [player,base,watch]:
		root.add_child(node)
		node.set_physics_process(false)
	base.cue.connect(func(event): ordinary_cues.append(event))
	watch.cue.connect(func(event): cues.append(event))
	watch.watch_note.connect(func(line): notes.append(line))
	await physics_frame
	await physics_frame
	_trace_checks()
	_arc_checks()
	for options in [{},{"deep_watch":false},{"deep_watch":"true"},{"deep_watch":true,"story_mode":true}]:
		for chapter in 5:
			_parity(chapter,options)
	_parity(0,{"deep_watch":true})
	for chapter in [1,3]:
		_stride_checks(chapter)
	for chapter in [2,4]:
		_lamp_checks(chapter)
	_corner_checks()
	await _block_checks()
	print("WATCH TEST checks=",checks," parity_frames=",compared," failures=",failures)
	quit(0 if failures == 0 else 1)


func _trace_checks() -> void:
	var sensor := Trace.new()
	for hz: int in [30,60,120]:
		sensor.clear()
		var dt := 1.0/hz
		for i in 3:
			for j in roundi(.31*hz):
				sensor.advance(dt)
			sensor.hear_step(Vector3(1.86*i,0,0))
		var point := sensor.take_prediction(Vector3(3.72,0,0))
		_check(point.is_equal_approx(Vector3(5.58,0,0)),"learn cadence at %s Hz" % hz)
		_check(not sensor.take_prediction(Vector3(3.72,0,0)).is_finite(),"consume prediction once")
		for i in roundi(.53*hz):
			sensor.watch_lamp(dt,true,Vector3.FORWARD)
			sensor.advance(dt)
		_check(sensor.take_bearing() == Vector3.FORWARD,"visible lamp only at %s Hz" % hz)
	for variant in ["late","stutter","opposite","sidestep","vertical","expired","oversize"]:
		sensor.clear()
		sensor.hear_step(Vector3.ZERO)
		sensor.advance(.30)
		sensor.hear_step(Vector3(1.8,0,0))
		sensor.advance(.52 if variant=="late" else .08 if variant=="stutter" else .3)
		var end := Vector3(3.6,0,0)
		match variant:
			"opposite": end.x = 0.0
			"sidestep": end = Vector3(1.8,0,1.8)
			"vertical": end.y = .75
			"oversize": end.x = 6.0
		sensor.hear_step(end)
		if variant == "expired":
			sensor.advance(.81)
		_check(not sensor.take_prediction(end).is_finite(),"reject %s step" % variant)
	sensor.clear()
	sensor.watch_lamp(.22,true,Vector3.LEFT)
	sensor.watch_lamp(.15,false,Vector3.ZERO)
	sensor.watch_lamp(.31,true,Vector3.RIGHT)
	_check(sensor.take_bearing().is_zero_approx(),"interrupted lamp does not accumulate")
	sensor.watch_lamp(.6,true,Vector3.RIGHT)
	sensor.watch_lamp(.3,true,Vector3.ZERO)
	_check(sensor.take_bearing().is_zero_approx(),"visibly dark cancels retained glint")
	sensor.watch_lamp(.6,true,Vector3.LEFT)
	sensor.advance(4.0)
	_check(sensor.take_bearing().is_zero_approx(),"forgotten bearing expires")


func _start(chapter: int, options: Dictionary = {"deep_watch":true}, both := false) -> void:
	player.set_cover(false)
	player.place(Vector3(0,0,21),0)
	player.set_beam(false,false)
	player.crouched = false
	watch.configure(options)
	watch.setup(player, LOOP, chapter)
	if both:
		base.configure(options)
		base.setup(player, LOOP, chapter)
	if chapter == 0:
		watch.sync_state({"completed":["dock_radio"]})
		if both:
			base.sync_state({"completed":["dock_radio"]})
	ordinary_cues.clear()
	cues.clear()
	notes.clear()
	if not both:
		for i in 402:
			watch._physics_process(STEP)
		watch.position = Vector3.ZERO
		watch.rotation.y = 0.0


func _parity(chapter: int, options: Dictionary) -> void:
	_start(chapter,options,true)
	var same := true
	for i in 1050:
		if i == 400:
			player.position = watch.position - watch.global_basis.z * 4.5
			player.noise = .43
			player.set_beam(true)
		if i in [416,441,466]:
			player.footstep.emit(.43)
		if i == 509:
			player.set_cover(true)
		if i == 897:
			player.set_cover(false)
		base._physics_process(STEP)
		watch._physics_process(STEP)
		compared += 1
		if base.transform != watch.transform or base.status() != watch.status() or cues != ordinary_cues:
			same = false
			break
	_check(same and notes.is_empty(),"default/story parity ch=%s options=%s" % [chapter,options])
	_check(watch.watch_hint().is_empty(),"no inactive challenge hints")


func _strides(z := 14.0) -> void:
	player.noise = 1.0
	for i in 3:
		player.position = Vector3((i-1)*1.86,0,z)
		player.footstep.emit(1.0)
		watch._physics_process(STEP)
		if i != 2:
			for j in 16:
				watch._physics_process(STEP)
	player.noise = 0.0
	watch._physics_process(STEP)


func _stride_checks(chapter: int) -> void:
	_start(chapter)
	_strides()
	var expected := Vector3(3.72,0,14)
	_check(watch.watch_status().projection.is_equal_approx(expected),"one stride beyond last sound")
	_check(watch.status().memory.is_equal_approx(Vector3(1.86,0,14)),"guess does not rewrite real memory")
	_check(notes == [Watch.STEP_HINT] and cues == ["listen"],"one hint; no false warning")
	var pre := watch.position
	player.position = Vector3(-21,0,7)
	for frame in 24:
		watch._physics_process(STEP)
	_check(watch.watch_status().projection.is_equal_approx(expected) and watch.position.x > pre.x,
		"opposite escape leaves a stale, wrong heading")
	_check(not watch.status().visible and not watch.status().heard,"unseen direction change not sensed")
	watch.configure({"deep_watch":true,"story_mode":true})
	_check(not watch.watch_status().active and not watch.watch_status().projection.is_finite(),"live story clears stale route")
	_start(chapter,{"deep_watch":true,"imitations":false,"subtitles":false})
	_strides()
	_check(notes.is_empty() and watch.watch_status().projection.is_finite(),"caption off; mimic off; gameplay independent")
	player.set_cover(true)
	watch._physics_process(STEP)
	_check(not watch.watch_status().projection.is_finite(),"cover breaks extra pursuit")
	_start(chapter)
	_strides()
	watch.alert(Vector3(-7,0,11))
	_check(not watch.watch_status().projection.is_finite(),"real alarm supersedes prediction")
	_start(chapter)
	_strides()
	watch.reset_patrol()
	_check(not watch.watch_status().projection.is_finite() and watch.status().grace == 6.5,"reset clears prediction and restores grace")
	if chapter == 3:
		_start(chapter)
		watch.sync_state({"machinery":true,"cooled":true})
		_strides()
		_check(not watch.watch_status().projection.is_finite() and cues.is_empty(),"respect cooled pump sound cover")


func _lamp_checks(chapter: int) -> void:
	_start(chapter)
	player.position = Vector3(0,0,-13)
	player.set_beam(true,false)
	for frame in 120:
		watch._physics_process(STEP)
		if watch.status().mode=="warning":
			break
	_check(watch.status().mode=="warning","sustained exposed torch gets normal warning")
	var hold := watch.position
	player.set_beam(false,false)
	player.position = Vector3(25,0,12)
	for frame in 110:
		watch._physics_process(STEP)
		if watch.status().mode=="search":
			break
	_check(watch.status().mode=="search" and watch.position == hold,"lost sight during warning prevents pursuit")
	_check(watch.watch_status().bearing.is_equal_approx(Vector3.FORWARD),"only last visible light direction retained")
	var duration := 0
	var looked := false
	while watch.status().mode=="search" and duration < 450:
		watch._physics_process(STEP)
		duration += 1
		if watch.watch_status().second_look and watch.status().elapsed > 3.05 and watch.status().elapsed < 3.46:
			looked = -watch.global_basis.z.dot(Vector3.FORWARD) > 0.995
	_check(looked and notes == [Watch.LAMP_HINT],"single second look, away from actual player")
	_check(absf(duration * STEP - (4.4 + .36 * chapter)) < .03,"no extra waiting in search")
	_check(cues == ["listen","chase","lost"] and watch.status().mode=="disengage","truthful retreat signal")
	_check(not watch.watch_status().second_look and watch.watch_status().bearing == Vector3.ZERO,"fresh search does not inherit glint")
	_start(chapter,{"deep_watch":true,"subtitles":false,"imitations":false})
	player.position = Vector3(0,0,-8)
	player.set_beam(true,false)
	for frame in 33:
		watch._physics_process(STEP)
	player.set_beam(false,false)
	for frame in 20:
		watch._physics_process(STEP)
	player.set_cover(true)
	for frame in 540:
		watch._physics_process(STEP)
	_check(cues == ["listen","chase","lost"] and notes.is_empty(),"disabled imitations + subtitles during cover")


func _block_checks() -> void:
	_start(1)
	var barrier := _piece(Vector3(0,1.3,3.6),Vector3(35,2.6,.2))
	await physics_frame
	await physics_frame
	_strides(6.0)
	_check(not watch.watch_status().projection.is_finite() and not watch.status().visible,"muffled sound cannot teach direction")
	barrier.free()
	_start(1)
	var gate := _piece(Vector3(2.93,1.3,14),Vector3(.22,2.6,3))
	await physics_frame
	await physics_frame
	_strides()
	_check(not watch.watch_status().projection.is_finite(),"projection cannot cross a closed gate")
	gate.free()

func _arc_checks() -> void:
	var peak := 0.0
	var samples := 0
	for fps: int in [30,60,120]:
		var dt := 1.0 / fps
		for entry: float in [-PI + .00002,0.0,PI - .00002]:
			for degrees: float in [-180.,-179.999,-130.,-110.,-100.,0.,110.,120.,140.,150.,179.999,180.]:
				var target := entry + deg_to_rad(degrees)
				var direction := Vector3(-sin(target),0,-cos(target))
				var duration := 5.12
				var arc := Trace.ReturnArc.new(entry,direction,duration)
				var previous := entry
				var valid := true
				var distance := 0.0
				var t := 1.9
				while t < duration:
					t += dt
					var current := entry + sin((t-1.9)*1.68) * 1.48
					if t >= Trace.ReturnArc.TURN_AT and t < arc.rejoin:
						current = arc.yaw(t)
					if t > 3.44 and t < 3.57:
						valid = valid and absf(angle_difference(current,target)) < .00005
					var rate := absf(angle_difference(previous,current)) / dt
					peak = maxf(peak,rate)
					valid = valid and rate <= Trace.ReturnArc.PEAK_RATE + .0001
					samples += 1
					previous = current
				var first := arc.yaw(Trace.ReturnArc.TURN_AT)
				var sign_ := 0.0
				for tick in 150:
					var point := arc.yaw(Trace.ReturnArc.TURN_AT + (tick+1) * .01)
					var change := angle_difference(first,point)
					distance += absf(change)
					if absf(change) > .00001:
						if sign_ != 0.0 and signf(change) != sign_:
							valid = false
						sign_ = signf(change)
					first = point
				valid = valid and distance <= PI+.0001
				_check(valid,"one monotone arc across +/-PI at %s fps target %s" % [fps,degrees])
		for interrupted in [false,true]:
			var trace := Trace.new()
			for gap: float in [.28,.28,.41 if interrupted else .28]:
				for i in roundi(gap*fps):
					trace.advance(dt)
				trace.hear_step(Vector3(trace._elapsed * 4.,0,0))
			_check(trace.take_prediction(Vector3(trace._elapsed * 4.,0,0)).is_finite() != interrupted,
				"irregular tempo cannot count as a third matching stride at %s fps" % fps)
	print("WATCH ARC samples=",samples," peak_rad_per_sec=",snappedf(peak,.0001))


func _corner_checks() -> void:
	for switch in ["none","story","cover","reload"]:
		_start(2)
		player.position = Vector3(30,0,15)
		watch.rotation.y = PI-.001
		var angle := watch.rotation.y + deg_to_rad(150.)
		watch._trace.watch_lamp(.57,true,Vector3(-sin(angle),0,-cos(angle)))
		watch._last = watch.position
		watch._set_mode(Standard.Mode.SEARCH)
		var peak := 0.0
		for i in 306:
			if i == 195:
				match switch:
					"story": watch.configure({"deep_watch":true,"story_mode":true})
					"cover": player.set_cover(true)
					"reload":
						watch.reset_patrol()
						break
			if i == 202 and switch == "story":
				watch.configure({"deep_watch":true,"story_mode":false})
			var old := watch.rotation.y
			watch._physics_process(STEP)
			peak = maxf(peak,absf(angle_difference(old,watch.rotation.y)) / STEP)
			if switch == "reload" and i >= 195:
				break
		_check(peak < 2.49 and notes.size() == 1 and not watch.watch_status().second_look,
			"150-degree real actor turn remains bounded when %s" % switch)
		_check(watch._arc == null and watch.watch_status().bearing.is_zero_approx(),"clear frozen arc after %s" % switch)

extends RefCounted
## 北塔倒影 / The Returning Light.
## The abandoned southern platform returns a delayed lamp, never a waypoint.
## Samples ONLY this scene's Keeper position, in-game lamp and crouch state.
## No audio, images, device permissions, saves or outside input.
const Keeper := preload("res://scripts/player.gd")
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const DELAY := 1.7
const INTERVAL := 1.0 / 30.0
const LIMIT := 56
const DECK := 38.39
const BULB := Vector3(0.295,0.295,0.141)
const STILL_AT := Vector3(-13,DECK,26.45)

var figure: Node3D
var lamp: MeshInstance3D
var nameplate: Label3D
var delayed := Vector4.ZERO
var sampled := 0
var _times := PackedFloat64Array()
var _poses := PackedVector4Array()
var _time := 0.0
var _interval := 0.0
var _read := 0
var _write := 0
var _low := 0.0
var _brightness := 0.0
var _traveled := 0.0
var _legs: Array[Node3D] = []
var _upper: Node3D
var _still := false
var _running := false
var _actor: Keeper
var _contacts: Array[Vector2] = []
var _shoe: MeshInstance3D
var _sole := 0.0
var _side := 1.0
var echoes := 0


func _init(w) -> void:
	_times.resize(LIMIT)
	_poses.resize(LIMIT)
	_stage(w)
	_coat(w)
	configure(false)


func configure(reduced: bool) -> void:
	if _still==reduced and _running:
		return
	_still = reduced
	_reset()
	nameplate.text = "留影   /   静帧" if _still else "回光慢了   1.7  秒"
	if _still:
		figure.position = STILL_AT
		figure.visible = true
		lamp.scale = BULB*0.74
		lamp.visible = true


func _reset() -> void:
	sampled = 0
	_read = 0
	_write = 0
	_time = 0.0
	_interval = INTERVAL
	_running = false
	_traveled = 0.0
	_low = 0.0
	_brightness = 0.0
	figure.visible = false
	_contacts.clear()
	_sole = 0.0
	_side = 1.0
	_shoe.visible = false
	echoes = 0
	_upper.position.y = 0.0
	for foot in _legs:
		foot.rotation.x = 0.0
		foot.scale.y = 1.0
		foot.position.y = 0.83
	delayed = Vector4.ZERO


func footstep(weight: float) -> void:
	if _running and not _still and _contacts.size()<12:
		_contacts.append(Vector2(_time,clampf(weight,0.1,1.0)))


func watch(host: Node,dt: float) -> void:
	if _still:
		return
	if not is_instance_valid(_actor):
		_actor = host.get_node_or_null("Keeper") as Keeper
		if not _actor:
			return
		if not _actor.footstep.is_connected(footstep):
			_actor.footstep.connect(footstep)
	tick(dt,_actor.global_position,_actor.light_on,_actor.crouched)


func tick(dt: float,where: Vector3,lit: bool,low: bool) -> void:
	if _still:
		return
	if where.y<29.5:
		if _running:
			_reset()
		return
	_running = true
	_time += clampf(dt,0.,0.25)
	_interval += dt
	if _interval>=INTERVAL or sampled==0:
		_interval = fposmod(_interval, INTERVAL)
		_times[_write] = _time
		_poses[_write] = Vector4(where.x,where.z,1.0 if lit else 0.0,1.0 if low else 0.0)
		_write = (_write+1)%LIMIT
		if sampled<LIMIT:
			sampled += 1
		else:
			_read = (_read+1)%LIMIT
	var due := _time-DELAY
	if sampled<2 or _times[_read]>due:
		return
	while sampled>=3 and _times[(_read+1)%LIMIT]<=due:
		_read = (_read+1)%LIMIT
		sampled-=1
	var second := (_read+1)%LIMIT
	var alpha := clampf((due-_times[_read])/maxf(0.001,_times[second]-_times[_read]),0.,1.)
	delayed = _poses[_read].lerp(_poses[second],alpha)
	# Narrow the upstream Z distance to the width of the harbour catwalk.
	# Along X the keeper can compare their movement one-for-one at the rail.
	var next := Vector3(clampf(delayed.x,-17.86,2.48),DECK,
			clampf(26.47+(12.3-delayed.y)*0.36,25.75,33.87))
	var stride := 0.0
	if figure.visible:
		stride = minf(0.24,figure.position.distance_to(next))
		_traveled+=stride
	figure.position = next
	figure.visible = true
	_low = move_toward(_low,delayed.w,dt*3.17)
	var step := sin(_traveled*3.74)*minf(1.0,stride/maxf(0.001,dt*1.3))
	_upper.position.y = -0.55*_low+0.039*absf(step)
	for i in 2:
		var leg := _legs[i]
		leg.rotation.x = step*(0.43 if i==0 else -0.43)
		leg.scale.y = 1.0-_low*0.604
		leg.position.y = 0.83*leg.scale.y
	# Each delayed physical foot contact disturbs a shallow patch of water.
	# The little smear is unlit; illumination only comes from the fixed landing.
	while not _contacts.is_empty() and _contacts[0].x <= due:
		var contact: Vector2 = _contacts.pop_front()
		echoes+=1
		_side=-_side
		_sole=0.18+contact.y*0.11
		_shoe.position=next+Vector3(0.156*_side,0.054,-0.014)
	_sole=maxf(0.0,_sole-dt)
	_shoe.visible=_sole>0.0
	if _shoe.visible:
		_shoe.scale=Vector3(0.32+_sole,0.059,0.65+_sole)
	# Fade the small return lamp, never flash a screen-sized light.
	_brightness = move_toward(_brightness,delayed.z,dt*2.2)
	lamp.visible = _brightness>0.04
	lamp.scale = BULB*maxf(0.02,_brightness)


func _coat(w) -> void:
	figure = Node3D.new()
	figure.name = "DelayedReflection"
	w.add_child(figure)
	figure.position = STILL_AT
	_upper = Node3D.new()
	figure.add_child(_upper)
	for sign in [-1,1]:
		var leg := Node3D.new()
		figure.add_child(leg)
		leg.position = Vector3(sign*0.156,0.83,0)
		_legs.append(leg)
		w.scenery_mesh(leg,"box",Vector3(0,-0.369,0),Vector3(0.225,0.748,0.259),"rubber")
		w.scenery_mesh(leg,"box",Vector3(0,-0.731,-0.068),Vector3(0.24,0.188,0.393),"black")
		w.scenery_mesh(_upper,"ball",Vector3(sign*0.359,1.227,-0.036),Vector3(0.247,0.746,0.33),"safety",Basis(Z,0.22*sign))
	w.scenery_mesh(_upper,"ball",Vector3(0,1.155,0),Vector3(0.819,1.158,0.61),"safety")
	w.scenery_mesh(_upper,"ball",Vector3(0,1.81,-0.015),Vector3(0.541,0.609,0.62),"safety")
	w.scenery_mesh(_upper,"ball",Vector3(0,1.795,-0.189),Vector3(0.414,0.391,0.329),"black")
	w.scenery_mesh(_upper,"box",Vector3(0,1.367,-0.265),Vector3(0.741,0.083,0.061),"paper")
	w.scenery_mesh(_upper,"ball",Vector3(-0.427,1.31,-0.317),Vector3(0.25,0.257,0.641),"rubber")
	lamp = w.scenery_mesh(_upper,"ball",Vector3(-0.428,1.316,-0.632),Vector3(0.356,0.356,0.183),"pearl")
	lamp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	lamp.visible = false
	_shoe = w.scenery_mesh(w,"ball",STILL_AT,Vector3(0.51,0.059,0.71),"tin")
	_shoe.visible = false


func _stage(w) -> void:
	# A separate, unreachable maintenance catwalk on piles south of the tower.
	# Its safety rails have no player-facing markers, station colliders or gates.
	var c := Vector3(-7.7,DECK,29.94)
	w.box(c-U*0.305,Vector3(23.34,0.607,10.921),"iron")
	w.box(c+U*3.86,Vector3(23.34,0.48,10.921),"oxblood")
	w.box(c+U*1.81+Z*5.38,Vector3(23.34,3.69,0.23),"iron")
	for x in [-18.98,-7.8,3.57]:
		for z in [24.79,35.12]:
			w.pipe(Vector3(x,-8.0,z),Vector3(x,DECK+4.42,z),0.28,"iron")
			w.ball(Vector3(x,DECK+4.44,z),Vector3(0.34,0.34,0.34),"amber")
			for level in 4:
				var foot := Vector3(x,-2.9+9.96*level,z)
				w.beam(foot,foot+U*9.96+Z*(10.33 if z<30.0 else -10.33),0.264,"iron")
	for x in [-16.35,-10.51,-4.61,1.03]:
		w.box(Vector3(x,DECK+1.72,35.196),Vector3(5.16,2.071,0.213),"amber")
		for j in 6:
			w.box(Vector3(x-2.175+0.867*j,DECK+1.72,35.063),Vector3(0.075,2.091,0.091),"iron")
		w.box(Vector3(x,DECK+3.57,26.38),Vector3(3.89,0.115,0.171),"blue")
	w.light(Vector3(-13,DECK+3.08,25.26),w.COOL,3.46,9.47)
	w.rail(Vector3(-18.91,DECK,24.82),Vector3(-16.39,DECK,24.82),"rail",false)
	w.rail(Vector3(-9.61,DECK,24.82),Vector3(3.51,DECK,24.82),"rail",false)
	w.beam(Vector3(-16.39,DECK,24.82),Vector3(-15.84,DECK+0.68,24.82),0.072,"iron")
	w.beam(Vector3(-9.61,DECK,24.82),Vector3(-10.08,DECK+0.524,24.82),0.072,"iron")
	w.box(Vector3(-13.05,37.991,16.878),Vector3(3.434,0.564,0.128),"iron")
	nameplate = w.text3("",Vector3(-13.05,38.008,16.791),0.234,PI,w.WARM)


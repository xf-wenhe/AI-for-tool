extends RefCounted
## 背潮渡船 / Against the Tide. The archive launches this separate passage,
## never a sixth main save. The wheel, observation deck and ship's machinery
## form a complete loop. Plate shutters lock on first opening until a new run.
const U := Vector3.UP
const Z := Vector3.BACK
const X := Vector3.RIGHT
const HIGH := 4.2
const HINGE_ANGLE := 1.25
const PORTS := ["west","east"]
const SILL := 10.0
const PORT := -1
const STBD := 1
var passages := {}
var notices: Array[Label3D] = []
var status: Array[Label3D] = []
var wet_layers: Dictionary = {}
var wave_lamps: Array = []
var leaves: Array[Node3D] = []
var route_lamps: Array = []
var _flat := false
var _profile := false
var _preview: Label3D
var _route: Label3D
var _first := true
var _water_memory := ""
var _motion_tween: Tween


func zone(pos: Vector3) -> String:
	if absf(pos.y)>0.64:
		return ""
	if absf(pos.x)<9.5 and pos.z>=26.0 and pos.z<=43.0:
		return "stern"
	if absf(pos.x)<8.0 or absf(pos.x)>14.0 or absf(pos.z)>SILL:
		return ""
	return "west" if pos.x<0 else "east"


func configure(reduced: bool,performance: bool) -> void:
	_flat = reduced
	_profile = performance
	if _flat and _motion_tween and _motion_tween.is_valid():
		_motion_tween.kill()
		for leaf in leaves:
			leaf.rotation.x = 0.0
	for item in wet_layers.values():
		item.material_override.set_shader_parameter("still",_flat)
		item.material_override.set_shader_parameter("simple",_profile)


func sync(w,state: Dictionary,done: Array) -> void:
	var route: String = state.get("route","")
	# Never allow changing tide, toggling a cable, or clearing a preview to
	# close a gate. Both leaves are purely visual; permanent slab underfoot.
	if (done.has("ferry_bridge") or route=="bridge") and not passages.has("ferry_bridge"):
		passages["ferry_bridge"] = true
		passages["ferry_bridge_n"] = true
		if _flat or _first:
			for leaf in leaves:
				leaf.rotation.x = 0.0
		else:
			_motion_tween = w.create_tween()
			_motion_tween.set_parallel(true)
			for leaf in leaves:
				_motion_tween.tween_property(leaf,"rotation:x",0.0,1.45).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	if done.has("ferry_wheel") or route=="wheel":
		passages["ferry_wheel"] = true
		passages["ferry_wheel_s"] = true
	if not passages.is_empty():
		passages["ferry_fore"] = true
	for id in passages:
		if not done.has(id):
			done.append(id)
	# Keep unduplicated clues here in physical space. The controls and dialog
	# remain in the mission. Never display the preferred ending or an answer.
	_first = false
	_route.text = "船首已通行" if passages.has("ferry_fore") else "放下中桥  /  或转动左侧手轮"
	var choice: String = state.get("preview","")
	_preview.text = {"":"两条线路，分别试音","voice":"靠岸  /  留声","silent":"漂流  /  静默"}.get(choice,"两条线路，分别试音")
	if choice.is_empty() and state.get("verified",false):
		_preview.text = "已核验  /  请选择航向"
	for i in 2:
		var on := bool(state.get("horn" if i==0 else "sounder",false))
		var heard := bool(state.get("seen_horn" if i==0 else "seen_sounder",false))
		var name := "扬声器" if i==0 else "水听器"
		status[i].text = name+"   "+("接通" if on else "断开")+"   /   "+("已单听" if heard else "未单听")
		status[i].modulate = w.SAFE if heard else w.WARM
		wave_lamps[i].material_override = w.material("warm" if on else "ink")
		# Seen evidence persists, but a toggle's front lamp follows the live line.
		var circuit := "ferry_horn" if i==0 else "ferry_sounder"
		while done.has(circuit):
			done.erase(circuit)
		if on:
			done.append(circuit)
	for entry in route_lamps:
		entry[1].material_override = w.material("warm" if passages.has(entry[0]) else "ink")
	var wet: String = state.get("tide","west")
	var warning := bool(state.get("warning",false))
	var key := wet+str(warning)
	if state.get("hold",false):
		key += ":hold"
	if _water_memory==key:
		return
	_water_memory = key
	for lane in PORTS:
		wet_layers[lane].visible = lane==wet
	var named := "左舷" if wet=="west" else "右舷"
	var other := "右舷" if wet=="west" else "左舷"
	for sign in notices:
		var lane: String = sign.get_meta("lane")
		if lane.is_empty():
			sign.text = named+"有浪  ·  "+other+"干燥"+("  /  潮向固定" if state.get("hold",false) else ("  /  即将换舷" if warning else ""))
		else:
			sign.text = ("有浪 · 可通行" if wet==lane else "干燥 · 可通行")+("  /  即将换舷" if warning else "")
		sign.modulate = w.WARM if warning or lane==wet else w.SAFE


func build(w) -> Dictionary:
	w.sea(Vector3(0,-2.91,0),Vector2(370,370),0.89)
	_hull(w)
	_cabin(w)
	_backsplash(w)
	_channels(w)
	_forecastle(w)
	_distance(w)
	w.location("尾舱  /  夜班线",Vector3(0,0,35),11.8)
	w.location("船尾分岔",Vector3(0,0,19),8.8)
	w.location("手轮舱口",Vector3(-6,0,-13),5.8)
	w.location("船首试音台",Vector3(0,HIGH,-39),12.0)
	for item in [[-11,"左舷雨道"],[11,"右舷雨道"],[0,"中桥"],[5.5,"手轮侧廊"]]:
		for z in [-7,0,7]:
			w.location(item[1],Vector3(item[0],0,z),4.5)
	return {"spawn":Vector3(0,0.05,38),"yaw":0.0,"patrol":[]}


func links() -> Array:
	# Coordinates correspond to dry pads, not sources behind a closed gate.
	var paths := [
		[[Vector2(0,40.45),Vector2(0,38),Vector2(0,36.04),Vector2(0,34.19),Vector2(0,28.48),Vector2(0,22),Vector2(0,14)]],
		[["ferry_voice",Vector2(0,40.45),"ferry_silent"]],
		[["ferry_phone",Vector2(0,34.19)]],
		[[Vector2(0,28.48),"ferry_bridge"]],
		[[Vector2(-11,14),Vector2(0,14),Vector2(5.5,14),Vector2(11,14)]],
		[[Vector2(-11,-12.88),"ferry_wheel",Vector2(0,-12.88),Vector2(5.5,-12.88),Vector2(11,-12.88)]],
		[[Vector2(0,14),Vector2(0,-12.88)],"ferry_bridge"],
		[[Vector2(5.5,14),Vector2(5.5,-12.88)],"ferry_wheel"],
		[[Vector2(0,-12.88),Vector2(0,-17.52)],"ferry_fore"],
		[[Vector2(-10,-17.52),Vector2(0,-17.52),Vector2(10,-17.52)]],
		[[Vector3(-10,HIGH,-35),Vector3(-6,HIGH,-35),Vector3(0,HIGH,-35),Vector3(6,HIGH,-35),Vector3(10,HIGH,-35)]],
		[[Vector3(-6,HIGH,-35),"ferry_horn"]],
		[[Vector3(6,HIGH,-35),"ferry_sounder"]]
	]
	for x in [-11,11]:
		paths.append([[Vector2(x,14),Vector2(x,-12.88)]])
	# Rejoin the guide from boathouse wing doors or after looking behind
	# the stern wheel and behind the mast; don't point through a bulkhead.
	for s in [PORT,STBD]:
		paths.append([[Vector2(11*s,14),Vector2(11.6*s,36.04),Vector2(11.6*s,44.03),Vector2(0,44.03)]])
		paths.append([[Vector2(11.6*s,36.04),Vector2(7.24*s,36.04),Vector2(0,36.04)]])
		# Nearer interior anchors on both sides of the wooden pilothouse.
		# Seating, the switch cabinet, luggage and the helm are solid.
		var helm := "ferry_voice" if s==PORT else "ferry_silent"
		paths.append([[Vector2(7.24*s,36.04),Vector2(7.24*s,40.45),Vector2(5.08*s,40.45),helm]])
		paths.append([[Vector2(5.08*s,40.45),Vector2(5.08*s,42.18)]])
		paths.append([[Vector2(7.24*s,40.45),Vector2(7.24*s,42.18)]])
		paths.append([[Vector2(7.24*s,36.04),Vector2(7.24*s,31.21)]])
		if s==STBD:
			paths.append([[Vector2(7.24,31.21),Vector2(7.24,28.48),"ferry_bridge"]])
		else:
			paths.append([[Vector2(-7.24,31.21),Vector2(-4.59,31.21),Vector2(-4.59,27.26)]])
		paths.append([[Vector3(10*s,HIGH,-35),Vector3(13.02*s,HIGH,-35),Vector3(13.02*s,HIGH,-47.17),Vector3(0,HIGH,-47.17)]])
		paths.append([[Vector3(0,HIGH,-35),Vector3(2.14*s,HIGH,-41.83),Vector3(2.14*s,HIGH,-45.69),Vector3(0,HIGH,-47.17)]])
	paths.append([[Vector2(0,40.45),Vector2(0,42.23)]])
	for x in [-10,0,10]:
		paths.append([[Vector2(x,-17.52),Vector2(x,-19),Vector3(x,HIGH,-32),Vector3(x,HIGH,-35)]])
	return paths


func _hull(w) -> void:
	# Stern, front landing and raised forecastle; no collision-free seams.
	w.slab(-14,14,10,45,0,"plank",0.59)
	w.slab(-14,14,-19,-10,0,"grate",0.56)
	w.slab(-14,14,-48,-32,HIGH,"plank",0.62)
	w.rail(Vector3(-14,0,45),Vector3(14,0,45),"bleach")
	w.rail(Vector3(-14,HIGH,-48),Vector3(14,HIGH,-48),"bleach")
	w.box(Vector3(0,-2.76,27.5),Vector3(27.98,4.51,35),"oxblood")
	w.box(Vector3(0,-0.54,-40),Vector3(27.98,8.26,16),"oxblood")
	w.box(Vector3(0,-2.42,-14.5),Vector3(27.98,4.02,9),"oxblood")
	for side in [PORT,STBD]:
		w.rail(Vector3(14*side,0,-19),Vector3(14*side,0,45),"bleach")
		w.rail(Vector3(14*side,HIGH,-48),Vector3(14*side,HIGH,-32),"bleach")
		w.rail(Vector3(3.52*side,0,-19),Vector3(7*side,0,-19),"bleach")
		w.rail(Vector3(13*side,0,-19),Vector3(14*side,0,-19),"bleach")
		w.rail(Vector3(3.52*side,HIGH,-32),Vector3(7*side,HIGH,-32),"bleach")
		w.rail(Vector3(13*side,HIGH,-32),Vector3(14*side,HIGH,-32),"bleach")
		w.ramp(Vector3(10*side,0,-19),Vector3(10*side,HIGH,-32),6.0,"grate",true)
		w.beam(Vector3(13.9*side,-0.53,-19),Vector3(13.9*side,HIGH-0.53,-32),0.42,"oxblood")
		for end in [12.5,22.3,35.1,42.33,-14.2,-37.8,-45.8]:
			var y := HIGH if end < -30 else 0.0
			var p := Vector3(side*14.17,y+0.88,end)
			w.hoop(p,X,0.58,0.096,"safety",18)
			for i in 4:
				var d := Basis(X,PI*i/2)*Z
				w.pipe(p+d*0.58-X*0.1,p+d*0.58+X*0.1,0.065,"bleach")
			w.pipe(p-U*2.32,p-U*2.77,0.51,"rubber")
		# A 36-metre catenary of pennants on either beam, above safe walking height.
		w.pipe(Vector3(13.77*side,0,18.64),Vector3(13.77*side,10.32,18.64),0.128,"rail")
		w.pipe(Vector3(13.77*side,HIGH,-37.4),Vector3(13.77*side,13.5,-37.4),0.128,"rail")
		w.cable(Vector3(13.77*side,10.32,18.64),Vector3(13.77*side,13.5,-37.4),3.34,0.055,"iron")
		for i in 21:
			var u := (i+0.5)/21.0
			var flag := Vector3(side*13.77,9.91+3.18*u-3.34*4*u*(1-u),18.64-56.04*u)
			w.box(flag,Vector3(0.043,0.83,1.193),["oxblood","safety","bleach","engine"][i%4])
	w.ramp(Vector3(0,0,-19),Vector3(0,HIGH,-32),7.04,"plank")
	w.rain_zone(Vector3(0,7.54,0),Vector3(15,7,24),0.83)
	w.rain_zone(Vector3(0,11.5,-36),Vector3(15,6,12),0.74)


func _cabin(w) -> void:
	# Brass window frames and a timber pilothouse open at both beam doors.
	w.slab(-9.84,9.84,25.6,43.43,4.82,"engine",0.29)
	w.wall_x(43,-9.5,9.5,0,4.54,"varnish")
	w.wall_x(26,-3,3,3.33,1.21,"engine")
	w.box(Vector3(0,3.38,26.05),Vector3(6.19,0.16,0.41),"warm")
	for side in [PORT,STBD]:
		var x: float = 9.5*side
		w.wall_x(26,minf(x,3.0*side),maxf(x,3.0*side),0,4.54,"engine")
		w.wall_z(x,26,34.26,0,1.16,"oak")
		w.wall_z(x,37.84,43,0,1.16,"oak")
		w.wall_z(x,26,43,3.12,1.45,"engine")
		for z in [26.17,28.27,30.14,32.1,34.26,37.84,39.62,41.37,42.89]:
			w.box(Vector3(x,2.146,z),Vector3(0.29,2.023,0.176),"brass",true)
		for z in [28.35,32.05,40.1]:
			w.box(Vector3(side*8.83,0.55,z),Vector3(1.16,0.26,2.79),"oak",true)
			w.box(Vector3(side*9.23,0.92,z),Vector3(0.23,0.94,2.79),"cloth")
			w.box(Vector3(side*8.63,0.74,z),Vector3(0.74,0.21,2.61),"cloth")
			for dz in [-1.14,1.14]:
				w.box(Vector3(side*8.79,0.267,z+dz),Vector3(0.18,0.537,0.094),"iron")
		for z in [28.11,33.23,38.53,42.31]:
			w.pipe(Vector3(x,4.44,z),Vector3(0,4.44,z),0.097,"varnish")
			w.box(Vector3(side*5.01,4.34,z),Vector3(2.57,0.141,0.239),"amber")
	for z in [31,35,39]:
		w.box(Vector3(0,0.012,z),Vector3(2.16,0.017,0.16),"bleach")
	for z in [28.57,38.78]:
		w.strip(Vector3(0,4.05,z),w.WARM,4.51,0,3.89,11.2)
	w.station("ferry_phone","接通夜班线",Vector3(-1.82,0,32.26),0,"radio")
	# Coiled, disconnected receiver hangs from the ship telephone.
	var receiver := Vector3(-1.283,1.195,32.69)
	w.pipe(receiver-U*0.236,receiver+U*0.234,0.065,"rubber")
	for end in [-1,1]:
		var pad: Vector3 = receiver+U*0.227*end
		w.pipe(pad-X*0.023,pad+X*0.16,0.113,"oxblood")
		w.pipe(pad+X*0.16,pad+X*0.183,0.089,"rubber")
	w.cable(receiver-U*0.275,receiver-U*0.295-X*0.47,0.49,0.023)
	w.plaque("01   /   先接听",Vector3(-1.82,2.43,32.143),0.247,0,2.69,"varnish")
	w.pipe(Vector3(-1.82,1.76,32.14),Vector3(-1.82,4.47,32.14),0.046,"brass")
	w.station("ferry_bridge","放下中桥",Vector3(4.37,0,26.55),0,"switch")
	w.plaque("中桥电闸   /   全程干燥",Vector3(4.62,2.45,26.21),0.238,0,3.08)
	w.plaque("船首   ↑   试音甲板",Vector3(0,3.784,26.24),0.333,0,5.76,"varnish")
	w.plaque("沿外舷可到手轮",Vector3(-6.04,2.42,26.217),0.304,0,5.4)
	w.plaque("渡船   /   背潮号",Vector3(0,4.05,25.742),0.461,PI,6.98,"varnish")
	w.plaque("舵台  ↑    抵岸  ·  漂流",Vector3(0,3.51,25.74),0.239,PI,5.02)
	w.station("ferry_voice","留声靠岸",Vector3(-2.26,0,42.38),PI,"radio")
	w.station("ferry_silent","静默漂流",Vector3(2.26,0,42.38),PI,"tape")
	w.plaque("港  /  口",Vector3(-2.26,2.727,42.731),0.277,PI,2.46,"engine")
	w.plaque("外  /  海",Vector3(2.26,2.727,42.731),0.277,PI,2.46,"engine")
	var hub := Vector3(0,1.597,42.52)
	w.hoop(hub,Z,0.789,0.086,"varnish",32)
	w.hoop(hub,Z,0.712,0.025,"brass",32)
	w.pipe(hub+Z*0.37,hub-Z*0.113,0.218,"brass")
	for i in 9:
		var spoke := Basis(Z,i*TAU/9.0)*X
		w.pipe(hub+spoke*0.18,hub+spoke*1.061,0.041,"oak")
		w.ball(hub+spoke*1.018,Vector3(0.098,0.098,0.098),"brass")
	w.box(Vector3(0,3.312,42.703),Vector3(5.92,0.771,0.193),"black")
	_preview = w.text3("",Vector3(0,3.314,42.586),0.296,PI,w.WARM)
	# At first glance the bunks look occupied. A closer look reveals only
	# seven lonely jackets. One has been put on backwards.
	for i in 7:
		var x := -7.9+0.652*i
		var j := Vector3(x,1.91,42.63)
		w.pipe(j+U*0.39,j+U*0.61,0.037,"rail")
		w.box(j,Vector3(0.437,0.78,0.266),"safety")
		w.box(j+U*0.092-Z*0.152,Vector3(0.436,0.093,0.044),"bleach")
		if i!=6:
			w.box(j-Z*0.16,Vector3(0.033,0.762,0.038),"black")
		else:
			w.text3("07",j-U*0.092-Z*0.17,0.154,PI)
	w.box(Vector3(-5.89,2.508,42.624),Vector3(4.716,0.091,0.147),"brass")
	w.light(Vector3(-4.077,2.47,40.59),w.COOL,2.17,6.71)
	# Mooring bollards, bridge wing roof and masts distinguish the stern
	# silhouette when returning from the exposed bow.
	for side in [PORT,STBD]:
		var p := Vector3(7.58*side,4.8,37.81)
		w.pipe(p,p+U*4.53,1.55,"engine")
		w.pipe(p+U*4.51,p+U*5.34,1.56,"bleach")
		w.pipe(p+U*5.31,p+U*6.78,1.56,"oxblood")
		w.pipe(p+U*6.76,p+U*6.93,1.64,"black")
		w.pipe(p+U*6.915,p+U*6.97,1.28,"rubber")
		w.cable(p+U*5.71,Vector3(0,13.35,29),0.71)
	w.pipe(Vector3(0,4.79,29),Vector3(0,16.28,29),0.166,"iron")
	w.pipe(Vector3(-5.2,12.12,29),Vector3(5.2,12.12,29),0.126,"rail")
	w.ball(Vector3(0,16.31,29),Vector3(0.41,0.41,0.41),"red")


func _backsplash(w) -> void:
	# The exposed aft deck is also a working mooring station. Keep ropes
	# outside all routes; coil bases have the same collider as the iron bitt.
	for side in [PORT,STBD]:
		for z in [13.21,23.78,-12.41]:
			var post := Vector3(side*13.235,0,z)
			w.box(post+U*0.097,Vector3(0.988,0.194,1.428),"iron",true)
			w.pipe(post+U*0.13,post+U*1.08,0.229,"rubber")
			w.pipe(post+U*1.08,post+U*1.22,0.331,"brass")
			for ring in 4:
				w.hoop(post+U*(0.24+ring*0.082),U,0.309+ring*0.021,0.048,"oak",15)
			w.cable(post+U*0.461,post+X*side*1.16+U*1.14,0.156,0.045,"oak")
			w.pipe(post+X*side*1.16+U*1.14,post+X*side*1.51-U*2.64,0.046,"oak")
		# Tarred caulking at deck joins; bolts at the feet of the route board.
		w.box(Vector3(6.41*side,0.039,18.25),Vector3(0.54,0.068,0.716),"iron")
		for k in [-1,1]:
			var p := Vector3(side*6.41,0.068,18.25+k*0.268)
			w.pipe(p,p+U*0.038,0.059,"brass")
	w.box(Vector3(0,0.01,24.54),Vector3(27.93,0.021,0.211),"iron")
	w.box(Vector3(0,0.01,11.61),Vector3(27.93,0.021,0.211),"iron")
	# The missing passenger's suitcase is never unpacked. The door sightline
	# and the stopped public clock repeat the time from the main story.
	var case_at := Vector3(-6.48,0.389,29.18)
	w.box(case_at,Vector3(1.264,0.78,0.514),"varnish",true)
	for dx in [-0.427,0.427]:
		w.box(case_at+X*dx,Vector3(0.068,0.797,0.527),"brass")
	w.hoop(case_at+U*0.404,Z,0.137,0.027,"rubber",12)
	w.box(case_at+U*0.036+Z*0.263,Vector3(0.49,0.213,0.009),"paper")
	w.text3("0 7",case_at+U*0.036+Z*0.271,0.126,0,Color("3a3430"))
	var clock := Vector3(-6.074,3.462,26.306)
	w.pipe(clock-Z*0.031,clock+Z*0.061,0.582,"paper")
	w.hoop(clock+Z*0.08,Z,0.571,0.057,"brass",28)
	for i in 12:
		var axis := Basis(Z,i*TAU/12.0)*U
		w.pipe(clock+Z*0.076+axis*0.429,clock+Z*0.076+axis*0.51,0.013,"rubber")
	w.pipe(clock+Z*0.083,clock+Z*0.083+Basis(Z,-TAU*17/60.0)*U*0.456,0.018,"rubber")
	w.pipe(clock+Z*0.115,clock+Z*0.115+Basis(Z,-TAU*137/720.0)*U*0.302,0.038,"oxblood")


func _channels(w) -> void:
	# Four parallel lanes: port spray walk, dry bascule, enclosed service
	# tunnel, starboard spray walk. Only the two dry lanes receive shutters.
	w.slab(-3,3,-10,10,0,"grate",0.35)
	w.slab(4,7,-10,10,0,"iron",0.39)
	w.wall_z(4,-10,10,0,3.52,"engine",0.164)
	w.wall_z(7,-10,10,0,3.52,"engine",0.164)
	w.slab(3.94,7.06,-10,10,3.79,"iron",0.286)
	w.gate("ferry_bridge",Vector3(0,0,9.98),5.95,2.53)
	w.gate("ferry_bridge_n",Vector3(0,0,-9.98),5.95,2.53,PI)
	w.gate("ferry_wheel_s",Vector3(5.5,0,9.98),2.98,3.44)
	w.gate("ferry_wheel",Vector3(5.5,0,-9.98),2.98,3.44,PI)
	for side in [PORT,STBD]:
		w.rail(Vector3(side*2.965,0,-10),Vector3(side*2.965,0,10),"rail")
		w.slab(minf(14*side,8*side),maxf(14*side,8*side),-10,10,0,"plank")
		w.rail(Vector3(side*8.035,0,-10),Vector3(side*8.035,0,10),"bleach")
		w.box(Vector3(side*11,-1.25,0),Vector3(5.95,2.26,20),"oxblood")
		for z in [-10,10]:
			w.rail(Vector3(7*side,0,z),Vector3(8.03*side,0,z),"safety")
			w.rail(Vector3(2.97*side,0,z),Vector3(4*side,0,z),"safety")
			if side==PORT:
				w.rail(Vector3(-4,0,z),Vector3(-7,0,z),"safety")
			var yaw := PI if z<0 else 0.0
			var edge := Vector3(side*11,3.257,z)
			for dx in [-2.86,2.86]:
				w.pipe(edge+X*dx,edge+X*dx-U*3.257,0.087,"rail")
			w.box(edge,Vector3(5.86,1.24,0.24),"engine")
			var normal := Basis(U,yaw).z
			var name := "左舷  /  西" if side==PORT else "右舷  /  东"
			w.text3(name,edge+U*0.264+normal*0.137,0.294,yaw)
			_notice(w,edge-U*0.204+normal*0.137,yaw,"west" if side==PORT else "east",0.226)
		# A shallow luminous wash, not a missing plank, not a lethal gap.
		var wash: MeshInstance3D = w.scenery_mesh(w,"box",Vector3(side*11,0.023,0),Vector3(5.97,0.036,19.94),"pool")
		var foam := ShaderMaterial.new()
		foam.shader = preload("res://assets/world/ferry_wash.gdshader")
		foam.set_shader_parameter("port",side==PORT)
		foam.set_shader_parameter("grit",w.grain())
		wash.material_override = foam
		wash.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		wet_layers["west" if side==PORT else "east"] = wash
		for z in [-7.36,0.0,7.36]:
			w.box(Vector3(side*11,0.014,z),Vector3(5.86,0.019,0.19),"brass")
			w.box(Vector3(side*13.91,0.85,z),Vector3(0.098,0.155,1.54),"blue")
		for x in [-2.73,2.73]:
			var a := Vector3(x,0,side*9.87)
			w.pipe(a,a+U*6.81,0.19,"oxblood")
			w.pipe(a+U*6.71,a+U*7.14,0.26,"warm")
			w.cable(a+U*5.57,Vector3(x,5.57,0),1.39,0.041,"brass")
		for cable_x in [-2.69,2.69]:
			w.cable(Vector3(cable_x,6.11,side*9.75),Vector3(cable_x,1.26,side*1.671),0.37,0.025,"iron")
		var yaw := 0.0 if side==STBD else PI
		w.plaque("中  桥     /     尾舱电闸",Vector3(0,4.4,10.11*side),0.32,yaw,5.85,"iron")
		w.plaque("手轮侧廊",Vector3(5.5,3.81,10.135*side),0.264,yaw,3.17)
		var leaf := Node3D.new()
		w.add_child(leaf)
		leaf.position = Vector3(0,0.021,side*9.954)
		leaf.rotation.x = side*HINGE_ANGLE
		leaves.append(leaf)
		w.scenery_mesh(leaf,"box",Vector3(0,0,-side*4.966),Vector3(5.21,0.032,9.934),"iron")
		for col in [-1.91,1.91]:
			w.scenery_mesh(leaf,"box",Vector3(col,0.029,-side*4.968),Vector3(0.154,0.022,9.934),"warm")
		for row in 5:
			w.scenery_mesh(leaf,"box",Vector3(0,0.028,-side*(0.56+row*2.0)),Vector3(1.527,0.021,0.179),"bleach")
		route_lamps.append(["ferry_bridge",w.scenery_mesh(w,"box",Vector3(0,3.93,side*10.084),Vector3(5.04,0.102,0.21),"ink")])
		route_lamps.append(["ferry_wheel",w.scenery_mesh(w,"box",Vector3(5.5,3.405,side*10.084),Vector3(2.77,0.094,0.21),"ink")])
	# Main tide board sits well BEFORE entering a weather lane.
	w.box(Vector3(0,3.766,18.25),Vector3(12.98,2.23,0.301),"engine")
	for x in [-6.41,6.41]:
		w.pipe(Vector3(x,0,18.25),Vector3(x,4.96,18.25),0.102,"rail")
	w.text3("←  外舷至手轮     中桥 ↑     外舷至手轮  →",Vector3(0,4.368,18.421),0.35)
	_notice(w,Vector3(0,3.772,18.426),0.0,"",0.335)
	w.text3("踏浪会留下脚步声    ·    中桥与手轮侧廊始终干燥",Vector3(0,3.145,18.421),0.269)
	w.plaque("返回尾舱  ↑   舵台",Vector3(0,3.75,18.018),0.387,PI,9.79,"varnish")
	w.strip(Vector3(0,2.81,18.74),w.WARM,4.9,0,3.2,10.8)
	for z in [-7.57,-2.48,2.48,7.57]:
		w.box(Vector3(5.5,3.395,z),Vector3(2.39,0.083,0.317),"amber")
		w.box(Vector3(5.5,0.014,z),Vector3(1.57,0.018,0.129),"bleach")
		w.hoop(Vector3(4.094,1.78,z),X,0.564,0.077,"brass")
		w.pipe(Vector3(4.05,1.78,z),Vector3(4.093,1.78,z),0.514,"ink")
	for z in [-6.07,6.07]:
		w.light(Vector3(5.5,2.83,z),w.COOL,2.04,7.7)
	w.light(Vector3(0,3.66,0),w.WARM,3.15,11.07)
	# Twin open boats behind the left-hand rails. A lone suspended oar.
	for z in [-5.35,5.35]:
		var boat := Vector3(-5.5,-0.43,z)
		w.ball(boat,Vector3(4.04,2.14,9.45),"safety")
		w.ball(boat+U*0.436,Vector3(3.54,1.71,8.73),"rubber")
		for k in [-1,0,1]:
			w.box(boat+U*1.327+Z*(k*2.08),Vector3(2.62,0.098,0.487),"oak")
		w.pipe(boat+U*1.46-X*0.917-Z*2.81,boat+U*1.45+X*1.38+Z*2.85,0.066,"oak")
	for z in [-8.35,-1.57,1.57,8.35]:
		w.beam(Vector3(-7.88,-0.37,z),Vector3(-7.48,5.48,z),0.232,"engine")
		w.beam(Vector3(-7.48,5.48,z),Vector3(-4.93,6.08,z),0.212,"engine")
		w.pipe(Vector3(-5.5,5.917,z),Vector3(-5.5,1.021,z),0.049,"brass")


func _notice(w,where: Vector3,yaw: float,lane: String,size: float) -> void:
	var label: Label3D = w.text3("",where,size,yaw)
	label.set_meta("lane",lane)
	notices.append(label)


func _forecastle(w) -> void:
	# Only one transverse bulkhead separates the wheel from the bow. It is
	# upstream of ALL three staircases; there is no accidental bypass around it.
	w.wall_x(-15.51,-14,-3.14,0,4.62,"engine")
	w.wall_x(-15.51,3.14,14,0,4.62,"engine")
	w.wall_x(-15.51,-3.14,3.14,3.22,1.4,"engine")
	w.gate("ferry_fore",Vector3(0,0,-15.51),6.32,3.246)
	w.station("ferry_wheel","放行 · 手轮",Vector3(-6,0,-14.81),0,"valve")
	w.plaque("手轮    /    开船首与侧廊",Vector3(-6,2.54,-15.294),0.294,0,4.55,"varnish")
	w.plaque("船首试音区    ↑",Vector3(0,4.175,-15.284),0.316,0,5.84)
	_route = w.text3("",Vector3(0,3.61,-15.272),0.252)
	w.plaque("舵台在尾舱   ↑    直行",Vector3(0,3.78,-15.74),0.329,PI,6.3)
	w.strip(Vector3(-5.83,3.23,-14.93),w.WARM,4.41,0,2.71,9.2)
	for side in [PORT,STBD]:
		for col in 3:
			var p := Vector3((8.89+col*1.93)*side,2.34,-15.27)
			w.hoop(p,Z,0.664,0.102,"brass")
			w.pipe(p-Z*0.083,p+Z*0.013,0.60,"ink")
			w.box(p+Z*0.062,Vector3(1.27,0.069,0.03),"rail")
		w.beam(Vector3(9.56*side,HIGH,-44),Vector3(9.56*side,15.4,-44),0.293,"iron",true)
		w.plaque("尾舱  /  舵台  ↑",Vector3(side*10,HIGH+3.24,-32.13),0.311,PI,5.43)
		w.pipe(Vector3(side*12.59,HIGH,-32.19),Vector3(side*12.59,HIGH+3.58,-32.19),0.063,"rail")
		var title := "左路   /   扬声器" if side==PORT else "右路   /   水听器"
		var name := "ferry_horn" if side==PORT else "ferry_sounder"
		w.station(name,"扬声器" if side==PORT else "水听器",Vector3(side*6,HIGH,-40.5),0,"switch")
		w.plaque(title,Vector3(side*6,HIGH+2.848,-40.73),0.318,0,5.31,"varnish")
		w.box(Vector3(side*6,HIGH+2.28,-40.726),Vector3(4.865,0.67,0.186),"black")
		status.append(w.text3("",Vector3(side*6,HIGH+2.279,-40.621),0.254))
		wave_lamps.append(w.scenery_mesh(w,"box",Vector3(side*6,HIGH+3.205,-40.718),Vector3(4.84,0.127,0.149),"ink"))
		for dx in [-1.77,1.77]:
			w.pipe(Vector3(side*6+dx,HIGH,-40.83),Vector3(side*6+dx,HIGH+3.18,-40.83),0.066,"rail")
		w.light(Vector3(side*6,HIGH+3.66,-37.94),w.WARM if side==PORT else w.COOL,3.64,10.22)
		# Stay in the centre of the ascent or break out to either catwalk.
		w.pipe(Vector3(4.34*side,HIGH,-32.07),Vector3(4.34*side,HIGH+4.57,-32.07),0.119,"brass")
		w.beam(Vector3(4.34*side,HIGH+4.53,-32.07),Vector3(4.34*side,HIGH+1.31,-33.6),0.091,"rail")
		w.cable(Vector3(9.56*side,15.4,-44),Vector3(0,18.3,-43.17),1.31,0.076,"brass")
	w.plaque("试音：扬声器、水听器，各自单独接通",Vector3(0,HIGH+4.07,-31.98),0.37,0,9.01,"engine")
	w.plaque("沿楼梯返回尾舱舵台  ↑",Vector3(0,HIGH+4.07,-32.17),0.355,PI,9.01,"engine")
	w.strip(Vector3(0,HIGH+3.57,-32.13),w.COOL,6.56,0,3.23,11.49)
	# The forward mast carries a rack of six brass speaking trumpets, each
	# made from a stepped bore, lip and three reinforcing ribs.
	w.pipe(Vector3(0,HIGH,-43.17),Vector3(0,19.78,-43.17),0.457,"iron")
	w._collider(Vector3(0,HIGH+5,-43.17),Vector3(1.01,10,1.01),Basis.IDENTITY)
	w.pipe(Vector3(0,HIGH,-43.17),Vector3(0,HIGH+1.52,-43.17),0.66,"brass")
	w.ball(Vector3(0,19.87,-43.17),Vector3(0.58,0.58,0.58),"red")
	for n in 3:
		var level := 10.97+2.66*n
		w.pipe(Vector3(-3.52,level,-43.17),Vector3(3.52,level,-43.17),0.171,"iron")
		for side in [PORT,STBD]:
			var bell := Vector3((2.36+n*0.39)*side,level,-43.17)
			var axis := Vector3(side*0.235,-0.174,1).normalized()
			for j in 7:
				var r := 0.207+0.751*pow(float(j)/6.0,2.17)
				w.pipe(bell+axis*(j*0.271),bell+axis*((j+1)*0.271),r,"brass")
			w.pipe(bell+axis*1.89,bell+axis*1.918,0.888,"rubber")
			w.hoop(bell+axis*1.921,axis,0.95,0.068,"safety",20)
			w.pipe(bell+axis*1.93,bell+axis*2.18,0.188,"tin")
			w.cable(bell,Vector3(0,level+2.03,-43.17),0.101,0.023,"black")
	w.cable(Vector3(-6,HIGH+3.43,-40.81),Vector3(0,10.97,-43.17),1.286,0.078,"brass")
	# Starboard cable on a three-metre winch continues over the gunwale.
	var drum := Vector3(10.74,HIGH+1.56,-44.82)
	w.pipe(drum-X*1.16,drum+X*1.16,1.192,"brass")
	for i in 13:
		w.hoop(drum+X*(i-6)*0.171,X,1.21,0.069,"rubber",16)
	for side in [PORT,STBD]:
		var cap: Vector3 = drum+X*1.2*side
		w.pipe(cap-X*0.088,cap+X*0.088,1.477,"engine")
		w.pipe(cap-X*0.29,cap+X*0.29,0.28,"brass")
	w._collider(drum,Vector3(2.77,2.88,2.96),Basis.IDENTITY)
	w.cable(Vector3(6,HIGH+3.43,-40.81),drum+U*1.11,0.985,0.079)
	w.pipe(drum+U*1.23,Vector3(10.74,HIGH+2.54,-49.21),0.103,"rubber")
	w.pipe(Vector3(10.74,HIGH+2.54,-49.21),Vector3(10.74,-5.86,-49.21),0.086,"rubber")
	w.hoop(Vector3(10.74,HIGH+2.47,-49.15),X,0.287,0.117,"brass")
	w.beam(Vector3(10.74,HIGH,-47.73),Vector3(10.74,HIGH+2.47,-49.15),0.162,"rail")
	w.pipe(Vector3(10.74,-2.35,-49.21),Vector3(10.74,-3.87,-49.21),0.392,"safety")
	w.cable(Vector3(-9.56,15.38,-44),Vector3(-11.72,HIGH+0.35,-47.41),0.48)
	w.box(Vector3(-7.33,HIGH+0.463,-45.24),Vector3(4.87,0.94,1.98),"oak",true)
	for i in 6:
		var parcel := Vector3(-9.33+0.77*i,HIGH+1.19,-45.38)
		w.box(parcel,Vector3(0.66,0.57,0.811),"black")
		w.box(parcel+Z*0.413,Vector3(0.071,0.54,0.016),"paper")


func _distance(w) -> void:
	# A dark estuary below gum-pink clouds, line of piles and the wrong ferry
	# at anchor. No fake disembarkation or false navigation markers.
	for side in [PORT,STBD]:
		for j in 15:
			var rock := Vector3((83+18*sin(j*2.17))*side,-7.34,-111+j*14.5)
			w.ball(rock,Vector3(34.7,17.1+sin(j*4.02)*13.24,36.14),"rock")
	for j in 22:
		var where := Vector3(48.54+j*1.276,-3.4,59-j*4.56)
		w.pipe(where,where+U*5.4,0.61,"oak")
		if j%4==0:
			w.ball(where+U*5.54,Vector3(0.49,0.44,0.49),"amber")
	var hull := Vector3(-42,-2.34,-57)
	w.box(hull,Vector3(17.82,4.81,48.31),"black")
	w.box(hull+U*3.87,Vector3(13.42,3.46,24.4),"rail")
	for i in 15:
		w.box(hull+Vector3(6.78,4.37,-10.56+i*1.55),Vector3(0.231,1.027,1.121),"amber" if i!=6 else "rubber")
	for side in [-1,1]:
		var p: Vector3 = hull+X*(side*4.14)
		w.pipe(p,p+U*11.32,1.16,"engine")
		w.pipe(p+U*11.32,p+U*12.99,1.16,"oxblood")
	w.pipe(hull,hull+U*17.4,0.168,"iron")
	w.ball(hull+U*17.45,Vector3(0.517,0.517,0.517),"red")


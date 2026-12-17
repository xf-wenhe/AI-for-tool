extends RefCounted
## 空站群 / The four unstaffed tide marks. Standalone, not a campaign level.
## Prepare with build(world). Stations are separate physical inputs; survey()
## uses a fixed optical head, so a player may operate the rail while crouched.
const Frame := preload("res://assets/world/ghost_station_frame.gd")
const Eye := preload("res://assets/world/ghost_station_optics.gd")
const Shed := preload("res://assets/world/ghost_station_sheds.gd")
const Pier := preload("res://assets/world/ghost_station_piers.gd")
const Guide := preload("res://assets/world/course.gd")
const SITES := ["ghost_south","ghost_east","ghost_north","ghost_west"]
const BEARINGS := ["ghost_bearing_south","ghost_bearing_east","ghost_bearing_north","ghost_bearing_west"]
const SIDES := ["南","东","北","西"]
const ENDS := ["ghost_keep","ghost_shade"]
const END_NAMES := ["留 灯","遮 灯"]
const U := Vector3.UP
const H := Pier.H
const START := Vector3(0,.047,72.34)
const CHAMFER := Vector3(55.5,0,55.5)
const END_Z := -10.45
const HUB := 4.48
const LEDGE := 63.93
const HUB_TARGET := "ghost_hub"
const HUB_POINT := Vector3(-HUB,H,HUB)
var optics: Eye
var gauges := {}
var lamps := {}
var quarters := {}
var _built := false
var _limits := {}


func build(w,spec: Dictionary = {}) -> Dictionary:
	if _built or w==null or w._body!=null:
		return {}
	var missing = spec.get("omission",1)
	if not missing is int or missing<0 or missing>=4:
		return {}
	_built = true
	w.name = "EmptyStations"
	w.chapter = 4
	w.prepare_kit()
	w._climate()
	var climate: Environment = w.get_node("SaltHaze").environment
	climate.fog_density = .0064
	climate.fog_light_color = Color("353749")
	climate.ambient_light_color = Color("b2c9d9")
	climate.ambient_light_energy = .54
	w.sea(Vector3(0,-31.,0),Vector2(480.,480.),.72)
	_jetty(w)
	var patrol: Array[Vector3] = []
	for side in 4:
		var f := Frame.new(w,side*PI*.5)
		Shed.build(f,side)
		_window(f,side)
		Pier.arm(f,side)
		var corner := Frame.new(w,side*PI*.5+PI*.25)
		Pier.junction(corner,side)
		w.location(Shed.TITLES[side],f.at(0,0,68.),10.7)
		w.location("中塔  /  "+SIDES[side]+SIDES[(side+1)%4]+"角台",corner.at(0,0,Pier.C),9.5)
		for point in [f.at(0,0,68.),f.at(43.,0,68.),corner.at(0,0,Pier.C),f.at(68.,0,43.)]:
			patrol.append(point)
	# No enemy is instantiated here. If reused, the far quadrant leads first.
	var order: Array[Vector3] = []
	for k in patrol.size():
		order.append(patrol[(k+8)%patrol.size()])
	optics = Eye.new()
	optics.build(w,missing)
	_horizon(w)
	w._batch()
	# This is an empty point on the desk's outer walk, not an answer console.
	# Withdraw guidance at at_hub() so no decision is selected for the player.
	w.targets[HUB_TARGET] = HUB_POINT+U*1.12
	w.probes[HUB_TARGET] = HUB_POINT+U*.035
	w.course = Guide.new(-1,w.targets,w.probes,links())
	w.location("中塔  /  黑玻璃方位盘",Vector3(0,H,0),16.)
	return w._result({"spawn":START,"yaw":0.,"patrol":order},spec)


func survey(w,id: String,exclude: Array[RID] = []) -> Dictionary:
	var i := SITES.find(id)
	if not _built or i<0 or not is_instance_valid(w) or not w.is_inside_tree():
		return {}
	var foot: Vector3 = w.probes[id]-U*.035
	return optics.read(w.get_world_3d().direct_space_state,i,foot+U*Eye.WATERLINE,exclude)


func near(id: String,feet: Vector3) -> bool:
	# A second check only. Use the real ray first. Distance to the box, not
	# its centre, preserves oblique hits on either end of the long copper bar.
	if not _limits.has(id) or not feet.is_finite():
		return false
	var limit: Array = _limits[id]
	var local: Vector3 = limit[0]*(feet-limit[1])
	var gap := Vector2(maxf(0.,absf(local.x)-limit[2]),maxf(0.,absf(local.z)-limit[3]))
	return absf(local.y)<.86 and gap.length_squared()<=3.39*3.39


func at_hub(feet: Vector3) -> bool:
	return feet.is_finite() and absf(feet.y-H)<.57 and Vector2(feet.x,feet.z).length_squared()<=169.


func sync(w,state: Dictionary) -> void:
	# Readbacks are only exposed after an observation. No gate, clock,
	# autosave or reward lives in the static scene.
	var readings = state.get("readings",{})
	if not readings is Dictionary:
		readings = {}
	for i in 4:
		var item = readings.get(SITES[i],{})
		var observed := item is Dictionary and str(item.get("caption",""))!=""
		gauges[SITES[i]].text = str(item.caption) if observed else "待测  /  对准铜尺"
		gauges[SITES[i]].modulate = w.SAFE if observed else w.WARM
		lamps[SITES[i]].material_override = w.material("safe" if observed else "warm")
		var caption := "未读"
		if observed:
			caption = " / ".join(item.get("reflection",[]))
		quarters[i].text = SIDES[i]+"   "+caption
		quarters[i].modulate = w.SAFE if observed else w.WARM
		lamps[BEARINGS[i]].material_override = w.material("safe" if state.get("bearing","")==BEARINGS[i] else "amber")
	for id in ENDS:
		lamps[id].material_override = w.material("safe" if state.get("preview","")==id else "warm")


func _input(f: Frame,id: String,label: String,foot: Vector3,size: Vector3,
		height: float,aim_h: float,range_: float,port := false) -> void:
	var node: CollisionObject3D = Area3D.new() if port else StaticBody3D.new()
	node.name = id
	node.set_meta("id",id)
	node.set_meta("label",label)
	node.position = foot
	node.rotation.y = f.yaw
	f.kit.add_child(node)
	var hull := BoxShape3D.new()
	hull.size = size
	var part := CollisionShape3D.new()
	part.shape = hull
	part.position = U*height
	node.add_child(part)
	f.kit.targets[id] = foot + U*aim_h + f.axes.z*size.z*.5
	f.kit.probes[id] = foot + U*.035 + f.axes.z*range_
	f.kit.stations[id] = node
	_limits[id] = [f.axes.transposed(),foot,size.x*.5,size.z*.5]
	lamps[id] = f.kit.scenery_mesh(node,"box",Vector3(.555 if port else 0.,aim_h+.015,size.z*.5+.017),
		Vector3(.21 if port else .59,.059,.073),"warm")


func _window(f: Frame,side: int) -> void:
	var title: String = SIDES[side]+"站 · 读取对景"
	_input(f,SITES[side],title,f.at(0,0,62.19),Vector3(2.05,1.86,.14),1.31,1.29,LEDGE-62.19,true)
	# Brass side tabs sit entirely inside a standing or crouched field.
	# Each tablet lies on its own support, beside (not over) either register.
	for s: float in [-1.,1.]:
		f.box(1.075*s,1.385,62.313,.719,.492,.059,"brass")
		f.box(1.075*s,1.385,62.35,.688,.46,.034,"black")
		for k: float in [-1.,1.]:
			f.box(1.075*s+k*.309,1.385,62.378,.022,.043,.017,"tin")
	f.ink("上  塔影\n下  倒影",-1.075,1.39,62.376,.106,f.kit.WARM)
	f.ink("瞄准铜尺\n读  数",1.075,1.39,62.376,.106,f.kit.SAFE)
	f.box(5.86,.91,62.42,5.68,.96,.16,"black")
	gauges[SITES[side]] = f.ink("待测  /  对准铜尺",5.86,.91,62.512,.203,f.kit.WARM)


func _jetty(w) -> void:
	w.slab(-13.,13.,-13.,13.,H,"pier",.91)
	w.pipe(U*(H-.27),U*(H+1.08),2.33,"iron")
	w._collider(U*(H+.54),Vector3(4.17,1.08,4.17),Basis.IDENTITY)
	w.hoop(U*(H+1.09),U,2.23,.126,"brass")
	w.pipe(U*(H+1.),U*(H+3.27),.37,"brass")
	w.ball(U*(H+3.27),Vector3.ONE*.85,"warm")
	w.hoop(U*(H+3.23),U,1.18,.09,"iron")
	w.pipe(U*(H+5.34),U*(H+6.04),12.88,"iron")
	w.hoop(U*(H+5.22),U,12.,.144,"brass",28)
	for i in 4:
		var f := Frame.new(w,i*PI*.5)
		f.rail(-Pier.HUB_RAIL,13.,Pier.HUB_RAIL,13.,H)
		for s: float in [-1.,1.]:
			f.box(s*7.87,H+2.76,12.57,.51,5.56,.51,"iron",true)
			f.box(s*7.87,H+5.77,12.57,.55,1.07,.55,"iron")
			f.box(s*10.84,-13.7,12.57,.6,36.1,.6,"iron")
			f.box(s*10.84,2.27,12.57,.73,.89,.73,"brass")
			f.brace(Vector3(s*10.84,1.26,12.57),Vector3(s*7.87,4.22,12.57),.33,"iron")
			f.brace(Vector3(s*7.87,H+3.31,12.57),Vector3(s*7.87,H+5.47,9.),.29,"tin")
			f.box(s*7.87,H+2.28,12.57,.56,.24,.56,"warm")
		f.box(0,H+3.68,2.69,4.86,1.22,.13,"black")
		for s: float in [-1.,1.]:
			f.box(s*2.39,H+4.19,2.69,.078,2.37,.158,"brass")
		f.box(0,H+3.07,2.69,4.92,.051,.16,"brass")
		f.ink("哪一站的倒影缺了一件？",0,H+3.9,2.779,.209,w.WARM)
		quarters[i] = f.ink(SIDES[i]+"   未读",0,H+3.43,2.779,.214,w.WARM)
		f.box(0,H+.441,2.61,1.45,.88,.51,"brass")
		f.box(0,H+.81,2.61,1.53,.86,.55,"iron")
		f.arc(0,H+.91,2.97,.28,.042,"brass",Vector3.BACK,12)
		f.box(0,H+.91,2.98,.27,.31,.083,"black")
		f.ink(SIDES[i],0,H+.91,3.04,.192,w.SAFE)
		f.pipe(Vector3(.49,H+.83,2.98),Vector3(.49,H+1.4,3.),.05,"brass")
		w.ball(f.at(.49,H+1.4,3.),Vector3.ONE*.21,"safety")
		_input(f,BEARINGS[i],"报位 · "+SIDES[i]+"站",f.at(0,H,2.55),Vector3(1.54,1.39,.88),.695,1.23,1.93)
		f.box(0,H+.017,6.61,1.41,.03,.072,"brass")
		for a in range(i+1):
			f.box((a-i*.5)*.27,H+.017,6.13,.12,.028,.57,"brass")
		if i%2==0:
			w.light(f.at(0,H+4.33,6.1),w.WARM if i==0 else w.COOL,2.71,12.81)
	var port := Frame.new(w,0)
	for i in 2:
		var x := -4.65 if i==0 else 4.65
		_input(port,ENDS[i],"中塔 · "+END_NAMES[i],port.at(x,H,END_Z),
			Vector3(1.66,2.21,.99),1.105,1.06,1.93)
		port.box(x,H+.44,END_Z,1.63,.88,.93,"engine")
		port.box(x,H+.88,END_Z,1.67,.19,.96,"brass")
		port.arc(x,H+1.55,END_Z,.69,.099,"brass")
		port.arc(x,H+1.55,END_Z,.54,.058,"iron")
		port.sign_at(END_NAMES[i],x,H+.61,END_Z+.5,.183,1.16)
		if i==0:
			w.ball(port.at(x,H+1.55,END_Z),Vector3(.72,.99,.61),"warm")
			for s: float in [-1.,1.]:
				port.box(x+s*.35,H+1.55,END_Z+.24,.074,.89,.09,"brass")
		else:
			port.box(x,H+1.55,END_Z,.93,.84,.11,"blue")
			for k in range(-2,3):
				port.box(x,H+1.56+k*.162,END_Z+.183,1.03,.141,.23,"black")
	port.sign_at("在下方两座灯座确认值班决定",0,H+2.77,END_Z,.233,6.48)
	for s: float in [-1.,1.]:
		port.box(3.12*s,H+2.51,END_Z,.094,.77,.093,"brass")
	port.box(0,H+2.19,END_Z,11.2,.13,.14,"iron")


func _horizon(w) -> void:
	# Short structural ruins in the distance, deliberately below the optical
	# frame. No out-of-bounds platform or fake interactable beyond the rail.
	for i in 12:
		var f := Frame.new(w,i*PI/6.+.155)
		var low := -2.+sin(i*3.)*7.8
		var d := 117.+18.*sin(i*1.31)
		for k in 4:
			var x := 10.*k-18.
			var h := low+sin(k*1.13)*4.
			f.box(x,(h-33.)*.5,d,8.37,h+33.,7.97,"rock",false,.042*k)
			if k>0:
				f.box(x,h-3.,d,11.93,1.5,1.51,"iron")
		if i%3==2:
			f.box(5.,5.1,d,1.14,27.,1.14,"rubber")
			f.box(5.,18.6,d,11.82,.86,.86,"black",false,.18)
			f.box(5.,18.6,d,1.28,1.67,1.28,"amber")


func links() -> Array:
	var paths: Array = []
	for i in 4:
		var f := Basis(U,PI*.5*i)
		var c := Basis(U,PI*.5*i+PI*.25)
		var j := f*CHAMFER
		var a := f*Vector3(0,0,68)
		var b := f*Vector3(68,0,0)
		var d := f*Vector3(14.5,0,68)
		var e := f*Vector3(37.5,0,68)
		var y: float = Pier.SHELTER[i]
		var p: float = Pier.HEIGHTS[i][0]
		var q: float = Pier.HEIGHTS[i][1]
		var m: Variant = HUB_TARGET if i==3 else f*Vector3(HUB,H,HUB)
		paths.append_array([
			[[a,d,e,f*Vector3(43,0,68),j,f*Vector3(68,0,43),b]],
			[[a,SITES[i]]],
			[[d,f*Vector3(14.5,0,76),f*Vector3(17,0,76),f*Vector3(24,y,76),
				f*Vector3(28,y,76),f*Vector3(35,0,76),f*Vector3(37.5,0,76),e]],
			[[j,c*Vector3(0,0,Pier.C-3.),c*Vector3(0,0,p),c*Vector3(0,H,q),
				c*Vector3(0,H,15.6),f*Vector3(7.82,H,7.82),m]],
			[[BEARINGS[i],m,BEARINGS[(i+1)%4]]]
		])
	paths.append_array([[[Vector3(0,0,START.z),Vector3(0,0,68)]],
		[[Vector3(-HUB,H,-HUB),ENDS[0],Vector3(0,H,END_Z+1.93),ENDS[1],Vector3(HUB,H,-HUB)]]])
	return paths

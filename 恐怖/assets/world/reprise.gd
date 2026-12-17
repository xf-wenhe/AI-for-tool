extends RefCounted
## Borrowed Noise / 借声栈道. Three resonant plates over the western sump.
## The detector is driven by real foot contacts, not proximity, time spent or an
## interaction shortcut. Failure is local. Return east, wait out the hunter in
## the padded recess, or ignore the bridge and keep the existing pump solution.
enum Run { OUTSIDE, ARMED, SPOILED, LISTENABLE, RECORDED }
const PERIOD := 5.5
const WINDOW := 2.5
const FLOOR_CENTERS := [21.5,27.0,32.5]
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const ENTRY_Z := 1.5
const NORTH := -0.4
const SOUTH := 3.4
const ID := "pump_trace"
const ALCOVE := "hide_reprise"

var phase: Run = Run.OUTSIDE
var count := 0
var machinery := false
var clock := 0.0
var _status: Array[Label3D] = []
var _dials: Array[Label3D] = []
var _needles: Array = []
var _marks: Array = []
var _still := false
var _beacons: Array[MeshInstance3D] = []
var _colors: Dictionary = {}
var _memory := ""
var _here := false
var _tail: Label3D
var _armed_from_east := false


func sync(state: Dictionary) -> void:
	var active := bool(state.get("machinery",false))
	if active != machinery:
		clock = 0.0
		machinery = active
	if state.get("completed",[]).has(ID):
		phase = Run.RECORDED
		count = 3
	elif phase==Run.RECORDED:
		phase = Run.OUTSIDE
		count = 0
		_armed_from_east = false
	_paint()


func configure(reduced_motion: bool) -> void:
	_still = reduced_motion
	_memory = ""
	_paint()


func safe_beat() -> bool:
	return machinery and clock < WINDOW


func guard(id: String) -> String:
	if id != ID or phase==Run.LISTENABLE or phase==Run.RECORDED:
		return ""
	if phase==Run.SPOILED:
		return "底噪盖住了留言。回东岸白线重试，蹲行始终安全。"
	return "回放还缺三步。从东岸白线出发，蹲过三块铜板，或在机声响起时走。"


func _main_bounds(pos: Vector3) -> bool:
	return absf(pos.y)<0.66 and pos.z>NORTH and pos.z<SOUTH


func _alcove(pos: Vector3) -> bool:
	return absf(pos.y)<0.66 and pos.z>=-3.6 and pos.z<=NORTH and pos.x>=-26.0 and pos.x<=-23.0


func _at_start(pos: Vector3) -> bool:
	return _main_bounds(pos) and pos.x>=-19.62 and pos.x<=-17.91


func _arm() -> void:
	phase = Run.ARMED
	count = 0
	_armed_from_east = true
	_paint()


func tick(dt: float,pos: Vector3) -> Dictionary:
	var was_safe := safe_beat()
	if machinery:
		clock = fposmod(clock + maxf(0.0,dt),PERIOD)
	var here := (_main_bounds(pos) and pos.x<=-17.91 and pos.x>=-35.41) or _alcove(pos)
	var result := {}
	if phase!=Run.RECORDED and phase!=Run.LISTENABLE:
		if _at_start(pos):
			if phase==Run.SPOILED or (phase==Run.ARMED and count>0):
				result = {"cue":"latch","notice":"记录器已复位。蹲行不会触发铜板。"}
			if phase!=Run.ARMED or count>0:
				_arm()
		elif here and phase==Run.ARMED and count==3 and pos.x<=-34.12:
			phase = Run.LISTENABLE
			result = {"cue":"chime","notice":"三段安静。去西岸的记录器拾听。"}
		elif not here:
			phase = Run.OUTSIDE
			count = 0
			_armed_from_east = false
		if here and _here and phase==Run.ARMED and was_safe!=safe_beat() and result.is_empty():
			result = {"cue":"machinery" if safe_beat() else "latch"}
	_here = here
	_paint()
	return result


func step(pos: Vector3,weight: float) -> Dictionary:
	# Player.footstep sends 0.10 crouched, 0.43 walking, 1.0 sprinting.
	if phase!=Run.ARMED or not _armed_from_east or not _main_bounds(pos):
		return {}
	var index := -1
	for i in FLOOR_CENTERS.size():
		if absf(pos.x+float(FLOOR_CENTERS[i]))<=1.5:
			index = i
			break
	if index<0:
		return {}
	if weight>0.60 or (weight>=0.25 and not safe_beat()):
		phase = Run.SPOILED
		count = 0
		_paint()
		return {"cue":"alarm","alert":true,
			"notice":"铜板响了。可躲进北侧检修柜，回东岸白线重试。"}
	# One accepted contact per distinct plate in east-to-west order. Stepping
	# on the same plate repeatedly, approaching from west or skipping cannot win.
	if index==count:
		count += 1
		_paint()
		return {"cue":"switch"}
	return {}


func _paint() -> void:
	var beat := safe_beat()
	var half_ticks := 0
	if machinery:
		half_ticks = ceili(((WINDOW if beat else PERIOD)-clock)*2.0)
	var next := "%d/%d/%d/%d" % [phase,count,half_ticks,1 if beat else 0]
	if next==_memory:
		return
	_memory = next
	var line := "机组停歇 · 请蹲行"
	if machinery:
		line = ("机声  可走 " if beat else "静息  蹲行 ")+"%.1f 秒" % (half_ticks*0.5)
	var tone := "safe" if beat else "warm"
	if phase==Run.SPOILED:
		line = "失真   /   退回东岸白线"
		tone = "red"
	elif phase==Run.LISTENABLE:
		line = "回放解锁   /   西岸拾听"
		tone = "safe"
	elif phase==Run.RECORDED:
		line = "回放已存档"
		tone = "safe"
	for label in _status:
		label.text = "%d / 3   %s" % [count,line]
		label.modulate = Color("8be6d0") if tone=="safe" else (Color("ff8068") if tone=="red" else Color("ffd18b"))
	# The large sign belongs only to the entrance. Inside, one small
	# serviced instrument per plate carries the same timing information.
	var brief := "请蹲行"
	if machinery:
		brief = ("可走" if beat else "蹲行")+" %.1f秒" % (half_ticks*0.5)
	if phase==Run.SPOILED:
		brief = "退回东岸"
	elif phase==Run.LISTENABLE:
		brief = "可拾听"
	elif phase==Run.RECORDED:
		brief = "已收录"
	for dial in _dials:
		dial.text = brief
		dial.modulate = Color("8be6d0") if tone=="safe" else (Color("ff8068") if tone=="red" else Color("ffd18b"))
	var value := float(count)/3.0
	if machinery and not _still and phase in [Run.ARMED,Run.OUTSIDE]:
		value = clampf(float(half_ticks)/(5.0 if beat else 6.0),0.,1.)
	for pair in _needles:
		pair[0].basis = pair[1]*Basis(Z,lerpf(1.765,-1.765,value))
	for pair in _marks:
		pair[0].material_override = _colors["safe" if count>=pair[1] else ("red" if phase==Run.SPOILED else "ink")]
	if _tail:
		_tail.text = "回放已收录" if phase==Run.RECORDED else ("可以拾听" if phase==Run.LISTENABLE else "从东岸白线开始")
	for i in _beacons.size():
		var led := _beacons[i]
		var reached := i%3 < count
		led.material_override = _colors["safe" if reached else ("red" if phase==Run.SPOILED else "ink")]


func build(w) -> void:
	# The existing body and all actor routes remain unchanged outside a
	# 3.8-metre opening in the western rails. The upper floor is never sampled.
	w.slab(-35,-19,NORTH,SOUTH,0,"rubber",0.26)
	w.slab(-26,-23,-3.6,NORTH,0,"rubber",0.26)
	w.rail(Vector3(-35,0,SOUTH),Vector3(-19,0,SOUTH),"brass")
	w.rail(Vector3(-35,0,NORTH),Vector3(-26,0,NORTH),"brass")
	w.rail(Vector3(-23,0,NORTH),Vector3(-19,0,NORTH),"brass")
	w.wall_z(-26,-3.6,NORTH,0,2.57,"engine",0.18)
	w.wall_z(-23,-3.6,NORTH,0,2.57,"engine",0.18)
	w.wall_x(-3.59,-26,-23,0,2.57,"iron",0.18)
	w.slab(-26,-23,-3.61,NORTH,2.72,"iron",0.15)
	w.station(ALCOVE,"吸声柜 · 躲藏",Vector3(-24.5,0,-2.92),0)
	w.plaque("吸声柜",Vector3(-24.5,2.36,-0.417),0.22,0,2.96,"engine")
	w.station(ID,"借声 · 拾听回放",Vector3(-38.24,0,ENTRY_Z),PI/2,"tape")
	w.plaque("原声记录器   07",Vector3(-38.37,2.73,ENTRY_Z),0.247,PI/2,3.4,"engine")
	_tail = w.text3("",Vector3(-38.29,2.19,ENTRY_Z),0.195,PI/2,w.SAFE)
	w.box(Vector3(-18.86,0.011,ENTRY_Z),Vector3(0.17,0.018,3.76),"pearl")
	w.box(Vector3(-34.42,0.011,ENTRY_Z),Vector3(0.13,0.018,3.77),"safe")
	# Every pad has a distinct embossed rib count independent of colour.
	for i in FLOOR_CENTERS.size():
		var x := -float(FLOOR_CENTERS[i])
		w.box(Vector3(x,0.016,ENTRY_Z),Vector3(3.0,0.026,3.71),"brass")
		for rib in range(1,13):
			w.box(Vector3(x-1.5+rib*(3.0/13),0.032,ENTRY_Z),Vector3(0.046,0.019,3.67),"iron")
		for k in i+1:
			for edge in [NORTH+0.52,SOUTH-0.52]:
				w.box(Vector3(x+(k-i*0.5)*0.252,0.047,edge),Vector3(0.142,0.012,0.67),"bleach")
		for edge in [NORTH,SOUTH]:
			w.box(Vector3(x,0.64,edge),Vector3(2.64,0.127,0.072),"safety")
	for x in [-24.28,-29.71]:
		w.box(Vector3(x,0.01,ENTRY_Z),Vector3(1.87,0.014,3.41),"cloth")
		w.box(Vector3(x,0.021,ENTRY_Z),Vector3(0.15,0.018,3.0),"tin")
	for name in ["safe","red","ink"]:
		_colors[name] = w.material(name)
	_gauge(w,-18.97)
	_instrument(w,-24.5,1,1)
	_instrument(w,-29.71,-1,2)
	_instrument(w,-34.71,1,3)
	for z in [NORTH,SOUTH]:
		w.beam(Vector3(-34.81,0,z),Vector3(-34.81,3.431,z),0.09,"iron",true)
	w.plaque("借声栈道    /    支线",Vector3(-18.91,4.39,ENTRY_Z),0.306,PI/2,4.04,"engine")
	w.plaque("蹲行安全    机声响时可走    勿冲刺",Vector3(-18.88,3.83,ENTRY_Z),0.177,PI/2,4.0)
	w.plaque("东岸白线  ↑    回主泵",Vector3(-34.81,3.18,ENTRY_Z),0.244,-PI/2,3.85,"engine")
	w.light(Vector3(-35.47,3.09,ENTRY_Z),w.COOL,2.8,8.6)
	w.light(Vector3(-24.27,2.39,ENTRY_Z),w.WARM,2.13,9.1)
	w.light(Vector3(-29.52,2.39,ENTRY_Z),w.COOL,2.13,9.1)
	w.location("借声栈道",Vector3(-27,0,ENTRY_Z),7.16)
	_memory = ""
	_paint()



func _instrument(w,x: float,side: int,num: int) -> void:
	# Point toward the preceding mat and keep metal outside the handrail.
	var yaw := PI*0.5+side*0.52
	var frame := Basis(U,yaw)
	var f := frame.z
	var r := frame.x
	var p := Vector3(x,2.371,ENTRY_Z+side*2.357)
	var leg := p-f*0.211-U*1.401
	w.beam(Vector3(x,1.04,ENTRY_Z+side*1.91),leg,0.087,"rail")
	w.beam(leg,p-f*0.211,0.101,"rail")
	w.pipe(p-f*0.183,p+f*0.104,0.558,"iron")
	w.hoop(p+f*0.125,f,0.511,0.047,"brass",22)
	w.pipe(p+f*0.099,p+f*0.131,0.473,"paper")
	for mark in 7:
		var radial := Basis(f,(mark-3.0)*0.586)*U
		w.pipe(p+f*0.157+radial*0.338,p+f*0.157+radial*0.439,0.016,"rubber")
	w.text3("0%d"%num,p+f*0.153-U*0.209,0.202,yaw,Color("522b18"))
	w.box(p-U*0.716,Vector3(1.37,0.395,0.168),"black",false,frame)
	var label: Label3D = w.text3("",p-U*0.709+f*0.095,0.178,yaw,w.WARM)
	_dials.append(label)
	var needle := Node3D.new()
	w.add_child(needle)
	needle.transform = Transform3D(frame,p+f*0.191)
	w.scenery_mesh(needle,"box",U*0.171,Vector3(0.042,0.407,0.027),"oxblood")
	_needles.append([needle,frame])
	w.pipe(p+f*0.201,p+f*0.232,0.073,"rubber")
	for k in num:
		var led: MeshInstance3D = w.scenery_mesh(w,"box",p-U*0.962+f*0.032+r*(k-(num-1)*0.5)*0.227,Vector3(0.141,0.094,0.107),"ink",frame)
		_marks.append([led,num])


func _gauge(w,x: float) -> void:
	for z in [NORTH,SOUTH]:
		w.beam(Vector3(x,0,z),Vector3(x,4.57,z),0.083,"iron",true)
	w.box(Vector3(x,3.02,ENTRY_Z),Vector3(0.156,0.953,3.86),"rubber")
	var label: Label3D = w.text3("",Vector3(x+0.093,3.19,ENTRY_Z),0.187,PI/2,w.WARM)
	_status.append(label)
	for k in 3:
		var beacon: MeshInstance3D = w.scenery_mesh(w,"box",Vector3(x+0.104,2.819,0.46+k*1.04),Vector3(0.071,0.117,0.86),"ink")
		_beacons.append(beacon)


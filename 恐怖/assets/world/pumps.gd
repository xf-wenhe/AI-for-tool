extends RefCounted
## 04 · The low-water engine house. Two wet sumps flank an island of pumps.
## The upper floor crosses three axes and drops via a separate central escape
## stair, so the player can complete the pressure puzzle without doubling back.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const H := 6.6


static func build(w) -> Dictionary:
	w.slab(-39,39,22,43,0,"pier")
	w.slab(-39,39,-44,-12,0,"pier")
	w.slab(-19,19,-12,22,0,"grate")
	w.slab(-39,39,-44,43,22.5,"rock")
	for side: int in [-1,1]:
		w.wall_z(side*39,-44,43,-8,30.3,"rock")
		w.wall_x(-44,0,side*39,-8,30.3,"rock")
		w.wall_x(43,0,side*39,-8,30.3,"rock")
		w.slab(side*35,side*39,-12,22,0,"iron")
		w.sea(Vector3(side*27,-3.64,5),Vector2(16.4,34.4),0.66)
		for x in [19,35]:
			w.wall_z(side*x,-12,22,-6,5.81,"pool")
			if side<0:
				w.rail(Vector3(side*x,0,-12),Vector3(side*x,0,-0.4))
				w.rail(Vector3(side*x,0,3.4),Vector3(side*x,0,22))
			else:
				w.rail(Vector3(side*x,0,-12),Vector3(side*x,0,22))
		for z in [-12,22]:
			w.wall_x(z,side*19,side*35,-6,5.81,"pool")
			w.rail(Vector3(side*19,0,z),Vector3(side*35,0,z))
		for z in [-7,8,17]:
			_sump(w,Vector3(side*27,0,z))
		_side_deck(w,side)
		for z in [-6,14]:
			_alternator(w,Vector3(side*9.9,0,z),side)
		for z in [-34,-20,-4,12,28,39]:
			w.pipe(Vector3(side*36.5,0,z),Vector3(side*36.5,20.7,z),0.316,"rust")
			w.pipe(Vector3(side*36.5,19.6,z),Vector3(0,19.6,z),0.385,"iron")
			w.beam(Vector3(side*36.5,15,z),Vector3(side*29,19.6,z),0.53,"iron")
			w.box(Vector3(side*18,18.88,z),Vector3(5.12,0.18,0.19),"amber")
		for z in range(-36,41,8):
			w.box(Vector3(side*3.57,0.013,z),Vector3(0.104,0.018,4.17),"safety")
		w.pipe(Vector3(side*18,11,-43),Vector3(side*18,11,42),0.71,"engine")
		for z in range(-40,43,7):
			w.pipe(Vector3(side*18,11,z),Vector3(side*18,11,z+0.26),0.78,"safety")
	w.plaque("低水动力厅   ／   目标压力  7",Vector3(0,5.7,28.85),0.57,0,13.84,"oxblood")
	w.plaque("← 西阀 +4    上层 +2    东阀 +3 →",Vector3(0,4.49,28.84),0.36,0,13.84)
	for x in [-6.67,6.67]:
		w.beam(Vector3(x,0,28.82),Vector3(x,6.54,28.82),0.27,"iron",true)
		w.beam(Vector3(x,5.49,28.82),Vector3(x*1.46,0,28.82),0.22,"rust",true)
	w.strip(Vector3(0,3.99,29),w.WARM,3.44,0,4.01,14)
	w.station("save","安全灯 · 记录",Vector3(-4.77,0,37),PI/2)
	w.station("hide","检修柜 · 躲藏",Vector3(4.77,0,37),-PI/2)
	w.station("pump_a","西阀  +4",Vector3(-16.58,0,5.3),PI/2,"valve")
	w.station("pump_b","东阀  +3",Vector3(16.58,0,5.3),-PI/2,"valve")
	w.station("hide_engine","检修柜 · 躲藏",Vector3(-16.6,0,-6),PI/2)
	w.station("hide_pipe","检修柜 · 躲藏",Vector3(16.6,0,-6),-PI/2)
	_pressure_gauge(w,Vector3(-17.31,2.81,5.3),PI/2,"+ 4")
	_pressure_gauge(w,Vector3(17.31,2.81,5.3),-PI/2,"+ 3")
	_crossing(w)
	_drain(w)
	w.open_crossing()
	w.location("动力厅 · 地面",Vector3(0,0,20),12)
	w.location("西侧主泵",Vector3(-13,0,5),10)
	w.location("东侧副泵",Vector3(13,0,5),10)
	w.location("维护桥",Vector3(0,H,2),14)
	w.location("北面高架",Vector3(0,H,-19),10)
	w.location("冷却塔",Vector3(-27,0,-34),11)
	w.location("排水闸",Vector3(0,0,-39),7)
	var patrol: Array[Vector3] = [Vector3(-14,0,-16),Vector3(-14,0,24),Vector3(-14,0,32),Vector3(-30,0,32),
		Vector3(-30,0,28),Vector3(-30,H,8),Vector3(-30,H,-17),Vector3(30,H,-17),Vector3(30,H,8),
		Vector3(30,0,28),Vector3(30,0,32),Vector3(14,0,32),Vector3(14,0,-16)]
	return {"spawn":Vector3(0,0.06,40.42),"yaw":0.0,"patrol":patrol}


static func _sump(w,p: Vector3) -> void:
	w.pipe(p-U*5,p+U*1.77,2.48,"engine")
	w.pipe(p+U*1.67,p+U*1.88,2.81,"brass")
	w.pipe(p+U*1.88,p+U*1.93,2.48,"black")
	var turbine = w.rotor(p+U*2,U,0.85)
	for blade in 7:
		var basis := Basis(U,TAU*blade/7.0)
		w.scenery_mesh(turbine,"box",basis.x*1.37,Vector3(1.87,0.095,0.69),"tin",basis*Basis(X,0.28))
	w.pipe(p+U*1.91,p+U*2.24,0.53,"rust")
	w.light(p+U*3.51,w.COOL,3.64,13.8)


static func _alternator(w,p: Vector3,side: int) -> void:
	w.box(p+U*0.39,Vector3(6.24,0.78,7.77),"rock",true)
	w.pipe(p+U*3.21-Z*3.53,p+U*3.21+Z*3.53,2.74,"engine")
	w._collider(p+U*3.18,Vector3(5.38,5.31,7.13),Basis.IDENTITY)
	for j in 8:
		w.pipe(p+U*3.21+Z*(j*0.87-3.33),p+U*3.21+Z*(j*0.87-3.14),2.84,"iron")
	for sign_z in [-1,1]:
		var face: Vector3 = p+U*3.21+Z*3.56*sign_z
		w.pipe(face-Z*0.15,face+Z*0.15,2.06,"rubber")
		w.pipe(face-Z*0.18,face+Z*0.18,0.726,"tin")
		w.hoop(face+Z*sign_z*0.18,Z,1.94,0.078,"brass",20)
		for i in 12:
			var spoke := Basis(Z,i*TAU/12.0)*X
			w.pipe(face+spoke*0.78+Z*sign_z*0.176,face+spoke*1.87+Z*sign_z*0.176,0.063,"iron")
	var header := p+U*8.4
	w.pipe(p+U*5.05,header,0.54,"rust")
	w.pipe(header,header+X*side*8.1,0.54,"rust")
	w.pipe(header-U*0.8,header-U*0.62,0.633,"safety")
	w.strip(p+U*6.73-X*side*3.35,w.WARM,2.94,PI/2,4.47,13.9)


static func _side_deck(w,side: int) -> void:
	w.ramp(Vector3(side*30,0,28),Vector3(side*30,H,8),5,"grate")
	w.slab(side*26,side*35,-14,8,H,"grate")
	w.rail(Vector3(side*35,H,8),Vector3(side*35,H,-14))
	w.rail(Vector3(side*35,H,8),Vector3(side*32.5,H,8))
	w.rail(Vector3(side*26,H,8),Vector3(side*27.5,H,8))
	w.rail(Vector3(side*26,H,-14),Vector3(side*26,H,-1))
	w.rail(Vector3(side*26,H,5),Vector3(side*26,H,8))
	w.plaque("高架阀门   ↑",Vector3(side*30,3.92,28.9),0.42,0,5.92)
	w.strip(Vector3(side*30,3.51,28.9),w.COOL,3.68,0,4.04,12.81)
	for x in [27.26,32.74]:
		w.beam(Vector3(side*x,0,28.88),Vector3(side*x,4.31,28.88),0.21,"iron",true)
	for z in [-7,6]:
		w.strip(Vector3(side*30,10.38,z),w.WARM,3.21,PI/2,3.93,12.6)
	w.station("hide_gantry_%d" % (side+1),"检修柜 · 躲藏",Vector3(side*34.1,H,-7.5),-side*PI/2)
	# From the west landing the shutter is 52 m away; the north bypass is on the left.
	var route := "维护桥   ／   东闸联锁" if side==1 else "维护桥  东闸关闭时左绕北廊"
	# Bolt the board to the outside faces, clear of the eastern shutter.
	w.plaque(route,Vector3(side*26.06,9.52,2),0.40,side*PI/2,5.46)
	for z in [-0.82,4.82]:
		w.box(Vector3(side*26.048,9.52,z),Vector3(0.075,0.23,0.21),"rail")
	for z in [-0.91,4.91]:
		w.beam(Vector3(side*26,H,z),Vector3(side*26,10.72,z),0.169,"iron",true)


static func _crossing(w) -> void:
	# The service bridge is an optional shortcut. It is never the only way out.
	w.slab(-26,26,-1,5,H,"grate")
	for z in [-1,5]:
		w.rail(Vector3(-26,H,z),Vector3(26,H,z))
		for x in range(-24,25,8):
			w.pipe(Vector3(x,H,z),Vector3(x,19.6,z),0.09,"iron")
	w.glove(Vector3(-25.7,H+1.23,4.91),PI/2,"pump_link",true)
	w.gate("pump_link",Vector3(25.87,H,2),6.01,3.38,PI/2)
	w.station("pump_link","维护桥 · 联锁",Vector3(27.14,H,4.93),PI/2,"switch")
	w.strip(Vector3(0,H+4.71,1.82),w.COOL,3.21,0,4.66,15.46)
	w.slab(-35,35,-22,-14,H,"grate")
	for side in [-1,1]:
		w.rail(Vector3(side*35,H,-14),Vector3(side*35,H,-22))
		w.rail(Vector3(side*35,H,-22),Vector3(side*3,H,-22))
		for x in [7,23,34]:
			w.beam(Vector3(x*side,0,-20),Vector3(x*side,H,-20),0.54,"iron",true)
			w.beam(Vector3(x*side,0,-14.42),Vector3(x*side,H,-14.42),0.54,"iron",true)
		w.strip(Vector3(side*20,H+3.87,-17.71),w.WARM,2.48,0,5.51,16.36)
	w.rail(Vector3(-26,H,-14),Vector3(26,H,-14))
	w.station("pump_c","上层阀  +2",Vector3(-4.45,H,-21.31),0,"valve")
	_pressure_gauge(w,Vector3(-4.45,H+2.91,-21.89),0,"+ 2")
	w.strip(Vector3(0,H+4.14,-18.53),w.COOL,3.66,0,4.03,11.42)
	w.ramp(Vector3(0,0,-36),Vector3(0,H,-22),6,"grate",true)
	w.plaque("↓  北排水闸",Vector3(0,H+3.27,-22),0.36,0,5.94)
	for x in [-2.88,2.88]:
		w.beam(Vector3(x,H,-22),Vector3(x,H+3.61,-22),0.12,"iron")


static func _pressure_gauge(w, p: Vector3, yaw: float, value: String) -> void:
	var frame := Basis(U,yaw)
	var n := frame.z
	w.box(p-U*1.35-n*0.25,Vector3(0.246,2.8,0.24),"iron",true,frame)
	w.pipe(p-n*0.266,p,0.89,"rubber")
	w.pipe(p,p+n*0.057,0.77,"chalk")
	w.instruments.add_dial(w,p,yaw,value)
	w.box(p+U*0.96,Vector3(0.61,0.12,0.16),"amber",false,frame)
	w.readout(p+U*1.31,yaw)


static func _drain(w) -> void:
	for x in [-32,-25]:
		var p := Vector3(x,0,-37.2)
		w.pipe(p,p+U*9.8,3.01,"tin")
		w._collider(p+U*4.8,Vector3(6.01,9.61,6.01),Basis.IDENTITY)
		for j in 7:
			w.pipe(p+U*(1.42*j),p+U*(1.42*j+0.27),3.11,"iron")
		w.pipe(p+U*9.81,p+U*11.47,2.16,"engine")
		w.pipe(p+U*11.47,p+U*11.82,2.38,"brass")
	w.plaque("西北冷却    + 2",Vector3(-26.13,4.13,-33.8),0.478,0,7.66,"engine")
	w.readout(Vector3(-26,2.41,-33.41))
	w.station("pump_cool","冷却塔  +2",Vector3(-26,0,-33.44),0,"valve")
	w.strip(Vector3(-26,3.54,-32.41),w.COOL,2.76,0,5.14,13.64)
	for x in [-16,-11,12,17,22,27]:
		w.pipe(Vector3(x,0,-39.82),Vector3(x,14.5,-39.82),1.57,"engine")
		w._collider(Vector3(x,6.3,-39.82),Vector3(3.16,12.6,3.15),Basis.IDENTITY)
		w.pipe(Vector3(x,1.05,-39.82),Vector3(x,1.36,-39.82),1.69,"rust")
		w.pipe(Vector3(x,14.49,-39.82),Vector3(x,14.49,-20.4),1.51,"engine")
	w.plaque("排水闸    标准  7",Vector3(0,5.53,-43.6),0.61,0,9.51,"oxblood")
	w.box(Vector3(0,2.32,-43.68),Vector3(8,4.64,0.34),"iron",true)
	for i in 13:
		w.box(Vector3(0,0.18+i*0.34,-43.44),Vector3(8.14,0.097,0.16),"tin")
	w.readout(Vector3(0,3.12,-43.14))
	w.station("pump_exit","北闸 · 排水",Vector3(0,0,-42.66),0,"switch")
	w.strip(Vector3(0,4.16,-41.74),w.WARM,4.43,0,5.77,14.5)


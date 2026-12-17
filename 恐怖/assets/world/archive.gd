extends RefCounted
## 03 · The wet stacks. The two ramps reach a double bridge; both lower
## galleries remain connected even with the records-room shutter shut.
const U := Vector3.UP
const EchoWell := preload("res://assets/world/echo_well.gd")
const X := Vector3.RIGHT
const Z := Vector3.BACK


static func build(w) -> Dictionary:
	w.slab(-31,31,18,34,0,"plank")
	w.slab(-31,31,-36,-18,0,"pier")
	w.slab(-31,-7,-18,18,0,"plank")
	w.slab(7,31,-18,18,0,"plank")
	w.slab(-31,31,-36,34,14.6,"rock")
	w.sea(Vector3(0,-2.25,0),Vector2(14.6,36.7),0.28)
	w.wall_x(34,-31,31,0,14.6,"rock")
	w.wall_x(-36,-31,31,0,14.6,"rock")
	w.rail(Vector3(-7,0,-18),Vector3(7,0,-18),"brass")
	w.rail(Vector3(-7,0,18),Vector3(7,0,18),"brass")
	for z in [-18,18]:
		w.wall_x(z,-7,7,-3.1,3.0,"pool")
	for side in [-1,1]:
		_gallery(w,side)
		if side < 0:
			w.wall_z(-31,-36,34,0,14.6,"rock")
		w.wall_z(side*7,-18,18,-3.1,3.05,"pool")
		w.rail(Vector3(side*7,0,-18),Vector3(side*7,0,18),"brass")
		for z in [-16,0,15]:
			w.light(Vector3(side*5.4,-0.45,z),w.COOL,1.82,8.24)
		w.plaque("上层阅览桥 ↑",Vector3(side*24,3.47,22.61),0.315,0,4.65,"engine")
		for x in [21.9,26.1]:
			w.beam(Vector3(side*x,0,22.6),Vector3(side*x,3.67,22.6),0.137,"iron",true)
		w.strip(Vector3(side*24,3.14,22.63),w.WARM,2.56,0,2.85,10.91)
		w.strip(Vector3(side*10.9,3.94,21.6),w.COOL,2.84)
	for z in [-27,-17,-7,3,13,23]:
		w.beam(Vector3(-31,12.95,z),Vector3(31,12.95,z),0.44,"iron")
		for x in range(-30,30,5):
			w.beam(Vector3(x,12.95,z),Vector3(x+2.5,14.18,z),0.156,"rust")
			w.beam(Vector3(x+2.5,14.18,z),Vector3(x+5,12.95,z),0.156,"rust")
		w.cable(Vector3(-30,12.65,z),Vector3(30,12.65,z),2.5,0.058)
	w.station("save","安全灯 · 记录",Vector3(-5.24,0,29),PI/2)
	w.station("hide","档案柜 · 躲藏",Vector3(5.31,0,29),-PI/2)
	w.plaque("沉  档  库   ／   17 号声场",Vector3(0,5.42,19.35),0.61,0,11.4,"oxblood")
	w.plaque("← 甲 回铃 · 乙 潮尺     丙 报号 · 湿档 →",Vector3(0,4.36,19.35),0.35,0,11.4)
	for x in [-5.4,5.4]:
		w.pipe(Vector3(x,4.55,19.35),Vector3(x,13.01,19.35),0.034,"rail")
	w.strip(Vector3(0,4.95,26.89),w.WARM,3.46,0,4.55,13.5)
	w.station("archive_a","甲 · 回铃",Vector3(-12.5,0,-11.5),PI/2,"tape")
	w.station("archive_b","乙 · 潮尺",Vector3(-17,5,-10),PI/2,"tape")
	w.station("archive_c","丙 · 报号",Vector3(17,5,-10),-PI/2,"tape")
	w.station("archive_log","湿档 · 旧索引",Vector3(12.5,0,-11.5),-PI/2,"paper")
	w.station("hide_wet","档案柜 · 躲藏",Vector3(12.45,0,12),-PI/2)
	w.station("hide_dry","档案柜 · 躲藏",Vector3(-12.45,0,12),PI/2)
	for interval in [[-5,1],[-20,-15]]:
		w.slab(-8,8,interval[0],interval[1],5,"grate")
		for z in interval:
			w.rail(Vector3(-8,5,z),Vector3(8,5,z),"brass")
			w.beam(Vector3(-8.1,4.53,z),Vector3(8.1,4.53,z),0.25,"iron")
			for x in [-7,7]:
				w.pipe(Vector3(x,5,z),Vector3(x,13.3,z),0.054,"tin")
	w.strip(Vector3(0,8.47,-2.38),w.COOL,3.64,0,3.81,14)
	w.strip(Vector3(0,8.47,-17.29),w.WARM,3.64,0,3.81,14)
	_tape_vault(w)
	_fallen_pages(w)
	EchoWell.build(w)
	w.location("南侧借阅台",Vector3(0,0,26),10)
	w.location("甲 · 回铃",Vector3(-12,0,-11),6.5)
	w.location("乙 · 潮尺",Vector3(-17,5,-10),6.5)
	w.location("丙 · 报号",Vector3(17,5,-10),6.5)
	w.location("湿档排水道",Vector3(12,0,-11),6.5)
	w.location("高架阅览桥",Vector3(0,5,-2),8)
	w.location("北侧录音室",Vector3(0,0,-26),11)
	var patrol: Array[Vector3] = [Vector3(-24,0,25),Vector3(-24,0,22),Vector3(-24,5,6),
		Vector3(-24,5,-2),Vector3(24,5,-2),Vector3(24,5,6),Vector3(24,0,22),Vector3(24,0,25),
		Vector3(9,0,25),Vector3(9,0,-21.6),Vector3(-9,0,-21.6),Vector3(-9,0,25)]
	return {"spawn":Vector3(0,0.06,31.56),"yaw":0.0,"patrol":patrol}


static func _gallery(w,side: int) -> void:
	w.slab(side*8,side*30,-21,6,5,"plank")
	w.ramp(Vector3(side*24,0,22),Vector3(side*24,5,6),4,"grate",true)
	for interval in [[8,22],[26,30]]:
		w.rail(Vector3(side*interval[0],5,6),Vector3(side*interval[1],5,6),"brass")
	w.rail(Vector3(side*8,5,-21),Vector3(side*30,5,-21),"brass")
	w.rail(Vector3(side*30,5,-21),Vector3(side*30,5,6),"brass")
	for interval in [[-21,-20],[-15,-5],[1,6]]:
		w.rail(Vector3(side*8,5,interval[0]),Vector3(side*8,5,interval[1]),"brass")
	for x in [8.13,20.25,29.49]:
		for z in [-20.47,-5.64,5.51]:
			w.beam(Vector3(side*x,0,z),Vector3(side*x,4.89,z),0.38,"iron",true)
			w.beam(Vector3(side*x,3.43,z),Vector3(side*(x-1.17),4.78,z),0.18,"brass")
	for x in [15,20,28]:
		for z in [-12,10]:
			_stack(w,Vector3(side*x,0,z),6)
	for x in [11,20,27]:
		_stack(w,Vector3(side*x,5,-10.34),4)
	for z in [-13,2,14]:
		w.strip(Vector3(side*11,4.08,z),w.WARM if z<0 else w.COOL,1.94,PI/2,2.1,10.1)
	for z in [-16,2]:
		w.strip(Vector3(side*17.31,8.56,z),w.WARM,3.29,0,4.15,13.2)
	w.station("hide_upper_%d" % (side+1),"保管柜 · 躲藏",Vector3(side*27.85,5,2.67),-side*PI/2)
	# Centre both faces between the bridge and the reel; the old offset
	# tucked the return note under the objective card at a level gaze.
	var aisle := Vector3(side*15,7.94,-5.46)
	w.plaque("乙   潮尺" if side < 0 else "丙   报号",aisle,0.408,0,4.8)
	w.text3("下楼走南坡",aisle-Z*0.061,0.408,PI)
	w.plaque("南坡   ／   借阅台",Vector3(side*24,8.16,3),0.45,PI,4.8,"engine")
	for x in [21.93,26.07]:
		w.pipe(Vector3(side*x,8.14,3),Vector3(side*x,12.95,3),0.025,"rail")
	for x in [12.94,17.06]:
		var hook := Vector3(side*x,12.89,aisle.z)
		w.beam(Vector3(side*x,hook.y,-7),hook+Z*0.06,0.08,"iron")
		w.pipe(Vector3(hook.x,aisle.y,aisle.z),hook,0.025,"rail")
	w.plaque("甲   回铃" if side < 0 else "湿档   旧索引",Vector3(side*11.3,3.36,-6.52),0.34,0,4.26)
	for x in [9.51,13.17]:
		w.pipe(Vector3(side*x,3.34,-6.52),Vector3(side*x,4.79,-6.52),0.021,"rail")


static func _stack(w,p: Vector3,bays: int) -> void:
	var length := bays*1.56
	var start := p - Z*(length*0.5)
	# A single box represents all the shelf backs for physics. Spines, tabs and
	# shelf lips share batched meshes, independent of the number of old records.
	w.box(p + U*1.57,Vector3(0.26,3.14,length),"varnish")
	for j in range(bays+1):
		w.box(start+U*1.58+Z*(j*1.56),Vector3(0.91,3.16,0.115),"iron")
	for i in 6:
		w.box(p+U*(0.10+i*0.596),Vector3(0.93,0.087,length),"oak")
	for j in bays:
		for i in 5:
			var center := start+Z*(0.78+j*1.56)+U*(0.388+i*0.596)
			if (i*5+j*3+int(p.x))%9==0:
				continue
			var tone: String = ["paper","cloth","bleach","oak","oxblood"][absi(i*3+j+int(p.x))%5]
			w.box(center,Vector3(0.801,0.457,1.371),tone)
			for dx in [-1,1]:
				w.box(center+X*dx*0.405,Vector3(0.027,0.141,0.46),"rubber")
				w.box(center+X*dx*0.421,Vector3(0.012,0.097,0.33),"paper")
	w._collider(p+U*1.58,Vector3(0.93,3.16,length),Basis.IDENTITY)


static func _tape_vault(w) -> void:
	w.wall_x(-29,-31,-24,0,6.03,"iron")
	w.wall_x(-29,-19,-2.48,0,6.03,"iron")
	w.wall_x(-29,2.48,31,0,6.03,"iron")
	w.wall_x(-29,-2.48,2.48,3.29,2.75,"iron")
	w.wall_x(-29,-24,-19,3.29,2.75,"iron")
	w.slab(-31,31,-36,-29,6.25,"iron")
	w.gate("archive_log",Vector3(0,0,-29),4.96,3.32)
	w.plaque("索引捷径    ／    常规出口向西 ←",Vector3(0,3.94,-28.72),0.368,0,8.72)
	w.plaque("货梯  ↑",Vector3(-21.5,3.94,-28.72),0.42,0,5.64,"engine")
	w.strip(Vector3(-21.5,3.13,-28.36),w.COOL,2.71)
	w.station("archive_deck","北侧磁带机",Vector3(-4.3,0,-27.88),0,"tape")
	w.readout(Vector3(-4.3,2.031,-27.83))
	# Both boards share a single mounting plane. A rear-wall stencil would
	# be occluded by the fault strip from the standing and low eye heights.
	for post in [-5.375,-3.225]:
		w.box(Vector3(post,2.517,-28.322),Vector3(.08,.106,.931),"iron")
	w.plaque("潮尺  →  报号  →  回铃",Vector3(-4.731,2.558,-27.837),0.258,0,4.49,"oxblood")
	for x in [-11.4,-8.34,7.36,10.62]:
		w.box(Vector3(x,1.47,-27.78),Vector3(2.9,2.94,1.21),"rubber",true)
		for dx in [-0.61,0.61]:
			var center := Vector3(x+dx,1.96,-27.13)
			w.pipe(center,center+Z*0.066,0.568,"tin")
			w.pipe(center,center+Z*0.093,0.13,"rubber")
			w.hoop(center+Z*0.078,Z,0.29,0.037,"varnish",12)
			for j in 4:
				w.box(Vector3(x+dx,0.44+j*0.184,-27.13),Vector3(1.03,0.06,0.067),"ink" if j!=2 else "amber")
	w.strip(Vector3(-5,3.69,-25.5),w.WARM,3.12)
	w.strip(Vector3(6.4,3.69,-25.5),w.COOL,3.12)
	w.strip(Vector3(-11.47,4.22,-32.5),w.WARM,2.44,0,4.09,14.04)
	w.station("archive_exit","货梯 · 低水厅",Vector3(0,0,-35.18))
	w.box(Vector3(0,2.1,-35.72),Vector3(5.31,4.2,0.138),"engine",true)
	w.plaque("B 3    /    低 水 厅",Vector3(0,3.58,-35.56),0.35,0,5.19)
	w.strip(Vector3(0,3.15,-34.69),w.COOL,2.78)


static func _fallen_pages(w) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 217
	for i in 102:
		var x := rng.randf_range(8.3,14.6) if i%3==0 else rng.randf_range(-13.5,-8.6)
		var z := rng.randf_range(-20.3,21.7)
		var turn := Basis(U,rng.randf_range(-2.17,2.17))
		var center := Vector3(x,0.009+0.002*(i%7),z)
		w.box(center,Vector3(0.247,0.006,0.331),"paper" if i%3!=0 else "bleach",false,turn)
		w.box(center+turn.z*0.087+U*0.004,Vector3(0.183,0.002,0.028),"varnish",false,turn)
	for side in [-1,1]:
		w.cable(Vector3(5*side,4.43,-17.32),Vector3(3*side,-2.71,-12.21),1.44,0.067)


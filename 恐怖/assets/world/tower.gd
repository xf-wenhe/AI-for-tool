extends RefCounted
## 05 · Northern light. Six flights climb 37.2m around the enclosed shaft.
## The relay projects over the sea on a cantilever, the lamp room crosses the
## shaft inside, and the roof returns outside for the irreversible broadcast.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const H := 6.2
const TOP := 37.2


static func build(w) -> Dictionary:
	w.sea(Vector3(0,-5,0),Vector2(340,340))
	w.slab(-18,18,-18,24,0,"pier",0.86)
	for side: int in [-1,1]:
		w.rail(Vector3(side*18,0,-18),Vector3(side*18,0,24),"rail")
		w.rail(Vector3(0,0,24),Vector3(side*18,0,24),"rail")
		w.rail(Vector3(0,0,-18),Vector3(side*18,0,-18),"rail")
		w.pipe(Vector3(side*4.64,-8,20),Vector3(side*4.64,0,20),1.12,"rock")
		w.pipe(Vector3(side*4.64,-8,-13.1),Vector3(side*4.64,0,-13.1),1.12,"rock")
		for end: int in [-1,1]:
			var corner := Vector3(side*18.33,-7.2,end*18.33)
			w.beam(corner,corner+U*45.43,0.61,"iron")
			w.box(corner+U*45.63,Vector3(0.41,0.44,0.41),"red")
			for i in 3:
				var a := corner + U*(7.2 + i*H*2)
				w.beam(a,a+U*(H*2)-Z*end*36.66,0.31,"iron")
				if end > 0:
					w.beam(a,a+U*(H*2)-X*side*36.66,0.31,"iron")
	w.pipe(Vector3(0,-7,0),Vector3(0,31,0),8.69,"salt")
	w._collider(Vector3(0,15.45,0),Vector3(13.01,31.03,13.01),Basis.IDENTITY)
	w._collider(Vector3(0,15.45,0),Vector3(16.91,31.03,6.57),Basis.IDENTITY)
	w._collider(Vector3(0,15.45,0),Vector3(6.57,31.03,16.91),Basis.IDENTITY)
	for i in 5:
		w.pipe(Vector3(0,i*H+3.08,0),Vector3(0,i*H+4.11,0),8.75,"oxblood")
		w.pipe(Vector3(0,i*H+5.52,0),Vector3(0,i*H+5.87,0),8.89,"iron")
		for j in 18:
			var frame := Basis(U,TAU*j/18.0)
			var point := frame.z*8.71 + U*(i*H+2.01)
			w.box(point,Vector3(0.81,1.61,0.152),"rubber",false,frame)
			w.box(point+frame.z*0.083,Vector3(0.64,1.37,0.095),"amber" if (j+2*i)%5==0 else "ink",false,frame)
	w.station("tower_lens","基座 · 装回透镜",Vector3(0,0,9.29),0,"lens")
	w.plaque("北  塔    /    光 学 基 座",Vector3(0,4.39,8.99),0.479,0,8.22)
	w.plaque("上行楼梯 →",Vector3(4.17,2.47,8.77),0.344,0,4.34)
	w.strip(Vector3(0,3.66,9.51),w.WARM,3.19,0,4.18,12.4)
	w.station("save","安全灯 · 记录",Vector3(-5.8,0,18),PI/2)
	w.station("hide","维护柜 · 躲藏",Vector3(5.8,0,18),-PI/2)
	w.crate(Vector3(-11.72,0,11.93),Vector3(2.5,1.84,2.1))
	w.crate(Vector3(-15.1,0,-2.14),Vector3(2.17,2.47,3.68),"iron")
	w.crate(Vector3(1.6,0,-12.67),Vector3(4.83,1.17,2.17),"plank")
	_flights(w)
	_relay(w)
	_lantern(w)
	_roof(w)
	_distant(w)
	w.location("光学基座",Vector3(0,0,14),9)
	w.location("悬臂继电室",Vector3(-8,H*2,-23),10)
	w.location("外塔南梯",Vector3(0,H*3.5,13.5),10)
	w.location("灯室",Vector3(0,31,-6),12)
	w.location("天台确认区",Vector3(0,TOP,13),10)
	# The listener never starts beside the entrance. Its deliberate return trip
	# makes the visitor and the echo cross paths at different landings each run.
	var patrol: Array[Vector3] = [
		Vector3(-13,18.6,13.5),Vector3(-13,18.6,10),Vector3(-13,12.4,-10),Vector3(-13,12.4,-13.5),
		Vector3(-9,12.4,-13.5),Vector3(9,6.2,-13.5),Vector3(13,6.2,-13.5),Vector3(13,6.2,-10),
		Vector3(13,0,10),Vector3(13,0,13.5),Vector3(0,0,13.5)]
	for i in range(patrol.size()-2,-1,-1):
		patrol.append(patrol[i])
	var higher: Array[Vector3] = [Vector3(-9,18.6,13.5),Vector3(9,24.8,13.5),Vector3(13,24.8,13.5),
		Vector3(13,24.8,10),Vector3(13,31,-10),Vector3(13,31,-13.5),Vector3(0,31,-13.5)]
	patrol.append_array(higher)
	for i in range(higher.size()-2,-1,-1):
		patrol.append(higher[i])
	return {"spawn":Vector3(0,0.06,21.47),"yaw":0.0,"patrol":patrol}


static func _flights(w) -> void:
	w.ramp(Vector3(13,0,10),Vector3(13,6.2,-10),7,"grate",true)
	w.ramp(Vector3(9,6.2,-13.5),Vector3(-9,12.4,-13.5),7,"grate")
	w.ramp(Vector3(-13,12.4,-10),Vector3(-13,18.6,10),7,"grate",true)
	w.ramp(Vector3(-9,18.6,13.5),Vector3(9,24.8,13.5),7,"grate")
	w.ramp(Vector3(13,24.8,10),Vector3(13,31,-10),7,"grate",true)
	w.ramp(Vector3(-13,31,-10),Vector3(-13,37.2,10),7,"grate",true)
	for item in [[1,-1,6.2,1],[-1,-1,12.4,2],[-1,1,18.6,3],[1,1,24.8,4],[1,-1,31.0,5],[-1,-1,31.0,5]]:
		var sx: int = item[0]
		var sz: int = item[1]
		var y: float = item[2]
		var floor_no: int = item[3]
		w.slab(9*sx,17*sx,10*sz,17*sz,y,"grate")
		w.rail(Vector3(17*sx,y,10*sz),Vector3(17*sx,y,17*sz))
		if floor_no == 2:
			w.rail(Vector3(-17,y,-17),Vector3(-15.5,y,-17))
			w.rail(Vector3(-10.5,y,-17),Vector3(-9,y,-17))
		else:
			w.rail(Vector3(9*sx,y,17*sz),Vector3(17*sx,y,17*sz))
		w.rail(Vector3(9*sx,y,10*sz),Vector3(9.5*sx,y,10*sz))
		w.rail(Vector3(16.5*sx,y,10*sz),Vector3(17*sx,y,10*sz))
		w.beam(Vector3(16.72*sx,y,16.62*sz),Vector3(16.72*sx,y+4.34,16.62*sz),0.173,"iron",true)
		w.strip(Vector3(15.54*sx,y+4.14,16.5*sz),w.WARM if floor_no%2==1 else w.COOL,2.47,0,3.36,12.3)
		w.plaque("%02d" % floor_no,Vector3(16.36*sx,y+2.82,15.92*sz),0.59,-sx*PI/2,1.82,"oxblood")
		if floor_no < 5:
			w.station("hide_tower_%d" % floor_no,"维护柜 · 躲藏",Vector3(16.18*sx,y,11.56*sz),-sx*PI/2)
	w.plaque("02   继电室 ↑",Vector3(-13,15.65,-17),0.355,0,5.07)
	w.plaque("05   灯室  ←",Vector3(13,34.18,-16.58),0.367,0,5.73)
	for side in [-1,1]:
		w.pipe(Vector3(-13+2.38*side,12.4,-17),Vector3(-13+2.38*side,15.81,-17),0.071,"iron")


static func _relay(w) -> void:
	w.slab(-17,7,-29,-17,12.4,"plank")
	w.slab(-17,7,-29,-17,17.41,"iron")
	w.wall_z(-17,-29,-17,12.4,5,"engine")
	w.wall_z(7,-29,-17,12.4,5,"engine")
	w.wall_x(-29,-17,7,12.4,5,"iron")
	w.wall_x(-17,-17,-15.5,12.4,5,"engine")
	w.wall_x(-17,-10.5,7,12.4,5,"engine")
	w.wall_x(-17,-15.5,-10.5,15.72,1.69,"engine")
	for x in [-15.6,-8,0,6]:
		w.beam(Vector3(x,1.35,-17.4),Vector3(x,12.21,-28),0.6,"iron")
		w.cable(Vector3(x,27.2,-17.7),Vector3(x,17.4,-28.9),0.97,0.082,"iron")
	for x in [-8.46,-4.35,-0.24]:
		w.box(Vector3(x,13.91,-23.2),Vector3(1.12,3.02,5.4),"rubber",true)
		for y in 7:
			w.box(Vector3(x,12.65+0.42*y,-23.2),Vector3(1.22,0.35,5.24),"iron")
			for j in 6:
				w.box(Vector3(x+0.09,12.69+0.42*y,-21.04-j*0.85),Vector3(1.26,0.071,0.39),"amber" if (j+y)%6==0 else "ink")
		w.cable(Vector3(x,15.24,-23),Vector3(x,16.94,-17.33),1.78)
	w.strip(Vector3(-13,16.48,-22),w.WARM,2.6)
	w.strip(Vector3(-4,16.48,-27),w.COOL,2.8)
	w.strip(Vector3(3.32,16.48,-22),w.COOL,2.8)
	w.station("tower_relay","中层 · 继电器",Vector3(4,12.4,-28.23),0,"switch")
	w.station("hide_relay","维护柜 · 躲藏",Vector3(4,12.4,-17.88),PI)
	w.text3("先听，后说。",Vector3(4,14.58,-28.67),0.14)
	w.condition("tower_relay",w.text3("别  说",Vector3(4.77,14.46,-28.63),0.155,0,w.DANGER))
	w.plaque("不可接入第七路",Vector3(3.96,15.21,-28.71),0.223,0,4.01,"oxblood")
	w.plaque("返回楼梯 ↑",Vector3(-13,15.99,-17.3),0.29,PI,4.93)


static func _lantern(w) -> void:
	w.slab(-9,9,-17,9,31,"plank")
	w.wall_x(-17,-9,9,31,6.09,"engine")
	w.wall_x(9,-9,9,31,6.09,"engine")
	for side in [-1,1]:
		w.wall_z(9*side,-10,9,31,6.09,"engine")
		w.wall_z(9*side,-17,-10,34.39,2.77,"iron")
		for z in range(-8,9,3):
			w.box(Vector3(side*8.75,33.29,z),Vector3(0.2,2.78,2.28),"ink")
			w.box(Vector3(side*8.61,32.02,z),Vector3(0.11,0.12,2.23),"brass")
		w.strip(Vector3(5.38*side,35.29,-8.06),w.WARM if side<0 else w.COOL,2.62,PI/2,3.54,11.41)
		w.strip(Vector3(5.38*side,35.29,5.16),w.COOL,2.62,PI/2,2.62,10.38)
	w.strip(Vector3(0,35.44,-14.15),w.WARM,3.74)
	w.plaque("←  屋顶    ／    灯  室",Vector3(0,34.61,-16.73),0.402,0,7.46,"oxblood")
	w.station("tower_log","灯室 · 黑匣记录",Vector3(-7.98,31,-6.49),PI/2,"tape")
	w.readout(Vector3(8.28,33.42,-6.49),-PI/2)
	w.station("tower_signal","应急广播 · 试听",Vector3(7.98,31,-6.49),-PI/2,"radio")
	w.station("hide_lamp","维护柜 · 躲藏",Vector3(-7.96,31,5.97),PI/2)
	w.pipe(Vector3(0,31,0),Vector3(0,36.88,0),1.24,"brass")
	w._collider(Vector3(0,33.81,0),Vector3(4.56,5.6,4.56),Basis.IDENTITY)
	for i in 11:
		w.pipe(Vector3(0,31.77+i*0.398,0),Vector3(0,31.94+i*0.398,0),2.2,"brass" if i%2==0 else "amber")
	for i in 8:
		var frame := Basis(U,i*TAU/8.0)
		var p := frame.z*2.29
		w.beam(p+U*31,p+U*36.9,0.118,"iron")
	w.light(Vector3(0,33.46,-3.16),w.WARM,3.74,10.55)
	w.table(Vector3(5.26,31,-3.66),3.86,0.95,1.01,"varnish")
	for x in [4.11,6.39]:
		w.pipe(Vector3(x,32.01,-3.66),Vector3(x,32.51,-3.66),0.031,"rail")
		w.pipe(Vector3(x,32.49,-3.66),Vector3(x,32.61,-3.91),0.097,"rubber")
		w.cable(Vector3(x,32.07,-3.66),Vector3(7.77,31.3,-6.49),0.44,0.025)
	w.plaque("天台   ／   出门左转",Vector3(-8.61,34.88,-13.5),0.50,PI/2,5.68,"engine")


static func _roof(w) -> void:
	w.slab(-17,17,10,17,TOP,"grate")
	w.slab(-9,17,-17,10,TOP,"grate")
	w.rail(Vector3(-17,TOP,10),Vector3(-17,TOP,17))
	w.rail(Vector3(-17,TOP,17),Vector3(17,TOP,17))
	w.rail(Vector3(17,TOP,17),Vector3(17,TOP,-17))
	w.rail(Vector3(17,TOP,-17),Vector3(-9,TOP,-17))
	w.rail(Vector3(-9,TOP,-17),Vector3(-9,TOP,10))
	w.rail(Vector3(-9.5,TOP,10),Vector3(-9,TOP,10))
	w.rail(Vector3(-17,TOP,10),Vector3(-16.5,TOP,10))
	var p := Vector3(0,TOP,0)
	w.pipe(p,p+U*1.35,5.21,"iron")
	w.pipe(p+U*1.35,p+U*6.9,2.11,"amber")
	w.pipe(p+U*6.92,p+U*7.46,5.16,"iron")
	w.ball(p+U*7.43,Vector3(10.23,5.62,10.23),"engine")
	w._collider(p+U*3.65,Vector3(9.48,7.31,9.48),Basis.IDENTITY)
	for j in 12:
		var edge := Basis(U,j*TAU/12.0).z*4.78
		w.pipe(p+edge+U*1.29,p+edge+U*7.19,0.13,"brass")
	var sweep = w.rotor(p+U*4.05,U,0.33)
	for side in [-1,1]:
		w.scenery_mesh(sweep,"box",Vector3(0,0,2.45*side),Vector3(3.43,4.48,0.43),"pearl")
		for j in 7:
			w.scenery_mesh(sweep,"box",Vector3(0,j*0.621-1.85,2.71*side),Vector3(3.54,0.079,0.114),"brass")
	w.signal_optics.append(sweep)
	w.signal_optics.append(w.light(p+U*4.19+Z*5.28,w.WARM,6.86,18.72))
	w.station("tower_exit","天台 · 执行预案",Vector3(0,TOP,13.62),-PI/2,"radio")
	w.readout(Vector3(0.12,TOP+2.23,13.62),-PI/2)
	w.plaque("北堤   ／   最终确认",Vector3(0.17,TOP+2.89,13.62),0.28,-PI/2,4.58)
	for z in [11.43,15.81]:
		w.pipe(Vector3(0.17,TOP,z),Vector3(0.17,TOP+3.18,z),0.052,"iron")
	for x in [11.84,15.49]:
		w.beam(Vector3(x,TOP,-8),Vector3(13.66,TOP+17,-8),0.14,"iron",true)
		w.cable(Vector3(13.66,TOP+16.7,-8),Vector3(x,TOP+0.1,5),0.93)
	for j in 7:
		w.beam(Vector3(11.84+j*0.176,TOP+j*1.71,-8),Vector3(15.49-j*0.176,TOP+(j+1)*1.71,-8),0.116,"iron")
	w.ball(Vector3(13.66,TOP+17,-8),Vector3(0.59,0.59,0.59),"red")


static func _distant(w) -> void:
	for j in 22:
		var basis := Basis(U,j*TAU/22.0)
		var coast := basis.z*(88.0 + sin(j*1.13)*24.0)
		w.ball(coast-U*9.66,Vector3(36.32,18.0+cos(j*2.39)*13.0,42.21),"rock")
	for j in 16:
		var p := Vector3(46.5+j*2.61,-5,34.51+sin(j*2.71)*9.11)
		w.box(p+U*3,Vector3(2.6,6,4.79),"iron")
		w.box(p+U*6.53,Vector3(0.34,0.25,0.36),"red" if j%7==0 else "amber")
	for x in [-51,-48]:
		w.pipe(Vector3(x,-5,-42),Vector3(x,9,-42),1.49,"iron")
		w.pipe(Vector3(x,7,-42),Vector3(x,8,-42),1.51,"oxblood")
	w.box(Vector3(-49,-2.28,-34),Vector3(11.51,6.86,42.71),"black")
	w.box(Vector3(-49,2.99,-39),Vector3(9.44,5.91,11.53),"iron")
	w.box(Vector3(-49,4.42,-33.14),Vector3(8.69,0.46,0.21),"amber")
	w.pipe(Vector3(-49,5,-39),Vector3(-49,15,-39),0.18,"iron")
	w.ball(Vector3(-49,15,-39),Vector3(0.61,0.61,0.61),"red")


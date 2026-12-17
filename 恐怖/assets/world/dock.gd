extends RefCounted
## 01 · The island stands on two independent piles. A 26 m gangway approaches
## the apron; north-east is elevated, not joined to the radio-room roof.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK


static func build(w) -> Dictionary:
	w.sea(Vector3(0,-1.75,0),Vector2(300,310))
	w.slab(-3.6,3.6,17,43,0,"plank")
	w.slab(-25,25,-16,17,0,"pier",1.1)
	w.slab(-8,8,-31,-16,0,"plank")
	w.slab(10,24,-42,-29,3.5,"grate",0.48)
	w.ramp(Vector3(16,0,-16),Vector3(16,3.5,-29),5.2)
	w.rail(Vector3(-3.6,0,43),Vector3(3.6,0,43))
	for side in [-1,1]:
		w.rail(Vector3(side*3.6,0,17),Vector3(side*3.6,0,43),"rail")
		w.rail(Vector3(side*3.6,0,17),Vector3(side*25,0,17))
		w.rail(Vector3(side*25,0,17),Vector3(side*25,0,-16))
		for z in range(18,44,4):
			w.pipe(Vector3(side*3.37,-3,z),Vector3(side*3.37,0,z),0.23,"plank")
			w.box(Vector3(side*3.34,0.062,z),Vector3(0.22,0.12,0.64),"amber")
		for z in [21,31,41]:
			var foot := Vector3(side * 3.39,0,z)
			w.pipe(foot,foot+U*4.9,0.083,"iron")
			w.pipe(foot+U*4.85,foot+U*4.85-X*side*1.27,0.075,"iron")
			w.box(foot+U*4.7-X*side*1.1,Vector3(0.66,0.16,0.32),"warm" if side<0 else "ink")
			if side < 0:
				w.light(foot+U*4.35+X*1.1,w.WARM,3.65,10.1)
			if z < 41:
				w.cable(foot+U*4.83,foot+U*4.83+Z*10,1.36)
			w.hoop(foot+U*1.31-X*side*0.11,X,0.39,0.085,"oxblood")
			w.box(foot+U*1.69-X*side*0.11,Vector3(0.195,0.182,0.22),"bleach")
	w.rail(Vector3(-25,0,-16),Vector3(-8,0,-16))
	w.rail(Vector3(8,0,-16),Vector3(13.4,0,-16))
	w.rail(Vector3(18.6,0,-16),Vector3(25,0,-16))
	w.rail(Vector3(10,3.5,-29),Vector3(13.4,3.5,-29))
	w.rail(Vector3(18.6,3.5,-29),Vector3(24,3.5,-29))
	w.rail(Vector3(10,3.5,-29),Vector3(10,3.5,-42))
	w.rail(Vector3(24,3.5,-29),Vector3(24,3.5,-42))
	w.wall_x(-42,10,24,3.5,7,"rock")
	for x in [12,22]:
		for z in [-31,-41]:
			w.pipe(Vector3(x,-4,z),Vector3(x,3.5,z),0.69,"rock")
	for x in [13.2,18.8]:
		w.box(Vector3(x,5.62,-41.35),Vector3(0.55,4.24,0.66),"iron",true)
	w.box(Vector3(16,5.33,-41.76),Vector3(5.4,3.7,0.3),"engine",true)
	for j in 12:
		w.box(Vector3(16,3.59+j*0.3,-41.55),Vector3(5.4,0.08,0.12),"rail")
	w.plaque("北闸    ／    深井门诊",Vector3(16,7.61,-41.47),0.36,0,6.3)
	w.strip(Vector3(16,7.11,-40.64),w.COOL,3.7)
	w.station("dock_exit","北闸升降机",Vector3(16,3.5,-40.7))
	w.station("save","安全灯 · 记录",Vector3(-2.78,0,33),PI/2)
	w.station("hide","更衣柜 · 躲藏",Vector3(2.81,0,24),-PI/2)
	w.plaque("← 配电工棚     北堤站     货吊 →",Vector3(0,4.83,18.29),0.44,0,8.0,"engine")
	for side in [-1,1]:
		w.beam(Vector3(side*3.39,0,18.2),Vector3(side*3.39,5.52,18.2),0.24,"iron",true)
		w.box(Vector3(side*3.39,5.67,18.2),Vector3(0.17,0.24,0.17),"red")
		w.beam(Vector3(side*3.39,2.84,18.2),Vector3(side*1.87,4.74,18.2),0.159,"rust")
	w.strip(Vector3(0,4.21,18.2),w.WARM,3.5)
	w.plaque("涨潮后请勿应答第二遍呼叫",Vector3(3.16,1.75,28),0.19,-PI/2,3.42,"oxblood")
	_shed(w)
	_crane(w)
	_radio(w)
	_horizon(w)
	for x in [-4.2,4.2]:
		for z in range(-13,16,3):
			w.box(Vector3(x,0.009,z),Vector3(0.12,0.015,1.72),"safety")
	for x in [13.55,18.45]:
		w.beam(Vector3(x,0,-14.83),Vector3(x,4,-14.83),0.17,"iron",true)
	w.plaque("北 闸   ↑",Vector3(16,3.55,-14.82),0.42,0,5.0)
	w.strip(Vector3(16,3.18,-14.83),w.COOL)
	w.rain_zone(Vector3(0.85,10.2,31),Vector3(7,5.2,13.75))
	w.rain_zone(Vector3(0.75,10.2,14.3),Vector3(27,5.2,2.95))
	w.rain_zone(Vector3(10.8,10.2,-2.3),Vector3(15,5.2,13.4))
	w.rain_zone(Vector3(17.7,12,-28.4),Vector3(8.3,4.4,13.4))
	w.location("引桥",Vector3(0,0,30),13)
	w.location("西侧检修棚",Vector3(-15,0,0),11)
	w.location("东吊场",Vector3(15,0,0),12)
	w.location("潮讯室",Vector3(0,0,-23),9)
	w.location("北堤升降闸",Vector3(16,3.5,-35),8)
	var patrol: Array[Vector3] = [Vector3(10,0,-12),Vector3(1,0,-12),Vector3(1,0,12),Vector3(-12,0,12),
		Vector3(-12,0,6),Vector3(-9,0,6),Vector3(-9,0,-6),Vector3(-4,0,-6),Vector3(-4,0,12),Vector3(10,0,12),
		Vector3(10,0,0),Vector3(19,0,0),Vector3(19,0,-12)]
	var spawn := Vector3(0,0.06,39)
	# The playable path includes a secondary entrance, not a compulsory retrace.
	w.walks.append([spawn,Vector3(0,0,12),Vector3(-12,0,12),Vector3(-12,0,6),Vector3(-9,0,6),Vector3(-9,0,-6),
		Vector3(-4,0,-6),Vector3(0,0,-6),Vector3(0,0,-20),Vector3(0,0,-6),Vector3(10,0,-6),
		Vector3(10,0,0),Vector3(19,0,0),Vector3(19,0,-12),Vector3(16,0,-12),Vector3(16,0,-16),Vector3(16,3.5,-29),
		Vector3(16,3.5,-38)])
	return {"spawn":spawn, "yaw":0.0, "patrol":patrol}


static func _shed(w) -> void:
	w.wall_z(-22,-11,10,0,4.9,"engine")
	w.wall_x(-11,-22,-7,0,4.9,"engine")
	w.wall_x(10,-22,-14,0,4.9,"engine")
	w.wall_x(10,-10,-7,0,4.9,"engine")
	w.wall_x(10,-14,-10,3.36,1.54,"iron")
	w.wall_z(-7,-11,-8,0,4.9,"engine")
	w.wall_z(-7,-4,10,0,4.9,"engine")
	w.wall_z(-7,-8,-4,3.36,1.54,"iron")
	w.slab(-22.65,-6.35,-11.7,10.76,5.1,"tin")
	for z in [-10,-5,0,5,10]:
		w.beam(Vector3(-22,4.48,z),Vector3(-7,4.48,z),0.25,"iron")
		if z != -5:
			w.box(Vector3(-6.77,2.35,z),Vector3(0.21,4.7,0.23),"rust")
	w.plaque("01   西侧配电",Vector3(-12,3.94,10.23),0.4,0,5.8)
	w.plaque("工棚 ←",Vector3(-6.77,3.88,-6),0.37,PI/2,5.1)
	w.strip(Vector3(-12,3.21,10.35),w.WARM,2.1)
	w.strip(Vector3(-15,4.18,4),w.COOL,2.43)
	w.strip(Vector3(-15,4.18,-6),w.WARM,2.43)
	for lamp_x in [-19,-15,-10]:
		for lamp_z in [-8,6]:
			w.circuit_lamp(Vector3(lamp_x,3.75,lamp_z))
	w.station("dock_power","应急配电",Vector3(-16,0,-10.16),0,"switch")
	w.station("dock_log","检修簿",Vector3(-21.21,0,6.6),PI/2,"paper")
	w.station("hide_shed","工具柜 · 躲藏",Vector3(-21.12,0,-7.3),PI/2)
	w.table(Vector3(-15.5,0,0.83),6.05,1.96)
	for i in 8:
		w.pipe(Vector3(-17 + i*0.52,0.893,1),Vector3(-17+i*0.52,1.09,1),0.12,"brass" if i%2==0 else "iron")
	w.crate(Vector3(-19.6,0,-2.15),Vector3(2.8,2.1,2.85))
	w.crate(Vector3(-13,0,-4.55),Vector3(2.5,1.45,2.4),"plank")
	w.crate(Vector3(-16.6,0,7.56),Vector3(2.6,1.94,1.85))
	w.cable(Vector3(-16,4.4,-10.72),Vector3(-16,4.4,7.82),1.2)
	w.table(Vector3(-20.93,0,3.83),1.48,1.85)
	w.box(Vector3(-20.78,0.926,3.89),Vector3(0.55,0.061,0.79),"paper")
	w.hoop(Vector3(-20.46,0.921,3.53),U,0.119,0.014,"blue",16)
	w.plaque("停讯  17′  不要复诵",Vector3(-21.76,2.31,6.55),0.23,PI/2,3.72,"oxblood")
	for x in [-19,-18.4,-17.8]:
		w.pipe(Vector3(x,0,-10.52),Vector3(x,4.6,-10.52),0.145,"rust")


static func _crane(w) -> void:
	# Portal crane with trolley, dangling spreader, chain hoists and lost load.
	for x in [6.1,22.24]:
		w.box(Vector3(x,0.031,0.4),Vector3(0.16,0.06,30.5),"rail")
		for z in [-9,9]:
			var base := Vector3(x,0,z)
			w.box(base+U*0.4,Vector3(1.8,0.8,2.55),"iron",true)
			w.beam(base + U*0.72,Vector3(x,12,z*0.54),0.74,"safety",true)
			w.beam(base + U*0.72,Vector3(x,6.7,0),0.28,"rust")
		w.beam(Vector3(x,11.87,-5.4),Vector3(x,11.87,5.4),0.7,"safety")
	for z in [-4.76,4.76]:
		w.beam(Vector3(4.6,12.36,z),Vector3(24,12.36,z),1.02,"safety")
		w.box(Vector3(21.8,13.11,z),Vector3(0.27,0.45,0.27),"red")
		for i in 10:
			w.beam(Vector3(5+i*1.85,12.8,z),Vector3(6.84+i*1.85,14.35,z),0.19,"rust")
		w.beam(Vector3(4.6,14.35,z),Vector3(24,14.35,z),0.25,"rust")
	w.box(Vector3(13.1,11.92,0),Vector3(2.83,1.21,10.2),"oxblood")
	w.box(Vector3(13.1,6.4,0),Vector3(3.2,0.42,5.16),"iron")
	for x in [11.9,14.3]:
		for z in [-2.2,2.2]:
			w.pipe(Vector3(x,6.38,z),Vector3(x,11.8,z),0.048,"rubber")
	w.strip(Vector3(13.1,6.15,0),w.WARM,2.45,0,5.6,12)
	w.plaque("02   东吊场",Vector3(14.32,12.39,5.38),0.56,0,8.52,"oxblood")
	w.station("dock_key","吊机 · 绝缘卡",Vector3(15,0,3.2),0,"key")
	w.glove(Vector3(14.69,1.19,3.63),0,"dock_key",false)
	w.plaque("00  /  收梯名单   01  02  03  04  05  06",Vector3(14.2,1.49,7.64),0.147,PI,4.21,"oxblood")
	w.station("hide_load","货柜 · 躲藏",Vector3(22.11,0,4.22),-PI/2)
	for coords in [Vector3(14.2,0,9.08),Vector3(14.35,0,-8.48),Vector3(7.25,0,4.05)]:
		var base: Vector3 = coords
		w.box(base+U*1.31,Vector3(4.5,2.62,2.65),"oxblood" if base.z < 0 else "engine",true)
		for i in 12:
			var rib := base+X*(i*0.383-2.09)
			for side in [-1,1]:
				w.box(rib+U*1.31+Z*1.344*side,Vector3(0.1,2.54,0.071),"iron")
		w.text3("17  /  北堤",base+U*1.35+Z*1.415,0.35)
	w.crate(Vector3(21.56,0,-3.85),Vector3(2.44,2.11,2.28))
	w.crate(Vector3(20.49,0,11.86),Vector3(2.9,1.8,2.79))


static func _radio(w) -> void:
	for side in [-1,1]:
		w.wall_z(side*7.85,-31,-16,0,5.4,"stone")
		w.wall_x(-16,side*2.25,side*7.85,0,5.4,"engine")
		for i in 3:
			w.box(Vector3(side*(3.3+i*1.65),2.19,-15.74),Vector3(1.45,1.92,0.137),"ink")
			w.box(Vector3(side*(3.3+i*1.65),3.12,-15.66),Vector3(1.45,0.097,0.049),"amber")
	w.wall_x(-31,-8,8,0,5.42,"rock")
	w.wall_x(-16,-2.25,2.25,3.37,2.03,"engine")
	w.slab(-8.37,8.37,-31.4,-15.24,5.56,"iron")
	w.plaque("03   潮讯值班室",Vector3(0,4.27,-15.69),0.56,0,8.65)
	w.strip(Vector3(0,3.24,-15.31),w.COOL,2.75)
	w.strip(Vector3(-3.6,3.9,-22.51),w.WARM,2.3)
	w.station("dock_radio","北塔 · 呼叫",Vector3(0,0,-29.69),0,"radio")
	w.station("hide_radio","值班柜 · 躲藏",Vector3(-6.91,0,-25.4),PI/2)
	for side in [-1,1]:
		w.table(Vector3(side*4.65,0,-23.92),4.45,1.34,0.93,"varnish")
		# The six monitors and speaker evidence are bound by CallBoard.
	for x in [-1.55,1.55]:
		w.pipe(Vector3(x,5.4,-26),Vector3(0,23.48,-26),0.14,"rail")
	for i in 8:
		w.beam(Vector3(-1.5 + 0.16*i,5.8 + i*2,-26),Vector3(1.5-0.16*i,7.8+i*2,-26),0.117,"rust")
	w.ball(Vector3(0,23.49,-26),Vector3(0.5,0.5,0.5),"red")
	w.cable(Vector3(0,18.4,-26),Vector3(-23.5,5.4,-11),1.98)
	w.cable(Vector3(0,18.4,-26),Vector3(22.4,12.33,-4.8),3.44)


static func _horizon(w) -> void:
	# No invisible playable boundary: wide water between every offshore structure.
	for i in 18:
		var angle := TAU * float(i)/18.0
		var p := Vector3(cos(angle)*76,-6,sin(angle)*90)
		w.ball(p,Vector3(36,18 + 12*sin(angle*4.0),29),"rock")
	var ship := Vector3(-42,0,27)
	w.box(ship,Vector3(13.8,5.53,44.6),"black")
	w.box(ship+U*2.98,Vector3(13.7,0.56,44),"rust")
	w.box(ship+U*6.22-Z*12,Vector3(11,6.67,11),"stone")
	for j in 6:
		w.box(ship+U*8.09-Z*(8.31+j*1.44)+X*5.53,Vector3(0.18,1.1,1.23),"amber" if j==2 else "ink")
	for x in [-2,2]:
		w.pipe(ship+Vector3(x,9.1,-13),ship+Vector3(x,16.6,-13),1.55,"rubber")
		w.pipe(ship+Vector3(x,14.8,-13),ship+Vector3(x,15.3,-13),1.57,"oxblood")
	var tower := Vector3(38,0,-45)
	w.pipe(tower-U*5,tower+U*30,3.1,"salt")
	for i in 5:
		w.pipe(tower+U*(i*6+2),tower+U*(i*6+3.5),3.15,"oxblood")
	w.pipe(tower+U*30,tower+U*31,4,"iron")
	w.pipe(tower+U*31,tower+U*34,2.6,"amber")
	w.pipe(tower+U*34,tower+U*35,3.75,"iron")
	w.ball(tower+U*35,Vector3(6.94,5.21,6.94),"engine")
	w.pipe(tower+U*37,tower+U*41,0.13,"rail")
	w.ball(tower+U*41,Vector3(0.64,0.64,0.64),"red")
	var beacon = w.rotor(tower+U*32.5,U,0.43)
	w.scenery_mesh(beacon,"box",Vector3(0,0,2.61),Vector3(2.34,1.88,0.53),"pearl")


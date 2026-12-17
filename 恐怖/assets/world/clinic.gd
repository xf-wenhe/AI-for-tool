extends RefCounted
## 02 · Cross-ventilation wards. Each observation room opens on three sides;
## even during a pursuit the player can circle the screened beds to another door.
const X := Vector3.RIGHT
const Z := Vector3.BACK
const U := Vector3.UP


static func build(w) -> Dictionary:
	w.slab(-27,27,-26,29,0,"tile")
	w.slab(-27,27,-26,29,5.9,"stone")
	w.wall_x(29,-27,27,0,5.6,"pool")
	for sign_x in [-1,1]:
		w.wall_z(sign_x*27,-26,29,0,5.6,"tile")
		w.wall_x(-26,sign_x*2.8,sign_x*27,0,5.6,"tile")
		w.box(Vector3(sign_x*26.76,1.05,1.5),Vector3(0.22,2.08,54.7),"pool")
		w.box(Vector3(sign_x*26.63,2.13,1.5),Vector3(0.24,0.107,54.7),"brass")
		for z in [-21,-3,3,21]:
			w.wall_x(z,sign_x*8,sign_x*15,0,5.6,"pool")
			w.wall_x(z,sign_x*19,sign_x*27,0,5.6,"pool")
			w.wall_x(z,sign_x*15,sign_x*19,3.06,2.54,"tile")
		for interval in [[-21,-16],[-12,-3],[3,12],[16,21]]:
			var z1: float = interval[0]
			var z2: float = interval[1]
			w.wall_z(sign_x*8,z1,z2,0,5.6,"tile")
			w.box(Vector3(sign_x*7.8,0.85,(z1+z2)*0.5),Vector3(0.11,1.75,z2-z1),"pool")
			w.box(Vector3(sign_x*7.7,1.74,(z1+z2)*0.5),Vector3(0.08,0.096,z2-z1),"rail")
		for z in [-14,14]:
			w.wall_z(sign_x*8,z-2,z+2,3.06,2.54,"tile")
		for z in [-23,-7,7,24]:
			w.strip(Vector3(sign_x*14.8,4.21,z),w.COOL if z<0 else w.WARM,2.61,0,2.68,12.0)
		w.box(Vector3(sign_x*5.91,0.009,0),Vector3(0.152,0.014,51.2),"engine")
		w.pipe(Vector3(sign_x*5.91,4.81,-25.8),Vector3(sign_x*5.91,4.81,28.7),0.182,"iron")
		for z in range(-24,29,5):
			w.pipe(Vector3(sign_x*5.91,4.81,z),Vector3(sign_x*5.91,4.81,z+0.23),0.216,"rust")
	w.wall_x(-26,-2.8,2.8,3.6,2.0,"engine")
	w.gate("clinic_gate",Vector3(0,0,-26),5.6,3.61)
	w.station("clinic_gate","净区 · 核验时间线",Vector3(4.04,0,-25.19),0,"switch")
	w.plaque("保持负压   ／   净  区",Vector3(0,4.19,-25.71),0.43,0,9.12,"engine")
	w.strip(Vector3(0,3.34,-24.97),w.WARM,3.61)
	w.station("save","安全灯 · 记录",Vector3(-5.94,0,25.36),PI/2)
	w.station("hide","更衣柜 · 躲藏",Vector3(6.2,0,24.28),-PI/2)
	w.plaque("← 甲   深井门诊    乙 →",Vector3(0,3.74,20.73),0.48,0,8.4,"engine")
	for x in [-3.62,3.62]:
		w.beam(Vector3(x,4.01,20.7),Vector3(x,5.6,20.7),0.044,"rail")
	w.strip(Vector3(0,4.03,24.33),w.COOL,2.71)
	w.strip(Vector3(0,4.03,14),w.COOL,2.71)
	w.strip(Vector3(0,4.03,2),w.WARM,2.71)
	w.strip(Vector3(0,4.03,-10),w.COOL,2.71)
	w.strip(Vector3(0,4.03,-18),w.COOL,2.71)
	_nurses(w)
	_ward(w,-1,14,"clinic_a","甲","02:00","失温观察")
	_ward(w,1,14,"clinic_b","乙","02:09","潮水吸入")
	_ward(w,1,-14,"clinic_c","丙","02:17","声纹复核")
	_isolation(w)
	_bridge(w)
	w.location("接诊台",Vector3(0,0,12),10)
	w.location("西南 · 甲",Vector3(-17,0,12),9)
	w.location("东南 · 乙",Vector3(17,0,12),9)
	w.location("东北 · 丙",Vector3(17,0,-12),9)
	w.location("隔离间",Vector3(-17,0,-12),9)
	w.location("净区连接桥",Vector3(0,0,-30),8)
	var patrol: Array[Vector3] = [Vector3(4,0,-15),Vector3(4,0,14),Vector3(17,0,14),Vector3(17,0,0),
		Vector3(-17,0,0),Vector3(-17,0,14),Vector3(-4,0,14),Vector3(-4,0,-14),Vector3(-17,0,-14),
		Vector3(-17,0,-23),Vector3(17,0,-23),Vector3(17,0,-14),Vector3(4,0,-14)]
	return {"spawn":Vector3(0,0.06,26.89),"yaw":0.0,"patrol":patrol}


static func _ward(w, side: int, z: float, id: String, code: String, t: String, detail: String) -> void:
	var facing := -side*PI/2
	w.plaque("观察 "+code+"   ·   "+detail,Vector3(side*7.71,3.59,z),0.333,facing,5.95,"engine")
	w.station(id,code+"床记录  "+t,Vector3(side*25.86,0,z),facing,"paper")
	w.plaque("最后呼叫    "+t,Vector3(side*26.47,2.75,z),0.23,facing,3.89,"oxblood")
	w.strip(Vector3(side*20.88,3.91,z),w.COOL,1.95,PI/2,2.73,11.56)
	var far_z := 18.68 if z > 0 else -18.68
	var near_z := 7.12 if z > 0 else -7.12
	_bed(w,Vector3(side*11.82,0,far_z),false)
	_bed(w,Vector3(side*21.44,0,near_z),true)
	_bed(w,Vector3(side*23.42,0,far_z),false)
	w.station("hide_"+id,"布草柜 · 躲藏",Vector3(side*9.01,0,near_z),0.0 if z>0 else PI)
	if id == "clinic_c":
		w.pipe(Vector3(22,0.842,near_z-0.64),Vector3(22,1.026,near_z-0.64),0.089,"bleach")
		w.hoop(Vector3(22.094,0.93,near_z-0.64),Z,0.056,0.012,"tin",12)
		w.hoop(Vector3(22,0.849,near_z-0.64),U,0.09,0.009,"engine",16)
		w.cable(Vector3(24.87,1.31,z-0.19),Vector3(23.98,0.081,z-1.14),0.11,0.025)
		w.box(Vector3(23.98,0.061,z-1.14),Vector3(0.16,0.11,0.21),"rubber")
	elif id == "clinic_a":
		w.hoop(Vector3(-22,0.846,near_z-0.64),U,0.093,0.011,"varnish",16)
	# A strip curtain leaves a gap under the hem and casts thin irregular shadows.
	for i in 14:
		var hang := Vector3(side*(10.38 + 0.219*i),1.84,near_z+sin(i*1.79)*0.12)
		w.box(hang,Vector3(0.213,2.77,0.081),"cloth" if i%2==0 else "engine",true)
	w.pipe(Vector3(side*10.1,3.29,near_z),Vector3(side*13.52,3.29,near_z),0.055,"rail")
	for x in [10.19,13.44]:
		w.pipe(Vector3(side*x,3.29,near_z),Vector3(side*x,5.62,near_z),0.026,"rail")
	# Gurney charts and a local wall clock preserve each room's frozen time.
	var center := Vector3(side*26.44,3.64,near_z)
	var minute := float(t.right(2))*TAU/60
	w.pipe(center,center-X*side*0.08,0.723,"rubber")
	w.pipe(center-X*side*0.08,center-X*side*0.12,0.646,"bleach")
	var dial := center-X*side*0.155
	w.pipe(dial,dial+U*0.24+Z*side*0.33,0.042,"black")
	w.pipe(dial,dial+U*cos(minute)*0.54+Z*side*sin(minute)*0.54,0.031,"oxblood")
	w.text3("12",dial + U*0.516 + X*(-0.044*side),0.11,facing)


static func _bed(w,p: Vector3,sheet: bool) -> void:
	w.table(p,1.57,2.85,0.59,"rail")
	w.box(p+U*0.703,Vector3(1.49,0.241,2.71),"bleach")
	w.box(p+U*0.86-Z*0.95,Vector3(1.1,0.19,0.51),"paper")
	for side in [-1,1]:
		w.box(p+Z*side*1.405+U*0.9,Vector3(1.55,0.59,0.073),"chalk")
		for x in [-0.63,0.63]:
			var hub: Vector3 = p+X*x+Z*side*1.26+U*0.125
			w.pipe(hub-X*0.061,hub+X*0.061,0.136,"rubber")
	if sheet:
		w.ball(p+U*0.863,Vector3(0.94,0.6,1.89),"cloth")
		w.box(p+U*0.818+Z*0.49,Vector3(1.51,0.093,1.42),"cloth")
	var iv := p+X*0.94-Z*1.23
	w.pipe(iv,iv+U*2.47,0.032,"tin")
	w.pipe(iv+U*2.44-X*0.242,iv+U*2.44+X*0.242,0.016,"rail")
	w.box(iv+U*2.16-X*0.18,Vector3(0.23,0.42,0.094),"amber")
	w.cable(iv+U*1.99-X*0.18,p+U*0.833,0.25,0.014,"rubber")


static func _nurses(w) -> void:
	w.table(Vector3(0,0,8.63),5.31,1.25,1.12,"chalk")
	w.box(Vector3(0,0.47,9.18),Vector3(5.21,0.91,0.13),"engine")
	w.station("clinic_sign","值班台 · 声纹签章",Vector3(0,0,9.71),0,"paper")
	w.plaque("值  班  台",Vector3(0,2.78,8.66),0.238,0,3.21,"engine")
	for x in [-1.84,1.84]:
		w.box(Vector3(x,1.53,8.64),Vector3(0.96,0.83,0.62),"rubber")
		w.box(Vector3(x,1.53,8.96),Vector3(0.75,0.61,0.032),"ink")
		w.cable(Vector3(x,1.48,8.32),Vector3(x,0.19,7.79),0.14)
		w.pipe(Vector3(x*0.66,2.9,8.66),Vector3(x*0.66,5.64,8.66),0.023,"rail")
	for side in [-1,1]:
		for row in 2:
			var bench := Vector3(side*(11.9+10.53*row),0,24.88)
			w.table(bench,5.24,0.71,0.53,"engine")
			for seat in 5:
				w.box(bench+U*0.85-Z*0.33+X*(seat-2),Vector3(0.89,0.71,0.097),"engine")
	w.plaque("← 隔离通话    净区 ↑    丙 →",Vector3(0,3.56,-2.19),0.335,0,7.57,"engine")
	w.box(Vector3(0,4.74,-2.19),Vector3(0.058,1.69,0.053),"tin")
	_bed(w,Vector3(-0.45,0,-11.41),true)
	_bed(w,Vector3(1.77,0,-5.57),false)
	w.cable(Vector3(-3.6,5.5,-13),Vector3(4.71,5.5,-14),2.19)


static func _isolation(w) -> void:
	w.plaque("隔离室   ／   双向通话",Vector3(-7.71,3.55,-14),0.317,PI/2,5.85,"oxblood")
	w.strip(Vector3(-20.12,4.02,-13.94),w.WARM,2.45,0,3.65,9.88)
	w.station("clinic_help","隔离室 · 呼叫器",Vector3(-21.84,0,-14),PI/2,"radio")
	w.wall_z(-22.84,-21,-3,0,1.22,"pool")
	w.wall_z(-22.84,-21,-3,3.12,2.48,"pool")
	# The quarantined bed can be seen through the bars but only a call gets through.
	for j in 36:
		w.beam(Vector3(-22.84,1.16,-20.74+j*0.499),Vector3(-22.84,3.18,-20.74+j*0.499),0.067,"rail",true)
	_bed(w,Vector3(-24.8,0,-12.3),false)
	w.condition("clinic_help",w.light(Vector3(-24.9,2.61,-12.44),w.DANGER,1.51,6.51),false)
	w.condition("clinic_help",w.light(Vector3(-24.9,2.61,-12.44),w.SAFE,2.24,8.51))
	w.glove(Vector3(-22.71,1.55,-13.11),PI/2,"clinic_help",true)
	w.condition("clinic_help",w.text3("07   /   转出",Vector3(-22.58,3.27,-14),0.22,PI/2,w.SAFE))
	w.station("hide_quarantine","清洁柜 · 躲藏",Vector3(-9,0,-7),-PI/2)
	w.table(Vector3(-13.1,0,-8.25),3.49,1.61,0.85,"tin")
	w.condition("clinic_help",w.text3("病人未转出",Vector3(-22.57,3.67,-13.91),0.26,PI/2,w.DANGER),false)


static func _bridge(w) -> void:
	w.sea(Vector3(0,-11,-31),Vector2(170,163),0.28)
	w.slab(-3.2,3.2,-34,-26,0,"grate")
	for side in [-1,1]:
		w.rail(Vector3(side*3.1,0,-26),Vector3(side*3.1,0,-34),"rail")
		w.wall_z(side*6.53,-49,-33,-12,20,"rock")
		for z in [-27,-30,-33]:
			w.beam(Vector3(side*3.12,-11,z),Vector3(side*3.12,5,z),0.154,"iron")
			w.pipe(Vector3(side*5.82,-11,z),Vector3(side*5.82,7.62,z),0.46,"rust")
			w.box(Vector3(side*3.12,1.12,z),Vector3(0.22,0.22,0.22),"red")
	w.light(Vector3(0,2.4,-31),w.COOL,2.92,10.4)
	w.ramp(Vector3(0,0,-34),Vector3(0,4.8,-44),6.4,"grate",true)
	w.slab(-6.45,6.45,-50,-44,4.8,"grate")
	w.rail(Vector3(-6.45,4.8,-44),Vector3(-3.2,4.8,-44))
	w.rail(Vector3(3.2,4.8,-44),Vector3(6.45,4.8,-44))
	for side in [-1,1]:
		w.rail(Vector3(side*6.45,4.8,-44),Vector3(side*6.45,4.8,-50))
	w.wall_x(-50,-6.54,6.54,-12,23,"rock")
	w.box(Vector3(0,6.57,-49.79),Vector3(4.81,3.54,0.19),"engine",true)
	w.station("clinic_exit","消防梯 · 沉档库",Vector3(0,4.8,-49.11))
	w.plaque("B 2   沉 档 库",Vector3(0,8.72,-49.67),0.43,0,6.25)
	w.strip(Vector3(0,8.1,-48.45),w.WARM,2.43)


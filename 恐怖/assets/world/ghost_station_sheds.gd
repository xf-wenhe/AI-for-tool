extends RefCounted
## Four abandoned weather bays. This is the outside-in side of the compass:
## +u points to the viewer's right, the still-water horizon lies straight ahead.
const F := preload("res://assets/world/ghost_station_frame.gd")
const TITLES := ["南  /  退雾笛","东  /  量雨所","北  /  放球棚","西  /  风杯台"]
const CLUES := [
	"数塔上三件，再数水下。少一件的那一站，把方向送回中塔。",
	"潮尺还在升。今天第七次抄表，纸上的雨却不曾落下。",
	"晚班带走了六只球。最后这只，绳结是从里面系的。",
	"三副风杯同时停过，半空的那件雨衣却一直朝着湍流。"
]
const U := Vector3.UP


static func build(f: F,i: int) -> void:
	f.floor_box(-10.,10.,62.,74.,0.,"plank")
	f.box(0,1.95,73.87,20.,4.,.26,"engine",true)
	for s: float in [-1.,1.]:
		f.box(s*6.25,1.92,62.13,7.5,3.84,.26,"iron",true)
		f.box(s*9.87,1.92,63.52,.26,3.84,3.04,"iron",true)
		f.box(s*9.87,1.92,72.48,.26,3.84,3.04,"iron",true)
		for z: float in [65.,71.]:
			f.box(s*9.77,1.92,z,.35,3.84,.21,"brass",false)
			f.box(s*9.77,1.92,z,.37,1.76,.24,"amber" if z==65. else "blue")
		for x: float in [2.49,6.48,9.74]:
			f.box(s*x,2.08,62.35,.23,4.16,.22,"tin")
			f.box(s*x,-15.96,62.61,.38,32.07,.39,"iron")
		f.box(s*2.49,1.54,62.53,.075,2.1,.21,"brass")
		f.box(s*6.31,1.87,73.66,.31,3.805,.22,"iron")
		f.box(s*6.31,.34,73.55,6.86,.39,.31,"iron")
		f.kit.cable(f.at(2.46*s,3.49,62.47),f.at(9.77*s,3.65,62.47),.51,.033)
		f.brace(Vector3(s*2.49,3.07,62.5),Vector3(s*3.42,3.91,62.5),.19,"rail")
	f.box(0,3.94,62.19,20.25,.68,.44,"black")
	f.box(0,3.92,62.42,5.25,.57,.07,"engine")
	f.ink(TITLES[i],0,3.91,62.48,.33,f.kit.SAFE)
	f.sign_at("上窗看塔  /  下窗看倒影",-5.81,2.39,62.37,.294,5.96)
	f.sign_at("雾环   ·   主灯   ·   双叉",-5.81,1.77,62.37,.28,5.96)
	f.sign_at("回中塔  /  沿角台铜标上桥",5.88,2.39,62.37,.29,6.29)
	f.box(0,2.14,73.58,12.,1.17,.08,"black")
	f.kit.text3(CLUES[i],f.at(0,2.13,73.51),.287,PI+f.yaw,Color("ffdfb1"))
	f.kit.strip(f.at(0,3.75,70.72),f.kit.COOL if i%2 else f.kit.WARM,2.7,f.yaw,2.24,9.39)
	if i!=2:
		for side: float in [-1.,1.]:
			f.box(side*5.16,4.83,68.,10.61,.31,12.44,"engine" if i==0 else "iron",false,-side*.149)
			f.brace(Vector3(side*10.,4.13,66.45),Vector3(0,5.68,66.45),.27,"iron")
			f.box(side*9.84,3.85,68.,.32,.56,12.17,"iron")
		f.box(0,5.59,68.,.31,.35,12.59,"brass")
	# The three sight ticks are set into the floor, never decorative HUD.
	for side: float in [-1.,1.]:
		f.box(.52*side,.018,64.32,.05,.023,1.54,"warm")
		f.box(.33*side,.018,63.57,.44,.023,.06,"warm")
		f.box(.19*side,.021,64.03,.12,.024,.37,"brass")
	f.box(0,.018,64.95,1.06,.025,.07,"brass")
	f.box(0,1.255,62.14,5.08,.055,.11,"brass",true)
	f.box(0,.091,62.42,5.08,.182,.22,"iron",true)
	for side: float in [-1.,1.]:
		for k in 7:
			f.box((.53+k*.176)*side,1.277,62.21,.016,.08 if k%2 else .12,.04,"warm")
		# Uprights also stop crouched players from slipping through the sill.
		f.box(1.09*side,.85,62.15,.105,1.7,.24,"brass",true)
		f.arc(1.09*side,1.82,62.16,.159,.042,"brass",Vector3.BACK,12)
	f.sign_at("取景  /  对准铜尺读数",0,2.975,62.31,.195,3.49)
	match i:
		0: _horns(f)
		1: _rain(f)
		2: _balloon(f)
		3: _wind(f)


static func _horns(f: F) -> void:
	# Twins with genuinely flared open bell mouths, not closed cones.
	for side: float in [-1.,1.]:
		var x := 6.7*side
		f.arc(x,1.43,72.79,.81,.175,"oxblood")
		for k in 4:
			var normal := Vector3.RIGHT.rotated(Vector3.BACK,PI*.5*k+PI*.25)
			f.pipe(Vector3(x,1.43,72.79)+normal*.79,Vector3(x,1.43,72.79)+normal*.86,.187,"chalk")
		f.pipe(Vector3(x,0.,72.),Vector3(x,6.8,72.),.26,"brass")
		f.box(x,.81,72.47,2.51,1.62,1.54,"iron",true)
		f.arc(x,1.63,71.65,.45,.055,"brass")
		f.arc(x,1.63,71.65,.34,.055,"tin")
		f.pipe(Vector3(x,1.63,71.75),Vector3(x,1.63,71.54),.12,"amber")
		f.pipe(Vector3(x,6.8,72.),Vector3(x,6.8,69.78),.46,"brass")
		for k in 16:
			var spoke := Vector3.RIGHT.rotated(Vector3.BACK,TAU*k/16.)
			var from := Vector3(x,6.8,69.83)+spoke*.44
			var lip := Vector3(x,6.8,66.44)+spoke*1.75
			f.brace(from,lip,.185,"brass")
		f.arc(x,6.8,66.41,1.79,.148,"safety")
		f.arc(x,6.8,67.85,1.26,.11,"brass")
		f.arc(x,6.8,69.82,.5,.122,"amber")
	f.sign_at("先读本站，再沿外堤看其余三站",5.86,1.63,62.37,.277,6.27)


static func _rain(f: F) -> void:
	for side: float in [-1.,1.]:
		var x := 6.64*side
		f.box(x,1.27,72.5,4.39,2.54,1.34,"iron",true)
		for k in 3:
			var ix := x+(k-1)*1.31
			var h := 6.48+k*1.46
			f.pipe(Vector3(ix,0.,72.),Vector3(ix,h,72.),.28,"brass")
			f.pipe(Vector3(ix,h,72.),Vector3(ix,h+1.41,72.),.42,"engine")
			f.arc(ix,h+1.39,72.,.6,.091,"rail",U,12)
			f.box(ix,1.43,71.65,.54,2.32,.08,"black")
			f.box(ix,.63+k*.19,71.59,.18,1.1+k*.38,.06,"blue")
			for j in 10:
				f.box(ix-.19,2.44-j*.212,71.57,.28 if j%2==0 else .15,.027,.039,"chalk")
			for j in 6:
				f.box(ix,h-.91+j*.37,72.39,.06,.13,.09,"safe" if j<3+k else "amber")
		f.arc(x,9.75,72.,3.48,.055,"iron",U)
	f.sign_at("潮尺  /  读数不计降雨",5.82,1.73,62.37,.28,6.29)


static func _balloon(f: F) -> void:
	# The sixth envelope remains inside a split roof with a drift harness.
	var ball := f.at(0,8.75,68.5)
	f.kit.ball(ball,Vector3(7.61,9.1,7.61),"paper")
	for k in 12:
		var spoke := Vector3.RIGHT.rotated(U,TAU*k/12.)
		f.pipe(Vector3(0,4.48,68.5)+spoke*1.27,Vector3(0,2.7,72.11)+spoke*.43,.037,"rubber")
		f.pipe(Vector3(0,8.75,68.5)+spoke*3.79,Vector3(0,4.48,68.5)+spoke*1.27,.048,"iron")
	for y in [-2.,0.,2.]:
		f.arc(0,8.75+y,68.5,3.88 if y==0 else 3.49,.105,"oxblood",U)
	for z: float in [62.78,68.5,72.94]:
		for s: float in [-1.,1.]:
			f.box(s*9.73,6.24,z,.23,5.47,.23,"iron")
			f.brace(Vector3(s*9.73,8.94,z),Vector3(s*5.17,12.,z),.29,"tin")
			f.brace(Vector3(s*9.73,6.5,z),Vector3(s*5.17,12.,z),.18,"iron")
	for s: float in [-1.,1.]:
		f.box(s*7.61,10.53,68.,5.67,.23,12.51,"engine",false,-s*.59)
		f.box(s*9.87,6.59,68.,.18,5.14,11.98,"iron")
		f.box(s*4.82,11.94,68.,.23,.15,12.41,"amber")
		f.box(s*6.15,.66,72.29,2.71,1.32,1.92,"oak",true)
		for y in [.16,.53,1.08]:
			f.box(s*6.15,y,72.29,2.83,.087,2.01,"brass")
	f.box(0,.99,72.3,1.52,1.98,1.13,"iron",true)
	f.arc(0,1.53,71.63,.52,.09,"brass")
	f.pipe(Vector3(0,1.89,72.26),Vector3(0,2.7,72.11),.145,"brass")
	f.sign_at("第七只  /  勿再充气",5.82,1.73,62.37,.28,6.29)


static func _wind(f: F) -> void:
	for k in 3:
		var h := 8.6+2.49*(k%2)
		var x := (k-1)*6.33
		f.pipe(Vector3(x,0.,72.3),Vector3(x,h,72.3),.16,"iron")
		f.pipe(Vector3(x,h-.52,72.3),Vector3(x,h+.52,72.3),.26,"brass")
		f.box(x,.59,72.26,2.42,1.18,1.41,"engine",true)
		for k2 in 3:
			var spoke := Vector3.RIGHT.rotated(U,TAU*k2/3.+k*.35)
			var end := Vector3(x,h,72.3)+spoke*2.28
			f.pipe(Vector3(x,h,72.3),end,.082,"brass")
			f.kit.ball(f.axes*end,Vector3.ONE*1.13,"tin")
			f.kit.hoop(f.axes*end,f.axes*(spoke.cross(U)),.57,.091,"amber",12)
		f.arc(x,1.11,71.5,.49,.05,"tin")
		f.brace(Vector3(x,1.11,71.42),Vector3(x+.24*k-.27,1.45,71.42),.081,"warm")
	f.sign_at("零风时  /  衣袖仍在摆动",5.82,1.73,62.37,.28,6.29)

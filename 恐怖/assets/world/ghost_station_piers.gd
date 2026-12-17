extends RefCounted
## Forty-five degree mitres. The pier walkway is six metres wide; the four
## outer niches and elevated bypasses are real alternatives, not painted doors.
const F := preload("res://assets/world/ghost_station_frame.gd")
const U := Vector3.UP
const C := 78.488852712 # radius of (55.5,55.5)
const EDGE := 17.67766953
const MITRE := 1.24264069
const H := 4.6
const HUB_RAIL := 8.75735931
const INNER_END := 15.38477631
const SHELTER := [0.,2.5,3.25,0.]
const ROUTES := ["遮风    /    骨架仓","双坡    /    清淤架","双坡    /    系留台","避风    /    旧门廊"]
const HEIGHTS := [[65.,47.],[53.,36.],[70.,54.],[47.,29.]]


static func arm(f: F,i: int) -> void:
	# The two flat decks meet under brass expansion joints; the collision
	# surface is exactly flat, including the outer 45-degree bevels.
	for s: float in [-1.,1.]:
		var x0 := 10. if s>0 else -43.-MITRE
		var x1 := 43.+MITRE if s>0 else -10.
		f.floor_box(x0,x1,65.,71.,0.,"pier")
		f.rail(s*10.,65.,s*(43.-MITRE),65.)
		if s<0:
			f.rail(-10.,71.,-43.-MITRE,71.)
		else:
			f.rail(10.,71.,12.,71.)
			f.rail(40.,71.,43.+MITRE,71.)
		for x in [12.,20.,28.,36.]:
			f.pipe(Vector3(s*x,-32.,66.),Vector3(s*x,-.13,66.),.28,"iron")
			f.box(s*x,-.405,68.,.46,.59,6.89,"iron")
			f.box(s*x,.015,65.67,.64,.022,.091,"amber")
			f.box(s*x,.015,70.41,.64,.022,.091,"amber")
		# Outbound black-and-copper pile numbers show the actual quarter,
		# recognisable even with motion disabled or a cold torch.
		for x in range(15,40,4):
			f.box(s*x,.016,66.16,.13,.027,.73,"chalk")
			f.box(s*x,.016,69.91,.13,.027,.73,"chalk")
		f.box(s*35.,1.68,65.16,.16,3.36,.19,"iron")
		f.box(s*35.,2.9,65.16,.26,.39,.26,"blue")
		for k in range(i+1):
			f.box(s*35.,2.58-.21*k,65.16,.18,.077,.21,"warm")
	# A raised service loop or a shielded low lane occupies the seaward side.
	f.floor_box(12.,17.,71.,79.,0.,"pier")
	f.floor_box(35.,40.,71.,79.,0.,"pier")
	f.rail(12.,71.,12.,79.)
	f.rail(40.,71.,40.,79.)
	f.rail(12.,79.,17.,79.)
	f.rail(35.,79.,40.,79.)
	f.rail(17.,71.,35.,71.)
	f.rail(17.,71.,17.,73.)
	f.rail(35.,71.,35.,73.)
	var h: float = SHELTER[i]
	if h>0.:
		f.kit.ramp(f.at(17.,0,76.),f.at(24.,h,76.),6.,"grate",i==2)
		f.kit.ramp(f.at(35.,0,76.),f.at(28.,h,76.),6.,"grate",false)
		f.floor_box(24.,28.,73.,79.,h,"grate")
		f.rail(24.,79.,28.,79.,h)
		f.rail(24.,73.,28.,73.,h)
	else:
		f.floor_box(17.,35.,73.,79.,0.,"plank")
		f.rail(17.,79.,35.,79.)
		f.rail(17.,73.,35.,73.)
	for x in [20.,26.,32.]:
		f.pipe(Vector3(x,-32.,78.),Vector3(x,h-.18,78.),.3,"iron")
		f.box(x,-.55,78.,1.12,.57,1.12,"iron")
	# Clutter lives *between* lanes; these solid screens block a silhouette,
	# but either end gives a clean route back to the main walkway.
	f.box(26.,1.18,72.,13.6,2.66,1.12,"engine" if i==1 else "iron",true)
	f.sign_at(ROUTES[i],26.,1.51,72.62,.34,5.28)
	if i==0:
		for x in [18.,22.,26.,30.,34.]:
			f.box(x,1.67,73.23,.19,3.34,.22,"brass",true)
			f.box(x,1.67,78.77,.19,3.34,.22,"brass",true)
			f.brace(Vector3(x,3.26,73.),Vector3(x,4.71,76.),.19,"iron")
			f.brace(Vector3(x,4.71,76.),Vector3(x,3.26,79.),.19,"iron")
		f.box(26.,4.66,76.,16.61,.22,.31,"brass")
		for x in [19.,23.,31.]:
			f.box(x,1.57,78.75,3.45,3.14,.22,"plank",true)
	elif i==1:
		for x in [20.,23.,26.,29.,32.]:
			f.pipe(Vector3(x,.13,72.),Vector3(x,5.79,72.),.19,"iron")
			f.arc(x,5.81,72.,.46,.085,"brass",U,12)
			f.box(x,4.78,72.,.15,1.43,.39,"blue")
	elif i==2:
		f.box(26.,5.64,78.78,.36,11.28,.36,"iron",true)
		for dx in [-4.,4.]:
			f.kit.cable(f.at(26.,10.97,78.78),f.at(26.+dx,2.,72.),.63,.056)
		f.arc(26.,10.7,78.78,1.55,.16,"brass")
		f.arc(26.,10.7,78.78,1.09,.077,"blue")
	else:
		f.box(26.,3.8,75.98,16.21,.23,6.29,"iron",true)
		for x in [18.,22.,26.,30.,34.]:
			f.box(x,1.87,78.78,.27,3.74,.27,"tin",true)
			f.box(x,1.87,73.24,.27,3.74,.27,"tin",true)
			f.box(x,3.61,75.91,.29,.27,5.95,"iron")
			if x==26.:
				f.box(x,3.3,75.98,.27,.17,2.59,"amber")
	# Counterclockwise approach. Each station is preceded by its own gantry.
	if i==0:
		for x in [-36.,-21.]:
			f.box(x,2.64,70.69,.27,5.28,.32,"iron",true)
			f.box(x,2.64,65.31,.27,5.28,.32,"iron",true)
			f.box(x,5.29,68.,.35,.19,5.86,"iron")
		f.kit.cable(f.at(-36.,5.39,66.),f.at(-21.,5.39,66.),1.4,.057)
		for x in [-29.,-28.12,-27.24]:
			f.pipe(Vector3(x,2.59,66.),Vector3(x,4.01,66.),.11,"brass")
	elif i==1:
		for x in [-35.,-31.,-27.,-23.,-19.]:
			f.box(x,1.7,70.72,3.29,3.41,.19,"engine",true)
			f.box(x,3.31,70.56,3.55,.14,.53,"iron")
			f.box(x,1.71,70.59,.068,2.78,.12,"blue")
	elif i==2:
		for x in [-33.,-27.,-21.]:
			for s: float in [-1.,1.]:
				f.brace(Vector3(x,0.,68.+s*2.85),Vector3(x,4.72,68.+s*2.22),.29,"tin",true)
			f.box(x,4.72,68.,.32,.36,4.72,"engine")
			f.arc(x,4.23,68.,.63,.096,"brass",Vector3.RIGHT,12)
	else:
		_empty_oilskin(f,-29.)
		for x in [-33.,-25.]:
			f.box(x,2.59,70.62,.26,5.18,.26,"iron")
		f.kit.cable(f.at(-33.,5.11,70.62),f.at(-25.,5.11,70.62),1.24,.044)


static func _empty_oilskin(f: F,x: float) -> void:
	# A wet *empty* coat. A hanger and bare peg, no hidden moving danger.
	f.pipe(Vector3(x,3.33,70.62),Vector3(x,3.97,70.62),.029,"brass")
	for s: float in [-1.,1.]:
		f.brace(Vector3(x,3.35,70.62),Vector3(x+.37*s,3.19,70.62),.055,"brass")
		f.brace(Vector3(x+.3*s,3.17,70.62),Vector3(x+.55*s,2.56,70.62),.19,"safety")
		f.brace(Vector3(x+.13*s,3.08,70.62),Vector3(x+.22*s,2.02,70.62),.31,"safety")
		f.box(x+.38*s,2.68,70.58,.13,.056,.24,"chalk")
	f.box(x,2.49,70.73,.41,.96,.07,"rubber")


static func junction(f: F,i: int) -> void:
	var a := EDGE+MITRE
	var b := EDGE-MITRE
	f.floor_box(-a,a,C-3.,C+3.,0.,"pier")
	f.rail(-a,C+3.,a,C+3.)
	f.rail(-b,C-3.,-3.,C-3.)
	f.rail(3.,C-3.,b,C-3.)
	var base: float = HEIGHTS[i][0]
	var crest: float = HEIGHTS[i][1]
	f.floor_box(-3.,3.,base,C-3.,0.,"grate")
	f.kit.ramp(f.at(0,0,base),f.at(0,H,crest),6.,"grate",i==0 or i==2)
	f.floor_box(-3.,3.,13.,crest,H,"pier")
	for s: float in [-1.,1.]:
		f.rail(s*3.,base,s*3.,C-3.)
		f.rail(s*3.,INNER_END,s*3.,crest,H)
		f.box(s*3.07,2.45,C-3.,.23,4.9,.26,"brass",true)
		f.box(s*3.07,1.82,C-3.,.26,1.97,.28,"warm")
		for z in [22.,39.,59.,73.]:
			f.pipe(Vector3(2.6*s,-32.,z),Vector3(2.6*s,_slope(i,z)-.27,z),.27,"iron")
		for z in [23.,32.,41.,50.,59.,68.]:
			f.box(s*2.9,_slope(i,z)+1.07,z,.12,.12,.52,"amber")
	f.box(0,4.89,C-3.,6.72,.24,.39,"iron")
	f.sign_at("中 塔     /     四 站 汇 验",0,4.39,C-2.68,.349,5.91)
	f.box(0,4.95,C-2.76,2.46,.16,.21,"warm")
	for k in 3:
		for s: float in [-1.,1.]:
			f.brace(Vector3(0,.022,C-3.57-k*1.22),Vector3(s*.94,.022,C-2.99-k*1.22),.067,"brass")
	# These working gantries carry maintenance tackle, not hostile triggers.
	match i:
		0: _portal(f,30.,H,"amber",true)
		1: _portal(f,63.,0.,"blue",false)
		2: _portal(f,31.,H,"blue",false)
		3: _portal(f,58.,0.,"amber",true)


static func _portal(f: F,z: float,h: float,key: String,hood: bool) -> void:
	for v in [z-4.,z,z+4.]:
		for s: float in [-1.,1.]:
			f.box(s*2.71,h+2.23,v,.21,4.46,.18,"iron",true)
			f.brace(Vector3(s*2.71,h+3.01,v),Vector3(s*1.47,h+4.43,v),.135,"rail")
			f.box(s*2.71,h+2.59,v,.247,.49,.22,key)
		f.box(0,h+4.46,v,5.85,.22,.34,"rail")
	if hood:
		f.box(0,h+4.66,z,6.18,.18,9.91,"engine")
		f.box(-2.82,h+2.13,z,.14,4.26,4.91,"iron",true)
	else:
		f.arc(0,h+4.46,z,1.23,.11,"brass")
		f.arc(0,h+4.46,z,.91,.062,key)


static func _slope(i: int,z: float) -> float:
	return H * clampf(inverse_lerp(HEIGHTS[i][0],HEIGHTS[i][1],z),0.,1.)

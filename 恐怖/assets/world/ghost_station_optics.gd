extends RefCounted
## A salt-black mirror under an abandoned tide relay. Both halves are real,
## batched geometry, reflected about the same optical waterline. No camera,
## feedback texture or scripted image is sampled. The fork, lamp and ring
## have differently shaped gaps, and every luminous bar owns the *same*
## transform in render space and in the physics space used by the sight.
const Frame := preload("res://assets/world/ghost_station_frame.gd")
const NAMES := ["雾环","主灯","双叉"]
const WATERLINE := 1.29
const FACE := 12.15
const HEIGHT := 4.6
const U := Vector3.UP
const DARK := [0,2,1,0]
const TESTS := [
	[Vector2(-6.6,19.1),Vector2(-9.3,16.4),Vector2(-3.9,16.4)],
	[Vector2(0,16.15),Vector2(0,18.3),Vector2(0,20.7)],
	[Vector2(6.6,13.75),Vector2(4.72,18.7),Vector2(8.48,18.7)]
]
const APERTURES := [Vector2(-6.6,16.4),Vector2(6.6,18.9)]
var missing := 1
var pins := {}
var gaps := {}


func build(w, side: int) -> void:
	missing = side
	# Behind the observation heads the core rises through the relay desk.
	w.pipe(Vector3(0,-32.,0),Vector3(0,4.23,0),3.25,"iron")
	w.pipe(Vector3(0,9.5,0),Vector3(0,26,0),3.25,"iron")
	for s: float in [-1.,1.]:
		for h: float in [11.,13.6,19.5,20.1,21.2,24.]:
			w.hoop(U*(WATERLINE+h*s),U,3.47,.19,"brass" if h==24. else "tin",16)
		for k in 8:
			var radial := Vector3.BACK.rotated(U,k*PI/4.)
			w.beam(radial*3.25+U*(WATERLINE+10.*s),radial*1.1+U*(WATERLINE+26.9*s),.23,"iron")
			w.beam(radial*3.16+U*(WATERLINE+22.5*s),radial*1.1+U*(WATERLINE+26.9*s),.17,"amber" if s>0 else "blue")
		_lantern(w,s)
	for i in 4:
		var f := Frame.new(w,PI*.5*i)
		pins[i] = []
		gaps[i] = []
		# The blackened copper baffles keep the far face from filling gaps.
		for low in [false,true]:
			var s := -1. if low else 1.
			var framecolor := "engine" if low else "iron"
			var shield := StaticBody3D.new()
			shield.set_meta("baffle",Vector2i(i,int(low)))
			w.add_child(shield)
			_ribs(f,shield,s)
			f.box(0,_y(10.12,s),11.29,22.76,.56,1.94,framecolor)
			f.box(0,_y(10.47,s),12.03,22.76,.18,.55,"tin")
			for k: float in [-1.,1.]:
				f.box(10.83*k,_y(13.92,s),11.76,.63,8.4,1.03,framecolor)
				f.box(10.83*k,_y(13.93,s),12.36,.13,8.51,.22,"brass")
				f.brace(Vector3(k*10.83,_y(17.73,s),11.86),Vector3(k*3.45,_y(24.85,s),4.8),.41,framecolor)
				f.brace(Vector3(k*10.5,_y(10.4,s),11.7),Vector3(k*3.24,_y(14.27,s),3.24),.37,framecolor)
			for k in range(-4,5):
				f.box(k*2.5,_y(11.05,s),11.74,.055,.55,.23,"amber" if not low else "blue")
			gaps[i].append([_point(f,APERTURES[0],s),_point(f,APERTURES[1],s)])
			var probes := []
			for group in 3:
				var rays := []
				for test: Vector2 in TESTS[group]:
					rays.append(_point(f,test,s))
				probes.append(rays)
				if low and i==missing and group==DARK[missing]:
					continue
				_build_mark(f,i,low,group,s)
			pins[i].append(probes)


func _lantern(w,s: float) -> void:
	# A real octagonal lantern room, rail and weathervane rise *above* the
	# viewing arms. Only the small caged wick is lit. It is not a fourth mark.
	w.pipe(U*_y(24.55,s),U*_y(25.36,s),6.19,"iron")
	w.pipe(U*_y(25.23,s),U*_y(29.46,s),3.24,"engine")
	w.pipe(U*_y(26.51,s),U*_y(28.44,s),3.38,"amber" if s>0 else "ink")
	w.pipe(U*_y(29.47,s),U*_y(29.96,s),4.53,"brass")
	w.pipe(U*_y(29.84,s),U*_y(32.2,s),2.03,"iron")
	for z in [25.36,26.51]:
		w.hoop(U*_y(z,s),U,5.86,.106,"brass",16)
	for k in 12:
		var rim := Vector3.BACK.rotated(U,TAU*k/12.)
		w.beam(rim*3.41+U*_y(25.34,s),rim*3.41+U*_y(29.79,s),.256,"iron")
		w.beam(rim*5.86+U*_y(25.34,s),rim*5.86+U*_y(26.58,s),.123,"tin")
		w.beam(rim*4.12+U*_y(29.96,s),rim*.16+U*_y(33.46,s),.72,"iron")
	w.pipe(U*_y(31.94,s),U*_y(35.27,s),.139,"brass")
	w.ball(U*_y(35.38,s),Vector3.ONE*.56,"amber" if s>0 else "ink")
	w.beam(U*_y(34.43,s)-Vector3.RIGHT*1.86,U*_y(34.43,s)+Vector3.RIGHT*1.86,.141,"brass")


func _ribs(f: Frame,b: StaticBody3D,s: float) -> void:
	# Each baffle sits behind its matched contact geometry. A rounded, riveted
	# arch rather than a rectangular board; occultation still hits the baffle.
	var curve := [Vector2(11.05,10.15),Vector2(11.05,17.88),
		Vector2(10.52,19.94),Vector2(9.04,21.78),Vector2(6.32,23.33),
		Vector2(3.31,24.21),Vector2(0.,24.82)]
	for k in range(1,curve.size()):
		var a: Vector2 = curve[k-1]
		var d: Vector2 = curve[k]
		var size := Vector3(a.x+d.x,d.y-a.y+.021,.26)
		var p := f.at(0,_y((a.y+d.y)*.5,s),11.41)
		f.kit.box(p,size,"black",false,f.axes)
		f.kit._collider(p,size,f.axes,b)
		for side: float in [-1.,1.]:
			var start := Vector3(side*a.x,_y(a.y,s),11.87)
			var end := Vector3(side*d.x,_y(d.y,s),11.87)
			f.brace(start,end,.91,"iron")
			f.brace(start+Vector3.BACK*.44,end+Vector3.BACK*.44,.172,"brass")
	for side: float in [-1.,1.]:
		f.box(side*3.26,_y(16.36,s),11.58,.13,11.63,.12,"iron")
		f.box(side*9.87,_y(15.35,s),11.6,.13,9.11,.14,"iron")
		f.brace(Vector3(side*6.4,_y(23.21,s),11.44),Vector3(side*4.62,_y(24.91,s),4.49),.39,"iron")
		f.brace(Vector3(side*10.7,_y(17.87,s),11.6),Vector3(side*10.7,_y(17.87,s),3.5),.44,"iron")
	f.box(0,_y(23.46,s),11.76,.68,1.58,.31,"brass")


func _y(y: float,s: float) -> float:
	return WATERLINE+y*s


func _point(f: Frame,loc: Vector2,s: float) -> Vector3:
	return f.at(loc.x,_y(loc.y,s),FACE)


func _build_mark(f: Frame,side: int,low: bool,kind: int,s: float) -> void:
	var body := StaticBody3D.new()
	body.name = "Bearing_%d_%d_%d" % [side,int(low),kind]
	body.set_meta("profile",Vector3i(side,int(low),kind))
	f.kit.add_child(body)
	var pigment := "blue" if low else "warm"
	if kind==0:
		var previous := Vector2(-3.9,16.4)
		for k in range(1,17):
			var next := Vector2(-6.6,16.4)+2.7*Vector2.from_angle(k*PI/8)
			_line(f,body,previous,next,.68,s,pigment)
			previous = next
		_line(f,body,Vector2(-6.6,11.72),Vector2(-6.6,13.71),.72,s,pigment)
	elif kind==1:
		# Beacon glass in an iron cage with a peaked crown.
		f.box(0,_y(16.8,s),11.75,4.62,9.9,.38,"engine")
		_line(f,body,Vector2(0,14.6),Vector2(0,20.9),2.43,s,"pearl")
		for k: float in [-1.,1.]:
			_line(f,body,Vector2(k*2.75,21.),Vector2(0,22.65),.64,s,pigment)
			f.box(k*1.92,_y(17.85,s),12.,.28,6.92,.2,"brass")
		_line(f,body,Vector2(-2.8,14.2),Vector2(2.8,14.2),.61,s,pigment)
		_line(f,body,Vector2(-3.,21.),Vector2(3.,21.),.55,s,pigment)
	else:
		_line(f,body,Vector2(6.6,11.72),Vector2(6.6,15.35),.84,s,pigment)
		for k: float in [-1.,1.]:
			var joint := Vector2(6.6+k*1.88,16.98)
			_line(f,body,Vector2(6.6,15.23),joint,.79,s,pigment)
			_line(f,body,joint,Vector2(joint.x,20.33),.79,s,pigment)


func _line(f: Frame,b: StaticBody3D,a: Vector2,c: Vector2,width: float,s: float,key: String) -> void:
	var start := _point(f,a,s)
	var end := _point(f,c,s)
	var p := (start+end)*.5
	var dimensions := Vector3(width,start.distance_to(end)+.14,.47)
	var axes := Basis(Quaternion(U,(end-start).normalized()))
	f.kit.box(p,dimensions,key,false,axes)
	f.kit._collider(p,dimensions,axes,b)


func hit(space: PhysicsDirectSpaceState3D,eye: Vector3,mark: Vector3,exclude: Array[RID]) -> Vector3i:
	var ray := PhysicsRayQueryParameters3D.create(eye,mark+1.1*(mark-eye).normalized())
	ray.exclude = exclude
	var result := space.intersect_ray(ray)
	if result.is_empty():
		return Vector3i(-2,-2,-2)
	if result.collider.has_meta("baffle"):
		var b: Vector2i = result.collider.get_meta("baffle")
		return Vector3i(b.x,b.y,-1)
	if not result.collider.has_meta("profile"):
		return Vector3i(-1,-1,-1)
	return result.collider.get_meta("profile")


func read(space: PhysicsDirectSpaceState3D,side: int,eye: Vector3,exclude: Array[RID]) -> Dictionary:
	# All 18 contact points and the interiors of the ring/fork are checked.
	# This is run on inspection, not polled during ordinary movement.
	if side<0 or side>=4 or not eye.is_finite():
		return {}
	var registers := []
	for low in 2:
		var symbols := []
		for mode in 3:
			var count := 0
			for p: Vector3 in pins[side][low][mode]:
				var found := hit(space,eye,p,exclude)
				if found==Vector3i(side,low,mode):
					count += 1
				elif found!=Vector3i(side,low,-1):
					return {}
			if count==3:
				symbols.append(NAMES[mode])
			elif count!=0:
				return {}
		for p: Vector3 in gaps[side][low]:
			if hit(space,eye,p,exclude)!=Vector3i(side,low,-1):
				return {}
		registers.append(symbols)
	if registers[0].size()!=3 or registers[1].size()<2:
		return {}
	return {"direct":registers[0],"reflection":registers[1],
		"caption":"塔上　%s\n倒影　%s" % [" · ".join(registers[0])," · ".join(registers[1])]}

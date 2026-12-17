extends RefCounted
## The way back: three fixed repairs left in place, not new objectives.
## Add once before the campaign kit's first batch. No materials, letters,
## physics, lights, interaction metadata, timers or runtime state of its own.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK


static func dress(w,chapter: int) -> void:
	match chapter:
		1:
			if w.stations.has("clinic_a"):
				_hood(w)
		2:
			if w.stations.has("archive_b"):
				_jammed_carriage(w)
		3:
			if w.stations.has("pump_a"):
				_repaired_shrouds(w)


static func _hood(w) -> void:
	# A folded patient warmer, still retracted on its track. The frozen clock
	# and the last-call sign occupy the far wall, well north of the hood.
	var centre := Vector3(-23.42,2.63,18.68)
	for s: float in [-1.,1.]:
		var rail := centre+s*X*.92
		w.box(rail+U*1.58,Vector3(.13,.16,3.54),"iron")
		for end: float in [-1.,1.]:
			var hook := rail+Z*end*1.53
			w.box(hook+U*2.23,Vector3(.057,1.47,.066),"iron")
			w.box(hook+U*1.57,Vector3(.22,.21,.13),"brass")
			w.box(hook+U*.754,Vector3(.068,1.54,.072),"brass")
	var profile := [
		Vector2(-1.51,0.),Vector2(-1.48,.63),Vector2(-1.18,1.05),
		Vector2(-.55,1.35),Vector2(.21,1.41),Vector2(.96,1.17),
		Vector2(1.42,.72),Vector2(1.51,.04)
	]
	var last: Vector2 = profile[0]
	var index := 0
	for point: Vector2 in profile:
		if index>0:
			var mid: Vector2 = (last+point)*.5
			var pivot: Vector3 = centre+U*mid.y+Z*mid.x
			var turn := Basis(X,-(point-last).angle())
			var depth := point.distance_to(last)+.022
			# The far side still carries its cover; the open front rib lets
			# someone see that the bed under it is empty.
			w.box(pivot-X*.317,Vector3(1.39,.073,depth),"oxblood",false,turn)
			w.box(pivot+X*.434,Vector3(.13,.085,depth),"paper",false,turn)
			w.box(pivot+X*.919,Vector3(.092,.097,depth),"brass",false,turn)
			w.box(pivot-X*.92,Vector3(.11,.09,depth),"iron",false,turn)
		w.box(centre+U*point.y+Z*point.x,Vector3(1.96,.056,.058),"brass")
		last=point
		index+=1
	w.box(centre+U*1.44,Vector3(2.02,.078,.11),"iron")


static func _jammed_carriage(w) -> void:
	# A bent, wall-mounted records carrier. The usual stair gantry remains
	# in front; none of the west stacks, ladder signs or beams are changed.
	for z in [22.41,27.42]:
		w.box(Vector3(-30.73,7.59,z),Vector3(.21,4.38,.24),"iron")
		w.box(Vector3(-30.59,7.59,z),Vector3(.11,4.38,.089),"brass")
		for h in [6.,7.89,9.56]:
			w.box(Vector3(-30.72,h,z),Vector3(.19,.21,.69),"iron")
	w.box(Vector3(-30.69,9.69,24.92),Vector3(.25,.32,6.61),"iron")
	for k in range(9):
		w.box(Vector3(-30.63,5.9+k*.429,24.92),Vector3(.11,.096,4.97),"iron")
	# The south guide tore loose; its foot stops high above the route.
	w.beam(Vector3(-30.66,5.44,27.42),Vector3(-30.63,3.04,28.87),.182,"iron")
	w.beam(Vector3(-30.66,5.44,22.41),Vector3(-30.66,3.,22.41),.182,"iron")
	w.beam(Vector3(-30.55,8.83,23.03),Vector3(-30.55,5.61,22.65),.056,"brass")
	w.beam(Vector3(-30.55,8.83,26.8),Vector3(-30.55,4.76,27.1),.056,"brass")
	var origin := Vector3(-30.53,4.76,24.94)
	var turn := Basis(X,.231)
	w.box(origin,Vector3(.37,2.85,5.23),"varnish",false,turn)
	for z in [-2.56,2.56]:
		w.box(origin+turn.z*z+X*.18,Vector3(.16,3.14,.18),"brass",false,turn)
	for h in [-1.34,.01,1.34]:
		w.box(origin+turn.y*h+X*.15,Vector3(.18,.13,5.35),"iron",false,turn)
	for k in 6:
		var row: Vector3 = origin+turn.z*(1.58*(k%3-1))+turn.y*(-.64 if k<3 else .65)
		if k!=1:
			w.box(row+X*.186,Vector3(.09,1.09,1.43),"oak" if k%2 else "oxblood",false,turn)
			w.box(row+X*.24,Vector3(.04,.213,.68),"paper",false,turn)
		else:
			w.box(row+X*.186,Vector3(.09,1.09,1.43),"rubber",false,turn)
			for j in 4:
				w.box(row+X*.244+turn.z*(.24*j-.56),Vector3(.034,.81,.176),"paper",false,Basis(X,.11*j))
	for k in 5:
		w.box(Vector3(-30.53,9.69,22.73+1.12*k),Vector3(.12,.25,.46),"brass")


static func _repaired_shrouds(w) -> void:
	# Only the west row received replacement inlet guards. Keep the black
	# circular mouth and the gauges clear. No symbols or emissive markers.
	for z: float in [14.,-6.]:
		var centre := Vector3(-9.9,3.21,z)
		for face: float in [-1.,1.]:
			var collar := centre+Z*3.612*face
			for j in 9:
				var a := deg_to_rad(26.+16.*j)
				var normal := Vector3(cos(a),sin(a),0)
				var turn := Basis(Z,a+PI*.5)
				var repair := collar+normal*2.565
				w.box(repair,Vector3(.718,.596,.237),"chalk",false,turn)
				w.box(repair+normal*.315,Vector3(.801,.059,.27),"iron",false,turn)
				w.box(repair+Z*.136*face+turn.x*.223,Vector3(.086,.096,.094),"iron",false,turn)
			for s: float in [-1.,1.]:
				w.box(collar+X*2.56*s+U*.676,Vector3(.44,.98,.222),"iron")
				w.box(collar+X*2.56*s+U*.527+Z*.122*face,Vector3(.31,.21,.052),"chalk")

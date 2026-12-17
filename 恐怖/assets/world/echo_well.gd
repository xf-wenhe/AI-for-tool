extends RefCounted
## A side voyage in the archive. The suspended instrument is modelled as a
## hollow lathed shell. From below, its little seventh bell has no clapper.
## Both return lanes lead to the same white station sign in the upper west.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const LOW := -4.8
const HEART := Vector3(56,0,0)
const PROFILE := [
	Vector2(5.65,0),Vector2(5.86,0.16),Vector2(5.89,0.36),Vector2(5.24,0.76),
	Vector2(4.65,1.44),Vector2(4.12,2.39),Vector2(3.73,3.76),Vector2(3.47,5.44),
	Vector2(3.34,7.04),Vector2(3.24,7.54),Vector2(3.01,8.02),Vector2(2.67,8.28),
	Vector2(2.14,8.47),Vector2(1.48,8.63),Vector2(0.51,8.73)
]


static func build(w) -> void:
	_threshold(w)
	_drum(w)
	_walkway(w)
	_instrument(w)
	w.station("archive_echo","第七回铃 · 拾听",Vector3(58,LOW,0),PI/2,"tape")
	w.plaque("未点名录音    ／    07",Vector3(57.76,LOW+2.41,0),0.236,PI/2,3.5,"engine")
	for side in [-1,1]:
		w.pipe(Vector3(57.76,LOW,1.59*side),Vector3(57.76,LOW+2.56,1.59*side),0.037,"brass")
	w.glove(Vector3(58.42,LOW+1.17,0.47),PI/2,"archive_echo",true)
	w.condition("archive_echo",w.text3("第七声    /    已收录",Vector3(57.8,LOW+2.84,0),0.194,PI/2,w.SAFE))
	w.location("第七回铃井 · 听音廊",Vector3(45,0,0),11.73)
	w.location("失名的留言",Vector3(63,LOW,0),10.65)


static func _threshold(w) -> void:
	# New opening in the former outer east wall. The archival aisles and every
	# original quest, shortcut and patrol point remain at their original heights.
	w.wall_z(31,-36,-3.3,0,14.6,"rock")
	w.wall_z(31,3.3,34,0,14.6,"rock")
	w.wall_z(31,-3.3,3.3,4.4,10.2,"rock")
	w.slab(31,42,-3.3,3.3,0,"iron")
	w.slab(31,40,-3.3,3.3,4.62,"iron")
	w.wall_x(-3.3,31,40,0,4.45,"engine")
	w.wall_x(3.3,31,40,0,4.45,"engine")
	w.plaque("东廊   ／    第七回铃井",Vector3(30.76,3.64,0),0.368,-PI/2,6.14,"oxblood")
	w.plaque("支线    第七回铃井 →",Vector3(14.79,3.22,0),0.243,-PI/2,4.48)
	for side in [-1,1]:
		w.pipe(Vector3(14.79,3.41,side*1.9),Vector3(14.79,4.84,side*1.9),0.018,"tin")
		w.rail(Vector3(40,0,3.3*side),Vector3(42,0,3.3*side),"rail")
		for i in 4:
			var x := 31.39+i*2.56
			w.beam(Vector3(x,0,side*3.06),Vector3(x,4.35,side*3.06),0.155,"brass",true)
			w.beam(Vector3(x,3.24,side*3.06),Vector3(x,4.19,side*1.95),0.131,"brass")
			w.box(Vector3(x,0.28,side*2.94),Vector3(0.092,0.417,0.105),"amber")
		w.text3("禁止点名",Vector3(34.33,1.72,side*3.104),0.33,PI if side>0 else 0,w.WARM)
	w.strip(Vector3(34.67,4.03,0),w.WARM,2.31,PI/2,2.94,8.62)
	w.plaque("返回沉档库  ↑",Vector3(40.16,3.72,0),0.412,PI/2,6.44,"engine")
	w.strip(Vector3(40.31,3.26,0),w.COOL,3.41,PI/2,3.07,10.07)
	w.box(Vector3(40.61,0.012,0),Vector3(0.24,0.021,5.41),"pearl")


static func _drum(w) -> void:
	# Rust-ribbed cylindrical well, entirely outside the original boundary.
	w.sea(Vector3(56,-11.52,0),Vector2(43.41,43.41),0.28)
	w.box(Vector3(56,22.83,0),Vector3(45,0.33,45),"rock")
	w.box(Vector3(78,5.5,0),Vector3(0.38,35,44),"rock")
	w.box(Vector3(55,5.5,22),Vector3(46,35,0.41),"rock")
	w.box(Vector3(55,5.5,-22),Vector3(46,35,0.41),"rock")
	w.box(Vector3(33,-6.31,0),Vector3(0.21,12.1,44),"rock")
	w.box(Vector3(33,14.15,0),Vector3(0.21,20.3,44),"rock")
	for side in [-1,1]:
		w.box(Vector3(33,2.2,side*12.56),Vector3(0.21,4.4,18.52),"rock")
	for i in range(32):
		var angle := TAU * i / 32.0
		var frame := Basis(U,angle)
		var out := frame.z
		var c := HEART + out*21.4
		if out.x < -0.955:
			continue
		w.box(c+U*5.27,Vector3(4.28,34.84,0.52),"rock",false,frame)
		w.pipe(c-U*11-out*0.51,c+U*22-out*0.51,0.33,"rust")
		for y in [-5.91,1.44,8.21,16.27]:
			w.box(c+U*y-out*0.54,Vector3(4.27,0.43,0.46),"iron",false,frame)
		if i%3==0:
			w.box(c+U*4.31-out*0.88,Vector3(0.169,4.35,0.13),"amber",false,frame)
		if i%4==0:
			w.beam(c+U*21.05,HEART+U*20.18,0.22,"iron")
			w.cable(c+U*13.41,HEART+out*3.9+U*12.36,3.15,0.056,"rubber")
	for i in 6:
		var direction := Basis(U,i*PI/3.0).z
		var hook := HEART+direction*14.41
		w.pipe(hook+U*6.82,hook+U*21.12,0.055,"rail")
		_shell(w,hook+U*4.51,0.27,"engine",false)
		w.pipe(hook+U*4.22,hook+U*5.21,0.065,"iron")
		w.ball(hook+U*4.18,Vector3(0.38,0.42,0.38),"brass")
		w.hoop(hook+U*4.59,U,1.59,0.048,"amber",18)
	for x in [48,64]:
		w.light(Vector3(x,-6.65,0),w.COOL,4.24,13.8)


static func _walkway(w) -> void:
	w.slab(42,47,-13.4,13.4,0,"grate")
	w.slab(47,50,-2.62,2.62,0,"plank")
	w.rail(Vector3(50,0,-2.62),Vector3(50,0,2.62),"brass")
	w.slab(65,70,-13.4,13.4,LOW,"grate")
	w.slab(56.92,65,-3.2,3.2,LOW,"plank")
	w.rail(Vector3(56.92,LOW,-3.2),Vector3(56.92,LOW,3.2),"brass")
	w.rail(Vector3(70,LOW,-13.4),Vector3(70,LOW,13.4),"rail")
	for side: int in [-1,1]:
		w.ramp(Vector3(47,0,11*side),Vector3(65,LOW,11*side),4.8,"grate",side<0)
		w.rail(Vector3(42,0,3.3*side),Vector3(42,0,13.4*side),"rail")
		w.rail(Vector3(42,0,13.4*side),Vector3(47,0,13.4*side),"rail")
		w.rail(Vector3(47,0,8.6*side),Vector3(47,0,2.62*side),"brass")
		w.rail(Vector3(47,0,2.62*side),Vector3(50,0,2.62*side),"brass")
		w.rail(Vector3(65,LOW,13.4*side),Vector3(70,LOW,13.4*side),"rail")
		w.rail(Vector3(65,LOW,8.6*side),Vector3(65,LOW,3.2*side),"brass")
		w.rail(Vector3(65,LOW,3.2*side),Vector3(56.92,LOW,3.2*side),"brass")
		w.plaque("↓ 拾听台",Vector3(44.51,2.96,12.98*side),0.31,PI if side>0 else 0,3.95,"engine")
		w.plaque("沉档库   ↑",Vector3(43.27,3.03,11*side),0.302,PI/2,3.87,"engine")
		w.plaque("上行回库",Vector3(68,LOW+2.71,13.03*side),0.292,PI if side>0 else 0,3.54)
		w.strip(Vector3(45.28,3.42,11*side),w.COOL,2.97,PI/2,2.78,10.3)
		w.strip(Vector3(67.64,LOW+3.48,11*side),w.WARM,2.83,PI/2,2.82,9.45)
		for x in [42.3,46.78,65.19,69.83]:
			var top := 3.56 if x<60 else LOW+3.65
			w.beam(Vector3(x,-12,side*13.21),Vector3(x,top,side*13.21),0.162,"iron",true)
		# Offset acoustic screens shelter the listener without sealing either lane.
		w.box(Vector3(65.97,LOW+1.34,5.78*side),Vector3(1.87,2.68,0.28),"engine",true)
		for j in 9:
			w.box(Vector3(65.97,LOW+0.22+j*0.284,5.78*side),Vector3(1.87,0.071,0.39),"iron")
		for j in 6:
			var p := Vector3(48.14+j*3.12,-0.19-j*0.832,side*13.21)
			w.pipe(p,p+U*16,0.053,"iron")
			w.box(p+U*1.14,Vector3(0.138,0.36,0.14),"blue" if side<0 else "amber")
	w.plaque("← 拾听台",Vector3(49.84,0.78,-1.73),0.19,-PI/2,1.39)
	w.plaque("拾听台 →",Vector3(49.84,0.78,1.73),0.19,-PI/2,1.39)
	w.plaque("上行 ←     返回沉档库     → 上行",Vector3(69.81,LOW+1.59,0),0.241,-PI/2,5.38,"engine")


static func _instrument(w) -> void:
	var rim := HEART+U*2.33
	_shell(w,rim,1.0,"brass",true)
	_shell(w,HEART-U*0.96,0.248,"oxblood",false)
	w.hoop(HEART-U*0.86,U,1.453,0.065,"warm",32)
	w.pipe(HEART+U*1.16,HEART+U*11.7,0.124,"rail")
	w.hoop(rim+U*0.31,U,5.92,0.12,"rust",40)
	w.hoop(rim+U*0.13,U,5.86,0.068,"amber",40)
	for i in 6:
		var direction := Basis(U,i*PI/3.0).z
		for j in range(1,PROFILE.size()-1):
			var a: Vector2 = PROFILE[j]
			var b: Vector2 = PROFILE[j+1]
			w.pipe(rim+U*a.y+direction*a.x,rim+U*b.y+direction*b.x,0.111,"engine")
		w.cable(rim+U*7.55+direction*3.34,HEART+U*20.34+direction*8.42,0.77,0.126,"iron")
		w.box(rim+direction*4.03+U*2.77,Vector3(0.41,0.54,0.41),"amber")
	for j in 7:
		var axis := Z if j%2==0 else X
		w.hoop(HEART+U*(11.63+j*1.42),axis,0.89,0.204,"iron",16)
	w.light(Vector3(47,6.36,0),w.WARM,6.3,15.96)
	w.light(Vector3(56,1.1,0),w.DANGER,3.11,6.46)
	w.light(Vector3(61,-1.65,0),w.WARM,3.92,10.21)
	w.light(Vector3(58,12.29,-3),w.COOL,5.16,14.01)


static func _shell(w, base: Vector3, factor: float, finish: String, solid: bool) -> void:
	# Revolve the lip, waist and crown, with a separate inward-facing cavity.
	# Godot's clockwise faces are wound once outside and reversed inside.
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var indices := PackedInt32Array()
	var sides := 48 if solid else 24
	for surface in 2:
		var offset := vertices.size()
		for row in PROFILE.size():
			var point: Vector2 = PROFILE[row]
			var tangent: Vector2 = PROFILE[mini(row+1,PROFILE.size()-1)] - PROFILE[maxi(row-1,0)]
			for i in sides:
				var radial := Basis(U,-TAU*i/sides).x
				var outer := radial*(point.x-0.22*surface) + U*point.y
				vertices.append(outer*factor)
				var normal := (radial*tangent.y-U*tangent.x).normalized()
				normals.append(normal if surface==0 else -normal)
				if row==0:
					continue
				var a := offset+(row-1)*sides+i
				var b := offset+(row-1)*sides+(i+1)%sides
				if surface==0:
					indices.append_array(PackedInt32Array([a,b,b+sides,a,b+sides,a+sides]))
				else:
					indices.append_array(PackedInt32Array([a,b+sides,b,a,a+sides,b+sides]))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	var shell := MeshInstance3D.new()
	shell.mesh = mesh
	shell.material_override = w.material(finish)
	shell.position = base
	w.add_child(shell)
	if solid:
		var shape := CollisionShape3D.new()
		shape.shape = mesh.create_trimesh_shape()
		shape.position = base
		w._body.add_child(shape)


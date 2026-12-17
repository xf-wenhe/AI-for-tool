extends Node3D
## The Listener: a waterlogged bell diver with no face. Its recorder iris
## opens before a chase. Only the dial and the two reeds communicate alarm;
## the silhouette still reads in monochrome and with motion set to reduced.
const BRINE := Color("7ec1bf")
const WAX := Color("ffc26f")
const FLARE := Color("ff6445")
var _copper: StandardMaterial3D
var _shell: StandardMaterial3D
var _wax: StandardMaterial3D
var _dial: StandardMaterial3D
var _reeds: Array[Node3D] = []
var _cords: Array[Node3D] = []
var _head: Node3D
var _shutter: MeshInstance3D
var _pupil: MeshInstance3D
var _glow := 0.0
var _pose := 0.0
var _phase := 0.0
var _reduced := false
var _contrast := false


func _finish(tint: Color, metal := 0.0, rough := 0.55) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = tint
	mat.metallic = metal
	mat.roughness = rough
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.emission_enabled = true
	mat.emission = tint
	mat.emission_energy_multiplier = 0.065
	return mat


func _part(parent: Node3D, mesh: Mesh, material: Material, pos: Vector3) -> MeshInstance3D:
	var piece := MeshInstance3D.new()
	piece.mesh = mesh
	piece.material_override = material
	piece.position = pos
	parent.add_child(piece)
	return piece


func _link(parent: Node3D, a: Vector3, b: Vector3, r1: float, r2: float, mat: Material) -> MeshInstance3D:
	var segment := CylinderMesh.new()
	segment.bottom_radius = r1
	segment.top_radius = r2
	segment.height = a.distance_to(b)
	segment.radial_segments = 10
	segment.rings = 1
	var node := _part(parent, segment, mat, a.lerp(b, 0.5))
	node.quaternion = Quaternion(Vector3.UP, (b - a).normalized())
	return node


func _rim(parent: Node3D, p: Vector3, r: float, width: float, mat: Material) -> MeshInstance3D:
	var band := TorusMesh.new()
	band.inner_radius = r - width
	band.outer_radius = r + width
	band.rings = 34
	band.ring_segments = 7
	var node := _part(parent, band, mat, p)
	node.rotation.x = PI / 2
	return node


func _skin(parent: Node3D, ribs: Array, slices: int, mat: Material, bell: bool) -> void:
	# Loft a bent, pleated surface through the ribs. The cloak has an uneven
	# tide line at the hem; the bell has a fluted lip and a pinched throat.
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in ribs.size():
		var row: Vector3 = ribs[j]
		for i in slices:
			var angle := TAU * float(i) / slices
			var relief := (1.0 if i % 2 else 0.91) if bell else 1.0 + sin(angle * 12 + j * 0.4) * 0.092
			var x := row.x * sin(angle) * relief
			var y := row.y
			var z := row.z * cos(angle) * relief
			if bell:
				y = row.x * cos(angle) * relief
				z = row.y
			else:
				var length := 1.0 - float(j) / (ribs.size() - 1)
				z += length * 0.105
				x += 0.045 * sin(j * 1.7)
				y += length * length * (0.14 + 0.11 * sin(i * 14.721) + 0.07 * cos(angle * 5.0))
			tool.add_vertex(Vector3(x, y, z))
	for j in range(1, ribs.size()):
		for i in slices:
			var a := (j - 1) * slices + i
			var b := (j - 1) * slices + (i + 1) % slices
			for index in [a, b, a + slices, a + slices, b, b + slices]:
				tool.add_index(index)
	tool.generate_normals()
	_part(parent, tool.commit(), mat, Vector3.ZERO)


func _ready() -> void:
	name = "BellDiver"
	_copper = _finish(Color("a6754d"), 0.61, 0.41)
	_shell = _finish(Color("17252b"), 0.26, 0.36)
	_wax = _finish(Color("a7a78a"), 0.37, 0.64)
	_dial = _finish(BRINE)
	_dial.emission_energy_multiplier = 1.15
	_dial.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_skin(self, [Vector3(.39,.015,.28), Vector3(.32,.55,.21), Vector3(.245,.96,.17),
		Vector3(.255,1.26,.23), Vector3(.43,1.47,.28), Vector3(.31,1.57,.235),
		Vector3(.135,1.64,.15)], 48, _shell, false)
	_link(self, Vector3(0,1.44,.075), Vector3(0,1.82,-.052), .163, .111, _copper)
	_head = Node3D.new()
	_head.position = Vector3(0,1.78,-.014)
	add_child(_head)
	_skin(_head, [Vector3(.08,.22,0), Vector3(.163,.137,0), Vector3(.127,-.064,0),
		Vector3(.158,-.18,0),Vector3(.27,-.265,0)], 48, _copper, true)
	_rim(_head, Vector3(0,0,-.267), .257, .018, _wax)
	_rim(_head, Vector3(0,0,-.241), .202, .008, _dial)
	_link(_head, Vector3(0,0,-.229), Vector3(0,0,-.239), .203,.201,_shell)
	var iris := SphereMesh.new()
	iris.radius = .15
	iris.height = .30
	iris.radial_segments = 20
	iris.rings = 8
	_shutter = _part(_head, iris, _dial, Vector3(0,0,-.248))
	_pupil = _part(_head, iris, _shell, Vector3(0,0,-.268))
	for side in [-1, 1]:
		var root := Vector3(.28 * side,1.53,.016)
		var reed := Node3D.new()
		reed.position = root
		add_child(reed)
		_reeds.append(reed)
		var elbow := Vector3(.072*side,.35,.097)
		var tip := Vector3(.185*side,.53,-.066)
		_link(reed, Vector3.ZERO, elbow, .032, .022, _copper)
		_link(reed, elbow, tip, .022, .009, _wax)
		_link(reed, tip, tip + Vector3.UP * .075, .011, .004, _dial)
		_link(self, root, Vector3(.365*side,.815,-.082), .077, .035, _shell)
		_link(self, Vector3(.365*side,.815,-.082), Vector3(.34*side,.56,-.125), .033,.014,_copper)
		_link(self, root + Vector3.FORWARD * .155, Vector3(.038*side,1.19,-.253), .013,.019,_copper)
		for i in 3:
			var cord := Node3D.new()
			cord.position = Vector3((.36 + .025*i)*side,1.41-.086*i,.038*i)
			add_child(cord)
			_cords.append(cord)
			var knot := Vector3(.03*side,-.41-.077*i,.058*i)
			var end := Vector3(.015*side,-.92+.12*i,.104*i)
			_link(cord,Vector3.ZERO,knot,.012,.007,_wax if i == 1 else _shell)
			_link(cord,knot,end,.007,.013,_shell)
			_link(cord,end,end-Vector3.UP*.11,.025,.012,_copper)
	_rim(self,Vector3(0,1.095,-.245),.073,.016,_copper)
	_link(self,Vector3(0,1.147,-.252),Vector3(0,1.043,-.252),.009,.009,_dial)
	animate(0.0, 0.0, 0.0)


func configure(reduced: bool, contrast: bool) -> void:
	_reduced = reduced
	_contrast = contrast
	_wax.emission_energy_multiplier = 0.54 if contrast else 0.085
	_copper.emission_energy_multiplier = 0.31 if contrast else 0.065


func animate(delta: float, tension: float, speed: float) -> void:
	_phase = fmod(_phase + delta * (1.92 + speed * 0.82), TAU * 100.0)
	_glow = move_toward(_glow, tension, delta * 2.4)
	_pose = move_toward(_pose, tension, delta * 1.85)
	var slow := 0.0 if _reduced else sin(_phase)
	position.y = 0.05 + slow * .025
	rotation.x = -0.023 * speed if not _reduced else 0.0
	_head.rotation.z = 0.08 + (_pose * .4) + .16 * slow
	_head.rotation.x = -.22 + .22 * _pose
	for i in _reeds.size():
		_reeds[i].rotation.z = (1.0 if i == 0 else -1.0) * (_pose * .65 + slow * .038)
	for i in _cords.size():
		_cords[i].rotation.x = 0.0 if _reduced else -.052 * speed + .061 * sin(_phase + i * .97)
	_shutter.scale = Vector3(.98, .095 + _pose * .78, .117)
	_pupil.scale = Vector3(.078 + _pose * .12, .14 + _pose * .39, .064)
	var tint := BRINE.lerp(WAX, _glow * 2) if _glow < .5 else WAX.lerp(FLARE, _glow * 2 - 1)
	if _contrast:
		tint = tint.lightened(.26)
	_dial.albedo_color = tint
	_dial.emission = tint

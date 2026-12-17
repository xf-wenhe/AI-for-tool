extends Node3D
## The offshore ward · optical afterimage only. Tied to the existing polar
## beacon and completed lens record. No listener, station, lights or physics.
## One opaque tube batch and one box batch, even for the stitched wake.
const X := Vector3.RIGHT
const U := Vector3.UP
const Z := Vector3.BACK
# X, Z, Y rotation (radians), tide level offset. All well outside the rails.
const BEDS := [
	Vector4(24.71,13.43,0.51,-0.16), Vector4(28.31,9.57,-0.24,-0.06),
	Vector4(24.45,5.59,0.35,-0.12), Vector4(10.46,-32.84,1.82,-0.13),
	Vector4(14.94,-29.38,1.87,-0.11), Vector4(20.33,-31.73,1.35,-0.18)
]
const PIPE := Color("b5d8cd")
const COT := Color("92b3af")
const LINEN := Color("edefd6")
const WOOL := Color("375e62")
const IRON := Color("34454c")
const OIL := Color("161d23")
const SALT := Color("629c9a")
const CORD := Color("88c8bd")
const BINDING := Color("d1a36a")
# The peaked pool follows both existing lenses. The soft sweep takes about
# four seconds, never blanks the scene. Fog remains the same as the sea's.
const EXPOSURE := """
shader_type spatial;
render_mode unshaded;
uniform vec2 fan = vec2(0., 1.);
uniform float still = 0.0;
varying vec3 stain;
void vertex() {
	vec3 pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 n = normalize(MODEL_NORMAL_MATRIX * NORMAL);
	float key = 0.74 + 0.23 * dot(n, normalize(vec3(-0.53, 0.73, 0.48)));
	float rim = smoothstep(0.75, 1.0, abs(dot(normalize(pos.xz), fan)));
	float wash = mix(rim, 0.47, still);
	float salt = smoothstep(-5.1, -4.35, pos.y);
	vec3 tint = mix(vec3(0.59, 0.75, 0.8), vec3(1.01, 1., 0.91), wash);
	stain = COLOR.rgb * tint * key * (0.68 + 0.32 * salt);
}
void fragment() {
	ALBEDO = OUTPUT_IS_SRGB ? stain : pow(stain, vec3(2.2));
}
"""

var _beacon: Node3D
var _surface: ShaderMaterial
var _still := false
var _exposed := false
var _square: Array = []
var _round: Array = []


func _init(beacon: Node3D) -> void:
	name = "OffshoreWard"
	visible = false
	_beacon = beacon
	_surface = ShaderMaterial.new()
	_surface.shader = Shader.new()
	_surface.shader.code = EXPOSURE
	for i in BEDS.size():
		_bed(i)
	_stitch()
	var tube := CylinderMesh.new()
	tube.radial_segments = 6
	tube.rings = 0
	tube.height = 1.
	_batch(_round,tube)
	_batch(_square,BoxMesh.new())
	_refresh()


func _ready() -> void:
	_refresh()


func configure(reduced: bool) -> void:
	_still = reduced
	_refresh()


func sync(state: Dictionary) -> void:
	# Not the transient active list; the lens must actually be installed.
	_exposed = state.get("completed",[]).has("tower_lens")
	_refresh()


func _refresh() -> void:
	visible = _exposed
	var moving := _exposed and not _still and _beacon.visible
	set_process(moving)
	_surface.set_shader_parameter("still",0. if moving else 1.)
	if moving:
		_follow_light()


func _process(_delta: float) -> void:
	_follow_light()


func _follow_light() -> void:
	var axis := _beacon.basis.z
	_surface.set_shader_parameter("fan",Vector2(axis.x,axis.z).normalized())


func _batch(parts: Array, primitive: Mesh) -> void:
	var buffer := MultiMesh.new()
	buffer.transform_format = MultiMesh.TRANSFORM_3D
	buffer.use_colors = true
	buffer.mesh = primitive
	buffer.instance_count = parts.size()
	for i in parts.size():
		buffer.set_instance_transform(i,parts[i][0])
		buffer.set_instance_color(i,parts[i][1])
	var model := MultiMeshInstance3D.new()
	model.multimesh = buffer
	model.material_override = _surface
	model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(model)
	parts.clear()


func _cloth(t: Transform3D, p: Vector3, size: Vector3, color: Color, yaw := 0.) -> void:
	_square.append([t*Transform3D(Basis(U,yaw)*Basis.from_scale(size),p),color])


func _wire(t: Transform3D, a: Vector3, b: Vector3, r: float, color: Color) -> void:
	var v := b-a
	var frame := Basis(Quaternion(U,v.normalized()))*Basis.from_scale(Vector3(r*2,v.length(),r*2))
	_round.append([t*Transform3D(frame,(a+b)*.5),color])


func _strand(a: Vector3, b: Vector3, r: float, color: Color) -> void:
	var v := b-a
	var frame := Basis.looking_at(v,U)*Basis.from_scale(Vector3(2.*r,r,v.length()))
	_square.append([Transform3D(frame,(a+b)*.5),color])


static func pose(i: int) -> Transform3D:
	var point: Vector4 = BEDS[i]
	var axes := Basis(U,point.z)*Basis(X,.046*sin(1.+i*2.67))*Basis(Z,.049*cos(i*2.24))
	return Transform3D(axes,Vector3(point.x,-5.+point.w,point.y))


func _bed(i: int) -> void:
	var t := pose(i)
	# The ward mattress proportions, bent enamel headboards and rubber castors.
	_cloth(t,U*.575,Vector3(1.59,.13,2.88),IRON)
	_cloth(t,U*.739,Vector3(1.5,.24,2.72),COT)
	for end: int in [-1,1]:
		var height := 1.68 if end<0 else 1.26
		var corner := Vector3(0,height,1.424*end)
		_wire(t,corner-X*.63,corner+X*.63,.055,PIPE)
		_wire(t,corner-X*.76-U*.29,corner+X*.76-U*.29,.037,PIPE)
		for side: int in [-1,1]:
			var elbow := corner+X*.776*side-U*.156
			var foot := Vector3(.776*side,.154,end*1.424)
			_wire(t,elbow,corner+X*.605*side,.055,PIPE)
			_wire(t,elbow,foot,.055,PIPE)
			_wire(t,foot-X*.064,foot+X*.064,.171,OIL)
			_wire(t,foot-X*.071,foot+X*.071,.064,COT)
			if end<0:
				_wire(t,corner+X*.457*side-U*.29,corner+X*.457*side-U*.84,.035,PIPE)
			_cloth(t,foot+U*.491,Vector3(.146,.097,.099),BINDING)
		if end>0:
			_cloth(t,corner-U*.233,Vector3(.544,.343,.057),WOOL)
	# A folded wet blanket falls over only one side of the cot.
	var edge := 1 if i%2==0 else -1
	var hem := 0.31+0.27*sin(float(i)*2.17)
	_cloth(t,Vector3(0,.905,.606),Vector3(1.564,.109,1.403),WOOL)
	_cloth(t,Vector3(0,.976,-.066),Vector3(1.604,.108,.188),SALT)
	for j in 5:
		var drop := clampf(.38+hem+.164*cos(j*1.5),.16,.88)
		_cloth(t,Vector3(edge*(.803+.014*(j%2)),.953-drop*.5,-.004+j*.286),
			Vector3(.082,drop,.295),WOOL if j%2==0 else Color("41696b"))
		_cloth(t,Vector3(edge*.823,.996-drop,-.004+j*.286),Vector3(.099,.047,.298),SALT)
	for j in 4:
		_cloth(t,Vector3(-.54+.37*j,.967,.69),Vector3(.11,.014,1.22),Color("416668"),.014*cos(float(j+i)))
	for j in 2:
		_cloth(t,Vector3(.45*edge,.965,.03+j*.069),Vector3(.605,.016,.026),BINDING)
	# Every pillow has the same single left glove, palm down, fingers north.
	_cloth(t,Vector3(0,.958,-.919),Vector3(1.16,.196,.642),LINEN,-.036)
	var hand := t*Transform3D(Basis(U,.61*sin(i+.7)).scaled(Vector3(1.31,1.,1.23)),Vector3(.029,1.079,-.901))
	_cloth(hand,Z*.008,Vector3(.226,.044,.209),OIL)
	_cloth(hand,Z*.146,Vector3(.241,.066,.094),OIL)
	_cloth(hand,Vector3(.145,0,-.024),Vector3(.072,.044,.188),OIL,-.91)
	for j in 4:
		var finger := .119+.069*sin(j*.95)
		_cloth(hand,Vector3((j-1.5)*.067,0,-.072-finger*.5),Vector3(.044,.041,finger),OIL,(1.5-j)*.19)
	# Uneven hanging glass drips still attached to a loop of tubing.
	var line := Vector3(.904,2.49+.231*sin(1.7*i),-1.174)
	_wire(t,Vector3(.729,.554,-1.174),line,.034,PIPE)
	_wire(t,line-X*.37,line+X*.219,.031,PIPE)
	var flask := line-X*.259-U*.371
	_wire(t,flask,flask+U*.372,.016,PIPE)
	_cloth(t,flask,Vector3(.243,.394,.13),PIPE)
	_cloth(t,flask-U*.09,Vector3(.256,.18,.141),BINDING)
	var end := Vector3(.751,.317,-.547)
	_wire(t,flask-U*.197,Vector3(.93,1.04,-.89),.019,IRON)
	_wire(t,Vector3(.93,1.04,-.89),end,.021,IRON)
	_wake(t,i)


func _wake(t: Transform3D, i: int) -> void:
	# The broken echo of the rail still printed in the water further offshore.
	var tide := X if i<3 else -Z
	var ghost := t.translated(tide*1.736)
	for j in 16:
		var a := float(j)*TAU/16.
		var b := float(j+.72)*TAU/16.
		var left := ghost*Vector3(1.18*cos(a),0,1.83*sin(a))
		var right := ghost*Vector3(1.18*cos(b),0,1.83*sin(b))
		left.y = -4.902+.063*sin(4.*a)
		right.y = -4.902+.063*sin(4.*b)
		_strand(left,right,.026,CORD if j%3==0 else SALT)


func _stitch() -> void:
	# Warp and weft, the hems lead into one another without coming ashore.
	var way := [Vector2(24.8,13.52),Vector2(28.47,9.83),Vector2(24.45,5.72),
		Vector2(24.18,.78),Vector2(24.21,-8.93),Vector2(24.55,-18.74),
		Vector2(20.47,-31.65),Vector2(14.79,-29.48),Vector2(10.56,-32.72)]
	for i in range(way.size()-1):
		var a: Vector2 = way[i]
		var b: Vector2 = way[i+1]
		var axis := (b-a).normalized().orthogonal()
		var n := ceili(a.distance_to(b)/.634)
		var last := Vector3(a.x,-4.88,a.y)
		for j in range(1,n+1):
			var r := float(j)/n
			var pos := a.lerp(b,r)+axis*sin(PI*r)*.558
			var next := Vector3(pos.x,-4.899+.035*cos(j*1.71),pos.y)
			for strand: int in [-1,1]:
				var spin := Vector3(axis.x,.053,axis.y)*strand*.243
				var tail := Vector3(axis.x,.041,axis.y)*strand*(.24-.119*sin(j*1.45))
				_strand(last+spin,next+tail,.029,SALT if strand<0 else CORD)
			if j%3:
				var bar := Vector3(axis.x,.021,axis.y)*.31
				_strand(next-bar,next+bar,.021,SALT)
			last = next

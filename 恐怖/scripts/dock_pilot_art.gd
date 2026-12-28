extends Node3D
## Chapter 01 only. Original metre-scale pier dressing. All foreground work is
## static except one vertically guided hydrostatic fender. No new objectives or save state.
## Existing station rays, chase/nav and 60 Hz physics stay with the base world.
const Wood := preload("res://assets/pilot_dock/deck.gdshader")
const Line := preload("res://assets/pilot_dock/hawser.gdshader")
const Bank := preload("res://assets/pilot_dock/bank.gdshader")
const X := Vector3.RIGHT
const Y := Vector3.UP
const Z := Vector3.BACK
const ID := "PilotDockArt"
const SEED := 27109
const DrivenSea := preload("res://assets/pilot_dock/pilot_sea.gdshader")
const BALL_R := .32
const BALL_M := 49.0
const RHO := 1025.
const G := 9.81
const FLOAT_XZ := Vector2(5.18,34.48)
var _water: ShaderMaterial
var _float: Node3D
var _eye: Node3D
const PAINTER_LENGTH:=1.74
const SPANS:=8
var _painter:=Node3D.new()
var _reeve: Array[MeshInstance3D]=[]
var _line_length:=0.
var _fixed_eye := Vector3(4.76,.053,34.39)
var _tri3:=PackedVector2Array()
var _weights:=Vector3.ZERO
var _still:=false
var _elapsed:=0.
var _speed:=0.
var _amplitude:=1.
var _base_y: float=-1.75
var _draft:=0.
var _old_sea:=0.
var _deck_mat: ShaderMaterial
var _line_mat: ShaderMaterial
var _extra_fog: MeshInstance3D
var _task_light: OmniLight3D

static func dress(w) -> Node3D:
	if w.chapter != 0 or not w.stations.has("dock_exit"):
		return null
	if w.has_node(ID):
		return w.get_node(ID)
	var a := preload("res://scripts/dock_pilot_art.gd").new()
	a.name = ID
	w.add_child(a)
	a._mount(w)
	return a

func _paint(shader: Shader, noise: Texture2D) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = shader
	m.set_shader_parameter("grain",noise)
	return m

func _mount(w) -> void:
	var noise: Texture2D = w.grain()
	_deck_mat = _paint(Wood,noise)
	var maps := {"scan_color":"diff","scan_arm":"arm","scan_normal":"nor_gl"}
	var mapped := 0
	for slot: String in maps:
		var file := "res://assets/pilot_materials/weathered_planks_%s_1k.jpg"%maps[slot]
		if ResourceLoader.exists(file):
			var texture := load(file) as Texture2D
			if texture != null:
				_deck_mat.set_shader_parameter(slot,texture)
				mapped+=1
	_deck_mat.set_shader_parameter("photo_ready",mapped==3)
	set_meta("scanned_maps",mapped)
	_line_mat = _paint(Line,noise)
	_lay_timber(w)
	_mooring(w)
	_guided_float(w)
	_gate_details(w)
	_seaward(w)
	_fog("InshoreDrift",Vector3(31,1.45,-42),Vector2(43,6.5),-.23,.31,.11,noise)
	_extra_fog = _fog("OffshoreDrift",Vector3(40,7.9,-52),Vector2(70,11),.19,.26,.73,noise)
	_fog("HullWaterMist",Vector3(-31,.50,19),Vector2(47,5.7),PI*.50,.22,.42,noise)
	# Reuse the actual warm worklight below the checkpoint lintel; never
	# double-light the gantry. Its short range protects the unlit apron.
	for l: OmniLight3D in w._fixtures:
		if l.position.distance_to(Vector3(-2.29,4.35,21.))<.05:
			_deck_mat.set_shader_parameter("gangway_lens",l.position+Y*.35)
			_deck_mat.set_shader_parameter("work_tint",l.light_color)
		if l.position.distance_to(Vector3(0,3.82,18.2)) < .05:
			_deck_mat.set_shader_parameter("portal_lens",l.position+Y*.29)
			_task_light = l
			break
	configure({"performance":w._economy,"reduced_motion":not w._motion})

func configure(options: Dictionary) -> void:
	var eco := bool(options.get("performance",false))
	_still=bool(options.get("reduced_motion",false))
	if _water!=null:
		_water.set_shader_parameter("motion",0. if _still else 1.)
		_eye.visible=not eco
		if _still:
			_elapsed=0.
			_reset_float()
		set_physics_process(not _still)
	_deck_mat.set_shader_parameter("economy",eco)
	_line_mat.set_shader_parameter("economy",eco)
	_extra_fog.visible = not eco
	if is_instance_valid(_task_light):
		_task_light.shadow_enabled = not eco
		_task_light.distance_fade_shadow = 16.
		_task_light.shadow_bias = .10
		_task_light.shadow_normal_bias = .42

# Add a clockwise quad. Each board gets a shallow planed edge and a real
# 7 mm caulking gap; the old solid slab is the backing and collision plane.
func _quad(st: SurfaceTool,q: Array,n: Vector3,c: Color) -> void:
	var order: Array = [0,1,2,0,2,3] if (q[2]-q[0]).cross(q[1]-q[0]).dot(n)>0.0 else [0,2,1,0,3,2]
	for i: int in order:
		var p: Vector3 = q[i]
		st.set_color(c)
		st.set_normal(n)
		st.set_uv(Vector2(p.x,p.z))
		st.add_vertex(p)

func _board(st: SurfaceTool,left: float,right: float,z0: float,z1: float,h: float,tone: Color) -> void:
	var edge := .009
	var up := PackedVector3Array([Vector3(left+edge,h,z0+edge),Vector3(right-edge,h,z0+edge),
		Vector3(right-edge,h,z1-edge),Vector3(left+edge,h,z1-edge)])
	var rim := PackedVector3Array([Vector3(left,.005,z0),Vector3(right,.005,z0),
		Vector3(right,.005,z1),Vector3(left,.005,z1)])
	_quad(st,[up[0],up[1],up[2],up[3]],Y,tone)
	for k in 4:
		var j := (k+1)%4
		var n := (rim[k]-up[k]).cross(up[j]-up[k]).normalized()
		if n.y<0.: n=-n
		_quad(st,[up[k],up[j],rim[j],rim[k]],n,tone)

func _lay_timber(w) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = SEED
	# Three zones bound per-object light lists on the Compatibility renderer.
	var pitch := 26./120.
	var rows := 0
	for zone in 3:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for row in range(40*zone,40*zone+40):
			var a := 17.+row*pitch+.0035
			var b := a+pitch-.007
			# End joints break over one of three fixed stringers, never random air.
			var j: float = [-1.2,1.2,0.0][row%3]
			for span: Vector2 in [Vector2(-3.53,j-.004),Vector2(j+.004,3.53)]:
				var tone := Color(rng.randf_range(.08,.88),rng.randf(),0.)
				_board(st,span.x,span.y,a,b,rng.randf_range(.014,.019),tone)
				rows+=1
		st.index()
		var mesh := MeshInstance3D.new()
		mesh.name = "PlankedApproach%d"%zone
		mesh.mesh = st.commit()
		mesh.material_override = _deck_mat
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mesh)
	# Carry each distinct joint line on real timber rather than unsupported
	# floating board ends. Viewable below deck from the side by the apron.
	for x: float in [-3.24,-1.2,0.,1.2,3.24]:
		w.beam(Vector3(x,-.44,17.01),Vector3(x,-.44,42.98),.20,"plank",false,.32)
	for z: float in [18.,22.,26.,30.,34.,38.,42.]:
		w.beam(Vector3(-3.50,-.59,z),Vector3(3.50,-.59,z),.23,"iron",false,.30)
	set_meta("deck_boards",rows)

func _mooring(w) -> void:
	# The east rubbing platform straddles existing pile stations 34 and 38;
	# tall fittings sit outside the rail, so the player cannot walk through them.
	for s: float in [-1.,1.]:
		var side_z := 35.85 if s>0. else 26.75
		var p := Vector3(s*4.08,0.,side_z)
		w.box(p-Y*.135,Vector3(1.42,.27,3.18),"iron")
		for dz: float in [-1.11,1.11]:
			var edge := p+Z*dz
			w.beam(edge-X*s*.73-Y*1.41,edge+X*s*.60-Y*.19,.16,"iron")
			w.beam(edge-X*s*.75-Y*.15,edge+X*s*.62-Y*.15,.15,"rail")
			w.pipe(edge-X*s*.70-Y*1.56,edge-X*s*.70-Y*.10,.11,"iron")
		for dz: float in [-.50,.50]:
			var q := p+Z*dz
			w.box(q+Y*.048,Vector3(.70,.096,.67),"iron")
			w.pipe(q+Y*.092,q+Y*.22,.244,"iron")
			w.pipe(q+Y*.20,q+Y*.65,.168,"iron")
			w.pipe(q+Y*.62,q+Y*.71,.228,"iron")
			# Salt-burnished shoulder; the chalk-coloured cap is NOT emissive.
			w.pipe(q+Y*.702,q+Y*.719,.207,"rail")
			for dx: float in [-.256,.256]:
				for ez: float in [-.23,.23]:
					var b: Vector3=q+Vector3(dx,.092,ez)
					w.pipe(b,b+Y*.044,.04,"tin")
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var coil := PackedVector3Array()
	# A continuous flat Flemish coil rests on deck, widening from inside out.
	for i in 110:
		var t := float(i)/109.
		var a := t*TAU*3.75-.3
		var r := .192+.357*t
		coil.append(Vector3(2.44+cos(a)*r,.058,35.72+sin(a)*r*1.24))
	var outer := coil[-1]
	for j in range(1,11):
		var t := j*.1
		coil.append(outer.bezier_interpolate(Vector3(2.04,.058,34.80),Vector3(3.23,.07,34.55),Vector3(3.68,.17,35.13),t))
	# Lead under the bottom rail. One full turn around the after bitt and
	# then over the seaward hawse, away from the walking and interaction lane.
	for i in range(1,25):
		var f:=float(i)/24.
		var a:= -PI*.76 + TAU*f
		coil.append(Vector3(4.08+cos(a)*.215,.18+.108*f,35.35+sin(a)*.215))
	var last := coil[-1]
	for i in range(1,17):
		var t:=float(i)/16.
		coil.append(last.bezier_interpolate(Vector3(4.06,.30,34.65),Vector3(4.61,.16,34.27),Vector3(4.72,.07,34.33),t))
	coil.append(_fixed_eye) # The moving, guided fender tackle starts at this lip.
	_tube(st,coil,.0395,9)
	var line_mesh:=MeshInstance3D.new()
	line_mesh.name = "LaidHawser"
	line_mesh.mesh=st.commit()
	line_mesh.material_override = _line_mat
	line_mesh.visibility_range_end = 44.
	add_child(line_mesh)
	set_meta("hawser_segments",coil.size()-1)
	_port_lead()


# A continuously swept rope with smooth radial normals and continuous arc UV.
func _tube(st: SurfaceTool,path: PackedVector3Array,r: float,sides: int) -> void:
	var norm:=Vector3.UP
	var dist:=0.
	var prev_p:=PackedVector3Array()
	var prev_n:=PackedVector3Array()
	for i in path.size():
		var tangent: Vector3=(path[mini(i+1,path.size()-1)]-path[maxi(0,i-1)]).normalized()
		norm=(norm-tangent*norm.dot(tangent)).normalized()
		if norm.length_squared()<.01: norm=tangent.cross(Vector3.FORWARD).normalized()
		var bin:=tangent.cross(norm).normalized()
		var pp:=PackedVector3Array()
		var nn:=PackedVector3Array()
		for k in range(sides+1):
			var a:=float(k)*TAU/sides
			var rad:=norm*cos(a)+bin*sin(a)
			nn.append(rad)
			pp.append(path[i]+r*rad)
		if i>0:
			var end:=dist+path[i].distance_to(path[i-1])
			for k in sides:
				var u0:=float(k)/sides
				var u1:=float(k+1)/sides
				var vertices: Array=[prev_p[k],pp[k],pp[k+1],prev_p[k+1]]
				var uv: Array=[Vector2(u0,dist),Vector2(u0,end),Vector2(u1,end),Vector2(u1,dist)]
				var ns: Array=[prev_n[k],nn[k],nn[k+1],prev_n[k+1]]
				for v: int in [0,1,2,0,2,3]:
					st.set_uv(uv[v])
					st.set_normal(ns[v])
					st.add_vertex(vertices[v])
			dist=end
		prev_p=pp
		prev_n=nn
	st.index()

func _gate_details(w) -> void:
	# Stamped enamel runway code fastened to the existing entrance upright,
	# below the direction board. No implied new usable valve or objective.
	var p:=Vector3(3.405,2.19,18.48)
	w.box(p,Vector3(.96,.76,.065),"iron")
	w.box(p+Z*.043,Vector3(.904,.705,.031),"chalk")
	var no: Label3D=w.text3("N / 04",p+Y*.102+Z*.065,.191,0.,Color("282e2b"))
	no.outline_size=0
	no.visibility_range_end=22.
	var area: Label3D=w.text3("引 桥",p-Y*.161+Z*.066,.117,0.,Color("343a33"))
	area.outline_size=0
	area.visibility_range_end=13.
	for dx: float in [-.392,.392]:
		for h: float in [-.272,.272]:
			var screw:=p+X*dx+Y*h+Z*.058
			w.pipe(screw,screw+Z*.017,.022,"iron")
	# The original north lift shutter now has a load path: a rolled-steel
	# lintel, keeper plates, two guide tracks and a drum with side bearings.
	var drum:=Vector3(16.,8.78,-41.18)
	w.pipe(drum-X*2.43,drum+X*2.43,.245,"iron")
	for side: float in [-1.,1.]:
		var x:=16.+2.86*side
		w.beam(Vector3(x,3.55,-41.10),Vector3(x,8.97,-41.10),.19,"iron",false,.23)
		w.box(Vector3(x,3.565,-41.08),Vector3(.57,.13,.58),"rail")
		w.box(Vector3(x,8.77,-41.19),Vector3(.33,.72,.70),"engine")
		w.pipe(drum+X*side*2.43,drum+X*side*2.83,.11,"rail")
		for yy: float in [4.15,5.64,7.16,8.34]:
			w.box(Vector3(x,yy,-41.03),Vector3(.32,.22,.18),"tin")
			w.pipe(Vector3(x,yy,-40.96),Vector3(x,yy,-40.915),.041,"iron")
		for i in 7:
			var d:=Vector3(16.+side*(1.65+i*.067),8.78,-41.17)
			w.pipe(d-X*.023,d+X*.023,.272,"rust")
		w.pipe(drum+X*side*1.94+Z*.25,Vector3(16.+side*1.94,7.15,-40.93),.031,"rail")
	w.box(drum+Y*.445,Vector3(6.15,.12,1.05),"iron")
	for i in 7:
		var c:=Vector3(13.55+i*.82,9.06,-40.775)
		w.box(c,Vector3(.35,.25,.034),"safety",false,Basis(Z,-.36))
	# Original 3.5 m wet ramp: short drain slots in side ledges, outside
	# the existing handrail and entirely below it, never a new foot step.
	for side: float in [-1.,1.]:
		for j in 14:
			var t: float=(j+.5)/14.
			var q:=Vector3(16.+side*2.73,t*3.5-.11,-16.-t*13.)
			w.box(q,Vector3(.32,.105,.72),"iron",false,Basis(X,.263))
			w.box(q+Y*.053,Vector3(.078,.013,.51),"black",false,Basis(X,.263))

func _seaward(w) -> void:
	# Fixed timber gauge is secured to its own pile; zero is mean sea level
	# (y=-1.75), half metre numerals line up with the decimetre paint blocks.
	var pole:=Vector3(4.19,0.,32.0)
	w.pipe(pole-Y*3.4,pole+Y*1.25,.205,"plank")
	w.pipe(pole-Y*1.37,pole-Y*.99,.212,"engine")
	w.pipe(pole-Y*1.03,pole-Y*.984,.216,"salt")
	var board:=pole-X*.203
	w.box(board-Y*.38,Vector3(.07,3.10,.38),"chalk")
	for j in 30:
		var yy: float=-1.75+j*.10
		var len:=.146 if j%5==0 else (.099 if j%2==0 else .075)
		w.box(Vector3(board.x-.041,yy,board.z+.154-len*.5),Vector3(.022,.036,len),"oxblood")
	for j in range(0,6):
		var mark: Label3D=w.text3("%.1f"%(j*.50),Vector3(board.x-.056,-1.75+j*.5,board.z-.063),.073,-PI*.5,Color("34342d"))
		mark.outline_size=0
		mark.visibility_range_end=11.
	# Distinct intertidal collar on the original piles, not a repeating
	# decorative stripe on indoor wood or a hidden change to the sea height.
	for side: float in [-1.,1.]:
		for z in range(18,44,4):
			var at:=Vector3(3.37*side,0.,z)
			var high: float=-.98+.038*sin(float(z)*.69)
			w.pipe(at-Y*1.88,at+Y*high,.234,"engine")
			w.pipe(at+Y*(high-.062),at+Y*high,.238,"salt")

func _fog(n: String,p: Vector3,span: Vector2,turn: float,density: float,phase: float,noise: Texture2D) -> MeshInstance3D:
	# Finite water-level haze banks, *not* volumetric fog or a colour grade.
	# Alpha dies on all four borders; existing mesh depth occludes each bank.
	var m:=_paint(Bank,noise)
	m.set_shader_parameter("strength",density)
	m.set_shader_parameter("offset",phase)
	var quad:=QuadMesh.new()
	quad.size=span
	var fog:=MeshInstance3D.new()
	fog.name=n
	fog.mesh=quad
	fog.material_override=m
	fog.position=p
	fog.rotation.y=turn
	fog.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(fog)
	return fog




func _guided_float(w) -> void:
	# A sliding fender on a rigid guide has one physical degree of freedom.
	# Shaft and guide clamps are fixed to the outer edge of the east sponson.
	var plate:=Vector3(4.77,-.12,34.49)
	w.box(plate,Vector3(.19,.31,.39),"iron")
	w.pipe(Vector3(4.83,-2.73,34.49),Vector3(4.83,.12,34.49),.048,"rail")
	w.pipe(Vector3(4.83,-2.76,34.49),Vector3(4.83,-2.69,34.49),.089,"iron")
	w.pipe(Vector3(4.83,.08,34.49),Vector3(4.83,.146,34.49),.081,"iron")
	_float=Node3D.new()
	_float.name="SlidingFender"
	add_child(_float)
	w.scenery_mesh(_float,"ball",Vector3.ZERO,Vector3.ONE*BALL_R*2.,"safety")
	w.scenery_mesh(_float,"silo",Vector3(0.,.008,0.),Vector3(.644,.072,.644),"rubber")
	w.scenery_mesh(_float,"silo",Vector3(-.35,.007,.01),Vector3(.153,.155,.153),"iron")
	w.scenery_mesh(_float,"box",Vector3(-.30,0.,.01),Vector3(.121,.080,.134),"iron")
	_eye=Node3D.new()
	_float.add_child(_eye)
	w.scenery_mesh(_eye,"silo",Vector3(0.,.29,0.),Vector3(.169,.082,.169),"iron")
	w.scenery_mesh(_eye,"silo",Vector3(0.,.345,0.),Vector3(.078,.065,.078),"brass")
	_painter.name="SlackPainter"
	var tube:=CylinderMesh.new()
	tube.top_radius=.019
	tube.bottom_radius=.019
	tube.height=1.
	tube.radial_segments=7
	tube.rings=0
	add_child(_painter)
	for j in SPANS:
		var strand:=MeshInstance3D.new()
		strand.mesh=tube
		strand.material_override=w.material("rubber")
		_painter.add_child(strand)
		_reeve.append(strand)
	_water=w.sea_material
	var grain: Texture2D=w.grain()
	_amplitude=float(_water.get_shader_parameter("height_scale"))
	for item in w.get_children():
		if item is MeshInstance3D and item.mesh is PlaneMesh and item.material_override==_water:
			var ocean:=item as MeshInstance3D
			_base_y=ocean.position.y
			_buoy_triangle(ocean)
			break
	if _tri3.size()!=3:
		# Refuse to float on an unknown mesh rather than guessing a wave phase.
		_float.visible=false
		_painter.visible=false
		_water=null
		set_physics_process(false)
		return
	_water.shader=DrivenSea
	_water.set_shader_parameter("grain",grain)
	_water.set_shader_parameter("height_scale",_amplitude)
	var lo:=0.
	var hi:=2.*BALL_R
	for _i in 20:
		var h: float=(lo+hi)*.5
		if _cap(h)*RHO<BALL_M: lo=h
		else: hi=h
	_draft=(lo+hi)*.5
	_reset_float()

func _buoy_triangle(ocean: MeshInstance3D) -> void:
	# Plane vertices move, not all points on an ideal analytic ocean. Find
	# the real containing triangle on the R5 low-poly ocean once on entry.
	var arrays:=ocean.mesh.surface_get_arrays(0)
	var pos: PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array=arrays[Mesh.ARRAY_INDEX]
	var probe:=Vector3(FLOAT_XZ.x,0.,FLOAT_XZ.y)
	for i in range(0,idx.size(),3):
		var a: Vector3=ocean.transform*pos[idx[i]]
		var b: Vector3=ocean.transform*pos[idx[i+1]]
		var c: Vector3=ocean.transform*pos[idx[i+2]]
		if absf(a.x-probe.x)>5.0 or absf(a.z-probe.z)>5.: continue
		var ws:=Geometry3D.get_triangle_barycentric_coords(Vector3(probe.x,a.y,probe.z),a,b,c)
		if ws.x>=-.00001 and ws.y>=-.00001 and ws.z>=-.00001:
			_tri3=PackedVector2Array([Vector2(a.x,a.z),Vector2(b.x,b.z),Vector2(c.x,c.z)])
			_weights=ws
			return

func _sea_at(t: float) -> float:
	var h:=0.
	for i in 3:
		var a:=_tri3[i]
		h+=_weights[i]*(sin(a.x*.9+a.y*.56+t*1.45)*.09+cos(a.y*1.38-t*1.4)*.065)
	return _base_y+h*_amplitude

func _cap(h: float) -> float:
	var draft:=clampf(h,0.,2.*BALL_R)
	return PI*draft*draft*(BALL_R-draft/3.)

func _reset_float() -> void:
	_old_sea=_sea_at(0.)
	_speed=0.
	_float.position=Vector3(FLOAT_XZ.x,_old_sea+BALL_R-_draft,FLOAT_XZ.y)
	_water.set_shader_parameter("pilot_time",0.)
	_span_painter()

func _physics_process(dt: float) -> void:
	if _water==null or _still or dt<=0.: return
	_elapsed+=dt
	_water.set_shader_parameter("pilot_time",_elapsed)
	var sea:=_sea_at(_elapsed)
	# F_b=rho*g*displaced spherical cap; drag opposes *relative* vertical
	# velocity. Restrained guide removes x/z/rotation, not buoyant response.
	var water_speed: float=(sea-_old_sea)/dt
	var f:=RHO*G*_cap(sea-(_float.position.y-BALL_R))-BALL_M*G
	var drag:=195.*(_speed-water_speed)
	_speed+=(f-drag)*dt/BALL_M
	_float.position.y+=_speed*dt
	_old_sea=sea
	_span_painter()


func _cord_at(a: Vector3,b: Vector3,u: float,sag: float) -> Vector3:
	return a.lerp(b,u)-Vector3.UP*(sag*4.*u*(1.-u))

func _arc(a: Vector3,b: Vector3,sag: float,apply: bool) -> float:
	var arc:=0.
	var prev:=a
	for i in range(1,SPANS+1):
		var end:=_cord_at(a,b,float(i)/SPANS,sag)
		var diff:=end-prev
		var l:=diff.length()
		arc+=l
		if apply:
			var frame:=Basis(Quaternion(Vector3.UP,diff.normalized()))
			_reeve[i-1].transform=Transform3D(frame*Basis.from_scale(Vector3(1.,l,1.)),(prev+end)*.5)
		prev=end
	return arc

func _span_painter() -> void:
	var a:=_fixed_eye
	var b:=_float.position+Vector3.UP*.368
	var lo:=0.
	var hi:=1.25
	for j in 12:
		var mid: float=(lo+hi)*.5
		if _arc(a,b,mid,false)<PAINTER_LENGTH: lo=mid
		else: hi=mid
	_line_length=_arc(a,b,(lo+hi)*.5,true)

# The west line was flaked out, not wound into a second identical spiral.
# Its two broad bights read on the forward deck at the reference eye z=28.5.
func _port_lead() -> void:
	var pts:=PackedVector3Array([Vector3(-2.84,.054,23.65)])
	var shapes: Array=[
		[Vector3(-2.74,.054,24.11),Vector3(-2.04,.054,25.24),Vector3(-1.83,.054,25.25)],
		[Vector3(-1.48,.054,25.41),Vector3(-1.33,.054,25.00),Vector3(-1.57,.054,24.52)],
		[Vector3(-1.89,.054,23.78),Vector3(-2.17,.054,23.13),Vector3(-1.97,.054,22.98)],
		[Vector3(-1.69,.054,22.74),Vector3(-1.39,.054,23.06),Vector3(-1.39,.054,23.44)],
		[Vector3(-1.40,.054,24.04),Vector3(-1.11,.054,24.92),Vector3(-1.33,.054,25.61)],
		[Vector3(-1.52,.054,26.18),Vector3(-3.23,.065,26.465),Vector3(-4.08,.18,26.465)]]
	for c: Array in shapes:
		var start:=pts[-1]
		for j in range(1,10):
			pts.append(start.bezier_interpolate(c[0],c[1],c[2],float(j)/9.))
	for k in range(1,30):
		var t:=float(k)/29.
		var a:=PI*.50+TAU*1.12*t
		pts.append(Vector3(-4.08+cos(a)*.215,.18+.125*t,26.25+sin(a)*.215))
	var start:=pts[-1]
	for k in range(1,12):
		pts.append(start.bezier_interpolate(Vector3(-4.39,.23,26.24),Vector3(-4.52,.049,26.68),Vector3(-4.41,.049,27.26),float(k)/11.))
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_tube(st,pts,.0315,8)
	var lead:=MeshInstance3D.new()
	lead.name="FlakedPortLine"
	lead.mesh=st.commit()
	lead.material_override=_line_mat
	lead.visibility_range_end=39.
	add_child(lead)
	set_meta("port_segments",pts.size()-1)


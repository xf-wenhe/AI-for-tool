extends RefCounted
## 退影室 / The Negative Room. Independent archive space, no campaign index.
## All history belongs to the mission; this view receives one display-only pose
## and never creates a body, target or listener for the projection.
const X := Vector3.RIGHT
const U := Vector3.UP
const Z := Vector3.BACK
const SPOOL := "echo_spool"
const WEST := "echo_west"
const EAST := "echo_east"
const EXIT := "echo_exit"
const LATCH := "paired"
const SPOT := 1.70
const PLACES := [SPOOL,WEST,EAST,EXIT]
const SEPIA := Color("ffb669")
const FROST := Color("94d7e6")
var ghost: Node3D
var ghost_label: Label3D
var _spool: Label3D
var _latch: Label3D
var _status := {}
var _pressed := {}
var _disc: Node3D
var _cache := ""
var _opened := false
var _coat: StandardMaterial3D
var _frame: StandardMaterial3D
var _probes := {}
var _exposed := {}


func zone(feet: Vector3) -> String:
	if absf(feet.y)>0.63 or not feet.is_finite():
		return ""
	for id in PLACES:
		var pad: Vector3 = _probes[id]
		var delta := Vector2(feet.x-pad.x,feet.z-pad.z)
		if delta.length_squared()<=SPOT*SPOT:
			return id
	return ""


func links() -> Array:
	return [
		[[SPOOL,Vector2(0,10)]],
		[[WEST,Vector2(-7,10),Vector2(0,10),Vector2(7,10),EAST]],
		[[Vector2(0,10),Vector2(0,6.31),Vector2(0,2.7),EXIT],LATCH],
		[[Vector2(-7,10),Vector2(-7,12.77)]],
		[[Vector2(7,10),Vector2(7,12.77)]]
	]


func build(w) -> Dictionary:
	_room(w)
	_lantern(w)
	_duet(w)
	w._batch()
	_contact_sheets(w)
	_projection(w)
	_probes = w.probes
	w.location("退影机",Vector3(0,0,10),4.57)
	w.location("西闸  /  晒片",Vector3(-7,0,0),5.16)
	w.location("东闸  /  扫描",Vector3(7,0,0),5.16)
	w.location("出口  /  双闸锁存",Vector3(0,0,-1.07),3.02)
	return {"spawn":Vector3(0,0.041,10),"yaw":PI,"patrol":[]}


func sync(w,state: Dictionary,projection: Dictionary) -> void:
	var phase: String = state.get("phase","idle")
	var source: String = state.get("source","")
	var manual := bool(state.get("manual",false))
	var aid := bool(state.get("assist",false))
	var pressed := bool(state.get("pressed",false))
	_opened = _opened or bool(state.get("gate_open",false))
	var show := not manual and not _opened and bool(projection.get("visible",false))
	var point: Vector3 = projection.get("point",Vector3.ZERO)
	show = show and point.is_finite() and absf(point.x)<11.1 and absf(point.y)<0.71 and point.z>-5.1 and point.z<14.21
	if show:
		ghost.position = point
		# Side-facing negative film must keep both arms visible from either lane.
		ghost.rotation.y = clampf(-point.x*0.121,-0.77,0.77)
	if not show:
		ghost.position = Vector3.ZERO
	ghost.visible = show
	var hint: String = projection.get("label","") if show else ""
	var key := "%s/%s/%d/%d/%d/%d/%s" % [phase,source,int(pressed),int(manual),int(aid),int(_opened),hint]
	if key==_cache:
		return
	_cache = key
	ghost_label.text = hint
	ghost_label.modulate = w.SAFE if pressed else w.WARM
	_coat.albedo_color = Color("9ff4da86") if pressed else Color("9ad5ec72")
	_frame.albedo_color = Color("c4ffdfd1") if pressed else Color("cbe9ffc5")
	var done := []
	if _opened:
		done.assign([SPOOL,WEST,EAST,EXIT,LATCH])
	elif phase in ["play","take","held","retry"]:
		done.append(SPOOL)
		if source in [WEST,EAST] and pressed:
			done.append(source)
	w.sync_state({"completed":done})
	var message := "任选一侧  ·  留影 17 秒"
	if manual:
		message = "机械锁存  ·  无须计时"
	elif aid:
		message = "辅助  ·  终帧保持"
	elif phase=="take":
		message = "留影中  /  走向任一闸"
	elif phase=="retry":
		message = "原侧重放  ·  对侧定格"
	elif phase in ["play","held"]:
		message = "回声压闸中" if pressed else "回放中"
	if _opened:
		message = "已锁存  /  中门已开"
	_spool.text = message
	_disc.visible = phase in ["take","play"] and not manual
	_latch.text = "双闸已锁存  ·  出口" if _opened else "双闸锁存后开启"
	_latch.modulate = w.SAFE if _opened else w.WARM
	for key_id in [WEST,EAST]:
		_exposed[key_id].visible = _opened and key_id==source
		var label: Label3D = _status[key_id]
		_pressed[key_id].visible = _opened or (key_id==source and pressed)
		label.modulate = w.SAFE if _pressed[key_id].visible else w.WARM
		if _opened:
			label.text = "已锁存"
		elif key_id==source:
			label.text = ("机械锁存" if manual else "已压闸") if pressed else ("可重放" if phase=="retry" else "待回声")
		elif source in [WEST,EAST]:
			label.text = "合闸" if pressed else "可定格"
		else:
			label.text = "扣闸" if phase=="take" else "先开退影机"


func _room(w) -> void:
	# Three parallel chambers share the glazed processing trench. Blue
	# etching and brass sockets rise from the mist below both partitions.
	w.slab(-10.5,10.5,7.0,14.0,0,"plank",0.54)
	w.slab(-10.5,-3,-5.0,7.0,0,"oak",0.47)
	w.slab(3,10.5,-5.0,7.0,0,"tile",0.47)
	w.slab(-3,3,-5.0,7.0,0,"grate",0.54)
	w.wall_x(-5,-10.5,10.5,0,7.52,"black")
	w.wall_x(14,-10.5,10.5,0,7.52,"iron")
	w.slab(-10.5,10.5,-5,14,7.88,"black",0.39)
	for side in [-1,1]:
		var x: float = side*3
		var metal := "brass" if side<0 else "rail"
		var tone := "warm" if side<0 else "blue"
		w.wall_z(side*10.5,-5,14,0,7.82,"varnish" if side<0 else "pool")
		# The solid sill has no overhang. Transparent ribs never become an E
		# target, and the eye has a clear view of the matching opposite pad.
		w.wall_z(x,-5,7,0,0.435,metal,0.236)
		w.wall_z(x,-5,7,3.16,4.61,"engine",0.213)
		for z in [-4.93,-2.31,1.52,4.87,6.97]:
			w.beam(Vector3(x,0,z),Vector3(x,7.54,z),0.177,metal)
			w.box(Vector3(x,1.43,z),Vector3(0.211,1.12,0.083),tone)
		var window: MeshInstance3D = w.scenery_mesh(w,"box",Vector3(x,1.81,1.0),Vector3(0.068,2.73,11.91),"blue")
		var glass := StandardMaterial3D.new()
		glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		glass.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		glass.albedo_color = Color("9aced814")
		window.material_override = glass
		window.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		for j in 43:
			var z := -4.833 + j*0.279
			var length := 0.19 + 0.43*pow(sin(j*2.36),2.0)
			w.box(Vector3(x,0.468+length/2,z),Vector3(0.088,length,0.069),metal)
			w.box(Vector3(x,3.083-length/4,z),Vector3(0.088,length/2,0.055),metal)
		w.box(Vector3(x,0.513,1.0),Vector3(0.245,0.08,11.92),tone)
		w.pipe(Vector3(x,6.99,-4.9),Vector3(x,6.99,13.95),0.133,metal)
		w.cable(Vector3(x,6.4,-4.86),Vector3(x,6.4,12.91),1.35,0.052,"rubber")
		w.cable(Vector3(10.49*side,5.89,9.73),Vector3(0,5.89,9.73),0.79,0.052,metal)
		for d in [-1,1]:
			var offset: float = side*7+d*1.11
			w.box(Vector3(offset,0.012,3.49),Vector3(0.075,0.018,9.05),tone)
		w.box(Vector3(3.53*side,0.013,10.01),Vector3(6.91,0.019,0.071),tone)
		for k in 9:
			var z := k*1.04
			if side<0:
				w.hoop(Vector3(-7,0.025,z),U,0.113,0.023,"brass",10)
			else:
				for s in [-1,1]:
					w.box(Vector3(7+s*0.146,0.021,z),Vector3(0.071,0.018,0.27),"rail")
	for z in [-3.83,0.72,6.31,10.89]:
		w.beam(Vector3(-10.5,7.31,z),Vector3(10.5,7.31,z),0.283,"iron")
		for side in [-1,1]:
			w.beam(Vector3(10.5*side,4.46,z),Vector3(7.48*side,7.31,z),0.167,"iron")
	w.gate(LATCH,Vector3(0,0,4),6.0,3.155)
	w.wall_x(4,-3,3,3.11,4.55,"engine")
	w.box(Vector3(0,3.664,4.179),Vector3(5.71,0.739,0.196),"black")
	_latch = w.text3("",Vector3(0,3.667,4.308),0.343)
	w.station(EXIT,"中央出口",Vector3(0,0,-3),0,"paper")
	w.plaque("出  口",Vector3(0,2.53,-3.374),0.405,0,2.05,"engine")
	w.strip(Vector3(0,4.08,-1.48),w.SAFE,3.6,0,3.19,7.66)
	for j in 17:
		var x := (j-8)*0.312
		w.box(Vector3(x,4.534,4.186),Vector3(0.097,0.34 if j<16 else 0.69,0.058),"warm" if j==16 else "paper")
	w.light(Vector3(0,4.02,6.32),w.COOL,2.86,8.53)

func _lantern(w) -> void:
	# The optical lantern is framed by two broad drums. Strips of concertina
	# paper drop from a feed above. A plain sightline to the exit remains.
	var c := Vector3(0,0,12.2)
	w.station(SPOOL,"中央退影机",c,PI,"tape")
	w.box(Vector3(0,1.484,13.211),Vector3(6.24,2.968,1.478),"iron",true)
	for side in [-1,1]:
		var reel: Vector3 = c+X*side*2.179+U*1.688+Z*0.096
		w.pipe(reel+Z*1.57,reel,0.169,"varnish")
		w.pipe(reel+Z*0.08,reel-Z*0.085,1.114,"rubber")
		w.hoop(reel-Z*0.098,Z,1.051,0.073,"brass",28)
		w.hoop(reel-Z*0.109,Z,0.785,0.039,"brass",24)
		w.hoop(reel-Z*0.117,Z,0.382,0.068,"rail",14)
		for i in 6:
			var spoke := Basis(Z,TAU*i/6.0)*X
			w.beam(reel-Z*0.119+spoke*0.337,reel-Z*0.119+spoke*1.047,0.086,"tin")
		w.pipe(reel-Z*0.178,reel-Z*0.107,0.274,"iron")
		w.pipe(reel-Z*0.209,reel-Z*0.178,0.135,"amber")
		w.box(reel-U*0.963,Vector3(1.458,1.39,0.676),"iron",true)
		w._collider(reel,Vector3(2.21,2.24,0.546),Basis.IDENTITY)
		var a := Vector3(side*1.86,6.51,12.64)
		for j in 8:
			var top_angle := Basis(X,(1 if j%2==0 else -1)*0.52)
			w.box(a-U*(0.47*j),Vector3(0.531,0.555,0.024),"paper",false,top_angle)
			for k in [-1,1]:
				w.box(a-U*(0.47*j)+X*k*0.177-Z*0.039,Vector3(0.052,0.097,0.021),"ink",false,top_angle)
	w.box(Vector3(0,2.023,12.347),Vector3(2.281,0.498,0.179),"black")
	_spool = w.text3("",Vector3(0,2.024,12.214),0.157,PI)
	w.plaque("退影室  /  17",Vector3(0,2.69,12.31),0.292,PI,2.934,"varnish")
	w.plaque("东闸  ←",Vector3(4.57,2.423,13.46),0.386,PI,3.26,"engine")
	w.plaque("→  西闸",Vector3(-4.57,2.423,13.46),0.386,PI,3.26,"varnish")
	w.strip(Vector3(0,3.064,11.82),w.WARM,3.81,PI,2.33,6.94)
	_disc = w.rotor(c+U*2.322-Z*0.018,Z,0.87)
	for j in 6:
		var radial := Basis(Z,TAU*j/6.0)*X
		w.scenery_mesh(_disc,"ball",radial*0.108,Vector3(0.052,0.052,0.052),"safe")
	_disc.visible = false


func _duet(w) -> void:
	# West: warm contact printer, clips and developer rolls with blank faces.
	# East: chilled scan plates above a blue array of acoustic radiographs.
	for side in [-1,1]:
		var west: bool = side<0
		var id := WEST if west else EAST
		var title := "西闸" if west else "东闸"
		var finish := "varnish" if west else "engine"
		var p := Vector3(side*7,0,-3)
		var hue := SEPIA if west else FROST
		w.station(id,title+"  /  扣闸",p,0,"valve" if west else "switch")
		w.plaque(title+"   /   "+("晒片" if west else "扫描"),p+Vector3(0,3.14,-0.271),0.39,0,4.71,finish)
		# The side gauge must not overlap the projection's static preview text.
		var display := p+Vector3(side*2.154,2.044,-0.302)
		w.box(display,Vector3(1.88,0.634,0.203),"black")
		_status[id] = w.text3("",display+Z*0.122,0.234)
		_pressed[id] = w.scenery_mesh(w,"box",display-U*0.381+Z*0.125,Vector3(1.83,0.098,0.147),"safe")
		for edge in [-1,1]:
			w.pipe(p+Vector3(edge*1.76,0,-0.26),p+Vector3(edge*1.76,3.4,-0.26),0.073,"iron")
			w.pipe(p+Vector3(edge*1.76,3.4,-0.26),p+Vector3(edge*1.76,3.4,-1.94),0.069,"brass")
		w.strip(p+Vector3(0,3.78,0.29),hue,3.91,0,3.69,8.31)
		w.light(p+Vector3(0,3.7,7.77),hue,3.698,10.81)
		w.light(p+Vector3(0,4.72,13.41),hue,2.23,7.61)
		w.plaque("另一闸  /  转身走横廊",Vector3(side*7,3.87,6.99),0.264,PI,5.09,finish)
		w.beam(Vector3(side*4.67,4.04,7.11),Vector3(side*4.67,7.31,7.11),0.055,finish)
		w.beam(Vector3(side*9.33,4.04,7.11),Vector3(side*9.33,7.31,7.11),0.055,finish)
		w.hoop(Vector3(side*7,0.013,-1.07),U,0.957,0.037,finish,22)
		w.hoop(Vector3(side*7,0.017,-1.07),U,0.872,0.016,"amber" if west else "blue",22)
		for i in 8:
			var a := Basis(U,TAU*i/8.0)*X
			w.pipe(Vector3(side*7,0.033,-1.07)+a*0.86,Vector3(side*7,0.032,-1.07)+a*0.971,0.043,finish)
	for j in 4:
		var c := Vector3(-10.11,2.95,-2.55+j*4.17)
		w.pipe(c-X*0.26,c,1.744,"black")
		for radius in [1.68,1.51,0.787]:
			w.hoop(c+X*0.034,X,radius,0.063,"brass",22)
		for i in 7:
			var axis := Basis(X,i*TAU/7.0+0.29*j)*U
			w.pipe(c+X*0.092+axis*0.161,c+X*0.095+axis*1.625,0.06,"rust")
		w.pipe(c+X*0.049,c+X*0.254,0.284,"varnish")
	for side in [0,1]:
		var base := Vector3(-9.01+side*0.61,4.83+side*0.67,-4.6)
		w.pipe(base,base+Z*17.83,0.027,"brass")
		for j in 14:
			var spot := base+Z*(0.49+j*1.26)
			w.box(spot,Vector3(0.113,0.21,0.081),"rail")
			w.box(spot-U*0.524,Vector3(0.036,0.953,0.716),"paper")
			w.box(spot-U*0.489+X*0.026,Vector3(0.031,0.719,0.543),"ink")
			if j==6 and side==0:
				w.ball(spot-U*0.406+X*0.065,Vector3(0.045,0.275,0.241),"bleach")
				w.ball(spot-U*0.709+X*0.065,Vector3(0.051,0.353,0.418),"bleach")
	for i in 9:
		var panel := Vector3(10.271,2.91,-3.8+i*1.928)
		w.box(panel,Vector3(0.21,4.91,1.842),"iron")
		w.box(panel-X*0.134,Vector3(0.114,4.639,1.561),"ink")
		for j in 18:
			var h := 0.089+1.037*absf(sin(j*0.683+i*1.559)*sin(j*1.789-i*1.21))
			var slot := panel-X*0.212+U*(j-8.5)*0.209
			w.box(slot,Vector3(0.058,0.067,h),"blue" if i!=3 else "paper")
		w.box(panel-X*0.203+U*2.261,Vector3(0.058,0.05,1.36),"rail")
	for j in 7:
		var sample := Vector3(5.61+j*0.67,2.73,-4.794)
		w.pipe(sample-U*1.841,sample+U*2.84,0.135,"tin")
		w.pipe(sample+U*(1.28+sin(float(j))*0.72),sample+U*2.13,0.149,"blue")

func _projection(w) -> void:
	ghost = Node3D.new()
	ghost.name = "Negative"
	w.add_child(ghost)
	ghost.visible = false
	_coat = _glass(Color("9ad5ec72"))
	_frame = _glass(Color("cbe9ffc5"))
	# A slotted faceless outline made of exposed frames, never a pursuer.
	# It stands clear of every station's collision layer and every input ray.
	for step in 18:
		var y := 0.061+step*0.091
		if step<8:
			for side in [-1,1]:
				_shape(w,Vector3(side*0.157,y,0),Vector3(0.182,0.053,0.233),step==0)
		else:
			var width := 0.423+sin((step-8)/9.0*PI)*0.198
			_shape(w,Vector3(0,y,0),Vector3(width,0.055,0.343),step%5==0)
			if step<=15:
				for side in [-1,1]:
					_shape(w,Vector3(side*0.389,y+0.062,0),Vector3(0.119,0.045,0.17),step%6==0)
	_shape(w,Vector3(0,1.675,0),Vector3(0.343,0.339,0.339),true,"ball")
	_shape(w,Vector3(0,1.529,0),Vector3(0.472,0.023,0.341),true)
	w._batch(ghost)
	for item in ghost.get_children():
		var piece := item as MultiMeshInstance3D
		if piece!=null:
			piece.material_override = _frame if piece.material_override==w.material("pearl") else _coat
			piece.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			piece.visibility_range_begin = 1.25
	ghost_label = w.text3("",Vector3(0,2.096,0),0.172)
	w.remove_child(ghost_label)
	ghost.add_child(ghost_label)
	ghost_label.billboard=BaseMaterial3D.BILLBOARD_ENABLED
	ghost_label.visibility_range_begin=1.5


func _glass(tone: Color) -> StandardMaterial3D:
	var ink := StandardMaterial3D.new()
	ink.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ink.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	ink.albedo_color = tone
	return ink


func _shape(w,p: Vector3,size: Vector3,rim: bool,shape := "box") -> void:
	w._piece(shape,"pearl" if rim else "blue",p,size,Basis.IDENTITY)

func _contact_sheets(w) -> void:
	# Two contact prints remain blank until both latches meet. Their final
	# image is drawn from authored shapes only, including in mechanical mode.
	for sign in [-1,1]:
		var id := WEST if sign<0 else EAST
		var p := Vector3(1.865*sign,1.76,-4.61)
		var metal := "brass" if sign<0 else "rail"
		w.box(p,Vector3(1.74,2.54,0.147),metal)
		w.box(p+Z*0.086,Vector3(1.53,2.33,0.108),"paper")
		w.box(p+Z*0.154,Vector3(1.378,2.119,0.039),"ink")
		for j in 8:
			for d in [-1,1]:
				w.box(p+Z*0.166+X*0.733*d+U*(j-3.5)*0.282,Vector3(0.051,0.075,0.041),"black")
		w.plaque("西  /  底片" if sign<0 else "东  /  底片",p+U*1.577,0.204,0,1.66,metal)
		w._batch()
		var card := Node3D.new()
		w.add_child(card)
		_exposed[id]=card
		card.visible=false
		var offset: float = 0.0 if sign<0 else 0.372
		var image: Vector3 = p+X*offset+Z*0.181
		w.ball(image+U*0.34,Vector3(0.453,0.551,0.029),"bleach")
		w.ball(image-U*0.222,Vector3(0.888,0.914,0.032),"bleach")
		w.box(image-U*0.732,Vector3(0.652,0.566,0.039),"paper")
		if sign<0:
			w.box(image-U*0.111+Z*0.025,Vector3(0.82,0.097,0.014),"varnish")
			w.beam(image+U*0.104+Z*0.029,image-U*0.682+Z*0.029,0.018,"rubber")
		else:
			w.box(image+U*0.365+Z*0.014,Vector3(0.312,0.104,0.016),"ink")
			w.box(p+X*0.424+Z*0.239,Vector3(0.536,2.106,0.018),"black")
			w.box(p-X*0.169+Z*0.237,Vector3(0.139,2.062,0.018),"iron")
		w._batch(card)


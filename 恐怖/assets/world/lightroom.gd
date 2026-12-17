extends Node3D
## Leave-the-light-on room. Only room props and four native stations live
## here. No user profile, reset, input, UI, timers or player motion. Local
## coordinates use +X to screen right and -Z from the lamp to the wall.
const Glass := preload("res://scripts/lightroom_glass.gd")
const ACTIONS := ["light_plate_0","light_plate_1","light_plate_2","light_handle"]
const LABELS := ["转动灯片","转动中片","转动门片","握住门把"]
const LAMP := Vector3(-1.62,2.08,4.83)
const WALL := Vector3(-1.62,2.08,-5.62)
const SPAWN := Vector3(2.25,0.04,6.28)
const GLASS_Z := [2.65,.40,-1.85]
const VIEW := Vector3(3.29,.015,-1.42)
const GATE := Vector3(.90,1.42,-5.41)
const REACH := 2.52
const WIDTH := .604
const MARKS := [10,11,3,4,23,24]
const MOSS := "284050"
const INK := "101b26"
const BRONZE := "997753"
const IVORY := "e2ce9f"
const RUST := "733e32"
const KEYCAP := "f4dfad"
const OFF := "142739"
const UP := Vector3.UP
const RIGHT := Vector3.RIGHT
const Z := Vector3.BACK
var _host
var _swatches := {}
var _style_key := -1
var jambs: Array[Node3D]=[]
var brass: Array[MeshInstance3D]=[]
var smudges: Array[Node3D]=[]
var arms: Array[Node3D]=[]
var index_card: Label3D
var threshold: Label3D
var font := SystemFont.new()
var pivots: Array[Node3D]=[]
var pointers: Array[Node3D]=[]
var dials: Array[Label3D]=[]
var pixels: Array[MeshInstance3D]=[]
var soles: Array[Node3D]=[]
var pairs: Array[Array]=[]
var sleepers: Array[Node3D]=[]
var doors: Array[Node3D]=[]
var _materials := {}
var _single := BoxMesh.new()
var _round := CylinderMesh.new()


func build(world,work: Glass) -> Dictionary:
	if _host!=null or not is_inside_tree() or world==null or work==null:
		return {}
	_host=world
	name="RoomOfBorrowedShoes"
	world.prepare_kit()
	world.chapter=0
	_swatches={
		INK:world.material("black"), MOSS:world.material("iron"),
		BRONZE:world.material("brass"), RUST:world.material("oxblood"),
		"5d483a":world.material("plank"),"8e7052":world.material("oak"),
		"39413e":world.material("rubber"),"43534e":world.material("rock"),
	}
	font.font_names=PackedStringArray(["Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC","SimHei"])
	font.font_weight=600
	font.fallbacks=[preload("res://assets/core/NotoSansCJKsc-Regular.otf")]
	_single.size=Vector3.ONE
	_round.height=1.0
	_round.radial_segments=20
	_round.rings=1
	_lighting()
	_walls()
	_table()
	_screen()
	_empty_coat()
	world.location("留灯房 · 鞋底的海",Vector3(1.,1.,1.),13.)
	sync(work,{})
	return world._result({"spawn":SPAWN,"yaw":0.0,"patrol":[]},{"title":"留灯房 · 鞋底的海"})


func _material(tone:String,glow:=false) -> Material:
	if not glow and _swatches.has(tone):
		return _swatches[tone]
	var key := tone+str(glow)
	if _materials.has(key):
		return _materials[key]
	var skin := StandardMaterial3D.new()
	skin.albedo_color=Color(tone)
	skin.roughness=.78
	if glow:
		skin.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	if tone==BRONZE:
		skin.metallic=.48
		skin.roughness=.42
	_materials[key]=skin
	return skin


func _part(parent:Node3D,at:Vector3,extent:Vector3,tone:String,luminous:=false,turn:=Basis.IDENTITY,cylinder:=false) -> MeshInstance3D:
	var prop := MeshInstance3D.new()
	prop.mesh=_round if cylinder else _single
	prop.transform=Transform3D(turn.scaled_local(extent),at)
	prop.material_override=_material(tone,luminous)
	if luminous:
		prop.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(prop)
	return prop


func _solid(parent:Node3D,at:Vector3,extent:Vector3,layer:=1) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position=at
	body.collision_layer=layer
	body.collision_mask=0
	var box := BoxShape3D.new()
	box.size=extent
	var node := CollisionShape3D.new()
	node.shape=box
	body.add_child(node)
	parent.add_child(body)
	return body


func _access(index:int,p:Vector3,extent:Vector3,probe:Vector3) -> void:
	var tap := Area3D.new()
	tap.name=ACTIONS[index]
	tap.collision_layer=2
	tap.collision_mask=0
	tap.monitoring=false
	tap.set_meta("id",ACTIONS[index])
	tap.set_meta("label",LABELS[index])
	tap.position=p
	var hit := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size=extent
	hit.shape=shape
	tap.add_child(hit)
	add_child(tap)
	_host.stations[ACTIONS[index]]=tap
	_host.targets[ACTIONS[index]]=p
	_host.probes[ACTIONS[index]]=probe


func _label(words:String,p:Vector3,cap:float,yaw:=0.,tone:=KEYCAP) -> Label3D:
	var note := Label3D.new()
	note.font=font
	note.text=words
	note.font_size=52
	note.pixel_size=cap/52.
	note.modulate=Color(tone)
	note.outline_size=5
	note.outline_modulate=Color(INK)
	note.rotation.y=yaw
	note.position=p
	note.double_sided=false
	add_child(note)
	return note


func _bulb(p:Vector3,colour:String,strength:float,radius:float) -> void:
	var light := OmniLight3D.new()
	light.position=p
	light.light_color=Color(colour)
	light.light_energy=strength
	light.omni_range=radius
	add_child(light)


func _lighting() -> void:
	var env := Environment.new()
	env.background_mode=Environment.BG_COLOR
	env.background_color=Color("0d1c30")
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color("80a6c3")
	env.ambient_light_energy=.29
	env.fog_enabled=true
	env.fog_light_color=Color("173044")
	env.fog_density=.013
	var room := WorldEnvironment.new()
	room.environment=env
	add_child(room)
	_bulb(Vector3(-1.52,2.11,4.29),"ffbc73",4.2,6.3)
	_bulb(Vector3(1.87,3.72,-3.77),"febc7c",3.31,5.38)
	_bulb(Vector3(1.97,3.74,3.41),"548ad8",3.27,6.4)
	_bulb(Vector3(-4.61,3.15,-2.64),"749ced",1.85,6.)
	_bulb(Vector3(4.88,1.65,1.84),"72c2ef",1.35,4.35)


func _walls() -> void:
	var deck := Vector3(12.4,.24,14.4)
	_solid(self,Vector3(0,-.12,1),deck)
	_part(self,Vector3(0,-.12,1),deck,INK)
	_part(self,Vector3(0,4.96,1),deck,INK)
	for i in 20:
		_part(self,Vector3(-5.7+i*.6,-.01,1),Vector3(.585,.027,14),"43534e" if i%3==0 else "39413e")
	for side: float in [-1.,1.]:
		var p := Vector3(side*6.1,2.4,1)
		_solid(self,p,Vector3(.2,4.8,14.2))
		_part(self,p,Vector3(.2,4.8,14.2),MOSS)
		_part(self,p-RIGHT*side*.12-UP*1.66,Vector3(.05,1.47,14.),INK)
		var edge := Vector3(0,2.4,1+side*7.11)
		_solid(self,edge,Vector3(12.2,4.8,.22))
		_part(self,edge,Vector3(12.2,4.8,.22),"344344")
		for k in 5:
			_part(self,Vector3(side*5.9,2.38,-5.+k*3.),Vector3(.22,4.8,.15),INK)
		for y in [1.52,3.8,4.1]:
			_part(self,Vector3(side*5.79,y,1),Vector3(.075,14.,.075),BRONZE,false,Basis(RIGHT,PI*.5),true)
	for z in [-4.3,-1.18,2.11,5.6]:
		_part(self,Vector3(0,4.53,z),Vector3(12.,.24,.21),INK)
		_part(self,Vector3(2,4.26,z),Vector3(1.88,.16,.29),INK)
		_part(self,Vector3(2,4.16,z),Vector3(1.66,.031,.181),"ffc992" if z<0 else "95c8eb",true)
	for side in [-1.,1.]:
		_part(self,Vector3(2.25+side*.42,.012,1.23),Vector3(.036,.01,11.64),"648396")
	for z: float in GLASS_Z:
		_part(self,Vector3(1.44,.014,z),Vector3(.87,.012,.062),"a2cede",true)
		for side: float in [-1.,1.]:
			_part(self,Vector3(1.19,.014,z+side*.102),Vector3(.37,.012,.06),"a2cede",true,Basis(UP,-side*.56))
	# Brass shoe outline: the marked standing point sees all 25 apertures.
	for s: float in [-1.,1.]:
		var left := VIEW+Vector3(s*.125,.004,-s*.125)
		for sign_: float in [-1.,1.]:
			var edge := left+Vector3(.05*sign_,0.,-.05*sign_)
			_part(self,edge,Vector3(.021,.009,.347),KEYCAP,true,Basis(UP,PI*.25))
			var cap := left+Vector3(.118*sign_,0.,.118*sign_)
			_part(self,cap,Vector3(.162,.009,.02),KEYCAP,true,Basis(UP,PI*.25))
		_part(self,left+Vector3(.052,0.,.052),Vector3(.147,.009,.016),KEYCAP,true,Basis(UP,PI*.25))
	# Deep lockers along the wall, without an invisible passage behind them.
	_solid(self,Vector3(5.5,1.35,1.27),Vector3(.93,2.7,9.36))
	for n in 9:
		var p := Vector3(5.5,1.34,-2.83+n*1.02)
		_part(self,p,Vector3(.94,2.68,1.),INK)
		_part(self,p-RIGHT*.49,Vector3(.061,2.51,.922),"294455" if n!=6 else RUST)
		for h in range(4):
			_part(self,p-RIGHT*.533+UP*(.66+.071*h),Vector3(.02,.032,.61),INK)
		_part(self,p-RIGHT*.555-Z*.31,Vector3(.105,.23,.064),BRONZE)
		_label("%02d"%(n+1),p-RIGHT*.54+UP*.31,.122,-PI*.5)
	_label("北堤    /    留灯房",Vector3(1.79,3.57,7.89),.31,PI)
	_label("湿鞋只放门外",Vector3(1.79,2.96,7.89),.194,PI)
	_label("下班的人带走影子",Vector3(-5.75,2.43,1),.21,PI*.5)
	_label("三片都透光，门上才有脚印",Vector3(-5.74,2.06,1),.151,PI*.5,"afd7eb")
	_label("核影位  /  站在铜鞋印上看门",Vector3(4.91,2.27,-1.50),.146,-PI*.5)


func _table() -> void:
	var top := Vector3(-1.4,.86,1.29)
	_solid(self,Vector3(-1.23,1.05,1.29),Vector3(3.94,2.1,8.48))
	_part(self,top,Vector3(3.59,.164,8.48),"5d483a")
	_part(self,top+UP*.093,Vector3(3.42,.035,8.38),"8e7052")
	for c in [-1.,1.]:
		for z in [-2.39,1.29,4.98]:
			_part(self,top+Vector3(c*1.6,-.444,z-1.29),Vector3(.14,.85,.14),INK)
	_part(self,LAMP+Z*.278,Vector3(.72,.65,.41),INK)
	_part(self,LAMP-UP*.63+Z*.184,Vector3(.14,1.2,.14),BRONZE)
	_part(self,LAMP+Z*.17,Vector3(.66,.21,.66),BRONZE,false,Basis(RIGHT,PI*.5),true)
	_part(self,LAMP+Z*.029,Vector3(.37,.05,.37),KEYCAP,true,Basis(RIGHT,PI*.5),true)
	for n in 3:
		var p := Vector3(LAMP.x,LAMP.y,GLASS_Z[n])
		var pitch := WIDTH*(LAMP.z-p.z)/(LAMP.z-WALL.z)
		var span := 5*pitch+.046
		var carrier := Node3D.new()
		carrier.position=p
		add_child(carrier)
		pivots.append(carrier)
		# Stand ends immediately below the clear grid. It cannot cast a
		# second, unreported shadow through one of the transparent cells.
		var base := p.y-span*.5
		_part(self,Vector3(LAMP.x,(base+1.)*.5,p.z),Vector3(.079,base-1.,.077),BRONZE)
		_part(self,Vector3(LAMP.x,1.,p.z),Vector3(.87,.1,.37),INK)
		for sign_: float in [-1.,1.]:
			_part(carrier,UP*sign_*span*.5,Vector3(span+.04,.045,.046),BRONZE)
			_part(carrier,RIGHT*sign_*span*.5,Vector3(.045,span,.046),BRONZE)
		_part(carrier,UP*(span*.5+.019),Vector3(.079,.057,.061),KEYCAP,true)
		for i in 25:
			if Glass.SHEETS[n][i/5][i%5]!="#":
				continue
			var point := Vector3(i%5-2,2-i/5,0)*pitch
			var size := Vector3(pitch*.99,pitch*.99,.019)
			_part(carrier,point,size,"263733")
			_solid(carrier,point,size,4<<n)
		_knob(n,p.z)


func _knob(n:int,z:float) -> void:
	var p := Vector3(.669,1.48,z)
	_part(self,p-UP*.033,Vector3(.38,1.22,1.05),INK)
	_part(self,p+RIGHT*.193,Vector3(.052,1.12,.97),MOSS)
	_part(self,p+Vector3(.277,-.104,0),Vector3(.58,.103,.58),BRONZE,false,Basis(Z,PI*.5),true)
	var crank := Node3D.new()
	add_child(crank)
	crank.position=p+Vector3(.348,-.105,0)
	pointers.append(crank)
	for i in 4:
		_part(crank,Vector3.ZERO,Vector3(.05,.55,.045),INK,false,Basis(RIGHT,i*PI*.25))
	_part(crank,UP*.225,Vector3(.061,.098,.048),KEYCAP,true)
	_part(crank,Vector3.ZERO,Vector3(.072,.12,.12),IVORY)
	_dial(n,p)
	# Keep the sensing face behind the closest possible eye position; being
	# pressed against the bench cannot put the camera inside the hit box.
	# The solid rear plate prevents selecting a front handle through the
	# wood even if a camera ray originates exactly on the bench boundary.
	_solid(self,p+RIGHT*.097,Vector3(.046,1.46,1.26))
	_access(n,p+RIGHT*.235,Vector3(.204,1.48,1.28),Vector3(SPAWN.x,.035,z))


func _dial(n:int,p:Vector3) -> void:
	# Bring the enamel strip in front of the steel casing. Sharing its row
	# keeps BOTH the wheel name and the live readings below the HUD compass.
	var plate := p+Vector3(.184,.326,0.)
	_part(self,plate,Vector3(.121,.234,1.94),INK)
	_part(self,plate+Vector3(.064,0.,.54),Vector3(.009,.176,.009),BRONZE)
	_label(Glass.NAMES[n],plate+Vector3(.074,0.,.746),.146,PI*.5,"b5e8ff")
	dials.append(_label("",plate+Vector3(.074,0.,-.192),.13,PI*.5))


func _screen() -> void:
	# Board and recess are physical. The outward handle is still the closest ray.
	_solid(self,Vector3(-1.62,2.,-5.772),Vector3(3.79,4.,.58))
	_solid(self,Vector3(.91,1.25,-5.72),Vector3(.79,2.5,.46))
	_solid(self,Vector3(3.48,1.52,-5.755),Vector3(3.88,3.04,.38))
	_solid(self,Vector3(4.18,1.5,-5.339),Vector3(1.56,3.,.417))
	_part(self,WALL-Z*.191,Vector3(3.72,3.65,.19),INK)
	for s: float in [-1.,1.]:
		_part(self,WALL+Vector3(0,s*1.73,-.06),Vector3(3.57,.11,.12),BRONZE)
		_part(self,WALL+Vector3(s*1.73,0,-.06),Vector3(.11,3.57,.12),BRONZE)
	# Face the inlet sign toward the brass shoe marks. Its middle still
	# lines up with the existing two rivets on the third row.
	var inlet:=WALL+Vector3(-1.664,0.,.078)
	var face:=Basis(UP,.4)
	_part(self,inlet,Vector3(.302,.746,.021),INK,false,face)
	_label("入\n口",inlet+face.z*.026,.264,.4)
	# Put both exits on the outer rail. A face-on inspection of the handle
	# no longer superimposes the action prompt on the lower exit.
	for sign_ in [-1.,1.]:
		var anchor:=WALL+Vector3(1.75,sign_*WIDTH*2,.109)
		_part(self,anchor,Vector3(.338,.717,.041),INK)
		_label("岸\n门" if sign_>0 else "衣\n柜",anchor+Z*.036,.244)
	_label("留灯房   /   交班前核对鞋印",WALL+UP*2.03,.19)
	for i in 25:
		var p := cell(i)
		pixels.append(_part(self,p-Z*.042,Vector3(WIDTH-.045,WIDTH-.045,.074),OFF,true))
		var shoe := Node3D.new()
		shoe.position=p
		add_child(shoe)
		soles.append(shoe)
		_part(shoe,UP*.071,Vector3(.175,.204,.026),INK)
		_part(shoe,UP*-.121,Vector3(.138,.108,.026),INK)
		for k in 3:
			_part(shoe,UP*(.026+k*.048)+Z*.016,Vector3(.121,.014,.012),BRONZE)
		if MARKS.has(i):
			_part(self,p+Vector3(.197,.19,.046),Vector3(.097,.056,.097),BRONZE,false,Basis(RIGHT,PI*.5),true)
			brass.append(_part(self,p+Vector3(.197,.19,.083),Vector3(.051,.017,.051),KEYCAP,true,Basis(RIGHT,PI*.5),true))
		for j in Glass.around(i,33554431):
			if j>i:
				var size := Vector3(.181,.071,.023) if j==i+1 else Vector3(.071,.181,.023)
				pairs.append([i,j,_part(self,(cell(j)+p)*.5+Z*.007,size,KEYCAP,true)])
	_part(self,GATE-Z*.13,Vector3(.75,.81,.18),MOSS)
	_part(self,GATE,Vector3(.45,.087,.139),BRONZE)
	# The verb belongs to the player's native, remappable action prompt.
	# Engrave only the current destination above the lever.
	threshold=_label("",GATE+UP*.305,.129)
	_access(3,GATE,Vector3(.82,1.25,.26),Vector3(GATE.x,.035,-4.04))
	# Two empty recesses behind the possible destinations.
	for side in [-1.,1.]:
		var shutter := Node3D.new()
		add_child(shutter)
		doors.append(shutter)
		shutter.position=Vector3(2.42 if side<0 else 4.41,1.57,-5.79)
		_part(shutter,Vector3.ZERO,Vector3(1.71,3.14,.187),MOSS)
		_part(shutter,Vector3(-.62,0,.117),Vector3(.13,.31,.112),BRONZE)
		_label("岸门" if side<0 else "衣柜",shutter.position+UP*1.82+Z*.119,.18)
		for edge in [-.89,.89]:
			_part(self,shutter.position+RIGHT*edge+Z*.1,Vector3(.073,3.18,.09),INK)
		var light := Node3D.new()
		add_child(light)
		light.position=shutter.position-UP*1.537+Z*.102
		jambs.append(light)
		_part(light,Vector3.ZERO,Vector3(1.67,.042,.11),KEYCAP,true)
		for k in 7:
			_part(light,Vector3(-.61+k*.198,.235,.066),Vector3(.023,.041+k*.012,.012),KEYCAP,true)


func _empty_coat() -> void:
	for i in 4:
		var sleeper := Node3D.new()
		add_child(sleeper)
		sleepers.append(sleeper)
		var x := 3.47+i*.20
		sleeper.position=Vector3(x,.03,-3.32+i*.92)
		_part(sleeper,UP*.263,Vector3(.263,.476,.315),INK)
		_part(sleeper,UP*.092+Z*.166,Vector3(.29,.167,.5),MOSS)
		_part(sleeper,UP*.502,Vector3(.296,.052,.339),BRONZE)
	# One coat, no owner. A change of the light changes which boot is wet.
	var hook := Vector3(4.18,3.19,-5.304)
	_part(self,hook,Vector3(.73,.04,.134),BRONZE)
	_part(self,hook-UP*.19,Vector3(.041,.38,.065),BRONZE)
	var chest := Vector3(4.18,1.92,-5.436)
	_part(self,chest,Vector3(.84,1.70,.272),"4c422e")
	for side in [-1.,1.]:
		var fold := Basis(Z,-side*.070)
		_part(self,chest+Vector3(.221*side,.006,.158),Vector3(.40,1.69,.10),"706048",false,fold)
		_part(self,chest+Vector3(.225*side,.70,.20),Vector3(.41,.119,.066),"867054",false,Basis(Z,side*.53))
		_part(self,chest+Vector3(.218*side,-.607,.204),Vector3(.393,.041,.043),BRONZE)
		var arm := Node3D.new()
		add_child(arm)
		arm.position=chest+Vector3(.425*side,.69,.01)
		arms.append(arm)
		_part(arm,-UP*.578,Vector3(.243,1.17,.23),"76634a")
		_part(arm,-UP*1.14,Vector3(.26,.098,.244),"977858")
		_part(arm,-UP*1.20,Vector3(.19,.021,.18),INK)
	for n in 5:
		_part(self,chest+Vector3(0,.41-.19*n,.232),Vector3(.055,.041,.035),BRONZE)
	_part(self,chest+Vector3(.206,.34,.22),Vector3(.197,.152,.025),INK)
	index_card=_label("07",chest+Vector3(.206,.35,.242),.084)
	for n in 2:
		var residue := Node3D.new()
		add_child(residue)
		residue.position=Vector3(3.36,.019,-2.91)
		smudges.append(residue)
		for k in 4:
			var point := Vector3((1 if n else -1)*(.15+k*.231),0.,-.24-.542*k)
			point.x+=.069 if k%2 else -.069
			var pitch := Basis(UP,-.45 if n else .45)
			_part(residue,point,Vector3(.122,.009,.132),"476979",false,pitch)
			_part(residue,point+pitch.z*.139,Vector3(.102,.009,.085),"476979",false,pitch)


func cell(i:int) -> Vector3:
	return WALL+Vector3(i%5-2,2-i/5,0)*WIDTH


func sync(work:Glass,options:Dictionary) -> void:
	if _host==null or work==null:
		return
	var strong := bool(options.get("high_contrast",false))
	var still := bool(options.get("reduced_motion",false))
	var key := int(work.turns[0])+4*int(work.turns[1])+16*int(work.turns[2])
	key+=64*int(strong)+128*int(still)+256*int(not work.result.is_empty())
	if key==_style_key:
		return
	_style_key=key
	var state := work.projection()
	for n in 3:
		pivots[n].rotation.z=-work.turns[n]*PI*.5
		pointers[n].rotation.x=-work.turns[n]*PI*.5
		dials[n].text=Glass.marks(Glass.pins(work.sheet(n)))
		dials[n].modulate=Color.WHITE if strong else Color(KEYCAP)
	var on := "f5ffff" if strong else KEYCAP
	var unlit := "07101a" if strong else OFF
	for i in 25:
		var lit: bool = bool(state.light&(1<<i))
		pixels[i].material_override=_material(on if lit else unlit,true)
		soles[i].visible=lit
	for pair in pairs:
		pair[2].visible=soles[pair[0]].visible and soles[pair[1]].visible
	for pin in brass:
		pin.material_override=_material(on,true)
	for k in sleepers.size():
		sleepers[k].visible=(k==0) or (k==1 and not state.pins[0]) or (k==2 and state.pins[0] and state.path.is_empty()) or (k==3 and not state.path.is_empty())
	for k in 2:
		var active:bool=state.path==Glass.SIDES[k+1]
		jambs[k].visible=active
		smudges[k].visible=active
		doors[k].visible=work.result!=Glass.SIDES[k+1]
		# No timer, movement or flashing. Reduced motion leaves the coat at rest.
		var lift := .60 if k==0 and not still and state.path=="coat" else .17
		arms[k].rotation.z=(-1 if k==0 else 1)*lift
	index_card.text="07" if state.path!="coat" else "林岚"
	threshold.text="未接通" if state.path.is_empty() else ("去岸门" if state.path=="shore" else "去衣柜")

extends RefCounted
## 空工牌 · local metalwork, mounted on the existing scenery. A plate has
## no task/navigation identity. Only the player's ordinary, short-range ray
## can see the thin inspection surface. The campaign owns every decision.
const Model := preload("res://scripts/field_case_model.gd")
const STOPS := [
	[["badge_hook",Vector3(11.81,0,9.24),-PI/2,"吊场 · 铁钩","待归钩"]],
	[["badge_cuff",Vector3(-13.55,0,-2.72),0.0,"横廊 · 旧腕带","临班留影"]],
	[["badge_rim",Vector3(46.84,0,-5.35),-PI/2,"井栏 · 双层拓纸","双层拓纸"]],
	[["badge_die",Vector3(34.84,6.6,2),-PI/2,"高架 · 验印窗","验印窗"]],
	[["badge_left",Vector3(3,31,8.73),PI,"压印台 · 左盖","左盖"],
	 ["badge_press",Vector3(0,31,8.73),PI,"压印台 · 中盖","压印台"],
	 ["badge_right",Vector3(-3,31,8.73),PI,"压印台 · 右盖","右盖"]]
]
const OPEN := ["左轮 · 转缺口","中杆 · 试印","右柄 · 翻面"]
const PRINTED := ["左槽 · 留位","中杆 · 落印","右槽 · 退牌"]
const V := Vector3.BACK
const CREAM := Color("f9e7bd")
const INK := Color("311e1a")
const RUSSET := Color("802c1c")

var _chapter: int
var _mounts := {}
var _labels := {}
var _groups := {}
var _pending := {}
var _projection := {}


func _init(w) -> void:
	_chapter = w.chapter
	if _chapter == 4:
		_bench(w)
	for site in STOPS[_chapter]:
		var node := _mount(w,site)
		_frame(w,node)
		match _chapter:
			0: _hook(node)
			1: _portrait(node)
			2: _rubbing(node)
			3: _die(node)
			4: _press(node)
	_finish(w)
	sync({})


func _mount(w, site: Array) -> Node3D:
	var id: String = site[0]
	var node := Node3D.new()
	node.name = "Case_"+id
	node.transform = Transform3D(Basis(Vector3.UP,site[2]),site[1]+Vector3.UP*1.35)
	node.set_meta("id",id)
	node.set_meta("label",site[3])
	w.add_child(node)
	_mounts[id] = node
	var area := Area3D.new()
	area.name = id
	area.collision_layer = 4
	area.collision_mask = 0
	area.monitoring = false
	area.monitorable = false
	node.add_child(area)
	var volume := BoxShape3D.new()
	volume.size = Vector3(1.04,1.02,.12)
	var skin := CollisionShape3D.new()
	skin.shape = volume
	area.add_child(skin)
	# Printed ink, not billboards; mounted text still obeys lighting and depth.
	_letter(w,node,id+"-top",.403,.090,CREAM)
	_letter(w,node,id+"-low",-.403,.079,CREAM)
	return node


func _letter(w, node: Node3D, id: String, y: float, size: float, pigment: Color,
		x := 0.0, z := .011) -> void:
	var ink: Label3D = w.text3("",Vector3(x,y,z),size,0.0,pigment)
	ink.reparent(node,false)
	ink.name = "Ink_"+id
	ink.shaded = true
	ink.outline_size = 0
	ink.visibility_range_end = 5.5
	_labels[id] = ink


func _frame(w,node: Node3D) -> void:
	# Fixed parts join the chapter's regular architecture batches. Brackets
	# clamp the two rails, or fit against the wall; no new blocking bodies.
	var p := node.position
	var basis := node.basis
	w.box(p-basis.z*.056,Vector3(.992,.966,.075),"iron",false,basis)
	w.box(p-basis.z*.008,Vector3(.924,.907,.02),"black",false,basis)
	for side in [-1,1]:
		var rib : Vector3 = p+basis.x*(side*.473)
		w.box(rib-basis.z*.016,Vector3(.036,.966,.071),"brass",false,basis)
		w.box(p+basis.y*(side*.476),Vector3(.918,.026,.045),"brass",false,basis)
		w.box(p+basis.y*(side*.341),Vector3(.902,.012,.014),"brass",false,basis)
		w.box(p+basis.x*(side*.351)-basis.z*.108,Vector3(.063,.898,.098),"iron",false,basis)
		for corner in [-1,1]:
			var bolt : Vector3 = rib+basis.y*(.403*corner)
			w.pipe(bolt+basis.z*.019,bolt+basis.z*.034,.022,"rail")


func _bench(w) -> void:
	# One long copper compositor's rail, rather than three free-floating
	# controls. South wall: the operator's LEFT is positive world X.
	for y in [31.79,32.91]:
		w.box(Vector3(0,y,8.79),Vector3(7.43,.085,.129),"varnish")
		w.box(Vector3(0,y,8.714),Vector3(7.43,.022,.023),"brass")
	for sign_x in [-1,1]:
		for y in [32.25,32.45]:
			w.pipe(Vector3(sign_x*.475,y,8.771),Vector3(sign_x*2.53,y,8.771),.031,"brass")
			for j in 4:
				var x: float = sign_x*(.8+j*.47)
				w.pipe(Vector3(x-.038,y,8.771),Vector3(x+.038,y,8.771),.046,"iron")
		for x in [1.53,3.58]:
			w.box(Vector3(sign_x*x,32.35,8.805),Vector3(.073,1.08,.06),"iron")


func _group(node: Node3D, key: String, at := Vector3.ZERO) -> Node3D:
	var group := Node3D.new()
	group.name = key
	group.position = at
	node.add_child(group)
	_groups[key] = group
	return group


# Changes are small, discrete mechanical poses. Batch each rigid moving
# assembly separately; no per-frame work, timer, shader pulse or tween.
func _mark(group: Node3D, key: String, x: float, y: float, z: float,
		width: float, height: float, depth: float, turn := 0.0, disc := false) -> void:
	if not _pending.has(group):
		_pending[group] = {}
	var parts: Dictionary = _pending[group]
	var code := ("pipe:" if disc else "box:")+key
	if not parts.has(code):
		parts[code] = []
	var axes := Basis(V,turn)
	var size := Vector3(width,height,depth)
	if disc:
		axes *= Basis(Vector3.RIGHT,PI/2)
		size = Vector3(width,depth,height)
	parts[code].append(Transform3D(axes*Basis.from_scale(size),Vector3(x,y,z)))


func _finish(w) -> void:
	for group in _pending:
		for code in _pending[group]:
			var pair: PackedStringArray = code.split(":")
			var poses: Array = _pending[group][code]
			var buffer := MultiMesh.new()
			buffer.transform_format = MultiMesh.TRANSFORM_3D
			buffer.mesh = w._primitive(pair[0])
			buffer.instance_count = poses.size()
			for i in poses.size():
				buffer.set_instance_transform(i,poses[i])
			var part := MultiMeshInstance3D.new()
			part.multimesh = buffer
			part.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			part.material_override = w.material(pair[1])
			part.visibility_range_end = 22.0
			group.add_child(part)
	_pending.clear()
	if _chapter == 2:
		_letter(w,_groups["Lifted"],"rubbing",.052,.068,RUSSET,-.197,.037)
	elif _chapter == 3:
		_letter(w,_groups["Inside"],"eject",-.19,.071,RUSSET,-.187,.04)
	elif _chapter == 4:
		_letter(w,_groups["Receipt"],"carbon",-.198,.104,RUSSET,0,.048)


func _loop(node: Node3D, x: float, y: float) -> void:
	_mark(node,"paper",x-.025,y,.036,.018,.137,.013,-.19)
	_mark(node,"paper",x+.025,y,.036,.018,.137,.013,.19)
	for j in 3:
		_mark(node,"oak",x,y-.04+j*.023,.046,.086,.012,.011,.08)


func _tag(node: Node3D, key: String, x: float, y: float, z: float, radius: float) -> void:
	# Actual cutout in the upper edge, with a diagonal clipping the corner.
	_mark(node,key,x,y-radius*.16,z,1.68*radius,radius*1.47,.012)
	for side in [-1,1]:
		_mark(node,key,x+side*.5*radius,y+radius*.733,z,.68*radius,.319*radius,.012)
	_mark(node,"black",x+.718*radius,y-.83*radius,z+.009,
		radius*.486,radius*.167,.005,PI/4)


func _hand(node: Node3D, key: String, x: float, y: float, k: float) -> void:
	_mark(node,key,x,y,.036,k*.16,k*.126,.006,-.081,true)
	for i in 4:
		var h: float = k*[.091,.131,.12,.084][i]
		_mark(node,key,x+k*(i-1.5)*.041,y+k*.038+h*.5,.036,.028*k,h,.006,.119*(1.5-i),true)
	_mark(node,key,x-.082*k,y+.036*k,.036,.04*k,.103*k,.006,.748,true)


func _hook(node: Node3D) -> void:
	var yoke := _group(node,"Yoke",Vector3(0,.18,0))
	_mark(yoke,"rail",0,0,.025,.167,.167,.033,0,true)
	_mark(yoke,"rubber",0,-.19,.028,.086,.381,.028)
	_mark(yoke,"rail",0,-.173,.045,.045,.38,.017)
	_mark(yoke,"rail",.069,-.332,.045,.136,.053,.017,.36)
	_mark(yoke,"rail",.134,-.28,.045,.052,.114,.017,-.21)
	_mark(yoke,"iron",0,0,.046,.085,.085,.022,0,true)
	var trace := _group(node,"Trace")
	_tag(trace,"chalk",.063,-.061,.015,.198)
	_loop(trace,.063,.147)
	for i in 4:
		_mark(trace,"rust",-.011+i*.058,-.141,.03,.044,.017,.004)


func _portrait(node: Node3D) -> void:
	var band := _group(node,"Strap")
	for row in [0,1]:
		var y : float = .069-row*.143
		_mark(band,"chalk",0,y,.045,.798,.124,.014)
		_mark(band,"oxblood",-.21,y,.055,.22,.082,.006)
		_mark(band,"brass",-.35,y,.055,.061,.126,.009)
		for i in 7:
			_mark(band,"iron",-.061+i*.062,y,.055,.031,.031,.007,0,true)
	var photo := _group(node,"Photo")
	_mark(photo,"paper",0,.094,.009,.668,.421,.011)
	_mark(photo,"iron",0,.106,.016,.629,.361,.004)
	for i in 3:
		var x := (i-1)*.195
		_mark(photo,"black",x,.026,.023,.167,.167,.008,0,true)
		_mark(photo,"black",x,.152,.023,.117,.15,.008,0,true)
		_mark(photo,"varnish",x,.211,.028,.14,.047,.006)
		_mark(photo,"chalk",x-.031,.072,.031,.012,.086,.005,.49)
		_mark(photo,"chalk",x+.031,.072,.031,.012,.086,.005,-.49)
		_tag(photo,"paper",x,.014,.039,.046)


func _rubbing(node: Node3D) -> void:
	var folded := _group(node,"Folded")
	for i in 2:
		_mark(folded,"paper" if i == 0 else "bleach",-.023+i*.034,0,.014+i*.013,.431,.511,.01,.113-i*.139)
	_mark(folded,"brass",0,.254,.04,.188,.09,.022)
	_mark(folded,"iron",0,.248,.052,.104,.018,.009)
	var spread := _group(node,"Lifted")
	for sign_x in [-1,1]:
		var x: float = .197*sign_x
		_mark(spread,"paper" if sign_x<0 else "bleach",x,0,.016,.358,.52,.011)
		_mark(spread,"brass",x,.25,.026,.106,.068,.01)
		for y in [-.18,.182]:
			_mark(spread,"varnish",x,y,.025,.297,.007,.003)
	for y in [-.054,.122]:
		for x in [-.313,-.281]:
			_mark(spread,"rust",x,y,.03,.023,.023,.005,0,true)


func _die(node: Node3D) -> void:
	var lid := _group(node,"Window")
	_mark(lid,"engine",0,.032,.013,.702,.457,.018)
	for i in 4:
		_mark(lid,"black",-.075,-.054+i*.056,.033,.444,.017,.019)
	_mark(lid,"brass",.251,.012,.031,.046,.274,.027)
	var seal := _group(node,"Seal")
	_mark(seal,"paper",0,-.279,.037,.684,.043,.01)
	_mark(seal,"oxblood",.267,-.279,.047,.091,.086,.011,0,true)
	var inside := _group(node,"Inside")
	_mark(inside,"iron",.174,.022,.016,.339,.423,.016)
	_hand(inside,"rust",.182,-.026,1.22)
	_mark(inside,"rubber",-.184,.172,.012,.316,.122,.016)
	for x in [-.258,-.113]:
		_mark(inside,"brass",x,.063,.028,.08,.164,.029)
		_mark(inside,"paper",x,-.024,.04,.061,.044,.012,.176)
	_mark(inside,"bleach",-.187,-.169,.022,.27,.153,.014,-.067)


func _press(node: Node3D) -> void:
	var id: String = node.get_meta("id")
	var cover := _group(node,id+"_cover")
	_mark(cover,"engine",0,0,.016,.817,.581,.019)
	for i in 9:
		_mark(cover,"iron",-.35+i*.087,0,.028,.027,.508,.01)
	_mark(cover,"brass",0,-.118,.044,.413,.058,.029)
	_mark(cover,"black",0,.052,.037,.237,.201,.009)
	_tag(cover,"brass",0,.055,.048,.084)
	var mechanics := _group(node,id+"_work")
	if id == Model.LEFT:
		_wheel(mechanics)
	elif id == Model.RIGHT:
		_flipper(mechanics)
	else:
		_pressbed(mechanics)
	if id != Model.PRESS:
		_slot(node,id == Model.LEFT)


func _wheel(node: Node3D) -> void:
	_mark(node,"iron",0,0,.018,.541,.541,.022,0,true)
	for i in 16:
		var t := i*PI/8
		_mark(node,"paper",-.255*sin(t),.255*cos(t),.032,.014,.067 if i%4==0 else .031,.008,t)
	var dial := _group(node,"Dial")
	_mark(dial,"brass",0,0,.031,.346,.346,.018,0,true)
	_mark(dial,"black",0,0,.043,.219,.219,.009,0,true)
	_mark(dial,"paper",0,-.138,.049,.057,.157,.009)
	_mark(dial,"rubber",0,-.196,.052,.029,.049,.006)
	_mark(dial,"rail",0,0,.047,.099,.099,.014,0,true)


func _flipper(node: Node3D) -> void:
	_mark(node,"iron",0,0,.014,.137,.541,.018)
	for sign_x in [-1,1]:
		_mark(node,"paper",sign_x*.086,0,.024,.009,.523,.005)
		_mark(node,"chalk",sign_x*.186,.205,.024,.05,.05,.008,0,true)
	var lever := _group(node,"Lever")
	_mark(lever,"brass",0,0,.033,.056,.367,.015)
	_mark(lever,"rail",0,0,.048,.131,.131,.016,0,true)
	_mark(lever,"oxblood",0,-.192,.048,.391,.093,.021)
	for s in [-1,1]:
		_mark(lever,"brass",.18*s,-.192,.048,.035,.111,.023)


func _pressbed(node: Node3D) -> void:
	_mark(node,"paper",0,-.079,.01,.492,.438,.008)
	_loop(_group(node,"ClampCord"),0,.226)
	var plate := _group(node,"Plate")
	_tag(plate,"brass",0,0,.023,.166)
	var pins := _group(plate,"Pins")
	for x in [-.058,.058]:
		_mark(pins,"rail",x,0,.042,.046,.046,.022,0,true)
	var bar := _group(node,"Bar")
	_mark(bar,"iron",.327,.025,.021,.047,.438,.023)
	_mark(bar,"oxblood",.327,.196,.046,.148,.069,.027)
	var receipt := _group(node,"Receipt")
	_mark(receipt,"bleach",0,-.148,.017,.537,.318,.018)
	_mark(receipt,"oxblood",0,-.091,.031,.475,.009,.005)
	var imprint := _group(receipt,"Imprint")
	_mark(imprint,"paper",0,.136,.015,.323,.262,.011)
	_hand(imprint,"rust",0,.09,1.0)
	_tag(_group(receipt,"Returned"),"brass",-.334,.048,.026,.092)


func _slot(node: Node3D, keep: bool) -> void:
	var slot := _group(node,"LeftSlot" if keep else "RightSlot")
	_mark(slot,"iron",0,0,.015,.508,.568,.022)
	_mark(slot,"black",0,0,.03,.392,.453,.008)
	if keep:
		_loop(slot,0,.192)
		_tag(_group(slot,"Hanging"),"brass",0,-.018,.041,.176)
	else:
		_mark(slot,"paper",0,-.115,.038,.427,.119,.008)
		_mark(slot,"rubber",0,-.115,.047,.351,.063,.01)
		# After withdrawal only a dark relief comes up through the metal.
		_tag(_group(slot,"Relief"),"tin",0,.08,.04,.119)


func sync(state: Dictionary) -> void:
	var model := Model.new()
	model.restore(_chapter,state)
	var view: Dictionary = model.project()
	if view == _projection:
		return
	_projection = view
	for i in STOPS[_chapter].size():
		var site: Array = STOPS[_chapter][i]
		var id: String = site[0]
		var caption: String = site[3]
		var title: String = site[4]
		var lower := ""
		if _chapter == 4:
			var printed: bool = view.phase == "printed"
			if view.phase != "idle":
				caption = PRINTED[i] if printed else OPEN[i]
				title = caption.get_slice(" · ",0)
				if printed:
					lower = ["留位",Model.NAMES[view.stamp],"退牌"][i]
				else:
					lower = ["缺口在"+Model.DIRECTIONS[view.edge],"试印","凸钉朝纸" if view.paper else "凸钉朝外"][i]
			_groups[id+"_cover"].visible = view.phase == "idle"
			_groups[id+"_work"].visible = view.phase == "setting" or (printed and id == Model.PRESS)
		else:
			var checked: bool = id in view.seen
			lower = _observe(checked)
		if not view.available:
			caption = "旧印 · 只读"
			lower = "只读"
		_mounts[id].set_meta("label",caption)
		_labels[id+"-top"].text = title
		_labels[id+"-low"].text = lower
	if _chapter == 4:
		_impression(view)


func _observe(checked: bool) -> String:
	match _chapter:
		0:
			_groups.Yoke.rotation.z = -1.32 if checked else .0
			_groups.Trace.visible = checked
			return "见到人再摘" if checked else "替班"
		1:
			_groups.Strap.position.y = -.191 if checked else .0
			_groups.Photo.visible = checked
			return "等我" if checked else "腕带"
		2:
			_groups.Folded.visible = not checked
			_groups.Lifted.visible = checked
			_labels.rubbing.text = "已归\n已归" if checked else ""
			return "相隔十七分" if checked else "勿折"
		3:
			_groups.Window.visible = not checked
			_groups.Inside.visible = checked
			_labels.eject.text = "已归" if checked else ""
			return "封条未断" if checked else "封"
	return ""


func _impression(view: Dictionary) -> void:
	# Positive quarter-turns would point down -> right; labels use the
	# operator's down -> left -> up -> right order. The card starts upside down.
	_groups.Dial.rotation.z = -view.edge*PI/2
	_groups.Plate.rotation.z = PI-view.edge*PI/2
	_groups.Pins.visible = not view.paper
	_groups.Lever.rotation.z = PI if view.paper else 0.0
	var printed: bool = view.phase == "printed"
	_groups.LeftSlot.visible = printed
	_groups.RightSlot.visible = printed
	# The delivered sheet must clear the cord, even after taking the tag back.
	_groups.ClampCord.position.x = -.24 if printed else 0.0
	_groups.Plate.visible = not printed
	_groups.Receipt.visible = printed
	_groups.Imprint.visible = printed and view.whole
	_groups.Hanging.visible = printed and view.stamp == "keep"
	_groups.Relief.visible = printed and view.stamp == "retire"
	_groups.Returned.visible = printed and view.stamp == ""
	_labels.carbon.text = "林岚已归" if printed else ""
	_groups.Bar.position.y = -.077 if printed else 0.0

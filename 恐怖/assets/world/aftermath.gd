extends RefCounted
## Reversible, purely visual consequences. Every branch is a projection of a
## mission snapshot, never a new save variable, physics body or asserted ending.
## A cold reload can jump directly to any result without replaying a cutscene.
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK

var layers := {}
var _chapter: int
var _monitor: Label3D
var _optics: Array = []


func _init(w) -> void:
	_chapter = w.chapter
	match _chapter:
		1:
			_isolation(w)
		3:
			_recorder(w,Vector3(5.87,1.78,-43.77),0.0)
		4:
			_recorder(w,Vector3(4.8,32.64,-16.78),0.0)
			_lighthouse(w)
	sync({})


func _layer(w, id: String) -> Node3D:
	var node := Node3D.new()
	node.name = "Echo_" + id
	node.visible = false
	w.add_child(node)
	layers[id] = node
	return node


func _select(ids: Array) -> void:
	for id in layers:
		layers[id].visible = id in ids


func sync(state: Dictionary) -> void:
	match _chapter:
		1:
			var rescued := bool(state.get("rescued",false))
			_select(["departed" if rescued else "occupied"])
		3:
			var pressure := int(state.get("pressure",0))
			var route := "pending"
			if pressure > 7:
				route = "overload"
			elif pressure == 7:
				route = "dry" if bool(state.get("cooled",false)) else "wet"
			_select([route])
			_monitor.text = {
				"pending":"预演  /  等待七格",
				"overload":"预演  /  过压中止",
				"dry":"冷却  /  可保留原件",
				"wet":"直排  /  水将淹过纸带"
			}[route]
			_monitor.modulate = Color("92ead0") if route=="dry" else Color("ffb869")
		4:
			var route: String = state.get("route","")
			var condition := "pending"
			if route == "cooled":
				condition = "dry"
			elif route == "direct":
				condition = "wet"
			var mode: String = state.get("channel","")
			var lens: bool = state.get("completed",[]).has("tower_lens")
			for part in _optics:
				part.visible = lens and (mode.is_empty() or mode == "air")
			var occupancy := "witness" if bool(state.get("rescued",false)) else "missing"
			_select([condition, occupancy, mode])
			_monitor.text = {"pending":"未接收", "wet":"主泵直排  /  只剩针孔", "dry":"冷却留存  /  原件完整"}[condition]
			_monitor.modulate = Color("ffb869") if condition=="wet" else Color("92ead0")


func _isolation(w) -> void:
	# The medic-only exit is behind the original observation bars. Never make
	# an optional transfer look like an unlocked player door on the corridor.
	var berth := Vector3(-24.8,0,-12.3)
	var chamber := Vector3(-26.47,1.59,-16.53)
	w.box(chamber,Vector3(0.18,2.88,2.64),"iron")
	for sign_z in [-1,1]:
		w.box(chamber+Z*sign_z*1.29+X*0.12,Vector3(0.165,2.93,0.12),"brass")
	w.plaque("单人转运舱   07",chamber+U*1.68+X*0.19,0.25,PI/2,3.23,"engine")
	w._batch()

	var before := _layer(w,"occupied")
	# A huddled raincoat above a wool blanket. The hood catches the flashlight;
	# its opening is turned down toward both gloved hands.
	w.ball(berth+U*0.901+Z*0.413,Vector3(0.91,0.41,1.43),"cloth")
	w.box(berth+U*0.85+Z*0.42,Vector3(1.49,0.111,1.52),"cloth")
	w.ball(berth+U*1.296-Z*0.225,Vector3(0.584,0.894,0.69),"safety")
	w.ball(berth+U*1.564-Z*0.213,Vector3(0.563,0.36,0.84),"safety")
	w.ball(berth+U*1.796-Z*0.207+X*0.098,Vector3(0.523,0.625,0.538),"safety")
	w.ball(berth+U*1.809-Z*0.149+X*0.235,Vector3(0.316,0.379,0.375),"rubber")
	w.ball(berth+U*1.935-Z*0.151+X*0.242,Vector3(0.396,0.139,0.486),"safety")
	for side in [-1,1]:
		var elbow: Vector3 = berth+U*1.241+X*0.144+Z*(side*0.35-0.228)
		w.pipe(elbow,elbow+U*0.292-X*0.171,0.115,"safety")
		w.pipe(elbow,berth+U*1.298+X*0.39-Z*0.23,0.095,"safety")
		w.pipe(elbow+U*0.123-X*0.076,elbow+U*0.184-X*0.107,0.122,"bleach")
	w.ball(berth+U*1.324+X*0.399-Z*0.22,Vector3(0.201,0.154,0.264),"rubber")
	w.box(chamber+X*0.103,Vector3(0.087,2.71,2.31),"tin")
	for i in 11:
		w.box(chamber+X*0.176+U*(i*0.232-1.16),Vector3(0.068,0.055,2.33),"iron")
	w.box(chamber+X*0.253+U*0.671,Vector3(0.038,0.084,0.921),"red")
	w._batch(before)

	var after := _layer(w,"departed")
	# Same cot, same rails. The wet seat and folded blanket replace the body.
	for j in 3:
		w.box(berth+U*(0.88+j*0.076)+Z*0.864,Vector3(1.25,0.076,0.548),"cloth")
	w.box(berth+U*1.086+Z*0.876,Vector3(0.131,0.04,0.554),"bleach")
	w.ball(berth+U*0.827-Z*0.23,Vector3(0.587,0.023,0.546),"tin")
	w.box(chamber+X*0.13,Vector3(0.081,2.73,2.34),"ink")
	for side in [-1,1]:
		w.box(chamber+X*0.185+Z*side*1.059,Vector3(0.048,2.47,0.092),"safe")
		w.box(chamber+X*0.197+Z*side*0.88,Vector3(0.082,1.86,0.073),"rail")
	w.box(chamber+X*0.216+U*0.932,Vector3(0.036,0.088,1.74),"safe")
	var confirm: Label3D = w.text3("已送出  07",chamber+X*0.23,0.238,PI/2,w.SAFE)
	confirm.reparent(after,true)
	_footprints(w,Vector3(-24.62,0,-14.01),Vector3(-26.21,0,-16.53),5)
	_footprints(w,Vector3(-1.41,0,-26.43),Vector3(-1.91,0,-33.71),12)
	w._batch(after)


func _footprints(w,a: Vector3,b: Vector3,count: int) -> void:
	var frame := Basis.looking_at((b-a).normalized(),U)
	for j in count:
		var sign_x := 1 if j%2==0 else -1
		var p := a.lerp(b,float(j)/count)+frame.x*sign_x*0.128
		var axes := frame*Basis(U,-sign_x*0.134)
		w.box(p+U*0.009+axes.z*0.086,Vector3(0.094,0.011,0.076),"rubber",false,axes)
		for rib in 5:
			var width := 0.113-absf(2-rib)*0.012
			w.box(p+U*0.009-axes.z*(0.017+rib*0.028),Vector3(width,0.011,0.018),"rubber",false,axes)


func _recorder(w,p: Vector3,yaw: float) -> void:
	# North drain shows a reversible projection. The tower receives a facsimile
	# only after leaving the pump chapter. Nothing here commits an ending.
	var frame := Basis(U,yaw)
	var across := frame.x
	var face := frame.z
	w.box(p,Vector3(3.13,2.14,0.116),"iron",false,frame)
	w.box(p+face*0.076,Vector3(2.93,1.93,0.073),"rubber",false,frame)
	for side in [-1,1]:
		var axis: Vector3 = p+across*side*1.047+U*0.124
		w.pipe(axis+face*0.104,axis+face*0.169,0.324,"tin")
		w.pipe(axis+face*0.168,axis+face*0.198,0.118,"rubber")
		w.hoop(axis+face*0.177,face,0.231,0.033,"brass",16)
		w.box(p+U*0.509+across*side*0.813+face*0.162,Vector3(0.113,0.159,0.039),"rail",false,frame)
	var title := "防潮柜    /    排水预演" if _chapter==3 else "防潮柜    /    远端回传"
	w.text3(title,p+U*0.769+face*0.161,0.175,yaw)
	_monitor = w.text3("",p-U*0.747+face*0.166,0.169,yaw,w.SAFE)
	w._batch()

	for key: String in ["pending","overload","dry","wet"]:
		var stage := _layer(w,key)
		if key=="pending" or key=="overload":
			for i in 7:
				var pin: Vector3 = p+across*(0.157*(i-3))+face*0.144
				w.box(pin,Vector3(0.091,0.189,0.029),"red" if key=="overload" else "iron",false,frame)
			w._batch(stage)
			continue
		var dry := key=="dry"
		var paper := "paper" if dry else "tile"
		for j in 11:
			var offset := (j-5)*0.133
			var height := 0.33 if dry else 0.334-0.63*(1.0-absf(float(j-5)/5.0))
			var strip := p+face*0.168+across*offset+U*height
			w.box(strip,Vector3(0.134,0.394,0.025),paper,false,frame)
			if j>1 and j<9:
				w.pipe(strip+face*0.009,strip+face*0.023,0.026,"rubber")
			for k in 3:
				if dry:
					w.box(strip+face*0.021+U*(k*0.031-0.141),Vector3(0.091-0.011*(j%3),0.015,0.01),"varnish",false,frame)
				elif (j*2+k)%4==0:
					w.box(strip+face*0.019-across*0.044-U*0.118,Vector3(0.023,0.131,0.018),"pool",false,frame)
		if not dry:
			for j in 18:
				w.box(p+face*0.21+across*(j-8.5)*0.151-U*(0.143+0.022*sin(j*1.764)),
					Vector3(0.153,0.044,0.014),"blue",false,frame)
		else:
			for side in [-1,1]:
				w.box(p+face*0.159+across*0.43*side-U*0.31,Vector3(0.51,0.059,0.038),"safe",false,frame)
		w._batch(stage)


func _lighthouse(w) -> void:
	_optics = w.signal_optics
	# The three selector windows are visible before the final climb; the tower
	# repeats their physical shape at architectural scale on the roof.
	var local := Vector3(8.518,34.11,-6.49)
	var roof := Vector3(0,37.2,0)
	w.box(local,Vector3(0.104,0.671,3.41),"rubber")
	w.box(Vector3(-4.72,32.52,-16.77),Vector3(3.44,2.37,0.095),"engine")
	w.text3("撤离舱   /   名册",Vector3(-4.72,33.39,-16.68),0.202)
	for j in 7:
		w.box(Vector3(-6.01+j*0.422,32.64,-16.668),Vector3(0.323,0.551,0.056),"paper" if j<6 else "black")
		w.text3("%02d" % (j+1),Vector3(-6.01+j*0.422,32.66,-16.601),0.122)
	w._batch()
	for rescued in [false,true]:
		var rack := _layer(w,"witness" if rescued else "missing")
		var note := "07  /  独立撤离廊" if rescued else "07  /  未应答"
		var tone: Color = w.SAFE if rescued else w.DANGER
		var entry: Label3D = w.text3(note,Vector3(-4.72,31.85,-16.641),0.197,0.0,tone)
		entry.reparent(rack,true)
		w.box(Vector3(-3.48,32.196,-16.636),Vector3(0.311,0.069,0.069),"safe" if rescued else "red")
		w._batch(rack)
	for mode: String in ["seal","air","proof"]:
		var stage := _layer(w,mode)
		if mode == "air":
			for i in 18:
				var volume := 0.063+0.379*absf(sin(i*0.615))
				w.box(local-X*0.093+Z*(i-8.5)*0.171,Vector3(0.05,volume,0.087),"warm")
			# Six outward resonators, warm beacon visible through the open louvres.
			for i in 6:
				var frame := Basis(U,TAU*i/6.0)
				var stem := roof+frame.z*3.83+U*2.167
				w.pipe(stem-frame.z*0.42,stem+frame.z*0.41,0.264,"iron")
				for j in 5:
					var neck := stem+frame.z*(0.4+j*0.109)
					w.pipe(neck,neck+frame.z*0.116,0.289+j*0.094,"brass")
				w.pipe(stem+frame.z*0.954,stem+frame.z*0.968,0.574,"warm")
		else:
			# A solid shell occludes the physical beacon in non-voice presets.
			for i in 12:
				var frame := Basis(U,(i+0.5)*TAU/12.0)
				var ring := roof+frame.z*4.46+U*4.12
				w.box(ring,Vector3(2.405,5.53,0.119),"iron" if mode=="seal" else "engine",false,frame)
				if mode=="seal":
					for sign_x in [-1,1]:
						w.beam(ring+frame.z*0.113+frame.x*sign_x*1.07-U*2.55,
							ring+frame.z*0.113-frame.x*sign_x*1.07+U*2.55,0.116,"brass")
					w.box(ring+frame.z*0.205,Vector3(0.76,0.117,0.106),"red",false,frame)
				else:
					for j in 7:
						var point := ring+frame.z*0.146+U*(j-3)*0.625
						w.box(point,Vector3(1.49,0.356,0.111),"rubber",false,frame)
						w.box(point+frame.x*0.112*((j*5)%7-3)+frame.z*0.084,
							Vector3(0.366,0.208,0.077),"safe",false,frame)
			if mode=="seal":
				for side in [-1,1]:
					w.beam(local-X*0.096-U*0.219+Z*side*1.34,local-X*0.096+U*0.219-Z*side*1.34,0.07,"red")
			else:
				for j in 7:
					var code := local+Z*(j-3)*0.389
					w.box(code-X*0.078,Vector3(0.062,0.497,0.285),"paper")
					w.box(code-X*0.117+U*((j*3)%7-3)*0.041,Vector3(0.021,0.099,0.112),"safe")
			var signal_light: OmniLight3D = w.light(roof+Z*5.32+U*3.78,w.SAFE if mode=="proof" else w.DANGER,4.68,16.0)
			signal_light.reparent(stage,true)
		w._batch(stage)


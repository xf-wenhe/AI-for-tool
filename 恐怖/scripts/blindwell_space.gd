extends RefCounted
## Blind Well / two galleries either side of a vertical listening shaft.
## All wiring panels sit well outside the closing envelope of their gates.
const R := preload("res://scripts/blindwell_circuit.gd")
const Guide := preload("res://assets/world/course.gd")
const Dress := preload("res://scripts/blindwell_world_art.gd")
const U := Vector3.UP
const X := Vector3.RIGHT
const Z := Vector3.BACK
const HEIGHT := 5.4
const RUN := 9.5
const START := Vector3(0,HEIGHT+.044,15.5)
const LOCATIONS := [Vector3(-3.2,HEIGHT,8.55),Vector3(3.2,HEIGHT,8.55),
	Vector3(-RUN,0,-16.45),Vector3(RUN,0,-16.45)]
const DESKS := [Vector3(0,HEIGHT,8.55),Vector3(0,0,-16.45)]
const ENDS := [Vector3(-4,0,-25),Vector3(4,0,-25)]
const SIDES := [-1.,1.]
const LATIN := ["A","B","C","D"]
var shadow: Node3D
var labels := {}
var diagrams: Array[Label3D] = []
var warnings: Array[Label3D] = []
var tracks := []
var lights := {}
var _lift: Tween
var _last := -1
var _probes := {}


func build(w, spec: Dictionary) -> Dictionary:
	if w == null or w._body != null:
		return {}
	w.name = "BlindWell"
	w.chapter = 3 # cool, enclosed environment only; no campaign topology
	w.prepare_kit()
	w._climate()
	_shell(w)
	_bay(w)
	_stations(w)
	_walls(w)
	Dress.dress(w)
	w._batch()
	_tracks(w)
	_listener(w)
	_probes=w.probes
	w.course=Guide.new(-1,w.targets,w.probes,links())
	w.location("井口  /  收线台", START, 7.)
	w.location("井底  /  回流厅", Vector3(0,0,-12), 7.)
	var level := {"spawn":START,"yaw":0.0,"patrol":[]}
	return w._result(level,spec)


func links() -> Array:
	var north := Vector3(0,0,-12)
	var south := Vector3(0,HEIGHT,12.4)
	var paths := [[[R.INDEX,south,Vector3(0,HEIGHT,15.5)]],[[R.TRACE,north]]]
	for i in 2:
		var side: float=SIDES[i]
		var at := RUN*side
		var upper := Vector3(at,HEIGHT,12.4)
		var lower := Vector3(at,0,-12)
		var plug := Vector3(3.2*side,HEIGHT,12.4)
		var branch := Vector3(side*4,0,-12)
		var gate := Vector3(at,HEIGHT,9)
		var crest := Vector3(at,HEIGHT,8)
		var mouth := Vector3(side*4,0,-15.65)
		var inside := Vector3(side*4,0,-18.36)
		paths.append_array([
			[[south,plug,upper,gate]], [[plug,R.CONTROLS[i]]],
			[[gate,crest],R.WEST if i==0 else R.EAST],
			[[crest,Vector3(at,HEIGHT*.5,0),Vector3(at,0,-8),lower]],
			[[north,branch,lower,R.CONTROLS[2+i]]],
			[[branch,mouth]],[[mouth,inside],R.BELL if i==0 else R.INK],
			[[inside,R.TERMINALS[i]]]
		])
	return paths


func near(id: String, feet: Vector3) -> bool:
	if not _probes.has(id) or not feet.is_finite():
		return false
	var delta: Vector3=feet-_probes[id]
	# Reach is 3.3 m from the eye to a 1.23 m-wide desk. This second test
	# rejects stale focus across elevations, without requiring a pressure pad.
	return absf(delta.y)<.73 and absf(delta.x)<3.96 and delta.z>=-2.24 and delta.z<1.81


func _shell(w) -> void:
	w.slab(-12,12,8,18,HEIGHT,"plank",.43)
	w.slab(-12,12,-17,-8,0,"grate",.47)
	w.slab(-7.4,7.4,-26,-17,0,"tile",.49)
	w.slab(-12,12,-17,18,11.8,"black",.39)
	w.slab(-7.4,7.4,-26,-17,5.3,"iron",.34)
	w.wall_x(18,-12,12,HEIGHT,6.4,"iron")
	w.wall_x(-26,-7.4,7.4,0,5.3,"varnish")
	w.wall_z(0,-26,-17,0,5.3,"stone")
	w.wall_x(-17,-12,-6,0,5.3,"pool")
	w.wall_x(-17,-2,2,0,5.3,"pool")
	w.wall_x(-17,6,12,0,5.3,"pool")
	w.wall_x(-17,-12,12,5.3,6.5,"rock")
	w.wall_x(8,-12,12,-9.,14.0,"rock")
	w.wall_x(-8,-12,12,-9.,8.55,"rock")
	w.rail(Vector3(-7.3,HEIGHT,8.055),Vector3(7.3,HEIGHT,8.055),"brass")
	w.rail(Vector3(-7.3,0,-8.055),Vector3(7.3,0,-8.055),"rail")
	for side in SIDES:
		w.wall_z(side*7.4,-26,-17,0,5.3,"iron")
		w.wall_z(side*12,-17,18,-9.,20.8,"stone")
		w.wall_x(-17,side*4-2,side*4+2,3.36,1.94,"iron")
		var a := Vector3(side*RUN,HEIGHT,8)
		var b := Vector3(side*RUN,0,-8)
		w.ramp(a,b,4.4,"grate",true)
		w.gate(R.WEST if side<0 else R.EAST,a+Z*.4,4.77,3.22)
		w.gate(R.BELL if side<0 else R.INK,Vector3(side*4,0,-17),4.07,3.36)
		for sign_x in [-1.,1.]:
			w.box(a+X*sign_x*2.31+U*1.65+Z*.4,Vector3(.16,3.3,.32),"iron")
			w.box(Vector3(side*4+sign_x*2,1.68,-16.87),Vector3(.18,3.36,.39),"brass")
		w.box(a+Z*.4+U*3.3,Vector3(4.86,.18,.45),"rail")
		w.box(a+Z*.4+U*3.83,Vector3(4.75,.92,.22),"iron")
		# Direction strips follow the same axis as the floor; no hidden steps.
		for j in 10:
			var at := a.lerp(b,(j+.5)*.1)+U*.035
			for k in [-1.,1.]:
				w.beam(at+X*(1.58*k),at+X*(1.81*k),.039,"amber")
		w.location("西坡  /  C" if side<0 else "东坡  /  D",a.lerp(b,.5),5.5)
		w.location("西室  /  六声" if side<0 else "东室  /  代班",Vector3(side*4,0,-22),4.6)


func _bay(w) -> void:
	w.sea(Vector3(0,-7.22,0),Vector2(23.9,15.93),.24)
	for i in 4:
		w.hoop(Vector3(0,-7.29+i*1.65,0),U,6.2-i*.56,.135,"iron" if i%2 else "brass",26)
	w.light(Vector3(0,-3,0),w.COOL,3.7,9.)
	w.light(Vector3(-2,6.45,4.5),w.WARM,3.2,10.)
	w.light(Vector3(2,3.4,-4.8),w.COOL,3.5,10.)
	w.strip(Vector3(0,10.48,13.8),w.WARM,4.,0,3.4,12.)
	w.strip(Vector3(0,4.44,-10.8),w.COOL,4.,0,3.2,11.)
	for side in SIDES:
		var hue: Color = w.WARM if side<0 else w.COOL
		w.strip(Vector3(side*4,4.25,-22),hue,2.6,0,3.7,8.)
		w.strip(Vector3(side*9.5,9.7,12.6),w.COOL,2.5,0,2.6,8.6)
		w.strip(Vector3(side*9.5,4.43,-12.5),w.WARM,2.25,0,2.9,9.4)
		w.strip(Vector3(side*10.92,6.61,.44),hue,2.1,PI/2,2.75,9.5)


func _stations(w) -> void:
	for k in 4:
		var id: String=R.CONTROLS[k]
		var p: Vector3=LOCATIONS[k]
		w.station(id,R.PLATES[k],p,0,["tape","radio","valve","valve"][k])
		w.box(p+U*2.27,Vector3(2.45,.82,.12),"black")
		labels[id]=w.text3("",p+U*2.27+Z*.075,.213)
		w.box(p+U*1.93,Vector3(2.34,.027,.13),"brass")
		for side in SIDES:
			w.pipe(p+X*.52*side+U*1.65,p+X*.52*side+U*2.12,.032,"iron")
		# Flush lettering, not a collider across the path.
		w.text3(LATIN[k],p+U*.38+X*.344+Z*.321,.31,0,w.SAFE)
	for i in 2:
		var p: Vector3=DESKS[i]
		w.station(R.DESKS[i],"图纸柜 · 值班册" if i==0 else "图纸柜 · 复写纸",p,0,"paper")
		w.box(p+U*2.77,Vector3(3.43,1.74,.1),"varnish")
		w.box(p+U*2.77+Z*.066,Vector3(3.28,1.57,.036),"paper")
		var board: Label3D=w.text3("",p+U*2.91+Z*.091,.185,0,Color("1b282c"))
		board.outline_size=0
		diagrams.append(board)
		warnings.append(w.text3("",p+U*2.20+Z*.097,.163,0,Color("fff8d2")))
		w.station(R.TERMINALS[i],"西室 · 送出六声" if i==0 else "东室 · 送出第七声",ENDS[i],0,"radio" if i==0 else "tape")
		w.plaque("六 声 上 岸" if i==0 else "替 班 的 人",ENDS[i]+U*3.15+Z*.28,.32,0,3.61)
		var side: float=SIDES[i]
		var slope: String=R.WEST if i==0 else R.EAST
		var end: String=R.BELL if i==0 else R.INK
		labels[slope]=w.text3("",Vector3(side*RUN,HEIGHT+3.83,8.531),.296)
		labels[end]=w.text3("",Vector3(side*4,3.79,-16.807),.25)
		w.plaque("西井  /  上行" if i==0 else "东井  /  上行",Vector3(side*RUN,HEIGHT+3.83,8.21),.28,PI,4.2)
		w.plaque("C  西井" if i==0 else "D  东井",Vector3(side*11.73,3.34,-10.3),.32,-side*PI/2,3.37)
		w.plaque("井口  /  回程",Vector3(side*11.73,HEIGHT+2.38,10.7),.26,-side*PI/2,3.)
		# Mark distinct rooms from inside so a preview can be safely declined.
		w.plaque("返回两阀  /  改线",Vector3(side*4,3.89,-17.24),.23,PI,3.86)


func _walls(w) -> void:
	for i in 8:
		var z := -14.6 + i*4.26
		w.beam(Vector3(-12,11.1,z),Vector3(12,11.1,z),.31,"iron")
		for side in SIDES:
			w.box(Vector3(side*11.8,4.65,z),Vector3(.28,13,.37),"iron")
			w.box(Vector3(side*11.64,9.1,z),Vector3(.06,.93,.57),"brass")
	for j in 3:
		for side in SIDES:
			w.pipe(Vector3(side*11.54,9.83+j*.33,-16.8),Vector3(side*11.54,9.83+j*.33,17.78),.102,"engine" if j else "brass")
		w.pipe(Vector3(-11.81,6.11+j*.47,-16.69),Vector3(11.81,6.11+j*.47,-16.69),.126,"engine")
	w.plaque("废 井   •   0 7     /     返 声 层",Vector3(0,8.92,-16.7),.56,0,13.3,"black")
	w.plaque("收 线 层   /   出 口 在 井 底",Vector3(0,8.57,17.72),.34,PI,10.6)
	for side in SIDES:
		for i in 3:
			var x: float=side*(5.9+i*.63)
			w.box(Vector3(x,6.58,17.57),Vector3(.51,2.36,.42),"engine")
			for row in 8:
				w.box(Vector3(x,6.28+row*.107,17.32),Vector3(.42,.022,.09),"black")
			w.pipe(Vector3(x,7.76,17.57),Vector3(x,10.61,17.57),.047,"brass")


func _tracks(w) -> void:
	# Eight real choices. Each loose cable has a dull jacket and a second,
	# individually switched light guide. The bright line repeats the labels.
	var runs := []
	for k in 4:
		var p: Vector3=LOCATIONS[k]
		var rise := 4.2+(k%2)*.51
		var from := p + U*rise - Z*.26
		w.pipe(p-Z*.26+U*1.62,from,.076,"brass")
		for i in 2:
			var x: float=SIDES[i]*(RUN if k<2 else 4.)
			var to := Vector3(x,from.y,from.z)
			w.pipe(to,to-U*(rise-3.45),.068,"brass")
			w.cable(from,to,.34,.069,"rubber")
			runs.append([from,to,k,i+1])
	w._batch()
	for route in runs:
		var feed := Node3D.new()
		w.add_child(feed)
		w.cable(route[0],route[1],.34,.074,"warm" if route[2]%2==0 else "safe")
		w._batch(feed)
		tracks.append([feed,route[2],route[3]])
	for i in 2:
		var line := Node3D.new()
		w.add_child(line)
		var side: float=SIDES[i]
		for dx in [-2.12,2.12]:
			var x: float=side*RUN+dx
			w.pipe(Vector3(x,HEIGHT+.15,8),Vector3(x,.15,-8),.035,"safe")
		w._batch(line)
		lights[R.WEST if i==0 else R.EAST]=line


func _listener(w) -> void:
	# A bent operator rising inside the hollow, not a chasing actor. Separate
	# pressure captions and non-moving silhouettes work with all audio muted.
	shadow=Node3D.new()
	shadow.name="OffShift"
	w.add_child(shadow)
	w.ball(Vector3(0,1.42,0),Vector3(1.45,2.83,.83),"black")
	w.ball(Vector3(.15,3.14,0),Vector3(.88,1.06,.81),"black")
	w.hoop(Vector3(.13,3.14,0),Z,.66,.041,"brass",19)
	for sign_x in SIDES:
		var elbow := Vector3(sign_x*1.02,1.43,0)
		w.beam(Vector3(sign_x*.43,2.4,0),elbow,.29,"rubber")
		w.beam(elbow,Vector3(sign_x*.62,2.94,0),.19,"black")
		w.pipe(Vector3(sign_x*.44,3.16,0),Vector3(sign_x*.65,3.16,0),.235,"brass")
		w.pipe(Vector3(sign_x*.54,3,0),Vector3(sign_x*.42,.01,.03),.032,"brass")
	for n in 5:
		w.hoop(Vector3(0,.18+n*.25,0),U,.7-n*.05,.023,"iron",16)
	w._batch(shadow)


func sync(w, state: Dictionary, still: bool) -> void:
	var p: Array=state.ports
	var done: Array=state.gates.duplicate()
	for i in 4:
		var id: String=R.CONTROLS[i]
		var outputs: Array=R.SIDES if i<2 else R.OUTLETS
		var to: String=outputs[p[i]]
		var next: String=outputs[2 if p[i]==1 else 1]
		labels[id].text=R.PLATES[i]+"  /  "+to+"\n切换至 "+next
		if p[i]!=0:
			done.append(id)
		w.stations[id].set_meta("label",R.PLATES[i]+" → "+to+"  /  改接"+next if state.pressure<2 else "保护锁止 · 请先找图纸柜")
	for i in 2:
		var ramp: String=R.WEST if i==0 else R.EAST
		var end: String=R.BELL if i==0 else R.INK
		labels[ramp].text=("西坡  /  C" if i==0 else "东坡  /  D")+("   通电" if ramp in done else "   断开")
		labels[end].text=("西室   六声" if i==0 else "东室   第七声")+("   可进" if end in done else "   未通")
		lights[ramp].visible=ramp in done
		if state.memos & (1 << i):
			done.append(R.DESKS[i])
		w.stations[R.DESKS[i]].set_meta("label","图纸柜 · 解除并线保护" if state.pressure==2 else ("查看图纸与值班册" if i==0 else "查看图纸与复写纸"))
		diagrams[i].text="A 六人           B 第七声\n%s               %s\n西井 C           东井 D\n%s               %s" % [
			R.SIDES[p[0]],R.SIDES[p[1]],R.OUTLETS[p[2]],R.OUTLETS[p[3]]]
		warnings[i].text=["各走一路  /  调查读图","并线 1  /  再并将锁止","已锁止  /  调查复位"][state.pressure]
		warnings[i].modulate=w.WARM if state.pressure else w.SAFE
	for row in tracks:
		row[0].visible=p[row[1]]==row[2]
	w.sync_state({"completed":done})
	_move_shadow(state.pressure,still)


func _move_shadow(value: int, still: bool) -> void:
	if _last==value and not still:
		return
	if _lift and _lift.is_valid():
		_lift.kill()
	var y: float=[-5.,.32,3.86][value]
	if still or _last<0 or not shadow.is_inside_tree():
		shadow.position.y=y
	else:
		_lift=shadow.create_tween()
		_lift.tween_property(shadow,"position:y",y,1.08).set_trans(Tween.TRANS_SINE)
	_last=value

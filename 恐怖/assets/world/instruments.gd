extends RefCounted
## Physical instrument faces read validated mission snapshots only. No tweens,
## light pulses, state writes or new interaction points. Setting a fresh state
## projects the same gauge angle, punch order and fault flag as a cold load.
const U := Vector3.UP
const Z := Vector3.BACK
const X := Vector3.RIGHT
const MAX_HEAD := 11
const ARC := 2.16
const REELS := {"archive_a":"回铃","archive_b":"潮尺","archive_c":"报号"}
var pointers: Array = []
var tickets: Array = []
var flag: Label3D
var pressure := 0
var order: Array[String] = []


static func angle(i: int) -> float:
	return lerpf(ARC,-ARC,clampf(float(i)/MAX_HEAD,0.,1.))


func add_dial(w,p: Vector3,yaw: float,value: String) -> void:
	# Reuse the fixed dial mount and backing already placed by the builder.
	var frame := Basis(U,yaw)
	var n := frame.z
	for i in MAX_HEAD+1:
		var dir := frame*(Basis(Z,angle(i))*U)
		var pigment := "engine" if i==7 else ("oxblood" if i>7 else "rubber")
		var inner := 0.574 if i!=7 else 0.518
		w.pipe(p+n*0.075+dir*inner,p+n*0.075+dir*0.704,0.039 if i==7 else 0.018,pigment)
		if i in [0,7,MAX_HEAD]:
			# Keep every digit outside the sweep of the actual needle. In
			# particular the seven sits in the gap between six and seven.
			var tone := Color("123539") if i<=7 else Color("772719")
			var mark := p + frame*Vector3(-0.423 if i==0 else 0.423,-0.455,0)
			if i==7:
				mark = p+frame*(Basis(Z,angle(7)+ARC/MAX_HEAD)*U)*0.449
				w.hoop(mark+n*0.091,n,0.088,0.011,"engine",14)
			var index_label: Label3D = w.text3(str(i),mark+n*0.119,0.137,yaw,tone)
			index_label.outline_size=0
	w.pipe(p+n*0.088,p+n*0.151,0.094,"brass")
	w.pipe(p+n*0.142,p+n*0.182,0.051,"rubber")
	var hand := Node3D.new()
	w.add_child(hand)
	hand.name = "Pressure_" + str(pointers.size())
	hand.position = p+n*0.132
	# Narrow ring markings sit under the needle, not above it.
	w.scenery_mesh(hand,"box",Vector3(0,0.196,0.003),Vector3(0.041,0.479,0.036),"oxblood")
	w.scenery_mesh(hand,"box",Vector3(0,0.491,0.003),Vector3(0.023,0.108,0.023),"black")
	var scale_label: Label3D = w.text3(value,p+n*0.119-U*0.451,0.215,yaw,Color("3a281a"))
	scale_label.outline_size = 0
	pointers.append([hand,frame])
	hand.basis=frame*Basis(Z,angle(pressure))


func add_reader(w) -> void:
	# Just off the player's left hand, on the existing fixed back wall.
	# Empty bays are blank; never pre-fill a name the player hasn't submitted.
	var p := Vector3(-6.122,1.094,-28.683)
	w.box(p,Vector3(1.486,1.826,0.194),"varnish")
	w.box(p+Z*0.116,Vector3(1.304,1.651,0.063),"iron")
	w.box(p+Z*0.159+U*0.642,Vector3(1.246,0.244,0.025),"rubber")
	flag = w.text3("接带顺序",p+Z*0.182+U*0.641,0.159,0,w.WARM)
	for i in 3:
		var slot := p+Z*0.166+U*(0.287-i*0.431)
		w.box(slot,Vector3(1.258,0.389,0.026),"black")
		w.text3("%02d"%(i+1),slot+Z*0.063-X*0.397,0.144)
		for rivet in [-1,1]:
			w.pipe(slot+Z*0.02+X*rivet*0.591,slot+Z*0.034+X*rivet*0.591,0.016,"brass")
		var clip := slot+X*0.144
		var tab: MeshInstance3D=w.scenery_mesh(w,"box",clip+Z*0.043,Vector3(0.782,0.298,0.062),"paper")
		var letter: Label3D=w.text3("",clip+Z*0.092,0.184,0,Color("23262d"))
		letter.outline_size=0
		var hole: MeshInstance3D=w.scenery_mesh(w,"box",clip+Z*0.082-X*0.303,Vector3(0.056,0.147,0.014),"rubber")
		tickets.append([tab,letter,hole])
		for piece in tickets.back():
			piece.visible=false


func sync(state: Dictionary) -> void:
	if not pointers.is_empty():
		pressure=clampi(int(state.get("pressure",0)),0,MAX_HEAD)
		var face := Basis(Z,angle(pressure))
		for pair in pointers:
			pair[0].basis=pair[1]*face
	if not tickets.is_empty():
		order.clear()
		for id in state.get("completed",[]):
			if REELS.has(id) and not order.has(id):
				order.append(id)
		var jam := bool(state.get("archive_fault",false))
		flag.text = "卡带  !" if jam else "接带顺序"
		flag.modulate = Color("ffb48a") if jam else Color("ffe5b0")
		for i in tickets.size():
			for part in tickets[i]:
				part.visible=i<order.size()
			tickets[i][1].text = REELS[order[i]] if i<order.size() else ""


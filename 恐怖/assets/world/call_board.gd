extends RefCounted
## The radio room holds six monitors, not seven. A stray seventh trace
## emerges on one glass only with the insulation card. No new objectives,
## no flicker or interaction volumes; the mission owns the broadcast result.
const U:=Vector3.UP
const X:=Vector3.RIGHT
const Z:=Vector3.BACK
var screens: Array[Label3D] = []
var thread: Node3D
var route: Label3D
var grille: MeshInstance3D
var handset: Node3D


func _init(w) -> void:
	for j in 6:
		var x: float=(3.31+(2-j)*1.37)*-1. if j<3 else 3.31+(j-3)*1.37
		var p:=Vector3(x,1.52,-24.12)
		w.box(p,Vector3(1.2,1.14,.78),"rubber")
		w.box(p+Z*.412,Vector3(1.01,.79,.058),"black")
		for i in 6:
			w.box(p+Z*.443+U*(i*.106-.265),Vector3(.96,.009,.006),"ink")
		for offset in [-.14,0.,.14]:
			var dial:=p+U*(-.477)+X*(.236+float(offset))
			w.pipe(dial+Z*.396,dial+Z*.453,.031,"tin")
		var title: Label3D=w.text3("收梯  %02d\n02:17:00"%(j+1),p+Z*.454,.137,0,w.SAFE)
		screens.append(title)
		if j==5:
			_thread(w,p+Z*.467)
	var area:=Vector3(-.045,1.246,-29.35)
	grille=w.scenery_mesh(w,"box",area-X*.18+Z*.011,Vector3(.392,.422,.007),"amber")
	w.box(area+Vector3(.515,-.02,.031),Vector3(.183,.636,.096),"iron")
	for side in [-1.,1.]:
		w.box(area+Vector3(.515,.21*side-.015,.09),Vector3(.222,.058,.197),"brass")
	handset=Node3D.new()
	w.add_child(handset)
	handset.position=area+Vector3(.515,-.014,.188)
	w.scenery_mesh(handset,"box",Vector3(0,0,.009),Vector3(.112,.461,.112),"engine")
	for side in [-1.,1.]:
		w.scenery_mesh(handset,"ball",Vector3(0,.23*side,-.02),Vector3(.201,.177,.193),"rubber")
		w.scenery_mesh(handset,"ball",Vector3(0,.23*side,-.083),Vector3(.218,.176,.064),"brass")
	for turn in 9:
		w.hoop(area+Vector3(.5,-.311-.037*turn,.135),U,.036,.009,"rubber",7)
	w.cable(area+Vector3(.501,-.607,.133),area+Vector3(.281,-.604,.034),.126,.011)
	var face:=Vector3(.026,2.468,-30.728)
	w.box(face,Vector3(2.78,.496,.088),"black")
	w.box(face-U*.268,Vector3(2.83,.062,.132),"iron")
	route=w.text3("",face+Z*.068,.21)
	sync({})


func _thread(w,p:Vector3) -> void:
	# Blue stitch on the lower glass. Two breaks suggest a mended thread.
	thread=Node3D.new()
	w.add_child(thread)
	thread.position=p
	for i in 6:
		var tilt:=.16 if i%2==0 else -.16
		w.scenery_mesh(thread,"box",Vector3(i*.107-.36,-.287,0),Vector3(.097,.015,.011),"blue",Basis(Z,tilt))
	var label: Label3D=w.text3("07",p+Vector3(.316,-.262,.012),.142,0,w.COOL)
	label.reparent(thread,true)


func sync(state:Dictionary) -> void:
	var done:Array=state.get("completed",[])
	var power:=done.has("dock_power")
	var called:=power and done.has("dock_key") and done.has("dock_radio")
	var quiet:=called and bool(state.get("quiet_dock",false))
	for panel in screens:
		panel.visible=power
	thread.visible=power and done.has("dock_key")
	route.visible=called
	route.text="内线   /   听筒" if quiet else ("外放   /   喇叭" if called else "")
	route.modulate=Color("8deed8") if quiet else Color("ff9b68")
	grille.visible=called and not quiet
	handset.rotation.z=.49 if quiet else 0.
	handset.position.x=.322 if quiet else .47
	handset.position.z=-29.091 if quiet else -29.162

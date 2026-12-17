extends SceneTree
## Standalone integrity, mechanical feedback and spoiler tests. Station ray and
## old-route traversal are independently exercised by field_case_sites.gd.
## No campaign launch, player profile, saves, input or rendering required.
const World := preload("res://scripts/world.gd")
const Model := preload("res://scripts/field_case_model.gd")
const POSES := [
	[["badge_hook",Vector3(11.81,0,9.24),-PI/2]],
	[["badge_cuff",Vector3(-13.55,0,-2.72),0.]],
	[["badge_rim",Vector3(46.84,0,-5.35),-PI/2]],
	[["badge_die",Vector3(34.84,6.6,2),-PI/2]],
	[["badge_left",Vector3(3,31,8.73),PI],["badge_press",Vector3(0,31,8.73),PI],
	 ["badge_right",Vector3(-3,31,8.73),PI]]
]
const SENTINEL := "未来私记不可显示"
const X := Vector3.RIGHT
const Y := Vector3.UP
const Z := Vector3.BACK
var checks := 0
var issues := 0
var projected := 0
var plates := 0
var corners := 0
var primary := 0
var world
var view
var authored := {}


# The headless Dummy renderer returns identity from MultiMesh readback.
# Intercept the *real* authored transforms before the upload on a separate,
# unattached kit. Match each live assembly, batch count and material. Use
# the campaign's live local parent poses, including rotation after sync.
class Ledger extends "res://assets/world/field_case.gd":
	var authored := {}
	func _finish(w) -> void:
		for group in _pending:
			var entries: Array = []
			for code in _pending[group]:
				entries.append([code,_pending[group][code].duplicate()])
			authored[group.name] = entries
		super._finish(w)


func _ledger(c: int) -> void:
	var isolated := World.new()
	isolated.chapter = c
	isolated.prepare_kit()
	var copy := Ledger.new(isolated)
	authored = copy.authored
	isolated.free()


func _initialize() -> void:
	call_deferred("_run")


func _check(value: bool, reason: String) -> void:
	checks += 1
	if not value:
		issues += 1
		if issues < 16:
			push_error(reason)


func _run() -> void:
	for c in 5:
		world = World.new()
		root.add_child(world)
		var plan: Dictionary = world.build(c,{})
		primary += plan.stations.size()
		view = world.field_case
		_check(view!=null,"campaign build did not add a field-case view")
		if not view:
			break
		_ledger(c)
		_check(view._mounts.size()==POSES[c].size(),"wrong station count")
		_check(world._parts.is_empty() and view._pending.is_empty(),"unflushed batches")
		for item in POSES[c]:
			_plate(item)
		var count: int = world.get_child_count()
		if c<4:
			_observation(c)
		else:
			_press()
		_sanitize(c)
		_check(world.get_child_count()==count,"sync created extra nodes")
		print("FIELD_VIEW c=",c+1," mounts=",view._mounts.size()," poses=",projected," issues=",issues)
		view = null
		world.free()
		await physics_frame
	_check(primary==63 and plates==7,"old stations or case count")
	for annex in ["build_ferry","build_echo_relay"]:
		world = World.new()
		root.add_child(world)
		var level: Dictionary = world.call(annex,{})
		_check(not level.is_empty() and world.field_case==null,"field-case in "+annex)
		_check(world.find_children("Case_badge_*","Node3D",true,false).is_empty(),"annex mounts")
		world.free()
		await physics_frame
	print("FIELD_VIEW ", "PASS" if issues==0 else "FAIL"," checks=",checks,
		" plates=",plates," baseline=",primary," projections=",projected," geometry_corners=",corners," issues=",issues)
	quit(0 if issues==0 else 1)


func _plate(item: Array) -> void:
	var id: String = item[0]
	plates += 1
	var parent: Node3D = view._mounts[id]
	var area := parent.get_child(0) as Area3D
	_check(area != null and not area.has_meta("id") and parent.get_meta("id","")==id,"metadata "+id)
	_check(area.collision_layer==4 and area.collision_mask==0 and not area.monitorable and not area.monitoring,"layer "+id)
	_check(area.global_transform.is_equal_approx(Transform3D(Basis(Y,item[2]),item[1]+1.35*Y)),"pose "+id)
	_check(area.get_child(0).shape.size==Vector3(1.04,1.02,.12),"shape "+id)
	_check(parent.find_children("*","CollisionObject3D",true,false)==[area],"added body on "+id)
	for cls in ["Light3D","AudioStreamPlayer3D","NavigationRegion3D"]:
		_check(parent.find_children("*",cls,true,false).is_empty(),"extra "+cls)
	for collection in [world.stations,world.targets,world.probes]:
		_check(not collection.has(id),"unexpected marker "+id)
	for label in parent.find_children("*","Label3D",true,false):
		_check(label.shaded and not label.no_depth_test and not label.double_sided and
			label.visibility_range_end<=5.5 and label.billboard==BaseMaterial3D.BILLBOARD_DISABLED,"floating ink "+id)
	for part in parent.find_children("*","MultiMeshInstance3D",true,false):
		_check(part.material_override is ShaderMaterial,"unlit marking "+id)


func _bounds() -> void:
	for parent in view._mounts.values():
		for part in parent.find_children("*","MultiMeshInstance3D",true,false):
			if not part.is_visible_in_tree():
				continue
			var poses: MultiMesh = part.multimesh
			var box := poses.mesh.get_aabb()
			var local: Transform3D = parent.global_transform.affine_inverse()*part.global_transform
			var block: Node = part.get_parent()
			var entry: Array = authored[block.name][block.find_children("*","MultiMeshInstance3D",false,false).find(part)]
			var palette: PackedStringArray = entry[0].split(":")
			_check(world._primitive(palette[0])==poses.mesh and world.material(palette[1])==part.material_override and poses.instance_count==entry[1].size(),"batch signature")
			for i in poses.instance_count:
				var source: Transform3D = entry[1][i]
				if DisplayServer.get_name()!="headless":
					_check(source.is_equal_approx(poses.get_instance_transform(i)),"live upload")
				var frame := local*source
				for j in 8:
					var point := (frame*box.get_endpoint(j)).abs()
					corners+=1
					if point.x>.521 or point.y>.511 or point.z>.061:
						_check(false,"outside substrate "+str(parent.name)+"/"+str(part.get_parent().name)+" at "+str(point))
						break


func _sync(chapter: int, data: Dictionary) -> void:
	var state := {"chapter":chapter,"field_case":data,"completed":[]}
	var original := state.duplicate(true)
	world.sync_state(state)
	world.sync_state(state)
	_check(original==state,"read-only projection mutated mission data")
	projected+=1
	_bounds()


func _letters() -> String:
	var s := ""
	for ink in view._labels.values():
		s += ink.text
	for node in view._mounts.values():
		s += node.get_meta("label","")
	return s


func _seen(key: String) -> bool:
	return view._groups[key].is_visible_in_tree()


func _observation(c: int) -> void:
	var key: String = ["Trace","Photo","Lifted","Inside"][c]
	var words: String = ["见到人再摘","等我","相隔十七分","封条未断"][c]
	var observer := Model.new()
	observer.restore(c,{})
	_sync(c,observer.snapshot())
	_check(not _seen(key) and not _letters().contains(words),"premature clue "+key)
	observer.interact(Model.PARTS[c])
	_sync(c,observer.snapshot())
	_check(_seen(key) and _letters().contains(words),"missing observation "+key)
	_check(not _letters().contains("林岚已归"),"future name "+key)
	_sync(c,{})
	_check(not _seen(key) and not _letters().contains(words),"stale clue "+key)


func _press() -> void:
	var all := Model.PARTS.duplicate()
	for evidence in [[],[all[0]],[all[3]],[all[0],all[2]],all]:
		var machine := Model.new()
		machine.restore(4,{"chapter":4,"field_case":{"v":1,"seen":evidence}})
		_sync(4,machine.snapshot())
		_no_spoiler()
		machine.interact(Model.PRESS)
		for face in 2:
			for edge in 4:
				_sync(4,machine.snapshot())
				_no_spoiler()
				var dir: Vector3 = [-Y,-X,Y,X][edge]
				_check((-view._groups.Dial.basis.y).is_equal_approx(dir) and
					view._groups.Plate.basis.y.is_equal_approx(dir),"pointer/card disagreement")
				_check(_letters().contains("缺口在"+Model.DIRECTIONS[edge]),"dial caption")
				_check(_seen("Pins")== (face==0) and _letters().contains("凸钉朝纸" if face==1 else "凸钉朝外"),"face")
				machine.interact(Model.LEFT)
			if face==0:
				machine.interact(Model.RIGHT)
		machine.interact(Model.LEFT)
		machine.interact(Model.LEFT)
		machine.interact(Model.PRESS)
		_sync(4,machine.snapshot())
		_check(_seen("Receipt") and _letters().contains("林岚已归"),"no physical print")
		_check(_seen("Imprint")== (evidence==all),"extra mark not guarded by whole evidence")
		_check(_seen("Returned") and not _seen("Hanging") and not _seen("Relief"),"unstamped state")
		for pair in [[Model.LEFT,"Hanging"],[Model.RIGHT,"Relief"],[Model.RIGHT,"Returned"]]:
			var before := machine.snapshot()
			machine.interact(pair[0])
			_sync(4,machine.snapshot())
			_check(before==machine.snapshot() and not _seen(pair[1]),"premature confirmation")
			machine.interact(Model.PRESS)
			_sync(4,machine.snapshot())
			for key in ["Hanging","Relief","Returned"]:
				_check(_seen(key)== (key==pair[1]),"incorrect plate after "+pair[1])


func _no_spoiler() -> void:
	for word in ["林岚已归","留位","退牌",SENTINEL]:
		_check(not _letters().contains(word),"pre-print leak "+word)
	for key in ["Receipt","Imprint","Hanging","Relief","Returned","LeftSlot","RightSlot"]:
		_check(not _seen(key),"premature piece "+key)


func _sanitize(c: int) -> void:
	for future in [{"v":2,"message":SENTINEL},{"v":1,"seen":[],"text":SENTINEL}]:
		_sync(c,future)
		for plate in view._mounts.values():
			_check(plate.get_meta("label")=="旧印 · 只读","opaque projection")
		_check(not _letters().contains(SENTINEL),"opaque value rendered")
		if c==4:
			_no_spoiler()
	_sync(c,{})
	_check(not _letters().contains("只读"),"read-only persisted")
	if c==4:
		_sync(c,{"v":1,"seen":[],"phase":"printed","edge":1,"paper":true,"stamp":"keep"})
		_no_spoiler()

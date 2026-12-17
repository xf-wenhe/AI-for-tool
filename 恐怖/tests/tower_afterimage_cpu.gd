extends SceneTree
const Rig := preload("res://tests/tower_afterimage_fixture.gd")
const Keeper := preload("res://scripts/player.gd")
const Missions := preload("res://scripts/missions.gd")
const Ward := preload("res://assets/world/tower_afterimage.gd")
const U := Vector3.UP
# The Dummy backend does not retain GPU instance transforms. Audit the
# authoritative transforms passed to the same renderer instead of reading
# identities back or exempting any component from the spatial proof.
class Plot:
	extends "res://assets/world/tower_afterimage.gd"
	var extents: Array[AABB] = []
	func _batch(parts: Array,primitive: Mesh) -> void:
		for item in parts:
			var pose_: Transform3D = item[0]
			extents.append(pose_*primitive.get_aabb())
		super(parts,primitive)

var errors := 0
var rays := 0
var states := 0
var lines := 0
var solid := {}
var expected := not "prototype" in OS.get_cmdline_user_args()


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool, why: String) -> void:
	if not ok:
		errors+=1
		if errors<=12:
			printerr("WARD ",why)


func _run() -> void:
	Keeper.install_inputs()
	var reference := Rig.new()
	root.add_child(reference)
	var prior := reference.build(4,{})
	reference.configure({"reduced_motion":true,"performance":true})
	reference.sync_state({})
	solid = reference.signatures()
	print("WARD SIGNATURE ",solid," patrol=",JSON.stringify(prior.patrol).sha256_text())
	_check(reference.has_node("OffshoreWard")==expected,"pre-hook / post-hook mismatch")
	reference.free()
	var m := Missions.new()
	root.add_child(m)
	m.begin(4)
	var fresh := m.snapshot()
	var event := m.interact("tower_lens")
	_check(event.event=="switch" and event.checkpoint,"mission truth for lens")
	var installed := m.snapshot()
	m.interact("tower_relay")
	m.interact("tower_signal")
	var first := m.snapshot()
	m.interact("tower_signal")
	var other := m.snapshot()
	m.free()
	var options := {"reduced_motion":false,"performance":false}
	for save: Dictionary in [fresh,installed,first,other]:
		var mission := Missions.new()
		root.add_child(mission)
		mission.begin(4,JSON.parse_string(JSON.stringify(save)))
		var saved := mission.snapshot()
		_check(saved==save,"semantic JSON roundtrip")
		var w := Rig.new()
		root.add_child(w)
		var level := w.rig()
		_check(w.native==expected and w.find_children("OffshoreWard","",true,false).size()==1,"ward count")
		_check(level.patrol==prior.patrol,"patrol changed")
		var p := Keeper.new()
		root.add_child(p)
		p.set_physics_process(false)
		p.set_beam(false,false)
		await physics_frame
		await physics_frame
		if save==fresh:
			_bounds(w)
		for data: Dictionary in [saved,fresh,{"active":["tower_lens"]},installed,first,other,installed,installed,fresh]:
			for low in [false,true]:
				options.reduced_motion=low
				options.performance=low
				var before := data.duplicate(true)
				w.apply(options,data)
				_check(data==before,"mutated mission")
				_check(w.signatures()==solid,"routes, stations or collision changed")
				var on: bool = data.get("completed",[]).has("tower_lens")
				var spins: bool = on and data.get("channel","") in ["","air"]
				_check(w.ward.visible==on and w.ward.is_visible_in_tree()==on,"cold / toggled lens")
				_check(w.signal_optics[0].visible==spins and w.signal_optics[1].visible==spins,"base roof command changed")
				_check(w.ward.is_processing()==(spins and not low),"disabled updates still running")
				_check(is_equal_approx(float(w.ward._surface.get_shader_parameter("still")),0. if spins and not low else 1.),"reduced mode depends on sweep")
				for group: MultiMeshInstance3D in w.ward.get_children():
					_check(group.is_visible_in_tree()==on,"pre-lens leak")
				states+=1
			if data==fresh or data==installed:
				_scan(w,p)
		w.apply({"reduced_motion":false},installed)
		await process_frame
		await process_frame
		var front: Vector3 = w.signal_optics[0].basis.z
		var fan: Vector2 = w.ward._surface.get_shader_parameter("fan")
		_check(fan.distance_to(Vector2(front.x,front.z))<.0002,"fan detached from beacon")
		_watch(w,p)
		mission.free()
		p.free()
		w.free()
		await physics_frame
	for idx in 6:
		if idx==4:
			continue
		var w := Rig.new()
		root.add_child(w)
		if idx==5:
			w.build_ferry({})
		else:
			w.build(idx,{})
		w.sync_state(installed)
		_check(not w.has_node("OffshoreWard"),"annex or non-tower activate")
		w.free()
		await physics_frame
	print("WARD CPU native=",expected," states=",states," body_rays=",rays," viewing=",lines," errors=",errors)
	quit(0 if not errors else 1)


func _bounds(w: Rig) -> void:
	_check(w.ward.get_child_count()==2,"not two pooled batches")
	_check(w.ward.find_children("*","Light3D",true,false).is_empty(),"extra lights")
	_check(w.ward.find_children("*","CollisionObject3D",true,false).is_empty(),"new surfaces")
	var point_count := 0
	var tris := 0
	var bounds := AABB()
	var plot := Plot.new(w.signal_optics[0])
	for b: MultiMeshInstance3D in w.ward.get_children():
		_check(b.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"expensive shadows")
		var data := b.multimesh
		_check(data.use_colors and data.instance_count>100,"pooled color support")
		tris+=data.instance_count*int(data.mesh.get_faces().size()/3.)
		point_count+=data.instance_count
	_check(plot.extents.size()==point_count,"unaccounted for pieces")
	for aabb: AABB in plot.extents:
		_check(aabb.position.x>19.0 or (aabb.end.z< -20.1 and aabb.position.x>7.2),"over walking surface: "+str(aabb))
		_check(aabb.end.y< -1.86 and aabb.position.y> -5.95,"off tide: "+str(aabb))
		bounds=aabb if bounds.size==Vector3.ZERO else bounds.merge(aabb)
	plot.free()
	_check(tris<14000 and point_count<900 and point_count>400,"geometry too heavy")
	print("WARD BOUNDS pieces=",point_count," triangles=",tris," groups=2 bounds=",bounds)


func _scan(w: Rig,p: Keeper) -> void:
	for id in w.stations:
		for h in [Keeper.EYE,Keeper.LOW_EYE]:
			p.place(w.probes[id],0.)
			p.camera.position.y=h
			p.camera.look_at(w.targets[id])
			p.scan()
			_check(p.target_id==id,"ray "+str(id)+" got "+p.target_id)
			rays+=1


func _watch(w: Rig,p: Keeper) -> void:
	for i in 3:
		var start: Vector3 = Rig.STOPS[i]
		var floor_ray := PhysicsRayQueryParameters3D.create(start+U*.2,start-U*.2)
		floor_ray.exclude=[p.get_rid()]
		var under := root.world_3d.direct_space_state.intersect_ray(floor_ray)
		_check(under.has("position") and start.distance_to(under.position)<.02,"no floor below eyes")
		var clear := 0
		for j: int in ([3,4,5] if i==1 else [0,1,2]):
			var face := Ward.pose(j)*Vector3(0,1.079,-.935)
			var sight := PhysicsRayQueryParameters3D.create(start+U*Keeper.EYE,face)
			sight.exclude=[p.get_rid()]
			if root.world_3d.direct_space_state.intersect_ray(sight).is_empty():
				clear+=1
			lines+=1
		_check(clear==3,"less than two visible pillow targets at "+str(start))
		if states==18:
			print("WARD VIEW feet=",start," clear=",clear,"/3")

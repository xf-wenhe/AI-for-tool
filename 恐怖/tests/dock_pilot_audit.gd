extends SceneTree
## -- baseline: run this external test against untouched R5 with no pilot files.
## -- candidate: require the production hook. No actual save/profile I/O here.
const World := preload("res://scripts/world.gd")
const Player := preload("res://scripts/player.gd")
const IDs := ["dock_exit","dock_key","dock_log","dock_power","dock_radio","hide","hide_load","hide_radio","hide_shed","save"]
var issues:=0
var checks:=0
func check(ok: bool,label: String) -> void:
	checks+=1
	if not ok:
		issues+=1
		printerr("FAIL ",label)
func _initialize() -> void:
	call_deferred("run")
func _invariants(w,p,data: Dictionary) -> Dictionary:
	var ids: Array=w.stations.keys()
	ids.sort()
	var hit_ids := []
	var surfaces := []
	for id: String in ids:
		for h: float in [Player.EYE,Player.LOW_EYE]:
			p.place(w.probes[id],0.)
			p.camera.position.y=h
			p.camera.look_at(w.targets[id],Vector3.UP)
			p.scan()
			check(p.target_id==id,"reach "+id)
			hit_ids.append([id,h,p.target_id,w.targets[id],w.probes[id]])
	var space: PhysicsDirectSpaceState3D=w.get_world_3d().direct_space_state
	for route: Array in w.walks:
		for i in range(1,route.size()):
			var a: Vector3=route[i-1]
			var b: Vector3=route[i]
			var n:=maxi(1,ceili(a.distance_to(b)/.45))
			for j in range(n+1):
				var at:=a.lerp(b,float(j)/n)
				var ray:=PhysicsRayQueryParameters3D.create(at+Vector3.UP*.65,at-Vector3.UP*.45)
				ray.exclude=[p.get_rid()]
				var result:=space.intersect_ray(ray)
				check(not result.is_empty(),"walk surface at "+str(at))
				surfaces.append(result.position.snapped(Vector3.ONE*.001) if not result.is_empty() else Vector3.INF)
	var shapes: Array=[]
	for s: CollisionShape3D in w.find_children("*","CollisionShape3D",true,false):
		var body:=s.get_parent() as CollisionObject3D
		var box:=s.shape as BoxShape3D
		shapes.append([s.global_transform,box.size if box else Vector3.ZERO,body.collision_layer,body.collision_mask])
	var r: Dictionary={"ids":ids,"rays":hit_ids,"floors":surfaces,"shapes":shapes,"patrol":data.patrol,"spawn":data.spawn,"walks":w.walks}
	return {"signature":JSON.stringify(r).sha256_text(),"stations":ids.size(),"rays":hit_ids.size(),"floor_samples":surfaces.size(),"colliders":shapes.size()}
func _triangles(inst: MeshInstance3D) -> Dictionary:
	var a:=inst.mesh.surface_get_arrays(0)
	var v: PackedVector3Array=a[Mesh.ARRAY_VERTEX]
	var n: PackedVector3Array=a[Mesh.ARRAY_NORMAL]
	var inds: PackedInt32Array=a[Mesh.ARRAY_INDEX]
	var bad_winding:=0
	var degenerate:=0
	for j in range(0,inds.size(),3):
		var i:=inds[j]
		var b:=inds[j+1]
		var c:=inds[j+2]
		var area: Vector3=(v[c]-v[i]).cross(v[b]-v[i])
		if area.length_squared()<=0.0000000000001: degenerate+=1
		elif area.dot(n[i]+n[b]+n[c])<=0.: bad_winding+=1
	return {"triangles":inds.size()/3,"inverted":bad_winding,"degenerate":degenerate}
func run() -> void:
	var args:=OS.get_cmdline_user_args()
	var base:=args.has("baseline")
	var hooked:=args.has("candidate")
	Player.install_inputs()
	var w:=World.new()
	root.add_child(w)
	var data:=w.build(0,{})
	var p:=Player.new()
	root.add_child(p)
	p.set_physics_process(false)
	w.configure({"performance":false,"reduced_motion":true})
	await physics_frame
	await physics_frame
	var values:=_invariants(w,p,data)
	print("DOCK_INTERACTION ",JSON.stringify(values))
	check(values.stations==IDs.size(),"real chapter 0 station cardinality")
	for id in IDs: check(w.stations.has(id),id)
	if base:
		check(not w.has_node("PilotDockArt"),"untouched base")
	else:
		var kit: Script=load("res://scripts/dock_pilot_art.gd")
		if kit==null:
			printerr("Pilot missing")
			quit(2)
			return
		if hooked: check(w.has_node("PilotDockArt"),"R5 application invoked pilot")
		var pilot: Node3D=kit.dress(w)
		check(kit.dress(w)==pilot,"no duplicate pilot")
		if hooked: check(pilot.get_meta("scanned_maps")==3,"all three CC0 maps imported")
		w._batch()
		await physics_frame
		await physics_frame
		var after:=_invariants(w,p,data)
		check(values==after,"station + physics signature after dressing")
		print("DOCK_AFTER ",JSON.stringify(after))
		var total:=0
		var bad:=0
		var flat:=0
		for part: String in ["PlankedApproach0","PlankedApproach1","PlankedApproach2","LaidHawser","FlakedPortLine"]:
			var rec:=_triangles(pilot.get_node(part))
			total+=int(rec.triangles)
			bad+=int(rec.inverted)
			flat+=int(rec.degenerate)
		check(bad==0 and flat==0,"clockwise visible geometry")
		check(pilot.get_meta("deck_boards")==240,"board budget")
		check(pilot.get_meta("hawser_segments")>=155,"continuous line")
		check(pilot._task_light!=null,"physical lamp found")
		pilot.configure({"performance":true})
		check(not pilot._task_light.shadow_enabled and not pilot.get_node("OffshoreDrift").visible,"economy")
		pilot.configure({"performance":false})
		check(pilot._task_light.shadow_enabled and pilot.get_node("OffshoreDrift").visible,"full")
		check(pilot.find_children("*","CollisionObject3D",true,false).is_empty(),"no new collision object")
		check(pilot.find_children("*","Light3D",true,false).is_empty(),"no duplicate illumination")
		await _physical(w,p,pilot)
		print("DOCK_GEOMETRY triangles=%d inverted=%d degenerate=%d boards=%d line_segments=%d"%
			[total,bad,flat,pilot.get_meta("deck_boards"),pilot.get_meta("hawser_segments")])
	p.free()
	w.free()
	await physics_frame
	print("DOCK_TEST checks=",checks," failures=",issues," mode=",args)
	quit(0 if issues==0 else 1)



func _roof(w,p,pos: Vector3) -> bool:
	var ray:=PhysicsRayQueryParameters3D.create(pos+Vector3.UP*1.7,pos+Vector3.UP*7.)
	ray.exclude=[p.get_rid()]
	return not w.get_world_3d().direct_space_state.intersect_ray(ray).is_empty()

func _wet_sky(w,feet: Vector3) -> bool:
	# Horizontal footprint of the production CPU emitter, not a GPU rain capture.
	for emitter: CPUParticles3D in w._rain:
		var local: Vector3=feet-emitter.global_position
		if absf(local.x)<=emitter.emission_box_extents.x and absf(local.z)<=emitter.emission_box_extents.z: return true
	return false

func _physical(w,p,pilot) -> void:
	pilot.configure({"performance":false,"reduced_motion":false})
	pilot.set_physics_process(false)
	var f=pilot._float
	var origin: Vector3=f.position
	var ymax:= -100.
	var ymin:=100.
	var err:=0.
	var ext:=0.
	var bern: Vector3=pilot._weights
	check(minf(bern.x,minf(bern.y,bern.z))>=-.00001 and absf(bern.x+bern.y+bern.z-1.)<.00001,"mesh barycentric unity")
	var displaced: float=pilot._cap(pilot._draft)*pilot.RHO
	check(absf(displaced-pilot.BALL_M)<.001,"calm displaced seawater mass")
	for i in 720:
		pilot._physics_process(1./60.)
		ymax=maxf(ymax,f.position.y)
		ymin=minf(ymin,f.position.y)
		err=maxf(err,absf(pilot._sea_at(pilot._elapsed)-(f.position.y-pilot.BALL_R+pilot._draft)))
		ext=maxf(ext,absf(pilot._line_length-pilot.PAINTER_LENGTH))
	check(ymax-ymin>.012,"buoyant movement is measured")
	check(err<.055,"buoy tracks its actual ocean triangle")
	check(ext<.001,"1.74 m painter is inextensible to 1 mm")
	check(absf(f.position.x-origin.x)<.00001 and absf(f.position.z-origin.z)<.00001,"retaining rail constraint")
	pilot.configure({"performance":true,"reduced_motion":true})
	check(not pilot.is_physics_processing() and not pilot._eye.visible,"still reduced-motion/lower detail")
	var frozen: Vector3=f.position
	pilot._physics_process(.5)
	check(f.position==frozen and absf(pilot._speed)<.00001,"no drift with reduced motion")
	# Start on deck, cross the lay-flat rope, push 1s into railing. The
	# buoy is outboard. A player can approach but cannot touch or shove it.
	p.place(Vector3(1.34,.04,35.70),0.)
	Input.action_press("sw_right")
	for i in 66:
		await physics_frame
		p._physics_process(1./60.)
	Input.action_release("sw_right")
	var stop: Vector3=p.global_position
	check(stop.x>2.99 and stop.x<3.57 and absf(stop.y)<.05,"rope step-over then actual east rail stop")
	check(stop.distance_to(f.global_position)>1.65,"floating fender outside legal path")
	# Actual character enters the dry power shed from its open south door,
	# then walks back across the eave. Do not claim rendered rain acoustics.
	var outside:=Vector3(-12.,.04,12.55)
	p.place(outside,0.)
	check(_wet_sky(w,outside) and not _roof(w,p,outside),"exposed original emitter/no roof")
	Input.action_press("sw_forward")
	for i in 92:
		await physics_frame
		p._physics_process(1./60.)
	Input.action_release("sw_forward")
	var inside: Vector3=p.global_position
	check(inside.z<9.1 and not _wet_sky(w,inside) and _roof(w,p,inside),"inside roof/no emitter")
	Input.action_press("sw_back")
	for i in 111:
		await physics_frame
		p._physics_process(1./60.)
	Input.action_release("sw_back")
	var returned: Vector3=p.global_position
	check(returned.z>11.7 and _wet_sky(w,returned) and not _roof(w,p,returned),"back in open rainfall")
	print("DOCK_PHYSICS ",JSON.stringify({"draft_m":pilot._draft,"mass_kg":displaced,"peak_to_peak_m":ymax-ymin,
		"waterline_follow_error_m":err,"tether_arc_error_m":ext,"guide":origin,"rail_stop":stop,
		"shelter_route":[outside,inside,returned],"sim_frames":720}))



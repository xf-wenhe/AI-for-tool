extends SceneTree
## Headless A/B: same real chapters, player and station rays, toggling
## only the proposed independent static batch. Also test every potential
## visual obstruction on the original clocks, stair signs and valve gauges.
const Fixture := preload("res://tests/environment_landmark_fixture.gd")
const Keeper := preload("res://scripts/player.gd")
const U := Vector3.UP
var bad := 0
var scans := 0
var lines := 0
var integrated := not OS.get_cmdline_user_args().has("prehook")
var fingerprints := {}


func _initialize() -> void:
	call_deferred("_run")


func _check(ok: bool,context: String) -> void:
	if not ok:
		bad+=1
		if bad<9:
			printerr("LANDMARK ",context)


func _run() -> void:
	Keeper.install_inputs()
	for index in 5:
		var baseline := {}
		for active in [false,true]:
			var w := Fixture.new()
			w.dress=active
			root.add_child(w)
			var data: Dictionary = w.build(index,{})
			w.configure({"performance":true,"reduced_motion":true})
			w.sync_state({"pressure":4,"active":["pump_a"],"archive_fault":false})
			var p := Keeper.new()
			root.add_child(p)
			p.set_physics_process(false)
			await physics_frame
			await physics_frame
			var state := w.signature()
			_check(w.registered==(w.expected if integrated else 0),"production count chapter %d"%index)
			_check(w.expected==[0,51,50,124,0][index],"landmark count chapter %d"%index)
			_check(w.rejected.is_empty(),"not static or not unique: "+str(w.rejected))
			var fingerprint := JSON.stringify(state).sha256_text()
			if fingerprints.has(index):
				_check(fingerprints[index]==fingerprint,"deterministic fingerprint")
			else:
				fingerprints[index]=fingerprint
			if not active:
				baseline=state
			else:
				for key in state:
					_check(state[key]==baseline[key],"changed %s in chapter %d"%[key,index])
				_check(w.rejected.is_empty(),"non-static additions: "+str(w.rejected))
				if index in [0,4]:
					_check(w.added.is_empty(),"unrequested chapter art")
				else:
					_check(w.group_delta<=7 and w.added.size()>=24 and w.added.size()<=128,"geometry budget")
					_check(w.extent.position.y>2.49,"occupies player/creature head space")
					_protected(w,index,p)
				print("LANDMARK chapter=",index," pieces=",w.added.size()," groups+",w.group_delta," mirrored_colliders=",state.physics.size()," labels=",state.labels.size()," bounds=",w.extent)
			_check(data.stations.size()==data.probes.size(),"unresolved station id")
			for id in data.stations:
				var foot: Vector3 = data.probes[id]
				var end: Vector3 = data.targets[id]
				for height in [Keeper.EYE,Keeper.LOW_EYE]:
					p.place(foot,0.)
					p.camera.position.y=height
					p.camera.look_at(end,U)
					p.scan()
					_check(p.target_id==id,"ray wanted %s got %s"%[id,p.target_id])
					_check(not w.obstructs(foot+U*height,end),"visual target obstruction "+id)
					scans+=1
			p.free()
			w.free()
			await physics_frame
	await _reenter()
	print("LANDMARK HASH ",JSON.stringify(fingerprints).sha256_text()," integrated=",integrated)
	print("LANDMARK PROOF real_reach=",scans," protected=",lines," issues=",bad)
	quit(0 if bad==0 else 1)


func _reenter() -> void:
	var sets := {}
	for idx in [1,2,3,1,3,2,4,0,1]:
		var w := Fixture.new()
		root.add_child(w)
		w.build(idx,{})
		w.configure({"performance":true,"reduced_motion":true})
		w.sync_state({"pressure":4,"active":["pump_a"],"archive_fault":false})
		_check(fingerprints[idx]==JSON.stringify(w.signature()).sha256_text(),"reload altered physics "+str(idx))
		_check(w.registered==(w.expected if integrated else 0) and w.rejected.is_empty(),"overlapping batches after reload "+str(idx))
		var batches := w.find_children("*","MultiMeshInstance3D",true,false)
		var count := 0
		for b: MultiMeshInstance3D in batches:
			count+=b.multimesh.instance_count
		for trial in 4:
			var pressure := [0,4,7,9][trial] as int
			w.sync_state({"pressure":pressure,"active":[],"archive_fault":trial%2==1})
		var now := 0
		var after := w.find_children("*","MultiMeshInstance3D",true,false)
		for b: MultiMeshInstance3D in after:
			now+=b.multimesh.instance_count
		var stats := Vector2i(batches.size(),count)
		_check(stats==Vector2i(after.size(),now),"state changes spawned new static meshes")
		if sets.has(idx):
			_check(stats==sets[idx],"repeat created a second landmark")
		sets[idx]=stats
		w.free()
		await physics_frame
	for extra in 4:
		var w := Fixture.new()
		root.add_child(w)
		match extra:
			0: w.build_ferry({})
			1: w.build_echo_relay()
			2: preload("res://scripts/blindwell_space.gd").new().build(w,{})
			3: preload("res://assets/world/ghost_station.gd").new().build(w,{})
		_check(w.registered==0 and w.expected==0 and w.added.is_empty() and not w.stations.is_empty(),"annex got campaign dressing")
		w.free()
		await physics_frame
	var shore := preload("res://scripts/drill.gd").new()
	root.add_child(shore)
	var plan: Dictionary = shore.build(0,{})
	var local := shore._kit
	_check(plan.targets.size()==6 and local.stations.is_empty() and local._parts.is_empty(),"practice rail changed")
	for i in 5:
		Fixture.Polish.dress(local,i)
	_check(local._parts.is_empty(),"practice accidentally accepts campaign dressing")
	shore.free()
	await physics_frame
	print("LANDMARK TRANSITIONS builds=9 state_changes=36 annexes=4 practice=1 counts=",sets)


func _protected(w: Fixture,index: int,p: CharacterBody3D) -> void:
	var point: Array=Fixture.STOPS[index]
	var visual: Vector3 = point[3]
	for height in [Keeper.EYE,Keeper.LOW_EYE]:
		var eye: Vector3 = point[0]+U*height
		var hit := PhysicsRayQueryParameters3D.create(eye,visual)
		hit.exclude=[p.get_rid()]
		var wall := root.world_3d.direct_space_state.intersect_ray(hit)
		_check(wall.is_empty(),"blocked landmark %d %s"%[index,wall.get("position",null)])
		_check(w.obstructs(eye,visual+(visual-eye).normalized()*.37),"proposed landmark not visible "+str(index))
		match index:
			1:
				for x in [-5.15,-10.686,-17.79,-22.299]:
					var a := Vector3(x,height,13.994)
					_guard(w,a,Vector3(-26.45,2.75,14),Vector3.BACK,1.97,.29)
					_guard(w,a,Vector3(-26.31,3.64,7.12),Vector3.BACK,.75,.75)
					_guard(w,a,Vector3(-25.51,1.22,14),Vector3.BACK,.65,.87)
			2:
				for a in [Vector3(-4.11,height,25.36),eye,Vector3(-24,height,25)]:
					_guard(w,a,Vector3(-24,3.47,22.61),Vector3.RIGHT,2.35,.32)
					_guard(w,a,Vector3(-24,6.61,5.9),Vector3.RIGHT,1.71,.96)
				_guard(w,Vector3(-24,1.51+height,17.25),Vector3(-24,6.06,4.),Vector3.RIGHT,1.53,.86)
			3:
				for sign_x: float in [-1.,1.]:
					for x: float in [-6.203,0.,5.463,12.1,14.65]:
						var a := Vector3(sign_x*x,height,5.37)
						_guard(w,a,Vector3(sign_x*17.31,2.81,5.3),Vector3.BACK,1.39,1.56)
						_guard(w,a,Vector3(sign_x*16.25,1.1,5.3),Vector3.BACK,.65,.93)
				_guard(w,Vector3(-17.22,height,1.5),Vector3(-25.24,1.35,1.5),Vector3.BACK,1.35,1.16)


func _guard(w: Fixture,eye: Vector3,center: Vector3,side: Vector3,hx: float,hy: float) -> void:
	for dx in range(-3,4):
		for dy in range(-2,3):
			var end := center+side*(hx*dx/3.)+U*(hy*dy/2.)
			_check(not w.obstructs(eye,end),"covered %s from %s"%[end,eye])
			lines+=1

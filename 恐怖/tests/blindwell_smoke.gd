extends SceneTree
## Headless production geometry and signal mix. No profiles, no application,
## real collision space and camera-height ray casts from each actual probe.
const Kit := preload("res://scripts/world.gd")
const R := preload("res://scripts/blindwell_circuit.gd")
const Model := preload("res://scripts/blindwell_space.gd")
const Flow := preload("res://scripts/blindwell_flow.gd")
const Mixer := preload("res://scripts/audio.gd")
var problems := 0
var checks := 0


func _initialize() -> void:
	call_deferred("_run")


func _check(value: bool, reason: String) -> void:
	checks+=1
	if not value:
		problems+=1
		push_error("BLINDWELL: "+reason)


func _run() -> void:
	var w:=Kit.new()
	root.add_child(w)
	var model:=Model.new()
	var level:=model.build(w,{"title":Flow.TITLE})
	var r:=R.new()
	r.begin()
	model.sync(w,r.status(),true)
	await physics_frame
	await physics_frame
	var space:=w.get_world_3d().direct_space_state
	_check(w.gates.size()==4 and level.probes.size()==8 and w.walks.size()==2,"shape")
	for id in level.probes:
		var p: Vector3=level.probes[id]
		var ray:=PhysicsRayQueryParameters3D.create(p+Vector3.UP*1.58,level.targets[id]-Vector3.BACK*.06)
		var hit:=space.intersect_ray(ray)
		_check(hit.get("collider")==w.stations[id],"camera ray "+id)
		_check(model.near(id,p) and not model.near(id,p+Vector3.UP*5.4),"height "+id)
	for id in ["",R.A,R.B,R.C,R.D,R.TRACE,R.B,R.C,R.D,R.C,R.D]:
		if id!="":
			r.interact(id)
		var state:=r.status()
		model.sync(w,state,true)
		await physics_frame
		for gate in w.gates:
			var obj: StaticBody3D=w.gates[gate]
			var center:=obj.position+Vector3.UP*1.3
			var ray:=PhysicsRayQueryParameters3D.create(center+Vector3.BACK*.5,center-Vector3.BACK*.5)
			var open: bool=gate in state.gates
			_check(space.intersect_ray(ray).is_empty()==open and obj.visible!=open,"gate "+gate)
		for line in model.tracks:
			_check(line[0].visible==(state.ports[line[1]]==line[2]),"guide light")
		_check(is_equal_approx(model.shadow.position.y,[-5.,.32,3.86][state.pressure]),"shadow")
		for k in 2:
			_check(model.diagrams[k].text.contains("西井") and model.warnings[k].text!="","printed circuit")
	var audio:=Mixer.new()
	root.add_child(audio)
	var sound:=Flow.Resonance.new()
	root.add_child(sound)
	sound.prepare(audio)
	sound.configure(true)
	_check(sound.voices.size()==5,"mix sources")
	for key in sound.voices:
		var voice=sound.voices[key]
		_check(voice.bus==audio._bus and voice.bus!=&"Master","wrong bus "+key)
		_check(voice.volume_db==float(Flow.Resonance.LEVEL[key])-3.,"night trim "+key)
		_check(sound.play(key),"cue "+key)
	_check(sound.voices.bed.stream.loop_end==288000,"bed loop")
	audio.set_muted(true)
	_check(AudioServer.is_bus_mute(AudioServer.get_bus_index(audio._bus)),"mute")
	sound.release()
	_check(sound.voices.is_empty() and not sound.play("tap"),"released")
	w.free()
	sound.free()
	audio.shutdown()
	var deadline:=Time.get_ticks_msec()+340
	while Time.get_ticks_msec()<deadline:
		OS.delay_msec(3)
		await process_frame
	audio.free()
	await process_frame
	print("BLINDWELL_SMOKE checks=",checks," errors=",problems)
	quit(0 if problems==0 else 2)

extends SceneTree
## R5 release-source regression. No input injection, product UI or personal save.
const World := preload("res://scripts/world.gd")
const Art := preload("res://scripts/clinic_pilot_art.gd")
const Ward := preload("res://assets/world/clinic.gd")
const Player := preload("res://scripts/player.gd")
const Missions := preload("res://scripts/missions.gd")
var passes := 0
var failures := 0
var w
func _initialize():
	call_deferred("_run")
func expect(id: String, condition: bool):
	if condition:
		passes += 1
	else:
		failures += 1
	print("CLINIC_ASSERT ", id, " ", "PASS" if condition else "FAIL")
func _run():
	w = World.new()
	root.add_child(w)
	expect("unbuilt_rejected", Art.mount(w) == null)
	var layout: Dictionary = w.build(1, {})
	var before: int = w.find_children("*","CollisionShape3D",true,false).size()
	var ids: Array = w.stations.keys().duplicate()
	var probes: Dictionary = w.probes.duplicate(true)
	var walks: Array = w.walks.duplicate(true)
	var levelfixtures: Array = w._fixtures.duplicate()
	var gate: StaticBody3D = w.gates.clinic_gate
	var s := Missions.new()
	s.begin(1)
	var state: Dictionary = s.snapshot().duplicate(true)
	expect("campaign_layout", w.name == "World_02" and layout.spawn.is_equal_approx(Vector3(0,.06,26.89)) and layout.patrol.size() == 13)
	var art := Art.mount(w)
	expect("mounted", art != null)
	if art == null: quit(2); return
	expect("idempotent_build", Art.mount(w) == art and w.find_children("ClinicPilotArt","Node3D",false,false).size()==1)
	expect("untouched_collision", before == 173 and before == w.find_children("*","CollisionShape3D",true,false).size() and art.find_children("*","CollisionObject3D",true,false).is_empty())
	expect("untouched_interactions", ids.size()==13 and ids==w.stations.keys() and probes==w.probes and walks==w.walks and state==s.snapshot())
	expect("original_fixtures", levelfixtures.size()==30 and levelfixtures==w._fixtures)
	expect("all_original_ward_art", art.get_node("EvidenceWard").get_child_count()==11)
	expect("eleven_meshes", art.find_children("*","MeshInstance3D",true,false).size()==11)
	expect("bounded_two_additional_spots", art.find_children("*","SpotLight3D",true,false).size()==2)
	var side: SpotLight3D = art.get_node("SideDoorTungsten")
	var desk: SpotLight3D = art.get_node("LedgerWash")
	expect("lamp_points_down", -side.basis.z.y < -.3 and -desk.basis.z.y < -.65)
	var energies := []
	for fixture: OmniLight3D in levelfixtures:
		if absf(fixture.position.x)<.01 and absf(fixture.position.y-3.64)<.01:
			energies.append(fixture.light_energy)
	expect("five_differentiated_ceiling_zones", energies.size()==5 and is_equal_approx(energies[0],.49) and is_equal_approx(energies[1],2.64) and is_equal_approx(energies[4],.55))
	art.configure(true)
	expect("economy_no_pilot_shadows", not side.shadow_enabled and not desk.shadow_enabled)
	art.configure(false)
	expect("high_pilot_shadows", side.shadow_enabled and desk.shadow_enabled)
	# Original sequence uses actual mission API. First locked; then three
	# recordings, optional signature, real gate, and actual authoritative state.
	w.sync_state(s.snapshot())
	expect("original_gate_closed", gate.visible and gate.collision_layer!=0)
	await physics_frame
	await physics_frame
	var player := Player.new()
	Player.install_inputs()
	root.add_child(player)
	player.set_physics_process(false)
	player.set_process_unhandled_input(false)
	for key in ids:
		player.global_position = probes[key]
		player.camera.look_at(w.targets[key],Vector3.UP)
		player.scan()
		expect("production_player_scan_"+str(key),player.target_id==key)
	var cast := PhysicsRayQueryParameters3D.create(Vector3(0,1.38,-24.81), Vector3(0,1.38,-27.32),1)
	var shut_hit: Dictionary=w.get_world_3d().direct_space_state.intersect_ray(cast)
	expect("closed_gate_blocks_real_ray",shut_hit.get("collider")==gate)

	s.interact("clinic_gate")
	expect("locked_before_evidence", not s.snapshot().completed.has("clinic_gate"))
	for id in ["clinic_a","clinic_b","clinic_c","clinic_sign","clinic_gate"]: s.interact(id)
	w.sync_state(s.snapshot())
	expect("original_gate_unlocked", "clinic_gate" in s.snapshot().completed and not gate.visible and gate.collision_layer==0)
	await physics_frame
	await physics_frame
	var open_hit: Dictionary = w.get_world_3d().direct_space_state.intersect_ray(cast)
	expect("unlocked_gate_ray_clear",open_hit.is_empty())
	player.free()
	expect("only_scenery", art.find_children("*","AudioStreamPlayer3D",true,false).is_empty() and not art.is_processing() and not art.is_physics_processing())
	var saved := s.snapshot().duplicate(true)
	var restored := Missions.new()
	restored.begin(1,saved)
	expect("restored_gate_evidence", "clinic_gate" in restored.snapshot().completed and "clinic_sign" in restored.snapshot().completed)
	var sideworld := World.new()
	sideworld.chapter=1
	root.add_child(sideworld)
	expect("annex_same_index_rejected", Art.mount(sideworld)==null)
	s.free(); restored.free()
	sideworld.free()
	w.free()
	print("CLINIC_TOTAL passes=",passes," failures=",failures)
	quit(1 if failures else 0)


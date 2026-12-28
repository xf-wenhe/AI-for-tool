extends Node3D
## Optional, campaign-only dressing for the R5 Deep-Well Clinic. Original equipment,
## finishes and printed instruments; no save/mission, physics, input or audio hooks.

const Instruments := preload("res://assets/pilot_clinic/clinic_instruments.glb")
const Textile := preload("res://assets/pilot_clinic/clinic_textile.gdshader")
const Document := preload("res://assets/pilot_clinic/clinic_document.gdshader")
const Architecture := preload("res://assets/pilot_clinic/clinic_architecture.gdshader")
const ROOT_NAME := &"ClinicPilotArt"
var _shadow_sources: Array[Light3D] = []


# Call exactly in the campaign build, AFTER clinic.gd and BEFORE SaltFinish.mount,
# so the original static transfer field uses the new practical-light energies.
static func mount(world: Node3D) -> Node3D:
	if not is_instance_valid(world) or world.get("chapter") != 1:
		return null
	var anchors = world.get("stations")
	if not anchors is Dictionary or not anchors.has("clinic_a") or not anchors.has("clinic_sign"):
		return null  # Echo Room uses chapter=1 too; this is not that annex.
	if not world.get("gates").has("clinic_gate"):
		return null
	var present := world.get_node_or_null(NodePath(String(ROOT_NAME))) as Node3D
	if present != null:
		return present
	var art := new()
	art.name = ROOT_NAME
	world.add_child(art)
	var model := Instruments.instantiate()
	model.name = "EvidenceWard"
	art.add_child(model)
	var stripped := art._strip_legacy(world)
	art.set_meta("r2_replaced_visuals",stripped)
	if stripped != 154:
		for mesh in model.get_children():
			if String(mesh.name).begins_with("R2_"):
				mesh.free()
	var update3 := art._strip_r3(world) if stripped == 154 else 0
	art.set_meta("r3_replaced_visuals",update3)
	if update3 != 46:
		for mesh in model.get_children():
			if String(mesh.name).begins_with("R3_"):
				mesh.free()
	else:
		var old_pillows := model.find_child("R2_FallbackPillows",true,false)
		if old_pillows:old_pillows.free()
	if stripped == 154:
		art._finish_local_meshes(world,model)
	art.call_deferred("_install_architecture",weakref(world))
	art._practicals(world)
	art.configure(bool(world.get("_economy")))
	return art


# Exact render-only replacement list for the sealed R5 layout. The _body,
# CollisionShape3D children, _occluder collision bodies, gates and mission
# maps are NEVER written. No wildcard by material alone, no layout inference.
const BED_CENTRES: Array[Vector3] = [
	Vector3(-11.82,0,18.68), Vector3(-21.44,0,7.12), Vector3(-23.42,0,18.68),
	Vector3(11.82,0,18.68), Vector3(21.44,0,7.12), Vector3(23.42,0,18.68),
	Vector3(11.82,0,-18.68), Vector3(21.44,0,-7.12), Vector3(23.42,0,-18.68),
	Vector3(-24.8,0,-12.3), Vector3(-.45,0,-11.41), Vector3(1.77,0,-5.57)
]


func _strip_legacy(w: Node3D) -> int:
	var parts = w.get("_parts")
	if not parts is Dictionary:
		return 0
	var expected: Array = []
	for bed in BED_CENTRES:
		for s: float in [-1.,1.]:
			for x: float in [-1.,1.]:
				# Existing cylinder tyre; original table leg (visual only).
				expected.append(["pipe:rubber:",bed+Vector3(.63*x,.125,1.26*s),Vector3(.272,.122,.272)])
				expected.append(["box:iron:",bed+Vector3(.690*x,.240,1.330*s),Vector3(.082,.48,.082)])
			expected.append(["box:chalk:",bed+Vector3(0,.9,1.405*s),Vector3(1.55,.59,.073)])
		expected.append(["box:bleach:",bed+Vector3(0,.703,0),Vector3(1.49,.241,2.71)])
		expected.append(["box:paper:",bed+Vector3(0,.86,-.95),Vector3(1.1,.19,.51)])
	# Exact signature document panel and decorative ink lines only. The clip,
	# seal ring and existing station label remain in the original kit.
	var area := Vector3(-.045,1.246,10.05)
	expected.append(["box:paper:",area,Vector3(.48,.685,.024)])
	for j in 9:
		expected.append(["box:varnish:",area+Vector3(-.029,.19-j*.041,.02),Vector3(.31-.016*(j%4),.011,.009)])
	var removals: Array = []
	for recipe in expected:
		var matches: Array = []
		for group in parts.keys():
			if not String(group).begins_with(recipe[0]):
				continue
			for t: Transform3D in parts[group]:
				if t.origin.distance_to(recipe[1]) < .002 and t.basis.get_scale().distance_to(recipe[2]) < .002:
					matches.append([group,t])
		# Validate the complete old footprint before recording any alteration.
		# In another edition the old bed must stay visible, rather than half
		# stripping a different visual group.
		if matches.size()!=1:
			push_warning("Clinic R2 visual exact-match unavailable at %s %s" % [recipe[0], recipe[1]])
			return 0
		removals.append(matches[0])
	var old_occ = w.get("_occluders")
	for pair in removals:
		parts[pair[0]].erase(pair[1])
		if parts[pair[0]].is_empty():
			parts.erase(pair[0])
		if old_occ is Dictionary:
			old_occ.erase(pair[1])
	return removals.size()


# Clip-board/phone original visible housing parts only: their StaticBody3D
# collision (and the text Label3D, orange ID strip, original knobs, clip/seal)
# is still the exact R5 production object. The four old sheet primitives are
# similarly replaced visually, never used as progress or enemy anchors.
func _strip_r3(w: Node3D) -> int:
	var parts = w.get("_parts")
	if not parts is Dictionary:
		return 0
	var expected: Array=[]
	for bed in BED_CENTRES:
		expected.append(["box:rail:",bed+Vector3(0,.528,0),Vector3(1.57,.124,2.85)])
	for p: Vector3 in [Vector3(-21.44,0,7.12),Vector3(21.44,0,7.12),
		Vector3(21.44,0,-7.12),Vector3(-.45,0,-11.41)]:
		expected.append(["ball:cloth:",p+Vector3(0,.863,0),Vector3(.94,.6,1.89)])
		expected.append(["box:cloth:",p+Vector3(0,.818,.49),Vector3(1.51,.093,1.42)])
	for record in [[Vector3(0,0,9.71),0.],[Vector3(-21.84,0,-14),PI/2.]]:
		var at:Vector3=record[0]
		var f:=Basis(Vector3.UP,record[1])
		var face:=at+f.z*.29
		expected.append(["box:rubber:",at+Vector3.UP*.065,Vector3(1.24,.13,.59)])
		expected.append(["box:iron:",at+Vector3.UP*.89,Vector3(1.15,1.64,.55)])
		expected.append(["box:black:",face+Vector3.UP*1.24,Vector3(1.04,.81,.058)])
		for i in 5:
			expected.append(["box:black:",face+Vector3.UP*(.18+.082*i)-f.x*.16,Vector3(.59,.034,.035)])
		if int(record[1])!=0:
			var area:=face+Vector3.UP*1.246+f.z*.05-f.x*.045
			for i in 9:
				expected.append(["box:rail:",area+Vector3.UP*(.225-i*.052)-f.x*.18,Vector3(.41,.025,.042)])
	expected.append(["box:rail:",Vector3(-.045,1.552,10.07),Vector3(.21,.082,.026)])
	var removals:Array=[]
	for recipe in expected:
		var matches:Array=[]
		for group in parts:
			if not String(group).begins_with(recipe[0]):continue
			for piece:Transform3D in parts[group]:
				if piece.origin.distance_to(recipe[1])<.002 and piece.basis.get_scale().distance_to(recipe[2])<.002:
					matches.append([group,piece])
		if matches.size()!=1:
			push_warning("Clinic R3 precise render match unavailable at %s %s" % [recipe[0],recipe[1]])
			return 0
		removals.append(matches[0])
	var occ=w.get("_occluders")
	for pair in removals:
		parts[pair[0]].erase(pair[1])
		if parts[pair[0]].is_empty():parts.erase(pair[0])
		if occ is Dictionary:occ.erase(pair[1])
	return removals.size()


# Swap ONLY the ShaderMaterial owned by this ordinary clinic's original
# SaltFinish. Must run once after its mount + batch has filled baked lamp and
# contact maps. No global material/other chapter is altered or re-baked.
func _install_architecture(reference: WeakRef) -> void:
	var w = reference.get_ref()
	if not is_instance_valid(w) or w.get_node_or_null(String(ROOT_NAME))!=self:
		return
	var finish=w.get("_finish")
	if finish==null:
		return
	var shell=finish.get("_surfaces") as ShaderMaterial
	if shell==null or shell.shader==null:
		return
	var parameters:Dictionary={}
	for key in ["grain","footprints","lamp_field","upper_deck","zone","economy","pilot_scan","pilot_col","pilot_arm","pilot_nor"]:
		parameters[key]=shell.get_shader_parameter(key)
	if int(parameters.get("zone",-1))!=1 or parameters["grain"]==null or parameters["footprints"]==null or parameters["lamp_field"]==null:
		return
	shell.shader=Architecture
	for key in parameters:
		shell.set_shader_parameter(key,parameters[key])
	set_meta("r3_architecture_bound",true)


func _finish_local_meshes(world: Node3D, model: Node3D) -> void:
	var textile := {
		"Washed linen mattress": Color("#69766d"),
		"Pressed hospital pillowcase": Color("#827e6c"),
		"Heavy woven drab privacy curtain": Color("#69746d"),
		"Washed heavy cotton cover": Color("#657669"),
		"Folded recovery blanket": Color("#68766e"),
		"Soft bound pillow": Color("#7b7f6d"),
		"Sewn linen binding": Color("#4b5b54")
	}
	for item: MeshInstance3D in model.find_children("*","MeshInstance3D",true,false):
		for i in item.mesh.get_surface_count():
			var base := item.mesh.surface_get_material(i) as StandardMaterial3D
			if base == null:
				continue
			if textile.has(base.resource_name):
				var cloth := ShaderMaterial.new()
				cloth.shader = Textile
				cloth.set_shader_parameter("grain",world.grain())
				cloth.set_shader_parameter("pigment",textile[base.resource_name])
				item.set_surface_override_material(i,cloth)
			elif base.resource_name=="Matte archival paper" and base.albedo_texture!=null:
				var paper := ShaderMaterial.new()
				paper.shader=Document
				paper.set_shader_parameter("page_texture",base.albedo_texture)
				item.set_surface_override_material(i,paper)
			elif base.resource_name=="Powered dim monitor glass" or (String(item.name)=="04_RhythmRecorder" and base.resource_name=="Clinic ink and enamel plate"):
				var display := base.duplicate() as StandardMaterial3D
				display.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
				display.emission_enabled=false
				item.set_surface_override_material(i,display)
			elif base.resource_name=="Non-marking conductive caster tyre" or (String(item.name) in ["R3_SignatureHousing","R3_IsolationIntercom"] and base.resource_name in ["Low sheen crinkle coated instrument enamel","Worn folded metal edge","Rubber isolation back and handgrips"]):
				var matte := base.duplicate() as StandardMaterial3D
				matte.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
				matte.roughness = .96
				item.set_surface_override_material(i,matte)


func _practicals(world: Node3D) -> void:
	# The five existing overhead tube runs and their real emitters stay in
	# place. Distinct ballast outputs form alternating pools, not synchronized
	# blinking. Never change a conditional rescue, save or mission light.
	for light: OmniLight3D in world.get("_fixtures"):
		var p := light.position
		if absf(p.x) < .03 and absf(p.y - 3.64) < .04:
			for setting: Array in [
				[24.33, .49, 6.15, Color("#cfdbd0")],
				[14.00, 1.98, 8.40, Color("#bdd9d6")],
				[2.00, .70, 5.45, Color("#efc68c")],
				[-10.0, 1.68, 7.55, Color("#bdd1cb")],
				[-18.0, .55, 5.35, Color("#afbfb8")],
			]:
				if absf(p.z-float(setting[0])) < .06:
					light.light_energy = setting[1]
					light.omni_range = setting[2]
					light.light_color = setting[3]
					break
		if p.distance_squared_to(Vector3(0,2.4,-31)) < .0001:
			# The existing opaque moving-state shutter now occludes its bridge practical.
			# Nothing is attached to a mission toggle; the original gate is authoritative.
			light.shadow_bias = .035
			_shadow_sources.append(light)
	_task_spot("LedgerWash", Vector3(-.36,2.85,8.76), Vector3(-1.22,1.24,8.90),
		Color("#d9e4d9"), 0.68, 3.85, 47.0)
	_task_spot("SideDoorTungsten", Vector3(8.28,2.64,14.79), Vector3(5.11,.15,14.5),
		Color("#ffae62"), 5.8, 8.45, 54.0)
	if int(get_meta("r3_replaced_visuals",0)) == 46:
		_task_spot("SignatureHoodTask",Vector3(-.045,1.612,10.155),Vector3(-.045,1.190,10.064),Color("#e4dcc4"),0.48,1.12,55.0)
	if int(get_meta("r2_replaced_visuals",0)) == 154:
		_task_spot("BufferPathWarm",Vector3(-11.3,.76,-2.63),Vector3(-13.2,.28,-.8),Color("#f0c38f"),1.35,5.7,62.0)
		_task_spot("BufferDepthWash",Vector3(-20.28,2.40,-2.58),Vector3(-18.7,.63,-.55),Color("#c0d0c4"),1.35,6.4,56.0)


func _task_spot(label_name: String, source: Vector3, target: Vector3, color: Color,
		power: float, reach: float, cone: float) -> void:
	var lamp := SpotLight3D.new()
	lamp.name = label_name
	lamp.position = source
	lamp.basis = Basis.looking_at((target-source).normalized(), Vector3.UP)
	lamp.light_color = color
	lamp.light_energy = power
	lamp.spot_range = reach
	lamp.spot_angle = cone
	lamp.spot_angle_attenuation = 1.18
	lamp.spot_attenuation = 1.22
	lamp.shadow_bias = .028
	lamp.distance_fade_enabled = true
	lamp.distance_fade_begin = 22.0
	lamp.distance_fade_length = 7.0
	add_child(lamp)
	_shadow_sources.append(lamp)


# Forward the existing world economy option here, not from a new settings file.
func configure(economy: bool) -> void:
	for source in _shadow_sources:
		source.shadow_enabled = not economy


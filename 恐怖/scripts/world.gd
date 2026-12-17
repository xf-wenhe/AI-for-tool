extends Node3D
## Stillwater Signal · handcrafted architectural kit. All coordinates are in metres.
## North is -Z. Anchor positions are floor contact points, never camera positions.
## Only sealed walls, solid furniture and railings block the searcher's sight.

const LAYOUTS := [
	preload("res://assets/world/dock.gd"),
	preload("res://assets/world/clinic.gd"),
	preload("res://assets/world/archive.gd"),
	preload("res://assets/world/pumps.gd"),
	preload("res://assets/world/tower.gd")
]
const Course := preload("res://assets/world/course.gd")
const Aftermath := preload("res://assets/world/aftermath.gd")
const Reprise := preload("res://assets/world/reprise.gd")
const Ferry := preload("res://assets/world/ferry.gd")
const ReturnLight := preload("res://assets/world/return_light.gd")
const TowerAfterimage := preload("res://assets/world/tower_afterimage.gd")
const Instruments := preload("res://assets/world/instruments.gd")
const CallBoard := preload("res://assets/world/call_board.gd")
const FieldCase := preload("res://assets/world/field_case.gd")
const LandmarkPolish := preload("res://assets/world/landmark_polish.gd")
const NEGATIVE_ROOM := "res://assets/world/echo_room.gd"
const WEATHERED := preload("res://assets/world/weathered.gdshader")
const TIDE := preload("res://assets/world/tide.gdshader")
const STORM := preload("res://assets/world/storm.gdshader")
# Pigment, roughness, metallic, surface family. Negative roughness marks a lamp.
const PALETTE := {
	"pier": ["536160", 0.65, 0.07, 1], "stone": ["7c817b", 0.82, 0.02, 1],
	"rock": ["394545", 0.85, 0.02, 1], "salt": ["b1ae98", 0.7, 0.0, 1],
	"plank": ["755947", 0.6, 0.0, 2], "oak": ["a0815c", 0.7, 0.0, 2],
	"tile": ["9aad9e", 0.49, 0.08, 3], "pool": ["427472", 0.51, 0.06, 3],
	"oxblood": ["823d32", 0.61, 0.3, 4], "iron": ["45565c", 0.47, 0.38, 4],
	"engine": ["457175", 0.56, 0.28, 4], "chalk": ["bac1ac", 0.6, 0.14, 4],
	"safety": ["cc803c", 0.46, 0.35, 4], "rust": ["804432", 0.66, 0.25, 4],
	"brass": ["b49050", 0.41, 0.52, 4], "tin": ["758c8e", 0.41, 0.47, 4],
	"grate": ["586269", 0.48, 0.4, 5], "rail": ["859494", 0.39, 0.48, 0],
	"black": ["141f22", 0.65, 0.1, 0], "rubber": ["242b2d", 0.79, 0.0, 0],
	"bleach": ["d4d4bd", 0.92, 0.0, 0], "paper": ["d9bf8e", 0.9, 0.0, 0],
	"varnish": ["5a3b2e", 0.43, 0.05, 2], "cloth": ["496560", 0.92, 0.0, 0],
	"red": ["ff5c3a", -1.3, 0.0, 0], "warm": ["ffca76", -1.35, 0.0, 0],
	"safe": ["8cf4e2", -1.2, 0.0, 0], "blue": ["8bc4dd", -0.92, 0.0, 0],
	"pearl": ["e3ead6", -1.2, 0.0, 0], "amber": ["d08542", -0.52, 0.0, 0],
	"ink": ["21353a", -0.54, 0.0, 0]
}
const CLIMATE := [
	# distant sea fog, ambient colour, energy, density, moon colour, key intensity
	["253e49","8da8bc",0.54,0.020,"b5d7e7",0.59],
	["1d3435","9cb0ae",0.43,0.023,"86b4aa",0.12],
	["352d31","baa18f",0.44,0.021,"ebc39e",0.16],
	["192832","7d91ae",0.58,0.018,"a0c4db",0.27],
	["353344","c3b4c2",0.47,0.012,"f5dac2",0.51]
]
const WARM := Color("f5b669")
const COOL := Color("82cdda")
const DANGER := Color("ff684b")
const SAFE := Color("87f6d5")

static var _grain: Texture2D
var chapter: int
var targets := {}
var probes := {}
var stations := {}
var gates := {}
var walks: Array = []
var locations: Array = []
var sea_material: ShaderMaterial
var _parts := {}
var _materials := {}
var _primitives := {}
var _body: StaticBody3D
var _font: SystemFont
var _status := {}
var _rotors: Array = []
var _rain: Array = []
var _motion := true
var _economy := false
var _moon: DirectionalLight3D
var _fixtures: Array[OmniLight3D] = []
var _bindings: Array = []
var _gauges: Array[Label3D] = []
var _power_lights: Array[Node3D] = []
var _lit := false
var _initial_sync := true
var _machinery := false
var course: Course
var aftermath: Aftermath
var crossing: Reprise
var ferry: Ferry
var return_light: ReturnLight
var tower_afterimage: TowerAfterimage
var instruments: Instruments
var call_board: CallBoard
var field_case: FieldCase
var echo_room: RefCounted
var signal_optics: Array[Node3D] = []


func build(index: int, spec: Dictionary) -> Dictionary:
	chapter = clampi(index, 0, LAYOUTS.size() - 1)
	name = "World_%02d" % (chapter + 1)
	prepare_kit()
	_climate()
	if chapter in [2,3]:
		instruments = Instruments.new()
	var level: Dictionary = LAYOUTS[chapter].build(self)
	if chapter==0:
		call_board = CallBoard.new(self)
	if chapter==2:
		instruments.add_reader(self)
	if chapter==4:
		return_light = ReturnLight.new(self)
		tower_afterimage = TowerAfterimage.new(signal_optics[0])
		add_child(tower_afterimage)
	field_case = FieldCase.new(self)
	course = Course.new(chapter,targets,probes)
	LandmarkPolish.dress(self,chapter)
	_batch()
	if chapter in [1,3,4]:
		aftermath = Aftermath.new(self)
	return _result(level,spec)


func build_ferry(spec: Dictionary) -> Dictionary:
	# Use the coastal sky profile, never call a campaign layout or afterstate.
	name = "AfterWatch"
	chapter = 4
	ferry = Ferry.new()
	prepare_kit()
	_climate()
	var level := ferry.build(self)
	course = Course.new(-1,targets,probes,ferry.links())
	_batch()
	return _result(level,spec)


func tide_zone(pos: Vector3) -> String:
	return ferry.zone(pos) if ferry != null else ""


func build_echo_relay(spec: Dictionary = {}) -> Dictionary:
	# Archive-only. Never replace a live campaign world; refuse a missing
	# optional asset before adding climate, geometry, or session state.
	if _body != null or not ResourceLoader.exists(NEGATIVE_ROOM):
		return {}
	var kit := ResourceLoader.load(NEGATIVE_ROOM) as Script
	if kit==null or not kit.can_instantiate():
		return {}
	var candidate = kit.new()
	if not candidate is RefCounted or not candidate.has_method("build") or not candidate.has_method("links") or not candidate.has_method("sync") or not candidate.has_method("zone"):
		return {}
	echo_room = candidate
	name = "NegativeRoom"
	chapter = 1
	prepare_kit()
	_climate()
	var level: Dictionary = echo_room.build(self)
	course = Course.new(-1,targets,probes,echo_room.links())
	return _result(level,spec)


func echo_zone(feet: Vector3) -> String:
	return echo_room.zone(feet) if echo_room != null else ""


func sync_echo(state: Dictionary,projection: Dictionary) -> void:
	if echo_room != null:
		echo_room.sync(self,state,projection)


func _result(level: Dictionary,spec: Dictionary) -> Dictionary:
	level["targets"] = targets
	level["probes"] = probes
	level["stations"] = stations
	level["walks"] = walks
	level["locations"] = locations
	level["title"] = spec.get("title", "")
	return level


func prepare_kit() -> void:
	if _body != null:
		return
	_body = StaticBody3D.new()
	_body.name = "Architecture"
	add_child(_body)
	_font = SystemFont.new()
	_font.font_names = PackedStringArray(["Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "SimHei"])
	_font.font_weight = 600
	_font.fallbacks = [preload("res://assets/core/NotoSansCJKsc-Regular.otf")]


func configure(options: Dictionary) -> void:
	_economy = bool(options.get("performance", false))
	if _moon != null:
		_moon.shadow_enabled = not _economy and (chapter == 0 or chapter == 4)
	for fixture in _fixtures:
		fixture.distance_fade_begin = 21.0 if _economy else 34.0
		fixture.distance_fade_length = 8.0 if _economy else 12.0
	for surface in _materials.values():
		if surface is ShaderMaterial:
			surface.set_shader_parameter("economy", _economy)
	_motion = not bool(options.get("reduced_motion", false))
	if ferry != null:
		ferry.configure(not _motion,_economy)
	if crossing != null:
		crossing.configure(not _motion)
	if return_light != null:
		return_light.configure(not _motion)
	if tower_afterimage != null:
		tower_afterimage.configure(not _motion)
	if sea_material != null:
		sea_material.set_shader_parameter("motion", 1.0 if _motion else 0.0)
	for rain in _rain:
		var count: int = rain.get_meta("normal_density")
		var limit := maxi(60, roundi(count * 0.28)) if _economy else count
		if rain.amount != limit:
			rain.amount = limit
		rain.emitting = _motion


func open_crossing() -> void:
	crossing = Reprise.new()
	crossing.build(self)


func challenge_tick(delta: float, pos: Vector3) -> Dictionary:
	return crossing.tick(delta,pos) if crossing != null else {}


func challenge_step(pos: Vector3, weight: float) -> Dictionary:
	return crossing.step(pos,weight) if crossing != null else {}


func guard_use(id: String) -> String:
	return crossing.guard(id) if crossing != null else ""


func waypoint_for(player_position: Vector3, target_id: String) -> Vector3:
	if course != null:
		return course.waypoint(player_position,target_id)
	return targets.get(target_id, player_position)


func sync_state(state: Dictionary) -> void:
	if field_case != null:
		field_case.sync(state)
	var done: Array = Array(state.get("completed", [])).duplicate()
	done.append_array(state.get("active", []))
	if ferry != null:
		ferry.sync(self,state,done)
	if course != null:
		course.sync_state(done)
	var fault := bool(state.get("archive_fault", false))
	var pressure := int(state.get("pressure",0))
	var channels := {"seal":"封存","air":"广播","proof":"公开时码"}
	_machinery = bool(state.get("machinery",false))
	for sign in _gauges:
		match chapter:
			2:
				sign.text = "！ 卡 带    /    复 位" if fault else "载 带 就 绪"
				sign.modulate = DANGER if fault else SAFE
			3:
				sign.text = ("过载  " if pressure>7 else "压力  ") + ("%d / 7" % pressure)
				sign.modulate = DANGER if pressure>7 else (SAFE if pressure==7 else WARM)
			4:
				sign.text = "预案  /  " + str(channels.get(state.get("channel",""),"待监听"))
				sign.modulate = SAFE if state.get("channel","")=="proof" else WARM
	for item in _bindings:
		var subject: Node3D = item[1]
		subject.visible = done.has(item[0]) == item[2]
	var power := done.has("dock_power")
	if _lit != power or _initial_sync:
		_lit = power
		for i in _power_lights.size():
			var lamp := _power_lights[i]
			if power and not _initial_sync and _motion:
				var fade := create_tween()
				fade.tween_interval(float(i)*0.22)
				fade.tween_property(lamp,"scale",Vector3.ONE,0.23).from(Vector3(0.01,1,1))
			lamp.visible = power
	_initial_sync = false
	if aftermath != null:
		aftermath.sync(state)
	if tower_afterimage != null:
		tower_afterimage.sync(state)
	if instruments != null:
		instruments.sync(state)
	if call_board != null:
		call_board.sync(state)
	if crossing != null:
		crossing.sync(state)
	for id in _status:
		var completed: bool = done.has(id)
		var indicator: MeshInstance3D = _status[id][0]
		indicator.material_override = material("safe" if completed else "warm")
		var mark: Label3D = _status[id][1]
		mark.text = "OK" if completed else "◇"
		if fault and id in ["archive_a","archive_b","archive_c","archive_deck"]:
			mark.text = "!"
			indicator.material_override = material("red")
	for id in gates:
		var door: StaticBody3D = gates[id]
		var open: bool = done.has(id)
		door.visible = not open
		door.collision_layer = 0 if open else 1
		door.collision_mask = 0 if open else 1


func _process(delta: float) -> void:
	if return_light != null and _motion:
		return_light.watch(get_parent(),delta)
	if _motion and (chapter != 3 or _machinery):
		for rotor in _rotors:
			var swivel: Node3D = rotor[0]
			if swivel.visible:
				swivel.rotate_object_local(rotor[1], delta * float(rotor[2]))


func _climate() -> void:
	var a: Array = CLIMATE[chapter]
	if ferry != null:
		a = ["453746","c8b5ba",0.57,0.015,"f5bf9e",0.48]
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(a[0])
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(a[1])
	env.ambient_light_energy = a[2]
	env.fog_enabled = true
	env.fog_light_color = Color(a[0])
	env.fog_density = a[3]
	env.fog_sky_affect = 1.0
	if chapter == 0 or chapter == 4:
		var sky_material := ShaderMaterial.new()
		sky_material.shader = STORM
		sky_material.set_shader_parameter("weather",grain())
		sky_material.set_shader_parameter("horizon",Color(a[0]))
		if chapter == 4:
			sky_material.set_shader_parameter("source_direction",Vector3(0.42,0.20,-0.83))
			sky_material.set_shader_parameter("zenith",Color("181629"))
			sky_material.set_shader_parameter("silver",Color("d2b0ad"))
		env.sky = Sky.new()
		env.sky.sky_material = sky_material
		env.sky.radiance_size = Sky.RADIANCE_SIZE_64
		env.background_mode = Environment.BG_SKY
		env.fog_sky_affect = 0.105
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 1.14
	env.tonemap_white = 3.4
	var atmosphere := WorldEnvironment.new()
	atmosphere.name = "SaltHaze"
	atmosphere.environment = env
	add_child(atmosphere)
	var moon := DirectionalLight3D.new()
	moon.light_color = Color(a[4])
	moon.light_energy = a[5]
	moon.rotation_degrees = Vector3(-43, -29 + 31 * chapter, 0)
	moon.shadow_enabled = chapter == 0 or chapter == 4
	moon.directional_shadow_max_distance = 54.0
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	add_child(moon)
	_moon = moon


func grain() -> Texture2D:
	if _grain == null:
		var broad := FastNoiseLite.new()
		broad.seed = 1709
		broad.frequency = 0.024
		broad.fractal_octaves = 4
		var mist := broad.get_seamless_image(256, 256, false, false, 0.17)
		var pixels := Image.create(256, 256, false, Image.FORMAT_RGB8)
		var random := RandomNumberGenerator.new()
		random.seed = 171717
		for y in 256:
			for x in 256:
				var wet := mist.get_pixel(x, y).r
				var streak := mist.get_pixel((x * 5) % 256, y).r
				pixels.set_pixel(x, y, Color(wet, random.randf(), streak))
		pixels.generate_mipmaps()
		_grain = ImageTexture.create_from_image(pixels)
	return _grain


func material(key: String) -> Material:
	if _materials.has(key):
		return _materials[key]
	var recipe: Array = PALETTE[key]
	var pigment := Color(recipe[0])
	if recipe[1] < 0:
		var glow := StandardMaterial3D.new()
		glow.albedo_color = pigment
		glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		glow.emission_enabled = true
		glow.emission = pigment
		glow.emission_energy_multiplier = -float(recipe[1])
		_materials[key] = glow
	else:
		var surface := ShaderMaterial.new()
		surface.shader = WEATHERED
		surface.set_shader_parameter("pigment", pigment)
		surface.set_shader_parameter("shine", recipe[1])
		surface.set_shader_parameter("metal", recipe[2])
		surface.set_shader_parameter("pattern", recipe[3])
		surface.set_shader_parameter("grain", grain())
		surface.set_shader_parameter("economy", _economy)
		_materials[key] = surface
	return _materials[key]


func _primitive(kind: String) -> Mesh:
	if not _primitives.has(kind):
		if kind == "box":
			_primitives[kind] = BoxMesh.new()
		elif kind == "ball":
			var sphere := SphereMesh.new()
			sphere.radial_segments = 20
			sphere.rings = 10
			_primitives[kind] = sphere
		else:
			var tube := CylinderMesh.new()
			tube.radial_segments = 28 if kind == "silo" else 10
			tube.rings = 1
			tube.height = 1.0
			_primitives[kind] = tube
	return _primitives[kind]


func _piece(kind: String, key: String, p: Vector3, dimensions: Vector3, frame: Basis) -> void:
	# Local batches keep compatibility-renderer lights near what they illuminate.
	var cell := Vector2i(floori(p.x / 21.0), floori(p.z / 21.0))
	if PALETTE[key][1] < 0:
		cell = Vector2i.ZERO
	var group := "%s:%s:%d:%d" % [kind, key, cell.x, cell.y]
	if not _parts.has(group):
		_parts[group] = []
	_parts[group].append(Transform3D(frame * Basis.from_scale(dimensions), p))


func _batch(parent: Node3D = null) -> void:
	var host: Node3D = self if parent == null else parent
	for group in _parts:
		var fields: PackedStringArray = group.split(":")
		var instances: Array = _parts[group]
		var buffer := MultiMesh.new()
		buffer.transform_format = MultiMesh.TRANSFORM_3D
		buffer.mesh = _primitive(fields[0])
		buffer.instance_count = instances.size()
		for i in instances.size():
			buffer.set_instance_transform(i, instances[i])
		var model := MultiMeshInstance3D.new()
		model.multimesh = buffer
		model.material_override = material(fields[1])
		if PALETTE[fields[1]][1] < 0:
			model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		host.add_child(model)
	_parts.clear()


func _collider(p: Vector3, size: Vector3, basis_: Basis, parent: StaticBody3D = null) -> void:
	var shape := BoxShape3D.new()
	shape.size = size
	var part := CollisionShape3D.new()
	part.transform = Transform3D(basis_, p)
	part.shape = shape
	var owner_body := _body if parent == null else parent
	owner_body.add_child(part)


func box(p: Vector3, size: Vector3, key: String, solid := false, axes := Basis.IDENTITY) -> void:
	_piece("box", key, p, size, axes)
	if solid:
		_collider(p, size, axes)


func beam(a: Vector3, b: Vector3, width: float, key: String, solid := false, depth := 0.0) -> void:
	var v := b - a
	box((a + b) * 0.5, Vector3(width, v.length(), width if depth == 0.0 else depth),
			key, solid, Basis(Quaternion(Vector3.UP, v.normalized())))


func pipe(a: Vector3, b: Vector3, radius: float, key: String) -> void:
	var v := b - a
	var diameter := radius * 2.0
	_piece("silo" if radius > 0.32 else "pipe", key, (a + b) * 0.5,
		Vector3(diameter, v.length(), diameter), Basis(Quaternion(Vector3.UP, v.normalized())))


func ball(p: Vector3, size: Vector3, key: String) -> void:
	_piece("ball", key, p, size, Basis.IDENTITY)


func cable(a: Vector3, b: Vector3, sag: float, radius := 0.038, key := "rubber") -> void:
	var prev := a
	for i in range(1, 13):
		var t := float(i) / 12.0
		var point := a.lerp(b, t) - Vector3.UP * (4 * t * (1 - t) * sag)
		pipe(prev, point, radius, key)
		prev = point


func hoop(center: Vector3, normal: Vector3, radius: float, tube: float, key: String, sides := 24) -> void:
	var u := Vector3.RIGHT if absf(normal.x) < 0.75 else Vector3.UP
	var v := normal.cross(u).normalized()
	u = v.cross(normal).normalized()
	var last := center + radius * u
	for i in range(1, sides + 1):
		var t := TAU * float(i) / sides
		var point := center + radius * (cos(t) * u + sin(t) * v)
		pipe(last, point, tube, key)
		last = point


func slab(x1: float, x2: float, z1: float, z2: float, y: float, key := "pier", depth := 0.36) -> void:
	box(Vector3((x1 + x2) * 0.5, y - depth * 0.5, (z1 + z2) * 0.5),
		Vector3(absf(x2 - x1), depth, absf(z2 - z1)), key, true)


func wall_x(z: float, x1: float, x2: float, y: float, h: float, key := "stone", thick := 0.32) -> void:
	box(Vector3((x1 + x2) * 0.5, y + h * 0.5, z), Vector3(absf(x2 - x1), h, thick), key, true)


func wall_z(x: float, z1: float, z2: float, y: float, h: float, key := "stone", thick := 0.32) -> void:
	box(Vector3(x, y + h * 0.5, (z1 + z2) * 0.5), Vector3(thick, h, absf(z2 - z1)), key, true)


func rail(a: Vector3, b: Vector3, key := "safety", solid := true) -> void:
	var length := a.distance_to(b)
	var count := ceili(length / 2.35)
	for i in range(count + 1):
		var foot := a.lerp(b, float(i) / count)
		pipe(foot, foot + Vector3.UP * 1.08, 0.046, "iron")
		box(foot + Vector3.UP * 0.04, Vector3(0.19,0.08,0.19), "rail")
	for h in [0.52, 1.05]:
		pipe(a + Vector3.UP * h, b + Vector3.UP * h, 0.043, key)
	if solid:
		var dir := b - a
		_collider((a + b) * 0.5 + Vector3.UP * 0.48, Vector3(0.105,1.09,length),
				Basis.looking_at(dir.normalized(), Vector3.UP))


func ramp(a: Vector3, b: Vector3, width: float, key := "grate", steps := false) -> void:
	# A continuous floor collider. Small rendered treads have no protruding lips.
	var dir := (b - a).normalized()
	var frame := Basis.looking_at(dir, Vector3.UP)
	var length := a.distance_to(b)
	var side := frame.x * (width * 0.5 - 0.075)
	box((a + b) * 0.5 - frame.y * 0.135, Vector3(width, 0.27, length), key, true, frame)
	var count := ceili(absf(b.y - a.y) / 0.18) if steps else ceili(length / 1.55)
	for i in count:
		var point := a.lerp(b, (float(i) + 0.5) / count)
		if steps:
			var flat := Basis.looking_at(Vector3(dir.x,0,dir.z).normalized(), Vector3.UP)
			var depth := Vector2(b.x - a.x,b.z - a.z).length() / count
			box(point - Vector3.UP * 0.053, Vector3(width,0.14,depth), key, false, flat)
			box(point + Vector3.UP * 0.022 + flat.z * (depth * 0.41),
					Vector3(width,0.011,0.036),"brass",false,flat)
		else:
			box(point + frame.y * 0.012, Vector3(width,0.025,0.075),"rail",false,frame)
	# At the exact high seam Godot can choose the short end-face normal
	# rather than the floor normal for downward probes. A 4 mm steel nosing
	# overlaps by 20 mm and gives both the walker and Listener a flat support.
	var crest := a if a.y>b.y else b
	var horizontal := Basis.looking_at(Vector3(dir.x,0,dir.z).normalized(),Vector3.UP)
	box(crest-Vector3.UP*0.028,Vector3(width-0.045,0.064,0.04),"rail",true,horizontal)
	rail(a + side, b + side)
	rail(a - side, b - side)
	walks.append([a,b])


func text3(words: String, p: Vector3, size: float, yaw := 0.0, tone := Color("f5e4c0")) -> Label3D:
	var label := Label3D.new()
	label.font = _font
	label.font_size = 56
	label.pixel_size = size / 56.0
	label.text = words
	label.outline_size = 4
	label.outline_modulate = Color("172329")
	label.modulate = tone
	label.position = p
	label.rotation.y = yaw
	label.visibility_range_end = 43.0
	label.double_sided = false
	add_child(label)
	return label


func plaque(words: String, p: Vector3, size: float, yaw := 0.0, width := 0.0, key := "iron") -> void:
	var turn := Basis(Vector3.UP, yaw)
	var span := width if width > 0.0 else size * (words.length() + 1.5)
	box(p, Vector3(span, size * 1.72, 0.10),key,false,turn)
	box(p + turn.x * (0.1 * size - 0.5 * span) + turn.z * 0.055,
		Vector3(size * 0.19, size * 1.65,0.02),"amber",false,turn)
	text3(words, p + turn.z * 0.061, size, yaw)


func light(p: Vector3, tint: Color, power := 2.3, radius := 8.0) -> OmniLight3D:
	var source := OmniLight3D.new()
	source.position = p
	source.light_color = tint
	source.light_energy = power
	source.omni_range = radius
	source.omni_attenuation = 1.25
	source.distance_fade_enabled = true
	source.distance_fade_begin = 34.0
	source.distance_fade_length = 12.0
	add_child(source)
	_fixtures.append(source)
	return source


func strip(p: Vector3, tint := COOL, span := 1.8, yaw := 0.0, power := 2.45, radius := 9.5) -> void:
	var frame := Basis(Vector3.UP, yaw)
	box(p, Vector3(span+0.22,0.16,0.46), "iron",false,frame)
	for side in [-1,1]:
		var origin: Vector3 = p + frame.z * (side * 0.116) - Vector3.UP * 0.094
		pipe(origin - frame.x * (span * 0.5), origin + frame.x * (span * 0.5),
				0.052,"warm" if tint == WARM else "blue")
	light(p - Vector3.UP * 0.39, tint, power, radius)


func scenery_mesh(parent: Node3D, kind: String, p: Vector3, size: Vector3, key: String,
		axes := Basis.IDENTITY) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = _primitive(kind)
	node.transform = Transform3D(axes * Basis.from_scale(size), p)
	node.material_override = material(key)
	parent.add_child(node)
	return node


func rotor(p: Vector3, axis: Vector3, speed: float) -> Node3D:
	var node := Node3D.new()
	node.position = p
	add_child(node)
	_rotors.append([node,axis,speed])
	return node


func sea(p: Vector3, size: Vector2, strength := 1.0) -> void:
	if sea_material == null:
		sea_material = ShaderMaterial.new()
		sea_material.shader = TIDE
		sea_material.set_shader_parameter("grain", grain())
		sea_material.set_shader_parameter("height_scale", strength)
	var surface := PlaneMesh.new()
	surface.size = size
	surface.subdivide_width = clampi(ceili(size.x / 0.95), 3, 192)
	surface.subdivide_depth = clampi(ceili(size.y / 0.95), 3, 192)
	var ground := MeshInstance3D.new()
	ground.position = p
	ground.mesh = surface
	ground.material_override = sea_material
	ground.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ground)


func rain_zone(p: Vector3, half: Vector3, density := 1.3) -> void:
	# Per-zone showers leave roofs and the interiors underneath actually dry.
	var drops := CPUParticles3D.new()
	drops.position = p
	drops.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	drops.emission_box_extents = Vector3(half.x, 0.25, half.z)
	drops.amount = clampi(ceili(half.x * half.z * density * 4.0), 80, 2800)
	drops.direction = Vector3(-0.12,-1,0).normalized()
	drops.initial_velocity_min = 12.6
	drops.initial_velocity_max = 15.0
	drops.gravity = Vector3(0,-4.0,0)
	drops.spread = 2.4
	drops.lifetime = 2.0 * half.y / 15.3
	drops.preprocess = drops.lifetime
	drops.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var streak := BoxMesh.new()
	streak.size = Vector3(0.008,0.23,0.008)
	var effect := StandardMaterial3D.new()
	effect.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	effect.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	effect.albedo_color = Color(0.62,0.77,0.82,0.31)
	streak.material = effect
	drops.mesh = streak
	drops.set_meta("normal_density",drops.amount)
	add_child(drops)
	_rain.append(drops)


func gate(id: String, foot: Vector3, width: float, height: float, yaw := 0.0) -> void:
	var panel := StaticBody3D.new()
	panel.name = "Shutter_" + id
	panel.position = foot
	panel.rotation.y = yaw
	add_child(panel)
	gates[id] = panel
	_collider(Vector3.UP * (height/2),Vector3(width,height,0.25),Basis.IDENTITY,panel)
	scenery_mesh(panel,"box",Vector3.UP * (height/2),Vector3(width,height,0.2),"iron")
	for i in range(1, int(height * 3)):
		scenery_mesh(panel,"box",Vector3.UP * (i/3.0),Vector3(width,0.045,0.24),"rail")
	scenery_mesh(panel,"box",Vector3(0,1.46,0.14),Vector3(0.8,0.12,0.04),"red")


func station(id: String, label: String, foot: Vector3, yaw := 0.0, style := "screen") -> void:
	assert(not stations.has(id), "Duplicate interaction: " + id)
	var frame := Basis(Vector3.UP, yaw)
	var r := frame.x
	var f := frame.z
	var u := Vector3.UP
	var shelter := id.begins_with("hide")
	var safe := id.begins_with("save")
	var body := StaticBody3D.new()
	body.name = id
	body.position = foot
	body.rotation.y = yaw
	body.set_meta("id", id)
	body.set_meta("label", label)
	add_child(body)
	stations[id] = body
	targets[id] = foot + u * 1.35 + f * 0.29
	probes[id] = foot + f * 1.93 + u * 0.035
	var height := 2.15 if shelter else 1.8
	var front := 0.42 if shelter else 0.29
	_collider(u * (height * 0.5), Vector3(1.23,height,front*2.0), Basis.IDENTITY,body)
	if shelter:
		box(foot + u * 1.07,Vector3(1.21,2.14,0.82),"engine",false,frame)
		for side in [-1,1]:
			var face: Vector3 = foot + r * (side * 0.30) + f * 0.425
			box(face + u * 1.06,Vector3(0.54,1.97,0.035),"iron",false,frame)
			for j in 5:
				box(face + f*0.03 + u * (1.55 + 0.055*j),Vector3(0.39,0.024,0.024),"black",false,frame)
			pipe(face + f*0.06 + u*0.76,face + f*0.06 + u*1.05,0.022,"brass")
		text3("隐蔽",foot + f*0.465 + u*1.27,0.137,yaw,Color("92d3df"))
		box(foot + f*0.46 + u*2.03,Vector3(0.33,0.045,0.032),"blue",false,frame)
		return
	var color := "engine" if safe else "iron"
	var face: Vector3 = foot + f * front
	box(foot + u*0.065,Vector3(1.24,0.13,0.59),"rubber",false,frame)
	box(foot + u*0.89,Vector3(1.15,1.64,0.55),color,false,frame)
	box(face + u*1.24,Vector3(1.04,0.81,0.058),"black",false,frame)
	for i in 5:
		box(face + u * (0.18 + 0.082*i) - r*0.16,Vector3(0.59,0.034,0.035),"black",false,frame)
	box(face + u*0.685, Vector3(1.16,0.115,0.058),"safe" if safe else "safety",false,frame)
	text3(label,face + f*0.051 + u*0.703,minf(0.121,0.98/label.length()),yaw)
	var area := face + u*1.246 + f*0.05 - r*0.045
	match style:
		"valve":
			var hub := area + f * 0.09
			pipe(area - f * 0.11, hub,0.12,"brass")
			hoop(hub, f, 0.316,0.036,"oxblood")
			for i in 3:
				var spoke := Basis(f,float(i)*PI/3) * r * 0.315
				pipe(hub - spoke,hub + spoke,0.021,"safety")
			pipe(hub,hub + f*0.039,0.088,"tin")
		"paper":
			box(area,Vector3(0.48,0.685,0.024),"paper",false,frame)
			box(area + u*0.306 + f*0.02,Vector3(0.21,0.082,0.026),"rail",false,frame)
			for j in 9:
				box(area + f*0.02 + u * (0.19 - j*0.041) - r*0.029,
					Vector3(0.31 - 0.016*(j%4),0.011,0.009),"varnish",false,frame)
			hoop(area + f*0.027 + r*0.11 - u*0.22,f,0.068,0.008,"oxblood",12)
		"radio":
			for j in 9:
				box(area + u * (0.225 - j*0.052) - r*0.18,Vector3(0.41,0.025,0.042),"rail",false,frame)
			for j in 2:
				var knob := area + r*0.23 + u*(0.111 - j*0.239)
				pipe(knob,knob + f*0.094,0.083,"tin")
			box(area + u*0.326,Vector3(0.71,0.04,0.04),"amber",false,frame)
			pipe(foot + u*1.72 - r*0.41,foot + u*2.47 - r*0.49,0.016,"rail")
		"tape":
			for side in [-1,1]:
				var reel: Vector3 = area + r*(0.196*side) + u*0.067
				pipe(reel,reel+f*0.032,0.167,"tin")
				pipe(reel,reel+f*0.055,0.057,"black")
				hoop(reel + f*0.042,f,0.11,0.019,"varnish",16)
			box(area - u*0.182,Vector3(0.67,0.077,0.03),"amber",false,frame)
		"lens":
			hoop(area,f,0.316,0.045,"brass")
			ball(area,Vector3(0.54,0.54,0.54),"blue")
			for j in 4:
				hoop(area + f*(0.06*j),f,0.283 - j*0.022,0.011,"pearl")
		"key":
			box(area,Vector3(0.37,0.54,0.04),"safety",false,frame)
			box(area + u*0.085 + f*0.029,Vector3(0.35,0.11,0.032),"rubber",false,frame)
			text3("N - 17",area + f*0.056 - u*0.096,0.1,yaw)
		"switch":
			for i in 3:
				var strip_center := area + r * (0.22*i - 0.22)
				box(strip_center,Vector3(0.17,0.56,0.046),"tin",false,frame)
				pipe(strip_center,strip_center + u*0.101 + f*0.11,0.037,"rubber")
				box(strip_center + u*0.105 + f*0.11,Vector3(0.134,0.08,0.071),"safety",false,frame)
		_:
			box(area,Vector3(0.704,0.45,0.051),"ink",false,frame)
			for i in range(16):
				var height_i := 0.055 + absf(sin(i*1.13)) * 0.17
				box(area + r*(i*0.039 - 0.29) + f*0.033,
					Vector3(0.018,height_i,0.009),"safe" if safe else "amber",false,frame)
	var beacon := scenery_mesh(body,"box",Vector3(0.0,1.783,0.03),
		Vector3(1.11,0.083,0.49),"safe" if safe else "warm")
	if not safe:
		var mark := text3("◇",face + f*0.06 + r*0.426 + u*1.53,0.131,yaw)
		if id=="dock_radio":
			# The receiver can rest in either cradle position above this lamp.
			mark.position = face + f*0.076 + r*0.165 + u*0.91
		_status[id] = [beacon,mark]
	else:
		text3("S A V E",face + f*0.12 + u*0.91,0.099,yaw,SAFE)
	light(foot + u*1.99 + f*0.77, SAFE if safe else WARM, 1.42 if safe else 0.76,4.6)


func crate(p: Vector3, size := Vector3(1.8,1.5,1.7), key := "oak") -> void:
	box(p + Vector3.UP * size.y * 0.5,size,key,true)
	for sign_x in [-1,1]:
		for sign_z in [-1,1]:
			var leg: Vector3 = p + Vector3(size.x * sign_x,0,size.z * sign_z)*0.498
			beam(leg,leg + Vector3.UP*size.y,0.104,"iron")
	for sign_z in [-1,1]:
		var face: Vector3 = p + Vector3.BACK * size.z * sign_z * 0.504
		beam(face - Vector3.RIGHT * size.x * 0.46 + Vector3.UP * 0.085,
			face + Vector3.RIGHT * size.x * 0.46 + Vector3.UP*(size.y - 0.085),0.084,"brass")


func table(p: Vector3, width: float, depth: float, height := 0.88, key := "oak") -> void:
	box(p + Vector3.UP * (height-0.062),Vector3(width,0.124,depth),key)
	for side in [-1,1]:
		for z in [-1,1]:
			var leg: Vector3 = p + Vector3(side * (width * 0.5 - 0.095),0,z*(depth * 0.5 - 0.095))
			beam(leg,leg + Vector3.UP * (height-0.11),0.082,"iron")
	_collider(p + Vector3.UP * height * 0.5,Vector3(width,height,depth),Basis.IDENTITY)


func condition(id: String, subject: Node3D, after := true) -> void:
	subject.visible = not after
	_bindings.append([id,subject,after])


func readout(p: Vector3, yaw := 0.0, width := 2.71) -> void:
	var frame := Basis(Vector3.UP,yaw)
	box(p,Vector3(width,0.44,0.071),"rubber",false,frame)
	var display := text3("",p + frame.z*0.048,0.218,yaw,SAFE)
	_gauges.append(display)


func circuit_lamp(p: Vector3) -> void:
	var bulb := Node3D.new()
	bulb.position = p
	bulb.visible = false
	add_child(bulb)
	box(p+Vector3.UP*0.11,Vector3(1.44,0.16,0.31),"iron")
	scenery_mesh(bulb,"box",Vector3.ZERO,Vector3(1.29,0.081,0.21),"warm")
	var source := light(p-Vector3.UP*0.27,WARM,1.75,7.33)
	source.reparent(bulb,true)
	_power_lights.append(bulb)


func glove(p: Vector3, yaw: float, id: String, after: bool) -> Node3D:
	# Tang Ting's glove: blue thread on the ring finger, not a generic pickup.
	var hand := Node3D.new()
	hand.position = p
	hand.rotation.y = yaw
	add_child(hand)
	scenery_mesh(hand,"ball",Vector3.ZERO,Vector3(0.214,0.225,0.079),"safety")
	scenery_mesh(hand,"box",Vector3(0,-0.135,0),Vector3(0.18,0.106,0.065),"safety")
	scenery_mesh(hand,"box",Vector3(0,-0.155,0),Vector3(0.19,0.039,0.078),"rubber")
	for i in 4:
		var h: float = [0.119,0.151,0.171,0.145][i]
		var x := (float(i)-1.5)*0.049
		scenery_mesh(hand,"ball",Vector3(x,0.058+h*0.41,0),Vector3(0.053,h,0.06),"safety")
	for j in 3:
		scenery_mesh(hand,"box",Vector3(-0.025,0.134+j*0.016,0.028),Vector3(0.054,0.008,0.011),"blue")
	scenery_mesh(hand,"ball",Vector3(0.113,0.046,0.017),Vector3(0.071,0.18,0.072),"safety",Basis(Vector3.BACK,-0.52))
	condition(id,hand,after)
	return hand


func location(title: String, p: Vector3, radius: float) -> void:
	locations.append({"title":title, "position":p, "radius":radius})


extends Node3D

# Optional rehearsal room. Uses the same collision, interaction and UI code as the campaign;
# never writes a campaign checkpoint.
const Architecture := preload("res://scripts/world.gd")
const Keys := preload("res://scripts/input_bindings.gd")
const INK := Color("#1f3339")
const FRAME := Color("#455859")
const BRASS := Color("#d19659")
const LIGHT := Color("#a9ece1")
const PARCHMENT := Color("#e4e0c8")
const ORDER := ["bell2", "bell3", "bell1"]
const ROOMS := {
	"panel": "查看留声板", "bell1": "敲击  Ⅰ", "bell2": "敲击  Ⅱ",
	"bell3": "敲击  Ⅲ", "exit": "开启交接门", "hide": "躲入器材柜"
}
var done := []
var targets := {}
var probes := {}
var lights := {}
var _kit: Architecture
var _gate_sign: Label3D
var _type: SystemFont
var _materials := {}


func spec(_chapter: int) -> Dictionary:
	return {"title": "岸检站", "intro": "WASD 移动，鼠标转向。靠近前方留声板，看向它并按 E。"}


func build(_index: int, _spec: Dictionary) -> Dictionary:
	_kit = Architecture.new()
	_kit.name = "SignalRoom"
	add_child(_kit)
	_kit.prepare_kit()
	_type = SystemFont.new()
	_type.font_names = PackedStringArray(["Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC"])
	_type.fallbacks = [preload("res://assets/core/NotoSansCJKsc-Regular.otf")]
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("#45646c")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#a4c4cb")
	env.ambient_light_energy = .40
	env.fog_enabled = true
	env.fog_light_color = Color("#2d4c52")
	env.fog_density = .022
	var mist := WorldEnvironment.new()
	mist.environment = env
	add_child(mist)
	_block(Vector3(0, -.2, 0), Vector3(24, .4, 24), Color("#4b5a59"))
	_block(Vector3(0, 5.2, 0), Vector3(24, .4, 24), INK)
	for s in [-1, 1]:
		_block(Vector3(0, 2.5, s * 12), Vector3(24, 5, .3), FRAME)
		_block(Vector3(s * 12, 2.5, 0), Vector3(.3, 5, 24), FRAME)
		_block(Vector3(0, 1., s * 11.8), Vector3(24, .09, .1), BRASS, false)
		for z in range(-10, 11, 4):
			_block(Vector3(s * 11.68, 2.5, z), Vector3(.38, 5., .20), INK)
			_block(Vector3(s * 11.8, 3.36, z), Vector3(.14, 1.4, 3.6), LIGHT, false, .63)
			for line in [-1, 0, 1]:
				_block(Vector3(s * 11.70, 3.36, z + line * 1.05), Vector3(.13, 1.40, .055), INK, false)
		for x in [-8., -3.8, 3.8, 8.]:
			_kit.box(Vector3(x, 4.76, s * 6), Vector3(1.86, .16, .44), "black")
			_kit.box(Vector3(x, 4.67, s * 6), Vector3(1.58, .04, .11), "safe")
			var glow := OmniLight3D.new()
			glow.light_color = LIGHT
			glow.light_energy = .92
			glow.omni_range = 9.7
			glow.position = Vector3(x, 4.25, s * 6)
			add_child(glow)
		for z in range(-11, 12, 2):
			_block(Vector3(s * 2.5, .007, z), Vector3(.09, .014, 1.3), BRASS, false)
		_block(Vector3(s * 7., 2.5, -3.), Vector3(10., 5., .47), INK)
		_block(Vector3(s * 7., 1.6, -2.71), Vector3(9.9, .14, .07), BRASS, false)
		_block(Vector3(s * 7., 2.7, -2.71), Vector3(9.9, .036, .07), BRASS, false)
		_block(Vector3(s * 2.04, 1.3, -3), Vector3(.15, 2.6, .69), BRASS)
	# A real low clearance check guards the final corridor.
	_block(Vector3(0, 3.18, -3), Vector3(4., 3.64, .52), FRAME)
	_block(Vector3(0, 1.41, -2.7), Vector3(4., .085, .09), BRASS, false)
	_gate_sign = _label("按住 C / Ctrl 或手柄 B 通过", Vector3(0, 2.15, -2.67), 42, LIGHT)
	_label("岸 检 站    /    声 纹 复 核", Vector3(.0, 3.74, -2.64), 61, PARCHMENT)
	_detail()
	_station("panel", Vector3(0, 0, 5.7), "留 声 板    /    07")
	_station("bell1", Vector3(-7., 0., .7), "Ⅰ    西")
	_station("bell2", Vector3(7., 0., .7), "Ⅱ    东")
	_station("bell3", Vector3(-2.83, 0., -.65), "Ⅲ    中")
	_station("exit", Vector3(0., 0., -10.45), "交 接 门")
	_station("hide", Vector3(-7., 0., 7.3), "藏 身 柜")
	for x in [-8., -5., 4., 7.]:
		for z in [-9., -6.]:
			_block(Vector3(x, 1.1, z), Vector3(2., 2.2, 1.4), INK)
			_block(Vector3(x, 2.17, z), Vector3(2., .07, 1.44), BRASS, false)
	_kit._batch()
	return {"spawn": Vector3(.0, .06, 10.2), "yaw": .0, "patrol": [], "targets": targets, "probes": probes}


func configure(settings: Dictionary) -> void:
	_kit.configure(settings)
	if is_instance_valid(_gate_sign):
		var key := Keys.label(Keys.normalize(settings.get("bindings")).crouch)
		_gate_sign.text = ("按 %s / Ctrl 或手柄 B 切换蹲行" if settings.get("toggle_crouch",false) else "按住 %s / Ctrl 或手柄 B 通过") % key


func _detail() -> void:
	# Cable trays, pressure risers and observation gantry share the main world's material kit.
	for s in [-1, 1]:
		for h in [.38, .61, 3.42]:
			_kit.pipe(Vector3(11.25 * s, h, -11.8), Vector3(11.25 * s, h, 11.8), .084, "brass" if h == .61 else "engine")
		for z in [-9., -4., 1.2, 6., 10.8]:
			_kit.box(Vector3(11.11 * s, 2.47, z), Vector3(.31, 4.93, .30), "iron", true)
			_kit.box(Vector3(11.09 * s, 1.19, z), Vector3(.39, .55, .36), "safety")
			_kit.pipe(Vector3(10.9 * s, 4.62, z), Vector3(10.9 * s, .08, z), .055, "brass")
		for x in [3.86, 8.97]:
			_kit.box(Vector3(x * s, 2.50, -2.54), Vector3(.28, 4.96, .27), "rail")
			_kit.box(Vector3(x * s, 1.87, -2.54), Vector3(.31, .35, .32), "safety")
			_kit.cable(Vector3(x * s, 4.55, -2.44), Vector3((x - 1.77) * s, 4.69, 2.14), .89)
			_kit.pipe(Vector3(x * s, 4.52, -11.6), Vector3(x * s, 4.52, 11.6), .125, "iron")
			_kit.pipe(Vector3((x + .4) * s, 4.47, -11.6), Vector3((x + .4) * s, 4.47, 11.6), .06, "rust")
		_kit.box(Vector3(6.40 * s, 3.37, -2.65), Vector3(4.34, 1.15, .17), "black")
		for j in range(8):
			_kit.box(Vector3((4.56 + .53 * j) * s, 3.37, -2.55), Vector3(.47, .99, .025), "engine")
		_kit.cable(Vector3(10.11 * s, 4.36, -2.51), Vector3(2.19 * s, 4.72, -2.51), 1.02, .04)
		_kit.cable(Vector3(10.11 * s, 4.36, -2.51), Vector3(2.19 * s, 4.72, -2.51), .66, .021)
		_kit.light(Vector3(6.4 * s, 3.65, -1.7), Color("#efa968"), .95, 5.7)
		_kit.box(Vector3(2.26 * s, .93, -2.61), Vector3(.16, 1.55, .105), "safe")
		_kit.box(Vector3(1.83 * s, .01, -4.62), Vector3(.086, .02, 3.9), "safe")
		_kit.box(Vector3(.89 * s, 1.74, -10.65), Vector3(.09, 3.48, .18), "safe")
		_kit.box(Vector3(1.27 * s, .014, 5.68), Vector3(.02, .02, 1.63), "amber")
		_kit.box(Vector3(1.09 * s, .014, 6.48), Vector3(.37, .02, .02), "amber")
		_kit.box(Vector3(1.09 * s, .014, 4.89), Vector3(.37, .02, .02), "amber")
	_kit.box(Vector3(.0, 3.48, -10.65), Vector3(1.87, .08, .18), "safe")
	_kit.light(Vector3(.0, 2.3, -9.45), LIGHT, 1.88, 6.)
	for j in range(17):
		var x := -1.75 + j * .21
		_kit.beam(Vector3(x, 1.47, -2.65), Vector3(x + .13, 1.65, -2.65), .097, "safety")
	for z in [-8.6, .45, 4.1, 9.]:
		_kit.box(Vector3(.0, 4.87, z), Vector3(23.52, .25, .19), "iron")
	_kit.light(Vector3(.0, 2.04, 6.47), Color("#ffc387"), .86, 3.25)
	_kit.light(Vector3(.0, 2.64, -1.1), LIGHT, 1.38, 5.3)
	_kit.box(Vector3(.0, 3.73, -2.72), Vector3(3.96, .78, .071), "black")


func _station(key: String, at: Vector3, sign_text: String) -> void:
	var height := 2.3 if key == "hide" else 1.65
	var casing := _block(at + Vector3.UP * height * .5, Vector3(1.72, height, .87), INK)
	casing.set_meta("id", key)
	casing.set_meta("label", ROOMS[key])
	for edge in [-.79, .79]:
		_block(at + Vector3(edge, height * .5, .45), Vector3(.085, height, .12), BRASS, false)
	lights[key] = _block(at + Vector3(0., height - .17, .46), Vector3(1.4, .065, .12), BRASS, false, 1.45)
	_label(sign_text, at + Vector3(.0, height - .53, .53), 34, PARCHMENT)
	_kit.box(at + Vector3(0., height - .53, .48), Vector3(1.46, .33, .043), "black")
	_kit.box(at + Vector3(0., .098, 0.), Vector3(1.81, .19, .93), "rail")
	for edge in [-.67, .67]:
		for y in [.26, height - .31]:
			_kit.ball(at + Vector3(edge, y, .508), Vector3(.065, .065, .034), "brass")
	if key.begins_with("bell"):
		var center := at + Vector3(.0, .53, .47)
		_kit.pipe(center, center + Vector3.BACK * .075, .25, "brass")
		_kit.hoop(center + Vector3.BACK * .09, Vector3.BACK, .251, .021, "amber")
		_kit.pipe(center, center + Vector3.BACK * .146, .061, "safety")
		_kit.hoop(center + Vector3.BACK * .09, Vector3.BACK, .168, .008, "iron")
		_kit.light(at + Vector3(0., 1.6, .83), Color("#ffb46b"), 1.17, 3.4)
	elif key == "hide":
		for row in 8:
			_kit.box(at + Vector3(.0, 1.5 - row * .075, .453), Vector3(.72, .035, .027), "black")
		_kit.box(at + Vector3(.49, .88, .47), Vector3(.069, .4, .083), "brass")
	if key == "panel":
		_label("Ⅱ  ·  Ⅲ  ·  Ⅰ", at + Vector3(.0, .73, .53), 37, LIGHT)
	var position_3d := at + Vector3(.0, 1.28, .43)
	targets[key] = position_3d
	probes[key] = at + Vector3(0., .04, 2.06)


func _material(color: Color, emission: float) -> Material:
	if emission <= 0.0:
		if color == BRASS:
			return _kit.material("brass")
		if color == INK:
			return _kit.material("iron")
		if color == FRAME:
			return _kit.material("engine")
		return _kit.material("pier")
	var id := "%s:%s" % [color.to_html(), emission]
	if not _materials.has(id):
		var mat := StandardMaterial3D.new()
		mat.albedo_color = color
		mat.roughness = .67
		if emission > .0:
			mat.emission_enabled = true
			mat.emission = color
			mat.emission_energy_multiplier = emission
		_materials[id] = mat
	return _materials[id]


func _block(at: Vector3, dimensions: Vector3, color: Color, solid := true, emission := .0) -> Node3D:
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = dimensions
	mesh.mesh = box
	mesh.material_override = _material(color, emission)
	if not solid:
		mesh.position = at
		add_child(mesh)
		return mesh
	var body := StaticBody3D.new()
	body.position = at
	add_child(body)
	body.add_child(mesh)
	var hit := CollisionShape3D.new()
	var volume := BoxShape3D.new()
	volume.size = dimensions
	hit.shape = volume
	body.add_child(hit)
	return body


func _label(words: String, at: Vector3, points: int, tint: Color) -> Label3D:
	var text := Label3D.new()
	text.text = words
	text.font = _type
	text.font_size = points
	text.pixel_size = .0055
	text.outline_size = 4
	text.modulate = tint
	text.position = at
	add_child(text)
	return text


func begin(_chapter: int, _saved: Dictionary) -> void:
	done.clear()


func snapshot() -> Dictionary:
	return {"completed": done.duplicate()}


func sync_state(_state: Dictionary) -> void:
	for key in lights:
		lights[key].material_override = _material(LIGHT if done.has(key) else BRASS, 1.45)


func status() -> Dictionary:
	var target: String = "panel" if done.is_empty() else "exit" if done.size() >= 4 else ORDER[done.size() - 1]
	var objective := "阅读留声板" if done.is_empty() else "蹲下穿过低门，前往交接门" if target == "exit" else "按顺序敲击水听器：Ⅱ、Ⅲ、Ⅰ"
	return {"objective": objective, "target": target, "journal": "演练不影响剧情记录。未依次敲响三台水听器，回声就会清零。\n\n水听器的顺序是：东（Ⅱ），中（Ⅲ），西（Ⅰ）。\n\n按住 Shift 奔跑。按 F 开关手电，按住 C 或 Ctrl 蹲下穿过低门。靠近藏身柜可按 E 躲藏，再按一次 E 离开。\n\n值班员，若还有第四声，切勿回答。"}


func interact(id: String) -> Dictionary:
	if id == "panel":
		if done.is_empty():
			done.append("panel")
		return {"message": "留声板：先东，再中，最后是西。听到第四声就藏起来。", "event": "radio"}
	if id == "exit":
		if done.size() == 4:
			return {"advance": true, "event": "chime"}
		return {"message": "还缺三声回音。我得回去。", "event": "locked"}
	if done.is_empty():
		return {"message": "先在入口查阅留声板。", "event": "locked"}
	if done.size() == 4:
		return {"message": "交接门已解锁。按住 C 或 Ctrl 穿过低门。", "event": "switch"}
	if id != ORDER[done.size() - 1]:
		done = ["panel"]
		return {"message": "顺序错了。停一拍，从东侧水听器开始。", "event": "alarm"}
	done.append(id)
	if done.size() == 4:
		return {"message": "……第四声。它不是从房间里传来的。按住 C 或 Ctrl 穿过低门。", "event": "chime"}
	return {"message": "回声已锁定   %d / 3" % (done.size() - 1), "event": "switch"}

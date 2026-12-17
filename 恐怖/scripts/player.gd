extends CharacterBody3D

signal footstep(weight: float)
signal switched_light(enabled: bool)
signal left_cover

const EYE := 1.62
const LOW_EYE := 0.96
const HEIGHT := 1.82
const LOW_HEIGHT := 1.16
const RADIUS := 0.30
const REACH := 3.30
const WALK := 3.85
const RUN := 6.55
const SNEAK := 2.1
const KEYS := {
	"forward": [KEY_W], "back": [KEY_S], "left": [KEY_A], "right": [KEY_D],
	"sprint": [KEY_SHIFT], "crouch": [KEY_CTRL, KEY_C],
	"light": [KEY_F], "use": [KEY_E, KEY_SPACE], "log": [KEY_J, KEY_TAB],
	"look_up": [KEY_UP], "look_down": [KEY_DOWN],
	"look_left": [KEY_LEFT], "look_right": [KEY_RIGHT],
	"pause": [KEY_ESCAPE], "fullscreen": [KEY_F11]
}

const PAD_BUTTONS := {
	"sw_sprint": [JOY_BUTTON_LEFT_SHOULDER, JOY_BUTTON_LEFT_STICK],
	"sw_crouch": [JOY_BUTTON_B], "sw_light": [JOY_BUTTON_Y],
	"sw_use": [JOY_BUTTON_A, JOY_BUTTON_X], "sw_log": [JOY_BUTTON_BACK],
	"sw_pause": [JOY_BUTTON_START], "ui_accept": [JOY_BUTTON_A], "ui_cancel": [JOY_BUTTON_B]
}
const PAD_AXES := {
	"sw_left": [JOY_AXIS_LEFT_X, -1.], "sw_right": [JOY_AXIS_LEFT_X, 1.],
	"sw_forward": [JOY_AXIS_LEFT_Y, -1.], "sw_back": [JOY_AXIS_LEFT_Y, 1.],
	"sw_look_left": [JOY_AXIS_RIGHT_X, -1.], "sw_look_right": [JOY_AXIS_RIGHT_X, 1.],
	"sw_look_up": [JOY_AXIS_RIGHT_Y, -1.], "sw_look_down": [JOY_AXIS_RIGHT_Y, 1.]
}

var noise := 0.0
var light_on := true
var crouched := false
var block_menu_crouch := false
var hidden_from_enemy := false
var stamina := 1.0
var exhausted := false
var camera: Camera3D
var torch: SpotLight3D
var target_id := ""
var target_label := ""

var _sensitivity := 1.0
var _invert := false
var _still := false
# Crouch intent is local to this spawn. Keep it distinct from the actual
# collision height: low headroom may postpone a requested stand-up.
var _toggle_crouch := false
var _crouch_requested := false
var _crouch_down := false
var _eye := EYE
var _pitch := 0.0
var _stride := 0.0
var _walked := 0.0
var _recovery := 0.0
var _cover_lock := 0.0
var _bob := 0.0
var _saved_beam := true
var _headroom: CapsuleShape3D
var _capsule: CollisionShape3D


static func install_inputs() -> void:
	for action in KEYS:
		var key := StringName("sw_" + action)
		if InputMap.has_action(key):
			continue
		InputMap.add_action(key)
		for code in KEYS[action]:
			var binding := InputEventKey.new()
			binding.physical_keycode = code
			InputMap.action_add_event(key, binding)
		if action == "use":
			var click := InputEventMouseButton.new()
			click.button_index = MOUSE_BUTTON_LEFT
			InputMap.action_add_event(key, click)
	for action in PAD_BUTTONS:
		for code in PAD_BUTTONS[action]:
			var button := InputEventJoypadButton.new()
			button.device = -1
			button.button_index = code
			if not InputMap.action_has_event(action, button):
				InputMap.action_add_event(action, button)
	for action in PAD_AXES:
		var motion := InputEventJoypadMotion.new()
		motion.device = -1
		motion.axis = PAD_AXES[action][0]
		motion.axis_value = PAD_AXES[action][1]
		if not InputMap.action_has_event(action, motion):
			InputMap.action_add_event(action, motion)
		InputMap.action_set_deadzone(action, .20)


func _ready() -> void:
	floor_snap_length = 0.26
	floor_max_angle = deg_to_rad(50.0)
	floor_constant_speed = true
	floor_stop_on_slope = true
	var shape := CapsuleShape3D.new()
	shape.height = HEIGHT
	shape.radius = RADIUS
	_capsule = CollisionShape3D.new()
	_capsule.shape = shape
	_capsule.position.y = HEIGHT * 0.5
	add_child(_capsule)
	_headroom = CapsuleShape3D.new()
	_headroom.radius = RADIUS
	_headroom.height = HEIGHT - LOW_HEIGHT + RADIUS * 2.0
	camera = Camera3D.new()
	camera.name = "Eyes"
	camera.position.y = EYE
	camera.near = 0.045
	camera.far = 650.0
	add_child(camera)
	camera.current = true
	torch = SpotLight3D.new()
	torch.name = "HandLamp"
	torch.spot_angle = 38.0
	torch.spot_angle_attenuation = 1.1
	torch.spot_range = 23.5
	torch.spot_attenuation = 1.05
	torch.light_color = Color("#ffeac6")
	torch.light_energy = 4.8
	torch.shadow_enabled = true
	torch.shadow_bias = 0.03
	torch.position = Vector3(0.135, -0.09, 0.02)
	camera.add_child(torch)


func configure(options: Dictionary) -> void:
	_sensitivity = options.look
	_invert = options.invert
	_still = options.reduced_motion
	var toggle := bool(options.get("toggle_crouch",false))
	if toggle!=_toggle_crouch:
		_toggle_crouch = toggle
		_reset_crouch()
		# Switching back to hold in a menu is not a new press.
		block_menu_crouch = _crouch_down
	torch.shadow_enabled = not options.performance
	camera.fov = options.fov
	camera.attributes = CameraAttributesPractical.new()
	camera.attributes.exposure_multiplier = options.brightness


func place(where: Vector3, yaw: float, pitch := 0.0) -> void:
	if _toggle_crouch:
		_reset_crouch()
	global_position = where
	rotation.y = wrapf(yaw, -PI, PI)
	_pitch = clampf(pitch, -1.46, 1.46)
	camera.rotation.x = _pitch
	velocity = Vector3.ZERO
	target_id = ""
	target_label = ""
	_walked = 0.0
	_stride = 0.0
	_bob = 0.0
	noise = 0.0


func aim(delta: Vector2) -> void:
	rotation.y = wrapf(rotation.y - delta.x, -PI, PI)
	_pitch = clampf(_pitch - delta.y * (-1.0 if _invert else 1.0), -1.46, 1.46)
	camera.rotation.x = _pitch


func _reset_crouch() -> void:
	_crouch_requested = false
	_crouch_down = Input.is_action_pressed("sw_crouch")


func _notification(what: int) -> void:
	if what==NOTIFICATION_UNPAUSED and _toggle_crouch:
		# Pausable nodes never received the menu's events. Preserve intent but
		# require a fresh edge for anything already held, including pad B.
		_crouch_down = Input.is_action_pressed("sw_crouch")


func _unhandled_input(event: InputEvent) -> void:
	if _toggle_crouch:
		if event.is_action_pressed("sw_crouch",true):
			if not _crouch_down and not block_menu_crouch and not hidden_from_enemy and not event.is_echo():
				_crouch_requested = not _crouch_requested
			_crouch_down = true
		elif event.is_action_released("sw_crouch") and not Input.is_action_pressed("sw_crouch"):
			# A very short tap may begin and end within one physics tick.
			_crouch_down = false
			block_menu_crouch = false
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		aim(event.screen_relative * 0.0021 * _sensitivity)
	elif event.is_action_pressed("sw_light") and not hidden_from_enemy:
		set_beam(not light_on)


func set_beam(enabled: bool, audible := true) -> void:
	light_on = enabled
	torch.visible = enabled
	if audible:
		switched_light.emit(enabled)


func set_cover(inside: bool) -> void:
	if inside == hidden_from_enemy:
		return
	hidden_from_enemy = inside
	if _toggle_crouch:
		_reset_crouch()
	if inside:
		_cover_lock = 0.4
		_saved_beam = light_on
		set_beam(false, false)
		noise = 0.0
		velocity = Vector3.ZERO
	else:
		set_beam(_saved_beam, false)
		left_cover.emit()


func _change_height(low: bool) -> void:
	if low == crouched:
		return
	if not low:
		var gap := PhysicsShapeQueryParameters3D.new()
		gap.shape = _headroom
		gap.transform = Transform3D(Basis.IDENTITY, global_position + Vector3.UP * ((HEIGHT + LOW_HEIGHT) * 0.5 - RADIUS))
		gap.exclude = [get_rid()]
		gap.collision_mask = collision_mask
		if not get_world_3d().direct_space_state.intersect_shape(gap, 1).is_empty():
			return
	crouched = low
	var h := LOW_HEIGHT if low else HEIGHT
	_capsule.shape.height = h
	_capsule.position.y = h * 0.5


func _physics_process(delta: float) -> void:
	var look := Input.get_vector("sw_look_left", "sw_look_right", "sw_look_up", "sw_look_down")
	if look != Vector2.ZERO:
		# Fine adjustments near centre, unchanged keyboard and full-stick turn speed.
		aim(look * lerpf(.38, 1., look.length()) * 1.8 * delta * _sensitivity)
	var axes := Input.get_vector("sw_left", "sw_right", "sw_forward", "sw_back")
	_cover_lock = maxf(0.0, _cover_lock - delta)
	if hidden_from_enemy:
		if _cover_lock == 0.0 and axes != Vector2.ZERO:
			set_cover(false)
		else:
			axes = Vector2.ZERO
	var held := Input.is_action_pressed("sw_crouch")
	if not held:
		block_menu_crouch = false
		_crouch_down = false
	var low := _crouch_requested if _toggle_crouch else (held and not block_menu_crouch)
	_change_height(low or hidden_from_enemy)
	var sprinting := Input.is_action_pressed("sw_sprint") and not crouched and not exhausted and axes != Vector2.ZERO
	if sprinting and is_on_floor():
		stamina = maxf(0.0, stamina - delta / 6.8)
		_recovery = 0.85
		if stamina == 0.0:
			exhausted = true
	elif _recovery > 0.0:
		_recovery -= delta
	else:
		stamina = minf(1.0, stamina + delta / 5.6)
		if stamina >= 0.35:
			exhausted = false
	var speed := SNEAK if crouched else RUN if sprinting else WALK
	var wish := transform.basis * Vector3(axes.x, 0.0, axes.y) * speed
	var planar := Vector2(velocity.x, velocity.z).move_toward(Vector2(wish.x, wish.z), delta * 27.0)
	velocity.x = planar.x
	velocity.z = planar.y
	if not is_on_floor():
		velocity.y = maxf(-22.0, velocity.y - 20.0 * delta)
	else:
		velocity.y = -0.10
	move_and_slide()
	var actual := get_real_velocity()
	var motion := Vector2(actual.x, actual.z).length() if is_on_floor() else 0.0
	var intensity := 0.0
	if motion > 0.18 and not hidden_from_enemy:
		intensity = 0.1 if crouched else 1.0 if sprinting else 0.43
		_stride += delta * motion * 2.65
		_walked += delta * motion
		if _walked > (1.05 if crouched else 1.86 if sprinting else 1.55):
			_walked = 0.0
			footstep.emit(intensity)
	noise = move_toward(noise, intensity, delta * 2.8)
	_eye = move_toward(_eye, LOW_EYE if crouched else EYE, delta * 3.8)
	_bob = move_toward(_bob, 0.0 if _still else intensity * 0.032, delta * 0.11)
	camera.position = Vector3(cos(_stride * 0.5) * _bob * 0.38, _eye + sin(_stride) * _bob, 0.0)
	scan()


func scan() -> void:
	target_id = ""
	target_label = ""
	if hidden_from_enemy:
		return
	var origin := camera.global_position
	var query := PhysicsRayQueryParameters3D.create(origin, origin - camera.global_basis.z * REACH)
	query.exclude = [get_rid()]
	query.collide_with_areas = true
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	if not hit.has("collider"):
		return
	var node: Node = hit.collider
	while node != null:
		if node.has_meta("id"):
			target_id = str(node.get_meta("id"))
			target_label = str(node.get_meta("label", "检查"))
			break
		node = node.get_parent()

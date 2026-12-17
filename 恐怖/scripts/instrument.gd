extends Control

const PAPER := Color("#f0ecd9")
const SALT := Color("#9fd3c8")
const ORANGE := Color("#f4aa6c")
const RED := Color("#f36e50")
const DARK := Color("#051017")
var typeface: Font
var pad := false
var journal_key := "J"
var interact := false
var threat := 0.0
var noise := 0.0
var stamina := 1.0
var exhausted := false
var beam := true
var hiding := false
var crouching := false
var contrast := false
var bearing := 0.0
var target_distance := -1.0
var marker := 0.0
var marker_height := 0.0
var elapsed := 0.0
var chapter := ""
var objective := ""
var prompt := ""
var _time := 0.0


func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE


func _process(delta: float) -> void:
	if visible:
		_time += delta
		queue_redraw()


func _write(at: Vector2, text: String, color: Color, point_size: int, width := -1.0, align := HORIZONTAL_ALIGNMENT_LEFT) -> void:
	draw_string_outline(typeface, at, text, align, width, point_size, 4, Color(0, 0, 0, .73))
	draw_string(typeface, at, text, align, width, point_size, color)


func _fit_objective(available: float) -> int:
	var points := 21
	while points > 13 and typeface.get_string_size(objective, HORIZONTAL_ALIGNMENT_LEFT, -1, points).x > available:
		points -= 1
	return points


func _draw() -> void:
	if not typeface:
		return
	var solid := Color(.018, .044, .057, .96 if contrast else .68)
	var center := size * .5
	var upper := Vector2(27 if size.x < 1300. else 44, 39)
	var card_width := minf(480., center.x - 173. - upper.x)
	var available := card_width - 34.
	draw_rect(Rect2(upper, Vector2(card_width, 89)), solid)
	draw_rect(Rect2(upper, Vector2(3, 89)), ORANGE)
	_write(upper + Vector2(22, 30), chapter, SALT, 16, available)
	var objective_size := _fit_objective(available)
	_write(upper + Vector2(22, 67), objective, PAPER, objective_size, available)
	# North is world -Z; headings rise clockwise.
	var north := Vector2(center.x, 52)
	draw_rect(Rect2(north - Vector2(156, 28), Vector2(312, 65)), Color(.018, .044, .057, .85 if contrast else .38))
	for tick in range(24):
		var d := wrapf(tick * PI / 12.0 - bearing, -PI, PI)
		if absf(d) > 1.45:
			continue
		var x := north.x + d * 100.0
		if tick % 6 == 0:
			_write(Vector2(x - 18, 51), ["北", "东", "南", "西"][tick / 6], PAPER, 17, 36.0, HORIZONTAL_ALIGNMENT_CENTER)
		else:
			draw_line(Vector2(x, 40), Vector2(x, 49), SALT, 1.1)
	draw_line(north + Vector2(0, 1), north + Vector2(0, 8), PAPER, 2.)
	if target_distance >= 0.0:
		var x := clampf(marker * 100.0, -142., 142.)
		var diamond := Vector2(north.x + x, north.y + 14)
		if absf(marker) < 1.47:
			draw_colored_polygon(PackedVector2Array([diamond + Vector2(0, -6), diamond + Vector2(5, 0),
				diamond + Vector2(0, 6), diamond - Vector2(5, 0)]), ORANGE)
		else:
			var side := signf(marker)
			draw_colored_polygon(PackedVector2Array([diamond + Vector2(side * 6, 0),
				diamond + Vector2(-side * 5, -6), diamond + Vector2(-side * 5, 6)]), ORANGE)
		var vertical := "  ↑" if marker_height > 2.25 else "  ↓" if marker_height < -2.25 else ""
		_write(north + Vector2(-64, 51), "%d m%s" % [ceili(target_distance), vertical], ORANGE, 16, 128, HORIZONTAL_ALIGNMENT_CENTER)
	var controls := "[ View ]   日志      [ Menu ]   暂停" if pad else "[ %s ]   值班日志      [ ESC ]   暂停" % journal_key
	_write(Vector2(size.x - 372, 57), controls, PAPER, 17, 325, HORIZONTAL_ALIGNMENT_RIGHT)
	if not hiding:
		draw_circle(center, 3.9, Color(0, 0, 0, .75), true, -1., true)
		draw_circle(center, 2.4, PAPER, true, -1., true)
		if interact:
			draw_arc(center, 11.0, 0, TAU, 32, DARK, 4.0, true)
			draw_arc(center, 11.0, 0, TAU, 32, ORANGE, 2.0, true)
	if not prompt.is_empty():
		var wide := clampf(typeface.get_string_size(prompt, HORIZONTAL_ALIGNMENT_LEFT, -1, 21).x + 46, 170, 780)
		var where := center + Vector2(-wide * .5, 48)
		draw_rect(Rect2(where, Vector2(wide, 47)), solid)
		draw_rect(Rect2(where, Vector2(3, 47)), ORANGE)
		_write(where + Vector2(0, 31), prompt, PAPER, 21, wide, HORIZONTAL_ALIGNMENT_CENTER)
	var low := Vector2(44, size.y - 91)
	draw_rect(Rect2(low, Vector2(234, 56)), solid)
	var movement := "隐蔽" if hiding else "潜行" if crouching else "喘息" if exhausted else "脚步"
	_write(low + Vector2(15, 34), movement, SALT, 17)
	for i in range(11):
		var height := 4. + absf(sin(i * 1.62 + .3)) * 17.
		var stroke := SALT if noise * 11 > i else Color("#345057")
		draw_line(low + Vector2(75 + i * 6, 28 - height * .5), low + Vector2(75 + i * 6, 28 + height * .5), stroke, 3.)
	_write(low + Vector2(154, 34), "灯  开" if beam else "灯  关", ORANGE if beam else SALT, 16)
	if stamina < .998:
		draw_rect(Rect2(low + Vector2(0, 58), Vector2(234, 4)), DARK)
		draw_rect(Rect2(low + Vector2(0, 58), Vector2(234 * stamina, 4)), RED if exhausted else PAPER)
	if threat > .07:
		var point := Vector2(size.x - 262, size.y - 91)
		draw_rect(Rect2(point, Vector2(218, 56)), solid)
		_write(point + Vector2(16, 34), "它在靠近" if threat > .6 else "附近有异响", RED if threat > .6 else ORANGE, 17)
		for i in range(9):
			var rect := Rect2(point + Vector2(116 + i * 9, 17), Vector2(5, 22))
			draw_rect(rect, RED if threat * 9 > i else Color("#453637"))

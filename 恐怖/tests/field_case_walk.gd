extends "res://scripts/field_case_walk.gd"
## Keep the original source-only fixture invocation out of packaged diagnostics.


func _air_route() -> bool:
	return OS.get_cmdline_user_args().has("--field-story")

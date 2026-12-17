extends "res://scripts/ghost_station_after_clear.gd"
## The extra ordinary route is only for the manual source fixture.


func _ordinary() -> bool:
	return OS.get_cmdline_user_args().has("--ordinary")

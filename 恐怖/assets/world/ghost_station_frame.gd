extends RefCounted
## Local coordinates in the radial station network. +Z points out to sea,
## +X is the observer's right while looking inward; a floor point never
## includes the player eye offset. Static kit only, no retained scene owners.
var kit
var axes: Basis
var yaw: float


func _init(world, bearing: float) -> void:
	kit = world
	yaw = bearing
	axes = Basis(Vector3.UP,yaw)


func at(x: float,y: float,z: float) -> Vector3:
	return axes * Vector3(x,y,z)


func box(x: float,y: float,z: float,sx: float,sy: float,sz: float,key: String,
		solid := false, roll := 0.0) -> void:
	kit.box(at(x,y,z),Vector3(sx,sy,sz),key,solid,axes * Basis(Vector3.BACK,roll))


func floor_box(x0: float,x1: float,z0: float,z1: float,h: float,key: String,d := .39) -> void:
	box((x0+x1)*.5,h-d*.5,(z0+z1)*.5,x1-x0,d,z1-z0,key,true)


func rail(x0: float,z0: float,x1: float,z1: float,h := 0.0) -> void:
	kit.rail(at(x0,h,z0),at(x1,h,z1),"rail")


func pipe(a: Vector3,b: Vector3,r: float,key: String) -> void:
	kit.pipe(axes*a,axes*b,r,key)


func brace(a: Vector3,b: Vector3,r: float,key: String,solid := false) -> void:
	kit.beam(axes*a,axes*b,r,key,solid)


func arc(x: float,y: float,z: float,r: float,t: float,key: String,normal := Vector3.BACK,steps := 20) -> void:
	kit.hoop(at(x,y,z),axes*normal,r,t,key,steps)


func sign_at(caption: String,x: float,y: float,z: float,size: float,width: float) -> void:
	kit.plaque(caption,at(x,y,z),size,yaw,width,"black")


func ink(caption: String,x: float,y: float,z: float,size: float,tone: Color) -> Label3D:
	return kit.text3(caption,at(x,y,z),size,yaw,tone)

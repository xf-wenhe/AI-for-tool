extends RefCounted
## Blind Well · a pair of opposing resonators, with two listening mouths per side.
## Static dressing only. The host owns structure, triggers, route diagrams,
## lighting and all motion. Nothing here creates a node or a collision.
const X := Vector3.RIGHT
const U := Vector3.UP
const Z := Vector3.BACK


static func dress(w) -> void:
	for side in [-1.,1.]:
		_reservoir(w,side)
		_hanger(w,side)
		# The upper mouths listen up the gallery and the smaller return pair
		# face the low landing. Keep the entire north/south axis unobstructed.
		_mouth(w,Vector3(side*4.05,5.32,1.35),Vector3(-side*.565,.18,.805).normalized(),1.94,16)
		_mouth(w,Vector3(side*4.16,1.51,-2.63),Vector3(-side*.545,.137,-.828).normalized(),1.37,14)
		_receivers(w,side)


static func _mouth(w,p:Vector3,n:Vector3,r:float,steps:int) -> void:
	# A flared horn is a pair of open frusta, not a stack of opaque disks.
	# Adjacent tapered petals overlap on the narrow end like folded sheet.
	var right:=U.cross(n).normalized()
	var up:=n.cross(right)
	var throat:=p-n*r*.901
	var elbow:=p-n*r*.358
	w.pipe(throat-n*r*.239,throat+n*r*.018,r*.287,"black")
	w.pipe(throat+n*r*.013,throat+n*r*.067,r*.238,"brass")
	w.pipe(throat+n*r*.046,throat+n*r*.089,r*.197,"black")
	for j in steps:
		var a:=TAU*(float(j)+.5)/steps
		var radial:=right*cos(a)+up*sin(a)
		var tangent:=n.cross(radial)
		var edge:=p+radial*r
		var middle:=elbow+radial*r*.539
		var back:=throat+radial*r*.246
		var width:=2.005*r*tan(PI/steps)
		_sheet(w,back,middle,tangent,width*.543,"black")
		_sheet(w,middle,edge,tangent,width,"iron" if j%2 else "engine")
		if j%2==0:
			# The raised meridians catch the host's two practical lamps.
			w.pipe(middle-radial*.038,edge-radial*.032,.025,"brass")
	w.hoop(p,n,r,.043*r,"brass",steps)
	w.hoop(elbow+n*.035,n,r*.517,.022*r,"brass",steps)


static func _sheet(w,a:Vector3,b:Vector3,tangent:Vector3,width:float,surface:String) -> void:
	var along:=(b-a).normalized()
	var normal:=tangent.cross(along).normalized()
	var axes:=Basis(tangent,along,normal)
	w.box((a+b)*.5,Vector3(width,a.distance_to(b)+.023,.047),surface,false,axes)


static func _hanger(w,side:float) -> void:
	# An offset tuning fork carries the unequal weight of the front and rear
	# horns. Suspension rods thread through the top lugs; no floating pieces.
	var root:=Vector3(side*5.46,0,-.49)
	w.pipe(root-U*6.85,root+U*10.53,.388,"iron")
	for height in [-4.13,-1.96,1.1,2.65,4.98,7.42,9.16,10.27]:
		var collar:Vector3=root+U*height
		w.pipe(collar-U*.075,collar+U*.075,.451,"brass")
	for j in [-1,1]:
		var hook:Vector3=root+Z*j*.67
		w.box(hook+U*10.42,Vector3(1.26,.28,1.33),"iron")
		w.box(hook+U*11.465+X*side*.512,Vector3(1.59,.156,.352),"iron")
		w.pipe(hook-U*4.91,hook+U*11.51,.128,"iron")
		w.pipe(hook+U*10.43,hook+U*10.75,.194,"brass")
		w.beam(hook+U*9.98,root+X*side*.89+U*11.48,.147,"iron")
	for i in 5:
		var z:= -4.85+i*.559
		var base:=Vector3(5.72*side,-2,z)
		var crown:=10.03-.39*i
		var top:=Vector3(5.72*side,crown,z)
		w.pipe(base,top,.167,"iron")
		w.pipe(top-U*.34,top,.194,"brass")
		w.pipe(top,top+U*.011,.136,"black")
		w.pipe(top-U*(.72+i*.37),top-U*(.52+i*.37),.176,"black")
	for height in [1.71,6.78]:
		w.box(Vector3(side*5.697,height,-3.84),Vector3(.436,.192,2.82),"brass")
		w.beam(Vector3(side*5.71,height,-3.37),root+U*(height-.92),.158,"iron")
	var a:=Vector3(side*5.17,4.96,-.243)
	var b:=Vector3(side*4.935,1.317,-1.459)
	w.pipe(a,root+U*5.1,.37,"iron")
	w.pipe(b,root+U*1.29,.334,"iron")
	w.beam(root+U*9.07,Vector3(side*3.48,6.04,.289),.163,"brass")
	w.beam(root-U*.91,Vector3(side*4.16,.29,-2.54),.149,"brass")


static func _reservoir(w,side:float) -> void:
	# Oxidised lining below the circulation level. Mineral stains are broken
	# vertical marks of unequal length; there is no simulated flood surface.
	var x:=side*6.669
	w.box(Vector3(x,-4.48,0),Vector3(.187,8.89,15.14),"black")
	for z in [-5.825,-2.918,0.,2.918,5.825]:
		var plate:=Vector3(side*6.558,-4.525,z)
		w.box(plate,Vector3(.096,8.719,2.851),"iron")
		for k in 3:
			var length:float=1.47+fposmod((float(z)+8.6)*.704+k*1.982,5.71)
			var mark:=Vector3(side*6.498,-.217-.5*length,float(z)-.936+k*.741)
			w.box(mark,Vector3(.041,length,.073+.039*k),"engine" if k%2 else "black")
	for height in [-7.34,-3.52,-.43]:
		w.box(Vector3(side*6.396,height,0),Vector3(.197,.215,15.11),"black")
	for side_z in [-1.,1.]:
		w.box(Vector3(side*4.199,-4.51,side_z*7.48),Vector3(5.01,8.84,.18),"black")
		for rib in 3:
			var foot:=Vector3(side*(2.06+2.05*rib),-8.91,side_z*7.318)
			w.box(foot+U*4.427,Vector3(.143,8.79,.135),"iron")


static func _receivers(w,side:float) -> void:
	# No text or extra cues. The two rooms differ physically: six small
	# bronze shore bells versus six pale paper drums. The seventh receiver
	# on the inner wall always has the opposite material and silhouette.
	var frame:=Vector3(side*6.659,3.504,-25.345)
	w.box(frame,Vector3(1.254,2.883,.168),"black")
	w.box(frame-Z*.281,Vector3(1.142,2.53,.552),"iron")
	for row in 3:
		var line:=frame+U*(1-row)*.89
		w.box(line+U*.419+Z*.221,Vector3(1.267,.079,.597),"iron")
		for shift in [-.306,.306]:
			var center:Vector3=line+X*shift+Z*.327+U*.024
			if side<0:
				_bell(w,center,.891)
			else:
				_paper(w,center,.891)
	var lone:=Vector3(side*1.08,3.248,-25.359)
	w.box(lone,Vector3(1.526,2.413,.154),"black")
	w.box(lone-Z*.274,Vector3(1.37,2.13,.542),"iron")
	w.box(lone+U*.88+Z*.241,Vector3(1.531,.124,.72),"iron")
	if side<0:
		_paper(w,lone+Z*.429,2.03)
	else:
		_bell(w,lone+Z*.429,2.03)


static func _bell(w,c:Vector3,s:float) -> void:
	w.box(c+U*.309*s,Vector3(.064,.207,.086)*s,"iron")
	w.pipe(c+U*.048*s,c+U*.207*s,.134*s,"brass")
	w.pipe(c-U*.119*s,c+U*.117*s,.218*s,"brass")
	w.pipe(c-U*.194*s,c-U*.098*s,.281*s,"brass")
	w.pipe(c-U*.206*s,c-U*.194*s,.231*s,"black")
	w.pipe(c-U*.313*s,c-U*.183*s,.039*s,"iron")
	w.pipe(c-U*.344*s,c-U*.27*s,.093*s,"brass")


static func _paper(w,c:Vector3,s:float) -> void:
	for sign_x in [-1.,1.]:
		w.box(c+X*sign_x*.286*s+U*.231*s,Vector3(.041,.364,.117)*s,"iron")
	w.pipe(c-X*.335*s+U*.105*s,c+X*.335*s+U*.105*s,.052*s,"brass")
	w.pipe(c-X*.237*s+U*.105*s,c+X*.237*s+U*.105*s,.158*s,"paper")
	var page:=c+Z*.147*s-U*.111*s
	w.box(page,Vector3(.474,.476,.025)*s,"paper")
	for k in 3:
		var slot:=page+Z*.015*s+X*(.083 if k==1 else -.047)*s+U*(k-1)*.088*s
		w.box(slot,Vector3(.143,.033,.013)*s,"black")

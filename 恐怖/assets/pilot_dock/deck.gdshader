shader_type spatial;
render_mode specular_schlick_ggx;
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform bool economy = false;
uniform bool photo_ready=false;
uniform sampler2D scan_color : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D scan_arm : repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D scan_normal : hint_normal, repeat_enable, filter_linear_mipmap_anisotropic;
varying vec3 pos;
varying vec3 world_n;
// Small finite mirrors of the fixed worklight housings only. The engine lights
// still supply the direct diffuse and glossy response; no screen-space copy.
uniform vec3 gangway_lens=vec3(-2.29,4.70,21.0);
uniform vec3 portal_lens=vec3(0.0,4.10,18.20);
uniform vec4 work_tint : source_color=vec4(0.95,0.71,0.41,1.0);
float return_lobe(vec2 hit,vec2 center,vec2 half_extent,float blur) {
	vec2 gap=max(abs(hit-center)-half_extent,vec2(0.));
	float dist2=dot(gap,gap);
	return exp(-dist2/max(blur*blur,.01));
}
void vertex(){
	pos=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
	world_n=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
void fragment(){
	// UV.x is metres along the board; UV.y is metres across a single board.
	// Fibre phase/colour is fixed by the board index, not the camera.
	vec2 q=UV+vec2(COLOR.r*39.13,COLOR.g*23.91);
	vec3 broad=texture(grain,q*vec2(.31,2.75)).rgb;
	float fibre=texture(grain,vec2(q.x*.76,q.y*12.3+broad.r*.47)).r;
	vec2 cell=pos.xz*vec2(.36,.26);
	float wetpatch=texture(grain,cell).r*.72+broad.r*.28;
	float water=smoothstep(.37,.66,wetpatch)*smoothstep(.52,.8,world_n.y);
	// Weather seals at the replacement plank ends; polished foot and wheel track.
	float track=1.-smoothstep(.32,2.72,abs(pos.x+.28));
	float value=.8+fibre*.32+(broad.r-.5)*.27;
	vec3 dry=mix(vec3(.168,.103,.064),vec3(.257,.191,.132),COLOR.r);
	ALBEDO=dry*value*(1.-.42*water);
	ROUGHNESS=clamp(.83-.60*water-.06*track+(fibre-.50)*.17,.20,.94);
	// Flush carriage-bolt heads only on actual supporting stringers.
	float sx=min(min(abs(pos.x),abs(abs(pos.x)-1.20)),abs(abs(pos.x)-3.24));
	float sz=abs(fract((pos.z-17.)/(26./120.))-.5)*(26./120.);
	float bolt=(1.-smoothstep(.014,.020,length(vec2(sx,sz))));
	float aa=max(fwidth(pos.x),fwidth(pos.z));
	bolt *= (1.-smoothstep(.009,.045,aa))*smoothstep(.82,.99,world_n.y);
	ALBEDO=mix(ALBEDO,vec3(.119,.108,.086),bolt);
	ROUGHNESS=mix(ROUGHNESS,.53,bolt);
	METALLIC=.53*bolt; SPECULAR=.45;
	if (photo_ready){
		// Eight entire staves in the measured 2 m CC0 scan, separated by ~114 px.
		// Crop 7 px off either edge and map one stave to one modelled board.
		// v runs ALONG the board in +world X; scanned seams do not double up.
		float board_width=fract((pos.z-17.)/(26./120.));
		float stripe=floor(COLOR.g*7.999);
		vec2 uv_scan=vec2(.068+.1111*stripe+.095*board_width,.50*pos.x+COLOR.r*2.);
		vec3 pal=texture(scan_color,uv_scan).rgb;
		vec3 arm=texture(scan_arm,uv_scan).rgb;
		ALBEDO=mix(pal*(.91+.21*COLOR.r)*(1.-.34*water),vec3(.103,.098,.080),bolt);
		AO=clamp(.47+.53*arm.r,0.,1.);
		ROUGHNESS=mix(clamp(arm.g*.74+.15-.46*water,.16,.92),.53,bolt);
		if (!economy){
			vec2 slope=texture(scan_normal,uv_scan).rg*2.-1.;
			NORMAL=normalize(NORMAL+(VIEW_MATRIX*vec4(slope.y,0.,slope.x,0.)).xyz
				*smoothstep(.72,.99,world_n.y)*(.64-.30*water));
		}
	}
	vec3 incident=normalize(pos-CAMERA_POSITION_WORLD);
	float down=max(.085,-incident.y);
	float grazing=1.-clamp(-incident.y,0.,1.);
	vec2 warp=(vec2(fibre,broad.r)-.5)*(.19+.47*(1.-water));
	vec2 hit=pos.xz+incident.xz*((gangway_lens.y-pos.y)/down)+warp;
	float nearest_z=gangway_lens.z+clamp(floor((hit.y-gangway_lens.z)/10.+.5),0.,2.)*10.;
	float spread=.13+.93*(1.-water);
	float streak=return_lobe(hit,vec2(gangway_lens.x,nearest_z),vec2(.30,.13),spread);
	vec2 throat=pos.xz+incident.xz*((portal_lens.y-pos.y)/down)+warp;
	streak+=return_lobe(throat,portal_lens.xz,vec2(1.64,.13),spread);
	EMISSION=work_tint.rgb*streak*water*water*(.05+.22*grazing*grazing)
		*smoothstep(.08,.20,-incident.y)*smoothstep(.82,.99,world_n.y);
	if (!economy && !photo_ready){
		float lateral=texture(grain,vec2(q.x*.76,(q.y+.002)*12.3+broad.r*.47)).r-fibre;
		NORMAL=normalize(NORMAL + (VIEW_MATRIX*vec4(0.,0.,1.,0.)).xyz*lateral*.59*(1.-.55*water));
	}
}



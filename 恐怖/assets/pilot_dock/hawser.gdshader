shader_type spatial;
render_mode specular_schlick_ggx;
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform bool economy = false;
void fragment(){
	// UV.x goes once around the line, UV.y is arc length in metres.
	float twist=3.*UV.x-UV.y*7.5;
	float aa=max(fwidth(twist),.001);
	float visibility=1.-smoothstep(.16,.52,aa);
	float ridge=.5+.5*cos(6.2831853*twist);
	float braid=mix(.56,ridge,visibility);
	float salt=texture(grain,vec2(UV.x,UV.y*.44)).r;
	vec3 hemp=mix(vec3(.115,.084,.048),vec3(.32,.234,.122),braid*.79+salt*.18);
	ALBEDO=hemp*mix(.53,.82,salt);
	ROUGHNESS=mix(.32,.84,(1.-braid)*.62+salt*.36); METALLIC=0.;
	if (!economy){
		float occ=.79+.21*braid;
		AO=occ;
	}
}

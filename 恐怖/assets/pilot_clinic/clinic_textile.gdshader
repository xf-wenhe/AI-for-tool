shader_type spatial;
render_mode specular_schlick_ggx;
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform vec4 pigment : source_color = vec4(.40,.44,.42,1.);
varying vec3 at;
varying vec3 normal_world;
void vertex(){
	at=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
	normal_world=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
void fragment(){
	vec3 n=abs(normal_world);
	vec2 uv=n.y>.66?at.xz:(n.x>n.z?at.zy:at.xy);
	// Directional coarse fabric weave plus local laundering moisture—not
	// a tiled grunge plate or a high-frequency noise across the window.
	vec3 micro=texture(grain,uv*vec2(8.5,13.0)).rgb;
	vec3 broad=texture(grain,uv*vec2(.79,1.12)).rgb;
	float width_m=max(length(dFdx(uv)),length(dFdy(uv)));
	float visible=1.-smoothstep(.014,.075,width_m);
	float warp=(micro.g-.5)*.15*visible+(micro.b-.5)*.09*visible;
	float wet=smoothstep(.56,.78,broad.r*.78+broad.b*.22);
	ALBEDO=pigment.rgb*(.87+.25*broad.r+warp)*(1.-.23*wet);
	ROUGHNESS=.97;
	METALLIC=0.;
	SPECULAR=.09;
}


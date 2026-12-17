shader_type spatial;
render_mode cull_back, specular_schlick_ggx;

// A film of estuary water over weathered decking. The plank seams under
// the wash always remain visible. A still sample works without animation.
uniform sampler2D grit : repeat_enable, filter_linear_mipmap;
uniform bool port = false;
uniform bool still = false;
uniform bool simple = false;
varying vec3 p;

void vertex() {
	p = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float t = still ? 1.73 : TIME * 0.52;
	float x = (port ? -p.x : p.x)-8.0;
	float z = p.z;
	vec2 uv = vec2(x,z);
	vec3 a = texture(grit, uv * vec2(.116,.065) + vec2(t*.069,t*.016)).rgb;
	vec3 b = texture(grit, uv * vec2(.39,.102) + vec2(.37 + t*.082,-t*.051)).rgb;
	float chop = (a.r + b.r - 1.)*.12 + (a.b-.5)*.039;
	float breaker = a.r*.61 + b.r*.26 + b.b*.13;
	float crest = smoothstep(.56,.707,breaker);
	float bank = smoothstep(2.4,5.89,x+a.r*1.45-.51);
	float lip = smoothstep(5.35,6.32,x+1.02*b.r+.49*a.r);
	vec2 boards = (p.xz+vec2(chop,0.))*vec2(3.3333,.27778);
	vec2 d = abs(fract(boards+.5)-.5);
	float caulk = 1.-smoothstep(.013,.049,d.x+fwidth(boards.x)*.32);
	float detail = simple ? b.b : texture(grit, uv * vec2(.75,.59)+vec2(t*.19,t*.04)).r;
	float edge = min(x,6.-x);
	float seam = (1.-smoothstep(.041,.143,edge+chop*.72)) * (.57+.49*b.r);
	float foam = clamp((crest*.68+lip*.49)*(bank*.66+.34)*(a.g*.42+detail)+seam,.0,.84);
	vec3 shallow = mix(vec3(.19,.175,.155),vec3(.097,.195,.22),.42+.23*bank+chop);
	vec3 deep = mix(vec3(.053,.135,.149),vec3(.15,.245,.26),a.r*.53+b.r*.47);
	vec3 surface = mix(shallow*(1.-.39*caulk),deep,clamp(.17+.56*bank+chop,.0,1.));
	vec3 lit = mix(surface*(.61+.47*b.b+.19*detail),vec3(.61,.76,.723),foam);
	ALBEDO = lit;
	ROUGHNESS = .32+.17*b.r+.1*foam;
	SPECULAR = .51;
	EMISSION = lit * vec3(.115,.203,.216);
}

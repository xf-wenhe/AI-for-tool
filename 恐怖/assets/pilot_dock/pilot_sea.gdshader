shader_type spatial;
render_mode cull_disabled;
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform vec4 deep : source_color = vec4(0.035,0.138,0.16,1.0);
uniform vec4 crest : source_color = vec4(0.28,0.52,0.56,1.0);
// Same R5 surface, explicitly clocked by the buoy physics tick.
uniform float pilot_time = 0.0;
uniform float motion = 1.0;
uniform float height_scale = 1.0;
varying vec2 p;

void vertex() {
	p = (MODEL_MATRIX * vec4(VERTEX,1.0)).xz;
	float t = pilot_time * motion;
	float swell = sin(p.x*0.9 + p.y*0.56 + t*1.45)*0.09 + cos(p.y*1.38 - t*1.4)*0.065;
	VERTEX.y += swell * height_scale;
}

void fragment() {
	float t = pilot_time * motion;
	vec2 uv = p * vec2(0.04,0.23);
	vec3 a = texture(grain,uv + vec2(t * 0.02, t * 0.029)).rgb;
	vec3 b = texture(grain,p * vec2(0.122,0.27) - vec2(0.0,t * 0.057)).rgb;
	float wave = (a.r * 0.54 + b.r * 0.46);
	vec3 ripples = normalize(vec3((a.r-0.5)*0.5,1.0,(b.r-0.5)*0.74));
	NORMAL = normalize((VIEW_MATRIX * vec4(ripples,0.0)).xyz);
	float skim = pow(1.0-max(0.0,dot(NORMAL,VIEW)),3.0);
	float foam = smoothstep(0.702,0.9,wave);
	ALBEDO = mix(deep.rgb,crest.rgb, 0.55*foam + skim * 0.15);
	EMISSION = crest.rgb * (0.13*skim + 0.08*foam);
	ROUGHNESS = 0.21 + 0.35 * a.g;
	METALLIC = 0.33;
}


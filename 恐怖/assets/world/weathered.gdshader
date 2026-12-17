shader_type spatial;
render_mode specular_schlick_ggx;

// RGB: mineral stain, fine grit, runoff. Architectural seams use world metres.
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform vec4 pigment : source_color;
uniform float shine = 0.7;
uniform float metal = 0.0;
uniform int pattern = 0;
uniform bool economy = false;
varying vec3 p;
varying vec3 n;

void vertex() {
	p = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	n = normalize((MODEL_NORMAL_MATRIX * NORMAL));
}

void fragment() {
	vec3 w = abs(n);
	vec2 face = (w.y > 0.65) ? p.xz : ((w.z > w.x) ? p.xy : p.zy);
	vec3 weather = texture(grain, face * 0.167).rgb;
	float micro = economy ? weather.g : texture(grain, face * 1.27).g;
	float mottling = 0.69 + weather.r * 0.49 + micro * 0.16;
	float pits = smoothstep(0.71,0.82,weather.r * 0.62 + weather.g * 0.38);
	vec3 col = pigment.rgb * mottling;
	float wet = 0.0;
	vec2 spacing = vec2(2.3,1.55);
	if (pattern == 1) {
		// Expansion joints in salt-bleached cast concrete.
		spacing = vec2(3.0,2.0);
		wet = smoothstep(0.58,0.78,weather.r) * 0.35;
	} else if (pattern == 2) {
		// Timber caulking and damp fibres.
		spacing = vec2(0.30,3.6);
		col *= 0.61 + 0.67 * (economy ? weather.b : texture(grain,face * vec2(2.35,0.14)).r);
	} else if (pattern == 3) {
		// Infirmary tilework.
		spacing = vec2(0.43);
		wet = 0.17;
	} else if (pattern == 4) {
		// Laid steel plate, rough ochre corrosion under chipped paint.
		col = mix(col, vec3(0.24,0.084,0.029), pits * 0.72);
	} else if (pattern == 5) {
		spacing = vec2(0.36,0.64);
		float hz = face.x * 8.0;
		float groove = 1.0 - smoothstep(0.08,0.23,abs(fract(hz + 0.5)-0.5));
		float near_detail = 1.0 - smoothstep(0.16,0.48,fwidth(hz));
		col *= 0.93 - 0.34 * groove * near_detail;
	}
	if (pattern > 0) {
		vec2 grid = face / spacing + vec2(0.085,0.11);
		if (pattern == 2) { grid.y += floor(grid.x) * 0.37; }
		vec2 seam = abs(fract(grid + 0.5) - 0.5) * spacing;
		float e = min(seam.x,seam.y);
		float aa = max(max(fwidth(face.x),fwidth(face.y)), 0.0008);
		col *= 1.0 - 0.61 * (1.0 - smoothstep(0.0,0.009 + aa,e)) * min(1.0,0.011/aa);
	}
	if (w.y < 0.4 && pattern != 5) {
		col *= 0.78 + 0.27 * weather.b;
	}
	ALBEDO = col;
	ROUGHNESS = clamp(shine + (weather.g - 0.5) * 0.29 - wet,0.11,1.0);
	METALLIC = metal;
}

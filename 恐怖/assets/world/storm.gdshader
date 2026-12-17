shader_type sky;

// Tight horizon glows behind the black out-islands. A single cached packed
// texture drives the cirrus, lower rain front and gaps around the moon. No
// TIME, animated cubemap or per-frame scattering pass on integrated GPUs.
uniform sampler2D weather : repeat_enable, filter_linear_mipmap;
uniform vec4 horizon : source_color = vec4(0.18,0.26,0.31,1.0);
uniform vec4 zenith : source_color = vec4(0.035,0.075,0.14,1.0);
uniform vec4 silver : source_color = vec4(0.68,0.81,0.82,1.0);
uniform vec3 source_direction = vec3(-0.34,0.26,-0.90);

void sky() {
	vec3 d = normalize(EYEDIR);
	float up = max(0.0,d.y);
	vec2 stretched = d.xz / (up + 0.22);
	vec2 uv = stretched * vec2(0.27,0.14) + vec2(0.17,0.82);
	float cloud = texture(weather,uv).r * 0.70 + texture(weather,uv*2.13).r * 0.30;
	float outer = smoothstep(0.25,0.88,cloud);
	float a = max(0.0,dot(d,normalize(source_direction)));
	float rim = pow(a,18.0);
	float glow = pow(a,200.0);
	float disc = smoothstep(0.99944,0.99959,a);
	vec3 upper = mix(horizon.rgb,zenith.rgb,smoothstep(0.02,0.76,up));
	upper *= 1.03 - 0.69 * outer;
	upper += silver.rgb * (0.024 + 0.16*rim) * (1.0 - outer);
	upper += silver.rgb * (glow*0.25 + disc*1.55) * (1.0 - smoothstep(0.42,0.83,cloud));
	float seam = smoothstep(-0.047,0.083,d.y);
	COLOR = mix(horizon.rgb,upper,seam);
}

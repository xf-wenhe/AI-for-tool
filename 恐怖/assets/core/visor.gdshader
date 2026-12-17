shader_type canvas_item;
render_mode unshaded;
uniform float threat = 0.0;
uniform bool hidden = false;
uniform bool still_frame = false;
void fragment() {
	vec2 uv = UV - .5;
	float r = dot(uv, uv);
	float pulse = still_frame ? .72 : .68 + .15 * sin(TIME * 5.6);
	float v = smoothstep(.05, .55, r);
	float aperture = hidden ? .92 * smoothstep(.16, .33, abs(uv.y)) : .0;
	vec3 shade = mix(vec3(.004, .015, .024), vec3(.4, .062, .014), threat * pulse);
	COLOR = vec4(shade, max(aperture, v * (.38 + threat * .49)));
}

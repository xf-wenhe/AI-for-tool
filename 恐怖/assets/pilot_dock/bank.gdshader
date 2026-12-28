shader_type spatial;
render_mode unshaded,cull_disabled,shadows_disabled,fog_disabled;
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform vec4 tint : source_color=vec4(.30,.39,.42,1.);
uniform float strength=.24;
uniform float offset=.0;
void fragment(){
	vec2 d=abs(UV*2.-1.);
	float edge=(1.-smoothstep(.42,1.,d.x))*(1.-smoothstep(.18,1.,d.y));
	float rib=texture(grain,UV*vec2(4.8,1.6)+vec2(offset,.17)).r;
	float grain2=texture(grain,UV*vec2(8.,2.2)+offset).r;
	ALBEDO=tint.rgb;
	ALPHA=edge*strength*smoothstep(.26,.67,rib*.76+grain2*.24);
}

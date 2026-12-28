shader_type spatial;
render_mode specular_disabled;
uniform sampler2D page_texture : source_color, filter_linear_mipmap;
void fragment(){
	// Archival cellulose, no mirror component and no emitted fake light.
	// A bounded per-source diffuse lobe represents the matte protective face.
	ALBEDO=texture(page_texture,UV).rgb;
	ROUGHNESS=.99;
	METALLIC=0.;
	SPECULAR=0.;
}
void light(){
	float lambert=max(dot(NORMAL,LIGHT),0.);
	vec3 arrive=LIGHT_COLOR*(ATTENUATION*lambert);
	float light_y=dot(arrive,vec3(.2126,.7152,.0722));
	// Soft shoulder limits near-distance point/spot singularity on a
	// legibility-critical real physical page. Direction and shadow still
	// come from the engine, never from a screen-space brightness panel.
	float shoulder=1./max(1.,light_y/.85);
	DIFFUSE_LIGHT=min(DIFFUSE_LIGHT+arrive*shoulder*.318309886,vec3(.54));
}


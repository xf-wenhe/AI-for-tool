shader_type spatial;
render_mode specular_schlick_ggx;

// The kit is authored in metres. Local seams plus world-space capillary,
// dirt, runoff and reflected emitter fields let a single material cover it.
uniform sampler2D grain : repeat_enable, filter_linear_mipmap;
uniform sampler2D footprints : repeat_disable, filter_linear_mipmap;
uniform sampler2D lamp_field : repeat_disable, filter_linear_mipmap;
uniform float upper_deck;
uniform int zone;
uniform bool economy = false;
uniform int pilot_scan=0;
uniform sampler2D pilot_col: source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D pilot_arm: repeat_enable, filter_linear_mipmap;
uniform sampler2D pilot_nor: hint_normal, repeat_enable, filter_linear_mipmap;

varying vec3 p;
varying vec3 n;
varying flat vec3 tint;
varying flat vec3 coat;
varying flat vec3 span;
varying vec3 object_pos;

void vertex() {
	p = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	n = normalize(MODEL_NORMAL_MATRIX * NORMAL);
	tint = INSTANCE_CUSTOM.rgb;
	float code = floor(INSTANCE_CUSTOM.a + 0.5);
	coat = vec3(mod(floor(code / 16.0), 16.0) / 15.0, mod(code, 16.0) / 15.0, floor(code / 256.0));
	span = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	object_pos = VERTEX * span;
}

vec2 field(vec2 xy, float layer) {
	return vec2(xy.x / 128.0 + 0.5, (xy.y / 128.0 + 0.5 + layer) * 0.5);
}


// R3 clinic architectural envelope. Coordinates are local world metres, fixed
// to the actual built bays and pipe runs. These masks are not tiling grunge.
float clinic_hash(vec2 cell) { return fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453); }
float clinic_ellipse(vec2 q,vec2 origin,vec2 radii) {
	vec2 a=(q-origin)/radii;
	return 1.-smoothstep(.22,1.,dot(a,a));
}
float clinic_weep(vec3 q,vec2 origin,float top,float reach,vec2 radii) {
	float down=top-q.y;
	float envelope=smoothstep(-.15,.10,down)*(1.-smoothstep(reach*.63,reach,down));
	return clinic_ellipse(q.xz,origin,radii*(.54+.46*smoothstep(.0,reach*.7,down)))*envelope;
}
float clinic_leaks(vec3 q) {
	// Measured roots from original layout: service spine -/+5.91, partition
	// faces +/-7.84 and -2.84, outer east wall, isolation header and north gate.
	float a=clinic_weep(q,vec2(-7.84,12.0),5.58,4.2,vec2(.36,.86));
	float b=clinic_weep(q,vec2(7.84,-17.0),5.58,4.8,vec2(.36,.72));
	float c=clinic_weep(q,vec2(-11.25,-2.84),4.86,3.8,vec2(.92,.35));
	float d=clinic_weep(q,vec2(26.84,14.55),5.57,5.3,vec2(.34,.82));
	float e=clinic_weep(q,vec2(-22.68,-14.72),3.13,2.98,vec2(.42,.87));
	float f=clinic_weep(q,vec2(5.20,-25.84),4.98,4.45,vec2(.78,.36));
	return max(max(max(a,b),max(c,d)),max(e,f));
}
float clinic_floor_old(vec2 q) {
	// These are drain joints, wall toe leaks and the documented gurney curve,
	// not a full-room wetness multiplier.
	float wet_a=clinic_ellipse(q,vec2(-5.82,-2.0),vec2(.92,2.25));
	float wet_b=clinic_ellipse(q,vec2(5.82,17.),vec2(.75,2.05));
	float wet_c=clinic_ellipse(q,vec2(25.8,14.55),vec2(2.3,1.30));
	float wet_d=clinic_ellipse(q,vec2(-11.20,-2.60),vec2(2.3,1.10));
	float wet_e=clinic_ellipse(q,vec2(-22.2,-14.7),vec2(1.3,1.65));
	return max(max(wet_a,wet_b),max(max(wet_c,wet_d),wet_e));
}
float clinic_joint(vec2 q,vec2 period,float halfgap,float px) {
	vec2 dist=abs(fract(q/period+.5)-.5)*period;
	return (1.-smoothstep(halfgap,halfgap+px,min(dist.x,dist.y)))*min(1.,max(.06,halfgap*1.75/px));
}

void fragment() {
	// Keep the original surface model for gates, stations, furniture, hardware
	// and sign bodies. Only actual thick architectural planes qualify.
	vec3 aa=abs(n);
	bool hz=aa.y>.92;
	bool upright=aa.y<.12;
	bool floor_plane=hz && n.y>.92 && abs(p.y)<.026 && span.x>45. && span.z>45. && coat.z==3.;
	bool ceiling_plane=hz && n.y<-.92 && p.y>5.25 && p.y<5.96 && span.x>45. && span.z>45.;
	bool wall_plane=upright && span.y>1.05 && span.y<5.8 && min(span.x,span.z)<.43 && max(span.x,span.z)>1.5 && (coat.z==3.||coat.z==1.);
	if (floor_plane||wall_plane||ceiling_plane) {
		bool front=aa.z>aa.x;
		vec2 uv=hz?p.xz:(front?p.xy:p.zy);
		float px=max(max(fwidth(uv.x),fwidth(uv.y)),.0009);
		vec3 grit=texture(grain,uv*vec2(9.3,13.1)).rgb;
		vec3 detailgrain=texture(grain,uv*vec2(3.25,4.8)).rgb;
		float micro=(grit.g-.5)*.055+(detailgrain.r-.5)*.107;
		vec3 body=vec3(.31,.35,.32);
		float wet=0.;
		float cavity=0.;
		float old=0.;
		float rough=.74;
		EMISSION=vec3(0.);
		if (wall_plane) {
			// Lower splash-resistant rectangular tile; separate coved toe
			// moulding, warm neutral upper glazed/plaster wall.
			float y=p.y;
			float skirt=1.-smoothstep(1.69,1.78,y);
			float pl=smoothstep(2.98,3.03,y);
			vec2 pitch=vec2(.307,.255);
			float tilevar=clinic_hash(floor(uv/pitch));
			float plastervar=clinic_hash(floor(uv/vec2(1.56,2.6)));
			float tilegroove=clinic_joint(uv,pitch,.0027,px);
			float expansion=clinic_joint(uv+vec2(.003,0.),vec2(2.44,4.65),.0024,px);
			cavity=mix(tilegroove,expansion*.45,pl);
			vec3 lower=mix(vec3(.115,.238,.218),vec3(.155,.300,.274),tilevar);
			vec3 upper=mix(vec3(.43,.465,.428),vec3(.49,.521,.478),tilevar);
			vec3 painted=mix(vec3(.385,.418,.393),vec3(.42,.452,.420),plastervar);
			body=mix(mix(upper,lower,skirt),painted,pl);
			body=mix(body,mix(vec3(.255,.274,.252),vec3(.123,.169,.153),skirt),cavity*.80);
			body*=1.+micro;
			// Vinyl/ceramic cove follows the real skirting height. A faded
			// clay gasket at material transition is not a fake guidance line.
			float toe=(1.-smoothstep(.205,.245,y));
			float cap=1.-smoothstep(.024,.043,abs(y-1.755));
			body=mix(body,vec3(.066,.106,.097)*(1.+micro),toe*.92);
			body=mix(body,vec3(.23,.27,.23),cap*.82);
			float leak=clinic_leaks(p);
			float drips=texture(grain,vec2((front?p.x:p.z)*4.1,p.y*.19)).r;
			float edgeheight=.055+.15*grit.r;
			float foot=1.-smoothstep(edgeheight,.39+edgeheight,y);
			// At six actual fault roots, darkened runoff trails follow
			// vertical gravity and stop at toe moulding; the rest stays clean.
			old=clamp(leak*(.38+.62*drips)+foot*(.24+leak*.4),0.,1.);
			float salt=smoothstep(.13,.28,old)*(1.-smoothstep(.35,.47,old));
			body=mix(body,body*vec3(.53,.64,.59),old*.89);
			body+=vec3(.048,.053,.039)*salt;
			wet=clamp(old*.65+.02,0.,.75);
						// Glaze reflects its local tile lip and fine surface, not a
			// featureless flat albedo or wall-wide cloud noise.
			vec2 tile_coord=fract(uv/pitch+.5)-.5;
			vec2 dist=abs(tile_coord)*pitch;
			float gx=smoothstep(.0025,.007,dist.x)*(1.-smoothstep(.009,.018,dist.x));
			float gy=smoothstep(.0025,.007,dist.y)*(1.-smoothstep(.009,.018,dist.y));
			vec2 shift=vec2(sign(tile_coord.x)*gx,sign(tile_coord.y)*gy)*.075*(1.-pl)+(grit.rg-.5)*.023;
			vec3 wn=front?vec3(shift,0.):vec3(0.,shift.y,shift.x);
			NORMAL=normalize(NORMAL+mat3(VIEW_MATRIX)*wn);
			body*=1.+(gx+gy)*.035*(1.-pl);
			rough=mix(.59,.83,pl)+cavity*.12-wet*.27+(detailgrain.g-.5)*.09;
			AO=clamp(1.-.23*cavity-.13*old,.48,1.);
		} else if (ceiling_plane) {
			// Real 5.9m soffit: cast 2.4×1.2m rectangular panels with clean
			// mass between access joints, only three collapsed pipe seals.
			cavity=clinic_joint(uv,vec2(2.42,1.22),.006,px);
			float panel=clinic_hash(floor(uv/vec2(2.42,1.22)));
			body=mix(vec3(.385,.411,.390),vec3(.425,.444,.415),panel)*(1.+micro);
			float leak=max(clinic_ellipse(uv,vec2(-5.91,11.0),vec2(.86,1.85)),clinic_ellipse(uv,vec2(5.91,-14.0),vec2(.73,1.50)));
			leak=max(leak,clinic_ellipse(uv,vec2(-5.91,-4.0),vec2(.58,1.55)));
			old=leak*(.52+.48*texture(grain,uv*vec2(.86,.31)).r);
			body=mix(body,vec3(.286,.301,.282),cavity*.63);
			body=mix(body,body*vec3(.51,.61,.56),old*.77);
			rough=.88+(detailgrain.g-.5)*.055;
			AO=clamp(1.-.23*cavity,.6,1.);
		} else {
			// Original PBR porcelain sample in its measured 2-m period.
			// A clean glaze recovers intact tiles. Real chip/normal/AO from the
			// scan increases only at old doors, physical drains and trolley lanes.
			vec2 tex_uv=uv*.5;
			vec3 sampled=texture(pilot_col,tex_uv).rgb;
			vec3 baked=texture(pilot_arm,tex_uv).rgb;
			float grid=clinic_joint(uv,vec2(.5),.0035,px);
			float tile=clinic_hash(floor(uv/.5));
			vec3 clean=mix(vec3(.263,.294,.278),vec3(.331,.359,.325),tile);
			float chips=dot(sampled,vec3(.2126,.7152,.0722));
			vec3 worn=clean*mix(.40,1.22,smoothstep(.075,.43,chips));
			float leak=clinic_floor_old(uv);
			float thresholds=max(clinic_ellipse(uv,vec2(-8.,14.),vec2(1.22,2.0)),clinic_ellipse(uv,vec2(8.,14.),vec2(1.22,2.0)));
			thresholds=max(thresholds,max(clinic_ellipse(uv,vec2(-8.,-14.),vec2(1.22,1.8)),clinic_ellipse(uv,vec2(8.,-14.),vec2(1.22,1.8))));
			float track=1.-smoothstep(.6,1.55,abs(uv.x+3.8));
			float path=track*smoothstep(-14.,-7.,uv.y)*(1.-smoothstep(15.,20.,uv.y))*.22;
			old=clamp(.10+.65*leak+.35*thresholds+path,0.,.92);
						// High-frequency microchip from the measured scan is preserved on
			// intact glaze too; broad old discoloration stays local to wear.
			float parent_luma=dot(textureLod(pilot_col,tex_uv,4.0).rgb,vec3(.2126,.7152,.0722));
			float chipdetail=clamp((chips-parent_luma)/max(.07,parent_luma)*.34,-.17,.13);
			body=mix(clean,worn,old)*(1.+micro+chipdetail*(.63+.37*old));
			body=mix(body,vec3(.151,.164,.153),grid*.78);
			wet=.055+.49*leak+.14*thresholds;
			// Directional paint follows the real existing stripe x=+/-5.91.
			// A slim secondary edge and intermittent stencil retain direction
			// in darkness without changing the objective or route's collision.
			float edge=1.-smoothstep(.021,.044,abs(abs(uv.x)-5.72));
			float segment=smoothstep(.22,.36,abs(fract((uv.y+.2)/1.7)-.5));
			float cadence=edge*segment*step(abs(uv.y),25.4);
			body=mix(body,vec3(.32,.36,.28),cadence*(.65+.35*grit.r));
			rough=clamp(mix(.68,baked.g,old*.54)-.37*wet+grid*.2,.23,.94);
			vec2 contact_uv=field(p.xz,0.);
			float contact=.42+.58*textureLod(footprints,contact_uv,1.1).r;
			body*=contact;
			AO=mix(1.,baked.r,old*.53)*mix(1.,.82,grid)*contact;
			if (!economy) {
				vec2 nn=(texture(pilot_nor,tex_uv).rg*2.-1.)*(.12+old*.31);
				vec3 wn=normalize(vec3(nn.x,max(.65,1.-dot(nn,nn)*.6),-nn.y));
				NORMAL=normalize(mat3(VIEW_MATRIX)*wn);
			}
			vec3 view_ray=normalize(p-CAMERA_POSITION_WORLD);
			float grazing=pow(1.-max(0.,-view_ray.y),3.);
			vec2 reflected=p.xz+view_ray.xz*(3.9/max(.12,-view_ray.y));
			vec3 shine=textureLod(lamp_field,field(reflected,0.),1.3+rough*.7).rgb;
			EMISSION=shine*grazing*wet*.27*contact*(1.-grid);
		}
		ALBEDO=max(vec3(.003),body);
		ROUGHNESS=clamp(rough,.16,.98);
		METALLIC=0.;
		SPECULAR=.25;
	} else {

	vec3 axis = abs(n);
	bool horizontal = axis.y > 0.66;
	bool facing_z = axis.z > axis.x;
	vec2 face = horizontal ? p.xz : (facing_z ? p.xy : p.zy);
	vec3 weather = texture(grain, face * 0.125).rgb;
	vec3 sand = economy ? weather.gbr : texture(grain, face * 0.913).rgb;
	float footprint = max(max(fwidth(face.x), fwidth(face.y)), 0.0007);
	float resolve = 1.0 - smoothstep(0.015, 0.12, footprint);
	float floor_id = float(abs(p.y - upper_deck) < 0.09);
	float height = p.y - floor_id * upper_deck;
	bool deck = n.y > 0.96 && abs(height) < 0.09;
	float stain = weather.r * 0.78 + sand.r * 0.22;
	vec3 body = tint * (0.63 + weather.r * 0.48 + sand.r * 0.16 + sand.g * 0.11);
	float wet = 0.0;
	float oxide = 0.0;
	float cavity = 0.0;
	float pattern = coat.z;
	vec2 interval = vec2(2.4, 1.48);
	vec2 metric = face;
	vec2 outside = (0.5 * span - abs(object_pos)).xz;
	if (!horizontal) {
		vec3 edge = 0.5 * span - abs(object_pos);
		outside = facing_z ? edge.xy : edge.zy;
	}
	float bevel = resolve * (1.0 - smoothstep(0.0, 0.022 + footprint, min(outside.x, outside.y)));
	if (pattern == 1.0) {
		// Cast shuttering, silt and capillary darkening, not a repeat grid
		// painted on every edge of the furniture.
		interval = vec2(3.2, 1.6);
		float salt = smoothstep(0.58, 0.70, stain + (sand.g - 0.5) * 0.19);
		body *= mix(vec3(0.91, 0.94, 0.96), vec3(1.14, 1.12, 1.06), salt);
		body *= 0.94 + (weather.b - 0.45) * 0.14;
		wet = 0.34;
	} else if (pattern == 2.0) {
		interval = vec2(0.245, 3.42);
		float row = floor(face.x / interval.x);
		float board = fract(0.366 * row + 0.141 * floor((face.y + row * 1.21) / interval.y));
		metric.y += row * 1.21;
		vec2 fibres = texture(grain, vec2(face.x * 1.84 + board * 0.031 + weather.r * 0.028, face.y * 0.118)).rb;
		body *= (0.82 + board * 0.26 + (fibres.x - 0.46) * 0.52 + (fibres.y - 0.5) * 0.26);
		body *= vec3(0.93, 0.97, 1.04);
		wet = 0.23;
	} else if (pattern == 3.0) {
		interval = vec2(0.347);
		vec2 tile_uv = floor(face / interval);
		float variation = fract(dot(tile_uv, vec2(0.7139, 0.3111)));
		body *= 0.87 + 0.16 * variation;
		wet = 0.24;
	} else if (pattern == 4.0) {
		float bite = weather.b * 0.28 + weather.r * 0.32 + sand.g * 0.18 + sand.r * 0.22;
		oxide = smoothstep(0.63, 0.777, bite + 0.1 * bevel);
		body = mix(body, vec3(0.39, 0.196, 0.09) * (0.38 + sand.r), oxide);
		body += bevel * (1.0 - oxide) * vec3(0.10, 0.11, 0.12);
	} else if (pattern == 5.0) {
		interval = vec2(0.68, 1.36);
		vec2 flutes = abs(fract(face * vec2(11.0, 3.3)) - 0.5);
		float mesh = smoothstep(0.095, 0.25, flutes.x) * smoothstep(0.12, 0.22, flutes.y);
		body *= 1.05 - 0.48 * mesh * (1.0 - smoothstep(0.015, 0.057, footprint));
		wet = 0.17;
	}
	if (pattern > 0.0 && (pattern != 4.0 || max(span.x, span.z) > 3.3)) {
		vec2 seam = abs(fract(metric / interval + 0.5) - 0.5) * interval;
		float edge_dist = min(seam.x, seam.y);
		float gap = pattern == 2.0 ? 0.007 : 0.0045;
		cavity = (1.0 - smoothstep(0.0, gap + footprint, edge_dist)) * min(1.0, gap * 1.7 / footprint);
		body *= 1.0 - 0.61 * cavity;
	}
	if (!horizontal) {
		float line = smoothstep(0.16, 0.74, p.y - 0.28 * sand.r - weather.r * 0.66);
		float drip = smoothstep(0.27, 0.64, weather.b * 0.72 + sand.r * 0.28);
		float damp = (1.0 - line) * 0.58 + (1.0 - drip) * 0.43;
		body *= mix(vec3(1.0), vec3(0.55, 0.62, 0.60), damp);
		wet = clamp(wet + damp * 0.25, 0.0, 0.7);
	}
	if (deck) {
		vec2 floor_uv = field(p.xz, floor_id);
		float pocket = textureLod(footprints, floor_uv, 0.0).r;
		float rolloff = textureLod(footprints, floor_uv, 1.95).r;
		float contact = 0.32 + 0.34 * pocket + 0.34 * rolloff;
		body *= contact;
		float film = smoothstep(0.39, 0.539, weather.r * 0.65 + weather.b * 0.15 + sand.r * 0.20);
		if (zone == 0 || zone == 4) {
			wet = 0.44 + 0.56 * film;
		} else {
			wet = 0.21 + 0.76 * film;
		}
		body *= 1.0 - wet * 0.14;
		vec3 incident = normalize(p - CAMERA_POSITION_WORLD);
		vec2 warp = (vec2(sand.r, weather.r) - 0.5) * (economy ? 0.29 : 0.76);
		vec2 target = p.xz + incident.xz * (3.9 / max(0.083, -incident.y)) + warp;
		float grazing = 1.0 - clamp(-incident.y, 0.0, 1.0);
		float fade = smoothstep(0.10, 0.23, -incident.y);
		vec3 glint = textureLod(lamp_field, field(target, floor_id), 0.3 + (1.0 - wet) * 1.26).rgb;
		vec3 splash = textureLod(lamp_field, floor_uv, 3.95).rgb;
		vec3 sky = (zone == 0 || zone == 4) ? vec3(0.10, 0.14, 0.17) : vec3(0.04, 0.052, 0.055);
		vec3 reflection = (glint * fade * 0.86 + sky * grazing * wet) * wet * grazing;
		EMISSION = (reflection + splash * 0.88) * contact * (1.0 - cavity);
	} else {
		EMISSION = vec3(0.0);
	}
	// Small perturbations in the plane of the surface. No derivative noise
	// at tile boundaries. Keep the silhouette stable at subpixel distances.
	if (!economy) {
		vec2 slope = (sand.rg - 0.5) * (0.053 + wet * 0.040) * resolve;
		vec3 shift = horizontal ? vec3(slope.x,0.0,slope.y) : (facing_z ? vec3(slope,0.0) : vec3(0.0,slope.yx));
		NORMAL = normalize(NORMAL + mat3(VIEW_MATRIX) * shift);
	}
	bool scanned=pilot_scan>0 && int(pattern)==pilot_scan && n.y>0.92;
	float scan_rough=0.0;
	if (scanned) {
		vec2 tc=face*0.5;
		vec3 sampled=texture(pilot_col,tc).rgb;
		vec3 arm=texture(pilot_arm,tc).rgb;
		float tile=(pilot_scan==3)?1.0:0.0;
		// Preserve the grout in the physical sample rather than overprinting a second grid.
		float dry=clamp(dot(sampled,vec3(.2126,.7152,.0722)),0.,1.);
		// A fired-porcelain finish, not brown unsealed masonry. Retain recorded
		// micro-contrast, pits and grout; the glaze determines the hue.
		vec3 glaze=vec3(.76,.87,.84)*clamp(.115+.82*dry,.0,.87);
		body=mix(sampled*vec3(1.06,.99,.90),glaze,tile);
		body*=1.0-wet*.18;
		body*=mix(.90,1.05,weather.r);
		// Material contact AO, then local architectural contact where the deck lookup is valid.
		float contact=deck?textureLod(footprints,field(p.xz,floor_id),1.0).r:1.0;
		body*=mix(.72,1.,contact);
		AO=mix(1.,arm.r,.56);
		scan_rough=clamp(arm.g*(1.-.53*wet)+.045,.105,.97);
		if (!economy) {
			vec2 xy=texture(pilot_nor,tc).rg*2.-1.;
			vec3 wn=normalize(vec3(xy.x*.46,max(.42,1.-dot(xy,xy)*.44),-xy.y*.46));
			NORMAL=normalize(mat3(VIEW_MATRIX)*wn);
		}
		if (deck) {
			float grazing=1.0-clamp(dot(normalize(CAMERA_POSITION_WORLD-p),n),0.,1.);
			float fresnel=.025+.975*pow(grazing,5.);
			EMISSION*=mix(.22,.94,fresnel)*mix(.78,1.0,dry);
		}
	}
	ALBEDO = max(vec3(0.003), body);
	ROUGHNESS = clamp(coat.x + (sand.r - 0.5) * 0.18 + oxide * 0.23 - wet * 0.37, 0.14, 0.98);
	if(scanned){ROUGHNESS=scan_rough;}
	METALLIC = scanned ? 0.0 : coat.y * (1.0 - oxide);
	}
}

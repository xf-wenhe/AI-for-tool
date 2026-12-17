shader_type canvas_item;
render_mode unshaded;
uniform bool still_frame = false;

float grain(vec2 p) {
	vec3 a = fract(vec3(p.xyx) * vec3(.1031, .11369, .13787));
	a += dot(a, a.yzx + 19.19);
	return fract((a.x + a.y) * a.z);
}

float haze(vec2 p) {
	vec2 i = floor(p);
	vec2 g = fract(p);
	g = g * g * (3.0 - g * 2.0);
	return mix(mix(grain(i), grain(i + vec2(1., 0.)), g.x),
		mix(grain(i + vec2(0., 1.)), grain(i + 1.), g.x), g.y);
}

float box(vec2 p, vec2 c, vec2 r) {
	vec2 q = abs(p - c) - r;
	return 1. - smoothstep(-.00078, .00078, max(q.x, q.y));
}

float girder(vec2 p, vec2 a, vec2 b, float width) {
	vec2 d = b - a;
	float t = clamp(dot(p - a, d) / dot(d, d), 0., 1.);
	return 1. - smoothstep(width - .0007, width + .0007, length(p - (a + t*d)));
}

void fragment() {
	float t = still_frame ? 2.0 : TIME;
	float aspect = SCREEN_PIXEL_SIZE.y / SCREEN_PIXEL_SIZE.x;
	vec2 p = vec2((UV.x - .713) * aspect, UV.y);
	const float tide = .705;
	const vec2 light = vec2(0., .305);
	float below = max(p.y - tide, .0);
	float ripple = haze(p * vec2(27., 245.) + vec2(t * .41, t * .78)) - .5;
	if (below > 0.) {
		p.y = tide - below * 1.20 + ripple * (.018 + below * .42);
		p.x += (.018 + below * .6) * (ripple + .25 * sin(p.y * 213. + t * 1.8));
	}
	float mist = .48 * haze(p * vec2(4., 8.) + vec2(t * .018, .1));
	mist += .34 * haze(p * vec2(10., 24.) + vec2(t * .031, .2));
	mist += .18 * haze(p * vec2(36., 85.) + vec2(t * .051, .0));
	vec3 sky = mix(vec3(.012, .05, .066), vec3(.39, .59, .59), smoothstep(-.085, .76, p.y));
	float moon = length(p - vec2(.18, .28));
	sky += vec3(.73, .80, .75) * (.17 * exp(-4.7 * moon) +
		.22 * (1. - smoothstep(.1095, .1107, moon)));
	sky *= (.38 + .76 * mist);
	float ridge = .526 + .14 * haze(vec2(p.x * 5.3, 4.)) + .03 * haze(vec2(p.x * 30., 3.));
	sky = mix(sky, vec3(.105, .21, .23), .63 * smoothstep(ridge - .008, ridge, p.y));
	float port = .62 + grain(vec2(floor(p.x * 36.), 2.)) * .077;
	sky = mix(sky, vec3(.044, .112, .136), .57 * step(port, p.y));
	float rows = box(vec2(0., p.y), vec2(0., .67), vec2(.1, .0011));
	sky += vec3(.75, .44, .19) * rows * step(.88, grain(vec2(floor(p.x * 157.), 1.)));
	vec2 d = p - light;
	float ray = abs(d.y + d.x * .112 * sin(t * .248 + 1.0));
	float beam = (1. - smoothstep(.002, .012 + abs(d.x) * .17, ray)) * exp(-abs(d.x) * 2.65);
	sky += vec3(.91, .77, .5) * beam * (.1 + mist * .73) * smoothstep(-.88, -.01, d.x);
	float s = 0.;
	// Lantern, gallery, exterior ladder, tapered masonry shaft.
	s = max(s, box(p, vec2(0., .492), vec2(.025 + (p.y - .33) * .052, .166)));
	s = max(s, box(p, vec2(0., .326), vec2(.045, .005)));
	s = max(s, box(p, vec2(0., .305), vec2(.024, .022)));
	s = max(s, box(p, vec2(0., .281), vec2(.032, .0021)));
	s = max(s, box(p, vec2(0., .27), vec2(max(.001, (p.y - .255) * 1.21), .013)));
	s = max(s, girder(p, vec2(0., .224), vec2(0., .269), .0017));
	s = max(s, girder(p, vec2(-.043, .305), vec2(.043, .305), .001));
	s = max(s, girder(p, vec2(-.044, .305), vec2(-.044, .329), .001));
	s = max(s, girder(p, vec2(.044, .305), vec2(.044, .329), .001));
	s = max(s, girder(p, vec2(-.041, .327), vec2(-.02, .352), .002));
	s = max(s, girder(p, vec2(.041, .327), vec2(.02, .352), .002));
	s = max(s, girder(p, vec2(.05, .667), vec2(.035, .334), .0015));
	s = max(s, box(p, vec2(.022, .51), vec2(.023, .003)));
	// Signal mast and cable.
	s = max(s, girder(p, vec2(-.144, .66), vec2(-.128, .423), .0028));
	s = max(s, girder(p, vec2(-.117, .66), vec2(-.128, .423), .0028));
	s = max(s, girder(p, vec2(-.157, .477), vec2(-.101, .477), .002));
	s = max(s, girder(p, vec2(-.128, .38), vec2(-.128, .47), .001));
	if (p.x >= -.128 && p.x < .0) {
		float cable = .403 + .075 * sin((p.x + .128) * 17.);
		s = max(s, 1. - smoothstep(.0004, .0016, abs(p.y - cable)));
	}
	s = max(s, box(p, vec2(-.018, .616), vec2(.085, .046)));
	s = max(s, box(p, vec2(.109, .628), vec2(.046, .038)));
	s = max(s, box(p, vec2(-.222, .663), vec2(.038, .042)));
	s = max(s, box(p, vec2(-.202, .605), vec2(.005, .021)));
	float rock = .593 + .265 * abs(p.x) + .022 * haze(vec2(p.x * 93., 7.)) + .037 * haze(vec2(p.x * 19., 4.));
	s = max(s, smoothstep(rock - .002, rock, p.y));
	vec3 dark = mix(vec3(.011, .026, .032), vec3(.047, .1, .115), mist * .84);
	sky = mix(sky, dark, s);
	float windows = box(p, vec2(.004, .405), vec2(.003, .011));
	windows += box(p, vec2(-.065, .598), vec2(.013, .006));
	windows += box(p, vec2(.094, .611), vec2(.005, .009));
	vec3 fire = vec3(1., .59, .26);
	sky += fire * windows * .63;
	sky += fire * box(p, light, vec2(.019, .013));
	sky += fire * .48 * exp(-35. * length(d));
	sky += vec3(1., .15, .067) * exp(-242. * length(p - vec2(-.128, .38))) * (.72 + .22 * sin(t * 2.4));
	sky += vec3(.07, .12, .125) * mist * smoothstep(.55, .69, p.y);
	if (below > 0.) {
		sky *= (.76 + ripple * .29) * (1. - smoothstep(.005, .28, below));
		sky += vec3(.14, .23, .26) * smoothstep(.21, .55, ripple) * .47;
	}
	sky += (grain(FRAGCOORD.xy + floor(t * 7.)) - .5) * .026;
	sky *= .45 + .52 * smoothstep(.08, .48, UV.x);
	sky *= 1. - smoothstep(.48, .84, distance(UV, vec2(.52, .5)));
	COLOR = vec4(sky, 1.0);
}

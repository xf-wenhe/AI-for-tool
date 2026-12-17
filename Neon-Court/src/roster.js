export const ROLES = {
  guard: { name: '控球后卫', short: '后卫', speed: 1.12, mid: 0.02, long: 0.025, finish: -0.04, defense: 0.02, reach: 0.92, height: 0.96, ratings: [5, 4, 3, 4] },
  wing: { name: '小前锋', short: '小前', speed: 1.02, mid: 0.045, long: 0.015, finish: 0.025, defense: 0, reach: 1, height: 1, ratings: [4, 5, 4, 3] },
  big: { name: '内线中锋', short: '中锋', speed: 0.91, mid: -0.015, long: -0.09, finish: 0.08, defense: 0.07, reach: 1.22, height: 1.08, ratings: [2, 3, 5, 5] },
  sg: { name: '得分后卫', short: '得卫', speed: 1.08, mid: 0.04, long: 0.055, finish: -0.005, defense: -0.005, reach: 0.96, height: 0.98, ratings: [5, 5, 3, 3] },
  pf: { name: '大前锋', short: '大前', speed: 0.96, mid: 0.01, long: -0.045, finish: 0.055, defense: 0.045, reach: 1.13, height: 1.05, ratings: [3, 3, 5, 5] },
};
export const ROLE_ORDER = ['guard', 'wing', 'big', 'sg', 'pf'];
export const LINEUP = ['guard', 'wing', 'big'];
export const COLORS = [
  { name: '荧光绿', main: 0xb9eb35, trim: 0x243522 },
  { name: '电光蓝', main: 0x43baff, trim: 0x153753 },
  { name: '霓虹紫', main: 0xb186ff, trim: 0x382350 },
];
export const AWAY_COLORS = [
  { main: 0xf16935, trim: 0x4b2524 },
  { main: 0xe85178, trim: 0x512039 },
  { main: 0xe7a33b, trim: 0x50321c },
];
export const roleFor = key => ROLES[key] || ROLES.guard;

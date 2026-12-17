export const VENUES = {
  dusk: { name: 'DUSK YARD', label: '黄昏球场', index: '01', floor: '#146966', key: '#e56a36', lines: '#e5f3cd', sky: ['#48364f','#b66e71','#ef9c77','#785d69'], fog: 0x80576a, sun: 0xffae79, light: 0xffc185, seed: 91827 },
  metro: { name: 'METRO DECK', label: '天台球场', index: '02', floor: '#263c78', key: '#b54fb4', lines: '#aeeeff', sky: ['#151d43','#514b88','#aa79b7','#33396c'], fog: 0x514a7d, sun: 0xf3a5ff, light: 0xb8a2ff, seed: 57214 },
  harbor: { name: 'HARBOR LOT', label: '港湾球场', index: '03', floor: '#256d8a', key: '#e4a33b', lines: '#fff1cb', sky: ['#273e51','#699ba3','#f0b77c','#617c83'], fog: 0x66858b, sun: 0xffdb9c, light: 0xffd296, seed: 83316 },
  street: { name: 'BLOCK 04', label: '经典街区', index: '04', floor: '#497c69', key: '#bd593b', lines: '#e7d7ab', sky: ['#678aab','#a0b8c0','#edc594','#8d9a9a'], fog: 0x9bada9, sun: 0xffdc9b, light: 0xffe0ae, seed: 44321 },
};
export const venueFor = key => VENUES[key] || VENUES.dusk;

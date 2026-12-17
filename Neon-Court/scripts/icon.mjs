import { deflateSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';

const size = 256;
const shapes = [[[3,5],[26,5],[21,14],[13,14],[10,20],[20,20],[12,35],[2,35],[9,22],[0,22]],[[29,5],[38,5],[22,35],[13,35]]];
function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a,b] = points[i], [c,d] = points[j];
    if ((b > y) !== (d > y) && x < (c-a)*(y-b)/(d-b)+a) hit = !hit;
  }
  return hit;
}
const pixels = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const mark = shapes.some(p => inside(x * 40 / size, y * 40 / size, p));
  const at = y * (size * 4 + 1) + 1 + x * 4;
  pixels.set(mark ? [217,255,67,255] : [20,27,32,255], at);
}
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4);
  len.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, sum]);
}
const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
await writeFile(new URL('../electron/icon.png', import.meta.url), Buffer.concat([
  Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))
]));

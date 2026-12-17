import { performance } from 'node:perf_hooks';
import { Game } from '../src/game.js';

function run(ticks) {
  let seed = 42;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const game = new Game({ court:'street', teamSize:3, humanIds:[0], duration:100000, random });
  for (let i=0;i<ticks;i++) {
    game.step(1/60, {0:{x:Math.cos(i*.013),z:Math.sin(i*.013),sprint:i%180<60}});
    if (i%60===0) game.drainEvents();
  }
  return game.score;
}
run(3000);
const samples = [];
for (let i=0;i<7;i++) {
  const start=performance.now(), score=run(18000);
  samples.push(performance.now()-start);
  if (i===0) console.log('score', score);
}
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({ ticks:18000, medianMs:+samples[3].toFixed(2), samplesMs:samples.map(x=>+x.toFixed(2)) }));

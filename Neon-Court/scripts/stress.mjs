import { Game } from '../src/game.js';

const seeds = Math.max(1,Math.min(100,Number(process.argv[2]) || 4));
const difficulty = process.argv[3] || 'normal';
if (!['easy','normal','hard'].includes(difficulty)) throw new Error('Difficulty must be easy, normal or hard');
for (const court of ['street','full']) for (const teamSize of [1,2,3]) {
  const totals = { games:0, points:0, attempts:0, made:0, turnovers:0 };
  for (let seed=1;seed<=seeds;seed++) {
    let state = seed;
    const random = () => ((state = (Math.imul(state,1664525)+1013904223) >>> 0) / 4294967296);
    const game = new Game({ court, teamSize, humanIds:[], duration:300, difficulty, random });
    for (let tick=0;!game.ended && tick<18060;tick++) {
      game.step(1/60);
      for (const event of game.drainEvents()) if (event.type === 'turnover') totals.turnovers++;
      for (const p of game.players) {
        if (![p.x,p.z,p.angle,p.vx,p.vz,p.stamina,p.jump,p.gaitPhase,p.dribblePhase].every(Number.isFinite) ||
          p.x < (court === 'street' ? 0 : -13.5)-1e-6 || p.x > 13.5+1e-6 || Math.abs(p.z) > 7+1e-6 || p.stamina < 0 || p.stamina > 1) {
          throw new Error(`Invalid player ${p.id}, ${court} ${teamSize}v${teamSize}, seed ${seed}, tick ${tick}`);
        }
      }
      if (!Object.values(game.ball).every(Number.isFinite) || (game.owner !== null && !game.players[game.owner]))
        throw new Error(`Invalid ball, ${court}, seed ${seed}, tick ${tick}`);
    }
    if (!game.ended) throw new Error(`Match did not end, ${court}, seed ${seed}`);
    totals.games++; totals.points += game.score[0]+game.score[1];
    for (const s of game.teamStats) { totals.attempts += s.attempts; totals.made += s.made; }
  }
  console.log(`${difficulty} ${court} ${teamSize}v${teamSize}`,JSON.stringify(totals));
}

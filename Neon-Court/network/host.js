import { createArena } from './server.js';
const arena = await createArena({ port: Number(process.env.PORT) || 27840, config: {
  court: process.env.RIMRUN_COURT || 'street', duration: Number(process.env.RIMRUN_DURATION) || 180,
  teamSize: Number(process.env.RIMRUN_TEAM_SIZE) || 1, humans: Number(process.env.RIMRUN_HUMANS) || 1,
} });
console.log(`RIM//RUN  端口 ${arena.port}  房间码 ${arena.key}`);
console.log(`地址 ${arena.addresses.join(' / ') || '127.0.0.1'}`);
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, async () => { await arena.close(); process.exit(0); });

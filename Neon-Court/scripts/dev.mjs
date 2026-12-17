import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import electron from 'electron';

const server = await createServer();
await server.listen();
const child = spawn(electron, ['electron/main.cjs'], { stdio: 'inherit', env: { ...process.env, RIMRUN_DEV_URL: 'http://127.0.0.1:5173' } });
let closing = false;
async function close(code = 0) { if (closing) return; closing = true; child.kill(); await server.close(); process.exit(code); }
child.on('error', () => close(1)); child.on('exit', code => close(code || 0));
process.on('SIGINT', () => close()); process.on('SIGTERM', () => close());

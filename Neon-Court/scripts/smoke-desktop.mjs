import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { ARENA_PROTOCOL } from '../src/game.js';

const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const exe=resolve(process.argv[2] || `release/RimRun-${version}-win/RimRun.exe`);
const port=9241, endpoint=`http://127.0.0.1:${port}`;
if (await fetch(`${endpoint}/json/list`).then(()=>true,()=>false)) throw new Error(`Port ${port} is in use`);
const child=spawn(exe,[`--remote-debugging-port=${port}`,'--enable-logging=stderr'],{windowsHide:true});
let log='', socket, peer, next=0; const pending=new Map(), errors=[];
child.stderr.on('data',data=>{ log=(log+data).slice(-4000); });
child.on('error',error=>errors.push(error.message));
async function until(check, label) {
  for (let i=0;i<150;i++) { if (errors.length) throw new Error(errors.join('\n')); const value=await check().catch(()=>null); if (value) return value; await sleep(100); }
  throw new Error(`Timed out: ${label}\n${log}`);
}
function command(method, params={}) {
  return new Promise((resolve,reject)=>{
    const id=++next, timer=setTimeout(()=>{pending.delete(id);reject(new Error(`CDP timeout: ${method}`));},5000);
    pending.set(id,{resolve,reject,timer}); socket.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const result=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
try {
  const page=await until(async()=> (await (await fetch(`${endpoint}/json/list`)).json()).find(p=>p.type==='page' && p.url.includes('index.html')),'desktop page');
  socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  socket.onmessage=event=>{
    const msg=JSON.parse(event.data), request=pending.get(msg.id);
    if (request) { clearTimeout(request.timer); pending.delete(msg.id); msg.error ? request.reject(new Error(msg.error.message)) : request.resolve(msg.result); }
    if (msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text);
  };
  await command('Runtime.enable');
  await until(()=>evaluate(`!!document.querySelector('canvas') && document.querySelector('#error').classList.contains('hidden')`),'WebGL');
  await evaluate(`document.querySelector('#online-top').click(); [...document.querySelectorAll('.modal-action')].find(b=>b.textContent==='创建房间').click()`);
  await until(()=>evaluate(`!!document.querySelector('.room-details')`),'host room');
  const details=await evaluate(`document.querySelector('.room-details').textContent`);
  const key=details.match(/房间码\s*(\d{8})/)?.[1]; if (!key) throw new Error('Missing room key');
  peer=new WebSocket('ws://127.0.0.1:27840'); let started=false, pong=false;
  peer.onopen=()=>peer.send(JSON.stringify({type:'hello',key,protocol:ARENA_PROTOCOL,profile:{role:'wing',number:9,color:1}}));
  peer.onmessage=event=>{
    const msg=JSON.parse(event.data);
    if (msg.type==='start') { started=true; peer.send(JSON.stringify({type:'ping',at:1})); }
    if (msg.type==='pong' && msg.at===1) pong=true;
  };
  await until(async()=>started && pong,'LAN peer');
  await until(()=>evaluate(`!document.querySelector('#hud').classList.contains('hidden') && document.querySelector('#network-status').textContent.includes('LAN')`),'online HUD');
  peer.close();
  await until(()=>evaluate(`document.querySelector('#modal-title').textContent==='联机状态'`),'disconnect notice');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Desktop WebGL, LAN hosting, peer and disconnect: OK');
} finally {
  peer?.close();
  socket?.close();
  if (child.exitCode === null) child.kill();
}

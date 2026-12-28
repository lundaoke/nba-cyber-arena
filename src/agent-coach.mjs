/** Optional local process adapter. No API credentials, network calls or shell by default. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { validatePlan } from './coach.mjs';
const common=readFileSync(new URL('../agents/COACH.md',import.meta.url),'utf8');
export function createExternalCoach({command,args=[],profile='team-1',timeoutMs=60000}){
 if(!command||!['team-1','team-2','team-3','team-4'].includes(profile))throw Error('Invalid command or profile');
 const role=readFileSync(new URL('../agents/'+profile+'.md',import.meta.url),'utf8');
 return view=>new Promise((resolve,reject)=>{
  const cp=spawn(command,args,{shell:false,stdio:['pipe','pipe','pipe']});
  let out='',err='',done=false; const finish=(e,value)=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(value)};
  const timer=setTimeout(()=>{cp.kill();finish(Error('Coach response timed out'))},timeoutMs);
  cp.on('error',e=>finish(e));cp.stdout.setEncoding('utf8');cp.stderr.setEncoding('utf8');
  cp.stdout.on('data',c=>{out+=c;if(out.length>200000){cp.kill();finish(Error('Coach response too large'))}});
  cp.stderr.on('data',c=>{err=(err+c).slice(-2000)});
  cp.stdin.on('error',e=>finish(e));
  cp.on('close',code=>{if(code!==0)return finish(Error('Coach exited '+code+': '+err));try{finish(null,validatePlan(JSON.parse(out.trim()),view))}catch(e){finish(e)}});
  cp.stdin.end(JSON.stringify({protocol:'nba-coach-v1',system:common,profile:role,view}));
 });
}

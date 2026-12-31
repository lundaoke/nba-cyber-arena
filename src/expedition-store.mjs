import {newPlayerSimulation} from './simulate.mjs';
import {expeditionHistorySummaries,expeditionHistoryRecord} from './expedition-history.mjs';
/** Server-owned local Expedition saves. Atomic, revision-checked replacements. */
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,readdirSync,writeFileSync,renameSync,unlinkSync,lstatSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {spatialMatchReplay} from './history-store.mjs';
import {aggregateExpeditionHall,lineupHallCandidate} from './expedition-hall.mjs';
import {expeditionChallengeCatalog,expeditionChallengeProgress} from './expedition-challenges.mjs';
import {EXPEDITION_VERSION,createExpedition,expeditionAction,expeditionView,expeditionTemplates,expeditionPoolOptions} from './expedition.mjs';
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX=64*1024*1024;
const err=(message,status=409)=>Object.assign(Error(message),{status});
export function createExpeditionStore({directory=null,stock}={}){
 const memory=new Map(),replays=new Map(),busy=new Set();
 if(directory)mkdirSync(directory,{recursive:true});
 function path(id){if(!ID.test(id))throw err('无效征途ID',404);return join(directory,id+'.json')}
 function read(id){
  if(!ID.test(id))throw err('无效征途ID',404);
  if(!directory){const x=memory.get(id);if(!x)throw err('征途不存在',404);return structuredClone(x)}
  try{
   const file=path(id),info=lstatSync(file);
   if(!info.isFile()||info.size>MAX)throw Error('无效存档');
   const x=JSON.parse(readFileSync(file,'utf8'));
   if(x.id!==id||x.state.schema!==EXPEDITION_VERSION||!Number.isSafeInteger(x.state.revision))throw Error('无效存档');
   return x;
  }catch(e){throw err(e.code==='ENOENT'?'征途不存在':'征途存档损坏或不可读，原文件保留',e.code==='ENOENT'?404:409)}
 }
 function commitRun(x){
  if(!directory){memory.set(x.id,structuredClone(x));return}
  const dest=path(x.id),temp=join(directory,'.'+randomUUID()+'.tmp'),data=JSON.stringify(x);
  if(Buffer.byteLength(data)>MAX)throw err('征途存档超过容量，未修改原存档');
  try{
   // Windows requires a writable handle for fsync. Flush the descriptor that
   // created the temporary file before publishing it with the atomic rename.
   const fd=openSync(temp,'wx',0o600);
   try{writeFileSync(fd,data,'utf8');fsyncSync(fd)}finally{closeSync(fd)}
   renameSync(temp,dest);
  }catch(e){try{unlinkSync(temp)}catch{}throw err('征途保存失败，原存档未修改',500)}
 }
 // A multi-round campaign can easily outgrow a single 64 MiB JSON file. A
 // completed spatial game's recording is immutable. Publish its pointer only
 // after the full replay is durable, keeping all subsequent run updates small.
 function commit(x){
  const index=x.state.matches.length-1,m=x.state.matches[index];
  if(m?.result?.simulation!=='spatial'||!Array.isArray(m.result.history))return commitRun(x);
  const {history,decisions,...box}=m.result;
  const replayId=randomUUID(),file=directory&&join(directory,x.id+'-'+index+'-'+replayId+'.json.gz');
  const saved={...m,result:box,replayId,hallLineup:lineupHallCandidate(m)};
  const compact={...x,state:{...x.state,matches:[...x.state.matches.slice(0,-1),saved]}};
  const payload={id:x.id,index,seed:box.seed,history,decisions};
  let created=false;
  try{
   if(directory){
    const raw=JSON.stringify(payload);
    if(Buffer.byteLength(raw)>MAX)throw err('单场空间回放超过容量，未修改原存档');
    const data=gzipSync(raw,{level:1});
    const fd=openSync(file,'wx',0o600);
    created=true;
    try{writeFileSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}
   }else replays.set(replayId,payload);
   commitRun(compact);
  }catch(e){
   if(created)try{unlinkSync(file)}catch{}
   replays.delete(replayId);
   if(e.status)throw e;
   throw err('保存空间回放失败，原存档未修改',500);
  }
 }
 function readMatch(x,index){
  const {id}=x,m=x.state.matches[index];
  if(!Number.isSafeInteger(index)||index<0||!m)throw err('比赛不存在',404);
  if(!Object.hasOwn(m,'replayId'))return m;
  const {replayId,hallLineup,...record}=m;
  try{
   if(typeof replayId!=='string'||!ID.test(replayId))throw Error();
   let payload;
   if(directory){
    const file=join(directory,id+'-'+index+'-'+replayId+'.json.gz'),info=lstatSync(file);
    if(!info.isFile()||info.size>MAX)throw Error();
    payload=JSON.parse(gunzipSync(readFileSync(file),{maxOutputLength:MAX}).toString('utf8'));
   }else payload=structuredClone(replays.get(replayId));
   if(payload?.id!==id||payload.index!==index||payload.seed!==m.result.seed||
      !Array.isArray(payload.history)||!Array.isArray(payload.decisions))throw Error();
   return spatialMatchReplay({...record,result:{...m.result,history:payload.history,decisions:payload.decisions}});
  }catch{throw err('空间回放损坏或不可读，征途进度已保留')}
 }
 function storedIds(){return directory?readdirSync(directory).filter(n=>n.endsWith('.json')&&ID.test(n.slice(0,-5))).map(n=>n.slice(0,-5)):[...memory.keys()]}
 const view=x=>({id:x.id,createdAt:x.createdAt,updatedAt:x.updatedAt,...expeditionView(x.state)});
 return {
  list(){
   const ids=storedIds();
   const rows=[],errors=[];
   for(const id of ids)try{const x=read(id),s=x.state;rows.push({id,updatedAt:x.updatedAt,phase:s.phase,...(s.simulation==='spatial'?{simulation:'spatial'}:{}),...(s.heartMode?{heartMode:true,hearts:s.hearts,heartLimit:s.heartLimit}:{}),round:s.round+1,seed:s.seed,played:s.matches.length,roster:s.roster.length,poolPreset:s.poolPreset??'all',challenge:s.challenge?.id??null,challengeStatus:expeditionChallengeProgress(s)?.status??null})}catch{errors.push(id)}
   return {runs:rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),unreadable:errors.length,templates:expeditionTemplates(stock),poolOptions:expeditionPoolOptions(stock),challenges:expeditionChallengeCatalog()};
  },
  historyItems(){
   const items=[];let skipped=0;
   for(const id of storedIds())try{const result=expeditionHistorySummaries(read(id));items.push(...result.items);skipped+=result.skipped}catch{skipped++}
   return {items,skipped};
  },
  historyRecord(id,index){const row=read(id);return expeditionHistoryRecord(row,readMatch(row,index),index)},
  hall(){
   const rows=[];let unreadableRuns=0;
   for(const id of storedIds())try{
    const x=read(id),state=x.state;
    // Release large replay arrays as each run is read. Keep only the verified
    // lineup candidate and box scores in the temporary aggregate, never write it.
    const matches=state.matches.map(m=>{
     if(!m?.result)return m;
     const {history,decisions,...box}=m.result;
     return {...m,result:box,hallLineup:lineupHallCandidate(m)??m.hallLineup??null};
    });
    rows.push({...x,state:{...state,live:null,matches}});
   }catch{unreadableRuns++}
   return aggregateExpeditionHall(rows,{unreadableRuns})
  },
  create(input){
   const now=new Date().toISOString(),id=randomUUID();
   const x={id,createdAt:now,updatedAt:now,state:createExpedition({seed:input.seed,difficulty:input.difficulty,rules:input.rules,simulation:newPlayerSimulation(input.simulation),stock,template:input.template,poolPreset:input.poolPreset,challenge:input.challenge,opponentBoostEnabled:input.opponentBoostEnabled,heartMode:true,fullDraft:true,legendStories:input.legendStories??false,gmDecisionMode:input.gmDecisionMode??'off',seriesFormat:input.seriesFormat??'auto',conquestEnabled:input.conquestEnabled??false})};
   commit(x);return view(x)
  },
  get(id){return view(read(id))},
  match(id,index){return readMatch(read(id),index)},
  async action(id,input){
   if(busy.has(id))throw err('该征途正在处理另一项操作，请稍后刷新');
   busy.add(id);
   try{
    const x=read(id),next=await expeditionAction(x.state,input);
    if(read(id).state.revision!==x.state.revision)throw err('另一窗口已保存，请刷新后重试');
    const stamp=new Date().toISOString(),matchTimes=[...(x.matchTimes??[])];
    if(next.matches.length>x.state.matches.length)matchTimes[x.state.matches.length]=stamp;
    const updated={...x,state:next,updatedAt:stamp,matchTimes},result=view(updated);
    commit(updated);return result;
   }finally{busy.delete(id)}
  }
 }
}

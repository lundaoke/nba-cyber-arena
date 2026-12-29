/** Local-only, write-once match history. No service/network dependencies. */
import { closeSync, constants, existsSync, fstatSync, fsyncSync, linkSync, lstatSync,
  mkdirSync, openSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { synergyLabel, synergyCatalog } from './traits.mjs';
import { gameMvp } from './mode-awards.mjs';
import { validateEnergyMap, valuesByPlayer } from './energy.mjs';
import { normalizeSimulation } from './simulate.mjs';
import { spatialEvent, spatialProjection, validPlayingTime } from './spatial-record.mjs';

const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_PATTERN=new RegExp('^'+UUID+'$');
const ID_PATTERN=new RegExp('^'+UUID+'-(0|[1-9][0-9]{0,5})$');
const SCHEMA_VERSION=1, MAX_BYTES=64*1024*1024;
const scalar=v=>typeof v==='string'||typeof v==='boolean'||v===null||typeof v==='number'&&Number.isFinite(v);
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const recordObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const requiredText=(v,key,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Invalid '+key);return v;};
const scalarFields=(obj,fields)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(obj??{},k)&&scalar(obj[k])).map(k=>[k,obj[k]]));
const numbers=v=>Array.isArray(v)&&v.every(x=>typeof x==='number'&&Number.isFinite(x))?[...v]:undefined;
const strings=v=>Array.isArray(v)&&v.every(x=>typeof x==='string')?[...v]:undefined;
function pair(v,key){
 if(!Array.isArray(v)||v.length!==2||v.some(x=>!integer(x)))throw Error('Invalid '+key);
 return [...v];
}
function objectMap(v,convert){
 if(!recordObject(v))return {};
 // Object.fromEntries creates own data properties, including unusual player
 // IDs such as "__proto__", without mutating object prototypes.
 return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,convert(x)]).filter(([,x])=>x!==undefined));
}
const PLAY_TYPES=new Set(['roll','pop','handoff','offball','post','isolation']);
function projectPlayerTactic(tactic){
 if(!recordObject(tactic))return undefined;
 const out=scalarFields(tactic,['role','usage','attackTarget']),list=tactic.playbook;
 if(Array.isArray(list)&&list.length>=2&&list.length<=4&&new Set(list).size===list.length&&Array.from(list).every(x=>PLAY_TYPES.has(x))){
  out.playbook=[...list];
 }
 return out;
}
function projectPlan(plan){
 if(!recordObject(plan))throw Error('Invalid historical coach plan');
 const out=scalarFields(plan,['pace','emphasis','defense','doubleTarget','crash','handler','secondary','timeoutRun','timeoutDeficit','timeoutCooldown','lateFoul','reason']);
 if(plan.playFocus==='auto'||PLAY_TYPES.has(plan.playFocus))out.playFocus=plan.playFocus;
 if(strings(plan.lineup))out.lineup=strings(plan.lineup);
 if(recordObject(plan.matchups))out.matchups=objectMap(plan.matchups,x=>typeof x==='string'?x:undefined);
 if(recordObject(plan.playerTactics))out.playerTactics=objectMap(plan.playerTactics,projectPlayerTactic);
 return out;
}
function projectDecision(d){
 if(!recordObject(d)||!Array.isArray(d.plans)||d.plans.length!==2)throw Error('Invalid historical decision');
 return {...scalarFields(d,['reason','quarter','clock']),score:pair(d.score,'decision score'),plans:d.plans.map(projectPlan)};
}
function projectEvent(e){
 if(!recordObject(e))throw Error('Invalid historical event');
 const out=scalarFields(e,['event','team','p','def','victim','reason','bonus','retain','pf','qf','handler','contest','type','subtype',
  'tactic','response','expectedOpportunity','actualMatchup','reads','prob','blockP','roll','made','foul','trans','block','points','assist','steal',
  'passRoute','passRisk','receiver','entryHandler','entryRoute','entryRisk','helper','leftOpen','doubleTarget','expectedReturn','switchFrom','switchTo',
  'playCaller','playCallerLevel','playReason','screener','screenWon','passWindow','reception','entryWindow','entryReception',
  'trapDef','nominalDef','rotationAttempt','recovery','rotator','blocker','crash','lastFT','three','shotForm','defenderForm']);
 if(e.initiation==='noCall'||e.initiation==='offensive')out.initiation=e.initiation;
 if(strings(e.trace))out.trace=strings(e.trace);
 if(Array.isArray(e.onCourt)&&e.onCourt.length===2&&e.onCourt.every(r=>strings(r)&&r.length===5))
  out.onCourt=e.onCourt.map(strings);
 if(Array.isArray(e.rolls))out.rolls=e.rolls.map(r=>scalarFields(r,['roll','made']));
 if(!out.event)throw Error('Invalid historical event type');
 return out;
}
function projectHistory(h,spatial){
 if(!recordObject(h))throw Error('Invalid historical possession');
 const out={...scalarFields(h,['event','team','q','start','clock','reason']),score:pair(h.score,'history score')};
 for(const k of ['before','momentum','qf'])if(numbers(h[k]))out[k]=numbers(h[k]);
 if(Array.isArray(h.lineup)&&h.lineup.length===2&&h.lineup.every(x=>strings(x)))out.lineup=h.lineup.map(strings);
 if(spatial&&h.event!=='timeout')out.spatial=spatial(h.spatial);
 if(Array.isArray(h.events))out.events=h.events.map(e=>spatial?{...projectEvent(e),...spatialEvent(e)}:projectEvent(e));
 if(Array.isArray(h.synergies)){
  const used=new Set(),valid=[];
  for(const x of h.synergies){
   if(!recordObject(x)||!synergyLabel(x.id)||![0,1].includes(x.team)||used.has(x.team)||
      typeof x.actor!=='string'||typeof x.partner!=='string'||x.actor===x.partner||
      !strings(x.onCourt)||x.onCourt.length!==5||new Set(x.onCourt).size!==5||
      !x.onCourt.includes(x.actor)||!x.onCourt.includes(x.partner))continue;
   used.add(x.team);
   valid.push({id:x.id,label:synergyLabel(x.id),team:x.team,actor:x.actor,partner:x.partner,stage:synergyCatalog().find(d=>d.id===x.id).stage,onCourt:[...x.onCourt]});
  }
  if(valid.length)out.synergies=valid;
 }
 if(Array.isArray(h.synergyOpportunities)&&out.events){
  const valid=[];
  for(const x of h.synergyOpportunities){
   if(!recordObject(x)||!synergyLabel(x.id)||![0,1].includes(x.team)||
      typeof x.actor!=='string'||typeof x.partner!=='string'||x.actor===x.partner||
      !integer(x.at,0,out.events.length-1)||typeof x.eligible!=='boolean'||typeof x.activated!=='boolean')continue;
   if(x.activated&&(!x.eligible||!out.synergies?.some(p=>p.team===x.team&&p.id===x.id&&p.actor===x.actor&&p.partner===x.partner)))continue;
   valid.push(scalarFields(x,['id','team','actor','partner','at','eligible','activated']));
  }
  if(valid.length)out.synergyOpportunities=valid;
 }
 return out;
}
function projectTeam(team){
 if(!recordObject(team)||!Array.isArray(team.players)||team.players.length<5||team.players.length>20)throw Error('Invalid historical team');
 const players=team.players.map(p=>{
  if(!recordObject(p))throw Error('Invalid historical player');
  const n=requiredText(p.n??p.id,'player ID');
  return {n,...scalarFields(p,['cn','season','fullName','canonicalId','basketballCountry','sourceSeason']),...(Number.isInteger(p.ageAtEvent)&&p.ageAtEvent>=18&&p.ageAtEvent<=60?{ageAtEvent:p.ageAtEvent}:{})};
 });
 if(new Set(players.map(p=>p.n)).size!==players.length)throw Error('Duplicate player on historical team');
 return {name:requiredText(team.name,'team name'),players};
}
// Old records have no officiating settings. Never fill their gaps with today's defaults.
function projectRules(input){
 if(!recordObject(input))return {};
 const rules={};
 for(const key of ['handCheck','strictInitiation'])if(typeof input[key]==='boolean')rules[key]=input[key];
 if(['loose','standard','strict'].includes(input.defensiveContact))rules.defensiveContact=input.defensiveContact;
 return Object.keys(rules).length?{rules}:{};
}
function projectConfig(config={}){
 if(!recordObject(config))config={};
 const out={...scalarFields(config,['teamCount','rosterSize','mode','budget','rounds','seriesBestOf','conquest']),...projectRules(config.rules)};
 if(Object.hasOwn(config,'simulation'))out.simulation=normalizeSimulation(config.simulation);
 if(numbers(config.decades))out.decades=numbers(config.decades);
 if(numbers(config.groupCounts))out.groupCounts=numbers(config.groupCounts);
 // No model object, endpoint, model profile/account, key, credentials or raw
 // prompt/view is accepted. Coach kind/style helps interpret the result.
 if(Array.isArray(config.seats))out.seats=config.seats.map(s=>scalarFields(s,['name','type','difficulty','style','era','countryPool']));
 return out;
}
const STAT_COUNTERS=['pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','ast','to','stl','blk','pf','open','light','heavy','blocked'];
const STAT_KEYS=['n','pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','ast','to','stl','blk','pf','disqOrder','flagrant','ejected','open','light','heavy','blocked','pm'];
const PLAYER_MAPS=['initialEnergyByPlayer','finalEnergyByPlayer','secondsByPlayer'];
function projectPlayerMaps(result,teams){
 // Legacy snapshots have no energy data. A partial snapshot cannot be replayed reliably.
 if(!PLAYER_MAPS.some(key=>key in result))return {};
 for(const key of PLAYER_MAPS){
  const field=Object.getOwnPropertyDescriptor(result,key);
  if(!field?.enumerable||!recordObject(field.value))throw Error('Invalid or missing historical '+key);
 }
 const secondsByPlayer=valuesByPlayer(teams.map(team=>team.players),result.seconds);
 const ids=Object.keys(secondsByPlayer),input=result.secondsByPlayer;
 const proto=Object.getPrototypeOf(input);
 if((proto!==Object.prototype&&proto!==null)||Reflect.ownKeys(input).length!==ids.length||ids.some(id=>{
  const field=Object.getOwnPropertyDescriptor(input,id);
  return !field?.enumerable||!Object.hasOwn(field,'value')||!validPlayingTime(field.value,result.simulation)||field.value!==secondsByPlayer[id];
 }))throw Error('Historical secondsByPlayer must match roster playing times');
 return {
  initialEnergyByPlayer:validateEnergyMap(result.initialEnergyByPlayer,ids,{complete:true,field:'initialEnergyByPlayer'}),
  finalEnergyByPlayer:validateEnergyMap(result.finalEnergyByPlayer,ids,{complete:true,field:'finalEnergyByPlayer'}),
  secondsByPlayer
 };
}
function projectResult(result,teams){
 if(!recordObject(result))throw Error('Invalid game result');
 const simulation=normalizeSimulation(result.simulation);
 const spatial=simulation==='spatial'?spatialProjection(teams.map(t=>t.players)):null;
 const score=pair(result.score,'final score');
 if(score[0]===score[1]||result.winner!==(score[0]>score[1]?0:1))throw Error('Invalid completed-game winner');
 if(!integer(result.seed,1,0xffffffff))throw Error('Invalid game seed');
 if(!Array.isArray(result.stats)||result.stats.length!==2||result.stats.some((s,i)=>!Array.isArray(s)||s.length!==teams[i].players.length))throw Error('Invalid historical player statistics');
 const stats=result.stats.map((rows,i)=>rows.map((p,j)=>{
  if(p?.n!==teams[i].players[j].n||!STAT_COUNTERS.every(k=>integer(p[k]))||!Number.isSafeInteger(p.pm))throw Error('Historical player statistics do not match roster');
  if(p.fgm>p.fga||p.tpm>p.tpa||p.ftm>p.fta||p.pts!==2*p.fgm+p.tpm+p.ftm||p.tpm>p.fgm||p.open+p.light+p.heavy!==p.fga||p.blocked>p.fga-p.fgm)throw Error('Invalid historical player statistics');
  return scalarFields(p,STAT_KEYS);
 }));
 if(stats.some((rows,i)=>rows.reduce((sum,p)=>sum+p.pts,0)!==score[i]))throw Error('Historical box score mismatch');
 if(!Array.isArray(result.seconds)||result.seconds.length!==2||result.seconds.some((s,i)=>!numbers(s)||s.some(x=>!validPlayingTime(x,simulation))||s.length!==teams[i].players.length))throw Error('Invalid historical playing times');
 if(!Array.isArray(result.quarters)||result.quarters.length<4||result.quarters.some((q,i)=>q?.quarter!==i+1))throw Error('Invalid historical quarters');
 const quarters=result.quarters.map(q=>({quarter:q.quarter,score:pair(q.score,'quarter score'),points:pair(q.points,'quarter points')}));
 let cumulative=[0,0];
 for(const quarter of quarters){
  cumulative=cumulative.map((x,i)=>x+quarter.points[i]);
  if(quarter.score.some((x,i)=>x!==cumulative[i]))throw Error('Historical quarter score mismatch');
 }
 if(cumulative.some((x,i)=>x!==score[i]))throw Error('Historical final quarter mismatch');
 for(const key of ['decisions','history'])if(!Array.isArray(result[key])||!result[key].length)throw Error('Missing historical '+key);
 return {version:requiredText(result.version,'engine version',100),seed:result.seed,...projectRules(result.rules),score,winner:result.winner,quarters,
  possessions:pair(result.possessions,'possessions'),stats,seconds:result.seconds.map(numbers),...projectPlayerMaps(result,teams),
  teamTurnovers:pair(result.teamTurnovers,'team turnovers'),timeouts:pair(result.timeouts,'timeouts'),
  ...(result.simulation!==undefined?{simulation}:{}),
  decisions:result.decisions.map(projectDecision),history:result.history.map(h=>projectHistory(h,spatial))};
}
function makeRecord(input){
 if(!recordObject(input)||typeof input.sessionId!=='string'||!UUID_PATTERN.test(input.sessionId)||!integer(input.matchIndex,0,999999))throw Error('Invalid history session or match index');
 const id=input.sessionId+'-'+input.matchIndex;
 const stamp=new Date(input.playedAt);
 if(typeof input.playedAt!=='string'||!Number.isFinite(stamp.getTime()))throw Error('Invalid history date');
 if(!Array.isArray(input.teams)||input.teams.length!==2)throw Error('History requires two teams');
 const teams=input.teams.map(projectTeam);
 if(new Set(teams.flatMap(t=>t.players.map(p=>p.n))).size!==teams[0].players.length+teams[1].players.length)throw Error('Duplicate player across historical teams');
 const result=projectResult(input.result,teams);
 const config=projectConfig(input.config);
 if(config.simulation!==undefined&&config.simulation!==normalizeSimulation(result.simulation))throw Error('Historical simulation mismatch');
 const record={schemaVersion:SCHEMA_VERSION,id,sessionId:input.sessionId,matchIndex:input.matchIndex,playedAt:stamp.toISOString(),
  teams,config,result,mvp:gameMvp({teams:teams.map(t=>t.players),result})};
 if(input.pair!==undefined)record.pair=pair(input.pair,'league pair');
 return record;
}
function historySummary(r){
 return {id:r.id,sessionId:r.sessionId,matchIndex:r.matchIndex,playedAt:r.playedAt,
  ...(r.result.simulation==='spatial'?{simulation:'spatial'}:{}),
  teams:r.teams.map(t=>({name:t.name,playerCount:t.players.length})),score:[...r.result.score],
  winner:r.result.winner,version:r.result.version,seed:r.result.seed,mode:r.config.mode??null,mvp:r.mvp??gameMvp({teams:r.teams.map(t=>t.players),result:r.result}),
  ...(r.pair?{pair:[...r.pair]}:{})};
}
// A valid compression header or IndexedDB key alone says nothing about the
// recorded lineups, frame shape or score. Reuse the normal replay projection
// on demand, without loading the recording during a campaign list or resume.
export function spatialMatchReplay(match){
 if(match?.result?.simulation!=='spatial')throw Error('Invalid spatial recording');
 const teams=match.teams.map((players,t)=>projectTeam({name:String(t),players}));
 if(teams.length!==2)throw Error('Invalid spatial teams');
 return {...match,result:projectResult(match.result,teams)};
}
// The offline worker shares the exact same record validation and public summary.
export { makeRecord, historySummary, ID_PATTERN };
const pathEqual=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
function assertDirectory(directory){
 const stat=lstatSync(directory);
 if(!stat.isDirectory()||stat.isSymbolicLink()||!pathEqual(realpathSync(directory),directory))throw Error('Unsafe history directory');
}
function openDirectory(directory){
 // Check the closest existing ancestor before creating the local directory;
 // neither a symlink history root nor a symlinked ancestor is silently used.
 let parent=directory;
 while(!existsSync(parent)){const next=dirname(parent);if(next===parent)break;parent=next;}
 assertDirectory(parent);
 mkdirSync(directory,{recursive:true,mode:0o700});assertDirectory(directory);
}
function safeFile(stat){return stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=MAX_BYTES;}
const fileStamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
function readSafe(path){
 const before=lstatSync(path);if(!safeFile(before))return null;
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{
  const stat=fstatSync(fd);if(!safeFile(stat)||stat.dev!==before.dev||stat.ino!==before.ino)return null;
  const bytes=readFileSync(fd);if(bytes.length>MAX_BYTES)return null;
  return JSON.parse(bytes.toString('utf8'));
 }finally{closeSync(fd)}
}
export function createHistoryStore({directory}={}){
 if(typeof directory!=='string'||!directory.trim())throw Error('History directory is required');
 const root=resolve(directory);openDirectory(root);
 const cached=new Map();
 function target(id){
  if(typeof id!=='string'||!ID_PATTERN.test(id))throw Error('Invalid history ID');
  assertDirectory(root);return join(root,id+'.json');
 }
 function get(id){
  const path=target(id);
  try{
   const raw=readSafe(path);
   if(raw?.schemaVersion!==SCHEMA_VERSION||raw.id!==id)return null;
   const r=makeRecord(raw);if(r.id!==id)return null;return r;
  }catch(e){if(e.code==='EACCES'||e.code==='EPERM')throw e;return null;}
 }
 function list({offset=0,limit=20}={}){
  if(!integer(offset,0,1000000)||!integer(limit,1,100))throw Error('Invalid history pagination');
  assertDirectory(root);const summaries=[],present=new Set();let skipped=0;
  for(const entry of readdirSync(root,{withFileTypes:true})){
   if(!entry.name.endsWith('.json'))continue;
   const id=entry.name.slice(0,-5);if(!ID_PATTERN.test(id))continue;
   present.add(id);
   try{
    const info=lstatSync(target(id));if(!safeFile(info)){skipped++;cached.delete(id);continue;}
    const stamp=fileStamp(info);let item=cached.get(id);
    if(!item||item.stamp!==stamp){
     const r=get(id);if(!r){skipped++;cached.delete(id);continue;}
     item={stamp,summary:historySummary(r)};cached.set(id,item);
    }
    summaries.push(item.summary);
   }catch{skipped++;cached.delete(id);}
  }
  for(const id of cached.keys())if(!present.has(id))cached.delete(id);
  summaries.sort((a,b)=>b.playedAt.localeCompare(a.playedAt)||a.id.localeCompare(b.id));
  return {items:structuredClone(summaries.slice(offset,offset+limit)),total:summaries.length,offset,limit,skipped};
 }
 function save(input){
  const r=makeRecord(input),path=target(r.id);
  const old=get(r.id);if(old)return {id:r.id,created:false,record:old};
  // A corrupt or otherwise unsafe file at this ID is not overwritten.
  if(existsSync(path))throw Error('History ID already exists but cannot be read');
  const bytes=Buffer.from(JSON.stringify(r),'utf8');
  if(bytes.length>MAX_BYTES)throw Error('History record exceeds size limit');
  const temp=join(root,'.history-'+randomUUID()+'.tmp');
  try{
   const fd=openSync(temp,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600);
   try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd)}
   assertDirectory(root);
   try{linkSync(temp,path);}catch(e){
    if(e.code!=='EEXIST')throw e;
    // Another process can safely publish the same ID first. Do not replace it.
    const existing=get(r.id);if(existing)return {id:r.id,created:false,record:existing};
    throw Error('History ID already exists but cannot be read');
   }
  }finally{try{unlinkSync(temp)}catch(e){if(e.code!=='ENOENT')throw e;}}
  // Best-effort directory sync improves crash durability on platforms where
  // directory descriptors are supported. The file itself was already synced.
  if(process.platform!=='win32'){
   try{const fd=openSync(root,constants.O_RDONLY);try{fsyncSync(fd)}finally{closeSync(fd)}}catch(e){if(!['EINVAL','ENOTSUP','EISDIR','EPERM','EBADF'].includes(e.code))throw e;}
  }
  return {id:r.id,created:true,record:r};
 }
 return Object.freeze({save,list,get});
}

import {createExpedition,expeditionAction,expeditionView,identity} from '../src/expedition.mjs';
import assert from 'node:assert/strict';
import {playGame} from '../src/simulate.mjs';
import {writeFileSync,appendFileSync} from 'node:fs';
const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
const sum=a=>a.reduce((s,x)=>s+x,0);
const seeds=[42,77,123,31415,2026,20261228,99,56321,9001,187];
for(let i=1;i<100;i++){const s=createExpedition({seed:i});if(s.coachOffer.includes('grandma')){seeds.push(i);break}}
const seededIndex=(seed,rev,n)=>(Math.imul(seed+rev,0x9e3779b9)>>>0)%n;
const q=p=>p.valueScore??.5;
const options={recruit:0,summon:0,revive:0,shield:0,rest:0,real:0,refresh:0,scout:0};
let activeStrategy='informed';
const score=(s,id)=>{
 const p=s.pool[id],own=s.roster.map(k=>s.pool[k]);
 const missing=p.pos.some(pos=>!own.some(o=>o.pos.includes(pos)))?1.9:0;
 if(activeStrategy==='shooting')return p.r[2]*.22+p.r[1]*.06+q(p)*.45;
 if(activeStrategy==='inside')return p.r[0]*.10+p.r[3]*.10+p.reb*.09+p.d[2]*.08+q(p)*.45;
 return q(p)+missing+.02*(p.pass+p.handle+p.reb+p.r[2]+p.d[0]+p.d[2]-480);
}
const sorted=(s,ids)=>[...ids].sort((a,b)=>score(s,b)-score(s,a)||a.localeCompare(b));
function releaseFor(s,id){if(s.roster.length<12)return null;const pool=s.roster.filter(k=>k!==s.shielded);const current=[...pool].sort((a,b)=>q(s.pool[a])-q(s.pool[b]))[0];return q(s.pool[id])>=q(s.pool[current])+.5?current:undefined}
function reward(s){
 const c=s.reward;
 if(c.includes('summon'))return 'summon';
 if(c.includes('revive')&&s.eliminated.length&&s.roster.length<9)return 'revive';
 if(c.includes('recruit')&&s.roster.length<12)return 'recruit';
 if(c.includes('real')&&s.round>=8&&s.cards.real===0)return 'real';
 if(c.includes('rest')&&s.cards.rest===0)return 'rest';
 if(c.includes('shield')&&s.cards.shield===0)return 'shield';
 if(c.includes('recruit'))return 'recruit';
 if(c.includes('scout'))return 'scout';return c[0];
}
async function manage(s,report){
 const use=async(k,extra={})=>{const next=await act(s,k,extra);if(k in options)options[k]++;return next};
 if(s.cards.summon){
  const ops=expeditionView(s).summonOptions.flatMap(b=>b.players.map(p=>({b:b.id,id:p.id,v:p.valueScore}))).sort((a,b)=>['shooting','inside'].includes(activeStrategy)?score(s,b.id)-score(s,a.id):b.v-a.v);
  for(const p of ops){let release=releaseFor(s,p.id);if(release===undefined)continue;try{s=await use('summon',{bossId:p.b,id:p.id,release});report.cards.push('summon:'+p.id);break}catch(e){report.rejected.push('summon:'+e.message)}}
 }
 if(s.cards.revive&&s.eliminated.length){
  const id=sorted(s,s.eliminated)[0],release=releaseFor(s,id);
  if(release!==undefined&&s.roster.length<=10){s=await use('restore',{id,release});options.revive++;report.cards.push('revive:'+id)}
 }
 if(s.cards.recruit&&!s.recruitOffer){
  s=await use('recruitOpen',{useScout:s.cards.scout>0});
  let best=report.strategy==='random'?s.recruitOffer[seededIndex(s.seed,s.revision,s.recruitOffer.length)]:sorted(s,s.recruitOffer)[0],release=releaseFor(s,best);
  if((release===undefined||q(s.pool[best])<2)&&s.cards.refresh){s=await use('recruitRefresh');options.refresh++;best=sorted(s,s.recruitOffer)[0];release=releaseFor(s,best)}
  if(release!==undefined){s=await use('recruit',{id:best,release});report.cards.push('recruit:'+best)}
 }
 if(s.cards.rest&&!s.restBoost&&expeditionView(s).roster.some(p=>p.openingEnergy<=85))s=await use('rest');
 if(s.cards.shield&&!s.shielded){s=await use('shield',{id:sorted(s,s.roster)[0]});report.cards.push('shield')}
 if(s.cards.real){const pair=expeditionView(s).mirrors.find(x=>!x.forcedByCoach&&!x.locked);if(pair)s=await use('real',{id:pair.ownId})}
 const roster=expeditionView(s).roster,op=s.opponent.players;
 const avg=roster.reduce((a,p)=>a+p.openingEnergy,0)/roster.length;
 const directive=avg<82?'rest':op.filter(p=>p.r[2]>=90).length>=3?'arc':s.roster.some(id=>s.pool[id].r[3]>=94)?'paint':'trust';
 if(s.directive!==directive)s=await act(s,'directive',{directive});
 return s;
}
const reports=[];
const matrix=process.argv.includes('--matrix');
const archetypes=process.argv.includes('--archetypes');
if(process.env.EXPEDITION_FINAL_SNAPSHOTS)writeFileSync(process.env.EXPEDITION_FINAL_SNAPSHOTS,'',{flag:'wx'});
const scenarios=matrix?[['easy','informed'],['normal','informed'],['hard','informed'],['normal','random']]:archetypes?[['normal','shooting'],['normal','inside']]:[['normal','informed']];
for(const [difficulty,strategy] of scenarios)for(const seed of seeds){
 activeStrategy=strategy;
 const report={seed,difficulty,strategy,cards:[],rejected:[],games:[],errors:[]};let s=createExpedition({seed,difficulty});
 try{
 const coach=strategy==='random'?s.coachOffer[Math.abs(seed)%3]:s.coachOffer.includes('grandma')?'grandma':s.coachOffer[0];s=await act(s,'hireCoach',{id:coach});report.coach=s.coachId;
 for(let i=0;i<5;i++){
  let best=strategy==='random'?s.offer[(Math.imul(seed,31+i)>>>0)%s.offer.length]:sorted(s,s.offer)[0];
  if(strategy==='informed'&&q(s.pool[best])<2.5&&s.refreshes){s=await act(s,'refresh');best=sorted(s,s.offer)[0]}
  s=await act(s,'draft',{id:best});
 }
 report.initial=s.roster.map(id=>({name:s.pool[id].cn,value:q(s.pool[id])}));let steps=0;
 while(!['lost','won'].includes(s.phase)&&steps++<45){
  if(s.phase==='reward'){const id=strategy==='random'?s.reward[(Math.imul(seed+s.round,17+s.revision)>>>0)%s.reward.length]:reward(s);s=await act(s,'reward',{card:id});continue}
  if(s.phase!=='ready')throw Error('Unexpected '+s.phase);
  s=await manage(s,report);
  const prev=s.roster.slice();assert.ok(s.roster.length<=12);
  s=await expeditionAction(s,{revision:s.revision,type:'play'},{runner:async args=>{
   if(process.env.EXPEDITION_FINAL_SNAPSHOTS&&difficulty==='normal'&&strategy==='informed'&&s.route.slice(s.round+1).every(r=>r.hidden)&&!s.route[s.round].hidden)
    appendFileSync(process.env.EXPEDITION_FINAL_SNAPSHOTS,JSON.stringify({campaignSeed:seed,boss:s.opponent.name,coach:s.coachId,directive:s.directive,style:s.opponent.style,teams:args.teams,rules:args.rules,initialEnergyByPlayer:args.initialEnergyByPlayer,seed:args.seed})+'\n');
   return playGame(args)
  }});const m=s.matches.at(-1),r=m.result;
  assert.ok(m.mvp&&m.coachReport.decisions>0);
  assert.equal(new Set(m.teams.flat().map(p=>p.id)).size,m.teams.flat().length);
  for(const [t,stats] of r.stats.entries())assert.equal(sum(stats.map(x=>x.pts)),r.score[t]);
  for(const p of m.teams[0])assert.equal(r.initialEnergyByPlayer[p.id],m.initialEnergyByPlayer[p.id]);
  if(r.winner===1){assert.equal(s.roster.length,prev.length-1);assert.ok(m.eliminated)}
  else assert.deepEqual(s.roster,prev);
  report.games.push({round:m.round,hidden:m.hidden,opp:m.opponent,winner:r.winner,score:r.score,eliminated:m.eliminated?.name,energy:Math.round(sum(Object.values(r.initialEnergyByPlayer))/Object.keys(r.initialEnergyByPlayer).length),mvp:m.mvp.name,events:m.events.map(e=>e.name)});
 }
 assert.ok(['lost','won'].includes(s.phase),'campaign did not reach a terminal state');
 report.end=s.phase;report.finalRoster=s.roster.length;report.finalValue=sum(s.roster.map(id=>q(s.pool[id])));report.win=s.matches.filter(m=>m.result.winner===0).length;
 }catch(e){report.errors.push({message:e.message,stage:s.phase,round:s.round+1,stack:e.stack?.split('\n').slice(0,4)});report.end='error'}
 reports.push(report);console.log(JSON.stringify({seed,difficulty,strategy,coach:report.coach,end:report.end,played:report.games.length,wins:report.win,finalRoster:report.finalRoster,errors:report.errors,events:report.games.flatMap(g=>g.events)}));
}
if(process.env.EXPEDITION_REPORT)writeFileSync(process.env.EXPEDITION_REPORT,JSON.stringify({reports,options},null,2));
console.log('SUMMARY',JSON.stringify({runs:reports.length,played:sum(reports.map(r=>r.games.length)),winRuns:reports.filter(r=>r.end==='won').length,lossRuns:reports.filter(r=>r.end==='lost').length,errors:reports.filter(r=>r.errors.length).length,options}));

for(const [difficulty,strategy] of scenarios){
 const rows=reports.filter(r=>r.difficulty===difficulty&&r.strategy===strategy),stages=Array.from({length:12},()=>({played:0,won:0,margin:0}));
 for(const row of rows){let n=0;for(const game of row.games){if(game.hidden)continue;const r=stages[n++];r.played++;r.won+=Number(game.winner===0);r.margin+=game.score[0]-game.score[1]}}
 console.log('STAGES',JSON.stringify({difficulty,strategy,campaigns:rows.length,cleared:rows.filter(r=>r.end==='won').length,stages:stages.map((r,i)=>({stage:i+1,played:r.played,won:r.won,meanMargin:r.played?r.margin/r.played:null}))}));
}
if(reports.some(r=>r.errors.length||r.rejected.length))process.exitCode=1;

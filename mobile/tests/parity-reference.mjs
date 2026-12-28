// Manual differential check. The desktop service uses memory-only storage.
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createArenaServer} from '../../server.mjs';

const server=createArenaServer({models:{}});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
async function request(path,data){
  const options=data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};
  const response=await fetch(base+path,{...options,redirect:'error'});
  const result=await response.json();
  if(!response.ok||result.error)throw Error(result.error||path+' returned '+response.status);
  return result;
}

async function historicalReference(){
  const presets=await request('/api/expedition-bosses');
  const ids=(presets.bosses??presets).filter(x=>['historical','fantasy'].includes(x.kind)).slice(0,2).map(x=>x.id);
  const seats=ids.map(()=>({type:'npc',difficulty:'normal',style:'balanced'}));
  const {id}=await request('/api/historical-sessions',{ids,seats,seriesBestOf:0});
  const path='/api/sessions/'+id;
  let session=await request(path+'/start',{seed:12345,manual:false});
  for(let i=0;session.phase==='playing'&&i<500;i++){
    await wait(20);
    session=await request(path);
  }
  if(session.phase!=='finished'||session.matches.length!==1)throw Error('Historical game did not finish');
  return {ids,historical:session.matches[0].result};
}

const expeditionInput={difficulty:'normal',seed:42};
const idsOf=cards=>cards?.map(p=>p.id)??[];
// Each element corresponds to the response to the action at the same index.
// These are stable public checkpoints, separate from the complete match result.
function checkpoint(s){
  return {
    revision:s.revision,phase:s.phase,round:s.round,coach:s.coach?.id,draftRound:s.draftRound,
    offer:idsOf(s.offer),refreshes:s.refreshes,singleRefreshes:s.singleRefreshes,
    starRound:s.starRound,draftedStar:s.draftedStar,roster:idsOf(s.roster),
    directive:s.directive,live:s.live,postOffer:idsOf(s.postOffer),reward:s.reward
  };
}

async function expeditionReference(interactive=false){
  let run=await request('/api/expeditions',expeditionInput);
  const path='/api/expeditions/'+run.id;
  const actions=[],steps=[];
  async function act(action){
    const input={revision:run.revision,...action};
    run=await request(path+'/action',input);
    assert.equal(run.revision,input.revision+1);
    actions.push(input);
    if(interactive)steps.push(checkpoint(run));
  }
  async function swapFirst(field){
    const before=idsOf(run[field]),remaining=run.singleRefreshes;
    await act({type:'refreshOne',id:before[0]});
    const after=idsOf(run[field]);
    assert.notEqual(after[0],before[0]);
    assert.deepEqual(after.slice(1),before.slice(1));
    assert.equal(run.singleRefreshes,remaining-1);
  }
  const coach=run.coachOffer.find(c=>c.id!=='grandma').id,picks=[];
  await act({type:'hireCoach',id:coach});
  while(run.phase==='draft'){
    if(interactive&&(run.draftRound===0||run.draftRound===4)){
      await swapFirst('offer');
      if(run.draftRound===0){
        assert.ok(run.starRound);
        assert.ok(run.offer.every(p=>run.top15.includes(p.id)));
      }
    }
    const id=run.offer[0].id;
    await act({type:'draft',id});
    picks.push(id);
  }
  assert.equal(run.roster.length,12);assert.equal(picks.length,run.draftTarget);
  if(!interactive){
    await act({type:'play'});
    const replay=await request(path+'/matches/0');
    return {coach,picks,expedition:replay.result,expeditionActions:actions};
  }
  const star=run.draftedStar;
  assert.equal(star,picks[0]);
  await act({type:'directive',directive:'tempo'});
  await act({type:'liveStart'});
  const first=run.live.frames.at(-1);
  assert.ok(!run.live.finished&&first);
  await act({type:'liveNext',fast:false,directive:'control'});
  assert.ok(run.live.frames.length>0);
  await act({type:'liveNext',fast:true,directive:'control'});
  assert.equal(run.live.intermission.length,1);
  while(run.phase==='live')await act({type:'liveNext',fast:!run.live.intermission});
  assert.equal(run.phase,'review');
  await act({type:'reviewContinue'});
  assert.equal(run.phase,'postgame');
  if(run.singleRefreshes)await swapFirst('postOffer');
  const signing=run.postOffer[0].id;
  await act({type:'postPick',id:signing,release:run.roster.length>=run.rosterLimit?run.roster.at(-1).id:null});
  assert.ok(idsOf(run.roster).includes(signing));
  const replay=await request(path+'/matches/0');
  assert.ok(replay.result.decisions[0].plans[0].lineup.includes(star));
  assert.deepEqual(replay.coachReport.orders,[{q:first.q,clock:first.clock,directive:'control'}]);
  return {live:replay.result,liveActions:actions,liveSteps:steps,liveOrders:replay.coachReport.orders};
}

try{
  const report={...await historicalReference(),expeditionInput,
    ...await expeditionReference(),...await expeditionReference(true)};
  process.stdout.write(JSON.stringify(report)+'\n');
}finally{
  await new Promise(resolve=>server.close(resolve));
}

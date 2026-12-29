import {coreRotationBonus} from './team-cores.mjs';
import {eligibleIndices} from './engine.mjs';
import { getDraftView } from './draft.mjs';
import { ruleCoach } from './coach.mjs';
import { potentialSynergies } from './traits.mjs';
import { canCallPlays, authorizedBook } from './playbook.mjs';

const id=p=>p.n??p.id;
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const stat=(p,k)=>Number.isFinite(p[k])?p[k]:70;
const vector=(p,k,i)=>Number.isFinite(p[k]?.[i])?p[k][i]:70;
const positions=p=>Array.isArray(p.pos)?p.pos:[];
const quality=p=>.34*avg([vector(p,'r',0),vector(p,'r',1),vector(p,'r',2),vector(p,'r',3)])+
  .26*avg([vector(p,'d',0),vector(p,'d',1),vector(p,'d',2),vector(p,'d',3)])+
  .24*avg([stat(p,'pass'),stat(p,'handle')])+.10*stat(p,'reb')+.06*stat(p,'stam');
const role=p=>[avg([stat(p,'pass'),stat(p,'handle')]),vector(p,'r',2),vector(p,'d',0),vector(p,'d',2),stat(p,'reb')];
const slotRole=(p,k)=> {
  const [create,shoot,perim,rim,reb]=role(p);
  return [create,.60*shoot+.40*perim,.55*shoot+.45*perim,.5*rim+.5*shoot,.65*rim+.35*reb][k];
};
function level(d) { if(!['easy','normal','hard'].includes(d))throw Error('Invalid NPC difficulty: '+d);return d; }
function coverage(team){
  const slots=Array(5).fill(0);
  for(const p of team)for(let i of positions(p))if(Number.isInteger(i)&&i>=0&&i<5)slots[i]++;
  return slots;
}
function rosterScore(team){
  const cover=coverage(team), roles=team.map(role);
  return team.reduce((s,p)=>s+quality(p),0)+cover.reduce((s,n)=>s+(n>0?12:0)+(n>1?4:0),0)+
    [0,1,2,3,4].reduce((s,k)=>s+.22*Math.max(0,...roles.map(r=>r[k]-65)),0)+Math.min(3,potentialSynergies(team).length)*.65;
}
const ranked=(arr,f)=>[...arr].map(p=>[p,f(p)]).sort((a,b)=>b[1]-a[1]||String(id(a[0])).localeCompare(String(id(b[0])))).map(x=>x[0]);

export function npcPick(state,difficulty='normal'){
  level(difficulty);
  const v=getDraftView(state);
  if(v.complete)return null;
  if(!v.available.length)throw Error('No legal NPC pick');
  const all=new Map(state.pool.map(p=>[id(p),p]));
  const roster=v.teams[v.currentTeam].map(n=>all.get(n));
  const covers=coverage(roster), cap=v.remainingBudgets[v.currentTeam], spots=v.rosterSize-roster.length;
  const cheap=cap===null?0:Math.max(0,4-cap/spots);
  const simple=p=>quality(p)+Math.max(0,...positions(p).map(k=>covers[k]===0?9:covers[k]===1?3:0));
  if(difficulty==='easy')return id(ranked(v.available,simple)[0]);
  const basic=p=>rosterScore([...roster,p])-rosterScore(roster)-cheap*(p.valueScore??0)*.8+
    (cap===null?0:((quality(p)-65)/Math.max(1,p.valueScore??1))*.20);
  if(difficulty==='normal'||spots===1)return id(ranked(v.available,basic)[0]);
  const opponent=v.teams.flatMap((r,i)=>i===v.currentTeam?[]:r.map(n=>all.get(n)));
  const threat=opponent.length?avg(opponent.map(p=>vector(p,'r',2))):70;
  const rimThreat=opponent.length?avg(opponent.map(p=>vector(p,'r',0))):70;
  const candidates=ranked(v.available,basic).slice(0,14);
  function projected(p){
    const remaining=v.remainingPool.filter(q=>id(q)!==id(p)&&
      v.available.some(x=>id(x)===id(q))&&
      (cap===null||(q.valueScore??0)+(p.valueScore??0)<=cap-.5*(spots-2)));
    const after=[...roster,p], bestNext=ranked(remaining,q=>rosterScore([...after,q])-rosterScore(after)-cheap*(q.valueScore??0)*.8)[0];
    const follow=bestNext?(rosterScore([...after,bestNext])-rosterScore(after)):0;
    const scarce=positions(p).filter(k=>covers[k]===0).reduce((s,k)=>s+12/Math.max(1,v.available.filter(q=>positions(q).includes(k)).length),0);
    return basic(p)+.35*follow+scarce+
      (threat-70)*(vector(p,'d',0)-70)*.005+(rimThreat-70)*(vector(p,'d',2)-70)*.005;
  }
  return id(ranked(candidates,projected)[0]);
}

function bestLineup(view,hard){
  const eligible=eligibleIndices(view.ownStats).map(i=>({p:view.ownRoster[i],i}));
  if(eligible.length<5)throw Error('No eligible fifth player');
  const closing=view.quarter>=4&&view.clock<=360;
  const individual=({p,i},slot)=>quality(p)*.5+slotRole(p,slot)*.5+(positions(p).includes(slot)?13:-10)+
    (view.ownEnergy[i]-85)*(closing?.25:.62)-(!closing&&view.ownStats[i].pf>=view.quarter+2?7:0)+coreRotationBonus(view,p,slot);
  if(!hard){
    const used=new Set(),out=[];
    for(let slot=0;slot<5;slot++){
      const item=[...eligible].filter(x=>!used.has(x.i)).sort((a,b)=>individual(b,slot)-individual(a,slot)||a.i-b.i)[0];
      used.add(item.i);out.push(item.p);
    }
    return out;
  }
  // Exact position allocation for any 5 via bitmask dynamic programming. Bonus
  // lineup role diversity is evaluated on complete candidate sets.
  let dp=new Map([[0,{score:0,items:[]}]]);
  for(let slot=0;slot<5;slot++){
    const next=new Map();
    for(const [mask,record] of dp)for(const item of eligible)if(!(mask&(1<<item.i))){
      const m=mask|(1<<item.i), val=record.score+individual(item,slot);
      if(!next.has(m)||next.get(m).score<val)next.set(m,{score:val,items:[...record.items,item]});
    }
    dp=next;
  }
  let best=null;
  for(const r of dp.values()){
    const roster=r.items.map(i=>i.p), rs=roster.map(role), value=r.score+
      4*rs.filter(r=>r[1]>=86).length+5*rs.filter(r=>r[0]>=86).length+
      .3*Math.max(...rs.map(r=>r[3]))+.2*Math.max(...rs.map(r=>r[4]))+Math.min(3,potentialSynergies(roster).length)*.65;
    if(!best||value>best.score)best={score:value,roster};
  }
  return best.roster;
}
function matchups(own,opponent){
  let best={score:-Infinity,mapping:{}};
  function visit(i,used,score,mapping){
    if(i===opponent.length){if(score>best.score)best={score,mapping:{...mapping}};return;}
    const p=opponent[i],shoot=vector(p,'r',2),post=vector(p,'r',3),rim=vector(p,'r',0),control=stat(p,'handle');
    for(let j=0;j<own.length;j++)if(!used.has(j)){
      const d=own[j];
      const skill=(shoot*vector(d,'d',0)+post*vector(d,'d',1)+rim*vector(d,'d',2)+control*vector(d,'d',3))/400;
      const size=positions(p).some(k=>positions(d).includes(k))?7:0;
      used.add(j);mapping[id(p)]=id(d);visit(i+1,used,score+skill+size,mapping);used.delete(j);delete mapping[id(p)];
    }
  }
  visit(0,new Set(),0,{});
  return best.mapping;
}
export function npcCoach(difficulty='normal',style='balanced'){
  level(difficulty);
  if(difficulty==='easy')return Object.assign(ruleCoach(style),{responseLevel:difficulty});
  async function choose(view){
    const hard=difficulty==='hard', lineup=bestLineup(view,hard);
    const trailing=view.score[1-view.side]-view.score[view.side],closing=view.quarter>=4&&view.clock<=360,
      opponents=(view.lineups?.[1-view.side]??view.opponentRoster.slice(0,5).map(id)).map(n=>view.opponentRoster.find(p=>id(p)===n)).filter(Boolean),
      ball=ranked(lineup,p=>stat(p,'handle')*.55+stat(p,'pass')*.45);
    const spacing=avg(lineup.map(p=>vector(p,'r',2))), inside=avg(lineup.map(p=>vector(p,'r',0))), post=avg(lineup.map(p=>vector(p,'r',3))),
      oppPerim=avg(opponents.map(p=>vector(p,'d',0))),oppRim=avg(opponents.map(p=>vector(p,'d',2))),
      oppPost=avg(opponents.map(p=>vector(p,'d',1))),ownPerim=avg(lineup.map(p=>vector(p,'d',0))),ownRim=avg(lineup.map(p=>vector(p,'d',2)));
    let emphasis='balanced';
    if(closing&&trailing>=7)emphasis='perimeter';
    else if(style==='space'||style==='post')emphasis=style==='space'?'perimeter':'post';
    else if(hard){
      const options=[['perimeter',spacing-oppPerim+2],['rim',inside-oppRim],['post',post-oppPost]].sort((a,b)=>b[1]-a[1]);
      if(options[0][1]>4)emphasis=options[0][0];
    }else if(spacing>86)emphasis='perimeter';else if(inside>89)emphasis='rim';
    const opponentShooting=avg(opponents.map(p=>vector(p,'r',2)));
    const dangerousShooters=opponents.filter(p=>vector(p,'r',2)>=86).length;
    let defense=hard&&ownRim>=85&&opponentShooting<83&&dangerousShooters<=2?'drop':'stay';
    const instructions={};
    if(canCallPlays(ball[0])){
      const playbook=emphasis==='post'?['roll','post','offball']:
        emphasis==='perimeter'?['pop','handoff','offball']:['roll','pop','offball'];
      instructions.playerTactics={[id(ball[0])]:{role:'organize',usage:'normal',playbook:authorizedBook(ball[0],playbook)}};
    }
    if(hard){
      const stats=view.opponentStats.filter(row=>opponents.some(p=>id(p)===row.n));
      const leader=ranked(stats,row=>row.pts)[0];
      const creator=ranked(opponents,p=>stat(p,'handle')+stat(p,'pass'))[0];
      const talentedPasser=opponents.some(p=>id(p)===leader?.n&&stat(p,'pass')>=83);
      // Commit help against a concentrated scoring threat, with a higher bar for a playmaker.
      const target=opponents.find(p=>id(p)===leader?.n);
      // Protect the late clock first. Double only when its open-man cost is tolerable.
      if(closing&&trailing>=7&&view.clock<100)defense='press';
      else if(leader&&target&&!talentedPasser&&stat(target,'pass')<83&&dangerousShooters<=2&&leader.pts>=10&&leader.pts>=view.score[1-view.side]*.36){
        defense='double';instructions.doubleTarget=leader.n;
      }else if(opponentShooting<77&&dangerousShooters<=1&&ownRim>=82)defense='zone23';
      else if(vector(creator,'r',2)<75&&dangerousShooters<=1)defense='under';
      else if(dangerousShooters>=3&&lineup.every(p=>vector(p,'d',0)>=82))defense='switchAll';
      else if(vector(creator,'r',2)>=92&&stat(creator,'pass')<83&&dangerousShooters<=2)defense='hedge';
    }
    return {...instructions,lineup:lineup.map(id),pace:trailing>=10?1:closing&&trailing<=-8?-1:0,emphasis,defense,
      crash:hard?(avg(lineup.map(p=>stat(p,'reb')))>83?'crash':opponentShooting>87?'retreat':'balanced'):'balanced',
      handler:id(ball[0]),secondary:id(ball[1]),matchups:hard?matchups(lineup,opponents.slice(0,5)):{},
      timeoutRun:hard?7:9,timeoutDeficit:hard?10:14,timeoutCooldown:hard?120:150,
      lateFoul:closing&&trailing>0&&trailing<=6,reason:hard?'NPC hard: position, fatigue, lineup synergy and opponent matchups':'NPC normal: positional rotation and role balance'};
  }
  return Object.assign(choose,{responseLevel:difficulty});
}

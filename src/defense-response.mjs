// Observable evidence only. Never draw randomness or change ratings here.
// Each completed possession counts once, even with multiple offensive boards.
import {courtBrain} from './playbook.mjs';

const thresholds={
 hard:{alert:2,trap:3,release:2,stale:3},
 normal:{alert:3,trap:4,release:3,stale:4},
 easy:{alert:4,trap:5,release:4,stale:6}
};
export function defenseLevel(abilities){
 const value=abilities.defense.effective*.45+abilities.adaptability.effective*.55;
 return value>=89?'hard':value>=72?'normal':'easy';
}
export function defenseMemory(level){
 if(!Object.hasOwn(thresholds,level))return null;
 return {level,recent:[],stage:'base',target:null,age:0,breaks:0,cooldown:0,notice:null};
}
function summarize(record){
 const hits=new Set(),releases=new Set(),helped=new Set();
 let passed=null,caught=null;
 for(const e of record.events){
  if(e.event==='double'||e.event==='help')helped.add(e.p);
  if(e.event==='pass')passed=helped.has(e.from)?e:null;
  if(e.event==='catch'){
   caught=passed?.to===e.p&&passed.from===e.from?passed:null;
   passed=null;
  }
  if(e.event==='shot'){
   if((e.made||e.foul)&&!e.trans&&(e.type==='低位'||e.type==='突破/篮下'))hits.add(e.p);
   if(caught?.to===e.p&&(e.contest==='空位'||e.made&&e.type==='三分'))releases.add(caught.from);
   if(e.entryHandler&&e.doubleTarget&&e.receiver===e.p&&e.contest==='空位')releases.add(e.doubleTarget);
   caught=null;
  }
  if(e.event==='orb')caught=null;
 }
 return {hits:[...hits],outlets:[...releases]};
}
function change(m,stage,target,text){
 m.stage=stage;m.target=target;m.age=0;m.breaks=0;
 m.notice={target,text};
 if(stage==='base'){m.recent=[];m.cooldown=3}
}
// Called after the attacking possession. Never interrupt a live transition.
export function observeDefense(m,record,canAdjust,roster){
 if(!m||!record?.events)return;
 const evidence=summarize(record);
 m.recent.push(evidence);
 if(m.recent.length>7)m.recent.shift();
 m.age++;
 if(m.cooldown>0){m.cooldown--;return}
 const rule=thresholds[m.level];
 if(m.target&&evidence.outlets.includes(m.target))m.breaks++;
 if(!canAdjust)return;
 if(m.target&&(m.breaks>=rule.release||!m.recent.slice(-rule.stale).some(e=>e.hits.includes(m.target)))){
  change(m,'base',null,m.breaks>=rule.release?'分球连续找到队友，撤回夹击保护外线':'内线压力减弱，恢复原防守');
  return;
 }
 const counts=new Map();
 for(const r of m.recent.slice(-rule.trap-1))for(const n of r.hits)counts.set(n,(counts.get(n)??0)+1);
 const top=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0];
 if(!top)return;
 const [target,hits]=top;
 const player=roster.find(p=>p.n===target);
 if(!player)return;
 if(m.stage==='base'&&hits>=rule.alert){
  change(m,'help',target,'连续内线得分，收缩协防并绕前');
  return;
 }
 if(m.stage==='help'&&m.target===target&&hits>=rule.trap&&m.age>=1&&evidence.hits.includes(target)){
  // Read the cost of doubling a good passer before committing another defender.
  const outlets=m.recent.filter(x=>x.outlets.includes(target)).length;
  if(m.level==='hard'&&player.pass>=90&&outlets)return;
  change(m,'double',target,'协防后仍能攻筐，改为定向包夹');
 }
}

// A floor leader can shade an entry before a formal coaching change.
// Movement, helper arrival and the final coverage are still resolved on court.
export function floorWarning(m,players,energy){
 if(!m||m.cooldown||m.stage==='double'||m.recent.length<2)return null;
 const needed=m.level==='easy'?3:2;
 const leaders=players.filter((p,k)=>energy[k]>35&&courtBrain(p).maxPlays>=2&&p.d[3]>=78);
 if(!leaders.length)return null;
 const recent=m.recent.slice(-needed-1);
 return recent.at(-1).hits.find(n=>recent.filter(r=>r.hits.includes(n)).length>=needed)??null;
}
export function adjustPlan(plan,m,opponents){
 if(!m||!m.target||!opponents.includes(m.target)||['press','double'].includes(plan.defense))return plan;
 const reason=m.stage==='double'?'限制连续内线得分，定向包夹':'限制连续内线得分，提前协防';
 const separator=' · 专属羁绊：';
 const [head,...tail]=(plan.reason??'').split(separator);
 return {...plan,defense:m.stage,...(m.stage==='double'?{doubleTarget:m.target}:{}),
  reason:[head+' · '+reason,...tail].join(separator)};
}

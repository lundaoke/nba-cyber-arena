// Match-local tactical commands. Cooldowns count completed possessions, not
// playback time. No permanent card edits, free points or future RNG reads.
import {courtBrain} from './playbook.mjs';
const skill=(id,name,kind,effect,description,extra={})=>Object.freeze({id,name,kind,effect,description,duration:kind==='support'?4:2,cooldown:10,bonus:kind==='support'?9:6,...extra});
const common=[
 skill('spread','拉开单打','attack','isolation','两次半场进攻拉开空间，由持球人单打'),
 skill('pickroll','挡拆顺下','attack','roll','两次半场进攻优先持球掩护、内线顺下'),
 skill('protect','收缩护筐','defense','help','两次防守加强篮下协防，外线可能空出'),
 skill('pressure','外线施压','defense','press','两次防守提前施压，消耗体力')
];
const special=[
 skill('triangle','三角进攻','attack','post','强侧低位、侧翼、底角组成三角接应，弱侧保持空间',{pattern:'triangle'}),
 skill('elevator','电梯门','attack','offball','射手穿过两名掩护人的通道，尝试外线接球',{pattern:'elevator'}),
 skill('motion','连续传切','attack','handoff','手递手接应，持续交换持球点'),
 skill('pop','挡拆外弹','attack','pop','掩护者向外弹出，牵制护筐人'),
 skill('post','低位攻坚','attack','post','主动寻找内线卡位及低位接应'),
 skill('offball','无球掩护','attack','offball','安排射手绕掩护争取接球空间'),
 skill('switch','全面换防','defense','switchAll','掩护触发换防，减少外线空位但可能出现错位'),
 skill('zone','二三联防','defense','zone23','布置二三联防，保护禁区并轮转补位'),
 skill('drop','沉退防守','defense','drop','中锋沉退保护篮筐，可能放出急停跳投'),
 skill('hedge','延误回位','defense','hedge','掩护时延误持球人后回位'),
 skill('rally','打鸡血','support','rally','四个攻防球权中投篮、组织、防守和篮板执行能力各+9，动作加速12%，额外动作体力消耗12%',{cooldown:16}),
 skill('seven','七秒跑轰','attack','roll','提速推进与早攻挡拆，外线空间和投射强化',{pattern:'rush',bonus:9,cooldown:12}),
 skill('break','篮板快攻','attack','roll','抢先跑位，快攻或早攻挡拆，强化突破终结',{pattern:'rush',bonus:8}),
 skill('showtime','Showtime','attack','roll','快速推进、双翼冲筐，强化传球和终结',{pattern:'rush',bonus:9}),
 skill('sloan-roll','爵士挡拆','attack','roll','强化持球发起、掩护顺下与篮下终结',{bonus:10,cooldown:12}),
 skill('point5','半秒决策','attack','handoff','强化传切组织，接稳后缩短观察时间',{pattern:'quick-pass',bonus:9}),
 skill('princeton','普林斯顿','attack','handoff','高位策应、空切接应，强化传球和跑动',{pattern:'princeton',bonus:9}),
 skill('hub','中锋策应','attack','handoff','高位中锋接应、弱侧切入，强化传接',{pattern:'princeton',bonus:8}),
 skill('nellie','Nellie Ball','attack','pop','现有五人主动外拉、快速进攻，强化外弹与远投',{pattern:'spread',bonus:9}),
 skill('five-out','五外空间','attack','pop','五人拉开到外线，强化外弹和远投',{pattern:'spread',bonus:9}),
 skill('insideout','一内四外','attack','post','一名内线卡位，其余球员拉开外线，强化低位及外线投射',{pattern:'insideout',bonus:9}),
 skill('jordan-rules','乔丹法则','defense','double','针对对方场上主要得分点合法包夹，防守执行强化；不鼓励伤害',{bonus:10,cooldown:12}),
 skill('iron','铁血协防','defense','help','协防护筐、轮转和篮板执行强化',{bonus:9}),
 skill('ice','ICE 挡拆防守','defense','drop','侧翼挡拆时封中路并让内线沉退，强化防守执行',{pattern:'ice',bonus:9}),
 skill('press-special','全场施压','defense','press','主动压迫、加强抢断与回防',{bonus:9}),
 skill('counter','临场破局','attack','auto','根据实际防守选择反制战术并强化执行',{bonus:9}),
 skill('ubuntu','众志成城','support','rally','四球权内全队攻防与组织能力+9、动作加速12%，动作消耗增加12%',{cooldown:16}),
 skill('equalize','全民皆兵','support','equalize','场上综合能力最高和最低球员向五人各项平均能力靠拢60%；其他三人原值不变',{bonus:0,bonusLabel:'向均值靠拢60%',cooldown:16}),
 skill('core-rest','核心续航','support','recovery','核心球员替补休息和真实低负荷恢复速度×3.5，持续6个攻防球权',{bonus:0,bonusLabel:'核心恢复×3.5',duration:6,cooldown:16}),
 skill('shaq','把球给鲨鱼','attack','post','奥尼尔实际在场时优先低位接球，鲨鱼篮下与低位终结+12，其他球员传接强化',{bonus:12,pattern:'shaq',cooldown:14})

];
const byId=new Map([...common,...special].map(x=>[x.id,x]));
// Named skills are game adaptations of representative systems, not claims
// that a coach invented every play. The complete audit is in TACTICAL_SKILLS.md.
const profiles={
 auerbach:['break','rally'],jackson:['triangle','rally'],popovich:['point5','iron'],riley:['showtime','iron'],kerr:['elevator','offball'],
 daly:['jordan-rules','iron'],brown:['iron','motion'],sloan:['sloan-roll','drop'],nelson:['nellie','switch'],
 spoelstra:['zone','hedge'],wilkins:['motion','iron'],ramsay:['hub','break'],jones:['post','motion'],holzman:['motion','iron'],
 rivers:['ubuntu','offball'],carlisle:['counter','pop'],adelman:['princeton','offball'],dantoni:['seven','pop'],
 thibodeau:['ice','drop'],tomjanovich:['insideout','rally'],karl:['break','press-special'],budenholzer:['five-out','drop'],
 lue:['core-rest','counter'],walton:['equalize','motion'],grandma:['shaq','drop']
};
export const coachSkillCatalog=id=>[...common,...(profiles[id]??[]).map(k=>byId.get(k))];
const isShaq=p=>[p.n,p.canonicalId,p.signatureId].some(x=>x==='Shaq'||x==='shaquille_oneal');
const counterAgainst=(d)=>({drop:'pop',under:'pop',zone23:'offball',press:'handoff',double:'handoff',hedge:'roll',switch:'post',switchAll:'post'})[d]??'roll';
const metrics=p=>[...p.r,...p.d,p.pass,p.handle,p.reb];
const quality=p=>metrics(p).reduce((s,n)=>s+n,0)/metrics(p).length;
export function prepareBalance(w,cards){
 if(!w.skillBoosts?.includes('equalize'))return;
 for(let t=0;t<2;t++)if(w.skillBoosts[t]==='equalize'){
  const five=cards.slice(t*5,t*5+5).map(p=>p._skillBase??p).sort((a,b)=>quality(a)-quality(b)||a.n.localeCompare(b.n));
  (w.balance??=[])[t]={low:five[0].n,high:five[4].n,mean:metrics(five[0]).map((_,k)=>five.reduce((n,p)=>n+metrics(p)[k],0)/5)};
 }
}
export function temporarySkillCard(p,w,t){
 const x=byId.get(w.skillBoosts?.[t]);if(!x||x.id==='core-rest')return p;
 if(x.id==='equalize'){
  const row=w.balance?.[t];if(!row||p.n!==row.low&&p.n!==row.high)return p;
  const v=metrics(p).map((n,k)=>n+.60*(p.n===row.low?Math.max(0,row.mean[k]-n):Math.min(0,row.mean[k]-n)));
  return {...p,_skillBase:p,r:v.slice(0,4),d:v.slice(4,8),pass:v[8],handle:v[9],reb:v[10]};
 }
 const add=(n,b)=>Math.min(Math.max(110,n),n+b);
 const b=x.bonus,attack=x.kind==='attack',defense=x.kind==='defense',support=x.kind==='support';
 const main=w.plans[t].playFocus,inside=['roll','isolation','post'].includes(main),outside=['offball','pop','handoff'].includes(main);
 const shooting=(k)=>support?b:!attack?0:x.id==='shaq'?(isShaq(p)&&[0,3].includes(k)?b:2):
  (inside&&[0,3].includes(k)||outside&&[1,2].includes(k)||x.pattern==='insideout'||x.pattern==='rush')?b:2;
 return {...p,_skillBase:p,r:p.r.map((n,k)=>add(n,shooting(k))),d:p.d.map(n=>add(n,defense||support?b:0)),
  pass:add(p.pass,support?b:attack?Math.min(8,b):0),handle:add(p.handle,support?b:attack?Math.min(6,b):0),reb:add(p.reb,support?b:defense?Math.min(6,b):0)};
}
export function playerSkillCatalog(p){
 p=p._skillBase??p;
 const brain=courtBrain(p);
 if(brain.maxPlays<2){
  const candidates=[
   [p.r?.[2]??0,{id:'catch-ready',name:'接球即准备',description:'真实接到外线传球且有空间时，缩短接球调整；不直接加命中率',cooldown:10}],
   [Math.max(p.d?.[0]??0,p.d?.[2]??0),{id:'closeout',name:'积极补位',description:'实际执行补防或扑防时短暂加快脚步，额外消耗体力',cooldown:8}],
   [p.reb??0,{id:'glass',name:'争抢篮板',description:'向实际篮板争抢位置移动时短暂加快脚步，额外消耗体力',cooldown:8}],
   [p.r?.[0]??0,{id:'cut-run',name:'快速空切',description:'实际空切、顺下或快攻跑位时短暂加快脚步，额外消耗体力',cooldown:8}]
  ];
  return [candidates.sort((a,b)=>b[0]-a[0])[0][1]];
 }
 return [{id:'counter-read',name:'识破防守',description:'持球时识别防守弱点，从授权战术选择反制路线；仅自动触发',cooldown:8},
 ...(brain.maxPlays>=3?[{id:'early-feed',name:'抢先出球',description:'发现安全的提前出球窗口时，主动传球；仅自动触发',cooldown:10}]:[])];
}
export function initializeTactics(s,coachId,mode='auto',teams=null){
 s.tacticalSkills??={coachId,mode,teams:[{active:null,queue:null,ready:{},next:0},{active:null,queue:null,ready:{},next:0}],playerReady:{}};
 if(teams)s.tacticalSkills.sharkIds=teams[0].filter(isShaq).map(p=>p.n);
 return s.tacticalSkills;
}
const count=s=>s.poss[0]+s.poss[1];
const eligible=(skill,t,attack,transition)=>skill.kind==='support'||skill.kind==='attack'&&t===attack&&(!transition||skill.pattern==='rush')||skill.kind==='defense'&&t!==attack;
const sharkOnCourt=s=>s.lastLineups?.[0]?.some(n=>(s.tacticalSkills.sharkIds??['Shaq']).includes(n));
function current(s,t){return s.tacticalSkills?.teams[t]}
export function tacticalView(s){
 const a=s?.tacticalSkills;if(!a)return null;
 const t=a.teams[0],n=count(s);
 return {mode:a.mode,pending:t.queue,active:t.active,skills:coachSkillCatalog(a.coachId).map(x=>({...x,remaining:Math.max(0,(t.ready[x.id]??0)-n,t.next-n),available:!t.active&&!t.queue&&n>=Math.max(t.ready[x.id]??0,t.next)&&(x.id!=='shaq'||sharkOnCourt(s)),blocked:x.id==='shaq'&&!sharkOnCourt(s)?'奥尼尔未在场':null}))};
}
export function queueCoachSkill(s,id){
 const a=s.tacticalSkills,v=tacticalView(s);
 if(id==='shaq'&&!sharkOnCourt(s))throw Error('鲨鱼必须在场');
 if(a?.mode!=='manual'||!v?.skills.some(x=>x.id===id&&x.available))throw Error('技能不可释放：请切换手动并等待当前效果及冷却结束');
 a.teams[0].queue=id;
}
export function cancelCoachSkill(s){
 const row=s?.tacticalSkills?.teams[0];
 if(!row?.queue)throw Error('没有待释放技能');
 row.queue=null;
}
export function setTacticalMode(s,mode){
 if(!s?.tacticalSkills||!['manual','auto'].includes(mode))throw Error('未知技能控制模式');
 s.tacticalSkills.mode=mode;
 // A previously accepted manual order remains queued, and never resets a cooldown.
}
function autoChoice(s,t,attack,transition,plans,active){
 const a=s.tacticalSkills,side=current(s,t),n=count(s);
 if(n<side.next||n<4)return null;
 const catalog=coachSkillCatalog(t===0?a.coachId:null).filter(x=>eligible(x,t,attack,transition)&&n>=(side.ready[x.id]??0)&&(x.id!=='shaq'||active[t].some(p=>isShaq(p.card))));
 const recent=s.history.slice(-6),lead=s.score[t]-s.score[1-t],run=s.run[1-t]??0;
 const own=active[t];
 const hot=recent.filter(r=>r.team===1-t).flatMap(r=>r.events??[]).filter(e=>e.event==='shot'&&e.type==='三分'&&e.made).length;
 const rated=x=>{
  if(x.id==='core-rest')return own.some(p=>p.card.pacingCore&&p.energy<70)?9:0;
  if(x.id==='equalize')return Math.max(...own.map(p=>quality(p.card)))-Math.min(...own.map(p=>quality(p.card)))>10?8:0;
  if(x.kind==='support')return run>=6&&own.some(p=>p.energy>=55)?10:0;
  if(x.kind==='defense')return ((hot>=2&&['press','switchAll','hedge'].includes(x.effect))?7:(run>=4&&['help','drop','zone23'].includes(x.effect))?6:0)+(x.id!=='protect'&&x.id!=='pressure'?1:0);
  const handler=own.find(p=>p.card.n===plans[t].handler)??own[0];
  const shooters=own.filter(p=>p.card.r[2]>=84).length;
  return (lead<=-4?2:0)+(x.effect==='offball'||x.effect==='pop'?shooters>=2?4:0:x.effect==='post'?own.some(p=>p.card.r[3]>=88)?4:0:x.effect==='roll'?own.some(p=>p.card.r[0]>=88)?3:0:handler.card.handle>=88?3:0)+(x.pattern?2:0)+(!common.includes(x)?1:0);
 };
 const best=catalog.map(x=>[x,rated(x)]).sort((a,b)=>b[1]-a[1])[0];
 return best?.[1]>=4?best[0].id:null;
}
// Called once at formation of a real possession, after actual lineup and
// transition selection. Effects apply only on eligible possessions.
export function coachEffects(s,w,cards){
 if(!s.tacticalSkills)return [];
 const details=[],n=count(s),active=[0,1].map(t=>cards.slice(t*5,t*5+5).map((card,i)=>({card,energy:w.players[t*5+i].energy})));
 for(let t=0;t<2;t++){
  const side=current(s,t),auto=t===1||s.tacticalSkills.mode==='auto';
  // The actual five can change between a manager's request and formation.
  // A Shaq-only skill must not monopolize the shared skill slot while he rests
  // or is disqualified. Unspent requests cost nothing; spent effects cool down
  // from the last completed possession. No fake activation or ratings boost.
  const hasShark=active[t].some(p=>isShaq(p.card));
  if(!hasShark&&side.queue==='shaq'){
   side.queue=null;
   details.push({event:'coachSkillEnd',team:t,skill:'shaq',text:'奥尼尔离场 · 把球给鲨鱼取消（未消耗冷却）'});
  }
  if(!hasShark&&side.active?.id==='shaq'){
   side.active=null;side.ready.shaq=n+byId.get('shaq').cooldown;side.next=n+4;
   details.push({event:'coachSkillEnd',team:t,skill:'shaq',text:'奥尼尔离场 · 把球给鲨鱼提前结束（进入冷却）'});
  }
  let starting=false;
  if(!side.active){
   const id=side.queue??(auto?autoChoice(s,t,w.team,w.transition,w.plans,active):null),x=byId.get(id);
   if(x&&(x.id!=='shaq'||hasShark)&&eligible(x,t,w.team,w.transition)&&n>=Math.max(side.ready[id]??0,side.next)){
    side.active={id,remaining:x.duration};side.queue=null;starting=true;
   }
  }
  if(!side.active)continue;
  const x=byId.get(side.active.id);
  if(!eligible(x,t,w.team,w.transition))continue;
  const plan=w.plans[t];
  (w.skillBoosts??=[])[t]=x.id;
  if(x.kind==='attack'){
   plan.playFocus=x.effect==='auto'?counterAgainst(w.plans[1-t].defense):x.effect;plan._tacticalForce=true;
   plan.emphasis=['offball','pop','handoff'].includes(plan.playFocus)?'perimeter':plan.playFocus==='post'?'post':'rim';
   w.pattern=x.pattern??null;w.coachAttack=true;
   if(x.pattern==='rush')plan.pace=1;
   if(x.id==='shaq')w.forcedPartner=cards.findIndex((p,i)=>Math.floor(i/5)===t&&isShaq(p));
  }else if(x.kind==='defense'){
   plan.defense=x.effect;delete plan.doubleTarget;w.defense=x.effect;
   if(x.effect==='double'){const pts=p=>s.stats[w.team].find(x=>x.n===p.n)?.pts??0;const targets=active[w.team].map(p=>p.card).sort((a,b)=>pts(b)-pts(a)||Math.max(...b.r)-Math.max(...a.r));plan.doubleTarget=targets[0].n;}
   if(x.pattern==='ice')w.defensePattern='ice';
  }else if(x.id==='core-rest'){(w.coreRecovery??=[]).push(t);}
  else if(x.id!=='equalize'){plan.pace=1;w.rallied??=[];w.rallied.push(t);}
  details.push({team:t,skill:x.id,text:(starting?'教练释放 · ':'战术生效 · ')+x.name+(starting?'（'+x.duration+'球权 · '+(x.bonusLabel??'能力+'+x.bonus)+'）':'')});
  if(--side.active.remaining===0){side.active=null;side.ready[x.id]=n+1+x.cooldown;side.next=n+1+4;}
 }
 return details;
}
export function playerAvailable(s,p,id){
 return !!s.tacticalSkills&&playerSkillCatalog(p).some(x=>x.id===id)&&count(s)>=((Object.hasOwn(s.tacticalSkills.playerReady,p.n)?s.tacticalSkills.playerReady[p.n]?.[id]:0)??0);
}
export function usePlayerSkill(s,p,id){
 const a=playerSkillCatalog(p).find(x=>x.id===id);
 if(!a||!playerAvailable(s,p,id))return null;
 const ready=s.tacticalSkills.playerReady;
 if(!Object.hasOwn(ready,p.n))Object.defineProperty(ready,p.n,{value:{},enumerable:true,writable:true,configurable:true});
 ready[p.n][id]=count(s)+1+a.cooldown;
 return a;
}

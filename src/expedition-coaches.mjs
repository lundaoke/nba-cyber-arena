import {recentForm} from './expedition-roles.mjs';
import {coreRotationBonus} from './team-cores.mjs';
import {assignFive,positionFit,comparePlayerId} from './positions.mjs';
import {postOption} from './core-tactics.mjs';
import {defenseLevel} from './defense-response.mjs';
/** Campaign-only historical coaching archetypes. These are game interpretations, not measured abilities. */
import {coachAbilities,coachAbilityCards,DIRECTIVE_FOCUS} from './coach-attributes.mjs';
import {coachBondCatalog,bondRotationPreference,applyCoachBonds} from './coach-bonds.mjs';
export {coachBondCatalog,coachBondsForRoster,coachBondReport} from './coach-bonds.mjs';
import {coachSkillCatalog} from './tactical-skills.mjs';
import { validatePlan } from './coach.mjs';
import { canCallPlays, authorizedBook } from './playbook.mjs';
const row=(id,name,en,tag,offense,focus,defense,pace,crash,rotation,fit,description,easter=false)=>Object.freeze({id,name,en,tag,offense,focus,defense,pace,crash,rotation,fit,description,easter});
export const COACH_POOL=Object.freeze([
 row('auerbach','里德·奥尔巴赫','Red Auerbach','快攻王朝','balanced','roll','help',1,'crash','standard','defense','防守篮板发动反击，信任整体实力'),
 row('jackson','菲尔·杰克逊','Phil Jackson','三角进攻','post','post','stay',-1,'balanced','short','star','利用侧翼巨星和内线枢纽，重用核心'),
 row('popovich','格雷格·波波维奇','Gregg Popovich','团队篮球','balanced','offball','help',0,'retreat','deep','versatile','强调传切、协防、阵容深度与动态调整'),
 row('riley','帕特·莱利','Pat Riley','铁血防守','rim','roll','help',0,'crash','short','defense','依靠身体对抗和内线攻防，核心轮换集中'),
 row('kerr','史蒂夫·科尔','Steve Kerr','空间与传切','perimeter','offball','switchAll',1,'retreat','deep','shoot','重视投射、无球配合和锋线换防'),
 row('daly','查克·戴利','Chuck Daly','强硬防守','balanced','isolation','help',-1,'crash','standard','defense','压迫对抗、协防与篮板，得分由核心创造'),
 row('brown','拉里·布朗','Larry Brown','战术纪律','balanced','roll','stay',-1,'balanced','standard','defense','半场纪律与团队防守，重视两端执行'),
 row('sloan','杰里·斯隆','Jerry Sloan','挡拆体系','rim','roll','drop',0,'crash','short','big','挡拆顺下、篮板和内外线固定搭档'),
 row('nelson','唐·尼尔森','Don Nelson','小球先锋','perimeter','pop','switchAll',1,'retreat','deep','shoot','偏爱多投射的灵活阵容，加快节奏'),
 row('spoelstra','埃里克·斯波尔斯特拉','Erik Spoelstra','临场应变','perimeter','handoff','zone23',0,'retreat','adaptive','versatile','灵活联防和手递手体系，随对手调整'),
 row('wilkins','伦尼·威尔肯斯','Lenny Wilkens','组织均衡','balanced','handoff','stay',0,'balanced','standard','creator','重视控球、组织和合理的阵容平衡'),
 row('ramsay','杰克·拉姆齐','Jack Ramsay','团队策应','balanced','handoff','help',0,'balanced','deep','creator','让球移动、通过策应找到高质量机会'),
 row('jones','K.C.·琼斯','K.C. Jones','信任核心','post','offball','stay',0,'crash','short','star','稳定核心轮换、发挥强内外线组合'),
 row('holzman','里德·霍尔兹曼','Red Holzman','分享球权','balanced','offball','stay',0,'balanced','equal','versatile','五人参与、团队传导，均衡机会'),
 row('rivers','道格·里弗斯','Doc Rivers','明星体系','balanced','isolation','help',0,'balanced','short','star','强调主要核心和半场攻坚'),
 row('carlisle','里克·卡莱尔','Rick Carlisle','针对性战术','perimeter','pop','hedge',0,'balanced','adaptive','versatile','根据对位改变进攻类型与防守策略'),
 row('adelman','里克·阿德尔曼','Rick Adelman','普林斯顿','balanced','handoff','help',0,'balanced','standard','creator','高位策应、空切与连续传球'),
 row('dantoni','迈克·德安东尼','Mike D’Antoni','跑轰进攻','perimeter','roll','switch',1,'retreat','short','shoot','高节奏持球挡拆，外线空间优先'),
 row('thibodeau','汤姆·锡伯杜','Tom Thibodeau','防守优先','balanced','roll','drop',-1,'crash','short','defense','保护禁区，信任主力并强调回合执行'),
 row('tomjanovich','鲁迪·汤姆贾诺维奇','Rudy Tomjanovich','内外平衡','post','post','help',0,'balanced','standard','big','围绕内线与外线射手形成内外呼应'),
 row('karl','乔治·卡尔','George Karl','高速进攻','rim','roll','press',1,'crash','deep','versatile','加快攻守转换并采用积极施压'),
 row('budenholzer','迈克·布登霍尔泽','Mike Budenholzer','空间护筐','perimeter','pop','drop',0,'retreat','deep','shoot','强调空间与护筐，常规使用较深轮换'),
 row('lue','泰伦·卢','Tyronn Lue','临场攻坚','balanced','isolation','help',0,'balanced','adaptive','star','灵活调整阵容，围绕持球核心和末段对位组织进攻'),
 row('walton','卢克·沃顿','Luke Walton','彩蛋 · 平均主义','balanced','handoff','stay',0,'balanced','equal','versatile','游戏化平均轮换：优先均衡出场时间和角色参与',true),
 row('grandma','奥尼尔的奶奶','Shaq’s Grandma','彩蛋 · 把球给鲨鱼','post','post','drop',-1,'crash','short','big','选满14人后赠送奥尼尔，组成15人名单；己方鲨鱼增强10%（罚球+25个百分点），对方鲨鱼降低10%，末段固定真身',true)
]);
// Accept old save / client IDs without exposing duplicate choices.
export const journeyDirective=id=>id==='depth'?'rest':id==='offensive'?'adaptive':id==='win'?'star':id;
export const GM_DIRECTIVES=Object.freeze([
 {id:'trust',name:'教练自主判断',description:'解除当前经理建议，由教练根据场面调整打法'},
 {id:'rest',name:'轮休保体力',description:'多用体力充足的替补，放缓节奏并优先回防'},
 {id:'paint',name:'发挥内线优势',description:'优先内线阵容，增加低位和顺下机会'},
 {id:'three',name:'加强三分',description:'优先安排射手，利用无球掩护和挡拆外弹创造三分机会'},
 {id:'arc',name:'限制对方三分',description:'优先外线防守与适合换防的球员'},
 {id:'tempo',name:'加快节奏',description:'更多转换、主动抢机会'},
 {id:'control',name:'稳住节奏',description:'控制风险，重视持球和半场执行'},
 {id:'star',name:'核心攻坚',description:'优先围绕场上核心组织进攻'},
 {id:'morale',name:'稳定球队士气',description:'更及时识别对方得分势头并使用合法暂停'},
 {id:'teamwork',name:'加强团队配合',description:'优先位置互补、传切及角色参与'},
 {id:'defensive',name:'加强防守布置',description:'提升对手攻击方式识别与防守调整'},
 {id:'adaptive',name:'针对错位进攻',description:'比较内外线对位，选择突破、低位或外线战术'},
]);
export const OPENING_STRATEGIES=Object.freeze([
 {id:'coach',name:'教练推荐',description:'按教练风格、核心和当前战术匹配首发'},
 {id:'energy',name:'体力优先',description:'优先开局体力充足的球员，兼顾位置'},
 {id:'ability',name:'综合能力优先',description:'优先综合能力与位置匹配，仍考虑体力'},
 {id:'defense',name:'防守优先',description:'优先防守、篮板及适合位置的球员'},
 {id:'spacing',name:'外线空间优先',description:'优先投射与组织，兼顾内外线位置'},
 {id:'manual',name:'手动调整',description:'指定五个首发位置，后续轮换由教练决定'}
]);
const poolById=Object.fromEntries(COACH_POOL.map(x=>[x.id,x]));
export function coachCard(id,focus=null){const c=poolById[id];if(!c)throw Error('未知历史教练');return {id:c.id,name:c.name,en:c.en,tag:c.tag,description:c.description,tacticalSkills:coachSkillCatalog(c.id),bonds:coachBondCatalog(c.id),abilities:coachAbilityCards(id,focus),focus,rotation:{short:'核心轮换',standard:'常规轮换',deep:'深度轮换',adaptive:'灵活轮换',equal:'均衡轮换'}[c.rotation],easter:c.easter,specialAbility:c.id==='walton'?{name:'平均主义·角色球员扶持',description:'每场随机最多3名身价≤2.0的己方角色球员本场属性+10%（上限100）；均衡出场时间并重用角色球员，关键时间不完全围绕巨星。'}:c.id==='grandma'?{name:'把球给鲨鱼',description:'新征途选完14人再赠送奥尼尔，15人名单，固定真身，己方奥尼尔+10%、罚球+25个百分点、对手奥尼尔−10%；重用奥尼尔。'}:null}}
export const defaultCoachId='popovich';
export function coachProfile(id){return poolById[id??defaultCoachId]??poolById[defaultCoachId]}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const numeric=(x,fallback=70)=>Number.isFinite(x)?x:fallback;
const r=(p,i)=>numeric(p.r?.[i]),d=(p,i)=>numeric(p.d?.[i]);
function specialty(p,fit){
 if(fit==='shoot')return .45*r(p,2)+.25*d(p,0)+.30*r(p,1);
 if(fit==='defense')return mean(p.d);
 if(fit==='big')return .4*r(p,3)+.3*r(p,0)+.3*numeric(p.reb);
 if(fit==='creator')return .55*p.pass+.45*p.handle;
 if(fit==='star')return mean([...p.r,...p.d,p.pass,p.handle]);
 return mean([...p.r,...p.d,p.pass,p.handle,p.reb]);
}
function quality(p){return mean([...p.r,...p.d,p.pass,p.handle,p.reb,p.stam])}
// Freeze a depth chart at tip-off. Players outside it are available for
// emergencies and manager requests, without displacing a regular just by
// having played zero minutes. Always include the actual starters and cores.
const rotationStyles={
 short:{size:8,load:.82,continuity:5,share:.81},
 standard:{size:9,load:1,continuity:4,share:.76},
 adaptive:{size:9,load:1,continuity:3,share:.76},
 deep:{size:10,load:1.12,continuity:3,share:.72},
 equal:{size:10,load:1,continuity:3,share:.50}
};
export function planRotation(view,coachId,starters){
 const coach=coachProfile(coachId),style=rotationStyles[coach.rotation];
 const core=view.teamCores;
 const group=new Set([...starters,...(core?.primary??[]),core?.auxiliary].filter(Boolean));
 const candidates=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n)).sort(comparePlayerId);
 const reserves=candidates.filter(p=>group.has(p.n)&&!starters.includes(p.n));
 const size=Math.min(candidates.length,style.size);
 while(group.size<size){
  const covered=Array.from({length:5},(_,k)=>Math.max(0,...reserves.map(p=>positionFit(p,k))));
  let best,highest=-Infinity;
  for(const p of candidates){
   if(group.has(p.n))continue;
   const energy=view.ownEnergy[view.ownRoster.indexOf(p)]??100;
   const gains=covered.map((v,k)=>Math.max(0,positionFit(p,k)-v));
   const cover=8*Math.max(...gains)+4*gains.reduce((n,x)=>n+x,0);
   const value=quality(p)*.52+specialty(p,coach.fit)*.48+cover-.4*(100-energy);
   if(value>highest){best=p;highest=value}
  }
  group.add(best.n);reserves.push(best);
 }
 return {starters:[...starters],regulars:[...group]};
}

// Admit a stand-in when the healthy regulars cannot cover an assignment.
// An augmenting path allows a versatile reserve to move to another slot.
function rotationCandidates(view,eligible){
 const ids=view.rotation.regulars;
 const regulars=eligible.filter(p=>ids.includes(p.n));
 const healthy=p=>{
  const i=view.ownRoster.indexOf(p);
  return view.ownEnergy[i]>=40&&(view.quarter>=4||view.ownStats[i].pf<5);
 };
 const strength=p=>quality(p)+.3*view.ownEnergy[view.ownRoster.indexOf(p)];
 const reserves=eligible.filter(p=>!ids.includes(p.n)).sort((a,b)=>Number(healthy(b))-Number(healthy(a))||strength(b)-strength(a)||comparePlayerId(a,b));
 const owners=new Map();
 function place(p,seen){
  for(const k of p.pos){
   if(seen.has(k))continue;
   seen.add(k);
   if(!owners.has(k)||place(owners.get(k),seen)){owners.set(k,p);return true}
  }
  return false;
 }
 for(const p of regulars.filter(healthy))place(p,new Set());
 for(const p of reserves){
  if(owners.size===5)break;
  if(healthy(p)&&place(p,new Set()))regulars.push(p);
 }
 // A legal five is mandatory even when the roster has no natural fit.
 for(const p of reserves){
  if(regulars.length>=5)break;
  if(!regulars.includes(p))regulars.push(p);
 }
 return regulars;
}

function rotationValue(view,p,coach,a,energy,time,elapsed,staying,urgent){
 const style=rotationStyles[coach.rotation];
 // The energy cost is deliberately shallow inside the 70–100% readiness
 // band. This also avoids demoting healthy starters late in a series.
 const fatigue=.07*(100-energy)+.43*Math.max(0,70-energy)+
  .82*Math.max(0,55-energy)+1.5*Math.max(0,40-energy);
 const cost=(style.load+(a.rotation.effective-80)*.004)*fatigue;
 if(view.reason==='opening')return -cost;
 const primary=view.teamCores?.primary.includes(p.n);
 const starter=view.rotation.starters.includes(p.n);
 // Soft workload thresholds scale with elapsed game time, not a quota.
 const share=coach.rotation==='equal'?.50:primary?style.share:starter?.62:.46;
 const over=Math.max(0,time-share*elapsed);
 // A short stint over the target is fine. Prolonged overuse should
 // eventually outweigh continuity even if the player still feels fresh.
 const workload=1.45*over+.6*Math.max(0,over-3)**2;
 return (staying?style.continuity:0)+(starter&&energy>=55?2:0)-cost-workload*(urgent?.25:1);
}

function selectFive(view,coach,directive,openingStar,a,focus,opening=null){
 let eligible=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n));
 if(eligible.length<5)throw Error('没有五名合法出场球员');
 const strategy=view.reason==='opening'||opening?.force?opening?.strategy??'coach':'coach';
 if(strategy==='manual'&&opening?.lineup?.length===5&&new Set(opening.lineup).size===5&&opening.lineup.every((id,slot)=>eligible.some(p=>p.n===id&&positionFit(p,slot)>0)))return [...opening.lineup];
 const planned=view.rotation&&view.reason!=='opening'&&strategy==='coach';
 const openingCoach=view.reason==='opening'&&strategy==='coach'&&view.teamCores;
 const elapsed=planned?view.ownSeconds.reduce((n,x)=>n+x,0)/300:0;
 if(planned)eligible=rotationCandidates(view,eligible);
 const coeff={short:[.25,.05,11],standard:[.55,.23,4],deep:[1.02,.45,0],adaptive:[.76,.30,2],equal:[.95,1.65,0]}[coach.rotation];
 const [baseFatigue,baseMinutes,continuity]=coeff;
 const fatigue=baseFatigue+(a.rotation.effective-80)*.018+(directive==='rest'?.8:0);
 const minutes=baseMinutes+(a.rotation.effective-80)*.009+(directive==='rest'?.55:0);
 const late=view.quarter>=4&&view.clock<=360,urgency=directive==='win'||late&&Math.abs(view.score[0]-view.score[1])<=8;
 const current=new Set(view.lineups?.[view.side]??[]);
 const trend=new Map(eligible.map(p=>[p.n,recentForm(view,p.n)]));
 const score=(p,slot)=>{
   const i=view.ownRoster.indexOf(p),fit=positionFit(p,slot);
   const energy=numeric(view.ownEnergy[i],100),time=numeric(view.ownSeconds[i],0)/60,pf=numeric(view.ownStats[i]?.pf,0);
   const pos=(fit?19*fit:p.pos.some(k=>Math.abs(k-slot)===1)?3:-9)*(1+(a.teamwork.effective-80)*.006);
   let v=quality(p)*.52+specialty(p,coach.fit)*.48+pos;
   if(planned||openingCoach)v+=rotationValue(view,p,coach,a,energy,time,elapsed,current.has(p.n),urgency);
   else v+=(energy-80)*fatigue-time*minutes*(urgency&&coach.rotation!=='equal'?.4:1)+(current.has(p.n)?continuity:0);
   // A few completed actions can settle a close rotation choice.
   if(view.reason!=='opening'&&energy>=45)v+=trend.get(p.n)*(a.rotation.effective-50)/40;
   if(pf>=5&&!late)v-=14;if(directive==='paint'&&slot>=3)v+=.3*(r(p,3)+p.reb-150);
   if(directive==='arc')v+=(d(p,0)-75)*.5;
   if(directive==='three')v+=(r(p,2)-75)*.5;
   v+=Math.max(0,quality(p)-78)*Math.max(0,a.stars.effective-70)*.013;
   if(urgency)v+=quality(p)*(.12+(a.clutch.effective-70)*.003);
   v+=coreRotationBonus(view,p,slot);if(!focus)v+=bondRotationPreference(coach.id,p,view,directive);
   if(coach.id==='grandma'&&p.n==='Shaq')v+=26;
   if(p.n==='favor-lebron-michael-curry')v+=55;
   // Rest is a rotation priority. A suitable healthy reserve
   // beats a severely fatigued regular, without forcing an impossible slot.
   if(directive==='rest'){
    v+=(energy-80)*1.5;
    if(energy<45&&fit>0&&eligible.some(other=>other!==p&&positionFit(other,slot)>0&&numeric(view.ownEnergy[view.ownRoster.indexOf(other)],100)>=Math.max(60,energy+20)))v-=65;
   }
   // Only the opening choice changes. Position fit remains important for
   // every preset; the ordinary adaptive rotation is untouched after tip-off.
   if(strategy==='energy')v+=3.1*(energy-80)+24*fit;
   if(strategy==='ability')v+=1.55*(quality(p)-80)+24*fit;
   if(strategy==='defense')v+=1.35*(mean(p.d)-75)+.45*(p.reb-75)+24*fit;
   if(strategy==='spacing')v+=1.15*(r(p,2)-75)+.35*(p.pass-75)+24*fit;
   return v;
 };
 const requireStar=view.reason==='opening'&&strategy==='coach'&&view.eligibleOwnNames.includes(openingStar);
 // Prefer staggered changes during a period. Never retain a disqualified
 // player or restrict an explicit request or the start of a period.
 const stagger=planned&&current.size===5&&directive!=='rest'&&view.clock<(view.quarter<=4?720:300);
 const bonus=stagger?line=>-10*Math.max(0,line.filter(p=>!current.has(p.n)).length-2):null;
 return assignFive(eligible,score,{required:requireStar?openingStar:null,bonus}).map(p=>p.n);
}
const fallbackBook={roll:['roll','pop','handoff'],pop:['pop','roll','offball'],handoff:['handoff','offball','roll'],offball:['offball','handoff','pop'],post:['post','isolation','roll'],isolation:['isolation','post','roll']};
function defenseFor(view,coach,directive,line,a){
 const lead=view.score[view.side]-view.score[1-view.side],op=mean(view.opponentRoster.map(p=>r(p,2)));
 const perim=mean(line.map(p=>d(p,0))),inside=mean(line.map(p=>d(p,2)));
 if(directive==='arc')return perim>=82?'switchAll':perim>=75?'hedge':'stay';
 if(view.quarter>=4&&view.clock<=100&&lead<=-7&&directive!=='rest')return 'press';
 if(coach.rotation==='adaptive'||directive==='defensive'||a.defense.effective>=94&&a.adaptability.effective>=83){
  const edge=(a.defense.effective-80)*.13+(a.adaptability.effective-80)*.09;
  if(op<77+edge&&inside>=76)return 'zone23';
  if(op>=87-edge&&perim>=80)return 'switchAll';
  if(inside>=85-edge&&perim<80)return 'drop';
 }
 if(directive==='rest'&&coach.defense==='press')return 'stay';
 return coach.defense
}
/** GM proposes goals; coach resolves legal five, rotation, tactic, assignments and concentration. */
export function recommendOpeningFive(view,id,directive='trust',openingStar=null,opening=null){
 directive=journeyDirective(directive);
 const c=coachProfile(id),focus=DIRECTIVE_FOCUS[directive],a=coachAbilities(c.id,focus);
 return selectFive(view,c,directive,openingStar,a,focus,opening);
}
export function createExpeditionCoach(id,directive='trust',openingStar=null,focusOverride=undefined,opening=null){
 directive=journeyDirective(directive);
 const c=coachProfile(id);if(!GM_DIRECTIVES.some(x=>x.id===directive))throw Error('未知总经理指令');
 const focus=focusOverride===undefined?DIRECTIVE_FOCUS[directive]:focusOverride,a=coachAbilities(c.id,focus);
 const choose=async view=>{
  const lineup=selectFive(view,c,directive,openingStar,a,focus,opening),line=lineup.map(n=>view.ownRoster.find(p=>p.n===n));
  const ball=[...line].sort((a,b)=>b.pass*.6+b.handle*.4-(a.pass*.6+a.handle*.4));
  const lead=view.score[view.side]-view.score[1-view.side],late=view.quarter>=4&&view.clock<=360;
  let emphasis=c.offense,playFocus=c.focus,pace=c.pace,crash=c.crash;
  if(['trust','adaptive'].includes(directive)&&(directive!=='trust'||a.offense.effective>=85)){
   const opp=view.opponentRoster.filter(p=>(view.lineups?.[1-view.side]??view.opponentRoster.slice(0,5).map(p=>p.n)).includes(p.n));
   const options=[['perimeter',mean(line.map(p=>r(p,2)))-mean(opp.map(p=>d(p,0)))],['post',mean(line.map(p=>r(p,3)))-mean(opp.map(p=>d(p,1)))],['rim',mean(line.map(p=>r(p,0)))-mean(opp.map(p=>d(p,2)))]].sort((x,y)=>y[1]-x[1]);
   const threshold=20-(a.offense.effective-60)*.4-(a.adaptability.effective-80)*.12;
   if(options[0][1]>threshold){emphasis=options[0][0];playFocus=emphasis==='perimeter'?'offball':emphasis==='post'?'post':'roll'}
  }
  if(directive==='paint'){emphasis='post';playFocus=c.focus==='roll'?'roll':'post'}
  if(directive==='rest'){pace=Math.min(0,pace);crash='retreat'}
  if(directive==='tempo')pace=1;
  if(directive==='control')pace=-1;
  if((late||view.quarter>=3&&a.adaptability.effective>=94&&view.clock<180)&&lead<=-8&&directive!=='control'&&directive!=='rest'){emphasis='perimeter';pace=1;playFocus=c.focus==='post'?'pop':c.focus}
  if(directive==='three'){
   emphasis='perimeter';
   playFocus=line.slice(3).some(p=>r(p,2)>=82)?'pop':'offball';
  }
  const defense=defenseFor(view,c,directive,line,a);
  const tactics={};
  const organizer=ball[0];
  let book=fallbackBook[playFocus];
  // Older campaigns and standalone coaches may have no manager core list.
  // Do not let the five-player average hide an individual target. The
  // playmaker still chooses between the base set and the available counter.
  if(!view.teamCores&&directive==='trust'&&!c.easter&&emphasis!=='perimeter'){
   const big=line.filter(p=>p!==organizer&&postOption(p)&&view.ownEnergy[view.ownRoster.indexOf(p)]>=35)
     .sort((x,y)=>y.r[3]-x.r[3]||(y.w[3]-x.w[3]))[0];
   if(big){
    const recent=(view.recent??[]).filter(h=>h.team===view.side&&h.lineup?.[view.side]?.includes(big.n));
    const underused=recent.length>=3&&!recent.some(h=>h.events?.some(e=>
      e.p===big.n&&['catch','shot','postMove'].includes(e.event)||e.fronted&&e.receiver===big.n));
    tactics[big.n]={role:'post',usage:underused?'high':'normal'};
    if(underused){playFocus='post';emphasis='post'}
    book=[playFocus,'post',...book,'roll'];
   }
  }
  if(canCallPlays(organizer))tactics[organizer.n]={role:'organize',usage:'normal',playbook:authorizedBook(organizer,book)};
  if(directive==='three'){
   const shooters=line.filter(p=>!tactics[p.n]).sort((a,b)=>r(b,2)-r(a,2));
   for(const p of shooters.slice(0,2))tactics[p.n]={role:'spacer',usage:'normal'};
  }else if(c.id==='walton'){
   // The joke coach specifically allocates responsibility to less-used teammates,
   // including clutch minutes. This is a decision trade-off, not a rating bonus.
   const seconds=p=>numeric(view.ownSeconds[view.ownRoster.findIndex(x=>x.n===p.n)],0);
   const underused=line.filter(p=>p.n!==organizer.n).sort((a,b)=>seconds(a)-seconds(b)||quality(a)-quality(b)||a.n.localeCompare(b.n))[0];
   if(underused)tactics[underused.n]={role:underused.r[2]>=82?'spacer':underused.pos.some(p=>p>=3)?'roller':'cutter',usage:'high'};
  }else if(c.id==='grandma'){
   const big=[...line].sort((a,b)=>(b.n==='Shaq'?100:0)+b.r[3]-(a.n==='Shaq'?100:0)-a.r[3])[0];
   if(!tactics[big.n])tactics[big.n]={role:'post',usage:'high'};
  }else if(c.fit==='star'||directive==='star'&&a.stars.effective>=85||focus==='stars'&&a.stars.effective>=85){
   const star=[...line].sort((a,b)=>quality(b)-quality(a))[0];tactics[star.n]={...(tactics[star.n]??{role:'balanced'}),usage:'high'};
  }
  if((directive==='teamwork'||focus==='teamwork')&&a.teamwork.effective>=85){
   const partner=line.filter(p=>p.n!==organizer.n&&!tactics[p.n]).sort((x,y)=>y.r[2]-x.r[2])[0];
   if(partner)tactics[partner.n]={role:partner.r[2]>=82?'spacer':'cutter',usage:'normal'};
  }
  // Assign suitable on-court defenders; take the opponent's current five or presumed starters.
  const names=view.lineups?.[1-view.side]??view.opponentRoster.slice(0,5).map(p=>p.n),remaining=[...line],matchups={};
  for(const n of names){
   const opp=view.opponentRoster.find(p=>p.n===n);if(!opp||!remaining.length)continue;
   remaining.sort((a,b)=>((r(opp,2)*d(b,0)+r(opp,3)*d(b,1)+r(opp,0)*d(b,2))/300+(b.pos.some(k=>opp.pos.includes(k))?7:0))-((r(opp,2)*d(a,0)+r(opp,3)*d(a,1)+r(opp,0)*d(a,2))/300+(a.pos.some(k=>opp.pos.includes(k))?7:0)));
   matchups[n]=remaining.shift().n
  }
  const plan={lineup,pace,emphasis,playFocus,defense,crash,handler:ball[0].n,secondary:ball[1].n,matchups,playerTactics:tactics,
   timeoutRun:Math.max(4,Math.round((c.rotation==='adaptive'?6:c.rotation==='short'?10:8)-(a.morale.effective-80)*.09)),timeoutDeficit:Math.max(6,Math.round((c.rotation==='adaptive'?9:13)-(a.adaptability.effective-80)*.10)),timeoutCooldown:Math.max(80,Math.round(120-(a.morale.effective-80)*1.2)),
   lateFoul:late&&lead<0&&lead>=-(a.clutch.effective>=94?8:6),reason:c.name+' · '+GM_DIRECTIVES.find(x=>x.id===directive).name+' · '+c.tag+(focus?' · 机动强化 '+coachAbilityCards(id,focus).find(x=>x.focused).name:'')};
  const final=focus?plan:applyCoachBonds(c.id,plan,view,directive);
  // A bond may change the focus after the default book was composed.
  // Keep the final coach call available without exceeding this handler's tier.
  const leader=line.find(p=>p.n===final.handler),order=final.playerTactics?.[final.handler];
  if(final!==plan&&order?.playbook&&!order.playbook.includes(final.playFocus)){
   final.playerTactics[leader.n]={...order,playbook:authorizedBook(leader,[final.playFocus,...order.playbook])};
  }
  return validatePlan(final,view);
 }
 return Object.assign(choose,{responseLevel:directive==='arc'?null:defenseLevel(a)});
}

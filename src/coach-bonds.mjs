// Historical partnerships are tactical preferences, not player attribute modifiers.
// A player season can differ from the coach's historical tenure in fantasy play.
import {canCallPlays,authorizedBook} from './playbook.mjs';

const row=(coach,id,label,playerIds,description)=>Object.freeze({coach,id,label,playerIds:Object.freeze(playerIds),description});
export const COACH_BONDS=Object.freeze([
 row('lue','lue-lebron','冠军指挥官',['lebron_james'],'詹姆斯担任主要持球与临场战术发起，半场优先挡拆及错位攻坚。'),
 row('popovich','popovich-duncan','石佛与马刺体系',['tim_duncan'],'邓肯担任低位策应与内线终结支点，稳定轮换并维持团队传切。'),
 row('jackson','jackson-jordan','三角进攻 · 飞人',['michael_jordan'],'乔丹担任侧翼攻坚核心，优先低位和单打，其他球员保持参与。'),
 row('jackson','jackson-kobe','三角进攻 · 黑曼巴',['kobe_bryant'],'科比担任侧翼攻坚核心，优先低位和单打；与乔丹同场只确立一位主要攻坚者。'),
 row('kerr','kerr-curry','勇士传切体系',['stephen_curry'],'库里担任无球投射支点，优先由另一位合适组织者发起传切。'),
 row('sloan','sloan-stockton','犹他挡拆 · 组织',['john_stockton'],'斯托克顿担任主要持球组织者，优先发起挡拆。'),
 row('sloan','sloan-malone','犹他挡拆 · 顺下',['karl_malone'],'马龙担任顺下终结者；与斯托克顿同场时同步安排挡拆组织、顺下角色。'),
 row('dantoni','dantoni-nash','七秒进攻',['steve_nash'],'纳什负责持球组织，使用挡拆与外弹战术。'),
 row('spoelstra','spoelstra-wade','迈阿密突破体系',['dwyane_wade'],'韦德担任主要持球突破与终结核心，优先单打和手递手。'),
 row('riley','riley-magic','Showtime',['magic_johnson'],'魔术师负责持球推进及组织，在非限制状态下采用快节奏和转换思路。')
]);
const identity=p=>p?.canonicalId??p?.n;
const authentic=p=>p&&!p.custom&&p.mirrorRole!=='clone';
const matches=(bond,p)=>authentic(p)&&bond.playerIds.includes(identity(p));
export function coachBondCatalog(coachId){return COACH_BONDS.filter(x=>x.coach===coachId).map(({coach,...x})=>({...x,playerIds:[...x.playerIds]}))}
export function coachBondsForRoster(coachId,roster=[]){
 return coachBondCatalog(coachId).flatMap(b=>{
  const players=roster.filter(p=>matches(b,p));
  return players.length?[{...b,playerNames:players.map(p=>p.cn??p.name??p.n),rosterIds:players.map(p=>p.n??p.id)}]:[];
 });
}
const available=(p,view)=>{
 const i=view.ownRoster.findIndex(x=>x.n===p.n);
 return view.eligibleOwnNames.includes(p.n)&&Number.isFinite(view.ownEnergy[i])&&view.ownEnergy[i]>=70&&(view.ownStats[i]?.pf??0)<5;
};
const configured=new Set(['trust','win']);
function tacticalWindow(view){
 const lead=view.score[view.side]-view.score[1-view.side];
 return !(view.quarter>=4&&view.clock<=360&&lead<=-8);
}
// A weak rotation preference, subject to the existing position/energy/load score.
// No extra preference when a user has chosen a specific GM goal.
export function bondRotationPreference(coachId,p,view,directive){
 if(directive!=='trust'||!tacticalWindow(view)||!available(p,view))return 0;
 return COACH_BONDS.some(b=>b.coach===coachId&&matches(b,p))?3:0;
}
export function applyCoachBonds(coachId,plan,view,directive){
 if(!configured.has(directive)||!tacticalWindow(view))return plan;
 const line=plan.lineup.map(n=>view.ownRoster.find(p=>p.n===n));
 const who=id=>line.find(p=>identity(p)===id&&authentic(p)&&available(p,view));
 const bonds=COACH_BONDS.filter(b=>b.coach===coachId);
 const used=new Set();
 const next={...plan,playerTactics:{...plan.playerTactics}};
 const role=(p,kind,usage='normal',book)=>{
  if(!p)return;
  const t={role:kind,usage};
  if(book&&canCallPlays(p))t.playbook=authorizedBook(p,book);
  next.playerTactics[p.n]=t;
  for(const b of bonds)if(matches(b,p))used.add(b.label);
 };
 const organ=(p,book,usage='normal')=>{
  if(!p)return;
  const previous=next.handler;
  if(previous!==p.n){
   if(next.playerTactics[previous]?.role==='organize'){
    const {playbook,...remaining}=next.playerTactics[previous];
    next.playerTactics[previous]={...remaining,role:'balanced',usage:'normal'};
   }
   next.handler=p.n;
   next.secondary=previous;
  }else if(next.secondary===p.n)next.secondary=line.find(x=>x.n!==p.n)?.n;
  role(p,'organize',usage,book);
 };
 // One team tactical preference per plan. More partners do not multiply usage
 // or player ratings; Sloan's two members fill complementary roles.
 if(coachId==='lue'){
  const p=who('lebron_james');if(p){organ(p,['roll','isolation','pop'],'high');next.emphasis='rim';next.playFocus='roll'}
 }else if(coachId==='popovich'){
  const p=who('tim_duncan');if(p){role(p,'post','normal');next.playFocus='post';next.emphasis='post'}
 }else if(coachId==='jackson'){
  const candidates=[who('michael_jordan'),who('kobe_bryant')].filter(Boolean);
  const p=candidates.find(x=>x.n===plan.handler)??candidates.sort((a,b)=>b.r[3]+b.r[1]+b.handle-a.r[3]-a.r[1]-a.handle||a.n.localeCompare(b.n))[0];
  if(p){
   for(const rival of candidates.filter(x=>x!==p)){
    if(next.playerTactics[rival.n]?.usage==='high')next.playerTactics[rival.n]={...next.playerTactics[rival.n],usage:'normal'};
   }
   organ(p,['isolation','post','handoff'],'high');next.playFocus='isolation';next.emphasis='post';
  }
 }else if(coachId==='kerr'){
  const p=who('stephen_curry');
  const alt=p&&line.filter(x=>x!==p&&available(x,view)&&canCallPlays(x)).sort((a,b)=>b.pass+b.handle-a.pass-a.handle||a.n.localeCompare(b.n))[0];
  if(p&&alt){organ(alt,['offball','handoff','pop']);role(p,'spacer','high');next.playFocus='offball';next.emphasis='perimeter'}
  else if(p){organ(p,['offball','handoff','pop']);next.playFocus='offball';next.emphasis='perimeter'}
 }else if(coachId==='sloan'){
  const g=who('john_stockton'),b=who('karl_malone');
  if(g)organ(g,['roll','pop','handoff']);if(b&&next.handler!==b.n)role(b,'roller','high');
  if(g||b&&next.handler!==b.n){next.playFocus='roll';next.emphasis='rim'}
 }else if(coachId==='dantoni'){
  const p=who('steve_nash');if(p){organ(p,['roll','pop','handoff']);next.playFocus='roll';next.emphasis='perimeter'}
 }else if(coachId==='spoelstra'){
  const p=who('dwyane_wade');if(p){organ(p,['isolation','handoff','roll'],'high');next.playFocus='isolation';next.emphasis='rim'}
 }else if(coachId==='riley'){
  const p=who('magic_johnson');if(p){organ(p,['roll','handoff','offball']);next.playFocus='roll';next.emphasis='rim';next.pace=1}
 }
 if(!used.size)return plan;
 // Avoid double-high usage from generic star directives, except the one
 // selected bond specialist; retain other legal roles and playbooks.
 const bonded=new Set(bonds.filter(b=>used.has(b.label)).flatMap(b=>line.filter(p=>matches(b,p)).map(p=>p.n)));
 for(const [id,t] of Object.entries(next.playerTactics))if(t.usage==='high'&&!bonded.has(id))next.playerTactics[id]={...t,usage:'normal'};
 next.reason=plan.reason+' · 专属羁绊：'+[...used].join('、');
 return next;
}

/** Derive actual tactical adoption from validated recorded coach decisions. */
export function coachBondReport(coachId,roster,plans=[]){
 return coachBondsForRoster(coachId,roster).map(b=>({...b,decisions:plans.filter(p=>String(p?.reason??'').split(' · 专属羁绊：').at(1)?.split('、').includes(b.label)).length}));
}

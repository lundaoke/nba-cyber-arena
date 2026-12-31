/** Mode-only checkpoint decisions: deterministic event RNG independent of simulation.
 * All options map to existing legal GM directives; never mutate scores/ratings. */
import {positionFit} from './positions.mjs';
import {eligibleIndices} from './engine.mjs';
const num=x=>Number.isFinite(x)?x:0;
// A partial display/legacy stats array cannot establish a minimum-five
// exception. With a full-sized stats roster use the exact referee helper.
const decisionEligibleIndices=stats=>stats.length>=5?eligibleIndices(stats):stats.flatMap((p,i)=>!p.ejected&&num(p.pf)<6?[i]:[]);
const pickName=p=>p?.cn??p?.name??p?.fullName??p?.n??'核心球员';
const option=(label,directive,tradeoff)=>({label,directive,tradeoff});
const keep=option('交由教练判断','trust','解除此前建议，由主教练根据场面自主调整');
const row=(id,title,when,describe,options,weight=1,rare=false)=>({id,title,when,describe,options,weight,rare});
const score=(a,k)=>a.reduce((x,p)=>x+num(p?.[k]),0);
// One actual loss per completed possession. A second offensive-foul marker
// is redundant; defensive technical fouls retain the ball.
export function recordedPossessionTurnover(record){
 return Number((record.events??[]).some(e=>
  (e.team==null||e.team===record.team)&&(['to','offfoul'].includes(e.event)||
   e.event==='violation'&&!String(e.reason??'').includes('防守三秒'))));
}
const ctx=(game,teams,stage,quarter,clock)=>{
 const own=game.stats?.[0]??[],opp=game.stats?.[1]??[],energy=game.energy?.[0]??[],seconds=game.seconds?.[0]??[],roster=teams?.[0]??[];
 const active=(game.lastLineups?.[0]??[]).map(id=>roster.findIndex(p=>p.n===id)).filter(i=>i>=0);
 // The last lineup records actual participation; next-lineup eligibility
 // is a separate fact (including the engine's minimum-five exception).
 const players=own.map((p,i)=>({p,i,name:pickName(roster[i]),value:roster[i]?.valueScore??.5,energy:energy[i]??100,minutes:num(seconds[i])/60}));
 const eligible=new Set(decisionEligibleIndices(own));
 const available=players.filter(x=>eligible.has(x.i));
 const best=[...available].sort((a,b)=>b.value-a.value||num(b.p.pts)-num(a.p.pts))[0];
 const leader=[...available].sort((a,b)=>num(b.p.pts)-num(a.p.pts))[0];
 const on=players.filter(x=>active.includes(x.i)&&!x.p?.ejected), reserves=available.filter(x=>!active.includes(x.i));
 const tired=[...on].sort((a,b)=>a.energy-b.energy)[0];
 const foul=on.find(x=>num(x.p.pf)>=(quarter<=2?3:4));
 const cold=[...on].filter(x=>num(x.p.fga)>=8&&num(x.p.fgm)/x.p.fga<.30).sort((a,b)=>num(b.p.fga)-num(a.p.fga))[0];
 const bench=reserves.filter(x=>active.length&&num(x.p.pts)>=7).sort((a,b)=>num(b.p.pts)-num(a.p.pts))[0];
 const recent=(game.history??[]).filter(r=>Array.isArray(r.events)&&Array.isArray(r.before)&&Array.isArray(r.score)&&Number.isInteger(r.team)).slice(-10);
 const recentScore=recent.length?recent.at(-1).score.map((n,i)=>n-recent[0].before[i]):null;
 const recentTurnovers=recent.map(recordedPossessionTurnover);
 const recentTo=recent.length?[0,1].map(side=>recent.reduce((sum,r,i)=>sum+(r.team===side?recentTurnovers[i]:0),0)):null;
 const lead=num(game.score?.[0])-num(game.score?.[1]),opp3=score(opp,'tpm'),own3=score(own,'tpm'),oppAst=score(opp,'ast'),ownAst=score(own,'ast');
 return {own,opp,roster,recent,recentScore,recentTo,opponentRoster:teams?.[1]??[],on,reserves,active,best,leader,tired,foul,cold,bench,lead,stage,quarter,clock,opp3,own3,oppAst,ownAst,ownTo:score(own,'to')+num(game.teamTo?.[0]),oppTo:score(opp,'to')+num(game.teamTo?.[1]),ownReb:score(own,'orb')+score(own,'drb'),oppReb:score(opp,'orb')+score(opp,'drb'),run:game.run??[0,0],has:id=>available.some(({i})=>roster[i]?.n===id||roster[i]?.canonicalId===id),hasOn:id=>on.some(({i})=>roster[i]?.n===id||roster[i]?.canonicalId===id)};
};
const CATALOG=[
 row('chase','追分时刻',c=>c.lead<=-8,c=>'目前落后 '+Math.abs(c.lead)+' 分，球队需要选择追分方式。',[option('打快一点','tempo','增加转换机会，也提高回防压力'),option('交给核心','star','强化巨星使用，其他人机会可能减少'),keep],3),
 row('protect','守住优势',c=>c.lead>=8,c=>'领先 '+c.lead+' 分，但对手还有时间反击。',[option('稳住节奏','control','控制风险，可能减慢进攻'),option('乘胜追击','tempo','增加进攻机会，体力消耗也可能增加'),option('趁机轮休','rest','保护体力，当前火力可能下降')],3),
 row('tired','体力告急',c=>c.tired&&c.tired.energy<=65,c=>c.tired.name+' 当前体力约 '+Math.round(c.tired.energy)+'%，'+(c.reserves.length?'可考虑下一次轮换休息。':'暂无合法替补，可考虑降低场上负荷。'),[option('体力优先、放慢节奏','rest','优先健康适配替补；无合适人选时主要降低负荷'),option('优先当前即战力','win','继续争取眼前得分，疲劳风险仍在'),keep],3),
 row('foul','犯规危机',c=>c.foul,c=>c.foul.name+' 已有 '+num(c.foul.p.pf)+' 次犯规，接下来需要控制风险。',[option('扩大轮换','rest','降低犯规偏多球员的犯满风险，可能损失战力'),option('强化防守安排','defensive','让教练调整防守人员和策略'),keep],3),
 row('cold','篮筐加盖',c=>c.cold,c=>c.cold.name+' 投篮 '+num(c.cold.p.fgm)+'/'+num(c.cold.p.fga)+'，本场命中率偏低。',[option('降低节奏稳住进攻','control','放缓节奏、减少冒险；不直接提升命中率'),option('多传球与无球跑位','teamwork','让队友参与创造机会，不保证手感恢复'),option('重新比较内外线','offensive','由教练比较内外线对位，若无明显优势可能不改变')],3),
 row('bench','板凳席的惊喜',c=>c.bench,c=>c.bench.name+' 已拿到 '+num(c.bench.p.pts)+' 分，替补火力值得关注。',[option('给替补更多时间','depth','扩大轮换，让替补延续贡献'),option('由核心主导进攻','star','把责任交还核心，替补的进攻机会可能减少'),keep],3),
 row('arc','三分雨警报',c=>c.opp3>=4&&c.opp3>=c.own3+2,c=>'对方已投进 '+c.opp3+' 记三分，本队 '+c.own3+' 记。',[option('限制外线','arc','外线优先，内线协防可能减少'),option('用三分回应','three','进攻更依赖外线波动'),keep],3),
 row('rebound','禁区与篮板',c=>c.oppReb>=c.ownReb+4,c=>'篮板落后 '+(c.oppReb-c.ownReb)+' 个。进攻篮板 '+score(c.own,'orb')+' : '+score(c.opp,'orb')+'，防守篮板 '+score(c.own,'drb')+' : '+score(c.opp,'drb')+'。',[option('加强篮板与冲抢','rebound','优先篮板能力并增加进攻篮板冲抢，回防压力上升'),option('加强防守布置','defensive','防守侧提升识别和调整，优先限制对方得分'),keep],2.6),
 row('turnovers','球权有点烫手',c=>c.ownTo>=c.oppTo+3,c=>'失误 '+c.ownTo+' 次，对方 '+c.oppTo+' 次。',[option('放慢节奏、稳住半场','control','以较慢节奏执行半场，快攻机会可能减少'),option('改用传切配合','teamwork','重新分配无球角色与战术参与，不直接消除失误'),keep],3),
 row('rally','对方打出一波流',c=>num(c.run[1])>=6,c=>'对方连续得到 '+num(c.run[1])+' 分，球队需要调整气势。',[option('鼓舞球队','morale','教练更注重合法暂停与稳定士气'),option('针对对手调整防守','defensive','提高防守识别，按实际威胁尝试换防、协防或沉退'),keep],3),
 row('surge','气势正盛',c=>num(c.run[0])>=6,c=>'己方连续得到 '+num(c.run[0])+' 分。',[option('趁热提速','tempo','扩大机会，注意失误和体力'),option('稳住当前打法','control','控制风险'),option('换上新鲜力量','depth','维持活力，可能打断手感')],2),
 row('assist','团队篮球',c=>c.ownAst>=c.oppAst+3,c=>'本队助攻领先 '+(c.ownAst-c.oppAst)+' 次，可考虑下一段继续团队配合。',[option('延续团队配合','teamwork','让更多球员参与'),option('关键球适度交给核心','star','提高核心使用，但减少平均分配'),keep],2),
 row('clutch','最后下半节',c=>c.quarter===4&&c.stage==='mid',c=>'第四节已过半，当前'+(c.lead===0?'战平':c.lead>0?'领先 '+c.lead+' 分':'落后 '+Math.abs(c.lead)+' 分')+'。',[option('全力争胜','win','优先当前最强可用阵容'),option('稳住执行','control','放慢节奏，减少冒险进攻'),option('提速争取更多回合','tempo','增加转换和球权机会，失误与疲劳风险上升')],4),
 row('brain','球场大脑请示',c=>['Magic','Stockton','Chris Paul','LeBron','Jokic','magic_johnson','john_stockton','chris_paul','lebron_james','nikola_jokic'].some(c.hasOn),c=>'场上有擅长组织的球员，可选择下一段进攻侧重点。',[option('加强传切配合','teamwork','安排合适的无球配合角色'),option('检查内外线优势','offensive','根据当前对位选择进攻区域；无明显优势时保持'),keep],1.7,true),
 row('mamba','曼巴时刻',c=>c.has('kobe_bryant')&&c.lead<=3,c=>'科比主动承担责任，球队来到一个关键选择。',[option('加强核心攻坚','star','由教练选择可用核心，可能使球权集中'),option('维持整体进攻','teamwork','坚持团队配合'),keep],1.5,true),
 row('stone','石佛的定力',c=>c.has('tim_duncan')&&Math.abs(c.lead)<=12,c=>'邓肯在暂停时提醒全队保持耐心。',[option('重视秩序与节奏','control','降低冒险进攻'),option('让内线成为支点','paint','强化低位与篮下配合'),keep],1.5,true),
 row('splash','射手的邀请',c=>c.has('stephen_curry')&&c.own3>=2,c=>'库里的外线威胁让球场空间正在改变。',[option('继续创造外线机会','three','增加射手和外弹'),option('利用空间冲击篮筐','paint','将注意力转向攻击禁区'),keep],1.5,true),
 row('captain','领袖发声',c=>c.has('lebron_james')&&c.lead<=6,c=>'詹姆斯希望全队在关键段保持同一方向。',[option('核心发起','star','提升教练核心使用'),option('稳定士气','morale','更注重气势和暂停'),keep],1.5,true),
 row('rhythm','节奏选择',()=>true,()=> '双方正在寻找适合自己的进攻节奏。',[option('加快转换','tempo','机会更多，负荷可能更高'),option('稳扎稳打','control','节奏放缓，减少冒险'),keep]),
 row('rotation','轮换会议',()=>true,()=> '教练正在评估场上负荷与替补贡献。',[option('优先核心','star','加强主要进攻点'),option('平衡角色轮换','depth','更多板凳参与'),keep]),
 row('scout','临场观察',()=>true,()=> '这是战术复查机会，并非已确认存在错位。',[option('重新评估防守对位','defensive','优先识别对手进攻特点，按实际情况调整防守'),option('优先寻找进攻优势','offensive','比较内外线进攻与防守能力'),keep]),
 row('pressure','防守取舍',()=>true,()=> '选择下一段防守或团队配合侧重点，当前没有指定的防守故障。',[option('加强防守布置','defensive','增加防守侧重，进攻可能变保守'),option('加强队伍配合','teamwork','兼顾角色互补和传切'),keep]),
 row('leadership','更衣室声音',()=>true,()=> '队员希望明确接下来球队的侧重点。',[option('鼓舞士气','morale','教练更加关注势头和暂停'),option('核心承担责任','star','核心使用优先'),keep]),
 row('insideout','内外平衡',()=>true,()=> '教练组提出内线与外线两条进攻方向。',[option('先冲击禁区','paint','强化篮下与低位机会'),option('争取外线空间','three','加强射手和掩护'),keep]),
 row('freshlegs','保留后劲',()=>true,()=> '比赛还没有结束，轮换和体力同样重要。',[option('保护体力','rest','扩大轮换并控制节奏，留住后劲'),option('保持当前火力','win','优先最佳可用阵容，可能加重体力负担'),keep]),
];
// Evidence belongs to the exact checkpoint, not a predicted outcome.
const diagnosisIds=new Set(['chase','protect','tired','foul','cold','bench','arc','rebound','turnovers','rally','surge','assist']);
const personal=x=>x?{id:x.p.n??null,name:x.name,energy:Math.round(x.energy),minutes:Math.round(10*x.minutes)/10,fgm:num(x.p.fgm),fga:num(x.p.fga),tpm:num(x.p.tpm),tpa:num(x.p.tpa),ast:num(x.p.ast),to:num(x.p.to),pf:num(x.p.pf)}:null;
const shotLine=p=>num(p.fgm)+'/'+num(p.fga)+'（'+(p.fga?Math.round(100*num(p.fgm)/p.fga)+'%':'无出手')+'）';
function decisionEvidence(id,c){
 const own=c.own,opp=c.opp,fg=team=>score(team,'fgm')+'/'+score(team,'fga');
 const f=(label,value)=>({label,value:String(value)});
 let facts=[],note='',subject=null;
 switch(id){
  case 'tired': case 'freshlegs': case 'rotation': {
   subject=personal(c.tired);const slot=c.tired?c.active.indexOf(c.tired.i):-1;const hot=c.reserves.filter(x=>x.energy>=60&&(slot<0||Array.isArray(c.roster[x.i]?.pos)&&positionFit(c.roster[x.i],slot)>0)).sort((a,b)=>b.energy-a.energy);
   if(c.tired)facts.push(f('场上体力最低',c.tired.name+' '+Math.round(c.tired.energy)+'% · 已打 '+Math.round(c.tired.minutes)+' 分钟'));
   if(c.active.length)facts.push(f(slot>=0?'同位置健康替补':'健康替补',hot.slice(0,3).map(x=>x.name+' '+Math.round(x.energy)+'%').join('、')||(c.reserves.length?'无体力≥60%的适配替补':'暂无合法替补')));
   if(id==='rotation'&&c.bench)facts.push(f('替补得分',c.bench.name+' '+num(c.bench.p.pts)+' 分'));
   note='体力优先仍需位置适配与合法出场资格。'+(c.active.length&&!c.reserves.length?'暂无合法替补，优先降低负荷，不承诺换人。':'');break;}
  case 'cold': {
   subject=personal(c.cold);
   if(c.cold){const p=c.cold.p;facts.push(f(c.cold.name+' 投篮',shotLine(p)),f('两分 / 三分',Math.max(0,num(p.fgm)-num(p.tpm))+'/'+Math.max(0,num(p.fga)-num(p.tpa))+' · '+num(p.tpm)+'/'+num(p.tpa)));}
   facts.push(f('双方投篮 命中/出手',fg(own)+' · '+fg(opp)));
   note='至少8次出手且命中率低于30%才触发；命中率不能区分手感与出手质量，不能直接推断必须换人。';break;}
  case 'foul':subject=personal(c.foul);if(c.foul)facts.push(f('场上犯规风险',c.foul.name+' '+num(c.foul.p.pf)+' 犯 · 体力 '+Math.round(c.foul.energy)+'%'));note=c.reserves.length?'换人可控制犯满风险；加强防守布置不等于少犯规。':'暂无合法替补，不能承诺换人；加强防守布置不等于少犯规。';break;
  case 'bench':subject=personal(c.bench);if(c.bench)facts.push(f('当前替补',c.bench.name+' '+num(c.bench.p.pts)+' 分 · '+shotLine(c.bench.p)+' · 体力 '+Math.round(c.bench.energy)+'%'));note='这是当前在替补席的球员累计贡献，不一定是原定替补。';break;
  case 'turnovers':case 'brain':case 'assist':{
   facts.push(f('失误 我/对',c.ownTo+' / '+c.oppTo),f('助攻 我/对',c.ownAst+' / '+c.oppAst));
   if(c.recentTo)facts.push(f('近 '+c.recent.length+' 球权记录失误',c.recentTo.join(' / ')));
   const high=[...c.on].sort((a,b)=>num(b.p.to)-num(a.p.to))[0];
   if(high&&num(high.p.to)>0){subject=personal(high);facts.push(f('场上累计失误最多',high.name+' '+num(high.p.to)+' 次 · 助攻 '+num(high.p.ast)));}
   note='助攻和失误提供线索，不单凭助攻少推断组织能力差。';break;}
  case 'arc':case 'splash':case 'insideout':{
   facts.push(f('三分 我/对',c.own3+'/'+score(own,'tpa')+' · '+c.opp3+'/'+score(opp,'tpa')));
   const shooter=[...opp].sort((a,b)=>num(b.tpm)-num(a.tpm))[0];if(shooter&&num(shooter.tpm)>0)facts.push(f('对方累计三分最多',pickName(c.opponentRoster?.find(p=>p.n===shooter.n)??shooter)+' '+num(shooter.tpm)+'/'+num(shooter.tpa)));
   note='累计命中不是当前对位失守的证据；外线优先可能牺牲内线保护。';break;}
  case 'rebound':case 'stone':facts.push(f('进攻篮板 我/对',score(own,'orb')+' / '+score(opp,'orb')),f('防守篮板 我/对',score(own,'drb')+' / '+score(opp,'drb')));note='篮板数量同时受双方未中球数量影响；冲抢主要影响进攻篮板，并非保证篮板总数上升。';break;
  case 'rally':case 'surge':case 'leadership':case 'captain':case 'pressure':facts.push(f('连续得分 我/对',num(c.run[0])+' / '+num(c.run[1])),f('当前分差',(c.lead>=0?'+':'')+c.lead));if(c.recentScore)facts.push(f('近 '+c.recent.length+' 球权得分',c.recentScore.join(' : ')));note='连续得分不是已确认的错位原因；以拟执行方案为准。';break;
  case 'chase':case 'protect':case 'clutch':case 'rhythm':case 'scout':case 'mamba':
   facts.push(f('当前分差',(c.lead>=0?'+':'')+c.lead));
   if(c.recentScore)facts.push(f('近 '+c.recent.length+' 球权得分',c.recentScore.join(' : ')));
   facts.push(f('投篮 我/对',fg(own)+' · '+fg(opp)));
   note='比分与近期得分只能作为战术取舍线索；没有具体对位证据时不认定错位。';break;
  default:facts.push(f('当前分差',(c.lead>=0?'+':'')+c.lead),f('投篮 我/对',fg(own)+' · '+fg(opp)));note='这是策略/剧情选择，不代表系统已识别出具体战术故障。';break;
 }
 if(!facts.length)facts.push(f('当前分差',(c.lead>=0?'+':'')+c.lead),f('阵容证据','暂无完整场上球员数据'));
 return {kind:diagnosisIds.has(id)?'战况提示':'策略选择',facts,note,subject};
}
export const GM_EVENT_CATALOG=CATALOG.map(({id,title,rare,options})=>({id,title,rare,options}));
export function decisionCheckpoint(snapshot){
 if(!snapshot?.s)return null;
 const last=snapshot.quarters?.at(-1);
 if(snapshot.pending==='period-break'&&last?.quarter>=1&&last.quarter<=3)return {key:'q'+last.quarter+'-end',quarter:last.quarter,clock:0,stage:'end'};
 const g=snapshot.s;
 if(g.q>=1&&g.q<=4&&g.clock>0&&g.clock<=360&&g.dead)return {key:'q'+g.q+'-mid',quarter:g.q,clock:g.clock,stage:'mid'};
 return null;
}
function random01(seed,key){let h=seed>>>0;for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;h^=h<<13;h^=h>>>17;h^=h<<5;return (h>>>0)/4294967296;}
// For quarter-end choices use the horn observation, not the already
// advanced state's reset scoring run or recovered stamina.
export function gameAtDecision(snapshot,checkpoint){
 return checkpoint.stage==='end'&&snapshot.periodEnd?{...snapshot.s,...snapshot.periodEnd}:snapshot.s;
}
// Match facts only, derived from the same persisted safe checkpoint used
// by the story. No random rolls or future game results are exposed.
export function decisionBrief(snapshot,checkpoint){
 if(!snapshot?.s||!checkpoint)return null;
 const game=gameAtDecision(snapshot,checkpoint);
 const teams=[0,1].map(t=>{
  const stats=game.stats?.[t]??[],active=new Set(game.lastLineups?.[t]??[]);
  const avg=xs=>xs.length?Math.round(xs.reduce((a,b)=>a+b,0)/xs.length):null;
  const eligible=new Set(decisionEligibleIndices(stats));
  const valid=(p,i)=>!p.ejected&&(eligible.has(i)||active.has(p.n));
  const field=stats.map((p,i)=>({p,i})).filter(({p})=>!p.ejected&&active.has(p.n));
  const bench=stats.map((p,i)=>({p,i})).filter(({p,i})=>eligible.has(i)&&!active.has(p.n));
  const energy=rows=>avg(rows.map(({i})=>game.energy?.[t]?.[i]).filter(Number.isFinite));
  return {poss:num(game.poss?.[t]),points:num(game.score?.[t]),fgm:score(stats,'fgm'),fga:score(stats,'fga'),tpm:score(stats,'tpm'),tpa:score(stats,'tpa'),ftm:score(stats,'ftm'),fta:score(stats,'fta'),
   reb:score(stats,'orb')+score(stats,'drb'),orb:score(stats,'orb'),ast:score(stats,'ast'),
   to:score(stats,'to')+num(game.teamTo?.[t]),energy:energy(field),benchEnergy:energy(bench),
   benchPts:score(bench.map(x=>x.p),'pts'),foulRisk:stats.filter((p,i)=>valid(p,i)&&num(p.pf)>=(checkpoint.quarter<=2?3:4)).length,
   qf:num(game.qf?.[t]),run:num(game.run?.[t])};
 });
 const elapsed=(q,c)=>Math.max(0,(q-1)*720+720-c);
 const stop=elapsed(checkpoint.quarter,checkpoint.clock);
 const records=(game.history??[]).filter(r=>Number.isInteger(r.q)&&r.q<=checkpoint.quarter&&Number.isFinite(r.clock)&&elapsed(r.q,r.clock)<=stop&&Array.isArray(r.score)&&r.score.length===2);
 const trend=[{elapsed:0,score:[0,0]}];
 // bounded, deterministic sampling, preserve both endpoints
 for(let i=0;i<records.length;i+=Math.max(1,Math.ceil(records.length/24))){
  const r=records[i];trend.push({elapsed:elapsed(r.q,r.clock),score:[...r.score]});
 }
 trend.push({elapsed:stop,score:[...game.score]});
 // Last ten completed, recorded ball possessions; do not count timeout
 // notices, or read beyond the safe checkpoint. Replay result is unchanged.
 const possessions=records.filter(r=>Array.isArray(r.events)&&Number.isInteger(r.team)&&Array.isArray(r.before)&&r.before.length===2);
 const recentRows=possessions.slice(-10);
 const recent=recentRows.length?{count:recentRows.length,score:recentRows.at(-1).score.map((n,t)=>n-recentRows[0].before[t])}:null;
 return {stage:checkpoint.stage,teams,trend,elapsed:stop,recent};
}
export function drawGMEvent({seed,checkpoint,game,teams,used=[]}){
 const {key,quarter,clock,stage}=checkpoint,c=ctx(game,teams,stage,quarter,clock);
 const eligible=CATALOG.filter(e=>e.when(c)&&!used.includes(e.id)),pool=eligible.length?eligible:CATALOG.filter(e=>e.when(c));
 let cursor=random01(seed,key)*pool.reduce((a,e)=>a+e.weight*(e.rare?.65:1),0),item=pool.find(e=>(cursor-=e.weight*(e.rare?.65:1))<0)??pool.at(-1);
 return {id:item.id,...checkpoint,title:item.title,description:item.describe(c),evidence:decisionEvidence(item.id,c),rarity:item.rare?'稀有':'常规',score:[...game.score],options:item.options.map((o,i)=>({...o,id:'option-'+(i+1)}))};
}

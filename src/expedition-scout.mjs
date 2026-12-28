/** Read-only expedition analysis. Returns qualitative tactical suggestions and
 * recorded statistics, never internal rating values or causal claims. */
const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const get=(p,raw,key,i)=>{const n=i==null?p[raw]??p.skills?.[key]:p[raw]?.[i]??p.skills?.[key];return finite(n)?n:null};
const avg=(a,b)=>finite(a)&&finite(b)?(a+b)/2:null;
const id=p=>p?.n??p?.id;
const name=p=>p.cn||p.name||p.fullName||id(p)||'未命名球员';
const roster=ps=>Array.isArray(ps)?ps.filter(p=>p&&typeof p==='object'):[];
const three=p=>get(p,'r','three',2),drive=p=>get(p,'r','rim',0),post=p=>get(p,'r','post',3);
const pass=p=>get(p,'pass','pass'),handle=p=>get(p,'handle','handle'),reb=p=>get(p,'reb','reb');
const rimD=p=>get(p,'d','rimDefense',2),perimeter=p=>get(p,'d','perimeter',0);
// Only map to existing GM directives that actually address the advice.
const directiveByThreat={'外线投射':'arc','篮板争夺':'paint','护筐防守':'three','外线防守':'control'};
const specs=[
 ['外线投射',three,p=>three(p)>=88&&(!finite(p.w?.[2])||p.w[2]>=18),'具备高水平外线投射能力','绕掩护追防，减少离开射手的无必要协防。',perimeter,'本队可优先用外线防守见长的球员对位射手。'],
 ['持球组织',p=>avg(pass(p),handle(p)),p=>avg(pass(p),handle(p))>=87,'具备较强的持球组织能力','限制第一传和突破分球，避免盲目夹击制造空位。',perimeter,'本队可优先用外线防守见长的球员干扰发起点。'],
 ['内线进攻',p=>Math.max(drive(p)??0,post(p)??0),p=>drive(p)>=93||post(p)>=90,'具备高水平冲筐或低位终结能力','提前卡住突破路线，低位接球时减少轻易犯规。',rimD,'本队可把擅长护筐的球员保留在关键时段。'],
 ['篮板争夺',reb,p=>reb(p)>=90,'具备高水平篮板争夺能力','防守回合先找人卡位，再启动快攻。',reb,'本队可增加擅长篮板的球员轮换。'],
 ['护筐防守',rimD,p=>rimD(p)>=90,'具备高水平护筐能力','用挡拆外弹及传球调动护筐人，避免连续强行冲击已站好位置的内线。',three,'本队可安排外线投射见长的球员拉开空间。'],
 ['外线防守',perimeter,p=>perimeter(p)>=92,'具备高水平外线单防能力','用掩护和快速转移球创造机会，少依赖同一个人反复持球单打。',pass,'本队可保留组织见长的球员，增加传导球。']
];
/** Actual roster snapshots including temporary and mirror editions. */
export function scoutOpponent(opponentPlayers=[],ownPlayers=[]){
 const opp=roster(opponentPlayers),own=roster(ownPlayers);
 const threats=specs.flatMap(([title,score,qualifies,description,advice,ownSkill,ownResponse],i)=>{
  const ps=opp.filter(qualifies).sort((a,b)=>score(b)-score(a)||String(id(a)).localeCompare(String(id(b)),'en'));
  if(!ps.length)return [];
  return [{i,rank:score(ps[0])+Math.min(3,ps.length-1)*2.5,threat:{title,detail:ps.slice(0,2).map(name).join('、')+(ps.length>2?'等球员':'')+' '+description+'。',advice:advice+(own.some(p=>ownSkill(p)>=88)?ownResponse:''),...(directiveByThreat[title]?{directive:directiveByThreat[title]}:{})}}];
 }).sort((a,b)=>b.rank-a.rank||a.i-b.i).slice(0,3).map(x=>x.threat);
 return {threats,recommendations:threats.map(t=>({title:'应对'+t.title,detail:t.detail,advice:t.advice,...(t.directive?{directive:t.directive}:{})})),notice:threats.length?'赛前分析依据本场名单的模拟能力估计，不预测比分；实际表现以比赛为准。':'名单能力资料不足或未识别到显著专项强点，不作确定性战术判断。'};
}
const pair=(a,b)=>finite(a)&&finite(b)?[a,b]:null;
const sum=(rows,key)=>Array.isArray(rows)&&rows.length&&rows.every(p=>finite(p?.[key]))?rows.reduce((a,p)=>a+p[key],0):null;
const num=n=>Number.isInteger(n)?String(n):n.toFixed(1);
const pct=n=>`${(n*100).toFixed(1)}%`;
const view=(xs,fmt=num)=>`本队 ${fmt(xs[0])}，对手 ${fmt(xs[1])}`;
function benchScore(record,t){
 const rows=record.result?.stats?.[t],team=record.teams?.[t],lineup=record.result?.decisions?.[0]?.plans?.[t]?.lineup;
 if(!Array.isArray(rows)||!Array.isArray(team)||!Array.isArray(lineup)||lineup.length!==5||new Set(lineup).size!==5)return null;
 const ids=team.map(id),rowIds=rows.map(id);
 if(ids.some(x=>x==null)||rowIds.some(x=>x==null)||new Set(ids).size!==ids.length||new Set(rowIds).size!==rowIds.length||ids.length!==rowIds.length||rowIds.some(x=>!ids.includes(x))||lineup.some(x=>!ids.includes(x)))return null;
 const bench=rows.filter(p=>!lineup.includes(id(p)));return bench.length?sum(bench,'pts'):0;
}
/** Use the record, never assume missing scores, possession counts or starters. */
export function reviewMatch(record,side=0){
 const result=record?.result,findings=[];
 if(!result||![0,1].includes(side))return {findings,notice:'缺少可复盘的正式比赛记录。'};
 const sides=[side,1-side];
 const numbers=key=>pair(...sides.map(t=>{
  const aggregate=record.teamStats?.[t]?.[key];if(finite(aggregate))return aggregate;
  const base=sum(result.stats?.[t],key);
  return key==='to'?(finite(base)&&finite(result.teamTurnovers?.[t])?base+result.teamTurnovers[t]:null):base;
 }));
 const push=(title,detail,advice)=>findings.push({title,detail,advice});
 const scores=pair(...sides.map(t=>result.score?.[t])),poss=pair(...sides.map(t=>result.possessions?.[t]));
 if(scores){const gap=scores[0]-scores[1];push('比赛结果',`比分 ${scores.join(' : ')}，${gap===0?'双方打平':gap>0?'本队净胜 '+gap+' 分':'本队净负 '+(-gap)+' 分'}。`,gap<0?'结合下方实际统计排查差距，不能只凭最终分差判断原因。':gap>0?'保留有效做法，同时关注本队仍落后的专项。':'比分持平，继续核查专项差距。');}
 const to=numbers('to');
 if(to){const rates=poss?.every(x=>x>0)?to.map((x,i)=>100*x/poss[i]):null;const gap=rates?rates[0]-rates[1]:to[0]-to[1];
 push('失误与球权',`${view(to)} 次失误（含已记录的球队失误）${rates?'；每百回合失误 '+view(rates):''}。`,
 gap>0?'可尝试让控球稳定的球员主导发起，减少高风险传球，并检查具体失误回合。':gap<0?'保持稳健控球，结合回放确认哪些出球选择有效。':'失误指标持平，查看失误发生时的对位和出球选择。');}
 const orb=numbers('orb'),drb=numbers('drb');
 if(orb){const chances=drb?orb.map((x,i)=>x+drb[1-i]):null,rates=chances?.every(x=>x>0)?orb.map((x,i)=>x/chances[i]):null;const gap=rates?rates[0]-rates[1]:orb[0]-orb[1];
 push('进攻篮板',`${view(orb)} 个前场篮板${rates?'；已记账篮板中的前场篮板占比 '+view(rates,pct):''}。`,
 gap<0?'可检查投篮后卡位与冲抢人员，必要时调整篮板阵容，但兼顾退防。':gap>0?'保持有效的篮板站位与退防平衡，不因单场数据过度增加冲抢。':'双方这一指标接近，可从回放检查卡位及退防。');}
 const fgm=numbers('fgm'),fga=numbers('fga'),tpm=numbers('tpm'),tpa=numbers('tpa');
 if(fgm&&fga&&tpm&&fga.every((n,i)=>n>0&&fgm[i]<=n&&tpm[i]<=fgm[i])){
  const rates=fgm.map((v,i)=>(v+.5*tpm[i])/fga[i]),gap=rates[0]-rates[1];
  const threeLine=tpa&&tpa.every((v,i)=>v>=tpm[i]&&v<=fga[i])?`；三分命中/出手 ${tpm[0]}/${tpa[0]} 对 ${tpm[1]}/${tpa[1]}`:'';
  push('投篮效率',`有效投篮命中率 ${view(rates,pct)}${threeLine}。有效命中率计入三分的额外得分，不含罚球。`,gap<-.001?'可检查出手区域、干扰与空间，增加掩护和传导球；不能凭命中率单独归因。':gap>.001?'延续有效创造机会方式，回放确认对位及投篮选择。':'双方投篮效率接近，可结合罚球、球权及篮板继续分析。');}
 const bench=pair(...sides.map(t=>benchScore(record,t)));
 if(bench){const gap=bench[0]-bench[1];push('替补得分',`${view(bench)} 分（按首次教练提交的首发名单之外的球员统计，未按上场时间折算）。`,gap<0?'检查各轮换时段的组织和得分配置，尝试错峰保留进攻核心；替补得分少不必然代表替补表现差。':gap>0?'关注轮换中的有效搭配，并结合实际分钟与对位评估。':'双方替补得分相同，结合实际分钟和防守贡献评估轮换。');}
 return {findings,notice:findings.length?'基于本场已记录统计描述差异；建议是待验证的调整方向，不证明比赛胜负的因果。缺失指标不按零处理。':'本场缺少可用统计，不生成推测性复盘。'};
}

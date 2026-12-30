/** Mode-only checkpoint decisions: deterministic event RNG independent of simulation.
 * All options map to existing legal GM directives; never mutate scores/ratings. */
const num=x=>Number.isFinite(x)?x:0;
const pickName=p=>p?.cn??p?.name??p?.fullName??p?.n??'核心球员';
const option=(label,directive,tradeoff)=>({label,directive,tradeoff});
const keep=option('交由教练判断','trust','解除此前建议，由主教练根据场面自主调整');
const row=(id,title,when,describe,options,weight=1,rare=false)=>({id,title,when,describe,options,weight,rare});
const score=(a,k)=>a.reduce((x,p)=>x+num(p?.[k]),0);
const ctx=(game,teams,stage,quarter,clock)=>{
 const own=game.stats?.[0]??[],opp=game.stats?.[1]??[],energy=game.energy?.[0]??[],seconds=game.seconds?.[0]??[],roster=teams?.[0]??[];
 const active=(game.lastLineups?.[0]??[]).map(id=>roster.findIndex(p=>p.n===id)).filter(i=>i>=0);
 const available=own.map((p,i)=>({p,i,name:pickName(roster[i]),value:roster[i]?.valueScore??.5,energy:energy[i]??100,minutes:num(seconds[i])/60})).filter(x=>!x.p?.ejected&&num(x.p?.pf)<6);
 const best=[...available].sort((a,b)=>b.value-a.value||num(b.p.pts)-num(a.p.pts))[0];
 const leader=[...available].sort((a,b)=>num(b.p.pts)-num(a.p.pts))[0];
 const tired=[...available].filter(x=>x.minutes>5).sort((a,b)=>a.energy-b.energy)[0];
 const foul=available.find(x=>num(x.p.pf)>=(quarter<=2?3:4));
 const cold=available.find(x=>num(x.p.fga)>=5&&num(x.p.fgm)/x.p.fga<.30);
 const bench=available.filter(x=>!active.includes(x.i)&&num(x.p.pts)>=7).sort((a,b)=>num(b.p.pts)-num(a.p.pts))[0];
 const lead=num(game.score?.[0])-num(game.score?.[1]),opp3=score(opp,'tpm'),own3=score(own,'tpm'),oppAst=score(opp,'ast'),ownAst=score(own,'ast');
 return {own,opp,roster,best,leader,tired,foul,cold,bench,lead,stage,quarter,clock,opp3,own3,oppAst,ownAst,ownTo:score(own,'to')+num(game.teamTo?.[0]),oppTo:score(opp,'to')+num(game.teamTo?.[1]),ownReb:score(own,'orb')+score(own,'drb'),oppReb:score(opp,'orb')+score(opp,'drb'),run:game.run??[0,0],has:id=>available.some(({i})=>roster[i]?.n===id||roster[i]?.canonicalId===id)};
};
const CATALOG=[
 row('chase','追分时刻',c=>c.lead<=-8,c=>'目前落后 '+Math.abs(c.lead)+' 分，球队需要选择追分方式。',[option('打快一点','tempo','增加转换机会，也提高回防压力'),option('交给核心','star','强化巨星使用，其他人机会可能减少'),keep],3),
 row('protect','守住优势',c=>c.lead>=8,c=>'领先 '+c.lead+' 分，但对手还有时间反击。',[option('稳住节奏','control','控制风险，可能减慢进攻'),option('乘胜追击','tempo','增加进攻机会，体力消耗也可能增加'),option('趁机轮休','rest','保护体力，当前火力可能下降')],3),
 row('tired','体力告急',c=>c.tired&&c.tired.energy<=65,c=>c.tired.name+' 当前体力约 '+Math.round(c.tired.energy)+'%，连续负荷正在增加。',[option('换上体力充足的球员','rest','扩大轮换并放缓节奏，短期火力可能下降'),option('优先当前即战力','win','继续争取眼前得分，疲劳风险仍在'),keep],3),
 row('foul','犯规危机',c=>c.foul,c=>c.foul.name+' 已有 '+num(c.foul.p.pf)+' 次犯规，接下来需要控制风险。',[option('扩大轮换','rest','降低核心犯满风险，可能损失战力'),option('强化防守安排','defensive','让教练调整防守人员和策略'),keep],3),
 row('cold','篮筐加盖',c=>c.cold,c=>c.cold.name+' 投篮 '+num(c.cold.p.fgm)+'/'+num(c.cold.p.fga)+'，暂时没有找到节奏。',[option('给核心继续创造机会','star','更多核心球权，可能延续低效率'),option('重新组织战术','teamwork','增加传切和队友参与'),option('攻击禁区','paint','减少依赖外线，可能遇到护筐')],3),
 row('bench','板凳席的惊喜',c=>c.bench,c=>c.bench.name+' 已拿到 '+num(c.bench.p.pts)+' 分，替补火力值得关注。',[option('给替补更多时间','depth','扩大轮换，让替补延续贡献'),option('由核心主导进攻','star','把责任交还核心，替补的进攻机会可能减少'),keep],3),
 row('arc','三分雨警报',c=>c.opp3>=4&&c.opp3>=c.own3+2,c=>'对方已投进 '+c.opp3+' 记三分，本队 '+c.own3+' 记。',[option('限制外线','arc','外线优先，内线协防可能减少'),option('用三分回应','three','进攻更依赖外线波动'),keep],3),
 row('rebound','禁区与篮板',c=>c.oppReb>=c.ownReb+4,c=>'篮板落后 '+(c.oppReb-c.ownReb)+' 个，二次机会正在流失。',[option('主攻内线','paint','进攻侧加强低位与顺下，外线空间可能变窄'),option('加强防守布置','defensive','防守侧提升识别和调整，优先限制对方得分'),keep],2.6),
 row('turnovers','球权有点烫手',c=>c.ownTo>=c.oppTo+3,c=>'失误 '+c.ownTo+' 次，对方 '+c.oppTo+' 次。',[option('减少冒险传球','control','节奏趋稳，快攻机会可能减少'),option('更重视组织','teamwork','改善队友参与与传切'),keep],3),
 row('rally','对方打出一波流',c=>num(c.run[1])>=6,c=>'对方连续得到 '+num(c.run[1])+' 分，球队需要调整气势。',[option('鼓舞球队','morale','教练更注重合法暂停与稳定士气'),option('临场变阵','adaptive','尝试调整对位，也有磨合成本'),keep],3),
 row('surge','气势正盛',c=>num(c.run[0])>=6,c=>'己方连续得到 '+num(c.run[0])+' 分。',[option('趁热提速','tempo','扩大机会，注意失误和体力'),option('稳住当前打法','control','控制风险'),option('换上新鲜力量','depth','维持活力，可能打断手感')],2),
 row('assist','团队篮球',c=>c.ownAst>=c.oppAst+3,c=>'本队助攻领先 '+(c.ownAst-c.oppAst)+' 次，团队配合初见成效。',[option('延续团队配合','teamwork','让更多球员参与'),option('关键球适度交给核心','star','提高核心使用，但减少平均分配'),keep],2),
 row('clutch','最后下半节',c=>c.quarter===4&&c.stage==='mid',c=>'第四节已过半，当前'+(c.lead===0?'战平':c.lead>0?'领先 '+c.lead+' 分':'落后 '+Math.abs(c.lead)+' 分')+'。',[option('全力争胜','win','优先当前最强可用阵容'),option('稳住执行','control','放慢节奏，减少冒险进攻'),option('提速争取更多回合','tempo','增加转换和球权机会，失误与疲劳风险上升')],4),
 row('brain','球场大脑请示',c=>c.has('magic_johnson')||c.has('john_stockton')||c.has('Chris Paul')||c.has('chris_paul')||c.has('lebron_james')||c.has('nikola_jokic'),c=>'队内组织者希望在接下来多参与临场战术选择。',[option('鼓励组织与传切','teamwork','让教练更重视团队发起'),option('临场灵活调整','adaptive','让教练更重视即时局势'),keep],1.7,true),
 row('mamba','曼巴时刻',c=>c.has('kobe_bryant')&&c.lead<=3,c=>'科比主动承担责任，球队来到一个关键选择。',[option('加强核心攻坚','star','由教练选择可用核心，可能使球权集中'),option('维持整体进攻','teamwork','坚持团队配合'),keep],1.5,true),
 row('stone','石佛的定力',c=>c.has('tim_duncan')&&Math.abs(c.lead)<=12,c=>'邓肯在暂停时提醒全队保持耐心。',[option('重视秩序与节奏','control','降低冒险进攻'),option('让内线成为支点','paint','强化低位与篮下配合'),keep],1.5,true),
 row('splash','射手的邀请',c=>c.has('stephen_curry')&&c.own3>=2,c=>'库里的外线威胁让球场空间正在改变。',[option('继续创造外线机会','three','增加射手和外弹'),option('利用空间冲击篮筐','paint','将注意力转向攻击禁区'),keep],1.5,true),
 row('captain','领袖发声',c=>c.has('lebron_james')&&c.lead<=6,c=>'詹姆斯希望全队在关键段保持同一方向。',[option('核心发起','star','提升教练核心使用'),option('稳定士气','morale','更注重气势和暂停'),keep],1.5,true),
 row('rhythm','节奏选择',()=>true,()=> '双方正在寻找适合自己的进攻节奏。',[option('加快转换','tempo','机会更多，负荷可能更高'),option('稳扎稳打','control','节奏放缓，减少冒险'),keep]),
 row('rotation','轮换会议',()=>true,c=>c.best?'教练正在评估 '+c.best.name+' 与替补的上场安排。':'教练正在评估轮换。',[option('优先核心','star','加强主要进攻点'),option('平衡角色轮换','depth','更多板凳参与'),keep]),
 row('scout','临场观察',()=>true,()=> '助教建议利用对位差异调整战术。',[option('提高临场应变','adaptive','让教练更重视错位识别'),option('完善进攻构建','offensive','优先创造适合阵容的机会'),keep]),
 row('pressure','防守取舍',()=>true,()=> '继续施压还是保护防守阵型？总经理需要给教练一个方向。',[option('加强防守布置','defensive','增加防守侧重，进攻可能变保守'),option('加强队伍配合','teamwork','兼顾角色互补和传切'),keep]),
 row('leadership','更衣室声音',()=>true,()=> '队员希望明确接下来球队的侧重点。',[option('鼓舞士气','morale','教练更加关注势头和暂停'),option('核心承担责任','star','核心使用优先'),keep]),
 row('insideout','内外平衡',()=>true,()=> '教练组提出内线与外线两条进攻方向。',[option('先冲击禁区','paint','强化篮下与低位机会'),option('争取外线空间','three','加强射手和掩护'),keep]),
 row('freshlegs','保留后劲',()=>true,()=> '比赛还没有结束，轮换和体力同样重要。',[option('保护体力','rest','扩大轮换并控制节奏，留住后劲'),option('保持当前火力','win','优先最佳可用阵容，可能加重体力负担'),keep]),
];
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
  const valid=(p,i)=>!p.ejected&&(num(p.pf)<6||active.has(p.n));
  const field=stats.map((p,i)=>({p,i})).filter(({p,i})=>valid(p,i)&&active.has(p.n));
  const bench=stats.map((p,i)=>({p,i})).filter(({p,i})=>valid(p,i)&&!active.has(p.n));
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
 return {id:item.id,...checkpoint,title:item.title,description:item.describe(c),rarity:item.rare?'稀有':'常规',score:[...game.score],options:item.options.map((o,i)=>({...o,id:'option-'+(i+1)}))};
}

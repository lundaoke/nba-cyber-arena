const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=p=>p.id??p.n;
const label=p=>p.name??p.cn??p.fullName??id(p);
const names=(ids,roster)=>ids.map(x=>label(roster.find(p=>id(p)===x)??{id:x})).join('、');
export function coreSummary(cores,roster=[]){
 if(!cores?.primary?.length)return '尚未指定核心';
 return (cores.primary.length===2?'双核：':'核心：')+names(cores.primary,roster)+(cores.auxiliary?' · 辅助：'+names([cores.auxiliary],roster):'');
}
export function corePicker(cores,roster,team=null,embedded=false){
 const recommended=cores?.recommended??cores??{primary:[],auxiliary:null};
 const chosen=cores??recommended;
 const field=(role,title,value,required=false)=>'<label>'+title+'<select data-core-role="'+role+'" aria-label="'+title+'" '+(required?'required':'')+'><option value="">'+(required?'请选择':'不设置')+'</option>'+roster.map(p=>'<option value="'+esc(id(p))+'" '+(id(p)===value?'selected':'')+'>'+esc(label(p))+'</option>').join('')+'</select></label>';
 return '<section class="core-picker" '+(team==null?'':'data-core-team="'+esc(team)+'"')+'><div class="core-recommend"><b>教练推荐</b><strong>'+esc(coreSummary(recommended,roster))+'</strong><small>'+esc(recommended.reason??'按综合能力与阵容适配推荐')+'</small></div>'+
 '<div class="core-fields">'+field('first','主核心',chosen.primary?.[0],true)+field('second','并列核心',chosen.primary?.[1])+field('auxiliary','辅助核心',chosen.auxiliary)+'</div>'+
 '<p class="core-error" role="alert" hidden></p><div class="core-actions"><button type="button" data-core-auto>采用教练推荐</button>'+(embedded?'':'<button type="button" data-core-save class="primary">确认核心</button>')+'</div><small>核心是进攻与轮换优先方向，不强制每次出手；犯规、体力或对位不利时教练可调整。</small></section>';
}
export function readCorePicker(panel,automatic=false){
 if(automatic)return null;
 const first=panel.querySelector('[data-core-role=first]').value,second=panel.querySelector('[data-core-role=second]').value,auxiliary=panel.querySelector('[data-core-role=auxiliary]').value||null;
 const primary=[first,second].filter(Boolean),all=[...primary,...(auxiliary?[auxiliary]:[])];
 if(!first||new Set(all).size!==all.length){const err=panel.querySelector('.core-error');err.hidden=false;err.textContent=first?'核心与辅助核心不能重复':'请选择主核心';throw Error(err.textContent);}
 return {primary,auxiliary};
}

// The manager chooses the five and macro coverage, not five individual
// opponents. Optimize all 5! legal mappings, with deterministic tie order.
export function automaticDefense(view,lineup,defense){
 const own=lineup.map(n=>view.ownRoster.find(p=>p.n===n));
 const ids=view.lineups?.[1-view.side]??[];
 const opp=(ids.length===5?ids.map(n=>view.opponentRoster.find(p=>p.n===n)):view.opponentRoster.slice(0,5)).filter(Boolean);
 if(own.length!==5||own.some(p=>!p)||opp.length!==5||new Set(lineup).size!==5)return {matchups:{}};
 const fit=(a,b)=>{const r=b.r??[70,70,70,70],d=a.d??[70,70,70,70];
  return (r[2]*d[0]+r[3]*d[1]+r[0]*d[2])/300+(a.pos?.some(k=>b.pos?.includes(k))?8:0);};
 let max=-Infinity,best=[];
 const walk=(selected,remaining,value)=>{
  if(selected.length===5){if(value>max){max=value;best=selected;}return;}
  for(const a of remaining)walk([...selected,a],remaining.filter(n=>n!==a),value+fit(a,opp[selected.length]));
 };
 walk([],own,0);
 const matchups=Object.fromEntries(opp.map((p,i)=>[p.n,best[i].n]));
 if(defense!=='double')return {matchups};
 const pts=p=>view.opponentStats?.find(x=>x.n===p.n)?.pts??0;
 const target=[...opp].sort((a,b)=>pts(b)-pts(a)||Math.max(...b.r)-Math.max(...a.r)||a.n.localeCompare(b.n))[0];
 return {matchups,doubleTarget:target.n};
}

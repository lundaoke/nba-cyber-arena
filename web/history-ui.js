/** Read-only, local historical match viewer; independent of live-game state. */
import {mountReplay,describeCourtEvent} from './spatial-court.js';
const PAGE_SIZE=20;
const MODE_NAMES={snake:'蛇形选秀',alternate:'顺序选秀',grouped:'分组选秀',budget:'预算选秀',historical:'历史对决',expedition:'传奇征途'};
const TACTICS={
 pace:{'-1':'慢节奏',0:'常规',1:'快节奏'},
 emphasis:{balanced:'均衡',perimeter:'外线进攻',post:'低位进攻',rim:'攻击篮筐'},
 playFocus:{auto:'自动选择',roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打',transition:'快攻'},
 defense:{stay:'盯防',help:'协防',drop:'沉退',switch:'挡拆换防',double:'定向包夹',switchAll:'无限换防',
  hedge:'挡拆延误回位',under:'挡拆绕下',zone23:'2–3 联防',press:'全场紧逼'},
 crash:{balanced:'均衡',crash:'积极冲抢',retreat:'优先回防'},
 role:{balanced:'均衡',organize:'组织',spacer:'空间投手',cutter:'空切',roller:'顺下',post:'低位'},
 usage:{low:'低',normal:'普通',high:'高'}
};
const period=q=>q<=4?'第 '+q+' 节':'加时 '+(q-4);
const displayClock=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'—';
const dateText=v=>{
 const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(d):'日期未知';
};
const text=v=>v===null||v===undefined?'—':String(v);
function el(tag,cls,content){
 const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=text(content);return n;
}
function button(label,cls='secondary'){
 const b=el('button',cls,label);b.type='button';return b;
}
function section(title){
 const n=el('section','history-subsection');n.append(el('h3','',title));return n;
}
function detail(label,content){
 const d=el('details','history-expand');d.append(el('summary','',label));if(content)d.append(content);return d;
}
function lazyDetail(label,build){
 const d=detail(label);let loaded=false;d.addEventListener('toggle',()=>{if(d.open&&!loaded){loaded=true;d.append(build());}});return d;
}
function table(headers,rows,caption){
 const wrap=el('div','history-table-wrap');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption);
 const t=el('table','history-table');const head=el('thead'),tr=el('tr');
 for(const h of headers){const th=el('th','',h);th.scope='col';tr.append(th);}head.append(tr);t.append(head);
 const tbody=el('tbody');for(const row of rows){const r=el('tr');row.forEach((v,i)=>{const c=el(i===0?'th':'td','',v);if(i===0)c.scope='row';r.append(c);});tbody.append(r);}t.append(tbody);wrap.append(t);return wrap;
}
export function historyMode(mode,config={}){
 const m=MODE_NAMES[mode]??text(mode);
 const format=mode==='expedition'?'':Number.isInteger(config.teamCount)&&Number.isInteger(config.rounds)?(config.teamCount===2&&config.rounds===1?'单场对抗':config.teamCount+' 队 · '+config.rounds+' 轮循环'):'';
 return [format,m,config.conquest?'夺将':''].filter(Boolean).join(' · ');
}
export function historyRules(rules){
 if(!rules)return '吹罚设置未记录';
 const contact={loose:'宽松',standard:'标准',strict:'严格'}[rules.defensiveContact]??'未记录';
 const flag=(v,on,off)=>typeof v==='boolean'?(v?on:off):'未记录';
 return [flag(rules.handCheck,'允许','禁止')+' Hand-check','防守犯规尺度 '+contact,
  flag(rules.strictInitiation,'严判进攻方主动造接触','进攻方主动造接触按常规判罚')].join(' · ');
}
function nameResolver(teams){
 const names=new Map((teams??[]).flatMap(t=>(t.players??[]).map(p=>[p.n??p.id,p.cn??p.fullName??p.n??p.id])));
 return id=>id==null||id===''?'—':text(names.get(id)??id);
}
function traceText(s,name){
 if(typeof s!=='string')return '';
 if(s.startsWith('防守回应:'))return '防守回应：'+tactic('defense',s.slice('防守回应:'.length));
 if(s.startsWith('战术:'))return '战术：'+tactic('playFocus',s.slice('战术:'.length));
 const m=s.match(/^(持球|参与者|对位|传给):(.+)$/);return m?m[1]+'：'+name(m[2]):s;
}
function tacticalDetails(e,name){
 const details=[];
 if(e.playCaller)details.push(name(e.playCaller)+({organizer:'（组织者）',master:'（战术大师）',commander:'（球场指挥官）'}[e.playCallerLevel]??'')+' 发起'+(e.tactic?tactic('playFocus',e.tactic):'战术'));
 if(e.playReason)details.push(e.playReason);
 if(e.screener)details.push(name(e.screener)+' 掩护');
 const relay=e.entryHandler&&e.doubleTarget;
 if(relay)details.push(name(e.entryHandler)+' 传给 '+name(e.doubleTarget)+(e.entryRoute?'（'+e.entryRoute+'）':''));
 if(e.switchFrom&&e.switchTo)details.push(name(e.switchFrom)+' 与 '+name(e.switchTo)+' 换防');
 if(e.doubleTarget&&e.helper)details.push(name(e.helper)+' 上前包夹 '+name(e.doubleTarget));
 if(e.leftOpen)details.push('漏出 '+name(e.leftOpen));
 if(relay&&e.receiver){
  details.push(name(e.handler||e.doubleTarget)+(e.event==='to'?' 尝试再传给 ':' 再传给 ')+name(e.receiver)+(e.passRoute?'（'+e.passRoute+'）':''));
 }else{
  if(e.passRoute)details.push(e.passRoute);
  if(e.receiver&&e.event==='to')details.push('传球目标 '+name(e.receiver));
 }
 return details.join(' · ');
}
/** Uses factual event outcomes only; intentionally excludes probability,
 * RNG rolls and internal rating/expected-opportunity/matchup numbers. */
export function describeHistoryEvent(e,name=x=>x==null?'—':String(x)){
 if(!e||typeof e!=='object')return '未识别的事件';
 if(e.text)return describeCourtEvent(e,name);
 const p=name(e.p),d=e.def?name(e.def):'';
 switch(e.event){
  case 'shot':return [tacticalDetails(e,name),p+' '+(e.subtype??e.type??'出手'),e.contest,d?'防守：'+d:'',e.block?'被封盖':e.made?'命中':'未中',e.foul?'投篮犯规':'',e.initiation==='noCall'?'主动造接触未获哨':'',e.made?e.points+' 分':'',e.assist?'助攻：'+name(e.assist):''].filter(Boolean).join(' · ');
  case 'ft':return [p,e.reason??'罚球',(e.points??0)+'/'+(e.rolls?.length??'—')+' 罚中',e.retain?'保留球权':''].filter(Boolean).join(' · ');
  case 'orb':return p+' 抢到进攻篮板';
  case 'drb':return p+' 抢到防守篮板';
  case 'to':return [tacticalDetails(e,name),p+' 失误',e.steal&&d?d+' 抢断':'',e.reason??''].filter(Boolean).join(' · ');
  case 'foul':case 'offfoul':case 'technical':case 'violation':
   return [tacticalDetails(e,name),p,e.initiation==='offensive'?'主动造接触被判进攻犯规':e.reason??({foul:'犯规',offfoul:'进攻犯规',technical:'技术犯规',violation:'违例'}[e.event]),e.victim?'被犯规：'+name(e.victim):'',Number.isFinite(e.pf)?'个人第 '+e.pf+' 犯':''].filter(Boolean).join(' · ');
  case 'buzzer':return '本节时间结束';
  default:return [text(e.event),e.p?p:'',e.reason??''].filter(Boolean).join(' · ');
 }
}
function summaryCard(item,choose){
 const b=button('','history-match-card');
 b.setAttribute('aria-label','查看 '+text(item.teams?.[0]?.name)+' 对 '+text(item.teams?.[1]?.name)+' 的历史比赛');
 const score=el('span','history-card-score');
 const side=i=>{
  const team=el('span','history-card-team');if(item.winner===i)team.classList.add('is-winner');
  team.append(el('span','history-card-team-name',item.teams?.[i]?.name));
  if(item.mode!=='expedition'&&item.winner===i)team.append(el('span','history-win-label','胜方'));
  return team;
 };
 const numbers=el('span','history-card-numbers');
 for(let i=0;i<2;i++){if(i)numbers.append(el('span','history-card-vs',':'));const value=el('b','',item.score?.[i]);if(item.winner===i)value.classList.add('winning-score');numbers.append(value);}
 score.append(side(0),numbers,side(1));b.append(score);
 const meta=el('span','history-card-meta');
 const tag=historyMode(item.mode,item)+(item.mode==='expedition'?' · '+(item.warmup?'热身':item.hidden?'隐藏赛':'第 '+item.round+' 关')+(item.seriesGame?' · G'+item.seriesGame:''):'');
 if(item.mode==='expedition'&&(item.winner===0||item.winner===1))meta.append(el('span','history-outcome '+(item.winner===0?'won':'lost'),item.winner===0?'胜利':'失利'));
 meta.append(el('span','history-mode-tag',tag));
 if(item.mvp)meta.append(el('span','history-card-mvp','MVP · '+item.mvp.name));
 b.append(meta);
 const foot=el('span','history-card-foot');foot.append(el('span','',dateText(item.playedAt)+(item.dateEstimated?'（存档时间）':'')),el('span','history-card-link','详情 ›'));b.append(foot);
 b.addEventListener('click',()=>choose(item.id));return b;
}
function scoreHeader(record){
 const r=record.result,head=el('div','history-detail-score');
 for(let i=0;i<2;i++){
  const t=el('div','history-score-side');if(r.winner===i)t.classList.add('is-winner');
  t.append(el('h3','',record.teams[i].name),el('strong','',r.score[i]),el('span','history-win-label',r.winner===i?'胜方':'负方'));
  head.append(t);if(i===0)head.append(el('div','history-final','完场'));
 }
 return head;
}
const count=(s,k)=>Number.isFinite(s?.[k])?s[k]:null;
function sum(rows,k){return rows.reduce((n,p)=>n+(count(p,k)??0),0);}
function displayMade(s,m,a){const made=count(s,m),attempt=count(s,a);return made===null||attempt===null?'—':made+'/'+attempt;}
function buildStatistics(record,name){
 const r=record.result,out=section('球队与球员技术统计');
 const teamRows=record.teams.map((t,i)=>{
  const stats=r.stats[i]??[],mk=(m,a)=>sum(stats,m)+'/'+sum(stats,a);
  return [t.name,r.score[i],mk('fgm','fga'),mk('tpm','tpa'),mk('ftm','fta'),sum(stats,'orb')+sum(stats,'drb'),sum(stats,'ast'),sum(stats,'stl'),sum(stats,'blk'),sum(stats,'to')+(r.teamTurnovers?.[i]??0),sum(stats,'pf'),r.possessions?.[i],r.timeouts?.[i]];
 });
 out.append(table(['球队','得分','投篮','三分','罚球','篮板','助攻','抢断','盖帽','失误','犯规','回合','暂停'],teamRows,'球队合计统计'));
 for(let i=0;i<record.teams.length;i++){
  const team=record.teams[i],stats=new Map((r.stats[i]??[]).map((p,j)=>[p.n,{p,seconds:r.seconds[i]?.[j]}]));
  const d=el('div','history-team-stats');d.append(el('h4','',team.name+' · '+team.players.length+' 人'));
  const rows=team.players.map((p,j)=>{
   const z=stats.get(p.n??p.id),s=z?.p??{},reb=count(s,'orb')===null||count(s,'drb')===null?null:s.orb+s.drb;
   const pm=count(s,'pm');return [name(p.n??p.id),p.season,displayClock(z?.seconds),count(s,'pts'),displayMade(s,'fgm','fga'),displayMade(s,'tpm','tpa'),displayMade(s,'ftm','fta'),count(s,'orb'),count(s,'drb'),reb,count(s,'ast'),count(s,'stl'),count(s,'blk'),count(s,'to'),count(s,'pf'),pm===null?null:pm>0?'+'+pm:pm];
  });
  d.append(table(['球员','代表赛季','上场','得分','投篮','三分','罚球','前板','后板','篮板','助攻','抢断','盖帽','失误','犯规','正负值'],rows,team.name+'球员技术统计'));out.append(d);
 }
 return out;
}
function labeled(parent,label,value){
 if(value===null||value===undefined||value==='')return;
 const row=el('div','history-plan-row');row.append(el('b','',label),el('span','',value));parent.append(row);
}
const tactic=(field,value)=>TACTICS[field]?.[value]??text(value);
function renderPlan(plan,teamName,name){
 const p=el('div','history-plan');p.append(el('h5','',teamName));
 labeled(p,'在场五人',(plan.lineup??[]).map(name).join('、'));
 labeled(p,'进攻与防守',[plan.pace!==undefined?tactic('pace',plan.pace):'',plan.emphasis?tactic('emphasis',plan.emphasis):'',plan.defense?tactic('defense',plan.defense):'',plan.crash?tactic('crash',plan.crash):''].filter(Boolean).join(' · '));
 if(plan.playFocus)labeled(p,'教练战术',tactic('playFocus',plan.playFocus));
 if(plan.defense==='double'&&plan.doubleTarget)labeled(p,'包夹目标',name(plan.doubleTarget));
 labeled(p,'主控 / 副控',[plan.handler,plan.secondary].filter(Boolean).map(name).join(' / '));
 labeled(p,'防守对位',Object.entries(plan.matchups??{}).map(([opponent,own])=>name(own)+' 防 '+name(opponent)).join('；'));
 labeled(p,'个人战术',Object.entries(plan.playerTactics??{}).map(([id,z])=>[
  name(id),tactic('role',z.role),'出手倾向 '+tactic('usage',z.usage),z.attackTarget?'攻击 '+name(z.attackTarget):'',
  z.playbook?.length?'战术库 '+z.playbook.map(x=>tactic('playFocus',x)).join('、'):''
 ].filter(Boolean).join(' · ')).join('；'));
 labeled(p,'暂停策略',[plan.timeoutRun!==undefined?'对手连续 '+plan.timeoutRun+' 分':'',plan.timeoutDeficit!==undefined?'落后 '+plan.timeoutDeficit+' 分':'',plan.timeoutCooldown!==undefined?'冷却 '+plan.timeoutCooldown+' 秒':''].filter(Boolean).join('；'));
 if(typeof plan.lateFoul==='boolean')labeled(p,'末段战术犯规',plan.lateFoul?'允许':'不主动采用');
 labeled(p,'教练理由',plan.reason);
 return p;
}
function buildDecisions(record,name){
 const out=el('div','history-decisions');
 for(const d of record.result.decisions??[]){
  const reason={opening:'开场', 'period-break':'节间调整','rotation-checkpoint':'轮换节点'}[d.reason]??(String(d.reason).startsWith('team-timeout-')?'球队暂停':d.reason);
  const item=el('article','history-decision');
  item.append(el('h4','',period(d.quarter)+' · '+displayClock(d.clock)+' · '+text(reason)+' · '+(d.score??[]).join(' : ')));
  const plans=el('div','history-plan-grid');for(let i=0;i<2;i++)if(d.plans?.[i])plans.append(renderPlan(d.plans[i],record.teams[i].name,name));item.append(plans);out.append(item);
 }
 if(!out.childElementCount)out.append(el('p','history-empty','本记录没有教练决策明细。'));
 return out;
}
function buildPossessionRecords(rows,teams,name){
 const list=el('ol','history-possessions');
 for(const h of rows){
  const item=el('li','history-possession');
  const meta=el('div','history-possession-meta'),team=teams[h.team]?.name??'';
  meta.append(el('span','',h.event==='timeout'?displayClock(h.clock)+' · '+team+' 暂停':displayClock(h.start)+' → '+displayClock(h.clock)+' · '+team+' 控球'),el('b','',(h.score??[]).join(' : ')));item.append(meta);
  if(h.event==='timeout'){item.append(el('p','',h.reason??'球队暂停'));}else{
   if(h.lineup?.length===2)item.append(el('p','history-lineup',teams.map((t,i)=>t.name+'：'+(h.lineup[i]??[]).map(name).join('、')).join(' / ')));
   for(const x of h.synergies??[])item.append(el('p','history-event','羁绊 '+text(x.label??x.id)+'：'+name(x.actor)+' + '+name(x.partner)));
   for(const e of h.events??[]){
    item.append(el('p','history-event',describeHistoryEvent(e,name)));
    if(Array.isArray(e.trace)&&e.trace.length)item.append(el('p','history-trace',e.trace.map(s=>traceText(s,name)).filter(Boolean).join(' → ')));
   }
  }
  list.append(item);
 }
 return list;
}
function buildHistoryDetail(record){
 const out=el('div','history-detail'),r=record.result,name=nameResolver(record.teams),info=el('div','history-detail-meta');
 info.append(el('span','history-archive-label','历史档案 · 非实时比赛'),el('span','',dateText(record.playedAt)+(record.dateEstimated?'（存档时间）':'')),el('span','',historyMode(record.config?.mode,record.config)),el('span','', '种子 '+text(r.seed)),el('span','', '引擎 '+text(r.version)));
 info.append(el('span','',historyRules(r.rules??record.config?.rules)));
 out.append(info,scoreHeader(record));if(record.mvp)out.append(el('p','history-mvp','MVP · '+record.mvp.name+' · '+record.mvp.points+'分 / '+record.mvp.rebounds+'篮板 / '+record.mvp.assists+'助攻'));
 if(r.history?.length){
   const replay=el('section','history-subsection');
   mountReplay(replay,r,{teams:record.teams.map(t=>t.name),name});
   out.append(replay);
 }
 const quarters=section('各节比分');
 quarters.append(table(['节次',record.teams[0].name+' 单节',record.teams[1].name+' 单节','累计比分'],(r.quarters??[]).map(q=>[period(q.quarter),q.points[0],q.points[1],q.score.join(' : ')]),'各节比分'));
 out.append(quarters,buildStatistics(record,name));
 const choices=section('教练战术记录');choices.append(lazyDetail('展开 '+(r.decisions?.length??0)+' 个战术决策节点',()=>buildDecisions(record,name)));out.append(choices);
 const history=section('逐回合比赛记录'),groups=new Map();
 for(const h of r.history??[]){if(!groups.has(h.q))groups.set(h.q,[]);groups.get(h.q).push(h);}
 for(const [q,rows] of groups)history.append(lazyDetail(period(q)+' · '+rows.length+' 条记录',()=>buildPossessionRecords(rows,record.teams,name)));
 if(!groups.size)history.append(el('p','history-empty','本记录没有逐回合明细。'));
 out.append(history);
 return out;
}

let controllerInstance=null;
export function initHistoryUI(){
 if(controllerInstance)return controllerInstance;
 const bar=document.querySelector('#lobby .action-bar');if(!bar)return null;
 if(!document.querySelector('link[href="/history.css"]')){const link=el('link');link.rel='stylesheet';link.href='/history.css';document.head.append(link);}
 const trigger=button('本地历史战绩','secondary history-open-button');trigger.id='history-open';bar.insertBefore(trigger,bar.querySelector('#create')??null);
 const dialog=el('dialog','history-dialog');dialog.id='history-dialog';dialog.setAttribute('aria-labelledby','history-dialog-title');
 const head=el('header','history-dialog-head'),titles=el('div','history-dialog-titles');
 titles.append(el('span','eyebrow','LOCAL MATCH ARCHIVE'),el('h2','','本地历史战绩'));titles.querySelector('h2').id='history-dialog-title';
 const close=button('关闭','secondary history-close');head.append(titles,close);
 const toolbar=el('div','history-dialog-toolbar'),back=button('← 返回历史列表'),refresh=button('刷新记录');toolbar.append(back,refresh);
 back.hidden=true;
 const status=el('p','history-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const body=el('div','history-dialog-body'),footer=el('footer','history-pagination');
 const prev=button('上一页'),pageText=el('span','history-page-label'),next=button('下一页');footer.append(prev,pageText,next);
 footer.hidden=true;dialog.append(head,toolbar,status,body,footer);document.body.append(dialog);
 let generation=0,request=null,offset=0,total=0,active=false;
 function cancelRequest(){generation++;if(request)request.abort();request=null;}
 async function read(path){
  cancelRequest();const n=generation;const abort=new AbortController();request=abort;
  try{
   const response=await fetch(path,{method:'GET',signal:abort.signal,cache:'no-store',credentials:'same-origin'});
   if(!response.ok)throw Error(response.status===404?'历史记录不存在或已损坏。':'无法读取本地历史记录（'+response.status+'）。');
   const value=await response.json();
   if(n!==generation||!active)return null;
   return value;
  }catch(e){if(n!==generation||!active||e.name==='AbortError')return null;throw e;}
  finally{if(n===generation)request=null;}
 }
 function setLoading(message,showBack=false){back.hidden=!showBack;refresh.hidden=showBack;footer.hidden=true;body.replaceChildren();status.textContent=message;}
 async function showDetails(id){
  setLoading('正在读取这场历史比赛…',true);
  try{
   const r=await read('/api/history/'+encodeURIComponent(id));if(!r)return;
   if(!r.result||!Array.isArray(r.teams)||r.teams.length!==2)throw Error('历史记录缺少比赛详情。');
   status.textContent='已保存的比赛快照，不会影响当前赛事。';body.replaceChildren(buildHistoryDetail(r));body.scrollTop=0;
  }catch(e){status.textContent=e.message;body.replaceChildren(el('p','history-empty','详情未能读取；请返回列表或稍后重试。'));}
 }
 async function showList(newOffset=offset){
  offset=newOffset;setLoading('正在读取本机记录…');
  try{
   const data=await read('/api/history?offset='+offset+'&limit='+PAGE_SIZE);if(!data)return;
   if(data.enabled===false){status.textContent=data.error||'本机历史战绩未启用。';body.append(el('p','history-empty','当前无法读取或保存历史战绩，请检查本地服务设置。'));return;}
   if(!Array.isArray(data.items)||!Number.isInteger(data.total)||data.total<0)throw Error('无法识别历史列表。');
   total=data.total;
   if(offset>=total&&offset>0){void showList(total?Math.floor((total-1)/PAGE_SIZE)*PAGE_SIZE:0);return;}
   status.textContent='共 '+total+' 场 · 竞技场与征途 · 最新在前'+(data.skipped?' 有 '+data.skipped+' 条损坏或无法读取的记录已跳过，原文件未删除。':'')+(data.sourceWarning?' '+data.sourceWarning:'');
   if(!data.items.length)body.append(el('p','history-empty','还没有可读取的历史战绩。完成一场比赛后会自动保存。'));
   else for(const item of data.items)body.append(summaryCard(item,showDetails));
   pageText.textContent=total?'第 '+(Math.floor(offset/PAGE_SIZE)+1)+' / '+Math.ceil(total/PAGE_SIZE)+' 页':'暂无记录';
   prev.disabled=offset===0;next.disabled=offset+PAGE_SIZE>=total;footer.hidden=total<=PAGE_SIZE;body.scrollTop=0;
  }catch(e){status.textContent=e.message;body.replaceChildren(el('p','history-empty','请点击刷新记录重试。'));}
 }
 trigger.addEventListener('click',()=>{if(dialog.open)return;active=true;if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');void showList(0);});
 close.addEventListener('click',()=>{if(typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');active=false;cancelRequest();}});
 dialog.addEventListener('close',()=>{active=false;cancelRequest();});
 back.addEventListener('click',()=>void showList());refresh.addEventListener('click',()=>void showList());
 prev.addEventListener('click',()=>{if(offset>0)void showList(Math.max(0,offset-PAGE_SIZE));});
 next.addEventListener('click',()=>{if(offset+PAGE_SIZE<total)void showList(offset+PAGE_SIZE);});
 controllerInstance={dialog,trigger};return controllerInstance;
}

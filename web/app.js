import {coreSummary,corePicker,readCorePicker} from './core-ui.js';
import { mountReplay,hasTracking,isSpatial,describeCourtEvent } from './spatial-court.js';
import {initSound,soundEffect} from './sound-ui.js';
import { initHistoryUI, historyRules as ruleSummary } from './history-ui.js';
import { initCustomPlayerUI } from './custom-player-ui.js';
import { LEVELS, SKILLS, ROLES, roleLabel, abilityTag, filterPlayers, recommendPlayers, pairingOptions, visibleTraits } from './scouting.js';
import { avatarMarkup, installAvatarFallback } from './avatar-ui.js';
installAvatarFallback();
const $=id=>document.getElementById(id);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attrs=escape;
const traitTags=p=>visibleTraits(p).map(t=>'<span class="trait-chip" title="'+attrs(t.description)+'">'+escape(t.label)+'</span>').join('');
const coachBondMarkup=(rows,title='师徒羁绊 · 战术倾向')=>rows?.length?'<div class="coach-bond-list"><small>'+escape(title)+'</small>'+rows.map(b=>'<details class="coach-bond"><summary>'+escape(b.label)+(b.playerNames?.length?' · '+escape(b.playerNames.join('、')):'')+'</summary><p>'+escape(b.description)+'</p></details>').join('')+'</div>':'';
const pairTags=cards=>pairingOptions(cards,catalog?.synergyCatalog??[]).map(d=>'<span class="trait-chip synergy-chip" title="'+attrs(d.summary)+'">'+escape(d.label)+'</span>').join('');
function pairMarkup(cards){const tags=pairTags(cards);return tags?'<div class="synergy-list"><small>可用羁绊（同场动作触发）</small>'+tags+'</div>':''}
const pairingText=(rows,display=name)=> (rows??[]).map(x=>'羁绊 '+(x.label??x.id)+'：'+display(x.actor)+' + '+display(x.partner)).join('；');
const countryNames={USA:'美国',GRC:'希腊',NGA:'尼日利亚',DEU:'德国',SRB:'塞尔维亚',CAN:'加拿大',ZAF:'南非',HRV:'克罗地亚',AUS:'澳大利亚',FRA:'法国',BEL:'比利时',ARG:'阿根廷',VIR:'美属维尔京群岛',ESP:'西班牙',BRA:'巴西',COG:'刚果共和国',COD:'刚果民主共和国',DOM:'多米尼加',LVA:'拉脱维亚',GBR:'英国',SVN:'斯洛文尼亚',LTU:'立陶宛',CHN:'中国',CMR:'喀麦隆',FIN:'芬兰',JAM:'牙买加',LBN:'黎巴嫩',ITA:'意大利'};
const countryName=code=>countryNames[code]??code??'未录入';
const countryPoolName=code=>({all:'全球池',usa:'美国池',international:'国际池'}[code]??'全球池');
const countriesText=p=>(p.nationalities??[]).map(countryName).join(' / ');
const positions=['控卫','分卫','小前锋','大前锋','中锋'];
const statusNames={human:'玩家经理',npc:'NPC',llm:'LLM'};
const phases={draft:'选秀进行中',ready:'选秀完成',expanding:'扩军进行中',playing:'比赛进行中',between:'系列赛场间',finished:'赛事已结束',error:'比赛中断'};
let catalog=null,players=new Map(),session=null,page='home',busy=false,poll=null,lastDraft='',lastMatches=-1,coachIds='',conquestId='',expansionId='',expansionSetup='',lastScoutTeam=null,auctionKey='',tradeKey='',historicalPresets=[],classicMatchups=[],setupMode='free',reviewingRoster=false,modeCache={},modelReturn='home',controlMode='smart',managerKey='';
const name=id=>id==null?'':(players.get(id)?.cn??id);
const historicalSeason=p=>p?.season?'<small class="roster-season">'+escape(p.season)+(p.ageAtEvent!=null?' · '+escape(p.ageAtEvent)+'岁':'')+'</small>':'';
const playerLabel=(id,withSeason=false)=>'<span class="avatar-name">'+avatarMarkup(players.get(id),id)+'<span>'+escape(name(id))+(withSeason?historicalSeason(players.get(id)):'')+'</span></span>';
const clock=s=>Math.floor(Math.round(s)/60)+':'+String(Math.round(s)%60).padStart(2,'0');
const nickname=p=>typeof p.nickname==='string'?p.nickname:Array.isArray(p.nickname)?p.nickname.join(' · '):p.nickname&&typeof p.nickname==='object'?[p.nickname.zh,p.nickname.en,p.nickname.kind==='game_original'?'游戏原创':''].filter(Boolean).join(' · '):'';
function notice(msg){$('notice').hidden=!msg;$('notice').textContent=msg??'';}
async function api(path,body){const res=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const v=await res.json();if(!res.ok)throw Error(v.error??'请求失败');return v;}
const arenaDock=document.createElement('div');arenaDock.className='fixed-action-dock';arenaDock.id='arena-action-dock';arenaDock.hidden=true;arenaDock.setAttribute('role','toolbar');arenaDock.setAttribute('aria-label','当前操作');document.body.append(arenaDock);
const dockAnchors=new Map();
let dockCurrent=null;
function measureArenaDock(){document.documentElement.style.setProperty('--action-dock-height',arenaDock.hidden?'0px':arenaDock.getBoundingClientRect().height+'px');}
if(window.ResizeObserver)new ResizeObserver(measureArenaDock).observe(arenaDock);
window.addEventListener('resize',measureArenaDock);
function syncArenaDock(){
 let id=page==='lobby'?(setupMode==='historical'?'historical-create':'create'):page==='draft'&&session?.phase==='ready'?'start':page==='game'&&session?.phase==='between'?'series-next':null;
 if(id===dockCurrent){measureArenaDock();return;}
 if(dockCurrent){const prev=$(dockCurrent),anchor=dockAnchors.get(dockCurrent);if(prev&&anchor?.parentNode)anchor.after(prev);}
 dockCurrent=id;arenaDock.replaceChildren();
 const b=id?$(id):null;
 if(b){if(!dockAnchors.has(id)){const anchor=document.createComment('action-dock-anchor');b.before(anchor);dockAnchors.set(id,anchor);}arenaDock.append(b);}
 arenaDock.hidden=!b;document.body.classList.toggle('has-arena-dock',!!b);measureArenaDock();
}
function show(p){
 const changed=page!==p;page=p;$('rules-controls').disabled=!!session;
 const stages={home:'home',lobby:'lobby',model:'model-view',draft:'draft',game:'game'};
 for(const [key,id] of Object.entries(stages))$(id).hidden=key!==p;
 $('arena-steps').hidden=!['lobby','draft','game'].includes(p);
 for(const id of ['lobby','draft','game'])$('step-'+id).classList.toggle('active',id===p);
 $('step-draft').disabled=!session;$('step-game').disabled=!session||!['playing','between','finished','error'].includes(session.phase);
 $('draft-step-label').textContent=(session?.config.mode==='historical'||(!session&&setupMode==='historical'))?'阵容预览':'球员选秀';
 $('draft-title').textContent=session?.config.mode==='historical'?'经典阵容预览':'球员选秀室';
 if(['home','lobby','model'].includes(p))$('interview-panel').hidden=true;
 syncArenaDock();if(changed)window.scrollTo(0,0);
}
const activeTeamCount=()=>setupMode==='historical'?2:Number($('team-count').value);
const seatValues=()=>[...$('seat-list').querySelectorAll('.seat')].map(row=>[...row.querySelectorAll('input,select')].map(x=>x.value));
const directionNames={balanced:'均衡',space:'外线空间',post:'低位进攻',defense:'防守优先','twin-towers':'双塔',creator:'组织核心',star:'巨星核心'};
function updateManagerMode(){
 for(const id of ['lobby','start-panel'])$(id).classList.toggle('control-smart',controlMode==='smart');
 for(const b of document.querySelectorAll('[data-control-mode]'))b.setAttribute('aria-pressed',String(b.dataset.controlMode===controlMode));
 const extra=[Number($('rounds').value)>1?'多循环':null,Number($('draft-seconds').value)>0?'限时选秀':null,$('conquest-mode').checked?'夺将':null,$('hand-check').checked?'Hand-check':null,$('defensive-contact').value!=='standard'?'非标准判罚':null,$('strict-initiation').checked?'严判主动造接触':null,[...$('seat-list').querySelectorAll('.seat')].some(row=>row.querySelector('.seat-era').value||!['all',''].includes(row.querySelector('.seat-pool').value))?'队伍专属球员池':null].filter(Boolean);
 $('manager-mode-note').textContent=controlMode==='smart'&&extra.length?'保留高级设置：'+extra.join('、'):'';$('manager-mode-note').hidden=!$('manager-mode-note').textContent;
}
function coachTitle(seat){
 if(seat.coachId)return catalog?.coachPool?.find(c=>c.id===seat.coachId)?.name??seat.coachId;
 if(seat.coachModel)return catalog?.models?.find(m=>m.id===seat.coachModel)?.label??seat.coachModel;
 return seat.coachDifficulty==='hard'?'内置智能教练':'内置规则教练';
}
function coachGrades(card){
 if(!card?.abilities?.length)return '';
 return '<details class="coach-abilities"><summary>主教练能力 · '+escape(card.tag??'')+'</summary>'+(card.specialAbility?'<p>'+escape(card.specialAbility.name)+' · '+escape(card.specialAbility.description)+'</p>':'')+'<div>'+card.abilities.map(a=>'<span title="'+attrs(a.description)+'">'+escape(a.name)+' <b>'+escape(a.grade)+'</b>'+(a.focused?' <em>机动加强'+(a.baseGrade!==a.grade?'（'+escape(a.baseGrade)+'→'+escape(a.grade)+'）':'')+'</em>':'')+'</span>').join('')+'</div>'+coachBondMarkup(card.bonds)+'</details>'+coachBondMarkup(card.rosterBonds,'已具备师徒组合（实际采用见赛后教练决策）');
}
function renderManagers(){
 if(!session)return;
 const phase=session.phase,active=['ready','between'].includes(phase);
 const key=JSON.stringify([session.id,phase,session.config.seats.map(s=>[s.name,s.type,s.coachModel,s.coachDifficulty,s.coachId,s.coachFocus,s.style]),session.teamCores,session.currentTeams??session.draft?.teams]);
 if(key===managerKey)return;managerKey=key;
 const coreCards=i=>(session.currentTeams?.[i]??session.draft.teams[i]??[]).map(id=>players.get(id)).filter(Boolean);
 const rows=active?session.config.seats.map((s,i)=>({s,i})).filter(({s})=>s.type==='human').map(({s,i})=>'<article class="manager-team"><div><strong>'+escape(s.name)+'</strong><small>主教练：'+escape(coachTitle(s))+'</small></div><label>战略方向<select data-manager-direction="'+i+'" aria-label="'+attrs(s.name)+' 战略方向">'+Object.entries(directionNames).map(([id,label])=>'<option value="'+id+'" '+(id===s.style?'selected':'')+'>'+escape(label)+'</option>').join('')+'</select></label><label>机动强化<select data-manager-focus="'+i+'" aria-label="'+attrs(s.name)+' 机动强化"><option value="">无 · 信任教练</option>'+((catalog?.coachAttributes??[]).map(x=>'<option value="'+attrs(x.id)+'" '+(s.coachFocus===x.id?'selected':'')+'>'+escape(x.name)+'</option>').join(''))+'</select></label>'+'<details class="manager-core-details"><summary>'+escape(coreSummary(session.teamCores?.[i],coreCards(i)))+' · 设置核心</summary>'+corePicker(session.teamCores?.[i],coreCards(i),i)+'</details>'+coachGrades(session.coachCards?.[i])+'</article>').join(''):'';
 $('manager-ready').innerHTML=phase==='ready'?rows:'';
 $('manager-between').innerHTML=phase==='between'?rows:'';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-control-mode]');if(!b)return;controlMode=b.dataset.controlMode;updateManagerMode()});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-core-save],[data-core-auto]');if(!b||busy||!session)return;
 const panel=b.closest('.core-picker');if(panel?.dataset.coreTeam==null)return;
 let cores;try{cores=readCorePicker(panel,b.hasAttribute('data-core-auto'))}catch{return}
 const team=Number(panel.dataset.coreTeam);
 void action(async()=>{session=await api('/api/sessions/'+session.id+'/team-cores',{team,cores});render()});
});
document.addEventListener('change',e=>{
 if(e.target.closest('#lobby'))updateManagerMode();
 if(!e.target.matches('[data-manager-direction],[data-manager-focus]'))return;
 const team=Number(e.target.dataset.managerDirection??e.target.dataset.managerFocus),seat=session?.config.seats[team];if(!seat)return;
 const style=e.target.matches('[data-manager-direction]')?e.target.value:seat.style,focus=e.target.matches('[data-manager-focus]')?e.target.value||null:seat.coachFocus??null;
 void action(async()=>{session=await api('/api/sessions/'+session.id+'/strategy',{team,style,focus});render()});
});
function enterSetup(mode){
 if(mode!==setupMode){
  modeCache[setupMode]={seats:seatValues(),series:$('series-best-of').value,pause:$('pause-between').checked};
  setupMode=mode;
  const saved=modeCache[mode];
  $('series-best-of').value=saved?.series??'0';$('pause-between').checked=saved?.pause??true;
  renderSeats(saved?.seats??[]);
 }
 const historical=setupMode==='historical';
 $('setup-heading').textContent=historical?'历史球队对战':'自由组队对战';
 $('setup-description').textContent=historical?'选择双方经典阵容、教练和比赛规则，无需自由选秀。':'配置赛制、教练和球员池，再进入选秀。';
 $('free-settings').hidden=historical;$('historical-panel').hidden=!historical;
 $('create').hidden=historical;$('historical-create').hidden=!historical;
 $('database-notice').hidden=historical;$('rules-lock-caption').textContent=historical?'确认阵容后锁定':'开始选秀后锁定';
 $('series-best-of').options[0].textContent=historical?'单局决胜':'常规单场 / 循环赛';
 notice('');syncPools();updateHistorical();updateManagerMode();show('lobby');
}
function renderSeats(saved){
 const old=saved??seatValues();$('seat-list').replaceChildren();
 for(let i=0;i<activeTeamCount();i++){
  const row=$('seat-template').content.cloneNode(true);
  row.querySelector('.seat-number').textContent=String(i+1).padStart(2,'0');
  const n=row.querySelector('.seat-name'),t=row.querySelector('.seat-type'),p=row.querySelector('.seat-pool'),e=row.querySelector('.seat-era'),s=row.querySelector('.seat-style'),c=row.querySelector('.seat-coach');
  for(const h of catalog?.coachPool??[])c.add(new Option(h.name+' · '+h.tag,'historical:'+h.id));
  for(const m of catalog?.models??[]){t.add(new Option((m.usingPlan?'':'LLM · ')+m.label,'llm:'+m.id));c.add(new Option(m.label,'llm:'+m.id));}
  for(const d of catalog?.decades??[])e.add(new Option(d+' 年代',d));
  [n,t,p,e,s,c].forEach((x,j)=>{const fallback=['第'+(i+1)+'队',i===0?'human':'npc-normal','all','','balanced','npc-hard'][j];x.value=old[i]?.[j]??fallback;if(x.tagName==='SELECT'&&x.selectedIndex===-1)x.value=fallback;});
  if(setupMode==='historical'){
   n.hidden=true;p.hidden=true;e.hidden=true;p.value='all';e.value='';
   const title=document.createElement('strong');title.className='seat-historical-name';title.textContent='第'+(i+1)+'支阵容';n.before(title);
  } else if($('country-preset').value==='usa-world'){p.value=i===0?'usa':'international';if(/^第[12]队$/.test(n.value))n.value=i===0?'美国队':'国际队';}
  const preview=document.createElement('div');preview.className='seat-coach-preview';c.closest('label').after(preview);
  const syncCoach=()=>{const isManager=t.value==='human',namedNpc=setupMode==='historical'&&t.value.startsWith('npc-');c.closest('label').hidden=!(isManager||namedNpc);for(const option of c.options)if(option.value.startsWith('llm:'))option.disabled=!isManager;if(namedNpc&&c.value.startsWith('llm:'))c.value='npc-hard';preview.hidden=!(isManager||namedNpc)||!c.value.startsWith('historical:');if(!preview.hidden)preview.innerHTML=coachGrades(catalog?.coachPool?.find(x=>x.id===c.value.slice(11)));};
  t.addEventListener('change',syncCoach);c.addEventListener('change',syncCoach);syncCoach();
  p.addEventListener('change',()=>{$('country-preset').value='all';syncPools()});
  $('seat-list').append(row);
 }
 updateHistorical();syncPools();
}
function syncPools(){
 const historical=setupMode==='historical',rows=[...$('seat-list').querySelectorAll('.seat')],auction=!historical&&$('draft-mode').value==='auction',two=activeTeamCount()===2;
 $('series-best-of').disabled=!two;if(!two)$('series-best-of').value='0';
 const series=Number($('series-best-of').value)>0;
 $('series-pause-wrap').hidden=!series;$('rounds').disabled=series||historical;
 if(auction){$('country-preset').value='all';$('decade').value='';}
 $('country-preset').disabled=auction||historical;$('decade').disabled=auction||historical;
 for(const row of rows){
  const p=row.querySelector('.seat-pool'),e=row.querySelector('.seat-era');
  if(auction||historical){p.value='all';e.value='';}
  p.disabled=historical||auction;e.disabled=historical||auction||p.value==='international';if(e.disabled)e.value='';
  e.title=auction?'拍卖选秀使用全球不限年代球员池':e.disabled?'国际球员不限制年代':'';
 }
 const restricted=rows.some(row=>row.querySelector('.seat-pool').value!=='all');
 $('conquest-mode').disabled=historical||restricted||series||auction;
 if(!historical&&$('conquest-mode').disabled)$('conquest-mode').checked=false;
 $('conquest-mode').title=historical?'历史阵容固定':series?'系列赛固定双方阵容':auction?'拍卖模式不支持夺将':restricted?'国籍限定阵容不允许跨国籍夺将':'';
 $('historical-create').disabled=!historical||historicalPresets.length<2||$('historical-a').value===$('historical-b').value;
}
function updateMode(){
 const m=$('draft-mode').value;$('budget-wrap').hidden=!['budget','auction'].includes(m);
 $('mode-desc').textContent={snake:'每轮反转球队顺序，降低签位优势。',alternate:'各队每轮按固定顺序挑选一人。',grouped:'两队每五人按 1-2-1-1-2-2-1 的批次数选秀；多人采用交替批次。',budget:'所有队伍在相同价值分上限内选人，系统保证剩余阵容仍可完成。',auction:'各队先提名球员，再竞价或放弃；预算必须留足补齐阵容所需的最低金额。拍卖统一使用全球不限年代球员池。'}[m];
 syncPools();
}
function selectClassicMatchup(){
 const p=classicMatchups.find(x=>x.id===$('historical-matchup').value);
 if(!p){$('matchup-note').textContent='';return;}
 $('historical-a').value=p.ids[0];$('historical-b').value=p.ids[1];
 const rows=[...$('seat-list').querySelectorAll('.seat')];
 rows.forEach((row,i)=>{
  const coach=row.querySelector('.seat-coach'),type=row.querySelector('.seat-type'),style=row.querySelector('.seat-style');
  if(type.value==='human'||type.value.startsWith('npc-')){
   const id=p.coaches?.[i],option=id?'historical:'+id:'npc-hard';
   if([...coach.options].some(o=>o.value===option))coach.value=option;
   style.value='balanced';coach.dispatchEvent(new Event('change'));
  }
 });
 updateHistorical();
}
function updateHistorical(){
 const a=historicalPresets.find(p=>p.id===$('historical-a').value),b=historicalPresets.find(p=>p.id===$('historical-b').value);
 $('historical-preview').textContent=!a||!b?'正在读取可用阵容…':a.id===b.id?'请选择两支不同阵容。':'';$('historical-preview').hidden=!$('historical-preview').textContent;$('historical-details').hidden=!a||!b||a.id===b.id;$('historical-description').textContent=a&&b?[a.name+(a.description?'：'+a.description:''),b.name+(b.description?'：'+b.description:'')].join('；'):'';
 const preset=classicMatchups.find(x=>x.id===$('historical-matchup').value);
 if(preset&&(preset.ids[0]!==a?.id||preset.ids[1]!==b?.id))$('historical-matchup').value='';
 $('matchup-note').textContent=$('historical-matchup').value?preset?.description??'':'';
 if(setupMode==='historical'){
  const cards=[a,b];$('seat-list').querySelectorAll('.seat-historical-name').forEach((x,i)=>{x.textContent=cards[i]?.name??'第'+(i+1)+'支阵容';});
  $('seat-list').querySelectorAll('.seat-name').forEach((x,i)=>{x.value=cards[i]?.name??'第'+(i+1)+'队';});
 }
 syncPools();
}
async function loadHistorical(){
 try{
  const [raw,presets]=await Promise.all([api('/api/expedition-bosses'),api('/api/historical-matchups')]),list=Array.isArray(raw)?raw:raw?.bosses;
  historicalPresets=(list??[]).filter(x=>['historical','fantasy'].includes(x.kind));classicMatchups=presets??[];for(const p of classicMatchups)$('historical-matchup').add(new Option(p.name,p.id));
  for(const id of ['historical-a','historical-b'])$(id).replaceChildren(...historicalPresets.map(x=>new Option(x.name,x.id)));
  if(historicalPresets.length>=2)$('historical-b').selectedIndex=1;
  updateHistorical();
 }catch(e){$('historical-preview').hidden=false;$('historical-preview').textContent='暂时无法读取经典阵容：'+e.message;$('historical-create').disabled=true;}
}
function mergeRosterCards(s){for(const p of s?.rosterCards??[]){const id=p.id??p.n;if(id)players.set(id,p);}}
const expiredDraft=s=>typeof s?.draftDeadline==='number'&&s.draftDeadline<=Date.now();
const isHumanTurn=s=>!s.botBusy&&!expiredDraft(s)&&s.config.seats[s.draft.currentTeam]?.type==='human';
function beginSession(next){
 reviewingRoster=false;session=next;managerKey='';$('seed').value=String(crypto.getRandomValues(new Uint32Array(1))[0]||1);updateManagerMode();mergeRosterCards(next);lastScoutTeam=null;resetScoutFilters();lastDraft='';lastMatches=-1;coachIds='';conquestId='';expansionId='';expansionSetup='';auctionKey='';tradeKey='';$('trade-result').textContent='';show('draft');render();
}
function config(){return {
 simulation:$('simulation').value,
 rules:{handCheck:$('hand-check').checked,defensiveContact:$('defensive-contact').value,strictInitiation:$('strict-initiation').checked},
 seriesBestOf:Number($('series-best-of').value),pauseBetween:$('pause-between').checked,draftSeconds:Number($('draft-seconds').value),rounds:$('rounds').disabled?1:Number($('rounds').value),conquest:setupMode==='free'&&$('conquest-mode').checked,teamCount:activeTeamCount(),rosterSize:Number($('roster-size').value),mode:$('draft-mode').value,budget:Number($('budget').value),decades:$('decade').value?[Number($('decade').value)]:[],seats:[...$('seat-list').querySelectorAll('.seat')].map(row=>{const t=row.querySelector('.seat-type').value;return {name:row.querySelector('.seat-name').value,type:t.startsWith('llm:')?'llm':t.startsWith('npc-')?'npc':'human',model:t.startsWith('llm:')?t.slice(4):undefined,...(t==='human'?{coachModel:row.querySelector('.seat-coach').value.startsWith('llm:')?row.querySelector('.seat-coach').value.slice(4):undefined,coachDifficulty:row.querySelector('.seat-coach').value==='npc-normal'?'normal':'hard',coachId:row.querySelector('.seat-coach').value.startsWith('historical:')?row.querySelector('.seat-coach').value.slice(11):undefined}:setupMode==='historical'&&t.startsWith('npc-')&&row.querySelector('.seat-coach').value.startsWith('historical:')?{coachId:row.querySelector('.seat-coach').value.slice(11)}:{}),difficulty:t.startsWith('npc-')?t.slice(4):'normal',countryPool:row.querySelector('.seat-pool').value,era:row.querySelector('.seat-era').value?Number(row.querySelector('.seat-era').value):null,style:row.querySelector('.seat-style').value}})}}
async function action(fn){if(busy)return;busy=true;notice('');try{await fn()}catch(e){notice(e.message)}finally{busy=false;}}
async function refresh(){if(!session||busy)return;const sid=session.id;try{const next=await api('/api/sessions/'+sid);if(session?.id!==sid||busy)return;session=next;mergeRosterCards(next);render()}catch(e){notice(e.message)}}
function render(){if(!session)return;renderManagers();if(session.error)notice(session.error);if(['draft','ready','expanding'].includes(session.phase)){if(page!=='lobby')show('draft');renderDraft()}else if(reviewingRoster&&page==='draft'){renderDraft()}else{show('game');renderGame()}syncArenaDock()}
function renderDraft(){renderInterview();const d=session.draft,conf=session.config,picked=d.teams.flat().length,total=conf.teamCount*conf.rosterSize,active=conf.seats[d.currentTeam];$('draft-progress').style.width=(d.complete?100:total>0?100*picked/total:0)+'%';$('draft-status').textContent=conf.mode==='historical'?'经典阵容已就绪':d.auction&&!d.complete?'已成交 '+picked+' / '+total+' 人 · '+(active?.name??'')+' · '+(d.auction.stage==='bid'?'竞价':'提名'):d.complete?'全部 '+total+' 人已完成选秀':(active?.name??'')+' · 第 '+(picked+1)+' / '+total+' 签位 · '+(session.botBusy?'AI 正在选人':active?.type==='human'?'等待真人选人':'等待 AI 选人');
 $('draft-rules').textContent=(conf.simulation==='spatial'?'空间追踪 · ':'经典模拟 · ')+ruleSummary(conf.rules)+(conf.mode==='historical'?' · 历史队采用真实主要轮换，部分赛季能力为估计或代表赛季代用，见球探资料。':'');
 const key=JSON.stringify([d.teams,session.coachCards?.map(c=>c?.rosterBonds),session.botBusy,d.currentTeam,d.remainingBudgets,d.auction?.revision,expiredDraft(session)]);
 if(key!==lastDraft){lastDraft=key;if(d.currentTeam!==lastScoutTeam){lastScoutTeam=d.currentTeam;resetScoutFilters();}$('rosters').innerHTML=d.teams.map((r,i)=>'<article class="roster '+(i===d.currentTeam?'on-turn':'')+'"><div class="roster-head"><div><h3>'+escape(conf.seats[i].name)+'</h3><small>'+statusNames[conf.seats[i].type]+(conf.seats[i].coachId?' · '+escape(coachTitle(conf.seats[i])):'')+' · '+countryPoolName(conf.seats[i].countryPool)+' · '+(conf.mode==='historical'?r.length+' 人':r.length+'/'+conf.rosterSize)+'</small></div><span class="tag">'+(d.remainingBudgets[i]===null?i===d.currentTeam?'选秀中':'阵容':'余 '+d.remainingBudgets[i]+' 分')+'</span></div><ul>'+r.map(id=>'<li>'+playerLabel(id,conf.mode==='historical')+'<span>'+escape(d.auctionPrices?.[id]!=null?'成交 '+d.auctionPrices[id]+' 分':players.get(id)?.valueScore??'—')+'</span></li>').join('')+'</ul>'+pairMarkup(r.map(id=>players.get(id)))+coachBondMarkup(session.coachCards?.[i]?.rosterBonds,'师徒组合（待战术采用）')+'</article>').join('');renderPlayers()}
 $('draft-actions').hidden=d.complete;$('player-grid').hidden=d.complete;$('start-panel').hidden=session.phase!=='ready';renderExpansion();renderTrade();renderAuction();renderDraftTimer();$('retry').hidden=!session.error||session.botBusy||d.complete;
}
function renderDraftTimer(){
 const s=session,t=$('draft-timer'),deadline=s.draftDeadline;
 t.hidden=typeof deadline!=='number'||s.phase!=='draft';
 if(t.hidden)return;
 const left=Math.max(0,Math.ceil((deadline-Date.now())/1000)),message=left?'当前操作剩余 '+left+' 秒':'本次已超时，系统正在自动处理合法操作…';
 if(t.textContent!==message)t.textContent=message;
}
function renderAuction(){
 const s=session,d=s.draft,a=d.auction;
 $('auction-panel').hidden=s.config.mode!=='auction'||d.complete||!a;
 if($('auction-panel').hidden)return;
 const team=s.config.seats[d.currentTeam],human=isHumanTurn(s),bidStage=a.stage==='bid';
 $('auction-title').textContent=bidStage?'竞价进行中':'球员提名';
 const leader=a.leader==null?'尚无领先球队':s.config.seats[a.leader]?.name??'未知';
 const passed=(a.passed??[]).map(i=>s.config.seats[i]?.name).filter(Boolean);
 $('auction-status').textContent=bidStage?(team?.name??'')+' · '+(human?'等待真人出价或放弃':'等待系统处理')+' · 当前领先 '+leader+' · 当前出价 '+String(a.bid??'—')+(passed.length?' · 已放弃：'+passed.join('、'):''):(team?.name??'')+' · '+(human?'从合法球员库提名一位球员，起拍价 0.5 分':'等待系统提名');
 const key=JSON.stringify([a.revision,a.stage,a.playerId,d.currentTeam,a.minBid,a.maxBid,human]);
 if(auctionKey!==key){
  auctionKey=key;
  $('auction-player').innerHTML=a.playerId?'<div class="inline"><div>'+playerLabel(a.playerId)+'</div><span class="value">'+escape(a.bid??'—')+'<small>当前叫价</small></span><button class="secondary" type="button" data-scout="'+attrs(a.playerId)+'">球探资料</button></div>':'';
  $('auction-form').hidden=!bidStage||!human;
  const min=Number(a.minBid),max=Number(a.maxBid),valid=Number.isFinite(min)&&Number.isFinite(max)&&max>=min;
  $('auction-amount').min=valid?min:0.5;$('auction-amount').max=valid?max:0.5;$('auction-amount').value=valid?min:'';
  $('auction-bid').disabled=!valid;$('auction-amount').disabled=!valid;
  $('auction-limits').textContent=valid?'可出价范围 '+min+'–'+max+' 预算分，保留后续补齐阵容所需预算。':'没有合法的追加出价，请放弃本轮竞价。';
 }
}
function renderTrade(){
 const s=session,c=s.config,d=s.draft;
 const eligible=s.phase==='ready'&&c.teamCount===2&&['snake','alternate','grouped','budget'].includes(c.mode)&&c.seats.some(x=>x.type==='human')&&c.seats.every(x=>['human','npc'].includes(x.type)&&(!x.countryPool||x.countryPool==='all')&&!x.era)&&!(c.decades??[]).length;
 $('trade-panel').hidden=!eligible;
 if(!eligible)return;
 const key=JSON.stringify(d.teams);
 if(key!==tradeKey){
  tradeKey=key;const from=Number($('trade-from').value)||0,humanSeats=c.seats.map((x,i)=>({x,i})).filter(({x})=>x.type==='human');
  $('trade-from').replaceChildren(...humanSeats.map(({x,i})=>new Option(x.name,i)));$('trade-from').value=String(humanSeats.some(x=>x.i===from)?from:humanSeats[0].i);
  populateTrade();$('trade-confirm').checked=false;
 }
}
function populateTrade(){
 if(!session)return;
 const from=Number($('trade-from').value),to=1-from;
 $('trade-confirm-caption').textContent=session.config.seats[to]?.type==='npc'?'我确认提出此交换，内置 NPC 将审核是否等价':'双方真人教练已同意这笔交换';
 for(const [id,team] of [['trade-offer',from],['trade-request',to]]){
  $(id).replaceChildren(...(session.draft.teams[team]??[]).map(x=>new Option(name(x)+' · '+(players.get(x)?.valueScore??'—')+' 分',x)));
 }
}
function renderExpansion(){
 const s=session,p=s.expansion,conf=s.config,setup=$('expansion-start'),allowed=conf.teamCount<4&&!['budget','auction','historical'].includes(conf.mode)&&!conf.seriesBestOf&&!conf.decades.length&&!conf.seats.some(x=>x.era||x.countryPool!=='all');
 $('expansion-panel').hidden=(!allowed&&!(s.expansionHistory?.length??0))||!['ready','expanding'].includes(s.phase);
 setup.hidden=s.phase!=='ready'||!allowed;
 const key=conf.teamCount+':'+conf.rosterSize;
 if(expansionSetup!==key){
  expansionSetup=key;const coach=setup.elements.coach,target=setup.elements.target;
  setup.elements.name.value='第'+(conf.teamCount+1)+'队';
  coach.replaceChildren(...[['human','真人教练'],['npc-easy','NPC · 简单'],['npc-normal','NPC · 普通'],['npc-hard','NPC · 困难'],...catalog.models.map(m=>['llm:'+m.id,'LLM · '+m.label])].map(([v,l])=>new Option(l,v)));coach.value='npc-normal';
  target.replaceChildren(...Array.from({length:13-conf.rosterSize},(_,i)=>new Option(conf.rosterSize+i,conf.rosterSize+i)));target.value=String(Math.min(12,conf.rosterSize+2));
  updateExpansionCount();
 }
 const id=p?.id??'';
 if(expansionId!==id){expansionId=id;
  if(!p)$('expansion-choice').innerHTML=s.phase==='expanding'?'<p class="muted">正在结算扩军…</p>':'';
  else {
   const label={protect:'保护三人',free:'自由选秀',steal:'从旧队抢人',refill:'补齐阵容'}[p.stage];
   const options=p.options.map(x=>{const owner=p.teams.findIndex(t=>t.includes(x));return '<label class="check"><input name="playerId" type="'+(p.count===1?'radio':'checkbox')+'" value="'+attrs(x)+'"> '+escape(name(x))+' · '+escape(players.get(x)?.valueScore??'—')+' 分'+(owner>=0?' · '+escape(p.seats[owner].name):'')+'</label>'}).join('');
   $('expansion-choice').innerHTML='<div class="panel-title"><h3>'+escape(p.seats[p.team].name)+' · '+label+'</h3><span class="tag">选 '+p.count+' 人</span></div><div class="roster-grid">'+p.teams.map((t,i)=>'<article class="roster"><h4>'+escape(p.seats[i].name)+' · '+t.length+'/'+p.target+'</h4><ul>'+t.map(x=>'<li>'+playerLabel(x)+'<span>'+(p.protectedByTeam[i]?.includes(x)?'已保护':'')+'</span></li>').join('')+'</ul></article>').join('')+'</div>'+(p.thinking?'<p>AI 教练正在决策…</p>':'<form id="expansion-pick-form"><div class="expansion-options">'+options+'</div><button class="primary" type="submit">确认选择</button></form>');
  }
 }
 $('expansion-history').innerHTML=s.expansionHistory?.length?'<details><summary>扩军记录 · '+s.expansionHistory.length+' 次</summary>'+s.expansionHistory.map(h=>'<p>夺取：'+h.steals.map(x=>escape(conf.seats[x.from].name)+' → '+escape(name(x.playerId))).join('；')+'<br>补员顺序：'+h.refillOrder.map(i=>escape(conf.seats[i].name)).join(' → ')+'</p>').join('')+'</details>':'';
}
function updateExpansionCount(){const f=$('expansion-start').elements,max=Number(f.target.value)-(session?.config.teamCount??2);f.freeCount.max=max;f.freeCount.value=Math.max(0,max-1);}
const scoutSelects=['position','scout-era','scout-country','scout-role','scout-skill','scout-level','scout-min','scout-max'];
function resetScoutFilters(){
 $('search').value='';for(const id of scoutSelects)$(id).value='';
 $('sort-players').value='value';$('sort-players').querySelector('option[value=skill]').disabled=true;$('scout-level').disabled=true;
}
function initScoutFilters(){
 const append=(id,values)=>{const el=$(id);el.replaceChildren(el.options[0],...values.map(([v,l])=>new Option(l,v)))};
 append('scout-era',catalog.decades.map(x=>[x,x+' 年代']));
 const countries=[...new Set(catalog.players.flatMap(p=>[...((p.nationalities??[]).length?p.nationalities:[p.basketballCountry])]).filter(Boolean))].sort((a,b)=>countryName(a).localeCompare(countryName(b),'zh-CN'));
 append('scout-country',countries.map(id=>[id,countryName(id)]));
 append('scout-role',Object.entries(ROLES).sort((a,b)=>a[1].localeCompare(b[1],'zh-CN')));
 append('scout-skill',SKILLS.map(x=>[x.id,x.label]));
 append('scout-level',LEVELS.map(x=>[x.id,x.id==='unknown'?x.label:x.label+'及以上']));
 for(const id of ['scout-min','scout-max'])append(id,Array.from({length:20},(_,i)=>[(i+1)/2,(i+1)/2+' 分']));
}
function scoutFilter(){
 return {query:$('search').value,position:$('position').value,decade:$('scout-era').value,country:$('scout-country').value,role:$('scout-role').value,skill:$('scout-skill').value,level:$('scout-level').value,minValue:$('scout-min').value,maxValue:$('scout-max').value};
}
function skillBadge(p,id){
 const x=abilityTag(p,id);return x?'<span class="skill-badge"><span>'+escape(x.skillLabel)+'</span><b class="grade-'+attrs(x.level)+'" title="'+attrs(x.description)+'">'+escape(x.label)+'</b></span>':'';
}
function showGradeHelp(){
 $('scout-dialog-title').textContent='能力等级说明';
 $('scout-dialog-body').innerHTML='<p class="muted">能力等级由比赛引擎的估计能力归纳，只体现各专项的相对特长，不是 NBA 官方评级、精确历史数据或命中率。具体比赛表现还受对位、战术、队友、体能与随机结果影响；价值分是选秀预算核算，与单项能力级别不同。</p><dl class="grade-help">'+LEVELS.map(x=>'<dt class="grade-'+x.id+'">'+escape(x.label)+'</dt><dd>'+escape(x.description)+'</dd>').join('')+'</dl>';
 if(!$('scout-dialog').open)$('scout-dialog').showModal();
}
function showPlayerScout(id){
 const p=players.get(id);if(!p)return;
 $('scout-dialog-title').textContent='球探资料';
 $('scout-dialog-body').innerHTML='<div class="scout-profile">'+playerLabel(id)+'<span class="value">'+escape(p.valueScore??'—')+'<small>价值分</small></span></div><p class="muted">'+escape(p.fullName??p.id)+' · '+escape(p.season)+' · '+escape(roleLabel(p))+' · '+escape(countriesText(p)||countryName(p.basketballCountry))+'（国籍） · '+escape(countryName(p.basketballCountry))+'（篮球归属）</p>'+(p.ratingNotice?'<p><b>赛季能力说明：</b>'+escape(p.ratingNotice)+(p.sourceSeason?' · 参考赛季 '+escape(p.sourceSeason):'')+'</p>':'')+(p.courtBrain?'<p><b>球场大脑 · '+escape(p.courtBrain.label)+'</b> · '+escape(p.courtBrain.description)+'</p>':p.playmaker?'<p><b>球场大脑</b> · 可获授权临场选择战术。</p>':'')+'<div class="trait-list">'+traitTags(p)+'</div><div class="scout-full-skills">'+SKILLS.map(s=>skillBadge(p,s.id)).join('')+'</div>'+(p.profile?.strengths?'<p><b>技术特点：</b>'+escape(p.profile.strengths)+'</p>':'')+(p.profile?.weaknesses?'<p><b>战术局限：</b>'+escape(p.profile.weaknesses)+'</p>':'')+'<p class="muted">该专项等级为游戏模型估计；实际发挥取决于比赛情况。</p>';
 if(!$('scout-dialog').open)$('scout-dialog').showModal();
}
function renderRecommendations(d,available,enabled){
 const hasTurn=!d.complete&&d.currentTeam!=null&&d.auction?.stage!=='bid';
 $('scout-recommend').hidden=!hasTurn;
 if(!hasTurn)return;
 $('recommend-title').textContent=session.config.seats[d.currentTeam].name+' · 本队推荐';
 if(!enabled){$('recommend-list').innerHTML='<p class="muted">等待当前教练完成选人，轮到真人时将自动刷新推荐。</p>';return}
 const roster=d.teams[d.currentTeam].map(id=>players.get(id)).filter(Boolean);
 const suggestions=recommendPlayers(available,roster,{remainingBudget:d.remainingBudgets[d.currentTeam],rosterSize:d.rosterSize,limit:5});
 $('recommend-list').innerHTML=suggestions.length?suggestions.map(({player:p,reasons})=>'<article class="recommend-row"><div class="recommend-name">'+playerLabel(p.id??p.n)+'<small>'+escape(roleLabel(p))+' · '+escape(p.season)+'</small></div><span class="recommend-value">'+escape(p.valueScore??'—')+' <small>价值分</small></span><span class="recommend-reasons">'+reasons.map(x=>'<span>'+escape(x)+'</span>').join('')+pairingOptions([...roster,p],catalog.synergyCatalog??[]).filter(x=>!pairingOptions(roster,catalog.synergyCatalog??[]).some(y=>y.id===x.id)).map(x=>'<span class="trait-chip synergy-chip" title="'+attrs(x.summary)+'">新增 '+escape(x.label)+'</span>').join('')+'</span><div class="player-actions"><button type="button" class="secondary" data-scout="'+attrs(p.id??p.n)+'">球探资料</button><button type="button" class="primary" data-pick="'+attrs(p.id??p.n)+'">'+(d.auction?'提名':'选择')+'</button></div></article>').join(''):'<p class="empty">当前没有合法推荐；请核对赛事或等待下一签位。</p>';
}
function renderPlayers(){
 if(!session)return;
 const d=session.draft,available=(d.available??[]).map(p=>players.get(p.n??p.id)??p),enabled=isHumanTurn(session)&&d.auction?.stage!=='bid';
 if(!$('scout-skill').value){$('scout-level').value='';$('scout-level').disabled=true;if($('sort-players').value==='skill')$('sort-players').value='value';}else $('scout-level').disabled=false;
 $('sort-players').querySelector('option[value=skill]').disabled=!$('scout-skill').value;
 const f=scoutFilter(),sort=$('sort-players').value;
 let a=filterPlayers(available,f,p=>[nickname(p),p.role,countryName(p.basketballCountry),countriesText(p)]);
 const byValue=(x,y)=>(y.valueScore??0)-(x.valueScore??0)||String(x.cn??x.n).localeCompare(String(y.cn??y.n),'zh-CN');
 const bandRank=p=>LEVELS.findIndex(x=>x.id===abilityTag(p,f.skill)?.level);
 a.sort((x,y)=>sort==='skill'&&f.skill?(bandRank(x)-bandRank(y)||byValue(x,y)):sort==='season'?String(x.season).localeCompare(String(y.season)):sort==='name'?String(x.cn??x.n).localeCompare(String(y.cn??y.n),'zh-CN'):byValue(x,y));
 $('available-count').textContent=a.length+' / '+available.length+' 人';
 const inverted=f.minValue!==''&&f.maxValue!==''&&Number(f.minValue)>Number(f.maxValue);
 $('scout-filter-status').textContent=inverted?'最低价值分不能高于最高价值分。':'';$('scout-filter-status').hidden=!inverted;
 renderRecommendations(d,available,enabled);
 const spotlight=[...new Set([f.skill,'three','playmaking','perimeter','rimProtection','rebounding'].filter(Boolean))].slice(0,5);
 $('player-grid').innerHTML=a.length?a.map(p=>'<article class="player"><div class="card-top"><div class="avatar-name">'+avatarMarkup(p,p.id??p.n)+'<div><h4>'+escape(p.cn??p.id)+'</h4><div class="en">'+escape(p.fullName??p.id)+'</div></div></div><div class="value">'+escape(p.valueScore??'—')+'<small>价值分</small></div></div><div class="nickname">'+escape(nickname(p))+'</div><div class="details"><span>'+escape(p.season)+'</span><span title="'+attrs(p.birthCountry?'出生地：'+countryName(p.birthCountry):'国籍资格')+'">国籍：'+escape(countriesText(p)||countryName(p.basketballCountry))+'</span><span>归属：'+escape(countryName(p.basketballCountry))+'</span><span>'+escape((p.pos??[]).map(i=>positions[i]).join(' / '))+'</span><span class="scout-role-label">'+escape(roleLabel(p))+'</span>'+(p.courtBrain?'<span class="tag" title="'+attrs(p.courtBrain.description)+'">'+escape(p.courtBrain.label)+'</span>':p.playmaker?'<span class="tag">球场大脑</span>':'')+'</div><div class="trait-list">'+traitTags(p)+'</div><div class="statline scout-skills">'+spotlight.map(id=>skillBadge(p,id)).join('')+'</div><div class="player-actions"><button type="button" class="secondary" data-scout="'+attrs(p.id??p.n)+'">球探资料</button><button type="button" data-pick="'+attrs(p.id??p.n)+'" '+(enabled?'':'disabled')+'>'+(d.auction?'提名拍卖':'选择球员')+'</button></div></article>').join(''):'<p class="empty">'+(inverted?'价值分范围无效，请调整或重置筛选。':'没有符合筛选条件的合法球员，请扩大范围或重置筛选。')+'</p>';
}

function leaderMarkup(p){return p?'<div class="score-leader">'+playerLabel(p.n)+'<span>'+escape(p.pts)+' 分</span></div>':'';}
function scoreboard(pair,score,meta,leaders=[]){return '<div class="scoreboard"><div><div class="team">'+escape(session.config.seats[pair[0]].name)+'</div><div class="score">'+score[0]+'</div>'+leaderMarkup(leaders[0])+'</div><div class="meta"><b>'+escape(meta)+'</b>CYBER ARENA</div><div><div class="team">'+escape(session.config.seats[pair[1]].name)+'</div><div class="score">'+score[1]+'</div>'+leaderMarkup(leaders[1])+'</div></div>'}
function table(columns,rows,{playerRows=false}={}){return '<table><thead><tr>'+columns.map(c=>'<th>'+escape(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td>'+(playerRows&&i===0?playerLabel(v):escape(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
const defenseLabels={stay:'盯防',help:'协防',drop:'沉退',switch:'挡拆换防',switchAll:'无限换防',double:'定向包夹',
 hedge:'挡拆延误回位',under:'挡拆绕下',zone23:'2–3 联防',press:'全场紧逼'};
const defenseHelp={
 switch:'遇到挡拆和手递手时换防。',
 switchAll:'遇到挡拆、手递手和无球掩护都换防，同一活球内沿用新对位。',
 double:'请指定一名对手。第二名防守人可能漏掉原对位球员。目标不在场时恢复盯防。',
 hedge:'先上前延误持球人，再回到原对位。掩护人可能趁机顺下或外弹。',
 under:'从掩护下方绕过，优先防突破，给持球人留下投篮空间。',
 zone23:'两人在前、三人在后，重点保护内线。高位和外线更容易出现空当，防守篮板也更难保护。',
 press:'全场施压可迫使对方失误，也更消耗己方体力。对手突破紧逼后更容易发动快攻。'
};
const playFocusLabels={auto:'自动选择',roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打'};
const actionLabels={...playFocusLabels,transition:'快攻'};
const emphasisLabels={balanced:'均衡',perimeter:'外线',post:'低位',rim:'冲筐'};
function offenseText(p){
 const focus=' · 教练战术 '+playFocusLabels[p.playFocus??'auto'];
 const books=Object.entries(p.playerTactics??{}).filter(([,z])=>z.playbook?.length)
  .map(([id,z])=>name(id)+' 自主选择（'+z.playbook.map(key=>playFocusLabels[key]).join('、')+'）');
 return [(emphasisLabels[p.emphasis]??p.emphasis)+focus,...books].join(' · ');
}
function defenseText(p){
 return (defenseLabels[p.defense]??p.defense)+(p.doubleTarget?' · '+name(p.doubleTarget):'');
}
function playSequence(e){
 const trace=e.trace??[];
 const handler=e.entryHandler??e.handler??(e.event==='to'?e.p:null);
 const partner=trace[2]?.replace(/^参与者[:：]/,'');
 const setup=trace[3]?.replace(/^掩护\/切入[:：]/,'');
 const action=actionLabels[e.tactic]??trace[1];
 const call=e.playCaller?(e.playCaller===handler?'':name(e.playCaller)+' ')+({organizer:'组织者 · ',master:'战术大师 · ',commander:'球场指挥官 · '}[e.playCallerLevel]??'')+'临场选择'+action+(e.playReason?'（'+e.playReason+'）':''):action;
 const parts=[handler?name(handler)+' 持球':trace[0],call];
 if(e.screener)parts.push(name(e.screener)+' 掩护'+(e.tactic==='offball'&&partner?'，'+name(partner)+' 跑位':''),setup);
 else if(e.tactic!=='isolation')parts.push(partner?'参与者 '+name(partner):'',setup);
 const route=e.passRoute===action&&!e.entryHandler?'':e.passRoute;
 // A trapped receiver may shoot directly or pass out. Show the first delivery before the help arrives.
 const trappedOnCatch=e.helper&&e.receiver===e.doubleTarget;
 const entryRoute=e.entryRoute??(trappedOnCatch?route:null);
 if(e.entryHandler||trappedOnCatch)parts.push(entryRoute===action?'':entryRoute,name(e.doubleTarget)+' 接球');
 if(e.helper)parts.push(name(e.helper)+' 上前包夹 '+name(e.doubleTarget)+'，放空 '+name(e.leftOpen));
 else if(e.switchFrom&&e.switchTo)parts.push((defenseLabels[e.response]??'换防')+'（'+name(e.switchFrom)+'、'+name(e.switchTo)+'）');
 else parts.push(defenseLabels[e.response]??trace[4]);
 if(e.event==='to'){
   parts.push(route,'目标 '+name(e.receiver),e.reason??'传球失误');
   if(e.steal&&e.def)parts.push(name(e.def)+' 抢断');
 }else{
   if(!trappedOnCatch)parts.push(route);
   if(e.initiation==='noCall')parts.push('进攻方主动造接触，裁判未响哨');
   const matchup=e.p===e.leftOpen&&e.def===e.helper?'原对位 ':'对位 ';
   parts.push(name(e.p)+' '+(e.subtype??e.type??'出手'),[e.contest,e.def?matchup+name(e.def):''].filter(Boolean).join(' / '));
   parts.push((e.block?'被封盖':e.made?'命中':'未中')+(e.foul?'（犯规）':'')+' · 命中率 '+Math.round(e.prob*100)+'%');
 }
 return parts.filter(Boolean).join(' → ');
}
function eventText(e){
 if(e.text)return describeCourtEvent(e,name);
 if(typeof e==='string')return e;
 const p=name(e.p)??'',d=name(e.def)??'';
 if(e.event==='shot'||(e.event==='to'&&e.receiver))return playSequence(e);
 if(e.event==='ft')return p+' '+e.reason+'罚球 '+e.points+'/'+(e.rolls?.length??0);
 if(e.event==='orb'||e.event==='drb')return p+(e.event==='orb'?' 抢到进攻篮板':' 抢到防守篮板');
 if(e.event==='to')return p+' 失误'+(e.steal&&d?' · '+d+' 抢断':'')+(e.reason?' · '+e.reason:'');
 if(e.event==='foul'||e.event==='offfoul'||e.event==='technical'||e.event==='violation')return p+' '+(e.reason??'犯规')+(e.pf?' · 个人第 '+e.pf+' 犯':'');
 if(e.event==='buzzer')return '本节时间结束';
 return [e.event,p,e.reason].filter(Boolean).join(' ');
}
function historyItem(h){if(h.event==='timeout')return 'Q'+h.q+' '+clock(h.clock)+' · '+(h.team===0?'主队':'客队')+' 暂停 · '+h.score.join(' : ');return 'Q'+h.q+' '+clock(h.start??h.clock)+' → '+clock(h.clock)+' · '+h.score.join(' : ')+'  '+(h.events??[]).map(eventText).join('；')+(h.synergies?.length?' · '+pairingText(h.synergies):'')}
const playList=rows=>rows.map(h=>'<li>'+escape(historyItem(h))+'</li>').join('');
function halftime(g){
 const rows=[0,1].map(()=>({pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,rebounds:0,ast:0,to:0,stl:0,blk:0}));
 for(const h of g.history.filter(x=>x.q<=2))for(const e of h.events??[]){
   if(e.team!==0&&e.team!==1)continue;
   const x=rows[e.team],o=rows[1-e.team];
   if(e.event==='shot'){
     if(e.made||!e.foul){x.fga++;if(e.type==='三分')x.tpa++;}
     if(e.made){x.fgm++;x.pts+=e.points??0;if(e.points===3)x.tpm++;if(e.assist)x.ast++;}
     if(e.block)o.blk++;
   }else if(e.event==='ft'){x.ftm+=e.points;x.fta+=e.rolls.length;x.pts+=e.points}
   else if(e.event==='orb'||e.event==='drb')x.rebounds++;
   else if(e.event==='to'){x.to++;if(e.steal)o.stl++;}
   else if(e.event==='violation')x.to++;
 }
 return rows;
}
function renderSeries(){
 const s=session,n=Number(s.config.seriesBestOf??0);
 $('series-panel').hidden=!n;
 if(!n)return;
 const wins=s.series?.wins??s.config.seats.map((_,i)=>s.matches.filter(m=>m.pair[m.result.winner]===i).length);
 const target=Math.ceil(n/2),winner=wins.findIndex(x=>x>=target);
 $('series-title').textContent=n+' 局 '+target+' 胜 · '+(winner>=0?s.config.seats[winner].name+' 获胜':'系列赛');
 $('series-progress').textContent=s.config.seats.map((x,i)=>x.name+' '+wins[i]).join(' : ')+' · 已完成 '+s.matches.length+' / 最多 '+n+' 场'+(s.phase==='between'?' · 已暂停，请确认后进入下一场':'');
 $('series-next').hidden=s.phase!=='between';$('series-mvp').innerHTML=s.series?.mvp?matchMvpMarkup(s.series.mvp,'系列赛 MVP'):'';
}
initSound();
function matchMvpMarkup(mvp,label='本场 MVP'){
 if(!mvp)return '';
 const id=mvp.id??mvp.playerId??mvp.n;
 const value=typeof mvp.points==='number'?mvp.points+' 分':'';
 const extra=[typeof mvp.rebounds==='number'?mvp.rebounds+' 篮板':'',typeof mvp.assists==='number'?mvp.assists+' 助攻':'',typeof mvp.steals==='number'?mvp.steals+' 抢断':'',typeof mvp.blocks==='number'?mvp.blocks+' 盖帽':'',typeof mvp.fga==='number'?'投篮 '+mvp.fgm+'/'+mvp.fga:'',typeof mvp.tpa==='number'?'三分 '+mvp.tpm+'/'+mvp.tpa:'',typeof mvp.fta==='number'?'罚球 '+mvp.ftm+'/'+mvp.fta:'',typeof mvp.turnovers==='number'?mvp.turnovers+' 失误':'',typeof mvp.seconds==='number'?'时间 '+clock(mvp.seconds):''].filter(Boolean);
 return '<p class="muted"><b>'+escape(label)+'</b> '+(id?playerLabel(id):escape(mvp.name??'—'))+' · '+escape([value,...extra].filter(Boolean).join(' · '))+'</p>';
}
function managerOutcome(s,pair,g,isNew,teams){
 const human=pair.filter(i=>s.config.seats[i].type==='human'),winner=pair[g.winner],win=human.length!==1||human[0]===winner;
 const boosted=(teams??[]).flat().filter(p=>p.coachPerk==='walton-role-boost').map(p=>p.cn??p.n);
 return '<div class="manager-outcome '+(win?'outcome-win':'outcome-loss')+(isNew?' outcome-reveal':'')+'" role="status"><b>'+escape(human.length===1?(win?'球队获胜！':'球队失利'):'比赛结束')+'</b><span>'+escape(s.config.seats[winner].name)+' 获胜 · '+escape(g.score.join(' : '))+'</span>'+(boosted.length?'<small>全民皆兵 · '+escape(boosted.join('、'))+' 本场强化</small>':'')+'</div>';
}
function currentTactics(s){
 const plans=s.live?.coachPlans??[];if(!plans.some(Boolean))return '';
 return '<section class="coach-current"><b>主教练当前战术</b><div>'+plans.map((p,i)=>p?'<div class="coach-current-plan"><strong>'+escape(s.config.seats[s.live.pair[i]].name)+'</strong><span>进攻 '+escape(offenseText(p))+'</span><span>防守 '+escape(defenseText(p))+'</span><small>主控 '+escape(p.handler?name(p.handler):'自动')+' · 场上 '+escape((p.lineup??[]).map(name).join('、'))+'</small></div>':'').join('')+'</div></section>';
}
function renderGame(){const s=session;$('game-status').textContent=phases[s.phase]+' · 已完成 '+s.matches.length+' 场 / '+(s.config.seriesBestOf?'最多 '+s.config.seriesBestOf:s.config.rounds*s.config.teamCount*(s.config.teamCount-1)/2)+' 场';
 renderSeries();
 $('game-rules-summary').textContent=(s.config.simulation==='spatial'?'空间追踪 · ':'经典模拟 · ')+ruleSummary(s.config.rules);
 $('live').innerHTML=s.live?scoreboard(s.live.pair,s.live.score,'Q'+s.live.quarter+' '+clock(s.live.clock))+currentTactics(s):'';
 const recent=s.live?.recent??[];
 $('live-recent').hidden=!recent.length;
 const plays=playList(recent);
 if($('live-plays').innerHTML!==plays)$('live-plays').innerHTML=plays;
 $('standings').innerHTML=table(['球队','场次','胜','负','得分','失分','净胜分'],s.standings.map(v=>[v.name,v.wins+v.losses,v.wins,v.losses,v.for,v.against,v.net>0?'+'+v.net:v.net]));
 renderCoach();renderConquest();renderInterview();
 if(lastMatches!==s.matches.length){if(s.matches.length>lastMatches&&s.matches.length){const m=s.matches.at(-1),human=m.pair.filter(i=>s.config.seats[i].type==='human');soundEffect(human.length===1&&human[0]!==m.pair[m.result.winner]?'loss':'win');}lastMatches=s.matches.length;$('results').innerHTML=s.matches.map(({pair,result:g,teamStats,mvp,teams},i)=>'<article class="panel result-card">'+managerOutcome(s,pair,g,i===s.matches.length-1,teams)+scoreboard(pair,g.score,'终场 · 第 '+(i+1)+' 场',g.stats.map(r=>[...r].sort((a,b)=>b.pts-a.pts)[0]))+matchMvpMarkup(mvp)+
 '<details class="replay-details" data-match-index="'+i+'"><summary>'+(isSpatial(g)?'空间回放 · 球员跑位和球路':'回合回放')+'</summary><div></div></details>'+
 '<p class="muted">随机种子 '+g.seed+' · '+escape(g.version)+' · 获胜：'+escape(s.config.seats[pair[g.winner]].name)+'</p><div class="table-scroll">'+table(['节次',...pair.map(x=>s.config.seats[x].name)],g.quarters.map(q=>['Q'+q.quarter,...q.points]))+'</div><details><summary>半场球队统计</summary><div class="table-scroll">'+table(['球队','得分','投篮','三分','罚球','篮板','助攻','失误','抢断','盖帽'],halftime(g).map((t,j)=>[s.config.seats[pair[j]].name,t.pts,t.fgm+'/'+t.fga,t.tpm+'/'+t.tpa,t.ftm+'/'+t.fta,t.rebounds,t.ast,t.to,t.stl,t.blk]))+'</div></details><details open><summary>全场球队统计</summary><div class="table-scroll">'+table(['球队','得分','投篮','三分','罚球','篮板','助攻','失误','抢断','盖帽','犯规'],teamStats.map((t,j)=>[s.config.seats[pair[j]].name,t.pts,t.fgm+'/'+t.fga,t.tpm+'/'+t.tpa,t.ftm+'/'+t.fta,t.rebounds,t.ast,t.to,t.stl,t.blk,t.pf]))+'</div></details><details><summary>球员技术统计</summary>'+g.stats.map((roster,j)=>'<h4>'+escape(s.config.seats[pair[j]].name)+'</h4><div class="table-scroll">'+table(['球员','时间','分','投篮','三分','罚球','篮板','助攻','抢断','盖帽','失误','犯规','±'],roster.map((p,k)=>[p.n,clock(g.seconds[j][k]),p.pts,p.fgm+'/'+p.fga,p.tpm+'/'+p.tpa,p.ftm+'/'+p.fta,p.orb+p.drb,p.ast,p.stl,p.blk,p.to,p.pf,p.pm]),{playerRows:true})+'</div>').join('')+'</details><details><summary>完整逐回合记录（'+g.history.length+' 条）</summary><ol class="history">'+playList(g.history)+'</ol></details><details><summary>教练决策（'+g.decisions.length+' 次）</summary><ol class="history">'+g.decisions.map(d=>'<li>'+escape('Q'+d.quarter+' '+clock(d.clock)+' '+d.reason+' '+d.score.join(' : ')+' · '+d.plans.map((p,i)=>s.config.seats[pair[i]].name+': '+p.lineup.map(name).join('、')+' / '+offenseText(p)+' / '+defenseText(p)+' / '+p.reason).join('；'))+'</li>').join('')+'</ol></details></article>').join('')}
}
// The poll response may omit large tracks once an archive has been saved.
$('results').addEventListener('toggle',async e=>{
 const panel=e.target;
 if(!panel.matches('details[data-match-index]'))return;
 // A season can contain many large recordings. Release a closed player's
 // frame arrays and ensure a late archive response cannot reopen the panel.
 if(!panel.open){panel.querySelector('div').replaceWith(document.createElement('div'));return}
 const board=panel.querySelector('div');
 if(board.dataset.loaded)return;
 const match=session.matches[Number(panel.dataset.matchIndex)];
 const teams=match.pair.map(i=>session.config.seats[i].name);
 board.dataset.loaded='pending';
 try{
  let result=match.result;
  if(isSpatial(result)&&!hasTracking(result)&&match.historyId){
   board.textContent='正在读取球场记录…';
   const record=await api('/api/history/'+encodeURIComponent(match.historyId));
   if(!board.isConnected)return;
   result=record.result;
  }
  mountReplay(board,result,{teams,name});
  board.dataset.loaded='ready';
 }catch(error){
  delete board.dataset.loaded;
  board.textContent='回放读取失败，收起后可重试。'+error.message;
 }
},true);
function renderInterview(){
 const s=session,eligible=s.config.seats.map((seat,i)=>({seat,i})).filter(x=>x.seat.type==='llm'||x.seat.coachModel);
 $('interview-panel').hidden=page==='lobby'||!eligible.length;
 const key=eligible.map(x=>x.i).join(',');
 if($('interview-team').dataset.key!==key){$('interview-team').dataset.key=key;$('interview-team').innerHTML=eligible.map(x=>'<option value="'+x.i+'">'+escape(x.seat.name)+'</option>').join('')}
}
function renderConquest(){
 const s=session,p=s.conquest,id=p?.id??'';
 if(id!==conquestId){conquestId=id;
  if(!p)$('conquest').innerHTML='';
  else if(p.stage==='winner')$('conquest').innerHTML='<section class="panel"><div class="panel-title"><h3>夺将 · '+escape(s.config.seats[p.winner].name)+' 获胜</h3><span class="tag">胜方选择</span></div><p>胜方可以夺取败方一名球员并释放自己一名球员，或放弃夺将。</p><form id="conquest-form" class="coach-form"><label>合法夺将组合<select name="combo">'+p.options.map((x,i)=>'<option value="'+i+'">获得 '+escape(name(x.stealId))+' / 释放 '+escape(name(x.releaseId))+' （'+x.refillCount+' 个合法补员）</option>').join('')+'</select></label><div class="inline"><button class="primary" type="submit">确定夺将</button><button class="secondary" type="button" id="skip-conquest">放弃</button></div></form></section>';
  else $('conquest').innerHTML='<section class="panel"><div class="panel-title"><h3>夺将 · '+escape(s.config.seats[p.loser].name)+' 补齐阵容</h3><span class="tag">败方选择</span></div><p>被夺走 '+escape(name(p.stealId))+'，请选择合法补员。</p><form id="conquest-form" class="coach-form"><label>自由球员<select name="refillId">'+p.options.map(id=>'<option value="'+attrs(id)+'">'+escape(name(id))+' · '+escape(players.get(id)?.valueScore??'—')+' 分</option>').join('')+'</select></label><button class="primary" type="submit">确认补员</button></form></section>';
 }
 $('transfers').innerHTML=s.transfers?.length?'<section class="panel"><h3>夺将结果</h3><div class="table-scroll">'+table(['胜方','败方','夺取','释放','补员'],s.transfers.map(t=>[s.config.seats[t.winner].name,s.config.seats[t.loser].name,t.skipped?'放弃':name(t.stolen),name(t.released),name(t.refill)]))+'</div><details><summary>当前阵容</summary>'+s.currentTeams.map((r,i)=>'<p><b>'+escape(s.config.seats[i].name)+'</b>：'+r.map(x=>playerLabel(x)).join(' ')+'</p>').join('')+'</details></section>':'';
}
function syncDefense(form){
 const defense=form.elements.defense.value,target=form.elements.doubleTarget;
 target.closest('label').hidden=target.disabled=defense!=='double';
 target.required=!target.disabled;
 const help=form.querySelector('[data-defense-help]');
 help.textContent=defenseHelp[defense]??'';
 help.hidden=!help.textContent;
}
function playbookControls(view,plan){
 const plays=Object.entries(playFocusLabels).filter(([key])=>key!=='auto');
 return (view.playmakers??[]).map(id=>{
  const brain=view.courtBrains?.[id]??players.get(id)?.courtBrain;
  const max=brain?.maxPlays??4;
  const book=(plan.playerTactics?.[id]?.playbook??[]).slice(0,max);
  const options=plays.map(([key,label])=>'<label><input type="checkbox" name="playbook:'+attrs(id)+'" value="'+key+'" '+(book.includes(key)?'checked':'')+'>'+label+'</label>').join('');
  return '<section class="coach-form" data-playbook="'+attrs(id)+'" data-book-max="'+max+'" hidden>'+
   '<div class="inline"><strong>'+escape(name(id))+' · '+escape(brain?.label??'球场大脑')+'</strong><span class="muted" data-book-count aria-live="polite"></span>'+
   '<button type="button" class="secondary" data-clear-book>清空战术本</button></div>'+
   '<div class="lineup-list" role="group" aria-label="'+attrs(name(id))+'的战术本">'+options+'</div></section>';
 }).join('');
}
function syncPlaybooks(form){
 const active=new Set([...form.querySelectorAll('select[name="lineup"]')].map(el=>el.value));
 const preview=form.querySelector('[data-synergy-preview]');if(preview)preview.innerHTML=pairMarkup([...active].map(id=>players.get(id)))||'<small class="muted">该首发暂无配对羁绊。</small>';
 for(const group of form.querySelectorAll('[data-playbook]')){
  group.hidden=!active.has(group.dataset.playbook);
  const options=[...group.querySelectorAll('input')],count=options.filter(el=>el.checked).length,max=Number(group.dataset.bookMax)||4;
  const warning=count===1?'请再选一套或清空战术本':count>max?'超出该球员战术本上限':'';
  for(const el of options){
   el.disabled=group.hidden||(!el.checked&&count>=max);
   el.setCustomValidity(el.checked&&!group.hidden?warning:'');
  }
  const state=warning||(count===max?'已达上限，取消一项后可更换':count?'已授权临场选择':'执行教练战术');
  group.querySelector('[data-book-count]').textContent='已选 '+count+' 套 · '+state;
  group.querySelector('[data-clear-book]').disabled=count===0;
 }
}
// Keep manual assignments across checkpoints and substitutions in the same game.
// The recommendation button still submits the independent coach plan.
const manualSettings=new Map();
const settingsKey=(s,req)=>[s.id,s.matches.length,req.team].join('/');
function formPlan(s,req){
 const saved=manualSettings.get(settingsKey(s,req));
 if(!saved)return req.defaultPlan;
 return {...req.defaultPlan,...saved,playerTactics:{...req.defaultPlan.playerTactics,...saved.playerTactics}};
}
function renderCoach(){const s=session,ids=s.pending.map(x=>x.id).join(',');if(ids===coachIds)return;coachIds=ids;
 const option=(v,l,selected)=>'<option value="'+attrs(v)+'" '+(v===selected?'selected':'')+'>'+escape(l)+'</option>';
 const choice=(k,label,options,selected)=>'<label>'+label+'<select name="'+k+'">'+options.map(([v,l])=>option(v,l,selected)).join('')+'</select></label>';
 $('coach-requests').innerHTML=s.pending.map(req=>{const v=req.view,p=formPlan(s,req);return '<section class="panel"><div class="panel-title"><h3>等待 '+escape(s.config.seats[req.team].name)+' 教练决策</h3><span class="tag">'+escape(v.reason)+' · Q'+v.quarter+' '+clock(v.clock)+'</span></div><form class="coach-form" data-request="'+req.id+'"><p class="muted">本场保留手动选择的教练战术、防守策略和球员个人安排。球场大脑按等级可选 2、3 或 4 套战术，清空后执行教练安排。</p><div class="coach-grid">'+positions.map((pos,i)=>choice('lineup',pos,v.ownRoster.filter((pl,j)=>v.eligibleOwnNames?v.eligibleOwnNames.includes(pl.n):v.ownStats[j].pf<6&&!v.ownStats[j].ejected).map(pl=>{const j=v.ownRoster.indexOf(pl);return [pl.n,name(pl.n)+' | 体能 '+Math.round(v.ownEnergy[j])+' | '+v.ownStats[j].pts+'分 '+v.ownStats[j].pf+'犯'];}),p.lineup[i])).join('')+'</div><div data-synergy-preview aria-live="polite"></div><div class="coach-grid">'+choice('pace','进攻节奏',[['-1','缓慢'],['0','正常'],['1','快速']],String(p.pace))+choice('emphasis','进攻重点',Object.entries(emphasisLabels),p.emphasis)+
 choice('playFocus','教练战术',Object.entries(playFocusLabels),p.playFocus??'auto')+
 choice('defense','防守策略',Object.entries(defenseLabels),p.defense)+
 choice('doubleTarget','包夹目标',[['','请选择对方球员'],...v.opponentRoster.map(x=>[x.n,name(x.n)])],p.doubleTarget??'')+choice('crash','篮板策略',[['balanced','均衡'],['crash','冲抢'],['retreat','退防']],p.crash)+choice('handler','主控球员',[['','自动'],...v.ownRoster.map(pl=>[pl.n,name(pl.n)])],p.handler??'')+choice('secondary','第二控球员',[['','自动'],...v.ownRoster.map(pl=>[pl.n,name(pl.n)])],p.secondary??'')+'<label>连失分暂停阈值<input name="timeoutRun" type="number" value="'+(p.timeoutRun??8)+'" min="0" max="30"></label><label>落后分数暂停阈值<input name="timeoutDeficit" type="number" value="'+(p.timeoutDeficit??12)+'" min="0" max="50"></label><label>暂停最短间隔（秒）<input name="timeoutCooldown" type="number" value="'+(p.timeoutCooldown??150)+'" min="0" max="720"></label></div><p class="muted">阵地战执行教练指定的打法。给球场大脑按等级勾选允许的战术后，他持球时可根据防守临场选择。清空即可取消授权。快攻另计。</p><p class="muted" data-defense-help aria-live="polite"></p>'+
 playbookControls(v,p)+'<details><summary>独立防守对位（可选）</summary><p class="muted">为对方球员指定五名场上球员中的防守人，可与进攻位置不同。自动分配未指定对位。</p><div class="coach-grid">'+v.opponentRoster.map(pl=>choice('matchup:'+pl.n,'防 '+name(pl.n),[['','自动'],...v.ownRoster.map(x=>[x.n,name(x.n)])],p.matchups?.[pl.n]??'')).join('')+'</div></details><details><summary>球员个人战术（可选）</summary><p class="muted">战术只影响本次场上五人；进攻目标是尝试寻找该防守人的错位机会，并非保证。</p>'+v.ownRoster.map(pl=>'<div class="coach-grid"><div><strong>'+escape(name(pl.n))+'</strong></div>'+choice('role:'+pl.n,'角色',[['balanced','均衡'],['organize','组织'],['spacer','拉开空间'],['cutter','空切'],['roller','顺下'],['post','低位']],p.playerTactics?.[pl.n]?.role??'balanced')+choice('usage:'+pl.n,'进攻使用率',[['low','低'],['normal','正常'],['high','高']],p.playerTactics?.[pl.n]?.usage??'normal')+choice('target:'+pl.n,'进攻错位目标',[['','自动'],...v.opponentRoster.map(x=>[x.n,name(x.n)])],p.playerTactics?.[pl.n]?.attackTarget??'')+'</div>').join('')+'</details><label class="check"><input type="checkbox" name="lateFoul" '+(p.lateFoul?'checked':'')+'> 比赛末段允许战术犯规</label><div class="inline"><button type="submit" class="primary">提交战术并继续</button><button type="button" data-auto="'+req.id+'" class="secondary">采用推荐战术</button></div></form></section>'}).join('');
 $('coach-requests').querySelectorAll('form').forEach(form=>{syncDefense(form);syncPlaybooks(form)});
}
function reset(destination='home'){reviewingRoster=false;manualSettings.clear();const old=session?.id;session=null;players=new Map((catalog?.players??[]).map(p=>[p.id??p.n,p]));auctionKey='';tradeKey='';lastScoutTeam=null;resetScoutFilters();$('recommend-list').hidden=false;$('toggle-recommend').setAttribute('aria-expanded','true');$('toggle-recommend').textContent='收起推荐';if($('scout-dialog').open)$('scout-dialog').close();if(old)void api('/api/sessions/'+old+'/cancel',{}).catch(()=>{});lastDraft='';lastMatches=-1;coachIds='';conquestId='';expansionId='';expansionSetup='';notice('');$('interview-answer').hidden=true;$('interview-answer').textContent='';$('interview-question').value='';show(destination==='lobby'?'lobby':'home')}
$('home-free').addEventListener('click',()=>{if(!session)enterSetup('free')});
$('home-historical').addEventListener('click',()=>{if(!session)enterSetup('historical')});
$('setup-home').addEventListener('click',()=>{if(!session){notice('');show('home')}});
$('home-model').addEventListener('click',()=>{if(!session){modelReturn=page==='lobby'?'lobby':'home';$('model-home').textContent=modelReturn==='lobby'?'返回赛事设置':'返回模式选择';notice('');show('model');const details=document.querySelector('#mobile-model-panel details');if(details)details.open=true;}});
$('coach-model-open').addEventListener('click',()=>$('home-model').click());
$('model-home').addEventListener('click',()=>{notice('');show(modelReturn)});
$('team-count').addEventListener('change',()=>{if(Number($('team-count').value)!==2)$('country-preset').value='all';renderSeats();updateHistorical()});
$('country-preset').addEventListener('change',()=>{if($('country-preset').value==='usa-world'){$('team-count').value='2';renderSeats()}else{for(const row of $('seat-list').querySelectorAll('.seat'))row.querySelector('.seat-pool').value='all';syncPools()}});$('draft-mode').addEventListener('change',updateMode);$('series-best-of').addEventListener('change',syncPools);$('historical-matchup').addEventListener('change',selectClassicMatchup);for(const id of ['historical-a','historical-b'])$(id).addEventListener('change',updateHistorical);$('roster-size').addEventListener('change',()=>{const n=Number($('roster-size').value);$('budget').min=n*.5;$('budget').max=n*10;});
for(const id of ['search',...scoutSelects,'sort-players'])$(id).addEventListener(id==='search'?'input':'change',renderPlayers);
$('reset-filters').addEventListener('click',()=>{resetScoutFilters();renderPlayers()});
$('level-help').addEventListener('click',showGradeHelp);
$('arena-help').addEventListener('click',()=>{$('scout-dialog-title').textContent='玩法帮助';$('scout-dialog-body').replaceChildren($('arena-help-template').content.cloneNode(true));if(!$('scout-dialog').open)$('scout-dialog').showModal();});
$('toggle-recommend').addEventListener('click',()=>{const list=$('recommend-list');list.hidden=!list.hidden;$('toggle-recommend').setAttribute('aria-expanded',String(!list.hidden));$('toggle-recommend').textContent=list.hidden?'展开推荐':'收起推荐'});
$('create').addEventListener('click',()=>action(async()=>{if(setupMode!=='free'||session)return;beginSession(await api('/api/sessions',config()))}));
$('historical-create').addEventListener('click',()=>action(async()=>{
 if(setupMode!=='historical'||session)return;const c=config(),ids=[$('historical-a').value,$('historical-b').value];
 if(ids[0]===ids[1]||ids.some(id=>!id))throw Error('请选择两支不同的阵容');
 beginSession(await api('/api/historical-sessions',{ids,simulation:c.simulation,seats:c.seats.slice(0,2),seriesBestOf:c.seriesBestOf,pauseBetween:c.pauseBetween,rules:c.rules}));
}));
for(const id of ['new-draft','restart'])$(id).addEventListener('click',()=>{if(!session||['finished','error'].includes(session.phase)||confirm('结束当前赛事并返回模式选择？'))reset('home')});
$('step-lobby').addEventListener('click',()=>{if(!session)show('lobby');else if(confirm('结束当前赛事并返回赛事设置？'))reset('lobby')});$('step-draft').addEventListener('click',()=>{show('draft');renderDraft()});$('step-game').addEventListener('click',()=>{reviewingRoster=false;show('game');renderGame()});
// Android system Back follows the visible screen, not WebView URL history.
// A game can be reviewed from the draft/roster screen without cancelling it;
// leaving that screen for setup uses the existing explicit cancellation dialog.
window.arenaPageBack=()=>{
 if(busy)return true;
 if(page==='home')return false;
 if(page==='model'){$('model-home').click();return true}
 if(page==='lobby'){$('setup-home').click();return true}
 if(page==='game'&&session){reviewingRoster=true;$('step-draft').click();return true}
 if(page==='draft'){$('step-lobby').click();return true}
 return true;
};

for(const container of ['player-grid','recommend-list'])$(container).addEventListener('click',e=>{
 const info=e.target.closest('button[data-scout]')?.dataset.scout;if(info){showPlayerScout(info);return}
 const button=e.target.closest('button[data-pick]'),id=button?.dataset.pick;if(id&&!button.disabled&&session&&!expiredDraft(session))action(async()=>{
  const a=session.draft.auction;
  if(a){if(a.stage!=='nominate')throw Error('请先完成当前竞价');session=await api('/api/sessions/'+session.id+'/auction',{type:'nominate',playerId:id,revision:a.revision});}
  else session=await api('/api/sessions/'+session.id+'/pick',{playerId:id,cursor:session.draft.cursor});
  render()
 })
});
$('auction-player').addEventListener('click',e=>{const id=e.target.closest('[data-scout]')?.dataset.scout;if(id)showPlayerScout(id)});
function auctionAction(type,amount){return action(async()=>{
 const a=session?.draft.auction;if(!a||a.stage!=='bid'||expiredDraft(session))return;
 session=await api('/api/sessions/'+session.id+'/auction',{type,...(type==='bid'?{amount}:{}),revision:a.revision});render();
})}
$('auction-form').addEventListener('submit',e=>{e.preventDefault();void auctionAction('bid',Number($('auction-amount').value))});
$('auction-pass').addEventListener('click',()=>void auctionAction('pass'));
$('trade-from').addEventListener('change',()=>{populateTrade();$('trade-confirm').checked=false;});
for(const id of ['trade-offer','trade-request'])$(id).addEventListener('change',()=>{$('trade-confirm').checked=false});
$('trade-form').addEventListener('submit',e=>{
 e.preventDefault();if(!$('trade-confirm').checked)return;
 action(async()=>{
  const from=Number($('trade-from').value),to=1-from,offerId=$('trade-offer').value,requestId=$('trade-request').value;
  if(!offerId||!requestId)throw Error('请选择双方要交换的球员');
  try{session=await api('/api/sessions/'+session.id+'/trade',{from,to,offerId,requestId,confirm:true});render();$('trade-result').textContent='交易完成：'+name(offerId)+' 与 '+name(requestId)+' 已交换。'}catch(e){$('trade-result').textContent='交易未完成：'+e.message;throw e;}
 });
});
$('series-next').addEventListener('click',()=>action(async()=>{if(session?.phase!=='between')return;session=await api('/api/sessions/'+session.id+'/next',{});render()}));
$('retry').addEventListener('click',()=>action(async()=>{session=await api('/api/sessions/'+session.id+'/retry',{});render()}));
$('expansion-start').elements.target.addEventListener('change',updateExpansionCount);
$('expansion-start').addEventListener('submit',e=>{e.preventDefault();const f=e.target.elements,t=f.coach.value;
 action(async()=>{session=await api('/api/sessions/'+session.id+'/expand',{rosterSize:Number(f.target.value),freeCount:Number(f.freeCount.value),seat:{name:f.name.value,type:t.startsWith('llm:')?'llm':t.startsWith('npc-')?'npc':'human',model:t.startsWith('llm:')?t.slice(4):undefined,difficulty:t.startsWith('npc-')?t.slice(4):'normal'}});render()})
});
$('expansion-choice').addEventListener('submit',e=>{e.preventDefault();const p=session.expansion;if(!p)return;const ids=new FormData(e.target).getAll('playerId');action(async()=>{session=await api('/api/sessions/'+session.id+'/expansion-pick',{requestId:p.id,playerIds:ids});render()})});
$('start').addEventListener('click',()=>action(async()=>{session=await api('/api/sessions/'+session.id+'/start',{seed:Number($('seed').value),manual:false});render()}));
$('coach-requests').addEventListener('change',e=>{
 if(e.target.name==='defense')syncDefense(e.target.form);
 if(e.target.name==='lineup'||e.target.name.startsWith('playbook:'))syncPlaybooks(e.target.form);
});
$('coach-requests').addEventListener('click',e=>{
 const clear=e.target.closest('[data-clear-book]');
 if(!clear)return;
 for(const el of clear.closest('[data-playbook]').querySelectorAll('input'))el.checked=false;
 syncPlaybooks(clear.form);
});
$('coach-requests').addEventListener('submit',e=>{e.preventDefault();const form=e.target,req=session.pending.find(x=>x.id===form.dataset.request);if(!req)return;action(async()=>{const f=new FormData(form),p={...req.defaultPlan,lineup:f.getAll('lineup'),pace:Number(f.get('pace')),emphasis:f.get('emphasis'),playFocus:f.get('playFocus'),defense:f.get('defense'),crash:f.get('crash'),handler:f.get('handler')||undefined,timeoutRun:Number(f.get('timeoutRun')),timeoutDeficit:Number(f.get('timeoutDeficit')),timeoutCooldown:Number(f.get('timeoutCooldown')),matchups:Object.fromEntries([...f.entries()].filter(([k,v])=>k.startsWith('matchup:')&&v).map(([k,v])=>[k.slice(8),v])),secondary:f.get('secondary')||undefined,lateFoul:f.has('lateFoul'),reason:'human coach'};
 if(p.defense==='double')p.doubleTarget=f.get('doubleTarget');
 else delete p.doubleTarget;
 p.playerTactics=Object.fromEntries(p.lineup.map(id=>{
  const z={role:f.get('role:'+id)||'balanced',usage:f.get('usage:'+id)||'normal'};
  const target=f.get('target:'+id),book=f.getAll('playbook:'+id);
  if(target)z.attackTarget=target;
  if(book.length)z.playbook=book;
  return [id,z];
 }));
 const key=settingsKey(session,req);
 session=await api('/api/sessions/'+session.id+'/coach',{requestId:req.id,plan:p});
 manualSettings.set(key,{playFocus:p.playFocus,defense:p.defense,doubleTarget:p.doubleTarget,
   playerTactics:{...manualSettings.get(key)?.playerTactics,...p.playerTactics}});
 render()})});
$('coach-requests').addEventListener('click',e=>{const id=e.target.closest('button[data-auto]')?.dataset.auto;if(id)action(async()=>{
 const key=settingsKey(session,session.pending.find(x=>x.id===id));
 session=await api('/api/sessions/'+session.id+'/coach',{requestId:id});manualSettings.delete(key);render();
})});
$('conquest').addEventListener('submit',e=>{e.preventDefault();const p=session.conquest,f=new FormData(e.target);if(!p)return;action(async()=>{let data={requestId:p.id};if(p.stage==='winner'){const c=p.options[Number(f.get('combo'))];data={...data,stealId:c.stealId,releaseId:c.releaseId};}else data.refillId=f.get('refillId');session=await api('/api/sessions/'+session.id+'/conquest',data);render()})});
$('conquest').addEventListener('click',e=>{if(e.target.id==='skip-conquest')action(async()=>{session=await api('/api/sessions/'+session.id+'/conquest',{requestId:session.conquest.id,skip:true});render()})});
$('interview-presets').addEventListener('click',e=>{const q=e.target.closest('button[data-question]')?.dataset.question;if(q){$('interview-question').value=q;$('interview-form').requestSubmit()}});
$('interview-form').addEventListener('submit',async e=>{e.preventDefault();if(!session||$('interview-send').disabled)return;
 const id=session.id; $('interview-send').disabled=true;$('interview-answer').hidden=false;$('interview-answer').textContent='教练正在接受采访……';
 try{const result=await api('/api/sessions/'+id+'/interview',{team:Number($('interview-team').value),question:$('interview-question').value});if(session?.id===id)$('interview-answer').textContent=session.config.seats[result.team].name+'：'+result.answer}
 catch(e){if(session?.id===id)$('interview-answer').textContent='采访失败：'+e.message}finally{$('interview-send').disabled=false}
});
function initHomeHistory(){
 initHistoryUI();
 const trigger=$('history-open');
 if(trigger){
  trigger.className='home-tool history-open-button';
  trigger.innerHTML='<strong>历史战绩</strong><span>查看本机比赛记录</span><span aria-hidden="true">→</span>';
  $('home-history-slot').replaceChildren(trigger);
 }
}
async function refreshCustomCatalog(){
 if(session)throw Error('请先结束当前赛事再刷新球员库');
 const era=$('decade').value;
 catalog=await api('/api/catalog');players=new Map(catalog.players.map(p=>[p.id,p]));initScoutFilters();
 $('database-notice').textContent=catalog.databaseNotice??'';
 $('country-notice').textContent=catalog.countryNotice??'按国籍分池，国际池不限年代。';
 $('decade').replaceChildren(new Option('所有时代',''),...catalog.decades.map(d=>new Option(d+' 年代',d)));
 if([...$('decade').options].some(x=>x.value===era))$('decade').value=era;
 renderSeats();
}
let planBusy=false,planState=null;
async function refreshPlan({models=false}={}){
 if(planBusy)return;planBusy=true;
 const set=(msg)=>$('plan-notice').textContent=msg??'';
 try{
  planState=await api('/api/chatgpt/status');
  if(planState.sharing){try{if(!localStorage.getItem('nba-plan-welcome')&&typeof $('plan-welcome').showModal==='function'){$('plan-welcome').showModal();$('plan-welcome').addEventListener('close',()=>localStorage.setItem('nba-plan-welcome','1'),{once:true})}}catch{/* Private browsers may deny localStorage. */}}
  $('plan-status').textContent=planState.sharing?'使用 ChatGPT 订阅':planState.connected?'已登录 · 未授权额度':'未连接';
  $('plan-account').textContent=planState.email??'';
  set(planState.notice);
  $('plan-signin').textContent=planState.connected?(planState.sharing?'添加 ChatGPT 账户':'重新授权 ChatGPT 账户'):'Continue with ChatGPT';
  $('plan-models').hidden=!planState.sharing;$('plan-signout').hidden=!planState.connected;
  const profiles=(await api('/api/chatgpt/profiles',{})).profiles;
  $('plan-profile-wrap').hidden=profiles.length<2;
  $('plan-profile').replaceChildren(...profiles.map(p=>new Option((p.email??p.label??'账户')+(p.sharing?' · 订阅已授权':''),p.id)));
  if(planState.profileId)$('plan-profile').value=planState.profileId;
  if(models&&planState.sharing){const result=await api('/api/chatgpt/models',{});set(result.models.length?'已加载 '+result.models.length+' 个订阅可用模型。':'未取得可用模型，请检查账户权限。')}
  catalog=await api('/api/catalog');renderSeats();
 }catch(e){set('订阅连接：'+e.message);$('plan-status').textContent='连接待检查';}
 finally{planBusy=false}
}
$('plan-signin').addEventListener('click',async()=>{
 if(planBusy||session)return;planBusy=true;$('plan-signin').disabled=true;
 try{const r=await api('/api/chatgpt/signin',{...(planState?.connected&&!planState?.sharing?{profileId:planState.profileId,reconsent:true}:planState?.sharing?{newProfile:true}:planState?.profileId?{profileId:planState.profileId}:{})});location.assign(r.authorizationUrl)}
 catch(e){$('plan-notice').textContent=e.message;$('plan-signin').disabled=false;planBusy=false}
});
$('plan-models').addEventListener('click',()=>{if(!session)void refreshPlan({models:true})});
$('plan-signout').addEventListener('click',async()=>{if(planBusy||session)return;planBusy=true;try{await api('/api/chatgpt/signout',{});}catch(e){$('plan-notice').textContent=e.message;return;}finally{planBusy=false}await refreshPlan()});
$('plan-profile').addEventListener('change',async()=>{if(planBusy||session)return;planBusy=true;try{await api('/api/chatgpt/select',{profileId:$('plan-profile').value})}catch(e){$('plan-notice').textContent=e.message;return;}finally{planBusy=false}await refreshPlan({models:true})});
try{catalog=await api('/api/catalog');players=new Map(catalog.players.map(p=>[p.id,p]));initScoutFilters();$('database-notice').textContent=catalog.databaseNotice??'';$('country-notice').textContent=catalog.countryNotice??'按国籍分池，国际池不限年代。';for(const d of catalog.decades)$('decade').add(new Option(d+' 年代',d));renderSeats();updateMode();initCustomPlayerUI({api,onCatalogChanged:refreshCustomCatalog,countryNames,canEdit:()=>!session});initHomeHistory();$('home-free').disabled=false;$('home-historical').disabled=false;poll=setInterval(refresh,450);void refreshPlan({models:true});void loadHistorical();}catch(e){notice('未能加载球员库：'+e.message);$('create').disabled=true}

import {gameMvpCard} from './mvp-ui.js';
import {storyRequest} from './story-client.js';
import {mountReplay,hasTracking} from './spatial-court.js';

const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const main=$('story-content'),dialog=$('story-dialog'),route=document.querySelector('.story-route');
const chapters=[
 {id:'farewell',title:'科比告别战',mark:'24',tag:'最后一战',hint:'从开球到终场，让科比拿下至少 60 分并带领湖人获胜，解锁文字彩蛋。'},
 {id:'2011',title:'小牛对热火',mark:'11',tag:'2011 总决赛 · G2',sides:['DAL11','MIA11'],hint:'末节还剩 7 分 14 秒。小牛 73 比 88 落后热火，球权在小牛手中。'},
 {id:'2013',title:'热火对马刺',mark:'13',tag:'2013 总决赛 · G6',sides:['MIA13','SAS13'],hint:'第四节最后 19.4 秒。热火 92 比 95 落后马刺，热火握有球权。'},
 {id:'2016',series:true,title:'骑士对勇士',mark:'16',tag:'2016 总决赛',sides:['CLE','GSW'],hint:'如果勇士打出 3 比 1 的领先，第五场格林停赛，詹姆斯和欧文获得强化。'},
 {id:'2026',series:true,title:'马刺对尼克斯',mark:'26',tag:'2026 总决赛',sides:['SAS','NYK'],hint:'以第四场的 29 分逆转为背景。模拟中马刺领先后传控压力会上升，稳住节奏能帮助降低风险。'}
];
const clubs={LAL:'湖人',UTA:'爵士',CLE:'骑士',GSW:'勇士',SAS:'马刺',NYK:'尼克斯',DAL11:'小牛',MIA11:'热火',MIA13:'热火',SAS13:'马刺'};
const phases={choose:'待选队',live:'进行中',report:'终场战报',champion:'系列赛结束'};
let view=null,chapter=null,busy=false,film=null,speed='8';
const button=(title,action,attrs='')=>'<button type="button" data-act="'+action+'" '+attrs+'>'+esc(title)+'</button>';
const minutes=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const gameClock=s=>s<60?s.toFixed(1)+' 秒':minutes(Math.floor(s));
const takeover=()=>chapter.id==='2011'||chapter.id==='2013';
const period=q=>q>4?'加时 '+(q-4):'第 '+q+' 节';
const scoreText=score=>score.map(esc).join(' : ');
const vs=(teams,score)=>esc(teams[0])+'　'+scoreText(score)+'　'+esc(teams[1]);
function feedback(events=[]){
 return events?.length?'<ul class="story-events">'+events.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':'';
}
function notice(error){
 $('story-error').hidden=!error;
 $('story-error').textContent=error?.message||'';
 if(error)$('story-error').scrollIntoView({block:'nearest'});
}
function season(ch,run){
 const a=run.side,b=ch.sides?.find(id=>id!==a);
 return ch.series&&a&&b?vs([clubs[a],clubs[b]],[run.wins[a],run.wins[b]]):'';
}
function opening(){
 main.innerHTML='<div class="intro-heading"><h2>选择故事</h2><p>选择经典一战，改写历史；或带队争夺总冠军。</p></div>'+[false,true].map(series=>'<section class="story-section"><h3>'+(series?'系列赛':'单场挑战')+'</h3><div class="story-covers">'+chapters.filter(ch=>!!ch.series===series).map(ch=>{
  const slot=view.slots[ch.id],attr='data-chapter="'+ch.id+'"';
  const status=slot?[phases[slot.phase],season(ch,slot)||[clubs[slot.side],slot.score&&scoreText(slot.score)].filter(Boolean).join(' ')].filter(Boolean).join(' · '):ch.series?'七场四胜 · 从 0 比 0 开始':ch.sides?'单场 · 双方可选':'单场 · 60 分与胜利';
  return '<article class="story-cover" data-story="'+ch.id+'"><div class="cover-art" aria-hidden="true">'+$('court-art').innerHTML.replace('XX',ch.mark)+'</div>'+
   '<div class="cover-info"><span class="story-kicker">'+esc(ch.tag)+'</span><h3>'+ch.title+'</h3><p>'+esc(ch.hint)+'</p>'+
   '<div class="cover-status">'+status+'</div><div class="report-tools">'+
   (slot?button(slot.phase==='report'||slot.phase==='champion'?'查看结局 / 继续':'继续故事','resume',attr+' class="primary"')+button('重新开局','restart',attr):button('开始故事　→','new',attr+' class="primary"'))+'</div></div></article>';
 }).join('')+'</div></section>').join('')+'<details class="seed-option"><summary>指定新局种子</summary><input id="story-seed" aria-label="新局种子" type="number" min="1" max="4294967295" step="1" inputmode="numeric" placeholder="留空随机"></details>';
}
function chooseTeam(){
 main.innerHTML='<section class="story-choose"><div class="story-kicker">'+chapter.tag+(chapter.series?'　/　0 : 0':'')+'</div><h2>选择你的球队</h2>'+
  '<p>'+(chapter.series?'七场四胜。选定球队后，本系列赛全程由你跟队。':'关键时刻接手，打到终场。')+'</p>'+
  '<div class="side-picks">'+chapter.sides.map(id=>'<button type="button" data-act="choose" data-side="'+id+'">'+
  '<small>'+id.slice(0,3)+'</small><strong>'+clubs[id]+'</strong><span>加入球队　→</span></button>').join('')+'</div>'+
  '<p class="scenario">'+esc(chapter.hint)+'</p></section>';
}
function score(g){
 return '<div class="report-score"><strong>'+esc(g.teams[0])+'</strong><b>'+scoreText(g.score)+'</b><strong>'+esc(g.teams[1])+'</strong></div>';
}
function quarterScores(g){
 if(!g.quarters?.length)return '';
 return '<div class="story-periods">'+g.quarters.map(q=>'<div><small>'+period(q.quarter)+'</small><b>'+scoreText(q.points)+'</b></div>').join('')+'</div>';
}
function roster(g){
 return '<h3 class="stats-title">技术统计'+(takeover()?' · 仅接手后':'')+'</h3><div class="roster-teams">'+g.players.map((players,i)=>'<section><h3>'+esc(g.teams[i])+'</h3>'+
  '<div class="story-scroll" tabindex="0"><table><thead><tr><th>球员</th><th>体力</th><th>分</th><th>板</th><th>助</th><th>投篮</th><th>犯</th><th>时间</th></tr></thead><tbody>'+
  players.map(p=>'<tr'+(p.id==='Kobe'?' class="star-row"':'')+'><th scope="row">'+esc(p.name)+'</th>'+
    '<td><meter min="0" max="100" low="35" high="65" optimum="100" value="'+esc(p.energy)+'"></meter> '+Math.round(p.energy)+'%</td>'+
    [p.pts,p.reb,p.ast,p.fgm+'/'+p.fga,p.pf,minutes(Math.round(p.seconds))].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+
   '</tbody></table></div></section>').join('')+'</div>';
}
function kobeGoal(g){
 const player=g.players[0].find(p=>p.id==='Kobe');
 if(!player||view.side)return '';
 return '<div class="kobe-goal"><span>科比</span><progress max="60" value="'+Math.min(player.pts,60)+'"></progress><b>'+player.pts+' / 60 分</b></div>';
}
const offenseLabels={roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位进攻',isolation:'持球单打',transition:'转换进攻',auto:'自主选择'};
const defenseLabels={stay:'盯人',help:'协防',drop:'沉退',switch:'换防',switchAll:'全面换防',double:'包夹',hedge:'延误回位',under:'绕下掩护',zone23:'2–3联防',press:'紧逼'};
function coachPanel(plans,g){
 if(!plans?.some(Boolean))return '<p class="match-plan">开赛后由双方教练布置战术。</p>';
 return '<section class="coach-current"><b>双方主教练实际战术</b><div>'+plans.map((p,i)=>p?'<div class="coach-current-plan"><strong>'+esc(g.teams[i])+'</strong><span>进攻 '+esc(offenseLabels[p.playFocus]??p.playFocus)+'</span><span>防守 '+esc(defenseLabels[p.defense]??p.defense)+(p.doubleTarget?' · '+esc(g.names[p.doubleTarget]??p.doubleTarget):'')+'</span><small>'+esc(p.reason??'')+'</small><details><summary>主控 / 阵容</summary><small>'+esc(g.names[p.handler]??p.handler??'自动')+' · '+esc((p.lineup??[]).map(id=>g.names[id]??id).join('、'))+'</small></details></div>':'').join('')+'</div></section>';
}
function objectiveMarkup(g){
 const o=g.objective;if(!o)return '';
 return '<div class="story-objective"><strong>'+esc(o.title)+'</strong><span>'+esc(o.text)+'</span><b>'+esc(o.progress)+'</b>'+(o.success!=null?'<span class="goal-result">'+(o.success?'目标达成':'目标未达成')+'</span>':'')+'</div>';
}
function decision(g){
 const options=g.options??[];
 const preferred=options.find(o=>o.id==='trust')??options[0];
 const timeout=g.canTimeout?'先叫暂停再调整':'当前不可暂停';
 const choices=options.map(o=>'<label class="plan-choice"><input name="choice" type="radio" value="'+esc(o.id)+'" '+(o===preferred?'checked':'')+'><span><b>'+esc(o.label)+'</b><small>'+esc(o.detail)+'</small></span></label>');
 const stage=g.checkpoint==='opening'?'赛前布置':g.checkpoint==='period-break'?'节间调整':g.checkpoint?.startsWith('team-timeout')?'暂停调整':'临场建议';
 return '<div class="story-decision">'+objectiveMarkup(g)+
  '<div class="dugout-head"><h3>'+stage+'</h3>'+button('双方状态','roster')+'</div>'+
  (hasTracking(g.segment)?'<p class="checkpoint">'+period(g.q)+' '+gameClock(g.clock)+' · '+vs(g.teams,g.score)+'</p>':'')+
  kobeGoal(g)+'<p class="match-context">'+esc(g.context)+'</p>'+
  coachPanel(g.coachPlans,g)+feedback(g.events)+
  '<form id="order-form"><fieldset><legend>给主教练一个方向（可不干预）</legend>'+choices.slice(0,3).join('')+
  (choices.length>3?'<details class="story-more-orders"><summary>其他建议 · '+(choices.length-3)+' 项</summary>'+choices.slice(3).join('')+'</details>':'')+
  '</fieldset><label class="story-timeout"><input type="checkbox" name="timeout" id="story-timeout" '+(g.canTimeout?'':'disabled')+'>'+
  timeout+'<span>剩余 '+esc(g.timeoutsLeft)+' 次</span></label>'+
  '<div class="story-submit"><button type="submit" value="next" class="primary" id="story-next">继续比赛　→</button>'+
  '<button type="submit" value="fast" id="story-fast">快进本节</button></div></form></div>';
}
function reportList(){
 return '<div class="report-list">'+view.reports.map(r=>'<article><div><small>'+esc(r.title)+'</small><b>'+vs(r.teams,r.score)+'</b>'+
  (r.kobe!=null?'<small>科比 '+esc(r.kobe)+' 分</small>':'')+(r.mvp?'<small>'+esc(r.mvpScope==='segment'?'接手阶段 MVP':'本场 MVP')+' · '+esc(r.mvp.name)+' · '+esc(r.mvp.points)+' 分</small>':'')+'</div>'+button('回放','replay','data-id="'+r.id+'"')+'</article>').join('')+'</div>';
}
function champion(){
 const winner=chapter.sides.find(code=>view.wins[code]>=4);
 main.innerHTML='<section class="story-choose"><div class="story-kicker">系列赛结束　/　'+(winner===view.side?'你的球队夺冠':'你的球队止步总决赛')+'</div>'+
  '<h2>'+clubs[winner]+'夺冠</h2><p>'+season(chapter,view)+'</p>'+reportList()+
  button('返回故事选择','home','class="primary"')+'</section>';
}

function finale(g){
 const last=view.reports.at(-1),retirement=chapter.id==='farewell';
 const clinched=chapter.series&&chapter.sides.some(id=>view.wins[id]>=4);
 const egg=retirement&&view.easter&&last.won&&last.kobe>=60;
 const actions=chapter.series?button(clinched?'查看系列赛结果':'开始下一场　→','continue','class="primary"'):
  button(retirement?'重试告别战':'重新挑战','retry','class="primary"')+(retirement?'':button('重选球队','restart','data-chapter="'+chapter.id+'"'))+button('故事选择','home');
 return '<section class="story-report"><div class="story-kicker">终场　/　'+(last.won?'胜利':'失利')+'</div>'+
  score(g)+objectiveMarkup(g)+gameMvpCard(last.mvp,{label:last.mvpScope==='segment'?'接手阶段 MVP':'本场 MVP',team:last.mvp?last.teams[last.mvp.side]:''})+quarterScores(g)+kobeGoal(g)+feedback(last.events)+
  (egg?'<aside class="keepsake"><b>隐藏结局 · 最后的灯光</b><p>看台慢慢空了。记分牌上还亮着 '+esc(last.kobe)+' 分。场边的孩子把球衣翻到背面，指着那个 24，久久不肯走。</p></aside>':
   retirement?'<p class="scenario">本场未解锁彩蛋。科比得到至少 60 分且湖人获胜即可解锁。</p>':'')+
  '<div class="report-tools">'+button(takeover()?'接手后回放':'全场回放','replay','data-id="'+last.id+'"')+button('技术统计','roster')+'</div>'+
  '<div class="report-tools story-complete-actions">'+actions+'</div>'+coachPanel(g.coachPlans,g)+'</section>';
}

function show(title,body){
 $('dialog-title').textContent=title;
 $('dialog-content').innerHTML=body;
 if(film?.play.textContent==='暂停')film.play.click();
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
dialog.addEventListener('close',()=>{if(!dialog.open)$('dialog-content').replaceChildren()});
function replayAt(root,g){
 let lastPlan=null;
 const panel=root.id==='story-film'?$('story-live-coaches'):null;
 mountReplay(root,g.segment,{teams:g.teams,name:id=>g.names[id]??id,onRow:row=>{
  if(!panel)return;
  const decision=g.decisions?.findLast(d=>d.quarter<row.q||d.quarter===row.q&&d.clock>=(row.start??row.clock));
  if(decision===lastPlan)return;
  lastPlan=decision;
  panel.innerHTML=coachPanel(decision?.plans,g);
 }});
 const play=root.querySelector('.replay-controls .primary');
 if(!play)return;
 root.querySelector('.replay-title b').textContent=root.id==='story-film'?'本段实况':takeover()?'接手后回放':'全场回放';
 const rate=root.querySelector('select[aria-label="回放速度"]');
 rate.value=speed;
 rate.addEventListener('change',()=>{speed=rate.value});
 return {play,range:root.querySelector('input[type=range]')};
}
function seek(range,value){
 range.value=value;
 range.dispatchEvent(new Event('input'));
}
function remember(){
 if(!film)return;
 try{
  localStorage.setItem('story-film:'+chapter.id,JSON.stringify({key:film.key,pos:film.range.value,
   paused:film.play.textContent!=='暂停',speed}));
 }catch{}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)remember()});
window.addEventListener('pagehide',remember);
function reveal(){
 if(!$('story-turn')?.hidden)return;
 $('story-turn').hidden=false;
 $('story-watching').hidden=true;
 $('story-records').hidden=!view.reports?.length;
 if(chapter.series&&view.phase==='report')route.innerHTML='<span>'+chapter.tag+'</span><b>'+season(chapter,view)+'</b>';
 $('story-turn').innerHTML=view.phase==='report'?finale(view.game):decision(view.game);
 $('story-turn').scrollIntoView({block:'nearest'});
}
function gameScreen(restoring){
 const g=view.game,recorded=hasTracking(g.segment)&&!(restoring&&view.phase==='report');
 main.innerHTML='<div class="game-head"><h2>'+esc(g.title)+'</h2></div><div class="game-layout">'+
  '<section class="story-stage">'+(recorded?'<div id="story-film"></div><div id="story-live-coaches"></div>':
    '<div class="opening-score">'+score(g)+'<p>'+period(g.q)+'　'+gameClock(g.clock)+'</p></div>')+'</section>'+
  '<section id="story-watching" hidden><b>本段实况</b><p>播放结束后可查看战况并做出决定。播放速度不会影响比赛。</p>'+
  button('直接看本段结果','skip')+'</section><section id="story-turn" hidden></section></div>';
 if(!recorded){reveal();return}
 if(view.phase==='report'){
  $('story-records').hidden=true;
  route.innerHTML='<span>'+chapter.tag+'</span><b>'+esc(g.teams[0])+' · 我方</b>';
 }
 $('story-watching').hidden=false;
 const key=JSON.stringify([view.seed,view.revision,view.side,g.title]);
 let cursor;
 if(restoring){
  try{cursor=JSON.parse(localStorage.getItem('story-film:'+chapter.id))}catch{}
  if(cursor?.key!==key)cursor=null;
  if(cursor&&['0.5','1','2','4','8','16'].includes(cursor.speed))speed=cursor.speed;
 }
 const controls=replayAt($('story-film'),g);
 if(!controls){reveal();return}
 const {play,range}=controls;
 const observer=new MutationObserver(()=>{if(play.textContent==='重播')reveal()});
 observer.observe(play,{childList:true,subtree:true,characterData:true});
 film={play,range,observer,key};
 range.addEventListener('input',()=>{if(range.value===range.max)reveal()});
 if(cursor)seek(range,cursor.pos);
 if(!cursor?.paused&&range.value!==range.max)play.click();
}
function render(restoring){
 film?.observer.disconnect();
 film=null;
 dialog.close();
 window.scrollTo(0,0);
 const intro=view.phase==='intro';
 document.body.classList.toggle('story-in-match',view.phase==='live'||view.phase==='report');
 $('story-restart').hidden=intro;
 $('story-records').hidden=!view.reports?.length||view.phase==='champion';
 $('story-save').textContent=intro?'本机游戏模拟 · 各篇章进度独立保存':'已自动保存 · 种子 '+view.seed;
 route.hidden=intro;
 if(intro){opening();return}
 route.innerHTML='<span>'+chapter.tag+'</span><b>'+ (season(chapter,view)||esc(clubs[view.side]??chapter.title))+'</b>';
 if(view.phase==='choose')chooseTeam();
 else if(view.phase==='champion')champion();
 else gameScreen(restoring);
}
async function send(type,extra={},id=chapter?.id){
 if(busy)return;
 busy=true;notice(null);
 const args={type,...(id?{chapter:id}:{}),...extra};
 if(!['load','start','replay'].includes(type))args.revision=view.revision;
 const stamp=$('story-save');
 const was=stamp.textContent;
 stamp.textContent='正在处理…';
 main.setAttribute('aria-busy','true');
 try{
  const reply=await storyRequest(args);
  if(type==='replay'){
   const g=reply.game;
   stamp.textContent=was;
   show(g.title,'<div id="record-film"></div>'+feedback(g.events)+quarterScores(g)+roster(g));
   replayAt($('record-film'),g)?.play.click();
   return;
  }
  chapter=chapters.find(ch=>ch.id===(reply.chapter??id));
  view=reply;
  render(type==='load');
 }catch(error){
  stamp.textContent=was;dialog.close();notice(error);
  if(!view)main.innerHTML=button('重新读取','home');
  else if(type!=='replay')stamp.textContent='未能确认保存，请返回故事选择重新读取。';
 }finally{main.removeAttribute('aria-busy');busy=false}
}
function start(id){
 const field=$('story-seed');
 if(field&&!field.checkValidity()){
  field.closest('details').open=true;
  field.reportValidity();
  return;
 }
 const seed=field?.value?Number(field.value):null;
 void send('start',seed?{seed}:{},id);
}
document.addEventListener('submit',event=>{
 if(event.target.id!=='order-form')return;
 event.preventDefault();
 const data=new FormData(event.target);
 void send('advance',{choice:data.get('choice')||'trust',timeout:data.has('timeout'),fast:event.submitter?.value==='fast'});
});
document.addEventListener('click',event=>{
 const el=event.target.closest('[data-act]');
 if(!el)return;
 const {act,chapter:id,side}=el.dataset;
 if(act==='close'){dialog.close();return}
 if(busy)return;
 if(act==='home'){remember();void send('load',{},null)}
 if(act==='resume')void send('load',{},id);
 if(act==='new')start(id);
 if(act==='restart'){
  const title=chapters.find(ch=>ch.id===id).title;
  show('重新开始 · '+title,'<p>当前故事的进度将被新开局覆盖，其他故事不受影响。</p><div class="report-tools">'+
   button('取消','close')+button('确认重开','new','class="primary" data-chapter="'+id+'"')+'</div>');
 }
 if(act==='choose')void send('choose',{side});
 if(act==='retry'||act==='continue')void send(act);
 if(act==='skip'&&film)seek(film.range,film.range.max);
 if(act==='roster')show('双方阵容与体力',score(view.game)+quarterScores(view.game)+coachPanel(view.game.coachPlans,view.game)+roster(view.game));
 if(act==='records')show('本篇战报',reportList());
 if(act==='replay')void send('replay',{id:Number(el.dataset.id)});
});
window.arenaPageBack=()=>{if(dialog.open){dialog.close();return true}if(busy)return true;if(view&&view.phase!=='intro'){remember();void send('load',{},null);return true}return false;};
await send('load');

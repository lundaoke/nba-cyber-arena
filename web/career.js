import {gameMvpCard} from './mvp-ui.js';
import {careerRequest} from './career-client.js';
import {mountReplay} from './spatial-court.js';
import {illustration,normalizeAppearance,APPEARANCE_OPTIONS} from './avatar-ui.js';

const $=id=>document.getElementById(id);
const ledger=$('ledger'),stage=$('career-stage'),status=$('career-status'),dialog=$('career-dialog');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const phases={contract:'签约窗口',event:'生涯抉择',training:'赛季准备',match:'关键比赛',recap:'赛季回顾',retired:'退役之夜'};
const skills={rim:'篮下终结',mid:'中距离',three:'三分',post:'低位',pass:'传球',handle:'控球',perimeter:'外线防守',rimDefense:'护筐',reb:'篮板',stam:'耐力',recovery:'恢复'};
const season=end=>(end-1)+'–'+String(end).slice(-2);
const number=x=>Number.isFinite(x)?Number(x.toFixed(1)).toLocaleString('zh-CN'):'—';
const money=x=>Number.isFinite(x)?'$'+Number(x.toFixed(2)).toLocaleString('zh-CN')+'M':'—';
const stat=(key,n)=>'<div><small>'+key+'</small><b>'+n+'</b></div>';
const action=(id,label,cls='')=>'<button type="button" data-act="'+id+'" class="'+cls+'">'+label+'</button>';
const badge=text=>'<span class="patch">'+esc(text)+'</span>';
let view=null,busy=false;

// A fictional staff portrait is stable within a save. The named player is
// represented by the jersey only, never by a generated face.
function staff(id){
 const key=view.seed+'/staff/'+id;
 const variant=Array.from(key).reduce((n,c)=>(Math.imul(n,31)+c.codePointAt(0))>>>0,0);
 const palettes=[['#294744','#bfede5'],['#413454','#d6c4f1'],['#623039','#ffe2a9'],['#203755','#91bcdb'],['#594228','#f5ce7d']];
 const [base,trim]=palettes[variant%palettes.length];
 const looks=normalizeAppearance(key,{jerseyColor:base,trimColor:trim,
  hairStyle:APPEARANCE_OPTIONS.hairStyle[(variant>>>4)%APPEARANCE_OPTIONS.hairStyle.length]});
 // Add career-only fabric motifs and accessories to the generic illustration.
 const patterns=['M2 19L19 2M2 29L29 2M20 46L46 20M30 46L46 30',
   'M2 8H46M2 17H46M2 26H46M2 35H46','M4 36L24 5L44 36ZM7 13L24 40L41 13Z',
   'M6 4V44M11 4V44M37 4V44M42 4V44'];
 const background='<rect width="48" height="48" rx="5" fill="'+base+'"/><path d="'+patterns[(variant>>>7)%patterns.length]+'" fill="none" stroke="'+trim+'" stroke-width="2.5" opacity=".31"/>';
 const accessories=[
  '<path d="M14 39L21 46M34 39L27 46" fill="none" stroke="'+trim+'" stroke-width="2.3"/>',
  '<path d="M11 20Q10 3 24 3Q38 3 37 20" stroke="#22262d" stroke-width="3" fill="none"/><path d="M10 20V26M38 20V26" stroke="'+trim+'" stroke-linecap="round" stroke-width="4"/>',
  '<path d="M12 30L12 35M36 30L36 35" stroke="#ffd17b" stroke-width="2.5" stroke-linecap="round"/>',
  '<path d="M15 38L24 45L33 38" fill="none" stroke="#e8c97c" stroke-width="1.8"/><circle cx="24" cy="45" r="2.5" fill="#ffe2a1"/>'
 ];
 const accessory=looks.accessory==='none'?accessories[(variant>>>12)%accessories.length]:accessories[0];
 const portrait=illustration(key,looks).replace(/<rect[^>]*\/>/,background).replace('</svg>',accessory+'</svg>');
 return '<span class="staff" aria-hidden="true">'+portrait+'</span>';
}
function seedForm(again=false){
 return '<form id="career-start"><details class="seed"><summary>指定生涯种子</summary>'+
  '<label>随机种子<input id="career-seed" name="seed" type="number" inputmode="numeric" min="1" max="4294967295" step="1" placeholder="留空随机"></label></details>'+
  '<button type="submit" class="primary">'+(again?'确认覆盖并重新开始':'穿上球衣　→')+'</button></form>';
}
function opening(){
 return '<article class="rookie">'+$('jersey-template').innerHTML+'<div class="rookie-copy">'+
  '<div class="kicker">2003　/　新秀赛季</div><h2>勒布朗<span>·</span>詹姆斯</h2>'+
  '<p>一件 23 号球衣，一份新秀合同。从克利夫兰出发，用 23 个赛季写下自己的职业生涯。</p>'+
  '<ol class="rookie-steps"><li>谈下下一份合同</li><li>安排训练和商演</li><li>决定关键比赛怎么打</li></ol>'+
  seedForm()+'</div></article><p class="footnote">这是模拟生涯。薪资与能力为游戏估计，选择会改变后面的故事。</p>';
}
function seasonTrack(){
 const segments=Array.from({length:23},(_,i)=>{
  const item=view.history.find(r=>r.yearEnd===2004+i);
  const cls=item?.champion?'champ':item?'past':view.yearEnd===i+2004?'now':'';
  return '<i class="'+cls+'" aria-hidden="true"></i>';
 });
 return '<div class="year-track" aria-label="已完成 '+view.history.length+' 个赛季，夺冠 '+view.titles+' 次">'+segments.join('')+'</div>';
}
function contract(){
 const c=view.growth.contract;
 if(!c)return '暂无合同';
 const term=c.until<view.yearEnd?'上份合同已到期':c.until+' 年到期';
 return esc(view.teams[c.club]??c.club)+' · 年薪 '+money(c.annual)+' · '+esc(term);
}
function playerCard(){
 const g=view.growth,year=view.yearEnd;
 const shirt=view.roster?.find(p=>p.id==='LeBron')?.no??23;
 return '<div class="season-head"><div class="identity"><button class="shirt-button" data-act="radar" aria-label="查看能力雷达图">'+badge(shirt)+'</button><div><small>第 '+(year-2003)+' / 23 季　·　'+season(year)+'</small>'+
  '<h2>'+esc(view.clubName)+' <span>'+esc(view.age)+' 岁</span></h2></div></div>'+
  '<div class="energy"><b>'+number(g.energy)+'%</b><meter min="0" max="100" value="'+esc(g.energy)+'" low="38" high="65" optimum="100" aria-label="体力"></meter><small>体力</small></div></div>'+
  seasonTrack()+'<div class="facts">'+stat('训练预算',number(g.budget))+stat('声望',number(g.fame))+stat('生涯收入',money(g.cash))+stat('总冠军',view.titles)+'</div>'+
  '<div class="ledger-nav">'+action('skills','能力')+action('roster','阵容')+action('history','履历')+action('honors','荣誉')+'</div>';
}
function radar(g){
 const axes=Object.keys(skills),center=190,rad=122;
 const initial=view.startSkills??g.skills;
 const max=10*Math.ceil(Math.max(100,...Object.values(initial),...Object.values(g.skills))/10);
 const point=(i,r)=>[center+Math.sin(i*2*Math.PI/axes.length)*r,center-Math.cos(i*2*Math.PI/axes.length)*r]
  .map(n=>Number(n.toFixed(2)));
 const shape=val=>axes.map((key,i)=>point(i,rad*val(key)/max).join(',')).join(' ');
 const chart=['篮下','中投','三分','背身','传球','控球','外防','护筐','篮板','耐力','恢复'];
 const grid=[.2,.4,.6,.8,1].map(n=>'<polygon points="'+shape(()=>n*max)+'"/>').join('');
 const spokes=axes.map((key,i)=>{const [x,y]=point(i,rad);return '<line x1="190" y1="190" x2="'+x+'" y2="'+y+'"/>'}).join('');
 const labels=axes.map((key,i)=>{
  const [x,y]=point(i,158),[a,b]=point(i,rad*g.skills[key]/max);
  return '<circle fill="#ffd38a" cx="'+a+'" cy="'+b+'" r="3.5"/>'+
   '<text x="'+x+'" y="'+(y-2)+'">'+chart[i]+'</text>'+
   '<text class="mark" x="'+x+'" y="'+(y+16)+'">'+number(g.skills[key])+'</text>';
 }).join('');
 return '<div class="radar-key"><b>当前能力</b><span>赛季初</span></div>'+
  '<svg class="skill-radar" role="img" aria-label="球员十一项能力与赛季初比较，详细数据见下表" viewBox="0 0 380 380">'+
  '<g fill="none" stroke="#534a3c">'+grid+spokes+'</g>'+
  '<polygon points="'+shape(k=>initial[k])+'" fill="#69d4c414" stroke="#71d6c6" stroke-width="2" stroke-dasharray="6 4"/>'+
  '<polygon points="'+shape(k=>g.skills[k])+'" fill="#f3a84345" stroke="#ffcb76" stroke-width="2.5"/>'+labels+'</svg>';
}
function progressSummary(start,end){
 if(!start||!end)return '';
 const changed=Object.entries(skills).filter(([k])=>start[k]!==end[k]).map(([k,label])=>
  label+' '+number(start[k])+' → '+number(end[k]));
 return changed.length?'<p class="career-note">本季成长　'+changed.join('　')+'</p>':'';
}
function abilities(){
 const g=view.growth;
 return radar(g)+progressSummary(view.startSkills,g.skills)+'<p class="muted">赛季初 → 当前能力 · 100 以上仍可突破，实战收益递减</p><div class="ability-list">'+Object.entries(skills).map(([key,label])=>{
  const now=g.skills[key],start=view.startSkills?.[key]??now;
  return '<div><span>'+label+'</span><meter min="0" max="'+Math.max(100,start,now)+'" value="'+esc(now)+'" aria-label="'+label+'"></meter><b>'+number(start)+' → '+number(now)+'</b></div>';
 }).join('')+'</div>';
}
function roster(){
 const positions={控卫:'PG',分卫:'SG',小前:'SF',大前:'PF',中锋:'C'};
 return '<p class="muted">'+esc(view.clubName)+' · '+season(view.yearEnd)+' 赛季<br>未记录号码时显示主位置。</p><div class="teammates">'+view.roster.map(p=>{
  const label=p.no==null||p.no==='—'?positions[p.pos.split(' / ')[0]]:p.no;
  return '<article>'+(p.fictional===true?staff('teammate/'+p.id):badge(label))+'<div><b>'+esc(p.name)+'</b><small>'+esc(p.pos)+'</small></div></article>';
 }).join('')+'</div>';
}
function averages(row){
 return ['得分 '+number(row.pts),'篮板 '+number(row.reb),'助攻 '+number(row.ast)].join('　');
}
function history(){
 const rows=[...view.history].reverse();
 return '<p class="muted">场均数据按每季精选常规赛统计。薪资单位为百万美元。</p><div class="timeline">'+
  (rows.length?rows.map(row=>'<article><div class="year">'+season(row.yearEnd)+'</div><div><h3>'+esc(row.team)+
   (row.champion?' <span class="winner">★ 总冠军</span>':'')+'</h3><p>'+averages(row)+'</p><small>'+money(row.salary)+(row.opponent?'　对阵 '+esc(row.opponent):'')+
   '</small><p class="muted">'+esc(row.ending)+(row.rank?' · 分区第 '+row.rank+' · '+row.wins+' 胜 '+row.losses+' 负':'')+'</p>'+progressSummary(row.startSkills,row.skills)+
   (row.games?.length?'<details class="career-games"><summary>关键比赛 · '+row.games.length+' 场</summary>'+row.games.map(game=>
     '<div><b>'+esc(game.title)+' · '+(game.won?'胜':'负')+'</b><p>'+esc(game.teams[0])+' '+esc(game.score.join(' : '))+' '+esc(game.teams[1])+'</p><small>'+averages(game)+'</small>'+filmButton(game)+'</div>').join('')+'</details>':'')+
   '</div></article>').join(''):'<p class="empty">首个赛季结束后，这里会留下你的第一份成绩单。</p>')+'</div>';
}
function honors(){
 const rings=view.history.filter(r=>r.champion);
 return '<div class="honors"><div class="kicker">我的冠军履历</div><b>'+view.titles+'</b><span> 次总冠军</span><div class="ring-list">'+
  (rings.length?rings.map(r=>'<span>★ '+esc(r.yearEnd)+'　'+esc(r.team)+'</span>').join(''):'<small>还在追逐第一枚戒指。</small>')+'</div></div>';
}
function log(){
 return view.log?.length?'<details class="season-log"><summary>生涯日志 · '+view.log.length+'</summary><ol>'+
  [...view.log].reverse().map(line=>'<li>'+esc(line)+'</li>').join('')+'</ol></details>':'';
}
function lastGame(game){
 if(!game)return '';
 return '<section class="last-game"><small>上一场 · '+esc(game.title)+'</small><div class="score"><span>'+esc(game.teams[0])+'</span>'+
  '<strong>'+esc(game.score.join(' : '))+'</strong><span>'+esc(game.teams[1])+'</span></div>'+
  '<div class="line">'+stat('我得了',number(game.pts)+' 分')+stat('篮板',number(game.reb))+stat('助攻',number(game.ast))+stat('分钟',number(game.minutes))+'</div>'+gameMvpCard(game.mvp,{team:game.mvp?game.teams[game.mvp.side]:''})+filmButton(game)+'</section>';
}
function filmButton(game){
 return game.filmId?'<button type="button" data-act="film" data-id="'+esc(game.filmId)+'">查看比赛画面</button>':'';
}
function leaguePanel(){
 const r=view.regular;
 const schedule=view.fixtures.map((team,i)=>{
  const g=r.playedGames[i];
  return '<article><b>G'+(i+1)+'　'+esc(view.teams[team])+'</b><span>'+
   (g?esc(g.score.join(' : '))+'　'+(g.won?'胜':'负'):i===r.played?'下一场':'未赛')+'</span>'+
   (g?filmButton(g):'')+'</article>';
 }).join('');
 const rankings=r.standings.map((table,n)=>'<h3>'+(n?'西部':'东部')+'</h3>'+
  table.map((x,i)=>'<article class="'+(x.code===view.club?'home-club':'')+'"><b>'+(i+1)+'　'+esc(view.teams[x.code])+'</b>'+
   '<span>'+x.wins+' 胜 '+x.losses+' 负　净分 '+x.diff+'</span></article>'+
   (i===7?'<div class="cutoff">季后赛分界线</div>':'')).join('')).join('');
 return '<p>分区前八晋级，同胜场按净胜分排序。同分时按赛季种子抽签。</p><div class="season-list">'+schedule+rankings+'</div>';
}
function bracketPanel(){
 const b=view.bracket;
 return (b.champion?'<h3>总冠军 · '+esc(view.teams[b.champion])+'</h3>':'')+
  '<div class="season-list">'+b.rounds.map((pairs,index)=>'<h3>'+['首轮','分区半决赛','分区决赛','总决赛'][index]+'</h3>'+
   pairs.map((p,i)=>'<details><summary class="'+(p.teams.includes(view.club)?'home-club':'')+'">'+
    (index===3?'':i<pairs.length/2?'东 · ':'西 · ')+esc(view.teams[p.teams[0]])+'　'+p.wins.join(' : ')+'　'+
    esc(view.teams[p.teams[1]])+'</summary>'+p.games.map((score,j)=>'<p>G'+(j+1)+'　'+score.join(' : ')+'</p>').join('')+
    (!p.games.length?'尚未开始':'')+'</details>').join('')).join('')+'</div>';
}
function film(data){
 modal(data.title,'<div id="career-film"></div><div class="final-actions">'+action('close','查看战报','primary')+'</div>');
 const board=$('career-film');
 mountReplay(board,data,{teams:data.teams,name:id=>data.names[id]??id});
 const speed=board.querySelector('[aria-label="回放速度"]');
 if(speed)speed.value='8';
 board.querySelector('.replay-controls .primary')?.click();
}
// Menu transitions are local. Only the original option IDs reach the worker.
function choicePages(){
 const {options,phase,teams,club}=view;
 const pages=new Map(),byId=new Map(options.map(o=>[o.id,o]));
 const rows=(...ids)=>ids.map(id=>byId.get(id)).filter(Boolean);
 function group(menu,label,items,detail,person){
  const page={menu,label,items,person,detail:detail??items.map(o=>o.label).join(' · '),
   ids:items.flatMap(o=>o.ids??[o.id])};
  for(const item of items)if(item.menu)item.parent=menu;
  pages.set(menu,page);
  return page;
 }
 let root=options;
 if(phase==='training'){
  const drills=[
   group('shoot','投篮与终结',rows('rim','mid','three')),
   group('handle','持球与背身',rows('coach','post')),
   group('fitness','防守与体能',rows('defense','conditioning'))
  ];
  root=[
   group('train','训练',drills,'选择投篮、持球或防守等专项训练。','coach'),
   group('business','商演',rows('commercial'),byId.get('commercial')?.detail,'commercial'),
   group('rest','恢复',rows('recover','rest','ready'),view.postSeasonAction?'恢复专项、休整养护，或结束本季。':'提升恢复与耐力、休整养护，或直接进入比赛。')
  ];
 }else if(phase==='contract'&&options.length>3){
  root=[...new Set(options.map(o=>o.id.split('-')[0]))].map(code=>{
   const deals=options.filter(o=>o.id.startsWith(code+'-'));
   return group(code,teams[code],deals,(code===club?'留队续约':'转会签约')+' · 查看 '+deals.length+' 份报价');
  });
 }else if(phase==='event'&&options.length>3){
  root=[...rows('practice','team'),group('offcourt','场外安排',rows('press','ease'))];
 }else if(phase==='match'&&options.length>3){
  root=[...rows('score','create'),group('load','防守与负荷',rows('defend','conserve'))];
 }
 group('root','我的选择',root);
 return pages;
}
function choices(menu='root'){
 const page=choicePages().get(menu);
 const up=page.parent?'<div class="choice-trail"><button type="button" data-act="career-menu" data-menu="'+esc(page.parent)+'">← 返回</button><b>'+esc(page.label)+'</b></div>':'';
 return '<section class="career-options" aria-label="'+esc(page.label)+'" data-page="'+esc(menu)+'" tabindex="-1">'+up+page.items.map((o,i)=>{
  const person=o.person??(view.phase==='training'&&/训练师|教练|商演/.test(o.label)?o.id:null);
  const cost=Number.isFinite(o.cost)&&o.cost>0?' · '+number(o.cost)+' 点':'';
  const attrs=o.menu?'data-act="career-menu" data-menu="'+esc(o.menu)+'" data-for="'+esc(o.ids.join(' '))+'"':'data-act="choose" data-id="'+esc(o.id)+'"';
  return '<button type="button" class="decision" '+attrs+(o.disabled?' disabled':'')+'>'+
    (person?staff(person):'<span class="ordinal">'+String(i+1).padStart(2,'0')+'</span>')+
    '<span class="decision-copy"><b>'+esc(o.label)+cost+'</b><small>'+esc(o.detail)+'</small></span>'+
    '<span class="arrow" aria-hidden="true">'+(o.disabled?'—':o.menu?'›':'→')+'</span></button>';
 }).join('')+'</section>';
}
function showChoicePage(menu){
 const current=stage.querySelector('.career-options');
 if(!current||busy)return false;
 current.outerHTML=choices(menu);
 const panel=stage.querySelector('.career-options');
 panel.focus({preventScroll:true});
 panel.scrollIntoView({block:'nearest'});
 return true;
}
// Reveal a leaf without committing it, including unavailable actions.
export function navigateTo(id){
 if(!view?.options?.length||busy)return false;
 const page=[...choicePages().values()].find(p=>p.items.some(item=>item.id===id));
 return !!page&&showChoicePage(page.menu);
}
function summary(){
 const {phase,opponent,series,actionsLeft,history:rows}=view;
 const recent=rows.at(-1);
 const lineup=phase==='match'&&opponent?'<div class="versus"><strong>'+esc(view.clubName)+'</strong><b>'+
   (series?esc(series.join(' : ')):'VS')+'</b><strong>'+esc(opponent)+'</strong></div>':'';
 const recap=phase==='recap'&&recent?'<p class="recap-stats">常规赛场均 · '+averages(recent)+'</p>':'';
 return '<section class="career-situation"><div class="heading"><span class="kicker">'+esc(phases[phase])+'</span>'+
  (phase==='training'?'<span>剩余 '+esc(actionsLeft)+' 次安排</span>':'')+'</div>'+
  '<h2>'+esc(view.title)+'</h2><p>'+esc(view.description)+'</p>'+lineup+recap+
  (view.note?'<p class="career-note">'+esc(view.note)+'</p>':'')+
  (view.regular?'<div class="league-tools">'+action('league',view.regular.wins+' 胜 '+view.regular.losses+' 负 · 赛程与排名')+(view.bracket?action('bracket','季后赛对阵'):'')+'</div>':'')+
  (['match','training','recap'].includes(phase)?lastGame(view.last):'')+
  '<small class="contract-line">'+contract()+'</small></section>';
}
function retired(){
 return '<article class="retired"><div class="kicker">最后一季　/　'+season(view.yearEnd)+'</div><h2>'+esc(view.title)+'</h2>'+
  '<p>'+esc(view.description)+'</p>'+honors()+
  '<div class="final-actions">'+action('history','回顾生涯','primary')+action('restart','重新开局')+'</div></article>';
}
function display(){
 const intro=view.phase==='intro';
 dialog.close();
 stage.dataset.phase=view.phase;
 ledger.hidden=intro;
 ledger.innerHTML=intro?'':playerCard();
 stage.innerHTML=intro?opening():(view.phase==='retired'?retired():
  '<div class="career-turn">'+summary()+choices()+'</div>')+log();
 status.textContent='';status.hidden=true;
 window.scrollTo(0,0);
}
function modal(title,html){
 $('career-title').textContent=title;
 $('career-detail').innerHTML=html;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
function savePanel(){
 const active=view&&view.phase!=='intro';
 return '<p class="muted">'+(active?'本机进度 · 种子 '+esc(view.seed):'还没有生涯存档。')+'</p>'+
  (active?'<h3>'+season(view.yearEnd)+' · '+esc(view.clubName)+'</h3><p>'+esc(view.title)+'</p>':'')+
  '<div class="final-actions">'+action('load','重新读取进度')+(active?action('restart','重新开局'):'')+'</div>';
}
let feedbackTimer;
function showChange(before,id){
 const el=$('career-feedback'),old=before.growth,g=view.growth;
 const selected=before.options?.find(o=>o.id===id);
 const moves=[];
 function delta(label,from,to,currency=false){
  const d=Math.round((to-from)*100)/100;
  if(!d||!Number.isFinite(d))return;
  moves.push('<span class="'+(d<0?'cost':'gain')+'">'+label+' '+(d>0?'+':'−')+
   (currency?money(Math.abs(d)):number(Math.abs(d)))+'</span>');
 }
 for(const [k,label] of Object.entries(skills))delta(label,old.skills[k],g.skills[k]);
 delta('预算',old.budget,g.budget);delta('声望',old.fame,g.fame);delta('收入',old.cash,g.cash,true);
 const game=before.phase==='match'?view.last:null;
 const title=game?(game.won?'取胜':'失利')+' · '+game.score.join(' : ')+'　'+game.pts+' 分 '+game.reb+' 篮板 '+game.ast+' 助攻':
   selected?.label??'已选择';
 el.innerHTML='<b>'+esc(title)+'</b>'+moves.join('');
 el.hidden=false;
 clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{el.hidden=true},2700);
}
async function request(type,extra={}){
 if(busy)return;
 busy=true;
 const warning=$('career-error');
 warning.hidden=true;
 $('career-feedback').hidden=true;
 status.hidden=false;
 status.textContent=type==='choose'&&view.phase==='match'?'正在模拟比赛…':'正在读取生涯…';
 $('career').setAttribute('aria-busy','true');
 try{
  const payload={type,...extra};
  if(type==='choose')payload.revision=view.revision;
  const before=view;
  const reply=await careerRequest(payload);
  if(type==='film'){status.hidden=true;film(reply);return}
  const {film:recording,...snapshot}=reply;
  view=snapshot;
  display();
  if(recording)film(recording);
  else if(type==='choose')showChange(before,extra.id);
 }catch(e){
  dialog.close();warning.textContent=e.message||'生涯读取失败，请重试。';
  warning.hidden=false;status.textContent='请从存档面板重新读取进度。';
  if(!view)stage.innerHTML=action('load','重新读取');
  warning.scrollIntoView({block:'nearest'});
 }finally{busy=false;$('career').removeAttribute('aria-busy')}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-act]');
 if(!button||busy)return;
 switch(button.dataset.act){
  case 'film':return request('film',{id:button.dataset.id});
  case 'league':return modal('常规赛 · 赛程与排名',leaguePanel());
  case 'bracket':return modal('季后赛 · 七场四胜',bracketPanel());
  case 'saves':return modal('本机存档',savePanel());
  case 'close':return dialog.close();
  case 'load':return request('load');
  case 'restart':return modal('重新开局','<p>新生涯会覆盖本机现有的球员进度和履历，无法撤销。</p>'+seedForm(true));
  case 'radar':
  case 'skills':return modal('我的能力',abilities());
  case 'roster':return modal('球队阵容',roster());
  case 'history':return modal('生涯履历',history());
  case 'honors':return modal('荣誉室',honors());
  case 'career-menu':return showChoicePage(button.dataset.menu);
  case 'choose':return request('choose',{id:button.dataset.id});
 }
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='career-start')return;
 e.preventDefault();
 const seed=$('career-seed').value;
 void request('start',seed?{seed:Number(seed)}:{});
});
window.arenaPageBack=()=>{if(busy)return true;const parent=stage.querySelector('.choice-trail [data-menu]');if(parent){parent.click();return true}return false;};
await request('load');

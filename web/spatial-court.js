// spatial v1 records metres in a fixed 28.65 × 15.24 coordinate system.
// The renderer reads the simulation. It never chooses a route, outcome or position.
const plays={auto:'自动',balanced:'均衡',roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打',transition:'快攻'};
const defenses={stay:'盯防',help:'协防',drop:'沉退',switch:'挡拆换防',switchAll:'无限换防',double:'包夹',hedge:'延误回位',under:'绕下',zone23:'2–3 联防',press:'全场紧逼'};
const phases={advance:'推进',set:'落位',initiate:'发起',screen:'掩护',read:'观察',postUp:'背身处理',gather:'收球迈步',drive:'突破',pass:'传球',shoot:'投篮',rebound:'篮板',freeThrow:'罚球',dead:'死球'};
const insideChoices={post:'背打',finish:'直接终结',pass:'分球',drive:'突破'};
const coverages={single:'单防',help:'协防',double:'包夹',open:'空位'};
const calls={...phases,...plays,...defenses,clear:'离开禁区',sprint:'冲刺',space:'拉开',isolate:'单打',receive:'接应',
  seal:'卡位要球',deny:'绕前防守',backdown:'背身推进',hub:'内线策应',protect:'护球观察',power:'迈步终结',
  zone:'联防',close:'扑防',trail:'追防',guard:'盯人',rotate:'轮转',trap:'夹击',crash:'冲抢',pursue:'追球',retreat:'回防',boxOut:'卡位',idle:'待命',
  call:'发起战术',cut:'空切',catch:'接球',release:'出手',rim:'触筐',whistle:'响哨',
  to:'失误',orb:'前场篮板',drb:'后场篮板',buzzer:'节末',timeout:'暂停',foul:'犯规',offfoul:'进攻犯规',technical:'技术犯规',violation:'违例',sub:'换人'};
const label=(map,key)=>Object.hasOwn(map,key)?map[key]:key;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const period=q=>q>4?'OT'+(q-4):'Q'+q;
const clock=seconds=>{
  if(!Number.isFinite(seconds))return '—';
  const n=Math.ceil(Math.max(0,seconds));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
};
const speeds=[.5,1,2,4,8,16];
const flights={loose:'争球',pass:'传球中',shot:'投篮飞行',ft:'罚球',return:'交还罚球人',inbound:'发球',dead:'死球'};
const scale=40;
// Use real separation at the sampled time. Leave room for both outlines,
// and keep a minimum disk for the number during contact. No position
// offsets or dependence on the previous paint (a seek gives the same view).
export function markerRadii(players){
  const radii=players.map(()=>25);
  for(let i=0;i<players.length;i++)for(let j=0;j<i;j++){
    const a=players[i],b=players[j];
    const room=Math.max(11,(scale*Math.hypot(a.x-b.x,a.y-b.y)-3)/2);
    radii[i]=Math.min(radii[i],room);
    radii[j]=Math.min(radii[j],room);
  }
  return radii;
}
const timelineCache=new WeakMap();
const mix=(a,b,k)=>a+(b-a)*k;
function timeline(track){
  if(!track||track.v!==1||!track.frames?.length)return null;
  if(timelineCache.has(track))return timelineCache.get(track);
  let ids=track.ids,last=-Infinity;
  const frames=track.frames,lines=[];
  for(const f of frames){
    if(!Array.isArray(f)||f.length<101||!Number.isFinite(f[0])||f[0]<last)return null;
    if(f[101]!=null)ids=f[101];
    if(!Array.isArray(ids)||ids.length!==10)return null;
    lines.push(ids);
    last=f[0];
  }
  const trackIndex={frames,lines,first:frames[0][0],last};
  timelineCache.set(track,trackIndex);
  return trackIndex;
}
// The final frame stays visible for a moment, including on a one-tick dead ball.
export function durationMs(entry,spatial){
  const data=spatial&&timeline(entry.spatial);
  if(data)return Math.max(80,(data.last-data.first)*100+80);
  return entry.lineup?1450:850;
}
export function sampleCourt(track,elapsed){
  const data=timeline(track);
  if(!data)return null;
  const {frames,lines,last,first}=data;
  const tick=clamp(first+elapsed/100,first,last);
  let lo=0,hi=frames.length;
  while(hi-lo>1){
    const m=(lo+hi)>>1;
    if(frames[m][0]<=tick)lo=m;
    else hi=m;
  }
  const a=frames[lo],b=frames[hi]??a,ids=lines[lo];
  const k=a===b?0:(tick-a[0])/(b[0]-a[0]);
  const read=i=>k?mix(a[i],b[i],k):a[i];
  const players=ids.map((id,index)=>{
    const j=11+index*9;
    // Freeze a substituted slot until the new ID takes effect. Other players and the clock continue.
    const value=ids[index]===lines[hi]?.[index]?read:i=>a[i];
    return {id,x:value(j),y:value(j+1),vx:value(j+2),vy:value(j+3),angle:a[j+4],
      targetX:a[j+5],targetY:a[j+6],action:a[j+7],energy:value(j+8)};
  });
  const ball={x:read(5),y:read(6),z:read(7),kind:a[10]};
  if(![...players,ball].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return null;
  // A shot clock reset and a score change take effect on their recorded frame.
  const trail=[];
  for(let i=lo;i>=0&&tick-frames[i][0]<=5&&ids===lines[i];i--){
    if(frames[i][0]<tick)trail.push([frames[i][5],frames[i][6]]);
  }
  return {tick,ended:tick>=last,trail,clock:read(1),shotClock:b[2]>a[2]?a[2]:read(2),
    phase:a[3],owner:a[4],ball,score:[a[8],a[9]],players};
}
// Only the ten active players are sampled between statistical checkpoints.
// Project once on opening the roster sheet. Never read a future box score.
export function rosterAtFrame(status,frame){
  if(!frame)return status;
  const active=new Map(frame.players.map(p=>[p.id,p]));
  return status.map(team=>team.map(row=>{
    const player=active.get(row.id);
    if(!player)return row;
    return {...row,energy:Math.round(player.energy),movement:label(calls,player.action)};
  }));
}
export function hasTracking(result){
  return result?.history?.some(row=>row.spatial?.frames?.length>0)??false;
}
export function isSpatial(result){
  return result?.simulation==='spatial'||hasTracking(result);
}

export function describeCourtEvent(e,name=id=>id){
  const who=e.p?name(e.p):'';
  const line=(...parts)=>parts.filter(Boolean).join(' · ');
  const marker=e.def?'对位 '+name(e.def):'';
  switch(e.event){
    case 'coachSkillEnd':
    case 'coachSkill':return line(e.team===0?'我方':'对方',e.text);
    case 'playerSkill':return line(who,e.text);
    case 'adjustDefense':return line('防守调整',e.text,e.target&&'针对 '+name(e.target));
    case 'floorRead':return line('场上提醒','注意内线 '+who);
    case 'call':if(e.calledPartner)return line(who,e.text||label(plays,e.action),'配合目标 '+name(e.calledPartner));
      break;
    case 'postRequest':return line(who,e.text||'卡位要球',marker);
    case 'front':return line(who,e.text||'绕前封传',e.target&&'限制 '+name(e.target));
    case 'sealRead':return line(who,e.text||'观察内线',e.receiver&&'要球 '+name(e.receiver),marker);
    case 'postMove':return line(who,e.text||'背身推进',marker);
    case 'postOutlet':return line(who,e.text||'内线分球',e.receiver&&'目标 '+name(e.receiver));
    case 'insideRead':{
      const choice=insideChoices[e.insideChoice],cover=coverages[e.coverage],text=e.text||'内线观察';
      return line(who,text,cover&&!text.includes(cover)&&cover,choice&&!text.includes(choice)&&choice,marker);
    }
    case 'double':if(e.helper&&e.p)return line(e.def?name(e.def)+'、'+name(e.helper):name(e.helper),'包夹 '+who,e.leftOpen&&'放空 '+name(e.leftOpen));
      break;
    case 'catch':if(e.rollCatch&&!e.text?.includes('顺下'))return line(who,'顺下接球');
      break;
  }
  // Never name a finish at the request, read or back-down stage.
  const finish=(e.event==='release'||e.event==='shot')&&typeof e.postAction==='string'&&e.postAction;
  if(e.text){
    const actor=e.block?e.blocker??e.def:e.event==='screen'?e.screener??e.p:e.event==='shot'?e.p:e.helper??e.p;
    if(finish&&e.block&&actor)return line(who,finish,'被'+name(actor)+'封盖');
    if(e.event==='pass'&&e.receiver)return name(e.from??e.p)+' → '+name(e.receiver)+' · '+e.text;
    const text=finish&&!e.text.includes(finish)?line(finish,e.text):e.text;
    if(e.event==='release'&&Number.isFinite(e.distance)){
      const gap=Number.isFinite(e.defenderDistance)?' · 最近防守 '+e.defenderDistance.toFixed(1)+' m':'';
      return who+' '+text+' '+e.distance.toFixed(1)+' m'+gap;
    }
    return actor?name(actor)+' · '+text:text;
  }
  let detail=e.reason??label(calls,e.event);
  if(e.event==='shot')detail=(e.subtype??e.type??'投篮')+' '+(e.block?'被封盖':e.made?'命中 +'+e.points:'未中')+(e.foul?' · 犯规':'');
  if(e.event==='ft')detail='罚球 +'+e.points;
  if(e.event==='to'&&e.steal)detail='被抢断';
  if(e.event==='pass'&&e.receiver)detail='传给 '+name(e.receiver);
  return [who,detail].filter(Boolean).join(' · ');
}
export function caption(row,frame,name=id=>id){
  if(row.event==='timeout')return '球队暂停';
  const recent=[],events=row.events??[];
  for(let i=events.length-1;i>=0&&recent.length<2;i--){
    const e=events[i];
    // No tick on an older record: reveal it only at the end of the possession.
    if(Number.isFinite(e.tick)?e.tick>frame.tick:!frame.ended)continue;
    recent.unshift(describeCourtEvent(e,name));
  }
  return recent.join('　·　')||label(phases,frame.phase)||'';
}

// The field of play starts at (0,0) in this viewBox. The margin is only for
// markers that straddle a sideline. All dynamic transforms use the same scale.
let nextId=0;
function floorMarkup(){
  const id='court-'+(++nextId);
  const half='<rect width="231.6" height="195.2" y="207.2" fill="#132f37" fill-opacity=".46"/>'+
    '<circle cx="231.6" cy="304.8" r="73.2" stroke-dasharray="7 7"/><path d="M231.6 231.6a73.2 73.2 0 0 1 0 146.4"/>'+
    '<path d="M0 36.6H118.4A289.6 289.6 0 0 1 118.4 573H0"/>'+
    '<path d="M63 256a48.8 48.8 0 0 1 0 97.6M48 268v73.6M48 304.8h7" stroke-width="4"/>'+
    '<circle cx="63" cy="304.8" r="10" stroke-width="5" stroke="#ffab64"/>';
  const sequence=fn=>Array.from({length:10},(_,i)=>fn(i)).join('');
  return '<svg class="tracking-floor" role="img" aria-label="全场十人及篮球的比赛位置" viewBox="-33 -33 1212 675.6">'+
    '<defs><pattern id="'+id+'" width="170" height="36" patternUnits="userSpaceOnUse">'+
    '<rect width="170" height="36" fill="#54382b"/><path fill="#674634" d="M0 0h170v17H0z"/>'+
    '<path d="M0 0H170M0 18H170M40 0V18M129 18V36" stroke="#231b1d" opacity=".25"/></pattern></defs>'+
    '<rect width="1146" height="609.6" fill="url(#'+id+')"/>'+
    '<g fill="none" stroke="#f8e1bf" stroke-opacity=".7" stroke-width="3">'+
    '<rect width="1146" height="609.6"/><path d="M573 0V609.6"/><circle cx="573" cy="304.8" r="73.2"/>'+
    half+'<g transform="translate(1146) scale(-1 1)">'+half+'</g></g>'+
    '<g class="tracking-routes">'+sequence(i=>'<g class="tracking-route side-'+(i<5?0:1)+'"><line/><circle r="7"/></g>')+'</g>'+
    '<path class="tracking-heading" d="M29 -9L45 0L29 9Z" fill="#fff" stroke="#173237" stroke-width="2" visibility="hidden"/>'+
    sequence(i=>'<g class="tracking-player side-'+(i<5?0:1)+'"><title></title><g class="tracking-marker">'+
      '<circle class="tracking-halo" r="27"/><circle class="tracking-body" r="20"/><text x="0" y=".34em" text-anchor="middle">'+(i%5+1)+'</text></g></g>')+
    '<polyline class="tracking-trail" fill="none" stroke="#ffcf96" stroke-width="5" stroke-linecap="round" opacity=".7"/>'+
    '<g class="tracking-ball"><circle r="10" stroke="#fff6d9" stroke-width="2.8" fill="#ff6d2e"/>'+
    '<path d="M-9 0H9M0 -9V9M-5 -7Q0 0 -5 7M5 -7Q0 0 5 7" fill="none" stroke="#662910" stroke-width="1.6"/></g></svg>';
}
const put=(el,value)=>{if(el.textContent!==String(value))el.textContent=value};
const xy=(x,y)=>'translate('+(scale*x).toFixed(2)+' '+(scale*y).toFixed(2)+')';
function teamName(teams,i){return teams[i]??(i?'客队':'主队')}
function setScoreName(el,name){
 el.title=name;el.classList.add('team-name-scroll');
 const text=document.createElement('span');text.textContent=name;el.replaceChildren(text);
}
function observeReplayNames(root){
 const boxes=[...root.querySelectorAll('.tracking-score .team-name-scroll')];
 const measure=()=>{for(const box of boxes){
  const label=box.firstElementChild,overflow=Math.max(0,label.scrollWidth-box.clientWidth);
  box.classList.toggle('name-overflow',overflow>1);
  label.style.setProperty('--name-shift',-overflow+'px');
  label.style.setProperty('--name-duration',Math.max(4,overflow/20+3)+'s');
 }};
 measure();
 if(window.ResizeObserver){
  const observer=new ResizeObserver(()=>{
   if(!root.isConnected){observer.disconnect();return}
   measure();
  });
  for(const box of boxes){observer.observe(box);observer.observe(box.firstElementChild)}
 }
}


export function createCourt(root,{teams=[],name=id=>id,live=false}={}){
  root.classList.add('tracking');
  const teamMarks=Array.from({length:10},(_,i)=>'<button type="button" class="tracking-name side-'+(i<5?0:1)+'" aria-pressed="false"><b>'+(i%5+1)+'</b><span></span></button>').join('');
  root.innerHTML='<div class="tracking-score"><strong></strong><b></b><span '+(live?'id="game-clock"':'')+'></span><b></b><strong></strong></div>'+
    '<div class="tracking-info"><span class="tracking-plan"></span><b class="tracking-clock"></b></div>'+
    '<div class="tracking-stage">'+floorMarkup()+'<div class="tracking-missing" hidden></div></div>'+
    '<div class="tracking-bar"><b class="tracking-phase"></b><span class="tracking-actor"></span>'+
    '<button type="button" class="tracking-toggle" aria-pressed="false" title="虚线表示已记录的目标点">跑位目标</button></div>'+
    '<div class="tracking-call"></div><div class="tracking-players">'+teamMarks+'</div>';
  const one=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
  const score=all('.tracking-score b'),time=one('.tracking-score > span'),plan=one('.tracking-plan'),timer=one('.tracking-clock');
  all('.tracking-score strong').forEach((el,i)=>setScoreName(el,teamName(teams,i)));
  if(!live)observeReplayNames(root);
  const trail=one('.tracking-trail'),heading=one('.tracking-heading');
  const floor=one('svg'),missing=one('.tracking-missing'),ball=one('.tracking-ball'),toggle=one('.tracking-toggle');
  const phase=one('.tracking-phase'),actor=one('.tracking-actor'),call=one('.tracking-call');
  const figures=all('.tracking-player'),routes=all('.tracking-route'),legend=all('.tracking-name');
  let routesOn=false,selected=null,lastRow,lastElapsed;
  function paint(row,elapsed){
    const f=sampleCourt(row.spatial,elapsed);
    lastRow=row;lastElapsed=elapsed;
    missing.hidden=!!f;toggle.disabled=!f;
    if(floor.getAttribute('visibility')!==(f?'visible':'hidden'))floor.setAttribute('visibility',f?'visible':'hidden');
    if(root.dataset.offense!==String(row.team))root.dataset.offense=String(row.team);
    const scoreNow=f?.score??row.score??[];
    score.forEach((el,i)=>put(el,scoreNow[i]??'—'));
    put(time,period(row.q)+' '+clock(f?.clock??row.clock));
    if(!f){
      const timeout=row.event==='timeout';
      put(missing,timeout?teamName(teams,row.team)+' 暂停':'此回合没有可用的位置记录');
      put(plan,timeout?'暂停':'仅显示事件');put(actor,'');put(phase,'');put(timer,'');
      put(call,(row.events??[]).map(e=>describeCourtEvent(e,name)).join(' · '));
      for(const el of legend){
        if(el.disabled)continue;
        el.disabled=true;el.title='';delete el.dataset.player;
        el.classList.toggle('owner',false);
        el.setAttribute('aria-pressed','false');el.setAttribute('aria-label','无场上记录');
        put(el.lastElementChild,'—');
      }
      return {scored:true};
    }
    const data=row.spatial;
    let actual=data.action;
    for(const e of row.events??[])if(e.event==='call'&&e.tick<=f.tick&&e.action)actual=e.action;
    const action=label(plays,actual)??'进攻';
    const focus=data.focus&&data.focus!=='auto'&&data.focus!==actual?label(plays,data.focus)+' → ':'';
    put(plan,(data.dir===1?'→ ':'← ')+'布置 · '+focus+action+' / '+(label(defenses,data.defense)??'防守'));
    const remaining=Number.isFinite(f.shotClock)&&f.shotClock<=5?f.shotClock.toFixed(1):Math.ceil(f.shotClock);
    const running=f.phase!=='freeThrow'&&f.phase!=='dead';
    put(timer,running&&Number.isFinite(f.shotClock)?'进攻 '+remaining+'s':'');
    timer.classList.toggle('urgent',running&&f.shotClock<=5);
    put(phase,'现场 · '+(label(phases,f.phase)??'进行中'));
    const comment=caption(row,f,name);
    if(call.textContent!==comment){put(call,comment);call.scrollTop=0}
    const tracked=f.players.findIndex(p=>p.id===selected);
    const primary=tracked<0?f.owner:tracked;
    const p=f.players[primary];
    if(tracked>=0&&Number.isFinite(p.angle)){
      heading.setAttribute('visibility','visible');
      heading.setAttribute('transform',xy(p.x,p.y)+' rotate('+(p.angle*180/Math.PI)+')');
    }else if(heading.getAttribute('visibility')!=='hidden')heading.setAttribute('visibility','hidden');
    const height=Number.isFinite(f.ball.z)?' · '+f.ball.z.toFixed(1)+' m':'';
    const who=p?[name(p.id),tracked<0?'控球':label(calls,p.action),Number.isFinite(p.energy)?Math.round(p.energy)+'%':''].filter(Boolean).join(' · '):(flights[f.ball.kind]??'球在场内')+height;
    put(actor,who);if(actor.title!==who)actor.title=who;
    const radii=markerRadii(f.players);
    f.players.forEach((player,i)=>{
      const dot=figures[i],btn=legend[i],person=name(player.id);
      dot.setAttribute('transform',xy(player.x,player.y));
      dot.style.setProperty('--room',radii[i].toFixed(2)+'px');
      dot.classList.toggle('owner',i===f.owner);
      dot.classList.toggle('selected',i===tracked);
      btn.classList.toggle('owner',i===f.owner);
      if(btn.disabled)btn.disabled=false;
      if(btn.dataset.player!==player.id){
        btn.dataset.player=player.id;
        put(dot.firstElementChild,person);
        put(btn.lastElementChild,person);
        btn.title=person;
        btn.setAttribute('aria-label',teamName(teams,Math.floor(i/5))+' '+(i%5+1)+' 号位 '+person);
      }
      if(btn.getAttribute('aria-pressed')!==String(i===tracked))btn.setAttribute('aria-pressed',String(i===tracked));
      if(routesOn){
        const route=routes[i],line=route.firstElementChild;
        const show=(tracked<0||tracked===i)&&Number.isFinite(player.targetX)&&Number.isFinite(player.targetY);
        route.setAttribute('visibility',show?'visible':'hidden');
        if(show){
          line.setAttribute('x1',player.x*scale);line.setAttribute('y1',player.y*scale);
          line.setAttribute('x2',player.targetX*scale);line.setAttribute('y2',player.targetY*scale);
          route.lastElementChild.setAttribute('transform',xy(player.targetX,player.targetY));
        }
      }
    });
    // Only use earlier samples from this possession and lineup for the ball trail.
    const points=f.owner===-1?[[f.ball.x,f.ball.y],...f.trail]:[];
    trail.setAttribute('points',points.map(([x,y])=>x*scale+','+y*scale).join(' '));
    // Keep the ball directly above its recorded floor coordinate. Size encodes height.
    ball.setAttribute('transform',xy(f.ball.x,f.ball.y)+' scale('+clamp(1+(f.ball.z||0)*.12,1,1.9)+')');
    return {frame:f,scored:f.ended,lineup:[f.players.slice(0,5).map(p=>p.id),f.players.slice(5).map(p=>p.id)]};
  }
  toggle.addEventListener('click',()=>{
    routesOn=!routesOn;root.classList.toggle('show-routes',routesOn);
    toggle.setAttribute('aria-pressed',String(routesOn));
    if(lastRow)paint(lastRow,lastElapsed);
  });
  legend.forEach(el=>el.addEventListener('click',()=>{
    selected=selected===el.dataset.player?null:el.dataset.player;
    if(lastRow)paint(lastRow,lastElapsed);
  }));
  return paint;
}

// Classic records contain events, not coordinates. Keep their event timeline
// accessible even in archives created before tracking was available.
function eventReplay(root,teams,name){
  root.classList.add('tracking','event-replay');
  root.innerHTML='<div class="tracking-score"><strong></strong><b></b><span></span><b></b><strong></strong></div>'+
    '<div class="tracking-info"></div><div class="tracking-call"></div>';
  const [a,home,time,away,b]=root.firstElementChild.children;
  setScoreName(a,teamName(teams,0));setScoreName(b,teamName(teams,1));observeReplayNames(root);
  return row=>{
    put(home,row.score?.[0]??'—');put(away,row.score?.[1]??'—');
    put(time,period(row.q)+' '+clock(row.clock));
    put(root.children[1],teamName(teams,row.team)+(row.event==='timeout'?' · 暂停':' · 进攻'));
    put(root.lastElementChild,(row.events??[]).map(e=>describeCourtEvent(e,name)).join('　·　')||'暂停');
  };
}

export function mountReplay(root,result,{teams=[],name=id=>id,onRow}={}){
  const rows=result.history??[],spatial=isSpatial(result);
  root.classList.add('court-replay');
  if(!rows.length||spatial&&!hasTracking(result)){
    root.textContent=spatial?'未保存空间坐标，请查看逐回合记录。':'未保存逐回合明细。';
    return;
  }
  root.innerHTML='<div class="replay-title"><b>'+(spatial?'空间回放':'回合回放')+'</b><span></span></div>'+
    '<div class="replay-board"></div><input type="range" aria-label="回放进度" min="0" step="0.001" max="'+rows.length+'" value="0">'+
    '<div class="replay-controls"><button type="button">上一回合</button><button class="primary" type="button">播放</button>'+
    '<button type="button">下一回合</button><select aria-label="跳至节次"></select><select aria-label="回放速度"></select></div>';
  const board=root.querySelector('.replay-board'),range=root.querySelector('input'),readout=root.querySelector('.replay-title span');
  const [prev,play,next,periods,speed]=root.querySelector('.replay-controls').children;
  const paint=spatial?createCourt(board,{teams,name}):eventReplay(board,teams,name);
  for(const q of new Set(rows.map(r=>r.q)))periods.add(new Option(period(q),q));
  for(const v of speeds)speed.add(new Option(v+'×',v));
  speed.value=spatial?'4':'1';
  let index=0,elapsed=0,last=null,raf=null,playing=false;
  const duration=()=>durationMs(rows[index],spatial);
  function draw(){
    const row=rows[index];
    paint(row,elapsed);
    onRow?.(row,index);
    periods.value=String(row.q);
    prev.disabled=index===0;next.disabled=index===rows.length-1;
    range.value=index+elapsed/duration();
    const text=period(row.q)+' · 第 '+(index+1)+' / '+rows.length+' 条';
    put(readout,text);
    if(range.getAttribute('aria-valuetext')!==text)range.setAttribute('aria-valuetext',text);
  }
  function pause(){
    playing=false;last=null;
    if(raf!==null)cancelAnimationFrame(raf);
    raf=null;put(play,'播放');
  }
  function seek(i,offset=0){
    pause();index=clamp(i,0,rows.length-1);elapsed=duration()*offset;draw();
  }
  function tick(now){
    if(!playing||!root.isConnected||root.closest('dialog:not([open]),details:not([open]),[hidden]'))return pause();
    if(!document.hidden)elapsed+=Math.min(100,now-(last??now))*Number(speed.value);
    last=now;
    while(elapsed>=duration()){
      if(index===rows.length-1){elapsed=duration();draw();pause();put(play,'重播');return}
      elapsed-=duration();index++;
    }
    draw();raf=requestAnimationFrame(tick);
  }
  play.addEventListener('click',()=>{
    if(playing)return pause();
    if(index===rows.length-1&&elapsed>=duration())seek(0);
    playing=true;put(play,'暂停');raf=requestAnimationFrame(tick);
  });
  prev.addEventListener('click',()=>seek(index-1));
  next.addEventListener('click',()=>seek(index+1));
  periods.addEventListener('change',()=>seek(rows.findIndex(r=>r.q===Number(periods.value))));
  range.addEventListener('input',()=>{
    const pos=Number(range.value),slot=Math.min(rows.length-1,Math.floor(pos));
    seek(slot,pos-slot);
  });
  draw();
}

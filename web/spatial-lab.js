import {createEngine} from '../src/engine.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {createCourt,describeCourtEvent} from './spatial-court.js';

const $=id=>document.getElementById(id);
const teams=mechanismRosters(),G=createEngine(teams,{}, {simulation:'spatial',halfCourt:true});
const name=id=>{
 const p=teams.flat().find(x=>x.n===id);
 return p?(teams[0].includes(p)?'橙':'青')+['控卫','分卫','小前','大前','中锋'][p.pos[0]]:id;
};
const populate=(id,map)=>Object.entries(map).forEach(([key,text])=>$(id).add(new Option(text,key)));
populate('attack',{roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打'});
populate('defense',{switch:'挡拆换防',stay:'盯人',drop:'沉退',help:'协防',hedge:'延误回位',under:'绕下',double:'包夹持球人',zone23:'2–3 联防',press:'紧逼',switchAll:'无限换防'});
const paint=createCourt($('court'),{teams:['橙队','青队'],name});
$('court').querySelector('svg').setAttribute('viewBox','485 -10 685 630');
let s,plans,track,prev,next,events,stored,ended=false,paused=false,last=0,acc=0;
const note=msg=>$('feedback').textContent=msg;
function showEvents(){
 const list=$('events');list.replaceChildren();
 for(const event of events){
  const li=document.createElement('li'),time=document.createElement('time');
  time.textContent=(event.tick*G.dt).toFixed(1)+'s';
  li.append(time,document.createTextNode(describeCourtEvent(event,name)));list.append(li);
 }
 list.scrollTop=list.scrollHeight;
}
function display(fraction=1){
 const frames=prev&&prev[0]!==next[0]?[prev,next]:[next];
 const elapsed=frames.length===1?0:100*fraction;
 paint({team:0,q:1,events,spatial:{...track,frames}},elapsed);
 $('time').textContent=(next[0]*G.dt).toFixed(1)+' s';
 $('pause').textContent=ended?'再次演示':paused?'继续':'暂停';
 $('save').disabled=ended;$('end').disabled=ended;$('next').disabled=ended;
}
function start(){
 const seed=Number($('seed').value);
 if(!Number.isInteger(seed)||seed<1||seed>4294967295)return note('请填写有效的种子');
 const group=teams[0].slice(0,5);
 plans=teams.map((r,t)=>({lineup:r.slice(0,5).map(a=>a.n),pace:0,emphasis:'balanced',crash:'balanced',
   handler:r[0].n,playFocus:$('attack').value,defense:t?$('defense').value:'stay'}));
 // Use the same initial energy for all eligible handlers so a low-energy guard
 // can legitimately cede the first touch to a teammate.
 s=G.make(seed,Object.fromEntries(group.map(p=>[p.n,Number($('energy').value)])));
 if(plans[1].defense==='double'){
  const scratch=structuredClone(s);
  plans[1].doubleTarget=group[G.begin(scratch,plans).handler].n;
 }
 const w=G.begin(s,plans);
 events=w.events.slice();prev=null;next=w.frames[0];
 track={v:1,ids:w.lineup.flat(),dir:w.dir,action:w.action,defense:w.defense,focus:w.plans[0].playFocus};
 ended=paused=false;acc=0;last=0;showEvents();display();
 note('正在模拟。点击单步可停在传球、投篮或篮板争抢途中。');
}
function step(){
 if(ended)return;
 const result=G.step(s,plans);
 prev=next;next=result.frame;
 if(!result.record)events=s.spatial.world.events.slice();
 if(result.record){events=result.record.events;ended=true;note('本次进攻结束。可以恢复已存现场，或更换布置后重新开球。')}
 if(result.events.length||ended)showEvents();
}
function update(now){
 if(!paused&&!ended&&!document.hidden){
  acc+=Math.min(200,now-(last||now))*Number($('rate').value);
  while(acc>=100&&!ended){step();acc-=100}
  display(ended?1:acc/100);
 }
 last=now;requestAnimationFrame(update);
}
$('settings').onsubmit=e=>{e.preventDefault();start()};
$('pause').onclick=()=>{if(ended)start();else{paused=!paused;prev=next;acc=0;display()}};
$('next').onclick=()=>{paused=true;acc=0;step();display()};
$('end').onclick=()=>{for(let i=0;i<3000&&!ended;i++)step();display()};
$('save').onclick=()=>{
 stored=JSON.stringify({snap:G.snapshot(s),plans,seed:$('seed').value,energy:$('energy').value,next});
 try{localStorage.setItem('court-lab-v1',stored)}catch{}
 note('已保存当前时刻的球、十名球员及随机状态');
};
$('load').onclick=()=>{
 try{
  const data=JSON.parse(stored||localStorage.getItem('court-lab-v1'));
  s=G.restore(data.snap);plans=data.plans;
  $('seed').value=data.seed;$('energy').value=data.energy;
  $('attack').value=plans[0].playFocus;$('defense').value=plans[1].defense;
  const w=s.spatial.world;
  track={v:1,ids:w.lineup.flat(),dir:w.dir,action:w.initialAction,defense:w.defense,focus:plans[0].playFocus};
  events=w.events.slice();next=data.next;prev=null;ended=false;paused=true;acc=0;display();showEvents();
  note('已恢复，按继续或单步推进。');
 }catch{note('请先在本机保存一次现场。')}
};
start();requestAnimationFrame(update);

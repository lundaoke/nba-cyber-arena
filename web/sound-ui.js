// Short, locally synthesized non-musical game sound effects. No network or audio files.
const KEY='nba-arena-sfx';
let enabled=true,context=null,lastScore=0;
try{enabled=localStorage.getItem(KEY)!=='off'}catch{}
function sync(){
 for(const b of document.querySelectorAll('[data-sound-toggle]')){
  b.textContent=enabled?'🔊':'🔇';b.title=enabled?'关闭音效':'开启音效';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(enabled));
 }
}
function unlock(){
 if(!enabled)return;
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return;context??=new Audio();
  if(context.state==='suspended')void context.resume().catch(()=>{});
 }catch{}
}
export function initSound(){
 sync();
 document.addEventListener('pointerdown',unlock,{passive:true});
 document.addEventListener('keydown',unlock);
 document.addEventListener('click',e=>{
  if(!e.target.closest('[data-sound-toggle]'))return;
  enabled=!enabled;try{localStorage.setItem(KEY,enabled?'on':'off')}catch{}sync();if(enabled){unlock();soundEffect('pick')}
 });
}
function sweep({start,end,duration=.12,type='sine',volume=.04,delay=0}){
 const time=context.currentTime+delay,o=context.createOscillator(),v=context.createGain();
 o.type=type;o.frequency.setValueAtTime(start,time);o.frequency.exponentialRampToValueAtTime(end,time+duration);
 v.gain.setValueAtTime(.001,time);v.gain.linearRampToValueAtTime(volume,time+.012);v.gain.exponentialRampToValueAtTime(.001,time+duration);
 o.connect(v).connect(context.destination);o.start(time);o.stop(time+duration+.02);
}
export function soundEffect(kind){
 if(!enabled||!context||context.state!=='running'||document.hidden)return;
 try{
  if(kind==='score'){const now=context.currentTime;if(now-lastScore<.13)return;lastScore=now;sweep({start:230,end:510,duration:.105,type:'triangle',volume:.045})}
  else if(kind==='pick')sweep({start:340,end:510,duration:.09,volume:.04});
  else if(kind==='legend'){sweep({start:180,end:830,duration:.38,type:'triangle',volume:.055});sweep({start:110,end:740,duration:.3,delay:.045,volume:.025})}
  else if(kind==='win'){sweep({start:190,end:780,duration:.31,type:'triangle',volume:.06});sweep({start:300,end:980,duration:.29,delay:.06,volume:.025})}
  else if(kind==='loss')sweep({start:350,end:110,duration:.31,type:'triangle',volume:.05});
 }catch{}
}

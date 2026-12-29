// Observations only. The two models expose different intermediate events.
// Use the attacking team's possessions for all counts, including steals
// conceded. Keep the last pass attempt separate from a completed catch.
export function auditPossessions(history,player,team=0){
 const totals={};
 const add=(key,n=1)=>{totals[key]=(totals[key]??0)+n};
 for(const r of history){
  if(r.team!==team||!r.events)continue;
  add('poss');
  const slot=r.lineup[team].indexOf(player);
  if(slot!==-1){add('on');add('slot'+slot)}
  let pass,catchEvent,drive,reset,release,second=false,attempt=false,passes=0;
  for(const e of r.events){
   const self=e.p===player;
   if(e.event==='orb'){add('orb');second=true}
   if(e.event==='drb')add('drb');
   if(['orb','inbound','foul'].includes(e.event))pass=catchEvent=drive=reset=null;
   if(e.event==='call'&&self)add('calls');
   if(e.event==='screen'||e.event==='cut'||e.event==='help'||e.event==='switch')add(e.event);
   if(e.event==='pass'){
    add('passes');add('attempt_'+e.passWindow);add('riskSum',e.passRisk);
    pass=e;passes++;
    if(self){add('sent');if(drive)add('drivePass')}
   }
   if(e.event==='catch'){
    add('caught');catchEvent=e;drive=reset=pass=null;
    if(self)add('received');
   }
   if(e.event==='drive'){
    add('drives');drive=e;
    if(self)add('playerDrives');
   }
   if(e.event==='reset'||e.event==='postMove')reset=e;
   if(e.event==='release')release=e;
   if(e.event==='shot'){
    const official=e.made||!e.foul;
    attempt=true;add('shots');add('shot_'+e.type);add(e.contest);
    if(e.block)add('blocks');
    if(e.blockP>0&&!e.foul)add('blockChances');
    if(official){add('fga');if(second)add('secondFga')}
    if(e.foul)add('shootingFouls');
    if(e.made)add('fgm');
    if(e.assist)add('assists');
    if(catchEvent&&e.made){
     add('madeAfterCatch');
     if(passes>=2)add('madeAfterMultiple');
     if(reset)add('madeAfterRestart');
     else if(drive)add('madeAfterDrive');
     else if(release.tick-catchEvent.tick<=34)add('quickMade');
    }
    if(self){
     add('playerShots');add('player_'+e.type);add('player_'+e.contest);
     if(release&&!catchEvent)add('noPriorCatch');
     if(drive)add('driveFinish');
     if(e.foul)add('playerFouled');
    }
   }
   if(e.event==='to'||e.event==='violation'){
    add('lost');add(e.reason??'持球失误');
    if(e.steal){
     add('stolen');
     if(e.reason==='传球路线被破坏'){
      add('intercepted');
      if(pass){
       add('intercepted_'+pass.passWindow);
       if(e.tick-pass.tick<=1)add('firstStep');
      }
     }else add('stripped');
    }
   }
   if(e.event==='ft'&&e.team===team){add('fta',e.rolls.length);attempt=true}
  }
  if(!attempt)add('noAttempt');
 }
 return totals;
}

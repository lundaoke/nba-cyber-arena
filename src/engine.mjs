/** NBA Cyber Arena v0.2.0 — deterministic discrete-event experimental simulation. */
export const MODEL_VERSION='0.3.0';
export function eligibleIndices(stats){const normal=stats.map((x,i)=>({x,i})).filter(({x})=>x.pf<6&&!x.ejected).map(({i})=>i);if(normal.length>=5)return normal;const restored=stats.map((x,i)=>({x,i})).filter(({x})=>x.pf>=6&&!x.ejected).sort((a,b)=>(b.x.disqOrder??0)-(a.x.disqOrder??0)).slice(0,5-normal.length).map(({i})=>i);return normal.concat(restored)}
export function createEngine(players){
if(!Array.isArray(players)||players.length!==2||players.some(t=>!Array.isArray(t)||t.length<5))throw Error('Require two rosters with at least 5 players each');

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function make(seed){return{seed:seed>>>0,initialSeed:seed>>>0,q:1,clock:720,ball:0,first:0,score:[0,0],poss:[0,0],qf:[0,0],lateF:[0,0],momentum:[0,0],run:[0,0],history:[],foulSerial:0,timeouts:[0,0],q4Timeouts:[0,0],lateTimeouts:[0,0],otTimeouts:[0,0],teamTo:[0,0],dead:true,prev:"tip",stats:players.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0,disqOrder:null,flagrant:0,ejected:false,open:0,light:0,heavy:0,blocked:0,pm:0}))),energy:players.map(t=>t.map(()=>100)),seconds:players.map(t=>t.map(()=>0)),lastLineups:null}}
function rand(s){let x=s.seed||1;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed/4294967296}
function pick(s,w){const total=w.reduce((a,b)=>a+b,0);if(!(total>0))throw Error("empty choice");let x=rand(s)*total;for(let i=0;i<w.length;i++){x-=w[i];if(x<0)return i}return w.length-1}
function start(s){s.first=rand(s)<.5?0:1;s.ball=s.first;return s}
function lineup(s,plans){
 return players.map((r,t)=>{const p=plans[t],seg=s.q<=4?(s.q-1)*3+Math.min(2,Math.floor((720-s.clock)/240)):11;const wants=p.lineup||p.rotation?.[seg]||r.slice(0,5).map(p=>p.n);const out=[],allowed=eligibleIndices(s.stats[t]);for(let k=0;k<5;k++){let i=r.findIndex(x=>x.n===wants[k]);if(i<0||out.includes(i)||!allowed.includes(i)){const cand=r.map((x,j)=>({j,v:(x.pos.includes(k)?70:0)+s.energy[t][j]})).filter(x=>!out.includes(x.j)&&allowed.includes(x.j)&&!wants.slice(k+1).includes(r[x.j].n)).sort((a,b)=>b.v-a.v);i=cand[0]?.j??r.findIndex((x,j)=>!out.includes(j)&&allowed.includes(j));if(i<0)throw Error("fewer than five eligible players")}out.push(i)}return out})
}
function matchups(active,t,plans){let o=1-t,used=new Set(),m=[];const custom=plans[o].matchups||{};for(let k=0;k<5;k++){const name=players[t][active[t][k]].n;const j=active[o].findIndex(i=>players[o][i].n===custom[name]);if(j>=0&&!used.has(j)){m[k]=j;used.add(j)}}for(let k=0;k<5;k++)if(m[k]==null){const j=!used.has(k)?k:[0,1,2,3,4].find(i=>!used.has(i));m[k]=j;used.add(j)}return m}
function tick(s,sec,act){sec=Math.min(s.clock,Math.max(0,sec));s.clock-=sec;for(let t=0;t<2;t++)for(let i=0;i<players[t].length;i++){if(act[t].includes(i)){s.seconds[t][i]+=sec;s.energy[t][i]=clamp(s.energy[t][i]-sec/60*(1.36+(100-players[t][i].stam)*.019),35,100)}else{s.energy[t][i]=clamp(s.energy[t][i]+sec/60*2.6,35,100)}}}
function ascore(s,t,i,p,act){s.score[t]+=p;s.stats[t][i].pts+=p;for(let a=0;a<2;a++)for(let j of act[a])s.stats[a][j].pm+=a===t?p:-p}
function bonus(s,t){return s.qf[t]>(s.q<=4?4:3)||(s.clock<=120&&s.lateF[t]>1)}
function personal(s,t,i){const z=s.stats[t][i];z.pf++;if(z.pf===6)z.disqOrder=++s.foulSerial;return z.pf>=6&&eligibleIndices(s.stats[t]).includes(i)}
function defenseFoul(s,t,i){personal(s,t,i);s.qf[t]++;if(s.clock<=120)s.lateF[t]++;return bonus(s,t)}
function timeout(s,t,reason){const q=s.q;if(!s.dead&&s.ball!==t)return false;if(q<=4&&(s.timeouts[t]>=7||(q===4&&s.q4Timeouts[t]>=4)||(q===4&&s.clock<=180&&s.lateTimeouts[t]>=2)))return false;if(q>4&&s.otTimeouts[t]>=2)return false;if(q<=4){s.timeouts[t]++;if(q===4){s.q4Timeouts[t]++;if(s.clock<=180)s.lateTimeouts[t]++}}else s.otTimeouts[t]++;s.momentum[1-t]*=.35;s.momentum[t]*=.8;s.run[1-t]=0;for(let a=0;a<2;a++)for(let i=0;i<players[a].length;i++)s.energy[a][i]=clamp(s.energy[a][i]+2.8,35,100);s.dead=true;s.history.push({event:"timeout",team:t,q:s.q,clock:s.clock,reason,score:[...s.score]});return true}
/* Version 2: opportunity generation and conversion are separate. Estimated style profiles; no player-specific win tuning. */
const subNames=["篮下扣篮","篮下上篮","抛投","接球中投","急停中投","后仰中投","底角接球三分","弧顶接球三分","持球三分","超远三分","低位强攻","勾手","低位翻身"];
const subTypes=[0,0,0,1,1,1,2,2,2,2,3,3,3];
const baseSub=[.59,.53,.435,.37,.343,.318,.312,.292,.265,.226,.43,.446,.393];
const slope=[.0057,.0057,.0052,.0055,.0056,.0058,.0058,.0059,.0060,.0061,.0062,.0064,.0061];
const profiles={
 Curry:{size:0.6,styles:{8:1.55,9:2.1}}, "Chris Paul":{size:0.5,styles:{4:1.4,2:1.3}}, West:{size:1.0,styles:{4:1.35}},
 Magic:{size:2.8,styles:{1:1.3,10:1.35}}, Oscar:{size:2.0,styles:{4:1.2,10:1.15}}, Payton:{size:1.1,styles:{1:1.1,4:1.2}},
 Jordan:{size:1.8,styles:{4:1.25,5:1.55,12:1.2}}, Kobe:{size:1.8,styles:{4:1.25,5:1.55,12:1.2}}, Kawhi:{size:2.5,styles:{4:1.3,12:1.2}},
 LeBron:{size:3.0,styles:{0:1.35,1:1.3,10:1.2}}, Durant:{size:3.0,styles:{4:1.35,5:1.25,7:1.1}}, Bird:{size:2.8,styles:{3:1.3,7:1.2}}, Dirk:{size:3.5,styles:{5:1.6,12:1.6,7:1.2}},
 Klay:{size:1.9,styles:{6:1.5,7:1.5}}, Reggie:{size:1.7,styles:{6:1.5,7:1.55}}, "Ray Allen":{size:1.8,styles:{6:1.4,7:1.4,8:1.1}},
 Shaq:{size:4.5,styles:{0:1.7,10:2.0,11:.7,12:.45}}, Wilt:{size:4.5,styles:{0:1.6,10:1.7}}, Kareem:{size:4.3,styles:{11:2.8,10:.8}},
 Hakeem:{size:4.0,styles:{11:1.55,12:1.65}}, Duncan:{size:4.0,styles:{10:1.25,11:1.15,12:1.2}}, Garnett:{size:3.8,styles:{4:1.25,12:1.1}},
 Jokic:{size:4.0,styles:{2:1.25,11:1.25,12:1.15,7:1.2}}, Russell:{size:4.0,styles:{0:1.25,10:1.1}}, Robinson:{size:4.15,styles:{0:1.4,4:1.15}},
 Giannis:{size:3.8,styles:{0:1.6,1:1.35,8:.65}}, AD:{size:3.9,styles:{0:1.5,2:1.15}}, "Dwyane Wade":{size:1.7,styles:{1:1.45,2:1.15}}, "Dr J":{size:2.7,styles:{0:1.5,1:1.3}},
 Malone:{size:3.9,styles:{3:1.25,10:1.4}}, Love:{size:3.5,styles:{6:1.3,7:1.4}}, Harden:{size:1.8,styles:{8:1.4,2:1.2}}, Tatum:{size:2.6,styles:{7:1.2,8:1.1}}, Butler:{size:2.1,styles:{1:1.3,4:1.2}}, PG13:{size:2.6,styles:{7:1.2,8:1.1}}, Pippen:{size:2.7,styles:{1:1.2,3:1.1}}
};
function size(a){return profiles[a.n]?.size??Math.min(4,Math.max(...a.pos)*.9+.4)}
function style(a,sub){return profiles[a.n]?.styles?.[sub]??1}
function conversion(a,sub,contest,energy,mo,forced=false){
 const k=subTypes[sub];let learned=a.r[k];
 // Skill and signature type are retained across eras; contextual openness is not rewarded here a second time.
 // Signature style alters frequency only. Separate skill estimates for shot forms are not invented.
 return clamp(baseSub[sub]+(learned-70)*slope[sub]+[.060,0,-.112][contest]-(100-energy)*.00115+mo-(forced?.032:0),.045,.90);
}
function blockChance(a,b,sub,contest){if(contest===0)return .003;let k=subTypes[sub];let v=k===0||k===3?.025+(b.d[2]-70)*.0022: .009+(b.d[0]-75)*.00048;
 if(sub===0||sub===11)v*=.58; // dunks and hook release point less susceptible than other inside shots
 if(sub===2||sub===12)v*=1.05;
 return clamp(v*(contest===2?1.45:.75),.003,.155);
}
function formWeights(a,k,action){
 let w=[0,0,0,0,0,0,0,0,0,0,0,0,0];const sz=size(a);
 if(k===0){w[0]=(sz>2.5?.30:.075)*(action==="roll"||action==="transition"?1.5:1);w[1]=.70;w[2]=action==="isolation"||action==="roll"?.32:.20}
 if(k===1){w[3]=action==="offball"||action==="pop"?.65:.30;w[4]=action==="isolation"||action==="roll"?.60:.35;w[5]=.15}
 if(k===2){let catchShot=action==="offball"||action==="handoff"||action==="pop";w[6]=catchShot?.36:.12;w[7]=catchShot?.48:.38;w[8]=catchShot?.14:.43;w[9]=.045}
 if(k===3){w[10]=sz>3?.58:.32;w[11]=sz>3?.34:.08;w[12]=sz>3?.22:.60}
 return w.map((v,i)=>v*style(a,i))
}
function opportunities(act,t,hi,map,plans,context,action,partner,screenSuccess,response,energy){
 const o=1-t,roster=players[t],opp=players[o],p=plans[t],d=plans[o],handler=roster[hi],creator=context.vision,space=context.space,trans=context.trans;
 const localMap=map.slice(),hs=act[t].indexOf(hi),ps=act[t].indexOf(partner);
 // The tactical reaction creates an actual switch, not a change to conversion probability.
 if(response==="switch"&&ps>=0&&hs!==ps&&(action==="roll"||action==="pop"||action==="handoff"))[localMap[hs],localMap[ps]]=[localMap[ps],localMap[hs]];
 let rows=[];
 for(let slot=0;slot<5;slot++){
  let i=act[t][slot],a=roster[i],j=act[o][localMap[slot]],b=opp[j],mismatch=size(a)-size(b);
  for(let k=0;k<4;k++){
   if(!a.w[k])continue;
   let natural=a.w[k]/a.w.reduce((x,y)=>x+y,0),pl=p.emphasis==="perimeter"?(k===2?1.5:k===1?1.08:.91):p.emphasis==="post"?(k===3?1.75:1):p.emphasis==="rim"?(k===0?1.5:1):1;
   let actionMul=1;
   const individual=p.playerTactics?.[a.n]||{},role=individual.role;
   const roleMul=role==='spacer'?(k===2?1.46:k===1?1.08:.72):role==='cutter'?(k===0?1.5:.85):role==='roller'?(k===0?1.45:.84):role==='post'?(k===3?1.55:.86):role==='organize'?.84:1;
   const usageMul=individual.usage==='high'?1.24:individual.usage==='low'?.78:1;
   const targetMul=individual.attackTarget===b.n?1.45:1;

   if(action==="transition")actionMul=k===0?1.7:k===3?.18:k===2?1.12:.65;
   if(action==="post")actionMul=k===3?(i===partner?2.4:1.05):k===2&&i!==partner?1.20:.70;
   if(action==="roll")actionMul=i===partner&&k===0?2.3:i===hi&&k===0?1.30:i!==hi&&i!==partner&&k===2?1.21:1;
   if(action==="pop")actionMul=i===partner&&(k===2||k===1)?2.0:i===hi&&k===0?1.2:1;
   if(action==="handoff"||action==="offball")actionMul=i===partner&&(k===1||k===2)?1.95:i===hi&&k===3?.65:1;
   if(action==="isolation")actionMul=i===hi?k===0||k===1||k===3?1.45:1.15:.80;
   // Select shots based on the concrete matchup. These are opportunity/decision weights, not accuracy bonuses.
   actionMul*=roleMul*usageMul*targetMul;
   let fit=1;
   if(k===0)fit=clamp(1+(a.r[0]-b.d[2])*.013+mismatch*.045,.42,1.65);
   if(k===1||k===2)fit=clamp(1+(a.r[k]-b.d[0])*.010+mismatch*.025,.50,1.50);
   if(k===3)fit=clamp(1+(a.r[3]-b.d[1])*.016+mismatch*.18,.14,1.95);
   // A player materially smaller than a superior post defender rarely chooses a deliberate backdown.
   if(k===3&&mismatch<-2)fit*=.24;
   const forms=formWeights(a,k,action),tw=forms.reduce((x,y)=>x+y,0);
   for(let sub=0;sub<forms.length;sub++)if(forms[sub]>0){
    let ds=[b.d[2],b.d[0],b.d[0],b.d[1]][k]-(100-energy[o][j])*.12;
    let screen=(i===hi||i===partner)?screenSuccess:screenSuccess*.35;
    if(action==="isolation"||action==="post")screen=0;
    let helper=act[o].map(ii=>opp[ii].d[2]).filter((_,ii)=>act[o][ii]!==j);
    const rimHelp=response==="help"&&(k===0||k===3)?Math.max(...helper):0;
    let arcFreedom=response==="help"&&k===2&&i!==hi&&i!==partner?.09:0;
    let sizeEdge=(k===3?mismatch*.035:k===0?mismatch*.012:mismatch*.007);
    // Spacing, passing, screen, reaction, matchup and fatigue of defender act ONLY at opportunity creation.
    let open=clamp(.205+(creator-83)*.0066+(space-2)*.032-(ds-80)*.006+sizeEdge+screen*.095+arcFreedom+(trans?.12:0)-(rimHelp?Math.max(0,rimHelp-80)*.0025:0),.045,.78);
    let heavy=clamp(.34+(ds-82)*.009-(creator-82)*.0044-(space-2)*.023-sizeEdge-screen*.070-(trans?.075:0)+(rimHelp?Math.max(0,rimHelp-68)*.0036:0)+(context.forced?.13:0),.08,.78);
    if(response==="drop"){if(k===2&&i===hi)open+=.035;if(k===0)heavy+=.06}
    if(response==="switch"&&i===hi&&(k===1||k===2))heavy+=.035;
    open=clamp(open,.045,.80);heavy=clamp(heavy,.07,.82);if(open+heavy>.95)heavy=.95-open;
    const pv=[open,1-open-heavy,heavy],pvConv=[0,1,2].map(c=>conversion(a,sub,c,energy[t][i],context.mo,context.forced)*(1-blockChance(a,b,sub,c)));
    const expected=pv.reduce((z,x,c)=>z+x*pvConv[c]*(k===2?3:2),0);
    const fatigueWeight=.65+energy[t][i]/286;
    let raw=Math.pow((a.r[k]+10)/100,2)*natural*forms[sub]/tw*pl*actionMul*fit*fatigueWeight;
    // Expected value steers choices; never deterministically selects the top-ranked shot.
    // Route choice reflects role and matchup; shot value is evaluated once after reads.
    rows.push({i,j,k,sub,action,response,matchup:mismatch,open,heavy,pv,expected,raw,screen,screenSuccess,rimHelp:rimHelp||0});
   }
  }
 }
 return rows
}
function decide(s,act,t,hi,map,plans,forced,trans,reb){
 const o=1-t,roster=players[t],opp=players[o],p=plans[t],d=plans[o],h=roster[hi],hs=act[t].indexOf(hi);
 const vision=h.pass*.60+h.handle*.40-(100-s.energy[t][hi])*.10;
 const space=act[t].reduce((v,i)=>v+(roster[i].r[2]>=88&&roster[i].w[2]>=15?1:0),0);
 let context={vision,space,forced,trans,mo:s.momentum[t]-s.momentum[o]};
 const actions=["roll","pop","handoff","offball","post","isolation","transition"],available=act[t].filter(i=>i!==hi);
 const w=actions.map((a,k)=>{
  if(a==="transition")return trans?2.6:0;
  let base=[1.6,0.8,1.0,1.1,.95,1.05][k];
  if(p.emphasis==="perimeter"&&["pop","handoff","offball"].includes(a))base*=1.6;
  if(p.emphasis==="post"&&a==="post")base*=2.3;
  if(p.emphasis==="rim"&&["roll","isolation"].includes(a))base*=1.45;
  if(reb&&a==="post")base*=1.35;
  return base
 });
 let action=actions[pick(s,w)];
 const partners=available.map(i=>{const a=roster[i];return action==="post"?Math.pow((a.r[3]+size(a)*6)/100,5)*(a.w[3]+2):action==="pop"?Math.pow(a.r[2]/80,4)*(a.w[2]+4)*(1+size(a)*.20):action==="offball"||action==="handoff"?Math.pow(a.r[2]/80,4)*(a.w[2]+6):Math.pow((a.r[0]+size(a)*7)/100,3)*(1+size(a)*.45)});
 if(p.playerTactics?.[h.n]?.attackTarget&&d.defense==="switch"){for(let i=0;i<available.length;i++){const slot=act[t].indexOf(available[i]);if(opp[act[o][map[slot]]].n===p.playerTactics[h.n].attackTarget)partners[i]*=1.65}}
 const partner=available[pick(s,partners)],ps=act[t].indexOf(partner),b=opp[act[o][map[hs]]],bPartner=opp[act[o][map[ps]]];
 let screenSuccess=0;
 if(["roll","pop","handoff","offball"].includes(action)){
  const chance=clamp(.50+(h.handle-82)*.004+(roster[partner].pass-80)*.002+size(roster[partner])*.035-(b.d[0]-80)*.004-(bPartner.d[0]-80)*.0014,.18,.85);
  screenSuccess=rand(s)<chance?1:0;
 }
 let response=d.defense==="switch"&&["roll","pop","handoff"].includes(action)?"switch":d.defense==="drop"?"drop":d.defense==="help"?"help":"stay";
 // Actual response can remain primary or switch as instructed; no second random defense attribute deduction.
 const rows=opportunities(act,t,hi,map,plans,context,action,partner,screenSuccess,response,s.energy);
 // Read a potential opening before selecting pass or shot. This determines actual contest once.
 // Only a small number of actual reads are available in the possession, not every geometric possibility.
 const group=new Map();for(const z of rows){const key=z.i+":"+z.k;group.set(key,(group.get(key)||0)+z.raw)}
 let availableGroups=[...group.entries()],reads=[];
 const maxReads=action==="isolation"?2:action==="post"?3:action==="transition"?2:3;
 // Draw finite reads without replacement before the defense is observed.
 for(let z=0;z<Math.min(maxReads,group.size);z++){const i=pick(s,availableGroups.map(x=>x[1]));reads.push(availableGroups[i][0]);availableGroups.splice(i,1)}
 const observed=rows.filter(x=>reads.includes(x.i+":"+x.k)).map(x=>({...x,u:0}));
 const contactDraws={};for(const x of observed){const key=x.i+":"+x.k;if(contactDraws[key]===undefined)contactDraws[key]=rand(s);x.u=contactDraws[key];x.contest=x.u<x.open?0:x.u>1-x.heavy?2:1;x.value=conversion(roster[x.i],x.sub,x.contest,s.energy[t][x.i],context.mo,forced)*(1-blockChance(roster[x.i],opp[x.j],x.sub,x.contest))*(x.k===2?3:2);x.choice=(x.raw/group.get(x.i+":"+x.k))*Math.exp((x.value-1.05)*2.0)}
 const x=observed[pick(s,observed.map(v=>v.choice))];
 return {...x,handler:hi,partner:roster[partner].n,vision,space,reads:reads.length,trace:["持球:"+h.n,"战术:"+action,"参与者:"+roster[partner].n,"掩护/切入:"+(["roll","pop","handoff","offball"].includes(action)?(screenSuccess?"形成优势":"未形成直接优势"):action==="post"?"低位卡位":action==="transition"?"转换跑位":"持球单打"),"防守回应:"+response,"对位:"+opp[x.j].n,"机会:"+["空位","轻扰","强扰"][x.contest],x.i===hi?"持球出手":"传给:"+roster[x.i].n,"出手:"+subNames[x.sub]],prob:conversion(roster[x.i],x.sub,x.contest,s.energy[t][x.i],context.mo,forced),blockP:blockChance(roster[x.i],opp[x.j],x.sub,x.contest)};
}

const shotNames=["突破/篮下","中距离","三分","低位"];
function play(s,plans,keep=true){
 if(s.clock<=0)return null;
 const t=s.ball,o=1-t,p=plans[t],d=plans[o],before=[...s.score],firstClock=s.clock,events=[];let act=lineup(s,plans),map=matchups(act,t,plans),names=act.map((a,j)=>a.map(i=>players[j][i].n));s.lastLineups=names;s.poss[t]++;s.dead=false;
 const roster=players[t],opp=players[o];
 let sc=24,trans=(s.prev==="drb"||s.prev==="steal")&&rand(s)<clamp(.16+.055*(p.pace||0)+(d.crash==="crash"?.11:d.crash==="retreat"?-.05:0)+(s.prev==="steal"?.25:0),.04,.70);
 let done=false,tries=0,retained=false;
 const redraw=()=>{act=lineup(s,plans);map=matchups(act,t,plans)};
 const ft=(i,n,keepBall=false,why="投篮犯规")=>{let z=s.stats[t][i],a=roster[i],rolls=[];for(let k=0;k<n;k++){let u=rand(s),made=u<a.ft;z.fta++;if(made){z.ftm++;ascore(s,t,i,1,act)}rolls.push({roll:u,made})}events.push({event:"ft",team:t,p:a.n,prob:a.ft,rolls,points:rolls.filter(x=>x.made).length,reason:why,retain:keepBall});return rolls.at(-1).made};
 const technicalForShortRoster=(offender,idx)=>{if(s.stats[offender][idx].pf<6||!eligibleIndices(s.stats[offender]).includes(idx))return;const recipient=1-offender;let shooter=act[recipient].reduce((i,j)=>players[recipient][j].ft>players[recipient][i].ft?j:i,act[recipient][0]);const a=players[recipient][shooter],z=s.stats[recipient][shooter],u=rand(s),made=u<a.ft;z.fta++;if(made){z.ftm++;ascore(s,recipient,shooter,1,act)}events.push({event:"technical",team:offender,p:players[offender][idx].n,reason:"阵容不足五人：六犯留场技术犯规"});events.push({event:"ft",team:recipient,p:a.n,prob:a.ft,rolls:[{roll:u,made}],points:made?1:0,reason:"六犯留场技术罚球",retain:true});};
 const rebound=(lastFT,shot)=>{if(s.clock<=0)return false;const avg=a=>a.reduce((v,i)=>v+players[a===act[t]?t:o][i].reb,0)/5;let own=avg(act[t]),other=avg(act[o]);let prob=clamp(.24+(own-other)*.0055+(p.crash==="crash"?.075:p.crash==="retreat"?-.06:0)-(lastFT?.12:0)+(shot===2?.015:0),.08,.48),team=rand(s)<prob?t:o;let idx=act[team][pick(s,act[team].map((i,slot)=>Math.pow(players[team][i].reb/72,4)*(slot>=3?1.35:1)))];s.stats[team][idx][team===t?"orb":"drb"]++;events.push({event:team===t?"orb":"drb",team,p:players[team][idx].n,prob});s.prev=team===t?"orb":"drb";s.dead=false;if(team===t){sc=14;trans=false}return team===t};
 const bad=(i,name,teamOnly=false)=>{if(teamOnly)s.teamTo[t]++;else s.stats[t][i].to++;events.push({event:"violation",team:t,p:teamOnly?"全队":roster[i].n,reason:name});s.prev="dead";s.dead=true;done=true};
 while(!done&&s.clock>0&&tries++<12){s.dead=false;
   const handlers=act[t].map((i,slot)=>{const a=roster[i];return Math.pow((a.pass*.48+a.handle*.52)/80,6)*(slot===0?2.2:slot===1?1.1:.72)*(p.handler===a.n?1.6:p.secondary===a.n?1.24:1)*(p.playerTactics?.[a.n]?.role==="organize"?1.35:1)*(.5+s.energy[t][i]/200)});
   const hs=pick(s,handlers),hi=act[t][hs],handler=roster[hi],hj=act[o][map[hs]],hd=opp[hj];
   const courtVision=handler.pass*.60+handler.handle*.40-(100-s.energy[t][hi])*.10;
   const duration=Math.round(trans?5+rand(s)*7:sc===14?5+rand(s)*8:9+rand(s)*11+(rand(s)<.045?8:0)-1.1*(p.pace||0)+Math.max(0,hd.d[3]-90)*.10);
   const late=s.q>=4&&s.clock<=45&&s.score[t]>s.score[o]&&s.score[t]-s.score[o]<=6&&d.lateFoul;
   let pressure=clamp(.044+(95-handler.handle)*.0020+(hd.d[3]-83)*.0014+(100-s.energy[t][hi])*.00042+(trans?.01:0),.035,.16);
   let early=rand(s),nonShoot=clamp(.046+(100-hd.d[3])*.00045+(d.defense==="help"?.013:0),.026,.065); 
   if(s.clock>2&&(late||early<nonShoot)){
      let secs=Math.min(s.clock-1,sc-1,late?2+Math.floor(rand(s)*3):4+Math.floor(rand(s)*6));tick(s,secs,act);sc-=secs;const df=defenseFoul(s,o,hj),flag=!late&&rand(s)<.012;
      let reason=late?"战术犯规":flag?"一级恶意犯规":rand(s)<.5?"非法手部接触":"阻挡/拉拽";
      if(flag){s.stats[o][hj].flagrant++;if(s.stats[o][hj].flagrant>=2)s.stats[o][hj].ejected=true}
      events.push({event:"foul",team:o,p:hd.n,victim:handler.n,reason,bonus:df,retain:flag||!df,pf:s.stats[o][hj].pf,qf:s.qf[o]});technicalForShortRoster(o,hj);s.dead=true;
      if(flag){ft(hi,2,true,reason);sc=14;redraw();trans=false;continue}
      if(df){if(ft(hi,2,false,"球队犯规奖励")){done=true;s.prev="dead"}else done=!rebound(true,0);if(!done)redraw();continue}
      sc=Math.max(14,sc);redraw();trans=false;continue;
   }
   if(s.clock>4&&early>=nonShoot&&early<nonShoot+(d.defense==="drop"?.012:d.defense==="help"?.008:.003)){
     let secs=Math.min(s.clock-1,sc-1,5+Math.floor(rand(s)*5));tick(s,secs,act);sc-=secs;let tech=act[t].reduce((i,j)=>roster[j].ft>roster[i].ft?j:i,act[t][0]);events.push({event:"technical",team:o,p:opp[act[o][4]].n,reason:"防守三秒"});ft(tech,1,true,"防守三秒");sc=Math.max(14,sc);s.dead=true;trans=false;continue;
   }
   if(s.clock>2&&early>=nonShoot+.013&&early<nonShoot+.013+pressure){let secs=Math.min(s.clock-1,sc-1,4+Math.floor(rand(s)*9));tick(s,secs,act);sc-=secs;let u=rand(s);
     if(u<.18){const exception=personal(s,t,hi);if(exception){s.qf[t]++;if(s.clock<=120)s.lateF[t]++;technicalForShortRoster(t,hi)}bad(hi,rand(s)<.55?"进攻撞人":"非法掩护");events.push({event:"offfoul",team:t,p:handler.n,pf:s.stats[t][hi].pf});continue}
     if(u<.31){bad(hi,rand(s)<.6?"走步":"进攻三秒");continue}
     if(u<.35&&!trans){bad(hi,"八秒违例",true);continue}
     s.stats[t][hi].to++;const steal=rand(s)<.76;if(steal)s.stats[o][hj].stl++;events.push({event:"to",team:t,p:handler.n,def:hd.n,steal,prob:pressure,roll:early});s.prev=steal?"steal":"dead";s.dead=!steal;done=true;continue;
   }
   // A possession cannot execute after its shot clock. End-period shot has to release before the horn.
   if(duration>sc&&sc<s.clock){tick(s,sc,act);bad(hi,"24秒/14秒进攻时限违例",true);continue}
   if(s.clock<=1){tick(s,s.clock,act);events.push({event:"buzzer"});done=true;continue}
   let forced=duration>=s.clock;let actual=Math.min(duration,s.clock);tick(s,actual,act);sc-=actual;
   const q=decide(s,act,t,hi,map,plans,forced,trans,sc===14), i=q.i, j=q.j,k=q.k,a=roster[i],b=opp[j],ps=s.stats[t][i],ds=s.stats[o][j],contest=q.contest,prob=q.prob,blockP=q.blockP;
   // A completed pass is not guaranteed. This is distinct from the earlier ball-handling violation/turnover stage.
   if(i!==hi){const passRisk=clamp(.014+(90-handler.pass)*.0013+(b.d[3]-83)*.00065+(contest===2?.018:contest===0?-.009:0)+(q.response==="help"?.009:0),.005,.065);const passRoll=rand(s);if(passRoll<passRisk){s.stats[t][hi].to++;const steal=rand(s)<.70;if(steal)ds.stl++;events.push({event:"to",team:t,p:handler.n,def:b.n,steal,reason:"传球路线被破坏",prob:passRisk,roll:passRoll,trace:q.trace.slice(0,7)});s.prev=steal?"steal":"dead";s.dead=!steal;done=true;continue}}
   let foulProb=clamp([.148,.068,.044,.144][k]+(a.draw-85)*.0015+(100-b.d[3])*.00065+(contest===2?.028:contest===0?-.023:0),.018,.245);
   let foul=rand(s)<foulProb;
   let block=!foul&&rand(s)<blockP,roll=rand(s),made=!block&&roll<prob,pts=k===2?3:2;
   if(foul){defenseFoul(s,o,j);technicalForShortRoster(o,j);s.dead=true}
   if(made||!foul){ps.fga++;if(k===2)ps.tpa++;ps[["open","light","heavy"][contest]]++;if(block){ds.blk++;ps.blocked++}}
   const e={event:"shot",team:t,p:a.n,def:b.n,handler:handler.n,contest:["空位","轻扰","强扰"][contest],type:shotNames[k],subtype:subNames[q.sub],tactic:q.action,response:q.response,trace:q.trace,expectedOpportunity:q.expected,actualMatchup:q.matchup,reads:q.reads,prob,blockP,roll,made,foul,trans,block,points:0};
   if(made){ps.fgm++;if(k===2)ps.tpm++;ascore(s,t,i,pts,act);e.points=pts;if(i!==hi&&rand(s)<clamp(.48+(courtVision-80)*.009+(k===2?.16:k===3?-.12:0),.28,.9)){s.stats[t][hi].ast++;e.assist=handler.n}}
   events.push(e);
   if(foul){let last=ft(i,made?1:pts,false,"投篮犯规");if(last){done=true;s.prev="dead"}else done=!rebound(true,k);if(!done)redraw()}
   else if(made){done=true;s.prev="made";s.dead=true}else done=!rebound(false,k);
 }
 if(tries>=12&&!done&&s.clock>0){const step=Math.min(s.clock,sc);tick(s,step,act);bad(act[t][0],"进攻时限违例",true)}
 s.ball=o;
 const gain=s.score[t]-before[t];s.momentum=s.momentum.map(x=>x*.87);if(gain){s.momentum[t]=clamp(s.momentum[t]+gain*.006,0,.035);s.momentum[o]*=.62;s.run[t]+=gain;s.run[o]=0}
 const rec={q:s.q,start:firstClock,clock:s.clock,team:t,before,score:[...s.score],lineup:names,events,momentum:[...s.momentum],qf:[...s.qf]};if(keep)s.history.push(rec);return rec;
}
function advance(s){if(s.clock!==0)throw Error("quarter not over");if(s.q>=4&&s.score[0]!==s.score[1])return false;s.q++;s.clock=s.q<=4?720:300;s.qf=[0,0];s.lateF=[0,0];s.otTimeouts=[0,0];s.prev="dead";s.dead=true;s.ball=s.q===2||s.q===3?1-s.first:s.q===4?s.first:rand(s)<.5?0:1;s.momentum=s.momentum.map(x=>x*.55);s.run=[0,0];for(let t=0;t<2;t++)for(let i=0;i<players[t].length;i++)s.energy[t][i]=clamp(s.energy[t][i]+(s.q===3?9:3),35,100);return true}
function validate(s){for(let t=0;t<2;t++){if(s.stats[t].reduce((a,p)=>a+p.pts,0)!==s.score[t])throw Error("score mismatch");for(const p of s.stats[t])if(p.fgm>p.fga||p.tpm>p.tpa||p.ftm>p.fta||p.pts!==2*p.fgm+p.tpm+p.ftm||p.tpm>p.fgm||p.open+p.light+p.heavy!==p.fga||p.blocked>p.fga-p.fgm)throw Error("invalid box "+p.n);if(s.seconds[t].reduce((a,b)=>a+b,0)!==5*((Math.min(s.q-1,4)*720+Math.max(0,s.q-5)*300)+(s.q<=4?720:300)-s.clock))throw Error("playing time mismatch");if(s.stats[t].reduce((v,p)=>v+p.pm,0)!==5*(s.score[t]-s.score[1-t]))throw Error("plus minus mismatch")}return true}
return{make,start,play,advance,validate,timeout,lineup,matchups,conversion,blockChance,opportunities,decide,subNames,subTypes,bonus,defenseFoul};
}

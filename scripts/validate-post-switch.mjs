// Paired high screen experiment. Sample the opening pairing before any movement,
// not successful switches, catches, scores or winners.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {database} from '../src/data.mjs';
import {createEngine,MODEL_VERSION,playerSize} from '../src/engine.mjs';
import {courtBrain} from '../src/playbook.mjs';
import {matchup,onBlock,entryRead} from '../src/spatial-post.mjs';
import {lane} from '../src/spatial-geometry.mjs';

const {values}=parseArgs({options:{samples:{type:'string'}}});
const samples=Number(values.samples??512);
if(!Number.isSafeInteger(samples)||samples<1)throw Error('--samples must be a positive integer');
const guards=['Chris Paul','derek_fisher'];
const rosters=[
  {support:['Klay','Tatum','Dirk','Wilt'],opponent:['West','Harden','Rick Barry','Durant','Robinson']},
  {support:['Ray Allen','Bird','Love','Shaq'],opponent:['Curry','Payton','Pippen','Garnett','Duncan']},
  // Compare the same help defender rested and tired without altering the card.
  ...[100,45].map(bigEnergy=>({support:['Klay','Tatum','Dirk','Wilt'],
    opponent:['West','Harden','Rick Barry','Durant','Shaq'],bigEnergy}))
];
const defenses=['switch','drop','help','stay'];
const rate=(n,d)=>d?Number((100*n/d).toFixed(2)):null;
const add=(o,key)=>o[key]=(o[key]??0)+1;
const decisions=new Set(['pass','drive','release','reset','postMove']);

function fixture(guard,defense,{support,opponent,bigEnergy=100}){
  const center=support[3];
  const teams=[[guard,...support],opponent].map(ids=>ids.map(id=>database.players[id]));
  const G=createEngine(teams,{},{simulation:'spatial',halfCourt:true});
  const common={pace:0,crash:'balanced',emphasis:'balanced'};
  const plans=[
    {...common,lineup:teams[0].map(p=>p.n),defense:'stay',handler:guard,playFocus:'roll',
      playerTactics:{[guard]:{role:'organize',usage:'normal'},[center]:{role:'roller',usage:'normal'}}},
    {...common,lineup:opponent,defense}
  ];
  function open(seed){
    const s=G.make(seed,{[opponent[4]]:bigEnergy}),w=G.begin(s,plans,false);
    return {s,w,paired:w.handler===0&&w.partner===4&&w.action==='roll'};
  }
  return {guard,defense,center,bigEnergy,G,plans,cards:teams.flat(),open};
}

// Look at the physical defender on each relevant tick. A successful swap of
// assignments is insufficient if the center is still covered by the big.
function run(f,seed){
  const {guard,center,G,plans,cards}=f;
  const {s,w,paired}=f.open(seed);
  assert.ok(paired);
  const small=5+w.map[0],big=5+w.map[4];
  const trial={screen:false,switched:false,loss:false};
  const geometry=()=>{
    const m=matchup(w,cards,4,playerSize);
    return {coverage:m.coverage,def:cards[m.j].n,mismatch:m.bigMismatch,
      switchedMismatch:trial.switched&&m.j===small&&m.bigMismatch,
      low:onBlock(w,w.players[4]),sizeGap:m.sizeGap};
  };
  let observing=true,pending=false,finished=false;
  for(let step=0;step<3000;step++){
    const {events,record}=G.step(s,plans,false,false,false);
    for(const e of events){
      if(!observing)break;
      if(['orb','drb','inbound','foul','ft','buzzer'].includes(e.event)){
        observing=false;
        break;
      }
      if(e.event==='screen'&&e.screener===center&&e.p===guard)trial.screen=true;
      if(e.event==='switch'&&e.screener===center&&e.p===guard){
        assert.ok(trial.screen&&e.def===cards[small].n);
        trial.switchCalled=true;
        // A whistle in the same tick can reset the map before the next read.
        trial.switched=w.map[4]===small-5&&w.map[0]===big-5;
        assert.ok(trial.switched||events.some(x=>x.event==='foul'||x.event==='inbound'));
      }
      if(e.event==='to'||e.event==='violation'){
        trial.loss=true;
        if(pending)trial.deliveryLoss=true;
        if(trial.catch)trial.afterCatchLoss=true;
        observing=false;
        break;
      }
      if(!trial.screen)continue;
      if(e.event==='catch'&&trial.catch){
        // A completed kick-out ends the center's first touch. Later decisions
        // and turnovers belong to a different ball handler.
        observing=false;break;
      }
      if(e.p===guard&&!trial.read&&decisions.has(e.event)){
        const path=lane(w,w.players[0],w.players[4]);
        const entry=entryRead(w,cards,4,playerSize,path);
        trial.read={...geometry(),fronted:!!entry?.fronted,highWindow:!!entry?.highWindow,
          clear:entry?.coverage==='single'&&entry.sizeRead&&!entry.fronted&&path.clearance>=.8,
          noticed:events.some(x=>x.event==='sealRead'&&x.p===guard&&x.receiver===center),
          feed:e.event==='pass'&&e.to===center};
      }
      if(trial.swing&&e.p===trial.swing&&decisions.has(e.event)&&!trial.relay){
        const i=cards.findIndex(a=>a.n===trial.swing),path=lane(w,w.players[i],w.players[4]);
        const entry=entryRead(w,cards,4,playerSize,path);
        const current=geometry();
        trial.relay={clean:current.switchedMismatch&&current.low&&current.coverage==='single'&&
          entry?.sizeRead===true&&!entry.fronted,clear:path.clearance>=.8,feed:e.event==='pass'&&e.to===center};
        if(!trial.relay.feed){observing=false;break;}
      }
      if(e.event==='pass'&&!trial.delivery){
        // Direct feeds and the first read following a perimeter reversal are
        // disjoint. Never count a second attempt or a putback in either set.
        if(e.from===guard&&e.to!==center){trial.swing=e.to;continue;}
        if(e.to!==center){observing=false;break;}
        trial.delivery={...geometry(),fronted:e.fronted};
        pending=true;
      }
      if(e.event==='catch'&&pending){
        assert.ok(e.from===(trial.swing??guard)&&e.p===center);
        trial.catch=geometry();
        pending=false;
      }
      if(e.event==='insideRead'&&e.p===center&&trial.catch?.low&&!trial.inside){
        const observed=geometry();
        assert.equal(e.def,observed.def);
        assert.equal(e.bigMismatch,observed.mismatch);
        trial.inside={...observed,choice:e.insideChoice};
      }
      if(e.event==='shot'){
        if(e.p===center&&trial.catch)trial.shot=e.type;
        observing=false;
      }
    }
    if(record){finished=true;break;}
  }
  assert.ok(finished,'Unfinished possession');
  G.validate(s);
  assert.deepEqual(s.poss,[1,0]);
  return trial;
}

const count=(rows,fn)=>rows.filter(fn).length;
function choices(rows){
  const counts={finish:0,post:0,drive:0,pass:0};
  for(const row of rows)add(counts,row.inside.choice);
  return {n:rows.length,...counts,attackPct:rate(counts.post+counts.finish+counts.drive,rows.length),
    postPct:rate(counts.post,rows.length),passPct:rate(counts.pass,rows.length)};
}
function summary(rows){
  const screens=rows.filter(x=>x.screen),reads=screens.filter(x=>x.read);
  const mismatch=reads.filter(x=>x.read.switchedMismatch);
  const feeds=screens.filter(x=>x.delivery&&!x.swing),catches=feeds.filter(x=>x.catch);
  const wings=screens.filter(x=>x.relay),clean=wings.filter(x=>x.relay.clean);
  const relayFeeds=clean.filter(x=>x.relay.feed),relayInside=relayFeeds.filter(x=>x.inside);
  const low=catches.filter(x=>x.catch.low),inside=low.filter(x=>x.inside);
  const byCoverage={};
  for(const c of ['single','help','double','open']){
    const section=inside.filter(x=>x.inside.coverage===c);
    if(section.length)byCoverage[c]=choices(section);
  }
  const byLane={},clear=mismatch.filter(x=>x.read.clear);
  for(const group of ['highWindow','fronted','notFronted']){
    const section=mismatch.filter(x=>(x.read.highWindow?'highWindow':x.read.fronted?'fronted':'notFronted')===group);
    if(section.length)byLane[group]={n:section.length,
      feedPct:rate(count(section,x=>x.read.feed),section.length)};
  }
  return {
    n:rows.length,screens:screens.length,switchCalls:count(screens,x=>x.switchCalled),switches:count(screens,x=>x.switched),
    firstRead:{n:reads.length,noticed:count(reads,x=>x.read.noticed),bigMismatch:count(reads,x=>x.read.mismatch),
      switchedMismatch:mismatch.length,switchedAndNoticed:count(mismatch,x=>x.read.noticed),
      feedPct:rate(count(reads,x=>x.read.feed),reads.length),
      feedOnSwitchMismatchPct:rate(count(mismatch,x=>x.read.feed),mismatch.length),
      clearSingle:clear.length,clearSingleFeeds:count(clear,x=>x.read.feed),byLane},
    firstFeed:{n:feeds.length,perScreenPct:rate(feeds.length,screens.length),
      switchedMismatch:count(feeds,x=>x.delivery.switchedMismatch),caught:catches.length,
      losses:count(feeds,x=>x.deliveryLoss),completionPct:rate(catches.length,feeds.length)},
    lowCatches:low.length,lowCatchesVsSwitchedGuard:count(low,x=>x.catch.switchedMismatch),
    firstInsideChoice:choices(inside),vsSwitchedGuard:choices(inside.filter(x=>x.inside.switchedMismatch)),
    byCoverage,centerShotAfterCatch:count(catches,x=>x.shot),lossAfterCatch:count(catches,x=>x.afterCatchLoss),
    singleAtChoice:choices(inside.filter(x=>x.inside.switchedMismatch&&x.inside.coverage==='single')),
    wingReversal:{reads:wings.length,notFrontedSingle:clean.length,clearLane:count(clean,x=>x.relay.clear),feed:relayFeeds.length,
      feedPct:rate(relayFeeds.length,clean.length),caught:count(relayFeeds,x=>x.catch),
      deliveryLoss:count(relayFeeds,x=>x.deliveryLoss),lossAfterCatch:count(relayFeeds,x=>x.afterCatchLoss),
      firstInsideChoice:choices(relayInside),stillSingle:choices(relayInside.filter(x=>x.inside.switchedMismatch&&x.inside.coverage==='single'))}
  };
}

const scenarios=rosters.flatMap(r=>guards.flatMap(guard=>(r.bigEnergy?['switch']:defenses).map(d=>fixture(guard,d,r))));
const original=JSON.stringify(scenarios.map(f=>f.cards));
const paired=[];
let candidates=0;
while(paired.length<samples){
  if(candidates>=samples*100)throw Error('Insufficient matched guard/center opening calls');
  const seed=Math.imul(++candidates,0x9e3779b9)>>>0;
  if(scenarios.every(f=>f.open(seed).paired))paired.push(seed);
}
const results=scenarios.map(f=>{
  const rows=paired.map(seed=>{
    try{return run(f,seed);}
    catch(error){throw Error(JSON.stringify({guard:f.guard,defense:f.defense,seed})+' '+error.message,{cause:error});}
  });
  return {center:f.center,guard:f.guard,defense:f.defense,big:f.cards[9].n,bigEnergy:f.bigEnergy,...summary(rows)};
});
assert.equal(JSON.stringify(scenarios.map(f=>f.cards)),original);
console.log(JSON.stringify({version:MODEL_VERSION,simulation:'spatial',halfCourt:true,samples,candidates,
  seeds:'Math.imul(i,0x9e3779b9)>>>0, i=1..candidates',
  guards:guards.map(id=>{const p=database.players[id];return {id,pass:p.pass,handle:p.handle,brain:courtBrain(p).id};}),
  rosters,
  wingReversal:'独立分支。侧翼首次决策时，低位中锋仍由原小后卫就近防守，真实错位、单防、sizeRead 且无绕前。另列传球线净空至少 0.8 米的 clearLane 数量。highWindow 是绕前后可高吊，不能混作无绕前。',
  design:'各组使用同一批种子，只在启动时筛选两位控卫都实际发起、同一中锋担任顺下搭档的球权。未按掩护、换防、接球或结果筛选。每次独立首回合，含完整统计校验。',
  definitions:'只跟踪首轮掩护至首次投篮、死球或失误。首读是掩护后控卫首次决策；首传允许先运球或重组，不含其他球员中转。换防错位须换防事件、对位互换及当下最近防守人确为原领防后卫且 bigMismatch 成立。低位接球按 onBlock；首次内线决策不重复计背打后再读。进攻含直接终结、背打及突破。比率单位为 %，无分母记 null。',
  results}));

/** Cross-version engine diagnostic. Never writes rosters, player names or game logs. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const args=process.argv.slice(2);
const usage='node scripts/validate-balance.mjs [--blocks 24] [--root path-to-source-tree]';
let blocks=24,root=fileURLToPath(new URL('../',import.meta.url));
for(let i=0;i<args.length;i+=2){
  const value=args[i+1];
  if(!value||value.startsWith('--'))throw Error(usage);
  if(args[i]==='--blocks')blocks=Number(value);
  else if(args[i]==='--root')root=resolve(value);
  else throw Error(usage);
}
if(!Number.isSafeInteger(blocks)||blocks<1||blocks*3>0xffffffff)throw Error(usage);
const source=file=>pathToFileURL(resolve(root,'src',file)).href;
const {createEngine,MODEL_VERSION}=await import(source('engine.mjs'));
const {database,generateExampleRosters}=await import(source('data.mjs'));
const poolSize=Object.keys(database.players).length;
const seedAt=i=>(Math.imul(i+1,0x9e3779b9)+42133791)>>>0||1;
const modes=['balanced','crash','retreat'],sample=[],drafted=new Set();
const shots=()=>({fga:0,threePA:0,blocks:0});
const results=()=>({possessions:0,points:0,opponentPossessions:0,opponentPoints:0,
  orb:0,lost:0,ftOrb:0,ftLost:0,nextPossessions:0,nextTransitionShots:0,nextPoints:0,transitionPoints:0});

function simulate(group,teams,engine,cards,side,mode,seed){
  const out=group.modes[mode],s=engine.start(engine.make(seed)),other=1-side;
  const plans=[0,5].map(start=>teams.map((roster,t)=>({
    lineup:roster.slice(start,start+5).map(p=>p.n),pace:0,emphasis:'balanced',
    defense:'stay',crash:t===side?mode:'balanced'
  })));
  const game=shots();
  let orb=0,lost=0;
  do{
    // A defensive rebound can only start a break in the same period.
    let afterLoss=false;
    while(s.clock>0){
      const r=engine.play(s,plans[s.q<=4&&s.clock<=360?1:0],false);
      if(afterLoss){
        assert.equal(r.team,other);
        const points=r.score[other]-r.before[other];
        out.nextPossessions++;
        out.nextPoints+=points;
        // One observation per possession, including turnovers, free throws and putbacks.
        if(r.events.some(e=>e.event==='shot'&&e.trans)){
          out.nextTransitionShots++;
          out.transitionPoints+=points;
        }
      }
      afterLoss=false;
      for(const [i,e] of r.events.entries()){
        if(r.team===side&&(e.event==='orb'||e.event==='drb')){
          const ft=r.events[i-1]?.event==='ft';
          if(e.event==='orb'){orb++;if(ft)out.ftOrb++}
          else {lost++;if(ft)out.ftLost++;afterLoss=r.clock>0}
        }
        if(e.event!=='shot'||(e.foul&&!e.made))continue;
        const p=cards.get(e.p);
        assert.ok(p?.season&&Number.isInteger(p.decade),'Missing representative season');
        for(const z of [game,group.overall,group.byType[e.type]??=shots(),
          group.bySeason[p.season]??=shots(),group.byDecade[p.decade]??=shots()]){
          z.fga++;
          if(e.type==='三分')z.threePA++;
          if(e.block)z.blocks++;
        }
      }
    }
    engine.validate(s);
  }while(engine.advance(s));
  const sum=(rows,key)=>rows.reduce((n,p)=>n+p[key],0);
  const all=s.stats.flat();
  assert.equal(game.fga,sum(all,'fga'));
  assert.equal(game.threePA,sum(all,'tpa'));
  assert.equal(game.blocks,sum(all,'blk'));
  assert.equal(game.blocks,sum(all,'blocked'));
  assert.equal(orb,sum(s.stats[side],'orb'));
  assert.equal(lost,sum(s.stats[other],'drb'));
  out.orb+=orb;
  out.lost+=lost;
  out.possessions+=s.poss[side];
  out.points+=s.score[side];
  out.opponentPossessions+=s.poss[other];
  out.opponentPoints+=s.score[other];
  group.overall.possessions+=s.poss[0]+s.poss[1];
  group.overall.points+=s.score[0]+s.score[1];
  group.overall.overtimes+=s.q-4;
}

for(let i=0;i<blocks;i++){
  const draftSeed=seedAt(3*i);
  const teams=generateExampleRosters({teamCount:2,rosterSize:10,draftSeed,candidateSpan:poolSize});
  const cards=new Map(teams.flat().map(p=>[p.n,p])),engine=createEngine(teams);
  for(const id of cards.keys())drafted.add(id);
  const group={overall:{...shots(),possessions:0,points:0,overtimes:0},bySeason:{},byDecade:{},byType:{},
    modes:Object.fromEntries(modes.map(mode=>[mode,results()]))};
  for(const side of [0,1])for(const mode of modes){
    const seed=seedAt(3*i+1+side);
    try{simulate(group,teams,engine,cards,side,mode,seed)}
    catch(error){throw Error(JSON.stringify({draftSeed,side,mode,seed})+' '+error.message,{cause:error})}
  }
  sample.push(group);
}

// Ratio of pooled counts. Leave an entire draft (both sides, all three settings)
// out together, also when computing the uncertainty of a paired difference.
function statistics(rows){
  const total={};
  for(const row of rows)for(const [key,value] of Object.entries(row))total[key]=(total[key]??0)+value;
  const leave=rows.map(row=>Object.fromEntries(Object.keys(total).map(k=>[k,total[k]-row[k]])));
  return {total,leave};
}
const rounded=n=>Number(n.toFixed(4));
function estimate(stats,fn,reference,percentage=false){
  const value=(x,y)=>fn(x)-(y?fn(y):0);
  const mean=value(stats.total,reference?.total);
  const replicates=stats.leave.map((r,i)=>value(r,reference?.leave[i]));
  const n=replicates.length;
  if(!Number.isFinite(mean))return {mean:null,ci95:null};
  if(n<2||!replicates.every(Number.isFinite))return {mean:rounded(mean),ci95:null};
  const center=replicates.reduce((a,b)=>a+b,0)/n;
  const half=1.96*Math.sqrt((n-1)/n*replicates.reduce((sum,x)=>sum+(x-center)**2,0));
  // A percentage cannot leave [0,100]. Paired differences may be negative.
  const limit=x=>percentage?Math.max(reference?-100:0,Math.min(100,x)):x;
  return {mean:rounded(mean),ci95:[rounded(limit(mean-half)),rounded(limit(mean+half))]};
}
const threeShare=r=>100*r.threePA/r.fga,blockRate=r=>100*r.blocks/r.fga;
function breakdown(key){
  const labels=[...new Set(sample.flatMap(b=>Object.keys(b[key])))].sort();
  return Object.fromEntries(labels.map(label=>{
    const rows=sample.map(b=>b[key][label]??shots()),stats=statistics(rows);
    const {fga,threePA,blocks}=stats.total;
    const counts={drafts:rows.filter(x=>x.fga>0).length,fga};
    return [label,key==='byType'?{...counts,blocks,blockPct:estimate(stats,blockRate,null,true)}:
      {...counts,threePA,threeSharePct:estimate(stats,threeShare,null,true)}];
  }));
}
const offense=r=>100*r.points/r.possessions,defense=r=>100*r.opponentPoints/r.opponentPossessions;
const metrics={
  orbPct:r=>100*r.orb/(r.orb+r.lost),orbPer100:r=>100*r.orb/r.possessions,
  nextTransitionShotPct:r=>100*r.nextTransitionShots/r.nextPossessions,
  nextOpponentPPP:r=>r.nextPoints/r.nextPossessions,
  nextOpponentPPPWithTransitionShot:r=>r.transitionPoints/r.nextTransitionShots,
  pointsPer100:offense,allowedPer100:defense,netPer100:r=>offense(r)-defense(r)
};
const summarize=(stats,reference)=>Object.fromEntries(Object.entries(metrics)
  .map(([name,fn])=>[name,estimate(stats,fn,reference,name.endsWith('Pct'))]));
const overall=statistics(sample.map(b=>b.overall));
const modesReport={},pairedVsBalanced={};
const baseline=statistics(sample.map(b=>b.modes.balanced));
for(const mode of modes){
  const stats=mode==='balanced'?baseline:statistics(sample.map(b=>b.modes[mode]));
  modesReport[mode]={counts:stats.total,...summarize(stats)};
  if(mode!=='balanced')pairedVsBalanced[mode]=summarize(stats,baseline);
}
console.log(JSON.stringify({
  version:MODEL_VERSION,blocks,games:6*blocks,poolSize,playersDrafted:drafted.size,
  design:'每组从整个卡池按位置抽两支十人队，双方轮流为实验侧，各用同一种子对照三种篮板策略。对手均衡，双方常速、均衡进攻、盯防。每节后半段换第二套五人，加时用首发。',
  definitions:[
    '整体、封盖和投篮覆盖全部场次的双方。三分占比按出手者代表赛季，年代按赛季结束年。FGA 排除投篮犯规未中。封盖按 shot.block 记录。',
    '篮板指标仅看实验侧。前板率以全部实际篮板机会为分母，含罚球篮板。丢板后取同节对手下一完整球权，出现过 shot.trans 即记一次转换出手，含投篮犯规未中。球权得分含罚球、二次进攻和零分球权。',
    '每百回合得失分分别用本队和对手球权。均值按合计数求比率。差值为实验策略减均衡，百分率的差为百分点。95% 区间按整组删一法估计标准误，正态近似，百分率按可行范围截断。样本稀少时仅供参考，分母不足返回 null。'
  ],
  overall:{...overall.total,threeSharePct:estimate(overall,threeShare,null,true),blockPct:estimate(overall,blockRate,null,true),
    blocksPer100:estimate(overall,r=>100*r.blocks/r.possessions),pointsPer100:estimate(overall,offense)},
  byType:breakdown('byType'),byDecade:breakdown('byDecade'),bySeason:breakdown('bySeason'),
  modes:modesReport,pairedVsBalanced
},null,2));

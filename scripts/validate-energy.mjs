/** Pair engines against one fixed card set, even if the other checkout has older data. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const usage='node scripts/validate-energy.mjs [--games positive-integer] [--root source-directory]';
const args=process.argv.slice(2);
let games=24,root=fileURLToPath(new URL('../',import.meta.url));
for(let i=0;i<args.length;i+=2){
  const value=args[i+1];
  if(!value||value.startsWith('--'))throw Error(usage);
  if(args[i]==='--games')games=Number(value);
  else if(args[i]==='--root')root=resolve(value);
  else throw Error(usage);
}
if(!Number.isSafeInteger(games)||games<1||3*Math.ceil(games/2)>0xffffffff)throw Error(usage);
const source=file=>pathToFileURL(resolve(root,'src',file)).href;
const {createEngine,MODEL_VERSION}=await import(source('engine.mjs'));
const {database,generateExampleRosters}=await import('../src/data.mjs');
const poolSize=Object.keys(database.players).length;
const seedAt=i=>(Math.imul(i+1,0x9e3779b9)+42133791)>>>0||1;
const modes=['full','short','rest','press'];
const sum=values=>values.reduce((a,b)=>a+b,0);
const avg=values=>sum(values)/values.length;
const starterPositions=[0,1,2,3,4];

function plan(roster,mode,resting,slots){
  const lineup=starterPositions.map(i=>{
    const sub=resting&&mode!=='full'&&(mode==='rest'||slots.includes(i));
    return roster[sub?i+5:i].n;
  });
  return {lineup,pace:0,emphasis:'balanced',defense:mode==='press'?'press':'stay',crash:'balanced'};
}

function quarter(){
  return {seconds:0,poss:0,oppPoss:0,pts:0,oppPts:0,fga:0,fgm:0,tpm:0,oppFga:0,oppFgm:0,oppTpm:0};
}
function record(q,r,side){
  q.seconds+=r.start-r.clock;
  if(r.team===side)q.poss++;else q.oppPoss++;
  q.pts+=r.score[side]-r.before[side];
  q.oppPts+=r.score[1-side]-r.before[1-side];
  for(const e of r.events){
    if(e.event!=='shot'||(!e.made&&e.foul))continue;
    const own=e.team===side;
    q[own?'fga':'oppFga']++;
    if(e.made){
      q[own?'fgm':'oppFgm']++;
      if(e.type==='三分')q[own?'tpm':'oppTpm']++;
    }
  }
}

function simulate(G,teams,slots,seed,side,mode){
  const s=G.start(G.make(seed));
  const starters=()=>s.energy[side].slice(0,5);
  const seconds=()=>s.seconds[side].slice(0,5);
  const plans=[false,true].map(resting=>teams.map((team,t)=>plan(team,t===side?mode:'short',resting,slots)));
  const result={games:1},q4=quarter(),together=quarter();
  let opening,openingSeconds,openingFga,openingScore;
  do{
    let resting=false;
    if(s.q===4){
      opening=starters();
      openingSeconds=sum(seconds());
      openingFga=sum(s.stats[side].map(p=>p.fga));
      openingScore=[...s.score];
      result.q4Start=avg(opening);
    }
    while(s.clock>0){
      // No arbitrary substitutions on a live ball. Record actual minutes, not target minutes.
      if(s.dead)resting=s.q<=3&&s.clock<=450&&s.clock>270;
      const r=G.play(s,plans[Number(resting)],false);
      if(s.q===4){
        record(q4,r,side);
        const now=sum(seconds());
        // A foul-out can change the five in the middle of a possession.
        if(now-openingSeconds===5*(r.start-r.clock))record(together,r,side);
        openingSeconds=now;
      }
    }
    G.validate(s);
    assert.ok(s.energy.every(team=>team.every(x=>Number.isFinite(x)&&x>=0&&x<=100)));
    if(s.q<=4)result['q'+s.q+'End']=avg(starters());
    if(s.q===4){
      assert.equal(q4.seconds,720);
      assert.equal(q4.pts,s.score[side]-openingScore[side]);
      assert.equal(q4.oppPts,s.score[1-side]-openingScore[1-side]);
      assert.equal(q4.fga,sum(s.stats[side].map(p=>p.fga))-openingFga);
      const played=seconds(),end=starters();
      result.regulationMinutes=avg(played)/60;
      result.disqualified=s.stats[side].slice(0,5).filter(p=>p.pf>=6||p.ejected).length;
      const heavy=starterPositions.filter(i=>played[i]>=45*60);
      result.heavyCount=heavy.length;
      result.heavyOpening=sum(heavy.map(i=>opening[i]));
      result.heavyEnd=sum(heavy.map(i=>end[i]));
    }
  }while(G.advance(s));
  result.overtimes=s.q-4;
  result.finalMinutes=avg(seconds())/60;
  result.finalEnergy=avg(starters());
  for(const [prefix,stats] of [['q4',q4],['together',together]]){
    for(const [key,value] of Object.entries(stats))result[prefix+'_'+key]=value;
  }
  return result;
}

const drafted=new Set(),groups=[];
function add(out,row){
  for(const [key,value] of Object.entries(row))out[key]=(out[key]??0)+value;
  return out;
}
for(let i=0;i<Math.ceil(games/2);i++){
  const draftSeed=seedAt(3*i);
  const teams=generateExampleRosters({teamCount:2,rosterSize:10,draftSeed,candidateSpan:poolSize});
  const G=createEngine(teams);
  for(const p of teams.flat())drafted.add(p.n);
  // Vary which three positions have a reserve without looking at skill or stamina.
  const slots=[0,2,4].map(j=>(j+i)%5);
  const group=Object.fromEntries(modes.map(mode=>[mode,{}]));
  for(let side=0;side<2&&2*i+side<games;side++){
    const seed=seedAt(3*i+1+side);
    for(const mode of modes){
      try{add(group[mode],simulate(G,teams,slots,seed,side,mode))}
      catch(error){throw Error(JSON.stringify({draftSeed,seed,side,mode})+' '+error.message,{cause:error})}
    }
  }
  groups.push(group);
}

const metrics={
  starterMinutes:r=>r.regulationMinutes/r.games,
  starterFinalMinutes:r=>r.finalMinutes/r.games,
  starterDisqualifiedPct:r=>100*r.disqualified/(5*r.games),
  starters45PlusPct:r=>100*r.heavyCount/(5*r.games),
  starters45PlusQ4Start:r=>r.heavyOpening/r.heavyCount,
  starters45PlusQ4End:r=>r.heavyEnd/r.heavyCount,
  q4TogetherMinutes:r=>r.together_seconds/(60*r.games)
};
for(const key of ['q1End','q2End','q3End','q4Start','q4End','finalEnergy'])metrics[key]=r=>r[key]/r.games;
for(const prefix of ['q4','together']){
  const offense=r=>100*r[prefix+'_pts']/r[prefix+'_poss'];
  const defense=r=>100*r[prefix+'_oppPts']/r[prefix+'_oppPoss'];
  metrics[prefix+'PointsPer100']=offense;
  metrics[prefix+'AllowedPer100']=defense;
  metrics[prefix+'NetPer100']=r=>offense(r)-defense(r);
  metrics[prefix+'EfgPct']=r=>100*(r[prefix+'_fgm']+.5*r[prefix+'_tpm'])/r[prefix+'_fga'];
  metrics[prefix+'OppEfgPct']=r=>100*(r[prefix+'_oppFgm']+.5*r[prefix+'_oppTpm'])/r[prefix+'_oppFga'];
}
const round=x=>Number.isFinite(x)?Number(x.toFixed(3)):null;
const totals={},estimates={};
for(const mode of modes){
  const total=groups.reduce((all,g)=>add(all,g[mode]),{});
  assert.equal(total.games,games);
  totals[mode]=total;
  const counts={games,overtimes:total.overtimes,starters45Plus:total.heavyCount,disqualified:total.disqualified};
  for(const [k,v] of Object.entries(total))if(k.includes('_'))counts[k]=v;
  estimates[mode]={counts,...Object.fromEntries(Object.entries(metrics).map(([k,fn])=>[k,round(fn(total))]))};
}

// Paired delete-one-draft jackknife. Keep both directions of a matchup together.
function compare(mode,reference){
  const diff=(a,b,fn)=>fn(a)-fn(b);
  const omit=(total,group)=>Object.fromEntries(Object.keys(total).map(k=>[k,total[k]-group[k]]));
  const a=totals[mode],b=totals[reference],n=groups.length;
  const leave=groups.map(g=>[omit(a,g[mode]),omit(b,g[reference])]);
  return Object.fromEntries(Object.entries(metrics).map(([key,fn])=>{
    const mean=diff(a,b,fn),values=leave.map(([x,y])=>diff(x,y,fn));
    const center=avg(values);
    const half=1.96*Math.sqrt((n-1)/n*sum(values.map(v=>(v-center)**2)));
    const ci95=n>1&&Number.isFinite(half)?[round(mean-half),round(mean+half)]:null;
    return [key,{mean:round(mean),ci95}];
  }));
}
console.log(JSON.stringify({
  version:MODEL_VERSION,gamesPerCondition:games,games:games*modes.length,drafts:groups.length,
  poolSize,playersDrafted:drafted.size,
  design:[
    '从全库按位置抽两支十人队。每组轮流以双方为实验队，奇数场时末组仅取一侧。同一实验侧四种条件复用同一种子。双方常速、均衡进攻、均衡冲抢，满体力开局，不主动暂停。',
    '对手固定八人盯防。full 首发打满，short 八人盯防，rest 十人主动休息，press 仅把 short 的实验侧改为全场紧逼。',
    '前三节在剩余 7 分 30 秒至 4 分 30 秒的窗口内休息，死球才换人。八人方案替换三个位置，按阵容组轮换位置。十人方案换下全部首发。第四节与加时首发回归。犯满或驱逐后由引擎替补。'
  ],
  definitions:[
    '首发均值按固定五人计算，含提前离场者。starterMinutes 和 45 分钟分组只算常规时间。节末体力在休息前记录，q4Start 在节间恢复后记录。starterFinalMinutes、finalEnergy 含加时。',
    'q4 为第四节全队数据。together 仅取该节五名首发覆盖全部计时的球权。每百回合得失分分别按己方和对方球权合计，eFG% 为（命中数 + 0.5 × 三分命中数）/ 出手数 × 100。时间分组和同场子样本受犯规、换人影响。',
    '差值为前者减后者，百分率相减为百分点。95% 区间按阵容组配对删一法估计标准误，正态近似。样本稀少时仅供参考，分母或组数不足返回 null。'
  ],
  modes:estimates,paired:{
    shortMinusFull:compare('short','full'),restMinusFull:compare('rest','full'),
    restMinusShort:compare('rest','short'),pressMinusShort:compare('press','short')
  }
},null,2));

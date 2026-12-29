/** Read-only Hall of Fame over committed Expedition records. No replay, seed,
 * future route, raw ratings, or live-game state appears in the public result. */
import {gameMvp,campaignMvp} from './mode-awards.mjs';
import {validPlayingTime} from './spatial-record.mjs';
import {expeditionChallengeProgress,expeditionChallengeCatalog} from './expedition-challenges.mjs';
const VERSION=1;
const guest='favor-lebron-michael-curry';
const text=v=>typeof v==='string'&&v.length>0;
const int=v=>Number.isSafeInteger(v)&&v>=0;
const id=p=>p?.id??p?.n;
const identity=p=>p?.canonicalId??id(p);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const blankCount=()=>({games:0,wins:0,losses:0,longestWinStreak:0});
const blankRecord=()=>({points:null,assists:null,rebounds:null,bestLineup:null});
const fields=['pts','orb','drb','ast','stl','blk','fgm','fga','ftm','fta','pf','to'];
const playerCard=(p,ref)=>({id:id(ref??p)??id(p),canonicalId:identity(p),name:ref?.cn??ref?.name??ref?.fullName??p?.name??p?.cn??p?.fullName??id(p),fullName:ref?.fullName??p?.fullName??p?.name??id(p),season:p?.season??ref?.season??null});
function validRun(x){const s=x?.state;return text(x?.id)&&s?.schema===1&&int(s.revision)&&Array.isArray(s.matches)&&Array.isArray(s.roster)&&s.pool&&typeof s.pool==='object'&&!Array.isArray(s.pool)}
function validMatch(m){const s=m?.result?.score,w=m?.result?.winner;return Array.isArray(s)&&s.length===2&&s.every(int)&&s[0]!==s[1]&&(w===0||w===1)&&w===(s[0]>s[1]?0:1)}
const terminal=s=>['won','lost'].includes(s.phase)||(s.phase==='review'&&['won','lost'].includes(s.reviewNext));
const champion=s=>s.mainWon===true||s.phase==='won'||s.phase==='review'&&s.reviewNext==='won';
const publicRef=(row,m,index)=>({runId:row.id,matchIndex:index,round:int(m.round)&&m.round>0?m.round:index+1,opponent:text(m.opponent)?m.opponent:'未知对手',score:[...m.result.score]});
function statsSide(m,side,refByCanonical){
 const roster=m.teams?.[side],stats=m.result?.stats?.[side],seconds=m.result?.seconds?.[side];
 if(!Array.isArray(roster)||!Array.isArray(stats)||!Array.isArray(seconds)||stats.length!==roster.length||seconds.length!==stats.length)return null;
 if(roster.some(p=>!text(id(p))||!text(identity(p)))||new Set(roster.map(id)).size!==roster.length||new Set(stats.map(p=>p?.n)).size!==stats.length)return null;
 const rows=[];
 for(let i=0;i<stats.length;i++){
  const p=stats[i],card=roster.find(c=>id(c)===p?.n);
  if(!card||!validPlayingTime(seconds[i],m.result.simulation)||fields.some(f=>!int(p?.[f])))return null;
  if(seconds[i]===0&&fields.some(f=>p[f]>0))return null;
  rows.push({stat:p,card,player:playerCard(card,refByCanonical.get(identity(card))),seconds:seconds[i]});
 }
 if(rows.reduce((sum,x)=>sum+x.stat.pts,0)!==m.result.score[side])return null;
 return rows;
}
function peak(target,key,item){
 const old=target[key];
 if(!old||item.value>old.value||item.value===old.value&&cmp(item.player?.canonicalId??'',old.player?.canonicalId??'')<0)target[key]=item;
}
function countAward(map,player,bucket){
 const key=player.canonicalId;if(!text(key))return;
 const row=map.get(key)??{player,main:0,hidden:0,games:0};
 row[bucket]++;row.games++;map.set(key,row);
}
/** Attribute whole possessions to the actual five observed at possession start.
 * The engine records only starting units for some foul-induced substitutions:
 * explicitly label this measure, not conventional on-court plus/minus.
 */
export function lineupHallCandidate(match){
 if(!validMatch(match)||!Array.isArray(match.result.history)||!Array.isArray(match.teams?.[0]))return null;
 const roster=new Map(match.teams[0].map(p=>[id(p),p])),units=new Map();
 for(const frame of match.result.history){
  if(frame?.event==='timeout')continue;
  const a=frame?.lineup?.[0],before=frame?.before,after=frame?.score;
  if(!Array.isArray(a)||a.length!==5||new Set(a).size!==5||!a.every(x=>roster.has(x))||
     !Array.isArray(before)||before.length!==2||!before.every(int)||!Array.isArray(after)||after.length!==2||!after.every(int)||
     after.some((v,i)=>v<before[i]||v>match.result.score[i])||![0,1].includes(frame.team))continue;
  const players=a.map(x=>roster.get(x));
  const people=players.map(identity);
  if(people.some(x=>!text(x))||new Set(people).size!==5)continue;
  const key=JSON.stringify(people.slice().sort(cmp));
  const unit=units.get(key)??{players:players.map(p=>playerCard(p)),possessions:0,netPoints:0,basis:'possession-start'};
  unit.possessions++;unit.netPoints+=(after[0]-before[0])-(after[1]-before[1]);units.set(key,unit);
 }
 return [...units.values()].filter(x=>x.possessions>=10).sort((a,b)=>b.netPoints/b.possessions-a.netPoints/a.possessions||b.possessions-a.possessions||cmp(JSON.stringify(a.players.map(identity)),JSON.stringify(b.players.map(identity))))[0]??null;
}
function validLineup(c){
 return c?.basis==='possession-start'&&Array.isArray(c.players)&&c.players.length===5&&new Set(c.players.map(identity)).size===5&&c.players.every(p=>text(identity(p))&&text(id(p)))&&int(c.possessions)&&c.possessions>=10&&Number.isSafeInteger(c.netPoints);
}
function challengeEvidence(s){
 try{return expeditionChallengeProgress(s)??null}catch{return null}
}
// New achievement dashboard: ordinary competitive games, warm-up and hidden
// games have separate denominators. Keep the legacy Hall 'main' untouched.
const statKeys=['points','assists','rebounds','steals','blocks','fgm','fga','ftm','fta','turnovers','fouls'];
const zeroStats=()=>Object.fromEntries(statKeys.map(k=>[k,0]));
const bucketStats=()=>({...blankCount(),...zeroStats(),pointsAgainst:0,completeBoxGames:0,missingBoxGames:0,threeMade:0,threeAttempts:0,threeBoxGames:0,seconds:0,doubleDoubles:0,tripleDoubles:0,mvpAwards:0});
const rowStats=x=>({points:x.stat.pts,assists:x.stat.ast,rebounds:x.stat.orb+x.stat.drb,steals:x.stat.stl,blocks:x.stat.blk,fgm:x.stat.fgm,fga:x.stat.fga,ftm:x.stat.ftm,fta:x.stat.fta,turnovers:x.stat.to,fouls:x.stat.pf});
const addStats=(to,from,keys=statKeys)=>{for(const k of keys)to[k]+=from[k]};
const threeKnown=x=>int(x.stat.tpm)&&int(x.stat.tpa)&&x.stat.tpm<=x.stat.tpa&&x.stat.tpm<=x.stat.fgm&&x.stat.tpa<=x.stat.fga;
const round2=n=>Math.round(n*100)/100;
const ratio=(n,d)=>d>0?round2(n/d):null;
const rate=(n,d)=>d>0?Math.round(n/d*10000)/10000:null;
const resultStats=b=>({...b,seconds:round2(b.seconds),minutes:round2(b.seconds/60),winRate:rate(b.wins,b.games),pointsPerGame:ratio(b.points,b.games),pointsAgainstPerGame:ratio(b.pointsAgainst,b.games),
 assistsPerGame:ratio(b.assists,b.completeBoxGames),reboundsPerGame:ratio(b.rebounds,b.completeBoxGames),stealsPerGame:ratio(b.steals,b.completeBoxGames),blocksPerGame:ratio(b.blocks,b.completeBoxGames),
 fieldGoalRate:rate(b.fgm,b.fga),freeThrowRate:rate(b.ftm,b.fta),threePointRate:rate(b.threeMade,b.threeAttempts)});
const dashboardRecord=()=>({...blankRecord(),steals:null,blocks:null,threeMade:null});
function updateDashboard(b,ours,m,streak){
 const won=m.result.winner===0;
 b.games++;if(won)b.wins++;else b.losses++;
 b.longestWinStreak=Math.max(b.longestWinStreak,streak);
 b.points+=m.result.score[0];b.pointsAgainst+=m.result.score[1];
 if(!ours){b.missingBoxGames++;return}
 b.completeBoxGames++;
 if(ours.every(threeKnown)){b.threeBoxGames++;b.threeMade+=ours.reduce((n,x)=>n+x.stat.tpm,0);b.threeAttempts+=ours.reduce((n,x)=>n+x.stat.tpa,0)}
 for(const x of ours){
  const st=rowStats(x);addStats(b,st,statKeys.filter(k=>k!=='points'));b.seconds+=x.seconds;
  if(x.seconds>0){const doubles=[st.points,st.assists,st.rebounds,st.steals,st.blocks].filter(v=>v>=10).length;if(doubles>=2)b.doubleDoubles++;if(doubles>=3)b.tripleDoubles++;}
 }
}
function completedSeriesWinner(group){
 if(!group.length)return null;
 const last=group.at(-1),best=last.seriesBestOf;
 if(!int(best)||best<1||best%2!==1)return null;
 const target=Math.ceil(best/2),score=[0,0];
 for(const [i,m] of group.entries()){
  if(m.seriesGame!==i+1||m.seriesBestOf!==best||score.some(v=>v>=target))return null;
  score[m.result.winner]++;
  if(!Array.isArray(m.seriesScore)||m.seriesScore.length!==2||m.seriesScore.some((v,t)=>v!==score[t]))return null;
  const complete=score.some(v=>v>=target);
  if(m.seriesComplete!==complete||(complete&&m.seriesWinner!==m.result.winner))return null;
 }
 return score[last.result.winner]===target&&last.seriesComplete===true?last.result.winner:null;
}
function milestoneChampion(s,regular,invalid){
 if(invalid||!champion(s)||!regular.length)return false;
 const route=s.route,last=regular.at(-1);
 if(last.result.winner!==0)return false;
 if(Array.isArray(route)&&route.length){
  // The saved route gives the complete official schedule. Every regular
  // stage (excluding its recorded warm-up and hidden side quests) must be
  // present, and in series mode every score must reconcile game by game.
  const warmups=new Set(s.matches.filter(m=>m?.warmup===true&&m.hidden!==true&&validMatch(m)).map(m=>m.round));
  if(s.fullDraft)warmups.add(1);
  const rounds=route.flatMap((r,i)=>r?.hidden===true||warmups.has(i+1)?[]:[i+1]);
  if(!rounds.length||last.round!==rounds.at(-1)||regular.some(m=>!rounds.includes(m.round)))return false;
  for(const round of rounds){
   const group=regular.filter(m=>m.round===round);
   if(!group.length||(s.heartMode?completedSeriesWinner(group)===null:group.length!==1))return false;
  }
 }else if(s.heartMode&&completedSeriesWinner(regular.filter(m=>m.round===last.round))!==0)return false;
 // Legacy saves without a route are credited only for a corroborated title;
 // unbeaten is separately restricted to saves with a complete route.
 return true;
}
function makeMilestones({regular,hidden,regularRecords,verifiedChampions,verifiedUnbeaten,legends,verifiedChallenges}){
 const item=(id,category,label,description,current,target,unit)=>({id,category,label,description,current,target,earned:current>=target,unit});
 const journey=(id,label,description,current,target,unit='场')=>item(id,'journey',label,description,current,target,unit);
 const record=(id,label,description,current,target,unit)=>item(id,'record',label,description,current,target,unit);
 const collect=(id,label,target)=>item(id,'collection',label,'本机征途累计签入不同传奇球员（按人物身份去重）',legends,target,'人');
 const challengeMilestones=expeditionChallengeCatalog().map(c=>item('challenge-'+c.id,'challenge',c.label,'按所选挑战规则完成征途，以保存的合格比赛及完赛证据核算',verifiedChallenges.get(c.id)??0,1,'次'));
 return [
  journey('first-main-win','初露锋芒','赢下首场正式比赛（不含热身与隐藏）',regular.wins,1),
  journey('ten-main-wins','渐入佳境','本机累计赢下10场正式比赛',regular.wins,10),
  journey('fifty-main-wins','百战精兵','本机累计赢下50场正式比赛',regular.wins,50),
  journey('hundred-main-wins','胜利常客','本机累计赢下100场正式比赛',regular.wins,100),
  journey('three-main-streak','三连胜','同一次征途的正式比赛最长连胜达到3场',regular.longestWinStreak,3),
  journey('five-main-streak','势不可挡','同一次征途的正式比赛最长连胜达到5场',regular.longestWinStreak,5),
  journey('main-champion','传奇登顶','赢下最终正式对手，完成征途',verifiedChampions,1,'次'),
  journey('three-champions','王朝初成','本机累计完成3次征途冠军',verifiedChampions,3,'次'),
  journey('unbeaten-main','不败王者','一次已夺冠征途的全部正式比赛均获胜',verifiedUnbeaten,1,'次'),
  record('fifty-points','得分盛宴','己方实际出场球员单场正式比赛得分',regularRecords.points?.value??0,50,'分'),
  record('fifteen-assists','球场指挥官','己方实际出场球员单场正式比赛助攻',regularRecords.assists?.value??0,15,'次'),
  record('twenty-rebounds','篮板霸主','己方实际出场球员单场正式比赛篮板',regularRecords.rebounds?.value??0,20,'个'),
  record('five-steals','外线铁闸','己方实际出场球员单场正式比赛抢断',regularRecords.steals?.value??0,5,'次'),
  record('five-blocks','禁飞区','己方实际出场球员单场正式比赛封盖',regularRecords.blocks?.value??0,5,'次'),
  record('ten-threes','三分雨','己方实际出场球员单场正式比赛命中三分',regularRecords.threeMade?.value??0,10,'记'),
  record('triple-double','全能战士','正式比赛至少一次得分、篮板、助攻、抢断、封盖中三项达到10',regular.tripleDoubles,1,'次'),
  record('first-mvp','全场焦点','己方实际出场球员获正式比赛MVP，按保存奖项或完整统计核算',regular.mvpAwards,1,'次'),
  record('ten-mvp','赛场明星','己方球员累计获正式比赛MVP',regular.mvpAwards,10,'次'),
  collect('first-legend','传奇初遇',1),collect('five-legends','星光璀璨',5),collect('ten-legends','众星云集',10),collect('twenty-legends','收藏大师',20),
  item('hidden-start','hidden','神秘对手','实际完成一场隐藏比赛',hidden.games,1,'场'),
  item('hidden-win','hidden','隐藏征服者','实际赢下一场隐藏比赛',hidden.wins,1,'场'),
  item('all-challenges','challenge','挑战大师','完成所有不同挑战主题',verifiedChallenges.size,challengeMilestones.length,'项'),
  ...challengeMilestones
 ];
}
export function aggregateExpeditionHall(rows,{unreadableRuns=0}={}){
 if(!Array.isArray(rows))throw Error('Hall requires stored run rows');
 const summary={runs:0,champions:0,completed:0,main:blankCount(),hidden:blankCount(),unreadableRuns:int(unreadableRuns)?unreadableRuns:0,skippedMatches:0,missingStatsGames:0};
 const statistics={regular:bucketStats(),warmup:bucketStats(),hidden:bucketStats(),all:bucketStats()};
 const dashboardRecords={regular:dashboardRecord(),warmup:dashboardRecord(),hidden:dashboardRecord()},playerTotals=new Map();
 let verifiedChampions=0,verifiedUnbeaten=0;const verifiedChallenges=new Map();
 const records={main:blankRecord(),hidden:blankRecord()},gameAwards=new Map(),campaignAwards=new Map(),legendMap=new Map(),champions=[],challenges=new Map();
 let unbeaten=0;
 const uniq=new Map();
 // Stores have unique IDs; defensive de-duplication for repeated/legacy rows.
 for(const row of rows){
  if(!validRun(row)){summary.unreadableRuns++;continue}
  const prev=uniq.get(row.id);
  if(!prev||row.state.revision>prev.state.revision)uniq.set(row.id,row);
 }
 for(const row of [...uniq.values()].sort((a,b)=>cmp(a.id,b.id))){
  const s=row.state;
  summary.runs++;
  if(terminal(s))summary.completed++;
  const isChampion=champion(s)&&s.matches.some(m=>m?.hidden!==true&&validMatch(m)&&m.result.winner===0);
  if(isChampion){
   summary.champions++;
   champions.push({runId:row.id,finishedAt:null,lastSavedAt:text(row.updatedAt)?row.updatedAt:null,difficulty:text(s.difficulty)?s.difficulty:null,mainWon:true});
  }
  const refs=new Map();
  for(const p of Object.values(s.pool))if(text(identity(p))&&!refs.has(identity(p)))refs.set(identity(p),p);
  const topIds=new Set((Array.isArray(s.top15)?s.top15:[]).map(x=>identity(s.pool[x]??{id:x})));
  const collected=new Map();
  function collect(p,played=false){
   if(!p||!text(identity(p))||identity(p)===guest)return;
   const ref=refs.get(identity(p));
   if(!topIds.has(identity(p))&&!((ref?.valueScore??p.valueScore)>=6.5))return;
   const k=identity(p),old=collected.get(k)??{player:playerCard(p,ref),playedGames:0};
   if(played)old.playedGames++;collected.set(k,old);
  }
  for(const id of [...s.roster,...(Array.isArray(s.eliminated)?s.eliminated:[]),...(Array.isArray(s.acquiredPlayers)?s.acquiredPlayers:[])])collect(s.pool[id]);
  let streak={main:0,hidden:0},dashboardStreak={regular:0,warmup:0,hidden:0,all:0},mainGames=0,mainLosses=0,invalid=false,mainInvalid=false,mainComplete=true;const mainBoxes=[],regularMatches=[],seenRounds=new Set();
  for(let i=0;i<s.matches.length;i++){
   const m=s.matches[i],keyRound=s.heartMode&&Number.isInteger(m?.seriesGame)&&m.seriesGame>0?m.round+':'+m.seriesGame:m?.round;
   if(!validMatch(m)||(int(m.round)&&m.round>0&&seenRounds.has(keyRound))){summary.skippedMatches++;streak={main:0,hidden:0};dashboardStreak={regular:0,warmup:0,hidden:0,all:0};invalid=true;if(m?.hidden!==true&&m?.warmup!==true)mainInvalid=true;mainComplete=false;continue}
   if(int(m.round)&&m.round>0)seenRounds.add(keyRound);
   const hidden=m.hidden===true,key=hidden?'hidden':'main',counter=summary[key],r=records[key],win=m.result.winner===0,ref=publicRef(row,m,i);
   counter.games++;if(win){counter.wins++;streak[key]++;counter.longestWinStreak=Math.max(counter.longestWinStreak,streak[key])}else{counter.losses++;streak[key]=0}
   if(!hidden){mainGames++;if(!win)mainLosses++}
   const ours=statsSide(m,0,refs),theirs=statsSide(m,1,refs);
   const ownCards=Array.isArray(m.teams?.[0])?m.teams[0]:[];
   const scope=hidden?'hidden':m.warmup===true?'warmup':'regular',dr=dashboardRecords[scope];
   if(scope==='regular')regularMatches.push(m);
   for(const k of [scope,'all']){
    dashboardStreak[k]=win?dashboardStreak[k]+1:0;
    updateDashboard(statistics[k],ours,m,dashboardStreak[k]);
   }
   const seen=new Set();
   for(const p of ownCards)if(p&&text(identity(p))&&!seen.has(identity(p))){seen.add(identity(p));collect(p,Boolean(ours?.some(x=>identity(x.card)===identity(p)&&x.seconds>0)))}
   if(!ours||!theirs){summary.missingStatsGames++;if(!hidden&&!ours)mainComplete=false}
   if(!hidden&&ours)mainBoxes.push(m);
   const candidate=lineupHallCandidate(m)??m.hallLineup;
   if(validLineup(candidate)&&candidate.players.every(p=>ownCards.some(c=>identity(c)===identity(p)))){
    const old=r.bestLineup,netPer100=Math.round(candidate.netPoints/candidate.possessions*1000)/10;
    if(!old||candidate.netPoints/candidate.possessions>old.netPoints/old.possessions||
       candidate.netPoints/candidate.possessions===old.netPoints/old.possessions&&candidate.possessions>old.possessions){
     r.bestLineup={...ref,basis:candidate.basis,possessions:candidate.possessions,netPoints:candidate.netPoints,netPer100,
      players:candidate.players.map(p=>playerCard(p,refs.get(identity(p))))};
    }
    const oldDashboard=dr.bestLineup;
    if(!oldDashboard||candidate.netPoints/candidate.possessions>oldDashboard.netPoints/oldDashboard.possessions||
       candidate.netPoints/candidate.possessions===oldDashboard.netPoints/oldDashboard.possessions&&candidate.possessions>oldDashboard.possessions){
     dr.bestLineup={...ref,basis:candidate.basis,possessions:candidate.possessions,netPoints:candidate.netPoints,netPer100,
      players:candidate.players.map(p=>playerCard(p,refs.get(identity(p))))};
    }
   }
   if(!ours)continue;
   const played=ours.filter(x=>x.seconds>0);
   for(const p of played){
    const st=rowStats(p);
    for(const [k,value] of [['points',st.points],['assists',st.assists],['rebounds',st.rebounds]])peak(r,k,{...ref,value,player:p.player});
    for(const k of ['points','assists','rebounds','steals','blocks'])peak(dr,k,{...ref,value:st[k],player:p.player});
    if(threeKnown(p))peak(dr,'threeMade',{...ref,value:p.stat.tpm,player:p.player});
   }
   // Canonical player identity can yield at most one game appearance per
   // persisted match; only actually played, score-reconciled box rows count.
   const byPerson=new Map();
   for(const p of played){
    const key=p.player.canonicalId;
    const entry=byPerson.get(key)??{player:p.player,...zeroStats(),seconds:0,threeMade:0,threeAttempts:0,threeKnown:true};
    addStats(entry,rowStats(p));entry.seconds+=p.seconds;entry.threeKnown=entry.threeKnown&&threeKnown(p);
    if(threeKnown(p)){entry.threeMade+=p.stat.tpm;entry.threeAttempts+=p.stat.tpa}
    byPerson.set(key,entry);
   }
   for(const [key,p] of byPerson){
    const t=playerTotals.get(key)??{player:p.player,...zeroStats(),games:0,regularGames:0,warmupGames:0,hiddenGames:0,seconds:0,threeMade:0,threeAttempts:0,threeBoxGames:0};
    addStats(t,p);t.games++;t[scope+'Games']++;t.seconds+=p.seconds;
    if(p.threeKnown){t.threeBoxGames++;t.threeMade+=p.threeMade;t.threeAttempts+=p.threeAttempts}
    playerTotals.set(key,t);
   }
   // Prefer actual recorded game award; recompute only if both complete boxes
   // are available, and never credit an opponent's award to the user's club.
   let award=m.mvp;
   if(!award&&theirs)try{award=gameMvp(m)}catch{}
   if(award?.side===0){
    const winner=played.find(x=>id(x.card)===award.id||identity(x.card)===award.canonicalId);
    if(winner){countAward(gameAwards,winner.player,key);statistics[scope].mvpAwards++;statistics.all.mvpAwards++;}
   }
  }
  if(isChampion&&mainGames>0&&!mainLosses&&!invalid)unbeaten++;
  const verifiedTitle=milestoneChampion(s,regularMatches,mainInvalid);
  if(verifiedTitle){
   verifiedChampions++;
   if(Array.isArray(s.route)&&s.route.length&&regularMatches.every(m=>m.result.winner===0))verifiedUnbeaten++;
  }
  // Final main-campaign MVP only when the main journey has concluded and
  // every main box was present. Hidden play neither adds nor dilutes it.
  if((terminal(s)||isChampion)&&mainComplete&&mainBoxes.length){
   try{
    const a=campaignMvp(mainBoxes);
    if(a&&text(a.canonicalId)){
     const p=playerCard(a,refs.get(a.canonicalId)),old=campaignAwards.get(p.canonicalId)??{player:p,runs:0};
     old.runs++;campaignAwards.set(p.canonicalId,old);
    }
   }catch{}
  }
  for(const [k,p] of collected){
   const old=legendMap.get(k)??{player:p.player,runs:0,playedGames:0};
   old.runs++;old.playedGames+=p.playedGames;legendMap.set(k,old);
  }
  const challenge=invalid?null:challengeEvidence(s);
  if(challenge?.status==='achieved'&&text(challenge.id)){
   const previous=challenges.get(challenge.id)??{id:'challenge-'+challenge.id,label:challenge.label,earned:true,count:0};
   previous.count++;challenges.set(challenge.id,previous);
  }
  if(verifiedTitle){
   const checked=invalid?challengeEvidence(s):challenge;
   if(checked?.status==='achieved'&&text(checked.id))verifiedChallenges.set(checked.id,(verifiedChallenges.get(checked.id)??0)+1);
  }
 }
 const achievement=(id,label,count)=>({id,label,earned:count>0,count});
 const achievements=[achievement('first-main-win','征途首胜',summary.main.wins),achievement('three-main-streak','主线三连胜',Number(summary.main.longestWinStreak>=3)),achievement('five-main-streak','主线五连胜',Number(summary.main.longestWinStreak>=5)),achievement('main-champion','主线冠军',summary.champions),achievement('unbeaten-main','不败主线冠军',unbeaten),achievement('hidden-win','隐藏挑战胜利',summary.hidden.wins),achievement('fifty-points','单场50分',Number((records.main.points?.value??0)>=50)),achievement('fifteen-assists','单场15次助攻',Number((records.main.assists?.value??0)>=15)),achievement('twenty-rebounds','单场20个篮板',Number((records.main.rebounds?.value??0)>=20)),...expeditionChallengeCatalog().map(c=>challenges.get(c.id)??achievement('challenge-'+c.id,c.label,0))];
 const sortRows=(map,field)=>[...map.values()].sort((a,b)=>b[field]-a[field]||cmp(a.player.canonicalId,b.player.canonicalId));
 const milestones=makeMilestones({regular:statistics.regular,hidden:statistics.hidden,regularRecords:dashboardRecords.regular,verifiedChampions,verifiedUnbeaten,legends:legendMap.size,verifiedChallenges});
 const players=[...playerTotals.values()].map(p=>({...p,seconds:round2(p.seconds),minutes:round2(p.seconds/60),pointsPerGame:ratio(p.points,p.games),reboundsPerGame:ratio(p.rebounds,p.games),assistsPerGame:ratio(p.assists,p.games),fieldGoalRate:rate(p.fgm,p.fga),threePointRate:rate(p.threeMade,p.threeAttempts),freeThrowRate:rate(p.ftm,p.fta)})).sort((a,b)=>b.points-a.points||cmp(a.player.canonicalId,b.player.canonicalId));
 return {schemaVersion:VERSION,summary,records,gameMvp:sortRows(gameAwards,'games'),campaignMvp:sortRows(campaignAwards,'runs'),legends:sortRows(legendMap,'runs'),achievements,milestones,statistics:{...Object.fromEntries(Object.entries(statistics).map(([key,b])=>[key,resultStats(b)])),records:dashboardRecords,players,verifiedChampions,verifiedUnbeaten},champions:champions.sort((a,b)=>cmp(b.lastSavedAt??'',a.lastSavedAt??'')||cmp(a.runId,b.runId))};
}

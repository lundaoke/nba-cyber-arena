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
export function aggregateExpeditionHall(rows,{unreadableRuns=0}={}){
 if(!Array.isArray(rows))throw Error('Hall requires stored run rows');
 const summary={runs:0,champions:0,completed:0,main:blankCount(),hidden:blankCount(),unreadableRuns:int(unreadableRuns)?unreadableRuns:0,skippedMatches:0,missingStatsGames:0};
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
  let streak={main:0,hidden:0},mainGames=0,mainLosses=0,invalid=false,mainComplete=true;const mainBoxes=[],seenRounds=new Set();
  for(let i=0;i<s.matches.length;i++){
   const m=s.matches[i],keyRound=s.heartMode&&Number.isInteger(m?.seriesGame)&&m.seriesGame>0?m.round+':'+m.seriesGame:m?.round;
   if(!validMatch(m)||(int(m.round)&&m.round>0&&seenRounds.has(keyRound))){summary.skippedMatches++;streak={main:0,hidden:0};invalid=true;mainComplete=false;continue}
   if(int(m.round)&&m.round>0)seenRounds.add(keyRound);
   const hidden=m.hidden===true,key=hidden?'hidden':'main',counter=summary[key],r=records[key],win=m.result.winner===0,ref=publicRef(row,m,i);
   counter.games++;if(win){counter.wins++;streak[key]++;counter.longestWinStreak=Math.max(counter.longestWinStreak,streak[key])}else{counter.losses++;streak[key]=0}
   if(!hidden){mainGames++;if(!win)mainLosses++}
   const ours=statsSide(m,0,refs),theirs=statsSide(m,1,refs);
   const ownCards=Array.isArray(m.teams?.[0])?m.teams[0]:[];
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
   }
   if(!ours)continue;
   const played=ours.filter(x=>x.seconds>0);
   for(const p of played){
    for(const [k,value] of [['points',p.stat.pts],['assists',p.stat.ast],['rebounds',p.stat.orb+p.stat.drb]])peak(r,k,{...ref,value,player:p.player});
   }
   // Prefer actual recorded game award; recompute only if both complete boxes
   // are available, and never credit an opponent's award to the user's club.
   let award=m.mvp;
   if(!award&&theirs)try{award=gameMvp(m)}catch{}
   if(award?.side===0){
    const winner=played.find(x=>id(x.card)===award.id||identity(x.card)===award.canonicalId);
    if(winner)countAward(gameAwards,winner.player,key);
   }
  }
  if(isChampion&&mainGames>0&&!mainLosses&&!invalid)unbeaten++;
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
 }
 const achievement=(id,label,count)=>({id,label,earned:count>0,count});
 const achievements=[achievement('first-main-win','征途首胜',summary.main.wins),achievement('three-main-streak','主线三连胜',Number(summary.main.longestWinStreak>=3)),achievement('five-main-streak','主线五连胜',Number(summary.main.longestWinStreak>=5)),achievement('main-champion','主线冠军',summary.champions),achievement('unbeaten-main','不败主线冠军',unbeaten),achievement('hidden-win','隐藏挑战胜利',summary.hidden.wins),achievement('fifty-points','单场50分',Number((records.main.points?.value??0)>=50)),achievement('fifteen-assists','单场15次助攻',Number((records.main.assists?.value??0)>=15)),achievement('twenty-rebounds','单场20个篮板',Number((records.main.rebounds?.value??0)>=20)),...expeditionChallengeCatalog().map(c=>challenges.get(c.id)??achievement('challenge-'+c.id,c.label,0))];
 const sortRows=(map,field)=>[...map.values()].sort((a,b)=>b[field]-a[field]||cmp(a.player.canonicalId,b.player.canonicalId));
 return {schemaVersion:VERSION,summary,records,gameMvp:sortRows(gameAwards,'games'),campaignMvp:sortRows(campaignAwards,'runs'),legends:sortRows(legendMap,'runs'),achievements,champions:champions.sort((a,b)=>cmp(b.lastSavedAt??'',a.lastSavedAt??'')||cmp(a.runId,b.runId))};
}

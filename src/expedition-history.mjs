/** Read-only union of expedition matches and regular match archives.
 * Old saves have no per-game timestamps: mark their fallback explicitly.
 * No copies, migrations or deletions are needed to expose existing games. */
const EXP_ID=/^expedition@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(0|[1-9][0-9]{0,5})$/;
const failure=(msg,status=400)=>Object.assign(Error(msg),{status});
export function expeditionHistoryId(id){
 const match=typeof id==='string'&&id.match(EXP_ID);
 return match?{runId:match[1],index:Number(match[2])}:null;
}
export function expeditionMatchSummary(row,m,index){
 const result=m?.result,score=result?.score;
 if(!Array.isArray(score)||score.length!==2||!score.every(Number.isSafeInteger)||score[0]===score[1]||result.winner!==(score[0]>score[1]?0:1)||!Array.isArray(m.teams)||m.teams.length!==2||m.teams.some(t=>!Array.isArray(t)||t.length<5))return null;
 const exact=row.matchTimes?.[index],stamp=exact??row.updatedAt??row.createdAt;
 if(typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp)))return null;
 return {id:'expedition@'+row.id+':'+index,sessionId:row.id,matchIndex:index,runId:row.id,playedAt:stamp,dateEstimated:!exact,mode:'expedition',
  ...(result.simulation==='spatial'?{simulation:'spatial'}:{}),
  teams:[{name:'我的球队',playerCount:m.teams[0].length},{name:m.opponent??'对手',playerCount:m.teams[1].length}],
  score:[...score],winner:result.winner,seed:result.seed,version:result.version,mvp:m.mvp??null,round:m.round,warmup:!!m.warmup,hidden:!!m.hidden,seriesGame:m.seriesGame??null,seriesBestOf:m.seriesBestOf??null};
}
export function expeditionHistorySummaries(row){
 const items=[];let skipped=0;
 for(const [i,m] of row.state.matches.entries()){const item=expeditionMatchSummary(row,m,i);if(item)items.push(item);else skipped++}
 return {items,skipped};
}
export function expeditionHistoryRecord(row,m,index){
 const summary=expeditionMatchSummary(row,m,index);
 if(!summary||!Array.isArray(m.result.stats)||!Array.isArray(m.result.seconds)||m.result.stats.length!==2||m.result.seconds.length!==2)throw failure('征途比赛记录不可读',404);
 return {...summary,schemaVersion:1,config:{mode:'expedition',teamCount:2,rounds:1,rules:row.state.rules,...(summary.simulation?{simulation:summary.simulation}:{})},
  teams:summary.teams.map((t,i)=>({name:t.name,players:m.teams[i].map(p=>({n:p.id??p.n,cn:p.name??p.cn??p.fullName??p.n,season:p.season,canonicalId:p.canonicalId}))})),
  result:m.result,mvp:m.mvp??null};
}
export async function combinedHistoryList(history,expedition,{offset=0,limit=20}={}){
 if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||!Number.isInteger(limit)||limit<1||limit>100)throw failure('历史分页参数无效');
 const exp=expedition?await expedition.historyItems():{items:[],skipped:0};
 const ordinary=[];let regularTotal=0,skipped=exp.skipped??0;
 if(history){
  let page=await history.list({offset:0,limit:Math.min(100,offset+limit)});
  regularTotal=page.total;skipped+=page.skipped??0;ordinary.push(...page.items);
  // Only the first offset+limit regular entries can fall in the combined page.
  while(ordinary.length<Math.min(regularTotal,offset+limit)){
   page=await history.list({offset:ordinary.length,limit:Math.min(100,offset+limit-ordinary.length)});
   if(!page.items.length)break;ordinary.push(...page.items);
  }
 }
 const all=[...ordinary,...exp.items].sort((a,b)=>b.playedAt.localeCompare(a.playedAt)||String(a.sessionId??a.id).localeCompare(String(b.sessionId??b.id))||(b.matchIndex??0)-(a.matchIndex??0)||a.id.localeCompare(b.id));
 return {enabled:!!(history||expedition),items:all.slice(offset,offset+limit),total:regularTotal+exp.items.length,offset,limit,skipped};
}

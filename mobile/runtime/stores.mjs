import {newPlayerSimulation} from '../../src/simulate.mjs';
import {expeditionHistorySummaries,expeditionHistoryRecord} from '../../src/expedition-history.mjs';
import { randomUUID } from 'node:crypto';
import {aggregateExpeditionHall,lineupHallCandidate} from '../../src/expedition-hall.mjs';
import {expeditionChallengeCatalog,expeditionChallengeProgress} from '../../src/expedition-challenges.mjs';
import { database } from '../../src/data.mjs';
import { validateStored } from '../../src/custom-player.mjs';
import { makeRecord, historySummary, ID_PATTERN, spatialMatchReplay } from '../../src/history-store.mjs';
import { EXPEDITION_VERSION, createExpedition, expeditionAction, expeditionView, expeditionTemplates, expeditionPoolOptions } from '../../src/expedition.mjs';

const runId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const error=(message,status=409)=>Object.assign(Error(message),{status});
const now=()=>new Date().toISOString();
const latest=field=>(a,b)=>b[field].localeCompare(a[field])||a.id.localeCompare(b.id);

function readHistory(raw,id){
  if(raw?.schemaVersion!==1||raw.id!==id)return null;
  try{
    const record=makeRecord(raw);
    return record.id===id?record:null;
  }catch{return null}
}

function matchHistory(db){
  return {
    async save(input){
      const record=makeRecord(input),id=record.id;
      return db.update(['history','historyList'],id,(current,tx)=>{
        if(current!==undefined){
          const previous=readHistory(current,id);
          if(!previous)throw error('已有同编号的战绩无法读取，未覆盖原记录');
          return {id,created:false,record:previous};
        }
        tx.add('history',id,record);
        tx.add('historyList',id,historySummary(record));
        return {id,created:true,record};
      });
    },
    async get(id){
      if(typeof id!=='string'||!ID_PATTERN.test(id))throw error('战绩编号无效',400);
      return readHistory(await db.get('history',id),id);
    },
    async list({offset=0,limit=20}={}){
      if(!Number.isInteger(offset)||offset<0||offset>1e6||!Number.isInteger(limit)||limit<1||limit>100)
        throw error('历史分页参数无效',400);
      // Never deserialize every possession in the archive just to render a page.
      const rows=await db.list('historyList');
      const valid=rows.filter(r=>ID_PATTERN.test(r?.id)&&typeof r.playedAt==='string'&&
        r.teams?.length===2&&r.score?.length===2).sort(latest('playedAt'));
      return {items:valid.slice(offset,offset+limit),total:valid.length,offset,limit,skipped:rows.length-valid.length};
    }
  };
}

function readRun(row,id){
  if(row===undefined)throw error('征途不存在',404);
  if(row?.id!==id||row.state?.schema!==EXPEDITION_VERSION||!Number.isSafeInteger(row.state.revision)||
     !Array.isArray(row.state.roster)||!Array.isArray(row.state.matches))throw error('征途存档损坏或不可读，原存档已保留');
  return row;
}
function view({id,createdAt,updatedAt,state}){
  return {id,createdAt,updatedAt,...expeditionView(state)};
}
function summary({id,updatedAt,state:s}){
  return {id,updatedAt,phase:s.phase,...(s.simulation==='spatial'?{simulation:'spatial'}:{}),...(s.heartMode?{heartMode:true,hearts:s.hearts,heartLimit:s.heartLimit}:{}),round:s.round+1,seed:s.seed,played:s.matches.length,roster:s.roster.length,poolPreset:s.poolPreset??'all',challenge:s.challenge?.id??null,challengeStatus:expeditionChallengeProgress(s)?.status??null};
}
function checkId(id){
  if(typeof id!=='string'||!runId.test(id))throw error('无效征途ID',404);
}

function expeditions(db){
  const busy=new Set();
  async function read(id){
    checkId(id);
    return readRun(await db.get('runs',id),id);
  }
  async function readMatch(id,index,fallback){
    checkId(id);
    if(!Number.isSafeInteger(index)||index<0)throw error('比赛不存在',404);
    const match=await db.get('replays',[id,index])??fallback;
    if(!match)throw error('比赛不存在',404);
    if(match.result?.simulation==='spatial'){
      try{return spatialMatchReplay(match)}
      catch{throw error('空间回放损坏或不可读，征途进度已保留')}
    }
    return match;
  }
  return {
    async list(){
      const rows=await db.list('runList');
      const runs=rows.filter(row=>runId.test(row?.id)&&typeof row.updatedAt==='string').sort(latest('updatedAt'));
      return {runs,unreadable:rows.length-runs.length,templates:expeditionTemplates(),poolOptions:expeditionPoolOptions(),challenges:expeditionChallengeCatalog()};
    },
    async historyItems(){
      const items=[];let skipped=0;
      for(const saved of await db.list('runs'))try{const row=readRun(saved,saved?.id),data=expeditionHistorySummaries(row);items.push(...data.items);skipped+=data.skipped}catch{skipped++}
      return {items,skipped};
    },
    async historyRecord(id,index){
      const row=await read(id),m=await readMatch(id,index,row.state.matches[index]);
      return expeditionHistoryRecord(row,m,index);
    },
    async hall(){
      const raw=await db.list('runs'),rows=[];let unreadableRuns=0;
      for(const saved of raw)try{
        const row=readRun(saved,saved?.id);
        // Legacy mobile records have only box scores in the run, and immutable
        // replays in a separate store. Read those once per aggregate if needed;
        // never modify/migrate the saved rows from a Hall read.
        const matches=[];
        for(let i=0;i<row.state.matches.length;i++){
          const m=row.state.matches[i];
          if(!m||m.hallLineup!==undefined||Array.isArray(m.result?.history)){matches.push(m);continue}
          let candidate=null;
          try{const replay=await db.get('replays',[row.id,i]);if(replay?.round===m.round&&JSON.stringify(replay.result?.score)===JSON.stringify(m.result?.score)&&replay.result?.winner===m.result?.winner)candidate=lineupHallCandidate(replay)}catch{}
          matches.push({...m,hallLineup:candidate});
        }
        rows.push({...row,state:{...row.state,matches}});
      }catch{unreadableRuns++}
      return aggregateExpeditionHall(rows,{unreadableRuns});
    },
    async create(input={}){
      const id=randomUUID(),stamp=now();
      const seed=input.seed??(crypto.getRandomValues(new Uint32Array(1))[0]||1);
      const state=createExpedition({seed,difficulty:input.difficulty,rules:input.rules,simulation:newPlayerSimulation(input.simulation),template:input.template,poolPreset:input.poolPreset,challenge:input.challenge,opponentBoostEnabled:input.opponentBoostEnabled,heartMode:true,fullDraft:true,legendStories:input.legendStories??false,gmDecisionMode:input.gmDecisionMode??'off',seriesFormat:input.seriesFormat??'auto',conquestEnabled:input.conquestEnabled??false});
      const row={id,createdAt:stamp,updatedAt:stamp,state},result=view(row);
      await db.update(['runs','runList'],id,(_,tx)=>{
        tx.add('runs',id,row);
        tx.add('runList',id,summary(row));
      });
      return result;
    },
    async get(id){return view(await read(id))},
    match(id,index){return readMatch(id,index)},
    async action(id,input){
      checkId(id);
      if(busy.has(id))throw error('该征途正在处理另一项操作，请稍后刷新');
      busy.add(id);
      try{
        // Simulate outside the transaction. Another worker may commit first.
        const prev=await read(id);
        const state=await expeditionAction(prev.state,input);
        const stamp=now(),matchTimes=[...(prev.matchTimes??[])];
        const index=prev.state.matches.length,match=state.matches[index];if(match)matchTimes[index]=stamp;
        const row={...prev,state,updatedAt:stamp,matchTimes},result=view(row);
        if(match){
          // Keep box scores for campaign awards and fatigue. The immutable
          // replay lives separately so each subsequent move need not copy it.
          const {history,decisions,...box}=match.result;
          state.matches[index]={...match,result:box,hallLineup:lineupHallCandidate(match)};
        }
        await db.update(['runs','runList','replays'],id,(current,tx)=>{
          if(readRun(current,id).state.revision!==prev.state.revision)
            throw error('另一窗口已保存，请刷新后重试');
          if(match)tx.add('replays',[id,index],match);
          tx.put('runs',id,row);
          tx.put('runList',id,summary(row));
        });
        return result;
      }finally{busy.delete(id)}
    }
  };
}

function checkCards(players){
  if(!Array.isArray(players)||players.length>1000)throw error('自建球员存档格式或人数无效');
  const ids=new Set();
  for(const player of players){
    validateStored(player);
    if(ids.has(player.n)||Object.hasOwn(database.players,player.n))throw error('自建球员编号重复');
    ids.add(player.n);
  }
}
function readCustom(row){
  if(row===undefined)return {version:1,revision:0,players:[]};
  if(row?.version!==1||!Number.isSafeInteger(row.revision)||row.revision<1)throw error('自建球员存档损坏，未修改原数据');
  checkCards(row.players);
  return row;
}
function customPlayers(db){
  let revision=0;
  return {
    async load(){
      const current=readCustom(await db.get('custom','players'));
      revision=current.revision;
      return current.players;
    },
    async save(cards){
      const players=structuredClone(cards),expected=revision;
      checkCards(players);
      await db.update(['custom'],'players',(row,tx)=>{
        if(readCustom(row).revision!==expected)throw error('其他操作已更新自建球员，请重新加载后重试');
        tx.put('custom','players',{version:1,revision:expected+1,players});
      });
      revision=expected+1;
    }
  };
}

export function createStores(db){
  return {history:matchHistory(db),expedition:expeditions(db),custom:customPlayers(db),close:db.close};
}

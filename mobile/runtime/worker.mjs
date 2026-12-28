import {combinedHistoryList,expeditionHistoryId} from '../../src/expedition-history.mjs';
import {database} from '../../src/data.mjs';
import {synergyCatalog} from '../../src/traits.mjs';
import {historicalCatalog,historicalMatchups} from '../../src/expedition.mjs';
import {COACH_POOL,coachCard} from '../../src/expedition-coaches.mjs';
import {COACH_ATTRIBUTES} from '../../src/coach-attributes.mjs';
import {reviewMatch} from '../../src/expedition-scout.mjs';
import {generateCustomPlayer, publicCustomPlayer, rollCustomTalent} from '../../src/custom-player.mjs';
import {createSessions} from './sessions.mjs';
import {catalogItem} from './catalog.mjs';
import {openStorage} from './storage.mjs';
import portraits from 'arena:portraits';

const stockPool=database.players;
const avatarInfo=id=>({avatarFile:portraits[id]??null,avatarUrl:portraits[id]?'/avatars/'+portraits[id]:null});
const models=Object.create(null);
const talent=new Map();
const initial=openStorage().then(async db=>{
  let custom=await db.custom.load();
  const combined=()=>({...stockPool,...Object.fromEntries(custom.map(p=>[p.n,p]))});
  let pool=combined();
  const sessions=createSessions({getPool:()=>pool,stockPool,history:db.history,catalogItem,avatarInfo,models});
  let writing=false;

  async function edit(path,data){
    if(writing||sessions.isActive())throw Error('请先结束当前赛事再修改球员库');
    const now=Date.now();
    for(const [key,x] of talent)if(x.expiresAt<=now)talent.delete(key);
    if(path==='/api/custom-players/roll'){
      const seed=crypto.getRandomValues(new Uint32Array(1))[0]||1;
      const rollId=crypto.randomUUID(),expiresAt=now+15*60*1000;
      if(talent.size>=64)talent.delete(talent.keys().next().value);
      const {tier,valueScore}=rollCustomTalent({pool:stockPool,seed});
      talent.set(rollId,{seed,expiresAt});
      return {rollId,talentTier:tier,valueScore,expiresAt};
    }
    writing=true;
    try{
      let next,card;
      if(path==='/api/custom-players/remove'){
        next=custom.filter(p=>p.n!==data.id);
        if(next.length===custom.length)throw Error('没有该自建球员');
      }else if(path==='/api/custom-players'){
        const roll=talent.get(data.rollId);
        if(!roll)throw Error('天赋已过期，请重新抽取');
        card=generateCustomPlayer(data.player,{pool:stockPool,seed:roll.seed,existingIds:Object.keys(pool)});
        next=[...custom,card];
      }else throw Error('未知球员操作');
      await db.custom.save(next);
      custom=next;pool=combined();
      if(card)talent.delete(data.rollId);
      return card?{player:publicCustomPlayer(card,{includeValueScore:true}),count:custom.length}:
        {removed:true,count:custom.length};
    }finally{writing=false}
  }

  function setModel({baseUrl,model,key,clear}){
    if(sessions.isActive())throw Error('请先结束当前赛事');
    if(clear){delete models.mobile;return {enabled:false}}
    const url=new URL(baseUrl);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
        url.origin===self.location.origin||!model?.trim())throw Error('请使用 HTTPS 模型服务地址和模型名');
    // Memory only. Never send a key to the catalog, replay or IndexedDB.
    models.mobile={provider:'openai-compatible',baseUrl:url.href,model:model.trim(),label:model.trim(),
      jsonMode:false,retries:1,timeoutMs:60000,env:key?{MOBILE_KEY:key}:{},
      ...(key?{apiKeyEnv:'MOBILE_KEY'}:{})};
    return {enabled:true};
  }

  return async function handle(route,method,data){
    const url=new URL(route,self.location.origin),path=url.pathname;
    if(path==='/api/catalog'){
      const cards=Object.values(pool);
      return {players:cards.map(p=>({...catalogItem(p),...avatarInfo(p.n)})),
        decades:[...new Set(cards.map(p=>p.decade).filter(Number.isFinite))].sort(),
        models:Object.keys(models).map(id=>({id,label:models[id].label,usingPlan:false})),
        databaseNotice:database.notice,countryNotice:database.countryNotice,synergyCatalog:synergyCatalog(),coachPool:COACH_POOL.filter(c=>c.id!=='grandma').map(c=>coachCard(c.id)),coachAttributes:COACH_ATTRIBUTES};
    }
    if(path==='/api/mobile-model'&&method==='POST')return setModel(data);
    if(path==='/api/custom-players'&&method==='GET')
      return {enabled:true,players:custom.map(p=>publicCustomPlayer(p,{includeValueScore:true}))};
    if(path.startsWith('/api/custom-players')&&method==='POST')return edit(path,data);
    if(path==='/api/expedition-bosses')return historicalCatalog({duels:true});
    if(path==='/api/historical-matchups'&&method==='GET')return historicalMatchups();
    if(path==='/api/expedition-hall'&&method==='GET')return db.expedition.hall();
    if(path==='/api/expeditions')return method==='GET'?db.expedition.list():db.expedition.create(data);
    const exp=path.match(/^\/api\/expeditions\/([\da-f-]+)(?:\/(action|matches)(?:\/(\d+))?)?$/);
    if(exp){
      if(method==='POST'&&exp[2]==='action')return db.expedition.action(exp[1],data);
      if(method==='GET'&&exp[2]==='matches'){const m=await db.expedition.match(exp[1],Number(exp[3]));return {...m,scoutingReview:m.scoutingReview??reviewMatch(m)};}
      if(method==='GET'&&!exp[2])return db.expedition.get(exp[1]);
    }
    if(path==='/api/history'&&method==='GET')
      return combinedHistoryList(db.history,db.expedition,{offset:Number(url.searchParams.get('offset')??0),limit:Number(url.searchParams.get('limit')??20)});
    if(path.startsWith('/api/history/')&&method==='GET'){
      const id=decodeURIComponent(path.slice('/api/history/'.length)),exp=expeditionHistoryId(id);
      const item=exp?await db.expedition.historyRecord(exp.runId,exp.index):await db.history.get(id);
      if(!item)throw Object.assign(Error('本机没有该场记录'),{status:404});
      return item;
    }
    if(path==='/api/historical-sessions'||/^\/api\/sessions(?:\/|$)/.test(path)){
      if(writing)throw Error('正在保存自建球员');
      return sessions(path,method,data);
    }
    throw Object.assign(Error('本地没有此功能'),{status:404});
  };
});

// Concurrent requests are required while the runner awaits human coaching decisions.
self.onmessage=async({data:{id,path,method,input}})=>{
  try{
    const handle=await initial;
    const result=await handle(path,method,input);
    self.postMessage({id,status:200,result});
  }catch(e){
    self.postMessage({id,status:e.status??400,result:{error:e.message||'本机操作失败'}});
  }
};

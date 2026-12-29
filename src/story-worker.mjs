import {stories,newStory,storyAction,storyView} from './story-season.mjs';

const ready=new Promise((resolve,reject)=>{
 const open=indexedDB.open('arena-stories',1);
 open.onupgradeneeded=()=>{for(const key of ['index','slots','games'])open.result.createObjectStore(key)};
 open.onerror=()=>reject(open.error);
 open.onsuccess=()=>resolve(open.result);
});
const get=(db,table,key)=>new Promise((resolve,reject)=>{
 const req=db.transaction(table).objectStore(table).get(key);
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
function commit(db,s,prev,start){
 return new Promise((resolve,reject)=>{
  const t=db.transaction(['index','slots','games'],'readwrite'),key=s.chapter;
  const menu=t.objectStore('index'),slots=t.objectStore('slots'),games=t.objectStore('games');
  t.oncomplete=()=>resolve();
  t.onabort=()=>reject(new Error(t.error?.name==='QuotaExceededError'?'本机空间不足，原进度已保留':'存档已变动，请重开故事'));
  const read=menu.get(key);
  read.onsuccess=()=>{
   if(read.result?.revision!==prev){t.abort();return}
   if(start)games.delete(IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]));
   if(s.phase==='report')games.put(s.game,[key,s.reports.length-1]);
   const g=s.game;
   const score=g?.result?.score??g?.snapshot?.s.score??null;
   menu.put({phase:s.phase,side:s.side,revision:s.revision,wins:s.wins,score},key);
   slots.put(g?.result?{...s,game:null,archived:s.reports.length-1}:s,key);
  };
 });
}
let deck;
async function run(action){
 const db=await ready,{chapter:key,type}=action;
 if(type==='load'&&!key){
  const slots=await Promise.all(Object.keys(stories).map(async k=>[k,await get(db,'index',k)??null]));
  return {phase:'intro',slots:Object.fromEntries(slots)};
 }
 if(!Object.hasOwn(stories,key))throw Error('请选择已有故事');
 deck??=await (await fetch('/story-cards.json')).json();
 const prior=await get(db,'slots',key);
 if(type==='start'){
  const seed=action.seed??(crypto.getRandomValues(new Uint32Array(1))[0]||1);
  const s=newStory(key,seed,deck);
  s.revision=(prior?.revision??-1)+1;
  await commit(db,s,prior?.revision,true);return storyView(s);
 }
 if(!prior)throw Error('本章尚未开始');
 if(type==='replay'||prior.archived!==undefined){
  const index=type==='replay'?action.id:prior.archived;
  if(!Number.isSafeInteger(index)||!prior.reports[index])throw Error('找不到战报');
  prior.game=await get(db,'games',[key,index]);
  delete prior.archived;
  if(!prior.game)throw Error('无法读取回放');
 }
 if(type==='load'||type==='replay')return storyView(prior,type==='replay');
 const revision=prior.revision;
 const next=await storyAction(prior,action,deck);
 await commit(db,next,revision,false);
 return storyView(next);
}
let queue=Promise.resolve();
self.onmessage=({data})=>{
 queue=queue.then(async()=>{
  try{self.postMessage({id:data.id,result:await run(data.action)})}
  catch(e){self.postMessage({id:data.id,error:e.message})}
 });
};

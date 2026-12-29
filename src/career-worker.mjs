import {newCareer,careerView,careerAction,careerFilm,resumeCareer} from './career-season.mjs';
import {newGrowth} from './career-growth.mjs';

const db=new Promise((resolve,reject)=>{
 const open=indexedDB.open('arena-legend',1);
 open.onupgradeneeded=()=>open.result.createObjectStore('players');
 open.onsuccess=()=>resolve(open.result);
 open.onerror=()=>reject(open.error);
});
function read(connection,key='career'){
 return new Promise((resolve,reject)=>{
  const r=connection.transaction('players').objectStore('players').get(key);
  r.onsuccess=()=>resolve(r.result);
  r.onerror=()=>reject(r.error);
 });
}
function save(connection,s,last,film,restart){
 return new Promise((resolve,reject)=>{
  const t=connection.transaction('players','readwrite'),table=t.objectStore('players');
  t.oncomplete=()=>resolve();
  t.onabort=()=>reject(Error('本机生涯存档没有写入，请重新读档。'));
  const r=table.get('career');
  r.onsuccess=()=>{
   if(r.result?.revision!==last){t.abort();return}
   if(restart)table.delete(IDBKeyRange.bound('film:','film:\uffff'));
   if(film)table.put(film,'film:'+s.last.filmId);
   table.put(s,'career');
  };
 });
}
let deck;
async function request(action){
 const connection=await db;
 const prior=await read(connection);
 if(action.type==='film'){
  const input=await read(connection,'film:'+action.id);
  if(!input)throw Error('没有这场比赛的回放');
  return careerFilm(input);
 }
 if(action.type==='load'&&!prior)return {phase:'intro',growth:newGrowth()};
 deck??=await (await fetch('/career-cards.json')).json();
 resumeCareer(prior,deck);
 if(action.type==='load')return careerView(prior,deck);
 let next,film,history;
 if(action.type==='start'){
  next=newCareer(action.seed??(crypto.getRandomValues(new Uint32Array(1))[0]||1));
  next.revision=(prior?.revision??-1)+1;
 }else if(action.type==='choose')next=await careerAction(prior,action,deck,(record,frames)=>{film=record;history=frames});
 else throw Error('未知生涯操作');
 const result=careerView(next,deck);
 await save(connection,next,prior?.revision,film,action.type==='start');
 if(film)result.film=await careerFilm(film,history);
 return result;
}
self.onmessage=async ({data})=>{
 try{self.postMessage({id:data.id,result:await request(data.action)})}
 catch(e){self.postMessage({id:data.id,error:e.message})}
};

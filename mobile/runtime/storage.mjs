/** Local Web Worker storage. Multiple open workers share one database. */
import { createStores } from './stores.mjs';

const tables=['history','historyList','runs','runList','replays','custom'];

function connect(name){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    let blocked=false;
    req.onupgradeneeded=()=>{
      for(const table of tables)req.result.createObjectStore(table);
    };
    req.onblocked=()=>{
      blocked=true;
      reject(Error('存档升级被其他窗口阻止，请关闭其他窗口后重试'));
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      db.onversionchange=()=>db.close();
      if(blocked)db.close();
      else resolve(db);
    };
  });
}

// Read the current revision and enqueue every dependent write in the *same*
// success callback. No async work may run inside an IndexedDB write transaction.
function transaction(db,tables,request,update){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(tables,update?'readwrite':'readonly');
    let value,failure;
    tx.oncomplete=()=>resolve(value);
    tx.onabort=()=>{
      const cause=failure??tx.error;
      if(cause?.name==='QuotaExceededError')reject(Error('设备存储空间不足，原存档已保留'));
      else reject(cause??Error('本机存档操作中断'));
    };
    const req=request(tx.objectStore(tables[0]));
    req.onsuccess=()=>{
      try{
        value=update?update(req.result,{
          put:(table,key,row)=>tx.objectStore(table).put(row,key),
          add:(table,key,row)=>tx.objectStore(table).add(row,key)
        }):req.result;
      }catch(error){
        failure=error;
        tx.abort();
      }
    };
  });
}

export async function openStorage({name='nba-cyber-arena'}={}){
  if(!globalThis.indexedDB)throw Error('此设备无法打开本地存档，请检查 WebView 是否支持 IndexedDB');
  const db=await connect(name);
  return createStores({
    get:(table,key)=>transaction(db,[table],store=>store.get(key)),
    list:table=>transaction(db,[table],store=>store.getAll()),
    update:(tables,key,change)=>transaction(db,tables,store=>store.get(key),change),
    close:()=>db.close()
  });
}

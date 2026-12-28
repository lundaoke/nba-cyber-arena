// Injected as a local import in the mobile pages. Never replace system fetch.
const worker=new Worker('/arena-worker.js');
const pending=new Map();
let sequence=0,broken=false;
worker.onmessage=({data:{id,status,result}})=>{
  const call=pending.get(id);
  if(!call)return;
  call.finish();
  call.resolve({ok:status>=200&&status<300,status,json:async()=>result});
};
worker.onerror=worker.onmessageerror=()=>{
  broken=true;
  for(const call of pending.values()){
    call.finish();
    call.reject(Error('本机比赛引擎启动失败，请更新 Android 系统 WebView 后重试'));
  }
};

export async function apiFetch(path,{method='GET',body,signal}={}){
  if(broken)throw Error('本机比赛引擎不可用，请重启应用');
  if(!path.startsWith('/api/'))throw Error('只允许本机游戏接口');
  const input=body?JSON.parse(body):{},id=++sequence;
  return new Promise((resolve,reject)=>{
    const finish=()=>{pending.delete(id);signal?.removeEventListener('abort',abort)};
    const abort=()=>{finish();reject(new DOMException('Aborted','AbortError'))};
    if(signal?.aborted)return abort();
    signal?.addEventListener('abort',abort,{once:true});
    pending.set(id,{resolve,reject,finish});
    try{worker.postMessage({id,path,method,input})}
    catch(e){finish();reject(e)}
  });
}

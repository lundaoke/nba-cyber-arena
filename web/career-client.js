// Simulation and storage run off the rendering thread on both platforms.
let worker,serial=0;
const pending=new Map();
function startWorker(){
 const w=new Worker('/story-engine/career-worker.js',{type:'module'});
 w.onmessage=({data:{id,result,error}})=>{
  const task=pending.get(id);
  if(!task)return;
  pending.delete(id);
  if(error)task.reject(new Error(error));else task.resolve(result);
 };
 w.onerror=()=>{
  for(const task of pending.values())task.reject(new Error('生涯引擎加载失败，请重新打开本页'));
  pending.clear();w.terminate();worker=null;
 };
 return w;
}
export function careerRequest(action){
 worker??=startWorker();
 return new Promise((resolve,reject)=>{
  const id=++serial;
  pending.set(id,{resolve,reject});
  worker.postMessage({id,action});
 });
}

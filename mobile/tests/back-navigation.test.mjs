import test from 'node:test';
import assert from 'node:assert/strict';
import {androidBack} from '../ui/back-navigation.js';
function fixture(path='/',{visibleHome=true,handled=false,loaded=true,dialogs=[]}={}){
  const calls=[];
  const win={location:{pathname:path,replace:p=>calls.push(['replace',p])},
    ...(loaded?{arenaPageBack:()=>{calls.push('page');return handled}}:{})};
  const doc={querySelectorAll:()=>dialogs.map(t=>({close:()=>calls.push(['close',t])})),
    getElementById:()=>({hidden:!visibleHome})};
  return {win,doc,calls};
}
test('Android Back closes only the last open dialog first',()=>{
  const f=fixture('/',{dialogs:['first','second']});assert.equal(androidBack(f.win,f.doc),'handled');
  assert.deepEqual(f.calls,[['close','second']]);
});
test('only visible arena home can request backgrounding',()=>{
  for(const path of ['/','/index.html']){
    let f=fixture(path);assert.equal(androidBack(f.win,f.doc),'home');
    f=fixture(path,{visibleHome:false});assert.equal(androidBack(f.win,f.doc),'handled');
    f=fixture(path,{handled:true});assert.equal(androidBack(f.win,f.doc),'handled');
  }
});
test('each secondary screen obeys its own back action before returning to arena',()=>{
  for(const path of ['/expedition.html','/story.html','/career.html']){
    let f=fixture(path,{handled:true});assert.equal(androidBack(f.win,f.doc),'handled');assert.deepEqual(f.calls,['page']);
    f=fixture(path);assert.equal(androidBack(f.win,f.doc),'handled');assert.deepEqual(f.calls,['page',['replace','/']]);
  }
});
test('loading or unknown page never requests exit',()=>{
  let f=fixture('/',{loaded:false});assert.equal(androidBack(f.win,f.doc),'handled');assert.deepEqual(f.calls,[]);
  f=fixture('/unknown');assert.equal(androidBack(f.win,f.doc),'handled');assert.deepEqual(f.calls,['page']);
});

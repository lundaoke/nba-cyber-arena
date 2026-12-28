// Build-time only. The worker gets the same orchestration code as the desktop
// server, without starting a server or shipping the Node filesystem adapters.
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('\r\n','\n');
const server=read('../server.mjs');

// Fail the build on ambiguous or removed boundaries instead of shipping a
// partial dispatcher after a desktop refactor.
function position(text,anchor){
  const index=text.indexOf(anchor);
  if(index<0||index!==text.lastIndexOf(anchor))throw Error('Mobile session adapter needs a unique anchor: '+anchor);
  return index;
}
function section(first,next){
  const start=position(server,first),end=position(server,next);
  if(end<=start)throw Error('Mobile session boundaries reordered: '+first);
  return server.slice(start,end).trimEnd();
}
function inject(text,anchor,code){
  const at=position(text,anchor);
  return text.slice(0,at)+code+text.slice(at+anchor.length);
}

export function buildCatalog({srcPrefix='../../src/',webPrefix='../../web/'}={}){
  const card=section('function catalogItem(p) {','function publicDraft(d)');
  return inject(read('./runtime/catalog.mjs'),'/* @server:catalog */','export '+card)
    .replaceAll('../../src/',srcPrefix).replaceAll('../../web/',webPrefix);
}

export function buildSessions({srcPrefix='../../src/'}={}){
  const parts={
    constants:section('const difficulties = new Set(','const explainError='),
    config:section('function publicDraft(d)','export function createArenaServer('),
    model:section(' const modelFor=',' const setPlanModels='),
    scheduler:section(' function baseDraftView(s)',' async function body(req)'),
    routes:section("    if(path==='/api/historical-sessions'","  }catch(e){json(res,{error:explainError(e)}")
  };
  // IndexedDB resolves asynchronously. A cancel can arrive during the write.
  let scheduler=inject(parts.scheduler,'match.historyId=historyStore.save(','match.historyId=(await historyStore.save(');
  scheduler=inject(scheduler,'config:s.config,result,pair}).id;','config:s.config,result,pair})).id;');
  scheduler=inject(scheduler,'s.matches.push(match);','if(s.cancelled)return;\n    s.matches.push(match);');
  parts.scheduler=inject(scheduler,'setImmediate(resolve)','setTimeout(resolve,0)')
    .replace('请检查历史目录权限。','请检查设备剩余存储空间。');

  // Keep the server's authorization checks for game actions. Desktop account
  // authorization is not a mobile provider. Only the supplied models are valid.
  parts.routes=parts.routes
    .replaceAll("if(authPending&&config.seats.some(x=>planModelIds.has(x.coachModel??x.model)))throw err('请先完成订阅授权',409);",'')
    .replaceAll('req.method','method')
    .replaceAll('await body(req)','input')
    .replaceAll('json(res,','reply(');
  let source=read('./runtime/sessions.mjs');
  for(const [key,code] of Object.entries(parts))source=inject(source,'/* @server:'+key+' */',code);
  source=source.replaceAll("'./src/","'"+srcPrefix);
  if(/@server:|\b(?:req|res|process|Buffer|setImmediate|authPending|planModelIds)\b|['"]node:/.test(source)){
    throw Error('Unexpected desktop dependency in mobile session runtime');
  }
  return source;
}

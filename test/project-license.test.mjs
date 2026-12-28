import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createArenaServer} from '../server.mjs';
test('official source-available license is accessible locally as inert UTF-8 text',async()=>{
 const server=createArenaServer({models:{}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const page=await fetch(base);assert.match(await page.text(),/href="\/license.txt"/);
  const res=await fetch(base+'/license.txt');assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'text/plain; charset=utf-8');
  assert.equal(await res.text(),readFileSync(new URL('../LICENSE',import.meta.url),'utf8'));
 }finally{await new Promise(r=>server.close(r))}
});

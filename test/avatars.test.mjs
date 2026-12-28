import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, symlinkSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { database } from '../src/data.mjs';
import { createArenaServer } from '../server.mjs';
import { avatarFiles, createLocalAvatars } from '../src/avatars.mjs';
import { avatarMarkup, normalizeAppearance, composeAvatar, APPEARANCE_OPTIONS } from '../web/avatar-ui.js';
const fixture=Buffer.from('UklGRjAAAABXRUJQVlA4ICQAAABwAQCdASoEAAQAAUAmJaACdAGIQAD++AHM7f+LQ/t5/wa2lAA=','base64'); // 4x4 solid-color WebP
test('all catalog players have deterministic era filenames; collisions disambiguate',()=>{
 const files=avatarFiles(database.players);
 assert.equal(files.size,Object.keys(database.players).length);
 assert.equal(new Set(files.values()).size,files.size);
 assert.equal(files.get('LeBron'),'lebron-2012-13.webp');
 assert.equal(files.get('Kobe'),'kobe-2007-08.webp');
 assert.ok([...files.values()].every(x=>/^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(x)));
 const variants=[{n:'A B',season:'2000–01'},{n:'A-B',season:'2000–01'}];
 assert.notEqual(avatarFiles(variants).get('A B'),avatarFiles(variants).get('A-B'));
 assert.equal(avatarFiles(variants).get('A B'),avatarFiles([...variants].reverse()).get('A B'));
});
test('illustrative art is stable, diversified and configurable through whitelist',()=>{
 const ids=Object.keys(database.players);
 const art=ids.map(id=>composeAvatar(id));assert.ok(new Set(art).size>=ids.length*.98);
 for(const key of ['hairStyle','beardStyle','faceShape','eyes','eyebrows','nose','mouth','accessory','skinColor','jerseyColor'])assert.ok(new Set(ids.map(id=>normalizeAppearance(id)[key])).size>=3,key);
 assert.equal(composeAvatar('LeBron'),composeAvatar('LeBron'));
 const spec={hairStyle:'braids',faceShape:'angular',beardStyle:'full',skinColor:'#AB6F42',hairColor:'#212121',jerseyColor:'#112233',trimColor:'#DDBB44',eyes:'wide',eyebrows:'bold',nose:'angular',mouth:'smile',accessory:'goggles'};
 const a=normalizeAppearance('LeBron',spec);
 for(const [k,v] of Object.entries(spec))assert.equal(a[k],v);
 const svg=composeAvatar('LeBron',spec);assert.notEqual(svg,composeAvatar('LeBron'));assert.match(svg,/#AB6F42/);assert.match(svg,/#112233/);
 const invalid={hairStyle:'<script>',skinColor:'url(https://outside.test/x)',accessory:'" onclick="alert(1)'};
 const sanitized=composeAvatar('LeBron',invalid);assert.equal(sanitized,composeAvatar('LeBron'));assert.doesNotMatch(sanitized,/script|https?:|onclick=/);
 assert.ok(APPEARANCE_OPTIONS.hairStyle.includes('bald'));assert.ok(APPEARANCE_OPTIONS.hairStyle.includes('curly'));
 assert.match(avatarMarkup({avatarUrl:'https://outside.test/x',season:'2012–13'},'LeBron'),/示意头像/);
 assert.match(avatarMarkup({},'LeBron'),/<small class="avatar-caption">示意<\/small>/);
 assert.match(composeAvatar('LeBron'),/fill="#614c40"/);
 assert.match(avatarMarkup({avatarUrl:'/avatars/lebron-2012-13.webp'},'LeBron'),/has-photo/);
 assert.doesNotMatch(avatarMarkup({avatarUrl:'https://outside.test/x'},'LeBron'),/<img/);
});
test('local avatar endpoint only serves catalog WebP files, gracefully handles missing and unsafe assets',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'arena-avatar-test-')),directory=join(tmp,'avatars');mkdirSync(directory);
 const file='lebron-2012-13.webp',invalid='kobe-2007-08.webp';
 writeFileSync(join(directory,file),fixture);
 writeFileSync(join(directory,invalid),'not a WEBP file.'.repeat(3));
 writeFileSync(join(directory,'unknown-2012-13.webp'),fixture);
 writeFileSync(join(tmp,'private.txt'),fixture);
 const known=avatarFiles(database.players),symlinkId=[...known.keys()].find(id=>id!=='LeBron'&&id!=='Kobe'),symlinkName=known.get(symlinkId);
 try{symlinkSync(join(tmp,'private.txt'),join(directory,symlinkName))}catch(e){if(!['EPERM','EACCES','ENOSYS'].includes(e.code))throw e;}
 const local=createLocalAvatars(directory,database.players);assert.equal(local.info(symlinkId).avatarUrl,null);
 const server=createArenaServer({models:{},avatarDir:directory});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const catalog=await(await fetch(base+'/api/catalog')).json();
  const p=catalog.players.find(p=>p.id==='LeBron');assert.equal(p.avatarFile,file);assert.equal(p.avatarUrl,'/avatars/'+file);
  assert.ok(catalog.players.some(x=>x.avatarFile&&!x.avatarUrl));
  const get=await fetch(base+p.avatarUrl);assert.equal(get.status,200);assert.equal(get.headers.get('content-type'),'image/webp');assert.equal(get.headers.get('cross-origin-resource-policy'),'same-origin');assert.deepEqual(Buffer.from(await get.arrayBuffer()),fixture);
  for(const path of ['/avatars/'+invalid,'/avatars/unknown-2012-13.webp','/avatars/'+symlinkName,'/avatars/%2e%2e/private.txt','/avatars/%2e%2e%2Fprivate.txt','/avatars/..%2Fprivate.txt','/avatars/absent.webp'])assert.equal((await fetch(base+path)).status,404,path);
  const module=await fetch(base+'/avatar-ui.js');assert.equal(module.status,200);assert.match(module.headers.get('content-type'),/javascript/);
  const root=await fetch(base+'/');assert.match(root.headers.get('content-security-policy'),/default-src 'self'/);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(tmp,{recursive:true,force:true})}
});
test('private avatar overrides are preferred to bundled art, invalid override uses bundled',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'arena-avatar-fallback-')),local=join(tmp,'custom'),bundled=join(tmp,'bundle');mkdirSync(local);mkdirSync(bundled);
 const file='lebron-2012-13.webp';
 try{
  writeFileSync(join(bundled,file),fixture);
  const photos=createLocalAvatars(local,database.players,bundled);
  assert.equal(photos.info('LeBron').avatarUrl,'/avatars/'+file);assert.deepEqual(photos.read(file),fixture);
  const alternate=Buffer.from(fixture);alternate[25]^=1;
  writeFileSync(join(local,file),alternate);
  assert.deepEqual(photos.read(file),alternate);
  writeFileSync(join(local,file),'invalid image'.repeat(2));assert.deepEqual(photos.read(file),fixture);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('bundled WebP packs are served without extraction and bad/unknown entries ignored',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'arena-avatar-pack-')),local=join(tmp,'custom'),bundle=join(tmp,'bundle'),packs=join(tmp,'packs');mkdirSync(local);mkdirSync(bundle);mkdirSync(packs);
 try{
  const file='lebron-2012-13.webp';
  writeFileSync(join(packs,'pack-01.json'),JSON.stringify({version:1,images:{[file]:fixture.toString('base64'),'kobe-2007-08.webp':'not-a-webp','unknown-2020-21.webp':fixture.toString('base64')}}));
  const a=createLocalAvatars(local,database.players,bundle,packs);
  assert.equal(a.info('LeBron').avatarUrl,'/avatars/'+file);assert.deepEqual(a.read(file),fixture);assert.equal(a.read('unknown-2020-21.webp'),null);assert.equal(a.info('Kobe').avatarUrl,null);
  const custom=Buffer.from(fixture);custom[25]^=1;writeFileSync(join(local,file),custom);assert.deepEqual(a.read(file),custom);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('shipped portrait packs cover declared representative seasons with exact checksums',async()=>{
 const {readFileSync}=await import('node:fs');const {createHash}=await import('node:crypto');const {fileURLToPath}=await import('node:url');
 const packDir=fileURLToPath(new URL('../data/portraits/',import.meta.url));
 const manifest=JSON.parse(readFileSync(join(packDir,'manifest.json'),'utf8'));
 const items=manifest.items;assert.equal(items.length,manifest.count);assert.ok(items.length>=48);
 const byId=avatarFiles(database.players);const a=createLocalAvatars(join(packDir,'missing-local'),database.players,null,packDir);
 for(const item of items){assert.equal(item.file,byId.get(item.id));const data=a.read(item.file);assert.ok(data,item.file);assert.equal(createHash('sha256').update(data).digest('hex'),item.sha256);}
 assert.equal(Object.keys(database.players).filter(id=>a.info(id).avatarUrl).length,items.length);
});

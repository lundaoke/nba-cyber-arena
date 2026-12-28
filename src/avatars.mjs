/** Local avatar catalog: user overrides and bundled original artwork. No external fetch. */
import { createHash } from 'node:crypto';
import { constants, lstatSync, openSync, closeSync, fstatSync, readSync, realpathSync } from 'node:fs';
import { resolve, join } from 'node:path';
const MAX_IMAGE_BYTES=2*1024*1024;
const SAFE=/^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;
const slug=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-+$/,'')||'player';
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
export function avatarFiles(pool) {
 const cards=Array.isArray(pool)?pool:Object.values(pool),files=new Map(),groups=new Map();
 for(const p of cards){
  const id=p.n??p.id,base=slug(id)+'-'+slug(p.season??p.yearEnd??'unknown');
  if(!groups.has(base))groups.set(base,[]);groups.get(base).push(id);
 }
 for(const [base,ids] of groups)for(const id of ids)files.set(id,base+(ids.length>1?'-'+digest(id):'')+'.webp');
 if(new Set(files.values()).size!==files.size)throw Error('Avatar filename collision');
 return files;
}
export function createLocalAvatars(directory,pool,fallbackDirectory=null) {
 const roots=[resolve(directory),...(fallbackDirectory?[resolve(fallbackDirectory)]:[])],files=avatarFiles(pool),allowed=new Set(files.values());
 function check(file,root){
  if(!SAFE.test(file)||!allowed.has(file))return null;
  const path=join(root,file);
  try {
   // Refuse a symlinked avatar directory and file; no arbitrary filesystem lookup.
   const actual=realpathSync(root);if(process.platform==='win32'?actual.toLowerCase()!==root.toLowerCase():actual!==root)return null;
   const st=lstatSync(path);if(!st.isFile()||st.size<20||st.size>MAX_IMAGE_BYTES)return null;
   return path;
  } catch {return null;}
 }
 function readFrom(file,root) {
  const path=check(file,root);if(!path)return null;
  let fd;
  try{
   fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
   const st=fstatSync(fd);if(!st.isFile()||st.size<20||st.size>MAX_IMAGE_BYTES)return null;
   const bytes=Buffer.alloc(st.size);let offset=0,n;while(offset<bytes.length&&(n=readSync(fd,bytes,offset,bytes.length-offset,null))>0)offset+=n;
   if(offset!==st.size||readSync(fd,Buffer.alloc(1),0,1,null)!==0||bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP'||bytes.readUInt32LE(4)!==bytes.length-8)return null;
   return bytes;
  }catch{return null}finally{if(fd!==undefined)closeSync(fd);}
 }
 function read(file){for(const root of roots){const data=readFrom(file,root);if(data)return data;}return null;}
 // Mark only an allowlisted regular file as present; malformed data fails at
 // serving time; the browser retains the illustrative fallback below the image.
 function info(id) {
  const file=files.get(id);
  return {avatarFile:file??null,avatarUrl:file&&roots.some(root=>check(file,root))?'/avatars/'+file:null};
 }
 return {info,read};
}

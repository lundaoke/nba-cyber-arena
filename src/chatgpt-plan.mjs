/** Local, personal Sign in with ChatGPT token-sharing integration.
 * Implements the documented public-client OAuth flow. No Codex credential
 * access, no private ChatGPT API, no API-key fallback. Call only from backend.
 */
import { randomBytes, randomUUID, createHash, createPublicKey, verify, timingSafeEqual } from 'node:crypto';
import { mkdir, lstat, readFile, rename, unlink, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';

const ISSUER='https://auth.openai.com', RESOURCE='https://api.openai.com/v1';
const AUTH=ISSUER+'/api/accounts/authorize', TOKEN=ISSUER+'/api/accounts/oauth/token';
const JWKS=ISSUER+'/.well-known/jwks.json', DISCOVERY=ISSUER+'/.well-known/openid-configuration';
const SCOPE='openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const USAGE_URL='https://chatgpt.com/settings/usage';
const DYNAMIC='dynamic_agent_client', MAX=1024*1024;
const terminalRefresh=new Set(['invalid_grant','invalid_refresh_token','token_expired','refresh_token_expired','refresh_token_invalidated','refresh_token_reused']);
const knownCode=/^[a-zA-Z0-9_-]{1,100}$/;
const nonempty=v=>typeof v==='string'&&v.length>0;
const clientId=v=>typeof v==='string'&&/^oaiapp_[A-Za-z0-9_-]+$/.test(v);
const opaque=()=>randomBytes(32).toString('base64url');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export class ChatGPTPlanError extends Error {
 constructor(code,message,meta={}){super(message);this.name='ChatGPTPlanError';this.code=code;Object.assign(this,meta);}
}
const fail=(code,message,meta)=>new ChatGPTPlanError(code,message,meta);
const tokenSharing=scopes=>Array.isArray(scopes)&&scopes.includes('chatgpt.tokens.use.direct')&&scopes.includes('resource.invoke');
const safeCode=v=>typeof v==='string'&&knownCode.test(v)?v:undefined;
function safeMeta(response,errorData) {
 const data=obj(errorData?.error)?errorData.error:errorData;
 return {status:response.status,providerCode:safeCode(data?.code??errorData?.error),requestId:safeCode(response.headers?.get?.('x-request-id')),parameter:safeCode(data?.param)};
}
function responseError(response,errorData) {
 const meta=safeMeta(response,errorData);
 return fail(meta.providerCode??'http_error','ChatGPT plan request failed (HTTP '+response.status+')',meta);
}
async function boundedText(response,limit=MAX){
 if(!response.body?.getReader){const t=await response.text();if(Buffer.byteLength(t)>limit)throw fail('response_too_large','Response exceeds limit');return t}
 const reader=response.body.getReader();const data=[];let bytes=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){void reader.cancel();throw fail('response_too_large','Response exceeds limit')}data.push(value)}
  return Buffer.concat(data).toString('utf8');
 }finally{reader.releaseLock()}
}
async function jsonResponse(response) {
 const raw=await boundedText(response);
 let body;try{body=raw?JSON.parse(raw):null}catch{body=null}
 if(!response.ok)throw responseError(response,body);
 if(!obj(body))throw fail('invalid_response','Invalid JSON response from ChatGPT service');
 return body;
}

function normalizeRedirect(value){
 let url;try{url=new URL(value)}catch{throw fail('configuration','An HTTP loopback callback is required')}
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/auth/callback'||url.search||url.hash||url.username||url.password)throw fail('configuration','Callback must be http://127.0.0.1:<port>/auth/callback');
 return url.href;
}
function publicProfile(p,active){
 return {id:p.id,label:p.label,email:p.email??null,connected:nonempty(p.accessToken),sharing:nonempty(p.accessToken)&&tokenSharing(p.scopes),expiresAt:p.expiresAt??null,active:active===p.id};
}
const clearTokens=p=>{for(const k of ['accessToken','refreshToken','idToken','expiresAt','earliestRefreshAt','scopes'])delete p[k]};
function validateTokenResponse(body,{previous=null,requireId=false,now}){
 if(!nonempty(body.access_token)||body.token_type?.toLowerCase()!=='bearer'||!Number.isFinite(body.expires_in)||body.expires_in<=0||body.expires_in>86400)throw fail('invalid_token_response','Invalid bearer-token response');
 if(requireId&&!nonempty(body.id_token))throw fail('invalid_id_token','Identity token missing');
 const scopes=typeof body.scope==='string'?body.scope.split(/\s+/).filter(Boolean):previous?.scopes;
 if(!Array.isArray(scopes))throw fail('invalid_token_response','OAuth granted scopes missing');
 if(scopes.includes('offline_access')&&!nonempty(body.refresh_token))throw fail('invalid_token_response','Renewable OAuth grant missing replacement refresh token');
 return {accessToken:body.access_token,refreshToken:body.refresh_token??null,idToken:body.id_token??previous?.idToken??null,scopes,expiresAt:now+body.expires_in*1000};
}
async function verifyIdentity(raw,expectedClient,nonce,request,now){
 let header,claims,parts;
 try{
  if(typeof raw!=='string'||raw.length>65536)throw Error();
  parts=raw.split('.');if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
  header=JSON.parse(Buffer.from(parts[0],'base64url'));claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  if(!obj(header)||!obj(claims)||header.alg!=='RS256'||!nonempty(header.kid)||header.crit||header.jku||header.x5u)throw Error();
 }catch{throw fail('invalid_id_token','Invalid ID token header')}
 const keys=await request(JWKS,{},jsonResponse);
 let verified=false;try{
  const matches=Array.isArray(keys.keys)?keys.keys.filter(k=>k.kid===header.kid):[];
  if(matches.length!==1)throw Error();
  const jwk=matches[0];
  if(jwk.kty!=='RSA'||(jwk.alg&&jwk.alg!=='RS256')||(jwk.use&&jwk.use!=='sig')||(jwk.key_ops&&!jwk.key_ops.includes('verify')))throw Error();
  const key=createPublicKey({key:jwk,format:'jwk'});
  if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error();
  verified=verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url'));
 }catch{}
 const time=now/1000, audience=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!verified||claims.iss!==ISSUER||!audience.includes(expectedClient)||(audience.length>1&&claims.azp!==expectedClient)||(claims.azp&&claims.azp!==expectedClient)||!nonempty(claims.sub)||!Number.isFinite(claims.exp)||claims.exp<=time||!Number.isFinite(claims.iat)||claims.iat>time+5||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>time+5))||(nonce!==undefined&&!same(claims.nonce,nonce)))throw fail('invalid_id_token','ID token signature or identity claims failed verification');
 return {issuer:claims.iss,subject:claims.sub,email:typeof claims.email==='string'?claims.email:null};
}
async function readSSE(response){
 if(!response.ok)return jsonResponse(response);
 if(!response.body?.getReader)throw fail('invalid_response','Streaming response missing');
 const reader=response.body.getReader(), decoder=new TextDecoder();
 let text='',carry='',eventData=[],completed=false,total=0;
 const handle=()=>{
  if(!eventData.length)return;
  const raw=eventData.join('\n');eventData=[];
  if(raw==='[DONE]')return;
  let e;try{e=JSON.parse(raw)}catch{throw fail('invalid_response','Malformed stream event')}
  if(e.type==='response.output_text.delta'&&typeof e.delta==='string'){text+=e.delta;if(Buffer.byteLength(text)>MAX)throw fail('response_too_large','Output exceeds limit')}
  else if(e.type==='response.completed'){completed=true}
  else if(['response.failed','response.incomplete','error'].includes(e.type)){
   const code=safeCode(e.response?.error?.code??e.code)??e.type;
   throw fail(code,'ChatGPT response did not complete successfully',{providerCode:safeCode(e.response?.error?.code??e.code),requestId:safeCode(response.headers?.get?.('x-request-id'))});
  }
 };
 function line(l){if(l.endsWith('\r'))l=l.slice(0,-1);if(l==='')handle();else if(l.startsWith('data:'))eventData.push(l.slice(5).replace(/^ /,''))}
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>8*MAX)throw fail('response_too_large','Stream exceeds limit');carry+=decoder.decode(value,{stream:true});let i;while((i=carry.indexOf('\n'))!==-1){line(carry.slice(0,i));carry=carry.slice(i+1)}}
  carry+=decoder.decode();if(carry)line(carry);handle();
 }finally{try{await reader.cancel()}catch{}reader.releaseLock()}
 if(!completed||!text.trim())throw fail('incomplete_response','Stream ended without a completed nonempty response');
 return {text};
}

/** Caller must bind the local HTTP server to 127.0.0.1, keep its stable
 * callback route, enforce same-origin POST on account-changing endpoints.
 * Keep runtime instance in backend only; return only its sanitized outputs.
 */
export function createChatGPTPlan({redirectUri,storageDir=join(homedir(),'.config','nba-cyber-arena','chatgpt'),fetch:fetchImpl=globalThis.fetch,now=Date.now,requestTimeoutMs=120000,attemptTimeoutMs=600000}={}){
 const redirect=normalizeRedirect(redirectUri);
 if(typeof fetchImpl!=='function'||typeof now!=='function'||!Number.isInteger(requestTimeoutMs)||requestTimeoutMs<1||requestTimeoutMs>300000||!Number.isInteger(attemptTimeoutMs)||attemptTimeoutMs<1||attemptTimeoutMs>3600000)throw fail('configuration','Invalid runtime configuration');
 const dir=resolve(storageDir), path=join(dir,'profiles.json'), lockPath=join(dir,'profiles.lock');
 let pending=null, queue=Promise.resolve(), signingOut=false;
 const inflight=new Map();
 function serial(fn){const p=queue.then(fn,fn);queue=p.catch(()=>{});return p}
 async function prepare(){
  await mkdir(dir,{recursive:true,mode:0o700});
  const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink()||(process.platform!=='win32'&&(s.mode&0o077)!==0))throw fail('unsafe_storage','Credential directory must be private to the local owner');
 }
 async function withLock(fn){
  await prepare();let lock;
  try{lock=await open(lockPath,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw fail('storage_busy','Credential store busy; close any other running instance or inspect stale lock');throw fail('storage_error','Cannot lock credential store')}
  try{return await fn()}finally{await lock.close();await unlink(lockPath)}
 }
 async function load(){
  await prepare();
  try{
   const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||(process.platform!=='win32'&&(s.mode&0o077)!==0)||s.size>4*MAX)throw fail('unsafe_storage','Credential file must be private to the local owner');
   const d=JSON.parse(await readFile(path,'utf8'));if(d.version!==1||!/^urn:uuid:[a-f0-9-]{36}$/i.test(d.hostId)||!Array.isArray(d.profiles)||d.profiles.some(p=>!obj(p)||!nonempty(p.id)||!clientId(p.clientId)))throw fail('storage_error','Invalid credential store');
   return d;
  }catch(e){if(e.code==='ENOENT')return {version:1,hostId:'urn:uuid:'+randomUUID(),active:null,profiles:[]};if(e instanceof ChatGPTPlanError)throw e;throw fail('storage_error','Cannot read credential store')}
 }
 async function save(d){
  const tmp=join(dir,'.profiles-'+opaque()+'.tmp');
  try{const f=await open(tmp,'wx',0o600);try{await f.writeFile(JSON.stringify(d));await f.sync()}finally{await f.close()}await rename(tmp,path)}
  catch{try{await unlink(tmp)}catch{}throw fail('storage_error','Cannot save credentials atomically')}
 }
 async function request(url,opts,consume,{profileId,signal}={}){
  if(signal?.aborted)throw fail('request_aborted','ChatGPT request cancelled');
  if(profileId&&signingOut)throw fail('signed_out','Signing out');
  const controller=new AbortController();
  let timer;
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{reject(fail('timeout','ChatGPT request timed out'));controller.abort()},requestTimeoutMs)});
  if(profileId)inflight.set(controller,profileId)
  const aborted=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(fail('request_aborted','ChatGPT request cancelled')),{once:true}));
  const cancel=()=>controller.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
  try{return await Promise.race([timeout,aborted,(async()=>{
   let response;try{response=await fetchImpl(url,{...opts,redirect:'error',signal:controller.signal})}catch{throw fail('connection','Could not connect to ChatGPT service')}
   return consume(response);
  })()])}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);inflight.delete(controller)}
 }
 const formRequest=(url,params,consume=jsonResponse)=>request(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams(params)},consume);
 const choose=(d,id=d.active)=>d.profiles.find(p=>p.id===id);
 function session(d){const p=choose(d);return p?{...publicProfile(p,d.active),usageUrl:USAGE_URL}:{connected:false,sharing:false,id:null,email:null,usageUrl:USAGE_URL}}
 function expire(p){clearTokens(p)}
 async function access({profileId}={}){
  if(signingOut)throw fail('signed_out','Signing out');
  return serial(()=>withLock(async()=>{
   const d=await load(),p=choose(d,profileId??d.active);
   if(!p||!nonempty(p.accessToken))throw fail('not_connected','Connect ChatGPT first');
   if(!tokenSharing(p.scopes))throw fail('consent_required','ChatGPT plan usage permission not granted');
   if(p.expiresAt<=now()+60000){
    if(!nonempty(p.refreshToken)){expire(p);await save(d);throw fail('reauthorization_required','Sign in again')}
    let body;try{body=await formRequest(TOKEN,{grant_type:'refresh_token',client_id:p.clientId,refresh_token:p.refreshToken,resource:RESOURCE})}
    catch(e){if(terminalRefresh.has(e.providerCode??e.code)){expire(p);await save(d);throw fail('reauthorization_required','Sign in again',{providerCode:e.providerCode??e.code})}throw e}
    let replacement;
    try{
     replacement=validateTokenResponse(body,{previous:p,now:now()});
     if(nonempty(body.id_token)){
      const identity=await verifyIdentity(body.id_token,p.clientId,undefined,request,now());
      if(identity.subject!==p.subject||identity.issuer!==p.issuer)throw fail('invalid_id_token','Refreshed identity mismatch');
     }
    }catch(e){
     // The successful exchange might already have rotated the credential.
     // An incomplete/invalid replacement cannot be persisted or retried with
     // an old refresh token; require a fresh sign-in for this registration.
     expire(p);await save(d);
     throw fail('reauthorization_required','Refresh returned an unusable replacement; sign in again',{providerCode:e.code});
    }
    Object.assign(p,replacement);await save(d);
    if(!tokenSharing(p.scopes))throw fail('consent_required','ChatGPT plan usage permission not granted');
   }
   return {token:p.accessToken,profileId:p.id};
  }));
 }
 return {
  async beginSignIn({profileId,reconsent=false,newProfile=false}={}){
   return serial(()=>withLock(async()=>{
    const d=await load();
    const p=newProfile?null:choose(d,profileId??d.active);
    if(profileId&&!p)throw fail('unknown_profile','Unknown ChatGPT profile');
    const state=opaque(),nonce=opaque(),verifier=randomBytes(64).toString('base64url'),expiresAt=now()+attemptTimeoutMs;
    const id=p?.clientId??DYNAMIC;
    const params={client_id:id,ext_agent_host_id:d.hostId,response_type:'code',redirect_uri:redirect,scope:SCOPE,resource:RESOURCE,state,nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')};
    if(id===DYNAMIC)params.agent_name_hint='NBA Cyber Arena';
    // id_token_hint is optional. Deliberately omit it so no retained identity
    // token is exposed to the local web frontend as part of an authorization URL.
    if(reconsent&&p)params.prompt='consent';
    pending={state,nonce,verifier,expiresAt,profileId:p?.id??null,clientId:id};
    await save(d);
    return {authorizationUrl:AUTH+'?'+new URLSearchParams(params),expiresAt};
   }));
  },
  async completeSignIn(callbackUrl){
   return serial(()=>withLock(async()=>{
    const a=pending;if(!a||a.expiresAt<=now()){pending=null;throw fail('expired_attempt','Sign-in attempt expired; start again')}
    let u;try{u=new URL(callbackUrl,redirect)}catch{throw fail('invalid_callback','Invalid callback')}
    if(u.origin!==new URL(redirect).origin||u.pathname!==new URL(redirect).pathname||u.hash||u.username||u.password)throw fail('invalid_callback','Unexpected callback address');
    const q=u.searchParams;
    if(q.getAll('state').length!==1||!same(q.get('state'),a.state))throw fail('invalid_state','Sign-in state did not match');
    pending=null;
    for(const key of ['code','error','client_id'])if(q.getAll(key).length>1)throw fail('invalid_callback','Ambiguous callback parameter');
    if(q.has('error'))throw fail(q.get('error')==='access_denied'?'access_denied':'authorization_failed','ChatGPT authorization was not completed');
    if(!nonempty(q.get('code')))throw fail('invalid_callback','Authorization code missing');
    const issued=q.get('client_id')??a.clientId;
    if(!clientId(issued)||(a.clientId!==DYNAMIC&&issued!==a.clientId))throw fail('invalid_client','Authorization client did not match');
    const d=await load();let p=choose(d,a.profileId);
    if(!p){p={id:randomUUID(),label:'Connection '+(d.profiles.length+1),clientId:issued};d.profiles.push(p);await save(d)}
    else if(p.clientId!==issued)throw fail('invalid_client','Stored client did not match');
    const tokens=await formRequest(TOKEN,{grant_type:'authorization_code',client_id:issued,code:q.get('code'),code_verifier:a.verifier,redirect_uri:redirect,resource:RESOURCE});
    const credentials=validateTokenResponse(tokens,{requireId:true,now:now()});
    const identity=await verifyIdentity(tokens.id_token,issued,a.nonce,request,now());
    if(p.subject&&(p.subject!==identity.subject||p.issuer!==identity.issuer))throw fail('invalid_id_token','Account identity mismatch');
    Object.assign(p,identity,credentials);d.active=p.id;await save(d);
    return session(d);
   }));
  },
  async getSession(){return serial(async()=>session(await load()))},
  async listProfiles(){return serial(async()=>{const d=await load();return d.profiles.map(p=>publicProfile(p,d.active))})},
  async selectProfile(id){return serial(()=>withLock(async()=>{const d=await load();if(!choose(d,id))throw fail('unknown_profile','Unknown ChatGPT profile');d.active=id;await save(d);return session(d)}))},
  async signOut({profileId}={}){
   signingOut=true;
   for(const [controller,id] of inflight)if(!profileId||id===profileId)controller.abort();
   try{return await serial(()=>withLock(async()=>{
    pending=null;const d=await load(),p=choose(d,profileId??d.active);let revoked=true;
    if(p?.refreshToken){
     revoked=false;
     for(let attempt=0;attempt<2;attempt++){
      try{
       const discovery=await request(DISCOVERY,{},jsonResponse);
       const url=new URL(discovery.revocation_endpoint);
       if(url.origin!==ISSUER||url.username||url.password||url.search||url.hash)throw fail('invalid_discovery','Unsafe revocation endpoint');
       await formRequest(url.href,{token:p.refreshToken,token_type_hint:'refresh_token',client_id:p.clientId},async r=>{if(r.status!==200)throw responseError(r,null)});
       revoked=true;break;
      }catch(e){if(attempt===0&&(e.code==='connection'||e.code==='timeout'||e.status>=500)){await sleep(200);continue}break}
     }
    }
    if(p){expire(p);await save(d)}
    return {...session(d),remoteRevocationConfirmed:revoked};
   }))}finally{signingOut=false}
  },
  async listModels({profileId}={}){
   const a=await access({profileId});
   const d=await request(RESOURCE+'/models',{headers:{Authorization:'Bearer '+a.token,'Accept':'application/json'}},jsonResponse,{profileId:a.profileId});
   if(!Array.isArray(d.models))throw fail('invalid_response','ChatGPT model catalog missing');
   return d.models.filter(m=>m.visibility==='list'&&nonempty(m.slug)&&nonempty(m.display_name)).map(m=>({slug:m.slug,display_name:m.display_name}));
  },
  async streamResponse({model,input,instructions,profileId,signal}={}){
   if(signal?.aborted)throw fail('request_aborted','ChatGPT request cancelled');
   if(!nonempty(model)||!(typeof input==='string'||Array.isArray(input))||(instructions!==undefined&&typeof instructions!=='string'))throw fail('configuration','Invalid inference request');
   const a=await access({profileId});
   const body={model,input,store:false,stream:true,...(instructions===undefined?{}:{instructions})};
   return request(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json','Accept':'text/event-stream'},body:JSON.stringify(body)},readSSE,{profileId:a.profileId,signal});
  }
 };
}

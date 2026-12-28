import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createChatGPTPlan} from '../src/chatgpt-plan.mjs';

const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const kid='mock-signing-key', issuer='https://auth.openai.com', redirect='http://127.0.0.1:3000/auth/callback';
const client='oaiapp_mock1234', resource='https://api.openai.com/v1';
const scope='openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const json=(x,status=200)=>new Response(JSON.stringify(x),{status});
const mockJwt=(claims)=>{
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const head=enc({alg:'RS256',kid}),body=enc(claims),signed=head+'.'+body;
 return signed+'.'+sign('RSA-SHA256',Buffer.from(signed),privateKey).toString('base64url');
};
async function fixture(t,{tokenOverrides={},identityOverrides={},attemptTimeoutMs=600000,refreshError=null,refreshOverrides={},revokeError=null,streamMode='success'}={}){
 const dir=await mkdtemp(join(tmpdir(),'nba-chatgpt-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 let time=1700000000000,authUrl,authCalls=0,refreshCalls=0,revokeCalls=0,modelCalls=0,responseCalls=0;
 const token=(nonce,refresh=false)=>({access_token:refresh?'mock-rotated-access':'mock-initial-access',refresh_token:refresh?'mock-rotated-refresh':'mock-initial-refresh',token_type:'Bearer',expires_in:3600,scope,...(refresh?{}:{id_token:mockJwt({iss:issuer,aud:client,sub:'mock-subject',nonce,email:'fake@example.invalid',iat:time/1000,exp:time/1000+3600,...identityOverrides})}),...tokenOverrides,...(refresh?refreshOverrides:{})});
 const fetch=async(url,opts)=>{
  assert.equal(opts.redirect,'error');
  assert.ok(!url.includes('mock-initial-access')&&!url.includes('mock-initial-refresh'));
  if(url===issuer+'/api/accounts/oauth/token'){
   const p=new URLSearchParams(opts.body);assert.equal(p.get('resource'),resource);assert.equal(p.get('client_id'),client);
   assert.ok(!p.has('client_secret'));
   if(p.get('grant_type')==='authorization_code'){
    authCalls++;assert.equal(p.get('redirect_uri'),redirect);assert.equal(p.get('code'),'test-code');
    assert.equal(createHash('sha256').update(p.get('code_verifier')).digest('base64url'),authUrl.searchParams.get('code_challenge'));
    return json(token(authUrl.searchParams.get('nonce')));
   }
   refreshCalls++;assert.equal(p.get('grant_type'),'refresh_token');assert.ok(!p.has('scope'));assert.equal(p.get('refresh_token'),'mock-initial-refresh');
   return refreshError?json({error:refreshError},400):json(token(null,true));
  }
  if(url===issuer+'/.well-known/jwks.json')return json({keys:[{...publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'}]});
  if(url===issuer+'/.well-known/openid-configuration')return json({revocation_endpoint:issuer+'/oauth/revoke'});
  if(url===issuer+'/oauth/revoke'){
   revokeCalls++;const p=new URLSearchParams(opts.body);assert.equal(p.get('client_id'),client);assert.equal(p.get('token_type_hint'),'refresh_token');
   assert.ok(['mock-initial-refresh','mock-rotated-refresh'].includes(p.get('token')));
   return new Response(null,{status:revokeError??200});
  }
  if(url===resource+'/models'){
   modelCalls++;assert.match(opts.headers.Authorization,/^Bearer mock-(?:initial|rotated)-access$/);
   return json({models:[{slug:'mock-nba-model',display_name:'NBA mock',visibility:'list'},{slug:'hidden',display_name:'Hidden',visibility:'hidden'}]});
  }
  if(url===resource+'/responses'){
   responseCalls++;assert.match(opts.headers.Authorization,/^Bearer mock-(?:initial|rotated)-access$/);
   const p=JSON.parse(opts.body);assert.equal(p.model,'mock-nba-model');assert.equal(p.store,false);assert.equal(p.stream,true);assert.equal(p.input,'Test question');
   let events=['data: '+JSON.stringify({type:'response.output_text.delta',delta:'mock '})+'\r\n\r\n','data: '+JSON.stringify({type:'response.output_text.delta',delta:'answer'})+'\n\n'];
   if(streamMode==='hang')return new Promise(()=>{});
   if(streamMode==='success')events.push('data: {"type":"response.completed"}\n\n');
   if(streamMode==='limit')events.push('data: {"type":"response.failed","response":{"error":{"code":"subscription_sharing_usage_limit_exceeded"}}}\n\n');
   const bytes=Buffer.from(events.join(''));return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.subarray(i,i+7));c.close()}}),{headers:{'Content-Type':'text/event-stream','x-request-id':'req_mock'}});
  }
  assert.fail('unexpected mock URL '+url);
 };
 const opts={redirectUri:redirect,storageDir:dir,fetch,now:()=>time,attemptTimeoutMs,requestTimeoutMs:1000};
 const runtime=createChatGPTPlan(opts);
 async function begin(o){const a=await runtime.beginSignIn(o);authUrl=new URL(a.authorizationUrl);assert.equal(authUrl.origin,issuer);assert.equal(authUrl.pathname,'/api/accounts/authorize');return authUrl}
 function callback(changes={}){
  const p=new URLSearchParams({code:'test-code',state:authUrl.searchParams.get('state'),client_id:client,...changes});return redirect+'?'+p;
 }
 async function login(){await begin();return runtime.completeSignIn(callback())}
 return {runtime,opts,dir,begin,callback,login,advance:ms=>{time+=ms},calls:()=>({authCalls,refreshCalls,revokeCalls,modelCalls,responseCalls})};
}

test('OAuth dynamic registration, PKCE, signed identity, scopes, model and complete inference; sanitized public state',async t=>{
 const f=await fixture(t);const url=await f.begin();
 assert.equal(url.searchParams.get('client_id'),'dynamic_agent_client');
 assert.equal(url.searchParams.get('agent_name_hint'),'NBA Cyber Arena');
 assert.match(url.searchParams.get('ext_agent_host_id'),/^urn:uuid:/);
 assert.equal(url.searchParams.get('scope'),scope);
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 const s=await f.runtime.completeSignIn(f.callback());
 assert.equal(s.sharing,true);assert.equal(s.connected,true);assert.equal(s.email,'fake@example.invalid');
 assert.ok(!JSON.stringify(s).includes('mock-initial'));
 const profiles=await f.runtime.listProfiles();assert.equal(profiles.length,1);
 assert.ok(!JSON.stringify(profiles).includes('mock-initial'));
 assert.deepEqual(await f.runtime.listModels(),[{slug:'mock-nba-model',display_name:'NBA mock'}]);
 assert.deepEqual(await f.runtime.streamResponse({model:'mock-nba-model',input:'Test question'}),{text:'mock answer'});
 const st=await stat(join(f.dir,'profiles.json'));if(process.platform!=='win32')assert.equal(st.mode&0o777,0o600);
 const resumed=createChatGPTPlan(f.opts);assert.equal((await resumed.getSession()).sharing,true);
 const second=await f.begin();assert.equal(second.searchParams.get('client_id'),client);assert.equal(second.searchParams.get('ext_agent_host_id'),url.searchParams.get('ext_agent_host_id'));assert.equal(second.searchParams.get('agent_name_hint'),null);assert.equal(second.searchParams.get('id_token_hint'),null);
 assert.notEqual(second.searchParams.get('state'),url.searchParams.get('state'));
});
test('invalid state, duplicate parameters, expired attempt, refusal and replay never exchange an untrusted code',async t=>{
 const f=await fixture(t,{attemptTimeoutMs:100});
 await f.begin();
 await assert.rejects(f.runtime.completeSignIn(f.callback({state:'incorrect'})),{code:'invalid_state'});
 await assert.rejects(f.runtime.completeSignIn(f.callback({error:'access_denied'})),{code:'access_denied'});
 await assert.rejects(f.runtime.completeSignIn(f.callback()),{code:'expired_attempt'});
 await f.begin();await assert.rejects(f.runtime.completeSignIn(f.callback()+'&code=another'),{code:'invalid_callback'});
 await f.begin();f.advance(101);await assert.rejects(f.runtime.completeSignIn(f.callback()),{code:'expired_attempt'});
 assert.equal(f.calls().authCalls,0);
});
test('verified identity but no explicit ChatGPT usage permission cannot infer',async t=>{
 const f=await fixture(t,{tokenOverrides:{scope:'openid profile email'}});const s=await f.login();assert.equal(s.connected,true);assert.equal(s.sharing,false);
 await assert.rejects(f.runtime.listModels(),{code:'consent_required'});assert.equal(f.calls().modelCalls,0);
 const retry=await f.begin({reconsent:true});assert.equal(retry.searchParams.get('prompt'),'consent');
});
test('invalid nonce, wrong audience and wrong issuer rejected without storing tokens',async t=>{
 for(const overrides of [{nonce:'wrong'},{aud:'oaiapp_wrong'},{iss:'https://not-openai.invalid'}]){
  const f=await fixture(t,{identityOverrides:overrides});
  await f.begin();await assert.rejects(f.runtime.completeSignIn(f.callback()),{code:'invalid_id_token'});
  assert.equal((await f.runtime.getSession()).connected,false);
  assert.ok(!(await readFile(join(f.dir,'profiles.json'),'utf8')).includes('mock-initial-access'));
  assert.equal((await f.runtime.listProfiles()).length,1); // issued registration retained
 }
});
test('refresh serialized and rotates credential, sign-out revokes and erases credentials but retains registration',async t=>{
 const f=await fixture(t);const s=await f.login();f.advance(3595000);
 await Promise.all([f.runtime.listModels({profileId:s.id}),f.runtime.listModels({profileId:s.id})]);assert.equal(f.calls().refreshCalls,1);
 assert.match(await readFile(join(f.dir,'profiles.json'),'utf8'),/mock-rotated-refresh/);
 const result=await f.runtime.signOut();assert.equal(result.connected,false);assert.equal(result.remoteRevocationConfirmed,true);assert.equal(f.calls().revokeCalls,1);
 const stored=await readFile(join(f.dir,'profiles.json'),'utf8');assert.ok(!stored.includes('mock-rotated')&&!stored.includes('mock-initial'));assert.match(stored,/oaiapp_mock1234/);
 await assert.rejects(f.runtime.streamResponse({model:'mock-nba-model',input:'Test question'}),{code:'not_connected'});
});
test('terminal refresh error clears credentials; remote revocation failure still signs out locally',async t=>{
 const f=await fixture(t,{refreshError:'invalid_grant'});await f.login();f.advance(3600000);
 await assert.rejects(f.runtime.listModels(),{code:'reauthorization_required'});assert.equal((await f.runtime.getSession()).connected,false);
 const g=await fixture(t,{revokeError:503});await g.login();
 const status=await g.runtime.signOut();assert.equal(status.connected,false);assert.equal(status.remoteRevocationConfirmed,false);assert.equal(g.calls().revokeCalls,2);
});
test('SSE interrupted and usage-limit failures are not success and do not switch billing',async t=>{
 for(const [mode,code] of [['incomplete','incomplete_response'],['limit','subscription_sharing_usage_limit_exceeded']]){
  const f=await fixture(t,{streamMode:mode});await f.login();
  await assert.rejects(f.runtime.streamResponse({model:'mock-nba-model',input:'Test question'}),{code});
  assert.equal(f.calls().responseCalls,1);assert.equal((await f.runtime.getSession()).connected,true);
 }
});
test('reject non-loopback or uncontrolled callback paths',()=>{
 for(const redirectUri of ['http://localhost:1234/auth/callback','https://127.0.0.1:1234/auth/callback','http://127.0.0.1:1234/other','http://127.0.0.1:1234/auth/callback?a=b','https://evil.invalid/auth/callback'])assert.throws(()=>createChatGPTPlan({redirectUri}),{code:'configuration'});
});

test('external inference cancellation refuses pre-aborted requests and interrupts hung transport',async t=>{
 const f=await fixture(t,{streamMode:'hang'});await f.login();
 const first=new AbortController();first.abort();
 await assert.rejects(f.runtime.streamResponse({model:'mock-nba-model',input:'Test question',signal:first.signal}),{code:'request_aborted'});
 assert.equal(f.calls().responseCalls,0);
 const active=new AbortController();
 const pending=f.runtime.streamResponse({model:'mock-nba-model',input:'Test question',signal:active.signal});
 const rejected=assert.rejects(pending,{code:'request_aborted'});
 for(let i=0;i<100&&f.calls().responseCalls===0;i++)await new Promise(r=>setTimeout(r,1));
 assert.equal(f.calls().responseCalls,1);active.abort();await rejected;
});

test('offline_access refresh must return replacement token; malformed successful refresh never reuses old credentials',async t=>{
 const f=await fixture(t,{refreshOverrides:{refresh_token:undefined}});await f.login();f.advance(3600000);
 await assert.rejects(f.runtime.listModels(),{code:'reauthorization_required',providerCode:'invalid_token_response'});
 assert.equal((await f.runtime.getSession()).connected,false);
 assert.equal(f.calls().refreshCalls,1);
 await assert.rejects(f.runtime.listModels(),{code:'not_connected'});
 assert.equal(f.calls().refreshCalls,1);
});

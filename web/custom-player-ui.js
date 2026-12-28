/** Custom-player workbench. The server alone rolls and allocates actual abilities. */
import { APPEARANCE_OPTIONS, normalizeAppearance, composeAvatar, avatarMarkup } from './avatar-ui.js';
import { LEVELS } from './scouting.js';
export const CUSTOM_PREFS=Object.freeze({
 rim:'篮下终结',midrange:'中距离',three:'三分',post:'低位进攻',
 perimeterDefense:'外线防守',postDefense:'低位防守',rimDefense:'护筐',helpDefense:'协防与压迫',
 passing:'组织传球',handling:'控球',rebounding:'篮板',stamina:'体能',freeThrow:'罚球',foulDrawing:'造犯规'
});
const POSITIONS=['控卫','分卫','小前锋','大前锋','中锋'];
const APPEARANCE_LABELS={
 faceShape:'脸形',hairStyle:'发型',beardStyle:'胡须',eyes:'眼睛',eyebrows:'眉形',nose:'鼻形',mouth:'嘴形',accessory:'配饰',neckline:'球衣领口',
 skinColor:'肤色',hairColor:'发色',jerseyColor:'球衣颜色',trimColor:'球衣镶边'
};
const CHOICE_LABELS={
 round:'圆形',oblong:'长形',angular:'棱角',oval:'椭圆',tapered:'收窄',
 bald:'光头',short:'短发',swept:'侧梳','high-top':'高顶',curly:'卷发',braids:'辫子',long:'长发',
 none:'无',moustache:'八字胡',goatee:'山羊胡',full:'络腮胡',stubble:'短胡茬',
 dot:'圆眼',narrow:'细长',curved:'弯形',wide:'大眼',straight:'平直',bold:'浓眉',angled:'斜眉',
 small:'小鼻',neutral:'平静',smile:'微笑',focused:'专注',open:'张嘴',headband:'发带',goggles:'护目镜',earband:'耳带','v-neck':'V领'
};
const COUNTRY_EXTRA={CHN:'中国',USA:'美国',JPN:'日本',KOR:'韩国',IND:'印度',PHL:'菲律宾',MNG:'蒙古',VNM:'越南',THA:'泰国',IDN:'印度尼西亚',MYS:'马来西亚',SGP:'新加坡',PAK:'巴基斯坦',IRN:'伊朗',ISR:'以色列',TUR:'土耳其',RUS:'俄罗斯',UKR:'乌克兰',POL:'波兰',PRT:'葡萄牙',NLD:'荷兰',CHE:'瑞士',AUT:'奥地利',CZE:'捷克',SVK:'斯洛伐克',SWE:'瑞典',NOR:'挪威',DNK:'丹麦',HUN:'匈牙利',ROU:'罗马尼亚',BGR:'保加利亚',GEO:'格鲁吉亚',NZL:'新西兰',MEX:'墨西哥',COL:'哥伦比亚',VEN:'委内瑞拉',CHL:'智利',PER:'秘鲁',URY:'乌拉圭',CUB:'古巴',PRI:'波多黎各',SEN:'塞内加尔',EGY:'埃及',MAR:'摩洛哥',TUN:'突尼斯',KEN:'肯尼亚',GHA:'加纳',SSD:'南苏丹',MLI:'马里',CIV:'科特迪瓦',AGO:'安哥拉',HKG:'中国香港',MAC:'中国澳门',TWN:'中国台湾'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grade=id=>LEVELS.find(x=>x.id===id)??LEVELS.at(-1);
const countryCode=x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x);
/** Pure payload construction; optional empty text never sent to strict backend. */
export function customPayload(values,appearance){
 const trim=s=>String(s??'').trim();
 const name=trim(values.name);if(!name)throw Error('请输入球员姓名');
 const basketballCountry=trim(values.basketballCountry).toUpperCase();
 if(!countryCode(basketballCountry))throw Error('请选择或填写有效的三位英文篮球归属代码');
 const provided=(values.nationalities??[]).filter(Boolean).map(x=>trim(x).toUpperCase());
 if(provided.some(x=>!countryCode(x)))throw Error('国籍使用三位英文代码');
 const nationalities=[...new Set(provided.length?provided:[basketballCountry])];
 if(nationalities.length>3)throw Error('最多三项国籍');
 const sourcePositions=values.positions??[];if(!Array.isArray(sourcePositions)||sourcePositions.some(x=>x===''||x===null||x===undefined))throw Error('请选择一至三个合法位置');
 const pos=[...new Set(sourcePositions.map(Number))];
 if(pos.length<1||pos.length>3||pos.some(x=>!Number.isInteger(x)||x<0||x>4))throw Error('请选择一至三个合法位置');
 const season=trim(values.season);
 if(!/^\d{4}–(?:\d{2}|\d{4})$/.test(season))throw Error('请选择代表赛季');
 const preferences=Object.fromEntries(Object.keys(CUSTOM_PREFS).map(id=>[id,['focus','balanced','weak'].includes(values.preferences?.[id])?values.preferences[id]:'balanced']));
 const out={name,basketballCountry,nationalities,season,positions:pos,preferences,appearance:normalizeAppearance('custom-preview',appearance)};
 for(const k of ['cn','nicknameZh','nicknameEn'])if(trim(values[k]))out[k]=trim(values[k]);
 return out;
}
export function initCustomPlayerUI({api,onCatalogChanged,countryNames={},canEdit=()=>true,doc=document}){
 const $=id=>doc.getElementById(id),dialog=$('custom-player-dialog'),form=$('custom-form');
 const nations={...COUNTRY_EXTRA,...countryNames};
 const displayCountry=id=>nations[id]??id??'未录入';
 let roll=null,busy=false,listed=[],enabled=true;
 const option=(value,label)=>new Option(label,value);
 const countryList=Object.entries(nations).filter(([id])=>countryCode(id)).sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'));
 function fillCountries(){
  for(const field of ['basketballCountry','nationality0','nationality1','nationality2']){
   const select=form.elements[field];
   select.replaceChildren(...(field==='basketballCountry'?[]:[option('',field==='nationality0'?'沿用篮球归属':'不添加')]),...countryList.map(([id,l])=>option(id,l)),option('OTHER','其他国家或地区（填写代码）'));
   select.value=field==='basketballCountry'?'CHN':'';
   const extra=doc.createElement('input');extra.name=field+'Other';extra.hidden=true;extra.maxLength=3;extra.placeholder='三位英文代码';extra.setAttribute('aria-label',field==='basketballCountry'?'其他篮球归属代码':'其他国籍代码');select.after(extra);
   select.addEventListener('change',()=>{extra.hidden=select.value!=='OTHER';extra.required=select.value==='OTHER';if(!extra.hidden)extra.focus()});
  }
  const season=form.elements.season;
  season.replaceChildren(...Array.from({length:80},(_,i)=>{
   const start=2025-i,end=start+1,formatted=start+'–'+(start%100===99?end:String(end%100).padStart(2,'0'));
   return option(formatted,formatted+' 赛季');
  }));season.value='2025–26';
 }
 function renderPositions(){
  $('custom-positions').innerHTML='<label class="custom-primary-position">主位置<select name="primaryPosition">'+POSITIONS.map((x,i)=>'<option value="'+i+'">'+x+'</option>').join('')+'</select></label><div class="custom-secondary-positions">'+POSITIONS.map((x,i)=>'<label class="check"><input name="backupPosition" type="checkbox" value="'+i+'">'+x+'</label>').join('')+'</div>';
  form.elements.primaryPosition.value='2';syncPositions();
 }
 function syncPositions(changed){
  const primary=Number(form.elements.primaryPosition.value);
  const boxes=[...form.querySelectorAll('[name=backupPosition]')];
  for(const box of boxes)if(Number(box.value)===primary){box.checked=false;box.disabled=true}else box.disabled=false;
  const picked=boxes.filter(x=>x.checked);
  if(picked.length>2&&changed?.matches('[name=backupPosition]'))changed.checked=false;
  const actual=boxes.filter(x=>x.checked);
  if(actual.length>=2)for(const box of boxes)if(!box.checked)box.disabled=true;
  $('custom-position-status').textContent='主位置：'+POSITIONS[primary]+(actual.length?' · 兼任：'+actual.map(x=>POSITIONS[Number(x.value)]).join('、'):' · 可兼任其他位置');
 }
 function renderPrefs(){
  $('custom-preferences').innerHTML=Object.entries(CUSTOM_PREFS).map(([id,label])=>'<label>'+esc(label)+'<select data-pref="'+id+'"><option value="focus">优先强项</option><option value="balanced" selected>均衡发展</option><option value="weak">相对弱项</option></select></label>').join('');
  syncPrefs();
 }
 function syncPrefs(){
  const prefs=[...form.querySelectorAll('[data-pref]')].map(x=>x.value);
  $('custom-pref-status').textContent='当前偏好：'+prefs.filter(x=>x==='focus').length+' 项优先强项 · '+prefs.filter(x=>x==='balanced').length+' 项均衡 · '+prefs.filter(x=>x==='weak').length+' 项相对弱项；固定能力预算不变。';
 }
 function collectAppearance(){
  return Object.fromEntries([...form.querySelectorAll('[data-appearance]')].map(x=>[x.dataset.appearance,x.value]));
 }
 function preview(){
  $('custom-preview').innerHTML=composeAvatar('custom-preview',collectAppearance());
 }
 function renderAppearance(seed='custom-preview'){
  const a=normalizeAppearance(seed);
  $('custom-appearance-fields').innerHTML=Object.entries(APPEARANCE_OPTIONS).map(([key,values])=>'<label>'+esc(APPEARANCE_LABELS[key])+'<select data-appearance="'+key+'">'+values.map(v=>'<option value="'+v+'" '+(a[key]===v?'selected':'')+'>'+esc(key==='neckline'&&v==='round'?'圆领':CHOICE_LABELS[v]??v)+'</option>').join('')+'</select></label>').join('')+['skinColor','hairColor','jerseyColor','trimColor'].map(k=>'<label>'+APPEARANCE_LABELS[k]+'<input type="color" data-appearance="'+k+'" value="'+esc(a[k])+'"></label>').join('');
  preview();
 }
 function status(message='',error=false){$('custom-status').textContent=message;$('custom-status').classList.toggle('custom-error',error)}
 function setBusy(value){busy=value;for(const id of ['custom-roll','custom-save','custom-refresh','custom-open'])$(id).disabled=value||!enabled;for(const b of $('custom-list').querySelectorAll('button[data-remove]'))b.disabled=value||!enabled}
 function permitted(){if(!canEdit()){status('当前赛事进行中。结束或新建赛事后才能管理球员。',true);return false}return !busy&&enabled}
 async function refreshList(){
  try{
   const result=await api('/api/custom-players');enabled=result.enabled!==false;
   listed=Array.isArray(result.players)?result.players:[];
   $('custom-count').textContent=enabled?listed.length+' 名自建球员':'暂不可用';
   $('custom-roll').disabled=busy||!enabled;$('custom-save').disabled=busy||!enabled;if(!enabled)status(result.error??'本机尚未启用自建球员存储。',true);
   $('custom-list').innerHTML=listed.length?'<div class="custom-list-grid">'+listed.map(p=>'<article class="custom-list-row"><div class="custom-list-name">'+avatarMarkup(p,p.id??p.n)+'<div><b>'+esc(p.cn??p.fullName)+'</b><p class="muted">'+esc(p.season)+' · '+esc(p.talentTier??'')+' · '+esc((p.nationalities??[p.basketballCountry]).map(displayCountry).join(' / '))+'</p></div></div><span class="value">'+esc(p.valueScore??'—')+'<small>价值分</small></span><button class="secondary" type="button" data-view="'+esc(p.id??p.n)+'">查看等级</button><button class="secondary custom-remove" type="button" data-remove="'+esc(p.id??p.n)+'">删除</button></article>').join('')+'</div>':'<p class="muted">还没有自建球员。先摇取天赋，然后配置一个虚构球员吧。</p>';
   return true;
  }catch(e){$('custom-count').textContent='读取待检查';status('自建球员名单读取失败：'+e.message,true);return false}
 }
 function resultCard(p){
  $('custom-result').hidden=false;
  $('custom-result-body').innerHTML='<div class="custom-result-head"><div class="custom-result-avatar">'+avatarMarkup(p,p.id??p.n)+'</div><div><h4>'+esc(p.cn??p.fullName)+'</h4><p class="muted">'+esc(p.fullName??p.name)+' · '+esc(p.season)+' · '+esc(p.talentTier??'')+'</p><p>'+esc((p.pos??[]).map(x=>POSITIONS[x]).join(' / '))+' · '+esc((p.nationalities??[p.basketballCountry]).map(displayCountry).join(' / '))+'</p></div><div class="value">'+esc(p.valueScore??'—')+'<small>价值分</small></div></div><div class="scout-full-skills">'+Object.entries(CUSTOM_PREFS).map(([id,label])=>{const g=grade(p.qualitativeAbilities?.[id]);return '<span class="skill-badge"><span>'+esc(label)+'</span><b class="grade-'+g.id+'" title="'+esc(g.description)+'">'+esc(g.label)+'</b></span>'}).join('')+'</div><p class="muted">游戏生成的能力等级不是具体能力分数。实际比赛还受到阵容与战术等因素影响。</p>';
  $('custom-result').scrollIntoView({block:'nearest',behavior:'auto'});
 }
 function prepareForm(){
  form.reset();for(const field of ['basketballCountry','nationality0','nationality1','nationality2']){const e=form.elements[field+'Other'];e.hidden=true;e.required=false;}
  form.elements.basketballCountry.value='CHN';form.elements.season.value='2025–26';renderPositions();renderPrefs();renderAppearance();
 }
 async function updateCatalog(message){
  try{await onCatalogChanged?.();if(!await refreshList())throw Error('未能读取更新后的自建名单');status(message)}
  catch(e){status(message+' 刷新球员库时出现问题，请重新打开本页：'+e.message,true)}
 }
 async function reroll(){
  if(!permitted())return;
  setBusy(true);status('正在摇取天赋…');
  try{
   const data=await api('/api/custom-players/roll',{});
   if(!data.rollId||!data.talentTier)throw Error('没有收到有效天赋');
   if(!roll){prepareForm();$('custom-result').hidden=true}
   roll=data;$('custom-roll-result').hidden=false;$('custom-tier').textContent=data.talentTier;
   $('custom-roll-value').textContent=data.valueScore==null?'':data.valueScore+' 价值分';
   const expires=typeof data.expiresAt==='string'?Date.parse(data.expiresAt):Number(data.expiresAt);
   $('custom-roll-expires').textContent=Number.isFinite(expires)?'有效至 '+new Date(expires).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'本次有效';
   $('custom-roll').textContent='重新摇取';form.hidden=false;status('已获得天赋，现在可以完成球员配置。');
  }catch(e){status('摇取失败：'+e.message,true)}
  finally{setBusy(false)}
 }
 function readForm(){
  const field=k=>form.elements[k].value,code=k=>field(k)==='OTHER'?field(k+'Other'):field(k);
  return customPayload({name:field('name'),cn:field('cn'),nicknameZh:field('nicknameZh'),nicknameEn:field('nicknameEn'),basketballCountry:code('basketballCountry'),nationalities:[code('nationality0')||code('basketballCountry'),code('nationality1'),code('nationality2')],season:field('season'),positions:[field('primaryPosition'),...Array.from(form.querySelectorAll('[name=backupPosition]:checked'),x=>x.value)],preferences:Object.fromEntries([...form.querySelectorAll('[data-pref]')].map(x=>[x.dataset.pref,x.value]))},collectAppearance())
 }
 fillCountries();renderPositions();renderPrefs();renderAppearance();
 $('custom-open').addEventListener('click',async()=>{if(!canEdit()||busy)return;if(!dialog.open)dialog.showModal();await refreshList()});
 $('custom-refresh').addEventListener('click',()=>{if(!busy)void refreshList()});
 $('custom-roll').addEventListener('click',reroll);
 $('custom-reset-prefs').addEventListener('click',()=>{for(const el of form.querySelectorAll('[data-pref]'))el.value='balanced';syncPrefs()});
 $('custom-random-look').addEventListener('click',()=>renderAppearance('random-look-'+crypto.getRandomValues(new Uint32Array(1))[0]));
 form.addEventListener('change',e=>{
  if(e.target.matches('[name=primaryPosition],[name=backupPosition]'))syncPositions(e.target);
  if(e.target.matches('[data-pref]'))syncPrefs();
  if(e.target.matches('[data-appearance]'))preview();
 });
 form.addEventListener('input',e=>{if(e.target.matches('[data-appearance]'))preview()});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!permitted()||!roll)return;
  let player;try{player=readForm()}catch(error){status(error.message,true);return}
  setBusy(true);status('正在生成并保存球员…');
  try{
   const result=await api('/api/custom-players',{rollId:roll.rollId,player});
   if(!result.player)throw Error('未取得新球员资料');
   roll=null;form.hidden=true;$('custom-roll-result').hidden=true;$('custom-roll').textContent='摇取天赋';
   resultCard(result.player);
   await updateCatalog('已保存 '+(result.player.cn??result.player.fullName)+'，下一场可以选秀。');
  }catch(e){status('保存失败：'+e.message,true)}
  finally{setBusy(false)}
 });
 $('custom-list').addEventListener('click',async e=>{
  const view=e.target.closest('button[data-view]')?.dataset.view;
  if(view){const p=listed.find(x=>(x.id??x.n)===view);if(p)resultCard(p);return}
  const id=e.target.closest('button[data-remove]')?.dataset.remove;
  if(!id||!permitted())return;
  const player=listed.find(x=>(x.id??x.n)===id);
  if(!globalThis.confirm('确定删除自建球员“'+(player?.cn??player?.fullName??id)+'”？此操作不会删除其他球员。'))return;
  setBusy(true);
  try{await api('/api/custom-players/remove',{id});$('custom-result').hidden=true;await updateCatalog('已删除自建球员。')}
  catch(e){status('删除失败：'+e.message,true)}
  finally{setBusy(false)}
 });
 void refreshList();
 return {refreshList};
}

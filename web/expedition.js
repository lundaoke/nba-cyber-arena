import {avatarMarkup,installAvatarFallback} from './avatar-ui.js';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const positions=['控卫','分卫','小前锋','大前锋','中锋'];
const labels={recruit:'招募卡',refresh:'招募刷新卡',summon:'传奇征召卡',revive:'复活卡',shield:'球员保护卡',scout:'球探扩展卡',real:'真身印记',rest:'全队休整卡'};
const descriptions={recruit:'从三位候选中签下一人；满12人时指定替换。',refresh:'重新抽取一组招募候选。',summon:'从尚未挑战的Boss强制征召一人，对手由历史替补补位。',revive:'恢复一名已淘汰球员。',shield:'指定一名在册球员，下一场失利时免于随机淘汰。',scout:'下次使用招募卡时，可以把候选从三人扩充到五人。',real:'在第10–12场同人对抗中固定一名己方球员为真身。',rest:'本场开局全队额外恢复15点体力（不超过100，需共享引擎支持）。'};
let state=null,busy=false,catalog=new Map(),byCanonical=new Map();
const api=async(path,data)=>{const res=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const obj=await res.json();if(!res.ok)throw Error(obj.error||obj.message||'操作失败');return obj};
function error(e){$('exp-error').hidden=!e;$('exp-error').textContent=e?.message??''}
function avatar(p){const raw=catalog.get(p.portraitId??p.id)??(p.id.startsWith('lebron@')?catalog.get('LeBron'):null)??byCanonical.get(p.canonicalId);return '<span class="mirror-avatar '+(p.mirrorRole==='clone'?'clone-avatar':'')+'">'+avatarMarkup(raw??{id:p.id},raw?.id??p.id)+(p.mirrorRole==='clone'?'<span class="sunglasses" aria-label="分身墨镜"></span>':'')+'</span>'}
function player(p){return '<div class="exp-avatar">'+avatar(p)+'<div><b>'+esc(p.name)+(p.mirrorRole==='clone'?' <span class="mirror-tag">分身</span>':p.mirrorRole==='real'?' <span class="mirror-tag real-tag">真身</span>':'')+'</b><small>'+esc(p.season)+' · '+esc(p.positions.map(k=>positions[k]).join('/'))+' · '+esc(p.valueScore)+'分</small>'+(p.openingEnergy!=null?'<small>预计开场体力 '+esc(p.openingEnergy)+'</small>':'')+(p.ratingNotice?'<small title="'+esc(p.ratingNotice)+'">能力估计</small>':'')+'</div></div>'}
function button(text,action,attrs=''){return '<button type="button" data-act="'+esc(action)+'" '+attrs+'>'+esc(text)+'</button>'}
function label(s){return {coach:'签约主教练',draft:'开局选秀',ready:'赛前调整',reward:'胜利奖励',lost:'征途结束',won:'征途通关'}[s]??s}
function replacementSelect(){return '<label>阵容替换<select id="exp-release"><option value="">'+(state.roster.length>=12?'请选择要被替换的球员':'直接加入（可选替换）')+'</option>'+state.roster.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label>'}
function render(){
 if(!state)return;$('exp-home').hidden=true;$('exp-run').hidden=false;
 $('exp-title').textContent=label(state.phase);$('exp-sub').textContent='种子 '+state.seed+' · '+state.difficulty+' · 引擎 '+state.engineVersion+' · 第 '+Math.min(state.round,state.route.length)+' / '+state.route.length+' 关';
 $('exp-route').innerHTML=state.route.map(r=>'<div class="route-node '+(r.index===state.round?'current ':'')+(r.index<state.round?'done ':'')+(r.kind==='boss'?'boss':'')+'"><b>'+r.index+'</b>'+esc(r.label)+'</div>').join('');
 $('exp-notice').hidden=!state.lastNotice;$('exp-notice').textContent=state.lastNotice||'';
 $('exp-count').textContent=state.roster.length+' / 12 人'+(state.guest?' +1来宾':'');$('exp-home-btn').disabled=busy;
 $('exp-players').innerHTML=state.roster.map((p,i)=>'<div class="exp-player">'+player(p)+'<div><small>'+esc((state.autoBench.includes(p.id)?'适配角色球员':state.giftedShaq&&p.id==='Shaq'?'签约赠礼':'正式球员')+(state.shielded===p.id?' · 已保护':''))+'</small></div></div>').join('')||'<p class="muted">尚未选取球员</p>';
 if(state.guest)$('exp-players').innerHTML+='<div class="exp-player">'+player(state.guest)+'<small>眷顾 · 下一场限定</small></div>';
 if(state.coach)$('exp-players').innerHTML='<div class="boss-card"><b>主教练 · '+esc(state.coach.name)+'</b><p>'+esc(state.coach.tag)+' · '+esc(state.coach.rotation)+'</p><small>'+esc(state.coach.description)+'</small></div>'+$('exp-players').innerHTML;
 $('exp-cards').innerHTML=Object.entries(state.cards).map(([k,v])=>'<span>'+esc(labels[k])+' × '+v+'</span>').join('');
 $('exp-eliminated').innerHTML=state.eliminated.length?'<h3>已淘汰</h3>'+state.eliminated.map(p=>'<p>'+esc(p.name)+'</p>').join(''):'';
 let html='';const eventBanner=(state.activeEvents??[]).map(e=>'<div class="boss-card event-banner"><strong>'+esc(e.name)+'</strong><p>'+esc(e.description)+'</p></div>').join('');
 if(state.phase==='coach'){
  html='<div class="eyebrow">HIRE HEAD COACH</div><h3>签约主教练 · 三选一</h3><p>你是总经理。教练掌握首发、轮换、战术和临场对位决定权。</p><div class="choices">'+state.coachOffer.map(c=>'<div class="exp-candidate"><strong>'+esc(c.name)+'</strong><small>'+esc(c.en)+' · '+esc(c.tag)+' · '+esc(c.rotation)+'</small><p>'+esc(c.description)+'</p>'+button('签约','hireCoach','data-id="'+esc(c.id)+'"')+'</div>').join('')+'</div>';
 }else if(state.phase==='draft'){
  html='<div class="eyebrow">DRAFT ROUND '+(state.draftRound+1)+'</div><h3>第 '+(state.draftRound+1)+' 轮 · '+positions[state.draftRound]+'</h3><p>前两个按位置匹配，第三个不限位置。还剩 '+state.refreshes+' 次刷新。</p><div class="choices">'+state.offer.map((p,i)=>'<div class="exp-candidate">'+player(p)+'<small>'+esc(i===2?'不限位置':'位置匹配')+'</small>'+button('选择','draft','data-id="'+esc(p.id)+'"')+'</div>').join('')+'</div>'+button('重新随机','refresh',state.refreshes?'':'disabled');
 }else if(state.phase==='ready'){
  html='<div class="eyebrow">PREPARE</div><h3>总经理办公室 · 准备下一场</h3><p>你负责签约、交易与战略方向；'+esc(state.coach?.name??'主教练')+'独立决定首发、轮换、战术和对位。</p><label>给主教练的通用指令<select id="exp-directive">'+state.gmDirectives.map(d=>'<option value="'+esc(d.id)+'" '+(state.directive===d.id?'selected':'')+'>'+esc(d.name)+'</option>').join('')+'</select></label><p class="muted">'+esc(state.gmDirectives.find(d=>d.id===state.directive)?.description??'')+'</p><div class="actions">'+button('开赛','play','class="primary"')+(state.opponent?.kind==='easter'?button('跳过隐藏加赛','skipHidden'):'')+button('使用招募卡','recruitOpen',state.cards.recruit>0&&!state.recruitOffer?'':'disabled')+(state.cards.scout&&state.cards.recruit&&!state.recruitOffer?button('球探扩展招募','recruitOpen','data-scout="1"'):'')+'</div>';
  if(state.mirrors?.length)html+='<h3>同人镜像战</h3><p>随机真身与墨镜分身，各自独立比赛身份。</p>'+state.mirrors.map(m=>'<div class="exp-row"><b>'+esc(state.roster.find(p=>p.id===m.ownId)?.name)+'</b><span>'+esc(m.trueSide===0?'己方真身':'对方真身')+'</span>'+(m.forcedByCoach?'<span class="mirror-tag real-tag">奶奶固定真身</span>':state.cards.real?button(m.locked?'已固定':'固定真身','real','data-id="'+esc(m.ownId)+'" '+(m.locked?'disabled':'')):'')+'</div>').join('');
  if(state.cards.rest&&!state.restBoost)html+=button('使用全队休整卡','rest');
  if(state.cards.shield&&!state.shielded)html+='<details><summary>使用球员保护卡</summary>'+state.roster.map(p=>'<div class="exp-row">'+player(p)+button('保护','shield','data-id="'+esc(p.id)+'"')+'</div>').join('')+'</details>';
  if(state.recruitOffer||state.summonOptions.length||state.cards.revive&&state.eliminated.length)html+=replacementSelect();
  if(state.recruitOffer)html+='<h3>招募 '+state.recruitOffer.length+' 选一</h3><div class="choices">'+state.recruitOffer.map(p=>'<div class="exp-candidate">'+player(p)+button('招募','recruit','data-id="'+esc(p.id)+'"')+'</div>').join('')+'</div>'+button('刷新候选','recruitRefresh',state.cards.refresh?'':'disabled');
  if(state.summonOptions.length)html+='<details><summary>使用传奇征召卡</summary>'+state.summonOptions.map(b=>'<h4>'+esc(b.name)+'</h4><div class="exp-list">'+b.players.map(p=>'<div class="exp-row">'+player(p)+button('征召','summon','data-id="'+esc(p.id)+'" data-boss="'+esc(b.id)+'"')+'</div>').join('')+'</div>').join('')+'</details>';
  if(state.cards.revive&&state.eliminated.length)html+='<details><summary>使用复活卡</summary>'+state.eliminated.map(p=>'<div class="exp-row">'+player(p)+button('复活','restore','data-id="'+esc(p.id)+'"')+'</div>').join('')+'</details>';
 }else if(state.phase==='reward'){
  html='<div class="eyebrow">'+(state.rewardKind==='skill'?'SKILL REWARD':'VICTORY REWARD')+'</div><h3>'+(state.rewardKind==='skill'?'额外技能卡 · 三选一':'胜利！三选一')+'</h3><div class="choices">'+state.reward.map(k=>'<div class="exp-candidate"><strong>'+esc(labels[k])+'</strong><small>'+esc(descriptions[k])+'</small>'+button('领取','reward','data-card="'+esc(k)+'"')+'</div>').join('')+'</div>';
 }else html='<h3>'+esc(state.phase==='won'?'征途通关！':'征途未通关')+'</h3><p>已战斗 '+state.matches.length+' 场，剩余 '+state.roster.length+' 人。全部结果保存在本地。</p>'+(state.campaignMvp?'<div class="boss-card"><h3>征途MVP · '+esc(state.campaignMvp.name)+'</h3><p>'+state.campaignMvp.points+'分 · '+state.campaignMvp.rebounds+'篮板 · '+state.campaignMvp.assists+'助攻</p></div>':'');
 $('exp-decision').innerHTML=eventBanner+html;
 const op=state.opponent;$('exp-opponent').hidden=!op||['coach','draft'].includes(state.phase);
 if(op)$('exp-opponent').innerHTML='<div class="eyebrow">NEXT OPPONENT</div><h3>'+esc(op.name)+'</h3><p>'+esc(op.description)+'</p>'+(op.replacements?.length?'<details open><summary>重复球员替换 '+op.replacements.length+' 人</summary>'+op.replacements.map(x=>'<p>'+esc(x.from.name)+' → '+esc(x.to.name)+' · '+esc(x.reason)+'</p>').join('')+'</details>':'')+'<div class="exp-opp-grid">'+op.players.map((p,i)=>'<div class="exp-player">'+player(p)+'<small>'+esc(i<5?'首发候选':'轮换')+'</small></div>').join('')+'</div>';
 $('exp-history-list').innerHTML=state.matches.slice().reverse().map(m=>'<div class="exp-row"><div><small>第'+m.round+'关</small><strong>'+esc(m.opponent)+'</strong><small>'+esc((m.mvp?'MVP '+m.mvp.name+' · ':'')+(m.eliminated?'淘汰 '+m.eliminated.name:'')+(m.events?.length?' · '+m.events.map(e=>e.name).join('、'):''))+'</small></div><b>'+m.score.join(' : ')+'</b>'+button('回放','replay','data-index="'+m.index+'"')+'</div>').join('')||'<p class="muted">尚未进行比赛</p>';
 if(busy)disable();
}
function disable(){document.querySelectorAll('#exp-run button,#exp-run select,#exp-home button').forEach(el=>el.disabled=true)}
async function action(type,extra={}){
 if(busy)return;
 error(null);busy=true;disable();
 try{state=await api('/api/expeditions/'+state.id+'/action',{type,revision:state.revision,...extra});$('exp-replay').hidden=true}
 catch(e){error(e);try{state=await api('/api/expeditions/'+state.id)}catch{}}
 finally{busy=false;render()}
}
async function home(){
 state=null;$('exp-run').hidden=true;$('exp-home').hidden=false;$('exp-new').disabled=false;
 try{const {runs,unreadable}=await api('/api/expeditions');$('exp-saves').innerHTML=runs.map(r=>'<div class="save-row">'+button(label(r.phase)+' · 第 '+r.round+' 关 · '+r.seed,'resume','data-id="'+esc(r.id)+'"')+'</div>').join('')+(unreadable?'<p>有 '+unreadable+' 份不可读取的存档，原文件未修改。</p>':'')||'<p class="muted">还没有存档</p>'}catch(e){error(e)}
}
async function replay(index){
 try{const match=await api('/api/expeditions/'+state.id+'/matches/'+index),r=match.result;
 const chart=r.quarters.map(q=>'<span>第'+q.quarter+'节 '+q.points.join(':')+'</span>').join(' · ');
 const names=new Map(match.teams.flat().map(p=>[p.id,p.name]));const describe=n=>esc(names.get(n)??n);
 const table=t=>'<div class="exp-table"><table><thead><tr><th>球员</th><th>得分</th><th>投篮</th><th>三分</th><th>篮板</th><th>助攻</th><th>失误</th><th>盖帽</th></tr></thead><tbody>'+r.stats[t].map(p=>'<tr><td>'+describe(p.n)+'</td><td>'+p.pts+'</td><td>'+p.fgm+'/'+p.fga+'</td><td>'+p.tpm+'/'+p.tpa+'</td><td>'+(p.orb+p.drb)+'</td><td>'+p.ast+'</td><td>'+p.to+'</td><td>'+p.blk+'</td></tr>').join('')+'</tbody></table></div>';
 $('exp-replay').hidden=false;$('exp-replay').innerHTML='<h3>'+esc(match.opponent)+' · 技术统计</h3><div class="exp-score">'+r.score.join(' : ')+'</div><p>'+chart+'</p>'+(match.mvp?'<h3>MVP · '+esc(match.mvp.name)+'</h3><p>'+match.mvp.points+'分 / '+match.mvp.rebounds+'篮板 / '+match.mvp.assists+'助攻</p>':'')+(match.coachReport?'<div class="boss-card"><h3>主教练执行报告 · '+esc(match.coachReport.coach.name)+'</h3><p>总经理指令：'+esc(match.coachReport.directive?.name)+' · 决策 '+match.coachReport.decisions+' 次</p><p>首发：'+esc(match.coachReport.starters.join('、'))+'</p><p>战术：'+esc(Object.entries(match.coachReport.focuses).map(([k,n])=>k+' '+n+'次').join('、'))+'；防守：'+esc(Object.entries(match.coachReport.defenses).map(([k,n])=>k+' '+n+'次').join('、'))+'</p></div>':'')+table(0)+table(1)+'<h3>逐回合记录</h3><div class="exp-match-history">'+(r.history??[]).map(h=>'<p>Q'+h.q+' '+Math.floor(h.clock/60)+':'+String(h.clock%60).padStart(2,'0')+'　'+esc(h.score.join(':'))+'　'+(h.events??[]).map(e=>esc(e.trace?.map(x=>x.replace(/:([^:]+)$/,(_,n)=>':'+(names.get(n)??n))).join(' → ')??(e.reason||e.event))).join('；')+'</p>').join('')+'</div>';
 $('exp-replay').focus();
 }catch(e){error(e)}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-act]');if(!b||busy)return;const d=b.dataset;
 if(d.act==='resume'){try{state=await api('/api/expeditions/'+d.id);render()}catch(e){error(e)};return}
 if(d.act==='replay'){await replay(Number(d.index));return}
 if(d.act==='play'&&!confirm('确定使用当前阵容开始比赛？输球会随机淘汰一名球员。'))return;
 const extra={};if(d.id)extra.id=d.id;if(d.scout)extra.useScout=true;if(d.card)extra.card=d.card;if(d.boss)extra.bossId=d.boss;
 if(['recruit','summon','restore'].includes(d.act)){extra.release=$('exp-release')?.value||null;if(state.roster.length>=12&&!extra.release){error(Error('阵容已满，请选择被替换的球员'));return}}
 await action(d.act,extra);
});
document.addEventListener('change',e=>{if(e.target.id==='exp-directive')void action('directive',{directive:e.target.value})});
$('exp-new').addEventListener('click',async()=>{
 if(busy)return;busy=true;disable();error(null);
 try{const raw=$('exp-seed').value;state=await api('/api/expeditions',{difficulty:$('difficulty').value,...(raw?{seed:Number(raw)}:{})});render()}
 catch(e){error(e)}finally{busy=false;if(state)render();else void home()}
});
$('exp-home-btn').addEventListener('click',()=>{if(!busy)void home()});
installAvatarFallback();
try{const c=await api('/api/catalog');catalog=new Map(c.players.map(p=>[p.id,p]));byCanonical=new Map(c.players.filter(p=>p.canonicalId).map(p=>[p.canonicalId,p]));const bosses=await api('/api/expedition-bosses');$('exp-bosses').innerHTML=bosses.filter(b=>b.kind!=='easter').map(b=>'<div class="boss-card"><b>'+esc(b.name)+'</b><p class="muted">'+esc(b.description)+'</p></div>').join('')}catch(e){error(e)}
await home();

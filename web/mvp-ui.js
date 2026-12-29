// One award card for each completed game; actual engine award only, never a
// highest-scorer guess. Optional portrait markup comes from the existing avatar helper.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function gameMvpCard(mvp,{label='本场 MVP',team='',portrait=''}={}){
 if(!mvp)return '';
 const num=x=>Number.isFinite(x)?String(x):'—';
 const time=Number.isFinite(mvp.seconds)?Math.floor(Math.round(mvp.seconds)/60)+':'+String(Math.round(mvp.seconds)%60).padStart(2,'0'):'—';
 const primary=[['得分',mvp.points],['篮板',mvp.rebounds],['助攻',mvp.assists]];
 const shot=(k)=>Number.isFinite(mvp[k+'m'])&&Number.isFinite(mvp[k+'a'])?mvp[k+'m']+'/'+mvp[k+'a']:'—';
 const extra=[['抢断',num(mvp.steals)],['盖帽',num(mvp.blocks)],['失误',num(mvp.turnovers)],['投篮',shot('fg')],['三分',shot('tp')],['罚球',shot('ft')],['犯规',num(mvp.fouls)],['时间',time]];
 return '<section class="game-mvp-card match-mvp" aria-label="'+esc(label)+'"><div class="game-mvp-head">'+portrait+
  '<div class="game-mvp-identity"><span class="game-mvp-label">'+esc(label)+(team?' · '+esc(team):'')+'</span><strong class="game-mvp-name">'+esc(mvp.name??mvp.id??'—')+'</strong></div></div>'+
  '<div class="game-mvp-primary">'+primary.map(([key,v])=>'<div><b>'+num(v)+'</b><small>'+key+'</small></div>').join('')+'</div>'+
  '<div class="game-mvp-details">'+extra.map(([key,v])=>'<span>'+key+' <b>'+esc(v)+'</b></span>').join('')+'</div></section>';
}

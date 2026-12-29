// Persistent, decision-first event disclosure, not a transient celebration or tooltip.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function pregameEventMarkup(state){
 const guest=state?.guest;
 const events=guest?[{name:'篮球之神的眷顾',playerName:guest.name,description:'临时加入我方阵容，融合詹姆斯、乔丹和库里的能力长处；不占普通阵容席位，比赛结束离队。'}]:(state?.activeEvents??[]);
 return events.map(e=>'<section class="pregame-event" role="status"><div class="pregame-event-head"><strong>'+esc(e.name)+'</strong><small>仅本场</small></div><b>我方 · '+esc(e.playerName??'当前球员')+'</b><p>'+esc(e.description??guest?.ratingNotice??'')+'</p></section>').join('');
}

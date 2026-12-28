/** New campaign-only series progression. Archived runs retain their original single-game rules. */
export const HEART_LIMIT=3;
export const heartMode=s=>s.heartMode===true;
export const completedRegular=s=>s.matches.filter(m=>!m.hidden&&(heartMode(s)?m.seriesComplete:true));
export const seriesGames=s=>s.matches.filter(m=>m.round===s.round+1&&!!m.hidden===!!s.route[s.round]?.hidden);
export const regularGameNumber=s=>s.matches.filter(m=>!m.hidden&&!m.warmup).length+1;
export function seriesStatus(s){
 if(!heartMode(s))return null;
 const stage=s.route[s.round];
 if(!stage)return null;
 const round=s.route.slice(0,s.round+1).filter(r=>!r.hidden).length;
 const bestOf=stage.hidden||round<=3?1:s.seriesFormat==='7'?7:s.seriesFormat==='5'?5:stage.kind==='boss'?7:5;
 const target=(bestOf+1)/2, games=seriesGames(s),wins=[0,0];
 for(const m of games)if(m.result?.winner===0||m.result?.winner===1)wins[m.result.winner]++;
 const winner=wins.findIndex(w=>w>=target),complete=winner>=0;
 return {bestOf,target,wins,played:games.length,game:complete||s.phase==='review'?games.length:games.length+1,complete,winner:complete?winner:null};
}

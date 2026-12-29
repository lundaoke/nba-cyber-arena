// Metres, seconds, positive x to the right. No time, input or RNG from the UI.
export const DT=.1, LENGTH=28.65, WIDTH=15.24, MID=WIDTH/2;
export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const rim=dir=>({x:dir>0?LENGTH-1.575:1.575,y:MID,z:3.05});
export const progress=(p,dir)=>dir>0?p.x:LENGTH-p.x;
export function nearest(w,team,p,exclude=-1){
 let best=-1,d=Infinity;
 for(let j=team*5;j<team*5+5;j++)if(j!==exclude){
  const v=distance(p,w.players[j]);
  if(v<d){d=v;best=j}
 }
 return {index:best,distance:d};
}

// Orthogonal projection on the finite segment. Ignore defenders standing
// behind the passer or beyond the catch point.
export function lane(w,from,to,team=w.team){
 const dx=to.x-from.x,dy=to.y-from.y,len2=dx*dx+dy*dy;
 let clearance=8,defender=-1,fraction=0;
 if(len2>.01)for(let j=(1-team)*5;j<(1-team)*5+5;j++){
  const d=w.players[j],u=((d.x-from.x)*dx+(d.y-from.y)*dy)/len2;
  if(u<=.04||u>=.98)continue;
  const gap=Math.hypot(d.x-from.x-u*dx,d.y-from.y-u*dy);
  if(gap<clearance){clearance=gap;defender=j;fraction=u}
 }
 return {clearance,defender,fraction};
}

// A rotating replacement can be the only defender on the ball. Do not
// charge the ball handler for a second defender until two are in reach.
export function surrounded(w,i){
 const p=w.players[i],off=(1-p.team)*5;
 let count=0;
 for(let j=off;j<off+5;j++)if(distance(w.players[j],p)<1.65&&++count===2)return true;
 return false;
}

export function measure(w,i,cards,size){
 const p=w.players[i],t=p.team,hoop=rim(w.dir),range=distance(p,hoop);
 const {index:j,distance:gap}=nearest(w,1-t,p);
 const spacing=nearest(w,t,p,i).distance;
 const mismatch=size(cards[i])-size(cards[j]);
 const contest=gap<.97?2:gap<1.91?1:0;
 const three=range>=7.24||Math.abs(p.y-MID)>=6.71&&Math.abs(p.x-hoop.x)<2.82;
 // Classify the executed move, independently of the initial play call.
 const k=three?2:w.postUp===i&&range>=1.25&&range<4.8?3:range<2.35?0:1;
 return {range,gap,spacing,mismatch,contest,k,j};
}

export function arc(from,to,seconds,peak){
 const ticks=Math.max(1,Math.ceil(seconds/DT));
 return {from:{x:from.x,y:from.y,z:from.z},to:{...to},ticks,n:0,peak};
}
export function fly(ball,flight){
 const {from:a,to:b,ticks,peak}=flight;
 const u=Math.min(1,++flight.n/ticks);
 for(const k of ['x','y','z'])ball[k]=a[k]+(b[k]-a[k])*u;
 ball.z+=4*peak*u*(1-u);
 return u;
}

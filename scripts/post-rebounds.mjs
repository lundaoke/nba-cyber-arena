import assert from 'node:assert/strict';

export function reboundCounts(){
 return {orbNoPassShots:0,orbNoPassFGA:0,orbNoPassFouls:0,
   immediatePutbackFGA:0,immediatePutbackFouls:0,immediatePutbackAndOnes:0};
}

// One possession at a time. A second offensive rebound starts a fresh window.
// Preserve the old no-pass count even for a later post move or a missed foul shot.
export function countReboundShots(counts,events,id){
 let board=null,release=null,uninterrupted=false;
 for(const e of events){
  if(e.event==='orb'||e.event==='pass'){
   board=e.event==='orb'&&e.p===id?e:null;
   release=null;uninterrupted=true;
   continue;
  }
  if(!board)continue;
  if(['postMove','drive','reset','foul','inbound','technical'].includes(e.event))uninterrupted=false;
  if(e.event==='release'&&e.p===id)release=e;
  if(e.event!=='shot'||e.p!==id)continue;
  assert.ok(release&&Number.isInteger(board.tick)&&Number.isInteger(release.tick)&&
    board.tick<=release.tick&&release.tick<=e.tick,'Missing or inconsistent rebound release');
  const fga=e.made||!e.foul;
  counts.orbNoPassShots++;
  if(fga)counts.orbNoPassFGA++;
  if(e.foul)counts.orbNoPassFouls++;
  // The engine classifies the rim before rounding the recorded range to cm.
  // A one-step gather (powerStep) is not a drive. Use release, not landing time.
  if(uninterrupted&&release.tick-board.tick<=10&&
     release.type==='突破/篮下'&&release.distance<=2.35){
   if(fga)counts.immediatePutbackFGA++;
   if(e.foul)counts.immediatePutbackFouls++;
   if(e.foul&&e.made)counts.immediatePutbackAndOnes++;
  }
  board=null;
 }
}

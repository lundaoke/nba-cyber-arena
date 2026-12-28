/** Dedicated synthetic players with intentionally distinct roles. This is
 * not a historic team, previous user draft or claim about real players.
 */
const profiles=[
 {r:[78,88,91,55],d:[91,55,54,95],pass:94,handle:96,reb:59,ft:.88,stam:92,w:[28,25,44,3],draw:74},
 {r:[83,87,91,62],d:[89,70,62,85],pass:81,handle:87,reb:64,ft:.85,stam:90,w:[27,29,39,5],draw:76},
 {r:[90,84,83,77],d:[86,79,77,82],pass:90,handle:89,reb:80,ft:.79,stam:95,w:[38,20,28,14],draw:84},
 {r:[90,83,75,89],d:[77,87,88,76],pass:79,handle:75,reb:90,ft:.78,stam:91,w:[40,19,15,26],draw:86},
 {r:[97,79,55,96],d:[63,96,96,66],pass:78,handle:62,reb:97,ft:.72,stam:93,w:[49,9,2,40],draw:90}
];
export function mechanismRosters(){
 return Array.from({length:2},(_,team)=>Array.from({length:10},(_,i)=>{
   const position=i%5,profile=profiles[position],modifier=(team+i%2)*2-(i>=5?3:0);
   return {n:'mechanism-'+(team+1)+'-'+(i+1),cn:'测试球员 '+(team+1)+'-'+(i+1),pos:[position],
     ...structuredClone(profile),r:profile.r.map(x=>x+modifier),d:profile.d.map(x=>x+modifier)};
 }));
}

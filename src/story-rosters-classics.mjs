// Verified game-day participants, with starters ordered PG, SG, SF, PF, C.
// An array is an eligibility list, never a prescription for minutes or results.
// Sources and position conventions are in docs/STORY_ROSTERS.md.
const lineups={
  DAL11: [
    ["Jason Kidd","deshawn_stevenson","shawn_marion","Dirk","tyson_chandler","peja_stojakovic","jason_terry","brendan_haywood","jj_barea","brian_cardinal"]
  ],
  MIA11: [
    ["mike_bibby","Dwyane Wade","LeBron","chris_bosh","joel_anthony","udonis_haslem","mario_chalmers","mike_miller"]
  ],
  MIA13: [
    ["mario_chalmers","Dwyane Wade","mike_miller","LeBron","chris_bosh","Ray Allen","shane_battier","chris_andersen"]
  ],
  SAS13: [
    ["tony_parker","danny_green","manu_ginobili","Kawhi","Duncan","gary_neal","boris_diaw","tiago_splitter","matt_bonner"]
  ]
};
export const storyLineupsClassics=Object.freeze(Object.fromEntries(
  Object.entries(lineups).map(([team,games])=>[team,Object.freeze(games.map(row=>Object.freeze(row)))])
));

// Independent season estimates. Columns: ID, English and Chinese names,
// positions, r, d, w, pass, handle, reb, stam, recovery, ft, draw, valueScore.
const cards={
  DAL11: [
    ["Jason Kidd","Jason Kidd","贾森·基德",[0],[67,74,82,60],[86,76,58,91],[19,11,65,5],96,89,76,86,64,0.87,58,4],
    ["deshawn_stevenson","DeShawn Stevenson","德肖恩·史蒂文森",[1,2],[72,67,85,55],[84,72,59,82],[19,11,69,1],63,67,56,80,73,0.77,56,1],
    ["shawn_marion","Shawn Marion","肖恩·马里昂",[2,3],[88,77,46,79],[93,87,80,90],[54,22,3,21],70,72,85,91,74,0.768,76,3.5],
    ["Dirk","Dirk Nowitzki","德克·诺维茨基",[3,4],[86,99,92,96],[70,82,75,80],[19,42,14,25],76,82,86,94,77,0.892,90,9],
    ["tyson_chandler","Tyson Chandler","泰森·钱德勒",[4],[94,50,15,66],[81,91,95,91],[86,3,0,11],63,47,95,91,78,0.732,78,4.5],
    ["peja_stojakovic","Peja Stojaković","佩贾·斯托亚科维奇",[2,3],[69,80,89,62],[62,65,53,66],[15,17,65,3],68,69,63,72,59,0.85,57,1.5],
    ["jason_terry","Jason Terry","贾森·特里",[1,0],[78,91,87,53],[73,53,41,78],[24,43,32,1],80,87,51,89,75,0.85,73,3.5],
    ["brendan_haywood","Brendan Haywood","布兰登·海伍德",[4],[78,47,15,68],[54,82,82,71],[72,4,0,24],52,46,85,76,68,0.362,69,1.5],
    ["jj_barea","José Juan Barea","何塞·胡安·巴里亚",[0,1],[79,76,81,37],[65,38,31,69],[42,24,34,0],82,88,47,82,78,0.847,74,2],
    ["brian_cardinal","Brian Cardinal","布莱恩·卡迪纳尔",[3,4],[66,65,81,57],[62,75,58,75],[19,15,57,9],65,55,65,70,60,0.75,62,0.5]
  ],
  MIA11: [
    ["mike_bibby","Mike Bibby","迈克·毕比",[0],[65,73,87,47],[57,49,35,65],[12,21,67,0],77,78,52,74,61,0.72,48,1.5],
    ["Dwyane Wade","Dwyane Wade","德维恩·韦德",[1,0,2],[98,88,70,86],[93,82,84,95],[53,28,13,6],87,94,77,94,81,0.758,97,8.5],
    ["LeBron","LeBron James","勒布朗·詹姆斯",[2,3,0],[98,85,82,80],[95,87,88,92],[48,23,19,10],96,93,86,99,90,0.759,97,9.5],
    ["chris_bosh","Chris Bosh","克里斯·波什",[3,4],[87,92,61,86],[78,84,83,84],[30,45,3,22],73,78,86,91,80,0.815,88,5],
    ["joel_anthony","Joel Anthony","乔尔·安东尼",[4],[74,42,10,54],[70,82,90,80],[86,4,0,10],46,42,71,76,74,0.644,58,1],
    ["udonis_haslem","Udonis Haslem","乌杜尼斯·哈斯勒姆",[3,4],[77,81,19,66],[73,84,72,84],[37,48,0,15],62,58,85,75,65,0.8,66,2],
    ["mario_chalmers","Mario Chalmers","马里奥·查尔默斯",[0,1],[75,72,82,47],[83,60,48,86],[31,16,52,1],77,80,55,84,81,0.871,64,1.5],
    ["mike_miller","Mike Miller","迈克·米勒",[2,1],[74,75,84,61],[70,69,62,74],[24,16,56,4],78,74,78,73,60,0.676,54,1.5]
  ],
  MIA13: [
    ["mario_chalmers","Mario Chalmers","马里奥·查尔默斯",[0,1],[75,73,89,46],[85,63,49,88],[27,11,61,1],79,81,56,87,79,0.795,63,2],
    ["Dwyane Wade","Dwyane Wade","德维恩·韦德",[1,0,2],[94,87,61,89],[91,82,79,93],[51,32,4,13],86,91,74,86,67,0.725,91,7],
    ["mike_miller","Mike Miller","迈克·米勒",[2,1],[70,74,91,59],[68,68,60,73],[15,9,73,3],76,73,71,74,61,0.73,53,1.5],
    ["LeBron","LeBron James","勒布朗·詹姆斯",[2,3,0],[99,84,87,95],[94,91,89,90],[52,13,23,12],99,93,88,98,92,0.753,96,10],
    ["chris_bosh","Chris Bosh","克里斯·波什",[4,3],[88,93,70,84],[82,87,88,86],[34,44,7,15],74,78,83,92,81,0.798,80,5],
    ["Ray Allen","Ray Allen","雷·阿伦",[1,2],[78,86,95,58],[73,61,49,74],[26,22,51,1],69,78,61,84,66,0.886,73,3.5],
    ["shane_battier","Shane Battier","肖恩·巴蒂尔",[2,3],[71,67,92,58],[92,84,75,92],[13,5,79,3],72,64,67,81,67,0.842,58,2],
    ["chris_andersen","Chris Andersen","克里斯·安德森",[4],[89,51,24,62],[70,82,89,78],[87,4,0,9],57,49,87,78,64,0.677,75,2]
  ],
  SAS13: [
    ["tony_parker","Tony Parker","托尼·帕克",[0],[96,94,82,60],[75,59,40,78],[52,38,7,3],93,96,55,92,76,0.845,88,6.5],
    ["danny_green","Danny Green","丹尼·格林",[1,2],[78,75,94,48],[91,72,76,91],[22,14,63,1],67,70,67,88,82,0.848,59,2.5],
    ["manu_ginobili","Manu Ginóbili","马努·吉诺比利",[1,0,2],[86,79,83,71],[83,76,64,87],[33,16,46,5],90,90,69,78,65,0.796,85,4.5],
    ["Kawhi","Kawhi Leonard","科怀·伦纳德",[2,3],[86,78,86,73],[94,83,78,94],[46,14,34,6],66,76,83,89,86,0.825,71,3],
    ["Duncan","Tim Duncan","蒂姆·邓肯",[4,3],[91,87,29,94],[76,97,97,93],[35,29,1,35],81,70,95,86,69,0.817,86,7.5],
    ["gary_neal","Gary Neal","加里·尼尔",[1,0],[73,81,84,48],[66,54,43,68],[22,30,47,1],68,79,56,77,74,0.865,61,1.5],
    ["boris_diaw","Boris Diaw","鲍里斯·迪奥",[3,4],[80,72,80,82],[77,83,68,84],[31,15,27,27],87,79,77,80,71,0.723,67,2.5],
    ["tiago_splitter","Tiago Splitter","蒂亚戈·斯普利特",[4,3],[88,57,20,78],[74,87,85,87],[69,4,0,27],70,59,84,83,75,0.73,77,2.5],
    ["matt_bonner","Matt Bonner","马特·邦纳",[3,4],[72,77,92,61],[61,76,59,74],[15,16,64,5],64,56,66,72,67,0.77,49,1]
  ]
};

export function storyRostersClassics(pool={}){
  return Object.fromEntries(Object.entries(cards).map(([team,rows])=>{
    const yearEnd=team.endsWith('11')?2011:2013,yearStart=yearEnd-1;
    const season=yearStart+'–'+String(yearEnd).slice(-2);
    return [team,rows.map(([n,fullName,cn,pos,r,d,w,pass,handle,reb,stam,recovery,ft,draw,valueScore])=>{
      const original=Object.hasOwn(pool,n)?pool[n]:null;
      return {n,fullName,cn,team,season,yearStart,yearEnd,decade:Math.floor(yearStart/10)*10,
        canonicalId:original?.canonicalId??n,portraitId:original?.n??null,
        pos:[...pos],r:[...r],d:[...d],w:[...w],pass,handle,reb,stam,recovery,ft,draw,valueScore,
        ratingBasis:season+' 故事赛季游戏估计'};
    })];
  }));
}

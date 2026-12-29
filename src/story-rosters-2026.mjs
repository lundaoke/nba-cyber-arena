// Verified game-day participants, with starters ordered PG, SG, SF, PF, C.
// An array is an eligibility list, never a prescription for minutes or results.
// Sources and position conventions are in docs/STORY_ROSTERS.md.
const lineups={
  NYK: [
    ["jalen_brunson","mikal_bridges","josh_hart","og_anunoby","karl_anthony_towns","landry_shamet","miles_mcbride","mitchell_robinson","jose_alvarado","jordan_clarkson"],
    ["jalen_brunson","mikal_bridges","josh_hart","og_anunoby","karl_anthony_towns","miles_mcbride","landry_shamet","mitchell_robinson","jose_alvarado"],
    ["jalen_brunson","mikal_bridges","josh_hart","og_anunoby","karl_anthony_towns","landry_shamet","miles_mcbride","mitchell_robinson","jose_alvarado","jordan_clarkson","jeremy_sochan"],
    ["jalen_brunson","mikal_bridges","josh_hart","og_anunoby","karl_anthony_towns","mitchell_robinson","landry_shamet","ariel_hukporti","jose_alvarado","miles_mcbride","jeremy_sochan","jordan_clarkson"],
    ["jalen_brunson","mikal_bridges","josh_hart","og_anunoby","karl_anthony_towns","landry_shamet","jose_alvarado","mitchell_robinson","miles_mcbride","ariel_hukporti","jordan_clarkson","jeremy_sochan"]
  ],
  SAS: [
    ["deaaron_fox","stephon_castle","devin_vassell","julian_champagnie","victor_wembanyama","dylan_harper","keldon_johnson","luke_kornet","harrison_barnes","carter_bryant"],
    ["deaaron_fox","stephon_castle","devin_vassell","julian_champagnie","victor_wembanyama","dylan_harper","keldon_johnson","luke_kornet","carter_bryant","harrison_barnes"],
    ["deaaron_fox","stephon_castle","devin_vassell","julian_champagnie","victor_wembanyama","dylan_harper","keldon_johnson","luke_kornet","carter_bryant"],
    ["deaaron_fox","stephon_castle","devin_vassell","julian_champagnie","victor_wembanyama","dylan_harper","keldon_johnson","luke_kornet","carter_bryant"],
    ["deaaron_fox","stephon_castle","devin_vassell","julian_champagnie","victor_wembanyama","dylan_harper","keldon_johnson","luke_kornet","carter_bryant"]
  ]
};
export const storyLineups2026=Object.freeze(Object.fromEntries(
  Object.entries(lineups).map(([team,games])=>[team,Object.freeze(games.map(row=>Object.freeze(row)))])
));

// Independent season estimates. Columns: ID, English and Chinese names,
// positions, r, d, w, pass, handle, reb, stam, recovery, ft, draw, valueScore.
const cards={
  NYK: [
    ["jalen_brunson","Jalen Brunson","杰伦·布伦森",[0],[87,95,89,78],[72,65,43,76],[32,25,36,7],91,96,60,96,84,0.841,91,7.5],
    ["mikal_bridges","Mikal Bridges","米卡尔·布里奇斯",[1,2],[84,86,87,70],[91,79,76,92],[29,26,42,3],77,81,69,99,88,0.82,68,4],
    ["josh_hart","Josh Hart","约什·哈特",[2,1],[87,73,82,68],[88,81,74,90],[46,12,39,3],84,82,88,96,83,0.75,73,3.5],
    ["og_anunoby","OG Anunoby","OG·阿奴诺比",[3,2],[88,77,89,78],[95,91,84,94],[39,10,44,7],69,77,79,92,79,0.8,76,5.5],
    ["karl_anthony_towns","Karl-Anthony Towns","卡尔-安东尼·唐斯",[4,3],[90,88,89,91],[70,80,79,70],[37,12,30,21],79,79,96,89,77,0.858,88,6],
    ["landry_shamet","Landry Shamet","兰德里·沙梅特",[1,2],[75,77,89,51],[76,63,55,79],[20,9,70,1],69,73,56,82,76,0.84,57,1.5],
    ["miles_mcbride","Miles McBride","迈尔斯·麦克布莱德",[0,1],[73,76,86,45],[87,62,52,88],[22,15,62,1],76,80,57,86,80,0.8,57,2],
    ["mitchell_robinson","Mitchell Robinson","米切尔·罗宾逊",[4],[91,39,15,63],[72,86,94,73],[97,2,0,1],53,47,98,76,66,0.41,74,3],
    ["jose_alvarado","Jose Alvarado","何塞·阿尔瓦拉多",[0],[76,71,81,43],[83,48,43,90],[34,11,55,0],79,83,51,82,79,0.8,64,1.5],
    ["jordan_clarkson","Jordan Clarkson","乔丹·克拉克森",[1,0],[80,80,79,57],[64,55,45,65],[33,22,43,2],72,84,58,78,68,0.83,73,1.5],
    ["jeremy_sochan","Jeremy Sochan","杰里米·索汉",[3,2],[76,66,55,66],[81,80,69,75],[52,14,20,14],70,68,77,81,79,0.68,65,1],
    ["ariel_hukporti","Ariel Hukporti","阿里埃尔·胡克波尔蒂",[4],[80,48,15,60],[57,75,82,65],[85,5,0,10],51,46,81,75,77,0.59,58,0.5]
  ],
  SAS: [
    ["deaaron_fox","De'Aaron Fox","达龙·福克斯",[0],[90,87,81,57],[80,61,54,83],[44,16,38,2],88,94,62,91,81,0.76,80,5],
    ["stephon_castle","Stephon Castle","斯蒂芬·卡斯尔",[1,0],[88,76,78,71],[88,80,69,86],[51,13,30,6],86,88,74,90,86,0.734,89,4.5],
    ["devin_vassell","Devin Vassell","德文·瓦塞尔",[2,1],[80,84,89,62],[84,72,65,85],[22,19,57,2],74,82,68,87,76,0.815,66,3.5],
    ["julian_champagnie","Julian Champagnie","朱利安·尚帕尼",[3,2],[79,66,88,59],[83,79,68,84],[20,8,70,2],65,68,79,86,81,0.83,62,2.5],
    ["victor_wembanyama","Victor Wembanyama","维克托·文班亚马",[4,3],[97,91,87,90],[92,96,99,97],[35,16,33,16],84,79,97,92,81,0.827,91,9.5],
    ["dylan_harper","Dylan Harper","迪伦·哈珀",[0,1],[87,78,81,67],[78,68,55,78],[49,18,28,5],82,86,69,86,84,0.756,73,3],
    ["keldon_johnson","Keldon Johnson","凯尔登·约翰逊",[2,3],[88,74,82,71],[74,75,58,75],[49,10,34,7],68,76,78,83,79,0.78,76,2.5],
    ["luke_kornet","Luke Kornet","卢克·科内特",[4],[86,57,30,66],[61,81,85,83],[82,8,0,10],69,52,83,77,73,0.71,63,2],
    ["harrison_barnes","Harrison Barnes","哈里森·巴恩斯",[3,2],[78,77,85,72],[71,74,57,75],[31,12,49,8],65,73,67,80,70,0.82,74,2],
    ["carter_bryant","Carter Bryant","卡特·布莱恩特",[2,3],[78,64,74,59],[78,74,71,77],[42,11,43,4],58,65,69,78,85,0.75,61,1]
  ]
};

export function storyRosters2026(pool={}){
  return Object.fromEntries(Object.entries(cards).map(([team,rows])=>{
    const yearEnd=2026,yearStart=yearEnd-1;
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

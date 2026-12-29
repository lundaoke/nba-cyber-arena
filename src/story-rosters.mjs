// Verified game-day participants, with starters ordered PG, SG, SF, PF, C.
// An array is an eligibility list, never a prescription for minutes or results.
// Sources and position conventions are in docs/STORY_ROSTERS.md.
const lineups={
  LAL: [
    ["dangelo_russell","jordan_clarkson","Kobe","julius_randle","roy_hibbert","marcelo_huertas","larry_nance_jr","tarik_black","ryan_kelly"]
  ],
  UTA: [
    ["shelvin_mack","rodney_hood","gordon_hayward","trey_lyles","jeff_withey","raul_neto","trevor_booker","joe_ingles","chris_johnson"]
  ],
  CLE: [
    ["kyrie_irving","jr_smith","LeBron","Love","tristan_thompson","channing_frye","iman_shumpert","richard_jefferson","matthew_dellavedova","dahntay_jones","mo_williams","timofey_mozgov","james_jones"],
    ["kyrie_irving","jr_smith","LeBron","Love","tristan_thompson","richard_jefferson","matthew_dellavedova","iman_shumpert","channing_frye","timofey_mozgov","james_jones","mo_williams","dahntay_jones"],
    ["kyrie_irving","jr_smith","richard_jefferson","LeBron","tristan_thompson","iman_shumpert","channing_frye","matthew_dellavedova","timofey_mozgov","dahntay_jones","james_jones","mo_williams","jordan_mcrae"],
    ["kyrie_irving","jr_smith","richard_jefferson","LeBron","tristan_thompson","Love","iman_shumpert","matthew_dellavedova","channing_frye","dahntay_jones"],
    ["kyrie_irving","jr_smith","LeBron","Love","tristan_thompson","richard_jefferson","matthew_dellavedova","iman_shumpert","mo_williams","timofey_mozgov","dahntay_jones","james_jones"],
    ["kyrie_irving","jr_smith","LeBron","Love","tristan_thompson","richard_jefferson","mo_williams","iman_shumpert","dahntay_jones","timofey_mozgov","james_jones","matthew_dellavedova"],
    ["kyrie_irving","jr_smith","LeBron","Love","tristan_thompson","richard_jefferson","iman_shumpert","mo_williams"]
  ],
  GSW: [
    ["Curry","Klay","harrison_barnes","draymond_green","andrew_bogut","andre_iguodala","festus_ezeli","shaun_livingston","anderson_varejao","leandro_barbosa","ian_clark","marreese_speights","brandon_rush"],
    ["Curry","Klay","harrison_barnes","draymond_green","andrew_bogut","andre_iguodala","shaun_livingston","festus_ezeli","leandro_barbosa","ian_clark","brandon_rush","marreese_speights"],
    ["Curry","Klay","harrison_barnes","draymond_green","andrew_bogut","andre_iguodala","shaun_livingston","leandro_barbosa","anderson_varejao","marreese_speights","brandon_rush","ian_clark","festus_ezeli"],
    ["Curry","Klay","harrison_barnes","draymond_green","andrew_bogut","andre_iguodala","shaun_livingston","james_michael_mcadoo","festus_ezeli","anderson_varejao","marreese_speights"],
    ["Curry","Klay","andre_iguodala","harrison_barnes","andrew_bogut","festus_ezeli","james_michael_mcadoo","leandro_barbosa","shaun_livingston","anderson_varejao","marreese_speights","brandon_rush"],
    ["Curry","Klay","harrison_barnes","andre_iguodala","draymond_green","festus_ezeli","shaun_livingston","leandro_barbosa","anderson_varejao","brandon_rush","james_michael_mcadoo","ian_clark","marreese_speights"],
    ["Curry","Klay","harrison_barnes","draymond_green","festus_ezeli","andre_iguodala","anderson_varejao","shaun_livingston","leandro_barbosa","marreese_speights"]
  ]
};
export const storyLineups=Object.freeze(Object.fromEntries(
  Object.entries(lineups).map(([team,games])=>[team,Object.freeze(games.map(row=>Object.freeze(row)))])
));

// Independent season estimates. Columns: ID, English and Chinese names,
// positions, r, d, w, pass, handle, reb, stam, recovery, ft, draw, valueScore.
const cards={
  LAL: [
    ["dangelo_russell","D'Angelo Russell","丹吉洛·拉塞尔",[0,1],[75,80,82,52],[68,53,43,66],[23,29,45,3],80,84,61,84,82,0.737,63,2],
    ["jordan_clarkson","Jordan Clarkson","乔丹·克拉克森",[1,0],[82,78,81,55],[69,57,45,70],[36,28,34,2],73,84,65,88,81,0.804,72,2],
    ["Kobe","Kobe Bryant","科比·布莱恩特",[2,1],[77,83,74,85],[70,72,56,71],[19,28,42,11],82,86,67,78,57,0.826,83,4],
    ["julius_randle","Julius Randle","朱利叶斯·兰德尔",[3,4],[80,66,39,74],[66,76,65,65],[56,16,3,25],71,74,91,87,83,0.715,75,2.5],
    ["roy_hibbert","Roy Hibbert","罗伊·希伯特",[4],[72,61,15,68],[50,77,85,72],[48,14,0,38],58,43,75,75,65,0.807,66,1],
    ["marcelo_huertas","Marcelo Huertas","马塞洛·韦尔塔斯",[0],[71,75,65,38],[61,43,35,62],[32,38,30,0],85,81,49,73,68,0.931,51,1],
    ["larry_nance_jr","Larry Nance Jr.","小拉里·南斯",[3,4],[85,69,33,61],[75,76,78,81],[65,24,3,8],64,61,80,80,83,0.681,63,1.5],
    ["tarik_black","Tarik Black","塔里克·布莱克",[4,3],[80,44,15,62],[61,77,75,69],[79,4,0,17],53,50,84,74,78,0.422,68,1],
    ["ryan_kelly","Ryan Kelly","瑞安·凯利",[3,4],[65,66,61,56],[58,66,67,63],[33,17,44,6],62,59,69,71,74,0.75,60,0.5]
  ],
  UTA: [
    ["shelvin_mack","Shelvin Mack","谢尔文·马克",[0,1],[77,77,82,52],[73,62,42,75],[40,29,29,2],83,83,63,84,78,0.735,67,1.5],
    ["rodney_hood","Rodney Hood","罗德尼·胡德",[1,2],[77,83,85,60],[76,67,54,74],[25,27,44,4],73,81,60,86,79,0.86,75,2.5],
    ["gordon_hayward","Gordon Hayward","戈登·海沃德",[2,1],[86,85,84,72],[84,76,68,85],[37,24,34,5],83,86,73,93,80,0.822,88,4.5],
    ["trey_lyles","Trey Lyles","特雷·莱尔斯",[3,4],[77,74,84,68],[63,69,67,66],[34,22,31,13],64,67,75,81,84,0.695,63,1.5],
    ["jeff_withey","Jeff Withey","杰夫·威西",[4],[81,58,20,68],[58,77,88,74],[70,10,0,20],57,46,79,76,77,0.729,70,1],
    ["raul_neto","Raul Neto","劳尔·内托",[0],[71,68,85,38],[78,48,36,80],[34,18,48,0],78,80,49,82,81,0.743,56,1],
    ["trevor_booker","Trevor Booker","特雷沃·布克",[3,4],[77,62,55,63],[74,79,73,77],[64,11,11,14],65,62,84,80,77,0.67,69,1.5],
    ["joe_ingles","Joe Ingles","乔·英格尔斯",[2,1],[71,69,87,53],[78,70,55,81],[22,9,66,3],78,74,62,78,75,0.722,55,1.5],
    ["chris_johnson","Chris Johnson","克里斯·约翰逊",[2,1],[72,60,67,50],[79,66,58,78],[38,9,51,2],65,65,67,76,77,0.792,58,0.5]
  ],
  CLE: [
    ["kyrie_irving","Kyrie Irving","凯里·欧文",[0,1],[91,94,85,57],[78,54,51,80],[38,33,28,1],87,96,60,90,76,0.885,82,6.5],
    ["jr_smith","J.R. Smith","J.R.史密斯",[1,2],[77,83,90,55],[84,69,60,82],[22,16,61,1],64,77,62,90,74,0.634,64,2.5],
    ["LeBron","LeBron James","勒布朗·詹姆斯",[2,3,0],[98,83,79,95],[94,91,89,93],[55,15,17,13],99,95,90,98,93,0.731,96,10],
    ["Love","Kevin Love","凯文·乐福",[3,4],[82,82,87,80],[65,77,68,70],[23,18,46,13],80,72,93,88,74,0.822,80,4.5],
    ["tristan_thompson","Tristan Thompson","特里斯坦·汤普森",[4,3],[85,56,20,73],[82,89,86,88],[72,5,0,23],65,62,95,94,84,0.616,70,3],
    ["channing_frye","Channing Frye","钱宁·弗莱",[3,4],[71,79,88,62],[59,74,72,74],[21,11,65,3],63,57,72,77,69,0.8,54,1.5],
    ["iman_shumpert","Iman Shumpert","伊曼·香珀特",[1,2],[74,68,73,56],[88,75,65,88],[40,22,36,2],67,75,70,87,78,0.784,63,2],
    ["richard_jefferson","Richard Jefferson","理查德·杰弗森",[2,3],[77,72,82,60],[77,72,65,80],[40,13,44,3],67,71,67,77,64,0.667,63,1.5],
    ["matthew_dellavedova","Matthew Dellavedova","马修·德拉维多瓦",[0,1],[70,73,85,44],[83,61,53,85],[29,16,54,1],81,80,58,87,78,0.864,61,1.5],
    ["dahntay_jones","Dahntay Jones","邓台·琼斯",[1,2],[71,69,66,65],[75,71,56,73],[50,20,20,10],60,66,59,72,65,0.75,67,0.5],
    ["mo_williams","Mo Williams","莫·威廉姆斯",[0,1],[73,82,83,48],[63,46,39,63],[28,35,36,1],79,81,52,76,66,0.905,67,1],
    ["timofey_mozgov","Timofey Mozgov","蒂莫菲·莫兹戈夫",[4],[78,65,25,75],[53,78,82,66],[61,13,0,26],56,51,80,80,68,0.716,67,1],
    ["james_jones","James Jones","詹姆斯·琼斯",[2,3],[63,74,86,55],[65,65,52,70],[12,16,70,2],58,56,55,70,62,0.81,57,0.5],
    ["jordan_mcrae","Jordan McRae","乔丹·麦克雷",[1,2],[75,71,74,54],[65,54,48,65],[44,24,30,2],64,75,57,73,77,0.78,66,0.5]
  ],
  GSW: [
    ["Curry","Stephen Curry","斯蒂芬·库里",[0],[89,95,99,55],[77,60,50,67],[27,15,56,2],94,97,62,95,82,0.908,81,10],
    ["Klay","Klay Thompson","克莱·汤普森",[1,2],[84,94,98,62],[92,77,67,90],[17,26,56,1],72,84,64,95,85,0.873,71,6],
    ["harrison_barnes","Harrison Barnes","哈里森·巴恩斯",[2,3],[84,79,84,72],[83,81,72,82],[37,21,36,6],67,76,77,89,80,0.761,71,2],
    ["draymond_green","Draymond Green","德雷蒙德·格林",[3,4],[84,75,87,72],[96,96,96,96],[41,15,32,12],95,80,91,96,86,0.696,81,6.5],
    ["andrew_bogut","Andrew Bogut","安德鲁·博古特",[4],[80,61,20,73],[63,89,93,78],[68,10,0,22],80,60,89,82,65,0.48,67,3],
    ["andre_iguodala","Andre Iguodala","安德烈·伊戈达拉",[2,1,3],[82,78,78,70],[92,85,78,92],[45,19,32,4],87,82,73,86,71,0.614,69,3.5],
    ["festus_ezeli","Festus Ezeli","费斯图斯·埃泽利",[4],[83,55,20,73],[57,83,86,70],[69,8,0,23],56,48,85,82,74,0.53,72,1.5],
    ["shaun_livingston","Shaun Livingston","肖恩·利文斯顿",[0,1],[84,90,36,86],[82,79,65,83],[30,43,1,26],82,83,69,84,71,0.86,74,2.5],
    ["anderson_varejao","Anderson Varejão","安德森·瓦莱乔",[4,3],[72,63,20,66],[63,78,71,74],[58,19,0,23],69,57,81,71,62,0.64,76,1],
    ["leandro_barbosa","Leandro Barbosa","莱昂德罗·巴博萨",[1,0],[81,78,82,53],[70,60,50,72],[41,19,38,2],71,80,54,79,70,0.839,70,1.5],
    ["ian_clark","Ian Clark","伊恩·克拉克",[1,0],[74,76,78,43],[68,53,42,67],[33,25,41,1],68,75,55,75,77,0.824,58,1],
    ["marreese_speights","Marreese Speights","马利斯·斯贝茨",[4,3],[81,85,77,78],[56,75,73,66],[32,30,20,18],62,59,82,80,72,0.825,67,1.5],
    ["brandon_rush","Brandon Rush","布兰登·拉什",[2,1],[71,67,88,55],[74,69,56,73],[24,11,63,2],60,67,61,74,70,0.643,55,1],
    ["james_michael_mcadoo","James Michael McAdoo","詹姆斯·迈克尔·麦卡杜",[3,4],[79,58,20,59],[70,72,71,73],[74,10,0,16],56,56,73,73,79,0.531,65,0.5]
  ]
};

export function storyRosters(pool={}){
  return Object.fromEntries(Object.entries(cards).map(([team,rows])=>{
    const yearEnd=2016,yearStart=yearEnd-1;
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

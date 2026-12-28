/** Fictional campaign vignettes in a fighting-game style. Real player
 * relationships are used only as context, never presented as actual quotes. */
export const LEGEND_CORE_COST=8;
export const starterTier=p=>Boolean(p?.categories?.includes('nba75')||(p?.valueScore??0)>=3);
const entry=(title,theme,rivals=[],allies=[])=>({title,theme,rivals,allies});
export const LEGEND_STORIES={
 Jordan:entry('飞人归来','以攻守统治力证明：任何时代都挡不住这次征途。',['Magic','Bird','Isiah Thomas','Clyde Drexler','Kobe'],['Pippen','Dennis Rodman','horace_grant','toni_kukoc','ron_harper','steve_kerr','Bill Cartwright']),
 Kareem:entry('天勾传承','让最简单却难以封盖的动作跨越时代。',['Wilt','Russell','Hakeem','Moses Malone','Shaq'],['Magic','Oscar','James Worthy','Byron Scott','A.C. Green']),
 LeBron:entry('王者远征','带领一群跨时代的队友，挑战每一支王朝。',['Curry','Duncan','Kawhi','Durant','Jordan'],['Dwyane Wade','chris_bosh','kyrie_irving','Love','AD','jr_smith','tristan_thompson','shane_battier','Kevin Love']),
 Magic:entry('Showtime复兴','让球永远比防守先一步到达，每个队友都能发光。',['Bird','Jordan','Isiah Thomas'],['Kareem','James Worthy','Byron Scott','A.C. Green','Michael Cooper']),
 Russell:entry('指环王的防线','不追逐个人得分，带球队守住每一个胜利。',['Wilt','Oscar','Jerry West','Elgin Baylor'],['Bob Cousy','John Havlicek','Sam Jones','Tom Heinsohn','K.C. Jones']),
 Wilt:entry('百分先生的挑战','把身高、体力和统治力变成团队胜利。',['Russell','Kareem','Jerry Lucas','Nate Thurmond'],['West','Elgin Baylor','Hal Greer','Billy Cunningham','Gail Goodrich']),
 Bird:entry('大鸟的冷静','在外线、低位和传球之间找到最准确的答案。',['Magic','Jordan','Dr J','Isiah Thomas'],['Kevin McHale','Robert Parish','Bill Walton','dennis_johnson','danny_ainge','scott_wedman']),
 Curry:entry('三分革命','用投射和无球跑位改变传统篮球的战场。',['LeBron','Kyrie Irving','Harden','Chris Paul','Durant'],['Klay','draymond_green','Durant','andre_iguodala','andrew_wiggins','kevon_looney','shaun_livingston']),
 Duncan:entry('石佛的征途','用基本功、团队和冷静对抗每个时代的巨星。',['Shaq','Kobe','Garnett','Dirk','LeBron'],['Robinson','tony_parker','manu_ginobili','Kawhi','bruce_bowen','danny_green','tiago_splitter']),
 Shaq:entry('鲨鱼出没','迫使所有对手重新思考怎样保护禁区。',['Hakeem','Robinson','Duncan','Wilt'],['Kobe','Dwyane Wade','Penny Hardaway','penny_hardaway','rick_fox','derek_fisher','horace_grant']),
 Jokic:entry('中锋指挥家','以五号位组织进攻，让所有人参与奇妙的传球。',['AD','joel_embiid','Giannis','Duncan'],['jamal_murray','aaron_gordon','michael_porter_jr','kentavious_caldwell_pope','bruce_brown']),
 Durant:entry('无法干扰的投篮','在重重防守下，用身高与技术找到最好的得分选择。',['LeBron','Curry','Kawhi','Kobe'],['Russell Westbrook','Harden','Curry','Klay','draymond_green','kyrie_irving']),
 Hakeem:entry('大梦的脚步','用低位脚步、护筐和耐心拆解所有内线对抗。',['Shaq','Robinson','Ewing','Patrick Ewing','Wilt'],['Clyde Drexler','kenny_smith','robert_horry','sam_cassell','mario_elie','otis_thorpe']),
 Kobe:entry('曼巴试炼','在困难中磨练出手选择，不怕任何顶级防守。',['Jordan','Duncan','Garnett','Shaq','LeBron'],['Shaq','pau_gasol','lamar_odom','derek_fisher','rick_fox','horace_grant']),
 Oscar:entry('全能后卫的证明','用组织、得分和篮板挑战所有时代的控球手。',['West','Russell','Wilt','Magic'],['Kareem','Bob Boozer','Jack Twyman']),
 'Dr J':entry('空中传奇','让空切与篮下终结重新成为球场焦点。',['Bird','Magic','Kareem'],['Moses Malone','Maurice Cheeks','Bobby Jones']),
 Garnett:entry('狼王不退','把激情和全能防守带给整个阵容。',['Duncan','Dirk','Kobe','Shaq'],['Paul Pierce','Ray Allen','rajon_rondo','kendrick_perkins','sam_cassell']),
 luka_doncic:entry('魔法节奏','用变速、挡拆和视野掌握每个回合。',['Curry','LeBron','Jokic','shai_gilgeous_alexander'],['kyrie_irving','jalen_brunson','kristaps_porzingis','LeBron']),
 Malone:entry('邮差的使命','用持久对抗、挡拆和扎实终结兑现每场进攻。',['Jordan','Barkley','Charles Barkley','Duncan'],['John Stockton','jeff_hornacek','bryon_russell','greg_ostertag','Kobe','Shaq']),
 Robinson:entry('海军上将','以防守和速度带领内线，面对新旧时代的巨人。',['Hakeem','Shaq','Ewing','Duncan'],['Duncan','avery_johnson','sean_elliott','Mario Elie','mario_elie']),
 shai_gilgeous_alexander:entry('节奏刺客','用节奏变化和中距离拆开最坚固的外线防守。',['luka_doncic','edwards','anthony_edwards','Jokic'],['chet_holmgren','jalen_williams','alex_caruso','luguentz_dort','isaiah_hartenstein','cason_wallace']),
 'Charles Barkley':entry('空中飞猪','用篮板和爆发力挑战更高大的对手。',['Jordan','Malone','Hakeem','Pippen'],['Kevin Johnson','kevin_johnson','Hakeem','Pippen','Moses Malone','Dr J']),
 'Moses Malone':entry('永不放弃的篮板','每次投丢都是下一次进攻的机会。',['Kareem','Bird','Magic','Wilt'],['Dr J','Charles Barkley','Maurice Cheeks']),
 Dirk:entry('金鸡独立','以空间和高难度投篮打破身材与时代的限制。',['Duncan','Garnett','LeBron','Kobe'],['Jason Kidd','Jason Terry','Jason Kidd','steve_nash','Steve Nash','Tyson Chandler']),
 Giannis:entry('希腊怪兽','用转换、冲筐与防守压迫改变比赛。',['LeBron','Kawhi','Jokic','AD'],['khris_middleton','jrue_holiday','brook_lopez','Damian Lillard','eric_bledsoe']),
 'Dwyane Wade':entry('闪电回归','用速度和攻守转换创造决定性的回合。',['Kobe','Jordan','Dirk','LeBron'],['Shaq','LeBron','chris_bosh','shane_battier','Mario Chalmers','mario_chalmers']),
 'Chris Paul':entry('控场大师','用节奏和组织让复杂的进攻变得更简单。',['Curry','Deron Williams','Russell Westbrook','John Stockton'],['Harden','Blake Griffin','blake_griffin','devin_booker','Curry','draymond_green','Klay','deandre_jordan']),
 Kawhi:entry('安静的终结者','不靠喧嚣，以高质量攻防完成艰难任务。',['LeBron','Durant','Curry','Kobe'],['Duncan','tony_parker','manu_ginobili','kyle_lowry','marc_gasol','PG13','fred_vanvleet','Harden']),
 AD:entry('禁区守护者','既护筐又能改变进攻空间，寻找团队最需要的位置。',['Giannis','Jokic','Shaq','Duncan'],['LeBron','jrue_holiday','DeMarcus Cousins','rondo','rajon_rondo','dwight_howard']),
 'Allen Iverson':entry('答案还在','面对高大的对手，用速度和意志创造新的可能。',['Kobe','Jordan','Shaq','Duncan'],['Carmelo Anthony','dikembe_mutombo','Chris Webber','chris_webber']),
 dwight_howard:entry('超人的禁区','以篮板、弹跳和护筐重建防线。',['Shaq','Yao Ming','yao_ming','Duncan'],['Kobe','Harden','LeBron','AD','Steve Nash','pau_gasol']),
 Harden:entry('大胡子的节奏','用挡拆、节奏和投篮选择让防守左右为难。',['Curry','Klay','Durant','Chris Paul'],['Durant','Russell Westbrook','Chris Paul','dwight_howard','Kyrie Irving','kyrie_irving','joel_embiid','Kawhi','PG13']),
};
export const storyProfile=p=>LEGEND_STORIES[p?.n]??entry('传奇之路','在不同年代的挑战中发挥自己的篮球特点。');
const name=p=>p?.cn??p?.name??p?.fullName??p?.n??'核心';
const ident=p=>p?.canonicalId??p?.n;
export function formerTeammates(core,pool){return [...new Set(storyProfile(core).allies.map(id=>pool[id]?.n).filter(id=>id&&ident(pool[id])!==ident(core)))];}
export function legendChapter({core,pool,opponent,round,last,terminal=false,won=false}){
 if(!core)return null;
 const profile=storyProfile(core),rivals=new Set(profile.rivals.map(id=>ident(pool[id])).filter(Boolean)),allies=new Set(formerTeammates(core,pool).map(id=>ident(pool[id]))),players=opponent?.players??[];
 const old=players.find(p=>allies.has(ident(p))),rival=players.find(p=>rivals.has(ident(p))),same=players.find(p=>ident(p)===ident(core));
 const stage=round===1?'序章 · 热身赛':terminal?(won?'终章 · 传奇已成':'终章 · 尚未结束'):'第 '+round+' 章';
 const encounter=same?'遇到属于另一个时代的自己，谁能证明自己的道路？':rival?'强敌 '+name(rival)+' 站在对面，新的历史只能由场上表现写下。':old?'曾经并肩作战的 '+name(old)+' 成了对手，熟悉的搭档现在必须互相破解。':opponent?.kind==='boss'?'面对 '+opponent.name+'，这一章需要破解完整的冠军体系。':opponent?'迎战 '+opponent.name+'，寻找对手防守中的真实机会。':'新的征途即将开启。';
 const transition=last?last.result?.winner===0?'上一战拿下胜利，但挑战仍在继续。':'上一战失利，这次需要重新找到答案。':'';
 return {key:'chapter-'+round,stage,title:profile.title,core:name(core),theme:profile.theme,text:[transition,encounter].filter(Boolean).join(''),fiction:true,options:[
  {id:'respect',label:'致敬对手',directive:null,line:'尊重对手，用篮球说话。'},
  {id:'challenge',label:'迎接挑战',directive:'adaptive',line:'找出战术机会，主动应变。'},
  {id:'solidarity',label:'相信球队',directive:'morale',line:'保持团结，稳定比赛心态。'}
 ]};
}

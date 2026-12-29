// Browser/Worker-safe league data. Seasons are identified by their ending year.
import {careerRoster,careerRivals} from './career-rosters.mjs';

function conferences(year){
  const east={ATL:'老鹰',BOS:'凯尔特人',CHI:'公牛',CLE:'骑士',DET:'活塞',IND:'步行者',
    MIA:'热火',MIL:'雄鹿',NYK:'尼克斯',ORL:'魔术',PHI:'76人',TOR:'猛龙',WAS:'奇才'};
  const west={DAL:year<2018?'小牛':'独行侠',DEN:'掘金',GSW:'勇士',HOU:'火箭',LAC:'快船',
    LAL:'湖人',MEM:'灰熊',MIN:'森林狼',PHX:'太阳',POR:'开拓者',SAC:'国王',SAS:'马刺',UTA:'爵士'};
  if(year<=2012)east.NJN='新泽西篮网';
  else east.BKN='篮网';
  if(year<=2008)west.SEA='超音速';
  else west.OKC='雷霆';
  if(year===2004)east.NOH='新奥尔良黄蜂';
  else{
    east.CHA=year<=2014?'山猫':'黄蜂';
    if(year===2006||year===2007)west.NOK='新奥尔良/俄城黄蜂';
    else if(year<=2013)west.NOH='新奥尔良黄蜂';
    else west.NOP='鹈鹕';
  }
  return {names:{...east,...west},east:Object.keys(east),west:Object.keys(west)};
}

// Each club has its own stream. Adding real cards to one roster cannot
// change the other clubs or consume the competition's own random numbers.
function generator(seed,year,code){
  let state=(seed^Math.imul(year,0x9e3779b9))>>>0;
  for(const ch of code)state=Math.imul(state^ch.charCodeAt(0),16777619)>>>0;
  return (lo,hi)=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return lo+Math.floor(state/4294967296*(hi-lo+1));
  };
}

const given='埃里克 阿隆 达米安 迈尔斯 埃文 特雷 马库斯 安德烈 特伦斯 迪伦 马利克 杰伦 卡梅伦 里奥 阿伦 道格 丹尼斯 布莱斯 奥斯汀 弗林 卡尔 泰瑞 科林 杰克 凯恩 罗兰 马丁 戴文 贾里德 德里克 贾斯汀 雷蒙'.split(' ');
const family='布莱尔 卡德尔 莫林 德莱顿 埃弗利 帕克斯 诺里斯 梅森 格里芬 加纳 凯恩 洛克伍德 格兰特 艾弗森 波特曼 贝内特 鲍恩 韦斯顿 特纳 威尔逊 佩奇 斯通 柯林斯 康威 雷诺兹 福特 罗威尔 摩尔 莱特 哈珀 贝克 林奇'.split(' ');
// For each position choose one of two complementary archetypes.
// role, r, d, w, pass, handle, rebound, foul drawing, FT percentage
const styles=[
  ['organizer',[77,77,79,44],[76,52,42,79],[33,29,36,2],89,87,55,67,81],
  ['creator',[85,82,82,50],[70,50,40,72],[43,26,29,2],78,90,59,80,83],
  ['shooter',[74,80,90,50],[72,62,53,74],[22,24,52,2],67,75,58,59,86],
  ['slasher',[88,78,72,63],[81,67,58,83],[53,24,18,5],74,83,65,82,75],
  ['wing',[82,78,81,68],[79,73,68,79],[39,24,29,8],75,78,72,73,78],
  ['stopper',[76,69,80,61],[90,81,72,89],[36,17,40,7],66,67,74,62,73],
  ['stretch',[78,81,86,73],[69,76,73,73],[27,22,40,11],73,70,79,67,80],
  ['post',[84,74,53,87],[67,83,80,76],[38,19,5,38],71,64,87,79,73],
  ['roller',[90,49,18,66],[65,85,88,73],[81,3,0,16],55,50,91,74,61],
  ['pivot',[83,76,46,85],[58,81,81,71],[42,22,2,34],78,64,84,75,75]
];

function fillRoster(year,code,seed,clubIndex,roster){
  const random=generator(seed,year,code);
  const choice=Array.from({length:5},()=>random(0,1));
  const level=random(-6,5),leader=random(0,4);
  const rating=(v,boost)=>Math.min(99,Math.max(10,v+boost+random(-4,4)));
  for(let i=0;i<10;i++){
    const slot=i%5,backup=i>=5;
    const [role,finish,defense,mix,pass,handle,reb,draw,ft]=styles[2*slot+(backup?1-choice[slot]:choice[slot])];
    const boost=level+(backup?-5:i===leader?6:0)+random(-2,2);
    // An odd stride permutes the 32 x 32 name combinations without collisions.
    const key=(Math.imul(clubIndex*10+i,2*(seed&511)+1)+year*31+(seed>>>9))&1023;
    const cn=given[key%32]+'·'+family[key>>>5];
    const n='fictional_'+year+'_'+code+'_'+i;
    const w=[...mix];
    if(w[2]>=15){
      const shift=Math.round((year-2015)*.6);
      w[1]-=shift;w[2]+=shift;
    }
    const player={
      n,canonicalId:n,cn,fullName:cn,fictional:true,team:code,number:[3,7,11,21,33,2,12,15,24,40][i],
      season:(year-1)+'–'+String(year).slice(-2),yearStart:year-1,yearEnd:year,
      pos:[slot],r:finish.map(v=>rating(v,boost)),d:defense.map(v=>rating(v,boost)),w,
      pass:rating(pass,boost),handle:rating(handle,boost),reb:rating(reb,boost),
      draw:rating(draw,boost),ft:rating(ft,0)/100,stam:rating(backup?80:89,0),recovery:rating(76,0),
      valueScore:Math.max(.5,Math.round(5+boost*.5)/2),
      profile:{role,context:'生涯模式虚构球员'},ratingBasis:'虚构阵容，能力为游戏估计'
    };
    if(i>=roster.length)roster.push(player);
  }
  return roster;
}

export function seasonLeague(deck,yearEnd,seed=1){
  if(!Number.isInteger(yearEnd)||yearEnd<2004||yearEnd>2026)throw new RangeError('不支持的生涯赛季');
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('生涯阵容种子须为无符号32位整数');
  const league=conferences(yearEnd),teams={};
  const supplied=deck?.teams?.[yearEnd];
  const known=new Set(['CLE','MIA','LAL',...careerRivals(yearEnd)]);
  for(const [i,code] of Object.keys(league.names).entries()){
    // Early career decks may omit clubs that are not yet offered to the user.
    const source=supplied?.[code]??(known.has(code)?careerRoster({},code,yearEnd):[]);
    const roster=structuredClone(source.filter(p=>p.n!=='LeBron'&&p.canonicalId!=='lebron_james'));
    teams[code]=roster.length>=8?roster:fillRoster(yearEnd,code,seed,i,roster);
  }
  return {...league,teams};
}

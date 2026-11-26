export const RODS = [
  {level:0,name:'Cần Gỗ',minCoins:0,color:'#b59a62',probabilities:[70,27,2.9,.1]},
  {level:1,name:'Cần Trúc',minCoins:10,color:'#82bf80',probabilities:[64,30,5.8,.2]},
  {level:2,name:'Cần Sắt',minCoins:50,color:'#bdd4de',probabilities:[57,34,8.6,.4]},
  {level:3,name:'Cần Carbon',minCoins:200,color:'#88b9ff',probabilities:[49,37,13.3,.7]},
  {level:4,name:'Cần Hoàng Kim',minCoins:800,color:'#ffd56a',probabilities:[42,39,18,1]},
  {level:5,name:'Cần Long Vương',minCoins:2500,color:'#c2a0ff',probabilities:[34,42,22.5,1.5]},
];
export const FISH = [
  {id:'ro',name:'Cá rô đồng',species:'Anabas testudineus',rarity:0,minKg:.05,maxKg:.35,maxCm:25},
  {id:'diec',name:'Cá diếc',species:'Carassius auratus',rarity:0,minKg:.08,maxKg:.45,maxCm:28},
  {id:'tre-con',name:'Cá trê vàng',species:'Clarias macrocephalus',rarity:0,minKg:.15,maxKg:.8,maxCm:45},
  {id:'long-tong',name:'Cá lòng tong',species:'Rasbora sp.',rarity:0,minKg:.01,maxKg:.06,maxCm:13},
  {id:'me-con',name:'Cá mè trắng con',species:'Hypophthalmichthys molitrix',rarity:0,minKg:.2,maxKg:1.2,maxCm:45},
  {id:'chep',name:'Cá chép',species:'Cyprinus carpio',rarity:1,minKg:.5,maxKg:3.5,maxCm:60},
  {id:'loc',name:'Cá lóc',species:'Channa striata',rarity:1,minKg:.5,maxKg:3,maxCm:65},
  {id:'tram',name:'Cá trắm cỏ',species:'Ctenopharyngodon idella',rarity:1,minKg:.8,maxKg:5,maxCm:80},
  {id:'tre',name:'Cá trê lai',species:'Clarias hybrid',rarity:1,minKg:.6,maxKg:3,maxCm:70},
  {id:'me',name:'Cá mè trắng',species:'Hypophthalmichthys molitrix',rarity:1,minKg:1,maxKg:6,maxCm:80},
  {id:'tra-lon',name:'Cá tra',species:'Pangasianodon hypophthalmus',rarity:2,minKg:6,maxKg:18,maxCm:110},
  {id:'chep-vang',name:'Cá chép lớn',species:'Cyprinus carpio',rarity:2,minKg:4,maxKg:12,maxCm:90},
  {id:'ho',name:'Cá hô',species:'Catlocarpio siamensis',rarity:2,minKg:12,maxKg:40,maxCm:150},
  {id:'lang',name:'Cá lăng đuôi đỏ',species:'Hemibagrus wyckioides',rarity:2,minKg:5,maxKg:20,maxCm:100},
  {id:'tram-den',name:'Cá trắm đen',species:'Mylopharyngodon piceus',rarity:2,minKg:8,maxKg:25,maxCm:130},
  {id:'vua-song',name:'Cá tra dầu',species:'Pangasianodon gigas',rarity:3,minKg:60,maxKg:150,maxCm:260},
  {id:'rong-vang',name:'Cá hô khổng lồ',species:'Catlocarpio siamensis',rarity:3,minKg:45,maxKg:100,maxCm:220},
  {id:'thuy-quai',name:'Cá lăng đuôi đỏ lớn',species:'Hemibagrus wyckioides',rarity:3,minKg:25,maxKg:50,maxCm:130},
  {id:'ngan-long',name:'Cá trắm đen lớn',species:'Mylopharyngodon piceus',rarity:3,minKg:26,maxKg:35,maxCm:160},
  {id:'long-vuong',name:'Cá vồ cờ',species:'Pangasius sanitwongsei',rarity:3,minKg:50,maxKg:120,maxCm:250},
];
export const RARITY_NAMES = ['Cá nhỏ','Cá vừa','Cá lớn','Cá khủng'];
export const BAIT_TYPES=[
  {id:'basic',name:'Mồi thường',minCoins:1,weights:[1,1,1,1]},
  {id:'fragrant',name:'Mồi thơm',minCoins:10,weights:[.8,1,1.4,1.6]},
  {id:'premium',name:'Mồi cao cấp',minCoins:100,weights:[.55,.85,1.8,2.5]},
  {id:'legendary',name:'Mồi Long Vương',minCoins:1000,weights:[.25,.6,2.5,4]},
];
export const baitFor=unitCoins=>BAIT_TYPES.findLast(b=>b.minCoins<=unitCoins)||BAIT_TYPES[0];
export function baitProbabilities(rodLevel,baitId='basic',style='balanced'){
  const rod=RODS[clamp(Math.trunc(rodLevel)||0,0,5)],bait=BAIT_TYPES.find(b=>b.id===baitId)||BAIT_TYPES[0];
  const styleWeights=style==='fast'?[1.4,1,.55,.3]:style==='big'?[.65,.9,1.5,1.7]:[1,1,1,1];
  const values=rod.probabilities.map((p,i)=>p*bait.weights[i]*styleWeights[i]),total=values.reduce((a,b)=>a+b,0);
  return values.map(v=>100*v/total);
}
export const DEFAULT_SETTINGS = Object.freeze({biteMinSeconds:24,biteMaxSeconds:54,fightSeconds:8,baseCatchChance:78,assistMax:20,hinderMax:10,findCooldownSeconds:90,autoCamera:true,showGiftBoard:true,showGuide:true,showNames:true,cameraSpeed:1,quality:'medium',demoAuto:true,voiceEnabled:true,voiceName:'vi-VN-NamMinhNeural',voiceRate:1,voiceVolume:.85,voiceCooldownSeconds:5,breakRiskMultiplier:1,repairSeconds:12,likeGoal:1000,likeMaxBonus:10,spotlightChance:.55});
export const DEFAULT_GIFT_IDS = ['rose','finger-heart','rosa'];
export const TOP_BONUSES = [8,5,3];
export const OUTFITS=[
  {name:'Áo vải ven sông',color:'#92b7b2',trim:'#e8dcb9'},
  {name:'Đồ câu xanh rêu',color:'#63a46f',trim:'#d5d49b'},
  {name:'Áo cần thủ ngọc lam',color:'#4bb9c0',trim:'#c6e5df'},
  {name:'Đồ thám hiểm lam',color:'#5179b9',trim:'#8cd9ee'},
  {name:'Áo choàng Hoàng Kim',color:'#e1b849',trim:'#fff1b7'},
  {name:'Áo choàng Long Vương',color:'#aa73ce',trim:'#e7c8ff'},
];
export const upgradePoints=p=>Math.max(0,Number(p.coins)||0)+Math.max(0,Number(p.activityPoints)||0);
export const rodForPlayer=p=>rodFor(upgradePoints(p));
export function fishingTempo(level,baitId='basic',style='balanced'){
  const rod=[1,.94,.88,.82,.76,.68][clamp(Math.trunc(level)||0,0,5)],bait={basic:1,fragrant:.95,premium:.88,legendary:.8}[baitId]||1;
  return rod*bait*(style==='fast'?.75:style==='big'?1.12:1);
}
export function topSeatBonus(player,players){
  if(!player||player.kg<=0)return {rank:0,bonus:0};
  let ahead=0;
  for(const other of players){if(other.id===player.id||other.active===false)continue;if(other.kg>player.kg||other.kg===player.kg&&(other.best>player.best||other.best===player.best&&other.seat<player.seat))ahead++;}
  return ahead<3?{rank:ahead+1,bonus:TOP_BONUSES[ahead]}:{rank:0,bonus:0};
}
export const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/\s+/g,' ').trim();
export const rodFor = coins => RODS.findLast(r => r.minCoins <= Math.max(0,Number(coins)||0)) || RODS[0];
export const clamp = (v,min,max) => Math.min(max,Math.max(min,v));
export function cleanText(value,max=60){return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);}
export function sanitizeSettings(input={},previous=DEFAULT_SETTINGS){
  if(!input||typeof input!=='object'||Array.isArray(input))input={};
  if(!previous||typeof previous!=='object'||Array.isArray(previous))previous=DEFAULT_SETTINGS;
  const out={...DEFAULT_SETTINGS,...previous};
  const ranges={biteMinSeconds:[12,120],biteMaxSeconds:[12,180],fightSeconds:[5,15],baseCatchChance:[30,95],assistMax:[0,30],hinderMax:[0,25],findCooldownSeconds:[10,600],cameraSpeed:[.3,2],voiceRate:[.6,1.5],voiceVolume:[0,1],voiceCooldownSeconds:[2,30],breakRiskMultiplier:[0,3],repairSeconds:[3,60],likeGoal:[100,100000],likeMaxBonus:[0,20],spotlightChance:[0,1]};
  for(const [key,[min,max]] of Object.entries(ranges)) if(Object.hasOwn(input,key)&&typeof input[key]==='number'&&Number.isFinite(input[key]))out[key]=clamp(input[key],min,max);
  for(const key of ['autoCamera','showGiftBoard','showGuide','showNames','demoAuto','voiceEnabled'])if(typeof input[key]==='boolean')out[key]=input[key];
  if(['vi-VN-NamMinhNeural','vi-VN-HoaiMyNeural'].includes(input.voiceName))out.voiceName=input.voiceName;
  if(['low','medium','high'].includes(input.quality))out.quality=input.quality;
  out.biteMaxSeconds=Math.max(out.biteMinSeconds,out.biteMaxSeconds);
  return out;
}

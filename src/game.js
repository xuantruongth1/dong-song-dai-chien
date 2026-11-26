import {RODS,FISH,BAIT_TYPES,baitFor,baitProbabilities,DEFAULT_SETTINGS,DEFAULT_GIFT_IDS,rodFor,fold,clamp,cleanText,sanitizeSettings,topSeatBonus,upgradePoints,rodForPlayer,fishingTempo,OUTFITS} from '../shared/rules.js';
import {createCameraDirector} from './camera-director.js';

const DEMO_NAMES=['Minh','Lan','Nam','Hùng','Thảo My','Tuấn','Linh','Quang','Bảo Ngọc','Hải','Long','Phúc','An Nhiên','Đạt','Trang','Hà','Kiên','Ngọc','Dương','Sơn','Kim Chi','Gia Huy','Trúc Lâm','Mai'];
const round=v=>Math.round(v*100)/100;
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f]/.test(v);

/** All fishing, gift accounting and voting live here. Browser clients only render snapshots. */
export function createGame({catalog=[],now=Date.now,random=Math.random,onEvent=()=>{},saved={},mode='idle'}={}){
  let settings=sanitizeSettings(saved.settings);
  const catalogById=new Map(catalog.map(g=>[g.id,g]));
  const catalogByTikTok=new Map(catalog.map(g=>[String(g.tiktokGiftId),g]));
  const cheapGift=id=>{const g=catalogById.get(id);return g&&g.coins>0&&g.coins<=10;};
  let boardIds=Array.isArray(saved.giftBoard)?saved.giftBoard.filter(cheapGift).slice(0,12):DEFAULT_GIFT_IDS.filter(cheapGift);
  if(!boardIds.length)boardIds=catalog.filter(g=>cheapGift(g.id)).slice(0,5).map(g=>g.id);
  let livePlayers=new Map(),demoPlayers=new Map();
  let currentMode='idle',encounter=null,result=null,camera={mode:'tour',playerId:null,until:0};
  let live={state:'idle',provider:null,username:'',message:''};
  let likes=Number(saved.likes)||0,liveLikes=Number(saved.likes)||0,demoLikes=0,likeSamples=[],seq=0,lastSpotlightAt=0,lastDemoVoteAt=0;
  let notices=[],recentCatches=[],seen=new Map(),combos=new Map(),lastEventAt=0,dirty=false;
  const director=createCameraDirector({now});
  const emit=(kind,data={})=>{if(kind==='join'&&(!String(data.playerId).startsWith('demo:')||String(data.playerId).startsWith('demo:new:')))director.join(data.playerId);onEvent({kind,at:now(),...data});};
  const notice=(text,playerId)=>{const item={id:`n${++seq}`,text:cleanText(text,180),at:now(),...(playerId?{playerId}:{})};notices.push(item);notices=notices.slice(-8);emit('notice',item);return item;};
  const records=()=>currentMode==='demo'?demoPlayers:livePlayers;
  const bestBait=p=>[...BAIT_TYPES].reverse().find(b=>(p?.baits?.[b.id]||0)>0)?.id||'basic';
  const delay=(p,bait=bestBait(p))=>1000*Math.max(7, (settings.biteMinSeconds+random()*(settings.biteMaxSeconds-settings.biteMinSeconds))*fishingTempo(p?rodForPlayer(p).level:0,bait,p?.style));
  const active=p=>p.lastActiveAt>0&&now()-p.lastActiveAt<=300000;
  const podium=p=>topSeatBonus(p,[...records().values()].filter(active));
  const decorate=(p,competitors)=>{const rod=rodForPlayer(p),top=topSeatBonus(p,competitors);return {...p,baits:{...p.baits},collection:[...p.collection],topRank:top.rank,topBonus:top.bonus,upgradePoints:upgradePoints(p),outfitName:OUTFITS[rod.level].name,outfitLevel:rod.level,rodLevel:rod.level,rodName:rod.name,active:active(p),lastFindAt:undefined};};
  const inventory=raw=>Object.fromEntries(BAIT_TYPES.map(b=>[b.id,clamp(Math.trunc(Number(raw?.[b.id])||0),0,1e9)]));
  function consumeBait(p){const bait=[...BAIT_TYPES].reverse().find(b=>(p.baits?.[b.id]||0)>0)||BAIT_TYPES[0];if(p.baits[bait.id]>0)p.baits[bait.id]--;dirty=true;return {id:bait.id,name:bait.name};}
  function roomBoost(){likeSamples=likeSamples.filter(s=>now()-s.at<60000);const likes60s=likeSamples.reduce((sum,s)=>sum+s.n,0);return {likes60s,bonus:round(Math.min(1,likes60s/settings.likeGoal)*settings.likeMaxBonus),goal:settings.likeGoal,windowSeconds:60};}

  // Persist only a bounded, validated live-player record; never merge a demo account into it.
  for(const raw of (Array.isArray(saved.players)?saved.players:[]).slice(0,20000)){
    if(!validId(raw?.id)||raw.id.startsWith('demo:'))continue;
    livePlayers.set(raw.id,{id:raw.id,name:cleanText(raw.name)||'Cần thủ',avatar:/^https:\/\//.test(raw.avatar||'')?String(raw.avatar).slice(0,700):'',seat:clamp(Number(raw.seat)||0,0,399),coins:clamp(Number(raw.coins)||0,0,1e12),activityPoints:clamp(Number(raw.activityPoints)||0,0,1e9),style:['fast','big'].includes(raw.style)?raw.style:'balanced',likeRemainder:0,likeWindowAt:0,likeWindowPoints:0,kg:clamp(Number(raw.kg)||0,0,1e12),count:clamp(Math.trunc(Number(raw.count)||0),0,1e9),best:clamp(Number(raw.best)||0,0,1e6),baits:inventory(raw.baits),brokenUntil:0,lastActiveAt:0,nextBiteAt:now()+delay(),lastSpotlightAt:0,lastFindAt:0,collection:Array.isArray(raw.collection)?raw.collection.filter(id=>FISH.some(f=>f.id===id)).slice(0,20):[]});
  }
  function assignSeat(player,map){
    const used=new Set([...map.values()].filter(p=>p.id!==player.id&&active(p)).map(p=>p.seat));
    if(!Number.isInteger(player.seat)||used.has(player.seat))player.seat=Array.from({length:400},(_,i)=>i).find(i=>!used.has(i))??null;
  }
  function ensurePlayer(user,{join=false}={}){
    if(!user||!validId(user.id))return null;
    if(currentMode!=='demo'&&user.id.startsWith('demo:'))return null;
    const map=records();let p=map.get(user.id);
    if(!p){
      if(!join)return null;
      if(map.size>=20000){notice('Đã đạt giới hạn dữ liệu cần thủ. Hãy lưu trữ phiên cũ.');return null;}
      p={id:user.id,name:cleanText(user.name)||'Cần thủ',avatar:'',seat:null,coins:0,activityPoints:0,style:'balanced',likeRemainder:0,likeWindowAt:0,likeWindowPoints:0,kg:0,count:0,best:0,baits:inventory(),brokenUntil:0,lastActiveAt:now(),nextBiteAt:now()+4500+random()*8000,lastSpotlightAt:0,lastFindAt:0,collection:[]};
      assignSeat(p,map);map.set(p.id,p);emit('join',{playerId:p.id,playerName:p.name});
      notice(`${p.name} đã ra câu!`,p.id);
    }
    if(user.name)p.name=cleanText(user.name)||p.name;
    if(/^https:\/\//.test(user.avatar||''))p.avatar=String(user.avatar).slice(0,700);
    if(!active(p)||p.seat===null){assignSeat(p,map);p.nextBiteAt=now()+2000+random()*10000;}
    p.lastActiveAt=now();dirty=true;return p;
  }
  function seed(count=24){
    if(currentMode!=='demo')throw new Error('Chỉ thêm người thử trong chế độ DEMO.');
    const total=clamp(Math.round(Number(count)||24),1,400);
    const tiers=[2500,900,400,220,65,12,0,0,50,15,200,0,0,10,0,0,0,0,0,0,0,0,0,0];
    for(let i=0;i<total;i++){
      const p=ensurePlayer({id:`demo:${i}`,name:DEMO_NAMES[i%DEMO_NAMES.length]+(i>=24?` ${Math.floor(i/24)+1}`:'')},{join:true});
      if(p&&p.count===0&&p.coins===0){p.coins=tiers[i]??0;p.kg=round(Math.max(0,128-i*4.2));p.count=Math.max(0,25-i);p.best=Math.max(0,42-i*.8);p.collection=['ro','chep'];p.baits=inventory({basic:5,fragrant:i<12?3:0,premium:i<5?2:0,legendary:i===0?1:0});}
      if(p)p.nextBiteAt=now()+1500+i*850+random()*2000;
    }
    notice(`Đã thêm ${total} cần thủ thử nghiệm. Thành tích DEMO được tách riêng.`);
  }
  function clearScene(){director.reset();encounter=null;result=null;recentCatches=[];camera={mode:'tour',playerId:null,until:0};lastSpotlightAt=now();seen.clear();combos.clear();likeSamples=[];}
  function setMode(value,{seedCount=24}={}){
    if(!['demo','live','idle'].includes(value))throw new Error('Chế độ không hợp lệ.');
    if(value===currentMode)return;
    if(currentMode==='live')liveLikes=likes;else if(currentMode==='demo')demoLikes=likes;
    currentMode=value;likes=value==='demo'?demoLikes:liveLikes;clearScene();
    if(value==='demo'&&!demoPlayers.size)seed(seedCount);
    if(value!=='demo')for(const p of livePlayers.values()){p.lastActiveAt=0;p.nextBiteAt=now()+delay(p);}
    dirty=true;
  }
  function chooseFish(rodLevel,rarityOverride,baitId='basic',style='balanced'){
    let rarity=rarityOverride;
    if(!Number.isInteger(rarity)||rarity<0||rarity>3){
      let roll=random()*100;rarity=3;
      const probabilities=baitProbabilities(rodLevel,baitId,style);
      for(let i=0;i<4;i++){roll-=probabilities[i];if(roll<0){rarity=i;break;}}
    }
    const pool=FISH.filter(f=>f.rarity===rarity);const fish=pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
    const weightRoll=random()**2.1,kg=round(fish.minKg+weightRoll*(fish.maxKg-fish.minKg));
    return {...fish,kg,lengthCm:Math.round(fish.maxCm*Math.cbrt(kg/fish.maxKg))};
  }
  function catchChance(rodLevel,rarity,giat=0,hut=0,topBonus=0){
    const difference=giat-hut;
    const bonus=(difference>=0?settings.assistMax:settings.hinderMax)*difference/(giat+hut+10);
    return round(clamp(settings.baseCatchChance+rodLevel*2-[0,7,17,29][rarity]+bonus+roomBoost().bonus+topBonus,5,95));
  }
  function beginBite(p,rarity,prepared){
    const rodLevel=prepared?.rodLevel??rodForPlayer(p).level,bait=prepared?.bait||consumeBait(p),fish=prepared?.fish||chooseFish(rodLevel,rarity,bait.id,p.style);
    const top=podium(p);
    encounter={id:`f${++seq}`,playerId:p.id,playerName:p.name,fish,bait,topRank:top.rank,topBonus:top.bonus,startedAt:now(),endsAt:now()+Math.max(5,settings.fightSeconds*fishingTempo(rodLevel,bait.id,p.style))*1000,giat:0,hut:0,chance:catchChance(rodLevel,fish.rarity,0,0,top.bonus),rodLevel,voters:new Set()};
    camera={mode:'follow',playerId:p.id,until:encounter.endsAt+4500};p.lastSpotlightAt=now();p.nextBiteAt=now()+delay(p);lastSpotlightAt=now();
    emit('bite',{playerId:p.id,playerName:p.name,fish:encounter.fish,encounterId:encounter.id});
  }
  function activityProgress(p,points){
    if(!p||points<=0)return;
    const before=rodForPlayer(p);p.activityPoints=clamp((p.activityPoints||0)+points,0,1e9);const after=rodForPlayer(p);
    if(after.level>before.level){emit('upgrade',{playerId:p.id,playerName:p.name,rodLevel:after.level,rodName:after.name,outfitName:OUTFITS[after.level].name});notice(`${p.name} lên ${after.name} và nhận ${OUTFITS[after.level].name}!`,p.id);}
    dirty=true;
  }
  function finish(p,fish,rodLevel,{spotlight=false,chance}={}){
    const success=random()*100<(chance??catchChance(rodLevel,fish.rarity,0,0,podium(p).bonus));
    const breakRisk=Math.min(35,[22,16,12,8,5,3][rodLevel]*(fish.rarity>=2?1.5:1)*settings.breakRiskMultiplier);
    const broken=!success&&random()*100<breakRisk;
    const previousRecord=Math.max(0,...[...records().values()].map(player=>player.best));
    const outcome={id:`r${++seq}`,playerId:p.id,playerName:p.name,fish,success,broken,newRecord:success&&fish.kg>previousRecord,at:now(),until:now()+4500};
    if(broken){p.brokenUntil=now()+settings.repairSeconds*1000;p.nextBiteAt=p.brokenUntil+1000;}
    p.lastCatch=outcome;
    if(success){activityProgress(p,[1,2,3,5][fish.rarity]);p.kg=round(p.kg+fish.kg);p.count++;p.best=Math.max(p.best,fish.kg);if(!p.collection.includes(fish.id))p.collection.push(fish.id);recentCatches.push(outcome);recentCatches=recentCatches.slice(-20);notice(`${p.name} đã câu được ${fish.name} · ${fish.kg.toLocaleString('vi-VN')} kg`,p.id);}
    if(spotlight)result=outcome;
    emit(success?'catch':broken?'break':'miss',{...outcome,spotlight});dirty=true;return outcome;
  }
  function forceBite(playerId,rarity){
    if(currentMode!=='demo')throw new Error('Chỉ thử cá trong chế độ DEMO.');
    if(encounter||result)throw new Error('Đang có màn kéo cá. Hãy chờ cảnh hiện tại kết thúc.');
    const p=records().get(playerId)||[...records().values()].find(active);
    if(!p)throw new Error('Chưa có cần thủ để thử.');
    if(p.brokenUntil>now())throw new Error('Cần đang được sửa miễn phí. Hãy đợi sửa xong.');
    const tier=Number.isInteger(rarity)?clamp(rarity,0,3):2;
    if(tier<2){const rodLevel=rodForPlayer(p).level,bait=consumeBait(p);finish(p,chooseFish(rodLevel,tier,bait.id,p.style),rodLevel);p.nextBiteAt=Math.max(p.nextBiteAt,now()+delay(p));return 'Cá nhỏ được kéo tại bến, camera tiếp tục dạo sông.';}
    beginBite(p,tier);return 'Đã mở màn kéo cá lớn thử nghiệm.';
  }
  function find(playerId){
    const p=records().get(playerId);
    if(!p||!active(p))throw new Error('Gõ CÂU để vào bến trước khi gọi camera.');
    if(encounter||result||camera.mode==='follow'&&camera.until>now())throw new Error('Máy quay đang bận. Hãy gọi lại khi camera dạo sông.');
    const wait=Math.ceil((p.lastFindAt+settings.findCooldownSeconds*1000-now())/1000);
    if(p.lastFindAt&&wait>0)throw new Error(`Camera sẽ nhận lại yêu cầu của bạn sau ${wait} giây.`);
    p.lastFindAt=now();camera={mode:'follow',playerId:p.id,until:now()+5500};
    notice(`Đã tìm thấy ${p.name} · ${rodForPlayer(p).name}`,p.id);emit('find',{playerId:p.id,playerName:p.name});return 'Camera đang đến chỗ bạn.';
  }
  function vote(userId,kind){
    if(!encounter||encounter.endsAt<=now()||!validId(userId)||encounter.voters.has(userId))return false;
    encounter.voters.add(userId);encounter[kind]++;
    encounter.chance=catchChance(encounter.rodLevel,encounter.fish.rarity,encounter.giat,encounter.hut,encounter.topBonus);return true;
  }
  function chat(user,text){
    const command=fold(cleanText(text,200));
    const styleCommands={'cau nhanh':'fast','nhanh':'fast','san to':'big','san ca lon':'big','can bang':'balanced'};
    const style=Object.hasOwn(styleCommands,command)?styleCommands[command]:null;
    const p=ensurePlayer(user,{join:style!==null||['cau','cau ca','vao ho','vao song'].includes(command)});
    if(style!==null&&p){p.style=style;p.nextBiteAt=Math.min(p.nextBiteAt,now()+delay(p));dirty=true;notice(`${p.name} chọn ${style==='fast'?'CÂU NHANH · nhiều cá nhỏ, nhịp nhanh':style==='big'?'SĂN TO · tăng cơ hội cá lớn':'CÂN BẰNG'}.`,p.id);return true;}
    if(['cau','cau ca','vao ho','vao song'].includes(command)){if(p)notice(`${p.name} đã nhận ${rodForPlayer(p).name} và vào bến.`,p.id);return Boolean(p);}
    if(command==='keo'||command==='giat'||command==='hut')return vote(user?.id,command==='hut'?'hut':'giat');
    if(command==='tim toi'){try{return find(user?.id);}catch(e){notice(e.message,user?.id);return false;}}
    if(command==='gio ca'&&p){notice(`${p.name}: ${p.count} cá · ${round(p.kg)} kg · kỷ lục ${round(p.best)} kg`,p.id);return true;}
    return false;
  }
  function gift(user,gift){
    const p=ensurePlayer(user,{join:true});if(!p)return false;
    const known=catalogByTikTok.get(String(gift.id));
    const rawCoins=Number(gift.unitCoins);
    // Unknown live gifts may provide their real coin amount. Missing price is never guessed.
    const unitCoins=Number.isFinite(rawCoins)&&rawCoins>0?clamp(rawCoins,0,1e6):known?.coins;
    if(!Number.isFinite(unitCoins)||unitCoins<=0){notice('Quà chưa có số xu xác định; chưa cộng điểm nâng cần.',p.id);return false;}
    const total=clamp(Math.trunc(Number(gift.repeatCount)||1),1,100000);
    let delta=total;
    if(gift.streakable){
      const group=cleanText(gift.groupId,128);
      const key=`${p.id}|${String(gift.id)}|${group}`;
      let previous=combos.get(key);
      if(previous&&now()-previous.at>60000)previous=null;
      if(previous?.ended&&!group&&total<previous.count)previous=null;
      // A distinct final-only single gift is a new streak without a group identifier.
      if(previous?.ended&&!group&&total===1&&previous.count===1)previous=null;
      delta=Math.max(0,total-(previous?.count||0));
      combos.set(key,{count:Math.max(total,previous?.count||0),ended:Boolean(gift.repeatEnd),at:now()});
    }
    if(!delta)return false;
    const before=rodForPlayer(p),amount=unitCoins*delta;p.coins=clamp(p.coins+amount,0,1e12);const after=rodForPlayer(p);
    const bait=baitFor(unitCoins);p.baits[bait.id]=clamp(p.baits[bait.id]+delta,0,1e9);p.nextBiteAt=Math.min(p.nextBiteAt,now()+delay(p));
    emit('gift',{playerId:p.id,playerName:p.name,giftId:known?.id||String(gift.id),giftName:known?.name||cleanText(gift.name),count:delta,coins:amount,rodLevel:after.level,bait:{id:bait.id,name:bait.name},baitCount:delta});
    if(after.level>before.level){notice(`${p.name} vừa nâng lên ${after.name}!`,p.id);emit('upgrade',{playerId:p.id,playerName:p.name,rodLevel:after.level,rodName:after.name,outfitName:OUTFITS[after.level].name});}
    dirty=true;return true;
  }
  function ingest(event,{simulated=false}={}){
    if(!event||typeof event!=='object'||simulated&&currentMode!=='demo'||!simulated&&currentMode!=='live')return false;
    lastEventAt=now();
    const rawId=cleanText(event.eventId,180).replace(/^0$/,'');
    const eventId=rawId?`${event.kind}|${rawId}${event.kind==='gift'?`|${event.gift?.repeatCount||1}|${Boolean(event.gift?.repeatEnd)}`:''}`:'';
    if(eventId){if(seen.has(eventId))return false;seen.set(eventId,now());}
    if(event.kind==='gift')return gift(event.user,event.gift||{});
    if(event.kind==='chat')return chat(event.user,event.text);
    if(event.kind==='member'){ensurePlayer(event.user);return true;}
    if(event.kind==='like'){const n=clamp(Math.trunc(Number(event.likeCount)||1),1,1e6);
      const p=ensurePlayer(event.user,{join:true});
      if(p){if(!p.likeWindowAt||now()-p.likeWindowAt>=60000){p.likeWindowAt=now();p.likeWindowPoints=0;}const total=(p.likeRemainder||0)+n,earned=Math.min(10-(p.likeWindowPoints||0),Math.floor(total/20));p.likeRemainder=total%20;p.likeWindowPoints=(p.likeWindowPoints||0)+earned;activityProgress(p,earned);}
      likes=clamp(likes+n,0,1e12);likeSamples.push({at:now(),n});if(likeSamples.length>5000){const old=likeSamples.splice(0,1000);likeSamples.unshift({at:old[0].at,n:old.reduce((sum,s)=>sum+s.n,0)});}dirty=true;return true;}
    return false;
  }
  function tick(){
    const at=now();
    if(encounter)encounter.chance=catchChance(encounter.rodLevel,encounter.fish.rarity,encounter.giat,encounter.hut,encounter.topBonus);
    if(encounter&&at>=encounter.endsAt){const p=records().get(encounter.playerId);if(p)finish(p,encounter.fish,encounter.rodLevel,{spotlight:true,chance:encounter.chance});encounter=null;}
    if(result&&at>=result.until){result=null;camera={mode:'tour',playerId:null,until:0};lastSpotlightAt=at;}
    if(!encounter&&!result&&camera.until&&at>=camera.until)camera={mode:'tour',playerId:null,until:0};
    const top=[...records().values()].filter(p=>active(p)&&p.kg>0).sort((a,b)=>b.kg-a.kg||b.best-a.best||a.seat-b.seat)[0];
    director.tick({busy:currentMode==='idle'||Boolean(encounter||result)||camera.mode!=='tour'||!settings.autoCamera,topId:top?.id||'',heartBonus:roomBoost().bonus,heartMax:settings.likeMaxBonus});
    if(currentMode==='idle')return;
    for(const p of records().values())if(p.brokenUntil&&p.brokenUntil<=at){p.brokenUntil=0;emit('repair',{playerId:p.id,playerName:p.name,rodLevel:rodForPlayer(p).level});}
    if(currentMode==='demo'){
      for(const p of demoPlayers.values())p.lastActiveAt=at;
      if(settings.demoAuto&&encounter&&at-lastDemoVoteAt>700){lastDemoVoteAt=at;vote(`demo-voter:${Math.floor(at/700)}`,random()<.78?'giat':'hut');}
    }
    if(currentMode==='demo'&&!settings.demoAuto)return;
    const due=[...records().values()].filter(p=>active(p)&&p.seat!==null&&p.brokenUntil<=at&&p.nextBiteAt<=at&&p.id!==encounter?.playerId).sort((a,b)=>a.lastSpotlightAt-b.lastSpotlightAt||a.nextBiteAt-b.nextBiteAt).slice(0,40);
    for(const p of due){
      const rodLevel=rodForPlayer(p).level,bait=consumeBait(p),fish=chooseFish(rodLevel,undefined,bait.id,p.style);
      const canSpotlight=fish.rarity>=2&&!encounter&&!result&&camera.mode!=='follow'&&settings.autoCamera&&at-lastSpotlightAt>=8000&&random()<settings.spotlightChance;
      if(canSpotlight)beginBite(p,undefined,{rodLevel,bait,fish});
      else{finish(p,fish,rodLevel);p.nextBiteAt=Math.max(p.brokenUntil||0,at)+delay(p,bait.id);}
    }
    if(seen.size>20000||combos.size>2000){for(const [k,v]of seen)if(at-v>600000||seen.size>25000)seen.delete(k);for(const [k,v]of combos)if(at-v.at>60000)combos.delete(k);}
    notices=notices.filter(n=>at-n.at<30000);
  }
  function simulateChat(playerId,text){if(currentMode!=='demo')throw new Error('Bình luận thử chỉ dùng trong DEMO.');const p=demoPlayers.get(playerId);if(!p)throw new Error('Hãy chọn cần thủ thử.');ingest({kind:'chat',user:p,text},{simulated:true});return 'Đã gửi bình luận thử.';}
  function simulateJoin(name){if(currentMode!=='demo')throw new Error('Người mới thử chỉ dùng trong DEMO.');chat({id:`demo:new:${++seq}`,name:cleanText(name)||'Cần thủ mới'},'câu');return 'Cần thủ mới đang đi từ ngoài vào bờ câu.';}
  function simulateBreak(playerId){
    if(currentMode!=='demo')throw new Error('Gãy cần thử chỉ dùng trong DEMO.');
    if(encounter||result)throw new Error('Chờ màn kéo cá kết thúc trước khi thử gãy cần.');
    const p=demoPlayers.get(playerId);if(!p)throw new Error('Hãy chọn cần thủ thử.');
    p.brokenUntil=now()+settings.repairSeconds*1000;p.nextBiteAt=p.brokenUntil+1000;
    emit('break',{playerId:p.id,playerName:p.name,spotlight:false});
    notice(`${p.name}: cần gãy thử, tự sửa miễn phí sau ${settings.repairSeconds} giây.`,p.id);
    return 'Đã thử gãy cần. Cấp cần và mồi giữ nguyên; theo dõi đồng hồ tự sửa.';
  }
  function simulateGift(playerId,giftId,count=1){if(currentMode!=='demo')throw new Error('Quà thử chỉ dùng trong DEMO.');const p=demoPlayers.get(playerId),g=catalogById.get(giftId);if(!p)throw new Error('Hãy chọn cần thủ thử.');if(!g||!Number.isFinite(g.coins)||g.coins<=0)throw new Error('Quà này chưa có số xu xác định để thử.');ingest({kind:'gift',eventId:`sim-${++seq}`,user:p,gift:{id:g.tiktokGiftId,name:g.name,unitCoins:g.coins,repeatCount:clamp(Math.trunc(Number(count)||1),1,1000),streakable:false}},{simulated:true});return 'Đã gửi quà thử.';}
  function setSettings(values){settings=sanitizeSettings(values,settings);dirty=true;return 'Đã lưu thiết lập.';}
  function setGiftBoard(ids){if(!Array.isArray(ids))throw new Error('Danh sách quà không hợp lệ.');const unique=[...new Set(ids.filter(id=>typeof id==='string'&&cheapGift(id)))].slice(0,12);if(!unique.length)throw new Error('Chọn quà đã xác minh, giá 1–10 xu để cắm biển.');boardIds=unique;dirty=true;return 'Đã cập nhật biển quà cắm ven bờ.';}
  function setCamera(value,playerId){if(!['tour','wide','follow'].includes(value))throw new Error('Góc camera không hợp lệ.');if(encounter||result)throw new Error('Đợi màn kéo cá kết thúc để đổi camera.');if(value==='follow'&&!records().has(playerId))throw new Error('Chưa chọn cần thủ.');camera={mode:value,playerId:value==='follow'?playerId:null,until:value==='follow'?now()+12000:0};return 'Đã đổi góc camera.';}
  function resetSession(){clearScene();for(const p of records().values()){p.kg=0;p.count=0;p.best=0;p.lastCatch=null;p.nextBiteAt=now()+delay(p);}dirty=true;notice('Đã bắt đầu phiên mới. Cấp cần và bộ sưu tập vẫn được giữ.');return 'Đã làm mới bảng thi đấu, giữ nguyên cấp cần.';}
  function snapshot(){
    const all=[...records().values()];
    // Compute eligible competitors once; avoid rescanning up to 20,000
    // historical records separately for every visible angler's TOP badge.
    const competitors=all.filter(active);
    const list=competitors.filter(p=>p.seat!==null).sort((a,b)=>a.seat-b.seat).slice(0,400).map(p=>decorate(p,competitors));
    const weight=[...list].filter(p=>p.kg>0).sort((a,b)=>b.kg-a.kg||b.best-a.best||a.seat-b.seat).slice(0,3);
    const gifts=[...list].sort((a,b)=>b.coins-a.coins).filter(p=>p.coins>0).slice(0,3);
    const record=[...list].sort((a,b)=>b.best-a.best)[0];
    const board=boardIds.map(id=>catalogById.get(id)).filter(Boolean).map(g=>({...g,effect:Number.isFinite(g.coins)&&g.coins>0?`+1 ${baitFor(g.coins).name} · +${g.coins} điểm`:'Giá bị che · chọn quà có giá để nhận mồi'}));
    const currentEncounter=encounter?{...encounter,chance:catchChance(encounter.rodLevel,encounter.fish.rarity,encounter.giat,encounter.hut,encounter.topBonus),voters:undefined}:null;
    return {now:now(),mode:currentMode,players:list,rods:RODS,outfits:OUTFITS,fish:FISH,baitTypes:BAIT_TYPES,gifts:catalog,giftBoard:board,settings:{...settings},leaders:{weight,gifts,record:record?.best>0?record:null},totalKg:round(all.reduce((sum,p)=>sum+p.kg,0)),totalCaught:all.reduce((sum,p)=>sum+p.count,0),activeCount:list.length,live:{...live},encounter:currentEncounter,result,camera:{...camera,ambient:camera.mode==='tour'&&!encounter&&!result?director.current:null},notices:[...notices],recentCatches:[...recentCatches],likes,roomBoost:roomBoost()};
  }
  function serialize(){return {version:1,mode:currentMode,settings:{...settings},giftBoard:[...boardIds],likes:currentMode==='live'?likes:liveLikes,players:[...livePlayers.values()].map(p=>({id:p.id,name:p.name,avatar:p.avatar,seat:p.seat,coins:p.coins,activityPoints:p.activityPoints||0,style:p.style||'balanced',kg:p.kg,count:p.count,best:p.best,baits:p.baits,collection:p.collection}))};}
  function setLiveStatus(value){live={...live,...value};}
  setMode(mode);
  return {snapshot,serialize,tick,ingest,setMode,seed,forceBite,find,simulateChat,simulateGift,simulateBreak,simulateJoin,setSettings,setGiftBoard,setCamera,resetSession,setLiveStatus,get mode(){return currentMode;},get settings(){return {...settings};},get lastEventAt(){return lastEventAt;},get dirty(){return dirty;},markSaved(){dirty=false;}};
}

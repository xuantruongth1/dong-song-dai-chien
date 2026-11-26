const AMBIENT=['bank','bend','signs','vip','water','bend'];
export function createCameraDirector({now=Date.now,random=Math.random}={}){
  let current=null,queue=[],nextAmbientAt=now()+15000,index=0,lastArrival=-Infinity,lastTop=-Infinity,lastHeart=-Infinity,leaderId='',previousBonus=0;
  function enqueue(kind,playerId,priority,ttl){queue.push({kind,playerId,priority,expires:now()+ttl});queue=queue.slice(-10);}
  function join(id){if(now()-lastArrival<25000)return;lastArrival=now();enqueue('arrival',id,2,18000);}
  function tick({busy=false,topId='',heartBonus=0,heartMax=10}={}){
    const at=now();
    if(leaderId&&topId&&topId!==leaderId&&at-lastTop>30000){lastTop=at;enqueue('top',topId,4,30000);}leaderId=topId;
    if(heartMax>0&&heartBonus>=heartMax&&previousBonus<heartMax&&at-lastHeart>90000){lastHeart=at;enqueue('room','',3,20000);}previousBonus=heartBonus;
    queue=queue.filter(item=>item.expires>at);
    if(busy){current=null;nextAmbientAt=at+12000;return null;}
    if(current&&current.until>at)return {...current};
    current=null;
    const candidate=queue.sort((a,b)=>b.priority-a.priority).shift();
    if(candidate){current={kind:candidate.kind,playerId:candidate.playerId,startedAt:at,until:at+(candidate.kind==='arrival'?6000:5500),seed:random()};nextAmbientAt=current.until+16000;}
    else if(at>=nextAmbientAt){const kind=AMBIENT[index++%AMBIENT.length];current={kind,playerId:kind==='vip'?topId:'',startedAt:at,until:at+(kind==='signs'?6500:kind==='water'?4500:7500),seed:random()};nextAmbientAt=current.until+17000;}
    return current?{...current}:null;
  }
  function reset(){current=null;queue=[];nextAmbientAt=now()+15000;leaderId='';previousBonus=0;}
  return {join,tick,reset,get current(){return current?{...current}:null;}};
}

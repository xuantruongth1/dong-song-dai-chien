export const seatZ=seat=>62-Math.floor(Math.max(0,Math.min(399,Number(seat)||0))/2)*3.5;
export function riverTourZ(players,time){
  const positions=(players||[]).filter(p=>p.active!==false).map(p=>seatZ(p.seat));
  if(!positions.length)return 24+Math.sin(time*.05)*18;
  const near=Math.max(...positions),far=Math.min(...positions);
  const radius=Math.max(9,(near-far)/2),middle=(near+far)/2;
  const speed=Math.min(6,1.4+(near-far)/150);
  return middle+Math.sin(time*speed/radius)*radius;
}
export function nearestRiverPlayers(players,z,limit=28,required=[]){
  const active=(players||[]).filter(p=>p.active!==false);
  const chosen=active.filter(p=>required.includes(p.id)).slice(0,limit),ids=new Set(chosen.map(p=>p.id));
  const rest=active.filter(p=>!ids.has(p.id)).sort((a,b)=>Math.abs(seatZ(a.seat)-z)-Math.abs(seatZ(b.seat)-z)||a.seat-b.seat);
  return chosen.concat(rest.slice(0,limit-chosen.length));
}

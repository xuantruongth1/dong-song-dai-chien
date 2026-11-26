export const WELCOME_TEMPLATES=[
  '{name} đã ra câu! Hôm nay quyết tâm mang cá to về nhé!',
  'Bờ sông lại thêm bạn mới, chào {name}!',
  'Xin chào {name}! Cần đã sẵn, chỉ chờ cá cắn thôi!',
  'Bến sông đón thêm {name}. Chúc lượt đầu thật may mắn!',
  'Đi câu có hội có bạn! {name} nhập hội rồi đây!',
  '{name} tới rồi! Chọn chỗ mát, thả câu thôi nào!',
  'Thêm một tay cần mới: {name}. Cả phòng chào bạn nhé!',
  'Hôm nay ai sẽ lập kỷ lục? {name} vừa ra câu rồi!',
  'Mời {name} về bến! Chúc cần cong, cá đầy giỏ!',
  '{name} vừa xuống bờ sông. Một ngày đẹp để đi câu!',
  'Có {name} là bờ sông thêm vui! Thả câu nào bạn ơi!',
  'Chào mừng {name}! Táp tim gọi cá, cùng cả phòng đua top nhé!',
];
export function createWelcomePicker(random=Math.random){
  let bag=[],previous=-1;
  return name=>{
    if(!bag.length){bag=WELCOME_TEMPLATES.map((_,i)=>i);for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}if(bag.at(-1)===previous)[bag[0],bag[bag.length-1]]=[bag.at(-1),bag[0]];}
    previous=bag.pop();return WELCOME_TEMPLATES[previous].replaceAll('{name}',String(name||'cần thủ mới'));
  };
}

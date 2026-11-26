import * as THREE from 'three';

// One open seat per rank. No canopy or columns hide the angler.
export function createVipPavilions({world,mesh,geometry,material,box,cyl,label,riverX}){
  const styles=[
    {wood:'#786040',plank:'#a58b62',trim:'#ddbf78',cushion:'#3a6259',width:2.65,title:'NGỰ TỌA · TOP 1',bonus:8},
    {wood:'#626e68',plank:'#949b87',trim:'#bacdcb',cushion:'#466a72',width:2.4,title:'NGÂN TỌA · TOP 2',bonus:5},
    {wood:'#806b4e',plank:'#aa9672',trim:'#bd9b70',cushion:'#587353',width:2.2,title:'TRÚC TỌA · TOP 3',bonus:3},
  ];
  return styles.map((style,rank)=>{
    const z=[35,5,-26][rank],x=riverX(z)+[-1.9,2.2,-1][rank];
    const group=new THREE.Group();group.position.set(x,0,z);group.name=style.title;world.add(group);
    const trim=material(style.trim,.4,.5),wood=material(style.wood,.8,.02),w=style.width;
    box(group,wood,0,.18,0,w,.25,2.45);
    for(let i=0;i<8;i++){
      const zz=-1.05+i*.30;box(group,i%2?style.wood:style.plank,0,.34,zz,w-.09,.08,.27);
      // Fine inset seams and a few recessed fasteners replace a flat slab.
      box(group,'#5b533f',0,.383,zz-.123,w-.18,.008,.009);
      if(i%3===0)for(const side of [-1,1])cyl(group,trim,side*(w/2-.18),.389,zz,.022,.012,.022,8);
    }
    for(const side of [-1,1]){
      box(group,trim,side*(w/2-.04),.35,0,.07,.08,2.5);
      for(const zz of [-.9,.9])cyl(group,'#495249',side*(w/2-.2),-.25,zz,.10,.9,.12,10);
    }
    const chair=new THREE.Group();chair.rotation.y=Math.PI/2;chair.position.set(0,.39,.15);group.add(chair);
    mesh(chair,geometry('CylinderGeometry',.43,.44,.13,28),material(style.cushion,.93,.01),0,.46,-.08,1,1,.8);
    for(const y of [.75,.88,1.03])mesh(chair,geometry('CylinderGeometry',.435,.435,.065,24,1,true,Math.PI*.65,Math.PI*.7),wood,0,y,-.02);
    const paddedBack=material(style.cushion,.94,.01);paddedBack.side=THREE.DoubleSide;
    mesh(chair,geometry('CylinderGeometry',.422,.422,.20,24,1,true,Math.PI*.70,Math.PI*.60),paddedBack,0,.88,-.02);
    for(const side of [-1,1])cyl(chair,wood,side*.37,.77,-.22,.035,.59,.031,10);
    for(const side of [-1,1]){
      box(chair,trim,side*.39,.70,-.04,.07,.08,.68);
      for(const zz of [-.32,.24])cyl(chair,trim,side*.31,.24,zz,.035,.47);
    }
    // A small fishing lantern and stitched cushion make each seat feel owned.
    box(group,wood,-w/2+.26,.68,-.87,.13,.56,.13);
    const lamp=mesh(group,geometry('SphereGeometry',.11,12,8),material('#d7c99a',.6,.12),-w/2+.26,.98,-.87,1,1.25,1);
    cyl(group,trim,-w/2+.26,.855,-.87,.105,.035,.105,12);
    cyl(group,trim,-w/2+.26,1.11,-.87,.10,.035,.10,12);
    mesh(group,geometry('TorusGeometry',.075,.012,6,16),trim,-w/2+.26,1.20,-.87);
    if(rank===0){
      mesh(chair,geometry('TorusGeometry',.13,.025,8,20),trim,0,1.34,-.40);
      for(const side of [-1,0,1])box(chair,trim,side*.13,1.3+(.1-Math.abs(side)*.05),-.4,.045,.18,.06);
    }
    const title=label(`${style.title} · +${style.bonus}%`,{gold:rank===0,width:2.8});title.position.set(0,3.05,0);group.add(title);
    return {group,x,z:z+.15,platformZ:z,y:.39,rank,title,name:'',canopyNodes:[],style};
  });
}

from pathlib import Path
root=Path(__file__).resolve().parents[1]
p=root/'public/scene.js'
s=p.read_text(encoding='utf-8-sig')
(root/'.qa').mkdir(exist_ok=True)
(root/'.qa/scene-before-natural-river.js').write_text(s,encoding='utf-8')
s=s.replace("const riverX = (z) => Math.sin(z * 0.028) * 7 + Math.sin(z * 0.063) * 1.8;", "const riverX = z => Math.sin(z * .040) * 8.5 + Math.sin(z * .083) * 1.4;\nconst riverWidth = z => RIVER_HALF + Math.sin(z * .047) * 1.3 + Math.sin(z * .19) * .25;")
s=s.replace('positions.push(riverX(z) + x, y + bankNoise, z);','positions.push(riverX(z) + x + Math.sign(x) * (riverWidth(z) - RIVER_HALF), y + bankNoise, z);')
s=s.replace("material('#a88750')", "material('#64745a')")
start=s.index('  const firstSign = ')
end=s.index('\n  function dock(',start)
s=s[:start]+'''  riverSigns.group.visible = false;
  camera.position.set(riverX(28) + 8, 48, 51);
  look.set(riverX(28), 0, 25);
  desiredPosition.copy(camera.position); desiredLook.copy(look); camera.lookAt(look);
'''+s[end:]
s=s.replace('for (let z = -83; z < 105; z += 8.8) for (const side of [-1, 1]) dock(z, side, 4.8 + hash(z) * 1.2);','// Anglers fish directly from the natural bank, without a row of service docks.')
start=s.index('  for (let i = 0; i < 17; i++) {')
end=s.index('\n  function bridge(',start)
s=s[:start]+s[end:]
s=s.replace('  bridge(-29);','  // No bridges, cabins or resort infrastructure.').replace('  bridge(92);','')
s=s.replace('  boat(-11, 1); boat(43, -1); boat(-68, -1);','')
start=s.index('  function royalRaft(')
end=s.index('  royalRaft(0,',start)
s=s[:start]+'''  function royalRaft(rank,z) {
    const x=riverX(z)-riverWidth(z)-.3;
    const g=new THREE.Group();g.position.set(x,-.24,z);world.add(g);
    const stone=mesh(g,geometry('DodecahedronGeometry',1,1),material('#657873'),0,-.12,0,1.6,.3,1.35);
    const ring=mesh(g,geometry('TorusGeometry',1.23,.025,6,48),material('#d6bd65',.4,.3),0,.16,0);ring.rotation.x=-Math.PI/2;
    const title=label(`TOP ${rank+1}`,{gold:true,width:1.8});title.position.set(0,3.2,0);g.add(title);
    raftAnchors.push({group:g,x,z,rank,title,name:'',canopyNodes:[]});
  }
'''+s[end:]
s=s.replace('  world.add(trophy);','  trophy.visible=false; recordLabel.visible=false; recordRock.visible=false;')
start=s.index('  function playerPosition(')
end=s.index('\n  function createAngler(',start)
s=s[:start]+'''  function playerPosition(p,leaders) {
    const rank=(leaders?.weight||[]).findIndex(x=>x.id===p.id);
    if(rank>=0&&rank<3){const a=raftAnchors[rank];return{x:a.x,y:-.05,z:a.z,side:-1,rank};}
    const seat=Math.max(0,Number(p.seat)||0),side=seat%2?1:-1,row=Math.floor(seat/2);
    const z=62-(row%28)*5.2;
    return{x:riverX(z)+side*(riverWidth(z)+.55),y:-.30,z,side,rank:-1};
  }
'''+s[end:]
s=s.replace('const stool = new THREE.Group(); root.add(stool);','const stool = new THREE.Group(); root.add(stool); stool.visible=false;')
# Overhead river corridor, with no horizon and no billboard-tour interruptions.
start=s.index("    } else if (state?.camera?.mode === 'wide') {")
end=s.index('\n    const speed = a ?',start)
s=s[:start]+'''    } else {
      cameraMode=state?.camera?.mode==='wide'?'wide':'tour';
      if(state?.settings?.autoCamera!==false)tourTime+=dt*(Number(state?.settings?.cameraSpeed)||1);
      const z=27+Math.sin(tourTime*.018)*23;
      desiredPosition.set(riverX(z)+8, cameraMode==='wide'?57:48, z+23);
      desiredLook.set(riverX(z)-.7,0,z-3);
    }
'''+s[end:]
s=s.replace('    riverSigns.update(state);','    riverSigns.update(state); riverSigns.group.visible=false;')
s=s.replace("recordLabel.visible = !focus && cameraMode !== 'board' && camera.position.distanceTo(recordLabel.position) > 12;",'recordLabel.visible=false;')
s=s.replace('width: 4.7 }); raft.title.position.set(0, i === 0 ? 5.9 : 5.25, .3);','width: 1.8 }); raft.title.position.set(0, 3.2, 0);')
# Fern banks, shrubs, wildflowers and lily pads on the natural shoreline.
at=s.index('  batchMeshes(world,')
s=s[:at]+'''  for(let i=0;i<180;i++){
    const z=-100+hash(i+717)*210,side=i%2?1:-1;
    const x=riverX(z)+side*(riverWidth(z)+2+hash(i+778)*7);
    const fern=new THREE.Group();fern.position.set(x,-.4,z);world.add(fern);
    for(let j=0;j<7;j++){
      const angle=j*2.399+i;
      const leaf=mesh(fern,geometry('SphereGeometry',1,8,5),material(j%2?'#3c733d':'#527f41'),Math.cos(angle)*.38,.28+hash(i+j)*.4,Math.sin(angle)*.38,.16,.035,.7);
      leaf.rotation.set(-.35,angle,.4);
    }
    if(i%4===0){const b=mesh(fern,geometry('DodecahedronGeometry',1,1),material('#67776b'),0,.15,0,1.1,.7,.9);b.rotation.y=i;}
    if(i%6===0)ball(fern,'#d4e0c3',.2,.55,.1,.10,.09,.1);
    if(i%3===0){
      const pad=mesh(world,geometry('CircleGeometry',.38,18),material('#467e51'),riverX(z)+side*(riverWidth(z)-.8),.015,z);pad.rotation.x=-Math.PI/2;
      if(i%9===0)ball(world,'#e6b6ca',pad.position.x,.08,z,.10,.08,.10);
    }
  }
'''+s[at:]
# Ambient fish shadows move independently from server catch outcomes.
at=s.index('  const splashParticles = []')
s=s[:at]+'''  const ambientFish=[];
  const ambientMaterial=new THREE.MeshBasicMaterial({color:'#072b35',transparent:true,opacity:.24,depthWrite:false});
  for(let i=0;i<20;i++){
    const body=new THREE.Mesh(shadowGeo,ambientMaterial);body.rotation.x=-Math.PI/2;
    const g=new THREE.Group();g.add(body);world.add(g);g.scale.setScalar(.45+hash(i+444)*.65);ambientFish.push(g);
  }
'''+s[at:]
s=s.replace('    animateFish(elapsed, focus);','''    animateFish(elapsed, focus);
    ambientFish.forEach((g,i)=>{const z=-42+hash(i+22)*115+Math.sin(elapsed*.08+i)*5;g.position.set(riverX(z)+Math.sin(elapsed*.14+i*2.1)*(riverWidth(z)-2),.012,z);g.rotation.y=Math.sin(elapsed*.14+i)*.6+i;});''')
s=s.replace('    waterMaterial.dispose(); splashMat.dispose();','    ambientMaterial.dispose(); waterMaterial.dispose(); splashMat.dispose();')
p.write_text(s,encoding='utf-8')
p=root/'public/characters.js';s=p.read_text(encoding='utf-8')
s=s.replace("mode === 'pull' ? .84 : mode === 'repair' ? .08 : 0", "mode === 'pull' ? .95 : mode === 'repair' ? .35 : 1")
s=s.replace('const resting = new Map(',"if(bones.head)bones.head.scale.multiplyScalar(1.45);\n  group.scale.setScalar(.82);\n  const resting = new Map(")
p.write_text(s,encoding='utf-8')

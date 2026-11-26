import * as THREE from 'three';

// Painted foliage supplies detail; the cliff faces and submerged boulders
// remain geometry, with real depth and shadows as the camera moves.
export function createNaturalLandscape({world,riverX,riverWidth,bedGeometry,renderer}){
  const group=new THREE.Group();group.name='Bờ đá rêu và tầng cây ven sông';world.add(group);
  const resources=new Set([bedGeometry]);
  const occluders=[];
  const h=n=>{const v=Math.sin(n*127.17+39.1)*43758.54;return v-Math.floor(v);};
  const loader=new THREE.TextureLoader();
  const stones=loader.load('/assets/river/riverbed-stones-v1.png');stones.colorSpace=THREE.SRGBColorSpace;stones.wrapS=stones.wrapT=THREE.RepeatWrapping;stones.repeat.set(3,220);stones.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());resources.add(stones);
  const bedMaterial=new THREE.MeshStandardMaterial({map:stones,color:'#537e75',roughness:.96,bumpMap:stones,bumpScale:.035});resources.add(bedMaterial);
  const positions=bedGeometry.attributes.position,uv=bedGeometry.attributes.uv;
  for(let i=0;i<positions.count;i++){const edge=Math.abs(uv.getX(i)-.5)*2;positions.setY(i,-3.8+Math.pow(edge,2.6)*3.48);}
  positions.needsUpdate=true;bedGeometry.computeVertexNormals();
  const bed=new THREE.Mesh(bedGeometry,bedMaterial);bed.receiveShadow=true;group.add(bed);
  const rockTexture=loader.load('/assets/river/riverbed-stones-v1.png');rockTexture.colorSpace=THREE.SRGBColorSpace;rockTexture.wrapS=rockTexture.wrapT=THREE.RepeatWrapping;rockTexture.repeat.set(.55,.55);rockTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());resources.add(rockTexture);
  const rockMaterials=['#a9b3ac','#8f9e95','#b7b8aa','#96a397'].map(color=>{const m=new THREE.MeshStandardMaterial({map:rockTexture,bumpMap:rockTexture,bumpScale:.09,color,roughness:.93,vertexColors:true});resources.add(m);return m;});
  const rocks=[];
  for(let kind=0;kind<7;kind++){
    const geometry=new THREE.IcosahedronGeometry(1,2),p=geometry.attributes.position,colors=[];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const noise=Math.sin(x*8.1+kind)*Math.sin(z*5.7-kind)*.07+Math.sin(y*12.2+x*4.1)*.045;
      p.setXYZ(i,x*(1+noise),y*(.82+noise)+Math.sin(x*4+z*3+kind)*.055,z*(1+noise));
      const moss=y>.1&&Math.sin(x*6+z*7+kind*3)>.13;
      const shade=moss?new THREE.Color('#63825a'):new THREE.Color().setScalar(.8+Math.sin(y*18+x*5+z*7)*.09);
      colors.push(shade.r,shade.g,shade.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();resources.add(geometry);rocks.push(geometry);
  }
  function rock(x,z,s,seed,submerged=false){
    const rockMaterial=submerged?rockMaterials[seed%rockMaterials.length]:rockMaterials[seed%rockMaterials.length].clone();
    if(!submerged){rockMaterial.transparent=true;resources.add(rockMaterial);}
    const m=new THREE.Mesh(rocks[seed%rocks.length],rockMaterial);
    m.position.set(x,submerged?-.6:.18+s*.18,z);m.scale.set(s*(1.1+h(seed)*.8),s*(submerged?.32:.72+h(seed+7)*.4),s*(.65+h(seed+3)*.45));
    m.rotation.y=h(seed+9)*Math.PI;m.rotation.z=(h(seed+8)-.5)*.18;m.castShadow=!submerged;m.receiveShadow=true;group.add(m);
    if(!submerged)occluders.push({object:m,material:rockMaterial,center:m.position.clone(),radius:Math.max(...m.scale.toArray())*1.05});return m;
  }
  for(let i=0;i<260;i++){
    const z=-790+h(i+513)*900,side=i%2?1:-1;
    const size=.8+h(i+500)*1.9;
    rock(riverX(z)+side*(riverWidth(z)+4.8+h(i+9)*2.4),z,size*.8,i);
    if(i%2===0)rock(riverX(z)+side*(riverWidth(z)-.35-h(i+31)*1.2),z+.9,.3+h(i+8)*.8,i+701,true);
  }
  // A more pronounced rocky escarpment at the scenic central bend.
  for(let i=0;i<24;i++){
    const z=70-i*5.1;
    rock(riverX(z)-riverWidth(z)-6.3,z,1.3+h(i+83)*1.3,i+404);
    rock(riverX(z)-riverWidth(z)-9.2,z+1.2,1.7+h(i+91)*1.7,i+485);
  }
  const forest=loader.load('/assets/river/forest-boulders-v1.png');forest.colorSpace=THREE.SRGBColorSpace;forest.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());resources.add(forest);
  const spriteMaterial=new THREE.SpriteMaterial({map:forest,color:'#e5eddd',alphaTest:.07,depthTest:true,depthWrite:false});resources.add(spriteMaterial);
  for(let i=0;i<70;i++){
    const z=100-i*13.8,side=i%3===0?1:-1;
    const spriteMat=spriteMaterial.clone();resources.add(spriteMat);
    const sprite=new THREE.Sprite(spriteMat);sprite.center.set(.5,0);
    sprite.position.set(riverX(z)+side*(riverWidth(z)+10.5+h(i+92)*1.6),-.32,z);
    const width=10.5+h(i+17)*4;sprite.scale.set(width,width*.747,1);sprite.renderOrder=1;group.add(sprite);
    occluders.push({object:sprite,material:spriteMat,center:sprite.position.clone().add(new THREE.Vector3(0,width*.30,0)),radius:width*.48});
  }
  // A narrow worn bank has ground variation of its own. Its inner edge
  // leaves the water open, and its low surface cannot hide an angler.
  const soilCanvas=document.createElement('canvas');soilCanvas.width=soilCanvas.height=256;
  const soilCtx=soilCanvas.getContext('2d');soilCtx.fillStyle='#bbb695';soilCtx.fillRect(0,0,256,256);
  for(let i=0;i<4400;i++){
    const x=h(i+4401)*256,y=h(i+5401)*256,r=.35+h(i+6401)*2.7;
    soilCtx.fillStyle=i%4===0?'#596d5833':i%3===0?'#e0d6b933':'#776c4c20';soilCtx.beginPath();soilCtx.ellipse(x,y,r,r*.6,h(i+7401)*Math.PI,0,Math.PI*2);soilCtx.fill();
  }
  const soilTexture=new THREE.CanvasTexture(soilCanvas);soilTexture.colorSpace=THREE.SRGBColorSpace;soilTexture.wrapS=soilTexture.wrapT=THREE.RepeatWrapping;soilTexture.repeat.set(2,135);soilTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());resources.add(soilTexture);
  const soilMaterial=new THREE.MeshStandardMaterial({map:soilTexture,bumpMap:soilTexture,bumpScale:.016,roughness:1,vertexColors:true});resources.add(soilMaterial);
  for(const side of [-1,1]){
    const positions=[],uvs=[],colors=[],indices=[],rows=430,columns=5;
    for(let row=0;row<=rows;row++){
      const z=-790+row/rows*930,variation=Math.sin(z*.13)*.11+Math.sin(z*.039+2)*.16;
      for(let col=0;col<=columns;col++){
        const u=col/columns,offset=.23+u*(2.15+variation),x=riverX(z)+side*(riverWidth(z)+offset);
        positions.push(x,-.345+Math.sin(z*.17+u*2)*.009,z);uvs.push(u,row/rows);
        const dirt=new THREE.Color('#8d9672'),moss=new THREE.Color('#54794f');
        dirt.lerp(moss,Math.pow(Math.abs(u-.35),1.2)*.7+(.5+.5*Math.sin(z*.063+u*6))*.13);
        colors.push(dirt.r,dirt.g,dirt.b);
      }
    }
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){const n=row*(columns+1)+col;if(side>0)indices.push(n,n+columns+1,n+1,n+1,n+columns+1,n+columns+2);else indices.push(n,n+1,n+columns+1,n+1,n+columns+2,n+columns+1);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();resources.add(geo);
    const bank=new THREE.Mesh(geo,soilMaterial);bank.receiveShadow=true;group.add(bank);
  }
  // Small instanced details break up the bank without filling the seating lane.
  const pebbleGeo=new THREE.IcosahedronGeometry(1,0),pebbleMat=new THREE.MeshStandardMaterial({color:'#a8ad91',roughness:1});
  resources.add(pebbleGeo);resources.add(pebbleMat);const pebbles=new THREE.InstancedMesh(pebbleGeo,pebbleMat,860),dummy=new THREE.Object3D();
  for(let i=0;i<860;i++){
    const z=-790+h(i+8840)*930,side=i%2?1:-1,size=.045+h(i+9290)*.085;
    dummy.position.set(riverX(z)+side*(riverWidth(z)+1.95+h(i+9540)*1.0),-.32,z);dummy.rotation.set(h(i)*2,h(i+3)*6,h(i+4));dummy.scale.set(size*1.4,size*.43,size);dummy.updateMatrix();pebbles.setMatrixAt(i,dummy.matrix);
    pebbles.setColorAt(i,new THREE.Color(i%3?'#a8ad91':'#c0ba9d'));
  }
  pebbles.receiveShadow=true;group.add(pebbles);
  const leafGeo=new THREE.PlaneGeometry(.24,.09),leafMat=new THREE.MeshStandardMaterial({color:'#77935e',side:THREE.DoubleSide,roughness:1});resources.add(leafGeo);resources.add(leafMat);
  const groundLeaves=new THREE.InstancedMesh(leafGeo,leafMat,1250);
  for(let i=0;i<1250;i++){
    const z=-790+h(i+10240)*930,side=i%2?1:-1;
    dummy.position.set(riverX(z)+side*(riverWidth(z)+2.7+h(i+11240)*5),-.29+h(i+12240)*.13,z);dummy.rotation.set(-Math.PI/2+(h(i+9)-.5)*.4,h(i+8)*.2,h(i+7)*6.28);dummy.scale.setScalar(.65+h(i+3)*.9);dummy.updateMatrix();groundLeaves.setMatrixAt(i,dummy.matrix);
    groundLeaves.setColorAt(i,new THREE.Color(i%4===0?'#b2b47a':i%3===0?'#487551':'#75905a'));
  }
  groundLeaves.receiveShadow=true;group.add(groundLeaves);
  const ray=new THREE.Vector3(),delta=new THREE.Vector3();
  return {group,
    tick(camera,anglers,dt){
      const targets=anglers.map(a=>a.group.position.clone().add(new THREE.Vector3(0,1.4,0)));
      for(const item of occluders){
        let blocks=false;
        delta.copy(item.center).sub(camera.position);
        for(const target of delta.lengthSq()<12100?targets:[]){
          ray.copy(target).sub(camera.position);const distance=ray.length();ray.multiplyScalar(1/Math.max(.001,distance));
          const along=delta.dot(ray);
          if(along>.2&&along<distance-.45&&delta.lengthSq()-along*along<(item.radius+.4)**2){blocks=true;break;}
        }
        item.material.opacity=THREE.MathUtils.damp(item.material.opacity,blocks?.10:1,8,dt);
        item.material.depthWrite=item.material.opacity>.97&&!item.object.isSprite;
        if(!item.object.isSprite)item.object.castShadow=!blocks;
      }
    },
    dispose(){group.removeFromParent();pebbles.dispose();groundLeaves.dispose();for(const resource of resources)resource.dispose();}};
}

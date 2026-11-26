import * as THREE from 'three';
import { GLTFLoader } from '/vendor/three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from '/vendor/three/addons/utils/SkeletonUtils.js';
import {OUTFITS} from '/shared/rules.js';

const PALETTES = ['#e0b94a','#568eaa','#a96c4a','#4f8065','#aa6677','#7b70a2','#d4d0b5'];
const MALE = '/assets/characters/angler-male.glb';
const FEMALE = '/assets/characters/angler-female.glb';
const clamp = THREE.MathUtils.clamp;
let libraryPromise;

/** Detailed CC0 skinned humans. Gameplay and positions remain server-owned. */
export function loadAnglerCharacters() {
  libraryPromise ||= (async () => {
    const loader = new GLTFLoader();
    const models = await Promise.all([loader.loadAsync(MALE), loader.loadAsync(FEMALE)]);
    const loaded = { male: models[0], female: models[1] };
    return {
      create(options = {}) {
        if (typeof options === 'number') options = { index: options };
        const index = Math.max(0, Number(options.index) || 0);
        const variant = options.variant === 'female' || options.variant == null && index % 5 === 1 ? 'female' : 'male';
        return createAnglerRig(loaded[variant], index, variant);
      },
      info: { male: { triangles: 39548, bones: 54 }, female: { triangles: 31211, bones: 54 }, license: 'CC0-1.0' },
      dispose() {
        const resources = new Set();
        for (const gltf of models) gltf.scene.traverse(node => {
          if (!node.isMesh) return;
          resources.add(node.geometry);
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
            resources.add(material);
          }
        });
        for (const resource of resources) resource.dispose?.();
      },
    };
  })();
  return libraryPromise;
}

function createAnglerRig(gltf, index, variant) {
  const group = new THREE.Group();
  group.name = `detailed-angler-${index}`;
  const normalization = new THREE.Group();
  group.add(normalization);
  const model = cloneSkeleton(gltf.scene);
  model.rotation.y = Math.PI; // Original VRM0 faces -Z; game actors face +Z.
  normalization.add(model);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = 2.65 / Math.max(1.5, size.y);
  normalization.scale.setScalar(scale);
  model.position.y = -bounds.min.y;
  const names = gltf.parser.json.extras.humanBones;
  const bones = Object.fromEntries(Object.entries(names).map(([name, node]) => [name, model.getObjectByName(node)]));
  if(bones.head)bones.head.scale.multiplyScalar(1.48);
  group.scale.set(.96,.83,.96);
  const resting = new Map(Object.values(bones).filter(Boolean).map(bone => [bone, { position: bone.position.clone(), quaternion: bone.quaternion.clone() }]));
  const morphMeshes = [];
  const ownedMaterials = new Set();
  const skeletonCache = new Map();
  const color = new THREE.Color(PALETTES[index % PALETTES.length]);
  const clothing=[];
  model.traverse(node => {
    if (!node.isMesh) return;
    node.frustumCulled = false;
    node.castShadow = true; node.receiveShadow = true;
    if (node.skeleton) {
      const key = node.skeleton.bones.map(bone => bone.uuid).join('|');
      const existing = skeletonCache.get(key);
      if (existing && existing.boneInverses.every((matrix, i) => matrix.equals(node.skeleton.boneInverses[i]))) node.skeleton = existing;
      else skeletonCache.set(key, node.skeleton);
    }
    if (node.morphTargetInfluences?.length) morphMeshes.push(node);
    const materials = (Array.isArray(node.material) ? node.material : [node.material]).map(original => {
      const material = original.clone(); ownedMaterials.add(material);
      material.roughness = /Hair|EYE/.test(material.name) ? .56 : .82;
      material.metalness = 0;
      material.envMapIntensity = .32;
      if (material.map) material.map.anisotropy = 8;
      if (/Tops|AccessoryNeck/.test(material.name)) material.color.multiply(color);
      if (/Bottoms/.test(material.name)) material.color.multiply(new THREE.Color(index % 2 ? '#637582' : '#a39880'));
      if(/Tops|AccessoryNeck|Bottoms|Shoes/.test(material.name))clothing.push({material,base:original.color.clone(),bottom:/Bottoms|Shoes/.test(material.name)});
      if (material.transparent) { material.depthWrite = false; material.alphaTest = .015; }
      return material;
    });
    node.material = Array.isArray(node.material) ? materials : materials[0];
  });
  const hats = createFishingHat(index, variant, ownedMaterials);
  if (bones.head) bones.head.add(hats);
  const baseHatVisible=hats.visible;
  let outfitLevel=-1,outfitParts=[];
  function clearOutfit(){for(const part of outfitParts){part.removeFromParent();part.geometry?.dispose();if(part.material){ownedMaterials.delete(part.material);part.material.dispose();}}outfitParts=[];}
  function roundedBox(w,h,d,r=.025){
    r=Math.min(r,w/3,h/3);const shape=new THREE.Shape();
    shape.moveTo(-w/2+r,-h/2);shape.lineTo(w/2-r,-h/2);shape.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);
    shape.lineTo(w/2,h/2-r);shape.quadraticCurveTo(w/2,h/2,w/2-r,h/2);shape.lineTo(-w/2+r,h/2);
    shape.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);shape.lineTo(-w/2,-h/2+r);shape.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);
    const geo=new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:r*.18,bevelThickness:r*.18,curveSegments:4});geo.translate(0,0,-d/2);return geo;
  }
  function capeGeometry(width,height,hem=false){
    const positions=[],uvs=[],indices=[],columns=10,rows=hem?1:10;
    for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
      const v=hem?.94+row/rows*.06:row/rows,u=col/columns,across=u*2-1;
      positions.push(across*(width*(.62+.38*v))*.5,.10-v*height,.16+v*.13+Math.sin(u*Math.PI*6)*.025*v);
      uvs.push(u,v);
    }
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){const i=row*(columns+1)+col;indices.push(i,i+columns+1,i+1,i+1,i+columns+1,i+columns+2);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
  }
  function setOutfit(level){
    level=clamp(Math.trunc(level)||0,0,5);if(level===outfitLevel)return;outfitLevel=level;clearOutfit();
    const outfit=OUTFITS[level];
    const main=new THREE.Color(outfit.color).lerp(new THREE.Color('#e4ddc5'),.18).getHex();
    const trim=level>=4?'#d3b46f':'#b1b18a';
    for(const item of clothing){
      const tint=new THREE.Color(item.bottom?'#788274':outfit.color);
      tint.lerp(new THREE.Color('#ffffff'),item.bottom?.08:.36);
      item.material.color.copy(item.base).multiply(tint);
    }
    hats.visible=baseHatVisible&&level<4;
    const add=(parent,geo,color,x=0,y=0,z=0,metal=false)=>{
      if(!parent){geo.dispose();return;}
      const material=new THREE.MeshStandardMaterial({color,roughness:metal?.4:.88,metalness:metal?.62:.02,side:THREE.DoubleSide});ownedMaterials.add(material);
      const part=new THREE.Mesh(geo,material);part.position.set(x,y,z);part.castShadow=true;part.receiveShadow=true;parent.add(part);outfitParts.push(part);return part;
    };
    const chest=bones.upperChest||bones.chest||bones.spine;
    // Soft canvas fishing vest covers the suit front, while keeping arm IK free.
    for(const side of [-1,1]){
      add(chest,roundedBox(.155,.32,.055),main,side*.088,-.05,-.133);
      add(chest,roundedBox(.112,.099,.035,.014),level===0?'#b0ae8c':main,side*.088,-.126,-.177);
      add(chest,roundedBox(.118,.024,.04,.009),trim,side*.088,-.077,-.18);
      add(chest,roundedBox(.045,.16,.025,.01),main,side*.125,.126,-.102);
    }
    const zip=add(chest,new THREE.CylinderGeometry(.004,.004,.27,6),trim,0,-.045,-.173);if(zip)zip.rotation.z=.015;
    if(level>=1){
      add(chest,roundedBox(.067,.07,.025,.012),trim,.105,.077,-.163);
      add(chest,roundedBox(.041,.023,.029,.005),'#e0d7b8',.105,.077,-.178);
    }
    if(level>=2){
      add(chest,roundedBox(.235,.29,.10,.047),main,0,-.075,.185);
      add(chest,roundedBox(.25,.075,.12,.028),main,0,.063,.193);
      add(chest,roundedBox(.135,.095,.025,.018),level>=4?'#806c4d':'#657969',0,-.12,.248);
      for(const side of [-1,1]){
        add(chest,roundedBox(.026,.28,.023,.009),trim,side*.078,-.049,.247);
        add(chest,roundedBox(.036,.042,.033,.008),trim,side*.078,-.04,.264,true);
      }
    }
    if(level>=3)for(const side of [-1,1]){
      const pad=add(chest,roundedBox(.11,.045,.14,.022),main,side*.175,.13,-.005);if(pad)pad.rotation.z=side*.17;
    }
    if(level>=4){
      const cape=add(chest,capeGeometry(.47,level===5?.65:.56),main);if(cape)cape.userData.cape=true;
      const hem=add(chest,capeGeometry(.47,level===5?.65:.56,true),trim);if(hem)hem.userData.cape=true;
      for(const side of [-1,1])add(chest,new THREE.SphereGeometry(.022,10,8),trim,side*.105,.15,-.12,true);
      // A low worked-metal circlet reads as a crown rather than oversized horns.
      const crownGeometry=new THREE.CylinderGeometry(.163,.166,.048,40,2,true),pos=crownGeometry.attributes.position;
      for(let i=0;i<pos.count;i++)if(pos.getY(i)>0){const angle=Math.atan2(pos.getZ(i),pos.getX(i));pos.setY(i,.024+Math.pow(.5+.5*Math.cos(angle*5),5)*.042);}
      crownGeometry.computeVertexNormals();add(bones.head,crownGeometry,trim,0,.261,0,true);
      for(let i=0;i<5;i++){
        const angle=i*Math.PI*2/5,gem=add(bones.head,new THREE.SphereGeometry(.016,10,8),level===5?'#94c9d7':'#b8d6b5',Math.cos(angle)*.166,.268,Math.sin(angle)*.166,true);
        if(gem)gem.scale.y=1.25;
      }
    }
  }
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const inv = new THREE.Quaternion();
  const shoulder = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const parentQ = new THREE.Quaternion();
  const localTarget = new THREE.Vector3();
  let disposed = false;
  let lastMode = 'idle';
  let blend = 0;
  const phase = index * 1.731;

  function rotate(name, x, y = 0, z = 0, smoothing = 1) {
    const bone = bones[name]; if (!bone) return;
    const rest = resting.get(bone);
    quat.setFromEuler(euler.set(x, y, z));
    quat.premultiply(rest.quaternion);
    bone.quaternion.slerp(quat, smoothing);
  }
  function pointBone(bone, child, target, weight = 1) {
    if (!bone || !child) return;
    bone.getWorldPosition(shoulder);
    direction.copy(target).sub(shoulder).normalize();
    bone.parent.getWorldQuaternion(parentQ);
    direction.applyQuaternion(inv.copy(parentQ).invert());
    quat.setFromUnitVectors(localTarget.copy(child.position).normalize(), direction);
    bone.quaternion.slerp(quat, weight);
    bone.updateWorldMatrix(false, true);
  }
  function arm(side, target, weight = 1) {
    const upper = bones[`${side}UpperArm`], lower = bones[`${side}LowerArm`], wrist = bones[`${side}Hand`];
    if (!upper || !lower || !wrist) return;
    upper.getWorldPosition(shoulder); lower.getWorldPosition(elbow); wrist.getWorldPosition(hand);
    const a = shoulder.clone();
    const l1 = a.distanceTo(elbow), l2 = elbow.distanceTo(hand);
    const destination = group.localToWorld(target.clone());
    const delta = destination.clone().sub(a);
    const distance = clamp(delta.length(), .025, (l1 + l2) * .995);
    const axis = delta.normalize();
    const along = clamp((l1 * l1 - l2 * l2 + distance * distance) / (2 * distance), .005, l1);
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    // VRM0's anatomical left becomes +X after its forward correction.
    pole.set(side === 'left' ? .9 : -.9, -.4, -.15).applyQuaternion(group.getWorldQuaternion(parentQ));
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const elbowGoal = a.clone().addScaledVector(axis, along).addScaledVector(pole, height);
    const handGoal = a.clone().addScaledVector(axis, distance);
    pointBone(upper, lower, elbowGoal, weight);
    pointBone(lower, wrist, handGoal, weight);
    rotate(`${side}Hand`, -.08, side === 'left' ? -.16 : .16, 0, weight);
    for (const finger of ['Index','Middle','Ring','Little']) for (const [segment, angle] of [['Proximal', .75], ['Intermediate', .92], ['Distal', .58]]) rotate(`${side}${finger}${segment}`, 0, 0, (side === 'left' ? 1 : -1) * angle, weight);
    rotate(`${side}ThumbProximal`, -.15, side === 'left' ? -.55 : .55, side === 'left' ? .25 : -.25, weight);
  }
  function handWorld(side, target = new THREE.Vector3()) {
    const name = side === 'right' || side === 'rightHand' ? 'rightHand' : 'leftHand';
    if (bones[name]) return bones[name].getWorldPosition(target);
    return group.getWorldPosition(target);
  }
  function pose(dt, time, options = {}) {
    if (disposed) return;
    dt = Math.min(.1, Number(dt) || 1 / 30);
    const mode = options.repairing ? 'repair' : options.success ? 'success' : options.miss ? 'miss' : options.fight ? 'pull' : options.walking ? 'walk' : 'idle';
    for(const part of outfitParts)if(part.userData.cape){part.rotation.z=Math.sin(time*1.8+phase)*.035;part.rotation.x=Math.sin(time*2.1+phase)*.025;}
    const weight = 1 - Math.exp(-dt * 9);
    const stand = mode === 'success' ? 1 : mode === 'pull' ? .95 : mode === 'repair' ? .35 : options.seated ? .12 : 1;
    blend = THREE.MathUtils.damp(blend, stand, 6, dt);
    const pull = mode === 'pull' ? Math.sin(time * 3.2 + phase) : 0;
    const breathe = Math.sin(time * 1.55 + phase);
    const hip = bones.hips;
    if (hip) {
      const base = resting.get(hip).position;
      hip.position.y = THREE.MathUtils.damp(hip.position.y, base.y - .44 * (1 - blend) + breathe * .003, 8, dt);
      hip.position.z = THREE.MathUtils.damp(hip.position.z, base.z + (mode === 'pull' ? .055 + pull * .016 : 0), 8, dt);
    }
    const legAngle = 1.47 * (1 - blend) + (mode === 'pull' ? .2 : 0);
    for (const side of ['left','right']) {
      const sign = side === 'left' ? 1 : -1;
      rotate(`${side}UpperLeg`, mode==='walk'?Math.sin(time*8+sign*Math.PI/2)*.53:legAngle, sign * -.05, sign * .035, weight);
      rotate(`${side}LowerLeg`, mode==='walk'?-Math.max(0,-Math.sin(time*8+sign*Math.PI/2))*.7:-legAngle+.03, 0, 0, weight);
      rotate(`${side}Foot`, -.025, sign * .025, 0, weight);
    }
    const lean = mode === 'repair' ? -.37 : mode === 'miss' ? -.23 : mode === 'pull' ? -.12 + pull * .055 : -.08;
    rotate('spine', lean, mode === 'pull' ? Math.sin(time * 1.5) * .035 : Math.sin(time * .37 + phase) * .025, 0, weight);
    rotate('chest', mode === 'pull' ? -.04 + pull * .04 : breathe * .007, 0, 0, weight);
    rotate('neck', mode === 'repair' || mode === 'miss' ? -.24 : .04, 0, 0, weight);
    rotate('head', mode === 'pull' ? -.08 : mode === 'success' ? .10 : -.025, Math.sin(time * .4 + phase) * .035, mode === 'miss' ? .09 : 0, weight);
    group.updateMatrixWorld(true);
    const left = options.rodGripLeft?.isVector3 ? options.rodGripLeft.clone() : new THREE.Vector3(.12, 1.15 + blend * .61 + pull * .04, .52 + (mode === 'pull' ? .035 * pull : 0));
    const right = options.rodGripRight?.isVector3 ? options.rodGripRight.clone() : new THREE.Vector3(-.12, 1.12 + blend * .61 + pull * .04, .5 + (mode === 'pull' ? .035 * pull : 0));
    if (mode === 'pull' && !options.rodGripLeft) {
      left.y += Math.sin(time * 7.5 + phase) * .028;
      left.z += Math.cos(time * 7.5 + phase) * .028;
    }
    if (mode === 'success') { right.set(-.2, 2.20, .25); left.set(.13, 1.72, .4); }
    if (mode === 'repair') { left.set(.11, .98, .55); right.set(-.09 + Math.sin(time * 8) * .025, .98, .58); }
    arm('left', left, weight); arm('right', right, weight);
    const cycle = (time + phase) % 4.7;
    const blink = Math.max(0, 1 - Math.abs(cycle - .085) / .085);
    for (const mesh of morphMeshes) {
      const values = mesh.morphTargetInfluences;
      values[0] = blink; values[1] = mode === 'success' ? .65 : .08;
      values[2] = mode === 'miss' || mode === 'repair' ? .55 : 0;
      values[3] = mode === 'pull' ? .22 + Math.abs(pull) * .16 : mode === 'success' ? .35 : 0;
    }
    group.updateMatrixWorld(true);
    lastMode = mode;
    return { leftHand: handWorld('left'), rightHand: handWorld('right'), mode };
  }
  function dispose() {
    if (disposed) return; disposed = true;
    const skeletons = new Set();
    model.traverse(node => { if (node.skeleton) skeletons.add(node.skeleton); });
    for (const skeleton of skeletons) skeleton.dispose?.();
    clearOutfit();
    for (const material of ownedMaterials) material.dispose();
    hats.traverse(node => node.geometry?.dispose());
    group.removeFromParent();
  }
  setOutfit(0);pose(1, 0, {});
  return { group, pose, setOutfit, handWorld, dispose, bones, variant, get mode() { return lastMode; }, standingHeight: 2.65 };
}

function createFishingHat(index, variant, ownedMaterials) {
  const group = new THREE.Group();
  group.position.y = .23;
  const color = index % 3 === 0 ? '#c9a969' : index % 3 === 1 ? '#6b7854' : '#947454';
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: .95 });
  const band = new THREE.MeshStandardMaterial({ color: '#3e4835', roughness: .8 });
  ownedMaterials.add(cloth); ownedMaterials.add(band);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(.135, .185, .11, 24), cloth);
  crown.position.y = .04;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.255, .28, .018, 32), cloth);
  brim.position.y = -.02;
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(.17, .179, .028, 24), band);
  ribbon.position.y = .012;
  group.add(crown, brim, ribbon);
  group.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
  // Some avatars keep visible hair/cap diversity instead of identical hats.
  group.visible = index % 4 !== 2 && variant === 'male';
  return group;
}

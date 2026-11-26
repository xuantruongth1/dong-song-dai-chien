import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Optional asset-authoring utility. The ready-to-run GLBs are already included.
// Give a directory containing fumiriya.vrm and shino.vrm; originals are read-only.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceArg=process.argv[2]||process.env.AVATAR_SOURCE_DIR;
if(!sourceArg)throw new Error('Usage: node tools/repack-avatars.mjs <directory-with-fumiriya.vrm-and-shino.vrm>. See public/assets/characters/CREDITS.md.');
const source = path.resolve(sourceArg);
const destination = path.join(root, 'public/assets/characters');
fs.mkdirSync(destination, { recursive: true });
const lengths = { SCALAR:1, VEC2:2, VEC3:3, VEC4:4, MAT4:16 };
const bytes = { 5120:1, 5121:1, 5122:2, 5123:2, 5125:4, 5126:4 };
const read = (buffer, offset, type) => type === 5120 ? buffer.readInt8(offset) : type === 5121 ? buffer.readUInt8(offset) : type === 5122 ? buffer.readInt16LE(offset) : type === 5123 ? buffer.readUInt16LE(offset) : type === 5125 ? buffer.readUInt32LE(offset) : buffer.readFloatLE(offset);
const results=[];
for (const [id, filename] of [['male','fumiriya.vrm'],['female','shino.vrm']]) {
  const input=fs.readFileSync(path.join(source,filename));
  const jsonLength=input.readUInt32LE(12);
  const original=JSON.parse(input.subarray(20,20+jsonLength).toString());
  const binary=input.subarray(20+jsonLength+8);
  const output={asset:{version:'2.0',generator:'Dòng Sông Đại Chiến / approved CC0 avatar repack'},scene:original.scene||0,scenes:structuredClone(original.scenes),nodes:structuredClone(original.nodes),skins:structuredClone(original.skins),materials:structuredClone(original.materials),textures:structuredClone(original.textures),samplers:structuredClone(original.samplers),meshes:[],accessors:[],bufferViews:[],images:[],buffers:[{byteLength:0}],extras:{license:'CC0-1.0',sourceTitle:original.extensions.VRM.meta.title,author:'pixiv Inc. / VRoid Project',humanBones:Object.fromEntries(original.extensions.VRM.humanoid.humanBones.map(b=>[b.bone,original.nodes[b.node].name])),expressions:{blink:0,joy:1,sorrow:2,mouth:3}}};
  const chunks=[];let binaryOffset=0;
  function view(data,target){const pad=(4-data.length%4)%4;const index=output.bufferViews.length;output.bufferViews.push({buffer:0,byteOffset:binaryOffset,byteLength:data.length,...(target?{target}:{})});chunks.push(data,Buffer.alloc(pad));binaryOffset+=data.length+pad;return index;}
  function accessor(index,vertices,target){const a=original.accessors[index];if(a.sparse)throw Error('Sparse avatar accessor requires explicit conversion');const src=original.bufferViews[a.bufferView],stride=src.byteStride||lengths[a.type]*bytes[a.componentType],element=lengths[a.type]*bytes[a.componentType];const count=vertices?vertices.length:a.count;const data=Buffer.alloc(count*element);for(let i=0;i<count;i++){const at=(src.byteOffset||0)+(a.byteOffset||0)+(vertices?vertices[i]:i)*stride;binary.copy(data,i*element,at,at+element);}const out={componentType:a.componentType,count,type:a.type,bufferView:view(data,target),...(a.normalized?{normalized:true}:{})};if(a.type==='VEC3'&&a.componentType===5126){out.min=[Infinity,Infinity,Infinity];out.max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<count;i++)for(let k=0;k<3;k++){const n=data.readFloatLE((i*3+k)*4);out.min[k]=Math.min(out.min[k],n);out.max[k]=Math.max(out.max[k],n);}}const result=output.accessors.length;output.accessors.push(out);return result;}
  for (const skin of output.skins) skin.inverseBindMatrices=accessor(skin.inverseBindMatrices);
  const expressionGroups=original.extensions.VRM.blendShapeMaster.blendShapeGroups;
  const targets=['blink','joy','sorrow','a'].map(name=>expressionGroups.find(g=>g.presetName===name)?.binds?.[0]?.index);
  for (const mesh of original.meshes) {
    const result={name:mesh.name,primitives:[]};
    for(const primitive of mesh.primitives){const idx=original.accessors[primitive.indices],src=original.bufferViews[idx.bufferView];const oldToNew=new Map(),vertices=[],indices=[];for(let i=0;i<idx.count;i++){const v=read(binary,(src.byteOffset||0)+(idx.byteOffset||0)+i*bytes[idx.componentType],idx.componentType);if(!oldToNew.has(v)){oldToNew.set(v,vertices.length);vertices.push(v);}indices.push(oldToNew.get(v));}const typed=vertices.length>65535?new Uint32Array(indices):new Uint16Array(indices);const indicesAccessor=output.accessors.length;output.accessors.push({componentType:vertices.length>65535?5125:5123,count:indices.length,type:'SCALAR',bufferView:view(Buffer.from(typed.buffer),34963)});const p={material:primitive.material,indices:indicesAccessor,attributes:Object.fromEntries(Object.entries(primitive.attributes).map(([key,index])=>[key,accessor(index,vertices,34962)]))};if(primitive.targets?.length){p.targets=targets.map(index=>Object.fromEntries(Object.entries(primitive.targets[index]||primitive.targets[0]).map(([key,a])=>[key,accessor(a,vertices,34962)])));result.weights=[0,0,0,0];}result.primitives.push(p);}
    output.meshes.push(result);
  }
  for(const node of output.nodes){delete node.extensions;if(node.weights)node.weights=[0,0,0,0];}
  const usedTextures=new Set();
  function collect(o){if(!o||typeof o!=='object')return;for(const [key,value]of Object.entries(o)){if(/Texture$/.test(key)&&value&&Number.isInteger(value.index))usedTextures.add(value.index);else collect(value);}}
  for(const material of output.materials){delete material.extensions;material.pbrMetallicRoughness||={};material.pbrMetallicRoughness.roughnessFactor=.84;material.pbrMetallicRoughness.metallicFactor=0;collect(material);}
  const textureMap=new Map([...usedTextures].map((old,i)=>[old,i]));
  const imageMap=new Map();
  output.textures=[...usedTextures].map(index=>{const texture=structuredClone(original.textures[index]);const old=texture.source;if(!imageMap.has(old)){const image=structuredClone(original.images[old]),v=original.bufferViews[image.bufferView];image.bufferView=view(binary.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength));imageMap.set(old,output.images.length);output.images.push(image);}texture.source=imageMap.get(old);return texture;});
  function remap(o){if(!o||typeof o!=='object')return;for(const [key,value]of Object.entries(o)){if(/Texture$/.test(key)&&value&&Number.isInteger(value.index))value.index=textureMap.get(value.index);else remap(value);}}
  output.materials.forEach(remap);output.buffers[0].byteLength=binaryOffset;
  const rawJson=Buffer.from(JSON.stringify(output));const json=Buffer.concat([rawJson,Buffer.alloc((4-rawJson.length%4)%4,32)]);const bin=Buffer.concat(chunks);const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+json.length+8+bin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(bin.length,0);binHeader.writeUInt32LE(0x004e4942,4);const final=Buffer.concat([header,json,binHeader,bin]);const target=path.join(destination,`angler-${id}.glb`);fs.writeFileSync(target,final);
  const info={id,source:filename,title:output.extras.sourceTitle,bytesBefore:input.length,bytesAfter:final.length,triangles:output.meshes.reduce((sum,m)=>sum+m.primitives.reduce((n,p)=>n+output.accessors[p.indices].count/3,0),0),vertices:output.meshes.reduce((sum,m)=>sum+m.primitives.reduce((n,p)=>n+output.accessors[p.attributes.POSITION].count,0),0),bones:Object.keys(output.extras.humanBones).length};results.push(info);console.log(info);
}
fs.writeFileSync(path.join(destination,'manifest.json'),JSON.stringify({license:'CC0-1.0',convertedOn:'2026-11-24',models:results},null,2));

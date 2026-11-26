import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {MC_LINES} from '../src/server.js';
import {createVietnameseSynthesizer} from '../src/voice.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const target=path.join(root,'resources/voice');fs.mkdirSync(target,{recursive:true});
const service=createVietnameseSynthesizer();let available=0,failures=0;
try{
 for(const voice of ['vi-VN-NamMinhNeural','vi-VN-HoaiMyNeural'])for(const text of Object.values(MC_LINES)){
  const filename=crypto.createHash('sha256').update(`${voice}|${text}`).digest('hex').slice(0,32)+'.mp3';
  const cached=path.join(root,'data/tts',filename),out=path.join(target,filename);
  try{if(!fs.existsSync(out)){const bytes=fs.existsSync(cached)?fs.readFileSync(cached):await service.synthesize(text,voice);fs.writeFileSync(out,bytes);}available++;console.log('MC template',voice,available);}
  catch{failures++;console.log('MC template unavailable',voice);}
 }
}finally{service.close();}
fs.writeFileSync(path.join(target,'manifest.json'),JSON.stringify({voices:['vi-VN-NamMinhNeural','vi-VN-HoaiMyNeural'],available,failures,description:'Only generic MC lines. No names or personal recordings.'},null,2));
console.log({available,failures});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function harness(){
  class Element{
    constructor(){this.children=[];this.hidden=false;this.style={};this.classes=new Set();this.classList={toggle:(name,on)=>{if(on===undefined? !this.classes.has(name):on)this.classes.add(name);else this.classes.delete(name);},add:name=>this.classes.add(name),remove:name=>this.classes.delete(name)};}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=[...items];this.textContent='';}
    setAttribute(name,value){this[name]=value;}
    get textContent(){return (this.text||'')+this.children.map(c=>c.textContent||'').join('');}
    set textContent(value){this.text=String(value);this.children=[];}
    get offsetWidth(){return 100;}
  }
  const nodes=new Map(),timers=[];let now=100000;
  const doc={getElementById:id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},createElement:()=>new Element(),createTextNode:text=>({textContent:text})};
  const context={document:doc,window:{},Date:class extends Date{static now(){return now;}},Intl,URLSearchParams,location:{search:''},setInterval:fn=>timers.push(fn)};
  vm.runInNewContext(fs.readFileSync(new URL('../public/hud.js',import.meta.url),'utf8'),context);
  return {hud:context.window.RiverHUD,node:doc.getElementById,advance:ms=>{now+=ms;for(const fn of timers)fn();},get now(){return now;}};
}
const fish={name:'Cá lăng',kg:12.35,rarity:2};
function snapshot(h,extra={}){return {now:h.now,mode:'demo',players:[],rods:[],giftBoard:[],leaders:{weight:[]},camera:{mode:'tour'},settings:{},recentCatches:[],...extra};}

test('featured catch has one celebration and does not repeat in the catch feed',()=>{
  const h=harness(),hero={id:'r1',at:h.now,until:h.now+4500,playerId:'a',playerName:'An',success:true,spotlight:true,fish};
  const other={id:'r2',at:h.now,playerName:'Bình',success:true,fish:{name:'Cá diếc',kg:.25,rarity:0}};
  h.hud.render(snapshot(h,{result:hero,recentCatches:[hero,other]}));
  assert.equal(h.node('catch-result').hidden,false);
  assert.equal(h.node('result-name').textContent,'Cá lăng');
  assert.equal(h.node('catch-feed').children.length,1);
  assert.match(h.node('catch-feed').textContent,/Bình/);
  assert.doesNotMatch(h.node('catch-feed').textContent,/An/);
});

test('ambient catch celebration suppresses the follow card and expiry restores it',()=>{
  const h=harness(),hero={id:'r1',at:h.now,playerId:'a',playerName:'An',success:true,spotlight:false,fish};
  h.hud.render(snapshot(h,{players:[{id:'a',name:'An',rodName:'Gỗ',kg:12.35,count:1}],camera:{mode:'follow',playerId:'a'},recentCatches:[hero]}));
  assert.equal(h.node('catch-result').hidden,false);
  assert.equal(h.node('angler-card').hidden,true);
  h.advance(4100);
  assert.equal(h.node('catch-result').hidden,true);
  assert.equal(h.node('angler-card').hidden,false);
});

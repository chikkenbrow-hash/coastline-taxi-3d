/* Integration regression for game logic with a deterministic clock and instrumented browser/GL surface.
 * Run: node test-bugs.cjs (or node tools/test-bugs.cjs). No production debug hooks are exposed.
 */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=fs.existsSync(path.join(__dirname,'index.html'))?__dirname:path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),shader=fs.readFileSync(path.join(root,'graphics-upgrade.js'),'utf8');
const normalize=v=>JSON.parse(JSON.stringify(v));
let total=0;function check(name,fn){fn();total++;console.log('PASS '+name)}
function launch({saved,webgl=true,level=0}={}){
 let now=1000,storage=new Map(),elements=new Map(),events={},docEvents={},raf=[],draws=[],calls=[],glAvailable=webgl,random=.75,rect={width:390,height:844,left:0,top:0};
 if(saved!==undefined)storage.set('coastline-garage-v1',JSON.stringify(saved));
 const ctx=new Proxy({},{get(o,k){if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop(){}});return o[k]||(()=>{});},set(o,k,v){o[k]=v;return true}});
 let id=0;const constants=new Map(),extension={vertexAttribDivisorANGLE(){},drawArraysInstancedANGLE(...a){draws.push(a)}};
 const gl=new Proxy({
 getExtension:n=>n==='ANGLE_instanced_arrays'?extension:n==='OES_standard_derivatives'?{}:n==='OES_texture_half_float'?{HALF_FLOAT_OES:0x8d61}:n==='EXT_color_buffer_half_float'?{}:null,
 createBuffer:()=>++id,createProgram:()=>++id,createShader:()=>++id,createTexture:()=>++id,createFramebuffer:()=>++id,createRenderbuffer:()=>++id,
 getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:(p,n)=>({aPos:0,aColor:1,aLocal:0,aShade:1,aCenter:2,aScale:3,aRot:4,aTint:5,aNight:6,aRainSeed:7,aQuad:0}[n]??-1),getUniformLocation:(p,n)=>n,getParameter:()=>8,checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
 get drawingBufferWidth(){return Math.round(rect.width)},get drawingBufferHeight(){return Math.round(rect.height)},drawArrays(...a){draws.push(a)},viewport(...a){calls.push(['viewport',...a])},useProgram(p){calls.push(['program',p])}
 },{get(o,k){if(k in o)return o[k];if(typeof k==='string'&&k.toUpperCase()===k){if(!constants.has(k))constants.set(k,++id+100);return constants.get(k)}return ()=>{}}});
 function el(id=''){
  const cls=new Set(),handlers={};
  return {id,textContent:'',innerHTML:'',style:{},dataset:{},width:0,height:0,disabled:false,
   classList:{add:k=>cls.add(k),remove:k=>cls.delete(k),contains:k=>cls.has(k),toggle(k,v){if(v===undefined)v=!cls.has(k);v?cls.add(k):cls.delete(k)}},
   addEventListener:(name,fn)=>(handlers[name]??=[]).push(fn),emit(name,e={}){for(const fn of handlers[name]||[])fn(e);this['on'+name]?.(e)},
   querySelector(){return el()},querySelectorAll(){return[]},getContext:t=>t==='webgl'?(glAvailable?gl:null):ctx,getBoundingClientRect:()=>id==='joystick'?{width:128,height:128,left:0,top:700}:{...rect},
   setPointerCapture(){},setAttribute(){},removeAttribute(){},focus(){},insertAdjacentHTML(){},matches(){return false},closest(){return null}};
 }
 for(const m of html.matchAll(/\bid="([^"]+)"/g))elements.set(m[1],el(m[1]));
 const buttons=[...html.matchAll(/<button[^>]*data-key="([^"]+)"[^>]*>/g)].map(m=>{const b=el('button-'+m[1]);b.dataset.key=m[1];return b});
 assert.ok(buttons.length>=4);
 const document={hidden:false,getElementById:id=>{if(!elements.has(id))throw Error('Missing element '+id);return elements.get(id)},querySelectorAll:q=>q==='[data-key]'?buttons:[],querySelector:()=>el(),addEventListener:(name,fn)=>(docEvents[name]??=[]).push(fn),createElement:()=>el(),body:el('body')};
 const math=Object.create(Math);math.random=()=>random;
 const s={document,location:{search:'?level='+level+'&performance=smooth'},URLSearchParams,Math:math,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},performance:{now:()=>now},console,devicePixelRatio:1,requestAnimationFrame:f=>raf.push(f),setTimeout(){},clearTimeout(){},matchMedia:()=>({matches:true}),ResizeObserver:undefined,addEventListener:(name,fn)=>(events[name]??=[]).push(fn),navigator:{}};
 s.window=s;vm.createContext(s);vm.runInContext(shader,s);
 const hooks=`globalThis.test={state:()=>({phase,z,offset,velocity,time,rides,stage,target,lane,profile,keys,joy,pointer,gl:!!gl,chunk,gameMode,best,jump,tb,W,H,dpr,duel}),patch:o=>{if('z'in o)z=o.z;if('offset'in o)offset=o.offset;if('velocity'in o)velocity=o.velocity;if('time'in o)time=o.time;if('target'in o)target=o.target;if('lane'in o)lane=o.lane;if('stage'in o)stage=o.stage;if('jump'in o)jump=o.jump;if('traffic'in o)traffic=o.traffic;if('level'in o)profile.level=o.level;if('xp'in o)profile.xp=o.xp},update,render,changeWorld,finishDuel,reset,resize,worlds:WORLDS.map(w=>w.id),models:MODELS.map(m=>m.id),checkWorld:id=>{changeWorld(id);scenery(z);if(!staticMesh.every(Number.isFinite))throw Error('Non-finite mesh: '+id);return staticCount},checkModel:id=>{profile.selected=id;verts=[];drawPlayer(mid(z)+offset);if(!verts.length||!verts.every(Number.isFinite))throw Error('Invalid vehicle: '+id);return verts.length},materialTags:id=>{profile.selected=id;verts=[];nightTags=[];drawPlayer(mid(z)+offset);const tags=[...nightTags];if(tags.length!==verts.length/6)throw Error('material vertex mismatch');nightTags=null;return {tags,cleared:!carSurface&&carMaterialOverride===0}},cache:()=>({softCombinedKey,chunk,colorCache:colorCache.size}),traffic:()=>traffic};`;
 const match=html.match(/<script>([\s\S]*)<\/script>/);assert.ok(match);
 const script=match[1].replace(/\}\)\(\);\s*$/,hooks+'})();');assert.notEqual(match[1],script);vm.runInContext(script,s);
 const $=document.getElementById;
 const ev=(props={})=>({...props,preventDefault(){},target:null,repeat:false});
 const tick=(n=1,ms=1000/60)=>{for(let i=0;i<n;i++){now+=ms;let work=raf;raf=[];for(const f of work)f(now)}};
 const key=(name,key)=>{for(const fn of docEvents[name]||[])fn(ev({key}))};
 const ptr=(target,name,id,x=20,y=20)=>target.emit(name,ev({pointerId:id,clientX:x,clientY:y}));
 const click=id=>$(id).onclick?.(ev());
 return {s,$,buttons,storage,draws,calls,state:()=>normalize(s.test.state()),tick,key,ptr,click,start:(id='start')=>{click(id);tick(2);assert.equal(s.test.state().phase,'play')},button:k=>buttons.find(b=>b.dataset.key===k),hidden:()=>{document.hidden=true;for(const fn of docEvents.visibilitychange||[])fn(ev());document.hidden=false},glLost:()=>{glAvailable=false;$('gl').emit('webglcontextlost',ev())},glRestored:()=>{glAvailable=true;$('gl').emit('webglcontextrestored',ev())},resize:(w,h)=>{rect={...rect,width:w,height:h};s.test.resize()},random:v=>{random=v}};
}
const a=launch();
check('start initializes timer and HUD',()=>{a.start();assert.equal(a.state().time,70);assert.equal(a.state().rides,0);assert.equal(Number(a.$('time').textContent),70);});
check('200 ms frames preserve simulation time in safe substeps',()=>{let before=a.state().time;a.tick(5,200);assert.ok(Math.abs((before-a.state().time)-1)<.01);});
check('multitouch + keyboard release independently',()=>{a.key('keydown','w');a.ptr(a.button('gas'),'pointerdown',11);a.ptr(a.button('gas'),'pointerdown',12);a.ptr(a.button('gas'),'pointerup',11);assert.equal(a.state().keys.gas,true);a.key('keyup','w');assert.equal(a.state().keys.gas,true);a.ptr(a.button('gas'),'pointercancel',12);assert.equal(a.state().keys.gas,false)});
check('joystick does not switch fingers or cancel on another pointer',()=>{const j=a.$('joystick');a.ptr(j,'pointerdown',14,105,764);let before=a.state().joy;assert.ok(before>.5);a.ptr(j,'pointerdown',15,0,764);a.ptr(j,'pointerup',15);assert.equal(a.state().pointer,14);assert.equal(a.state().joy,before);a.ptr(j,'pointercancel',14);assert.equal(a.state().joy,0)});
check('pause, garage, hidden app and resume clear held keys',()=>{a.ptr(a.button('turbo'),'pointerdown',21);a.click('pause');assert.equal(a.state().phase,'pause');assert.equal(a.button('turbo').classList.contains('active'),false);a.key('keydown','ArrowUp');assert.equal(a.state().keys.gas,undefined);let t=a.state().time;a.tick(3,200);assert.equal(a.state().time,t);a.click('start');a.key('keydown','ArrowRight');a.click('garageBtn');assert.equal(a.state().phase,'shop');assert.deepEqual(a.state().keys,{});a.click('garageClose');assert.equal(a.state().phase,'play');a.hidden();assert.equal(a.state().phase,'pause');a.click('start');assert.equal(a.state().phase,'play')});
check('classic pickup, delivery, XP and saved coins',()=>{let before=a.state();a.s.test.patch({z:109,target:110,lane:2.1,offset:2.1,velocity:0,traffic:[]});a.s.test.update(.016);let b=a.state();assert.equal(b.stage,1);assert.ok(b.profile.coins>=before.profile.coins+15);a.s.test.patch({z:b.target,offset:b.lane,traffic:[]});a.s.test.update(.016);let c=a.state();assert.equal(c.rides,1);assert.ok(c.profile.coins>=b.profile.coins+85);assert.equal(JSON.parse(a.storage.get('coastline-garage-v1')).coins,c.profile.coins)});
check('traffic collision is registered with finite positions',()=>{if(a.state().phase==='world')a.click('start');a.s.test.patch({z:20,offset:0,velocity:15,time:60,traffic:[{kind:'sedan',color:'#112233',z:22,lane:0,vel:0,cruise:0,passed:false}]});a.s.test.update(.016);let b=a.state();assert.ok(Number.isFinite(b.z)&&b.velocity<15);assert.ok(b.time<59)});
check('all worlds and vehicle models generate valid meshes',()=>{a.s.test.patch({level:10000});const w=a.s.test.worlds.map(id=>a.s.test.checkWorld(id));const m=a.s.test.models.map(id=>a.s.test.checkModel(id));assert.ok(w.length>=42&&w.every(n=>n>0));assert.ok(m.every(n=>n>0));console.log('  '+w.length+' worlds; '+m.length+' vehicles')});
check('detailed player meshes are finite and bounded on every model',()=>{a.s.TaxiGraphics.setLevel(9);const counts=a.s.test.models.map(id=>a.s.test.checkModel(id)/18);assert.ok(counts.every(n=>n>0&&n<7000));const classic=a.s.test.checkModel('classic')/18;a.s.TaxiGraphics.setLevel(0);assert.ok(classic>a.s.test.checkModel('classic')/18);console.log('  '+counts.length+' upgraded models; '+Math.max(...counts)+' max triangles; '+classic+' classic triangles')});
check('explicit PBR face IDs and emissive tags stay distinct',()=>{a.s.TaxiGraphics.setLevel(9);const t=a.s.test.materialTags('classic');assert.ok(t.cleared);for(const id of [-1,-2,-3,-4,-5,-6,4,5,6])assert.ok(t.tags.includes(id),'missing material '+id);a.s.TaxiGraphics.setLevel(0);assert.ok(a.s.test.materialTags('classic').tags.every(v=>v>=0));});
check('duel end and retry initialize HUD without stale state',()=>{a.s.test.reset('duel');a.s.test.finishDuel(false,'Test');assert.equal(a.state().phase,'over');a.click('duelStart');assert.equal(a.state().gameMode,'duel');assert.equal(a.state().time,65);assert.equal(Number(a.$('time').textContent),65);assert.equal(Number(a.$('rides').textContent),0)});
const b=launch({level:9,webgl:false,saved:{coins:1234,owned:['classic','invalid'],selected:'classic',styles:{paints:null,rims:'broken'},cars:{classic:{paint:'default',upgrades:{speed:'NaN',turbo:3,jump:999,handling:-5}}},level:2,xp:30}});
check('corrupt save fields repaired without losing valid coins/XP/upgrades',()=>{let p=b.state().profile;assert.equal(p.coins,1234);assert.equal(p.xp,30);assert.equal(p.level,2);assert.equal(p.cars.classic.upgrades.turbo,3);assert.equal(p.cars.classic.upgrades.speed,0);assert.equal(p.cars.classic.upgrades.jump,5);assert.equal(p.cars.classic.upgrades.handling,0);assert.ok(Array.isArray(p.styles.paints));b.click('menuGarage');assert.equal(b.state().phase,'shop');b.click('garageClose');b.start();assert.equal(b.state().gl,false);b.tick(2)});
check('resizing and switching graphics in the fallback keeps the game running',()=>{b.resize(844,390);b.tick();assert.ok(b.state().W>b.state().H);b.click('pause');b.s.TaxiGraphics.setLevel(0);b.s.TaxiGraphics.setLevel(9);assert.equal(b.state().phase,'pause');b.click('start');b.tick();assert.equal(b.state().phase,'play')});
const c=launch({level:9,webgl:true});
check('WebGL context loss/restoration invalidates old buffers and keeps progress',()=>{c.start();let before=c.state();c.glLost();assert.equal(c.state().gl,false);c.tick(2);assert.equal(c.state().phase,'play');c.glRestored();assert.equal(c.state().gl,true);c.tick(2);assert.equal(c.state().phase,'play');assert.equal(c.state().profile.coins,before.profile.coins);assert.equal(c.s.TaxiGraphics.getStats().performance,'smooth');assert.ok(c.s.TaxiGraphics.getStats().drawCalls<25)});
console.log('All '+total+' integration scenarios passed.');

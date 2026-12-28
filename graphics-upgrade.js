/* Coastline Taxi graphics stages. Original renderer / simulation remain the reference.
   LEVEL 0: exact legacy path. LEVEL 1: deterministic supplemental geometry + HDR if supported.
   LEVEL 2: procedural PBR. LEVEL 3: warm dusk, sky IBL and cascaded shadows. LEVEL 4: dual-radius horizon AO. LEVEL 5: planar wet-road reflections. LEVEL 6: night emitters/bloom. LEVEL 7: volumetric mist. LEVEL 8: weather, velocity reprojection. LEVEL 9: ACES and film finish. */
(function (global) {
  'use strict';
  const SEED = 0x43545831;
  const params = new URLSearchParams(location.search);
  let preferred=9;try{const stored=global.localStorage?.getItem('coastline-graphics-level');if(stored!==null&&stored!==undefined)preferred=Number(stored)}catch(_){}
  let LEVEL = Math.max(0, Math.min(9, Math.trunc(params.has('level')?Number(params.get('level'))||0:preferred)||0));
  let quality='smooth';try{if(global.localStorage?.getItem('coastline-graphics-performance')==='full')quality='full'}catch(_){}if(params.get('performance')==='full'||params.get('performance')==='smooth')quality=params.get('performance');
  function setQuality(value,save=false){const next=value==='full'?'full':'smooth';if(save)try{global.localStorage?.setItem('coastline-graphics-performance',next)}catch(_){}if(next===quality)return;quality=next;for(const fn of listeners)fn(LEVEL);}
  const gradeFix=()=>LEVEL>=9?Math.max(0,Math.min(5,params.has('gradefix')?Number(params.get('gradefix'))||0:5)):0;
  const listeners = new Set();
  let stats = { level: LEVEL, instances: 0, batches: 0, drawCalls: 2, hdr: false, renderer: 'legacy' };
  function setLevel(value, save=false) {
    const next = Math.max(0, Math.min(9, Math.trunc(Number(value) || 0)));
    if(save)try{global.localStorage?.setItem('coastline-graphics-level',String(next))}catch(_){}
    if (LEVEL === next) return LEVEL;
    LEVEL = next; stats = { level: LEVEL, instances: 0, batches: 0, drawCalls: LEVEL===0?2:0, hdr: false, renderer: LEVEL===0?'legacy':'pending' };
    for (const fn of listeners) fn(LEVEL);
    return LEVEL;
  }
  function onLevel(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  const h32 = s => { let h=SEED; for (const c of String(s)) h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0; };
  function random(key, n) { let x=(key+Math.imul(n+1,0x9e3779b9))>>>0;x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return ((x^(x>>>15))>>>0)/4294967296; }
  const mix=(a,b,t)=>a+(b-a)*t;
  const rgb=hex=>{const n=parseInt(hex.slice(1),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
  const tint=(a,k)=>a.map(v=>v*k);
  const urban=new Set(['bay','neon','paris','china','italy','uk','uae','belgium','netherlands','germany','india','mexico','thailand','spain','korea','portugal','greece','turkey','vietnam','argentina','morocco','peru','indonesia','philippines','singapore','czechia','saudi']);
  const cold=new Set(['frozen','finland','norway','sweden','canada','austria','newzealand']);
  const arid=new Set(['canyon','egypt','chile','volcano','hell','saudi','morocco']);
  const palettes={
    bay:['#e4d7bf','#b9d1d6','#ccaa91','#8db2b6','#e0c3a6'],
    paris:['#d6c6ab','#c7b59d','#eadcbf','#b4b1a7','#baab9a'],
    neon:['#263652','#3b3d63','#273d51','#4c3a5e','#334866'],
    korea:['#405068','#7586a2','#526b83','#a6b0bd','#323f5c'],
    uae:['#8cb3c5','#cfdfdb','#d7c6a9','#9eb5b4','#789cba'],
    uk:['#ad7762','#b19b83','#8b6358','#c0b9a2','#b38b70'],
    china:['#b27550','#8e5a44','#c2ae84','#ba8f6c','#64908a'],
    italy:['#cdb592','#d1a588','#e3c9a6','#a69b83','#bca88f'],
    singapore:['#91adbe','#a9bbc1','#5d8596','#c3d6c7','#719ea1']
  };
  // Unit meshes with face light baked into the fourth component. Close props use real chamfers.
  const boxMesh=()=>{const v=[];const quad=(a,b,c,d,k)=>{for(const p of[a,b,c,a,c,d])v.push(...p,k)};const a=-.5,b=.5;quad([a,a,a],[b,a,a],[b,b,a],[a,b,a],.85);quad([b,a,b],[a,a,b],[a,b,b],[b,b,b],.92);quad([a,a,b],[a,a,a],[a,b,a],[a,b,b],.73);quad([b,a,a],[b,a,b],[b,b,b],[b,b,a],.94);quad([a,b,a],[b,b,a],[b,b,b],[a,b,b],1.10);quad([a,a,a],[a,a,b],[b,a,b],[b,a,a],.63);return new Float32Array(v)};
  const chamferMesh=()=>{const v=[],a=.5,b=.44;const tri=(p,q,r,k)=>{for(const x of[p,q,r])v.push(...x,k)};const quad=(p,q,r,s,k)=>{tri(p,q,r,k);tri(p,r,s,k)};const shade=(axis,s)=>axis===1?(s>0?1.12:.64):axis===0?(s>0?.94:.75):(s>0?.94:.85);const pt=(axis,s,axes,vals)=>{let p=[0,0,0];p[axis]=s*a;p[axes[0]]=vals[0];p[axes[1]]=vals[1];return p};for(let axis=0;axis<3;axis++)for(let s of[-1,1]){const axes=[0,1,2].filter(i=>i!==axis);quad(pt(axis,s,axes,[-b,-b]),pt(axis,s,axes,[b,-b]),pt(axis,s,axes,[b,b]),pt(axis,s,axes,[-b,b]),shade(axis,s))}for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){const k=3-i-j;for(let si of[-1,1])for(let sj of[-1,1]){const p=(ii,jj,kk)=>{let r=[0,0,0];r[i]=si*ii;r[j]=sj*jj;r[k]=kk;return r};quad(p(a,b,-b),p(a,b,b),p(b,a,b),p(b,a,-b),(shade(i,si)+shade(j,sj))/2)}}for(let sx of[-1,1])for(let sy of[-1,1])for(let sz of[-1,1])tri([sx*a,sy*b,sz*b],[sx*b,sy*a,sz*b],[sx*b,sy*b,sz*a],(shade(0,sx)+shade(1,sy)+shade(2,sz))/3);return new Float32Array(v)};
  const pineMesh=()=>{const v=[];for(let layer=0;layer<3;layer++){const y=-.38+layer*.23,r=.5*(1-layer*.22);for(let i=0;i<7;i++){const a=i*Math.PI*2/7,b=(i+1)*Math.PI*2/7;for(const p of[[Math.cos(a)*r,y,Math.sin(a)*r],[Math.cos(b)*r,y,Math.sin(b)*r],[0,y+.48,0]])v.push(...p,.77+i%3*.10)}}return new Float32Array(v)};
  const MESH={box:boxMesh(),bevel:chamferMesh(),pine:pineMesh()};
  // Each key is a single instance batch for that part type and geometry.
  function generate({z, mid, hill, theme, reduced=false}) {
    const groups = new Map(), worldKey=h32(theme.id), city=urban.has(theme.id), night=['neon','korea','singapore'].includes(theme.id);
    const colors=(palettes[theme.id]||['#c9b8a2','#aeb9b1','#d1c5ad','#9eadae','#b7a296']).map(rgb);
    const fog=theme.fog, frameColor=rgb(night?'#52627c':'#d7d9d4'), dark=rgb(night?'#253042':'#586970'), roof=rgb(night?'#292f49':'#7b8587');
    const counts={near:0,middle:0,far:0}; let minClearance=Infinity;
    function add(part, mesh, cx, cy, cz, sx, sy, sz, angle, color, lod) {
      if(![cx,cy,cz,sx,sy,sz,angle,...color].every(Number.isFinite)||Math.min(sx,sy,sz)<=0)return;
      // Entire oriented horizontal AABB is kept well outside the road/camera envelope.
      const clearance=Math.abs(cx-mid(cz))-Math.abs(Math.cos(angle))*sx*.5-Math.abs(Math.sin(angle))*sz*.5;
      if(clearance<8.5)return;
      minClearance=Math.min(minClearance,clearance);counts[lod]++;
      const id=part+'|'+mesh;let g=groups.get(id);if(!g){g={part,mesh,items:[]};groups.set(id,g)}
      g.items.push(cx,cy,cz,sx,sy,sz,Math.sin(angle),Math.cos(angle),...color);
    }
    function building(block,side,row,lod) {
      const k=h32(`${worldKey}:${block}:${side}:${row}`),rnd=n=>random(k,n), spacing=row===0?13.5:row===1?17:21;
      const zz=block*spacing+(rnd(0)-.5)*1.3, setback=(row===0?25:row===1?41:55)+(rnd(1)-.5)*2.1;
      const angle=Math.atan2(mid(zz+2)-mid(zz-2),4)+(rnd(2)-.5)*.045, ca=Math.cos(angle),sa=Math.sin(angle);
      const x=mid(zz)+side*setback,y=hill(zz)-.28, wide=6.9+rnd(3)*3.9, depth=spacing-2.6-rnd(4)*1.6;
      const floors=(row===0?5:row===1?7:9)+Math.floor(rnd(5)*(row===0?5:6)), height=2.1+floors*2.15;
      let c=tint(colors[Math.floor(rnd(6)*colors.length)],.83+rnd(7)*.30);
      if(lod==='far')c=c.map((v,i)=>mix(v,fog[i],.5));
      const local=(part,mesh,lx,ly,lz,sx,sy,sz,color)=>add(part,mesh,x+ca*lx+sa*lz,y+ly,zz-sa*lx+ca*lz,sx,sy,sz,angle,color,lod);
      const detailed=lod==='near'&&!reduced,nearWindows=lod==='near';
      local('building-shell',detailed?'bevel':'box',0,height*.5,0,wide,height,depth,c);
      if(lod==='far'){local('skyline-roof','box',0,height+.25,0,wide*.68,.5,depth*.62,tint(c,.87));return}
      local('roof-cornice',detailed?'bevel':'box',0,height+.07,0,wide+.30,.25,depth+.30,tint(c,1.10));
      local('roof-equipment','box',wide*.16,height+.7,depth*.18,wide*.25,1.2,depth*.26,roof);
      const face=-side*wide*.5, glass=rgb(night?'#71b8d2':'#456d85'), windowRows=nearWindows?floors:Math.max(3,Math.floor(floors/2));
      for(let f=0;f<windowRows;f++){
        const yy=2.45+(f+.5)*(height-2.75)/windowRows;
        const n=nearWindows?Math.max(3,Math.floor(depth/(detailed?1.65:1.86))):3;
        for(let j=0;j<n;j++){
          // Road-facing facade. Windows have a real recess effect via frame and darker glass.
          const lz=(j+.5)*depth/n-depth*.5, ww=depth/n*.63, hh=detailed?1.18:1.04;
          const lit=night&&rnd(50+f*11+j)>.52?rgb('#f6cb82'):tint(glass,.80+rnd(55+f*17+j)*.5);
          local('window-glass','box',face-side*.039,yy,lz,.105,hh,ww,lit);
          if(detailed){
            for(const q of[-1,1]){local('window-upright','bevel',face-side*.11,yy,lz+q*(ww*.5+.035),.14,hh+.14,.085,frameColor);local('window-crossbar','box',face-side*.11,yy+q*(hh*.5+.035),lz,.14,.08,ww+.2,frameColor)}
            local('window-crossbar','box',face-side*.115,yy,lz,.13,.048,ww,frameColor);
            if((f+j+block)%4===0&&f>0){local('balcony-slab','bevel',face-side*.36,yy-hh*.55-.08,lz,.75,.12,ww+.35,tint(c,.88));local('balcony-rail','box',face-side*.7,yy-hh*.24,lz,.075,.08,ww+.35,dark);for(const q of[-1,1])local('balcony-rail','box',face-side*.7,yy-hh*.4,lz+q*ww*.48,.075,.40,.06,dark)}
          }
        }
        // Forward-facing end of each building is visible from the chase camera.
        for(let j=0;j<(detailed?3:2);j++){const n2=detailed?3:2,lx=(j+.5)*wide/n2-wide*.5,ww=wide/n2*.63;local('window-glass','box',lx,yy,-depth*.5-.045,ww,1.13,.105,glass);if(detailed){for(const q of[-1,1]){local('window-upright','bevel',lx+q*(ww*.5+.035),yy,-depth*.5-.11,.085,1.27,.14,frameColor);local('window-crossbar','box',lx,yy+q*.635,-depth*.5-.11,ww+.17,.085,.14,frameColor)}}}
        local('floor-ledge',detailed?'bevel':'box',0,yy-1.0,0,wide+.16,.11,depth+.16,tint(c,1.09));
      }
      if(reduced&&lod==='near'&&row===0){
        local('streetlamp-pole','box',face-side*1.50,1.52,depth*.34,.16,3.05,.16,dark);
        local('streetlamp-arm','box',face-side*1.72,3.00,depth*.34,.61,.12,.17,dark);
        local('streetlamp-light','box',face-side*1.99,2.93,depth*.34,.30,.15,.29,tint(rgb('#fff0bc'),night?1.9:1.18));
      }
      if(detailed){
        local('drain-pipe','bevel',face-side*.14,height*.50,depth*.43,.14,height-.35,.15,dark);local('utility-wire','box',face-side*.18,height-.55,0,.045,.045,depth*.90,dark);
        local('door','bevel',face-side*.08,1.08,-depth*.2,.12,2.1,1.25,dark);
        local('shop-sign','bevel',face-side*.25,2.32,-depth*.2,.35,.37,2.6,rgb(['#397f82','#ad6452','#c6a45e','#527a9a'][Math.floor(rnd(30)*4)]));
        local('shop-sign-strip','box',face-side*.45,2.32,-depth*.2,.08,.08,1.55,frameColor);
        local('awning','bevel',face-side*.52,2.04,-depth*.2,1.02,.16,2.65,tint(c,1.13));
        // Parallel lamp row, outside the original road and roadside props.
        local('streetlamp-pole','bevel',face-side*1.50,1.52,depth*.34,.16,3.05,.16,dark);
        local('streetlamp-arm','bevel',face-side*1.72,3.00,depth*.34,.61,.12,.17,dark);
        local('streetlamp-light','bevel',face-side*1.99,2.93,depth*.34,.30,.15,.29,tint(rgb('#fff0bc'),night?1.9:1.18));
      }
    }
    if(city){
      // World-anchored grid; same coordinates every time. Only LOD changes with distance.
      for(let row=0;row<3;row++){
        const spacing=row===0?13.5:row===1?17:21;
        for(let i=Math.floor((z-19)/spacing);i<=Math.ceil((z+204)/spacing);i++)for(const side of[-1,1]){
          const d=i*spacing-z; const lod=row===0&&d<105?'near':row<2&&d<163?'middle':'far';
          building(i,side,row,lod);
        }
      }
    }else{
      // Preserve nature-themed worlds: region-matched scenic layers, no city towers in deserts/jungles.
      for(let row=0;row<3;row++)for(let i=Math.floor((z-15)/8);i<=Math.ceil((z+200)/8);i++)for(const side of[-1,1]){
        const k=h32(`${worldKey}:${row}:${i}:${side}`),r=n=>random(k,n),zz=i*8+(r(0)-.5)*3,x=mid(zz)+side*(19+row*14+r(1)*4),y=hill(zz),height=3+r(2)*8,lod=row===0&&zz-z<95?'near':row<2&&zz-z<155?'middle':'far',haze=lod==='far'?.45:0;
        let c=rgb(cold.has(theme.id)?'#689499':arid.has(theme.id)?'#a58b73':'#467961').map((v,j)=>mix(v,fog[j],haze));
        if(arid.has(theme.id)){add('scenic-rock',lod==='near'?'bevel':'box',x,y+height*.31,zz,3+r(3)*4,height*.62,3+r(4)*4,r(7)*1.5,c,lod)}else{add('scenic-canopy','pine',x,y+height*.56,zz,3+r(3)*3,height,3+r(4)*3,r(7)*1.5,c,lod);if(lod==='near')add('scenic-trunk','bevel',x,y+height*.16,zz,.36,height*.32,.36,0,rgb('#77705a'),lod)}
      }
    }
    const list=[...groups.values()].map(g=>({...g,data:new Float32Array(g.items),count:g.items.length/11,items:undefined}));
    return {groups:list,counts,total:list.reduce((n,g)=>n+g.count,0),minClearance:Number.isFinite(minClearance)?minClearance:null};
  }
  function expand(scene, reduced=false) {
    const out=[];for(const g of scene.groups){if(reduced&&!['building-shell','skyline-roof','roof-cornice','scenic-rock','scenic-canopy','scenic-trunk'].includes(g.part))continue;const m=MESH[g.mesh];for(let j=0;j<g.data.length;j+=11){const d=g.data, x=d[j],y=d[j+1],z=d[j+2],sx=d[j+3],sy=d[j+4],sz=d[j+5],s=d[j+6],c=d[j+7];for(let i=0;i<m.length;i+=4){const lx=m[i]*sx,lz=m[i+2]*sz,k=m[i+3];out.push(x+c*lx+s*lz,y+m[i+1]*sy,z-s*lx+c*lz,Math.min(1,d[j+8]*k),Math.min(1,d[j+9]*k),Math.min(1,d[j+10]*k))}}}return new Float32Array(out);
  }
  const colorFn=`vec3 linearize(vec3 c){return pow(max(c,vec3(0.0)),vec3(2.2));}`;
  const shadeFS=`precision mediump float;varying vec3 vColor;varying float vDepth;uniform vec3 fogColor;uniform float uHDR;${colorFn}void main(){float fog=smoothstep(62.0,190.0,vDepth);vec3 c=mix(vColor,fogColor,fog*.75);gl_FragColor=vec4(uHDR>.5?linearize(c):min(c,vec3(1.0)),1.0);}`;
  const iVS=`attribute vec3 aLocal;attribute float aShade;attribute vec3 aCenter,aScale,aTint;attribute vec2 aRot;uniform vec3 uCam,uRight,uUp,uForward;uniform float uAspect,uFocal;varying vec3 vColor;varying float vDepth;void main(){vec3 p=aLocal*aScale;p=vec3(p.x*aRot.y+p.z*aRot.x,p.y,-p.x*aRot.x+p.z*aRot.y)+aCenter;vec3 d=p-uCam;float z=dot(d,uForward);float x=dot(d,uRight);float y=dot(d,uUp);gl_Position=vec4(x*uFocal/uAspect,y*uFocal,z*1.003339-0.601002,z);vColor=aTint*aShade;vDepth=z;}`;
  const screenVS=`attribute vec2 aQuad;varying vec2 vUV;void main(){vUV=aQuad*.5+.5;gl_Position=vec4(aQuad,0.,1.);}`;
  const skyFS=`precision mediump float;uniform sampler2D uTex;varying vec2 vUV;${colorFn}void main(){gl_FragColor=vec4(linearize(texture2D(uTex,vec2(vUV.x,1.-vUV.y)).rgb),1.);}`;
  // Extended Reinhard handles emissive values above 1; exactly one tone-map stage.
  const toneFS=`precision mediump float;uniform sampler2D uTex;varying vec2 vUV;void main(){vec3 c=max(texture2D(uTex,vUV).rgb,vec3(0.));c=c*(1.+c/16.)/(1.+c);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}`;
  // Level 2: one periodic height field per surface, with co-registered albedo, normal and ORM.
  // Atlases use padded 256px cells; all values are linear, not sRGB.
  const MATERIALS=['asphalt','concrete','brick','paint','glass','metal','rubber','organic'];
  const TILE=256, PAD=8, INNER=TILE-PAD*2, ATLAS_W=TILE*4, ATLAS_H=TILE*2;
  const fract=x=>x-Math.floor(x),sat=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{let t=sat((x-a)/(b-a));return t*t*(3-2*t)};
  function periodicNoise(u,v,n,key){let x=u*n,y=v*n,i=Math.floor(x),j=Math.floor(y),a=fract(x),b=fract(y);a=a*a*(3-2*a);b=b*b*(3-2*b);const at=(r,s)=>random(key,((r%n+n)%n)+((s%n+n)%n)*n);return mix(mix(at(i,j),at(i+1,j),a),mix(at(i,j+1),at(i+1,j+1),a),b)}
  const materialSeeds=MATERIALS.map((_,m)=>h32('pbr:'+m));
  function materialSample(m,u,v){const k=materialSeeds[m],noise=n=>periodicNoise(u,v,n,k+n),f=noise(64),g=noise(16),p=m===0||m===3?noise(112):0;let h=.5,al=.5,rough=.8,metal=0,ao=1;
    if(m===0){const crack=Math.abs(noise(9)-.5),j=smooth(.018,.046,crack);h=.45+.21*f+.09*p-.20*(1-j);al=(.055+.045*g+.017*f)*mix(.63,1,j);rough=.84+.14*f;ao=.78+.22*j}
    if(m===1){const a=Math.min(fract(u*4),1-fract(u*4)),b=Math.min(fract(v*4),1-fract(v*4)),j=smooth(.009,.035,Math.min(a,b));h=.37+.12*f+.13*j;al=(.26+.09*g+.035*f)*mix(.56,1,j);rough=.73+.15*f;ao=.72+.28*j}
    if(m===2){const y=v*8,row=Math.floor(y),x=fract(u*4+(row%2)*.5),jy=Math.min(fract(y),1-fract(y)),jx=Math.min(x,1-x),j=smooth(.035,.075,Math.min(jx,jy));h=.31+.28*j+.08*f*j;al=mix(.18,.29+.10*g+.05*f,j);rough=.79+.14*f;ao=.65+.35*j}
    if(m===3){h=.5+.023*f+.013*p;const scratch=smooth(.91,.97,noise(38))*(1-smooth(.012,.035,Math.abs(fract(v*7)-.5)));h-=scratch*.10;al=.62+.10*g-.23*scratch;rough=.23+.08*f+.35*scratch}
    if(m===4){h=.5+.006*g;al=.22+.025*g;rough=.095+.055*g}
    if(m===5){h=.5+.07*f+.035*Math.sin(u*Math.PI*128);al=.38+.14*g+.035*f;rough=.32+.16*f;metal=1}
    if(m===6){h=.40+.18*f+.12*smooth(.06,.17,Math.abs(fract(u*14)-.5));al=.025+.035*g+.01*f;rough=.9;ao=.82+.18*f}
    if(m===7){h=.35+.26*f+.16*g;al=.18+.17*g+.05*f;rough=.89;ao=.76+.24*f}
    return [h,al,rough,ao,metal];
  }
  let materialCache;
  function makeMaterials(){if(materialCache)return materialCache;const albedo=new Uint8Array(ATLAS_W*ATLAS_H*4),normal=new Uint8Array(albedo.length),orm=new Uint8Array(albedo.length);const put=(a,i,r,g,b)=>{a[i]=Math.round(sat(r)*255);a[i+1]=Math.round(sat(g)*255);a[i+2]=Math.round(sat(b)*255);a[i+3]=255};
    for(let m=0;m<8;m++){const field=new Float32Array(INNER*INNER),samples=new Float32Array(INNER*INNER*5);for(let y=0;y<INNER;y++)for(let x=0;x<INNER;x++){let q=materialSample(m,x/INNER,y/INNER),i=y*INNER+x;field[i]=q[0];samples.set(q,i*5)}const at=(x,y)=>field[((y+INNER)%INNER)*INNER+(x+INNER)%INNER];for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){const qx=(x-PAD+INNER)%INNER,qy=(y-PAD+INNER)%INNER,j=(qy*INNER+qx)*5,off=((Math.floor(m/4)*TILE+y)*ATLAS_W+(m%4)*TILE+x)*4;const dx=(at(qx+1,qy)-at(qx-1,qy))*2.5,dy=(at(qx,qy+1)-at(qx,qy-1))*2.5,l=Math.hypot(dx,dy,1);put(albedo,off,samples[j+1],samples[j+1],samples[j+1]);put(normal,off,.5-dx/l*.5,.5-dy/l*.5,.5+.5/l);put(orm,off,samples[j+3],samples[j+2],samples[j+4])}}
    return materialCache={albedo,normal,orm,width:ATLAS_W,height:ATLAS_H};
  }
  const dot3=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
  const duskLight=unit([-.82,.43,-.40]);
  function skyRadiance(d,dusk){if(dusk==='night'){const h=Math.max(0,d[1]);return d[1]<0?[.014,.018,.036]:[mix(.065,.011,h),mix(.08,.022,h),mix(.15,.055,h)]}const y=d[1],h=Math.max(0,y),low=dusk?[.58,.30,.18]:[.67,.83,.94],high=dusk?[.065,.16,.37]:[.19,.40,.73],ground=dusk?[.075,.063,.078]:[.22,.25,.23];let c=y<0?ground.map((v,i)=>mix(v,low[i],Math.exp(y*8))):low.map((v,i)=>mix(v,high[i],Math.pow(h,.43)));const sun=Math.pow(Math.max(0,dot3(d,duskLight)),20);return c.map((v,i)=>v+sun*(dusk?[1.0,.38,.12]:[.6,.53,.35])[i])}
  // Runtime equivalent of a PMREM: each cube mip is importance-sampled with GGX roughness.
  function cubeFaces(dusk){const result=[];for(let mip=0;mip<=5;mip++){const n=32>>mip,rough=mip/5;for(let face=0;face<6;face++){const data=new Uint8Array(n*n*4);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=2*(x+.5)/n-1,v=2*(y+.5)/n-1,N=unit([[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face]),T=unit(cross3(Math.abs(N[1])>.98?[1,0,0]:[0,1,0],N)),B=cross3(N,T);let c=[0,0,0],w=0;const count=mip?24:1;for(let s=0;s<count;s++){const phi=6.283185*fract(s*.61803398875),a=rough*rough,a2=a*a,ct=mip?Math.sqrt((1-(s+.5)/count)/(1+(a2-1)*(s+.5)/count)):1,st=Math.sqrt(Math.max(0,1-ct*ct)),H=N.map((v,i)=>T[i]*Math.cos(phi)*st+B[i]*Math.sin(phi)*st+v*ct),L=H.map((v,i)=>2*ct*v-N[i]),wt=Math.max(0,dot3(N,L)),rad=skyRadiance(L,dusk);for(let i=0;i<3;i++)c[i]+=rad[i]*wt;w+=wt}const off=(y*n+x)*4;for(let i=0;i<3;i++)data[off+i]=Math.round(sat(c[i]/Math.max(w,.0001)/2)*255);data[off+3]=255}result.push({mip,face,n,data})}}return result}
  // Packed values use a 24-bit-exact integer: signed material/emission code + octahedral normal.
  const coachDecodeVS=`vec4 decodeCoach(float raw){if(raw<65536.)return vec4(0.,0.,0.,raw);float word=floor(raw/65536.);float bits=raw-word*65536.;vec2 xy=vec2(floor(bits/256.),mod(bits,256.))/255.*2.-1.;vec3 n=vec3(xy,1.-abs(xy.x)-abs(xy.y));if(n.z<0.)n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));return vec4(normalize(n),word-9.);}`;
  const pbrBaseVS=original=>original.replace('varying vec3 vColor;','attribute float aNight; varying float vNightTag; varying vec3 vSmoothNormal; varying vec3 vColor,vWorld;').replace('void main(){',coachDecodeVS+'void main(){').replace('vColor=aColor;','vColor=aColor;vWorld=aPos;vec4 meta=decodeCoach(aNight);vNightTag=meta.w;vSmoothNormal=meta.xyz;');
  const pbrInstanceVS=iVS.replace('varying vec3 vColor;','varying float vNightTag; varying vec3 vSmoothNormal; varying vec3 vColor,vWorld;').replace('vColor=aTint*aShade;','vColor=aTint;vWorld=p;vNightTag=0.;vSmoothNormal=vec3(0.);');
  const pbrFS=`#extension GL_OES_standard_derivatives : enable
precision highp float; varying vec3 vColor,vWorld,vSmoothNormal; varying float vDepth,vNightTag;
uniform vec3 uCam,fogColor,uRoadA,uRoadB,uEdge,uGroundA,uGroundB,uLine,uCurbA,uCurbB,uCar,uCarRight,uCarForward;
uniform float uHDR,uStage,uKind,uMaterial,uHeight;
uniform sampler2D uAlbedo,uNormal,uORM,uShadow0,uShadow1,uShadow2;
uniform samplerCube uEnv;
uniform vec3 uLight; uniform mat4 uLight0,uLight1,uLight2; uniform vec3 uShadowSize;
vec3 linearize(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
float same(vec3 a,vec3 b){return step(length(a-b),.018);}
float material(vec3 N){if(uMaterial>=0.)return uMaterial;
 // Explicit per-face surface IDs prevent blue paint becoming glass, or silver paint becoming chrome.
 if(uKind>.5&&vNightTag<-.5){float c=-vNightTag;if(c<1.5)return 3.;if(c<2.5)return 4.;if(c<3.5)return 5.;if(c<5.5)return 6.;return 3.;}
 float r=vColor.r,g=vColor.g,b=vColor.b;
 if(uKind<.5){if(max(same(vColor,uRoadA),same(vColor,uRoadB))>.5)return 0.;if(max(same(vColor,uLine),max(same(vColor,uCurbA),same(vColor,uCurbB)))>.5)return 3.;if(same(vColor,uEdge)>.5)return 1.;if(max(same(vColor,uGroundA),same(vColor,uGroundB))>.5)return 7.;if(b>r*1.14&&g>r*1.08&&b<.76)return 4.;if(abs(N.y)<.65&&r>g*.95&&g>b*.85&&r>.36)return 2.;if(g>r*1.12&&g>b*1.06)return 7.;return 1.;}
 if(max(r,max(g,b))<.24)return 6.;if(b>r*1.19&&g>r*1.12&&b<.82)return 4.;if(abs(r-g)<.08&&abs(g-b)<.10&&r>.42)return 5.;return 3.;
}
vec2 tileUV(vec2 uv,float m){return (vec2(mod(m,4.),floor(m/4.))*256.+8.+fract(uv)*240.)/vec2(1024.,512.);}
vec4 sampleMap(sampler2D map,vec2 uv,float m){
 vec2 a=tileUV(uv,m);
#ifdef TAXI_GRAD
 vec2 dx=dFdx(uv)*vec2(240./1024.,240./512.),dy=dFdy(uv)*vec2(240./1024.,240./512.);
 // Take derivatives before wrapping: never sample a neighbor material at the tile boundaries.
 dx*=min(1.,.006/max(length(dx),.000001));dy*=min(1.,.006/max(length(dy),.000001));
 return texture2DGradEXT(map,a,dx,dy);
#else
 vec2 pixel=vec2(1024.,512.);
 float wanted=clamp(log2(max(max(length(dFdx(uv*240.)),length(dFdy(uv*240.))),1.)),0.,3.);
 float implicit=log2(max(max(length(dFdx(a*pixel)),length(dFdy(a*pixel))),1.));
 return texture2D(map,a,clamp(wanted-implicit,-12.,0.));
#endif
}
float hash(vec2 p){return fract(sin(dot(mod(p,1024.),vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float unpackDepth(vec4 c){return c.r+c.g/255.+c.b/65025.;}
float shadowTap(sampler2D tex,vec4 light,float sz,float bias){vec3 p=light.xyz/light.w*.5+.5;if(p.x<.006||p.x>.994||p.y<.006||p.y>.994||p.z<0.||p.z>1.)return 1.;float acc=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float depth=unpackDepth(texture2D(tex,p.xy+vec2(float(i),float(j))/sz));acc+=step(p.z-bias,depth);}return acc/9.;}
float shadow(vec3 N){if(uStage<2.5)return 1.;float bias=.0012+.0018*(1.-max(0.,dot(N,uLight)));vec4 P=vec4(vWorld,1.);if(vDepth<25.)return mix(shadowTap(uShadow0,uLight0*P,uShadowSize.x,bias),shadowTap(uShadow1,uLight1*P,uShadowSize.y,bias),smoothstep(20.,25.,vDepth));if(vDepth<65.)return mix(shadowTap(uShadow1,uLight1*P,uShadowSize.y,bias),shadowTap(uShadow2,uLight2*P,uShadowSize.z,bias),smoothstep(54.,65.,vDepth));return mix(shadowTap(uShadow2,uLight2*P,uShadowSize.z,bias),1.,smoothstep(115.,145.,vDepth));}
void main(){vec3 dx=dFdx(vWorld),dy=dFdy(vWorld),V=normalize(uCam-vWorld);vec3 N=normalize(cross(dx,dy));if(dot(vSmoothNormal,vSmoothNormal)>.15)N=normalize(vSmoothNormal);if(dot(N,V)<0.)N=-N;float m=material(N);vec3 q=vWorld;bool car=uKind>1.5;if(car){vec3 c=vWorld-uCar;q=vec3(dot(c,uCarRight),c.y,dot(c,uCarForward));}vec3 an=abs(N);vec2 uv=an.y>max(an.x,an.z)?q.xz:an.x>an.z?q.zy:q.xy;
 float scale=m<.5?1.4:m<1.5?.625:m<2.5?1.190476:m<3.5?2.3:m<4.5?.7:m<5.5?3.:m<6.5?3.5:.9;
 vec2 uvScaled=uv*scale;vec3 al=sampleMap(uAlbedo,uvScaled,m).rgb;vec3 nm=sampleMap(uNormal,uvScaled,m).rgb*2.-1.;vec3 orm=sampleMap(uORM,uvScaled,m).rgb;
 float pix=max(length(dFdx(uvScaled*240.)),length(dFdy(uvScaled*240.)));
 float fade=smoothstep(3.,16.,pix);
 float meanAl=m<.5?.077:m<1.5?.29:m<2.5?.325:m<3.5?.67:m<4.5?.23:m<5.5?.46:m<6.5?.045:.28;
 float meanR=m<.5?.91:m<1.5?.81:m<2.5?.86:m<3.5?.27:m<4.5?.12:m<5.5?.4:.9;
 al=mix(al,vec3(meanAl),fade);nm=mix(nm,vec3(0.,0.,1.),fade);orm=mix(orm,vec3(.92,meanR,step(4.5,m)*(1.-step(5.5,m))),fade);
 // Orthogonal tangent frame from world-space position and material UV.
 vec2 tx=dFdx(uv),ty=dFdy(uv);vec3 T=dx*ty.y-dy*tx.y;vec3 B=dy*tx.x-dx*ty.x;float det=tx.x*ty.y-tx.y*ty.x;if(abs(det)>.0000001&&dot(T,T)>.00000001&&dot(B,B)>.00000001){T=normalize(T)*sign(det);B=normalize(B)*sign(det);N=normalize(N+T*nm.x*.72+B*nm.y*.72);}
 vec3 tint=linearize(clamp(vColor,0.,1.));vec3 hue=tint/max(max(tint.r,tint.g),max(tint.b,.075));vec3 base=al*mix(vec3(1.),hue,m<.5?.18:m<1.5?.45:m>6.5?.94:.76);
 if(m>2.5&&m<3.5)base=min(vec3(.8),al*mix(vec3(.13),tint,1.)*1.14);if(m>3.5&&m<4.5)base=al*mix(vec3(.13,.25,.31),hue,.43);if(m>4.5&&m<5.5)base=al*mix(vec3(.62),hue,.32);
 float stain=noise(vWorld.xz*.19+vWorld.y*.12);float dirt=1.-smoothstep(.10,.9,vWorld.y-uHeight);base*=mix(.78,1.12,stain)*(1.-dirt*.11);
 if(car&&m>2.5&&m<3.5){float dirtLow=1.-smoothstep(.21,.60,q.y);float seam=1.-smoothstep(.009,.025,min(abs(q.z+.96),min(abs(q.z-.72),abs(q.z+1.50))));float side=step(.42,abs(q.x));float rear=step(1.48,abs(q.z));float gap=seam*max(side,rear);float scratch=smoothstep(.86,.95,noise(q.xz*17.+q.y*3.))*smoothstep(.42,.85,abs(q.x));base*=1.-.52*gap-.22*dirtLow-.25*scratch;orm.g=clamp(orm.g+.25*dirtLow+.22*scratch,.08,1.);}
 if(!car&&m>4.5&&m<5.5){float rust=noise(vWorld.xz*1.8+vWorld.y*2.7)*noise(vWorld.xz*.19);base=mix(base,vec3(.21,.075,.025),smoothstep(.43,.75,rust)*.65);}
 if(car&&vNightTag<-.5){
  float cm=-vNightTag;
  if(cm<1.5){orm.g=clamp(orm.g*.62,.12,.34);base*=.94;}
  else if(cm<2.5){base=linearize(vColor)*.62+vec3(.012,.017,.024);orm.g=.085;orm.b=0.;}
  else if(cm<3.5){base=linearize(vColor)*.73;orm.g=clamp(orm.g*.62,.16,.34);orm.b=1.;}
  else if(cm<4.5){base=linearize(vColor)*.62*(.80+.20*al);orm.g=.92;orm.b=0.;}
  else if(cm<5.5){base=linearize(vColor)*.86;orm.g=.52;orm.b=0.;}
  else {base=linearize(vColor)*.84;orm.g=.42;orm.b=0.;}
 }
 base=min(base,vec3(.8));float rough=clamp(orm.g,.08,1.),metal=step(.5,orm.b);float ao=orm.r;vec3 L=uLight,H=normalize(L+V);float nl=max(dot(N,L),0.),nv=max(dot(N,V),.001),nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);
 vec3 F0=mix(vec3(m>3.5&&m<4.5?.075:.04),base,metal);vec3 F=F0+(1.-F0)*pow(1.-vh,5.);float a=rough*rough,a2=a*a,D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)+.00001);float k=pow(rough+1.,2.)/8.;float G=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);vec3 spec=D*G*F/max(4.*nl*nv,.001);vec3 diffuse=(1.-F)*(1.-metal)*base/3.14159;
 vec3 directColor=uStage>2.5?vec3(3.2,1.35,.55):vec3(3.2,2.95,2.75);
 vec3 refl=reflect(-V,N);vec3 env=textureCube(uEnv,refl,rough*5.).rgb*2.;vec3 sky=textureCube(uEnv,N,4.).rgb*2.;vec3 fres=F0+(1.-F0)*pow(1.-nv,5.);
 vec3 c=(diffuse+spec)*directColor*nl*shadow(N)+base*sky*(1.-metal)*ao*(uStage>2.5?1.25:1.55)+env*fres*(1.-rough*.54)*ao;
 // Keep the car readable with paint clear coat, and preserve luminous road/game markers.
 if(car&&m>2.5&&m<3.5)c+=env*pow(1.-nv,3.)*.11+base*vec3(.30,.25,.16);if(m>3.5&&m<4.5)c+=env*.11;
 if(uKind>.5&&m>2.5&&m<3.5&&max(vColor.r,max(vColor.g,vColor.b))>.93)c+=tint*.075;
 if(uKind<.5&&uMaterial<0.&&same(vColor,uLine)>.5)c+=tint*.16;float fog=uStage>2.5?1.-exp(-max(0.,vDepth-8.)*.009*exp(-max(0.,vWorld.y-uHeight)*.055)):smoothstep(62.,190.,vDepth)*.75;
 vec3 fogL=uStage>2.5?vec3(.43,.24,.17):linearize(fogColor);c=mix(c,fogL,clamp(fog,0.,.92));
 gl_FragColor=vec4(uHDR>.5?c:pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
}`;
  const shadowBaseVS=`attribute vec3 aPos;uniform mat4 uLightMatrix;void main(){gl_Position=uLightMatrix*vec4(aPos,1.);}`;
  const shadowInstVS=`attribute vec3 aLocal,aCenter,aScale;attribute vec2 aRot;uniform mat4 uLightMatrix;void main(){vec3 p=aLocal*aScale;p=vec3(p.x*aRot.y+p.z*aRot.x,p.y,-p.x*aRot.x+p.z*aRot.y)+aCenter;gl_Position=uLightMatrix*vec4(p,1.);}`;
  const shadowFS=`precision highp float;void main(){float v=min(gl_FragCoord.z,.999999);vec3 enc=fract(v*vec3(1.,255.,65025.));enc.xy-=enc.yz/255.;gl_FragColor=vec4(enc,1.);}`;
  function materialForPart(part){if(part.includes('glass'))return 4;if(/pipe|rail|pole|arm|wire|equipment/.test(part))return 5;if(/shell|rock/.test(part))return 2;if(/canopy|trunk/.test(part))return 7;if(/sign|door|light|awning/.test(part))return 3;return 1}
  function lightMatrix(cam,f,range,size){const L=duskLight,R=unit(cross3([0,1,0],L)),U=unit(cross3(L,R)),extent=range*.78,step=2*extent/size;let center=cam.map((v,i)=>v+f[i]*range*.43);let x=Math.round(dot3(center,R)/step)*step,y=Math.round(dot3(center,U)/step)*step,z=dot3(center,L);return new Float32Array([R[0]/extent,U[0]/extent,-L[0]/(range+40),0,R[1]/extent,U[1]/extent,-L[1]/(range+40),0,R[2]/extent,U[2]/extent,-L[2]/(range+40),0,-x/extent,-y/extent,z/(range+40),1])}
  // Level 4: half-resolution world-space depth/normal prepass, horizon integration at 1 m / .15 m.
  // View depth is encoded in two UNORM8 channels, octahedral view normal in the other two.
  const gbufferFS=`#extension GL_OES_standard_derivatives : enable
precision highp float;varying vec3 vWorld,vSmoothNormal;varying float vDepth;uniform vec3 uCam,uRight,uUp,uForward;
vec2 octEncode(vec3 n){n/=abs(n.x)+abs(n.y)+abs(n.z);return (n.z>=0.?n.xy:(1.-abs(n.yx))*sign(n.xy+vec2(.000001)))*.5+.5;}
void main(){vec3 N=dot(vSmoothNormal,vSmoothNormal)>.15?normalize(vSmoothNormal):normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(N,uCam-vWorld)<0.)N=-N;vec3 viewN=vec3(dot(N,uRight),dot(N,uUp),dot(N,uForward));float z=clamp(vDepth/200.,0.,.99997);vec2 enc=vec2(z,fract(z*255.));enc.x-=enc.y/255.;gl_FragColor=vec4(enc,octEncode(viewN));}`;
  const gtaoCommon=`precision highp float;varying vec2 vUV;uniform sampler2D uGBuffer;uniform vec3 uResolution;uniform float uAspect;
float depthAt(vec2 uv){vec2 d=texture2D(uGBuffer,uv).rg;return (d.x+d.y/255.)*200.;}
vec3 normalAt(vec2 uv){vec2 o=texture2D(uGBuffer,uv).ba*2.-1.;vec3 n=vec3(o,1.-abs(o.x)-abs(o.y));if(n.z<0.)n.xy=(1.-abs(n.yx))*sign(n.xy+vec2(.000001));return normalize(n);}
vec3 positionAt(vec2 uv,float z){vec2 p=(uv*2.-1.)*vec2(uAspect,1.)/1.55;return vec3(p*z,z);}
`;
  const gtaoFS=gtaoCommon+`
uniform vec3 uCam,uRight,uUp,uForward,uHillsAmp,uHillsFreq;
uniform vec4 uContacts[12];uniform float uContactCount,uPlayerAir;
float hillAt(float z){return dot(uHillsAmp,sin(uHillsFreq*z));}
float integral(float t,float n){return .5*cos(n)*sin(t)*sin(t)+sin(n)*(.5*t-.25*sin(2.*t));}
float visibility(vec3 P,vec3 N,float radius){
 vec3 V=normalize(-P);float sum=0.,full=0.;
 // Six sides of three slices, angular horizon integration using the projected normal.
 float rotation=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)*1.04719755;
 for(int i=0;i<6;i++){
  float angle=float(i)*1.04719755+rotation;vec2 dir=vec2(cos(angle),sin(angle));vec3 T=vec3(dir,0.);T=normalize(T-V*dot(T,V));
  float n=atan(dot(N,T),max(.001,dot(N,V)));float bound=clamp(n+1.5707963,.001,3.1415926),horizon=bound;
  float px=max(1.,radius*1.55*uResolution.y/(2.*max(P.z,.3)));
  for(int j=1;j<=4;j++){float f=float(j)*.25;vec2 uv=vUV+dir*max(1.,px*f)/uResolution.xy;
   if(uv.x>.001&&uv.x<.999&&uv.y>.001&&uv.y<.999){float z=depthAt(uv);vec3 D=positionAt(uv,z)-P;float len=length(D);
    if(z<199.&&len>.012&&len<radius*1.13&&dot(N,D)>.012+len*.018){float t=atan(dot(D,T),dot(D,V));t=clamp(t,0.,3.14159);float w=1.-smoothstep(radius*.55,radius*1.13,len);horizon=min(horizon,mix(bound,t,w));}
   }}
  float strength=sqrt(max(.0,pow(dot(N,V),2.)+pow(dot(N,T),2.)));full+=max(0.,integral(bound,n))*strength;sum+=max(0.,integral(horizon,n))*strength;
 }
 return clamp(sum/max(full,.0001),0.,1.);
}
void main(){float z=depthAt(vUV);if(z>165.){gl_FragColor=vec4(1.);return;}vec3 P=positionAt(vUV,z),N=normalAt(vUV);
 float broad=visibility(P,N,1.),tight=visibility(P,N,.15);
 float ao=clamp(pow(broad,1.9)*pow(tight,1.25),.11,1.);
 // Gentle, analytic contact lobes for nearby moving objects. Only receivers on terrain, never their roofs.
 vec3 W=uCam+uRight*P.x+uUp*P.y+uForward*P.z;vec3 worldN=uRight*N.x+uUp*N.y+uForward*N.z;
 if(worldN.y>.58&&abs(W.y-hillAt(W.z))<.32){
  float contact=0.;for(int i=0;i<12;i++){if(float(i)<uContactCount){vec4 c=uContacts[i];vec2 d=(W.xz-c.xy)/max(c.zw,vec2(.1));float e=dot(d,d);float s=exp(-e*2.35)*(.87-.36*smoothstep(.15,.82,length(d)));if(i==0)s*=exp(-uPlayerAir*1.1);contact=max(contact,s);}}
  ao*=1.-contact*.82;
 }
 gl_FragColor=vec4(vec3(clamp(ao,.08,1.)),1.);
}`;
  const gtaoBlurFS=gtaoCommon+`
uniform sampler2D uAO;uniform vec3 uDirection;
void main(){float d=depthAt(vUV);if(d>165.){gl_FragColor=vec4(1.);return;}vec3 N=normalAt(vUV);float sum=0.,w=0.;
 for(int i=-3;i<=3;i++){float k=float(i);vec2 uv=clamp(vUV+uDirection.xy*k/uResolution.xy,vec2(.001),vec2(.999));float z=depthAt(uv);vec3 n=normalAt(uv);float weight=exp(-k*k*.25)*exp(-abs(z-d)/max(.035,d*.004))*pow(max(dot(n,N),0.),12.);sum+=texture2D(uAO,uv).r*weight;w+=weight;}gl_FragColor=vec4(vec3(sum/max(w,.00001)),1.);
}`;
  const effectCombineFS=`precision mediump float;varying vec2 vUV;uniform sampler2D uAO,uReflection;uniform float uWet;void main(){vec3 r=uWet>.5?texture2D(uReflection,vUV).rgb:vec3(0.);gl_FragColor=vec4(r,texture2D(uAO,vUV).r);}`;
  const aoDebugFS=`precision mediump float;varying vec2 vUV;uniform sampler2D uTex;void main(){gl_FragColor=vec4(vec3(texture2D(uTex,vUV).a),1.);}`;
  const reflectionSkyFS=`precision highp float;varying vec2 vUV;uniform samplerCube uEnv;uniform vec3 uRight,uUp,uForward;uniform float uAspect;void main(){vec2 xy=(vUV*2.-1.)*vec2(uAspect,1.)/1.55;vec3 direction=normalize(uForward+uRight*xy.x+uUp*xy.y);vec3 c=textureCube(uEnv,direction).rgb*2.;gl_FragColor=vec4(sqrt(clamp(c*.5,0.,1.)),1.);}`;
  // Reflection plane is tangent to the real curved road underneath the taxi.
  function reflectionCamera(c){const n=unit([0,1,-(c.slope||0)]),point=[c.car[0],c.ground,c.car[2]],flip=v=>v.map((x,i)=>x-2*dot3(v,n)*n[i]),delta=c.cam.map((v,i)=>v-point[i]);return {...c,cam:flip(delta).map((v,i)=>v+point[i]),r:flip(c.r),up:flip(c.up),f:flip(c.f),planeN:n,planeP:point}}
  // Shader variants keep Level 2/3 source and pass count exactly unchanged.
  const effectsUniforms=`
uniform sampler2D uEffects;uniform vec3 uFullSize,uReflectCam,uReflectRight,uReflectUp,uReflectForward,uPlaneN,uPlaneP,uHillsAmp,uHillsFreq,uCurveAmp,uCurveFreq;
float hillAt(float z){return dot(uHillsAmp,sin(uHillsFreq*z));}
float roadAt(float z){return dot(uCurveAmp,sin(uCurveFreq*z));}
float groundUV(vec3 P){return abs(P.y-hillAt(P.z));}
`;
  const wetLighting=`
#ifdef TAXI_EFFECTS
 bool wetSurface=uStage>4.5&&uKind<.5&&uMaterial<0.&&abs(N.y)>.62&&groundUV(vWorld)<.19&&(m<1.5||m>2.5&&m<3.5);
 float wet=0.,puddle=0.;
 if(wetSurface){float edge=abs(vWorld.x-roadAt(vWorld.z));float field=noise(vWorld.xz*vec2(.28,.155))+noise(vWorld.xz*.78)*.24;
  float low=1.-smoothstep(.0,.065,slopeMeasure);float edges=smoothstep(2.6,4.7,edge)*(1.-smoothstep(4.95,6.1,edge));
  wet=smoothstep(.22,.58,field+edges*.25+low*.10);puddle=smoothstep(.58,.82,field+edges*.28+low*.18);
  if(m>2.5){wet*=.48;puddle*=.2;} // Painted lane markers remain readable.
  base*=mix(1.,mix(.67,.48,puddle),wet);orm.g=mix(orm.g,mix(.40,.05,puddle),wet);
 }
 // Screen-space AO is filtered in the half-res buffer and applied exclusively to indirect sky lighting.
 float screenAO=texture2D(uEffects,gl_FragCoord.xy/uFullSize.xy).a;
#endif
`;
  // Compute planar UV at the actual receiver; blur vertically along the wet road, not the entire frame.
  const reflectionLighting=`
#ifdef TAXI_EFFECTS
 if(wetSurface&&wet>.001){vec3 d=vWorld-uReflectCam;float zz=dot(d,uReflectForward);vec2 ru=vec2(dot(d,uReflectRight)*1.55/uAspect,dot(d,uReflectUp)*1.55)/max(zz,.001)*.5+.5;
  float planeError=abs(dot(vWorld-uPlaneP,uPlaneN));float valid=step(.02,zz)*(1.-smoothstep(.25,2.4,planeError))*(1.-smoothstep(.83,1.,max(abs(ru.x*2.-1.),abs(ru.y*2.-1.))));
  vec2 distort=nm.xy*mix(.003,.0007,puddle);vec2 uvR=clamp(ru+distort,vec2(.001),vec2(.999));float spread=mix(.022,.0008,puddle);
  vec2 blur=vec2(spread*.27,spread);vec3 rr=texture2D(uEffects,uvR).rgb;vec3 r0=texture2D(uEffects,clamp(uvR+blur,vec2(.001),vec2(.999))).rgb,r1=texture2D(uEffects,clamp(uvR-blur,vec2(.001),vec2(.999))).rgb;
  vec3 r2=texture2D(uEffects,clamp(uvR+blur*2.,vec2(.001),vec2(.999))).rgb,r3=texture2D(uEffects,clamp(uvR-blur*2.,vec2(.001),vec2(.999))).rgb;
  vec3 reflected=(rr*rr*.50+(r0*r0+r1*r1)*.19+(r2*r2+r3*r3)*.06)*2.;
  float fresnel=.06+.94*pow(1.-clamp(dot(N,V),0.,1.),5.);float amount=wet*valid*mix(.36,.98,puddle)*(.34+.66*fresnel);
  c=mix(c,min(reflected,vec3(.85)),clamp(amount,0.,.79));
 }
#endif
`;
  function effectsFragment(original,reflection=false){
    let s=original.replace('uniform float uHDR,uStage,uKind,uMaterial,uHeight;','uniform float uHDR,uStage,uKind,uMaterial,uHeight,uAspect;\n'+effectsUniforms);
    // Reflection render has no AO/reflection feedback and clips original terrain so the mirrored camera can see objects.
    if(reflection){return s.replace('float m=material(N);','float m=material(N);if(uKind<.5&&uMaterial<0.&&abs(N.y)>.60&&groundUV(vWorld)<.30)discard;if(dot(vWorld-uPlaneP,uPlaneN)<-.24)discard;').replace('gl_FragColor=vec4(uHDR>.5?c:pow(clamp(c,0.,1.),vec3(1./2.2)),1.);','gl_FragColor=vec4(sqrt(clamp(c*.5,0.,1.)),1.);')}
    s=s.replace('base=min(base,vec3(.8));','float slopeMeasure=abs(dot(uHillsAmp*uHillsFreq,cos(uHillsFreq*vWorld.z)));\n'+wetLighting+'\n base=min(base,vec3(.8));');
    s=s.replace('float ao=orm.r;','float ao=orm.r*screenAO;');
    s=s.replace('c+=env*pow(1.-nv,3.)*.11+base*vec3(.30,.25,.16);','c+=env*pow(1.-nv,3.)*.11*screenAO+base*vec3(.30,.25,.16)*screenAO;').replace('c+=env*.11;','c+=env*.11*screenAO;');
    return s.replace('if(uKind<.5&&uMaterial<0.&&same(vColor,uLine)>.5)c+=tint*.16;',reflectionLighting+'\n if(uKind<.5&&uMaterial<0.&&same(vColor,uLine)>.5)c+=tint*.16;');
  }
  // Level 6/7: scene-space emitters, a linear HDR bloom chain and depth-limited participating media.
  const windowColors=new Set(['#405d70','#87b1bc','#526f82','#648491','#638793','#486873','#66daed','#8ba1cf','#7188ae','#a8c8d0','#486a80','#7095a8','#608093','#7193a5','#68929d','#79afbb','#5d8292','#7399a7']);
  const lampColors=new Set(['#fff0c1','#f3eadc','#90eeff','#fff3c2','#fff0bc','#fff2c2']);
  const headColors=new Set(['#faffcf','#fff0c8','#fff2b6','#8de6ed','#a8f3f5']);
  const tailColors=new Set(['#f14c44','#f14d4d','#de4841','#f34c53','#f45157','#ff6d47','#ff9b66']);
  const amberSignColors=new Set(['#ffde64','#f9df66','#f9d659','#ffb242','#ffbd42','#ffaf39','#ff8643','#ff8336','#ff8b38','#ff8b36','#ff8c35','#ff6e2d','#ff9944']);
  const cyanSignColors=new Set(['#59dff5','#49dcea','#66daed','#54fcae']);
  const redSignColors=new Set(['#e861d6','#e65bd1','#e574cf']);
  function emitterTag(hex,points,moving){if(!points.length)return 0;hex=String(hex).toLowerCase();
    if(moving){if(headColors.has(hex))return 5;if(tailColors.has(hex))return 4;if(amberSignColors.has(hex))return 6;return 0}
    if(lampColors.has(hex))return 3;if(cyanSignColors.has(hex))return 7;if(redSignColors.has(hex))return 8;
    if(windowColors.has(hex)){const p=points.reduce((a,b)=>a.map((v,i)=>v+b[i]/points.length),[0,0,0]);const k=h32('window:'+p.map(v=>Math.round(v*10)).join(':'));return random(k,1)<.48?(random(k,2)<.09?2:1):0}return 0
  }
  function nightLights(scene,c,budget=30){
    const fromScene=[];for(const g of scene.groups){if(g.part!=='streetlamp-light'&&g.part!=='shop-sign-strip')continue;for(let i=0;i<g.data.length;i+=11)fromScene.push({p:Array.from(g.data.slice(i,i+3)),dir:[0,-1,0],tag:g.part==='streetlamp-light'?3:7})}
    const all=(c.lights?.()||[]).concat(fromScene).filter(q=>q.p.every(Number.isFinite));
    const distance=q=>Math.hypot(...q.p.map((v,i)=>v-c.car[i]));
    const near=all.map(q=>({...q,distance:distance(q)})).sort((a,b)=>a.distance-b.distance);
    const edge=Math.max(.1,Math.min(64,budget<30?64:near[budget-1]?.distance??64)),selected=(budget<30?near.filter(q=>q.tag===3).slice(0,4).concat(near.filter(q=>q.tag===4||q.tag===5||q.tag===6).slice(0,4)):near.slice(0,budget)).filter(q=>q.distance<64);
    const pack=(list,cutoff=edge)=>{const pos=new Float32Array(list.length*4),dir=new Float32Array(list.length*4);list.forEach((q,i)=>{if(!q)return;pos.set([...q.p,q.tag],i*4);dir.set([...q.dir,1-smooth(cutoff*.79,cutoff,q.distance)],i*4)});return {pos,dir,count:list.filter(Boolean).length}};
    const surface=pack(Array.from({length:30},(_,i)=>selected[i]||null));
    const cones=selected.filter(q=>q.tag===3||q.tag===5),limit=cones.length>10?Math.max(.1,Math.min(edge,cones[9].distance)):edge,volume=pack(Array.from({length:10},(_,i)=>cones[i]||null),limit);return {surface,volume}
  }
  const nightBaseVS=original=>pbrBaseVS(original).replace('varying vec3 vColor,vWorld;','varying vec3 vColor,vWorld,vNightCenter;').replace('vWorld=aPos;','vWorld=aPos;vNightCenter=aPos;');
  const nightInstVS=pbrInstanceVS.replace('varying vec3 vColor,vWorld;','uniform float uNightPart; varying vec3 vColor,vWorld,vNightCenter;').replace('vWorld=p;','vWorld=p;vNightCenter=aCenter;if(uNightPart>.5&&uNightPart<1.5)gl_Position.z-=.00016*gl_Position.w;');
  const lightGLSL=`
vec3 lightColor(float tag){if(tag>3.5&&tag<4.5||tag>7.5)return vec3(1.,.045,.012);if(tag>6.5||tag>1.5&&tag<2.5)return vec3(.08,.70,1.);return vec3(1.,.62,.26);}
float lightReach(float tag){return tag>4.5&&tag<5.5?22.:tag>3.5&&tag<4.5?5.:tag>5.5?7.:15.;}
float lightEnergy(float tag){return tag>4.5&&tag<5.5?30.:tag>3.5&&tag<4.5?5.:tag>5.5?12.:45.;}
float coneFactor(vec3 d,vec3 direction,float tag){float ct=dot(d,direction);if(tag>4.5&&tag<5.5)return smoothstep(.90,.976,ct);if(tag>3.5&&tag<4.5)return smoothstep(.12,.75,ct);if(tag<3.5)return mix(.10,1.,smoothstep(.20,.80,ct));return 1.;}
float lightFade(float dist,float tag){float radius=lightReach(tag);return 1.-smoothstep(radius*.64,radius,dist);}
`;
  const nightUniforms=`
varying vec3 vNightCenter;uniform float uNightPart,uWeather,uWeatherTime,uGradeFix;
uniform vec4 uNightPos[30],uNightDir[30];
`+lightGLSL+`
vec3 localLights(vec3 P,vec3 N,vec3 V,vec3 base,vec3 F0,float rough,float metal){vec3 light=vec3(0.);for(int i=0;i<30;i++){vec4 p=uNightPos[i],q=uNightDir[i];if(p.w<.5||q.w<.001)continue;vec3 d=p.xyz-P;float d2=dot(d,d),dist=sqrt(d2);if(dist>lightReach(p.w))continue;vec3 L=d/max(dist,.001);float nl=max(dot(N,L),0.);vec3 H=normalize(L+V);float nh=max(dot(N,H),0.);float a=max(.08,rough*rough),a2=a*a;float spec=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)+.0001);float attenuation=lightEnergy(p.w)*q.w*lightFade(dist,p.w)*coneFactor(-L,q.xyz,p.w)/(1.+d2);light+=(base*(1.-metal)*.33+F0*min(spec,12.)*.22)*lightColor(p.w)*attenuation*nl;}return light;}
float emitter(){if(uNightPart>.5){if(uNightPart<1.5){vec3 center=floor(vNightCenter*16.+.5)/16.;float k=hash(center.xz*4.73+center.y*vec2(2.71,7.23));return k<.49?(k<.045?2.:1.):0.;}return uNightPart<2.5?3.:7.;}return vNightTag;}
vec3 emissive(float tag){float strength=tag<2.5?2.2:tag<3.5?10.:tag<4.5?6.:tag<5.5?9.:4.;if(uGradeFix>=2.&&tag>0.5&&tag<2.5)strength*=mix(.48,1.35,hash(floor(vNightCenter.xz*1.7)+floor(vNightCenter.y*2.9)));return tag<.5?vec3(0.):lightColor(tag)*strength;}
`;
  function nightFragment(reflection=false){let s=effectsFragment(pbrFS,reflection).replace('vec3 linearize(vec3 c)',nightUniforms+'\nvec3 linearize(vec3 c)');
    // Forward declaration because the deterministic window seed uses the material hash.
    s=s.replace('varying vec3 vNightCenter;','float hash(vec2 p);\nvarying vec3 vNightCenter;');
    s=s.replace('vec3 directColor=uStage>2.5?vec3(3.2,1.35,.55):vec3(3.2,2.95,2.75);','vec3 directColor=vec3(.11,.16,.29);');
    // same paint and material detail
    s=s.replace('if(uKind<.5&&uMaterial<0.&&same(vColor,uLine)>.5)c+=tint*.16;','c+=localLights(vWorld,N,V,base,F0,rough,metal);c+=emissive(emitter());\n if(uKind<.5&&uMaterial<0.&&same(vColor,uLine)>.5)c+=tint*.017;');
    s=s.replace('base*vec3(.30,.25,.16)','base*vec3(.085,.075,.075)').replace('vec3(.43,.24,.17):linearize(fogColor)','vec3(.022,.035,.075):linearize(fogColor)').replace('*.009*exp','*.006*exp');
    if(reflection)s=s.replace('sqrt(clamp(c*.5,0.,1.))','sqrt(clamp(c/12.,0.,1.))');
    else s=s.replace(')*2.;\n  float fresnel',')*12.;\n  float fresnel').replace('min(reflected,vec3(.85))','min(reflected,vec3(4.))')
      .replace('vec2 uvR=clamp(ru+distort','if(uWeather>.5){vec2 cell=fract(vWorld.xz*1.7)-.5;float ring=fract(length(cell)*3.1-uWeatherTime*1.8+hash(floor(vWorld.xz*1.7)));distort+=normalize(cell+vec2(.0001))*.0018*puddle*sin(ring*6.283)*exp(-length(cell)*3.); }vec2 uvR=clamp(ru+distort')
      .replace('float spread=mix(.022,.0008,puddle);','float spread=mix(.022,.0008,puddle)*(uGradeFix>=1.?1.45:1.);')
      .replace('clamp(amount,0.,.79)','clamp(amount*(uGradeFix>=1.?1.17:1.),0.,.84)');
    return (reflection?'':'#define TAXI_EFFECTS 1\n')+s;
  }
  const nightReflectionSkyFS=reflectionSkyFS.replace('c*.5','c/12.');
  const glowCommon=`precision highp float;varying vec2 vUV;vec3 decodeGlow(vec3 x){return x*x*12.;}vec3 encodeGlow(vec3 x){return sqrt(clamp(x/12.,0.,1.));}`;
  const bloomDownFS=glowCommon+`
uniform sampler2D uTex;uniform vec3 uPixel;uniform float uFirst;
vec3 extract(vec2 uv){vec3 c=texture2D(uTex,uv).rgb;if(uFirst<.5)return decodeGlow(c);float b=max(c.r,max(c.g,c.b));float mask=smoothstep(.9,1.7,b);return c*mask*max(0.,b-.62)/max(b,.01);}
void main(){vec2 h=uPixel.xy*.5;vec3 c=(extract(vUV+vec2(h.x,h.y))+extract(vUV+vec2(-h.x,h.y))+extract(vUV+vec2(h.x,-h.y))+extract(vUV-h))*.25;gl_FragColor=vec4(encodeGlow(c),1.);}
`;
  const bloomBlurFS=glowCommon+`
uniform sampler2D uTex;uniform vec3 uPixel;
void main(){vec2 d=uPixel.xy;vec3 c=decodeGlow(texture2D(uTex,vUV).rgb)*.32;for(int i=1;i<=3;i++){float k=float(i),w=i==1?.23:i==2?.09:.02;c+=(decodeGlow(texture2D(uTex,vUV+d*k).rgb)+decodeGlow(texture2D(uTex,vUV-d*k).rgb))*w;}gl_FragColor=vec4(encodeGlow(c),1.);}
`;
  function noiseTile(){const n=32,key=h32('volume-blue-noise');let raw=Array.from({length:n*n},(_,i)=>random(key,i)),filtered=raw.map((v,i)=>{let x=i%n,y=Math.floor(i/n),mean=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)mean+=raw[((y+dy+n)%n)*n+(x+dx+n)%n];return v-mean/25});const ranks=filtered.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v),out=new Uint8Array(n*n*4);ranks.forEach((q,i)=>{out.set([i>>2,i>>2,i>>2,255],q.i*4)});return out;}
  const volumeFS=gtaoCommon+lightGLSL+`
uniform sampler2D uNoise;uniform vec3 uCam,uRight,uUp,uForward,uHillsAmp,uHillsFreq;uniform vec4 uNightPos[10],uNightDir[10];uniform float uTime;
float hillAt(float z){return dot(uHillsAmp,sin(uHillsFreq*z));}
void main(){float depth=depthAt(vUV);vec3 D=normalize(positionAt(vUV,1.));float end=min(depth/max(D.z,.01),72.);vec3 ray=normalize(uRight*D.x+uUp*D.y+uForward*D.z);float stride=end/28.;float jitter=texture2D(uNoise,fract(gl_FragCoord.xy/32.)).r;vec3 total=vec3(0.);float transmit=1.;
 for(int i=0;i<28;i++){float t=(float(i)+jitter)*stride;vec3 P=uCam+ray*t;float h=P.y-hillAt(P.z);float cloud=.72+.28*sin(P.z*.31+P.x*.42+sin(P.x*.21-uTime*.22)*2.+uTime*.13);float rho=.023*exp(-max(0.,h)*.55)*cloud*smoothstep(-.32,.08,h);vec3 illumination=vec3(.065,.067,.095)*smoothstep(8.,65.,t);
 for(int j=0;j<10;j++){vec4 s=uNightPos[j],d=uNightDir[j];if(s.w<.5||d.w<.001)continue;vec3 delta=P-s.xyz;float dist=length(delta);if(dist>lightReach(s.w))continue;vec3 axis=delta/max(dist,.01);float cone=s.w<3.5?smoothstep(.38,.86,dot(axis,d.xyz)):coneFactor(axis,d.xyz,s.w);float phase=.65+.35*pow(max(dot(-ray,-axis),0.),4.);illumination+=lightColor(s.w)*d.w*lightEnergy(s.w)*lightFade(dist,s.w)*cone*phase/(1.+dist*dist);}
 float a=1.-exp(-rho*stride);total+=transmit*illumination*a*.76;transmit*=1.-a*.46;
 }
 gl_FragColor=vec4(sqrt(clamp(total/2.,0.,1.)),clamp(1.-transmit,0.,1.));}
`;
  const volumeBlurFS=gtaoCommon+`
uniform sampler2D uTex;uniform vec3 uDirection;
void main(){float d=depthAt(vUV);vec3 n=normalAt(vUV);vec3 sum=vec3(0.);float alpha=0.,w=0.;for(int i=-3;i<=3;i++){float k=float(i);vec2 uv=clamp(vUV+uDirection.xy*k/uResolution.xy,vec2(.001),vec2(.999));vec4 s=texture2D(uTex,uv);float weight=exp(-k*k*.22)*exp(-abs(depthAt(uv)-d)/max(.3,d*.028))*mix(.25,1.,max(0.,dot(n,normalAt(uv))));sum+=s.rgb*s.rgb*weight;alpha+=s.a*weight;w+=weight;}gl_FragColor=vec4(sqrt(sum/max(w,.00001)),alpha/max(w,.00001));}
`;
  const nightToneFS=glowCommon+`
uniform sampler2D uScene,uGlow0,uGlow1,uGlow2,uVolume;uniform float uVol;
void main(){vec3 c=max(texture2D(uScene,vUV).rgb,vec3(0.));if(uVol>.5){vec4 fog=texture2D(uVolume,vUV);c=c*(1.-fog.a*.30)+fog.rgb*fog.rgb*2.;}
 c+=decodeGlow(texture2D(uGlow0,vUV).rgb)*.40+decodeGlow(texture2D(uGlow1,vUV).rgb)*.25+decodeGlow(texture2D(uGlow2,vUV).rgb)*.15;
 c*=.93;c=c*(1.+c/16.)/(1.+c);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}
`;


  // Rain seed attributes are immutable. Vertex shader wraps particles in a camera-centred volume.
  const rainVS=`precision highp float;attribute vec2 aQuad;attribute vec4 aRainSeed;
uniform vec3 uCam,uRight,uUp,uForward,uCar,uCarRight,uCarForward,uHillsAmp,uHillsFreq;
uniform float uAspect,uTime,uSpeed,uGradeFix;
uniform vec4 uRainLights[8];varying vec2 vShape;varying float vAlpha;varying vec3 vRainColor;
float ground(float z){return dot(uHillsAmp,sin(uHillsFreq*z));}
void main(){float seed=aRainSeed.x,mode=aRainSeed.w;vec3 p;vec3 tail;float age;
 if(mode<.5){float x=mod(aRainSeed.x*48.+uTime*1.6-uCam.x+24.,48.)-24.;float z=mod(aRainSeed.y*65.-uTime*.65-uCam.z+8.,65.)-8.;float y=mod(aRainSeed.z*14.-uTime*(10.+seed*4.),14.);
  p=vec3(uCam.x+x,ground(uCam.z+z)+y,uCam.z+z);tail=vec3(-.045,-(.22+seed*.42),.04-uSpeed*.012);age=1.;vAlpha=.10+seed*.12;
 }else if(mode<1.5){float z=mod(aRainSeed.y*44.-uCam.z+8.,44.)-8.+uCam.z;float x=uCar.x+(aRainSeed.x-.5)*12.;age=fract(uTime*2.5+aRainSeed.z);p=vec3(x,ground(z)+.035+sin(age*3.14159)*.10,z);tail=vec3(.03,.055,.01);vAlpha=.20*(1.-age);
 }else{age=fract(uTime*2.7+aRainSeed.z);float side=seed<.5?-1.:1.;p=uCar+uCarRight*(side*(.83+age*.60))+uCarForward*(-1.6-age*(1.+uSpeed*.075));p.y=ground(p.z)+.075+sin(age*3.14159)*.45;tail=vec3(side*.07,.08,-.13);vAlpha=.18*(1.-age)*smoothstep(2.,11.,uSpeed);}
 vec3 delta=p-uCam;float d=dot(delta,uForward);float light=.12;for(int i=0;i<8;i++){vec4 l=uRainLights[i];if(l.w>.5)light+=1.2/(1.+dot(l.xyz-p,l.xyz-p)*.13);}
 vRainColor=mix(vec3(.25,.36,.48),vec3(.85,.70,.48),clamp(light*.5,0.,1.));vAlpha*=clamp(light,.16,1.4)*smoothstep(.5,2.,d)*(1.-smoothstep(32.,53.,d))*(uGradeFix>=4.?1.55:1.);
 vec3 world=p+tail*aQuad.y*.5+uRight*aQuad.x*(mode<.5?.012:.035);vec3 q=world-uCam;float zz=dot(q,uForward);gl_Position=vec4(dot(q,uRight)*1.55/uAspect,dot(q,uUp)*1.55,zz*1.004-.2,zz);vShape=aQuad;}
`;
  const rainFS=`precision highp float;varying vec2 vShape;varying float vAlpha;varying vec3 vRainColor;
void main(){float a=vAlpha*(1.-smoothstep(.1,1.,abs(vShape.x)))*(1.-.6*abs(vShape.y));gl_FragColor=vec4(vRainColor*1.8,a);}`;
  // Depth-reproject current world position into last camera basis. Dynamic vehicles use stable object identity/translation.
  // Twelve depth-aware HDR samples; taxi, distant skyline and disocclusions are kept sharp.
  const weatherToneFS=gtaoCommon+glowCommon.replace('precision highp float;varying vec2 vUV;','')+`
uniform sampler2D uScene,uGlow0,uGlow1,uGlow2,uVolume;uniform float uVol,uTime,uSpeed,uFilm,uGradeFix,uHistory;
uniform vec3 uCam,uRight,uUp,uForward,uPrevCam,uPrevRight,uPrevUp,uPrevForward,uCar,uCarRight,uCarForward;
uniform vec4 uMovingPos[12],uMovingDelta[12];
float taxiMask(vec3 p){vec3 a=p-uCar;return (1.-smoothstep(1.40,1.7,abs(dot(a,uCarRight))))*(1.-smoothstep(2.4,2.7,abs(dot(a,uCarForward))))*smoothstep(.025,.12,a.y)*(1.-smoothstep(2.45,3.,a.y));}
vec3 worldAt(vec2 uv,float z){vec3 p=positionAt(uv,z);return uCam+uRight*p.x+uUp*p.y+uForward*p.z;}
vec3 hdrAt(vec2 uv){return max(texture2D(uScene,clamp(uv,vec2(.001),vec2(.999))).rgb,vec3(0.));}
vec3 motionColor(vec2 uv,float depth,vec3 P,float protectedCar){vec3 c=hdrAt(uv);if(uHistory<.5||depth>105.||protectedCar>.15)return c;
 vec3 previous=P;for(int j=0;j<12;j++){vec4 p=uMovingPos[j],d=uMovingDelta[j];vec3 a=P-p.xyz;if(p.w>.01&&abs(a.x)<p.w&&abs(a.z)<d.w&&a.y>-.15&&a.y<3.6){previous-=d.xyz;break;}}
 vec3 delta=previous-uPrevCam;float z=dot(delta,uPrevForward);if(z<.2)return c;
 vec2 old=vec2(dot(delta,uPrevRight)*1.55/uAspect,dot(delta,uPrevUp)*1.55)/z*.5+.5;
 vec2 v=(old-uv)*.65*(1.-smoothstep(48.,105.,depth));float m=length(v);v*=min(1.,.015/max(m,.00001));if(m<.00020)return c;
 vec3 sum=c;float w=1.;for(int i=1;i<12;i++){float k=(float(i)-5.5)/11.;vec2 xy=clamp(uv+v*k,vec2(.001),vec2(.999));float d=depthAt(xy);float weight=exp(-abs(d-depth)/max(.18,depth*.022))*(1.-taxiMask(worldAt(xy,d)));sum+=hdrAt(xy)*weight;w+=weight;}return sum/w;}
 vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 float grain(vec2 xy){return fract(sin(dot(xy+floor(uTime*60.)*vec2(17.,23.),vec2(12.9898,78.233)))*43758.5453)-.5;}
void main(){float depth=depthAt(vUV);vec3 P=worldAt(vUV,depth);float car=taxiMask(P);vec3 c=motionColor(vUV,depth,P,car);
 if(uVol>.5){vec4 fog=texture2D(uVolume,vUV);c=c*(1.-fog.a*.30)+fog.rgb*fog.rgb*2.;}
 c+=decodeGlow(texture2D(uGlow0,vUV).rgb)*.40+decodeGlow(texture2D(uGlow1,vUV).rgb)*.25+decodeGlow(texture2D(uGlow2,vUV).rgb)*.15;
 if(uFilm<.5){c*=.93;c=c*(1.+c/16.)/(1.+c);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);return;}
 vec2 radial=vUV-.5;float corner=smoothstep(.43,.69,length(radial));vec2 fringe=radial*.0018*corner*(1.-car);
 c.r+=(hdrAt(vUV+fringe).r-hdrAt(vUV).r)*.60;c.b+=(hdrAt(vUV-fringe).b-hdrAt(vUV).b)*.60;
 c=max(c,vec3(0.));if(uGradeFix>=3.)c*=mix(1.,.84,smoothstep(18.,95.,depth)*(1.-car));
 c=aces(c*.78);float l=dot(c,vec3(.2126,.7152,.0722));vec3 grade=mix(vec3(l),c,.91);
 grade+=vec3(-.010,.012,.014)*(1.-smoothstep(.04,.44,l));grade+=vec3(.036,.012,-.025)*smoothstep(.34,.86,l);
 c=mix(grade,c,car*.92);if(uGradeFix>=5.)c=max(c-vec3(.012)*(1.-car),vec3(0.))*1.035;
 c*=1.-corner*(uGradeFix>=5.?.14:.10);c=pow(clamp(c,0.,1.),vec3(1./2.2));c+=grain(gl_FragCoord.xy)*.018*(1.-car*.3);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}
`;


  // Smooth night pipeline: one geometry pass, a small bloom chain and stable analytic light pools.
  // No depth reprojection, temporal history, shadow atlas, ray-marched mist, or second scene render.
  const smoothNightFS=`precision highp float;varying vec3 vColor,vWorld,vNightCenter,vSmoothNormal;varying float vDepth,vNightTag;
uniform vec3 uCam,uCar,uCarRight,uCarForward,uHillsAmp,uHillsFreq,uCurveAmp,uCurveFreq,uRoadA,uRoadB;
uniform float uHDR,uKind,uMaterial,uNightPart,uStage;
uniform vec4 uLitePos[8],uLiteDir[8];
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 tintLight(float t){if(t>3.5&&t<4.5||t>7.5)return vec3(1.,.04,.018);if(t>6.5||t>1.5&&t<2.5)return vec3(.08,.58,.86);return vec3(1.,.63,.32);}
vec3 tone(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
 vec3 col=max(vColor,vec3(0.));vec3 base=col*col;
 float ground=dot(uHillsAmp,sin(uHillsFreq*vWorld.z)),center=dot(uCurveAmp,sin(uCurveFreq*vWorld.z)),h=vWorld.y-ground;
 float asphalt=(1.-smoothstep(4.65,5.1,abs(vWorld.x-center)))*(1.-smoothstep(.07,.135,abs(h)))*step(uKind,.01)*step(uMaterial,-.1);
 float isRoadColor=1.-smoothstep(.035,.12,min(length(col-uRoadA),length(col-uRoadB)));
 float wet=asphalt*isRoadColor*(.70+.30*sin(vWorld.z*.65+sin(vWorld.x*2.7)));
 vec3 c=base*vec3(.042,.065,.115);c=mix(c,vec3(.016,.023,.039)*(1.+.13*sin(vWorld.z*1.9+vWorld.x*3.1)),wet*.90);
 float tag=vNightTag;
 if(uNightPart>.5){if(uNightPart<1.5){float k=hash(floor(vNightCenter.xz*3.1)+floor(vNightCenter.y*2.5));tag=k<.48?(k<.052?2.:1.):0.;}else tag=uNightPart<2.5?3.:7.;}
 vec3 carN=vec3(0.,1.,0.),carV=normalize(uCam-vWorld),carF0=vec3(.04);float carRough=.55,carMetal=0.;
 bool vehicle=uKind>1.5||(uKind>.5&&dot(vSmoothNormal,vSmoothNormal)>.15);
 if(vehicle){
  c+=base*.19;
 #ifdef CAR_NORMALS
  carN=dot(vSmoothNormal,vSmoothNormal)>.15?normalize(vSmoothNormal):normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(carN,carV)<0.)carN=-carN;
  float mat=-vNightTag;
  if(mat<.5){float b=col.b,r=col.r,g=col.g;mat=max(max(r,g),b)<.21?4.:b>r*1.22&&g>r*1.12&&b<.8?2.:1.;}
  vec3 q=vWorld-uCar;vec3 local=vec3(dot(q,uCarRight),q.y,dot(q,uCarForward));
  // Stable microstructure, attenuated below pixel size. No shimmer on distant/faint parts.
  if(uKind<1.5)local=vec3(vWorld.x,h,vWorld.z);
  float px=max(length(dFdx(local)),length(dFdy(local))),micro=(1.-smoothstep(.013,.055,px))*step(1.5,uKind);
  float fleck=hash(floor(local.xz*151.+local.y*93.)),dust=hash(floor(local.xz*31.+local.y*39.));
  float grime=(1.-smoothstep(.18,.73,local.y))*(.12+.11*dust);
  if(mat<1.5){carRough=.22+micro*.07*fleck+grime*.22;carF0=vec3(.047);base*=1.-grime*.88+micro*(fleck-.5)*.045;}
  else if(mat<2.5){carRough=.09;carF0=vec3(.075);base=base*.36+vec3(.007,.012,.018);}
  else if(mat<3.5){carMetal=1.;carRough=.26;carF0=base*.84;}
  else if(mat<4.5){carRough=.92;carF0=vec3(.026);base*=.58+micro*.13*fleck;}
  else if(mat<5.5){carRough=.54;carF0=vec3(.038);}
  else{carRough=.45;carF0=vec3(.043);}
  float nv=max(.002,dot(carN,carV));vec3 F=carF0+(1.-carF0)*pow(1.-nv,5.);
  vec3 R=reflect(-carV,carN);
  float horizon=1.-smoothstep(.02+.14*carRough,.42+.23*carRough,abs(R.y-.01));
  float city=smoothstep(.46-carRough*.28,.69+carRough*.18,.5+.5*cos(24.*atan(R.z,R.x)+vWorld.z*.18));
  if(uKind<1.5)city=mix(city,.45,mat>1.5&&mat<2.5?.80:.45);
  float sky=smoothstep(-.16,.45,R.y);
  vec3 env=mix(vec3(.016,.022,.035),vec3(.11,.20,.34),sky);
  env+=horizon*(vec3(.47,.27,.12)*city+vec3(.06,.09,.13));
  float reflectionWeight=1.-carRough*.68;
  vec3 L=normalize(vec3(-.41,.63,-.50)),H=normalize(L+carV);
  float nl=max(dot(carN,L),0.),nh=max(dot(carN,H),0.),a=max(.065,carRough*carRough),a2=a*a;
  float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)+.00001),k=pow(carRough+1.,2.)/8.;
  float G=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
  vec3 direct=min(vec3(.42),D*G*F/max(4.*nl*nv,.001))*vec3(.39,.46,.58)*nl;
  c=base*(1.-carMetal)*vec3(.19,.23,.30)*(.58+.42*nl)*(1.-F)+env*F*reflectionWeight*1.65+direct;
  if(mat<1.5){float coat=pow(1.-nv,3.);c+=env*(.14+.42*coat);c+=base*.17;}
  if(mat>1.5&&mat<2.5)c+=env*.17*reflectionWeight; // reflective tinted glazing
  if(mat>2.5&&mat<3.5)c+=base*.055; // subdued machined-metal ambient
 #endif
 } else if(uKind>.5)c+=base*.065;
 if(tag>.5){float emission=tag<2.5?1.25:tag<3.5?3.8:tag<4.5?3.2:tag<5.5?3.4:tag<6.5?.7:1.75;c+=tintLight(tag)*emission;}
 if(vDepth<72.)for(int j=0;j<8;j++){vec4 l=uLitePos[j],di=uLiteDir[j];if(l.w<.5||di.w<.001)continue;
 vec3 d=l.xyz-vWorld;float ds=dot(d,d);float fade=max(0.,1.-ds/560.);float power=l.w>3.5&&l.w<4.5?3.:l.w>4.5&&l.w<5.5?10.:l.w>5.5?2.5:14.;
 float cone=1.;if(l.w>4.5&&l.w<5.5)cone=smoothstep(.70,.96,dot(-d*inversesqrt(max(ds,.01)),di.xyz));
 vec3 contribution=base*.24+vec3(.024)*wet;
 #ifdef CAR_NORMALS
 if(vehicle){vec3 L=d*inversesqrt(max(ds,.001)),H=normalize(L+carV);float nl=max(dot(carN,L),0.),nh=max(dot(carN,H),0.);float shine=pow(nh,mix(65.,3.,carRough));contribution=(base*(1.-carMetal)*.24+carF0*shine*(1.-carRough)*.75)*nl;}
 #endif
 c+=contribution*tintLight(l.w)*power*di.w*fade*cone/(1.+ds);
 if(asphalt>.001){float cy=max(.4,uCam.y-ground),ly=max(.28,l.y-ground);vec2 imagePoint=mix(uCam.xz,l.xz,cy/(cy+ly));vec2 rel=vWorld.xz-imagePoint;
 float q=rel.x*rel.x*7.+rel.y*rel.y*.085;float streak=1./(1.+q*q);
 c+=wet*streak*fade*di.w*tintLight(l.w)*(l.w>3.5&&l.w<4.5?.52:l.w>5.5?.06:.32);
 }}
 // Contact shadow follows the player; projected original shadow is also retained.
 float shadow=1.-smoothstep(.03,1.,length(vec2(dot(vWorld-uCar,uCarRight)/1.13,dot(vWorld-uCar,uCarForward)/2.05)));
 c*=1.-shadow*asphalt*.52;
 float fog=smoothstep(42.,175.,vDepth);vec3 haze=vec3(.010,.020,.041);c=mix(c,haze,fog*.78);
 if(uKind<.5&&uMaterial<0.&&asphalt>.5&&isRoadColor<.4)c+=base*.10;
 if(uHDR<.5)c=pow(tone(max(c,vec3(0.))*.88),vec3(1./2.2));
 gl_FragColor=vec4(c,1.);
}`;
  const smoothToneFS=glowCommon+`
uniform sampler2D uScene,uGlow0;uniform float uFilm;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec3 c=max(texture2D(uScene,vUV).rgb,vec3(0.))+decodeGlow(texture2D(uGlow0,vUV).rgb)*.27;
 c=aces(c*.86);float y=dot(c,vec3(.2126,.7152,.0722));if(uFilm>.5){c=mix(vec3(y),c,.96);c+=vec3(-.005,.009,.012)*(1.-smoothstep(.08,.45,y));c+=vec3(.020,.006,-.012)*smoothstep(.45,.88,y);}
 c*=1.-smoothstep(.47,.71,length(vUV-.5))*.09;
 gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}
`;

  function makeProgram(gl,vs,fs){const shader=(type,src)=>{let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const e=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(e)}return s};const v=shader(gl.VERTEX_SHADER,vs),f=shader(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
  function create(gl, originalVS) {
    const api={scene:null, sceneKey:null,hdr:false,failed:false,instancing:null};let instanceProgram,baseProgram,skyProgram,toneProgram,quad,sTex,fb,hTex,depth,fbSize='',hdrPossible=false,meshBuffers={},batchBuffers=[],merged=null,mergedCount=0,uploadedKey=null;
    if(gl){try{api.instancing=gl.getExtension('ANGLE_instanced_arrays');instanceProgram=makeProgram(gl,iVS,shadeFS);baseProgram=makeProgram(gl,originalVS,shadeFS);const hf=gl.getExtension('OES_texture_half_float'),color=gl.getExtension('EXT_color_buffer_half_float');hdrPossible=!!(hf&&color);if(hdrPossible){api.half=hf.HALF_FLOAT_OES;skyProgram=makeProgram(gl,screenVS,skyFS);toneProgram=makeProgram(gl,screenVS,toneFS);quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);sTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,sTex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)} }catch(e){api.failed=true;console.warn('Graphics Level 1 fallback:',e.message)}}
    let pbr=null, pbrDisabled=false, shadowDisabled=false, queue=[], shadowTargets=[];
    let lite=null,liteDisabled=false,liteSize='',liteTargets=[];
    function freeLite(){for(const t of liteTargets){gl.deleteFramebuffer(t.frame);gl.deleteTexture(t.tex)}liteTargets=[];liteSize=''}
    function initLite(){if(liteDisabled)return false;if(lite)return true;try{
      const frag=(gl.getExtension('OES_standard_derivatives')?'#extension GL_OES_standard_derivatives : enable\n#define CAR_NORMALS 1\n':'')+smoothNightFS;
      lite={base:makeProgram(gl,nightBaseVS(originalVS),frag),inst:makeProgram(gl,nightInstVS.replace('vColor=aTint;','vColor=aTint*aShade;').replace('gl_Position.z-=.00016*gl_Position.w','gl_Position.z-=.000035*gl_Position.w'),frag)};
      if(hdrPossible){lite.down=makeProgram(gl,screenVS,bloomDownFS);lite.blur=makeProgram(gl,screenVS,bloomBlurFS);lite.tone=makeProgram(gl,screenVS,smoothToneFS)}
      if(api.instancing){if(!quad){quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW)}
        const count=780,buffer=gl.createBuffer(),data=new Float32Array(count*4),key=h32('rain-particles');for(let i=0;i<count;i++)data.set([random(key,i*3),random(key,i*3+1),random(key,i*3+2),i<640?0:i<740?1:2],i*4);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);lite.weather={rain:makeProgram(gl,rainVS,rainFS),count,buffer};}
      return true
    }catch(e){lite=null;liteDisabled=true;console.warn('Smooth renderer fallback:',e.message);return false}}
    function resizeLite(c){const key=c.width+'x'+c.height;if(key===liteSize)return true;freeLite();const oldCount=targetList.length;try{const w=Math.max(2,Math.ceil(c.width/4)),h=Math.max(2,Math.ceil(c.height/4));for(let i=0;i<2;i++){const t=effectTarget(w,h,false,true);targetList.pop();liteTargets.push(t)}liteSize=key;return true}catch(e){freeLite();for(const t of targetList.splice(oldCount)){gl.deleteFramebuffer(t.frame);gl.deleteTexture(t.tex);if(t.depth)gl.deleteRenderbuffer(t.depth)}return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null)}}
    function liteUniform(p,k,m,c){const u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x),f=(n,x)=>gl.uniform1f(u(n),x);uniforms(p,c);setupWorldUniforms(p,c);f('uStage',api.stage);f('uKind',k);f('uMaterial',m);f('uNightPart',0);v('uRoadA',rgb(c.theme.road[0]));v('uRoadB',rgb(c.theme.road[1]));v('uCar',c.car);v('uCarRight',c.carRight);v('uCarForward',c.carForward);gl.uniform4fv(u('uLitePos[0]'),lightsNow.surface.pos.slice(0,32));gl.uniform4fv(u('uLiteDir[0]'),lightsNow.surface.dir.slice(0,32))}
    function smoothRender(){const c=api.context;lightsNow=nightLights(api.scene,c,8);renderGeometry(lite.base,lite.inst,c,liteUniform);queue=[];if(api.stage>=8&&lite.weather)rainDraw(lite.weather);if(api.hdr){
      if(liteTargets.length===2){const [a,b]=liteTargets;setTarget(a);fullscreen(lite.down,()=>{const p=lite.down;bindTex(p,'uTex',0,gl.TEXTURE_2D,hTex);gl.uniform3fv(gl.getUniformLocation(p,'uPixel'),[1/c.width,1/c.height,0]);gl.uniform1f(gl.getUniformLocation(p,'uFirst'),1)});for(const [target,input,d] of [[b,a,[1/a.w,0,0]],[a,b,[0,1/a.h,0]]]){setTarget(target);fullscreen(lite.blur,()=>{const p=lite.blur;bindTex(p,'uTex',0,gl.TEXTURE_2D,input.tex);gl.uniform3fv(gl.getUniformLocation(p,'uPixel'),d)})}gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,c.width,c.height);gl.disable(gl.DEPTH_TEST);fullscreen(lite.tone,()=>{const p=lite.tone;bindTex(p,'uScene',0,gl.TEXTURE_2D,hTex);bindTex(p,'uGlow0',1,gl.TEXTURE_2D,a.tex);gl.uniform1f(gl.getUniformLocation(p,'uFilm'),api.stage>=9?1:0)})}
      else{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,c.width,c.height);gl.disable(gl.DEPTH_TEST);screen(toneProgram,hTex);api.calls++}gl.enable(gl.DEPTH_TEST)}
      disableAttribs();stats={level:LEVEL,materialStage:api.stage,performance:'smooth',instances:api.scene.total,batches:api.instancing?batchBuffers.length:1,drawCalls:api.calls,hdr:api.hdr,renderer:api.instancing?'webgl-instanced':'webgl-batched',lightBudget:8,bloomScales:api.hdr&&liteTargets.length===2?1:0,volumeSteps:0,motionSamples:0,weatherParticles:api.stage>=8?lite.weather?.count||0:0,reflection:'analytic',film:api.stage>=9,lod:api.scene.counts,minClearance:api.scene.minClearance};
    }
    function texture2D(data,w,h,mips=true){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mips?gl.LINEAR_MIPMAP_LINEAR:(data&&w>1?gl.LINEAR:gl.NEAREST));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,mips||data&&w>1?gl.LINEAR:gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(mips){gl.generateMipmap(gl.TEXTURE_2D);const ext=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))}return t}
    function envTexture(dusk){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_CUBE_MAP,t);for(const q of cubeFaces(dusk))gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+q.face,q.mip,gl.RGBA,q.n,q.n,0,gl.RGBA,gl.UNSIGNED_BYTE,q.data);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
    function setupPBR(){if(pbrDisabled)return false;if(pbr)return true;if(!gl.getExtension('OES_standard_derivatives')){pbrDisabled=true;return false}try{const maps=makeMaterials(),grad=!!gl.getExtension('EXT_shader_texture_lod'),frag=grad?'#extension GL_EXT_shader_texture_lod : enable\n#define TAXI_GRAD 1\n'+pbrFS:pbrFS;gl.activeTexture(gl.TEXTURE0);let base,instance;try{base=makeProgram(gl,pbrBaseVS(originalVS),frag);instance=makeProgram(gl,pbrInstanceVS,frag)}catch(e){if(!grad)throw e;console.warn('Explicit texture gradient fallback:',e.message);base=makeProgram(gl,pbrBaseVS(originalVS),pbrFS);instance=makeProgram(gl,pbrInstanceVS,pbrFS)}pbr={base,instance,albedo:texture2D(maps.albedo,maps.width,maps.height),normal:texture2D(maps.normal,maps.width,maps.height),orm:texture2D(maps.orm,maps.width,maps.height),env:[envTexture(false),null],white:texture2D(new Uint8Array([255,255,255,255]),1,1,false)};return true}catch(e){pbrDisabled=true;pbr=null;console.warn('Level 2 material fallback:',e.message);return false}}
    function setupShadows(){if(shadowDisabled)return false;if(shadowTargets.length===3)return true;try{pbr.env[1]=pbr.env[1]||envTexture(true);pbr.shadowBase=makeProgram(gl,shadowBaseVS,shadowFS);pbr.shadowInst=makeProgram(gl,shadowInstVS,shadowFS);for(const size of [1024,1024,512]){gl.activeTexture(gl.TEXTURE0);const tex=texture2D(null,size,size,false),frame=gl.createFramebuffer(),depth=gl.createRenderbuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);shadowTargets.push({size,tex,frame,depth});if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer incomplete')}return true}catch(e){shadowDisabled=true;for(const t of shadowTargets){gl.deleteFramebuffer(t.frame);gl.deleteRenderbuffer(t.depth);gl.deleteTexture(t.tex)}shadowTargets=[];console.warn('Level 3 shadow fallback:',e.message);return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null)}}
    function bindTex(p,name,unit,target,t){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(target,t);gl.uniform1i(gl.getUniformLocation(p,name),unit)}
    function materialUniforms(p,kind,mat,c=api.context,stage=api.stage){const t=c.theme;uniforms(p,c);const u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x),f=(n,x)=>gl.uniform1f(u(n),x);f('uStage',stage);f('uKind',kind);f('uMaterial',mat);f('uHeight',c.ground||0);v('uRoadA',rgb(t.road[0]));v('uRoadB',rgb(t.road[1]));v('uEdge',rgb(t.edge));v('uLine',rgb(t.line));v('uCurbA',rgb(t.curb[0]));v('uCurbB',rgb(t.curb[1]));v('uGroundA',rgb(t.ground[0]));v('uGroundB',rgb(t.ground[1]));v('uCar',c.car||[0,0,0]);v('uCarRight',c.carRight||[1,0,0]);v('uCarForward',c.carForward||[0,0,1]);v('uLight',stage>=3?duskLight:unit([-.45,.85,-.35]));bindTex(p,'uAlbedo',0,gl.TEXTURE_2D,pbr.albedo);bindTex(p,'uNormal',1,gl.TEXTURE_2D,pbr.normal);bindTex(p,'uORM',2,gl.TEXTURE_2D,pbr.orm);bindTex(p,'uEnv',3,gl.TEXTURE_CUBE_MAP,pbr.env[stage>=3?1:0]);for(let i=0;i<3;i++){const s=shadowTargets[i];bindTex(p,'uShadow'+i,4+i,gl.TEXTURE_2D,s?.tex||pbr.white);gl.uniformMatrix4fv(u('uLight'+i),false,s?.matrix||new Float32Array(16))}v('uShadowSize',shadowTargets.length?shadowTargets.map(t=>t.size):[1,1,1])}
    function baseDraw(q,p,shadow=false){disableAttribs();gl.bindBuffer(gl.ARRAY_BUFFER,q.buf);attrib(p,'aPos',3,24,0);if(!shadow){attrib(p,'aColor',3,24,12);if(q.night){gl.bindBuffer(gl.ARRAY_BUFFER,q.night);attrib(p,'aNight',1,4,0)}else{let loc=gl.getAttribLocation(p,'aNight');if(loc>=0)gl.vertexAttrib1f(loc,0)}}gl.drawArrays(gl.TRIANGLES,q.start||0,q.n);api.calls++}
    function instanceDraw(p,shadow=false){upload();if(!api.instancing){baseDraw({buf:merged,n:mergedCount},p,shadow);return}disableAttribs();for(const g of batchBuffers){if(!shadow){gl.uniform1f(gl.getUniformLocation(p,'uMaterial'),materialForPart(g.part));if(api.stage>=6)gl.uniform1f(gl.getUniformLocation(p,'uNightPart'),g.part==='window-glass'?1:g.part==='streetlamp-light'?2:g.part==='shop-sign-strip'?3:0)}gl.bindBuffer(gl.ARRAY_BUFFER,meshBuffers[g.mesh]);attrib(p,'aLocal',3,16,0);if(api.smooth&&!shadow)attrib(p,'aShade',1,16,12);gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);attrib(p,'aCenter',3,44,0,1);attrib(p,'aScale',3,44,12,1);attrib(p,'aRot',2,44,24,1);if(!shadow)attrib(p,'aTint',3,44,32,1);api.instancing.drawArraysInstancedANGLE(gl.TRIANGLES,0,MESH[g.mesh].length/4,g.count);api.calls++}disableAttribs()}
    function renderShadows(){const c=api.context;gl.enable(gl.DEPTH_TEST);gl.clearColor(1,1,1,1);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.0,1.5);for(let i=0;i<3;i++){const t=shadowTargets[i];t.matrix=lightMatrix(c.cam,c.f,[34,85,180][i],t.size);gl.bindFramebuffer(gl.FRAMEBUFFER,t.frame);gl.viewport(0,0,t.size,t.size);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);for(const q of queue){const inst=q.inst&&api.instancing,p=inst?pbr.shadowInst:pbr.shadowBase;gl.useProgram(p);gl.uniformMatrix4fv(gl.getUniformLocation(p,'uLightMatrix'),false,t.matrix);if(inst)instanceDraw(p,true);else if(q.inst){upload();baseDraw({buf:merged,n:mergedCount},p,true)}else baseDraw(q,p,true)}}gl.disable(gl.POLYGON_OFFSET_FILL);gl.clearColor(0,0,0,0);gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,c.width,c.height)}
    function renderPBR(){if(api.stage>=3)renderShadows();if(api.stage>=4){if(api.stage>=6)lightsNow=nightLights(api.scene,api.context);renderEffects();if(api.stage>=6)renderGeometry(night.base,night.inst,api.context,nightUniform);else renderGeometry(fx.base,fx.inst,api.context,finalEffectsUniforms);queue=[];return;}for(const q of queue){if(q.inst){upload();if(api.instancing){materialUniforms(pbr.instance,0,1);instanceDraw(pbr.instance)}else{materialUniforms(pbr.base,0,-1);baseDraw({buf:merged,n:mergedCount},pbr.base)}}else{materialUniforms(pbr.base,q.kind??0,-1);baseDraw(q,pbr.base)}}queue=[]}
    let fx=null,fxDisabled=false,wetDisabled=false,fxSize='',reflectContext=null;
    const targetList=[];
    function effectTarget(w,h,withDepth=false,linear=false){gl.activeTexture(gl.TEXTURE0);const tex=texture2D(null,w,h,false);if(linear){gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)}const frame=gl.createFramebuffer(),depth=withDepth?gl.createRenderbuffer():null,t={tex,frame,depth,w,h};targetList.push(t);gl.bindFramebuffer(gl.FRAMEBUFFER,frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);if(depth){gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)}if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Effects framebuffer incomplete');return t}
    let night=null,nightDisabled=false,volumeDisabled=false,nightSize='',nightTargets=[],lightsNow=null;
    function freeNight(){for(const t of nightTargets){gl.deleteFramebuffer(t.frame);gl.deleteTexture(t.tex)}nightTargets=[];nightSize=''}
    function nt(w,h){const t=effectTarget(w,h,false,true);targetList.pop();nightTargets.push(t);return t}
    function nightPrograms(){if(nightDisabled)return false;if(night)return true;try{const frag=nightFragment(),reflect=nightFragment(true),base=makeProgram(gl,nightBaseVS(originalVS),frag),inst=makeProgram(gl,nightInstVS,frag);night={base,inst,reflectBase:makeProgram(gl,nightBaseVS(originalVS),reflect),reflectInst:makeProgram(gl,nightInstVS,reflect),reflectSky:makeProgram(gl,screenVS,nightReflectionSkyFS),down:makeProgram(gl,screenVS,bloomDownFS),blur:makeProgram(gl,screenVS,bloomBlurFS),tone:makeProgram(gl,screenVS,nightToneFS),env:envTexture('night')};return true}catch(e){nightDisabled=true;night=null;console.warn('Level 6 fallback:',e.message);return false}}
    function volumePrograms(){if(volumeDisabled)return false;if(night.volume)return true;try{night.volume=makeProgram(gl,screenVS,volumeFS);night.volumeBlur=makeProgram(gl,screenVS,volumeBlurFS);night.noise=texture2D(noiseTile(),32,32,false);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return true}catch(e){volumeDisabled=true;console.warn('Level 7 fallback:',e.message);return false}}
    function resizeNight(c,vol){const key=c.width+'x'+c.height+':'+vol;if(nightSize===key)return true;freeNight();try{night.bloom=[];for(let i=1;i<=3;i++){const w=Math.max(2,Math.ceil(c.width/(1<<i))),h=Math.max(2,Math.ceil(c.height/(1<<i)));night.bloom.push({a:nt(w,h),b:nt(w,h)})}night.vol=vol?[nt(fx.g.w,fx.g.h),nt(fx.g.w,fx.g.h),nt(fx.g.w,fx.g.h)]:[];nightSize=key;return true}catch(e){freeNight();console.warn('Night target fallback:',e.message);return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null)}}
    function bindLights(p,l){gl.uniform4fv(gl.getUniformLocation(p,'uNightPos[0]'),l.pos);gl.uniform4fv(gl.getUniformLocation(p,'uNightDir[0]'),l.dir)}
    function nightUniform(p,k,m,c,reflect=false){if(reflect){materialUniforms(p,k,m,c,6);setupWorldUniforms(p,c);gl.uniform3fv(gl.getUniformLocation(p,'uPlaneN'),c.planeN);gl.uniform3fv(gl.getUniformLocation(p,'uPlaneP'),c.planeP)}else finalEffectsUniforms(p,k,m,c);bindTex(p,'uEnv',3,gl.TEXTURE_CUBE_MAP,night.env);gl.uniform1f(gl.getUniformLocation(p,'uNightPart'),0);bindLights(p,lightsNow.surface);gl.uniform1f(gl.getUniformLocation(p,'uWeather'),api.stage>=8?1:0);gl.uniform1f(gl.getUniformLocation(p,'uWeatherTime'),c.nightTime||0);gl.uniform1f(gl.getUniformLocation(p,'uGradeFix'),api.stage>=9?gradeFix():0)}
    function renderVolume(){const c=api.context,v=night.vol;setTarget(v[0]);fullscreen(night.volume,()=>{const p=night.volume,u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x);bindTex(p,'uGBuffer',0,gl.TEXTURE_2D,fx.g.tex);bindTex(p,'uNoise',1,gl.TEXTURE_2D,night.noise);v('uResolution',[fx.g.w,fx.g.h,0]);gl.uniform1f(u('uAspect'),c.aspect);v('uCam',c.cam);v('uRight',c.r);v('uUp',c.up);v('uForward',c.f);setupWorldUniforms(p,c);gl.uniform1f(u('uTime'),c.nightTime||0);bindLights(p,lightsNow.volume)});
      for(const [target,source,d] of [[v[1],v[0],[1,0,0]],[v[2],v[1],[0,1,0]]]){setTarget(target);fullscreen(night.volumeBlur,()=>{const p=night.volumeBlur,u=n=>gl.getUniformLocation(p,n);bindTex(p,'uGBuffer',0,gl.TEXTURE_2D,fx.g.tex);bindTex(p,'uTex',1,gl.TEXTURE_2D,source.tex);gl.uniform3fv(u('uResolution'),[fx.g.w,fx.g.h,0]);gl.uniform3fv(u('uDirection'),d);gl.uniform1f(u('uAspect'),c.aspect)})}}
    let weather=null,weatherDisabled=false,history=null,renderCamera=null;
    function weatherPrograms(){if(weatherDisabled)return false;if(weather)return true;try{const rain=makeProgram(gl,rainVS,rainFS),tone=makeProgram(gl,screenVS,weatherToneFS),buffer=gl.createBuffer(),count=3400,data=new Float32Array(count*4),key=h32('rain-particles');for(let i=0;i<count;i++)data.set([random(key,i*3),random(key,i*3+1),random(key,i*3+2),i<2800?0:i<3200?1:2],i*4);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);weather={rain,tone,buffer,count};return true}catch(e){weatherDisabled=true;console.warn('Weather fallback:',e.message);return false}}
    function rainDraw(w=weather){if(!api.instancing||!w)return;const c=api.context,p=w.rain,u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x);gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,c.width,c.height);disableAttribs();uniforms(p,c);setupWorldUniforms(p,c);v('uCar',c.car);v('uCarRight',c.carRight);v('uCarForward',c.carForward);gl.uniform1f(u('uTime'),c.nightTime||0);gl.uniform1f(u('uSpeed'),c.speed||0);gl.uniform1f(u('uGradeFix'),api.stage>=9?gradeFix():0);gl.uniform4fv(u('uRainLights[0]'),lightsNow.surface.pos.slice(0,32));gl.bindBuffer(gl.ARRAY_BUFFER,quad);attrib(p,'aQuad',2,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,w.buffer);attrib(p,'aRainSeed',4,0,0,1);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);api.instancing.drawArraysInstancedANGLE(gl.TRIANGLES,0,6,w.count);gl.depthMask(true);gl.disable(gl.BLEND);disableAttribs();api.calls++}
    function weatherUniforms(p,c){const u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x),f=(n,x)=>gl.uniform1f(u(n),x);const prev=history&&Math.abs(c.nightTime-history.time)<.2&&Math.abs(c.cam[2]-history.cam[2])<5?history:null;v('uCam',c.cam);v('uRight',c.r);v('uUp',c.up);v('uForward',c.f);v('uPrevCam',prev?.cam||c.cam);v('uPrevRight',prev?.r||c.r);v('uPrevUp',prev?.up||c.up);v('uPrevForward',prev?.f||c.f);v('uCar',c.car);v('uCarRight',c.carRight);v('uCarForward',c.carForward);f('uTime',c.nightTime||0);f('uSpeed',c.speed||0);f('uFilm',api.stage>=9?1:0);f('uGradeFix',api.stage>=9?gradeFix():0);f('uHistory',prev&&params.get('motion')==='1'?1:0);f('uAspect',c.aspect);v('uResolution',[fx.g.w,fx.g.h,0]);bindTex(p,'uGBuffer',5,gl.TEXTURE_2D,fx.g.tex);
      const positions=new Float32Array(48),deltas=new Float32Array(48),objects=(c.motionObjects?.()||[]).slice(0,12);for(let i=0;i<objects.length;i++){const o=objects[i],old=prev?.objects.get(o.id),d=old?o.p.map((x,j)=>Math.max(-3,Math.min(3,x-old[j]))):[0,0,0];positions.set([...o.p,o.w],i*4);deltas.set([...d,o.l],i*4)}gl.uniform4fv(u('uMovingPos[0]'),positions);gl.uniform4fv(u('uMovingDelta[0]'),deltas);history={cam:c.cam.slice(),r:c.r.slice(),up:c.up.slice(),f:c.f.slice(),time:c.nightTime,objects:new Map(objects.map(o=>[o.id,o.p.slice()]))};}
    function renderNightPost(){const c=api.context;if(api.stage>=8)rainDraw();if(api.stage>=7)renderVolume();let source={tex:hTex,w:c.width,h:c.height};for(let i=0;i<3;i++){const {a,b}=night.bloom[i];setTarget(a);fullscreen(night.down,()=>{const p=night.down;bindTex(p,'uTex',0,gl.TEXTURE_2D,source.tex);gl.uniform3fv(gl.getUniformLocation(p,'uPixel'),[1/source.w,1/source.h,0]);gl.uniform1f(gl.getUniformLocation(p,'uFirst'),i===0?1:0)});for(const [target,input,d] of [[b,a,[1/a.w,0,0]],[a,b,[0,1/a.h,0]]]){setTarget(target);fullscreen(night.blur,()=>{const p=night.blur;bindTex(p,'uTex',0,gl.TEXTURE_2D,input.tex);gl.uniform3fv(gl.getUniformLocation(p,'uPixel'),d)})}source=a}
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,c.width,c.height);gl.disable(gl.DEPTH_TEST);const tone=api.stage>=8?weather.tone:night.tone;fullscreen(tone,()=>{const p=tone;bindTex(p,'uScene',0,gl.TEXTURE_2D,hTex);night.bloom.forEach((g,i)=>bindTex(p,'uGlow'+i,i+1,gl.TEXTURE_2D,g.a.tex));bindTex(p,'uVolume',4,gl.TEXTURE_2D,api.stage>=7?night.vol[2].tex:pbr.white);gl.uniform1f(gl.getUniformLocation(p,'uVol'),api.stage>=7?1:0);if(api.stage>=8)weatherUniforms(p,c)});gl.enable(gl.DEPTH_TEST)}
    function freeEffects(){for(const t of targetList){gl.deleteFramebuffer(t.frame);gl.deleteTexture(t.tex);if(t.depth)gl.deleteRenderbuffer(t.depth)}targetList.length=0;fxSize=''}
    function effectPrograms(){if(fxDisabled)return false;if(fx)return true;try{if(!quad){quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW)}const vars=effectsFragment(pbrFS);fx={gBase:makeProgram(gl,pbrBaseVS(originalVS),gbufferFS),gInst:makeProgram(gl,pbrInstanceVS,gbufferFS),ao:makeProgram(gl,screenVS,gtaoFS),blur:makeProgram(gl,screenVS,gtaoBlurFS),combine:makeProgram(gl,screenVS,effectCombineFS),debug:makeProgram(gl,screenVS,aoDebugFS),base:makeProgram(gl,pbrBaseVS(originalVS),'#define TAXI_EFFECTS 1\n'+vars),inst:makeProgram(gl,pbrInstanceVS,'#define TAXI_EFFECTS 1\n'+vars)};return true}catch(e){fxDisabled=true;fx=null;console.warn('Level 4 AO fallback:',e.message);return false}}
    function reflectionPrograms(){if(wetDisabled)return false;if(fx.reflectBase)return true;try{const frag=effectsFragment(pbrFS,true);fx.reflectBase=makeProgram(gl,pbrBaseVS(originalVS),frag);fx.reflectInst=makeProgram(gl,pbrInstanceVS,frag);fx.reflectSky=makeProgram(gl,screenVS,reflectionSkyFS);return true}catch(e){wetDisabled=true;console.warn('Level 5 reflections fallback:',e.message);return false}}
    function resizeEffects(c,wet){let w=Math.max(2,Math.ceil(c.width/2)),h=Math.max(2,Math.ceil(c.height/2)),key=w+'x'+h+(wet?':wet':'');if(fxSize===key)return true;freeEffects();try{fx.g=effectTarget(w,h,true);fx.a=effectTarget(w,h);fx.b=effectTarget(w,h);fx.c=effectTarget(w,h);fx.effects=effectTarget(w,h,false,true);fx.reflection=wet?effectTarget(w,h,true,true):null;fxSize=key;return true}catch(e){freeEffects();console.warn('Effects buffer fallback:',e.message);return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null)}}
    function setTarget(t,clear=null,depthTest=false){gl.bindFramebuffer(gl.FRAMEBUFFER,t.frame);gl.viewport(0,0,t.w,t.h);if(depthTest)gl.enable(gl.DEPTH_TEST);else gl.disable(gl.DEPTH_TEST);if(clear){gl.clearColor(...clear);gl.clear(gl.COLOR_BUFFER_BIT|(t.depth?gl.DEPTH_BUFFER_BIT:0))}}
    function fullscreen(p,fn){disableAttribs();gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,quad);attrib(p,'aQuad',2,0,0);fn();gl.drawArrays(gl.TRIANGLES,0,6);api.calls++}
    function setupWorldUniforms(p,c){const u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x);const h=c.theme.hills,curve=c.theme.curve;v('uHillsAmp',[h[0],h[2],h[4]]);v('uHillsFreq',[h[1],h[3],h[5]]);v('uCurveAmp',[curve[0],curve[2],0]);v('uCurveFreq',[curve[1],curve[3],0]);}
    function gUniforms(p,c){uniforms(p,c);setupWorldUniforms(p,c)}
    function renderGeometry(base,inst,c,configure,shadow=false){for(const q of queue){if(q.inst){upload();if(api.instancing){configure(inst,0,1,c);instanceDraw(inst,shadow)}else{configure(base,0,-1,c);baseDraw({buf:merged,n:mergedCount},base,shadow)}}else{configure(base,q.kind??0,-1,c);baseDraw(q,base,shadow)}}}
    function renderAO(){const c=api.context;setTarget(fx.g,[1,1,.5,.5],true);renderGeometry(fx.gBase,fx.gInst,c,(p,k,m,c)=>gUniforms(p,c),true);
      setTarget(fx.a);fullscreen(fx.ao,()=>{const p=fx.ao,u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x);bindTex(p,'uGBuffer',0,gl.TEXTURE_2D,fx.g.tex);v('uResolution',[fx.g.w,fx.g.h,0]);gl.uniform1f(u('uAspect'),c.aspect);v('uCam',c.cam);v('uRight',c.r);v('uUp',c.up);v('uForward',c.f);setupWorldUniforms(p,c);const contacts=(c.contacts?c.contacts():[]).slice(0,12),data=new Float32Array(48);contacts.forEach((v,i)=>data.set(v,i*4));gl.uniform4fv(u('uContacts[0]'),data);gl.uniform1f(u('uContactCount'),contacts.length);gl.uniform1f(u('uPlayerAir'),Math.max(0,c.car[1]-c.ground))});
      for(const [target,source,d] of [[fx.b,fx.a,[1,0,0]],[fx.c,fx.b,[0,1,0]]]){setTarget(target);fullscreen(fx.blur,()=>{const p=fx.blur,u=n=>gl.getUniformLocation(p,n);bindTex(p,'uGBuffer',0,gl.TEXTURE_2D,fx.g.tex);bindTex(p,'uAO',1,gl.TEXTURE_2D,source.tex);gl.uniform3fv(u('uResolution'),[fx.g.w,fx.g.h,0]);gl.uniform3fv(u('uDirection'),d);gl.uniform1f(u('uAspect'),c.aspect)})}}
    function renderReflection(){const c=reflectContext=reflectionCamera(api.context),isNight=api.stage>=6,p=isNight?night.reflectSky:fx.reflectSky;setTarget(fx.reflection,[0,0,0,1],false);fullscreen(p,()=>{const u=n=>gl.getUniformLocation(p,n);bindTex(p,'uEnv',0,gl.TEXTURE_CUBE_MAP,isNight?night.env:pbr.env[1]);gl.uniform3fv(u('uRight'),c.r);gl.uniform3fv(u('uUp'),c.up);gl.uniform3fv(u('uForward'),c.f);gl.uniform1f(u('uAspect'),c.aspect)});gl.enable(gl.DEPTH_TEST);
      if(isNight)renderGeometry(night.reflectBase,night.reflectInst,c,(p,k,m,c)=>nightUniform(p,k,m,c,true));else renderGeometry(fx.reflectBase,fx.reflectInst,c,(p,k,m,c)=>{materialUniforms(p,k,m,c,3);setupWorldUniforms(p,c);gl.uniform3fv(gl.getUniformLocation(p,'uPlaneN'),c.planeN);gl.uniform3fv(gl.getUniformLocation(p,'uPlaneP'),c.planeP)})}
    function renderEffects(){renderAO();if(api.stage>=5)renderReflection();setTarget(fx.effects);fullscreen(fx.combine,()=>{const p=fx.combine;bindTex(p,'uAO',0,gl.TEXTURE_2D,fx.c.tex);bindTex(p,'uReflection',1,gl.TEXTURE_2D,fx.reflection?.tex||pbr.white);gl.uniform1f(gl.getUniformLocation(p,'uWet'),api.stage>=5?1:0)});gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,api.context.width,api.context.height);gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST)}
    function finalEffectsUniforms(p,k,m,c){materialUniforms(p,k,m,c,api.stage);setupWorldUniforms(p,c);const u=n=>gl.getUniformLocation(p,n),v=(n,x)=>gl.uniform3fv(u(n),x),r=reflectContext||reflectionCamera(c);bindTex(p,'uEffects',7,gl.TEXTURE_2D,fx.effects.tex);v('uFullSize',[c.width,c.height,0]);v('uReflectCam',r.cam);v('uReflectRight',r.r);v('uReflectUp',r.up);v('uReflectForward',r.f);v('uPlaneN',r.planeN);v('uPlaneP',r.planeP)}
    function attrib(p,n,size,stride,offset,divisor=0){const id=gl.getAttribLocation(p,n);if(id<0)return;gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,size,gl.FLOAT,false,stride,offset);if(api.instancing)api.instancing.vertexAttribDivisorANGLE(id,divisor)}
    function disableAttribs(){const n=gl.getParameter(gl.MAX_VERTEX_ATTRIBS);for(let i=0;i<n;i++){gl.disableVertexAttribArray(i);if(api.instancing)api.instancing.vertexAttribDivisorANGLE(i,0)}}
    function uniforms(p,c){gl.useProgram(p);const u=(n)=>gl.getUniformLocation(p,n);gl.uniform3fv(u('uCam'),c.cam);gl.uniform3fv(u('uRight'),c.r);gl.uniform3fv(u('uUp'),c.up);gl.uniform3fv(u('uForward'),c.f);gl.uniform3fv(u('fogColor'),c.fog);gl.uniform1f(u('uAspect'),c.aspect);gl.uniform1f(u('uFocal'),1.55);gl.uniform1f(u('uHDR'),api.hdr?1:0)}
    function resizeHDR(w,h){if(!hdrPossible)return false;const key=w+'x'+h;if(key===fbSize)return !!fb;fbSize=key;if(fb){gl.deleteFramebuffer(fb);gl.deleteTexture(hTex);gl.deleteRenderbuffer(depth);fb=null}try{fb=gl.createFramebuffer();hTex=gl.createTexture();depth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,hTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,api.half,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,hTex,0);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Half-float framebuffer unsupported');return true}catch(e){console.warn('HDR fallback:',e.message);if(fb)gl.deleteFramebuffer(fb);if(hTex)gl.deleteTexture(hTex);if(depth)gl.deleteRenderbuffer(depth);fb=null;hdrPossible=false;return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null)}}
    function screen(p,texture){disableAttribs();gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,quad);attrib(p,'aQuad',2,0,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(gl.getUniformLocation(p,'uTex'),0);gl.drawArrays(gl.TRIANGLES,0,6)}
    api.prepare=(world)=>{const lite=quality==='smooth'||!gl,step=lite?32:16;const key=world.theme.id+':'+Math.floor(world.z/step)+':'+lite;if(key===api.sceneKey)return api.scene;api.sceneKey=key;api.scene=generate({...world,z:Math.floor(world.z/step)*step,reduced:lite});return api.scene};
    function upload(){if(uploadedKey===api.sceneKey)return;uploadedKey=api.sceneKey;for(const b of batchBuffers)gl.deleteBuffer(b.buffer);batchBuffers=[];if(api.instancing){for(const g of api.scene.groups){if(!meshBuffers[g.mesh]){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,MESH[g.mesh],gl.STATIC_DRAW);meshBuffers[g.mesh]=b}const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,g.data,gl.STATIC_DRAW);batchBuffers.push({...g,buffer})}}else{if(!merged)merged=gl.createBuffer();const data=expand(api.scene);mergedCount=data.length/6;gl.bindBuffer(gl.ARRAY_BUFFER,merged);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)}}
    api.softwareScene=()=>{if(api.softKey!==api.sceneKey){api.softKey=api.sceneKey;api.softMesh=quality==='smooth'?new Float32Array(0):expand(api.scene,true)}stats={level:LEVEL,instances:api.scene.total,batches:api.scene.groups.length,drawCalls:0,hdr:false,renderer:'canvas2d-reduced',lod:api.scene.counts,minClearance:api.scene.minClearance};return api.softMesh};
    api.begin=(c,sky)=>{if(!gl||api.failed||LEVEL===0)return false;api.context=c;api.smooth=quality==='smooth'&&LEVEL>=6&&params.get('view')!=='ao'&&initLite();if(api.smooth){api.stage=LEVEL;api.hdr=resizeHDR(c.width,c.height);if(api.hdr)resizeLite(c);if(c.paintNight)c.paintNight();history=null;renderCamera=null;queue=[];lightsNow=null;gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(api.hdr){gl.disable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sTex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sky);screen(skyProgram,sTex);gl.enable(gl.DEPTH_TEST)}api.calls=api.hdr?1:0;return true;}if(quality==='smooth'&&LEVEL>=6&&params.get('view')!=='ao'){api.stage=1;}else api.stage=LEVEL>=2&&setupPBR()?2:1;if(api.stage===2&&LEVEL>=3&&setupShadows())api.stage=3;if(api.stage===3&&LEVEL>=4&&effectPrograms()){const wet=LEVEL>=5&&reflectionPrograms();if(resizeEffects(c,wet))api.stage=wet?5:4;else if(wet&&resizeEffects(c,false))api.stage=4;}api.hdr=resizeHDR(c.width,c.height);if(api.stage===5&&LEVEL>=6&&api.hdr&&nightPrograms()){const vol=LEVEL>=7&&volumePrograms();if(resizeNight(c,vol))api.stage=vol?7:6;else if(vol&&resizeNight(c,false))api.stage=6;}if(api.stage===7&&LEVEL>=8&&weatherPrograms()){api.stage=LEVEL>=9?9:8;/* Keep the actual camera stable. Motion history is opt-in. */}else{history=null;renderCamera=null;}if(api.stage>=6&&c.paintNight)c.paintNight();else if(api.stage>=3&&c.paintSky)c.paintSky();reflectContext=null;lightsNow=null;queue=[];gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,c.width,c.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(api.hdr){gl.disable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sTex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sky);screen(skyProgram,sTex);gl.enable(gl.DEPTH_TEST)}api.calls=api.hdr?1:0;return true};
    api.drawBase=(buf,n,kind=0,start=0,night=null)=>{if(api.stage>=2){if(n>0)queue.push({buf,n,kind,start,night});return}disableAttribs();uniforms(baseProgram,api.context);gl.bindBuffer(gl.ARRAY_BUFFER,buf);attrib(baseProgram,'aPos',3,24,0);attrib(baseProgram,'aColor',3,24,12);gl.drawArrays(gl.TRIANGLES,start,n);api.calls++};
    api.drawInstances=()=>{if(api.stage>=2){queue.push({inst:true});return}upload();if(!api.instancing){api.drawBase(merged,mergedCount);return}disableAttribs();uniforms(instanceProgram,api.context);for(const g of batchBuffers){gl.bindBuffer(gl.ARRAY_BUFFER,meshBuffers[g.mesh]);attrib(instanceProgram,'aLocal',3,16,0);attrib(instanceProgram,'aShade',1,16,12);gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);attrib(instanceProgram,'aCenter',3,44,0,1);attrib(instanceProgram,'aScale',3,44,12,1);attrib(instanceProgram,'aRot',2,44,24,1);attrib(instanceProgram,'aTint',3,44,32,1);api.instancing.drawArraysInstancedANGLE(gl.TRIANGLES,0,MESH[g.mesh].length/4,g.count);api.calls++}disableAttribs()};
    api.end=()=>{if(api.smooth){smoothRender();return}if(api.stage>=2)renderPBR();if(api.stage>=4&&params.get('view')==='ao'){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,api.context.width,api.context.height);gl.disable(gl.DEPTH_TEST);screen(fx.debug,fx.effects.tex);gl.enable(gl.DEPTH_TEST);api.calls++}else if(api.stage>=6){renderNightPost()}else if(api.hdr){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,api.context.width,api.context.height);gl.disable(gl.DEPTH_TEST);screen(toneProgram,hTex);gl.enable(gl.DEPTH_TEST);api.calls++}disableAttribs();stats={level:LEVEL,instances:api.scene.total,batches:api.instancing?batchBuffers.length:1,drawCalls:api.calls,hdr:api.hdr,renderer:api.instancing?'webgl-instanced':'webgl-batched',lod:api.scene.counts,minClearance:api.scene.minClearance,materialStage:api.stage,shadowCascades:api.stage>=3?3:0,textureMaps:api.stage>=2?24:0,ao:api.stage>=4,aoRadius:api.stage>=4?[1,.15]:null,reflection:api.stage>=5,reflectionResolution:api.stage>=5?[fx.reflection.w,fx.reflection.h]:null,night:api.stage>=6,pointLights:api.stage>=6?lightsNow.surface.count:0,bloomScales:api.stage>=6?3:0,volumeSteps:api.stage>=7?28:0,volumeLights:api.stage>=7?lightsNow.volume.count:0,volumeResolution:api.stage>=7?[fx.g.w,fx.g.h]:null,weatherParticles:api.stage>=8&&api.instancing?weather.count:0,motionSamples:api.stage>=8?12:0,film:api.stage>=9,gradeFix:api.stage>=9?gradeFix():0}};
    api.restoreLegacy=(p)=>{if(!gl)return;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,Number.isFinite(gl.drawingBufferWidth)?gl.drawingBufferWidth:api.context?.width||1,Number.isFinite(gl.drawingBufferHeight)?gl.drawingBufferHeight:api.context?.height||1);gl.clearColor(0,0,0,0);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.POLYGON_OFFSET_FILL);gl.enable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);disableAttribs();gl.useProgram(p)};
    api.release=()=>{history=null;renderCamera=null;if(!gl)return;if(fx)freeEffects();if(night)freeNight();freeLite();for(const b of batchBuffers)gl.deleteBuffer(b.buffer);batchBuffers=[];uploadedKey=null;api.sceneKey=null;if(fb){gl.deleteFramebuffer(fb);gl.deleteTexture(hTex);gl.deleteRenderbuffer(depth);fb=null;fbSize=''}api.hdr=false};
    return api;
  }
  function paintNight(ctx,w,h,z){const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#0c1734');g.addColorStop(.4,'#203653');g.addColorStop(.66,'#424e67');g.addColorStop(1,'#172337');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);for(let i=0;i<80;i++){const k=h32('star:'+i),x=((random(k,1)*w-z*.017)%w+w)%w,y=random(k,2)*h*.38;ctx.fillStyle=i%5===0?'#dce4ef88':'#b8c5ed44';ctx.fillRect(x,y,i%7===0?1.5:1,i%7===0?1.5:1)}}
  function paintDusk(ctx,w,h){const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(24,43,88,.78)');g.addColorStop(.28,'rgba(77,81,126,.66)');g.addColorStop(.49,'rgba(231,126,77,.61)');g.addColorStop(.68,'rgba(194,103,71,.55)');g.addColorStop(1,'rgba(49,44,65,.66)');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
  // No DOM overlay at level 0. Keys take effect without restarting the current run.
  global.addEventListener('keydown',e=>{if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target?.matches?.('input,textarea,select,[contenteditable]'))return;if(/^[0-9]$/.test(e.key)){setLevel(Number(e.key),true);}});
  global.TaxiGraphics={get LEVEL(){return LEVEL},get quality(){return quality},setQuality,setLevel,onLevel,getStats:()=>({...stats}),create,generate,expand,paintDusk,paintNight,emitterTag,nightLights,noiseTile,reflectionCamera,makeMaterials,cubeFaces,materialSample,lightMatrix,seed:SEED};
  Object.defineProperty(global,'LEVEL',{get:()=>LEVEL,set:setLevel,configurable:true});
})(window);

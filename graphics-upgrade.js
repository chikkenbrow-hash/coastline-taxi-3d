/* Coastline Taxi graphics stages. Original renderer / simulation remain the reference.
   LEVEL 0: exact legacy path. LEVEL 1: deterministic supplemental geometry + HDR if supported.
   LEVEL 2–9 intentionally inherit 1 until their respective upgrades arrive. */
(function (global) {
  'use strict';
  const SEED = 0x43545831;
  const params = new URLSearchParams(location.search);
  let LEVEL = Math.max(0, Math.min(9, Math.trunc(Number(params.get('level')) || 0)));
  const listeners = new Set();
  let stats = { level: LEVEL, instances: 0, batches: 0, drawCalls: 2, hdr: false, renderer: 'legacy' };
  function setLevel(value) {
    const next = Math.max(0, Math.min(9, Math.trunc(Number(value) || 0)));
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
      const detailed=lod==='near'&&!reduced;
      local('building-shell',detailed?'bevel':'box',0,height*.5,0,wide,height,depth,c);
      if(lod==='far'){local('skyline-roof','box',0,height+.25,0,wide*.68,.5,depth*.62,tint(c,.87));return}
      local('roof-cornice',detailed?'bevel':'box',0,height+.07,0,wide+.30,.25,depth+.30,tint(c,1.10));
      local('roof-equipment','box',wide*.16,height+.7,depth*.18,wide*.25,1.2,depth*.26,roof);
      const face=-side*wide*.5, glass=rgb(night?'#71b8d2':'#456d85'), windowRows=detailed?floors:Math.max(3,Math.floor(floors/2));
      for(let f=0;f<windowRows;f++){
        const yy=2.45+(f+.5)*(height-2.75)/windowRows;
        const n=detailed?Math.max(3,Math.floor(depth/1.65)):3;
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
  function makeProgram(gl,vs,fs){const shader=(type,src)=>{let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const e=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(e)}return s};const v=shader(gl.VERTEX_SHADER,vs),f=shader(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
  function create(gl, originalVS) {
    const api={scene:null, sceneKey:null,hdr:false,failed:false,instancing:null};let instanceProgram,baseProgram,skyProgram,toneProgram,quad,sTex,fb,hTex,depth,fbSize='',hdrPossible=false,meshBuffers={},batchBuffers=[],merged=null,mergedCount=0,uploadedKey=null;
    if(gl){try{api.instancing=gl.getExtension('ANGLE_instanced_arrays');instanceProgram=makeProgram(gl,iVS,shadeFS);baseProgram=makeProgram(gl,originalVS,shadeFS);const hf=gl.getExtension('OES_texture_half_float'),color=gl.getExtension('EXT_color_buffer_half_float');hdrPossible=!!(hf&&color);if(hdrPossible){api.half=hf.HALF_FLOAT_OES;skyProgram=makeProgram(gl,screenVS,skyFS);toneProgram=makeProgram(gl,screenVS,toneFS);quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);sTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,sTex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)} }catch(e){api.failed=true;console.warn('Graphics Level 1 fallback:',e.message)}}
    function attrib(p,n,size,stride,offset,divisor=0){const id=gl.getAttribLocation(p,n);if(id<0)return;gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,size,gl.FLOAT,false,stride,offset);if(api.instancing)api.instancing.vertexAttribDivisorANGLE(id,divisor)}
    function disableAttribs(){const n=gl.getParameter(gl.MAX_VERTEX_ATTRIBS);for(let i=0;i<n;i++){gl.disableVertexAttribArray(i);if(api.instancing)api.instancing.vertexAttribDivisorANGLE(i,0)}}
    function uniforms(p,c){gl.useProgram(p);const u=(n)=>gl.getUniformLocation(p,n);gl.uniform3fv(u('uCam'),c.cam);gl.uniform3fv(u('uRight'),c.r);gl.uniform3fv(u('uUp'),c.up);gl.uniform3fv(u('uForward'),c.f);gl.uniform3fv(u('fogColor'),c.fog);gl.uniform1f(u('uAspect'),c.aspect);gl.uniform1f(u('uFocal'),1.55);gl.uniform1f(u('uHDR'),api.hdr?1:0)}
    function resizeHDR(w,h){if(!hdrPossible)return false;const key=w+'x'+h;if(key===fbSize)return !!fb;fbSize=key;if(fb){gl.deleteFramebuffer(fb);gl.deleteTexture(hTex);gl.deleteRenderbuffer(depth);fb=null}try{fb=gl.createFramebuffer();hTex=gl.createTexture();depth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,hTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,api.half,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,hTex,0);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Half-float framebuffer unsupported');return true}catch(e){console.warn('HDR fallback:',e.message);if(fb)gl.deleteFramebuffer(fb);if(hTex)gl.deleteTexture(hTex);if(depth)gl.deleteRenderbuffer(depth);fb=null;hdrPossible=false;return false}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null)}}
    function screen(p,texture){disableAttribs();gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,quad);attrib(p,'aQuad',2,0,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(gl.getUniformLocation(p,'uTex'),0);gl.drawArrays(gl.TRIANGLES,0,6)}
    api.prepare=(world)=>{const key=world.theme.id+':'+Math.floor(world.z/16);if(key===api.sceneKey)return api.scene;api.sceneKey=key;api.scene=generate({...world,z:Math.floor(world.z/16)*16,reduced:!gl});return api.scene};
    function upload(){if(uploadedKey===api.sceneKey)return;uploadedKey=api.sceneKey;for(const b of batchBuffers)gl.deleteBuffer(b.buffer);batchBuffers=[];if(api.instancing){for(const g of api.scene.groups){if(!meshBuffers[g.mesh]){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,MESH[g.mesh],gl.STATIC_DRAW);meshBuffers[g.mesh]=b}const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,g.data,gl.STATIC_DRAW);batchBuffers.push({...g,buffer})}}else{if(!merged)merged=gl.createBuffer();const data=expand(api.scene);mergedCount=data.length/6;gl.bindBuffer(gl.ARRAY_BUFFER,merged);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)}}
    api.softwareScene=()=>{if(api.softKey!==api.sceneKey){api.softKey=api.sceneKey;api.softMesh=expand(api.scene,false)}stats={level:LEVEL,instances:api.scene.total,batches:api.scene.groups.length,drawCalls:0,hdr:false,renderer:'canvas2d-reduced',lod:api.scene.counts,minClearance:api.scene.minClearance};return api.softMesh};
    api.begin=(c,sky)=>{if(!gl||api.failed||LEVEL===0)return false;api.context=c;api.hdr=resizeHDR(c.width,c.height);gl.bindFramebuffer(gl.FRAMEBUFFER,api.hdr?fb:null);gl.viewport(0,0,c.width,c.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(api.hdr){gl.disable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sTex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sky);screen(skyProgram,sTex);gl.enable(gl.DEPTH_TEST)}api.calls=api.hdr?1:0;return true};
    api.drawBase=(buf,n)=>{disableAttribs();uniforms(baseProgram,api.context);gl.bindBuffer(gl.ARRAY_BUFFER,buf);attrib(baseProgram,'aPos',3,24,0);attrib(baseProgram,'aColor',3,24,12);gl.drawArrays(gl.TRIANGLES,0,n);api.calls++};
    api.drawInstances=()=>{upload();if(!api.instancing){api.drawBase(merged,mergedCount);return}disableAttribs();uniforms(instanceProgram,api.context);for(const g of batchBuffers){gl.bindBuffer(gl.ARRAY_BUFFER,meshBuffers[g.mesh]);attrib(instanceProgram,'aLocal',3,16,0);attrib(instanceProgram,'aShade',1,16,12);gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);attrib(instanceProgram,'aCenter',3,44,0,1);attrib(instanceProgram,'aScale',3,44,12,1);attrib(instanceProgram,'aRot',2,44,24,1);attrib(instanceProgram,'aTint',3,44,32,1);api.instancing.drawArraysInstancedANGLE(gl.TRIANGLES,0,MESH[g.mesh].length/4,g.count);api.calls++}disableAttribs()};
    api.end=()=>{if(api.hdr){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,api.context.width,api.context.height);gl.disable(gl.DEPTH_TEST);screen(toneProgram,hTex);gl.enable(gl.DEPTH_TEST);api.calls++}disableAttribs();stats={level:LEVEL,instances:api.scene.total,batches:api.instancing?batchBuffers.length:1,drawCalls:api.calls,hdr:api.hdr,renderer:api.instancing?'webgl-instanced':'webgl-batched',lod:api.scene.counts,minClearance:api.scene.minClearance}};
    api.restoreLegacy=(p)=>{if(!gl)return;gl.bindFramebuffer(gl.FRAMEBUFFER,null);disableAttribs();gl.useProgram(p);gl.enable(gl.DEPTH_TEST)};
    api.release=()=>{if(!gl)return;for(const b of batchBuffers)gl.deleteBuffer(b.buffer);batchBuffers=[];uploadedKey=null;api.sceneKey=null;if(fb){gl.deleteFramebuffer(fb);gl.deleteTexture(hTex);gl.deleteRenderbuffer(depth);fb=null;fbSize=''}api.hdr=false};
    return api;
  }
  // No DOM overlay at level 0. Keys take effect without restarting the current run.
  global.addEventListener('keydown',e=>{if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target?.matches?.('input,textarea,select,[contenteditable]'))return;if(/^[0-9]$/.test(e.key)){setLevel(Number(e.key));}});
  global.TaxiGraphics={get LEVEL(){return LEVEL},setLevel,onLevel,getStats:()=>({...stats}),create,generate,expand,seed:SEED};
  Object.defineProperty(global,'LEVEL',{get:()=>LEVEL,set:setLevel,configurable:true});
})(window);

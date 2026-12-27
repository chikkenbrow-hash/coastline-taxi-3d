# Optional Linux renderer-only verification using Mesa EGL/GLES and Pillow. No HTML HUD.
import ctypes as C,json,sys,base64,os,time,statistics
from PIL import Image
q=json.load(open(sys.argv[1])); W,H=q['W'],q['H']; out=sys.argv[2]
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2');P=C.c_void_p;I=C.c_int;U=C.c_uint;F=C.c_float;B=C.c_ubyte
E.eglGetProcAddress.argtypes=[C.c_char_p];E.eglGetProcAddress.restype=P
fn=C.CFUNCTYPE(P,U,P,P)(E.eglGetProcAddress(b'eglGetPlatformDisplayEXT'));d=fn(0x31DD,None,None)
E.eglInitialize.argtypes=[P,C.POINTER(I),C.POINTER(I)];E.eglInitialize.restype=U;ma,mi=I(),I();assert E.eglInitialize(d,C.byref(ma),C.byref(mi));E.eglBindAPI(0x30A0)
attrs=(I*17)(0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3038,0,0)
E.eglChooseConfig.argtypes=[P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I)];c=P();n=I();assert E.eglChooseConfig(d,attrs,C.byref(c),1,C.byref(n)) and n.value
E.eglCreatePbufferSurface.argtypes=[P,P,C.POINTER(I)];E.eglCreatePbufferSurface.restype=P;surf=E.eglCreatePbufferSurface(d,c,(I*5)(0x3057,W,0x3056,H,0x3038))
E.eglCreateContext.argtypes=[P,P,P,C.POINTER(I)];E.eglCreateContext.restype=P;ctx=E.eglCreateContext(d,c,None,(I*3)(0x3098,3,0x3038));E.eglMakeCurrent.argtypes=[P,P,P,P];assert E.eglMakeCurrent(d,surf,surf,ctx)
def gl(n,t,args,ret=None):
 f=getattr(G,'gl'+n[0].upper()+n[1:]);f.argtypes=t;f.restype=ret;return f(*args)
def data(a):
 if a is None:return None
 return C.create_string_buffer(base64.b64decode(a['bytes']))
def arr(a):
 if isinstance(a,dict):
  b=base64.b64decode(a['bytes']);return (F*(len(b)//4)).from_buffer_copy(b)
 return (F*len(a))(*a)
objects={None:0};uniforms={}; programs={}; binds={'aPos':0,'aColor':1,'aLocal':0,'aShade':1,'aCenter':2,'aScale':3,'aRot':4,'aTint':5,'aNight':6,'aRainSeed':7,'aQuad':0};errs={};fb=0
def obj(x):return objects[x]
def checkshader(h,t):
 ok=I();gl('get'+t+'iv',[U,U,P],[h,0x8b81 if t=='Shader' else 0x8b82,C.byref(ok)])
 if not ok.value:
  log=C.create_string_buffer(16384);gl('get'+t+'InfoLog',[U,I,P,P],[h,16384,None,log]);raise RuntimeError(log.value)
times=[];start=0
for row in q['calls']:
 name,*a=row
 if name=='frameStart':
  gl('finish',[],[]);start=time.perf_counter();continue
 elif name=='frameEnd':
  gl('finish',[],[]);times.append(time.perf_counter()-start);continue
 elif name in ['createBuffer','createFramebuffer','createRenderbuffer','createTexture']:
  h=U();gl('gen'+name[6:]+'s',[I,P],[1,C.byref(h)]);objects[a[0]]=h.value
 elif name=='createShader':objects[a[0]]=gl(name,[U],[a[1]],U)
 elif name=='createProgram':objects[a[0]]=gl(name,[],[],U)
 elif name=='shaderSource':
  p=C.c_char_p(a[1].encode());gl(name,[U,I,P,P],[obj(a[0]),1,C.byref(p),None])
 elif name=='compileShader':gl(name,[U],[obj(a[0])]);checkshader(obj(a[0]),'Shader')
 elif name=='attachShader':gl(name,[U,U],[obj(a[0]),obj(a[1])])
 elif name=='linkProgram':
  p=obj(a[0])
  for k,v in binds.items():gl('bindAttribLocation',[U,U,C.c_char_p],[p,v,k.encode()])
  gl(name,[U],[p]);checkshader(p,'Program')
 elif name in ['deleteShader','useProgram']:gl(name,[U],[obj(a[0])])
 elif name in ['deleteBuffer','deleteFramebuffer','deleteRenderbuffer','deleteTexture']:
  h=U(obj(a[0]));gl(name+'s',[I,P],[1,C.byref(h)])
 elif name=='getUniformLocation':uniforms[a[0]]=gl(name,[U,C.c_char_p],[obj(a[1]),a[2].encode()],I)
 elif name in ['bindBuffer','bindTexture','bindFramebuffer','bindRenderbuffer']:
  gl(name,[U,U],[a[0],obj(a[1])])
  if name=='bindFramebuffer':fb=obj(a[1])
 elif name=='bufferData':
  buf=data(a[1]);gl(name,[U,C.c_ssize_t,P,U],[a[0],len(buf)-1,buf,a[2]])
 elif name=='texImage2D':
  target,l,internal,w,h,border,fmt,typ,raw=a
  if typ==0x8d61:typ=0x140b;internal=0x881a
  buf=data(raw);gl(name,[U,I,I,I,I,I,U,U,P],[target,l,internal,w,h,border,fmt,typ,buf])
 elif name=='framebufferTexture2D':gl(name,[U,U,U,U,I],[*a[:3],obj(a[3]),a[4]])
 elif name=='framebufferRenderbuffer':gl(name,[U,U,U,U],[*a[:3],obj(a[3])])
 elif name=='renderbufferStorage':gl(name,[U,U,I,I],a)
 elif name in ['uniform1f','uniform1i']:gl(name,[I,F if name.endswith('f') else I],[uniforms[a[0]],a[1]])
 elif name=='uniform3fv':gl(name,[I,I,P],[uniforms[a[0]],1,arr(a[1])])
 elif name=='uniform4fv':
  values=arr(a[1]);gl(name,[I,I,P],[uniforms[a[0]],len(values)//4,values])
 elif name=='uniformMatrix4fv':gl(name,[I,I,B,P],[uniforms[a[0]],1,a[1],arr(a[2])])
 elif name=='vertexAttribPointer':gl(name,[U,I,U,B,I,P],a)
 elif name=='pixelStorei':
  if a[0]!=0x9240:gl(name,[U,I],a)
 elif name=='texParameteri':gl(name,[U,U,I],a)
 elif name=='texParameterf':gl(name,[U,U,F],a)
 elif name=='vertexAttribDivisor':gl(name,[U,U],a)
 elif name=='drawArraysInstanced':gl(name,[U,I,I,I],a)
 elif name=='drawArrays':gl(name,[U,I,I],a)
 elif name=='viewport':gl(name,[I,I,I,I],a)
 elif name=='clearColor':gl(name,[F,F,F,F],a)
 elif name=='blendFunc':gl(name,[U,U],a)
 elif name=='depthMask':gl(name,[B],a)
 elif name=='polygonOffset':gl(name,[F,F],a)
 elif name in ['activeTexture','clear','enable','disable','depthFunc','disableVertexAttribArray','enableVertexAttribArray','generateMipmap']:gl(name,[U],a)
 else:raise RuntimeError(name)
 err=gl('getError',[],[],U)
 if err:errs[(name,hex(err))]=errs.get((name,hex(err)),0)+1
 if name in ['drawArrays','drawArraysInstanced'] and fb:
  status=gl('checkFramebufferStatus',[U],[0x8d40],U)
  assert status==0x8cd5,hex(status)
gl('finish',[],[]);raw=(B*(W*H*4))();gl('readPixels',[I,I,I,I,U,U,P],[0,0,W,H,0x1908,0x1401,raw]);im=Image.frombytes('RGBA',(W,H),bytes(raw)).transpose(Image.Transpose.FLIP_TOP_BOTTOM);sky=Image.open(sys.argv[1]+'.sky.png').convert('RGBA');sky.alpha_composite(im);sky.convert('RGB').save(out)
print('GLES errors:',errs,'rendered',out,q['stats']);print('TIMINGS',times,'FPS',round(1/statistics.median(times[1:] or times),2) if times else None);assert not errs,errs

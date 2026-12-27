#!/usr/bin/env node
// Usage: node tools/capture.mjs --level 0 --time 2 --out captures/level0.png
// npm install -D playwright && npx playwright install chromium
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{if(v.startsWith('--'))a.push([v.slice(2),arr[i+1]?.startsWith('--')?'true':arr[i+1]??'true']);return a},[]));
const base=resolve(args.root||dirname(fileURLToPath(import.meta.url)));
const level=Number(args.level??0),seconds=Number(args.time??0),seed=Number(args.seed??20261227),width=Number(args.width??1280),height=Number(args.height??720),out=resolve(args.out||`captures/level${level}-${seconds}s.png`),mode=args.mode??'classic',view=args.view??'scene';
if(!Number.isInteger(level)||level<0||level>9||!Number.isFinite(seconds)||seconds<0||seconds>300||!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<240||!['classic','duel'].includes(mode)||!['scene','ao'].includes(view)||(view==='ao'&&level<4))throw Error('Use level 0–9, time 0–300s, valid width/height and classic or duel mode');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{try{const path=resolve(base,'.'+decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname));if(path!==base&&!path.startsWith(base+sep))throw Error('Outside root');const file=path===base?resolve(base,'index.html'):path;res.setHeader('content-type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file))}catch{res.statusCode=404;res.end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'],...(args.chromium?{executablePath:args.chromium}:{})});
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,locale:'nl-BE',reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Capture-only clock and seeded gameplay PRNG. The deployed game keeps its original random gameplay.
  await page.addInitScript(({seed})=>{let t=0,next=1,state=seed>>>0;const frames=new Map();Math.random=()=>{state=(state+0x6d2b79f5)>>>0;let x=state;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return((x^(x>>>14))>>>0)/4294967296};Object.defineProperty(performance,'now',{value:()=>t});window.requestAnimationFrame=cb=>{const id=next++;frames.set(id,cb);return id};window.cancelAnimationFrame=id=>frames.delete(id);window.__taxiClock={tick(n=1){for(let i=0;i<n;i++){t+=1000/60;const pending=[...frames];frames.clear();for(const [,cb]of pending)cb(t)}},now:()=>t};}, {seed});
  await page.goto(`http://127.0.0.1:${server.address().port}/?performance=${args.performance||"full"}&level=${level}&view=${view}${args.gradefix!==undefined?'&gradefix='+encodeURIComponent(args.gradefix):''}`,{waitUntil:'load'});
  await page.evaluate(({mode})=>{document.getElementById(mode==='duel'?'duelStart':'start').click();window.__taxiClock.tick(2)},{mode});
  if(await page.locator('#overlay').isVisible())throw Error('Game did not start');
  // Two startup frames are not simulation time. The first rendered gameplay frame is t=0.
  let frames=Math.round(seconds*60);while(frames>0){const n=Math.min(frames,30);await page.evaluate(n=>window.__taxiClock.tick(n),n);frames-=n}
  if(errors.length)throw Error(errors.join('\n'));
  await mkdir(dirname(out),{recursive:true});const bytes=await page.screenshot({path:out,animations:'disabled'});
  const stats=await page.evaluate(()=>window.TaxiGraphics?.getStats()??{level:0,renderer:'original'});
  console.log(JSON.stringify({file:out,level,requestedSeconds:seconds,simulationFrames:Math.round(seconds*60),seed,width,height,mode,view,sha256:createHash('sha256').update(bytes).digest('hex'),stats},null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r))}

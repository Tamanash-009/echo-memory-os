import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const toolkit=readdirSync("out/engine",{recursive:true}).filter(path=>statSync("out/engine/"+path).isFile()).map(path=>({url:"/engine/"+path,bytes:statSync("out/engine/"+path).size}))
writeFileSync("out/toolkit.json",JSON.stringify(toolkit))
const output=`
const name='echo-${randomUUID()}', engines='echo-engines-v3'
const shell=['/echo.svg','/manifest.webmanifest','/icon192.png','/icon512.png','/mask512.png','/touch.png','/toolkit.json']
function valid(response){
 return response&&response.ok&&!response.redirected&&!(response.headers.get("Content-Type")||"").includes("text/html")
}
async function enoughSpace(){
 try{
   const {quota,usage}=await navigator.storage.estimate()
   return quota-usage>140*1024*1024
 }catch{return false}
}
self.addEventListener("install",e=>e.waitUntil((async()=>{
  // The complete UI is inline. Never prefetch optional models before first use.
  const cache=await caches.open(name)
  const home=await fetch('/',{cache:'reload'})
  if(!home.ok||home.redirected)throw Error('Home unavailable')
  await cache.put('/',home)
  await cache.addAll(shell.map(url=>new Request(url,{credentials:'include'})))
  await self.skipWaiting()
})()))
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(n=>n.startsWith('echo-')&&n!==name&&n!==engines).map(n=>caches.delete(n)))
  await self.clients.claim()
})()))
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url)
  if(u.origin!==location.origin||e.request.method!=='GET')return
  if(e.request.mode==='navigate'&&u.pathname==='/'){
    e.respondWith(fetch(e.request).catch(async()=> (await caches.open(name)).match('/')))
  }else if(shell.includes(u.pathname)){
    e.respondWith(caches.match(u.pathname).then(found=>found||fetch(e.request)))
  }else if(u.pathname.startsWith('/engine/')){
    e.respondWith((async()=>{
      const found=await caches.match(u.pathname)
      if(e.request.cache==='reload')return fetch(e.request)
      if(valid(found)&&u.pathname!=='/engine/indexer.js')return found
      const res=await fetch(e.request).catch(()=>found)
      if(valid(res)&&await enoughSpace()){
        try{const c=await caches.open(engines);await c.put(u.pathname,res.clone())}catch{}
      }
      return res
    })())
  }
})
`
writeFileSync("out/sw.js",output)

// Keep the first screen atomic across offline launches and version updates.
// Other assets (fonts, PDF engine, OCR and vector models) remain separate.
const indexPath="out/index.html"
const index=readFileSync(indexPath,"utf8")
const sheet=(file)=>readFileSync("out"+file,"utf8").replace(/url\(([^)]*?\.woff2)\)/g,(part,url)=>{
   const font=url.replace(/["']/g,"")
   if(!font.startsWith("/_next/"))return part
   return "url(data:font/woff2;base64,"+readFileSync("out"+font).toString("base64")+")"
})
const bundled=index
  .replace(/<link rel="preload" as="script"[^>]*>/g,"")
  .replace(/<link rel="stylesheet" href="(\/_next\/static\/css\/[^"]+)"[^>]*>/g,(_,file)=>
    '<style>'+sheet(file)+'</style>')
  .replace(/<script src="(\/_next\/static\/chunks\/[^"]+)"(?: id="_R_")? (async|noModule)=""><\/script>/g,(_,file,attr)=>
    (attr==='noModule'?'<script nomodule>':'<script>')+readFileSync("out"+file,"utf8").replace(/<\/script/gi,'<\\/script')+'</script>')
if (/<script[^>]+src="\/_next|<link rel="stylesheet" href="\/_next/i.test(bundled)) {
  throw new Error("Offline shell still requires external Next.js scripts or styles")
}
writeFileSync(indexPath,bundled)

import {blankLibrary,type Library,type Memory} from "./memory"
// Each operation owns a short connection and a single atomic transaction.
// This also recovers cleanly when a suspended browser tab drops its connection.
async function transaction(edit?:(l:Library)=>Library,recovery?:"restore"|"clear"|"exists"):Promise<Library>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const open=indexedDB.open("echo-library",1)
  open.onupgradeneeded=()=>open.result.createObjectStore("library")
  open.onsuccess=()=>resolve(open.result)
  open.onerror=()=>reject(open.error)
 })
 try{
  return await new Promise<Library>((resolve,reject)=>{
   const tx=db.transaction("library","readwrite")
   const store=tx.objectStore("library")
   const request=store.get("main")
   let data:Library
   request.onsuccess=()=>{
     try{
       data=request.result??blankLibrary()
       const sample=(m:Memory)=>(m as Memory & {demo?:boolean}).demo
       const preview=data.memories.some(sample)
       if(preview){
         data.memories=data.memories.filter(m=>!sample(m))
         data.groups=data.groups.filter(g=>g.id.length>10||data.memories.some(m=>m.group===g.id))
       }
       if(recovery==="restore"||recovery==="exists"){
         const previous=store.get("previous")
         previous.onsuccess=()=>{
           if(!previous.result){tx.abort();return}
           if(recovery==="restore"){store.put(data,"previous");store.put(previous.result,"main")}
           data=previous.result
         }
         return
       }
       if(recovery==="clear")store.delete("previous")
       if(edit){
         if(data.memories.length||data.groups.length)store.put(data,"previous")
         data=edit(data)
       }
       if(edit||preview||!request.result)store.put(data,"main")
     }catch(err){tx.abort();reject(err)}
   }
   tx.oncomplete=()=>resolve(data)
   tx.onabort=()=>reject(tx.error)
  })
 }finally{db.close()}
}
async function persist(edit?:(l:Library)=>Library){
 try{return await transaction(edit)}
 catch(error){
   if(!(error instanceof DOMException&&error.name==="QuotaExceededError")||!("caches" in window))throw error
   // Reclaim only ECHO's downloadable resources. Never evict library data.
   for(const name of await caches.keys()){
     if(!name.startsWith("echo-"))continue
     if(name.startsWith("echo-engines"))await caches.delete(name)
     else {
       const cache=await caches.open(name)
       for(const key of await cache.keys())if(new URL(key.url).pathname.startsWith("/engine/"))await cache.delete(key)
     }
   }
   return transaction(edit)
 }
}
export const recover=(mode:"restore"|"clear"|"exists")=>transaction(undefined,mode)
export const read=()=>persist()
export const save=(edit:(l:Library)=>Library)=>persist(edit)
async function webp(file:File){
 const bitmap=await createImageBitmap(file)
 try{
   const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height))
   const canvas=document.createElement("canvas")
   canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
   canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height)
   const preview=await new Promise<Blob|null>(res=>canvas.toBlob(res,"image/webp",.85))
   return {preview:preview??undefined,width:canvas.width,height:canvas.height}
 }finally{bitmap.close()}
}
const engine=(path:string)=>import(/* webpackIgnore: true */ path)
export async function parseFile(file:File,report:(s:string)=>void):Promise<Partial<Memory>>{
 const title=file.name.replace(/\.[^.]+$/,"")
 if(file.size>40*1024*1024)throw new Error("Choose a file under 40 MB.")
 if(/\.(md|txt|markdown)$/i.test(file.name))return {kind:"Note",title,content:await file.text(),fileName:file.name,file}
 const root=location.origin+"/engine/"
 if(/\.pdf$/i.test(file.name)){
   report("Reading PDF…")
   const pdf=await engine(root+"pdf.min.mjs")
   pdf.GlobalWorkerOptions.workerSrc=root+"pdf.worker.min.mjs"
   const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,cMapUrl:root+"cmaps/",cMapPacked:true,standardFontDataUrl:root+"standard_fonts/",wasmUrl:root+"wasm/"}).promise
   const pages:string[]=[]
   try{
    for(let n=1;n<=doc.numPages;n++){
     report("Indexing page "+n+" of "+doc.numPages)
     const page=await doc.getPage(n)
     const text=await page.getTextContent()
     pages.push(text.items.map((part:{str?:string;hasEOL:boolean})=>(part.str||"")+(part.hasEOL?"\n":" ")).join("").trim())
     page.cleanup()
    }
   }finally{await doc.destroy()}
   return {kind:"PDF",file,fileName:file.name,pages,content:pages.join("\n\n"),title}
 }
 if(!/\.(png|webp|jpe?g)$/i.test(file.name))throw new Error("Choose a PDF, Markdown, text, PNG, JPEG or WebP file.")
 report("Recognizing screenshot text…")
 const image=await webp(file).catch(()=>({}))
 let content=""
 try{
 const t=(await engine(root+"tesseract.esm.min.js")).default
 const worker=await t.createWorker("eng",1,{workerPath:root+"worker.min.js",corePath:root+"tesseract-core-lstm.wasm.js",langPath:root,workerBlobURL:false})
 try{content=(await worker.recognize(file)).data.text.trim()}finally{await worker.terminate()}
 }catch{}
 return {kind:"Screenshot",file,fileName:file.name,title,content,...image}
}

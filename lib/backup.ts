import type {Library,Memory,Group} from "./memory"
const utf=new TextEncoder()
const signature=utf.encode("ECHO2")
export const maxArchive=60*1024*1024
async function key(passphrase:string,salt:Uint8Array<ArrayBuffer>){
 const base=await crypto.subtle.importKey("raw",utf.encode(passphrase),"PBKDF2",false,["deriveKey"])
 return crypto.subtle.deriveKey({name:"PBKDF2",iterations:600000,hash:"SHA-256",salt},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])
}
// Keep original bytes separate from metadata to avoid large base64 strings.
export async function pack(lib:Library,passphrase:string){
 if(passphrase.length<12)throw Error("Use at least 12 characters for the backup passphrase.")
 const files:Blob[]=[]
 const memories=lib.memories.map(({file,preview,...m})=>{
  if(file)files.push(file)
  if(preview)files.push(preview)
  return {...m,size:file?.size,previewSize:preview?.size}
 })
 const header=utf.encode(JSON.stringify({...lib,memories}))
 const size=new Uint8Array(4)
 new DataView(size.buffer).setUint32(0,header.length)
 const body=new Blob([size,header,...files])
 if(body.size+49>maxArchive)throw Error("This backup exceeds the 60 MB archive limit.")
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:signature},await key(passphrase,salt),await body.arrayBuffer())
 return new Blob([signature,salt,iv,ciphertext],{type:"application/octet-stream"})
}
export async function unpack(blob:Blob,passphrase:string):Promise<Library>{
 if(blob.size>maxArchive||blob.size<50)throw Error("Choose an ECHO archive up to 60 MB.")
 const bytes=new Uint8Array(await blob.arrayBuffer())
 if(!signature.every((v,i)=>bytes[i]===v))throw Error("This is not an ECHO backup.")
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(21,33),additionalData:signature},await key(passphrase,bytes.slice(5,21)),bytes.slice(33)).catch(()=>{throw Error("Incorrect passphrase or damaged backup.")})
 const offset=4+new DataView(plain).getUint32(0)
 const {memories,groups,dismissed}=JSON.parse(new TextDecoder().decode(plain.slice(4,offset)))
 const invalid=()=>{throw Error("Invalid backup metadata.")}
 let cursor=offset
 function take(n:number,type:string){
  if(!Number.isSafeInteger(n)||n<0||cursor+n>plain.byteLength)invalid()
  const file=new Blob([plain.slice(cursor,cursor+n)],{type})
  cursor+=n;return file
 }
 const strings=(x:any)=>Array.isArray(x)&&x.every(y=>typeof y==="string")
 if(!Array.isArray(memories)||!Array.isArray(groups)||!strings(dismissed))invalid()
 if(groups.some((g:Group)=>typeof g.id!=="string"||typeof g.name!=="string"||!/^#[0-9a-f]{6}$/i.test(g.color)))invalid()
 const docs=memories.map((row:any)=>{
  const {id,title,kind,url,group,tags,content,date,favorite,fileName,size,previewSize,pages,width,height}=row
  if(!strings([id,title,group,content,date])||!strings(tags)||!["Note","Bookmark","PDF","Screenshot"].includes(kind)||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date)))invalid()
  if(url!==undefined&&(typeof url!=="string"||!/^https?:\/\//i.test(url)))invalid()
  if((pages&&!strings(pages))||(fileName&&typeof fileName!=="string"))invalid()
  const doc:Memory={id,title,kind,group,tags,content,date,url,pages,fileName,favorite:!!favorite}
  if(size!==undefined)doc.file=take(size,kind==="PDF"?"application/pdf":kind==="Screenshot"?"application/octet-stream":"text/plain")
  if(previewSize!==undefined)doc.preview=take(previewSize,"image/webp")
  if(Number.isInteger(width)&&Number.isInteger(height)){doc.width=width;doc.height=height}
  return doc
 })
 if(cursor!==plain.byteLength||new Set(docs.map((m:Memory)=>m.id)).size!==docs.length)invalid()
 return {groups,memories:docs,dismissed}
}
export async function download(file:Blob){
 const name="ECHO-"+new Date().toISOString().slice(0,10)+".echo"
 const bridge=(window as any).EchoExport
 if(bridge){
  const reader=new FileReader()
  reader.onload=()=>bridge.save(name,String(reader.result).split(",")[1])
  return reader.readAsDataURL(file)
 }
 const url=URL.createObjectURL(file)
 const a=document.createElement("a");a.href=url;a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),60000)
}

import React,{useEffect,useRef,useState} from 'react'
import {X,FileText,Globe,Image as ImageIcon,File,UploadCloud,Star,PenLine,Trash2,Download,SquareArrowOutUpRight,Check,LoaderCircle,Folder,ChevronDown} from 'lucide-react'
import {parseFile} from '../lib/storage'
import {chunks,suggestedTags} from '../lib/search'
import {stamp,formatDate,palette,type Memory,type Group} from '../lib/memory'

export const kindIcons={Note:FileText,Bookmark:Globe,PDF:File,Screenshot:ImageIcon}
export function TypeIcon({m,size=17}:{m:Memory;size?:number}){
 const Icon=kindIcons[m.kind];return <Icon size={size} aria-hidden="true"/>
}
export function Wave(){
 return <svg width="27" height="27" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">{[4,12,20,10,16,7].map((l,i)=><path key={i} d={`M${3+4.4*i} ${14-l/2}v${l}`}/>)}</svg>
}
export function Modal({children,onClose,style="",title}:{children:React.ReactNode;onClose:()=>void;style?:string;title:string}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
   const el=ref.current!
   el.showModal()
   const focus=el.querySelector<HTMLElement>("[data-focus]")
   focus?.focus()
   return ()=>el.close()
 },[])
 return <dialog aria-label={title} className={style} ref={ref} onClick={e=>{if(e.target===e.currentTarget)onClose()}} onCancel={e=>{e.preventDefault();onClose()}}>
   <div className="dialogBody">
    <div className="dialogTitle"><h2>{title}</h2><button className="icon" aria-label="Close" onClick={onClose}><X/></button></div>
    {children}
   </div>
 </dialog>
}
export function Menu({value,children,onChange,label}:{value:string;children:React.ReactNode;onChange:(s:string)=>void;label:string}){
 return <div className="select"><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{children}</select><ChevronDown size={16}/></div>
}
export function NewGroup({groups,add,close}:{groups:Group[];add:(g:Group)=>void;close:()=>void}){
 const [name,setName]=useState(""),[color,setColor]=useState(palette[groups.length%palette.length])
 const exists=groups.some(g=>g.name.toLowerCase()===name.trim().toLowerCase())
 return <Modal title="New collection" onClose={close} style="small"><form onSubmit={e=>{e.preventDefault();if(!exists&&name.trim())add({id:crypto.randomUUID(),name:name.trim(),color})}}>
   <label>Name<input data-focus maxLength={42} required placeholder="Collection name" value={name} onChange={e=>setName(e.target.value)}/></label>
   {exists&&<p className="warning">This name is already in use.</p>}
   <div className="swatches">{palette.map((c,i)=><button aria-label={["Violet","Blue","Pink","Mint","Amber","Cyan","Orchid","Yellow"][i]} aria-pressed={color===c} type="button" key={c} style={{background:c}} onClick={()=>setColor(c)}>{c===color&&<Check/>}</button>)}</div>
   <div className="actions"><button type="button" className="sub" onClick={close}>Cancel</button><button className="primary" disabled={exists||!name.trim()}>Create collection</button></div>
 </form></Modal>
}
export function FileView({m,page}:{m:Partial<Memory>;page?:number}){
 const [url,setUrl]=useState(""),[photo,setPhoto]=useState("")
 useEffect(()=>{if(m.preview){const u=URL.createObjectURL(m.preview);setPhoto(u);return ()=>URL.revokeObjectURL(u)}},[m.preview])
 useEffect(()=>{if(m.file){const u=URL.createObjectURL(m.file);setUrl(u);return ()=>URL.revokeObjectURL(u)}},[m.file])
 if(!url)return null
 return <div className="original">
  {m.kind==="Screenshot"&&<img src={photo||url} width={m.width} height={m.height} loading="lazy" decoding="async" alt={m.title}/>}
  <a onClick={e=>{const bridge=(window as any).EchoExport;if(bridge&&m.file){e.preventDefault();const reader=new FileReader();reader.onload=()=>bridge.save(m.fileName||"original",String(reader.result).split(",")[1]);reader.readAsDataURL(m.file)}}} href={url+(m.kind==="PDF"?"#page="+((page||0)+1):"")} download={m.kind==="PDF"?undefined:m.fileName} rel="noopener noreferrer" target="_blank">{m.kind==="PDF"?<SquareArrowOutUpRight/>:<Download/>}{m.kind==="PDF"?"Open original PDF"+(page!==undefined?" · Page "+(page+1):""):"Download original"}</a>
 </div>
}
export function Editor({m,groups,group,initial,tab,close,save}:{m?:Memory;groups:Group[];group:string;initial?:File;tab:string;close:()=>void;save:(m:Memory)=>Promise<boolean>}){
 const [form,setForm]=useState<Partial<Memory>>(m||{kind:tab==="Bookmark"?"Bookmark":"Note",group,date:""})
 const [mode,setMode]=useState(initial?"File":m?.kind||tab)
 const [tag,setTag]=useState(m?.tags.join(", ")||"")
 const [busy,setBusy]=useState(""),[error,setError]=useState("")
 const [drag,setDrag]=useState(false)
 const input=useRef<HTMLInputElement>(null)
 const patch=(change:Partial<Memory>)=>setForm(old=>({...old,...change}))
 async function load(file:File){
  setError("");setMode("File");setBusy("Reading file…")
  try{
   const read=await parseFile(file,setBusy)
   patch(read)
   if(read.kind==="Screenshot"&&!read.content)setError("No text recognized. You can describe the image below.")
  }catch(err){
   if(file.size<=40*1024*1024&&/\.(png|webp|jpe?g)$/i.test(file.name)){
    patch({kind:"Screenshot",file,fileName:file.name,title:file.name.replace(/\.[^.]+$/,""),content:""})
    setError("Text couldn’t be recognized. You can add a description below.")
   }else setError((err as Error).message||"This file couldn’t be read. Try another file.")
  }finally{setBusy("")}
 }
 useEffect(()=>{if(initial)void load(initial)},[initial])
 const show=mode!=="File"||!!form.file
 async function submit(event:React.FormEvent){
   event.preventDefault()
   if(busy||!show)return
   const content=(form.content||"").trim()
   let url:string|undefined
   if(form.kind==="Bookmark"){
     try{
       const u=new URL(form.url||"")
       if(!['https:','http:'].includes(u.protocol))throw new Error()
       url=u.href
     }catch{return setError("Enter a complete http or https address.")}
   }
   const title=form.title?.trim()||(url?new URL(url).hostname:content.split("\n")[0]?.slice(0,65))
   if(!title)return setError("Give this memory a title or some text.")
   const tags=[...new Set(tag.split(",").map(s=>s.trim()).filter(Boolean))].slice(0,16)
   setBusy("Saving…");setError("")
   const memory:Memory={...form,id:m?.id||crypto.randomUUID(),group:form.group!,title,content,kind:form.kind!,url,tags:tags.length?tags:suggestedTags(title,content),date:form.date||stamp(new Date())}
   if(!await save(memory)){setBusy("");setError("Couldn’t save this memory. Check your available local storage.")}
 }
 function discard(){
  const dirty=m?form!==m||tag!==m.tags.join(", "):form.content||form.url||form.title||form.file||form.date||tag
  return !dirty||window.confirm("Discard your unsaved changes?")
 }
 const cancel=()=>{if(busy!=="Saving…"&&discard())close()}
 return <Modal title={m?"Edit memory":"Add memory"} onClose={cancel}>
   {!m&&<div className="tabs">{(["Note","Bookmark","File"] as const).map(t=>{
     const Icon=t==="File"?UploadCloud:kindIcons[t]
     return <button key={t} type="button" disabled={!!busy} onClick={()=>{if(mode===t||!discard())return;setError("");setMode(t);setForm({group:form.group,date:form.date,kind:t==="File"?undefined:t});setTag("")}} className={mode===t?"selected":""}><Icon/>{t==="File"?"Import file":t}</button>
   })}</div>}
   <form onSubmit={submit}>
   {mode==="File"&&!busy&&!form.file&&<button type="button" onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();e.stopPropagation();setDrag(false);if(e.dataTransfer.files[0])void load(e.dataTransfer.files[0])}} className={"drop "+(drag?"drag":"")} onClick={()=>input.current?.click()}><UploadCloud/><strong>Drop a file here or browse</strong><span>PDF, Markdown, TXT, PNG, JPEG or WebP</span><span>Up to 40 MB</span></button>}
   <input hidden ref={input} type="file" aria-label="Choose file" onChange={e=>{if(e.target.files?.[0])void load(e.target.files[0]);e.target.value=""}} accept=".md,.markdown,.txt,.pdf,.png,.jpeg,.jpg,.webp"/>
   {busy&&<div className="loading"><LoaderCircle/>{busy}</div>}
   {show&&<>{form.file&&<div className="fileInfo"><File size={16}/><span>{form.fileName}</span>{!m&&<button type="button" onClick={()=>setForm({group:form.group,date:form.date})} className="icon" aria-label="Remove file"><X/></button>}</div>}
    {form.kind==="Bookmark"&&<label>Web address<input data-focus placeholder="https://" type="url" required value={form.url||""} onChange={e=>patch({url:e.target.value})}/></label>}
    <label>Title<input data-focus={form.kind==="Bookmark"?undefined:true} value={form.title||""} placeholder={form.kind==="Bookmark"?"Use website name":"Untitled memory"} maxLength={180} onChange={e=>patch({title:e.target.value})}/></label>
    {form.kind!=="PDF"?<label>{form.kind==="Bookmark"?"Saved excerpt or description":form.kind==="Screenshot"?"Image text":"Note"}<textarea rows={form.kind==="Bookmark"?3:5} value={form.content||""} placeholder={form.kind==="Bookmark"?"Paste the text you want to search offline…":"Write what you want to remember…"} onChange={e=>patch({content:e.target.value})}/></label>:<div className="hint">{form.pages?.length} pages · {form.content?.trim()?"Searchable text extracted":"No selectable text found. Only the title and tags will be searchable."}</div>}
    <div className="formRow"><label>Collection<Menu label="Collection" value={form.group!} onChange={group=>patch({group})}><option value="">No collection</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</Menu></label><label>Date (optional)<input type="date" value={form.date} onChange={e=>patch({date:e.target.value})}/></label></div>
    <label>Concepts<input placeholder="Separate with commas or leave for auto-tagging" value={tag} onChange={e=>setTag(e.target.value)}/></label>
   </>}
   {error&&<p role="alert" className="warning">{error}</p>}
   <div className="actions"><button type="button" className="sub" onClick={cancel}>Cancel</button><button type="submit" disabled={!show||!!busy} className="primary">{m?"Save changes":"Save memory"}</button></div>
   </form>
 </Modal>
}
export function Reader({m,group,close,mark,edit,erase,cite,find,related,open}:{m:Memory;group:Group;close:()=>void;mark:()=>void;edit:()=>void;erase:()=>void;cite?:string;find:(s:string)=>void;related:Memory[];open:(m:Memory)=>void}){
 const [confirm,setConfirm]=useState(false)
 const paragraphs=chunks(m)
 const target=paragraphs.find(p=>p.id===cite)
 const ref=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(target)ref.current?.scrollIntoView({block:"nearest"})},[cite])
 return <Modal style="reader" onClose={close} title={m.kind}>
   <div className="readerTools">
    <span style={{color:group.color}}><Folder size={15}/>{group.name}</span>
    <button className={"icon "+(m.favorite?"starred":"")} title={m.favorite?"Remove from favorites":"Add to favorites"} aria-label="Toggle favorite" onClick={mark}><Star/></button>
    <button className="icon" aria-label="Edit" title="Edit" onClick={edit}><PenLine/></button>
    <button className="icon" aria-label="Delete" title="Delete" onClick={()=>setConfirm(!confirm)}><Trash2/></button>
   </div>
   {confirm&&<div className="confirm">Delete this memory?<button className="sub" onClick={()=>setConfirm(false)}>Cancel</button><button className="danger" onClick={erase}>Delete</button></div>}
   <h1>{m.title}</h1><div className="muted">{formatDate(m.date)}</div>
   {m.url&&<a className="external" href={m.url} target="_blank" rel="noopener noreferrer"><Globe size={17}/>{new URL(m.url).hostname}<SquareArrowOutUpRight size={14}/></a>}
   <FileView m={m} page={target?.index}/>
   <div className="paragraphs">{paragraphs.map(p=><div ref={p===target?ref:undefined} key={p.id} className={p===target?"cited":""}>{(m.pages||p===target)&&<small>{p.ref}</small>}{p.body||"No text on this page"}</div>)}</div>
   {m.tags.length>0&&<div className="chips">{m.tags.map(t=><button key={t} onClick={()=>find(t)}>{t}</button>)}</div>}
   {related.length>0&&<><h3>Related memories</h3>{related.map(item=><button className="related" key={item.id} onClick={()=>open(item)}><TypeIcon m={item}/>{item.title}</button>)}</>}
 </Modal>
}

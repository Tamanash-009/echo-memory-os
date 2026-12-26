import React,{useState,useEffect,useRef} from "react"
import {LockKeyhole} from "lucide-react"
import type {Library} from "../lib/memory"
import {download,pack,unpack} from "../lib/backup"
type Row={id:string;date:string}
export function Backups({lib,restore}:{lib:Library;restore:(value:Library)=>Promise<boolean>}){
 const [secret,setSecret]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false)
 const [server,enable]=useState(false),[role,setRole]=useState(""),[user,setUser]=useState(""),[password,setPass]=useState("")
 const [rows,setRows]=useState<Row[]>([]),[cursor,next]=useState("")
 const input=useRef<HTMLInputElement>(null)
 useEffect(()=>enable(!!document.querySelector('meta[name="echo-vault"]')),[])
 async function run(fn:()=>Promise<void>){
  setBusy(true);setMessage("")
  try{await fn()}catch(e){setMessage(e instanceof Error?e.message:"Could not complete this action.")}
  finally{setBusy(false)}
 }
 async function apply(blob:Blob){
  const library=await unpack(blob,secret)
  if(confirm("Replace this library with "+library.memories.length+" memories from the backup?")){
   if(!await restore(library))throw Error("Not enough space to restore the backup.")
  }
 }
 async function request(path:string,opts:RequestInit={}){
  const r=await fetch("/api/"+path,{...opts,signal:AbortSignal.timeout(45000),cache:"no-store"})
  if(!r.ok){
   if(r.status===401){setPass("");setRole("");throw Error("Sign in again to continue.")}
   if(r.status===429)throw Error("Too many requests. Try again in a minute.")
   throw Error("Backup service returned "+r.status+". Please retry.")
  }
  return r
 }
 async function list(page=""){
  const res=await (await request("backups?limit=6&cursor="+encodeURIComponent(page))).json()
  setRows(page?[...rows,...res.items]:res.items);next(res.next||"")
 }
 async function upload(){
  const body=await pack(lib,secret)
  const key=crypto.randomUUID()
  const send=()=>request("backups",{method:"POST",headers:{"Idempotency-Key":key,"Content-Type":"application/octet-stream"},body})
  try{await send()}catch(e){if(e instanceof TypeError||e instanceof DOMException)await send();else throw e}
  setMessage("Backup queued. Refresh to check when it’s available.")
 }
 return <div className="settingRow"><LockKeyhole/><div className="vault"><b>Encrypted backup</b>
 <p>Move a library between devices. Keep your passphrase safe. It can’t be recovered. Maximum archive size is 60 MB.</p>
 <label>Backup passphrase<input type="password" autoComplete="new-password" value={secret} placeholder="At least 12 characters" onChange={e=>setSecret(e.target.value)}/></label>
 <input hidden type="file" ref={input} accept=".echo,application/octet-stream" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void run(()=>apply(f))}}/>
 <div className="restore"><button className="sub" disabled={busy||secret.length<12||lib.memories.length+lib.groups.length===0} onClick={()=>run(async()=>{await download(await pack(lib,secret));setMessage("Backup prepared. Save the file somewhere safe.")})}>Export backup</button>
 <button disabled={busy||secret.length<12} className="sub" onClick={()=>input.current?.click()}>Import backup</button></div>
 {server&&<details><summary>Private backup server</summary>
 <p>Use your server account to store encrypted copies. Only backups you choose to send leave this device.</p>
 {!role?<form onSubmit={e=>{e.preventDefault();void run(async()=>{
    const res=await (await request("login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user,password})})).json()
    setRole(res.role);setPass("");await list()
 })}}>
 <label>Server username<input autoComplete="username" required value={user} onChange={e=>setUser(e.target.value)}/></label><label>Server password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPass(e.target.value)}/></label>
 <button className="sub" disabled={busy}>Sign in</button></form>:<>
 <div className="restore">{role==="owner"&&<button className="sub" disabled={busy||secret.length<12||!lib.memories.length} onClick={()=>run(upload)}>Send backup</button>}
 <button className="sub" disabled={busy} onClick={()=>run(()=>list())}>Refresh</button>
 <button className="sub" disabled={busy} onClick={()=>run(async()=>{await request("logout",{method:"POST"});setRows([]);setRole("")})}>Sign out</button></div>
 {!rows.length&&<p>No server backups available.</p>}
 {rows.map(row=><button className="sub" key={row.id} disabled={busy} onClick={()=>run(async()=>{await download(await (await request("backups/"+row.id)).blob())})}>Download · {new Date(row.date).toLocaleString()}</button>)}
 {cursor&&<button className="sub" disabled={busy} onClick={()=>run(()=>list(cursor))}>Older backups</button>}
 </>}
 </details>}
 <p role="status">{busy?"Working…":message}</p></div></div>
}

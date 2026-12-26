import React,{useEffect,useState} from "react"
import {RefreshCw,Download,Smartphone,Clapperboard,RotateCcw,CloudOff} from "lucide-react"
import {recover} from "../lib/storage"
import type {Library} from "../lib/memory"

type Prompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
export function useDevice(){
 const [installed,setInstalled]=useState(false),[native,setNative]=useState(false)
 const [prompt,set]=useState<Prompt>()
 useEffect(()=>{
  setNative(navigator.userAgent.includes("EchoAndroid/"))
  const display=matchMedia("(display-mode: standalone)")
  const sync=()=>setInstalled(display.matches||!!(navigator as any).standalone)
  sync()
  const onPrompt=(e:Event)=>{e.preventDefault();set(e as Prompt)}
  const onInstall=()=>{setInstalled(true);set(undefined)}
  window.addEventListener("beforeinstallprompt",onPrompt)
  window.addEventListener("appinstalled",onInstall)
  display.addEventListener("change",sync)
  return ()=>{window.removeEventListener("appinstalled",onInstall);window.removeEventListener("beforeinstallprompt",onPrompt);display.removeEventListener("change",sync)}
 },[])
 return {installed,native,prompt,clear:()=>set(undefined)}
}
export function DeviceSettings({tab,device,offline,local,motion,change,replay,restore}:{tab:string;device:ReturnType<typeof useDevice>;offline:boolean;local:boolean;motion:boolean;change:(m:boolean)=>void;replay:()=>void;restore:(l:Library)=>void}){
 const [snapshot,setSnapshot]=useState<Library>(),[progress,setProgress]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState("")
 const [error,setError]=useState("")
 const [reduce,setReduce]=useState(false)
 useEffect(()=>{
   setReduce(matchMedia("(prefers-reduced-motion: reduce)").matches)
   recover("exists").then(setSnapshot).catch(()=>{})
 },[])
 async function install(){
  if(device.prompt)try{await device.prompt.prompt();await device.prompt.userChoice}catch{setStatus("Use the install option in your browser menu.")}finally{device.clear()}
  else setStatus(/iPhone|iPad|iPod/i.test(navigator.userAgent)?"Open this page in Safari. Tap Share, then Add to Home Screen.":"Open ECHO in its own browser tab. Choose Install app or Add to Home screen in your browser menu if offered.")
 }
 async function toolkit(){
   setBusy(true);setProgress("Checking space…")
   try{
     const cache=await caches.open("echo-engines-v3")
     const list:{url:string;bytes:number}[]=await (await fetch("/toolkit.json")).json()
     const saved=new Set((await cache.keys()).map(r=>new URL(r.url).pathname))
     const files=list.filter(x=>!saved.has(x.url)||x.url.endsWith("indexer.js"))
     const {quota,usage}=await navigator.storage.estimate()
     if(quota&&quota-(usage||0)<files.reduce((n,x)=>n+x.bytes,0)+32*1024*1024){setProgress("Free at least 100 MB of browser storage and try again.");return}
     let done=0
     const take=async()=>{
       while(files.length){
         const {url}=files.shift()!
         const response=await fetch(url,{cache:"reload",signal:AbortSignal.timeout(90000)})
         if(!response.ok||response.redirected||response.headers.get("content-type")?.includes("text/html"))throw Error()
         await cache.put(url,response)
         setProgress("Saving tools · "+(saved.size+(++done))+" files")
       }
     }
     const jobs=await Promise.allSettled(Array.from({length:4},take))
     if(jobs.some(j=>j.status==="rejected"))throw Error()
     await navigator.storage.persist?.().catch(()=>false)
     setProgress("Saved. Reload to use the tools offline.")
   }catch{setProgress("Download incomplete. Check your connection and free space, then retry.")}
   finally{setBusy(false)}
 }
 return <>
  <div hidden={tab!=="General"}>
  <div className="settingRow"><Clapperboard/><div><b>Motion</b><label className="toggle"><input type="checkbox" checked={motion&&!reduce} disabled={reduce} onChange={e=>change(e.target.checked)}/>Animate launch and workspace</label>
  {reduce?<p>Your device has reduced motion enabled.</p>:<button className="sub" disabled={!motion} onClick={replay}><RefreshCw/>Replay intro</button>}</div></div>
  {!device.native&&!device.installed&&<div className="settingRow"><Smartphone/><div><b>Home screen</b><p>{status||"Launch your library directly from this device."}</p><button className="sub" onClick={install}><Download/>Install ECHO</button></div></div>}
  </div>
  <div hidden={tab!=="Storage"}>
  <div className="settingRow"><CloudOff/><div><b>{device.native?"Offline tools included":offline?"Offline cache active":"Offline cache unavailable"}</b><p>{device.native?"Search, PDF reading and English image recognition are bundled with this app.":offline?"The app and your saved text work offline. Download the search, PDF and image tools ahead of travel.":"Open ECHO in a regular tab while online. Your browser may restrict caching."}</p>
   {!device.native&&offline&&<><button className="sub" disabled={busy} onClick={toolkit}><Download/>{busy?"Saving…":"Save tools offline"}</button><p role="status">{progress}</p></>}
  </div></div>
  {local&&<div className="settingRow"><RotateCcw/><div><b>Local recovery</b><p>One previous version is kept on this device, including deleted items. Clearing site data removes both copies.</p>
    {snapshot&&<div className="restore"><button className="sub" onClick={async()=>{if(confirm("Replace your current library with the previous version?"))try{restore(await recover("restore"))}catch{setError("Could not restore this copy.")}}}>Restore previous ({snapshot.memories.length})</button>
    <button className="sub" onClick={async()=>{if(confirm("Remove the recovery copy permanently?"))try{await recover("clear");setSnapshot(undefined)}catch{setError("Could not remove this copy.")}}}>Clear copy</button></div>}
    {error&&<p role="alert">{error}</p>}
  </div></div>}
  </div>
 </>
}
export function Skeleton(){
 return <div className="skeleton" role="status" aria-label="Loading memories">{[1,2,3].map(i=><div key={i}><i/><span/><span/></div>)}</div>
}

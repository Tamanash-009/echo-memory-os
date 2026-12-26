import {useEffect,useRef,useState} from "react"
import {Paperclip,PenLine,Link2,CornerDownLeft,LoaderCircle,Pause,Play} from "lucide-react"
import {suggestedTags} from "../lib/search"
import {stamp,type Memory} from "../lib/memory"

// Each path is a depth slice through a wave. Keep the canvas independent of
// saved data so the empty workspace never implies that it contains records.
function paint(canvas:HTMLCanvasElement,time:number){
 const c=canvas.getContext("2d")
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
 if(!c||!w||!h)return
 if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){canvas.width=w*dpr;canvas.height=h*dpr}
 c.setTransform(dpr,0,0,dpr,0,0)
 c.clearRect(0,0,w,h)
 const {PI,cos,sin,exp}=Math
 const knots=Math.max(2,Math.round(Math.min(288,w/2))),rows=w<520?52:80
 const t=time*.52
 function height(x:number,v:number){
  const phase=x*8.2+v*3.05+.74*sin(t+v*1.3)+.82
  const upper=sin(phase)*.72+.23*sin(phase*1.68-1.46*v+t*.71)
  const lower=cos(x*5.35-v*3.1-.5*cos(t*1.4)-1.74)*.57
  const lift=.19*sin(5.2*x+v*2.4+t*.6)
  const y=(.38*upper+.26*lower+lift*.24+.11*v)*exp(-3.3*x*x)+.034*sin(5*x-v+t)
  // Compress only the highest peaks, keeping the full wave inside the canvas.
  const a=Math.abs(y)
  return h*(.492+(a<.32?y:Math.sign(y)*(.32+.154*Math.tanh((a-.32)/.154))))
 }
 const colors=c.createLinearGradient(0,0,w,0)
 for(const [pos,color] of [[0,"#ff572000"],[.12,"#ff4614a0"],[.33,"#ff4c18"],[.52,"#ff9257"],[.68,"#ff6232"],[.88,"#ff4915a8"],[1,"#ff471300"]] as const)colors.addColorStop(pos,color)
 c.lineCap="round"
 c.globalCompositeOperation="lighter"
 c.strokeStyle=colors;c.fillStyle=colors
 for(let j=0;j<rows;j++){
  const v=2*j/(rows-1)-1
  const lit=(cos(4.4*v+t)*.5+.5)
  c.globalAlpha=.21+.31*lit
  c.lineWidth=.62+.23*lit
  c.beginPath()
  for(let k=0;k<=knots;k++){
   const u=k/knots
   const y=height(2*u-1,v)
   if(k===0)c.moveTo(0,y);else c.lineTo(u*w,y)
  }
  c.stroke()
 }
 for(let j=0;j<25;j++){
   const v=(j/24-.5)*2.55
   c.globalAlpha=.48+.34*sin(j*5.25+t)
   for(let k=0;k<knots;k+=3){
    const u=(k+(j%2)*1.5+(t*2)%3)/knots
    const y=height(2*u-1,v)
    c.fillRect(u*w,y,1.15,1.15)
   }
 }
 // A few particles travel along their own contour instead of blinking in place.
 for(let i=0;i<9;i++){
   const u=.5+.395*sin(.37*t+i*2.4)
   const y=height(2*u-1,sin(i*3.61)*1.21),x=u*w
   const r=(i%3?1.35:2.3)
   c.globalAlpha=.86
   c.beginPath();c.arc(x,y,r,0,2*PI);c.fill()
   if(i%3===0){c.lineWidth=.7;c.globalAlpha=.52;c.beginPath();c.arc(x,y,6.5,0,2*PI);c.stroke()}
 }
 c.globalCompositeOperation="source-over";c.globalAlpha=1
}
function Signal({active}:{active:boolean}){
 const ref=useRef<HTMLCanvasElement>(null)
 const time=useRef(0)
 useEffect(()=>{
  const el=ref.current!,pref=matchMedia("(prefers-reduced-motion: reduce)")
  let frame=0,last=0,period=32
  function tick(now:number){
    frame=requestAnimationFrame(tick)
    if(now-last<period)return
    time.current+=Math.min(75,now-last)/1000;last=now
    const start=performance.now()
    paint(el,time.current)
    period=Math.max(32,(performance.now()-start)*2.8)
  }
  function resume(){
    cancelAnimationFrame(frame)
    if(active&&!pref.matches&&!document.hidden)frame=requestAnimationFrame(tick)
  }
  const resize=new ResizeObserver(()=>paint(el,time.current));resize.observe(el)
  document.addEventListener("visibilitychange",resume)
  pref.addEventListener("change",resume)
  resume()
  return ()=>{cancelAnimationFrame(frame);resize.disconnect();document.removeEventListener("visibilitychange",resume);pref.removeEventListener("change",resume)}
 },[active])
 return <canvas ref={ref} className="signal" aria-hidden="true"/>
}

export function Launch({finish,enabled,ready,replay}:{finish:()=>void;enabled:boolean;ready:boolean;replay:boolean}){
 const [elapsed,setElapsed]=useState(false)
 const fade=elapsed&&ready
 useEffect(()=>{
   const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches
   const id=setTimeout(()=>setElapsed(true),!enabled||reduced?0:replay?3200:2450)
   return ()=>clearTimeout(id)
 },[enabled,replay])
 useEffect(()=>{
   if(!fade)return
   const id=setTimeout(finish,enabled&&!matchMedia("(prefers-reduced-motion: reduce)").matches?420:0)
   return ()=>clearTimeout(id)
 },[fade,enabled])
 return <div className={"launch"+(fade?" leaving":"")} aria-label="Opening ECHO" role="status">
   <div className="overture"><Signal active={enabled}/></div>
   <div className="lockup">
     <svg className="tracer" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g transform="rotate(33 24 24)">{[15.5,21.2,26.8,32.5].map((cx,i)=><ellipse key={cx} pathLength="1" cx={cx} cy="24" rx="9" ry={i===0||i===3?18:21} style={{animationDelay:i*110+"ms"}}/>)}</g>
     </svg>
     <div className="reveal" aria-label="ECHO">{"ECHO".split("").map((c,i)=><span key={c} style={{animationDelay:360+i*85+"ms"}}>{c}</span>)}</div>
   </div>
   <div className="launchCaption">{replay?"Personal Memory OS":!ready?"Opening your library": "Personal Memory OS"}</div>
   <button onClick={finish} className="skip">Skip intro<kbd>Esc</kbd></button>
 </div>
}
export function FirstMemory({first,active,motion,toggle,create,save,draft,change}:{
 first:boolean;active:boolean;motion:boolean;toggle:()=>void;create:(m:string)=>void;save:(doc:Memory)=>Promise<boolean>;draft:string;change:(s:string)=>void
}){
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const text=draft.trim()
 let url=""
 if(/^https?:\/\/\S+$/i.test(text))try{url=new URL(text).href}catch{}
 async function commit(){
  if(busy)return
  if(!text){create("Note");return}
  if(!url&&/^https?:\/\/\S*$/i.test(text)){setError("Check the address or add some text to save it as a note.");return}
  const title=url?new URL(url).hostname:text.split("\n")[0].slice(0,65)
  const content=url?"":text
  setBusy(true);setError("")
  try{
   const ok=await save({id:crypto.randomUUID(),kind:url?"Bookmark":"Note",url:url||undefined,title,content,tags:suggestedTags(title,content),group:"",date:stamp(new Date())})
   if(ok)change("");else setError("Couldn’t save this memory. Check your available storage.")
  }catch{setError("Couldn’t save this memory. Your draft is still here.")}
  finally{setBusy(false)}
 }
 return <section className="start">
   <div className="startContent">
    <div className="art"><Signal active={active&&motion}/></div>
    <h2>{first?"Add your first memory":"Finish your memory"}</h2>
    <p>Save notes, files, and links to see how they connect.</p>
    <form className="capture" onSubmit={e=>{e.preventDefault();void commit()}}>
      <textarea rows={2} aria-label="Quick note or link" placeholder="Write a note or paste a link…" value={draft} disabled={busy}
        onChange={e=>{change(e.target.value);setError("");e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,165)+"px"}}
        onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==="Enter"){e.preventDefault();void commit()}}}/>
      <div className="captureTools">
       <button type="button" onClick={()=>create("File")} disabled={busy}><Paperclip/>Import file</button>
       <button type="button" onClick={()=>create("Bookmark")} disabled={busy}><Link2/>Add link</button>
       <button type="submit" className="primary" disabled={busy}>{busy?<><LoaderCircle/>Saving</>:text?<>{url?"Save link":"Save note"}<CornerDownLeft/></>:<><PenLine/>New note</>}</button>
      </div>
    </form>
    {error?<p className="captureError" role="alert">{error}</p>:<div className="captureHint">{text?<><kbd>{navigator.platform.includes("Mac")?"⌘":"Ctrl"}</kbd><kbd>Enter</kbd> to save</>:"Or drop a PDF, image, or text file here"}</div>}
   </div>
   <button className="artControl icon" onClick={toggle} title={motion?"Pause waveform":"Play waveform"} aria-label={motion?"Pause waveform":"Play waveform"}>{motion?<Pause/>:<Play/>}</button>
 </section>
}

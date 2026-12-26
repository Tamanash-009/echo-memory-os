import React,{useEffect,useMemo,useRef,useState} from "react"
import {Folder,Maximize,Minimize,Scan,Plus,Minus,Orbit} from "lucide-react"
import {unfiled,type Memory,type Group} from "../lib/memory"
import {kindIcons} from "./ui"
type Node={x:number;y:number;id:string;title:string;type:"group"|"memory"|"tag";group:Group;m?:Memory;show?:boolean;size:number}
type Edge={a:Node;b:Node;bridge:boolean}
type Place=[number,number]
function graphFor(memories:Memory[],groups:Group[]){
 const nodes:Node[]=[],edges:Edge[]=[]
 function add(n:Node){nodes.push(n);return n}
 const connections=new Set<string>()
 function join(a?:Node,b?:Node){
  if(!a||!b||a.id===b.id)return
  const id=[a.id,b.id].sort().join(":")
  if(connections.has(id))return
  edges.push({a,b,bridge:a.group.id!==b.group.id})
  connections.add(id)
 }
 let seed=2347
 const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647}
 const used=new Set(memories.map(m=>m.group))
 const active=[...groups,unfiled].filter(g=>used.has(g.id))
 const spread=Math.min(1,Math.sqrt(5/Math.max(1,active.length)))
 const groupsById=new Map<string,Node>()
 const tags=new Map<string,Node>()
 const avoid=(x:number,y:number)=>nodes.some(n=>{
   const dx=Math.abs(n.x-x),dy=y-n.y
   return dx*dx+dy*dy<(n.type==="group"?2800:n.type==="memory"?600:250)||(n.show&&dx<n.title.length*3.7+9&&dy>0&&dy<(n.type==="group"?68:34))
 })
 function place(x:number,y:number,near:number,far:number):Place{
   let px=x,py=y
   for(let trial=0;trial<120;trial++){
     const angle=rand()*Math.PI*2
     const radius=(near+rand()*(far-near))*(1+trial/100)
     px=x+Math.cos(angle)*radius;py=y+Math.sin(angle)*radius*.93
     if(px>32&&px<1108&&py>18&&py<640&&!avoid(px,py))return [px,py]
   }
   return [Math.min(1108,Math.max(32,px)),Math.min(640,Math.max(18,py))]
 }
 // Use a radial layout for collections and a golden-angle sequence for documents.
 const centers=new Map<string,Place>()
 active.forEach((g,i)=>{
   const index=active.length>4?i-1:i
   const a=index*Math.PI*2/(active.length>4?active.length-1:active.length)-(active.length===2?.24:.77)
   const center:Place=active.length===1||index<0?[570,314]:[570+333*Math.cos(a),316+198*Math.sin(a)]
   centers.set(g.id,center)
   if(g.id)groupsById.set(g.id,add({x:center[0],y:center[1],id:"group"+g.id,title:g.name,group:g,type:"group",size:(active.length===1?70:54)*spread,show:true}))
 })
 const byGroup=new Map<string,Memory[]>()
 for(const doc of memories){
  if(!byGroup.has(doc.group))byGroup.set(doc.group,[])
  byGroup.get(doc.group)!.push(doc)
 }
 const dense=memories.length>14
 for(const g of active){
   const hub=groupsById.get(g.id)
   const [x,y]=centers.get(g.id)!
   const docs=byGroup.get(g.id)||[]
   docs.forEach((m,i)=>{
     const a=i*2.39996-.48
     const r=Math.min(1,Math.sqrt((i+(hub?1:0))/(docs.length+(hub?0:1))))
     const isCenter=!hub&&i===0
     const big=!dense||isCenter
     let px=x+Math.cos(a)*r*(active.length===1?395:185*spread)
     let py=y+Math.sin(a)*r*(active.length===1?194:119*spread)
     if(!isCenter&&avoid(px,py))[px,py]=place(x,y,96,active.length===1?295:173*spread)
     const n=add({x:px,y:py,id:m.id,title:m.title,group:g,m,type:"memory",show:big||i<3,size:isCenter?68:big?43:12+rand()*5})
     if(hub)join(hub,n)
   })
 }
 const anchors=nodes.filter(n=>n.m)
 const byTitle=new Map(anchors.map(n=>[n.title.toLowerCase(),n]))
 const byTag=new Map<string,typeof anchors>()
 for(const n of anchors)for(const t of n.m!.tags){
   const key=t.toLowerCase()
   if(!byTag.has(key))byTag.set(key,[])
   byTag.get(key)!.push(n)
 }
 for(const n of anchors){
   const labels=n.m!.tags.slice(0,8)
   for(const [i,label] of labels.entries()){
    const key=label.toLowerCase()
    let tag=tags.get(key)
    if(!tag){
      const neighbors=byTag.get(key)!
      const dx=neighbors.reduce((sum,m)=>sum+m.x,0)/neighbors.length
      const dy=neighbors.reduce((sum,m)=>sum+m.y,0)/neighbors.length
      const prominent=memories.length<=4
      const angle=2*Math.PI*i/labels.length-.68
      let x=dx+Math.cos(angle)*(memories.length===1?242:117)
      let y=dy+Math.sin(angle)*(memories.length===1?138:92)
      if(!prominent||avoid(x,y)||x<80||y<44||x>1060||y>585)[x,y]=place(dx,dy,prominent?84:40,prominent?158:114)
      tag=add({x,y,id:"tag:"+key,title:label,type:"tag",show:prominent||neighbors.length>1&&memories.length<18,size:prominent?14:neighbors.length>1?12:5+rand()*4,group:n.group})
      tags.set(key,tag)
    }
    join(n,tag)
   }
 }
 for(const tag of tags.values()){
   const other=byTitle.get(tag.title.toLowerCase())
   join(tag,other)
 }
 return {nodes,edges}
}
type Props={memories:Memory[];groups:Group[];onMemory:(m:Memory)=>void;onGroup:(g:Group)=>void;onTag:(s:string)=>void;focus:boolean;setFocus:(b:boolean)=>void;labels:boolean;clear:()=>void;filtered:boolean;add:()=>void}
export function Graph({memories,groups,onMemory,onGroup,onTag,focus,setFocus,labels,clear,filtered,add}:Props){
 const {nodes,edges}=useMemo(()=>graphFor(memories,groups),[memories,groups])
 const [rect,setRect]=useState({w:1100,h:700})
 const viewport=useRef<HTMLDivElement>(null)
 const [view,setView]=useState({x:0,y:0,z:1})
 const [hover,setHover]=useState("")
 const drag=useRef<{x:number;y:number;px:number;py:number;moved:boolean}|null>(null)
 const pointers=useRef(new Map<number,Place>())
 const pinch=useRef(0)
 useEffect(()=>{
   const el=viewport.current!
   const ro=new ResizeObserver(([r])=>setRect({w:r.contentRect.width,h:r.contentRect.height}))
   ro.observe(el)
   const wheel=(e:WheelEvent)=>{e.preventDefault();const b=el.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-b.x-b.width/2,e.clientY-b.y-b.height/2)}
   el.addEventListener('wheel',wheel,{passive:false})
   return ()=>{ro.disconnect();el.removeEventListener('wheel',wheel)}
 },[])
 useEffect(()=>{setView({x:0,y:0,z:1});setHover("")},[memories])
 function zoom(by:number,x=0,y=0){setView(v=>{
   const z=Math.max(.45,Math.min(3.5,v.z*by))
   return {x:x-(x-v.x)*z/v.z,y:y-(y-v.y)*z/v.z,z}
 })}
 const distance=()=>{const [a,b]=Array.from(pointers.current.values());return Math.hypot(a[0]-b[0],a[1]-b[1])}
 function end(e:React.PointerEvent){pointers.current.delete(e.pointerId);if(!pointers.current.size)drag.current=null}
 const mobile=rect.w<610
 const height=Math.max(265,rect.h-(mobile?124:106))
 const factor=Math.min(1.16,Math.max(.74,Math.min(rect.w/1020,height/590)))
 const w=Math.min(rect.w*1.015,height*2.08)
 const h=Math.min(height,Math.max(w*.82,mobile?height:430))
 const map=(n:Node)=>{
  let x=n.x/1140-.5,y=n.y/660-.5
  if(mobile){
    
    x*=.94
  }
  return [rect.w/2+x*w,(rect.h-(mobile?38:54))/2+y*h]
 }
 const points=new Map(nodes.map(n=>[n.id,map(n)]))
 const neighbors=new Set<string>([hover])
 if(hover)for(const e of edges){if(e.a.id===hover)neighbors.add(e.b.id);if(e.b.id===hover)neighbors.add(e.a.id)}
 const groupsInView=nodes.filter(n=>n.type==="group"||n.size>=60)
 return <div className="canvas">
  <div className="stats"><span>{memories.length} {memories.length===1?"memory":"memories"}</span><i/>{edges.length} connections</div>
  <button className="icon expand" title={focus?"Exit full screen":"Full screen"} aria-label={focus?"Exit full screen":"Full screen"} onClick={()=>setFocus(!focus)}>{focus?<Minimize/>:<Maximize/>}</button>
  <div className="viewport" ref={viewport} onPointerDown={e=>{
    if(e.button!==0)return
    pointers.current.set(e.pointerId,[e.clientX,e.clientY])
    if(pointers.current.size===2){pinch.current=distance();return}
    drag.current={px:e.clientX,py:e.clientY,x:view.x,y:view.y,moved:false}
   }} onPointerMove={e=>{
    const d=drag.current
    if(!d||!pointers.current.has(e.pointerId))return
    pointers.current.set(e.pointerId,[e.clientX,e.clientY])
    if(pointers.current.size===2){const dist=distance();zoom(dist/Math.max(1,pinch.current));pinch.current=dist;d.moved=true;return}
    const dx=e.clientX-d.px,dy=e.clientY-d.py
    if(!d.moved&&Math.hypot(dx,dy)<5)return
    d.moved=true;setHover("");e.currentTarget.setPointerCapture(e.pointerId)
    setView(v=>({...v,x:d.x+dx,y:d.y+dy}))
   }} onPointerUp={end} onPointerCancel={end} onPointerLeave={end}>
   <div className="universe" style={{transform:'translate('+view.x+'px,'+view.y+'px) scale('+view.z+')'}}>
    {groupsInView.map(n=><div className="aura" key={n.id} style={{left:points.get(n.id)![0],top:points.get(n.id)![1],background:'radial-gradient(ellipse,'+n.group.color+'13,transparent 70%)'}}/>)}
    <svg className="web" width="100%" height="100%">
     <defs>{groupsInView.map(n=>groupsInView.map(b=>n!==b&&<linearGradient key={n.id+b.id} id={n.id+b.id} x1={points.get(n.id)![0]} x2={points.get(b.id)![0]} y1={points.get(n.id)![1]} y2={points.get(b.id)![1]} gradientUnits="userSpaceOnUse"><stop stopColor={n.group.color}/><stop offset="1" stopColor={b.group.color}/></linearGradient>))}</defs>
     {edges.map(({a,b,bridge},i)=>{
       const [x,y]=points.get(a.id)!,[u,v]=points.get(b.id)!
       const main=a.type==="group"&&b.type!=="tag",long=Math.hypot(x-u,y-v)>w*.29
       const active=hover===a.id||hover===b.id
       const bend=(i%2===1?1:-1)*(i%7+1)*.014
       const curve='M'+x+' '+y+' Q'+((x+u)/2+(y-v)*bend)+' '+((y+v)/2+(u-x)*bend)+' '+u+' '+v
       return <path pathLength="1" key={a.id+b.id} d={curve} fill="none" stroke={bridge&&a.group.id&&b.group.id?"url(#group"+a.group.id+"group"+b.group.id+")":a.group.color} strokeWidth={active?1.65:main?1.18:.88} opacity={active?.95:hover?.058:long&&!main?.17:main?.57:.26+(i%4)*.052}/>
     })}
    </svg>
    {nodes.map(n=>{
     const large=n.type==="group"||n.size>25,tiny=n.type==="tag",highlight=hover===n.id
     const Icon=n.m?kindIcons[n.m.kind]:Folder
     const size=n.size*(large||n.show?factor:Math.min(factor,1.05))
     const [x,y]=points.get(n.id)!
     const title=n.title.length>22?n.title.slice(0,20)+"…":n.title
     const label=labels&&(large||n.show&&(!mobile||view.z>1.5||memories.length===1)&&rect.h>490)
     const show=highlight||label
     return <button className={'node '+(large?'group':n.type)+(n.size>=60?" central":"")+(n.show?" major":"")+(highlight?" hot":"")} key={n.id}
        style={{left:x,top:y,"--color":n.group.color,"--size":size+"px",opacity:!hover||neighbors.has(n.id)?1:large?.7:.38,zIndex:highlight?10:large?5:show?4:tiny?1:2} as React.CSSProperties}
        aria-label={(n.type==="group"?"Open collection ":tiny?"Find concept ":"Read ")+n.title}
        onMouseEnter={()=>!drag.current&&setHover(n.id)} onMouseLeave={()=>setHover("")} onFocus={e=>e.currentTarget.matches(':focus-visible')&&setHover(n.id)} onBlur={()=>setHover("")}
        onClick={()=>{setHover("");if(n.m)onMemory(n.m);else if(large)onGroup(n.group);else onTag(n.title)}}>
        <span className="dot">{large&&<Icon size={size*.49} strokeWidth={1.8}/>}</span>
        {show&&<span className={"nlabel "+(!label?"tip":"")} style={{fontSize:(large?(n.size>=60?16:15):13)*Math.max(.93,factor)/Math.max(1,view.z**.58)}}>{title}</span>}
      </button>
    })}
   </div>
  </div>
  {!memories.length&&<div className="empty graph-empty"><Orbit/><h2>{filtered?"No matching memories":"Your graph starts here"}</h2><p>{filtered?"Change the filters to see more memories.":"Add a note, bookmark, screenshot or PDF."}</p><button className="primary" onClick={filtered?clear:add}>{filtered?"Clear filters":"Add memory"}</button></div>}
  <div className="zoom"><button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(1.25)}><Plus/></button><button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(.8)}><Minus/></button><button title="Fit graph" aria-label="Fit graph" onClick={()=>setView({x:0,y:0,z:1})}><Scan/></button></div>
 </div>
}

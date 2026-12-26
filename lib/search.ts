import {type Memory,type Group,monthsAgo,stamp} from './memory'
export type Passage={id:string;m:Memory;ref:string;body:string;index:number;group:string}
export type Match=Passage&{score:number}
export function chunks(m:Memory,group=""):Passage[]{
  const blocks=m.pages?.length?m.pages:m.content.split(/\n\s*\n/).filter(p=>p.trim())
  return (blocks.length?blocks:[m.url||m.title]).flatMap((block,k)=>{
    const sections=block.trim().match(/[\s\S]{1,550}(?:\s|$)|[\s\S]{1,550}/g)||[""]
    return sections.map((body,j)=>{
      const ref=(m.pages?"Page "+(k+1):m.kind==="Bookmark"?"Bookmark "+(k+1):m.kind==="Screenshot"?"Image text "+(k+1):"Paragraph "+(k+1))+(sections.length>1?" · "+(j+1):"")
      return {m,id:m.id+"-"+k+"-"+j,ref,index:k,body:body.trim(),group}
    })
  })
}
export const allPassages=(memories:Memory[],groups:Group[])=>{
 const names=new Map(groups.map(g=>[g.id,g.name]))
 return memories.flatMap(m=>chunks(m,names.get(m.group)))
}
const ignored=new Set("a the is be for an that to about i from tell me learned learn my do did in what when this was are of for how why remember saved notes and have any on show can you with explain am please find where all which were work wrote read say had it".split(" "))
function terms(s:string){return s.normalize("NFKD").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(t=>!ignored.has(t))||[]}
export function parseQuery(q:string,now=new Date()){
  let since="",until="",period=""
  const range=(a:Date,b:Date,title:string)=>{since=stamp(a);until=stamp(b);period=title;return " "}
  const text=q.toLowerCase().replace(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|last|this|a)\s+(day|month|week|year)s?(?:\s+ago)?\b/g,(full,n,u)=>{
    const num=Number(n)||({a:1,this:0,last:1} as Record<string,number>)[n]||"zero one two three four five six seven eight nine ten eleven twelve".split(" ").indexOf(n)
    const end=new Date(now)
    if(u==="month"){
      const d=monthsAgo(num,now)
      return range(new Date(d.getFullYear(),d.getMonth(),1),new Date(d.getFullYear(),d.getMonth()+1,0),d.toLocaleDateString("en-US",{month:"long",year:"numeric"}))
    }
    if(u==="year")return range(new Date(now.getFullYear()-num,0,1),new Date(now.getFullYear()-num,11,31),String(now.getFullYear()-num))
    end.setDate(end.getDate()-num*(u==="week"?7:1))
    const stop=new Date(end)
    if(u==="week")stop.setDate(stop.getDate()+6)
    return range(end,stop,full)
  }).replace(/\b(january|february|march|april|may|june|july|august|september|october|november|december)(?: (\d{4}))?\b/g,(full,m,y)=>{
    const k=new Date(m+" 1, 2000").getMonth()
    const year=Number(y)||now.getFullYear()-(k>now.getMonth()?1:0)
    return range(new Date(year,k,1),new Date(year,k+1,0),new Date(year,k,1).toLocaleDateString("en-US",{month:"long",year:"numeric"}))
  }).replace(/\b(today|yesterday)\b/g,(word)=>{
    const d=new Date(now);if(word==="yesterday")d.setDate(d.getDate()-1)
    return range(d,d,word)
  }).replace(/\bml\b/g,'machine learning').trim()
  return {since,until,period,words:terms(text),text}
}
export function rank(passages:Passage[],q:string,scores:Record<string,number>={}){
  const {words,since,until}=parseQuery(q)
  const hits:Match[]=[]
  const phrase=words.join(" ")
  for(const p of passages){
    if(since&&(p.m.date<since||p.m.date>until))continue
    const title=p.m.title.toLowerCase(),group=p.group.toLowerCase()
    const fields=[title,group,p.m.tags.join(" ").toLowerCase(),p.body.toLowerCase(),p.m.url?.toLowerCase()||""]
    const tokens=fields.map(s=>new Set(terms(s)))
    let lexical=0,matched=0
    for(const word of words){
      let weight=0
      fields.forEach((field,i)=>{
        const match=tokens[i].has(word)?1:word.length>2&&field.includes(word)?0.45:0
        weight=Math.max(weight,[1.3,.95,1,.86,.7][i]*match)
      })
      if(weight)matched++
      lexical+=weight/words.length
    }
    const semantic=scores[p.id]||0
    const exact=!!phrase&&fields.some(t=>t.includes(phrase))
    if(words.length&&!exact&&semantic<.355&&(!matched||matched/words.length<.4))continue
    if(!words.length&&!since&&q.trim())continue
    const score=lexical+semantic*1.65+(exact?.48:0)+(phrase&&title===phrase?.75:0)+(phrase&&group===phrase?.7:0)
    hits.push({...p,score})
  }
  const unique=new Map<string,Match>()
  for(const hit of hits.sort((a,b)=>b.score-a.score||b.m.date.localeCompare(a.m.date)))if(!unique.has(hit.m.id))unique.set(hit.m.id,hit)
  return [...unique.values()]
}
export type Conflict={key:string;a:Passage;b:Passage;left:string;right:string;subject:string}
export function conflicts(passages:Passage[]){
  const seen=new Map<string,{p:Passage;sentence:string;value:string}>()
  const result:Conflict[]=[]
  for(const p of passages){
    for(const raw of p.body.split(/(?<=[.!?])\s+|\n+/)){
      const sentence=raw.trim().replace(/^[-•*]\s*/,"")
      const match=sentence.match(/^(.{2,90}?)\s*(?:\b(is|are|was|were|has|have|will|can|should|must|does|do)\b|[:=])\s+(.+?)\.?$/i)
      if(!match)continue
      const [,subject,verb,tail]=match
      const value=tail.toLowerCase().replace(/\s+/g," ").trim()
      const numeric=/^[+-]?\d[\d,.]*(?:\s*(?:%|[a-z]{1,12}))?$/i.test(value)
      const binary=/^(yes|no|true|false|enabled|disabled|on|off|allowed|forbidden|optional|required)$/i.test(value)
      const key=subject.toLowerCase().replace(/^(the|a|an) /,"").trim()+"|"+(verb||"is").toLowerCase()+"|"+(numeric?"#":binary?"?":value.replace(/^not /,""))
      const last=seen.get(key)
      if(last&&last.p.m.id!==p.m.id&&value!==last.value){
        result.push({key:[last.p.id,p.id,last.value,value].join("/"),a:last.p,b:p,left:last.sentence,right:sentence,subject})
      }
      seen.set(key,{p,sentence,value})
    }
  }
  return result
}
export function suggestedTags(title:string,body:string){
  const freq=new Map<string,number>()
  for(const t of terms(title+" "+body.slice(0,10000)))if(t.length>3&&!/^(there|their|then|they|than|will|into|just|also|only|each|more|these|using|your|over|through|been|some|first|would|before|should|after|other|most|such)$/.test(t))freq.set(t,(freq.get(t)||0)+1)
  return [...freq.keys()].sort((a,b)=>freq.get(b)!-freq.get(a)!).slice(0,4).map(t=>t[0].toUpperCase()+t.slice(1))
}

export type Kind="Note"|"Bookmark"|"PDF"|"Screenshot"
export interface Memory{
  id:string; title:string; content:string; kind:Kind; group:string; tags:string[]; date:string; favorite?:boolean; url?:string; file?:Blob; preview?:Blob; width?:number; height?:number; fileName?:string; pages?:string[]
}
export interface Group{id:string;name:string;color:string}
export interface Library{memories:Memory[];groups:Group[];dismissed:string[]}
export const palette=["#ff794a","#65abff","#fd85ac","#4fd8b0","#ffb861","#71dafa","#dca2f8","#e8e479"]
export function stamp(d:Date){return [d.getFullYear(),(d.getMonth()+1).toString().padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
export function monthsAgo(n:number,d=new Date()){
  const day=d.getDate()
  const date=new Date(d.getFullYear(),d.getMonth()-n,1)
  date.setDate(Math.min(day,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()))
  return date
}
export function formatDate(date:string){return new Date(date+"T12:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}

export function blankLibrary():Library{return {memories:[],groups:[],dismissed:[]}}
export const unfiled:Group={id:"",name:"Unfiled",color:palette[0]}

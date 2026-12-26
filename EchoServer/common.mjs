import {Redis} from "ioredis"
import {readFileSync} from "node:fs"
import {trace,SpanStatusCode} from "@opentelemetry/api"
import {NodeSDK} from "@opentelemetry/sdk-node"
import {OTLPTraceExporter} from "@opentelemetry/exporter-trace-otlp-http"
export const config={
 data:process.env.DATA||"/data",mirror:process.env.MIRROR||"/mirror",web:process.env.WEB||"./web",
 origin:process.env.ORIGIN,accounts:process.env.ACCOUNTS||"/run/secrets/accounts",
 redis:process.env.REDIS_FILE?readFileSync(process.env.REDIS_FILE,"utf8").trim():process.env.REDIS_URL
}
if(!config.redis)throw Error("Redis connection missing")
export function log(event,props={}){console.log(JSON.stringify({time:new Date().toISOString(),event,...props}))}
export function connect(queue=false){
 const instance=new Redis(config.redis,queue?{maxRetriesPerRequest:null,connectTimeout:2500}:{enableOfflineQueue:false,maxRetriesPerRequest:1,commandTimeout:2200,connectTimeout:2400})
 instance.on("error",e=>log("redis_error",{code:e.code||"unavailable"}))
 return instance
}
const sdk=process.env.OTEL_EXPORTER_OTLP_ENDPOINT?new NodeSDK({traceExporter:new OTLPTraceExporter({timeoutMillis:3000})}):null
sdk?.start()
export async function instrument(task,op){
 return trace.getTracer("echo").startActiveSpan(task,async span=>{
  try{return await op(span)}
  catch(err){span.setStatus({code:SpanStatusCode.ERROR});throw err}
  finally{span.end()}
 })
}
export const shutdown=async()=>sdk?.shutdown()
export function deadline(promise,ms){
 let timer
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error("timeout"),{status:504})),ms)})]).finally(()=>clearTimeout(timer))
}
export class Breaker{
 constructor(){this.errors=0;this.until=0}
 async call(op){
  if(this.until>Date.now())throw Object.assign(Error("circuit open"),{status:503})
  try{const result=await deadline(op(),4500);this.errors=0;return result}
  catch(err){if(++this.errors>=3){this.until=Date.now()+10000;log("circuit_open")}throw err}
 }
}

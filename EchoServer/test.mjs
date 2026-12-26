import {test} from "node:test"
import assert from "node:assert/strict"
import {randomUUID,randomBytes} from "node:crypto"
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from "node:fs/promises"
import {spawn} from "node:child_process"
import {tmpdir} from "node:os"
import {createServer} from "node:net"
import {createServer as httpServer} from "node:http"
import {once} from "node:events"
import {setTimeout as delay} from "node:timers/promises"
import {account} from "./identity.mjs"
const port=async()=>{
 const s=createServer()
 await new Promise(done=>s.listen(0,"127.0.0.1",done))
 const p=s.address().port
 await new Promise(done=>s.close(done));return p
}
async function until(fn){
 for(let i=0;i<100;i++){
  try{const v=await fn();if(v)return v}catch{}
  await delay(100)
 }
 throw Error("Service timeout")
}
test("Redis-backed, shared-volume API integration",async t=>{
 const tmp=await mkdtemp(tmpdir()+"/echo-test-"),rp=await port(),api=await port(),api2=await port(),metrics=await port(),metrics2=await port()
 const spans=[]
 const collector=httpServer(async(req,res)=>{
  const parts=[]
  for await(const b of req)parts.push(b)
  if(req.url==="/v1/traces")spans.push(Buffer.concat(parts))
  res.writeHead(200,{"Content-Type":"application/json"});res.end("{}")
 })
 collector.listen(0,"127.0.0.1");await once(collector,"listening")
 t.after(()=>{collector.close();collector.closeAllConnections()})
 const processes=[]
 const logs=[]
 const pw=randomUUID()
 const env={...process.env,DATA:tmp+"/data",MIRROR:tmp+"/backup",REDIS_URL:"redis://127.0.0.1:"+rp,HOST:"127.0.0.1",PORT:String(api),ACCOUNTS:tmp+"/accounts",METRICS_PORT:String(metrics),ORIGIN:"https://test.invalid",OTEL_EXPORTER_OTLP_ENDPOINT:"http://127.0.0.1:"+collector.address().port,OTEL_BSP_SCHEDULE_DELAY:"250",OTEL_TRACES_SAMPLER:"always_on",OTEL_TRACES_SAMPLER_ARG:"",OTEL_RESOURCE_ATTRIBUTES:""}
 await writeFile(env.ACCOUNTS,(await Promise.all([account("owner","vault","owner",pw),account("reader","vault","reader",pw),account("other","another","owner",pw)])).map(a=>JSON.stringify(a)).join("\n"),{mode:0o600})
 function launch(exe,args,opts={}){
  const p=spawn(exe,args,{env:{...env,...opts}})
  p.on("error",e=>logs.push(String(e)))
  for(const pipe of [p.stdout,p.stderr])pipe.on("data",d=>logs.push(String(d)))
  processes.push(p);return p
 }
 t.after(async()=>{
  for(const p of processes.reverse()){if(p.exitCode===null)p.kill("SIGTERM")}
  await delay(350)
  for(const p of processes)if(p.exitCode===null)p.kill("SIGKILL")
  await rm(tmp,{recursive:true,force:true})
 })
 const backend="http://127.0.0.1:"+api,second="http://127.0.0.1:"+api2
 const url=(path,options={},address=backend)=>fetch(address+path,{...options,signal:AbortSignal.timeout(5000)})
 await access((env.WEB||"web")+"/index.html.br")
 const rs=launch(process.env.REDIS_BIN||"redis-server",["--bind","127.0.0.1","--port",String(rp),"--dir",tmp,"--save","","--appendonly","no"])
 launch(process.execPath,["server.mjs"])
 launch(process.execPath,["server.mjs"],{PORT:String(api2),METRICS_PORT:String(metrics2)})
 launch(process.execPath,["worker.mjs"])
 try{
 await until(async()=>logs.some(s=>s.includes("worker_ready"))&&(await url("/healthz")).ok&&(await url("/healthz",{},second)).ok)
 }catch{console.error(logs.join("").slice(-2400));throw Error("Start failure")}
 const login=async(user,password=pw)=>url("/api/login",{method:"POST",headers:{origin:env.ORIGIN,"Content-Type":"application/json"},body:JSON.stringify({user,password})})
 const auth=async user=>{
  const res=await login(user)
  assert.equal(res.status,200)
  const set=res.headers.get("set-cookie")
  assert.match(set,/^__Host-echo=.*HttpOnly; Secure; SameSite=Strict/)
  return set.split(";")[0]
 }
 let owner,reader,other
 await t.test("Brotli delivery and same-origin server control",async()=>{
  const page=await url("/",{headers:{"Accept-Encoding":"br"}})
  assert.equal(page.headers.get("content-encoding"),"br")
  assert.match(await page.text(),/name="echo-vault"/)
  assert.equal((await url("/api/backups")).status,401)
  assert.equal((await url("/api/login",{method:"POST"})).status,403)
 })
 await t.test("Argon2id verification, secure cookies and sessions shared by replicas",async()=>{
  assert.equal((await login("reader","invalid")).status,401)
  owner=await auth("owner");reader=await auth("reader");other=await auth("other")
  assert.equal((await url("/api/backups",{headers:{cookie:owner}},second)).status,200)
 })
 const upload=(cookie,key,body)=>url("/api/backups",{method:"POST",headers:{cookie,origin:env.ORIGIN,"Content-Type":"application/octet-stream","Idempotency-Key":key},body})
 const get=(cookie,path="/api/backups",s=backend)=>url(path,{headers:{cookie}},s)
 const buf=Buffer.concat([Buffer.from("ECHO2"),randomBytes(1700)]),key=randomUUID()
 let first
 await t.test("RBAC, input checks, idempotent upload and key conflict",async()=>{
  assert.equal((await upload(reader,key,buf)).status,403)
  assert.equal((await upload(owner,"",buf)).status,400)
  assert.equal((await upload(owner,key,Buffer.from("invalid"))).status,422)
  const ack=await upload(owner,key,buf)
  assert.equal(ack.status,202)
  first=(await ack.json()).id
  assert.equal((await (await upload(owner,key,buf)).json()).id,first)
  assert.equal((await upload(owner,key,Buffer.concat([buf,buf]))).status,409)
 })
 await t.test("queue, automatic mirror and tenant isolation",async()=>{
  await until(async()=>{await access(env.MIRROR+"/vault/"+first+".json");return (await get(reader,"/api/backups/"+first,second)).ok})
  assert.deepEqual(await readFile(env.MIRROR+"/vault/"+first+".echo"),buf)
  assert.deepEqual(Buffer.from(await (await get(reader,"/api/backups/"+first)).arrayBuffer()),buf)
  assert.equal((await get(other,"/api/backups/"+first)).status,404)
  assert.equal((await (await get(other)).json()).items.length,0)
 })
 await t.test("cursor pagination, page cache, invalidation and invalid bounds",async()=>{
  assert.equal((await upload(owner,randomUUID(),buf)).status,202)
  await until(async()=>(await (await get(owner)).json()).items.length===2)
  const r=await get(reader,"/api/backups?limit=1")
  const page=await r.json()
  assert.equal(page.items.length,1);assert.ok(page.next)
  assert.equal((await get(reader,"/api/backups?limit=1",second)).headers.get("x-echo-cache"),"hit")
  const next=await (await get(reader,"/api/backups?limit=1&cursor="+page.next)).json()
  assert.equal(next.items[0].id,first)
  assert.equal(next.next,null)
  assert.equal((await get(reader,"/api/backups?limit=1000")).status,400)
 })
 await t.test("cross-replica logout, metrics, redacted logs and rate limits",async()=>{
  assert.ok((await url("/api/logout",{method:"POST",headers:{cookie:owner,origin:env.ORIGIN}},second)).ok)
  assert.equal((await get(owner)).status,401)
  const data=await (await fetch("http://127.0.0.1:"+metrics+"/metrics")).text()
  assert.match(data,/echo_http_duration_seconds_bucket/)
  assert.ok(!logs.join("").includes(pw)&&!logs.join("").includes(owner))
  let status=0
  for(let i=0;i<10&&status!==429;i++)status=(await login("reader","wrong")).status
  assert.equal(status,429)
 })
 await t.test("server traces reach an OTLP collector without passwords or session cookies",async()=>{
  await until(()=>spans.some(b=>b.includes("POST login")))
  assert.ok(!spans.some(b=>b.includes(pw)||b.includes(owner)))
 })
 await t.test("backup recovery reconstructs a clean archive volume and Redis index",async()=>{
  const target=tmp+"/restored"
  const recovery=launch(process.execPath,["recover.mjs","--empty-target"],{DATA:target,REDIS_URL:env.REDIS_URL+"/1",OTEL_EXPORTER_OTLP_ENDPOINT:""})
  assert.equal((await once(recovery,"exit"))[0],0)
  assert.deepEqual(await readFile(target+"/vault/"+first+".echo"),buf)
  const p=await port()
  launch(process.execPath,["server.mjs"],{DATA:target,REDIS_URL:env.REDIS_URL+"/1",PORT:String(p),METRICS_PORT:String(await port())})
  const dest="http://127.0.0.1:"+p
  await until(async()=>(await url("/healthz",{},dest)).ok)
  const resp=await url("/api/login",{method:"POST",headers:{origin:env.ORIGIN,"Content-Type":"application/json"},body:JSON.stringify({user:"owner",password:pw})},dest)
  const logon=resp.headers.get("set-cookie").split(";")[0]
  assert.equal((await (await get(logon,"/api/backups",dest)).json()).items.length,2)
 })
 await t.test("Redis outage opens the circuit while static ECHO remains available",async()=>{
  rs.kill("SIGTERM");await delay(400)
  for(let i=0;i<4;i++)assert.equal((await get(reader)).status,503)
  assert.ok(logs.some(x=>x.includes("circuit_open")))
  assert.equal((await url("/")).status,200)
 })
})

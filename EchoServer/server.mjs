import {createServer} from "node:http"
import {createHash,randomUUID,randomBytes} from "node:crypto"
import {readFileSync,createReadStream} from "node:fs"
import {readFile,mkdir,stat,writeFile,link,unlink} from "node:fs/promises"
import {pipeline} from "node:stream/promises"
import {extname} from "node:path"
import {Queue} from "bullmq"
import {Histogram,register} from "prom-client"
import {config,connect,log,instrument,deadline,shutdown,Breaker} from "./common.mjs"
import {validName,matches} from "./identity.mjs"

const accounts=readFileSync(config.accounts,"utf8").trim().split(/\r?\n/).map(x=>JSON.parse(x))
const users=new Map(accounts.map(a=>[a.name,a]))
if(!accounts.length||users.size!==accounts.length||!accounts.every(a=>validName(a.name)&&validName(a.vault)&&a.vault!=="inbox"&&["owner","reader"].includes(a.role)&&Buffer.from(a.hash,"base64url").length===32))throw Error("Bad accounts file")
if(!config.origin?.startsWith("https://")||new URL(config.origin).origin!==config.origin)throw Error("Set the exact HTTPS origin")
const redis=connect(),queueConn=connect(true),queue=new Queue("archive",{connection:queueConn})
queue.on("error",e=>log("queue_error",{code:e.code||"queue"}))
const breaker=new Breaker(),db=fn=>breaker.call(fn)
const duration=new Histogram({name:"echo_http_duration_seconds",help:"ECHO request duration",labelNames:["route","status"],buckets:[.005,.01,.025,.05,.1,.25,.5,1,2,5,10,20,45]})
const telemetry=createServer(async(req,res)=>{
 if(req.url!=="/metrics"){res.writeHead(404).end();return}
 res.setHeader("Content-Type",register.contentType);res.end(await register.metrics())
})
const sha=payload=>createHash("sha256").update(payload).digest("hex")
const fail=status=>{throw Object.assign(new Error("Request rejected"),{status})}
const cookie=(token,age)=>"__Host-echo="+token+"; Path=/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Strict"
async function rate(key,max){
 const n=await db(()=>redis.eval("local c=redis.call('incr',KEYS[1]); if c==1 then redis.call('expire',KEYS[1],60) end; return c",1,"rate:"+key))
 if(n>max)fail(429)
}
async function body(req,limit){
 if(Number(req.headers["content-length"])>limit)fail(413)
 const chunks=[]
 let n=0
 for await(const chunk of req){n+=chunk.length;if(n>limit)fail(413);chunks.push(chunk)}
 return Buffer.concat(chunks)
}
const types={".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",".wasm":"application/wasm",".svg":"image/svg+xml",".png":"image/png",".html":"text/html; charset=utf-8",".txt":"text/plain"}
async function send(req,res,path,mime){
 const compressed=!!req.headers["accept-encoding"]?.split(",").some(v=>/^br(?:\s*;\s*q=(?!0(?:\.0*)?$)[01](?:\.\d+)?)?$/i.test(v.trim()))
 if(compressed&&await stat(path+".br").catch(()=>false)){path+=".br";res.setHeader("Content-Encoding","br")}
 const file=await stat(path).catch(()=>null)
 if(!file?.isFile())fail(404)
 res.writeHead(200,{"Content-Type":mime,"Content-Length":file.size,Vary:"Accept-Encoding"})
 if(req.method==="HEAD")return res.end()
 return pipeline(createReadStream(path),res)
}
let hashing=0,uploads=0
const serve=async(req,res,url,route)=>{
 const method=req.method,write=method==="POST"
 const json=(data,status=200)=>{if(!res.writableEnded&&!res.destroyed){res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data))}}
 if(route==="health"){await db(()=>redis.ping());return json({ok:true})}
 if(route==="web"){
  if(!["GET","HEAD"].includes(method))fail(405)
  const path=url.pathname==="/" ? "/index.html" : url.pathname
  if(!/^\/(?:index\.html|echo\.svg|(?:touch|icon192|icon512|mask512)\.png|manifest\.webmanifest|sw\.js|toolkit\.json|engine\/[a-zA-Z0-9_./-]+)$/.test(path)||path.includes("..")||path.endsWith(".br"))fail(404)
  res.setHeader("Cache-Control",path.startsWith("/engine/")?"public,max-age=3600":"no-cache")
  return send(req,res,config.web+path,types[extname(path)]||"application/octet-stream")
 }
 if(write&&req.headers.origin!==config.origin)fail(403)
 if(!write&&method!=="GET")fail(405)
 const peer=process.env.TRUST_EDGE==="yes"?req.headers["x-real-ip"]||req.socket.remoteAddress:req.socket.remoteAddress
 await rate("ip:"+sha(String(peer)),120)
 const token=/(?:^|;\s*)__Host-echo=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||"")?.[1]
 if(route==="login"&&write){
  await rate("auth:"+sha(String(peer)),10)
  if(req.headers["content-type"]!=="application/json")fail(415)
  let credentials
  const raw=await body(req,2048)
  try{credentials=JSON.parse(raw)}catch{fail(400)}
  const {user,password}=credentials||{}
  if(!validName(user)||typeof password!=="string"||password.length>256)fail(401)
  await rate("user:"+sha(user),8)
  if(hashing>=3)fail(429)
  const row=users.get(user)
  hashing++
  let ok
  try{ok=await matches(row||accounts[0],password)}finally{hashing--}
  if(!ok||!row)fail(401)
  const sid=randomBytes(32).toString("hex")
  await db(()=>redis.set("sid:"+sha(sid),JSON.stringify({user,version:sha(JSON.stringify(row))}),"EX",28800))
  res.setHeader("Set-Cookie",cookie(sid,28800))
  return json({role:row.role})
 }
 if(!token)fail(401)
 const sid="sid:"+sha(token)
 if(route==="logout"&&write){
  await db(()=>redis.del(sid))
  res.setHeader("Set-Cookie",cookie("",0))
  return json({ok:true})
 }
 const auth=JSON.parse(await db(()=>redis.get(sid))||"null")
 const account=users.get(auth?.user)
 if(!account||auth.version!==sha(JSON.stringify(account)))fail(401)
 const {vault,role}=account
 if(route==="file"&&!write){
   const id=url.pathname.split("/").pop()
   if(!await db(()=>redis.hexists("files:"+vault,id)))fail(404)
   res.setHeader("Content-Disposition",'attachment; filename="ECHO.echo"')
   return send(req,res,config.data+"/"+vault+"/"+id+".echo","application/octet-stream")
 }
 if(route!=="backups")fail(404)
 if(!write){
   const limit=Number(url.searchParams.get("limit")??10)
   const cursor=url.searchParams.get("cursor")||""
   if(!Number.isInteger(limit)||limit<1||limit>40||(cursor&&!/^\d{1,16}$/.test(cursor)))fail(400)
   const seq=await db(()=>redis.get("seq:"+vault))||"0"
   const key=["page",vault,seq,cursor,limit].join(":")
   const cached=await db(()=>redis.get(key))
   if(cached){res.setHeader("X-Echo-Cache","hit");return json(JSON.parse(cached))}
   const page=await db(()=>redis.zrevrangebyscore("list:"+vault,cursor?"("+cursor:"+inf","-inf","WITHSCORES","LIMIT",0,limit+1))
   const items=[]
   for(let i=0;i<Math.min(page.length,limit*2);i+=2)items.push(JSON.parse(page[i]))
   const result={items,next:page.length>2*limit?page[limit*2-1]:null}
   await db(()=>redis.set(key,JSON.stringify(result),"EX",45))
   res.setHeader("X-Echo-Cache","miss")
   return json(result)
 }
 if(role!=="owner")fail(403)
 await rate("upload:"+vault,10)
 if(req.headers["content-type"]!=="application/octet-stream")fail(415)
 const key=req.headers["idempotency-key"]
 if(!/^[a-zA-Z0-9_-]{15,96}$/.test(key||""))fail(400)
 if(uploads>=2)fail(429)
 uploads++
 try{
 const bytes=await body(req,60*1024*1024)
 if(bytes.length<50||bytes.subarray(0,5).toString()!=="ECHO2")fail(422)
 const id=sha(vault+"|"+key)
 const fingerprint=sha(bytes)
 const previous=await db(()=>redis.set("key:"+id,fingerprint,"NX","GET"))
 if(previous&&previous!==fingerprint)fail(409)
 if(await db(()=>redis.hexists("files:"+vault,id)))return json({id},202)
 const temp=config.data+"/inbox/"+randomUUID()
 await writeFile(temp,bytes,{mode:0o600,flag:"wx"})
 try{await link(temp,config.data+"/inbox/"+id)}catch(e){if(e.code!=="EEXIST")throw e}
 finally{await unlink(temp)}
 await db(()=>queue.add("publish",{id,vault,date:new Date().toISOString()},{jobId:id,attempts:5,backoff:{type:"exponential",delay:1000},removeOnComplete:500,removeOnFail:true}))
 return json({id},202)
 }finally{uploads--}
}
const server=createServer({headersTimeout:7000,requestTimeout:40000,keepAliveTimeout:5000},async(req,res)=>{
 const start=performance.now(),requestId=randomUUID()
 let url
 try{url=new URL(req.url,"https://echo.invalid")}catch{return res.writeHead(400).end()}
 const path=url.pathname
 const route=path==="/healthz"?"health":!path.startsWith("/api/")?"web":/^\/api\/backups\/[0-9a-f]{64}$/.test(path)?"file":["/api/backups","/api/login","/api/logout"].includes(path)?path.slice(5):"unknown"
 res.setHeader("X-Request-ID",requestId);res.setHeader("Cache-Control","no-store")
 res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer")
 res.setHeader("Content-Security-Policy","frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self' blob: data:")
 await instrument(req.method+" "+route,async span=>{
  span.setAttribute("http.route",route)
  try{await deadline(serve(req,res,url,route),43000)}
  catch(e){
   if(!res.headersSent&&!res.destroyed){
    const code=e.status||503
    if(code===429)res.setHeader("Retry-After","60")
    res.writeHead(code,{"Content-Type":"application/json"});res.end(JSON.stringify({error:code,requestId}))
   }else if(!res.writableEnded)res.destroy()
   if(!e.status)log("dependency_failure",{requestId,code:e.code||"unavailable"})
  }finally{
   const ms=performance.now()-start
   span.setAttribute("http.response.status_code",res.statusCode)
   if(res.statusCode>=500)span.setStatus({code:2})
   duration.observe({route,status:String(res.statusCode)},ms/1000)
   log("http",{requestId,traceId:span.spanContext().traceId,route,status:res.statusCode,ms:Math.round(ms*10)/10})
  }
 })
})
await mkdir(config.data+"/inbox",{recursive:true,mode:0o700})
server.listen(Number(process.env.PORT||8080),process.env.HOST||"0.0.0.0",()=>log("api_listening"))
telemetry.listen(Number(process.env.METRICS_PORT||9464),process.env.HOST||"0.0.0.0")
process.once("SIGTERM",async()=>{
 telemetry.close()
 await new Promise(resolve=>server.close(resolve))
 await deadline(queue.close(),3000).catch(()=>{})
 redis.disconnect();queueConn.disconnect();await shutdown();process.exit()
})

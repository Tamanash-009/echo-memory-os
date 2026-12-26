import {Worker,Queue} from "bullmq"
import {mkdir,copyFile,rename,readFile,readdir,writeFile} from "node:fs/promises"
import {randomUUID} from "node:crypto"
import {config,connect,instrument,log,shutdown} from "./common.mjs"
import {validName} from "./identity.mjs"
const connection=connect(true)
const queue=new Queue("archive",{connection})
const {data,mirror}=config
async function duplicate(vault,id){
 const dest=mirror+"/"+vault
 await mkdir(dest,{recursive:true,mode:0o700})
 const tmp=dest+"/"+randomUUID()+".part"
 await copyFile(data+"/"+vault+"/"+id+".echo",tmp)
 await rename(tmp,dest+"/"+id+".echo")
}
const publish=`
 local seq = redis.call("INCR",KEYS[1])
 if redis.call("HEXISTS",KEYS[2],ARGV[1])==0 then
  redis.call("HSET",KEYS[2],ARGV[1],ARGV[2])
  redis.call("ZADD",KEYS[3],seq,ARGV[2])
 end
 return seq`
async function archive({vault,id,date}){
 if(!validName(vault)||!/^\w{64}$/.test(id))throw Error("invalid job")
 const dest=data+"/"+vault
 await mkdir(dest,{recursive:true,mode:0o700})
 const stage=data+"/inbox/"+id
 const target=dest+"/"+id+".echo"
 try{await rename(stage,target)}catch(e){if(e.code!=="ENOENT")throw e}
 await duplicate(vault,id)
 const row=JSON.stringify({id,date})
 await writeFile(dest+"/"+id+".json",row,{mode:0o600})
 await writeFile(mirror+"/"+vault+"/"+id+".json",row,{mode:0o600})
 await connection.eval(publish,3,"seq:"+vault,"files:"+vault,"list:"+vault,id,row)
 log("archived",{id:id.slice(0,10)})
}
async function mirrorAll(){
 for(const v of await readdir(data,{withFileTypes:true})){
  if(!v.isDirectory()||!validName(v.name)||v.name==="inbox")continue
  for(const file of await readdir(data+"/"+v.name)){
   if(!/^[a-f0-9]{64}\.json$/.test(file))continue
   const row=JSON.parse(await readFile(data+"/"+v.name+"/"+file,"utf8"))
   await duplicate(v.name,row.id)
   await copyFile(data+"/"+v.name+"/"+file,mirror+"/"+v.name+"/"+file)
  }
 }
 log("daily_mirror_complete")
}
await mkdir(data+"/inbox",{recursive:true,mode:0o700})
const worker=new Worker("archive",job=>instrument("archive."+job.name,()=>job.name==="mirror"?mirrorAll():archive(job.data)),{connection,concurrency:2})
worker.on("failed",(job,e)=>log("job_failed",{job:job?.id,code:e.code||"worker"}))
worker.on("error",e=>log("worker_error",{code:e.code||"unavailable"}))
await queue.upsertJobScheduler("daily",{pattern:"0 2 * * *",tz:"UTC"},{name:"mirror",opts:{attempts:3,backoff:{type:"exponential",delay:60000},removeOnComplete:10,removeOnFail:30}})
const beat=async()=>{try{await connection.ping();if(worker.isRunning())await writeFile("/tmp/beat",String(Date.now()))}catch{log("heartbeat_failure")}}
await beat()
setInterval(beat,15000).unref()
log("worker_ready")
process.once("SIGTERM",async()=>{await worker.close();await queue.close();connection.disconnect();await shutdown();process.exit()})

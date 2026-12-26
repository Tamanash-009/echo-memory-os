import {readdir,readFile,mkdir,copyFile} from "node:fs/promises"
import {constants} from "node:fs"
import {config,connect,log} from "./common.mjs"
import {validName} from "./identity.mjs"
import {createHash} from "node:crypto"
import {once} from "node:events"
if(process.argv[2]!=="--empty-target")throw Error("Use a new Redis instance and new data volume. Run with --empty-target.")
await mkdir(config.data,{recursive:true})
if((await readdir(config.data)).length)throw Error("Data volume must be empty")
const redis=connect()
await once(redis,"ready")
if(await redis.dbsize())throw Error("Redis must be empty")
for(const v of await readdir(config.mirror,{withFileTypes:true})){
 if(!v.isDirectory()||!validName(v.name)||v.name==="inbox")continue
 const src=config.mirror+"/"+v.name,dest=config.data+"/"+v.name
 await mkdir(dest,{mode:0o700})
 const rows=[]
 for(const name of await readdir(src)){
  if(!/^[0-9a-f]{64}\.json$/.test(name))continue
  const row=JSON.parse(await readFile(src+"/"+name,"utf8"))
  if(row.id+".json"!==name||!Number.isFinite(Date.parse(row.date)))throw Error("Bad archive metadata")
  rows.push(row)
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date))
 for(const {id,date} of rows){
   const file=id+".echo"
   const bin=await readFile(src+"/"+file)
   if(bin.subarray(0,5).toString()!=="ECHO2")throw Error("Bad archive")
   await copyFile(src+"/"+file,dest+"/"+file,constants.COPYFILE_EXCL)
   await copyFile(src+"/"+id+".json",dest+"/"+id+".json",constants.COPYFILE_EXCL)
   const record=JSON.stringify({id,date})
   const seq=await redis.incr("seq:"+v.name)
   const results=await redis.multi().hset("files:"+v.name,id,record).zadd("list:"+v.name,seq,record).set("key:"+id,createHash("sha256").update(bin).digest("hex")).exec()
   if(results.some(([error])=>error))throw Error("Index restoration failed")
 }
 log("recovered",{count:rows.length})
}
redis.disconnect()

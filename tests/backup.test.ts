import test from "node:test"
import assert from "node:assert/strict"
import {pack,unpack} from "../lib/backup"
import {blankLibrary} from "../lib/memory"
test("encrypted backup preserves attachments, tags and source bytes across devices",async()=>{
 const library=blankLibrary()
 library.memories.push({id:crypto.randomUUID(),title:"Backup fixture",kind:"Screenshot",group:"",tags:["test"],date:"2026-09-12",file:new Blob(["sample"]),preview:new Blob(["webp"]),content:"stored locally"})
 const pass=crypto.randomUUID()
 const data=await pack(library,pass)
 assert.ok(!(await data.text()).includes("stored locally"))
 const copy=await unpack(data,pass)
 assert.deepEqual(copy.memories[0].tags,["test"])
 assert.equal(await copy.memories[0].file?.text(),"sample")
 assert.equal(await copy.memories[0].preview?.text(),"webp")
 await assert.rejects(unpack(data,crypto.randomUUID()))
})
test("a non-web bookmark cannot be restored",async()=>{
 const lib=blankLibrary(),secret=crypto.randomUUID()
 lib.memories.push({kind:"Bookmark",url:"file:///test",id:crypto.randomUUID(),content:"",tags:[],title:"Fixture",group:"",date:"2026-09-01"})
 await assert.rejects(unpack(await pack(lib,secret),secret))
})

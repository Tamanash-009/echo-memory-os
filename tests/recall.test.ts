import {test} from "node:test"
import assert from "node:assert/strict"
import {blankLibrary,stamp,monthsAgo,type Memory} from "../lib/memory"
import {allPassages,rank,conflicts,parseQuery,chunks} from "../lib/search"
const lib=blankLibrary()
test("new libraries are empty",()=>{
 const lib=blankLibrary()
 assert.equal(lib.groups.length+lib.memories.length+lib.dismissed.length,0)
})
const fixture:Memory={title:"Machine learning",kind:"Note",content:"Machine learning uses data.\n\nI trained a model on handwritten digits.",tags:["Machine learning"],group:"",date:stamp(monthsAgo(3)),id:"example"}
lib.memories.push(fixture,{...fixture,date:stamp(new Date()),id:"recent"})

const ps=allPassages(lib.memories,lib.groups)
test("date filtering excludes recent lab entries",()=>{
 const list=rank(ps,"What did I learn about machine learning three months ago?")
 assert.deepEqual(list.map(v=>v.m.id),["example"])
 for(const p of list)assert.equal(p.m.date.slice(0,7),stamp(monthsAgo(3)).slice(0,7))
})
test("dates handle month boundaries",()=>{
 const {since,until}=parseQuery("ML 3 months ago",new Date(2024,4,31))
 assert.deepEqual([since,until],["2024-02-01","2024-02-29"])
})
test("sample conflicts and new opposing statements",()=>{
 assert.equal(conflicts(ps).length,0)
 const example=lib.memories[0]
 const docs=[{...example,id:"first",content:"The meetup is online."},{...example,id:"second",content:"The meetup is not online."}]
 assert.equal(conflicts(allPassages(docs,lib.groups)).length,1)
})
test("source references retain the PDF page and paragraph",()=>{
 const doc={...lib.memories[0],pages:["Chapter one","Tea comes from leaves."]}
 const hit=rank(chunks(doc),"tea leaves")[0]
 assert.equal(hit.ref,"Page 2")
 assert.equal(hit.body,"Tea comes from leaves.")
 assert.equal(rank(ps,"handwritten digits")[0].ref,"Paragraph 2")
})
test("a semantic-only match works without keyword overlap",()=>{
 const ps2=chunks({...lib.memories[0],content:"The cat sat on the mat."})
 assert.equal(rank(ps2,"feline",{[ps2[0].id]:.57}).length,1)
 assert.equal(rank(ps2,"unrelated").length,0)
})

// One worker per tab. IndexedDB remains the source of truth. Rebuild only the
// disposable in-memory pgvector index when the tab opens or a passage changes.
type Input={id:string;text:string}
const load=(name:string)=>import(name)
const base=new URL('.',import.meta.url).href
let vocab:Record<string,number>
function wordPiece(text:string) {
  const result=[101]
  const words=text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)||[]
  for(const word of words){
    let offset=0
    const parts:number[]=[]
    while(offset<word.length){
      let end=Math.min(word.length,offset+100)
      while(end>offset){
        const key=(offset?"##":"")+word.slice(offset,end)
        if(Object.hasOwn(vocab,key)){parts.push(vocab[key]);break}
        end--
      }
      if(end===offset){parts.splice(0,parts.length,100);break}
      offset=end
    }
    result.push(...parts)
    if(result.length>=127) break
  }
  return [...result.slice(0,127),102]
}
async function initialize(){
  const [ort,{PGlite},{vector},lexicon]=await Promise.all([
    load('./ort.wasm.min.mjs'),load('./pg/index.js'),load('./pg/vector/index.js'),fetch(base+"vocab.json").then(r=>r.json())
  ])
  vocab=lexicon
  ort.env.wasm.numThreads=1
  ort.env.wasm.wasmPaths=base
  const [db,model]=await Promise.all([PGlite.create({extensions:{vector}}),ort.InferenceSession.create(base+"minilm.onnx",{executionProviders:["wasm"]})])
  await db.exec('CREATE EXTENSION vector; CREATE TABLE passages (id TEXT PRIMARY KEY, embedding vector(384))')
  async function vectorize(text:string){
    const tokens=wordPiece(text)
    const tensor=(v:number[])=>new ort.Tensor("int64",BigInt64Array.from(v.map(BigInt)),[1,v.length])
    const out=await model.run({input_ids:tensor(tokens),attention_mask:tensor(tokens.map(()=>1)),token_type_ids:tensor(tokens.map(()=>0))})
    const data=out[model.outputNames[0]].data
    const vec=Array(384).fill(0)
    for(let j=0;j<data.length;j++)vec[j%384]+=data[j]/tokens.length
    return JSON.stringify(vec)
  }
  return {db,vectorize}
}
let state:ReturnType<typeof initialize>|undefined
let rev=0
const saved=new Map<string,string>()
let chain=Promise.resolve()
self.onmessage=({data})=>{
  const version=data.inputs?++rev:rev
  chain=chain.then(()=>run(data,version))
}
async function run(data:any,version:number){
  if(version!==rev)return
  try{
    const {db,vectorize}=await(state??=initialize())
    if(data.inputs){
      const entries:Input[]=data.inputs
      const ids=new Set(entries.map(x=>x.id))
      const obsolete=[...saved.keys()].filter(id=>!ids.has(id))
      if(obsolete.length){
        await db.query("DELETE FROM passages WHERE id=ANY($1::text[])",[obsolete])
        obsolete.forEach(id=>saved.delete(id))
      }
      const changed=entries.filter(x=>saved.get(x.id)!==x.text)
      for(let i=0;i<changed.length;i+=32){
        const batch=changed.slice(i,i+32)
        const args:string[]=[]
        for(const row of batch){
          if(version!==rev)return
          args.push(row.id,await vectorize(row.text))
        }
        if(version!==rev)return
        const slots=batch.map((_,k)=>"($"+(2*k+1)+",$"+(2*k+2)+")").join(",")
        await db.query("INSERT INTO passages VALUES "+slots+" ON CONFLICT(id) DO UPDATE SET embedding=excluded.embedding",args)
        for(const row of batch)saved.set(row.id,row.text)
      }
      if(version===rev)self.postMessage({type:"ready"})
    }else{
      const vec=await vectorize(data.query)
      const {rows}=await db.query("SELECT id, 1 - (embedding <=> $1) AS score FROM passages ORDER BY embedding <=> $1 LIMIT 300",[vec])
      self.postMessage({type:"result",serial:data.serial,rows})
    }
  }catch(error){console.error('ECHO vector indexing',error); self.postMessage({type:"failed"})}
}
export {}

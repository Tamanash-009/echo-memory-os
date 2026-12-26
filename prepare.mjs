import {build} from 'esbuild'
import {cpSync, mkdirSync, readdirSync,readFileSync,writeFileSync} from 'node:fs'
const dir='public/engine/'
mkdirSync(dir,{recursive:true})
const copy=(a,b)=>cpSync('node_modules/'+a,dir+b,{recursive:true})
const pg='@electric-sql/pglite/dist/'
for(const f of readdirSync('node_modules/'+pg))if(f.endsWith('.js')||['pglite.wasm','pglite.data','vector.tar.gz'].includes(f))copy(pg+f,'pg/'+f)
copy(pg+'vector/index.js','pg/vector/index.js')
const model='@ryanstark24/sfgraph-models/'
const weights=model+'data/Xenova/all-MiniLM-L6-v2/'
copy(weights+'onnx/model_quantized.onnx','minilm.onnx')
copy(model+'THIRD_PARTY_LICENSES/all-MiniLM-L6-v2/LICENSE','minilm-license.txt')
writeFileSync(dir+'vocab.json',JSON.stringify(JSON.parse(readFileSync('node_modules/'+weights+'tokenizer.json')).model.vocab))
for (const f of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs'])copy('onnxruntime-web/dist/'+f,f)
for (const f of ['pdf.min.mjs','pdf.worker.min.mjs'])copy('pdfjs-dist/build/'+f,f)
for (const f of ['standard_fonts','wasm','cmaps'])copy('pdfjs-dist/'+f,f)
for (const f of ['tesseract.esm.min.js','worker.min.js','worker.min.js.LICENSE.txt'])copy('tesseract.js/dist/'+f,f)
copy('tesseract.js-core/tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm.js')
copy('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','eng.traineddata.gz')
for(const name of ['pdfjs-dist','@electric-sql/pglite','tesseract.js-core','tesseract.js','onnxruntime-web','@fontsource-variable/inter'])try{copy(name+'/LICENSE',name.split('/').at(-1)+'-LICENSE.txt')}catch{}
await build({entryPoints:['lib/indexer.ts'],outfile:dir+'indexer.js',bundle:true,platform:"browser",format:'esm',target:'es2022'})

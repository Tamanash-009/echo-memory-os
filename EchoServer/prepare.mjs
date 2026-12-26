import {readFile,writeFile,cp,readdir,stat} from "node:fs/promises"
import {brotliCompress,constants} from "node:zlib"
import {promisify} from "node:util"
const root=process.env.WEB||"./web"
const source=process.argv[2]||"../EchoAndroid/app/src/main/assets/echo"
await cp(source,root,{recursive:true})
await cp("sw.js",root+"/sw.js")
const index=root+"/index.html"
const html=(await readFile(index,"utf8")).replace("<head>",'<head><meta name="echo-vault" content="enabled">')
if(!html.includes('name="echo-vault"'))throw Error("Missing server settings switch")
await writeFile(index,html)
for(const name of await readdir(root,{recursive:true})){
 if(!/\.(m?js|json|html|wasm|svg|onnx|data|webmanifest)$/.test(name))continue
 const file=root+"/"+name
 if((await stat(file)).size<512)continue
 const plain=await readFile(file)
 const packed=await promisify(brotliCompress)(plain,{params:{[constants.BROTLI_PARAM_QUALITY]:4}})
 if(packed.length<plain.length*.96)await writeFile(file+".br",packed)
}

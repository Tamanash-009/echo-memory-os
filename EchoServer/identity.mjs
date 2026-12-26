import {argon2,randomBytes,timingSafeEqual} from "node:crypto"
import {promisify} from "node:util"
import {pathToFileURL} from "node:url"
export const validName=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9_-]{1,47}$/.test(x)
const derive=(password,salt)=>promisify(argon2)("argon2id",{message:Buffer.from(password),nonce:Buffer.from(salt,"base64url"),passes:3,memory:65536,parallelism:1,tagLength:32})
export async function account(name,vault,role,password){
 if(!validName(name)||!validName(vault)||!["owner","reader"].includes(role)||typeof password!=="string"||password.length<14||password.length>256)throw Error("Invalid account parameters or password length")
 const salt=randomBytes(16).toString("base64url")
 return {name,vault,role,salt,hash:(await derive(password,salt)).toString("base64url")}
}
export async function matches(row,password){
 return timingSafeEqual(await derive(password,row.salt),Buffer.from(row.hash,"base64url"))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.stdin.isTTY)throw Error("Pipe a password from a secure prompt")
 let input=""
 for await(const c of process.stdin)input+=c
 console.log(JSON.stringify(await account(...process.argv.slice(2,5),input.replace(/[\r\n]+$/,""))))
}

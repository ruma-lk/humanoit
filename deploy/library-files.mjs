import {webObjects} from '../services/feature-objects.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {mkdir,readFile,writeFile,rename,rm,realpath} from 'node:fs/promises'
import {join,resolve} from 'node:path'
const digest=data=>createHash('sha256').update(data).digest('hex')
export async function libraryFiles(root,source){
  const base=new URL(source)
  if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Invalid library source')
  if(!base.pathname.endsWith('/'))base.pathname+='/'
  await mkdir(root,{recursive:true})
  if(await realpath(root)!==resolve(root))throw Error('Linked library root')
  const pending=new Map()
  async function load(pin){
    const file=join(root,pin.sha256)
    try{
      if(await realpath(file)!==file)throw Error('Linked library object')
      const data=await readFile(file)
      if(data.length===pin.bytes&&digest(data)===pin.sha256)return data
    }catch(e){if(e.code!=='ENOENT')throw e}
    const r=await fetch(new URL(pin.sha256,base),{redirect:'error',signal:AbortSignal.timeout(120000)})
    if(!r.ok||!r.body)throw Error('Library upstream HTTP '+r.status)
    const chunks=[];let size=0
    for await(const chunk of r.body){size+=chunk.length;if(size>pin.bytes)throw Error('Library size exceeded');chunks.push(chunk)}
    const data=Buffer.concat(chunks)
    if(size!==pin.bytes||digest(data)!==pin.sha256)throw Error('Library integrity mismatch')
    const temp=file+'.'+randomUUID()+'.tmp'
    try{await writeFile(temp,data,{flag:'wx'});await rename(temp,file)}finally{await rm(temp,{force:true})}
    return data
  }
  return (key,method)=>{
    const pin=webObjects.get(key)
    if(!pin)return
    if(!pending.has(key))pending.set(key,load(pin).finally(()=>pending.delete(key)))
    return {bytes:pin.bytes,response:pending.get(key).then(data=>new Response(method==='HEAD'?null:data,{headers:{'content-length':String(pin.bytes)}}))}
  }
}

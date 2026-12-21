import {createHash,randomUUID} from 'node:crypto'
import {readFile,writeFile,rename,rm,mkdir,realpath} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {characterHost} from './character.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
async function fetchBytes(url,limit){
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(120000)})
  if(!r.ok||!r.body)throw Error('Runtime download HTTP '+r.status)
  const chunks=[];let size=0
  for await(const chunk of r.body){
    size+=chunk.length
    if(size>limit)throw Error('Runtime download exceeds size limit')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function atomic(path,data){
  const temp=path+'.'+randomUUID()+'.tmp'
  try{await writeFile(temp,data,{flag:'wx',mode:0o644});await rename(temp,path)}
  finally{await rm(temp,{force:true})}
}
export async function installCharacter(root,source){
  const url=new URL(source)
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Expected authorized HTTPS character directory')
  if(!url.pathname.endsWith('/'))url.pathname+='/'
  await mkdir(root,{recursive:true})
  if(await realpath(root)!==resolve(root))throw Error('Linked runtime root')
  const path=join(root,'manifest.json')
  let manifest
  try{manifest=JSON.parse(await readFile(path,'utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e}
  if(!manifest)manifest=JSON.parse(await fetchBytes(new URL('manifest.json',url),262144))
  characterHost(manifest,()=>{})
  const pins=Object.values(manifest.files)
  if(pins.length>128||pins.reduce((n,p)=>n+p.bytes,0)>512000000)throw Error('Runtime exceeds installation limits')
  for(const pin of pins){
    const file=join(root,pin.sha256)
    let valid=false
    try{
      if(await realpath(file)!==file)throw Error('Linked runtime object')
      const data=await readFile(file)
      valid=data.length===pin.bytes&&hash(data)===pin.sha256
    }catch(e){if(e.code!=='ENOENT')throw e}
    if(valid)continue
    const data=await fetchBytes(new URL(pin.sha256,url),pin.bytes)
    if(data.length!==pin.bytes||hash(data)!==pin.sha256)throw Error('Runtime integrity mismatch')
    await atomic(file,data)
    console.log('Verified runtime object',pin.sha256)
  }
  await atomic(path,JSON.stringify(manifest))
  console.log('Character runtime ready:',pins.length,'files')
}

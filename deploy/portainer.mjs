import {readFile,realpath,stat} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {webServer} from './web.mjs'
import {characterHost} from './character.mjs'

const root=process.env.HUMANOIT_CHARACTER_ROOT
if(root&&process.env.HUMANOIT_CHARACTER_SOURCE){
  const {installCharacter}=await import('./install-character.mjs')
  await installCharacter(root,process.env.HUMANOIT_CHARACTER_SOURCE)
}
let download
if(root){
  let manifest
  try{
    const base=await realpath(root)
    if(base!==resolve(root))throw Error('Linked runtime root')
    const file=join(base,'manifest.json')
    if(await realpath(file)!==file)throw Error('Linked manifest')
    manifest=JSON.parse(await readFile(file,'utf8'))
    download={character:characterHost(manifest,async(key,method)=>{
      if(!/^character\/[a-f0-9]{64}$/.test(key))throw Error('Invalid object key')
      const path=join(base,key.slice(10))
      if(await realpath(path)!==path)throw Error('Linked object')
      const meta=await stat(path)
      if(!meta.isFile()||meta.size>64000000)throw Error('Invalid object')
      const data=method==='HEAD'?null:await readFile(path)
      return new Response(data,{headers:{'content-length':String(meta.size)}})
    })}
  }catch(error){
    if(error.code!=='ENOENT')throw error
    console.warn('Approved character manifest missing; interface-only mode.')
  }
}
if(process.env.HUMANOIT_LIBRARY_SOURCE){
  const {libraryFiles}=await import('./library-files.mjs')
  download={...download,library:await libraryFiles('/private/library',process.env.HUMANOIT_LIBRARY_SOURCE)}
}
const hosted=process.env.HUMANOIT_HOSTED==='1'?await (await import('./hosted.mjs')).hostedServices():undefined
const server=webServer(download,undefined,undefined,hosted)
hosted?.attach(server)
server.listen(Number(process.env.PORT||8080),process.env.HUMANOIT_WEB_HOST||'0.0.0.0')

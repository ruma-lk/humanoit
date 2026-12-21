// Opt-in single-user deployment. The browser and MCP client have separate
// credentials; neither credential substitutes for the editor's pairing proof.
import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto'
import {request} from 'node:http'
import {companionServer} from '../companion/main.mjs'
import {mcpRuntime} from '../mcp/server.mjs'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {endpoint} from '../src/automation/protocol.js'

const prefix='/hosted-companion'
const digest=value=>createHash('sha256').update(value).digest()
const equal=(a,b)=>typeof a==='string'&&timingSafeEqual(digest(a),digest(b))
const fail=(res,status,headers={})=>res.writeHead(status,{'Cache-Control':'no-store',...headers}).end()

export async function hostedServices(env=process.env){
  if(env.HUMANOIT_HOSTED!=='1')return
  const origin=env.HUMANOIT_EDITOR_ORIGIN
  if(!origin||new URL(origin).origin!==origin||!origin.startsWith('https://'))
    throw Error('Hosted mode requires the exact HTTPS HUMANOIT_EDITOR_ORIGIN.')
  const password=env.HUMANOIT_WEB_PASSWORD,mcpToken=env.HUMANOIT_MCP_TOKEN
  if(!password||password.length<32||!mcpToken||mcpToken.length<32||password===mcpToken)
    throw Error('Hosted mode requires distinct WEB_PASSWORD and MCP_TOKEN secrets of at least 32 characters.')
  const host=new URL(origin).host
  const cookieName='__Host-humanoit'
  const cookieValue=createHmac('sha256',randomBytes(32)).update(password).digest('base64url')
  const cookie=req=>req.headers.cookie?.split(';').some(part=>equal(part.trim(),cookieName+'='+cookieValue))
  const basic=req=>equal(req.headers.authorization,'Basic '+Buffer.from('humanoit:'+password).toString('base64'))
  const sameOrigin=req=>!req.headers.origin||req.headers.origin===origin
  const validHost=req=>req.headers.host===host&&['host','authorization','origin'].every(k=>!(req.headersDistinct[k]?.length>1))
  const browser=req=>cookie(req)||basic(req)

  const companion=companionServer({origins:[origin],hostedOrigin:origin})
  await new Promise((resolve,reject)=>{
    companion.once('error',reject)
    companion.listen(5868,'127.0.0.1',resolve)
  })
  const runtime=mcpRuntime(origin,{hosted:true})
  const sessions=new Map()
  let initializing=0
  const expiration=setInterval(()=>{
    for(const [id,session] of sessions)if(Date.now()-session.touched>60*60_000){
      sessions.delete(id);session.server.close().catch(()=>{})
    }
  },60_000).unref()

  async function mcp(req,res){
    if(!equal(req.headers.authorization,'Bearer '+mcpToken))return fail(res,401,{'WWW-Authenticate':'Bearer'})
    if(!['GET','POST','DELETE'].includes(req.method))return fail(res,405)
    const id=req.headers['mcp-session-id']
    if(id){
      const session=sessions.get(id)
      if(!session)return fail(res,404)
      session.touched=Date.now()
      return session.transport.handleRequest(req,res)
    }
    if(req.method!=='POST'||sessions.size+initializing>=8)return fail(res,req.method==='POST'?429:400)
    // Bound unauthenticated-session creation and release failed initializations.
    initializing++
    let server,transport
    try{
      let session
      transport=new StreamableHTTPServerTransport({sessionIdGenerator:randomUUID,
        onsessioninitialized:id=>sessions.set(id,session),
        onsessionclosed:id=>sessions.delete(id)})
      server=await runtime.createServer()
      session={server,transport,touched:Date.now()}
      await server.connect(transport)
      await transport.handleRequest(req,res)
      if(!transport.sessionId)await server.close()
    }catch(error){
      await server?.close().catch(()=>{})
      if(transport?.sessionId)sessions.delete(transport.sessionId)
      throw error
    }finally{initializing--}
  }

  function proxy(req,res){
    const path=req.url.slice(prefix.length)
    // Never forward credentials for the hosted site, only the scoped grant.
    const headers={host:'127.0.0.1:5868',origin}
    for(const name of ['accept','content-type','content-length','transfer-encoding','cache-control','x-forma','x-humanoit','x-humanoit-approval','sec-fetch-site','sec-fetch-dest'])
      if(req.headers[name]!==undefined)headers[name]=req.headers[name]
    if(req.headers.authorization?.startsWith('Bearer '))headers.authorization=req.headers.authorization
    const upstream=request({hostname:'127.0.0.1',port:5868,path,method:req.method,headers},response=>{
      // Approval and status endpoints remain same-origin and never cache.
      const out={...response.headers,'cache-control':'private, no-store'}
      delete out['access-control-allow-origin']
      res.writeHead(response.statusCode,out)
      response.pipe(res)
    })
    upstream.on('error',()=>{if(!res.headersSent)fail(res,502);else res.destroy()})
    res.on('close',()=>upstream.destroy())
    req.pipe(upstream)
  }
  function attach(server){
    const web=server.listeners('request')[0]
    server.removeListener('request',web)
    server.on('request',async(req,res)=>{
      try{
        if(req.url==='/healthz'&&req.method==='GET')return fail(res,200)
        if(!validHost(req)||!sameOrigin(req))return fail(res,403)
        if(req.url==='/mcp')return await mcp(req,res)
        if(!browser(req))return fail(res,401,{'WWW-Authenticate':'Basic realm="Private Humanoit", charset="UTF-8"'})
        if(basic(req)&&!cookie(req))res.setHeader('Set-Cookie',cookieName+'='+cookieValue+'; Path=/; Secure; HttpOnly; SameSite=Strict')
        if(req.url.startsWith(prefix+'/')){
          // Cross-site requests and ambiguous POST origins cannot use the proxy.
          if(req.headers['sec-fetch-site']==='cross-site'||(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin))
            return fail(res,403)
          return proxy(req,res)
        }
        return web(req,res)
      }catch{
        if(!res.headersSent)fail(res,500)
        else res.destroy()
      }
    })
    server.on('upgrade',(req,socket,head)=>{
      if(!validHost(req)||req.headers.origin!==origin||!browser(req)||req.url!==endpoint)return socket.destroy()
      runtime.bridge.upgrade(req,socket,head)
    })
    server.on('close',()=>{
      clearInterval(expiration)
      companion.close();companion.closeAllConnections()
      runtime.bridge.close()
      for(const session of sessions.values())session.server.close().catch(()=>{})
      sessions.clear()
    })
  }
  return {origin,attach}
}

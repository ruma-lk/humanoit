import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {WebSocket} from 'ws'
import {sign,endpoint} from '../../src/automation/protocol.js'

test('hosted auth, approval, MCP discovery and authenticated editor pairing',async()=>{
  const home=await mkdtemp(join(tmpdir(),'humanoit-hosted-'))
  process.env.HUMANOIT_HOME=home
  process.env.XDG_CONFIG_HOME=home
  const {hostedServices}=await import('../../deploy/hosted.mjs')
  const origin='https://editor.example.test',host=new URL(origin).host
  const password='p'.repeat(40),token='t'.repeat(40)
  const env={HUMANOIT_HOSTED:'1',HUMANOIT_EDITOR_ORIGIN:origin,HUMANOIT_WEB_PASSWORD:password,HUMANOIT_MCP_TOKEN:token}
  await assert.rejects(()=>hostedServices({...env,HUMANOIT_MCP_TOKEN:password}))
  const hosted=await hostedServices(env)
  const server=createServer((req,res)=>res.end('editor'))
  hosted.attach(server)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  let ws
  const basic='Basic '+Buffer.from('humanoit:'+password).toString('base64')
  const call=(path,{headers={},method='GET',body}={})=>new Promise((resolve,reject)=>{
    const req=request(url+path,{method,headers:{host,...headers}},res=>{
      let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}))
    })
    req.on('error',reject);req.end(body)
  })
  try{
    assert.equal((await call('/')).status,401)
    const login=await call('/',{headers:{authorization:basic}})
    assert.equal(login.status,200)
    const cookie=login.headers['set-cookie'][0].split(';')[0]
    assert.match(login.headers['set-cookie'][0],/Secure; HttpOnly; SameSite=Strict/)
    assert.equal((await call('/hosted-companion/v1/status',{headers:{cookie,origin:'https://other.test'}})).status,403)
    const status=await call('/hosted-companion/v1/status',{headers:{cookie}})
    assert.equal(JSON.parse(status.text).paired,false)
    const nonce=crypto.randomUUID()
    const approvePage=await call('/hosted-companion/connect?'+new URLSearchParams({origin,nonce,remember:'1'}),{headers:{cookie}})
    assert.equal(approvePage.status,200)
    const challenge=approvePage.text.match(/'X-Humanoit-Approval':'([^']+)'/)[1]
    const approved=await call('/hosted-companion/v1/approve',{method:'POST',headers:{cookie,origin,'sec-fetch-site':'same-origin','x-humanoit-approval':challenge}})
    assert.equal(approved.status,200)
    const grant=JSON.parse(approved.text).token
    const mcpStatus=await call('/hosted-companion/v1/status?feature=mcp',{headers:{cookie,authorization:'Bearer '+grant}})
    assert.equal(JSON.parse(mcpStatus.text).capabilities.mcp.url,origin+'/mcp')
    assert.equal((await call('/mcp',{headers:{cookie}})).status,401)
    const headers={authorization:'Bearer '+token,accept:'application/json, text/event-stream','content-type':'application/json'}
    const rpc=(method,params,id=1)=>call('/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params,...(id===null?{}:{id})})})
    const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}})
    assert.equal(init.status,200);assert.ok(init.headers['mcp-session-id'])
    headers['mcp-session-id']=init.headers['mcp-session-id']
    await rpc('notifications/initialized',{},null)
    const list=await rpc('tools/list',{})
    assert.equal(list.status,200);assert.match(list.text,/humanoit_inspect/);assert.match(list.text,/humanoit_pair/)
    const code=crypto.randomUUID()
    const pair=rpc('tools/call',{name:'humanoit_pair',arguments:{code}})
    await new Promise(resolve=>setTimeout(resolve,100))
    ws=new WebSocket(url.replace('http:','ws:')+endpoint,{headers:{host,origin,cookie}})
    const proofNonce=crypto.randomUUID()
    await new Promise((resolve,reject)=>{
      ws.once('error',reject)
      ws.once('open',()=>ws.send(JSON.stringify({nonce:proofNonce})))
      ws.once('message',async data=>{
        try{
          assert.equal(JSON.parse(data).signature,await sign(code,proofNonce,'bridge'))
          ws.send(JSON.stringify({signature:await sign(code,proofNonce,'editor')}))
          resolve()
        }catch(e){reject(e)}
      })
    })
    const paired=await pair
    assert.match(paired.text,/"connected":true/)
    ws.on('message',data=>{
      const packet=JSON.parse(data)
      if(packet.name==='humanoit_inspect')ws.send(JSON.stringify({id:packet.id,result:{access:'inspect',panel:'Body',busy:false,engine:'epic',hairColor:null,garments:[]}}))
    })
    const inspect=await rpc('tools/call',{name:'humanoit_inspect',arguments:{}})
    assert.match(inspect.text,/"panel":"Body"/)
    assert.doesNotMatch(inspect.text,/"isError":true/)
    // The HTTP client session can be renewed without revoking the editor.
    const previous=headers['mcp-session-id']
    await call('/mcp',{method:'DELETE',headers})
    delete headers['mcp-session-id']
    const again=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}})
    headers['mcp-session-id']=again.headers['mcp-session-id']
    assert.notEqual(headers['mcp-session-id'],previous)
    await rpc('notifications/initialized',{},null)
    assert.match((await rpc('tools/call',{name:'humanoit_inspect',arguments:{}})).text,/"panel":"Body"/)
  }finally{
    ws?.terminate()
    server.closeAllConnections()
    await new Promise(resolve=>server.close(resolve))
    await rm(home,{recursive:true,force:true})
  }
})

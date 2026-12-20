import {createServer} from 'node:http'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {Fault} from './meter.mjs'
import {read} from './server.mjs'
import {dashboard,manage,account,submit} from './accounts.mjs'
import {publicURL} from './protocol.mjs'

const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8'}
const root=new URL('console/',import.meta.url)
const releaseFile=new URL('public/release.js',import.meta.url)
const token=()=>randomBytes(32).toString('base64url')
function matches(value,expected){
  if(typeof value!=='string'||!expected)return false
  const a=Buffer.from(value),b=Buffer.from(expected)
  return a.length===b.length&&timingSafeEqual(a,b)
}

// The regular public gateway never registers these routes. Demo mode is only
// available with a separate, in-memory ledger created by the preview program.
export function adminServer(meter,config,{demoStudent=null,previewOrigin=null}={}){
  const demo=!!demoStudent
  if(demo && meter.db.location()!==null)throw Error('演示环境必须使用内存数据库')
  const origin=publicURL(config.publicURL)
  const login=token(),sessions=new Map()
  const staticFiles=new Map([['/','admin.html'],['/admin.js','admin.js'],['/ui.js','ui.js'],['/console.css','console.css']])
  if(demo){
    staticFiles.set('/account/','account.html')
    for(const filename of ['account.js','ui.js','console.css'])staticFiles.set('/account/'+filename,filename)
  }
  const server=createServer({requestTimeout:15000,headersTimeout:10000},(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self' https://api.github.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    const send=(data,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(data))
    }
    async function route(){
      const port=server.address().port
      const local=['127.0.0.1:'+port,'localhost:'+port]
      const allowed=local.map(host=>'http://'+host)
      if(demo&&previewOrigin)allowed.push(previewOrigin)
      if(!demo&&!local.includes(req.headers.host))throw new Fault(403,'请通过本机或 SSH 隧道访问。')
      if(req.headers.origin&&!allowed.includes(req.headers.origin))throw new Fault(403,'请求来源无效。')
      const path=req.url
      if(req.method==='GET'){
        if(path==='/favicon.ico'){res.writeHead(204);return res.end()}
        if(path==='/mode')return send({demo})
        if(path==='/release.js'){
          res.setHeader('Content-Type',types.js)
          return res.end(readFileSync(existsSync(releaseFile)?releaseFile:new URL('../web/release.js',import.meta.url)))
        }
        if(staticFiles.has(path)){
          const name=staticFiles.get(path)
          const source=readFileSync(new URL(name,root))
          res.setHeader('Content-Type',types[name.split('.').pop()])
          return res.end(name==='account.html'?source.toString().replace('<body>','<body data-demo="true">'):source)
        }
      }
      if(demo){
        if(path==='/demo/student'&&req.method==='GET')return send({token:demoStudent})
        if(path==='/v1/account'&&req.method==='GET')return send(account(meter,meter.authenticate(req.headers.authorization)))
        if(path==='/v1/feedback'&&req.method==='POST')return send(submit(meter,meter.authenticate(req.headers.authorization),await read(req)),201)
      }
      if(path!=='/ops'||req.method!=='POST')throw new Fault(404,'请求无效。')
      if(!req.headers.origin||req.headers['x-yanpi-client']!=='console')throw new Fault(403,'请在管理页面中操作。')
      const input=await read(req)
      const now=Date.now()
      for(const [key,until] of sessions)if(until<=now)sessions.delete(key)
      if(input?.op==='login'){
        if(!demo&&!matches(input.login,login))throw new Fault(401,'管理口令无效。')
        if(sessions.size>=32)sessions.delete(sessions.keys().next().value)
        const session=token()
        sessions.set(session,now+3600000)
        return send({session})
      }
      const session=req.headers['x-yanpi-session']
      if(!sessions.has(session))throw new Fault(401,'登录已过期，请重新登录。')
      if(input?.op==='logout'){sessions.delete(session);return send({ok:true})}
      if(input?.op==='dashboard')return send(dashboard(meter,config,input))
      return send(manage(meter,origin,input))
    }
    route().catch(error=>send({error:error instanceof Fault?error.message:'操作未完成，请稍后重试。'},error instanceof Fault?error.status:500))
  })
  server.maxConnections=64
  server.setTimeout(30000)
  return {server,login}
}

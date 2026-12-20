import { account,submit } from './accounts.mjs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Fault } from './meter.mjs'
import { prepare,relay } from './protocol.mjs'

function json(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(data))
}
export async function read(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type']||'')) throw new Fault(415,'请使用 JSON。')
  const chunks=[]
  let size=0
  const max=96*1024
  if (Number(req.headers['content-length'])>max) throw new Fault(413,'材料过长，请缩短后重试。')
  for await (const chunk of req) {
    size+=chunk.length
    if (size>max) throw new Fault(413,'材料过长，请缩短后重试。')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new Fault(400,'请求格式有误。') }
}

export function gateway(config, meter, upstream=fetch, serveWeb=null) {
  async function route(req,res) {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    const origin=req.headers.origin
    if (origin) {
      if (!config.origins.has(origin)) throw new Fault(403,'此客户端未获授权。')
      res.setHeader('Vary','Origin')
      res.setHeader('Access-Control-Allow-Origin',origin)
    }
    if (serveWeb?.(req,res)) return
    if (req.method==='GET' && req.url==='/healthz') return json(res,200,{ok:true})
    const path=req.url
    if (!['/v1/chat/completions','/v1/usage','/v1/account','/v1/feedback'].includes(path)) throw new Fault(404,'接口不存在。')
    if (req.method==='OPTIONS') {
      res.writeHead(204,{'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'})
      return res.end()
    }
    const student=meter.authenticate(req.headers.authorization)
    if (path==='/v1/account' && req.method==='GET') return json(res,200,account(meter,student))
    if (path==='/v1/feedback' && req.method==='POST') return json(res,201,submit(meter,student,await read(req)))
    if (path==='/v1/usage' && req.method==='GET') return json(res,200,meter.usage(student))
    if (path!=='/v1/chat/completions'||req.method!=='POST') throw new Fault(405,'请求方法有误。')
    const request=prepare(await read(req),config)
    if (res.destroyed) return
    const id=meter.reserve(student,config,request.input,request.output)
    const controller=new AbortController()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(50000)])
    res.once('close',()=>controller.abort())
    const tally={}
    let reply
    try {
      const response=await upstream(config.url,{
        method:'POST',redirect:'error',signal,
        headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},
        body:request.json
      })
      if (!response.ok) {
        tally.rejected=response.status>=400 && response.status<500
        await response.body?.cancel()
        if (response.status===429) throw new Fault(429,'模型服务繁忙，请稍后再试。')
        throw new Fault(502,'模型服务请求失败，请联系管理员。')
      }
      reply=await relay(response,request.stream,id,async frame=>{
        if (!res.headersSent) res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
        if (!res.write('data: '+JSON.stringify(frame)+'\n\n')) await once(res,'drain',{signal})
      },tally)
    } catch (error) {
      controller.abort()
      if (error instanceof Fault) throw error
      throw new Fault(502,'未能完成模型请求，请稍后再试。')
    } finally {
      meter.settle(id,config,tally.usage,tally.rejected)
    }
    if (request.stream) return res.end('data: [DONE]\n\n')
    json(res,200,reply)
  }
  const server=createServer({requestTimeout:20000,headersTimeout:10000},(req,res)=>{
    route(req,res).catch(err=>{
      if (res.destroyed) return
      const status=err instanceof Fault ? err.status : 500
      const message=err instanceof Fault ? err.message : '网关暂时不可用。'
      const data={error:{message,type:'gateway_error',code:status}}
      if (res.headersSent) return res.end('data: '+JSON.stringify(data)+'\n\n')
      json(res,status,data)
    })
  })
  server.maxConnections=256
  server.setTimeout(65000)
  return server
}

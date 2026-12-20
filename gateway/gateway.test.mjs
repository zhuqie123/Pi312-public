import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync,readFileSync,readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Meter } from './meter.mjs'
import { configFrom, prepare } from './protocol.mjs'
import { gateway } from './server.mjs'
import { tutor,interviewCritique } from '../agent.mjs'

const env={
  YANPI_PROVIDER:'deepseek', YANPI_MODEL:'private-model', DEEPSEEK_API_KEY:'secret-upstream-only',
  YANPI_INPUT_CNY:'1.5',YANPI_OUTPUT_CNY:'4',YANPI_DAY_CNY:'8',YANPI_ORIGINS:'https://example.org'
}
const config=configFrom(env)
const input={model:'yanpi',max_tokens:250,messages:[{role:'user',content:'private-question'}]}
const usage={prompt_tokens:100,completion_tokens:40,total_tokens:140}
const good={choices:[{message:{role:'assistant',content:'解答'},finish_reason:'stop'}],usage}

async function fixture(t,send,opts=config) {
  const meter=new Meter(':memory:')
  const token=meter.issue('sample',100000)
  const server=gateway(opts,meter,send)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    server.closeAllConnections()
    await new Promise(done=>server.close(done))
    meter.close()
  })
  const baseUrl='http://127.0.0.1:'+server.address().port+'/v1'
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token}
  const post=(body=input,other={})=>fetch(baseUrl+'/chat/completions',{method:'POST',headers:{...headers,...other},body:JSON.stringify(body)})
  const balance=()=>fetch(baseUrl+'/usage',{headers}).then(r=>r.json())
  return {baseUrl,meter,token,post,balance}
}

test('operator selects an allowlisted host, fixed model and prices',()=>{
  assert.throws(()=>configFrom({...env,YANPI_PROVIDER:'other'}))
  assert.throws(()=>configFrom({...env,YANPI_OUTPUT_CNY:''}))
  assert.throws(()=>configFrom({...env,DEEPSEEK_API_KEY:''}))
  assert.throws(()=>configFrom({...env,YANPI_ORIGINS:'*'}))
  const qwen=configFrom({...env,YANPI_PROVIDER:'bailian',DASHSCOPE_API_KEY:'separate'})
  assert.equal(qwen.key,'separate')
  assert.equal(new URL(qwen.url).hostname,'dashscope.aliyuncs.com')
  assert.equal(JSON.parse(prepare(input,qwen).json).enable_thinking,false)
})

test('rejects invalid credentials, unsupported input and cross-origin requests before charging',async t=>{
  let calls=0
  const {meter,post,baseUrl}=await fixture(t,async()=>{ calls++; return Response.json(good) })
  assert.equal((await post(input,{Authorization:''})).status,401)
  assert.equal((await post(input,{Origin:'https://untrusted.example'})).status,403)
  const preflight=await fetch(baseUrl+'/chat/completions',{method:'OPTIONS',headers:{Origin:'https://example.org'}})
  assert.equal(preflight.status,204)
  assert.equal(preflight.headers.get('access-control-allow-origin'),'https://example.org')
  for(const body of [{...input,model:'expensive'},{...input,max_tokens:-1},{...input,max_tokens:50000},
    {...input,tools:[{type:'function',function:{name:'other'}}]},
    {...input,messages:[{role:'user',content:[{type:'image_url'}]}]}])assert.equal((await post(body)).status,400)
  assert.equal((await post({...input,more:'x'.repeat(100000)})).status,413)
  meter.issue('sample',null,true)
  assert.equal((await post()).status,401)
  meter.update('sample',null)
  assert.equal(calls,0)
})

test('phone style JSON request, credential isolation and model usage settlement',async t=>{
  let seen
  const {post,balance,meter,token}=await fixture(t,async(url,options)=>{
    seen={url,options}
    return Response.json({...good,internal:'private-metadata'})
  })
  const res=await post({...input,student:'other',url:'https://other',n:16,metadata:'leak'},{Origin:'https://example.org'})
  assert.equal(res.status,200)
  const data=await res.json()
  assert.equal(data.choices[0].message.content,'解答')
  assert.equal(data.internal,undefined)
  assert.equal(data.model,'yanpi')
  assert.equal(seen.url,config.url)
  assert.equal(seen.options.redirect,'error')
  assert.equal(seen.options.headers.Authorization,'Bearer '+config.key)
  assert(!JSON.stringify(seen).includes(token))
  const sent=JSON.parse(seen.options.body)
  assert.equal(sent.model,config.model)
  assert.equal(sent.n,undefined)
  assert.equal(sent.metadata,undefined)
  const summary=await balance()
  assert.equal(summary.remaining,99860)
  assert.equal(summary.measured,140)
  assert.equal(meter.report()[0].cny,0.00031)
  assert.equal(meter.report()[0].id,'sample')
  meter.update('sample',120)
  assert.equal((await post()).status,429)
})

test('rejected calls refund. Uncertain usage stays visible and private errors stay upstream',async t=>{
  let n=0
  const {post,balance,meter}=await fixture(t,async()=>{
    n++
    if(n===1)return new Response('secret-upstream-only',{status:401})
    if(n===2)return Response.json({choices:good.choices})
    throw Error('secret-upstream-only')
  })
  for(const expected of [502,200,502]){
    const res=await post()
    assert.equal(res.status,expected)
    assert(!(await res.text()).includes(config.key))
    if(n===1)assert.equal((await balance()).remaining,100000)
  }
  assert.equal((await balance()).estimated,2*(prepare(input,config).input+250))
  assert.equal(meter.report().find(r=>r.state==='failed').cny,0)
})

test('two simultaneous requests cannot spend the same reservation',async t=>{
  const wait=Promise.withResolvers(),started=Promise.withResolvers()
  const {post,meter,balance}=await fixture(t,async()=>{ started.resolve();await wait.promise;return Response.json(good) })
  const reserved=prepare(input,config).input+250
  meter.update('sample',reserved+150)
  const first=post()
  await started.promise
  assert.equal((await balance()).pending,reserved)
  assert.equal((await post()).status,429)
  wait.resolve()
  assert.equal((await first).status,200)
  assert.equal((await post()).status,200)
})

test('SQLite survives restarts, counts shared spend, rate limits and rolls over at UTC+8 midnight',()=>{
  let now=Date.parse('2026-06-03T15:50:00Z')
  const dir=mkdtempSync(join(tmpdir(),'yanpi-gateway-')),file=join(dir,'usage.sqlite')
  let db=new Meter(file,()=>now)
  const token=db.issue('one',5000)
  const a=db.authenticate('Bearer '+token)
  const b=db.authenticate('Bearer '+db.issue('two',5000))
  const policy={...config,budget:600,rpm:1}
  db.reserve(a,policy,100,100)
  assert.throws(()=>db.reserve(a,policy,1,1),/频繁/)
  assert.throws(()=>db.reserve(b,policy,100,100),/预算/)
  db.close()
  db=new Meter(file,()=>now)
  now+=121000
  assert.equal(db.usage(a).estimated,200)
  assert.equal(db.usage(b).remaining,5000)
  now+=600000
  assert.equal(db.usage(a).remaining,5000)
  assert.equal(db.usage(a).day,'2026-06-04')
  db.update('one',null)
  assert.throws(()=>db.reserve(a,policy,1,1),/停用/)
  db.close()
  for(const f of readdirSync(dir)) assert(!readFileSync(join(dir,f)).includes(token))
})

function events(deltas,finish='stop'){
  const records=deltas.map(delta=>({choices:[{index:0,delta,finish_reason:null}]}))
  records.push({choices:[{index:0,delta:{},finish_reason:finish}]},{choices:[],usage})
  const bytes=Buffer.from(records.map(r=>'data: '+JSON.stringify(r)+'\r\n\r\n').join('')+'data: [DONE]\n\n')
  return new Response(new ReadableStream({start(c){
    for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.subarray(i,i+7))
    c.close()
  }}),{headers:{'Content-Type':'text/event-stream'}})
}

test('actual desktop agent uses streaming, executes its local statistics tool and settles each turn',async t=>{
  const received=[]
  const {token,baseUrl,balance}=await fixture(t,async(_,options)=>{
    const body=JSON.parse(options.body)
    received.push(body)
    if(received.length===1)return events([{role:'assistant',tool_calls:[{index:0,type:'function',id:'call_1',
      function:{name:'statistics',arguments:'{"op":"z","x":80,"y":60,"z":10}'}}]}],'tool_calls')
    return events([{role:'assistant',content:'结果为 '},{content:'2。'}])
  })
  const result=await tutor({mode:'随问',question:'计算标准分',refs:[],key:token,model:'yanpi',baseUrl})
  assert.equal(result.answer,'结果为 2。')
  assert.equal(received[1].messages.at(-1).role,'tool')
  assert.equal(received[0].stream_options.include_usage,true)
  assert.equal((await balance()).measured,280)
  const answer=await interviewCritique({question:'举例',answer:'答题要点'},{key:token,model:'yanpi',baseUrl})
  assert.equal(answer,'结果为 2。')
  assert.equal((await balance()).measured,420)
})

test('main desktop chat runs from a saved access code and only shares requested tools',async t=>{
  const {spawn}=await import('node:child_process')
  const requests=[]
  const {token,baseUrl,balance}=await fixture(t,async(_,options)=>{
    const body=JSON.parse(options.body)
    requests.push(body)
    return events([{role:'assistant',content:'从标准差开始。'}])
  })
  const dir=mkdtempSync(join(tmpdir(),'yanpi-student-'))
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:new URL('../',import.meta.url),
    env:{...process.env,DEEPSEEK_API_KEY:'',NO_OPEN:'1',PORT:'0',PI312_HOME:dir},
    stdio:['ignore','pipe','inherit']
  })
  t.after(()=>child.kill())
  const url=(await once(child.stdout,'data'))[0].toString().trim()
  const csrf=(await (await fetch(url)).text()).match(/name="token" content="([^"]+)"/)[1]
  const call=(route,body)=>fetch(url+'/'+route,{
    method:'POST',headers:{origin:url,'x-study':csrf,'Content-Type':'application/json'},body:JSON.stringify(body)
  })
  const saved=await (await call('model-config',{op:'save',preset:'custom',baseUrl,key:token,model:'yanpi'})).json()
  assert.equal(saved.modelConfig.hasSavedKey,true)
  assert(!JSON.stringify(saved).includes(token))
  const output=await (await call('harness/stream',{message:'请讲解标准差和方差的区别'})).text()
  assert(output.includes('从标准差开始。'))
  assert(!output.includes(token))
  assert(requests[0].tools.length>2)
  assert.equal((await balance()).measured,requests.length*140)
})

test('shared daily cost cap and rotation keep the same student history',async t=>{
  const {meter,post,token}=await fixture(t,async()=>Response.json(good))
  assert.equal((await post()).status,200)
  const next=meter.issue('sample',undefined,true)
  assert.notEqual(token,next)
  assert.equal((await post()).status,401)
  const identity=meter.authenticate('Bearer '+next)
  assert.equal(meter.usage(identity).measured,140)
  assert.throws(()=>meter.reserve(identity,{...config,budget:310},1,1),/预算/)
  assert.equal((await post(input,{Authorization:'Bearer '+next})).status,200)
})

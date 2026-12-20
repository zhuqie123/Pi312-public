import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Meter } from './meter.mjs'
import { account,submit,manage,dashboard } from './accounts.mjs'
import { adminServer } from './admin.mjs'
import { gateway } from './server.mjs'

const publicURL='https://study.example.org'
const config={publicURL,origins:new Set([publicURL]),key:'private-api-key',provider:'deepseek',model:'test',
  rpm:12,parallel:48,budget:3000000,input:2,output:5}
const message={category:'使用问题',body:'复试计时在哪里打开？'}
function prepare(t){
  let now=Date.parse('2026-01-17T15:59:58Z')
  const m=new Meter(':memory:',()=>now)
  t.after(()=>m.close())
  const act=body=>manage(m,publicURL,body)
  const auth=token=>m.authenticate('Bearer '+token)
  const add=id=>auth(m.issue(id,980))
  return {m,act,auth,add,advance:n=>now+=n}
}
test('plan changes keep usage and reservations, expire after Beijing midnight and respect individual limits',t=>{
  const {m,act,add,advance}=prepare(t)
  const a=add('a'),b=add('b')
  const request=m.reserve(a,config,120,230)
  m.settle(request,config,{input:100,output:200})
  m.reserve(a,config,70,50)
  m.settle(m.reserve(a,config,30,60),config)
  act({op:'assign',id:'a',plan:'pro',expires:'2026-01-17'})
  assert.deepEqual(account(m,a).usage,{day:'2026-01-17',limit:100000,measured:300,pending:120,estimated:90,remaining:99490})
  assert.equal(m.usage(b).remaining,980)
  const today=dashboard(m,config).week.at(-1)
  assert.equal(today.micro,1200+390+360)
  assert.equal(today.tokens,510)
  act({op:'editPlan',id:'pro',tokens:500})
  assert.equal(m.report().find(row=>row.id==='a').daily_tokens,500)
  assert.equal(m.usage(a).remaining,0)
  assert.throws(()=>m.reserve(a,config,1,1),{status:429})
  advance(2000)
  assert.equal(account(m,a).expired,true)
  assert.equal(m.usage(a).remaining,980)
  assert.equal(account(m,a).week.at(-2).tokens,510)
  assert.throws(()=>act({op:'assign',id:'a',plan:'max',expires:'2026-01-17'}),{status:400})
  act({op:'assign',id:'a',plan:'max'})
  m.update('a',77)
  assert.equal(m.usage(a).limit,77)
  assert.equal(account(m,a).plan,'个人额度')
})
test('invalid issue rolls back, credentials rotate and revocation blocks existing handles',t=>{
  const {m,auth,act}=prepare(t)
  for(const expires of ['2026-02-30','9999-99-99',false]){
    assert.throws(()=>act({op:'issue',id:'sample',plan:'basic',expires}),{status:400})
  }
  assert.equal(dashboard(m,config).totals.total,0)
  const {invite}=act({op:'issue',id:'sample',plan:'max'})
  const token=invite.split(' ')[2],student=auth(token)
  assert.equal(m.usage(student).limit,300000)
  act({op:'revoke',id:'sample'})
  assert.throws(()=>auth(token),{status:401})
  assert.throws(()=>submit(m,student,message),{status:401})
  const code=act({op:'rotate',id:'sample'}).invite.split(' ')[2]
  assert.throws(()=>m.reserve(student,config,2,1),{status:401})
  assert.throws(()=>auth(token),{status:401})
  assert.equal(account(m,auth(code)).plan,'强化版')
  const snapshot=dashboard(m,config)
  assert.equal(snapshot.changes.length,3)
  for(const secret of [token,code,student.token_hash,config.key])assert(!JSON.stringify(snapshot).includes(secret))
})
test('feedback and replies stay with their owner, stale edits and excess submissions are rejected',t=>{
  const {m,act,add,advance}=prepare(t)
  const a=add('a'),b=add('b')
  for(const body of ['','sk-'+'a'.repeat(20),'yp_'+'a'.repeat(43),'字'.repeat(1001)]){
    assert.throws(()=>submit(m,a,{...message,body}),{status:400})
  }
  const f=submit(m,a,message).messages[0]
  assert.deepEqual(account(m,b).messages,[])
  act({op:'reply',id:f.id,updated:f.updated,state:'处理中'})
  const reply={op:'reply',id:f.id,updated:f.updated,state:'已回复',reply:'开始练习后自动计时。'}
  assert.throws(()=>act(reply),{status:400})
  act({...reply,updated:account(m,a).messages[0].updated})
  assert.equal(account(m,a).messages[0].reply,reply.reply)
  assert.equal(dashboard(m,config,{state:'已回复'}).feedback.matches,1)
  for(let i=0;i<4;i++)submit(m,a,message)
  assert.throws(()=>submit(m,a,message),{status:429})
  advance(86400001)
  assert.equal(submit(m,a,message).messages.length,6)
  assert(!JSON.stringify(account(m,b)).includes(reply.reply))
  act({op:'notice',title:'提醒',body:'今天的练习'})
  const old=dashboard(m,config).notice
  assert.equal(account(m,b).notice.title,old.title)
  act({op:'notice',title:'新公告',body:'明天的练习'})
  assert.throws(()=>act({op:'withdraw',id:old.id}),{status:400})
  act({op:'withdraw',id:dashboard(m,config).notice.id})
  assert.equal(account(m,b).notice,null)
})
test('paginated search and membership counts exclude disabled students from active plans',t=>{
  const {m,act}=prepare(t)
  for(let i=0;i<25;i++)act({op:'issue',id:'classA_'+i,plan:'basic'})
  act({op:'revoke',id:'classA_2'})
  const result=dashboard(m,config,{q:'classa',page:1})
  assert.equal(result.matches,25)
  assert.equal(result.users.length,5)
  assert.equal(result.plans[0].members,24)
  assert.equal(dashboard(m,config,{q:'%'}).matches,0)
})
async function listen(t,server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  return 'http://127.0.0.1:'+server.address().port
}
test('public gateway rejects all operator routes and isolates accounts',async t=>{
  const {m}=prepare(t)
  const url=await listen(t,gateway(config,m,()=>assert.fail('unexpected model traffic')))
  const headers=id=>({Authorization:'Bearer '+m.issue(id,2000),'Content-Type':'application/json',Origin:publicURL})
  const a=headers('a'),b=headers('b')
  assert.equal((await fetch(url+'/v1/account')).status,401)
  for(const path of ['/ops','/mode','/demo/student','/admin.js','/console/']){
    assert.equal((await fetch(url+path,{headers:a,method:path==='/ops'?'POST':'GET'})).status,404)
  }
  const post=(headers)=>fetch(url+'/v1/feedback',{method:'POST',headers,body:JSON.stringify({...message,student:'b'})})
  assert.equal((await post({...a,Origin:'https://example.net'})).status,403)
  assert.equal((await post(a)).status,201)
  const get=async headers=>(await fetch(url+'/v1/account',{headers})).json()
  assert.equal((await get(a)).messages.length,1)
  assert.equal((await get(b)).messages.length,0)
  assert.equal(m.usage(m.authenticate(a.Authorization)).remaining,2000)
})
test('admin requires local origin, login and valid session, never serves demo credentials',async t=>{
  const {m}=prepare(t)
  const {server,login}=adminServer(m,config)
  const url=await listen(t,server)
  let session=''
  const send=(data,headers={})=>fetch(url+'/ops',{method:'POST',headers:{
    Origin:url,'X-YanPi-Client':'console','Content-Type':'application/json','X-YanPi-Session':session,...headers},body:JSON.stringify(data)})
  for(const path of ['/demo/student','/account/','/v1/account'])assert.equal((await fetch(url+path)).status,404)
  assert.equal((await (await fetch(url+'/mode')).json()).demo,false)
  assert.equal((await send({op:'login',login},{Origin:publicURL})).status,403)
  assert.equal((await send({op:'login',login},{'X-YanPi-Client':''})).status,403)
  assert.equal((await send({op:'login',login:'bad'})).status,401)
  assert.equal((await send({op:'dashboard'})).status,401)
  const signIn=async()=>(await (await send({op:'login',login})).json()).session
  session=await signIn()
  assert(session&&session!==login)
  const data=await (await send({op:'issue',id:'demo',plan:'pro'})).json()
  assert(data.invite.startsWith('YP1 '+publicURL+' yp_'))
  assert.equal((await send({op:'logout'})).status,200)
  assert.equal((await send({op:'dashboard'})).status,401)
  session=await signIn()
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+3600001)
  assert.equal((await send({op:'dashboard'})).status,401)
})
test('preview cannot be attached to a persistent database',t=>{
  const m=new Meter(join(mkdtempSync(join(tmpdir(),'yanpi-check-')),'ledger.sqlite'))
  t.after(()=>m.close())
  assert.throws(()=>adminServer(m,config,{demoStudent:'demo'}),/内存数据库/)
})

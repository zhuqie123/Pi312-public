import { once } from 'node:events'
import { resolve,join } from 'node:path'
import { mkdtempSync,writeFileSync,readFileSync } from 'node:fs'
import { spawn,execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

// Exercise a packaged deployment with synthetic credentials and no model traffic.
const cwd=resolve(process.argv[2])
const tmp=mkdtempSync(join(tmpdir(),'yanpi-deployment-'))
const portProbe=createServer()
portProbe.listen(0,'127.0.0.1')
await once(portProbe,'listening')
const port=portProbe.address().port
await new Promise(done=>portProbe.close(done))
const env={
  YANPI_LEDGER:join(tmp,'usage.sqlite'),YANPI_PORT:String(port),
  YANPI_PUBLIC_URL:'https://study.example.org',YANPI_PROVIDER:'deepseek',
  DEEPSEEK_API_KEY:randomUUID(),YANPI_INPUT_CNY:'3',YANPI_OUTPUT_CNY:'8',
  YANPI_MODEL:'fixture',YANPI_DAY_CNY:'1'
}
writeFileSync(join(tmp,'credentials'),env.DEEPSEEK_API_KEY,{mode:0o600})
const root='http://127.0.0.1:'+port
function cli(...args){return execFileSync(process.execPath,['cli.mjs',...args],{cwd,env,encoding:'utf8'})}
const launch=spawn(process.execPath,['cli.mjs','serve'],{cwd,env,stdio:['ignore','pipe','inherit']})
try{
  await once(launch.stdout,'data',{signal:AbortSignal.timeout(8000)})
  const code=cli('issue','student01','80000').trim().split('\n').at(-1)
  assert(code.startsWith('YP1 '+env.YANPI_PUBLIC_URL+' yp_'))
  const headers={Authorization:'Bearer '+code.split(' ')[2]}
  for(const path of ['/','/index.html','/sw.js','/release.js','/download/','/download/site.js','/download/site.css','/account/','/account/ui.js','/account/console.css','/account/account.js','/healthz']){
    const r=await fetch(root+path)
    assert.equal(r.status,200,path)
    const text=await r.text()
    assert(!text.includes(env.DEEPSEEK_API_KEY))
    if(path==='/')assert(text.includes('href="./account/"'))
    if(path==='/account/')assert.match(text,/我的账号/)
    if(path==='/sw.js')assert(!text.split('\n')[0].includes('account/'))
    if(path==='/download/')assert.match(text,/下载中心/)
  }
  for(const path of ['/admin.js','/ops','/admin.mjs','/console/admin.html','/demo/student','/credentials','/usage.sqlite','/cli.mjs','/../meter.mjs','/settings.example','/download/..%2fcli.mjs']){
    assert.equal((await fetch(root+path)).status,404)
  }
  const message={category:'账号与额度',body:'能查询额度吗？'}
  const res=await fetch(root+'/v1/feedback',{method:'POST',headers:{...headers,Origin:env.YANPI_PUBLIC_URL,'Content-Type':'application/json'},body:JSON.stringify(message)})
  assert.equal(res.status,201)
  assert.equal((await (await fetch(root+'/v1/account',{headers})).json()).messages[0].body,message.body)
  const usage=()=>fetch(root+'/v1/usage',{headers})
  assert.equal((await (await usage()).json()).remaining,80000)
  const adminProbe=createServer()
  adminProbe.listen(0,'127.0.0.1')
  await once(adminProbe,'listening')
  const adminPort=String(adminProbe.address().port)
  await new Promise(done=>adminProbe.close(done))
  const admin=spawn(process.execPath,['cli.mjs','admin'],{cwd,env:{...env,YANPI_ADMIN_PORT:adminPort},stdio:['ignore','pipe','inherit']})
  try{
    const origin='http://127.0.0.1:'+adminPort
    const lines=createInterface({input:admin.stdout,signal:AbortSignal.timeout(8000)})
    let login
    for await(const line of lines){
      if(/^[\w-]{43}$/.test(line)){login=line;break}
    }
    assert(login,'Missing admin login')
    for(const path of ['/','/admin.js','/ui.js','/console.css','/release.js']){
      const r=await fetch(origin+path)
      assert.equal(r.status,200,path)
      const text=await r.text()
      assert(!text.includes(login)&&!text.includes(env.DEEPSEEK_API_KEY))
    }
    let session=''
    async function ops(body){
      const result=await fetch(origin+'/ops',{method:'POST',body:JSON.stringify(body),headers:{
        Origin:origin,'X-YanPi-Client':'console','X-YanPi-Session':session,'Content-Type':'application/json'}})
      assert.equal(result.status,200,body.op)
      return result.json()
    }
    session=(await ops({op:'login',login})).session
    const row=(await ops({op:'dashboard'})).inbox[0]
    assert.equal(row.body,message.body)
    await ops({op:'reply',id:row.id,updated:row.updated,state:'已回复',reply:'请查看账号页'})
    await ops({op:'assign',id:'student01',plan:'pro'})
    const current=await (await fetch(root+'/v1/account',{headers})).json()
    assert.equal(current.messages[0].reply,'请查看账号页')
    assert.equal(current.usage.limit,100000)
    await ops({op:'logout'})
  }finally{
    if(admin.exitCode===null){const end=once(admin,'exit');admin.kill();await end}
  }
  cli('limit','student01','40000')
  assert.equal((await (await usage()).json()).limit,40000)
  cli('revoke','student01')
  assert.equal((await usage()).status,401)
  assert(!readFileSync(env.YANPI_LEDGER).includes(code.split(' ')[2]))
  console.log('Hosted site, downloads, student account, feedback, isolation, access codes, quotas and revocation passed.')
}finally{
  if(launch.exitCode===null){const end=once(launch,'exit');launch.kill();await end}
}

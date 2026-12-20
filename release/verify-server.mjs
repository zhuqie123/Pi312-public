import { once } from 'node:events'
import { resolve,join } from 'node:path'
import { mkdtempSync,writeFileSync,readFileSync } from 'node:fs'
import { spawn,execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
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
  for(const path of ['/','/index.html','/sw.js','/release.js','/download/','/download/site.js','/download/site.css','/healthz']){
    const r=await fetch(root+path)
    assert.equal(r.status,200,path)
    const text=await r.text()
    assert(!text.includes(env.DEEPSEEK_API_KEY))
    if(path==='/')assert.match(text,/研pi/)
    if(path==='/download/')assert.match(text,/下载中心/)
  }
  for(const path of ['/credentials','/usage.sqlite','/cli.mjs','/../meter.mjs','/settings.example','/download/..%2fcli.mjs']){
    assert.equal((await fetch(root+path)).status,404)
  }
  const usage=()=>fetch(root+'/v1/usage',{headers})
  assert.equal((await (await usage()).json()).remaining,80000)
  cli('limit','student01','40000')
  assert.equal((await (await usage()).json()).limit,40000)
  cli('revoke','student01')
  assert.equal((await usage()).status,401)
  assert(!readFileSync(env.YANPI_LEDGER).includes(code.split(' ')[2]))
  console.log('Hosted site, downloads, config isolation, access codes, quotas and revocation passed.')
}finally{
  if(launch.exitCode===null){const end=once(launch,'exit');launch.kill();await end}
}

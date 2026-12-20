import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,readFileSync,readdirSync,existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { latest,releases,files,newer,parseRelease } from './web/release.js'
import { createUpdates } from './updates.mjs'

const content='signed-test-artifact'
const digest='sha256:'+createHash('sha256').update(content).digest('hex')
function release(version='0.10.0'){
  const tag_name='v'+version
  return {tag_name,draft:false,prerelease:false,assets:Object.values(files).map(name=>({
    name,digest,state:'uploaded',size:content.length,browser_download_url:releases+'/download/'+tag_name+'/'+name
  }))}
}
function fixture({data=release(),respond=()=>new Response(content),platform='win32-x64'}={}){
  let time=1770000000000
  const dir=mkdtempSync(join(tmpdir(),'study-updates-'))
  const calls=[]
  const fetcher=async(url,init)=>{
    calls.push(url)
    assert.equal(init.credentials,'omit')
    if(url===latest)return data?Response.json(data):new Response(null,{status:404})
    assert.equal(init.redirect,'manual')
    return respond(url)
  }
  const options={dir,current:'0.9.0',platform,clock:()=>time,fetcher,downloads:join(dir,'downloads')}
  return {calls,dir,options,run:createUpdates(options),advance:()=>{time+=86400000}}
}
test('only stable versions and exact publisher assets are eligible',()=>{
  assert(newer('0.10.0','0.9.9'))
  assert(!newer('1.0.0','1.0.0'))
  assert(!newer('1.0.9','1.1.0'))
  for(const patch of [{draft:true},{prerelease:true},{tag_name:'v2.0.0-rc.1'},{tag_name:'v02.0.1'}])
    assert.throws(()=>parseRelease({...release(),...patch}))
  for(const patch of [{digest:null},{size:-1},{state:'new'},{browser_download_url:'https://example.org/fake.exe'}]){
    const r=release()
    Object.assign(r.assets[0],patch)
    assert.throws(()=>parseRelease(r))
  }
  const r=release()
  r.assets.push(r.assets[0])
  assert.throws(()=>parseRelease(r))
})
test('automatic updates require opt-in and are checked at most daily across launches',async()=>{
  const {run,options,calls,advance}=fixture()
  await run({op:'startup'})
  assert.equal(calls.length,0)
  await run({op:'auto',enabled:true})
  const result=await Promise.all([run({op:'startup'}),run({op:'startup'})])
  assert.equal(result[0].version,'0.10.0')
  await createUpdates(options)({op:'startup'})
  assert.equal(calls.length,1)
  advance()
  await createUpdates(options)({op:'startup'})
  assert.equal(calls.length,2)
})
test('local action cannot inject an installer URL, overwrite a file or initiate a downgrade',async()=>{
  const {run,calls}=fixture()
  const input={op:'download',version:'0.10.0',url:'https://example.org',path:'/untrusted'}
  await assert.rejects(run(input))
  assert.equal(calls.length,0)
  const result=await run({op:'check'})
  const saved=await run(input)
  assert.equal(calls.at(-1),result.asset.url)
  assert.equal(readFileSync(saved.location,'utf8'),content)
  await assert.rejects(run(input),/同名/)
  for(const data of [null,release('0.8.1'),release('0.9.0')]){
    const f=fixture({data})
    assert.equal((await f.run({op:'check'})).asset,null)
    await assert.rejects(f.run(input))
  }
})
test('tampering, untrusted redirects, truncated, oversized or withdrawn releases never reach Downloads',async()=>{
  for(const response of [()=>new Response(content.slice(1)),()=>new Response(content+'!'),
    ()=>new Response('X'.repeat(content.length)),()=>Response.redirect('https://bad.example/app')]){
    const {run,dir}=fixture({respond:response})
    await run({op:'check'})
    await assert.rejects(run({op:'download',version:'0.10.0'}))
    const folder=join(dir,'downloads','YanPi-0.10.0')
    if(existsSync(folder))assert.deepEqual(readdirSync(folder),[])
  }
  const data=release()
  const {run,calls}=fixture({data})
  await run({op:'check'})
  data.assets=[]
  await assert.rejects(run({op:'download',version:'0.10.0'}))
  assert.equal(calls.length,2)
})
test('all desktop platforms receive their own artifact; unsupported platforms get no installer',async()=>{
  for(const platform of ['darwin-arm64','darwin-x64','linux-x64','win32-x64','linux-arm64']){
    const {run}=fixture({platform})
    const check=await run({op:'check'})
    assert.equal(check.asset?.name,files[platform])
  }
})

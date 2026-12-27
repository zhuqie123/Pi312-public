import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'

const home=mkdtempSync(join(tmpdir(),'study-install-'))
const [runtime,dir]=process.argv.slice(2).map(p=>resolve(p))
async function check(first){
 const proc=spawn(runtime,['server.mjs'],{cwd:dir,env:{...process.env,PI312_HOME:home,NO_OPEN:'1',PORT:'0'},stdio:['ignore','pipe','inherit']})
 const deadline=setTimeout(()=>proc.kill(),55000)
 try{
  let url
  for await(const line of createInterface({input:proc.stdout}))if(/^http:\/\/127\.0\.0\.1:\d+$/.test(line)){url=line;break}
  assert(url,'Bundled server did not start')
  const html=await (await fetch(url)).text()
  const token=html.match(/name="token" content="([^"]+)"/)?.[1]
  assert(token&&token!=='__TOKEN__')
  for(const file of ['/interview.js','/reading.js','/studio.js','/recall.js','/app.js','/style.css'])assert.equal((await fetch(url+file)).status,200)
  const api=async(route,p)=>{
   const res=await fetch(url+route,{method:'POST',headers:{origin:url,'x-study':token},body:JSON.stringify(p)})
   assert(res.ok,route+' '+res.status)
   return res.json()
  }
  const browse=status=>api('/mistakes',{op:'browse',vault:'foreign',cause:'审题陷阱',status})
  if(first){
   assert.match((await api('/updates',{op:'status'})).current,/^[0-9]+[.][0-9]+[.][0-9]+$/)
   await api('/reading',{op:'save',title:'安装验证',body:'本机测试'})
   const {active}=await api('/interview',{op:'start',title:'模拟面试'})
   assert.equal(active.total,3)
   await api('/interview',{op:'draft',id:active.id,step:0,answer:'draft'})
   const {item}=await api('/mistakes',{op:'add',subject:'英语一',stem:'安装验证',rightAnswer:'参考内容',cause:'审题陷阱',dueDay:'2000-01-01'})
   assert.equal((await browse('due')).items[0].id,item.id)
   const {ref,version,answer}=await api('/recall',{op:'start',scope:'weak'})
   assert.equal(answer,undefined)
   assert.equal((await api('/recall',{op:'reveal',ref,version})).answer,'参考内容')
   await api('/recall',{op:'rate',ref,version,rating:1})
   await api('/mistakes',{op:'update',id:item.id,dueDay:'2099-01-01'})
  }else{
   assert.equal((await api('/interview',{op:'load'})).active.draft,'draft')
   assert((await api('/reading',{op:'list'})).rows.some(x=>x.title==='安装验证'))
   const {items,counts}=await browse('active')
   assert.equal(counts.due,0)
   assert.equal(items[0].dueDay,'2099-01-01')
   assert.equal(items[0].wrongCount,1)
   assert.equal(items[0].passStreak,0)
   assert((await api('/recall',{op:'summary'})).retryAt>0)
  }
 }finally{
  clearTimeout(deadline)
  if(proc.exitCode===null&&proc.signalCode===null){const done=once(proc,'exit');proc.kill();await done}
 }
}
await check(true)
await check(false)
console.log('Installed runtime, reading library, review schedule, interview bank and persistent drafts verified')

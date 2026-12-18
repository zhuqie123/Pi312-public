import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
const dir=mkdtempSync(tmpdir()+'/pi-sidebar-')
let s,token,url
async function start(){
 s=spawn(process.execPath,['--import','./mock-fetch.mjs','server.mjs'],{stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:'0',PI312_HOME:dir,NO_OPEN:'1',DEEPSEEK_API_KEY:'test-placeholder'}})
 url=(await once(s.stdout,'data'))[0].toString().trim()
 token=(await(await fetch(url)).text()).match(/name="token" content="([^"]+)/)[1]
}
async function post(path,thread,fresh=false){
 const r=await fetch(url+'/'+path,{method:'POST',headers:{origin:url,'x-study':token},body:JSON.stringify({thread,body:'守恒',question:'讲一讲',fresh})})
 const data=await r.json();assert(r.ok,data.error);return data
}
const req=async(path,body={})=>{
 const r=await fetch(url+'/'+path,{method:'POST',headers:{origin:url,'x-study':token},body:JSON.stringify(body)})
 const obj=await r.json()
 if(!r.ok)throw Error(obj.error)
 return obj
}
try{
 await start()
 const {calendar:c}=await req('state')
 const day=c.tomorrow,plan={start:540,budget:90,items:[]}
 assert.equal(c.outline.length,7)
 assert.ok(c.outline.every(s=>s.chapters.length>0))
 assert.equal(c.catalog['c4-5-3'].label.includes('信号检测论'),true)
 const ask={op:'chat',day,text:'做题',history:[],plan}
 const r=await req('calendar',ask)
 assert.equal(r.message,'想做哪一套？')
 const reply=await req('calendar',{...ask,text:'2025 单选题',history:[[ask.text,r.message]]})
 assert.equal(reply.plan.items[0].done,false)
 assert.equal((await req('state')).calendar.nextPlan,null)
 const save={op:'save',day,version:0,plan:reply.plan}
 await assert.rejects(req('calendar',{...save,plan:{...reply.plan,budget:50}}),/超出/)
 await assert.rejects(req('calendar',{...save,plan:{...plan,items:[{kind:'做题',id:'y2029',min:30}]}}),/目录/)
 await req('calendar',save)
 await assert.rejects(req('calendar',save),/刷新/)
 console.log('七科目录、排课追问、草稿校验、超时与版本冲突通过')
 assert.equal((await post('side','card:5')).answer,'模拟回答 0')
 assert.equal((await post('side','card:5')).answer,'模拟回答 1')
 assert.equal((await post('side','card:6')).answer,'模拟回答 0')
 s.kill();await once(s,'exit');await start()
 assert.equal((await req('state')).calendar.nextPlan.items[0].id,'y2025')
 assert.equal((await post('thread','card:5')).length,2)
 assert.equal((await post('side','card:5')).answer,'模拟回答 2')
 assert.equal((await post('side','card:5',true)).answer,'模拟回答 0')
 console.log('模拟侧栏、不同考点、跨重启续问、不带历史通过')
 const futureDay='2026-12-25'
 await assert.rejects(req('calendar',{op:'save',day:'2026-02-30',version:0,plan:reply.plan}),/日期无效/)
 const savedFuture=await req('calendar',{op:'save',day:futureDay,version:0,plan:reply.plan})
 assert.equal((await req('state')).calendar.days[futureDay].items[0].id,'y2025')
 await req('calendar',{op:'clear',day:futureDay,version:savedFuture.version})
 assert.equal((await req('state')).calendar.days[futureDay],undefined)
 await req('calendar',{op:'save',day:futureDay,version:0,plan:reply.plan})
 await req('study',{kind:'brain',k:10,value:true})
 assert.equal((await fetch(url+'/brain3d.js')).status,200)
 assert.equal((await fetch(url+'/harness.js')).status,200)
 assert.equal((await fetch(url+'/vendor/three.module.js')).status,200)
 assert.equal((await fetch(url+'/vendor/three.core.js')).status,200)
 const tCreated=await req('tasks',{op:'create',title:'晨间简报',action:'digest',target:'home',time:'08:30',repeat:'daily',note:'检查到期考点'})
 const tid=tCreated.id
 assert(tCreated.items.some(x=>x.id===tid&&x.enabled))
 const tRan=await req('tasks',{op:'run',id:tid})
 assert(tRan.log.summary.includes('待复习考点'))
 assert.equal(tRan.unread,1)
 const tAck=await req('tasks',{op:'ack',id:tRan.log.id})
 assert.equal(tAck.unread,0)
 const sess=await req('sessions',{op:'local',title:'脑区测试',userText:'/brain 海马',reply:'已聚焦海马',tools:[{id:'t1',name:'brain',label:'打开 3D 脑模型',summary:'海马'}],canvas:{view:'brain',regionId:10}})
 assert(sess.sessionId)
 s.kill();await once(s,'exit');await start()
 const afterRestart=await req('state')
 assert.equal(afterRestart.calendar.days[futureDay].items[0].id,'y2025')
 assert.equal(afterRestart.desk.weak[10],true)
 assert(afterRestart.tasks.items.some(x=>x.id===tid))
 assert(afterRestart.sessions.some(x=>x.id===sess.sessionId))
 const loadedSess=await req('sessions',{op:'get',sessionId:sess.sessionId})
 assert.equal(loadedSess.messages.length,2)
 // Inspect pre-installed Agent Kit (7 domain skills incl. exam-grader, 19 tools, contrastive teaching + 4-tier memory protocol)
 const kitInfo=await req('harness/kit',{op:'inspect',uiContext:{canvas:'brain',summary:'3D 脑区模型（正在查看：海马）'}})
 assert.equal(kitInfo.skills.length,7)
 assert(kitInfo.skills.some(x=>x.name==='exam-grader'))
 assert.equal(kitInfo.tools.length,19)
 assert(kitInfo.assembledPreview.includes('HARNESS_MEMORY_PROTOCOL')&&kitInfo.assembledPreview.includes('讲授概念必做易混区分')&&kitInfo.assembledPreview.includes('exam-grader')&&kitInfo.assembledPreview.includes('3D 脑区模型（正在查看：海马）'))
 assert(kitInfo.diagnostic.profileGaps.length>=3)
 const qsApi=await req('questions',{limit:5})
 assert(Array.isArray(qsApi))
 // Verify Tier 3 Structured Memory CRUD, deduplication, contextual activation & resolution
 const mem1=await req('harness/kit',{op:'addMemory',kind:'misconception',subject:'普通心理学',tags:['海马','杏仁核'],importance:2,content:'容易混淆海马陈述性记忆巩固与杏仁核情绪加工'})
 assert.equal(mem1.item.merged,false)
 const mem1Dup=await req('harness/kit',{op:'addMemory',kind:'misconception',subject:'普通心理学',tags:['海马'],importance:2,content:'容易混淆海马陈述性记忆巩固与杏仁核情绪加工'})
 assert.equal(mem1Dup.item.merged,true)
 const mem2=await req('harness/kit',{op:'addMemory',kind:'mnemonic',subject:'心理统计学',tags:['方差分析','正态'],importance:2,content:'方差分析前提口诀：正态独立方差齐'})
 const memPin=await req('harness/kit',{op:'addMemory',kind:'preference',importance:3,content:'每次讲完概念后先出一道简短闭卷自测题'})
 const actBrain=await req('harness/kit',{op:'inspect',queryText:'海马和杏仁核怎么区分'})
 assert(actBrain.memorySystem.activated.allActivated.some(m=>m.id===mem1.item.id))
 assert(actBrain.memorySystem.activated.allActivated.some(m=>m.id===memPin.item.id))
 assert(!actBrain.memorySystem.activated.allActivated.some(m=>m.id===mem2.item.id))
 const actStat=await req('harness/kit',{op:'inspect',queryText:'方差分析的前提假设是什么'})
 assert(actStat.memorySystem.activated.allActivated.some(m=>m.id===mem2.item.id))
 assert(!actStat.memorySystem.activated.allActivated.some(m=>m.id===mem1.item.id))
 await req('harness/kit',{op:'resolveMemory',id:mem1.item.id,note:'已能准确区分'})
 const afterResolve=await req('harness/kit',{op:'inspect',queryText:'海马和杏仁核怎么区分'})
 assert(!afterResolve.memorySystem.activated.allActivated.some(m=>m.id===mem1.item.id))
 assert.equal(afterResolve.memorySystem.activated.totalResolved,1)
 // Full multi-turn Agent Loop SSE test + Post-Turn Autonomous Memory Consolidation test
 let loopCalls=0,autoMemCalls=0,hintRequest
 const mockLLM=createServer(async(mreq,mres)=>{
  let body='';for await(const b of mreq)body+=b
  const sendChunk=(delta,finish_reason=null)=>mres.write('data: '+JSON.stringify({id:'h'+Date.now(),object:'chat.completion.chunk',model:'mock-agent',choices:[{index:0,delta,finish_reason}]})+'\n\n')
  mres.writeHead(200,{'Content-Type':'text/event-stream'})
  if(body.includes('单独提示测试')){
   hintRequest=JSON.parse(body)
   sendChunk({role:'assistant',content:'先考虑每位被试经历几种条件。'})
   sendChunk({},'stop')
   return mres.end('data: [DONE]\n\n')
  }
  if(body.includes('Post-Turn Memory Consolidator')){
   autoMemCalls++
   sendChunk({role:'assistant',content:JSON.stringify({
    shouldUpdate:true,
    summary:'自动更新考生画像：二轮强化，同步考期 2026-12-20 与每日 180m',
    learnerState:{stage:'二轮强化',weaknesses:['实验心理学','心理统计学'],nextPriorities:['优先攻克混合实验设计与方差分析'],examDate:'2026-12-20',dailyMinutes:180,rhythmAssessment:'每日可稳定投入 3 小时'},
    memories:[{kind:'followup',subject:'实验心理学',tags:['混合设计','交互作用'],importance:2,content:'待复查 2×2 混合设计交互作用判别'}]
   })})
   sendChunk({},'stop')
   return mres.end('data: [DONE]\n\n')
  }
  if(body.includes('我今年 12 月 20 号考 312')){
   // Deliberately answer WITHOUT calling any memory tool -> verify Harness engine auto-consolidates!
   sendChunk({role:'assistant',content:'好的，明白了你的备考时间和薄弱科，我们可以从混合实验设计开始突破。'})
   sendChunk({},'stop')
   return mres.end('data: [DONE]\n\n')
  }
  loopCalls++
  if(loopCalls===1){
   assert(body.includes('HARNESS_MEMORY_PROTOCOL'))
   assert(body.includes('neuro-anatomy'))
   assert(body.includes('3D 脑区模型（正在查看：海马）'))
   sendChunk({role:'assistant',tool_calls:[
    {index:0,id:'c1',type:'function',function:{name:'load_skill',arguments:JSON.stringify({name:'neuro-anatomy'})}},
    {index:1,id:'c2',type:'function',function:{name:'set_plan',arguments:JSON.stringify({steps:[{title:'加载脑区教学技能',status:'done'},{title:'打开 3D 脑模型聚焦海马并记笔记',status:'in_progress'}]})}}
   ]})
   sendChunk({},'tool_calls')
  }else if(loopCalls===2){
   assert(body.includes('3D 脑区解剖教学技能'))
   sendChunk({role:'assistant',tool_calls:[
    {index:0,id:'c3',type:'function',function:{name:'open_brain_3d',arguments:JSON.stringify({region:'海马',preset:'xray'})}},
    {index:1,id:'c4',type:'function',function:{name:'update_memory',arguments:JSON.stringify({target:'memory',mode:'append',content:'海马负责陈述性记忆巩固，区分杏仁核情绪加工'})}}
   ]})
   sendChunk({},'tool_calls')
  }else{
   sendChunk({role:'assistant',content:'已在右侧为你聚焦海马并沉淀记忆。'})
   sendChunk({},'stop')
  }
  mres.end('data: [DONE]\n\n')
 })
 mockLLM.listen(0,'127.0.0.1');await once(mockLLM,'listening')
 try{
  const streamRes=await fetch(url+'/harness/stream',{
   method:'POST',
   headers:{origin:url,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({message:'带我学海马并记住这个易混点',key:'mock-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+mockLLM.address().port,uiContext:{canvas:'brain',summary:'3D 脑区模型（正在查看：海马）'}})
  })
  assert.equal(streamRes.status,200)
  const sseText=await streamRes.text()
  assert(sseText.includes('event: loop_phase'))
  assert(sseText.includes('event: plan'))
  assert(sseText.includes('已加载技能「neuro-anatomy」'))
  assert(sseText.includes('已在右侧聚焦 3D 脑模型：海马'))
  assert(sseText.includes('已写入长期记忆'))
  assert(sseText.includes('event: done'))
  assert.equal(loopCalls,3)
  assert.equal(autoMemCalls,0) // main turn already updated memory -> no redundant post-turn pass!

  // Second turn: main model does NOT call memory tool -> Harness engine MUST run Post-Turn Memory Consolidator automatically!
  const autoRes=await fetch(url+'/harness/stream',{
   method:'POST',
   headers:{origin:url,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({message:'我今年 12 月 20 号考 312，每天能学 3 小时，目前实验心理学和统计最薄弱',key:'mock-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+mockLLM.address().port})
  })
  assert.equal(autoRes.status,200)
  const autoSse=await autoRes.text()
  assert(autoSse.includes('event: memory_updated'))
  assert(autoSse.includes('底层记忆引擎 · 自动更新'))
  assert.equal(autoMemCalls,1)

  assert(!sseText.includes('"view":"agent"')&&!autoSse.includes('"view":"agent"'))
  const hint=await fetch(url+'/harness/stream',{
   method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({sessionId:JSON.parse(autoSse.match(/event: session\ndata: (.*)/)[1]).session.id,
    message:'给我一个具体提示',key:'mock-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+mockLLM.address().port,
    uiContext:{canvas:'quiz',hintBody:'单独提示测试，如何区分被试内和被试间？'}})
  })
  const hintSse=await hint.text()
  assert(hintSse.includes('先考虑每位被试经历几种条件。'))
  assert(!hintRequest.tools?.length)
  assert(!/HARNESS_MEMORY_PROTOCOL|我今年 12 月 20 号|待复查 2×2/.test(JSON.stringify(hintRequest)))
  assert.equal(autoMemCalls,1)
  const afterMem=await req('harness/kit',{op:'inspect'})
  assert(afterMem.docs.memory.includes('海马负责陈述性记忆巩固'))
  assert(afterMem.docs.memory.includes('待复查 2×2 混合设计交互作用判别'))
  assert(afterMem.docs.learnerState.includes('二轮强化')&&afterMem.docs.learnerState.includes('实验心理学'))
  assert(afterMem.docs.profile.includes('2026-12-20')&&afterMem.docs.profile.includes('180 分钟/天'))
  assert.equal(afterMem.diagnostic.profileGaps.length,0)
  const latestState=await req('state')
  assert.equal(latestState.desk.prefs.exam,'2026-12-20')
  assert.equal(latestState.desk.prefs.minutes,180)
 }finally{mockLLM.close()}
 console.log('多日期日历、定时任务调度执行、3D脑资源与 Harness 多会话持久化通过')
 console.log('Agent 底层记忆引擎（硬注入 + 回合末自动反思巩固 + 考期预算自动同步）与多轮 Loop 通过')
}finally{s?.kill()}

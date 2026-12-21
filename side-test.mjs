import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {patchMarkdownSection} from './vault-sync.mjs'
import {tmpdir} from 'node:os'
const dir=mkdtempSync(tmpdir()+'/pi-sidebar-')
let s,token,url
async function start(extraEnv={}){
 s=spawn(process.execPath,['--import','./mock-fetch.mjs','server.mjs'],{stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:'0',PI312_HOME:dir,NO_OPEN:'1',DEEPSEEK_API_KEY:'test-placeholder',...extraEnv}})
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
 // Inspect pre-installed Agent Kit (7 active skills under 312-psych, 32 tools incl. always-on web_search, course briefs, lazy course packs, backbone KB compiler)
 const kitInfo=await req('harness/kit',{op:'inspect',uiContext:{canvas:'brain',summary:'3D 脑区模型（正在查看：海马）'}})
 assert.equal(kitInfo.skills.length,7)
 assert(kitInfo.skills.some(x=>x.name==='exam-grader'))
 assert.equal(kitInfo.contextBudget.totalEligibleTools,39)
 const admKit=await req('harness/kit',{op:'inspect',queryText:'我的院校最新招生要求'})
 assert(admKit.tools.some(t=>t.name==='track_admissions'))
 assert(!kitInfo.tools.some(t=>t.name==='track_admissions'))
 const admRecord=await req('admissions',{op:'save',school:'甲大学',program:'心理学',year:'2027',line:'330',minimum:'349',deadline:'2027-03-17'})
 assert.equal((await req('state')).admissions.rows[0].id,admRecord.id)
 await assert.rejects(req('admissions',{op:'save',...admRecord.rows[0],version:'stale'}),/已修改/)
 assert(kitInfo.tools.length<39&&kitInfo.deferredTools.length>0)
 const allKitTools=[...kitInfo.tools,...kitInfo.deferredTools]
 assert(allKitTools.some(x=>x.name==='query_kb_graph')&&allKitTools.some(x=>x.name==='read_kb_node')&&allKitTools.some(x=>x.name==='patch_kb_section')&&allKitTools.some(x=>x.name==='manage_mistakes')&&allKitTools.some(x=>x.name==='activate_tools')&&allKitTools.some(x=>x.name==='web_search')&&allKitTools.some(x=>x.name==='save_course_brief')&&allKitTools.some(x=>x.name==='load_course_brief')&&allKitTools.some(x=>x.name==='toggle_subject_module')&&allKitTools.some(x=>x.name==='analyze_uploaded_sources')&&allKitTools.some(x=>x.name==='compile_kb_from_sources')&&allKitTools.some(x=>x.name==='load_course_pack')&&allKitTools.some(x=>x.name==='save_course_pack')&&allKitTools.some(x=>x.name==='configure_exam_profile'))
 assert(kitInfo.contextBudget&&kitInfo.contextBudget.withinBudget===true&&kitInfo.contextBudget.installedCourses>=12)
 assert(kitInfo.assembledPreview.includes('HARNESS_MEMORY_PROTOCOL')&&kitInfo.assembledPreview.includes('从学生思路讲课')&&kitInfo.assembledPreview.includes('exam-grader')&&kitInfo.assembledPreview.includes('3D 脑区模型（正在查看：海马）'))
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
 const lessons=[],contextRequests=[]
 let loopCalls=0,autoMemCalls=0,hintRequest
 const mockLLM=createServer(async(mreq,mres)=>{
  let body='';for await(const b of mreq)body+=b
  const sendChunk=(delta,finish_reason=null)=>mres.write('data: '+JSON.stringify({id:'h'+Date.now(),object:'chat.completion.chunk',model:'mock-agent',choices:[{index:0,delta,finish_reason}]})+'\n\n')
  mres.writeHead(200,{'Content-Type':'text/event-stream'})
  if(body.includes('上下文验证')&&!body.includes('Post-Turn Memory Consolidator')){
   contextRequests.push(JSON.parse(body))
   sendChunk({role:'assistant',content:'试着说明行为频率的变化。[1]'})
   sendChunk({},'stop')
   return mres.end('data: [DONE]\n\n')
  }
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
  if(body.includes('教学验证')){
   const req=JSON.parse(body)
   lessons.push(req)
   if(lessons.length===1){
    sendChunk({role:'assistant',tool_calls:[{index:0,id:'teach1',type:'function',function:{name:'get_teaching_context',arguments:'{"k":0}'}}]})
    sendChunk({},'tool_calls')
   }else{
    sendChunk({role:'assistant',content:'你做判断时，先看的是哪个条件？'})
    sendChunk({},'stop')
   }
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
  const teach=async(message,uiContext,sessionId)=>{
   const res=await fetch(url+'/harness/stream',{method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({message,uiContext,sessionId,model:'mock-agent',key:'test-key',baseUrl:'http://127.0.0.1:'+mockLLM.address().port})})
   const sse=await res.text()
   assert(sse.includes('event: done'),sse.slice(-400))
   return JSON.parse(sse.match(/event: session\ndata: (.*)/)[1]).session.id
  }
  // Exercise actual model payloads. Long histories stay on disk, with isolated reading turns.
  let thread
  for(let i=0;i<10;i++){
   const row=await req('sessions',{op:'local',sessionId:thread,userText:'普通对话'+i+'问'.repeat(500),reply:'答'.repeat(700)+'末尾追问'+i+'？'})
   thread=row.sessionId
  }
  const article=await req('reading',{op:'save',title:'资料限定标题',body:'负强化使行为增加。'+'段落'.repeat(5000)})
  const reader={canvas:'reading',selection:[{id:article.id}]}
  await teach('上下文验证：负强化',reader,thread)
  const isolated=JSON.stringify(contextRequests[0].messages)
  assert(!contextRequests[0].tools?.length)
  assert.match(isolated,/负强化使行为增加/)
  assert.doesNotMatch(isolated,/普通对话|HARNESS_MEMORY_PROTOCOL|末尾追问/)
  assert(isolated.length<2600)
  const stored=(await req('sessions',{op:'get',sessionId:thread})).messages.at(-1).reading
  const restored=await req('reading',{op:'resume',selection:stored.selection})
  assert.equal(restored.sources[0].id,article.id)
  assert.equal(contextRequests.length,1)
  await teach('上下文验证：行为频率呢？',{canvas:'reading',selection:restored.sources},thread)
  assert.match(JSON.stringify(contextRequests[1].messages),/试着说明行为频率/)
  await teach('上下文验证：我想问一下，为什么？',null,thread)
  assert.equal(autoMemCalls,1)
  const normal=contextRequests[2].messages
  const recent=JSON.stringify(normal.at(-1).content)
  assert(recent.length<2800)
  assert.match(recent,/末尾追问9/)
  assert.doesNotMatch(recent,/普通对话0|负强化|试着说明行为频率/)
  assert.doesNotMatch(JSON.stringify(normal),/资料限定标题|逐月掌握规划与月考|画像待补充缺口/)
  const history=await req('sessions',{op:'get',sessionId:thread})
  assert.equal(history.messages.length,26)
  assert.equal(history.messages[1].content,'答'.repeat(700)+'末尾追问0？')
  assert.doesNotMatch(history.session.summary,/负强化|试着说明行为频率/)
  await teach('教学验证：请讲讲这个概念',{canvas:'kb',k:0,teach:'concept'})
  assert.equal(lessons.length,2)
  assert(JSON.stringify(lessons[0].messages).includes('【概念课】'))
  assert(JSON.stringify(lessons[0].messages).includes('先让学生找题眼'))
  assert(lessons[1].messages.some(x=>x.role==='tool'&&JSON.stringify(x).includes('教学起点')))
  assert(!lessons[0].tools.some(t=>t.function.name==='record_review'))
  const ix=latestState.schedule.find(x=>x.k===0).q
  const answer=latestState.bank[0][ix][2]
  const tried=await req('attempt',{k:0,q:ix,pick:(answer+1)%3,conf:3,reason:'只根据分组数量作判断'})
  const lessonId=await teach('教学验证：讲这道题',{canvas:'quiz',review:{kind:'builtin',id:tried.attemptId}})
  const sent=JSON.stringify(lessons.at(-1).messages)
  assert(sent.includes('【讲题课】')&&sent.includes('高信心答错')&&sent.includes('只根据分组数量作判断'))
  await teach('我当时只注意组数',null,lessonId)
  assert(JSON.stringify(lessons.at(-1).messages).includes('已提交作答'))
  await teach('教学验证：讲讲这个概念',{canvas:'kb',k:1,teach:'concept'})
  assert(!JSON.stringify(lessons.at(-1).messages).includes('只根据分组数量作判断'))
  assert.equal((await req('state')).desk.list.find(t=>t.k===0).count,latestState.desk.list.find(t=>t.k===0).count+1)
  const newlyWrong=(await req('state')).mistakes.items.find(m=>m.topicK===0&&m.sourceKind==='builtin')
  assert.equal(newlyWrong.reason,'只根据分组数量作判断')
  await req('mistakes',{op:'delete',id:newlyWrong.id})
  console.log('个性化教学工具实调、跨轮题目关联、会话隔离与讲课不记通关通过')
 }finally{mockLLM.close()}

 // Persistent API & Model Config across restarts + endpoint isolation + masking + clear
 let seenAuth=''
 const authLLM=createServer(async(mreq,mres)=>{
  seenAuth=mreq.headers.authorization||''
  for await(const _ of mreq){}
  mres.writeHead(200,{'Content-Type':'text/event-stream'})
  mres.write('data: '+JSON.stringify({id:'a1',object:'chat.completion.chunk',model:'saved-model',choices:[{index:0,delta:{role:'assistant',content:'已使用本机记住的密钥完成回答。'},finish_reason:null}]})+'\n\n')
  mres.write('data: '+JSON.stringify({id:'a2',object:'chat.completion.chunk',model:'saved-model',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
  mres.end('data: [DONE]\n\n')
 })
 authLLM.listen(0,'127.0.0.1');await once(authLLM,'listening')
 try{
  const customUrl='http://127.0.0.1:'+authLLM.address().port
  s.kill();await once(s,'exit');await start({DEEPSEEK_API_KEY:'',PI312_BASE_URL:''})
  const emptyState=await req('state')
  assert.equal(emptyState.hasKey,false)
  assert.equal(emptyState.modelConfig.hasSavedKey,false)

  // Save DeepSeek key, switch DeepSeek preset without retyping key -> key kept
  const ds1=await req('model-config',{op:'save',preset:'deepseek-flash',key:'sk-deepseek-secret-1234'})
  assert.equal(ds1.modelConfig.hasSavedKey,true)
  assert.equal(ds1.modelConfig.keyHint,'sk-d…1234')
  const ds2=await req('model-config',{op:'save',preset:'deepseek-v4-pro',key:''})
  assert.equal(ds2.modelConfig.hasSavedKey,true)
  assert.equal(ds2.modelConfig.preset,'deepseek-v4-pro')

  // Switching to custom URL without new key MUST clear old key (endpoint isolation)
  const sw=await req('model-config',{op:'save',preset:'custom',baseUrl:customUrl,model:'saved-model',key:''})
  assert.equal(sw.endpointChanged,true)
  assert.equal(sw.modelConfig.hasSavedKey,false)

  // Save custom key, restart server on a new random port, verify persistence without exposing plaintext
  await req('model-config',{op:'save',preset:'custom',baseUrl:customUrl,model:'saved-model',key:'sk-custom-secret-9999'})
  s.kill();await once(s,'exit');await start({DEEPSEEK_API_KEY:'',PI312_BASE_URL:''})
  const persisted=await req('state')
  assert.equal(persisted.hasKey,true)
  assert.equal(persisted.modelConfig.preset,'custom')
  assert.equal(persisted.modelConfig.baseUrl,customUrl)
  assert.equal(persisted.modelConfig.model,'saved-model')
  assert.equal(persisted.modelConfig.keyHint,'sk-c…9999')
  assert(!JSON.stringify(persisted).includes('sk-custom-secret-9999'))

  // Call streamChat with empty key & matching baseUrl -> succeeds with persisted Authorization header
  const okStream=await fetch(url+'/harness/stream',{
   method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({message:'你好',key:'',model:'saved-model',baseUrl:customUrl})
  })
  const okText=await okStream.text()
  assert(okText.includes('已使用本机记住的密钥完成回答'))
  assert.equal(seenAuth,'Bearer sk-custom-secret-9999')

  // Call streamChat with empty key & DIFFERENT baseUrl -> rejected (no cross-host key leak)
  const badStream=await fetch(url+'/harness/stream',{
   method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({message:'你好',key:'',model:'other',baseUrl:'http://127.0.0.1:1'})
  })
  const badText=await badStream.text()
  assert(badText.includes('event: error'))

  // Clear saved key -> resets completely
  const cleared=await req('model-config',{op:'clear'})
  assert.equal(cleared.hasKey,false)
  assert.equal(cleared.modelConfig.hasSavedKey,false)
 }finally{authLLM.close()}

 // 10. Mastery-Driven Monthly Roadmap, Monthly/Stage Exams, New-Month Recalibration & Agent Tools
 {
  const st0=await req('state')
  const today=st0.today,curM=today.slice(0,7)
  const [cy,cm]=curM.split('-').map(Number)
  const prevM=cm===1?(cy-1)+'-12':cy+'-'+String(cm-1).padStart(2,'0')
  const nextM=cm===12?(cy+1)+'-01':cy+'-'+String(cm+1).padStart(2,'0')

  // Guardrail rejects chore-only plans when strictMastery is enabled
  await assert.rejects(()=>req('calendar',{
   op:'saveRoadmap',strictMastery:true,
   months:[{month:curM,phase:'基础构建',masteryTargets:[{subject:'普通心理学',outcome:'刷完1000题',criterion:'做完所有题目'}]}]
  }),/掌握什么/)

  // Save previous month (unfinished carryover) + current month (pre-planned in previous month -> triggers new-month recalibration!) + next month (with personalized stage exam)
  const prevDate=prevM+'-20',curExamDate=curM+'-28',nextExamDate=nextM+'-25',stageExamDate=nextM+'-28'
  await req('calendar',{
   op:'saveRoadmap',strictMastery:true,
   months:[
    {
     month:prevM,phase:'起步诊断',focusSubjects:['普通心理学'],calibratedAt:prevDate,
     masteryTargets:[{id:'p1',subject:'普通心理学',outcome:'能闭卷区分感觉阈限与信号检测论 d′/β 的操作定义',criterion:'闭卷抽背 L2+ 且易混题正确率 ≥ 80%',done:false}],
     monthlyExam:{date:prevM+'-28',title:'上月掌握度月考',scope:'感觉与知觉核心易混点',format:'20道单选+1道10分简答'}
    },
    {
     month:curM,phase:'基础构建',focusSubjects:['普通心理学','实验心理学'],calibratedAt:prevDate,
     masteryTargets:[
      {id:'c1',subject:'普通心理学',outcome:'能用三组对比例子独立区分情景、语义与程序记忆',criterion:'对应考点卡闭卷抽背达 L2+',done:false},
      {id:'c2',subject:'实验心理学',outcome:'能独立判断 2×2 混合设计中的主效应与交互作用并识别额外变量',criterion:'312 实验设计题踩点 ≥ 18/25',done:false}
     ],
     monthlyExam:{date:curExamDate,title:'本月掌握度月考',scope:'记忆系统与混合实验设计',format:'25道易混选择+2道简答'}
    },
    {
     month:nextM,phase:'专题攻坚',focusSubjects:['实验心理学','心理统计学'],calibratedAt:prevDate,
     masteryTargets:[{id:'n1',subject:'心理统计学',outcome:'能按数据结构独立选定 t 检验、ANOVA 与卡方检验并说明前提条件',criterion:'10 道选型情境题正确率 ≥ 90%',done:false}],
     monthlyExam:{date:nextExamDate,title:'下月掌握度月考',scope:'统计选型与假设检验',format:'20道单选+1道统计计算综合'},
     stageExam:{date:stageExamDate,title:'方法科跨模块阶段验收考',scope:'普心+实心+统计综合迁移',format:'半套312真题结构限时90分钟',reason:'按你的跨考基础，在完成方法科核心底座后做一次综合验收'}
    }
   ]
  })

  const st1=await req('state')
  assert.equal(Object.keys(st1.calendar.roadmap).length,3)
  assert.equal(st1.calendar.recalibration.needsRecalibration,true)
  assert.equal(st1.calendar.recalibration.carryoverTargets.length,1)
  assert.equal(st1.calendar.monthExams[curExamDate]?.[0]?.type,'monthly')
  assert.equal(st1.calendar.monthExams[stageExamDate]?.[0]?.type,'stage')

  // Verify live Tier 2 system snapshot includes roadmap & new-month recalibration alert
  const kit1=await req('harness/kit',{op:'inspect'})
  assert(kit1.snapshot.includes('逐月掌握规划与月考/阶段考'))
  assert(kit1.snapshot.includes('新月动态校准提醒'))

  // Toggle mastery target & record monthly exam result & confirm calibration
  await req('calendar',{op:'toggleTarget',month:curM,targetId:'c1'})
  await req('calendar',{op:'recordExamResult',month:curM,examType:'monthly',status:'done',scoreNote:'选择22/25，实验设计交互作用踩点19/25',masteredIds:['c2']})
  await req('calendar',{op:'confirmCalibration',month:curM,note:'已按本月实测结果确认掌握目标'})

  // Restart server to verify SQLite persistence
  s.kill();await once(s,'exit');await start()
  const st2=await req('state')
  assert.equal(st2.calendar.recalibration.needsRecalibration,false)
  assert.equal(st2.calendar.roadmap[curM].masteryTargets.every(t=>t.done),true)
  assert.equal(st2.calendar.roadmap[curM].monthlyExam.status,'done')
  assert(st2.calendar.roadmap[curM].monthlyExam.scoreNote.includes('19/25'))

  // Agent tool integration: mock LLM calls save_monthly_roadmap with examDate sync
  let rmCalls=0
  const rmLLM=createServer(async(mreq,mres)=>{
   const chunks=[];for await(const c of mreq)chunks.push(c)
   rmCalls++
   mres.writeHead(200,{'content-type':'text/event-stream'})
   if(rmCalls===1){
    const tcArgs=JSON.stringify({
     examDate:(cy+1)+'-12-19',
     calibrationNote:'结合考生跨考背景制定次年考研逐月掌握起点',
     months:[{
      month:curM,phase:'一轮筑基',focusSubjects:['普通心理学'],
      masteryTargets:[{id:'a1',subject:'普通心理学',outcome:'能闭卷辨析短时记忆与工作记忆四成分模型并解释实验证据',criterion:'闭卷抽背 L2+ 且易混题 ≥ 85%'}],
      monthlyExam:{date:curExamDate,title:'Agent 定制月考',scope:'记忆模型与易混辨析',format:'20单选+2简答'}
     }]
    })
    mres.write('data: '+JSON.stringify({id:'r1',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:'tc_rm1',type:'function',function:{name:'save_monthly_roadmap',arguments:tcArgs}}]},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'r2',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
   }else{
    mres.write('data: '+JSON.stringify({id:'r3',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{role:'assistant',content:'已按「掌握什么」原则为你写入逐月规划与月考，并同步考日。'},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'r4',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
   }
   mres.end('data: [DONE]\n\n')
  })
  rmLLM.listen(0,'127.0.0.1');await once(rmLLM,'listening')
  try{
   const rmStream=await fetch(url+'/harness/stream',{
    method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({message:'帮我规划明年考研的逐月掌握目标',key:'test-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+rmLLM.address().port})
   })
   const rmTxt=await rmStream.text()
   assert(rmTxt.includes('save_monthly_roadmap'))
   assert(rmTxt.includes('已按「掌握什么」原则为你写入逐月规划与月考'))
   const st3=await req('state')
   assert.equal(st3.desk.prefs.exam,(cy+1)+'-12-19')
   assert.equal(st3.calendar.roadmap[curM].monthlyExam.title,'Agent 定制月考')
  }finally{rmLLM.close()}

  // 11. Weekly Mastery Plan + Markdown Node + Question-Backed Knowledge Backlinks
  await assert.rejects(()=>req('calendar',{
   op:'saveWeek',strictMastery:true,
   plan:{week:today,focus:'刷题周',masteryTargets:[{subject:'普通心理学',outcome:'看完普心第五章',criterion:'看完视频'}]}
  }),/掌握什么/)
  const wkRes=await req('calendar',{
   op:'saveWeek',strictMastery:true,
   plan:{
    week:today,focus:'攻克记忆三系统与混合实验设计',
    masteryTargets:[{id:'w1',subject:'普通心理学',outcome:'能用三组实例闭卷区分情景、语义与程序记忆',criterion:'抽背达 L2+ 且易混题 ≥ 85%'}],
    weeklyCheck:{scope:'记忆三系统易混辨析'}
   }
  })
  assert(wkRes.saved.week)
  await req('calendar',{op:'toggleWeekTarget',week:today,targetId:'w1'})
  await req('calendar',{op:'recordWeekCheck',week:today,status:'done',scoreNote:'3/3 全对'})

  // Save Markdown node & verify real .md file written under data dir
  const mdSaved=await req('study',{kind:'markdown',k:3,chapter:'第六章 记忆',body:'## 核心要点\n\n区分情景、语义与程序记忆，参见 [[误导信息效应]]。'})
  assert(mdSaved.file&&mdSaved.file.endsWith('.md'))
  assert(existsSync(mdSaved.file))

  // Question-backed knowledge backlinks (/kb-links)
  const lkAdded=await req('kb-links',{op:'add',fromK:3,toK:4,evidence:'2025年真题第12题中情景记忆与误导信息效应干扰对比'})
  assert(lkAdded.id>0)
  const st4=await req('state')
  assert.equal(st4.calendar.weeklyRoadmap[st4.calendar.currentWeek].masteryTargets[0].done,true)
  assert.equal(st4.calendar.weeklyRoadmap[st4.calendar.currentWeek].weeklyCheck.status,'done')
  assert.equal(st4.desk.list.find(x=>x.k===3).chapter,'第六章 记忆')
  assert(st4.qbank.linksByK[3]?.some(x=>x.toK===4&&x.evidence.includes('2025年真题')))
  assert(st4.qbank.linksByK[4]?.some(x=>x.toK===3))
  await req('kb-links',{op:'remove',id:lkAdded.id})

  // 12. Universal Kaoyan Exam Profile Switching (e.g. 408 CS + Public Courses + Custom Freeform Calendar Slot + Paper Import)
  const epRes=await req('exam-profile',{preset:'408-cs',examName:'2027 考研 · 408 计算机',subjects:['政治','英语一','数学一','数据结构','计算机组成原理','操作系统','计算机网络']})
  assert.equal(epRes.examProfile.preset,'408-cs')
  assert(epRes.examProfile.subjects.includes('操作系统')&&epRes.examProfile.subjects.includes('英语一'))
  const csCard1=await req('study',{kind:'card',subject:'操作系统',chapter:'进程与线程',level:'L2',name:'进程与线程对比',prompt:'区分进程与线程资源分配与调度',answer:'进程是资源分配基本单位，线程是CPU调度基本单位'})
  const csCard2=await req('study',{kind:'card',subject:'操作系统',chapter:'死锁',level:'L2',name:'死锁与饥饿区别',prompt:'对比死锁必要条件与饥饿现象',answer:'死锁需互斥、占有并等待、非抢占、循环等待四个必要条件'})
  await req('paper-import',{year:'2025',sourceName:'2025年408真题',rows:'1\t操作系统\t单选\t下列关于进程与线程调度以及死锁与饥饿区别的叙述正确的是\t进程是调度单位\t线程共享地址空间\t饥饿一定导致死锁\t死锁只需两个条件\tB\t线程共享进程地址空间，饥饿与死锁不同'})
  // Custom freeform slot on calendar for public course / 408
  const csDay=st4.calendar.tomorrow
  const curCsPlan=st4.calendar.days[csDay]
  await req('calendar',{op:'save',day:csDay,version:curCsPlan?.version||0,plan:{start:540,budget:120,items:[{kind:'学习',title:'操作系统 · 进程同步与PV操作',min:45,goal:'能独立写出生产者-消费者PV原语'},{kind:'做题',title:'2025年英语一阅读 Text 1-2',part:'阅读与翻译',min:45,goal:'分析错项定位依据'}]}})
  s.kill();await once(s,'exit');await start()
  const st5=await req('state')
  assert.equal(st5.examProfile.preset,'408-cs')
  assert.equal(st5.examProfile.examName,'2027 考研 · 408 计算机')
  assert(st5.calendar.days[csDay].items[0].title.includes('PV操作'))
  assert(st5.qbank.linksByK[csCard1.k]?.some(x=>x.toK===csCard2.k&&x.questions.some(q=>q.source==='2025年408真题')))

  // 13. Scalable Multi-Course Registry, O(1) Bounded Context, Turn-Scoped Routing & Dynamic Tool/Skill Gating
  assert(st5.coursePacks.length>=12)
  const slice408=await req('course-packs',{op:'slice',courseId:'408-cs',section:'confusables'})
  assert(slice408.confusables.some(([p])=>p.includes('进程 vs 线程')))

  // Create disk-backed custom self-proposition course pack & mount 5 courses simultaneously
  const customCp=await req('course-packs',{
   op:'save',id:'custom-801-econ',code:'801',name:'801 西方经济学（自命题）',
   subjects:['微观经济学','宏观经济学'],
   confusables:[['需求变动 vs 需求量变动','价格变化引起点移动，非价格因素引起整条需求曲线平移']],
   mount:true
  })
  assert.equal(customCp.saved.id,'custom-801-econ')
  assert(existsSync(dir+'/agent/courses/custom-801-econ.json'))

  await req('exam-profile',{mountedCourses:['pub-politics','pub-english','pub-math','408-cs','custom-801-econ']})
  const memOs=await req('harness/kit',{op:'addMemory',kind:'misconception',subject:'操作系统',tags:['死锁','银行家'],importance:2,content:'容易混淆死锁四个必要条件与饥饿现象'})
  const memPol=await req('harness/kit',{op:'addMemory',kind:'mnemonic',subject:'政治',tags:['马原','主要矛盾'],importance:2,content:'主要矛盾管做事情抓重点，矛盾主要方面管看问题辨性质'})

  // Turn-scoped routing on OS query: stays strictly within O(1) budget & never dumps unmounted courses!
  const kitOs=await req('harness/kit',{op:'inspect',queryText:'操作系统死锁四个必要条件怎么预防'})
  assert.equal(kitOs.contextBudget.withinBudget,true)
  assert(kitOs.contextBudget.installedCourses>=13)
  assert.equal(kitOs.contextBudget.mountedCourses.length,5)
  assert(kitOs.contextBudget.savedByLazyLoadChars>8000)
  assert(kitOs.contextBudget.focusCourses.some(c=>c.id==='408-cs'))
  assert(kitOs.contextBudget.focusSubjects.includes('操作系统'))
  assert(kitOs.snapshot.includes('本轮路由焦点课程【408 计算机】'))
  assert(!kitOs.assembledPreview.includes('唐律疏议')&&!kitOs.assembledPreview.includes('临床病例分析')&&!kitOs.assembledPreview.includes('论证有效性分析'))
  assert(kitOs.memorySystem.activated.allActivated.some(m=>m.id===memOs.item.id))
  assert(!kitOs.memorySystem.activated.allActivated.some(m=>m.id===memPol.item.id))

  // Turn-scoped routing on Politics query: activates Politics & suppresses OS memory
  const kitPol=await req('harness/kit',{op:'inspect',queryText:'马原主要矛盾和主要方面怎么区分'})
  assert(kitPol.contextBudget.focusCourses.some(c=>c.id==='pub-politics'))
  assert(kitPol.memorySystem.activated.allActivated.some(m=>m.id===memPol.item.id))
  assert(!kitPol.memorySystem.activated.allActivated.some(m=>m.id===memOs.item.id))

  // Dynamic Tool & Skill Gating on law-master (interactive: []): gates OFF open_brain_3d, statistics_calc & neuro-anatomy, plus defers non-core tools!
  await req('exam-profile',{preset:'law-master'})
  const kitLaw=await req('harness/kit',{op:'inspect',queryText:'间接故意和过于自信过失的区别'})
  assert.equal(kitLaw.skills.length,6)
  assert(!kitLaw.skills.some(x=>x.name==='neuro-anatomy'))
  assert.equal(kitLaw.contextBudget.gatedSkills,1)
  assert.equal(kitLaw.contextBudget.totalEligibleTools,37)
  assert(kitLaw.tools.length<=15&&kitLaw.deferredTools.length>=15)
  assert(kitLaw.contextBudget.savedByToolRoutingChars>4500)
  const allLawTools=[...kitLaw.tools,...kitLaw.deferredTools]
  assert(!allLawTools.some(t=>t.name==='open_brain_3d')&&!allLawTools.some(t=>t.name==='statistics_calc'))
  assert(!kitLaw.snapshot.includes('薄弱脑区'))

  // Agent tool call: lazy load_course_pack slice during live loop
  let cpCalls=0,seenSliceInLoop=false
  const cpLLM=createServer(async(mreq,mres)=>{
   let b='';for await(const c of mreq)b+=c
   cpCalls++
   mres.writeHead(200,{'content-type':'text/event-stream'})
   if(cpCalls===1){
    mres.write('data: '+JSON.stringify({id:'cp1',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:'tc_cp1',type:'function',function:{name:'load_course_pack',arguments:JSON.stringify({courseId:'law-master',section:'confusables'})}}]},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'cp2',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
   }else{
    if(b.includes('间接故意 vs 过于自信过失'))seenSliceInLoop=true
    mres.write('data: '+JSON.stringify({id:'cp3',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{role:'assistant',content:'已按需加载法硕易混库：二者认识因素相同，核心分界在意志因素（放任 vs 轻信能避免）。'},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'cp4',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
   }
   mres.end('data: [DONE]\n\n')
  })
  cpLLM.listen(0,'127.0.0.1');await once(cpLLM,'listening')
  try{
   const cpRes=await fetch(url+'/harness/stream',{
    method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({message:'查一下法硕高频易混点',key:'test-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+cpLLM.address().port})
   })
   const cpTxt=await cpRes.text()
   assert(cpTxt.includes('已按需加载「法律硕士联考」· confusables'))
   assert.equal(seenSliceInLoop,true)
  }finally{cpLLM.close()}

  // 14. Backbone-First Knowledge Compilation: Pick Best Textbook Backbone + Incremental Sub-Node Enrichment + Personal Note Preservation
  await req('exam-profile',{preset:'312-psych'})
  const uploadDoc=async(filename,text)=>{
   const r=await fetch(url+'/import',{method:'POST',headers:{origin:url,'x-study':token,filename:encodeURIComponent(filename)},body:Buffer.from(text,'utf8')})
   const j=await r.json();assert(r.ok,j.error);return j
  }
  await uploadDoc('教培整体讲义 · 普通心理学全书强化.md',[
   '第一章 心理学概述',
   '1.1 研究对象与心理现象',
   '普通心理学研究正常成年人的心理现象一般规律，涵盖心理过程（认知、情绪情感、意志）与个性心理（倾向性与特征），是整个心理学学科体系的基础框架。',
   '1.2 心理学主要研究方法',
   '包括观察法、测验法、相关法、实验法与个案法，其中实验法通过严格操纵自变量与控制额外变量，是唯一能确定因果关系的核心方法。',
   '第二章 心理的神经生理机制',
   '2.1 神经元与突触传递',
   '神经元由胞体、树突与轴突构成，信息在单个神经元内以电信号（动作电位，全或无定律）传导，在神经元之间通过突触以化学神经递质传递。',
   '第六章 记忆',
   '6.1 工作记忆四成分模型',
   '巴德利提出工作记忆由中央执行系统、语音环路、视空间画板与情景缓冲器四个成分组成，强调对当前信息的在线加工与动态操作，区别于仅负责被动存储的短时记忆。'
  ].join('\n'))
  await uploadDoc('考前速背口诀 · 记忆与神经补充.md',[
   '第六章 记忆',
   '6.1 工作记忆四成分模型',
   '口诀：中语视情四兄弟。重点区分语音环路负责言语复述，视空间画板负责心理旋转与空间表象。',
   '6.2 前瞻记忆',
   '指对未来要执行任务的记忆，分为基于事件的前瞻记忆（看到邮筒寄信）与基于时间的前瞻记忆（下午三点吃药）。'
  ].join('\n'))
  await uploadDoc('真题 · 2025年312真题题本.txt',[
   '1. 下列关于工作记忆模型的叙述正确的是',
   'A. 由阿特金森提出 B. 包含中央执行系统 C. 与长时记忆无关 D. 仅被动储存',
   '2. 下列属于基于事件的前瞻记忆的是',
   'A. 十点钟开会 B. 看到超市买牛奶 C. 半小时关火 D. 每天八点背书',
   '3. 神经元之间传递信息主要依靠',
   'A. 电信号全或无 B. 化学神经递质 C. 髓鞘跳跃 D. 树突棘'
  ].join('\n'))

  const ana=await req('kb-compile',{op:'analyze',subject:'普通心理学'})
  assert.equal(ana.recommendedBySubject['普通心理学'].recommendedBackbone.name,'教培整体讲义 · 普通心理学全书强化.md')
  assert(ana.sources.find(x=>x.name==='教培整体讲义 · 普通心理学全书强化.md').role==='backbone')
  assert(ana.sources.find(x=>x.name==='考前速背口诀 · 记忆与神经补充.md').role==='supplement')
  assert(ana.sources.find(x=>x.name==='真题 · 2025年312真题题本.txt').role==='exam_paper')
  assert.equal(ana.sources.find(x=>x.name==='真题 · 2025年312真题题本.txt').backboneScore,0)

  // Step A: Build backbone skeleton from full textbook
  const autoBb=await req('kb-compile',{op:'auto',sourceName:'教培整体讲义 · 普通心理学全书强化.md',subject:'普通心理学'})
  assert.equal(autoBb.mode,'backbone')
  assert(autoBb.results[0].createdCount>=3)
  const wmNode=autoBb.state.desk.list.find(t=>!t.archived&&t.name.includes('工作记忆四成分模型'))
  assert(wmNode&&wmNode.chapter==='第六章 记忆')

  // Save user's handwritten personal note -> MUST be 100% preserved across incremental enrichment!
  await req('study',{kind:'personal',k:wmNode.k,body:'我手写的个人口诀：中语视情四成分'})

  // Step B: Enrich from small supplement material -> updates existing node + locally expands missing sub-node!
  const enrichRes=await req('kb-compile',{op:'auto',sourceName:'考前速背口诀 · 记忆与神经补充.md',subject:'普通心理学'})
  assert.equal(enrichRes.mode,'enrich')
  assert.equal(enrichRes.results[0].updatedCount,1)
  assert.equal(enrichRes.results[0].expandedCount,1)
  assert.equal(enrichRes.results[0].preservedPersonalCount,1)

  const wmAfter=enrichRes.state.desk.list.find(t=>t.k===wmNode.k)
  assert(wmAfter.markdown.includes('巴德利提出工作记忆'))
  assert(wmAfter.markdown.includes('## 补充深化 · 考前速背口诀 · 记忆与神经补充.md'))
  assert.equal(wmAfter.personal,'我手写的个人口诀：中语视情四成分')
  const pmNode=enrichRes.state.desk.list.find(t=>!t.archived&&t.name.includes('前瞻记忆'))
  assert(pmNode&&pmNode.chapter==='第六章 记忆')

  // Exam paper auto-compile is safely rejected from backbone building
  const examSkip=await req('kb-compile',{op:'auto',sourceName:'真题 · 2025年312真题题本.txt',subject:'普通心理学'})
  assert.equal(examSkip.skippedExamPaper,true)

  // 15. Structured 4-Unit Exam Confirmation (Politics / Foreign / Major 1 / Major 2) & Dynamic Subject Page Generation + PROFILE.md Sync
  const slotA=await req('exam-profile',{
   examSlots:{politics:{mode:'101'},foreign:{mode:'en1'},major1:{mode:'math1'},major2:{mode:'408-cs'}},
   slotsConfirmed:true,
   examDate:'2027-12-20'
  })
  assert.equal(slotA.examProfile.slotsConfirmed,true)
  assert.equal(slotA.state.desk.prefs.exam,'2027-12-20')
  const kitAfterSlotA=await req('harness/kit',{op:'inspect'})
  assert(kitAfterSlotA.docs.profile.includes('目标考试日期**：2027-12-20'))
  assert(kitAfterSlotA.docs.profile.includes('408 计算机'))
  assert(!kitAfterSlotA.diagnostic.profileGaps.some(g=>g.includes('目标考试日期')))
  assert.deepEqual(slotA.examProfile.subjectPages.map(p=>p.id),['major','foreign','politics'])
  assert.equal(slotA.examProfile.subjectPages[1].subtitle,'201 英语（一）')
  assert(slotA.examProfile.subjectPages[0].subjects.includes('数学一')&&slotA.examProfile.subjectPages[0].subjects.includes('操作系统'))
  assert(!slotA.examProfile.subjectPages[0].interactive.includes('brain'))

  // Combination B: No politics + English II + 199 Management -> ONLY Major & Foreign pages (no Politics!)
  const slotB=await req('exam-profile',{
   examSlots:{politics:{mode:'none'},foreign:{mode:'en2'},major1:{mode:'199-mgmt'},major2:{mode:'none'}},
   slotsConfirmed:true
  })
  assert.deepEqual(slotB.examProfile.subjectPages.map(p=>p.id),['major','foreign'])
  assert.equal(slotB.examProfile.subjectPages[1].subtitle,'204 英语（二）')
  assert(!slotB.examProfile.mountedCourses.includes('pub-politics'))

  // Combination C: Other foreign language (203 Japanese) + Custom self-proposition Major 1 & Major 2 + No Politics
  const slotC=await req('exam-profile',{
   examSlots:{
    politics:{mode:'none'},
    foreign:{mode:'other',customName:'203 日语'},
    major1:{mode:'custom',customName:'615 文学基础',customSubjects:['中国古代文学','现当代文学']},
    major2:{mode:'custom',customName:'815 文学理论'}
   },
   slotsConfirmed:true
  })
  assert.deepEqual(slotC.examProfile.subjectPages.map(p=>p.id),['major','foreign'])
  assert.equal(slotC.examProfile.subjectPages[1].subtitle,'203 日语')
  assert(slotC.examProfile.subjects.includes('中国古代文学')&&slotC.examProfile.subjects.includes('815 文学理论')&&slotC.examProfile.subjects.includes('203 日语'))

  // 16. Always-On Web Search Tool + Disk-Isolated Course Cognitive Briefs (Zero Memory Pollution) + Consent-Driven Opt-In Presets
  const brSaved=await req('course-briefs',{
   op:'save',pageId:'major',courseTitle:'408 计算机学科专业基础',
   summary:'覆盖数据结构、组成原理、操作系统与计算机网络四门核心课程',
   examFormat:'闭卷笔试 · 180分钟 · 满分150分',
   questionTypes:[{type:'单项选择题',count:'40题',score:'80分'},{type:'综合应用题',count:'7题',score:'70分'}],
   textbooks:[{name:'王道考研四科单科复习指导',role:'主干讲义',note:'结构清晰适合搭骨架'}],
   pastPaperNotes:'2009年至今统考真题极具参考价值',
   suggestedModules:[{id:'stats_calc',reason:'含数学与概率统计可按需开启'}],
   sources:[{title:'408 考试大纲',url:'https://example.com/408'}]
  })
  assert(existsSync(dir+'/agent/course-briefs/major.json'))
  assert.equal(brSaved.brief.suggestedModules.length,1)
  assert.deepEqual(brSaved.brief.enabledModules,[]) // AI suggests, NEVER auto-enables!
  const kitCheck=await req('harness/kit',{op:'inspect'})
  assert(!kitCheck.docs.memory.includes('王道考研四科单科复习指导')) // Zero Tier 3 personal memory pollution!
  const modOn=await req('course-briefs',{op:'toggleModule',pageId:'major',moduleId:'stats_calc',enable:true})
  assert.deepEqual(modOn.brief.enabledModules,['stats_calc'])
  const modOff=await req('course-briefs',{op:'toggleModule',pageId:'major',moduleId:'stats_calc',enable:false})
  assert.deepEqual(modOff.brief.enabledModules,[])

  // 17. Three-Vault Partitioned Knowledge Base (专业课知识库 / 外语知识库 / 政治知识库) on Disk & API
  await req('exam-profile',{examSlots:{politics:{mode:'101'},foreign:{mode:'en1'},major1:{mode:'math1'},major2:{mode:'408-cs'}},slotsConfirmed:true})
  const vMajor=await req('study',{kind:'card',subject:'操作系统',chapter:'死锁',level:'L2',name:'银行家算法安全序列',prompt:'判断安全状态的条件',answer:'存在一个能使所有进程顺利完成的资源分配序列'})
  const vForeign=await req('study',{kind:'card',subject:'英语一',chapter:'长难句',level:'L2',name:'倒装与强调句型',prompt:'区分强调句与定语从句',answer:'去掉 It is ... that 后句子完整即为强调句'})
  const vPol=await req('study',{kind:'card',subject:'政治',chapter:'马原',level:'L2',name:'矛盾的同一性与斗争性',prompt:'二者如何辩证统一',answer:'同一性是有条件的相对的，斗争性是无条件的绝对的'})
  const mdM=await req('study',{kind:'markdown',k:vMajor.k,chapter:'死锁',body:'## 安全序列\n检测系统是否处于安全状态。'})
  const mdF=await req('study',{kind:'markdown',k:vForeign.k,chapter:'长难句',body:'## 强调句识别\n去掉 It is ... that 验证完整句。'})
  const mdP=await req('study',{kind:'markdown',k:vPol.k,chapter:'马原',body:'## 同一性与斗争性\n寓于关系与相互联结。'})
  assert(mdM.file.includes('/知识库/专业课/'))
  assert(mdF.file.includes('/知识库/外语/'))
  assert(mdP.file.includes('/知识库/政治/'))
  const stV=await req('state')
  assert.equal(stV.desk.list.find(x=>x.k===vMajor.k).vault,'major')
  assert.equal(stV.desk.list.find(x=>x.k===vForeign.k).vault,'foreign')
  assert.equal(stV.desk.list.find(x=>x.k===vPol.k).vault,'politics')

  // 18. Textbook-Import Guidance Protocol + @Mention KB Node Context Injection (explicit mentionedKs + text @name fallback)
  const kitGuide=await req('harness/kit',{op:'inspect'})
  assert(kitGuide.assembledPreview.includes('先引导导入教材')&&kitGuide.assembledPreview.includes('导入资料'))
  let mentionSeen=''
  const mLLM=createServer(async(mreq,mres)=>{
   let b='';for await(const c of mreq)b+=c
   if(!b.includes('Post-Turn Memory Consolidator'))mentionSeen=b
   mres.writeHead(200,{'content-type':'text/event-stream'})
   mres.write('data: '+JSON.stringify({id:'m1',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',content:'已收到你艾特的两个节点，帮你对比讲解。'},finish_reason:null}]})+'\n\n')
   mres.write('data: '+JSON.stringify({id:'m2',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
   mres.end('data: [DONE]\n\n')
  })
  mLLM.listen(0,'127.0.0.1');await once(mLLM,'listening')
  try{
   const mRes=await fetch(url+'/harness/stream',{
    method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({
     message:'帮我对比讲一下 @银行家算法安全序列 和 @矛盾的同一性与斗争性',
     mentionedKs:[vMajor.k],
     key:'test-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+mLLM.address().port
    })
   })
   await mRes.text()
   assert(mentionSeen.includes('<MENTIONED_KB_NODES>'))
   assert(mentionSeen.includes('检测系统是否处于安全状态'))
   assert(mentionSeen.includes('寓于关系与相互联结'))
   assert(mentionSeen.includes('学生本轮 @ 艾特的知识库节点'))
  }finally{mLLM.close()}

  // 19. Context Slimming Audit + Mid-Loop Dynamic activate_tools Hot-Loading + Smart Post-Turn Consolidator Gating
  const slimKit=await req('harness/kit',{op:'inspect',queryText:'对比一下经典条件作用和操作性条件作用'})
  assert.equal(slimKit.contextBudget.withinBudget,true)
  assert(slimKit.contextBudget.totalChars<5500,'System prompt should stay slim (<5500 chars), got '+slimKit.contextBudget.totalChars)
  assert(slimKit.contextBudget.totalWireTokens<5000,'Full wire tokens should stay slim (<5000), got '+slimKit.contextBudget.totalWireTokens)
  assert.equal(slimKit.tools.length,12)
  assert(slimKit.deferredTools.length>=18)
  assert(slimKit.contextBudget.savedByToolRoutingChars>4500)

  let dynCalls=0,dynConsolidator=0,turn1HasSched=true,turn2HasSched=false
  const dynLLM=createServer(async(mreq,mres)=>{
   let b='';for await(const c of mreq)b+=c
   mres.writeHead(200,{'content-type':'text/event-stream'})
   if(b.includes('Post-Turn Memory Consolidator')){
    dynConsolidator++
    mres.write('data: '+JSON.stringify({id:'dc',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',content:'{"shouldUpdate":false}'},finish_reason:'stop'}]})+'\n\n')
    return mres.end('data: [DONE]\n\n')
   }
   const parsed=JSON.parse(b)
   const toolNames=(parsed.tools||[]).map(t=>t.function?.name||t.name)
   dynCalls++
   if(dynCalls===1){
    turn1HasSched=toolNames.includes('manage_scheduled_task')
    mres.write('data: '+JSON.stringify({id:'d1',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:'tc_act1',type:'function',function:{name:'activate_tools',arguments:JSON.stringify({groups:['schedule']})}}]},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'d2',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
   }else if(dynCalls===2){
    turn2HasSched=toolNames.includes('manage_scheduled_task')
    mres.write('data: '+JSON.stringify({id:'d3',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:'tc_sch1',type:'function',function:{name:'manage_scheduled_task',arguments:JSON.stringify({op:'list'})}}]},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'d4',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
   }else{
    mres.write('data: '+JSON.stringify({id:'d5',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',content:'已按需动态解锁并查询了定时任务列表。'},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'d6',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
   }
   mres.end('data: [DONE]\n\n')
  })
  dynLLM.listen(0,'127.0.0.1');await once(dynLLM,'listening')
  try{
   const dynRes=await fetch(url+'/harness/stream',{
    method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({message:'帮我处理一下这件事',key:'test-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+dynLLM.address().port})
   })
   const dynTxt=await dynRes.text()
   assert.equal(turn1HasSched,false,'schedule tool should be deferred on Turn 1')
   assert.equal(turn2HasSched,true,'schedule tool should hot-load on Turn 2 after activate_tools')
   assert(dynTxt.includes('已解锁工具组：定时任务调度'))
   assert(dynTxt.includes('当前共 '))
   assert.equal(dynConsolidator,0,'pure non-signal turn should skip Post-Turn Memory Consolidator')
  }finally{dynLLM.close()}

  // 20. AI-Native Unified Mistake Book: Add, Deduplicate, Auto-Vault, Live Snapshot, Variant Transfer Mastery & Agent Tool
  const mb1=await req('mistakes',{op:'add',subject:'政治',sourceLabel:'肖1000',stem:'关于矛盾同一性与斗争性的说法正确的是？',myAnswer:'A',rightAnswer:'BC',highConf:true})
  assert.equal(mb1.item.vault,'politics')
  assert.equal(mb1.item.wrongCount,1)
  assert.equal(mb1.item.highConf,true)
  // Duplicate stem bumps wrongCount -> stubborn!
  const mbDup=await req('mistakes',{op:'add',subject:'政治',sourceLabel:'肖1000',stem:'关于矛盾同一性与斗争性的说法正确的是？',myAnswer:'D',rightAnswer:'BC'})
  assert.equal(mbDup.item.merged,true)
  assert.equal(mbDup.item.id,mb1.item.id)
  assert.equal(mbDup.item.wrongCount,2)
  // AI updates cause & trapNote, verify live snapshot shows mistake book stats and tool auto-mounts on mistake queries
  await req('mistakes',{op:'update',id:mb1.item.id,cause:'概念混淆',trapNote:'同一性是有条件的相对的，斗争性是无条件的绝对的'})
  const mbKit=await req('harness/kit',{op:'inspect',queryText:'复盘一下我的错题本'})
  assert(mbKit.tools.some(t=>t.name==='manage_mistakes'))
  assert(mbKit.snapshot.includes('错题本')&&mbKit.snapshot.includes('重复出错 1'))
  // Regular concept query keeps manage_mistakes deferred (0 bloat!)
  const mbOffKit=await req('harness/kit',{op:'inspect',queryText:'介绍一下感觉记忆的容量'})
  assert(!mbOffKit.tools.some(t=>t.name==='manage_mistakes'))
  // First regular pass -> scheduled +3d; variant transfer pass -> mastered!
  const mbRev1=await req('mistakes',{op:'review',id:mb1.item.id,passed:true,variantPassed:false})
  assert.equal(mbRev1.item.status,'active')
  const mbRev2=await req('mistakes',{op:'review',id:mb1.item.id,passed:true,variantPassed:true})
  assert.equal(mbRev2.item.status,'mastered')
  assert.equal(mbRev2.stats.mastered,1)
  assert.equal(mbRev2.stats.active,0)

  // 21. File-Over-App Bidirectional Vault Sync + Human-Sovereign Lock + Mistake->KB Back-Sync + Plan [[Node]] Links + AI File Tools
  // A. Human-sovereign section lock rejects AI overwrite
  assert.throws(()=>patchMarkdownSection('## 我的笔记与口诀\n\n这是我手写的珍贵口诀',{section:'我的笔记与口诀',mode:'replace',content:'AI覆盖',allowHumanWrite:false}),/人类主权区/)
  // B. Drop a brand-new .md file directly on disk (simulating Obsidian) -> auto-imported into live KB!
  const extDir=dir+'/知识库/外语/英语一/阅读技巧'
  mkdirSync(extDir,{recursive:true})
  const extFile=extDir+'/长难句倒装识别.md'
  writeFileSync(extFile,'---\ntitle: 长难句倒装识别\nlevel: L2\n---\n\n## 核心要点\n\n否定词置于句首触发部分倒装，关联 [[银行家算法安全序列]]。\n\n## 我的笔记与口诀\n\n否定放句首，助动提到主语前。\n','utf8')
  const synced1=await req('vault-sync',{})
  assert(synced1.imported>=1)
  const extNode=synced1.state.desk.list.find(t=>!t.archived&&t.name==='长难句倒装识别')
  assert(extNode&&extNode.vault==='foreign'&&extNode.subject==='英语一'&&extNode.chapter==='阅读技巧')
  assert.equal(extNode.personal,'否定放句首，助动提到主语前。')
  assert(synced1.state.qbank.linksByK[extNode.k]?.some(x=>x.toK===vMajor.k&&x.evidence.includes('[[双链]]')))
  // C. Edit the .md file externally again -> reverse-syncs into SQLite!
  const rawAfterStamp=readFileSync(extFile,'utf8')
  assert(rawAfterStamp.includes('id: k_'+extNode.k))
  writeFileSync(extFile,rawAfterStamp+'\n## 我的笔记与口诀\n\n更新后的个人手写口诀：Only+状语也要倒装。\n','utf8')
  // Replace section cleanly to simulate Obsidian user edit
  writeFileSync(extFile,patchMarkdownSection(rawAfterStamp,{section:'我的笔记与口诀',mode:'replace',content:'更新后的个人手写口诀：Only+状语也要倒装。',allowHumanWrite:true}),'utf8')
  const synced2=await req('vault-sync',{})
  assert(synced2.updated>=1)
  assert.equal(synced2.state.desk.list.find(t=>t.k===extNode.k).personal,'更新后的个人手写口诀：Only+状语也要倒装。')
  // D. Mistake linked to KB node -> writes 错题本/*.md AND back-patches KB node .md with wrong_count & 错题与真题轨迹!
  const mbLinked=await req('mistakes',{op:'add',subject:'英语一',sourceLabel:'2025英语一',stem:'Never before had the researchers seen such a pattern.',myAnswer:'A',rightAnswer:'C',cause:'审题陷阱',trapNote:'漏看句首 Never before 引发的部分倒装',topicK:extNode.k})
  assert(mbLinked.item.id>0)
  const extAfterMb=readFileSync(extFile,'utf8')
  assert(extAfterMb.includes('wrong_count: 1'))
  assert(extAfterMb.includes('## 错题与真题轨迹')&&extAfterMb.includes('漏看句首 Never before'))
  assert(mbLinked.state.desk.list.find(t=>t.k===extNode.k).wrongCount===1)
  // E. Monthly plan target with [[长难句倒装识别]] -> writes 规划/*.md AND enriches live linkedNodes!
  const curMonthStr=synced2.state.today.slice(0,7)
  await req('calendar',{
   op:'saveRoadmap',strictMastery:true,
   months:[{
    month:curMonthStr,phase:'阅读攻坚',focusSubjects:['英语一'],
    masteryTargets:[{id:'v1',subject:'英语一',outcome:'能准确拆解 [[长难句倒装识别]] 并在外刊中定位主干',criterion:'3 道长难句变式全对'}],
    monthlyExam:{date:curMonthStr+'-28',title:'英语月考',scope:'外刊长难句',format:'2篇阅读'}
   }]
  })
  assert(existsSync(dir+'/规划/'+curMonthStr+'.md'))
  assert(readFileSync(dir+'/规划/'+curMonthStr+'.md','utf8').includes('[[长难句倒装识别]]'))
  const stLinkedPlan=await req('state')
  const linkedTarget=stLinkedPlan.calendar.roadmap[curMonthStr].masteryTargets[0]
  assert(linkedTarget.linkedNodes?.some(n=>n.k===extNode.k&&n.wrongCount===1))
  const planFile=dir+'/规划/'+curMonthStr+'.md'
  const planText=readFileSync(planFile,'utf8')
  writeFileSync(planFile,planText.replace('- [ ]','- [x]').replace('能准确拆解','能独立拆解'))
  const externalPlan=(await req('vault-sync')).state.calendar.roadmap[curMonthStr].masteryTargets[0]
  assert(externalPlan.done&&externalPlan.outcome.startsWith('能独立拆解'))
  assert(externalPlan.linkedNodes.some(n=>n.k===extNode.k))
  // F. AI live File-First tools: query_kb_graph + patch_kb_section (preserving human note!)
  let vfCalls=0
  const vfLLM=createServer(async(mreq,mres)=>{
   let b='';for await(const c of mreq)b+=c
   mres.writeHead(200,{'content-type':'text/event-stream'})
   if(b.includes('Post-Turn Memory Consolidator')){
    mres.write('data: '+JSON.stringify({id:'vc',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',content:'{"shouldUpdate":false}'},finish_reason:'stop'}]})+'\n\n')
    return mres.end('data: [DONE]\n\n')
   }
   vfCalls++
   if(vfCalls===1){
    mres.write('data: '+JSON.stringify({id:'v1',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',tool_calls:[
     {index:0,id:'tc_g1',type:'function',function:{name:'query_kb_graph',arguments:JSON.stringify({vault:'foreign',filter:'stubborn'})}},
     {index:1,id:'tc_p1',type:'function',function:{name:'patch_kb_section',arguments:JSON.stringify({k:extNode.k,section:'易混边界',mode:'replace',content:'区分部分倒装（否定副词居首）与全部倒装（方位介词短语居首）。'})}}
    ]},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'v2',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
   }else{
    mres.write('data: '+JSON.stringify({id:'v3',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{role:'assistant',content:'已通过图谱定位薄弱节点并补全易混边界，同时完好保留你的手写口诀。'},finish_reason:null}]})+'\n\n')
    mres.write('data: '+JSON.stringify({id:'v4',object:'chat.completion.chunk',model:'mock',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\n')
   }
   mres.end('data: [DONE]\n\n')
  })
  vfLLM.listen(0,'127.0.0.1');await once(vfLLM,'listening')
  try{
   const vfRes=await fetch(url+'/harness/stream',{
    method:'POST',headers:{origin:url,'x-study':token,'content-type':'application/json'},
    body:JSON.stringify({message:'查一下知识库图谱里薄弱节点并给它补易混边界',key:'test-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+vfLLM.address().port})
   })
   const vfTxt=await vfRes.text()
   assert(vfTxt.includes('知识图谱查询'))
   assert(vfTxt.includes('已精准更新「长难句倒装识别.md」的「## 易混边界」区块'))
   const finalDisk=readFileSync(extFile,'utf8')
   assert(finalDisk.includes('部分倒装')&&finalDisk.includes('Only+状语也要倒装'))
   assert.match(finalDisk,/\[\[MB-\d+_.*?\]\]/)
   const k=extNode.k
   await req('study',{kind:'review',k,level:1,rating:2,response:'部分倒装'})
   assert.match(readFileSync(extFile,'utf8'),/wrong_count: 1/)
   const before=(await req('state')).desk.list.find(t=>t.k===k)
   const raw=readFileSync(extFile,'utf8')
   writeFileSync(extFile,patchMarkdownSection(raw,{section:'我的笔记与口诀',mode:'replace',content:'',allowHumanWrite:true})+'\n## 自写区\n\n保留内容\n')
   const synced=await req('vault-sync')
   assert.equal(synced.state.desk.list.find(t=>t.k===k).personal,'')
   await assert.rejects(req('study',{kind:'markdown',k,body:before.markdown,version:before.version}),/外部修改/)
   await req('study',{kind:'review',k,level:1,rating:2,response:'未完成'})
   assert(!readFileSync(extFile,'utf8').includes('Only+状语'))
   assert(readFileSync(extFile,'utf8').includes('保留内容'))
   await req('mistakes',{op:'delete',id:mbLinked.item.id})
   assert.match(readFileSync(extFile,'utf8'),/wrong_count: 0/)
   assert(!readFileSync(extFile,'utf8').includes('[[MB-'))
   assert.throws(()=>patchMarkdownSection(raw,{section:'个人笔记',content:'覆盖'}),/学生本人/)
   assert.throws(()=>patchMarkdownSection(raw,{section:'AI 补充',content:'## 我的笔记\n覆盖'}),/区块/)
  }finally{vfLLM.close()}
 }

 console.log('多日期日历、定时任务调度执行、3D脑资源与 Harness 多会话持久化通过')
 console.log('Agent 底层记忆引擎（硬注入 + 回合末自动反思巩固 + 考期预算自动同步）与多轮 Loop 通过')
 console.log('API 与模型配置跨重启持久化、脱敏、跨端点隔离与一键清除通过')
 console.log('掌握导向逐月/周规划、月考/个性化阶段考、Markdown 节点与题目依据双链闭环通过')
 console.log('考研通用方向引擎（408/公共课/自命题切换、自由日程时段与跨学科题库双链）通过')
 console.log('多课程包 O(1) 上下文架构（12+预装与自命题磁盘包、按轮次路由、预算监控与动态技能/工具裁剪）通过')
 console.log('知识库主干选型与增量编译引擎（整体讲义定骨架 + 速背细分融入/局部扩充 + 真题过滤 + 个人口诀零覆盖）通过')
 console.log('四单元考研科目确认与动态科目页生成（专业课 / 外语 / 政治按需建页与不考剔除）通过')
 console.log('常开联网调研 + 独立课程基础认知档案（零个人记忆污染）+ 按需预设模块由用户决定开启通过')
 console.log('三大独立知识库分区（专业课知识库 / 外语知识库 / 政治知识库 · 磁盘与前端完全隔离）通过')
 console.log('按需提示教材导入、引用知识库节点与资料问答隔离通过')
 console.log('上下文全链路瘦身（System Prompt 去重 + 动态工具组按需热挂载 + 记忆巩固引擎智能门控）通过')
 console.log('AI 原生统一错题本（自动收题/去重累计/四分法归因/变式迁移消灭/按需挂载工具零膨胀）通过')
 console.log('File-Over-App 双向知识库引擎（外部 .md 反向同步/人类主权区锁死/错题与规划[[节点]]联动/AI文件工具链）通过')
}finally{s?.kill()}

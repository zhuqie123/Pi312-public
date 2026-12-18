import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {tutor} from './agent.mjs'
const home=mkdtempSync(tmpdir()+'/pi312-')
let server,url,token
async function start(){
 server=spawn(process.execPath,['server.mjs'],{env:{...process.env,NO_OPEN:'1',PORT:'0',PI312_HOME:home},stdio:['ignore','pipe','inherit']})
 url=(await once(server.stdout,'data'))[0].toString().trim()
 token=(await (await fetch(url)).text()).match(/name="token" content="([^"]+)/)[1]
}
async function post(route,p={},name=''){
 const res=await fetch(url+'/'+route,{method:'POST',headers:{'x-study':token,origin:url,filename:encodeURIComponent(name)},body:name?p:JSON.stringify(p)})
 const body=await res.json();if(!res.ok)throw Error(body.error);return body
}
await start()
let mock
try{
 assert.equal((await fetch(url+'/state',{method:'POST'})).status,403)
 await post('import','元认知判断和信心之间的关系','样例.md')
 assert.equal((await post('search',{query:'元认知',file:'样例.md'}))[0].id,4)
 await assert.rejects(post('import','重复','样例.md'))
 const attempt={k:0,q:0,pick:1,reason:'看错题',conf:3}
 assert.equal((await post('attempt',attempt)).ok,false)
 await assert.rejects(post('attempt',attempt))
 await post('attempt',{...attempt,q:1,hint:true})
 await post('attempt',{...attempt,k:2,pick:1})
 await post('note',{body:'验证笔记'})
 const f=(await post('export')).folder;await post('export');assert.equal(readdirSync(f).length,6)
 assert(readFileSync(f+'/'+readdirSync(f).find(n=>n.startsWith('02_')),'utf8').includes('验证笔记'))
 server.kill();await once(server,'exit');await start()
 const s=await post('state');assert.equal(s.total,3);assert.equal(s.schedule.find(x=>x.k===0).streak,0);assert.equal(s.schedule.find(x=>x.k===2).streak,1)
 if(process.env.TEST_PDF){assert((await post('import',readFileSync(process.env.TEST_PDF),'test.pdf')).n>0);console.log('PDF OK')}
 console.log('资料、权限检查、提示与复习、快照和重启持久化通过')
 const suite=await post('state')
 assert.equal(suite.cards.length,14);assert.equal(new Set(suite.cards.map(x=>x.subject)).size,7)
 assert.equal(suite.bank.flat().length,37)
 for(let i=0;i<14;i++){
 const card=suite.cards[i]
 const results=await post('search',{file:suite.pack,query:card.name})
 assert(results.some(x=>x.id===-i-1&&x.body.includes(card.answer)))
 for(const [q,item] of card.questions.entries()){
 const [t,o,a]=item;assert.equal(new Set(o.split('|')).size,3)
 const r=await post('attempt',{k:i+3,q,pick:a,reason:t,conf:2})
 assert.equal(r.ok,true)
 }
 }
 const folder=(await post('export')).folder
 const handout=readFileSync(folder+'/'+readdirSync(folder).find(n=>n.startsWith('01_')),'utf8')
 for(const c of suite.cards)assert(handout.includes(c.name)&&handout.includes(c.url))
 console.log('七科、28 题答题回写、14 卡检索与来源导出通过')
 const study=p=>post('study',p)
 const {k}=await study({kind:'card',subject:'发展心理学',level:'L2',name:'演练',prompt:'为什么',answer:'依据'})
 await study({kind:'personal',k,body:'我的原文'})
 await study({kind:'brain',k:4,value:true})
 await study({kind:'plan',minutes:30,subject:'发展心理学',energy:1})
 assert((await post('state')).desk.plan.includes(k))
 await study({kind:'review',k,rating:3,level:2,response:'答案'})
 await study({kind:'review',k,rating:3,level:2,response:'答案'})
 await study({kind:'diagnose',event:1,k:0,cause:'审题陷阱',reason:'看错'})
 await study({kind:'mark',k,value:true})
 server.kill();await once(server,'exit');await start()
 const d=(await post('state')).desk,t=d.list.find(t=>t.k===k)
 assert(t.archived&&d.weak[4]&&d.diagnoses[0].event===1)
 assert.equal(t.status,'模糊');assert.equal(t.personal,'我的原文');assert.equal(d.spent,8)
 assert.equal((await post('calc',{op:'normal',x:0,y:0,z:1})).result,0.5)
 await assert.rejects(post('calc',{op:'d',x:1,y:0,z:0}))
 if(process.env.TEST_OCR)assert((await post('ocr',readFileSync(process.env.TEST_OCR),'demo.png')).body.includes('发展心理学'))
 console.log('手册、排期、跨次记录、归档、统计与错因通过')
 let calls=0
 mock=createServer(async(req,res)=>{
 let str='';for await(const b of req)str+=b
 const audit={pass:true,unique:true,noLeak:true,readable:true,groundedInMaterial:true,requiresReasoning:true,reasoningChain:'先提取材料限定条件，再对照排除三个干扰项推出D',key:'D',reason:'根据题干条件作判断',options:Object.fromEntries([...'ABCD'].map(l=>[l,{wrong:l!=='D',plausible:true,source:1,evidence:'题干明确限定了条件',trap:'错误理解条件'+l}]))}
 const text=++calls===1?JSON.stringify({stem:'条件满足时选什么？',options:['甲','乙','丙','丁'],key:'D'}):calls===2?JSON.stringify(audit):'带学完成'
 if(calls<=2)assert(str.includes('错误且有迷惑性'))
 const data=JSON.parse(str)
 if(calls===3)assert(data.tools.some(t=>t.function.name==='study_record'))
 if(calls===4)assert(str.includes('演练'))
 if(calls===5)assert(str.includes('result'))
 const deltaTool={role:'assistant',tool_calls:[{index:0,id:'test'+calls,type:'function',function:calls===3?{name:'study_record',arguments:'{}'}:{name:'statistics',arguments:JSON.stringify({op:'z',x:10,y:5,z:2})}}]}
 const invoke=calls===3||calls===4
 res.writeHead(200,{'Content-Type':'text/event-stream'})
 for(const [delta,finish_reason] of [[invoke?deltaTool:{role:'assistant',content:text},null],[{},invoke?'tool_calls':'stop']])res.write('data: '+JSON.stringify({id:'t',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta,finish_reason}]})+'\n\n')
 res.end('data: [DONE]\n\n')
 })
 mock.listen(0,'127.0.0.1');await once(mock,'listening')
 const r=await tutor({key:'local-test',refs:[{body:'甲'}],question:'出题',mode:'变式',testUrl:'http://127.0.0.1:'+mock.address().port})
 assert.equal(calls,2);assert.match(r.solution,/^D ·/);assert.match(r.solution,/错误理解条件C/);console.log('Pi Agent 双会话生成与复核通过（模拟模型）')
 const result=await tutor({context:{考点:'演练'},key:'local-test',refs:[{body:'摘要'}],mode:'带学',question:'统计',testUrl:'http://127.0.0.1:'+mock.address().port})
 assert.equal(calls,5);assert.equal(result.answer,'带学完成');console.log('Pi 模拟工具链通过')
}finally{server.kill();mock?.close()}

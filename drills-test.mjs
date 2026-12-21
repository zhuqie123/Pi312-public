import {loadAttempt} from './teaching.mjs'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {drills} from './drills.mjs'
import {createLearning} from './learning.mjs'
import {importPaper,qbank} from './qbank.mjs'
const db=new DatabaseSync(':memory:')
const all=(sql,...args)=>db.prepare(sql).all(...args),run=(sql,...args)=>db.prepare(sql).run(...args)
const desk={subjects:['实验心理学'],list:[{k:1,name:'因素',answer:'资料',subject:'实验心理学'}]}
qbank({db,all})
const row='1\t实验心理学\t单选\t示例题\t甲\t乙\t丙\t丁\tA'
const put=rows=>importPaper({year:'2021',rows},desk,db,all,run)
assert.throws(()=>put(row+'\n'+row))
assert.equal(all('select * from exam_questions').length,0)
assert.equal(put(row).n,1)
db.exec('create table records(day,kind,k,data)')
let d=12
const date=(x=0)=>'2026-12-'+(d+x)
createLearning({db,all,run,date})
const service=drills({db,all,run,date,tutor:async()=>({answer:'模拟题',solution:'A 理由'}),searchAll:()=>[]})
const handle=p=>service.handle(p,desk)
const scope={k:1,text:'二因素',quote:'讨论'}
const pre=await handle({...scope,op:'preview'})
assert.equal(pre.refs.length,2)
await assert.rejects(handle({...scope,op:'create',key:'fake'}))
const q=await handle({...scope,op:'create',approved:pre.refs,key:'fake'})
assert.ok(!q.solution)
assert.equal(q.meta.topicK,1)
const answer=(pick,request)=>handle({op:'answer',id:q.id,pick,request,reason:'依据实验条件'})
const firstTry=await answer('B','first')
assert.equal(firstTry.recorded,true)
const evidence=loadAttempt({kind:'drill',id:firstTry.attemptId},all)
assert.equal(evidence.reason,'依据实验条件')
assert.equal(evidence.pick,'B')
assert.equal(evidence.k,1)
assert.equal((await answer('B','first')).recorded,false)
assert.ok((await answer('A','second')).due)
const cal={activity:{}},l={next:[]}
d++
service.annotate(cal,l,desk)
assert.equal(cal.log['2026-12-12'].length,2)
assert.equal(l.next[0].type,'drill')
assert.equal((await answer('A','third')).due,'')
const helped=await handle({op:'answer',id:q.id,pick:'A',assisted:true,request:'helped'})
assert.equal(helped.assisted,true)
assert.equal(helped.due,'2026-12-14')
console.log('Practice tests passed')
import {onlineQuery,searchWeb} from './network.mjs'
assert.equal(onlineQuery('联网搜索 皮亚杰'),'皮亚杰')
assert.equal(onlineQuery('别联网搜索'),undefined)
await assert.rejects(searchWeb('sample@example.invalid'))
const results=await searchWeb('测试',async u=>{
 if(!u.includes('bing.com'))throw Error('offline')
 return new Response('<item><title>练习</title><link>https://example.com/</link></item><item><title>bad</title><link>javascript:x</link></item>')
})
assert.equal(results.length,1)
console.log('Search fallback passed')
import {assessItem,draftItem,buildTrackDirective} from './item-check.mjs'
assert.throws(()=>draftItem(JSON.stringify({stem:'这是题干',key:'A',options:['甲','甲','乙','丙']})))
// Readability mechanical check: rejects awkward double-negative traps
assert.throws(()=>draftItem(JSON.stringify({stem:'下列不是不能不成立的判断是哪一项？',key:'A',options:['甲项说法','乙项说法','丙项说法','丁项说法']})),/双重否定|易懂/)
// Anti-verbatim-copy mechanical check: rejects long literal copy from passage/material
const enPassage='Many companies adopted remote work quickly, yet managers quietly worry that spontaneous collaboration among younger employees may erode over time even when short-term output looks healthy.'
assert.throws(()=>draftItem(JSON.stringify({
 passage:enPassage,
 stem:'What can be inferred from the passage about remote work?',
 options:[
  'spontaneous collaboration among younger employees may erode over time',
  'Short-term productivity falls immediately after remote policies start.',
  'Senior managers welcome fewer face-to-face meetings permanently.',
  'Younger workers refuse to communicate with experienced peers.'
 ],
 key:'A'
}),{requirePassage:true}),/照搬|思考推导/)
// Foreign track requires clear passage
assert.throws(()=>draftItem(JSON.stringify({stem:'What does the author imply?',key:'A',options:['Opt A text','Opt B text','Opt C text','Opt D text']}),{requirePassage:true}),/阅读材料/)

const audit={pass:true,unique:true,noLeak:true,readable:true,groundedInMaterial:true,requiresReasoning:true,reasoningChain:'先抓住材料中的转折条件，再推断作者隐含担忧而非表面产出',key:'A',reason:'依据题干给定条件',options:Object.fromEntries([...'ABCD'].map(l=>[l,{source:1,wrong:l!=='A',plausible:true,evidence:'具体的排除依据',trap:'干扰项的具体错误'+l}]))}
for(const change of [{wrong:false},{plausible:false},{trap:''},{source:2},{evidence:''}]){
 const r=structuredClone(audit)
 Object.assign(r.options.B,change)
 assert.throws(()=>assessItem({key:'A'},JSON.stringify(r),1))
}
// New mandatory quality gates: readable, groundedInMaterial, requiresReasoning, reasoningChain
for(const topChange of [{readable:false},{groundedInMaterial:false},{requiresReasoning:false},{reasoningChain:'原文直接说了'}]){
 const r=Object.assign(structuredClone(audit),topChange)
 assert.throws(()=>assessItem({key:'A'},JSON.stringify(r),1))
}
assert.throws(()=>assessItem({key:'D'},JSON.stringify(audit),1))

// Track blueprints include English journal & Politics current-affairs provenance
assert(buildTrackDirective({track:'foreign',subTrack:'en1',style:'inference'}).includes('The Economist'))
assert(buildTrackDirective({track:'politics',subTrack:'xinsixiang',multi:true}).includes('《求是》'))

// English Journal AIG + Politics Multi-Choice AIG end-to-end with live web preview token & answer grading
const webMock=async q=>[{kind:'网页',title:'The Economist · Remote work trade-offs',url:'https://example.com/econ',snippet:'Short-term metrics rise while informal mentoring among junior staff quietly weakens.'}]
let lastAig=null
const aigService=drills({
 db,all,run,date:(x=0)=>'2026-12-'+(d+x),
 searchAll:()=>[],
 searchWeb:webMock,
 tutor:async({aig,refs})=>{
  lastAig=aig
  if(aig.track==='foreign'){
   const dr=draftItem(JSON.stringify({
    passage:enPassage,
    stem:'What does the passage imply about managers’ view of remote work?',
    options:[
     'Immediate efficiency gains may mask hidden long-term costs for team learning.',
     'Remote policies have already caused an immediate drop in company revenue.',
     'Junior employees prefer working alone without guidance from colleagues.',
     'Managers intend to ban flexible schedules across every industry next year.'
    ],
    key:'A'
   }),{requirePassage:true,refs})
   const sol=assessItem(dr,JSON.stringify(audit),refs.length)
   return {answer:dr.body,solution:sol,draft:dr}
  }
  const drP=draftItem(JSON.stringify({
   passage:'某地推进绿色制造转型时，没有对传统高耗能工厂一刀切关停，而是先摸清各厂工艺瓶颈，分类施策、逐步更新低碳设备，最终既稳住了就业又降低了单位能耗。',
   stem:'上述治理实践蕴含的哲学方法论启示包括：',
   options:[
    '具体问题具体分析是正确解决矛盾的关键',
    '抓住不同阶段工艺差异才能实现质变跃升',
    '只要主观意愿强烈就能彻底消除一切能耗矛盾',
    '传统产业已完全失去存在价值必须立刻清零'
   ],
   key:'BA'
  }),{multi:true,refs})
  const auditP={
   pass:true,unique:true,noLeak:true,readable:true,groundedInMaterial:true,requiresReasoning:true,
   reasoningChain:'材料强调摸清不同工厂瓶颈并分类渐进改造，而非一刀切，由此推导出具体问题具体分析与量变促成质变',
   key:'AB',reason:'紧扣材料分类渐进转型事实推出两项方法论',
   options:{
    A:{wrong:false,source:1,evidence:'摸清各厂瓶颈、分类施策体现具体问题具体分析'},
    B:{wrong:false,source:1,evidence:'逐步更新设备稳步降耗体现注重条件与阶段推进'},
    C:{wrong:true,plausible:true,source:1,trap:'夸大主观能动性（唯心倾向）',evidence:'材料靠尊重客观工艺条件而非单靠主观意愿'},
    D:{wrong:true,plausible:true,source:1,trap:'绝对化一刀切（与材料事实相反）',evidence:'材料明确反对一刀切关停'}
   }
  }
  const solP=assessItem(drP,JSON.stringify(auditP),refs.length)
  return {answer:drP.body,solution:solP,draft:drP}
 }
})

// English foreign track test
const enPre=await aigService.handle({op:'preview',track:'foreign',subTrack:'en1',style:'inference',useWeb:true,text:'remote work mentoring'},desk)
assert(enPre.previewToken&&enPre.refs.some(r=>r.name.includes('公开联网摘要')))
const enQ=await aigService.handle({op:'create',track:'foreign',subTrack:'en1',style:'inference',useWeb:true,text:'remote work mentoring',approved:enPre.refs,previewToken:enPre.previewToken,key:'fake'},desk)
assert.equal(lastAig.track,'foreign')
assert(enQ.body.includes('【阅读材料】'))
const enAns=await aigService.handle({op:'answer',id:enQ.id,pick:'A',request:'en-1'},desk)
assert.equal(enAns.correct,1)
assert(enAns.solution.includes('推导链：'))

// Politics multi-choice track test
const polPre=await aigService.handle({op:'preview',track:'politics',subTrack:'mayuan',multi:true,useWeb:false,text:'绿色制造转型',quote:'某地分类施策推进绿色制造转型稳就业降能耗'},desk)
const polQ=await aigService.handle({op:'create',track:'politics',subTrack:'mayuan',multi:true,text:'绿色制造转型',quote:'某地分类施策推进绿色制造转型稳就业降能耗',approved:polPre.refs,previewToken:polPre.previewToken,key:'fake'},desk)
assert.equal(polQ.meta.multi,true)
await assert.rejects(()=>aigService.handle({op:'answer',id:polQ.id,pick:'A',request:'pol-bad'},desk),/2–3/)
const polWrong=await aigService.handle({op:'answer',id:polQ.id,pick:'AC',request:'pol-wrong'},desk)
assert.equal(polWrong.correct,0)
const polOk=await aigService.handle({op:'answer',id:polQ.id,pick:'BA',request:'pol-ok'},desk)
assert.equal(polOk.correct,1)
assert.equal(polOk.pick,'AB')
assert(polOk.solution.includes('推导链：'))
console.log('Item review rejection checks & English/Politics AIG tests passed')

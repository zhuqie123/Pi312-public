import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {readingPriorities,createReadingRoom,readingTurn,citedReading} from './shiye.mjs'
import {drills} from './drills.mjs'
import {checkPlan} from './calendar.mjs'

const dir=mkdtempSync(join(tmpdir(),'yanpi-reading-'))
const db=new DatabaseSync(':memory:')
const all=(sql,...args)=>db.prepare(sql).all(...args)
const run=(sql,...args)=>db.prepare(sql).run(...args)
const date=()=>'2026-12-18'
try{
 db.exec('create table sources(id integer primary key,name,loc,body)')
 const first='甲'.repeat(720)+'乙'.repeat(80)
 const insert=(loc,body)=>run('insert into sources(name,loc,body) values(?,?,?)','讲义.pdf',loc,body)
 insert('PDF 第 1 页 · 片段 1',first)
 insert('PDF 第 1 页 · 片段 2',first.slice(-80)+'内容')
 insert('PDF 第 2 页 · 片段 1','第二页证据')
 const original={id:'sample',starred:1,folder:'普心',tags:'练习',
  record:{platform:'zhihu',id:'23',url:'https://www.zhihu.com/question/12/answer/23',title:'记忆',body:'\n📚工作记忆\n加工信息',images:['https://example.org/img']},
  notes:[{start:2,quote:'工作记忆',comment:'私人标注'}]}
 const topics=()=>[{k:1001,name:'概念',markdown:'## 核心要点\n正文\n## 个人笔记\n私人口诀'},
  {k:1002,name:'补充',markdown:'只用开头\n## 我的笔记与口诀\n私人口诀',answer:'私人口诀'}]
 const room=createReadingRoom({dir,date,all,topics,remote:async()=>[original]})
 const api=(op,p={})=>room.handle({op,...p})
 const lib=await api('library')
 assert(!JSON.stringify(lib).includes('私人'))
 const {id}=await api('pull',{key:lib.rows[0].id})
 const doc=await api('read',{id})
 assert.equal(doc.body,original.record.body)
 assert.deepEqual(doc.highlights,[{start:3,end:7}])
 assert.equal(doc.starred,true)
 assert.deepEqual(doc.images,original.record.images)
 await assert.rejects(api('import',{card:original.record}),/已收藏/)
 await assert.rejects(api('save',{title:'错误',url:'javascript:alert(1)'}),/HTTP/)
 await assert.rejects(api('note',{id,version:doc.version,start:2,quote:'工作记忆'}),/正文已更新/)
 await api('note',{id,version:doc.version,start:8,quote:'加工信息',comment:'私人问题'})
 assert.throws(()=>room.excerpts([doc],'记忆'),/已修改/)
 const updated=await api('read',{id})
 assert.equal(updated.highlights.length,2)
 assert.match(updated.notes,/私人标注/)
 await api('save',{title:'其他收藏',body:'未选正文'})
 const link=await api('save',{title:'占位',url:'https://example.org/a'})
 assert.throws(()=>room.excerpts([link],'问'),/仅有链接/)
 const {rows}=await api('list')
 const file=rows.find(r=>r.title==='讲义.pdf')
 assert.equal((await api('read',file)).body,first+'内容\n\n第二页证据')
 const scope=room.excerpts([{id},file,{id:'kb:1001'},{id:'kb:1002'}],'记忆')
 const prompt=readingTurn(scope,'提问')
 assert.match(prompt,/第二页证据/)
 assert.match(prompt,/只用开头/)
 assert.doesNotMatch(prompt,/私人|未选正文|example\.org/)
 const cited=citedReading(scope,'原文[1]，重复[1]，无效[99]')
 assert.equal(cited.refs.length,1)
 assert.deepEqual(cited.invalid,[99])
 const prev=[{role:'user',content:'原问题',reading:{key:scope.key}},{role:'assistant',content:'上次回复[1]',reading:cited}]
 assert.match(readingTurn(scope,'追问',prev),/上次回复/)
 const selection=[{id,version:updated.version,range:{start:3,end:7}}]
 const part=room.excerpts(selection,'判断')
 assert.equal(part.citations[0].quote,'工作记忆')
 assert.doesNotMatch(readingTurn(part,'提问',prev),/上次回复|加工信息/)
 assert.throws(()=>room.excerpts(Array(7).fill({id}),'提问'),/6/)
 const service=drills({readingRoom:room,db,all,run,date,searchAll:()=>assert.fail(),searchWeb:()=>assert.fail()})
 const preview=await service.handle({op:'preview',readingSelection:selection,track:'politics',useWeb:true,text:'判断',quote:'其他材料'},{list:[]})
 assert.deepEqual(preview.refs.map(r=>r.body),['工作记忆'])
 assert.equal(preview.meta.useWeb,false)
 // Chat narrows long documents locally. Drill previews keep their original chunks.
 const lessons=Array.from({length:6},(_,k)=>({k,name:'讲义 '+k,answer:
  '开篇'.repeat(k===5?0:2330)+'📚工作记忆包括暂时保持与加工。'+'例子'.repeat(1100)+'认知负荷受任务难度影响。'+'结语'.repeat(1800)}))
 const longRoom=createReadingRoom({dir,date,all,topics:()=>lessons})
 const selected=lessons.map(t=>({id:'kb:'+t.k}))
 const chat=(items,q,previous)=>longRoom.excerpts(items,q,previous,{chat:true})
 const q='工作记忆的判别条件是什么？'
 const focused=chat(selected,q)
 const size=s=>s.citations.reduce((sum,c)=>sum+c.quote.length,0)
 assert.equal(size(longRoom.excerpts(selected,q)),12*720)
 assert(size(focused)<=1800)
 assert.deepEqual(focused.citations.map(c=>c.id),selected.map(t=>t.id))
 for(const [i,c] of focused.citations.entries()){
  assert.match(c.quote,/工作记忆包括暂时保持与加工/)
  assert.equal(lessons[i].answer.slice(c.start,c.start+c.quote.length),c.quote)
  assert.equal(c.loc,'正文 · 第 '+(c.start+1)+' 字起')
 }
 const recall=citedReading(focused,'你会如何判断？')
 assert.deepEqual(recall.refs,[])
 // Resuming uses every selected source, even on turns with no citation numbers.
 const saved=JSON.parse(JSON.stringify(recall)).selection
 assert.equal(saved.length,6)
 assert.deepEqual(Object.keys(saved[0]),['id','version'])
 const resumed=await longRoom.handle({op:'resume',selection:saved})
 assert.equal(chat(resumed.sources,'B',recall).key,focused.key)
 assert.doesNotMatch(readingTurn(focused,'继续'),/selection|version|kb:0/)
 await assert.rejects(longRoom.handle({op:'resume',selection:selected}),/版本/)
 await assert.rejects(longRoom.handle({op:'resume',selection:[...saved.slice(0,5),{...saved[5],version:'stale'}]}),/修改/)
 assert.doesNotMatch(JSON.stringify(recall),/暂时保持/)
 assert.deepEqual(chat(selected,'B',recall).citations,focused.citations)
 assert.deepEqual(chat(selected,'为什么？',citedReading(focused,'依据[1]')).citations,focused.citations)
 const next=chat(selected,'认知负荷呢？',recall)
 assert.equal(next.citations.filter(c=>c.quote.includes('任务难度')).length,6)
 assert.equal(next.citations.filter(c=>c.quote.includes('暂时保持')).length,6)
 assert.match(readingTurn(chat(selected,'认知负荷是什么？',citedReading(next,'再试试')),'追问'),/暂时保持/)
 const legacy=citedReading(longRoom.excerpts(selected,q),'[1][2][3][4][5][6][7][8][9][10][11][12]')
 assert(size(chat(selected,'为什么？',legacy))<=1800)
 assert.equal(chat(selected,'为什么？',{key:focused.key}).citations.length,6)
 const history=Array.from({length:6},(_,i)=>[
  {role:'user',content:'第'+i+'次提问'+'问'.repeat(600),reading:{key:focused.key}},
  {role:'assistant',content:'答'.repeat(1000)+'[1]最后一个问题？',reading:recall}
 ]).flat()
 const turn=readingTurn(focused,'追问',history)
 assert(turn.length<3100)
 assert.match(turn,/最后一个问题？/)
 assert.doesNotMatch(turn,/第3次提问|\[1\]/)
 const one=selected.slice(0,1)
 assert.doesNotMatch(readingTurn(chat(one,'为什么？',recall),'追问',history),/暂时保持|最后一个问题/)
 const large=await longRoom.handle({op:'read',...one[0]})
 const exact=chat([{...one[0],version:large.version,range:{start:17,end:6017}}],q,recall)
 assert.equal(exact.citations.map(c=>c.quote).join(''),large.body.slice(17,6017))
 assert.equal(exact.citations[0].start,17)
 const exactAgain=await longRoom.handle({op:'resume',selection:citedReading(exact,'[1]').selection})
 assert.deepEqual(exactAgain.sources[0].range,{start:17,end:6017})
 assert.equal(chat(exactAgain.sources,'为什么？').key,exact.key)
 const pdf=await api('read',file)
 const pages=chat([{id:file.id,version:pdf.version,range:{start:710,end:pdf.body.length}}],q)
 assert.equal(pages.citations.map(c=>c.quote).join(''),pdf.body.slice(710).replace('\n\n',''))
 assert.match(pages.citations.at(-1).loc,/第 2 页/)
 for(const c of pages.citations)assert.equal(c.quote,pdf.body.slice(c.start,c.start+c.quote.length))
 insert('PDF 第 4 页 · 片段 1','丙'.repeat(796)+'短时记忆')
 insert('PDF 第 4 页 · 片段 2','丙'.repeat(76)+'短时记忆持续时间短。')
 const fromPdf=chat([file],'短时记忆')
 assert.equal(fromPdf.citations.length,1)
 assert.match(fromPdf.citations[0].loc,/第 4 页 · 片段 2/)
 assert.match(fromPdf.citations[0].quote,/短时记忆持续时间短/)
 lessons[0].answer=' '.repeat(3000)+'孤立段落'+' '.repeat(2000)
 assert.match(chat(selected,'根据所选摘录整理备考提纲').citations[0].quote,/孤立段落/)
 // No self-reported mastery, unrelated files or private notes in suggested evidence.
 const target={k:0,name:'工作记忆',subject:'普心',answer:'暂时保持与加工',level:'L2',count:1,due:date(),vault:'major'}
 const error={id:9,topicK:0,status:'active',wrongCount:2,highConf:true,stem:'判断要用哪个条件？',options:['保持','加工'],myAnswer:'A',reason:'只看容量',rightAnswer:'参考答案保密',analysis:'解析保密'}
 const unused={...target,k:3,count:0}
 const candidates={list:[unused,{...target,k:1,archived:true},{...target,k:2},target]}
 const wrongByK=new Map([[0,{n:1,errors:2,high:1,due:date()}]])
 const picks=readingPriorities(candidates,wrongByK,date())
 assert.deepEqual(picks.map(p=>p.k),[0,2])
 assert.deepEqual(readingPriorities({...candidates,paused:true},wrongByK,date()),[])
 const linked=createReadingRoom({dir,date,all,topics:()=>[target],mistakes:{getById:i=>i===9?error:null,list:()=>[error]}})
 insert('PDF 第 3 页 · 片段 1','工作记忆的加工环节')
 const pack=await linked.handle({op:'focus',k:0})
 assert.deepEqual(pack.sources.map(r=>r.platform),['知识点','学生作答，不能作为标准答案','zhihu','导入资料'])
 assert.doesNotMatch(JSON.stringify(pack),/保密|私人|未选正文/)
 await assert.rejects(linked.handle({op:'focus',k:0,wrongId:10}),/关联/)
 assert.throws(()=>linked.excerpts([pack.sources[1]],'为什么',null,{chat:true}),/作为依据/)
 const attempt=citedReading(linked.excerpts(pack.sources,'加工',null,{chat:true}),'试试看')
 const resumedAttempt=await linked.handle({op:'resume',selection:attempt.selection})
 assert.deepEqual(resumedAttempt.sources.map(s=>s.id),pack.sources.map(s=>s.id))
 assert.doesNotMatch(JSON.stringify(resumedAttempt),/只看容量|参考答案保密/)
 const scoped=linked.excerpts(pack.sources,'加工')
 assert.match(readingTurn(scoped,'判断'),/只看容量/)
 assert.doesNotMatch(readingTurn(scoped,'判断'),/保密|私人|未选正文/)
 assert.match(scoped.citations.at(-1).loc,/第 3 页/)
 for(const part of scoped.citations){
  const d=await linked.handle({op:'read',id:part.id})
  assert.equal(d.body.slice(part.start,part.start+part.quote.length),part.quote)
 }
 assert.doesNotMatch(readingTurn(linked.excerpts(pack.sources.filter(s=>s.id!=='mistake:9'),'判断'),'研读'),/只看容量/)
 const params={op:'preview',track:'major',k:0,readingK:0,text:'研读复测',readingSelection:[{id:'kb:0',version:pack.sources[0].version}]}
 const checks=drills({readingRoom:linked,db,all,run,date,searchAll:()=>assert.fail()})
 const ready=await checks.handle(params,{list:[target]})
 assert.equal(ready.meta.topicK,0)
 assert.equal((await checks.handle({...params,readingSelection:pack.sources},{list:[target]})).meta.topicK,undefined)
 const slot={kind:'做题',title:'研读复测 · 工作记忆',min:10,readingK:0}
 const plan=checkPlan({start:540,budget:30,items:[slot,{...slot,kind:'休息'}]})
 assert.equal(plan.items[0].readingK,0)
 assert(!('readingK' in plan.items[1]))
 const path=join(dir,'拾页',updated.file),raw=readFileSync(path,'utf8')
 writeFileSync(path,raw.replace('加工信息','改变信息'))
 await assert.rejects(api('save',{id,version:updated.version,body:'覆盖'}),/外部修改/)
 assert.match((await api('read',{id})).body,/改变信息/)
 writeFileSync(path,raw.replace('<!-- shiye:annotations -->',''))
 assert.equal((await api('list')).errors.length,1)
 assert.throws(()=>room.excerpts([{id}],'提问'),/已移动/)
 console.log('拾页导入、划线、文件冲突、资料隔离、引用、追问和限定命题通过')
}finally{
 db.close()
 rmSync(dir,{recursive:true,force:true})
}

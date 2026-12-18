import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {drills} from './drills.mjs'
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
db.exec('create table records(day,kind,k,data);create table exam_evidence(day,subject,source,qnum,correct,assisted)')
let d=12
const service=drills({db,all,run,date:(x=0)=>'2026-12-'+(d+x),tutor:async()=>({answer:'模拟题',solution:'A 理由'}),searchAll:()=>[]})
const handle=p=>service.handle(p,desk)
const scope={k:1,text:'二因素',quote:'讨论'}
const pre=await handle({...scope,op:'preview'})
assert.equal(pre.refs.length,2)
await assert.rejects(handle({...scope,op:'create',key:'fake'}))
const q=await handle({...scope,op:'create',approved:pre.refs,key:'fake'})
assert.ok(!q.solution)
const answer=(pick,request)=>handle({op:'answer',id:q.id,pick,request})
await answer('B','first');await answer('B','first')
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
import {assessItem,draftItem} from './item-check.mjs'
assert.throws(()=>draftItem(JSON.stringify({stem:'这是题干',key:'A',options:['甲','甲','乙','丙']})))
const audit={pass:true,unique:true,noLeak:true,key:'A',reason:'依据题干给定条件',options:Object.fromEntries([...'ABCD'].map(l=>[l,{source:1,wrong:l!=='A',plausible:true,evidence:'具体的排除依据',trap:'干扰项的具体错误'+l}]))}
for(const change of [{wrong:false},{plausible:false},{trap:''},{source:2},{evidence:''}]){
 const r=structuredClone(audit)
 Object.assign(r.options.B,change)
 assert.throws(()=>assessItem({key:'A'},JSON.stringify(r),1))
}
assert.throws(()=>assessItem({key:'D'},JSON.stringify(audit),1))
console.log('Item review rejection checks passed')

import {randomUUID} from 'node:crypto'
import {AIG_TRACKS,normalizeKey} from './item-check.mjs'

function safeSearchQuery(track,subTrack,rawTopic){
 const clean=String(rawTopic||'').replace(/[\r\n@\\/]/g,' ').replace(/\d{9,}/g,'').replace(/sk-/gi,'').replace(/\s+/g,' ').trim()
 if(track==='foreign'){
  const base=clean||'AI workplace policy society'
  const pub=subTrack==='en2'?'Financial Times OR Guardian opinion':'Economist OR Guardian OR Atlantic opinion'
  return (base+' '+pub).slice(0,95).trim()
 }
 if(track==='politics'){
  const map={
   mayuan:'科技突破 创新 人民日报 评论',
   xinsixiang:'求是 新华社 高质量发展 政策',
   shigang:'中国近现代史 重要会议 文献',
   sifa:'典型案例 法治 最高法 评论'
  }
  const suffix=map[subTrack]||map.xinsixiang
  return (clean?(clean+' '+suffix.split(' ').slice(0,2).join(' ')):suffix).slice(0,95).trim()
 }
 return clean.slice(0,95)
}

export function drills({readingRoom,db,all,run,date,tutor,searchAll,searchWeb=null,book}){
 db.exec(`CREATE TABLE IF NOT EXISTS drills(id TEXT PRIMARY KEY,scope TEXT,body TEXT,solution TEXT,refs TEXT);
 CREATE TABLE IF NOT EXISTS practice_log(id INTEGER PRIMARY KEY,day TEXT,kind TEXT,scope TEXT,question TEXT,pick TEXT,correct INTEGER,due TEXT,request TEXT UNIQUE);`)
 if(!all('pragma table_info(practice_log)').some(c=>c.name==='assisted'))db.exec('alter table practice_log add column assisted integer')
 if(!all('pragma table_info(drills)').some(c=>c.name==='meta'))db.exec("alter table drills add column meta text not null default ''")
 if(!all('pragma table_info(practice_log)').some(c=>c.name==='reason'))db.exec("alter table practice_log add column reason text not null default ''")
 const pendingPreviews=new Map()
 const parseMeta=raw=>{try{return raw?JSON.parse(raw):{}}catch{return {}}}
 const get=id=>all('select * from drills where id=?',id)[0]
 const publicQ=({id,scope,body,refs,meta})=>({id,scope,body,refs,meta:parseMeta(meta)})

 async function materials(p,desk){
  const track=['major','foreign','politics'].includes(p.track)?p.track:'major'
  const trackDef=AIG_TRACKS[track]
  const subTrack=p.subTrack||trackDef.defaultSub
  const style=track==='foreign'?(p.style||'inference'):''
  const multi=track==='politics'&&!!p.multi
  const useWeb=!!p.useWeb&&(track==='foreign'||track==='politics')
  const t=Number.isInteger(p.k)&&desk.list.find(x=>x.k===p.k&&!x.archived)
  const topic=String(p.text||'').trim().slice(0,300),excerpt=String(p.quote||'').trim().slice(0,2400)
  const subObj=(trackDef.subTracks||[]).find(x=>x.id===subTrack)
  const trackTag=track==='major'?'':(subObj?.name||trackDef.name)+(multi?' · 多选':'')
  const scope=[trackTag,t?.name,topic].filter(Boolean).join(' · ')||excerpt.slice(0,65)
  if(!scope&&!p.readingSelection)throw Error('请选择考点、输入范围、粘贴外刊/时政材料或开启联网检索')
  if(p.readingSelection){
   const {citations}=readingRoom.excerpts(p.readingSelection,topic)
   const refs=citations.map(c=>({name:c.title+' · '+c.loc,body:c.quote}))
   const single=p.readingSelection.length===1&&p.readingSelection[0]
   const check=t&&single?.id==='kb:'+t.k&&!single.range&&track===t.vault&&p.readingK===t.k
   return {scope:check?t.name+' · 研读复测':topic||'所选资料',refs,meta:{track,subTrack,style,multi,useWeb:false,reading:true,...(check?{topicK:t.k}:{})}}
  }
  const refs=[]
  if(t)refs.push({name:t.name,body:(t.markdown||t.answer).slice(0,4000)})
  if(excerpt)refs.push({name:track==='foreign'?'外刊/对话摘录':track==='politics'?'时政/文献摘录':'对话摘录（需核对）',body:excerpt})
  if((topic||!t)&&!useWeb){
   for(const r of searchAll(topic||excerpt))if(refs.length<3)refs.push({name:r.name+' · '+r.loc,body:r.body.slice(0,1500)})
  }
  if(useWeb){
   if(!searchWeb)throw Error('当前环境未启用联网检索，请先粘贴外刊或时政段落')
   const q=safeSearchQuery(track,subTrack,topic)
   const rows=await searchWeb(q)
   for(const r of rows.slice(0,3)){
    if(refs.length>=4)break
    refs.push({name:`[公开联网摘要] ${r.title.slice(0,48)}`,body:`来源：${r.title} (${r.url})\n摘要：${r.snippet}`})
   }
  }
  if(!refs.length)throw Error(track==='major'?'本机没找到相关材料，请选择考点、导入讲义或引用有内容的对话':'未找到可用材料，请粘贴外刊/时政原文片段，或勾选「联网检索公开素材」')
  const meta={track,subTrack,style,multi,useWeb,...(t?{topicK:t.k}:{}),...(Number.isInteger(p.mistakeId)?{mistakeId:p.mistakeId}:{})}
  return {scope,refs,meta}
 }

 async function handle(p,desk){
  if(p.op==='tracks')return {tracks:AIG_TRACKS}
  if(p.op==='preview'){
   const res=await materials(p,desk)
   const token=randomUUID().slice(0,12)
   pendingPreviews.set(token,{scope:res.scope,refs:res.refs,meta:res.meta,at:Date.now()})
   if(pendingPreviews.size>30){
    const oldest=[...pendingPreviews.entries()].sort((a,b)=>a[1].at-b[1].at)[0]
    if(oldest)pendingPreviews.delete(oldest[0])
   }
   return {...res,previewToken:token}
  }
  if(p.op==='create'){
   let scope,refs,meta
   const cached=p.previewToken?pendingPreviews.get(String(p.previewToken)):null
   if(cached&&Date.now()-cached.at<15*60*1000&&JSON.stringify(cached.refs)===JSON.stringify(p.approved)){
    scope=cached.scope;refs=cached.refs;meta=cached.meta
   }else{
    const fresh=await materials(p,desk)
    if(JSON.stringify(fresh.refs)!==JSON.stringify(p.approved))throw Error('材料已变化，请重新核对')
    scope=fresh.scope;refs=fresh.refs;meta=fresh.meta
   }
   const key=p.key
   if(!key)throw Error('请先在模型设置填写密钥')
   const qPrompt=meta.track==='foreign'
    ? `按考研${meta.subTrack==='en2'?'英语二':'英语一'}外刊真题特征命题，范围：${scope}。确保语言自然易懂，正确项必须根据材料经过思考推理/同义转述得出，绝不照抄原句；材料不足返回证据不足。`
    : meta.track==='politics'
    ? `按考研政治（101）真题材料出处与命题特征命制${meta.multi?'多选题（4选2–3项）':'单选题（4选1项）'}，范围：${scope}。语言必须平实易懂，正确项须由材料经思考分析得出，重点防“原理正确但与材料无关”干扰；材料不足返回证据不足。`
    : '只考查 '+scope+'。确保语言清晰易懂，正确答案必须根据材料思考推理得出。材料不相关时返回证据不足。'
   const result=await tutor({context:{考点:scope,轨道:meta.track},mode:'变式',question:qPrompt,refs,key,model:p.model,baseUrl:p.baseUrl,aig:meta})
   if(!result.solution)throw Error(result.answer?.includes('证据不足')?'材料不足，请补充或缩小出题范围':(result.answer||'题目未通过复核，请重新生成'))
   const q={id:randomUUID(),scope,body:result.answer,refs:refs.map(r=>r.name).join(' / '),meta}
   run('insert into drills(id,scope,body,solution,refs,meta) values(?,?,?,?,?,?)',q.id,scope,q.body,result.solution,q.refs,JSON.stringify(meta))
   return q
  }
  if(p.op==='raw'){
   const q=all('select * from exam_questions where id=?',p.id)[0]
   if(!q||!['简答','综合'].includes(q.qtype)||!p.response?.trim())throw Error('请核对题目和作答')
   run('insert or ignore into practice_log(day,kind,scope,question,pick,request) values(?,?,?,?,?,?)',date(),'主观题',q.subject+' · '+q.source+' #'+q.qnum,q.stem,p.response.slice(0,5000),p.request)
   return {ok:true}
  }
  const q=get(p.id)
  if(!q)throw Error('没有找到这道题')
  if(p.op==='get')return publicQ(q)
  const meta=parseMeta(q.meta)
  const isMulti=!!meta.multi
  const normPick=normalizeKey(p.pick,isMulti)
  if(p.op!=='answer'||!normPick||!p.request)throw Error(isMulti?'多选题请选择 2–3 个答案':'请选择一个答案')
  const last=all('select * from practice_log where question=? order by id desc limit 1',q.id)[0]
  const rightKey=normalizeKey(q.solution.split(/\s+/)[0],isMulti)||q.solution[0]
  const correct=+(rightKey===normPick)
  const due=last?.due>date()?last.due:correct&&!p.assisted?'':date(1)
  const recorded=run('insert or ignore into practice_log(day,kind,scope,question,pick,correct,due,request,assisted,reason) values(?,?,?,?,?,?,?,?,?,?)',date(),'AI 模拟',q.scope,q.id,normPick,correct,due,p.request,+!!p.assisted,String(p.reason||'').trim().slice(0,500))
  const r=all('select * from practice_log where request=?',p.request)[0]
  if(r.question!==q.id||r.pick!==normPick)throw Error('作答记录冲突')
  return {attemptId:r.id,recorded:!!recorded.changes,firstAttempt:!last,solution:q.solution,assisted:!!r.assisted,correct:r.correct,due:r.due,pick:r.pick,multi:isMulti}
 }

 function annotate(calendar,learning,desk,attempt){
  const log=calendar.log={}, add=(day,label)=>{(log[day]??=[]).push(label)}
  const stats=calendar.activity
  for(const r of all('select day,k,json_extract(data,\'$.rating\') rating from records where kind=\'review\' and json_extract(data,\'$.detail.q\') is null')){
   add(r.day,(desk.list.find(t=>t.k===r.k)?.name||'考点')+' · '+['','再练','不稳','通过'][r.rating])
  }
  for(const r of all('select day,subject,source,qnum,correct,assisted,fingerprint from exam_evidence order by id')){
   attempt?.('exam:'+r.fingerprint,r.day,r.correct,r.assisted)
   add(r.day,r.subject+' · '+r.source+' #'+r.qnum+' · '+(r.correct==null?'待核对':r.correct?'答对':'答错')+(r.assisted?'（有提示）':''))
  }
  for(const r of all("select day,kind,scope,correct,assisted,case when kind='AI 模拟' then question end as drill from practice_log order by id")){
   if(r.drill)attempt?.('drill:'+r.drill,r.day,r.correct,r.assisted)
   const a=stats[r.day]??={quiz:0,review:0}
   a.extra=(a.extra||0)+1
   add(r.day,r.kind+' · '+r.scope+' · '+(r.correct==null?'已交卷':r.correct?'答对':'答错')+(r.assisted?'（有提示）':''))
  }
  learning.drills=all("select question as id,scope,due from practice_log where id in (select max(id) from practice_log where kind='AI 模拟' group by question) and due<>'' order by due")
  calendar.reviews={}
  const schedule=(due,label,action)=>{
   const day=due<date()?date():due
   ;(calendar.reviews[day]??=[]).push([label,action])
  }
  for(const t of desk.list)if(!t.archived&&t.count)schedule(t.due,t.name,'train'+t.k)
  for(const r of learning.retries||[])schedule(r.due,r.subject+' · '+r.label,r.id?'path:retry:'+r.id:'')
  for(const r of learning.drills)schedule(r.due,'AI 模拟 · '+r.scope,'dr:retry:'+r.id)
  const first=learning.drills.find(r=>r.due<=date())
  if(first)learning.next.unshift({type:'drill',id:first.id,label:first.scope,reason:'这道模拟题已到复习日，请独立重做。'})
 }
 return {handle,annotate}
}

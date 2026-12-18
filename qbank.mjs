// Bidirectional Knowledge Base <-> Exam Question Bank Linker & Query Engine

function ngrams(text){
 const s=String(text||'').toLowerCase()
 const set=new Set(s.match(/[a-z0-9]{2,}|[\u4e00-\u9fff]{2}/g)||[])
 for(const m of s.matchAll(/(?=([\u4e00-\u9fff]{2}))/g))set.add(m[1])
 return set
}

const STOP_2=new Set(['什么','哪些','下列','关于','说法','正确','错误','属于','以下','表述','研究','实验','心理','学生','个体','过程','因素','特征','特点','关系','表现','方法','理论','结果','作用','影响','发展','学习','行为','认为','问题','分析','简述','论述','说明','根据','材料','回答','答案','解析','评分','标准','得分','口诀','速背','导图','框架','大纲','真题','主观','综合','单选','多选','简答'])

export function extractTerms(text){
 const raw=ngrams(text)
 const out=new Set()
 for(const g of raw)if(!STOP_2.has(g))out.add(g)
 return out
}

export function matchTopicsForText(text,subject,topics,limit=3,primaryText=''){
 const qTerms=extractTerms(text)
 const pTerms=extractTerms(primaryText||text)
 if(!qTerms.size)return []
 const scored=[]
 for(const t of topics){
  if(t.archived)continue
  if(subject&&t.subject!==subject)continue
  // Down-weight broad master framework cards slightly so chapter/concept cards win when specific terms match
  const isOverview=t.name.startsWith('导图框架')||t.name.startsWith('真题主观题')||t.name.startsWith('模考评分标准')
  const nameTerms=extractTerms(t.name)
  const bodyTerms=extractTerms((t.prompt||'')+' '+(t.answer||'').slice(0,1600))
  let score=0
  for(const g of qTerms){
   const boost=pTerms.has(g)?2.5:1
   if(nameTerms.has(g))score+=5*boost
   else if(bodyTerms.has(g))score+=1*boost
  }
  if(isOverview)score*=0.35
  if(score>=4)scored.push({k:t.k,score})
 }
 scored.sort((a,b)=>b.score-a.score||a.k-b.k)
 return scored.slice(0,limit).map(x=>x.k)
}

export function qbank({db,all,run,date}){
 db.exec(`CREATE TABLE IF NOT EXISTS exam_questions(
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  qnum INTEGER NOT NULL,
  qtype TEXT NOT NULL,
  subject TEXT NOT NULL,
  stem TEXT NOT NULL,
  options TEXT NOT NULL,
  answer TEXT NOT NULL,
  explanation TEXT NOT NULL,
  rubric TEXT NOT NULL,
  kb_ks TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS eq_subj ON exam_questions(subject,qtype);
 CREATE INDEX IF NOT EXISTS eq_src ON exam_questions(source,qnum);
 CREATE TABLE IF NOT EXISTS kb_links(
  id INTEGER PRIMARY KEY,
  a_k INTEGER NOT NULL,
  b_k INTEGER NOT NULL,
  question_id INTEGER,
  evidence TEXT NOT NULL,
  created_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS kbl_pair ON kb_links(a_k,b_k)`)

 const unpack=r=>({
  id:r.id,source:r.source,qnum:r.qnum,qtype:r.qtype,subject:r.subject,
  stem:r.stem,options:JSON.parse(r.options||'[]'),
  answer:r.answer||'',explanation:r.explanation||'',rubric:r.rubric||'',
  kbKs:JSON.parse(r.kb_ks||'[]')
 })

 // Link built-in interactive MCQ topics (k=0..16) to imported KB cards (k>=1000) in the same subject
 function builtInLinks(topics){
  const builtIn=topics.filter(t=>t.k<1000&&!t.archived)
  const custom=topics.filter(t=>t.k>=1000&&!t.archived)
  const map={} // k -> array of related built-in MCQ topic ks
  const reverseMap={} // built-in k -> array of related custom KB card ks
  for(const b of builtIn){
   map[b.k]=[b.k]
   const matchedCustom=matchTopicsForText(b.name+' '+b.prompt+' '+b.answer,b.subject,custom,3)
   reverseMap[b.k]=matchedCustom
   for(const ck of matchedCustom)(map[ck]??=[]).push(b.k)
  }
  return {mcqForCard:map,cardsForMcq:reverseMap}
 }

 function buildKnowledgeGraph(topics,examRows){
  const byId=new Map(topics.filter(t=>!t.archived).map(t=>[t.k,t]))
  const edges=new Map() // "minK:maxK" -> { a, b, questions: Map<id,qBrief>, manual: [] }
  const ensure=(k1,k2)=>{
   const a=Math.min(k1,k2),b=Math.max(k1,k2),key=a+':'+b
   if(!edges.has(key))edges.set(key,{a,b,questions:new Map(),manual:[]})
   return edges.get(key)
  }

  // 1. Automatic Question-Backed Backlinks: concepts co-occurring in the same 312 exam question (stem + options + explanation)
  for(const r of examRows){
   let ks=JSON.parse(r.kb_ks||'[]').filter(k=>byId.has(k))
   if(ks.length<2){
    const optText=JSON.parse(r.options||'[]').join(' ')
    const extra=matchTopicsForText(r.stem+' '+optText+' '+(r.explanation||'').slice(0,500),r.subject,topics,3,r.stem)
    ks=[...new Set([...ks,...extra])].filter(k=>byId.has(k)).slice(0,4)
   }
   if(ks.length>=2){
    const qBrief={id:r.id,source:r.source,qnum:r.qnum,qtype:r.qtype,stem:String(r.stem||'').slice(0,96)}
    for(let i=0;i<ks.length;i++){
     for(let j=i+1;j<ks.length;j++){
      ensure(ks[i],ks[j]).questions.set(r.id,qBrief)
     }
    }
   }
  }

  // 2. Explicit Question-Backed / Manual Links saved in kb_links
  const manualRows=all('select * from kb_links order by id desc')
  const qById=new Map(examRows.map(r=>[r.id,r]))
  for(const ml of manualRows){
   if(!byId.has(ml.a_k)||!byId.has(ml.b_k)||ml.a_k===ml.b_k)continue
   const e=ensure(ml.a_k,ml.b_k)
   e.manual.push({id:ml.id,questionId:ml.question_id??null,evidence:ml.evidence,createdAt:ml.created_at})
   if(ml.question_id&&qById.has(ml.question_id)){
    const qr=qById.get(ml.question_id)
    e.questions.set(qr.id,{id:qr.id,source:qr.source,qnum:qr.qnum,qtype:qr.qtype,stem:String(qr.stem||'').slice(0,96)})
   }
  }

  // 3. Built-in concept-to-card overlap via builtInLinks (uses built-in interactive question as evidence)
  const {cardsForMcq}=builtInLinks(topics)
  for(const [bkStr,cks] of Object.entries(cardsForMcq)){
   const bk=+bkStr
   if(!byId.has(bk))continue
   for(const ck of cks){
    if(byId.has(ck)&&ck!==bk){
     const e=ensure(bk,ck)
     if(!e.questions.size&&!e.manual.length){
      e.manual.push({id:0,questionId:null,evidence:'内置精练题同考点迁移关联（'+byId.get(bk).name+'）',createdAt:''})
     }
    }
   }
  }

  // Build adjacency index per node k
  const linksByK={}
  for(const e of edges.values()){
   const qs=[...e.questions.values()].slice(0,4)
   const kind=qs.length?'question':'manual'
   const evidence=e.manual[0]?.evidence||(qs.length?('共现于 '+qs.length+' 道考题（'+qs[0].source+' #'+qs[0].qnum+'）'):'')
   const weight=qs.length*3+e.manual.length*2
   const push=(fromK,toK)=>{
    const t=byId.get(toK)
    ;(linksByK[fromK]??=[]).push({
     toK,name:t.name,subject:t.subject,kind,evidence,weight,
     questions:qs,manualIds:e.manual.map(x=>x.id).filter(Boolean)
    })
   }
   push(e.a,e.b)
   push(e.b,e.a)
  }
  for(const k of Object.keys(linksByK)){
   linksByK[k].sort((x,y)=>y.weight-x.weight||x.toK-y.toK)
   linksByK[k]=linksByK[k].slice(0,12)
  }
  return {linksByK,totalEdges:edges.size}
 }

 function handleLink(p,topics){
  if(!run)throw Error('当前不支持写入双链')
  if(p.op==='add'){
   const a=+p.fromK,b=+p.toK
   if(!Number.isInteger(a)||!Number.isInteger(b)||a===b)throw Error('请选择两个不同的知识点')
   if(!topics.some(t=>t.k===a)||!topics.some(t=>t.k===b))throw Error('未找到对应的知识点')
   const qid=p.questionId?Number(p.questionId):null
   const ev=String(p.evidence||'').trim().slice(0,220)
   if(!qid&&!ev)throw Error('请填写双链的题目依据（如真题年份题号、易混选项对比说明）')
   const low=Math.min(a,b),high=Math.max(a,b)
   const id=Number(run('insert into kb_links(a_k,b_k,question_id,evidence,created_at) values(?,?,?,?,?)',low,high,qid,ev||(qid?'关联题库 #'+qid:''),date?date():new Date().toISOString().slice(0,10)).lastInsertRowid)
   return {id,fromK:low,toK:high,questionId:qid,evidence:ev}
  }
  if(p.op==='remove'){
   run('delete from kb_links where id=?',Number(p.id))
   return {deleted:Number(p.id)}
  }
  throw Error('未知双链操作')
 }

 function summary(topics){
  const rows=all('select id,source,qnum,qtype,subject,stem,options,explanation,kb_ks from exam_questions')
  const byK={},bySource={},bySubject={}
  for(const r of rows){
   bySource[r.source]=(bySource[r.source]||0)+1
   bySubject[r.subject]=(bySubject[r.subject]||0)+1
   for(const k of JSON.parse(r.kb_ks||'[]'))byK[k]=(byK[k]||0)+1
  }
  const {mcqForCard,cardsForMcq}=builtInLinks(topics)
  const graph=buildKnowledgeGraph(topics,rows)
  return {
   total:rows.length,
   sources:Object.entries(bySource).map(([name,count])=>({name,count})),
   subjects:bySubject,
   byK,
   mcqForCard,
   cardsForMcq,
   linksByK:graph.linksByK,
   totalLinks:graph.totalEdges
  }
 }

 function query({onlyId=null,subject='',source='',qtype='',q='',k=null,limit=40}={},topics=[]){
  let rows=all('select * from exam_questions order by id asc').map(unpack)
  if(onlyId!=null)return rows.filter(r=>r.id===onlyId)
  if(k!=null){
   const kn=Number(k)
   const direct=rows.filter(r=>r.kbKs.includes(kn))
   if(direct.length)return direct.slice(0,limit)
   // Dynamic fallback if a newly created KB card has no precomputed links yet
   const t=topics.find(x=>x.k===kn)
   if(!t)return []
   const terms=extractTerms(t.name+' '+t.prompt)
   return rows.filter(r=>r.subject===t.subject).map(r=>{
    const rt=extractTerms(r.stem+' '+r.explanation)
    let sc=0;for(const g of terms)if(rt.has(g))sc++
    return {...r,sc}
   }).filter(r=>r.sc>=2).sort((a,b)=>b.sc-a.sc).slice(0,Math.min(limit,12))
  }
  if(subject&&subject!=='全部')rows=rows.filter(r=>r.subject===subject)
  if(source&&source!=='全部')rows=rows.filter(r=>r.source===source)
  if(qtype&&qtype!=='全部')rows=rows.filter(r=>r.qtype===qtype)
  if(q&&q.trim()){
   const ql=q.trim().toLowerCase()
   const qTerms=extractTerms(ql)
   rows=rows.map(r=>{
    const hay=(r.stem+' '+r.options.join(' ')+' '+r.explanation+' '+r.answer).toLowerCase()
    let sc=hay.includes(ql)?20:0
    for(const g of qTerms)if(hay.includes(g))sc+=2
    return {...r,sc}
   }).filter(r=>r.sc>0).sort((a,b)=>b.sc-a.sc)
  }
  return rows.slice(0,limit)
 }

 return {summary,query,builtInLinks,handleLink}
}

// Plain text rows copied from a spreadsheet, one year/paper per import.
export function importPaper({year,sourceName='',rows},desk,db,all,run){
 const cleanSrc=String(sourceName||'').trim().slice(0,48)
 if(!cleanSrc&&(!/^20\d{2}$/.test(year)||+year>new Date().getFullYear()+1))throw Error('请填写四位年份或试卷名称')
 const source=cleanSrc||(year+(desk.examProfile?.preset==='312-psych'?'年312真题':'年考研真题'))
 const lines=String(rows||'').trimEnd().split(/\r?\n/).filter(x=>x.trim())
 if(!lines.length||lines.length>100)throw Error('每次请粘贴 1 到 100 道题')
 db.exec('BEGIN IMMEDIATE')
 try{
  for(const [i,line] of lines.entries()){
   const [num,subject,type,stem,a,b,c,d,key='',why='',...extra]=line.split('\t').map(x=>x.trim())
   const bad=()=>{throw Error('第 '+(i+1)+' 行格式有误，请检查学科、题型及各列')}
   if(!/^[1-9]\d{0,2}$/.test(num)||!subject||subject.length>24||!['单选','多选','简答','综合','计算','论述','辨析','案例','作文'].includes(type)||!stem||extra.length||line.length>12000)bad()
   const obj=['单选','多选'].includes(type)
   const options=obj?[a,b,c,d]:[]
   const answer=key.toUpperCase()
   if(obj&&(options.some(x=>!x)||!/^[A-D]*$/.test(answer)||new Set(answer).size!==answer.length||type==='单选'&&answer.length>1||type==='多选'&&answer.length===1))bad()
   if(!obj&&[a,b,c,d].some(Boolean))bad()
   if(all('select id from exam_questions where source=? and qnum=? and qtype=?',source,+num,type).length)throw Error('题号重复，未覆盖已有记录。请检查第 '+(i+1)+' 行')
   run('insert into exam_questions(source,qnum,qtype,subject,stem,options,answer,explanation,rubric,kb_ks) values(?,?,?,?,?,?,?,?,?,?)',
    source,+num,type,subject,stem,JSON.stringify(options.map((x,j)=>'ABCD'[j]+'. '+x)),obj?answer:'',why,obj?'':key,JSON.stringify(matchTopicsForText(stem,subject,desk.list)))
  }
  db.exec('COMMIT')
  return {n:lines.length}
 }catch(e){db.exec('ROLLBACK');throw e}
}

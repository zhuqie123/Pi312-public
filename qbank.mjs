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

export function qbank({db,all}){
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
 CREATE INDEX IF NOT EXISTS eq_src ON exam_questions(source,qnum)`)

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

 function summary(topics){
  const rows=all('select id,source,qtype,subject,kb_ks from exam_questions')
  const byK={},bySource={},bySubject={}
  for(const r of rows){
   bySource[r.source]=(bySource[r.source]||0)+1
   bySubject[r.subject]=(bySubject[r.subject]||0)+1
   for(const k of JSON.parse(r.kb_ks||'[]'))byK[k]=(byK[k]||0)+1
  }
  const {mcqForCard,cardsForMcq}=builtInLinks(topics)
  return {
   total:rows.length,
   sources:Object.entries(bySource).map(([name,count])=>({name,count})),
   subjects:bySubject,
   byK,
   mcqForCard,
   cardsForMcq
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

 return {summary,query,builtInLinks}
}

// Plain text rows copied from a spreadsheet, one year per import.
export function importPaper({year,rows},desk,db,all,run){
 if(!/^20\d{2}$/.test(year)||+year>new Date().getFullYear()+1)throw Error('请填写四位年份')
 const source=year+'年312真题'
 const lines=String(rows||'').trimEnd().split(/\r?\n/).filter(x=>x.trim())
 if(!lines.length||lines.length>100)throw Error('每次请粘贴 1 到 100 道题')
 db.exec('BEGIN IMMEDIATE')
 try{
  for(const [i,line] of lines.entries()){
   const [num,subject,type,stem,a,b,c,d,key='',why='',...extra]=line.split('\t').map(x=>x.trim())
   const bad=()=>{throw Error('第 '+(i+1)+' 行格式有误，请检查学科、题型及各列')}
   if(!/^[1-9]\d{0,2}$/.test(num)||!desk.subjects.includes(subject)||!['单选','多选','简答','综合'].includes(type)||!stem||extra.length||line.length>12000)bad()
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

import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const DEFAULT_PROFILE=`# 考生画像（PROFILE）

- **目标考试**：312 心理学专业基础综合
- **目标考试日期**：待补充
- **当前备考阶段**：待补充（零基础 / 一轮基础 / 二轮强化 / 真题冲刺）
- **目标院校或分数预期**：待补充
- **每日可投入学习时长**：待补充
- **重点薄弱学科**：待补充
- **偏好学习方式**：先讲直观生活例子，再对比易混概念，最后出 1 道题检验
`

const DEFAULT_LEARNER_STATE=`# 考生当前学习状况画像（LEARNER_STATE）

> 由 Pi312 结合你的做题/日历/复盘数据与对话主动构建并持续校准，也可手动修正。

- **当前判断状态**：尚未完成首次摸底（待 Pi 在对话中自然了解并结合行为数据建立）
- **备考阶段与节奏**：待评估
- **优势与已掌握项**：待观察
- **核心薄弱与卡点**：待识别
- **典型思维误区**：待观察
- **近期最紧迫提分抓手**：先完成 3 分钟摸底，明确考期、薄弱科与每日时长
`

const DEFAULT_MEMORY=`# 长期记忆索引（MEMORY · 自动同步自结构化记忆库）

> Pi312 采用四层记忆系统：本文件为 Tier 3 结构化记忆的可读镜像，每轮按置顶与当前话题精准激活 Top 8 条，不会全量膨胀上下文。

- （暂无结构化长期记忆，随着对话学习将自动沉淀）
`

const DEFAULT_HEARTBEAT=`# 主动巡检清单（HEARTBEAT）

每次开机巡检或每日简报时，按顺序检查以下 4 项：
1. 今日与明日日历是否已有学习安排，是否有未完成的打卡段；
2. FSRS 到期待复习考点是否堆积（> 5 项则提示优先清理）；
3. 近期是否存在高信心错误（高信心错最容易在考场再错，优先抽背复盘）；
4. 考生画像是否存在待补充缺口，或到期 followup 记忆是否需要主动回访。
`

const BRAIN_NAMES={0:'额叶',1:'顶叶',2:'枕叶',3:'颞叶',4:'小脑',5:'丘脑',6:'下丘脑',7:'脑干',9:'胼胝体',10:'海马',11:'杏仁核',12:'布洛卡区',13:'威尔尼克区'}
const MEM_KINDS=['misconception','mnemonic','preference','followup','milestone']
const KIND_LABELS={misconception:'思维误区',mnemonic:'口诀锚点',preference:'学习习惯',followup:'待跟进复查',milestone:'已突破'}

function parseFrontmatter(md){
 const m=md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/)
 if(!m)return {meta:{},body:md.trim()}
 const meta={}
 for(const line of m[1].split('\n')){
  const i=line.indexOf(':')
  if(i>0)meta[line.slice(0,i).trim()]=line.slice(i+1).trim().replace(/^['"]|['"]$/g,'')
 }
 return {meta,body:m[2].trim()}
}

function ngrams(text){
 const s=String(text||'').toLowerCase()
 const set=new Set(s.match(/[a-z0-9]{2,}|[\u4e00-\u9fff]{2}/g)||[])
 for(const m of s.matchAll(/(?=([\u4e00-\u9fff]{2}))/g))set.add(m[1])
 return set
}

export function createAgentKit({root,dir,date,db,all,run}){
 const kitDir=join(root,'agent-kit')
 const userAgentDir=join(dir,'agent')
 const userSkillsDir=join(userAgentDir,'skills')
 mkdirSync(userSkillsDir,{recursive:true,mode:0o700})

 const seed=(file,content)=>{
  const p=join(userAgentDir,file)
  if(!existsSync(p))writeFileSync(p,content,'utf8')
 }
 seed('PROFILE.md',DEFAULT_PROFILE)
 seed('LEARNER_STATE.md',DEFAULT_LEARNER_STATE)
 seed('MEMORY.md',DEFAULT_MEMORY)
 seed('HEARTBEAT.md',DEFAULT_HEARTBEAT)

 // Tier 3: Structured Global Agent Memory Store (SQLite)
 if(db){
  db.exec(`CREATE TABLE IF NOT EXISTS agent_memories(
   id INTEGER PRIMARY KEY,
   kind TEXT NOT NULL,
   subject TEXT NOT NULL,
   tags TEXT NOT NULL,
   topic_k INTEGER,
   content TEXT NOT NULL,
   importance INTEGER NOT NULL,
   status TEXT NOT NULL,
   due_day TEXT NOT NULL,
   hits INTEGER NOT NULL,
   created_at TEXT NOT NULL,
   updated_at TEXT NOT NULL,
   last_used TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS amem_status ON agent_memories(status,kind,importance)`)
 }

 const safeRead=p=>existsSync(p)?readFileSync(p,'utf8').trim():''

 function readDoc(key){
  if(key==='soul')return safeRead(join(userAgentDir,'SOUL.md'))||safeRead(join(kitDir,'SOUL.md'))
  if(key==='workflow')return safeRead(join(userAgentDir,'WORKFLOW.md'))||safeRead(join(kitDir,'WORKFLOW.md'))
  if(key==='profile')return safeRead(join(userAgentDir,'PROFILE.md'))
  if(key==='learnerState')return safeRead(join(userAgentDir,'LEARNER_STATE.md'))
  if(key==='memory')return safeRead(join(userAgentDir,'MEMORY.md'))
  if(key==='heartbeat')return safeRead(join(userAgentDir,'HEARTBEAT.md'))
  throw Error('未知文档键：'+key)
 }

 function writeDoc(key,content,mode='replace'){
  const map={soul:'SOUL.md',workflow:'WORKFLOW.md',profile:'PROFILE.md',learnerState:'LEARNER_STATE.md',memory:'MEMORY.md',heartbeat:'HEARTBEAT.md'}
  const file=map[key]
  if(!file)throw Error('不支持编辑该文档：'+key)
  const text=String(content||'').trim().slice(0,12000)
  if(!text)throw Error('内容不能为空')
  const target=join(userAgentDir,file)
  let next=text
  if(mode==='append'){
   const cur=readDoc(key).replace(/\n- （暂无[^）]*）/g,'').trim()
   const stamp=date()
   next=(cur?cur+'\n':'')+'- ['+stamp+'] '+text.replace(/^[-*]\s*/,'')
  }
  writeFileSync(target,next.slice(0,16000)+'\n','utf8')
  return next
 }

 // ---------- Tier 3 Structured Memory Operations ----------
 const unpackMem=r=>({
  id:r.id,kind:r.kind,subject:r.subject||'',tags:JSON.parse(r.tags||'[]'),
  topicK:r.topic_k??null,content:r.content,importance:r.importance,
  status:r.status,dueDay:r.due_day||'',hits:r.hits||0,
  createdAt:r.created_at,updatedAt:r.updated_at,lastUsed:r.last_used||''
 })

 function listMemories({status='all',kind='all'}={}){
  if(!all)return []
  let rows=all('select * from agent_memories order by status asc, importance desc, updated_at desc, id desc').map(unpackMem)
  if(status!=='all')rows=rows.filter(r=>r.status===status)
  if(kind!=='all')rows=rows.filter(r=>r.kind===kind)
  return rows
 }

 function syncMemoryMarkdown(){
  if(!all)return
  const active=listMemories({status:'active'})
  const resolved=listMemories({status:'resolved'}).slice(0,15)
  const lines=['# 长期记忆索引（MEMORY · 自动同步自四层记忆库）','','> 活跃记忆 '+active.length+' 条 · 已攻克归档 '+resolved.length+' 条（每轮按置顶与当前话题精准激活 Top 8 条）','']
  if(!active.length){
   lines.push('- （暂无活跃长期记忆）')
  }else{
   for(const k of MEM_KINDS){
    const grp=active.filter(m=>m.kind===k)
    if(!grp.length)continue
    lines.push('## '+KIND_LABELS[k]+'（'+grp.length+'）')
    for(const m of grp){
     const meta=[m.importance===3?'置顶':'',m.subject,m.dueDay?'复查:'+m.dueDay:'',m.tags.length?m.tags.join('/'):''].filter(Boolean).join(' · ')
     lines.push(`- [#${m.id}] ${m.content}${meta?'（'+meta+'）':''}`)
    }
    lines.push('')
   }
  }
  if(resolved.length){
   lines.push('## 已攻克归档')
   for(const m of resolved)lines.push(`- ~~[#${m.id}] ${m.content}~~（${m.updatedAt}）`)
  }
  writeFileSync(join(userAgentDir,'MEMORY.md'),lines.join('\n').trim()+'\n','utf8')
 }

 function saveStructuredMemory({kind='misconception',subject='',tags=[],topicK=null,content='',importance=2,dueDay=''}){
  const text=String(content||'').trim().slice(0,600)
  if(!text)throw Error('记忆内容不能为空')
  const k=MEM_KINDS.includes(kind)?kind:'misconception'
  const sub=String(subject||'').trim().slice(0,30)
  const cleanTags=[...new Set((Array.isArray(tags)?tags:String(tags||'').split(/[,，、\s]+/)).map(x=>String(x).trim().slice(0,24)).filter(Boolean))].slice(0,8)
  const imp=Math.max(1,Math.min(3,Number(importance)||2))
  const due=/^\d{4}-\d{2}-\d{2}$/.test(String(dueDay||''))?String(dueDay):''
  const tk=Number.isInteger(topicK)?topicK:null
  const today=date()

  if(!db){
   writeDoc('memory',text,'append')
   return {id:0,kind:k,content:text,merged:false}
  }

  // Deduplicate against active memories of the same kind
  const existing=listMemories({status:'active',kind:k})
  const newGrams=ngrams(text)
  const dup=existing.find(m=>{
   if(m.content===text||m.content.includes(text)||text.includes(m.content))return true
   if(newGrams.size>=4){
    const oldGrams=ngrams(m.content)
    let inter=0
    for(const g of newGrams)if(oldGrams.has(g))inter++
    return inter/Math.min(newGrams.size,oldGrams.size)>=0.72
   }
   return false
  })

  if(dup){
   const mergedTags=[...new Set([...dup.tags,...cleanTags])].slice(0,8)
   const mergedContent=text.length>=dup.content.length?text:dup.content
   run(
    'update agent_memories set subject=?,tags=?,topic_k=?,content=?,importance=?,due_day=?,updated_at=? where id=?',
    sub||dup.subject,JSON.stringify(mergedTags),tk??dup.topicK,mergedContent,Math.max(dup.importance,imp),due||dup.dueDay,today,dup.id
   )
   syncMemoryMarkdown()
   return {...unpackMem(all('select * from agent_memories where id=?',dup.id)[0]),merged:true}
  }

  const id=Number(run(
   'insert into agent_memories(kind,subject,tags,topic_k,content,importance,status,due_day,hits,created_at,updated_at,last_used) values(?,?,?,?,?,?,?,?,?,?,?,?)',
   k,sub,JSON.stringify(cleanTags),tk,text,imp,'active',due,0,today,today,''
  ).lastInsertRowid)
  syncMemoryMarkdown()
  return {...unpackMem(all('select * from agent_memories where id=?',id)[0]),merged:false}
 }

 function resolveMemory(id,note=''){
  if(!all)return null
  const r=all('select * from agent_memories where id=?',Number(id))[0]
  if(!r)throw Error('未找到记忆 #'+id)
  const nextStatus=r.status==='resolved'?'active':'resolved'
  const nextContent=note?r.content+' → 已解决：'+String(note).trim().slice(0,120):r.content
  run('update agent_memories set status=?,content=?,updated_at=? where id=?',nextStatus,nextContent,date(),Number(id))
  syncMemoryMarkdown()
  return unpackMem(all('select * from agent_memories where id=?',Number(id))[0])
 }

 function pinMemory(id){
  if(!all)return null
  const r=all('select * from agent_memories where id=?',Number(id))[0]
  if(!r)throw Error('未找到记忆 #'+id)
  const nextImp=r.importance===3?2:3
  run('update agent_memories set importance=?,updated_at=? where id=?',nextImp,date(),Number(id))
  syncMemoryMarkdown()
  return unpackMem(all('select * from agent_memories where id=?',Number(id))[0])
 }

 function deleteMemory(id){
  if(!run)return
  run('delete from agent_memories where id=?',Number(id))
  syncMemoryMarkdown()
 }

 // Exact Tier 3 Activation Engine: Pinned/Due (max 3) + Contextual/Semantic Match (max 5)
 function activateMemories({queryText='',uiContext=null,touch=false}={}){
  const active=listMemories({status:'active'})
  const resolvedCount=listMemories({status:'resolved'}).length
  const today=date()

  // 1. Always-Pinned or Due Follow-ups (max 3)
  const pinnedPool=active.filter(m=>m.importance===3||(m.kind==='followup'&&m.dueDay&&m.dueDay<=today)||(m.kind==='preference'&&m.importance>=2))
   .sort((a,b)=>(b.importance-a.importance)||Number(!!(b.dueDay&&b.dueDay<=today))-Number(!!(a.dueDay&&a.dueDay<=today))||b.updatedAt.localeCompare(a.updatedAt))
  const pinned=pinnedPool.slice(0,3).map(m=>({...m,reason:m.dueDay&&m.dueDay<=today?'到期复查':m.importance===3?'置顶核心':'常驻习惯'}))
  const usedIds=new Set(pinned.map(m=>m.id))

  // 2. Context-Triggered Semantic Recall (max 5)
  const ctxStr=[queryText,uiContext?.summary||'',uiContext?.canvas||''].join(' ').trim()
  const ctxLower=ctxStr.toLowerCase()
  const qGrams=ngrams(ctxStr)
  const contextual=[]

  if(ctxStr){
   for(const m of active){
    if(usedIds.has(m.id))continue
    let score=0
    const reasons=[]
    if(uiContext?.k!=null&&m.topicK===uiContext.k){score+=22;reasons.push('当前考点')}
    if(m.subject&&(ctxStr.includes(m.subject)||ctxStr.includes(m.subject.slice(0,2)))){score+=9;reasons.push(m.subject)}
    for(const tag of m.tags){
     if(tag&&ctxLower.includes(tag.toLowerCase())){score+=12;reasons.push('#'+tag)}
    }
    const mGrams=ngrams(m.content)
    let gramHits=0
    for(const g of qGrams)if(mGrams.has(g))gramHits++
    if(gramHits){score+=Math.min(14,gramHits*2.5);if(!reasons.length)reasons.push('话题相关')}
    if(score>=4){
     score*=m.importance===2?1.2:1
     contextual.push({...m,score,reason:reasons.slice(0,2).join(' · ')||'语义匹配'})
    }
   }
   contextual.sort((a,b)=>b.score-a.score||b.updatedAt.localeCompare(a.updatedAt))
  }

  const pickedCtx=contextual.slice(0,5)
  const combined=[...pinned,...pickedCtx]
  if(touch&&run){
   for(const m of combined)run('update agent_memories set hits=hits+1, last_used=? where id=?',today,m.id)
  }
  return {pinned,contextual:pickedCtx,allActivated:combined,totalActive:active.length,totalResolved:resolvedCount}
 }

 // Tier 3 + Tier 4 Explicit Recall (searches active + resolved memories + past session summaries + journal)
 function recallArchive({query='',kind='all',subject='',includeResolved=true}){
  const q=String(query||'').trim().toLowerCase()
  const qGrams=ngrams(q)
  let mems=listMemories({status:includeResolved?'all':'active',kind})
  if(subject)mems=mems.filter(m=>m.subject.includes(subject))
  if(q){
   mems=mems.map(m=>{
    const hay=[m.content,m.subject,...m.tags].join(' ').toLowerCase()
    let sc=hay.includes(q)?20:0
    for(const g of qGrams)if(hay.includes(g))sc+=3
    return {...m,sc}
   }).filter(m=>m.sc>0).sort((a,b)=>b.sc-a.sc)
  }
  // Also search Tier 4 episodic archive (past session summaries & saved journal answers)
  const sessions=all?all("select id,title,summary,updated_at from chat_sessions where summary!='' order by updated_at desc limit 20").filter(s=>!q||(s.title+' '+s.summary).toLowerCase().includes(q)).slice(0,4):[]
  const journals=all?all('select id,day,body from journal order by id desc limit 25').filter(j=>!q||j.body.toLowerCase().includes(q)).slice(0,4).map(j=>({id:j.id,day:j.day,snippet:j.body.slice(0,220)})):[]
  return {memories:mems.slice(0,12),sessions,journals}
 }

 function updateProfileField(label,value){
  if(!value)return
  let cur=readDoc('profile')
  const re=new RegExp('(- \\*\\*'+label+'\\*\\*：).*')
  if(re.test(cur))cur=cur.replace(re,'$1'+value)
  else cur+='\n- **'+label+'**：'+value
  writeDoc('profile',cur,'replace')
 }

 function updateLearnerStateDoc(p){
  const stamp=date()
  const listStr=v=>Array.isArray(v)?v.filter(Boolean).join('；'):String(v||'').trim()
  const lines=[
   `# 考生当前学习状况画像（LEARNER_STATE）`,
   ``,
   `> 最近由 Pi312 校准于 ${stamp}`,
   ``,
   `- **备考阶段**：${p.stage||'持续评估中'}`,
   `- **作息与执行节奏**：${p.rhythmAssessment||'持续观察日历与复习节奏'}`,
   `- **优势与已掌握项**：${listStr(p.strengths)||'待进一步观察'}`,
   `- **核心薄弱与薄弱科**：${listStr(p.weaknesses)||'待进一步识别'}`,
   `- **典型思维误区/卡点**：${listStr(p.bottlenecks)||'暂无明显固定误区'}`,
   `- **近期最紧迫提分抓手**：${listStr(p.nextPriorities)||'结合到期复习与薄弱科稳步推进'}`
  ]
  if(p.confidenceNote)lines.push(`- **校准依据与待确认项**：${p.confidenceNote}`)
  const md=lines.join('\n')
  writeDoc('learnerState',md,'replace')
  if(p.examDate)updateProfileField('目标考试日期',p.examDate)
  if(p.stage)updateProfileField('当前备考阶段',p.stage)
  if(p.targetGoal)updateProfileField('目标院校或分数预期',p.targetGoal)
  if(p.dailyMinutes)updateProfileField('每日可投入学习时长',p.dailyMinutes+' 分钟/天')
  if(p.weaknesses?.length)updateProfileField('重点薄弱学科',listStr(p.weaknesses))
  if(p.preferredStyle)updateProfileField('偏好学习方式',p.preferredStyle)
  if(p.memoryNote)saveStructuredMemory({kind:'preference',subject:Array.isArray(p.weaknesses)?(p.weaknesses[0]||''):'',content:p.memoryNote,importance:2})
  return md
 }

 function scanSkillsFrom(baseDir,source){
  const list=[]
  if(!existsSync(baseDir))return list
  for(const entry of readdirSync(baseDir,{withFileTypes:true})){
   if(!entry.isDirectory())continue
   const p=join(baseDir,entry.name,'SKILL.md')
   if(!existsSync(p))continue
   const raw=readFileSync(p,'utf8')
   const {meta,body}=parseFrontmatter(raw)
   list.push({
    name:meta.name||entry.name,
    description:meta.description||body.split('\n').find(Boolean)||'312 专用技能',
    source,body,path:p
   })
  }
  return list
 }

 function listSkills(){
  const map=new Map()
  for(const s of scanSkillsFrom(join(kitDir,'skills'),'预装'))map.set(s.name,s)
  for(const s of scanSkillsFrom(userSkillsDir,'自定义'))map.set(s.name,s)
  return [...map.values()]
 }

 function loadSkill(name){
  const q=String(name||'').trim().toLowerCase()
  const skills=listSkills()
  const hit=skills.find(s=>s.name.toLowerCase()===q)||skills.find(s=>s.name.toLowerCase().includes(q))
  if(!hit)throw Error('未找到技能「'+name+'」，可用技能：'+skills.map(s=>s.name).join('、'))
  return hit
 }

 function computeLearnerDiagnostic(liveState){
  const s=liveState
  const today=s.today||date()
  const activeList=(s.desk?.list||[]).filter(t=>!t.archived)
  const subjects=(s.desk?.subjects||[]).map(name=>{
   const grp=activeList.filter(t=>t.subject===name)
   const seen=grp.filter(t=>t.count>0).length
   const passed=grp.filter(t=>t.status==='已通关').length
   const fuzzy=grp.filter(t=>t.status==='模糊').length
   const due=grp.filter(t=>t.count&&t.due<=today).length
   const pct=grp.length?Math.round((passed*100)/grp.length):0
   return {name,total:grp.length,seen,passed,fuzzy,due,pct}
  })

  const evs=s.events||[]
  const wrongEvs=evs.filter(e=>s.bank[e.k]?.[e.q]?.[2]!==e.pick)
  const highConfWrong=wrongEvs.filter(e=>e.conf===3).length
  const causeCounts={}
  for(const d of (s.desk?.diagnoses||[]))if(d.cause)causeCounts[d.cause]=(causeCounts[d.cause]||0)+1
  for(const r of (s.desk?.history||[]))if(r.detail?.cause)causeCounts[r.detail.cause]=(causeCounts[r.detail.cause]||0)+1
  const topCauses=Object.entries(causeCounts).sort((a,b)=>b[1]-a[1]).map(([cause,count])=>({cause,count}))
  const weakBrains=Object.entries(s.desk?.weak||{}).filter(([,v])=>v).map(([k])=>BRAIN_NAMES[k]||('#'+k))
  const accuracyPct=evs.length?Math.round(((evs.length-wrongEvs.length)/evs.length)*100):null

  const daysMap=s.calendar?.days||{}
  let plannedDays7d=0,totalSlots7d=0,doneSlots7d=0,totalMin7d=0
  for(let offset=-6;offset<=0;offset++){
   const d=date(offset),p=daysMap[d]
   if(p?.items?.length){
    plannedDays7d++
    totalSlots7d+=p.items.filter(x=>x.kind!=='休息').length
    doneSlots7d+=p.items.filter(x=>x.kind!=='休息'&&x.done).length
    totalMin7d+=p.items.reduce((a,x)=>a+x.min,0)
   }
  }
  const adherencePct=totalSlots7d?Math.round((doneSlots7d/totalSlots7d)*100):null

  const prof=readDoc('profile')
  const lstate=readDoc('learnerState')
  const profileGaps=[]
  if(!s.desk?.prefs?.exam&&/目标考试日期\*\*：待补充/.test(prof))profileGaps.push('未明确目标考试日期（影响倒计时与冲刺排期）')
  if(/当前备考阶段\*\*：待补充/.test(prof))profileGaps.push('未明确当前备考阶段（零基础 / 一轮基础 / 二轮强化 / 真题冲刺）')
  if(/每日可投入学习时长\*\*：待补充/.test(prof))profileGaps.push('未明确每日真实可投入学习时长')
  if(/重点薄弱学科\*\*：待补充/.test(prof))profileGaps.push('未明确自感最薄弱的 1–2 门学科')
  if(/尚未完成首次摸底/.test(lstate))profileGaps.push('尚未建立初始《考生当前学习状况画像》，待首次摸底并调用 update_learner_model 落盘')

  const totalTopics=activeList.length
  const totalSeen=activeList.filter(t=>t.count>0).length
  const totalPassed=activeList.filter(t=>t.status==='已通关').length

  return {
   today,totalTopics,totalSeen,totalPassed,dueCount:s.learning?.dueKs.length||0,
   subjects,
   imported:s.learning?.exams,errors:{totalAttempts:evs.length,wrongCount:wrongEvs.length,accuracyPct,highConfWrong,topCauses,weakBrains},
   rhythm:{plannedDays7d,totalSlots7d,doneSlots7d,adherencePct,totalMin7d,todayPlanned:!!s.calendar?.todayPlan,tomorrowPlanned:!!s.calendar?.nextPlan},
   profileGaps
  }
 }

 function buildLiveSnapshot(liveState,uiContext){
  const s=liveState
  const diag=computeLearnerDiagnostic(s)
  const today=diag.today
  const weekday=['周日','周一','周二','周三','周四','周五','周六'][new Date(today+'T12:00:00').getDay()]
  const exam=s.desk?.prefs?.exam||''
  const examLeft=exam?Math.round((new Date(exam+'T12:00:00')-new Date(today+'T12:00:00'))/86400000):null
  const tp=s.calendar?.todayPlan
  const np=s.calendar?.nextPlan
  const dueList=(s.learning?.dueKs||[]).slice(0,5).map(k=>{
   const t=s.desk.list.find(x=>x.k===k)
   return t?`${t.name}(k=${t.k},${t.subject},${t.level},${t.status})`:null
  }).filter(Boolean)
  const subjSummary=diag.subjects.map(x=>`${x.name.replace('心理学','').replace('心理','')}:${x.passed}通/${x.seen}练/${x.total}总`).join('，')
  const activeTasks=(s.tasks?.items||[]).filter(t=>t.enabled).map(t=>`${t.time} ${t.title}(${t.action})`)

  const lines=[
   '学习主线（建议，不自动改日历）：'+(s.learning?.paused?'今天暂停。':'')+(s.learning?.next||[]).map(n=>n.label+' · '+n.reason).join('；'),
   '导入题库最近60次中未点解析的记录：'+(diag.imported?.right||0)+'答对 / '+(diag.imported?.independent||0)+'次。到期原题 '+(s.learning?.dueExams||0)+' 道。重做正确不代表迁移通关。日程、复习、自评、真实作答分开解释。',
   `- **当前时间**：${today}（${weekday}），明天 ${s.calendar?.tomorrow||date(1)}`+(exam?`，目标考日 ${exam}（${examLeft>=0?'剩 '+examLeft+' 天':'已过'}）`:''),
   `- **今日/明日日程**：今日 ${tp?`已完 ${tp.items.filter(x=>x.kind!=='休息'&&x.done).length}/${tp.items.length} 段`:'未排'}；明日 ${np?`已排 ${np.items.length} 段`:'未排'}；近 7 天日历执行率 ${diag.rhythm.adherencePct!=null?diag.rhythm.adherencePct+'%（已排 '+diag.rhythm.plannedDays7d+' 天）':'尚无打卡记录'}`,
   `- **七科覆盖矩阵**：${subjSummary}`,
   `- **考点与错题诊断**：覆盖 ${diag.totalSeen}/${diag.totalTopics}（已通关 ${diag.totalPassed}），今日到期 ${diag.dueCount} 项${dueList.length?'（优先：'+dueList.join('；')+'）':''}；内置题最近60次正确率 ${diag.errors.accuracyPct!=null?diag.errors.accuracyPct+'%':'未作答'}，高信心错 ${diag.errors.highConfWrong} 道${diag.errors.topCauses.length?'，主错因：'+diag.errors.topCauses.slice(0,2).map(c=>c.cause+'×'+c.count).join('、'):''}`,
   `- **薄弱脑区**：${diag.errors.weakBrains.length?diag.errors.weakBrains.join('、'):'暂无标记'}`,
   `- **定时任务**：${activeTasks.length?activeTasks.join('；'):'暂无开启任务'}`,
   `- **本地资料库**：${(s.files||[]).map(f=>`${f.name}(${f.n}段)`).join('、')}`,
   `- **画像待补充缺口（profileGaps）**：${diag.profileGaps.length?diag.profileGaps.join('；'):'基础画像已完整，继续随学习行为动态校准'}`
  ]
  if(uiContext?.canvas){
   lines.push(`- **学生此刻正在看的右侧画布**：${uiContext.summary||uiContext.canvas}`)
  }
  return lines.join('\n')
 }

 function assembleSystemPrompt(liveState,uiContext,queryText='',touch=false){
  const skills=listSkills()
  const diag=computeLearnerDiagnostic(liveState)
  const activated=activateMemories({queryText,uiContext,touch})
  const skillIndex=skills.map(s=>`- \`${s.name}\`（${s.source}）：${s.description}`).join('\n')

  const activatedBlock=activated.allActivated.length
   ? activated.allActivated.map(m=>`- [#${m.id}][${KIND_LABELS[m.kind]||m.kind} · ${m.reason}] ${m.content}${m.subject?'（'+m.subject+'）':''}`).join('\n')
   : '- （当前话题暂无额外激活的 Tier 3 长期记忆；如需查询更早归档可调用 recall_memory）'

  const memoryProtocol=`<HARNESS_MEMORY_PROTOCOL priority="mandatory">
Pi312 底层强制协议（非可选技能，每轮必须遵守）：
【A · 四层记忆系统】
- **Tier 1（单会话工作记忆）**：本会话最近 8 轮与滚动摘要，仅服务当前对话，不污染其他会话。
- **Tier 2（全局常驻核心记忆）**：下方 PROFILE + LEARNER_STATE + 实时行为诊断，每轮 100% 自动前置激活。
- **Tier 3（全局按需激活记忆）**：从全局结构化记忆库中按「置顶/到期 + 本轮话题/画布语义」精准召回的 Top ${activated.allActivated.length} 条（库内活跃共 ${activated.totalActive} 条，已攻克归档 ${activated.totalResolved} 条）。
- **Tier 4（情景归档）**：过往会话摘要与助教长记录默认休眠，仅当学生提起历史内容时调用 \`recall_memory\` 检索。

【B · 教学与阅卷底层硬规则】
要求 AI 模拟、命制单选或变式题时，先调用 load_skill("item-writer")，再 open_canvas({view:"quiz",tab:4}) 让学生确认范围和材料。只说刷题时用 tab:0。
1. **讲授概念必做易混区分**：凡讲解或澄清任何 312 心理学概念、理论、实验或统计方法，禁止只孤立背定义，必须主动点出 **1–2 个最相邻、最容易混淆的概念**，给出「核心分界线 + 考场最小差异例句」，并尽量通过 \`search_knowledge\` 联动本地关联真题。
2. **主观题必按 312 规则模拟阅卷**：遇到学生提交简答/论述/实验设计/统计作答要求批改时，先调用 \`load_skill("exam-grader")\`，严格按 10 分制或 25 分制逐条赋分、输出踩点清单（✅/⚠/❌）与 1 分钟补写任务。
3. **记忆实时沉淀**：透露考期/阶段/时长/强弱变化立即调用 \`update_learner_model\`；暴露思维误区/好口诀/复查项立即调用 \`save_memory\`；攻克旧误区调用 \`resolve_memory(id)\`。
4. ${diag.profileGaps.length?'当前画像尚缺 '+diag.profileGaps.length+' 项关键信息，在认真解决眼前问题后，末尾最多自然顺带追问 1 项。':'基础画像已完整，继续动态校准。'}
</HARNESS_MEMORY_PROTOCOL>`

  return [
   memoryProtocol,
   readDoc('soul'),
   readDoc('workflow'),
   '## 预装专业技能库（Progressive Disclosure）\n遇到匹配业务场景时，先调用 `load_skill(name)` 加载完整操作手册：\n'+skillIndex,
   '## Tier 2 · 全局常驻核心记忆（PROFILE + LEARNER_STATE）\n'+readDoc('profile')+'\n\n'+readDoc('learnerState'),
   '## Tier 3 · 本轮精准激活的长期记忆（<ACTIVATED_MEMORIES>）\n'+activatedBlock,
   '## 实时学习行为诊断快照\n'+buildLiveSnapshot(liveState,uiContext)
  ].join('\n\n---\n\n')
 }

 function inspectKit(liveState,uiContext,toolDefs=[],queryText=''){
  const activated=activateMemories({queryText,uiContext,touch:false})
  return {
   docs:{
    soul:readDoc('soul'),
    workflow:readDoc('workflow'),
    profile:readDoc('profile'),
    learnerState:readDoc('learnerState'),
    memory:readDoc('memory'),
    heartbeat:readDoc('heartbeat')
   },
   diagnostic:computeLearnerDiagnostic(liveState),
   memorySystem:{
    items:listMemories({status:'all'}),
    activated,
    kindLabels:KIND_LABELS
   },
   skills:listSkills().map(({name,description,source,body})=>({name,description,source,body})),
   tools:toolDefs.map(t=>({name:t.name,label:t.label,description:t.description})),
   snapshot:buildLiveSnapshot(liveState,uiContext),
   assembledPreview:assembleSystemPrompt(liveState,uiContext,queryText,false)
  }
 }

 return {
  readDoc,writeDoc,updateLearnerStateDoc,computeLearnerDiagnostic,
  listMemories,saveStructuredMemory,resolveMemory,pinMemory,deleteMemory,activateMemories,recallArchive,
  listSkills,loadSkill,buildLiveSnapshot,assembleSystemPrompt,inspectKit
 }
}

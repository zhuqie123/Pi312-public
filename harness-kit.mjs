import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const DEFAULT_PROFILE=`# 考生画像（PROFILE）

- **目标考试**：待补充（如 考研通用 / 408 计算机 / 312 心理学 / 311 教育学 / 306 临床医学 / 法律硕士 / 自命题专业课）
- **目标考试日期**：待补充
- **当前备考阶段**：待补充（零基础 / 一轮基础 / 二轮强化 / 真题冲刺）
- **目标院校或分数预期**：待补充
- **每日可投入学习时长**：待补充
- **重点薄弱学科**：待补充
- **偏好学习方式**：先讲直观例子，再对比易混概念，最后出 1 道题检验
`

const DEFAULT_LEARNER_STATE=`# 考生当前学习状况画像（LEARNER_STATE）

> 由研pi 考研 Agent 结合你的做题/日历/复盘数据与对话主动构建并持续校准，也可手动修正。

- **当前判断状态**：尚未完成首次摸底（待 Pi 在对话中自然了解并结合行为数据建立）
- **备考阶段与节奏**：待评估
- **优势与已掌握项**：待观察
- **核心薄弱与卡点**：待识别
- **典型思维误区**：待观察
- **近期最紧迫提分抓手**：先完成 3 分钟摸底，明确考期、薄弱科与每日时长
`

const DEFAULT_MEMORY=`# 长期记忆索引（MEMORY · 自动同步自结构化记忆库）

> 研pi 采用四层记忆系统：本文件为 Tier 3 结构化记忆的可读镜像，每轮按置顶与当前话题精准激活 Top 8 条，不会全量膨胀上下文。

- （暂无结构化长期记忆，随着对话学习将自动沉淀）
`

const DEFAULT_HEARTBEAT=`# 主动巡检清单（HEARTBEAT）

每次开机巡检或每日简报时，按顺序检查以下 5 项：
1. 今日与明日日历是否已有学习安排，是否有未完成的打卡段；
2. 当前月份是否已制定「掌握目标」规划，以及是否进入新月份需要结合现状与上月月考结果进行动态校准；
3. FSRS 到期待复习考点是否堆积（> 5 项则提示优先清理）；
4. 近期是否存在高信心错误（高信心错最容易在考场再错，优先抽背复盘）；
5. 考生画像是否存在待补充缺口，或到期 followup 记忆是否需要主动回访。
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

export function createAgentKit({root,dir,date,db,all,run,registry=null}){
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

 // Exact Tier 3 Activation Engine: Pinned/Due (max 3) + Turn-Routed Contextual/Semantic Match (max 5)
 function activateMemories({queryText='',uiContext=null,route=null,touch=false}={}){
  const active=listMemories({status:'active'})
  const resolvedCount=listMemories({status:'resolved'}).length
  const today=date()
  const focusSubjects=route?.focusSubjects||[]
  const allowedSubjects=route?.allowedSubjects||[]

  // 1. Always-Pinned or Due Follow-ups (max 3; prefer universal or current-course memories first)
  const pinnedPool=active.filter(m=>m.importance===3||(m.kind==='followup'&&m.dueDay&&m.dueDay<=today)||(m.kind==='preference'&&m.importance>=2))
   .sort((a,b)=>{
    const aRel=!a.subject||!allowedSubjects.length||allowedSubjects.includes(a.subject)?1:0
    const bRel=!b.subject||!allowedSubjects.length||allowedSubjects.includes(b.subject)?1:0
    return (bRel-aRel)||(b.importance-a.importance)||Number(!!(b.dueDay&&b.dueDay<=today))-Number(!!(a.dueDay&&a.dueDay<=today))||b.updatedAt.localeCompare(a.updatedAt)
   })
  const pinned=pinnedPool.slice(0,3).map(m=>({...m,reason:m.dueDay&&m.dueDay<=today?'到期复查':m.importance===3?'置顶核心':'常驻习惯'}))
  const usedIds=new Set(pinned.map(m=>m.id))

  // 2. Context-Triggered Semantic Recall (max 5, course/subject routed to prevent cross-course noise)
  const ctxStr=[queryText,uiContext?.summary||'',uiContext?.canvas||''].join(' ').trim()
  const ctxLower=ctxStr.toLowerCase()
  const qGrams=ngrams(ctxStr)
  const contextual=[]

  if(ctxStr){
   for(const m of active){
    if(usedIds.has(m.id))continue
    let score=0,tagHits=0
    const reasons=[]
    if((uiContext?.k!=null&&m.topicK===uiContext.k)||(uiContext?.mentionedKs||[]).includes(m.topicK)){score+=22;reasons.push('艾特/当前考点')}
    if(m.subject&&focusSubjects.includes(m.subject)){score+=8;reasons.push('焦点:'+m.subject)}
    else if(m.subject&&(ctxStr.includes(m.subject)||ctxStr.includes(m.subject.slice(0,2)))){score+=9;reasons.push(m.subject)}
    for(const tag of m.tags){
     if(tag&&ctxLower.includes(tag.toLowerCase())){score+=12;tagHits++;reasons.push('#'+tag)}
    }
    const mGrams=ngrams(m.content)
    let gramHits=0
    for(const g of qGrams)if(mGrams.has(g))gramHits++
    if(gramHits){score+=Math.min(14,gramHits*2.5);if(!reasons.length)reasons.push('话题相关')}
    // Suppress unrelated-course memories when the turn is routed to specific subject(s)/course(s)
    if(allowedSubjects.length&&m.subject&&!allowedSubjects.includes(m.subject)&&tagHits===0&&!(uiContext?.k!=null&&m.topicK===uiContext.k)){
     score-=12
    }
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

 function syncProfileFromSettings({examProfile=null,examDate=''}={}){
  if(examProfile&&(examProfile.slotsConfirmed||examProfile.configured)){
   const subjStr=(examProfile.subjects||[]).join('、')
   const val=examProfile.examName+(subjStr&&!examProfile.examName.includes(subjStr)?`（${subjStr}）`:'')
   updateProfileField('目标考试',val)
  }
  if(examDate&&/^\d{4}-\d{2}-\d{2}$/.test(examDate)){
   updateProfileField('目标考试日期',examDate)
   const ls=readDoc('learnerState')
   if(ls.includes('明确考期')){
    writeDoc('learnerState',ls.replace(/明确考期[、，,]?/g,'明确'),'replace')
   }
  }
 }

 function updateLearnerStateDoc(p){
  const stamp=date()
  const listStr=v=>Array.isArray(v)?v.filter(Boolean).join('；'):String(v||'').trim()
  const lines=[
   `# 考生当前学习状况画像（LEARNER_STATE）`,
   ``,
   `> 最近由 研pi 校准于 ${stamp}`,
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

 function listSkills(activeProfile=null){
  const map=new Map()
  for(const s of scanSkillsFrom(join(kitDir,'skills'),'预装'))map.set(s.name,s)
  for(const s of scanSkillsFrom(userSkillsDir,'自定义'))map.set(s.name,s)
  const allSkills=[...map.values()]
  if(!activeProfile)return allSkills
  const hasBrain=(activeProfile.interactive||[]).includes('brain')
  return allSkills.filter(s=>s.name!=='neuro-anatomy'||hasBrain)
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

 function routeTurnContext(liveState,uiContext,queryText=''){
  const ep=liveState?.examProfile
  if(!registry||!ep)return {mounted:[],focusCourses:[],focusSubjects:[],directSubjects:[],allowedSubjects:[]}
  const activeTopic=uiContext?.k!=null?(liveState.desk?.list||[]).find(x=>x.k===uiContext.k):null
  const mentionSubjs=(uiContext?.mentionedNodes||[]).map(x=>x.subject).filter(Boolean)
  return registry.routeForTurn({
   mountedIds:ep.mountedCourses||[],
   subjects:ep.subjects||[],
   queryText:[queryText,...mentionSubjs].join(' '),
   uiContext,
   activeSubject:mentionSubjs[0]||activeTopic?.subject||''
  })
 }

 function buildLiveSnapshot(liveState,uiContext,route=null){
  const s=liveState
  const diag=computeLearnerDiagnostic(s)
  const today=diag.today
  const weekday=['周日','周一','周二','周三','周四','周五','周六'][new Date(today+'T12:00:00').getDay()]
  const exam=s.desk?.prefs?.exam||''
  const examLeft=exam?Math.round((new Date(exam+'T12:00:00')-new Date(today+'T12:00:00'))/86400000):null
  const tp=s.calendar?.todayPlan
  const np=s.calendar?.nextPlan
  const ep=s.examProfile||null
  const r=route||routeTurnContext(s,uiContext,'')
  const focusSubjs=r.focusSubjects||[]
  const dueList=(s.learning?.dueKs||[]).slice(0,4).map(k=>{
   const t=s.desk.list.find(x=>x.k===k)
   return t?`${t.name}(k=${t.k},${t.subject},${t.level})`:null
  }).filter(Boolean)

  // O(1) bounded subject coverage matrix: expand ONLY focus subjects or top 6 when mounted count is large
  const subjSummary=(()=>{
   if(focusSubjs.length&&diag.subjects.length>focusSubjs.length){
    const focused=diag.subjects.filter(x=>focusSubjs.includes(x.name))
    const rest=diag.subjects.filter(x=>!focusSubjs.includes(x.name))
    const restSeen=rest.reduce((a,x)=>a+x.seen,0),restTot=rest.reduce((a,x)=>a+x.total,0)
    return focused.map(x=>`${x.name}:${x.passed}通/${x.seen}练/${x.total}总`).join('，')+(rest.length?`（其余 ${rest.length} 科共 ${restSeen}/${restTot} 练，按需查全量）`:'')
   }
   const list=diag.subjects.length>7?diag.subjects.slice().sort((a,b)=>(b.due-a.due)||(a.pct-b.pct)).slice(0,5):diag.subjects
   const body=list.map(x=>`${x.name.replace('心理学','').replace('心理','')}:${x.passed}通/${x.seen}练/${x.total}总`).join('，')
   return diag.subjects.length>7?`${body}…（共 ${diag.subjects.length} 科，按需用 get_study_overview 查全量）`:body
  })()

  // O(1) bounded mounted course manifest & turn-focused course brief (NEVER bulk-dumps unmounted or full syllabi)
  const installedCount=registry?registry.listAll().length:0
  const mountedLine=(()=>{
   if(!ep)return ''
   if(!r.mounted?.length)return `- **当前目标考试与科目**：${ep.examName}（科目：${ep.subjects.slice(0,10).join('、')}${ep.subjects.length>10?' 等'+ep.subjects.length+'科':''}）`
   const mStr=r.mounted.map(c=>`${c.shortName}[${c.id}]`).join('、')
   const pageStr=(ep.subjectPages||[]).map(p=>p.title).join('/')
   return `- **当前挂载课程包（${r.mounted.length}/${installedCount} 套）**：${ep.examName} · ${mStr}`+(pageStr?`｜已建科目页：${pageStr}`:'')+(ep.slotsConfirmed?'':'（⚠ 尚未向考生确认四单元考试科目）')+`（细则按需用 \`load_course_pack\` 懒加载）`
  })()

  const focusBriefLines=(r.focusCourses||[]).slice(0,2).map(c=>{
   const rNames=Object.entries(c.rubrics||{}).slice(0,4).map(([k,v])=>`${k}(${v.full}分)`).join('/')
   const conf=(c.confusables||[]).slice(0,2).map(([pair])=>pair).join('；')
   return `- **本轮路由焦点课程【${c.shortName}】**：策略：${(c.strategy||'').slice(0,86)}｜阅卷：${rNames||'通用'}`+(conf?`｜高频易混：${conf}`:'')
  })

  // O(1) bounded local files summary (prioritize focus-course relevant files, cap at 5)
  const allFiles=s.files||[]
  const userFiles=allFiles.filter(f=>f.name!==s.pack&&!/^内置示范/.test(f.name))
  const sortedFiles=focusSubjs.length
   ? [...userFiles].sort((a,b)=>Number(focusSubjs.some(fs=>b.name.includes(fs.slice(0,2))))-Number(focusSubjs.some(fs=>a.name.includes(fs.slice(0,2)))))
   : userFiles
  const fileSummary=sortedFiles.slice(0,5).map(f=>`${f.name}(${f.n}段)`).join('、')+(userFiles.length>5?` 等共 ${userFiles.length} 份（用 search_knowledge 检索）`:'')

  const activeTasks=(s.tasks?.items||[]).filter(t=>t.enabled).slice(0,4).map(t=>`${t.time} ${t.title}(${t.action})`)
  const roadmap=s.calendar?.roadmap||{}
  const roadmapKeys=Object.keys(roadmap).sort()
  const curMonth=s.calendar?.currentMonth||today.slice(0,7)
  const curMonthPlan=roadmap[curMonth]||null
  const recal=s.calendar?.recalibration||{}
  const roadmapLine=(()=>{
   if(!roadmapKeys.length)return '尚未制定到考前的逐月掌握规划（可在日历中或对话中由 Pi 协助制定）'
   const span=roadmapKeys.length===1?roadmapKeys[0]:`${roadmapKeys[0]} ~ ${roadmapKeys.at(-1)}（共 ${roadmapKeys.length} 个月）`
   if(!curMonthPlan)return `已覆盖 ${span}，但本月（${curMonth}）暂无掌握目标`
   const doneT=curMonthPlan.masteryTargets.filter(t=>t.done).length
   const pendingT=curMonthPlan.masteryTargets.filter(t=>!t.done).slice(0,2).map(t=>(t.subject?`[${t.subject}]`:'')+t.outcome.slice(0,32)).join('；')
   const exParts=[]
   if(curMonthPlan.monthlyExam)exParts.push(`月考 ${curMonthPlan.monthlyExam.date}(${curMonthPlan.monthlyExam.status==='done'?'已完成':'待考'})`)
   if(curMonthPlan.stageExam)exParts.push(`阶段考 ${curMonthPlan.stageExam.date}(${curMonthPlan.stageExam.status==='done'?'已完成':'待考'})`)
   const curWeek=s.calendar?.currentWeek||''
   const curWeekPlan=(s.calendar?.weeklyRoadmap||{})[curWeek]||null
   const weekPart=curWeekPlan?`；本周已掌握 ${curWeekPlan.masteryTargets.filter(t=>t.done).length}/${curWeekPlan.masteryTargets.length} 项`:''
   return `已覆盖 ${span}；本月（${curMonth} · ${curMonthPlan.phase}）已掌握 ${doneT}/${curMonthPlan.masteryTargets.length} 项`+(pendingT?`，待攻克：${pendingT}`:'')+(exParts.length?'；'+exParts.join(' / '):'')+weekPart
  })()

  const lines=[
   '学习主线（建议，不自动改日历）：'+(s.learning?.paused?'今天暂停。':'')+(s.learning?.next||[]).map(n=>n.label+' · '+n.reason).join('；'),
   ...(mountedLine?[mountedLine]:[]),
   ...focusBriefLines,
   '导入题库最近60次中未点解析的记录：'+(diag.imported?.right||0)+'答对 / '+(diag.imported?.independent||0)+'次。到期原题 '+(s.learning?.dueExams||0)+' 道。重做正确不代表迁移通关。日程、复习、自评、真实作答分开解释。',
   `- **当前时间与考期**：${today}（${weekday}），明天 ${s.calendar?.tomorrow||date(1)}`+(exam?`，已确认目标考日 **${exam}**（${examLeft>=0?'距初试剩 '+examLeft+' 天':'已过'}，切勿再重复询问考期）`:'（尚未设置目标考日）'),
   `- **逐月掌握规划与月考/阶段考**：${roadmapLine}`,
   ...(recal.needsRecalibration?[`- **⚠ 新月动态校准提醒**：${recal.reason}`]:[]),
   `- **今日/明日日程**：今日 ${tp?`已完 ${tp.items.filter(x=>x.kind!=='休息'&&x.done).length}/${tp.items.length} 段`:'未排'}；明日 ${np?`已排 ${np.items.length} 段`:'未排'}；近 7 天日历执行率 ${diag.rhythm.adherencePct!=null?diag.rhythm.adherencePct+'%（已排 '+diag.rhythm.plannedDays7d+' 天）':'尚无打卡记录'}`,
   `- **学科覆盖矩阵**：${subjSummary}`,
   `- **考点与错题诊断**：覆盖 ${diag.totalSeen}/${diag.totalTopics}（已通关 ${diag.totalPassed}），今日到期 ${diag.dueCount} 项${dueList.length?'（优先：'+dueList.join('；')+'）':''}；内置题最近60次正确率 ${diag.errors.accuracyPct!=null?diag.errors.accuracyPct+'%':'未作答'}，高信心错 ${diag.errors.highConfWrong} 道${diag.errors.topCauses.length?'，主错因：'+diag.errors.topCauses.slice(0,2).map(c=>c.cause+'×'+c.count).join('、'):''}`,
   ...(s.mistakes?.stats?.active?[`- **错题本**：活跃 ${s.mistakes.stats.active} 题（高信心错 ${s.mistakes.stats.highConf} · 顽固 ${s.mistakes.stats.stubborn} · 今日到期 ${s.mistakes.stats.dueToday}）${s.mistakes.stats.byCause.length?' · 主错因：'+s.mistakes.stats.byCause.slice(0,2).map(c=>c.cause+'×'+c.count).join('、'):''}`]:[]),
   ...((ep?.interactive||[]).includes('brain')?[`- **薄弱脑区**：${diag.errors.weakBrains.length?diag.errors.weakBrains.join('、'):'暂无标记'}`]:[]),
   `- **定时任务**：${activeTasks.length?activeTasks.join('；'):'暂无开启任务'}`,
   `- **用户已上传教材资料**：${userFiles.length?`共 ${userFiles.length} 份（${fileSummary}）`:'尚未上传个人教材/讲义（建议先引导导入；若考生说晚点再导，明确告知两个入口：① 对话框左下角「导入资料」；② 右侧「知识库 → 资料与记录 → 教材上传与智能建库」）'}`,
   `- **画像待补充缺口（profileGaps）**：${diag.profileGaps.length?diag.profileGaps.join('；'):'基础画像已完整，继续随学习行为动态校准'}`
  ]
  if(uiContext?.mentionedNodes?.length){
   lines.push(`- **学生本轮 @ 艾特的知识库节点**：${uiContext.mentionedNodes.map(n=>`@${n.name}(k=${n.k},${n.subject})`).join('、')}`)
  }
  if(uiContext?.canvas){
   lines.push(`- **学生此刻正在看的右侧画布**：${uiContext.summary||uiContext.canvas}`)
  }
  const joined=lines.join('\n')
  return joined.length>1800?joined.slice(0,1760)+'\n…（快照已触发 O(1) 上下文预算保护截断，细节请用工具按需检索）':joined
 }

 function estMixedTokens(s){
  const str=String(s||'')
  let zh=0,ascii=0
  for(const c of str){if(/[\u4e00-\u9fff]/.test(c))zh++;else ascii++}
  return Math.round(zh*0.65+ascii*0.27)
 }
 function measureToolSchemas(list){
  if(!Array.isArray(list)||!list.length)return {chars:0,estTokens:0}
  const json=JSON.stringify(list.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.parameters||{}}})))
  return {chars:json.length,estTokens:estMixedTokens(json)}
 }

 function assembleWithTelemetry(liveState,uiContext,queryText='',touch=false,toolBundle=null){
  const ep=liveState?.examProfile||null
  const route=routeTurnContext(liveState,uiContext,queryText)
  const skills=listSkills(ep)
  const diag=computeLearnerDiagnostic(liveState)
  const activated=activateMemories({queryText,uiContext,route,touch})
  const skillIndex=skills.map(s=>`- \`${s.name}\`（${s.source}）：${s.description}`).join('\n')

  const activatedBlock=activated.allActivated.length
   ? activated.allActivated.map(m=>`- [#${m.id}][${KIND_LABELS[m.kind]||m.kind} · ${m.reason}] ${m.content}${m.subject?'（'+m.subject+'）':''}`).join('\n')
   : '- （当前话题暂无额外激活的 Tier 3 长期记忆；查历史可调 recall_memory）'

  const memoryProtocol=`<HARNESS_MEMORY_PROTOCOL priority="mandatory">
研pi 四层记忆与 O(1) 上下文运行时协议（每轮生效）：
- Tier 1（单会话）：最近 8 轮 + 滚动摘要，跨会话隔离。
- Tier 2（常驻核心）：下方 PROFILE + LEARNER_STATE + 本轮焦点快照（预算受控）。
- Tier 3（按需激活）：本轮精准召回 Top ${activated.allActivated.length} 条（活跃 ${activated.totalActive} / 归档 ${activated.totalResolved}）。
- Tier 4（冷库归档）：历史会话、课程包大纲/阅卷细则/易混库及科目基础认知档案默认零占用，按需调 \`load_course_pack\` / \`load_course_brief\` / \`recall_memory\` 懒加载。
- 画像校准：${diag.profileGaps.length?'尚缺 '+diag.profileGaps.length+' 项关键信息，认真解决眼前问题后末尾最多自然顺带追问 1 项。':'基础画像已完整，继续随行为动态校准。'}
</HARNESS_MEMORY_PROTOCOL>`

  const coreBlock=[memoryProtocol,readDoc('soul'),readDoc('workflow')].join('\n\n---\n\n')
  const skillBlock='## 技能目录（按需 `load_skill` 加载正文）\n'+skillIndex
  const rawTier2=readDoc('profile')+'\n\n'+readDoc('learnerState')
  const tier2Block='## Tier 2 · 常驻考生画像\n'+(rawTier2.length>1500?rawTier2.slice(0,1470)+'\n…（已按预算压缩）':rawTier2)
  const tier3Block='## Tier 3 · 本轮激活记忆\n'+activatedBlock
  const snapshotText=buildLiveSnapshot(liveState,uiContext,route)
  const snapBlock='## 实时诊断与焦点路由快照\n'+snapshotText

  const prompt=[coreBlock,skillBlock,tier2Block,tier3Block,snapBlock].join('\n\n---\n\n')
  const activeToolsList=Array.isArray(toolBundle)?toolBundle:(toolBundle?.activeTools||[])
  const allToolsList=Array.isArray(toolBundle)?toolBundle:(toolBundle?.allTools||activeToolsList)
  const activeGroups=Array.isArray(toolBundle)?['core']:(toolBundle?.activeGroups||['core'])
  const activeSchema=measureToolSchemas(activeToolsList)
  const allSchema=measureToolSchemas(allToolsList)
  const savedByToolRoutingChars=Math.max(0,allSchema.chars-activeSchema.chars)

  const rawLayers=[
   {id:'core',name:'底层宪法与循环协议',text:coreBlock,chars:coreBlock.length,estTokens:estMixedTokens(coreBlock)},
   {id:'skills',name:'动态裁剪技能索引',text:skillBlock,chars:skillBlock.length,estTokens:estMixedTokens(skillBlock)},
   {id:'tier2',name:'Tier 2 常驻考生画像',text:tier2Block,chars:tier2Block.length,estTokens:estMixedTokens(tier2Block)},
   {id:'tier3',name:'Tier 3 焦点召回记忆',text:tier3Block,chars:tier3Block.length,estTokens:estMixedTokens(tier3Block)},
   {id:'snapshot',name:'本轮路由与行为快照',text:snapBlock,chars:snapBlock.length,estTokens:estMixedTokens(snapBlock)},
   ...(activeToolsList.length?[{id:'tools',name:`活跃工具 Schema（${activeToolsList.length}/${allToolsList.length} 按需挂载）`,chars:activeSchema.chars,estTokens:activeSchema.estTokens}]:[])
  ]
  const totalChars=prompt.length
  const promptTokens=estMixedTokens(prompt)
  const totalWireChars=totalChars+activeSchema.chars
  const totalWireTokens=promptTokens+activeSchema.estTokens
  const maxBudgetChars=6400
  const maxBudgetTokens=3400
  const maxWireTokens=7500
  const catalogChars=registry?registry.catalogFootprintChars():0
  const installedList=registry?registry.listAll():[]
  const allSkillsCount=listSkills(null).length
  const totalLayerTokens=Math.max(1,rawLayers.reduce((a,l)=>a+l.estTokens,0))
  const contextBudget={
   totalChars,
   estTokens:promptTokens,
   maxBudgetChars,
   maxBudgetTokens,
   toolSchemaChars:activeSchema.chars,
   toolSchemaTokens:activeSchema.estTokens,
   allToolsSchemaChars:allSchema.chars,
   savedByToolRoutingChars,
   totalWireChars,
   totalWireTokens,
   maxWireTokens,
   withinBudget:totalChars<=maxBudgetChars&&totalWireTokens<=maxWireTokens,
   utilizationPct:Math.min(100,Math.round((totalWireTokens*100)/maxWireTokens)),
   installedCourses:installedList.length,
   mountedCourses:(route.mounted||[]).map(c=>({id:c.id,name:c.name,shortName:c.shortName})),
   focusCourses:(route.focusCourses||[]).map(c=>({id:c.id,name:c.name,shortName:c.shortName})),
   focusSubjects:route.focusSubjects||[],
   activeSkills:skills.length,
   gatedSkills:Math.max(0,allSkillsCount-skills.length),
   activeTools:activeToolsList.length,
   totalEligibleTools:allToolsList.length,
   deferredTools:Math.max(0,allToolsList.length-activeToolsList.length),
   activeToolGroups:activeGroups,
   catalogFootprintChars:catalogChars,
   savedByLazyLoadChars:Math.max(0,catalogChars-Math.min(catalogChars,focusBriefChars(route))),
   layers:rawLayers.map(({id,name,chars,estTokens})=>({id,name,chars,estTokens,pct:Math.round((estTokens*100)/totalLayerTokens)}))
  }

  return {prompt,snapshot:snapshotText,route,skills,activated,diag,contextBudget}
 }

 function focusBriefChars(route){
  return (route?.focusCourses||[]).reduce((a,c)=>a+(c.strategy||'').length+120,0)
 }

 function assembleSystemPrompt(liveState,uiContext,queryText='',touch=false){
  return assembleWithTelemetry(liveState,uiContext,queryText,touch).prompt
 }

 function inspectKit(liveState,uiContext,toolBundle=[],queryText=''){
  const activeToolsList=Array.isArray(toolBundle)?toolBundle:(toolBundle?.activeTools||[])
  const allToolsList=Array.isArray(toolBundle)?toolBundle:(toolBundle?.allTools||activeToolsList)
  const groupMeta=(!Array.isArray(toolBundle)&&toolBundle?.groupMeta)||{}
  const activeSet=new Set(activeToolsList.map(t=>t.name))
  const res=assembleWithTelemetry(liveState,uiContext,queryText,false,toolBundle)
  return {
   docs:{
    soul:readDoc('soul'),
    workflow:readDoc('workflow'),
    profile:readDoc('profile'),
    learnerState:readDoc('learnerState'),
    memory:readDoc('memory'),
    heartbeat:readDoc('heartbeat')
   },
   diagnostic:res.diag,
   contextBudget:res.contextBudget,
   memorySystem:{
    items:listMemories({status:'all'}),
    activated:res.activated,
    kindLabels:KIND_LABELS
   },
   skills:res.skills.map(({name,description,source,body})=>({name,description,source,body})),
   tools:activeToolsList.map(t=>({name:t.name,label:t.label,description:t.description,group:t.group||'core',groupLabel:groupMeta[t.group||'core']||'核心'})),
   deferredTools:allToolsList.filter(t=>!activeSet.has(t.name)).map(t=>({name:t.name,label:t.label,description:t.description,group:t.group||'other',groupLabel:groupMeta[t.group]||t.group||'按需'})),
   snapshot:res.snapshot,
   assembledPreview:res.prompt
  }
 }

 return {
  readDoc,writeDoc,updateProfileField,syncProfileFromSettings,updateLearnerStateDoc,computeLearnerDiagnostic,
  listMemories,saveStructuredMemory,resolveMemory,pinMemory,deleteMemory,activateMemories,recallArchive,
  listSkills,loadSkill,buildLiveSnapshot,assembleSystemPrompt,inspectKit
 }
}

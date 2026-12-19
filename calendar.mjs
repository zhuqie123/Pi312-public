import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {tutor} from './agent.mjs'
export const outline=JSON.parse(readFileSync(new URL('./outline.json',import.meta.url)))
export const parts=['整卷','单选题','多选题','简答题','综合题','客观题','主观题','错题重做','阅读与翻译','写作','计算与证明','算法设计']
export function buildCatalog(srcOutline=outline,profile=null){
 const map={}
 ;(srcOutline||outline).forEach((s,i)=>(s.chapters||[]).forEach((c,j)=>{
  const id='c'+i+'-'+(j+1),label=s.name+' · '+(j+1)+' '+c.name
  map[id]={label,doc:'map'+i,page:c.page||1}
  ;(c.sections||[]).forEach((t,n)=>map[id+'-'+(n+1)]={label:label+' / '+t,doc:'map'+i,page:c.page||1})
 }))
 const tag=profile?.preset==='312-psych'?' 312 真题':' 考研真题'
 for(let y=2026;y>=2015;y--)map['y'+y]={label:y+' 年'+tag,doc:'y'+y,paper:true}
 if(!profile||profile.preset==='312-psych'){
  for(const [prefix,name] of [['qs','勤思模拟卷'],['z','2026 赵四']])for(let i=1;i<=4;i++)map[prefix+i]={label:name+' · 第 '+i+' 套',doc:prefix+i,paper:true}
 }
 for(let i=1;i<=4;i++)map['sim'+i]={label:'全真模拟卷 · 第 '+i+' 套',doc:'sim'+i,paper:true}
 return map
}
export const catalog=buildCatalog(outline,{preset:'312-psych'})
const fail=s=>{throw Error(s)}
export function checkPlan(input,activeCatalog=catalog){
 const {start,budget,items}=input
 if(!Number.isInteger(start)||start<0||start>=1440||!Number.isInteger(budget)||budget<5||budget>1440-start)fail('请检查开始时间和可用分钟，计划需在当天结束')
 if(!Array.isArray(items)||items.length>30)fail('最多排 30 段')
 let time=start
 const list=items.map(({kind,id,title,part,min,goal,done,readingK})=>{
  const cleanTitle=String(title||'').trim().slice(0,120)
  const target=id&&Object.hasOwn(activeCatalog,id)&&activeCatalog[id]
  if(!['学习','背诵','做题','休息'].includes(kind))fail('请选择任务类型')
  if(kind!=='休息'){
   if(target){
    if(!!target.paper!==(kind==='做题'))fail('请从目录选择对应章节或试卷')
   }else if(!cleanTitle){
    fail('请从目录选择对应章节/试卷，或填写自定义学习内容')
   }
  }
  if(kind==='做题'&&part&&!parts.includes(part))fail('请选择题型')
  if(kind==='做题'&&target&&!part)fail('请选择题型')
  if(!Number.isInteger(min)||min<1||min>720)fail('请检查每段时长')
  time+=min
  const check=kind==='做题'&&!target&&Number.isSafeInteger(readingK)&&readingK>=0
  return {...(check?{readingK}:{}),kind,id:kind==='休息'?'':(target?id:''),title:kind==='休息'?'':(target?'':cleanTitle),part:kind==='做题'?(part||'整卷'):'',min,goal:String(goal||'').slice(0,180),done:done===true}
 })
 if(time-start>budget)fail('超出 '+(time-start-budget)+' 分钟，请缩短任务或增加可用时间')
 return {start,budget,items:list}
}
const validDay=s=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false
 const [y,m,d]=s.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d))
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d
}
export const validMonth=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)
const monthLastDay=ym=>{
 const [y,m]=ym.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate()
 return ym+'-'+String(last).padStart(2,'0')
}
const prevMonthOf=ym=>{
 const [y,m]=ym.split('-').map(Number)
 return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0')
}
export const mondayOf=iso=>{
 const [y,m,d]=iso.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d))
 const diff=(dt.getUTCDay()+6)%7
 dt.setUTCDate(dt.getUTCDate()-diff)
 return [dt.getUTCFullYear(),String(dt.getUTCMonth()+1).padStart(2,'0'),String(dt.getUTCDate()).padStart(2,'0')].join('-')
}
const addIsoDays=(iso,delta)=>{
 const [y,m,d]=iso.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d+delta))
 return [dt.getUTCFullYear(),String(dt.getUTCMonth()+1).padStart(2,'0'),String(dt.getUTCDate()).padStart(2,'0')].join('-')
}
const CHORE_ONLY=/^(?:看完|听完|刷完|背完|过一遍|通读|做完|学完|复习完|看|刷|背|听)[^，。；]{0,26}$/
const MASTERY_VERBS=/掌握|区分|辨析|解释|独立|设计|计算|判断|复述|分析|应用|拆解|构建|踩点|闭卷|迁移|梳理|对比|推导|识别|说明|运用|诊断|正确率|分/
export function checkMonthPlan(input,{strictMastery=false,today=''}={}){
 if(!input||typeof input!=='object')fail('月度规划格式无效')
 const month=String(input.month||'').trim()
 if(!validMonth(month))fail('月份格式无效，请使用 YYYY-MM（例如 2027-01）')
 const phase=String(input.phase||'阶段推进').trim().slice(0,24)||'阶段推进'
 const focusSubjects=Array.isArray(input.focusSubjects)
  ? [...new Set(input.focusSubjects.map(x=>String(x||'').trim().slice(0,16)).filter(Boolean))].slice(0,7)
  : []
 const rawTargets=Array.isArray(input.masteryTargets)?input.masteryTargets:[]
 if(!rawTargets.length)fail(month+' 至少需要 1 条具体的「掌握目标」')
 if(rawTargets.length>12)fail(month+' 最多设置 12 条掌握目标，建议聚焦最关键的 3–6 项')
 const masteryTargets=rawTargets.map((t,idx)=>{
  const obj=typeof t==='string'?{outcome:t}:(t||{})
  const outcome=String(obj.outcome||obj.title||'').trim().slice(0,220)
  const criterion=String(obj.criterion||'').trim().slice(0,180)
  const subject=String(obj.subject||'').trim().slice(0,18)
  if(!outcome)fail(month+' 第 '+(idx+1)+' 条掌握目标不能为空')
  if(strictMastery){
   if(CHORE_ONLY.test(outcome)&&!MASTERY_VERBS.test(outcome)){
    fail(`掌握目标「${outcome}」写成了“干什么（看/刷/背任务）”而非“掌握什么”。请改写为可检验的掌握结果（例如：能闭卷区分某两个易混概念、能独立设计某实验范式或完成某类统计选型）。`)
   }
   if(!criterion||criterion.length<4){
    fail(`掌握目标「${outcome}」缺少「验收标准（criterion）」，请写清如何判定已掌握（例如闭卷抽背达标、易混题正确率或主观题踩点要求）。`)
   }
  }
  return {
   id:String(obj.id||('t'+(idx+1))).slice(0,24),
   subject,
   outcome,
   criterion:criterion||'能闭卷用自己的话复述并做对关联易混辨析题',
   done:obj.done===true
  }
 })
 const normExam=(ex,kind)=>{
  if(!ex||typeof ex!=='object')return null
  const exDate=validDay(ex.date)?ex.date:(kind==='monthly'?monthLastDay(month):'')
  if(kind==='stage'&&!exDate)fail(month+' 的阶段考需指定有效日期 YYYY-MM-DD')
  const title=String(ex.title||(kind==='monthly'?Number(month.slice(5))+' 月掌握度月考':'阶段综合验收考')).trim().slice(0,60)
  const scope=String(ex.scope||'本月核心掌握目标').trim().slice(0,180)
  const format=String(ex.format||(kind==='monthly'?'易混选择 + 概念辨析简答（按 312 规则批改）':'贴合个人进度的 312 综合模拟卷')).trim().slice(0,180)
  const reason=kind==='stage'?String(ex.reason||'按个人备考节奏设定的阶段验收节点').trim().slice(0,180):''
  const status=ex.status==='done'?'done':'planned'
  const scoreNote=String(ex.scoreNote||'').trim().slice(0,300)
  return kind==='stage'
   ? {date:exDate,title,scope,format,reason,status,scoreNote}
   : {date:exDate,title,scope,format,status,scoreNote}
 }
 const monthlyExam=normExam(input.monthlyExam||{date:monthLastDay(month)},'monthly')
 const stageExam=input.stageExam?normExam(input.stageExam,'stage'):null
 const calibratedAt=validDay(input.calibratedAt)?input.calibratedAt:(today||'')
 const calibrationNote=String(input.calibrationNote||'').trim().slice(0,240)
 return {month,phase,focusSubjects,masteryTargets,monthlyExam,stageExam,calibratedAt,calibrationNote}
}
export function checkWeekPlan(input,{strictMastery=false}={}){
 if(!input||typeof input!=='object')fail('周规划格式无效')
 const rawWeek=String(input.week||'').trim()
 if(!validDay(rawWeek))fail('周起始日期无效，请使用 YYYY-MM-DD（周一）')
 const week=mondayOf(rawWeek)
 const focus=String(input.focus||'').trim().slice(0,120)
 const rawTargets=Array.isArray(input.masteryTargets)?input.masteryTargets:[]
 if(!rawTargets.length)fail('本周规划至少需要 1 条具体的「掌握目标」')
 if(rawTargets.length>8)fail('本周最多设置 8 条掌握目标，建议聚焦 2–4 项')
 const masteryTargets=rawTargets.map((t,idx)=>{
  const obj=typeof t==='string'?{outcome:t}:(t||{})
  const outcome=String(obj.outcome||obj.title||'').trim().slice(0,220)
  const criterion=String(obj.criterion||'').trim().slice(0,180)
  const subject=String(obj.subject||'').trim().slice(0,18)
  if(!outcome)fail('本周第 '+(idx+1)+' 条掌握目标不能为空')
  if(strictMastery){
   if(CHORE_ONLY.test(outcome)&&!MASTERY_VERBS.test(outcome)){
    fail(`周目标「${outcome}」偏重“干什么”而非“掌握什么”。请改写为具体可验收的掌握结果。`)
   }
   if(!criterion||criterion.length<4){
    fail(`周目标「${outcome}」缺少验收标准（criterion），请写清怎么算掌握。`)
   }
  }
  return {
   id:String(obj.id||('w'+(idx+1))).slice(0,24),
   subject,outcome,
   criterion:criterion||'闭卷复述准确且易混辨析正确',
   done:obj.done===true
  }
 })
 let weeklyCheck=null
 if(input.weeklyCheck&&typeof input.weeklyCheck==='object'){
  const ex=input.weeklyCheck
  weeklyCheck={
   date:validDay(ex.date)?ex.date:addIsoDays(week,6),
   title:String(ex.title||'本周掌握小测').trim().slice(0,60),
   scope:String(ex.scope||focus||'本周核心掌握目标').trim().slice(0,160),
   status:ex.status==='done'?'done':'planned',
   scoreNote:String(ex.scoreNote||'').trim().slice(0,240)
  }
 }
 return {week,month:week.slice(0,7),focus:focus||masteryTargets[0].outcome.slice(0,36),masteryTargets,weeklyCheck}
}
export function calendar({dir,date,db,all,run,getProfile=null}){
 const curOutline=()=>getProfile?.()?.outline||outline
 const curCatalog=()=>buildCatalog(curOutline(),getProfile?.())
 const file=join(dir,'本机资料索引.json')
 const links=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{}
 const local=Object.keys(links).filter(k=>/^(map[0-6]|y20\d\d|qs[1-4]|z[1-4])$/.test(k)&&/\.pdf$/i.test(links[k])&&existsSync(links[k]))
 db.exec(`CREATE TABLE IF NOT EXISTS daily(id INTEGER PRIMARY KEY,day TEXT,body TEXT);
 CREATE TABLE IF NOT EXISTS monthly_roadmap(month TEXT PRIMARY KEY,body TEXT NOT NULL,updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS weekly_roadmap(week TEXT PRIMARY KEY,body TEXT NOT NULL,updated_at TEXT NOT NULL)`)
 const latestRow=day=>all('select * from daily where day=? order by id desc limit 1',day)[0]
 const read=day=>{
  const r=latestRow(day)
  if(!r)return null
  const body=JSON.parse(r.body)
  return body?.cleared?null:{...body,version:r.id}
 }
 const allDays=()=>{
  const map={}
  for(const r of all('select id,day,body from daily order by id asc')){
   const body=JSON.parse(r.body)
   if(body?.cleared)delete map[r.day]
   else map[r.day]={...body,version:r.id}
  }
  return map
 }
 const allRoadmap=()=>{
  const map={}
  for(const r of all('select month,body,updated_at from monthly_roadmap order by month asc')){
   try{map[r.month]={...JSON.parse(r.body),updatedAt:r.updated_at}}catch{}
  }
  return map
 }
 const saveMonthRow=plan=>{
  const now=date()
  const {updatedAt:_,...clean}=plan
  run('insert or replace into monthly_roadmap(month,body,updated_at) values(?,?,?)',clean.month,JSON.stringify(clean),now)
  return {...clean,updatedAt:now}
 }
 const allWeekly=()=>{
  const map={}
  for(const r of all('select week,body,updated_at from weekly_roadmap order by week asc')){
   try{map[r.week]={...JSON.parse(r.body),updatedAt:r.updated_at}}catch{}
  }
  return map
 }
 const saveWeekRow=plan=>{
  const now=date()
  const {updatedAt:_,...clean}=plan
  run('insert or replace into weekly_roadmap(week,body,updated_at) values(?,?,?)',clean.week,JSON.stringify(clean),now)
  return {...clean,updatedAt:now}
 }
 const computeRoadmapMeta=roadmap=>{
  const today=date(),currentMonth=today.slice(0,7),monthStart=currentMonth+'-01'
  const monthExams={}
  const pushExam=(type,month,ex)=>{
   if(!ex?.date)return
   ;(monthExams[ex.date]??=[]).push({type,month,...ex})
  }
  const plannedExams=[]
  for(const [m,p] of Object.entries(roadmap)){
   if(p.monthlyExam){
    pushExam('monthly',m,p.monthlyExam)
    if(p.monthlyExam.status!=='done'&&p.monthlyExam.date>=today)plannedExams.push({type:'monthly',month:m,...p.monthlyExam})
   }
   if(p.stageExam){
    pushExam('stage',m,p.stageExam)
    if(p.stageExam.status!=='done'&&p.stageExam.date>=today)plannedExams.push({type:'stage',month:m,...p.stageExam})
   }
  }
  plannedExams.sort((a,b)=>a.date.localeCompare(b.date))
  const cur=roadmap[currentMonth]||null
  const prevM=prevMonthOf(currentMonth),prev=roadmap[prevM]||null
  const carryoverTargets=(prev?.masteryTargets||[]).filter(t=>!t.done).map(t=>({month:prevM,subject:t.subject,outcome:t.outcome}))
  const prevMonthlyExam=prev?.monthlyExam?{month:prevM,...prev.monthlyExam}:null
  const hasRoadmap=Object.keys(roadmap).length>0
  let needsRecalibration=false,reason=''
  if(cur&&(!cur.calibratedAt||cur.calibratedAt<monthStart)){
   needsRecalibration=true
   reason='新一个月已开始，'+Number(currentMonth.slice(5))+' 月目标还是此前（'+(cur.calibratedAt||'预排')+'）制定的'+(carryoverTargets.length?'，且上月遗留 '+carryoverTargets.length+' 项未掌握目标':'')+'，建议按现状校准'
  }else if(hasRoadmap&&!cur){
   needsRecalibration=true
   reason='已有长期规划，但本月（'+currentMonth+'）尚未设定掌握目标，建议按当前状态补充'
  }else if(cur&&prevMonthlyExam&&prevMonthlyExam.status==='done'&&prevMonthlyExam.scoreNote&&cur.calibratedAt<prevMonthlyExam.date){
   needsRecalibration=true
   reason='上月月考已完成复盘，建议结合月考暴露的薄弱项微调本月掌握目标'
  }
  return {
   currentMonth,
   monthExams,
   recalibration:{
    currentMonth,hasRoadmap,hasCurrentMonth:!!cur,needsRecalibration,reason,
    carryoverTargets,prevMonth:prev?prevM:'',prevMonthlyExam,
    upcomingExam:plannedExams[0]||null
   }
  }
 }
 const activity=()=>{
  const map={}
  for(const r of all('select day,count(*) as n from events group by day'))(map[r.day]??={quiz:0,review:0}).quiz=r.n
  for(const r of all("select day,count(*) as n from records where kind='review' and json_extract(data,'$.detail.q') is null group by day"))(map[r.day]??={quiz:0,review:0}).review=r.n
  if(all("select name from sqlite_master where type='table' and name='exam_evidence'").length)
   for(const r of all('select day,count(*) as n from exam_evidence group by day'))(map[r.day]??={quiz:0,review:0}).exam=r.n
  return map
 }
 const state=()=>{
  const days=allDays(),roadmap=allRoadmap(),weeklyRoadmap=allWeekly(),meta=computeRoadmapMeta(roadmap)
  const actOutline=curOutline(),actCatalog=curCatalog()
  return {outline:actOutline,catalog:actCatalog,parts,local,tomorrow:date(1),todayPlan:days[date()]||null,nextPlan:days[date(1)]||null,days,activity:activity(),roadmap,weeklyRoadmap,currentWeek:mondayOf(date()),...meta}
 }
 async function handle(p,key){
 if(p.op==='saveWeek'){
  const plan=checkWeekPlan(p.plan,{strictMastery:!!p.strictMastery})
  return {saved:saveWeekRow(plan),weeklyRoadmap:allWeekly()}
 }
 if(p.op==='toggleWeekTarget'){
  if(!validDay(p.week))fail('周日期无效')
  const wk=mondayOf(p.week),cur=allWeekly()[wk]
  if(!cur)fail('未找到该周规划')
  const idx=cur.masteryTargets.findIndex(t=>t.id===String(p.targetId||''))
  if(idx<0)fail('未找到对应周目标')
  cur.masteryTargets[idx]={...cur.masteryTargets[idx],done:!cur.masteryTargets[idx].done}
  return {saved:saveWeekRow(cur),weeklyRoadmap:allWeekly()}
 }
 if(p.op==='recordWeekCheck'){
  if(!validDay(p.week))fail('周日期无效')
  const wk=mondayOf(p.week),cur=allWeekly()[wk]
  if(!cur)fail('未找到该周规划')
  cur.weeklyCheck={
   ...(cur.weeklyCheck||{date:addIsoDays(wk,6),title:'本周掌握小测',scope:cur.focus}),
   status:p.status==='done'?'done':'planned',
   scoreNote:String(p.scoreNote??cur.weeklyCheck?.scoreNote??'').trim().slice(0,240)
  }
  return {saved:saveWeekRow(cur),weeklyRoadmap:allWeekly()}
 }
 if(p.op==='deleteWeek'){
  if(!validDay(p.week))fail('周日期无效')
  const wk=mondayOf(p.week)
  run('delete from weekly_roadmap where week=?',wk)
  return {deleted:wk,weeklyRoadmap:allWeekly()}
 }
 if(p.op==='saveMonth'){
  const today=date()
  const existing=allRoadmap()[p.plan?.month]
  const plan=checkMonthPlan({
   ...p.plan,
   calibratedAt:p.plan?.calibratedAt||(p.plan?.month===today.slice(0,7)?today:(existing?.calibratedAt||today))
  },{strictMastery:!!p.strictMastery,today})
  return {saved:saveMonthRow(plan),roadmap:allRoadmap()}
 }
 if(p.op==='saveRoadmap'){
  if(!Array.isArray(p.months)||!p.months.length)fail('请至少提供 1 个月的掌握规划')
  if(p.months.length>24)fail('单次最多写入 24 个月的规划')
  const today=date(),curM=today.slice(0,7)
  const note=String(p.calibrationNote||'').trim().slice(0,240)
  const checked=p.months.map(m=>checkMonthPlan({
   ...m,
   calibratedAt:m.calibratedAt||today,
   calibrationNote:m.calibrationNote||(m.month===curM?note:'')
  },{strictMastery:!!p.strictMastery,today}))
  db.exec('begin')
  try{
   const saved=checked.map(saveMonthRow)
   db.exec('commit')
   return {saved,roadmap:allRoadmap()}
  }catch(e){db.exec('rollback');throw e}
 }
 if(p.op==='toggleTarget'){
  if(!validMonth(p.month))fail('月份无效')
  const cur=allRoadmap()[p.month]
  if(!cur)fail('未找到该月规划')
  const idx=cur.masteryTargets.findIndex(t=>t.id===String(p.targetId||''))
  if(idx<0)fail('未找到对应掌握目标')
  cur.masteryTargets[idx]={...cur.masteryTargets[idx],done:!cur.masteryTargets[idx].done}
  const saved=saveMonthRow(cur)
  return {saved,roadmap:allRoadmap()}
 }
 if(p.op==='recordExamResult'){
  if(!validMonth(p.month))fail('月份无效')
  const cur=allRoadmap()[p.month]
  if(!cur)fail('未找到该月规划')
  const keyName=p.examType==='stage'?'stageExam':'monthlyExam'
  if(!cur[keyName])fail('该月未设置对应的考试节点')
  const nextStatus=p.status==='done'?'done':'planned'
  const nextDate=validDay(p.date)?p.date:cur[keyName].date
  const nextNote=String(p.scoreNote??cur[keyName].scoreNote??'').trim().slice(0,300)
  cur[keyName]={...cur[keyName],status:nextStatus,date:nextDate,scoreNote:nextNote}
  if(Array.isArray(p.masteredIds)&&p.masteredIds.length){
   const doneSet=new Set(p.masteredIds.map(String))
   cur.masteryTargets=cur.masteryTargets.map(t=>doneSet.has(t.id)?{...t,done:true}:t)
  }
  const saved=saveMonthRow(cur)
  return {saved,roadmap:allRoadmap()}
 }
 if(p.op==='confirmCalibration'){
  const m=validMonth(p.month)?p.month:date().slice(0,7)
  const cur=allRoadmap()[m]
  if(!cur)fail('未找到该月规划')
  cur.calibratedAt=date()
  if(p.note)cur.calibrationNote=String(p.note).trim().slice(0,240)
  const saved=saveMonthRow(cur)
  return {saved,roadmap:allRoadmap()}
 }
 if(p.op==='deleteMonth'){
  if(!validMonth(p.month))fail('月份无效')
  run('delete from monthly_roadmap where month=?',p.month)
  return {deleted:p.month,roadmap:allRoadmap()}
 }
 if(p.op==='open'){
 const doc=curCatalog()[p.id]?.doc
 if(!local.includes(doc))fail('这台电脑未关联该 PDF，请使用自己的资料')
 const child=spawn(process.platform==='darwin'?'open':process.platform==='win32'?'explorer':'xdg-open',[links[doc]],{stdio:'ignore'})
 await new Promise((resolve,reject)=>{child.on('error',()=>reject(Error('无法打开阅读器')));child.on('exit',code=>code===0?resolve():reject(Error('请检查本地 PDF 阅读器')))})
 return {}
 }
 if(!validDay(p.day))fail('日期无效，请刷新')
 if(p.op==='chat'){
 const actCatalog=curCatalog()
 const context=Object.entries(actCatalog).map(([id,c])=>id+' '+c.label).join('\n')
 const question=JSON.stringify({日期:p.day,当前界面选择:p.chosen,草稿:p.plan,学生输入:String(p.text).slice(0,1500)})
 const {answer}=await tutor({mode:'排课',key,model:p.model,baseUrl:p.baseUrl,question,refs:[{body:context+'\n可选题型 '+parts.join('、')}],history:p.history.slice(-4)})
 let reply
 try{reply=JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g,'').trim())}catch{fail('没读懂助教的排课结果，请重试或用左侧选项')}
 if(!reply?.message||typeof reply.message!=='string')fail('助教未返回建议，请重试')
 if(!reply.plan)return {message:reply.message}
 const plan=checkPlan(reply.plan,actCatalog)
 for(const t of plan.items)t.done=false
 for(const old of p.plan.items.filter(t=>t.done)){
 const same=plan.items.find(t=>!t.done&&t.kind===old.kind&&t.id===old.id&&t.title===old.title&&t.part===old.part&&t.min===old.min)
 if(!same)fail('建议影响了已完成的任务，请明确保留这些任务后再试')
 same.done=true
 }
 if(!plan.items.length)fail('请再明确一下要学习的内容')
 return {message:reply.message,plan}
 }
 if(p.op==='clear'){
  const cur=read(p.day)
  if(!cur)return {cleared:true,version:0}
  if(cur.version!==p.version)fail('计划在其他页面已修改，请刷新后再编辑')
  const res=run('insert into daily(day,body) values(?,?)',p.day,JSON.stringify({cleared:true}))
  return {cleared:true,version:Number(res.lastInsertRowid)}
 }
 if(p.op!=='save')fail('未知计划操作')
 if((read(p.day)?.version||0)!==p.version)fail('计划在其他页面已修改，请刷新后再编辑')
 const plan=checkPlan(p.plan,curCatalog())
 if(!plan.items.length)fail('请至少添加一段任务')
 run('insert into daily(day,body) values(?,?)',p.day,JSON.stringify(plan))
 return read(p.day)
 }
 function replaceTargets(plan,masteryTargets){
  const save=plan.week?saveWeekRow:saveMonthRow
  return save({...plan,masteryTargets})
 }
 return {state,handle,replaceTargets}
}

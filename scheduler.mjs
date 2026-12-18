import {spawn} from 'node:child_process'

const ACTIONS=['remind','digest','export']
const REPEATS=['daily','weekdays','weekends','weekly','once']
const TARGETS=['home','calendar','quiz','brain','kb']

const fail=s=>{throw Error(s)}
const validTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const validDay=s=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false
 const [y,m,d]=s.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d))
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d
}

export function scheduler({db,all,run,date,getState,exportVault}){
 db.exec(`CREATE TABLE IF NOT EXISTS scheduled_tasks(
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  time TEXT NOT NULL,
  repeat TEXT NOT NULL,
  days TEXT NOT NULL,
  once_day TEXT NOT NULL,
  note TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  last_key TEXT NOT NULL,
  created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS task_logs(
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  summary TEXT NOT NULL,
  fired_at TEXT NOT NULL,
  read INTEGER NOT NULL
 )`)

 const nowParts=()=>{
  const d=new Date()
  const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  const time=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')
  const isoDay=d.getDay()===0?7:d.getDay() // 1=Mon .. 7=Sun
  const stamp=day+' '+time
  return {day,time,isoDay,stamp}
 }

 const unpackTask=r=>({
  id:r.id,title:r.title,action:r.action,target:r.target,time:r.time,repeat:r.repeat,
  days:JSON.parse(r.days||'[]'),onceDay:r.once_day||'',note:r.note||'',
  enabled:!!r.enabled,lastKey:r.last_key||'',createdAt:r.created_at||''
 })
 const unpackLog=r=>({
  id:r.id,taskId:r.task_id,title:r.title,action:r.action,target:r.target,
  summary:r.summary,firedAt:r.fired_at,read:!!r.read
 })

 const listTasks=()=>all('select * from scheduled_tasks order by enabled desc, time asc, id desc').map(unpackTask)
 const listLogs=()=>all('select * from task_logs order by id desc limit 30').map(unpackLog)
 const unreadCount=()=>all('select count(*) as n from task_logs where read=0')[0]?.n||0

 function notifySystem(title,body){
  if(process.env.NO_OPEN||process.platform!=='darwin')return
  const esc=s=>String(s||'').replace(/["\\\r\n]/g,' ').slice(0,140)
  const script=`display notification "${esc(body)}" with title "知返 · Pi312" subtitle "${esc(title)}"`
  try{spawn('osascript',['-e',script],{stdio:'ignore'}).on('error',()=>{})}catch{}
 }

 function validateTask(p){
  const title=String(p.title||'').trim().slice(0,60)
  if(!title)fail('请填写任务名称')
  const action=ACTIONS.includes(p.action)?p.action:'remind'
  const target=TARGETS.includes(p.target)?p.target:'calendar'
  const time=String(p.time||'').trim()
  if(!validTime(time))fail('请填写有效时间（HH:MM）')
  const repeat=REPEATS.includes(p.repeat)?p.repeat:'daily'
  let days=[]
  if(repeat==='weekly'){
   days=[...new Set((Array.isArray(p.days)?p.days:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=7))].sort((a,b)=>a-b)
   if(!days.length)fail('请至少选择一个星期')
  }
  let onceDay=''
  if(repeat==='once'){
   onceDay=String(p.onceDay||date()).trim()
   if(!validDay(onceDay))fail('请填写有效的触发日期')
  }
  const note=String(p.note||'').trim().slice(0,240)
  const enabled=p.enabled!==false
  return {title,action,target,time,repeat,days,onceDay,note,enabled}
 }

 function buildDigestSummary(task){
  const s=getState()
  const todayPlan=s.calendar?.todayPlan
  const planDone=todayPlan?todayPlan.items.filter(x=>x.done).length:0
  const planTotal=todayPlan?todayPlan.items.length:0
  const dueTopics=s.learning?.dueKs.length||0
  const seen=s.desk?.list?.filter(x=>x.count).length||0
  const totalTopics=s.desk?.list?.length||0
  const recentWrong=(s.events||[]).filter(e=>s.bank[e.k]?.[e.q]?.[2]!==e.pick).length
  const parts=[
   planTotal?'今日日程已完成 '+planDone+'/'+planTotal+' 段':'今日尚未排日程',
   '待复习考点 '+dueTopics+' 个，待重做试卷题 '+(s.learning?.dueExams||0)+' 道',
   '已覆盖考点 '+seen+'/'+totalTopics,
   recentWrong?'近期错题 '+recentWrong+' 道':'暂无错题'
  ]
  return (task.note?task.note+' · ':'')+parts.join('，')+'。'
 }

 function executeTask(task,runKey){
  let summary=task.note||'到点了，进入知返开始本段学习。'
  if(task.action==='digest'){
   summary=buildDigestSummary(task)
  }else if(task.action==='export'){
   const {folder}=exportVault()
   summary='已自动生成 Obsidian 三页快照，保存于：'+folder
  }
  const {stamp}=nowParts()
  const id=Number(run(
   'insert into task_logs(task_id,title,action,target,summary,fired_at,read) values(?,?,?,?,?,?,0)',
   task.id,task.title,task.action,task.target,summary,stamp
  ).lastInsertRowid)
  if(runKey){
   run('update scheduled_tasks set last_key=?, enabled=? where id=?',runKey,task.repeat==='once'?0:(task.enabled?1:0),task.id)
  }
  notifySystem(task.title,summary)
  return unpackLog(all('select * from task_logs where id=?',id)[0])
 }

 function matchesNow(task,{day,time,isoDay}){
  if(!task.enabled||task.time!==time)return false
  const key=day+' '+time
  if(task.lastKey===key)return false
  if(task.repeat==='daily')return true
  if(task.repeat==='weekdays')return isoDay>=1&&isoDay<=5
  if(task.repeat==='weekends')return isoDay===6||isoDay===7
  if(task.repeat==='weekly')return task.days.includes(isoDay)
  if(task.repeat==='once')return task.onceDay===day
  return false
 }

 function tick(){
  const now=nowParts()
  const key=now.day+' '+now.time
  const fired=[]
  for(const task of listTasks()){
   if(matchesNow(task,now))fired.push(executeTask(task,key))
  }
  return fired
 }

 const timer=setInterval(()=>{try{tick()}catch{}},15000)
 timer.unref?.()

 const state=()=>({items:listTasks(),logs:listLogs(),unread:unreadCount()})

 function handle(p){
  const op=p?.op
  if(op==='list'||op==='poll'){
   tick()
   return state()
  }
  if(op==='create'){
   const v=validateTask(p)
   if(all('select count(*) as n from scheduled_tasks')[0].n>=40)fail('最多创建 40 个定时任务')
   const id=Number(run(
    'insert into scheduled_tasks(title,action,target,time,repeat,days,once_day,note,enabled,last_key,created_at) values(?,?,?,?,?,?,?,?,?,?,?)',
    v.title,v.action,v.target,v.time,v.repeat,JSON.stringify(v.days),v.onceDay,v.note,v.enabled?1:0,'',nowParts().stamp
   ).lastInsertRowid)
   return {id,...state()}
  }
  if(op==='update'){
   const id=Number(p.id)
   if(!all('select id from scheduled_tasks where id=?',id).length)fail('未找到该定时任务')
   const v=validateTask(p)
   run(
    'update scheduled_tasks set title=?,action=?,target=?,time=?,repeat=?,days=?,once_day=?,note=?,enabled=?,last_key=? where id=?',
    v.title,v.action,v.target,v.time,v.repeat,JSON.stringify(v.days),v.onceDay,v.note,v.enabled?1:0,'',id
   )
   return state()
  }
  if(op==='toggle'){
   const id=Number(p.id)
   const row=all('select * from scheduled_tasks where id=?',id)[0]
   if(!row)fail('未找到该定时任务')
   run('update scheduled_tasks set enabled=?, last_key=? where id=?',row.enabled?0:1,'',id)
   return state()
  }
  if(op==='delete'){
   const id=Number(p.id)
   run('delete from scheduled_tasks where id=?',id)
   return state()
  }
  if(op==='run'){
   const id=Number(p.id)
   const row=all('select * from scheduled_tasks where id=?',id)[0]
   if(!row)fail('未找到该定时任务')
   const log=executeTask(unpackTask(row),'')
   return {log,...state()}
  }
  if(op==='ack'){
   if(p.id)run('update task_logs set read=1 where id=?',Number(p.id))
   else run('update task_logs set read=1 where read=0')
   return state()
  }
  if(op==='clearLogs'){
   run('delete from task_logs')
   return state()
  }
  fail('未知定时任务操作')
 }

 return {state,handle,tick,stop:()=>clearInterval(timer)}
}

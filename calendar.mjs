import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {tutor} from './agent.mjs'
export const outline=JSON.parse(readFileSync(new URL('./outline.json',import.meta.url)))
export const catalog={}
outline.forEach((s,i)=>s.chapters.forEach((c,j)=>{
 const id='c'+i+'-'+(j+1),label=s.name+' · '+(j+1)+' '+c.name
 catalog[id]={label,doc:'map'+i,page:c.page}
 c.sections.forEach((t,n)=>catalog[id+'-'+(n+1)]={label:label+' / '+t,doc:'map'+i,page:c.page})
}))
export const parts=['整卷','单选题','多选题','简答题','综合题','客观题','主观题','错题重做']
for(let y=2026;y>=2015;y--)catalog['y'+y]={label:y+' 年 312 真题',doc:'y'+y,paper:true}
for(const [prefix,name] of [['qs','勤思模拟卷'],['z','2026 赵四']])for(let i=1;i<=4;i++)catalog[prefix+i]={label:name+' · 第 '+i+' 套',doc:prefix+i,paper:true}
const fail=s=>{throw Error(s)}
export function checkPlan(input){
 const {start,budget,items}=input
 if(!Number.isInteger(start)||start<0||start>=1440||!Number.isInteger(budget)||budget<5||budget>1440-start)fail('请检查开始时间和可用分钟，计划需在当天结束')
 if(!Array.isArray(items)||items.length>30)fail('最多排 30 段')
 let time=start
 const list=items.map(({kind,id,part,min,goal,done})=>{
 const target=Object.hasOwn(catalog,id)&&catalog[id]
 if(!['学习','背诵','做题','休息'].includes(kind))fail('请选择任务类型')
 if(kind!=='休息'&&(!target||!!target.paper!==(kind==='做题')))fail('请从目录选择对应章节或试卷')
 if(kind==='做题'&&!parts.includes(part))fail('请选择题型')
 if(!Number.isInteger(min)||min<1||min>720)fail('请检查每段时长')
 time+=min
 return {kind,id:kind==='休息'?'':id,part:kind==='做题'?part:'',min,goal:String(goal||'').slice(0,180),done:done===true}
 })
 if(time-start>budget)fail('超出 '+(time-start-budget)+' 分钟，请缩短任务或增加可用时间')
 return {start,budget,items:list}
}
const validDay=s=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false
 const [y,m,d]=s.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d))
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d
}
export function calendar({dir,date,db,all,run}){
 const file=join(dir,'本机资料索引.json')
 const links=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{}
 const local=Object.keys(links).filter(k=>/^(map[0-6]|y20\d\d|qs[1-4]|z[1-4])$/.test(k)&&/\.pdf$/i.test(links[k])&&existsSync(links[k]))
 db.exec('CREATE TABLE IF NOT EXISTS daily(id INTEGER PRIMARY KEY,day TEXT,body TEXT)')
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
 const activity=()=>{
  const map={}
  for(const r of all('select day,count(*) as n from events group by day'))(map[r.day]??={quiz:0,review:0}).quiz=r.n
  for(const r of all("select day,count(*) as n from records where kind='review' and json_extract(data,'$.detail.q') is null group by day"))(map[r.day]??={quiz:0,review:0}).review=r.n
  if(all("select name from sqlite_master where type='table' and name='exam_evidence'").length)
   for(const r of all('select day,count(*) as n from exam_evidence group by day'))(map[r.day]??={quiz:0,review:0}).exam=r.n
  return map
 }
 const state=()=>{
  const days=allDays()
  return {outline,catalog,parts,local,tomorrow:date(1),todayPlan:days[date()]||null,nextPlan:days[date(1)]||null,days,activity:activity()}
 }
 async function handle(p,key){
 if(p.op==='open'){
 const doc=catalog[p.id]?.doc
 if(!local.includes(doc))fail('这台电脑未关联该 PDF，请使用自己的资料')
 const child=spawn(process.platform==='darwin'?'open':process.platform==='win32'?'explorer':'xdg-open',[links[doc]],{stdio:'ignore'})
 await new Promise((resolve,reject)=>{child.on('error',()=>reject(Error('无法打开阅读器')));child.on('exit',code=>code===0?resolve():reject(Error('请检查本地 PDF 阅读器')))})
 return {}
 }
 if(!validDay(p.day))fail('日期无效，请刷新')
 if(p.op==='chat'){
 const context=Object.entries(catalog).map(([id,c])=>id+' '+c.label).join('\n')
 const question=JSON.stringify({日期:p.day,当前界面选择:p.chosen,草稿:p.plan,学生输入:String(p.text).slice(0,1500)})
 const {answer}=await tutor({mode:'排课',key,model:p.model,baseUrl:p.baseUrl,question,refs:[{body:context+'\n可选题型 '+parts.join('、')}],history:p.history.slice(-4)})
 let reply
 try{reply=JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g,'').trim())}catch{fail('没读懂助教的排课结果，请重试或用左侧选项')}
 if(!reply?.message||typeof reply.message!=='string')fail('助教未返回建议，请重试')
 if(!reply.plan)return {message:reply.message}
 const plan=checkPlan(reply.plan)
 for(const t of plan.items)t.done=false
 for(const old of p.plan.items.filter(t=>t.done)){
 const same=plan.items.find(t=>!t.done&&t.kind===old.kind&&t.id===old.id&&t.part===old.part&&t.min===old.min)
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
 const plan=checkPlan(p.plan)
 if(!plan.items.length)fail('请至少添加一段任务')
 run('insert into daily(day,body) values(?,?)',p.day,JSON.stringify(plan))
 return read(p.day)
 }
 return {state,handle}
}

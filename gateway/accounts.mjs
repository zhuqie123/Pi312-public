import { Fault,dayOf,entitlement } from './meter.mjs'
import { randomUUID } from 'node:crypto'

const categories = ['使用问题','功能建议','AI 回答','账号与额度']
const states = ['待处理','处理中','已回复']
const dayMs=86400000
const valid=(condition,message='请求内容不正确。')=>{if(!condition)throw new Fault(400,message)}
const field=(value,max)=>{
  valid(typeof value==='string' && value.trim() && value.trim().length<=max,'请填写 1 至 '+max+' 个字符。')
  valid(!/(?:yp_[\w-]{30,}|sk-[\w-]{12,})/i.test(value),'请移除接入码或 API 密钥。')
  return value.trim()
}
const quota=n=>{
  valid(Number.isSafeInteger(n)&&n>=1&&n<=100000000,'请输入 1 到 1 亿之间的整数额度。')
  return n
}
function transaction(db,fn){
  db.exec('BEGIN IMMEDIATE')
  try{const result=fn();db.exec('COMMIT');return result}
  catch(error){db.exec('ROLLBACK');throw error}
}

function history(meter,student=null){
  const now=meter.clock()
  const days=Array.from({length:7},(_,i)=>dayOf(now-(6-i)*dayMs))
  const studentFilter=student===null?'':' AND student=?'
  const params=student===null?[days[0],days[6]]:[days[0],days[6],student]
  const rows=meter.db.prepare(`SELECT day,count(*) AS requests,count(distinct student) AS people,
    sum(input+output) AS tokens,sum(micro) AS micro,sum(state='failed') AS failed,
    sum(CASE WHEN state='estimated' THEN input+output ELSE 0 END) AS estimated,
    sum(CASE WHEN state='pending' THEN input+output ELSE 0 END) AS pending
    FROM calls WHERE day BETWEEN ? AND ?${studentFilter} GROUP BY day`)
    .all(...params)
  return days.map(day=>rows.find(row=>row.day===day)||
    {day,requests:0,people:0,tokens:0,micro:0,failed:0,estimated:0,pending:0})
}

export function account(meter,student) {
  const usage=meter.usage(student)
  const plan=entitlement(meter.db,student,usage.day)
  return {id:student.id,plan:plan.plan||'个人额度',expires:plan.plan?plan.expires:null,
    expired:!!plan.assigned&&!plan.plan,fallback:plan.fallback,usage,
    week:history(meter,student.id).map(({day,requests,tokens})=>({day,requests,tokens})),
    messages:meter.db.prepare('SELECT id,body,category,state,created,updated,reply FROM feedback WHERE student=? ORDER BY updated DESC LIMIT 30').all(student.id),
    notice:meter.db.prepare('SELECT title,body,created FROM announcements WHERE active=1').get()||null}
}

export function submit(meter,student,input){
  valid(categories.includes(input?.category),'请选择反馈类别。')
  const body=field(input.body,1000)
  const db=meter.db,now=meter.clock()
  transaction(db,()=>{
    entitlement(db,student,dayOf(now))
    const {n}=db.prepare('SELECT count(*) AS n FROM feedback WHERE student=? AND created>?').get(student.id,now-dayMs)
    if(n>=5)throw new Fault(429,'24 小时内最多提交 5 条反馈，请稍后重试。')
    db.prepare('INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?)').run(randomUUID(),student.id,input.category,body,states[0],'',now,now)
  })
  return account(meter,student)
}

const actionNames={issue:'创建账号',assign:'调整套餐',custom:'设置个人额度',rotate:'重置接入码',revoke:'停用账号',
  editPlan:'修改套餐',reply:'更新反馈',notice:'发布公告',withdraw:'撤回公告'}

export function manage(meter,origin,input){
  const db=meter.db,now=meter.clock()
  const {op,id}=input||{}
  valid(typeof op==='string'&&Object.hasOwn(actionNames,op))
  valid(input.expires==null||typeof input.expires==='string')
  const until=input.expires||null
  function assign(){
    valid(typeof input.plan==='string'&&db.prepare('SELECT code FROM plans WHERE code=?').get(input.plan),'找不到该套餐。')
    if(until){
      valid(typeof until==='string' && /^\d{4}-\d{2}-\d{2}$/.test(until) && until>=dayOf(now)
        && Number.isFinite(Date.parse(until)) && new Date(until).toISOString().slice(0,10)===until,'到期日不能早于今天，请按北京时间填写。')
    }
    db.prepare('INSERT OR REPLACE INTO assignments(student,plan,until_day) VALUES(?,?,?)').run(id,input.plan,until)
  }
  return transaction(db,()=>{
    let target=id,code
    if(['issue','assign','custom','rotate','revoke'].includes(op)){
      valid(typeof id==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(id),'账号限 1 至 48 位字母、数字、短横线或下划线。')
      const existing=db.prepare('SELECT enabled FROM students WHERE id=?').get(id)
      if(op==='issue'){
        valid(!existing,'此账号已存在。')
        const base=db.prepare("SELECT tokens FROM plans WHERE code='basic'").get().tokens
        code=meter.issue(id,base)
        assign()
      }else{
        valid(existing,'找不到此账号。')
        if(op==='assign')assign()
        if(op==='custom')meter.update(id,quota(input.tokens))
        if(op==='rotate')code=meter.issue(id,null,true)
        if(op==='revoke')meter.update(id,null)
      }
    }else if(op==='editPlan'){
      valid(typeof id==='string'&&db.prepare('UPDATE plans SET tokens=? WHERE code=?').run(quota(input.tokens),id).changes,'套餐无效。')
    }else if(op==='reply'){
      valid(typeof id==='string'&&Number.isSafeInteger(input.updated)&&states.slice(1).includes(input.state))
      const reply=input.state==='已回复'?field(input.reply,1000):''
      const result=db.prepare(`UPDATE feedback SET reply=?,state=?,updated=? WHERE id=? AND updated=? AND state!='已回复'`)
        .run(reply,input.state,Math.max(now,input.updated+1),id,input.updated)
      valid(result.changes,'这条反馈已更新，请刷新页面。')
    }else if(op==='notice'){
      db.exec('UPDATE announcements SET active=0 WHERE active=1')
      target=randomUUID()
      db.prepare('INSERT INTO announcements VALUES(?,?,?,?,1)').run(target,field(input.title,64),field(input.body,600),now)
    }else{
      valid(typeof id==='string'&&db.prepare('UPDATE announcements SET active=0 WHERE id=? AND active=1').run(id).changes,'公告已变更。')
    }
    db.prepare('INSERT INTO changes(created,action,target) VALUES(?,?,?)').run(now,actionNames[op],target)
    return code?{invite:'YP1 '+origin+' '+code}:{ok:true}
  })
}

export function dashboard(meter,config,filter={}){
  const db=meter.db,now=meter.clock(),day=dayOf(now)
  meter.expire(now)
  const q=String(filter.q||'').slice(0,48)
  const page=Number.isSafeInteger(filter.page)&&filter.page>=0&&filter.page<=1000000?filter.page:0
  const state=states.includes(filter.state)?filter.state:''
  const size=20
  const users=db.prepare(`SELECT s.id,s.enabled,s.daily_tokens AS fallback,
    coalesce(p.tokens,s.daily_tokens) AS tokens,p.code AS plan,a.until_day AS expires,
    coalesce(c.used,0) AS used,coalesce(c.requests,0) AS requests,c.last
    FROM students s LEFT JOIN assignments a ON s.id=a.student
    LEFT JOIN plans p ON p.code=a.plan AND (a.until_day IS NULL OR a.until_day>=?)
    LEFT JOIN (SELECT student,sum(input+output) AS used,count(*) AS requests,max(started) AS last
      FROM calls WHERE day=? GROUP BY student) c ON s.id=c.student
    WHERE instr(lower(s.id),lower(?))>0 ORDER BY s.rowid DESC LIMIT ? OFFSET ?`).all(day,day,q,size,page*size)
  const matches=db.prepare('SELECT count(*) AS n FROM students WHERE instr(lower(id),lower(?))>0').get(q).n
  const totals=db.prepare('SELECT count(*) AS total,coalesce(sum(enabled),0) AS enabled FROM students').get()
  const plans=db.prepare(`SELECT p.code,p.title,p.tokens,count(s.id) AS members FROM plans p
    LEFT JOIN assignments a ON a.plan=p.code AND (a.until_day IS NULL OR a.until_day>=?)
    LEFT JOIN students s ON s.id=a.student AND s.enabled=1 GROUP BY p.code ORDER BY p.rowid`).all(day)
  const models=db.prepare(`SELECT provider,model,state,sum(input) AS input,sum(output) AS output,sum(micro) AS micro,
    count(*) AS requests FROM calls WHERE day=? GROUP BY provider,model,state`).all(day)
  const inbox=db.prepare(`SELECT * FROM feedback WHERE (?='' OR state=?) ORDER BY updated DESC LIMIT ? OFFSET ?`)
    .all(state,state,size,page*size)
  const feedback=db.prepare(`SELECT count(*) AS total,coalesce(sum(state!='已回复'),0) AS open,
    coalesce(sum(?='' OR state=?),0) AS matches FROM feedback`).get(state,state)
  const notice=db.prepare('SELECT * FROM announcements WHERE active=1').get()||null
  const changes=db.prepare('SELECT created,action,target FROM changes ORDER BY id DESC LIMIT 30').all()
  return {day,week:history(meter),budget:config.budget,model:config.model,provider:config.provider,
    totals,users,matches,plans,models,inbox,feedback,notice,changes,size,page}
}

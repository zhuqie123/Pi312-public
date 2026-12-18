import {fsrs,createEmptyCard} from 'ts-fsrs'
import jstat from 'jstat'
import {createWorker} from 'tesseract.js'
import zh from '@tesseract.js-data/chi_sim'
const f=fsrs({enable_short_term:false,enable_fuzz:false})
export function calculate({op,x,y,z}){
 if(![x,y,z].every(Number.isFinite))throw Error('请填写有限数值')
 let result
 if(op==='z'&&z>0)result=(x-y)/z
 if(op==='normal'&&z>0)result=jstat.normal.cdf(x,y,z)
 if(op==='t'&&z>0&&Number.isSafeInteger(y)&&y>=2)result=x/(z/Math.sqrt(y))
 if(op==='d'&&x>0&&x<1&&y>0&&y<1)result=jstat.normal.inv(x,0,1)-jstat.normal.inv(y,0,1)
 if(!Number.isFinite(result))throw Error('检查标准差、样本量或概率范围')
 return {result:+result.toPrecision(7)}
}
let scanning=false
export async function scan(buf){
 if(scanning||buf.length>12e6||!['89504e47','ffd8ff'].some(s=>buf.toString('hex',0,4).startsWith(s)))throw Error('请一次选择一张 12 MB 以内的 PNG 或 JPG')
 scanning=true
 let worker
 try{worker=await createWorker('chi_sim',1,{langPath:zh.langPath,cacheMethod:'none'})
 const {data}=await worker.recognize(buf);return {body:data.text.trim().replace(/(?<=[一-龥]) +(?=[一-龥])/g,''),confidence:data.confidence}
 }finally{scanning=false;await worker?.terminate()}
}
const categories=['概念混淆','细节漏记','方法误用','审题陷阱']
export function study({db,run,all,date,names,cards,notes,bank}){
 db.exec(`CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,day TEXT,kind TEXT,k INTEGER,data TEXT);
 CREATE INDEX IF NOT EXISTS record_kind ON records(kind,k,id)`)
 function save(kind,k,p){return Number(run('insert into records(day,kind,k,data) values(?,?,?,?)',date(),kind,k,JSON.stringify(p)).lastInsertRowid)}
 const unpack=r=>({...JSON.parse(r.data),day:r.day,id:r.id,k:r.k})
 const rows=(kind,limit=-1)=>all('select * from records where kind=? order by id desc limit ?',kind,limit).map(unpack)
 const latest=(kind,k)=>{const r=all('select * from records where kind=? and k=? order by id desc limit 1',kind,k)[0];return r&&unpack(r)}
 const subjects=[...new Set(cards.map(c=>c.subject))]
 function topics(){
 return [...names.map((name,k)=>({name,k,subject:cards[k-3]?.subject||'实验心理学',level:cards[k-3]?.level||'L'+(k+1),prompt:cards[k-3]?.recall||['如何判断因素类型？','用前后测解释混合设计。','两组变化相同意味着什么？'][k],answer:cards[k-3]?.answer||notes[k]})),...rows('card').map(c=>({...c,k:1000+c.id}))]
 }
 function review(k,rating,level,detail){
 const last=latest('review',k),now=new Date()
 const old=last?.card
 if(old){old.due=new Date(old.due);old.last_review=new Date(old.last_review)}
 let card=f.next(old||createEmptyCard(now),now,rating).card
 if(last?.day===date()&&rating>=3)card=old
 const due=date(Math.max(1,card.scheduled_days))
 if(last?.day===date()&&rating>=3)card.due=old.due
 const next=last?.day===date()&&rating>=3?last.due:due
 save('review',k,{rating,level,detail,card,due:next})
 return next
 }
 function dashboard(schedule,override){
 const prefs=override||latest('plan',0)||{minutes:25,energy:1,subject:'全部',exam:'',weights:{}}
 const history=rows('review'),personal=rows('personal'),marks=rows('mark')
 const list=topics().map(t=>{
 const h=history.filter(r=>r.k===t.k),last=h[0],legacy=schedule.find(s=>s.k===t.k)
 const due=last?.due||legacy?.due||date(),count=h.length||legacy?.count||0
 const passedBefore=h.slice(1,h.findIndex(r=>r.rating<3)<0?undefined:h.findIndex(r=>r.rating<3)).some(r=>r.day<last.day&&r.level>=+t.level[1]&&r.due<=last.day)
 const status=!count?'未学':last?.rating>=3&&passedBefore&&last.level>=+t.level[1]?'已通关':'模糊'
 const score=(count?40:0)+(last?.detail?.high?25:0)+(last?.rating===1?12:0)+Math.min(25,(Date.parse(date())-Date.parse(due))/86400000)*2+(prefs.weights?.[t.subject]||1)*3+Number(t.level[1])*(prefs.exam&&Date.parse(prefs.exam)-Date.parse(date())<30*86400000?4:1)
 return {...t,due,status,count,score,last,personal:personal.find(x=>x.k===t.k)?.body||'',archived:marks.find(x=>x.k===t.k)?.value||false}
 })
 const pool=list.filter(t=>!t.archived&&(prefs.subject==='全部'||prefs.subject===t.subject)&&t.due<=date()).sort((a,b)=>b.score-a.score)
 const cost=[16,8,4][prefs.energy],paused=prefs.pause===date(),spent=new Set(history.filter(r=>r.day===date()&&r.id>(prefs.id||0)).map(r=>r.k)).size*cost
 const plan=paused?[]:pool.slice(0,Math.max(0,Math.floor((prefs.minutes-spent)/cost)))
 return {diagnoses:rows('diagnose'),prefs,list,spent,plan:plan.map(t=>t.k),cost,paused,remaining:pool.length-plan.length,subjects,history:history.slice(0,80),plans:rows('plan',5),weak:rows('brain').reduce((a,r)=>(a[r.k]??=r.value,a),{}),categories}
 }
 function action(p,schedule){
 const {kind,k}=p
 if(kind==='plan'){
 if(!Number.isInteger(p.minutes)||p.minutes<4||p.minutes>600||![0,1,2].includes(p.energy)||!['全部',...subjects].includes(p.subject)||p.exam&&!/^\d{4}-\d\d-\d\d$/.test(p.exam))throw Error('请检查时间、科目和精力')
 const weights=Object.fromEntries(subjects.map(n=>[n,[1,2,3,4,5].includes(p.weights?.[n])?p.weights[n]:1]))
 save('plan',0,{minutes:p.minutes,energy:p.energy,subject:p.subject,exam:p.exam,weights,pause:p.pause?date():''})
 }else if(kind==='brain'&&Number.isInteger(k)&&k>=0&&k<20)save(kind,k,{value:!!p.value})
 else if(kind==='card'){
 if(!subjects.includes(p.subject)||!['L1','L2','L3'].includes(p.level)||![p.name,p.prompt,p.answer].every(x=>typeof x==='string'&&x.trim()))throw Error('请填写卡名、抽背问题和参考答案')
 return {k:1000+save(kind,0,{subject:p.subject,level:p.level,name:p.name.slice(0,80),prompt:p.prompt.slice(0,1500),answer:p.answer.slice(0,5000),source:String(p.source||'自编').slice(0,500)})}
 }else{
 if(!topics().some(t=>t.k===k))throw Error('找不到该考点')
 if(kind==='diagnose'&&categories.includes(p.cause)&&p.reason?.trim()){
 const event=all('select * from events where id=? and k=?',p.event,k)[0]
 if(!event||bank[k][event.q][2]===event.pick)throw Error('请选择一条错题')
 save(kind,k,{event:event.id,cause:p.cause,reason:p.reason.slice(0,800)})
 }else if(kind==='mark')save(kind,k,{value:!!p.value})
 else if(kind==='personal'&&typeof p.body==='string'&&p.body.length<=20000)save(kind,k,{body:p.body})
 else if(kind==='review'&&[1,2,3].includes(p.rating)&&[1,2,3].includes(p.level)&&p.response?.trim()){
 return {due:review(k,p.hint?Math.min(2,p.rating):p.rating,p.level,{response:p.response.slice(0,5000),prompt:String(p.prompt||'').slice(0,2000),feedback:String(p.feedback||'').slice(0,5000),cause:categories.includes(p.cause)?p.cause:'',self:true})}
 }else throw Error('请先作答，或检查笔记长度')
 }
 return {}
 }
 return {dashboard,action,review,save,rows}
}

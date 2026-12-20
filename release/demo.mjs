// Standalone preview only. No access to the service ledger or to any model.
import { Meter,dayOf } from '../gateway/meter.mjs'
import { adminServer } from '../gateway/admin.mjs'
import { manage,submit } from '../gateway/accounts.mjs'

const config={publicURL:'https://demo.example.org',provider:'deepseek',model:'deepseek-chat',budget:20000000}
const now=Date.now(),day=86400000
let cursor=now-2*day
const meter=new Meter(':memory:',()=>cursor)
const change=input=>manage(meter,config.publicURL,input)
const add=meter.db.prepare('INSERT INTO calls VALUES(?,?,?,?,?,?,?,?,?,?)')
const users=[]
let demoStudent
for(let i=1;i<=60;i++){
  const id='student'+String(i).padStart(2,'0')
  const token=meter.issue(id,30000)
  if(i===1)demoStudent=token
  users.push(meter.authenticate('Bearer '+token))
  const plan=i%9===0?'max':i%3===1?'pro':'basic'
  if(i%13!==0)meter.db.prepare('INSERT INTO assignments VALUES(?,?,?)').run(id,plan,i===1?dayOf(now+14*day):null)
  for(let j=0;j<7;j++){
    if((i*7+j*5)%60>=[23,35,29,42,36,50,45][j]&&i!==1)continue
    const started=now-(6-j)*day
    const n=2+(i*3+j)%5
    for(let k=0;k<n;k++){
      const input=1320+(k*213+i*147+j*171)%1430,output=330+(i*78+j*41+k*19)%950
      const state=(i+j+k)%29===0?'estimated':'measured'
      add.run([i,j,k].join('-'),id,dayOf(started),started,config.provider,config.model,state,input,output,input*3+output*8)
    }
  }
}
function feedback(i,category,body,state,reply){
  const f=submit(meter,users[i-1],{category,body}).messages[0]
  cursor+=60000
  if(state)change({op:'reply',id:f.id,updated:f.updated,state,reply})
}
feedback(1,'账号与额度','复试模拟和阅读答疑共用每天的额度吗？','已回复','是的，两项共用当天额度。每天北京时间零点会自动恢复。')
cursor=now-3*3600000
change({op:'notice',title:'复试练习提醒',body:'今天可以先录一段 90 秒自我介绍，再试试追问练习。'})
feedback(22,'AI 回答','统计题的答案能不能附上解题步骤？','处理中')
cursor=now-75*60000
feedback(16,'使用问题','怎么把电脑里的读书笔记带到手机上？')
cursor=now-10*60000
feedback(1,'功能建议','希望复试练习可以收藏答得不好的题目。')
meter.clock=Date.now

const preview=process.env.CODEX_PREVIEW_HOST
const {server}=adminServer(meter,config,{demoStudent,previewOrigin:preview?'https://'+preview:null})
server.listen(Number(process.env.PORT||3000),preview?'0.0.0.0':'127.0.0.1',()=>console.log('研pi · 体验版',server.address().port))

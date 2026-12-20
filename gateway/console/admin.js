import {$,esc,number,money,time,percent,icon,brand,button,pill,flag,empty,chart,shell,modal,toast,actions,request} from './ui.js'
import {latestRelease,releases} from './release.js'
const tabs={overview:'运营概览',students:'学生账号',plans:'会员套餐',usage:'模型用量',inbox:'学生反馈',release:'版本与公告',audit:'操作记录'}
const categories={measured:'已计量',estimated:'预估',pending:'预留',failed:'请求失败'}
const keys={tokens:'Token',requests:'请求',micro:'费用'}
let lockTimer
let demo=false,section='overview',metric='tokens',data,session='',filter={page:0},serial=0
const btn=button
const submit=label=>`<button type="submit" class="primary">${label}</button>`
const title=(name,after='')=>`<div class="row"><h2>${name}</h2>${after}</div>`
const navTo=(key,text)=>btn('nav',text+icon('arrow'),'ghost',key)
const metricCard=(key,label,value,detail,cls='')=>`<section class="metric ${cls}"><div class="name">${label}<i>${icon(key)}</i></div><strong>${value}</strong><small>${detail}</small></section>`
const table=(headers,rows)=>rows.length?`<div class="table-wrap"><table><thead><tr>${headers.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:empty('暂无符合条件的记录')
const bar=(a,b)=>`<div class="bar"><b style="width:${percent(a,b)}%"></b></div>`
async function api(body){
 try{
  return await request('/ops',{method:'POST',headers:{'Content-Type':'application/json','X-YanPi-Client':'console','X-YanPi-Session':session},body:JSON.stringify(body)})
 }catch(e){if(e.status===401&&session)lock();throw e}
}
function lock(){
 clearTimeout(lockTimer)
 session='';data=null;filter={page:0};section='overview';serial++
 shell(`<section class="card stack login">${brand}<h1>运营后台</h1><form class="stack" data-cmd="login">
 ${demo?'<p>体验版使用虚拟数据。</p>':'<label>管理口令<input name="login" type="password" autocomplete="off" required></label>'}
 ${submit(demo?'进入体验版':'登录')}</form></section>`)
}
async function login(login){
 const result=await api({op:'login',login})
 session=result.session
 lockTimer=setTimeout(()=>{lock();toast('会话已到期，请重新登录。')},3600000)
 shell(`<aside class="side">${brand}<div class="section">运营后台</div><nav>${Object.entries(tabs).map(([key,label])=>btn('nav',icon(key)+label,'',key)).join('')}</nav>
 <div class="bottom"><div class="caption">${demo?'体验环境 · 虚拟数据':'管理员 · 私有控制台'}</div>
 ${demo?'<a href="/account/" target="_blank" rel="noopener">学生视角 '+icon('open')+'</a>':''}
 ${btn('logout',icon('exit')+'退出')}</div></aside><div class="workspace"><main><p>正在读取用量…</p></main></div>`)
 await load()
}
async function load(){
 const current=++serial
 const result=await api({op:'dashboard',...filter})
 if(current!==serial)return
 data=result
 render()
}
function render(){
 const create=section==='overview'||section==='students'
 $('.side nav').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.id===section))
 $('main').innerHTML=`<header class="page-head split"><div><div class="tools"><h1>${tabs[section]}</h1>${demo?pill('虚拟数据','amber'):''}</div><div class="sub">${data.day.replaceAll('-',' / ')}　北京时间 · 每日零点重置额度</div></div><div class="tools">${btn('refresh',icon('refresh')+'刷新')}${create?btn('create',icon('add')+'新建账号','primary'):''}</div></header>
 <div class="stack">${({overview,students,plans,usage,inbox,release,audit})[section]()}</div>`
}
function trend(){
 const sum=data.week.reduce((s,d)=>s+d[metric],0)
 return `<section class="card">${title('近七日趋势','<div class="segment">'+Object.keys(keys).map(k=>btn('metric',keys[k],k===metric?'on':'',k)).join('')+'</div>')}
 <small>累计 ${metric==='micro'?money(sum):number(sum)+' '+keys[metric]}</small>${chart(data.week,metric)}</section>`
}
function overview(){
 const t=data.week.at(-1)
 return `<div class="metrics">
 ${metricCard('students','今日活跃学生',number(t.people),'已启用 '+number(data.totals.enabled)+' 个账号','lead')}
 ${metricCard('spark','今日 Token',number(t.tokens),'共 '+number(t.requests)+' 次请求')}
 ${metricCard('cost','今日预估费用',money(t.micro),data.budget?'预算 '+money(data.budget):'未设置预算')}
 ${metricCard('inbox','待跟进反馈',number(data.feedback.open),'累计 '+number(data.feedback.total)+' 条反馈')}
 </div><div class="panels">${trend()}
 <section class="card">${title('套餐分布',navTo('plans','管理'))}
 ${[...data.plans,{title:'个人额度',members:data.totals.enabled-data.plans.reduce((s,p)=>s+p.members,0)}].map(p=>`<div class="row" style="margin-top:17px"><span>${esc(p.title)}</span><b>${number(p.members)} 人</b></div>${bar(p.members,data.totals.enabled)}`).join('')}</section></div>
 <div class="panels"><section class="card">${title('最近添加',navTo('students','所有账号'))}${users(data.users.slice(0,4))}</section>
 <section class="card">${title('最近反馈',navTo('inbox','收件箱'))}${data.inbox.slice(0,3).map(f=>`<div class="entry"><div class="row"><b>${esc(f.category)}</b>${flag(f.state)}</div><div class="ellipsis">${esc(f.body)}</div><small>${esc(f.student)} · ${time(f.created)}</small></div>`).join('')||empty('还没有学生反馈')}</section></div>`
}
const planName=code=>data.plans.find(p=>p.code===code)?.title||'个人额度'
function users(rows){
 return table(['账号','套餐','今日用量 / 上限','状态','操作'],rows.map(s=>[
  '<span class="id">'+esc(s.id)+'</span>',esc(planName(s.plan)),number(s.used)+' / '+number(s.tokens),
  s.enabled?pill('启用'):pill('停用','neutral'),btn('edit','管理','ghost',s.id)
 ]))
}
function pages(count){
 return `<div class="row line"><small>共 ${count} 条</small><div class="tools">${data.page?btn('prev','上一页'):''}${(data.page+1)*data.size<count?btn('next','下一页'):''}</div></div>`
}
function students(){
 return `<section class="card"><form data-cmd="find" class="filter"><input name="q" maxlength="48" placeholder="搜索学生账号" value="${esc(filter.q)}">${submit('搜索')}</form>${users(data.users)}${pages(data.matches)}</section>`
}
function plans(){
 return `<div class="thirds">${data.plans.map(p=>`<section class="card stack">${title(esc(p.title),pill(number(p.members)+' 人'))}<div><div class="large">${number(p.tokens)}</div><small>每日 Token</small></div>${btn('changePlan','修改套餐额度','soft',p.code)}</section>`).join('')}</div>
 <div class="note">套餐变更即时生效，保留当天用量。到期次日恢复该账号的个人额度。当前仅分配使用权限，不进行扣费。</div>`
}
function usage(){
 const d=data.week.at(-1)
 return `<div class="panels">${trend()}<section class="card stack"><div>${title('今日预算用量')}<b class="large">${money(d.micro)}</b>${bar(d.micro,data.budget)}<small>${data.budget?'每日上限 '+money(data.budget):'未设置上限'}</small></div>
 <div><div>预留 ${number(d.pending)} Token</div><div>估算 ${number(d.estimated)} Token</div><small>按服务端配置价格估算，以供应商账单为准。</small></div></section></div>
 <section class="card">${title('今日模型明细')}${table(['模型','结算状态','请求','输入 Token','输出 Token','预估费用'],data.models.map(m=>[esc(m.model),categories[m.state],number(m.requests),number(m.input),number(m.output),money(m.micro)]))}</section>
 <section class="card">${title('每日汇总')}${table(['日期','学生','请求','失败','Token','预估费用'],data.week.slice().reverse().map(r=>[r.day,r.people,number(r.requests),r.failed,number(r.tokens),money(r.micro)]))}</section>`
}
function inbox(){
 return `<section class="card"><div class="tools">${['','待处理','处理中','已回复'].map(k=>btn('state',k||'全部',(filter.state||'')===k?'soft':'ghost',k)).join('')}</div>
 ${data.inbox.map(f=>`<div class="entry stack"><div class="row"><div class="tools">${flag(f.state)}<b>${esc(f.category)}</b><small>${esc(f.student)} · ${time(f.created)}</small></div></div><p class="pre">${esc(f.body)}</p>
 ${f.reply?`<div class="note pre">${esc(f.reply)}</div>`:`<div class="tools">${btn('answer','回复','primary',f.id)}${f.state==='待处理'?btn('working','标为处理中','',f.id):''}</div>`}</div>`).join('')||empty('暂无反馈')}
 ${pages(data.feedback.matches)}</section>`
}
function release(){
 const item=data.notice
 return `<section class="card stack">${title('正式版本',btn('check','查询 GitHub','soft'))}<div id="releaseInfo" class="sub">只查询公开稳定版。发布草稿需由具备仓库权限的人员复核。</div><div><a href="${releases}" rel="noreferrer" target="_blank">管理 GitHub Releases ↗</a></div></section>
 <section class="card stack">${title('学生端公告',btn('compose',icon('add')+'新公告','primary'))}
 ${item?`<div class="note"><b>${esc(item.title)}</b><p class="pre">${esc(item.body)}</p><small>${time(item.created)}</small></div><div>${btn('withdraw','撤回公告','warn',item.id)}</div>`:empty('没有正在展示的公告')}</section>`
}
function audit(){
 return `<section class="card">${title('最近 30 次后台操作')}${table(['时间','操作','对象'],data.changes.map(row=>[time(row.created),esc(row.action),esc(row.target)]))}</section>`
}
const tokens=n=>`<label>每日 Token 上限<input type="number" min="1" max="100000000" name="tokens" required value="${n}"></label>`
const planFields=user=>`<label>会员套餐<select name="plan">${data.plans.map(p=>`<option value="${p.code}" ${user?.plan===p.code?'selected':''}>${esc(p.title)} · ${number(p.tokens)} Token</option>`).join('')}</select></label>
 <label>到期日期（可选，含当日）<input type="date" name="expires" min="${data.day}" value="${esc(user?.plan?user.expires:'')}"></label>
 <small>不填则长期生效。到期后每日恢复为 ${number(user?.fallback??data.plans[0].tokens)} Token。</small>`
function form(op,body,text,id=''){
 return `<form data-cmd="${op}" data-id="${esc(id)}" class="stack">${body}${submit(text)}</form>`
}
function edit(id){
 const user=data.users.find(u=>u.id===id)
 modal('管理 '+id,`<div class="line">${user.enabled?pill('启用'):pill('停用','neutral')}　${esc(planName(user.plan))} · 已用 ${number(user.used)} Token</div>
 ${form('assign',planFields(user),'保存套餐',id)}
 <details class="line"><summary>改用个人额度</summary>${form('custom',tokens(user.fallback),'取消套餐并使用个人额度',id)}</details>
 <div class="line tools">${btn('rotate',user.enabled?'重置接入码':'启用并重发接入码','',id)}${user.enabled?btn('revoke','停用账号','warn',id):''}</div>`)
}
async function mutate(payload){
 const result=await api(payload)
 $('dialog').close()
 if(result.invite){
   modal('接入码已生成',`<div class="stack"><p>仅显示一次，请私下交给 ${esc(payload.id)}。</p><textarea readonly id="code">${esc(result.invite)}</textarea>${btn('copy','复制接入码','primary')}</div>`)
 }else toast('已保存')
 await load()
}
actions(async(cmd,id,values)=>{
 if(cmd==='login')return login(values?.login)
 if(cmd==='logout'){await api({op:'logout'});return lock()}
 if(cmd==='nav'){section=id;filter={page:0};window.scrollTo(0,0);return load()}
 if(cmd==='refresh')return load()
 if(cmd==='metric'){metric=id;return render()}
 if(cmd==='next'||cmd==='prev'){filter.page+=cmd==='next'?1:-1;return load()}
 if(cmd==='find'){filter={page:0,q:values.q.trim()};return load()}
 if(cmd==='state'){filter={page:0,state:id};return load()}
 if(cmd==='create')return modal('新建学生账号',form('issue','<label>账号编号<input name="student" required maxlength="48" pattern="[a-zA-Z0-9_\\-]+" placeholder="例如 student01"></label>'+planFields(),'创建并生成接入码'))
 if(cmd==='edit')return edit(id)
 if(cmd==='copy'){
   $('#code').select()
   try{await navigator.clipboard.writeText($('#code').value);$('#error').textContent='已复制'}catch{$('#error').textContent='接入码已选中，请手动复制。'}
   return
 }
 if(cmd==='issue'||cmd==='assign')return mutate({op:cmd,id:values.student?.trim()||id,plan:values.plan,expires:values.expires})
 if(cmd==='changePlan')return modal('修改'+planName(id),form('editPlan',tokens(data.plans.find(p=>p.code===id).tokens),'保存额度',id))
 if(cmd==='editPlan'||cmd==='custom'){
   if(!confirm(cmd==='custom'?'取消当前套餐并立即改用个人额度？':'立即调整该套餐全部学生的每日额度？'))return
   return mutate({op:cmd,id,tokens:Number(values.tokens)})
 }
 if(cmd==='revoke'||cmd==='rotate'){
  if(!confirm(cmd==='rotate'?'重新生成接入码并启用此账号？原接入码会立即失效。':'停用后该学生将无法再调用服务，确认停用？'))return
  return mutate({op:cmd,id})
 }
 if(cmd==='answer')return modal('回复学生',form('reply','<div class="note pre">'+esc(data.inbox.find(f=>f.id===id).body)+'</div><textarea name="reply" placeholder="输入回复" maxlength="1000" required></textarea>','提交回复',id))
 if(cmd==='working'||cmd==='reply'){
  const f=data.inbox.find(row=>row.id===id)
  return mutate({op:'reply',id,updated:f.updated,state:cmd==='working'?'处理中':'已回复',reply:values?.reply})
 }
 if(cmd==='check'){
  const out=$('#releaseInfo')
  try{
    const published=await latestRelease()
    out.textContent=published?'正式版 '+published.version+' · '+Object.keys(published.assets).length+' 个已核验元数据的安装包':'暂未发布正式版本。'
  }catch{out.textContent='无法查询 GitHub，请稍后重试。'}
  return
 }
 if(cmd==='compose')return modal('发布公告',form('notice','<label>标题<input name="title" maxlength="64" required></label><label>正文<textarea name="body" maxlength="600" required></textarea></label>','确认发布'))
 if(cmd==='notice'&&confirm('发布后将替换学生账号页上的当前公告，继续？'))return mutate({op:cmd,...values})
 if(cmd==='withdraw'&&confirm('撤回当前公告？'))return mutate({op:cmd,id})
})
window.addEventListener('pagehide',lock)
lock()
request('/mode').then(info=>{demo=info.demo;if(demo)return login()}).catch(e=>toast(e.message))

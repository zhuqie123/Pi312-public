import {esc,number,time,percent,icon,button,pill,flag,empty,chart,shell,modal,toast,actions,request} from './ui.js'

const brand=`<div class="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 9Q13 9 19 17V35Q13 28 2 28ZM38 9Q27 9 21 17V35Q27 28 38 28ZM20 1Q20 8 13 8Q20 8 20 15Q20 8 27 8Q20 8 20 1Z"/></svg>研pi</div>`
const demo=document.body.dataset.demo==='true'
const embedded=!demo&&window.parent!==window&&location.protocol==='https:'
const tell=(type,key)=>{if(embedded)parent.postMessage({type,key},location.origin)}
const back=embedded?'':`<a href="/">${demo?'运营后台':'返回书架'}</a>`
let token='',serial=0
function lock(){
 token=''
 serial++
 shell(`<main class="login card stack">${brand}<h1>我的账号</h1>
 <form class="stack" data-cmd="login"><label>研pi接入码<input type="password" name="invite" required placeholder="YP1 https://…" autocomplete="off" spellcheck="false"></label>
 <small>${demo?'仅限体验版生成的虚拟接入码。':embedded?'本次打开期间使用此账号连接研pi。提问时，所选内容将通过本站发送给模型。':'使用开通 AI 服务时收到的完整接入码。此页仅在本次打开期间记住接入码。'}</small>
 <button type="submit" class="primary">${embedded?'登录并连接 AI':'查看账号'}</button></form>${back}</main>`)
}
function render({id,plan,expires,expired,fallback,usage:u,week,messages,notice}){
 const total=week.reduce((sum,d)=>sum+d.tokens,0)
 shell(`<main class="account stack">
 <header class="row">${embedded?'<h1>我的账号</h1>':brand}<div class="tools">${back}${button('logout','退出','ghost')}</div></header>
 <div class="row"><div>${embedded?'':'<h1>我的账号</h1>'}<div class="sub">${esc(id)} ${demo?' · 虚拟数据':''}</div></div>${button('refresh',icon('refresh')+'刷新')}</div>
 <section class="card lead">
 <div class="row"><span>今日剩余 Token</span>${pill(plan)}</div><strong class="large">${number(u.remaining)}</strong>
 <div class="bar"><b style="width:${percent(u.remaining,u.limit)}%"></b></div>
 <div class="row"><small>每日 ${number(u.limit)}</small><small>北京时间零点重置</small></div>
 <div class="tools" style="margin-top:14px"><span>已用 ${number(u.measured)}</span>·<span>预估 ${number(u.estimated)}</span>·<span>预留 ${number(u.pending)}</span></div>
 ${expires?`<small>有效至 ${esc(expires)}，次日起每日额度为 ${number(fallback)}。</small>`:expired?'<small>套餐已到期，已恢复个人额度。</small>':''}</section>
 ${notice?`<section class="note"><div class="row"><b>${esc(notice.title)}</b><small>${time(notice.created)}</small></div><p class="pre">${esc(notice.body)}</p></section>`:''}
 <section class="card"><div class="row"><h2>近七日用量</h2><small>共 ${number(total)} Token</small></div>${chart(week)}</section>
 <section class="card"><div class="row"><h2>我的反馈</h2>${button('new',icon('add')+'写反馈','primary')}</div>
 ${messages.map(m=>`<div class="entry stack"><div class="tools">${flag(m.state)}<b>${esc(m.category)}</b><small>${time(m.created)}</small></div>
 <p>${esc(m.body)}</p>${m.reply?`<div class="note"><b>研pi 回复</b>　<small>${time(m.updated)}</small><p>${esc(m.reply)}</p></div>`:''}</div>`).join('')||empty('遇到问题或有建议，可以在这里告诉我们。')}</section>
 </main>`)
}
async function refresh(feedback){
 const turn=++serial
 const init={headers:{Authorization:'Bearer '+token}}
 if(feedback){
  init.method='POST'
  init.headers['Content-Type']='application/json'
  init.body=JSON.stringify(feedback)
 }
 try{
  const data=await request(feedback?'/v1/feedback':'/v1/account',init)
  if(turn!==serial)return
  render(data)
  if(feedback)toast('已提交，可在这里查看回复。')
 }catch(e){if(turn!==serial)return;if(e.status===401){tell('account-logout');lock()}throw e}
}
actions(async(cmd,id,values)=>{
 if(cmd==='login'){
  const match=/^YP1\s+(\S+)\s+(yp_[\w-]{43})$/.exec(values.invite.trim())
  if(!match||match[1]!== (demo?'https://demo.example.org':location.origin))throw Error('请在发码站点使用对应的完整接入码。')
  token=match[2]
  await refresh()
  if(token===match[2])tell('account-login',token)
  return
 }
 if(cmd==='logout'){tell('account-logout');return lock()}
 if(cmd==='refresh')return refresh()
 if(cmd==='new')return modal('写反馈',`<form class="stack" data-cmd="send"><label>类别<select name="category">${['使用问题','功能建议','AI 回答','账号与额度'].map(s=>'<option>'+s+'</option>').join('')}</select></label>
 <label>内容<textarea name="body" required maxlength="1000" placeholder="请描述你遇到的问题或想改进的地方"></textarea></label>
 <small>反馈将与账号编号一起发送给运营人员。请勿填写接入码、密钥或个人隐私。</small>
 <button type="submit" class="primary">提交反馈</button></form>`)
 if(cmd==='send')return refresh(values)
})
window.addEventListener('pagehide',lock)
lock()
if(embedded){
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='connect'||token)return
  token=e.data.key
  refresh().catch(e=>toast(e.message))
 })
 tell('account-ready')
}
if(demo)request('/demo/student').then(data=>{token=data.token;return refresh()}).catch(e=>toast(e.message))

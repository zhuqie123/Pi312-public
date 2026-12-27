'use strict'
const $ = selector => document.querySelector(selector)
const main=$('main'),dialog=$('dialog')
const paths={
 library:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 cards:'M3 14 2 6q0-1 1-1l13-2M7 8h14v12H7zM11 12h6m-6 4h3',
 interview:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
 prefs:'M3 7h11m4 0h3M3 17h3m4 0h11M18 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 next:'M9 6l6 6-6 6',add:'M12 5v14M5 12h14',close:'M6 6l12 12M6 18 18 6',
 arrow:'M4 12h16M14 6l6 6-6 6',back:'M20 12H4m6-6-6 6 6 6'
}
const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`
const clean = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn = (action,text,cls='primary',id='') => `<button data-go="${action}" data-id="${clean(id)}" class="${cls}">${text}</button>`
const uid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('')
const now = () => Date.now()
const date = ts => new Date(ts).toLocaleDateString('zh-CN',{month:'short',day:'numeric'})
const navs={library:'拾页',cards:'抽背',interview:'复试'}
const native=location.hostname==='appassets.androidplatform.net'
let tab='library',reading,selected,activeCard,database,store,installPrompt,noticeTimer
let tutor={url:'',model:'',key:''}
const sample={
 id:'sample',title:'负强化为什么不是惩罚？',progress:0,source:'研pi · 示例',
 body:'上车后，提示音一直响。系好安全带，声音停了。后来，你一坐进车就会主动系上安全带。\n\n判断强化还是惩罚，先看行为的频率。系安全带的次数增加了，所以这是强化。接着看刺激的变化。让人不舒服的提示音消失了，所以是负强化。\n\n如果换一个情境呢？\n\n自习时手机一响就被扣掉积分。后来你在自习时查看手机的次数减少了。这里同样有东西被拿走，但目标行为减少了，属于负惩罚。\n\n容易混淆的是，“负”指撤去刺激，“强化”指行为增加。判断时先明确要观察的是谁的哪一种行为。'
}
function toast(msg){
 const box=dialog.open?$('#message'):$('aside')
 box.textContent=msg;box.hidden=false
 clearTimeout(noticeTimer)
 noticeTimer=setTimeout(()=>{box.hidden=true},3800)
}
function modal(title,content){
 dialog.innerHTML=`<div class="row"><h2>${title}</h2><button aria-label="关闭" data-go="close">${icon('close')}</button></div>${content}<p id="message" hidden class="danger" role="alert"></p>`
 $('aside').hidden=true
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
function init(){
 const req=indexedDB.open('yanpi-study',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('study')
 req.onerror=storageError
 req.onsuccess=()=>{
  database=req.result
  const query=database.transaction('study').objectStore('study').get('notebook')
  query.onerror=storageError
  query.onsuccess=()=>{
   store=query.result||{docs:[sample],cards:[],history:[],direction:'',session:null}
   const pending=database.transaction('study').objectStore('study').get('practice')
   pending.onerror=storageError
   pending.onsuccess=()=>{
    if(pending.result)Object.assign(store,pending.result)
    display()
   }
  }
 }
}
function storageError(){main.textContent='本机存储不可用。请检查浏览器的存储权限和剩余空间，再重新打开研pi。'}
function persist(practiceOnly=false){
 try{
  const tx=database.transaction('study','readwrite')
  const table=tx.objectStore('study')
  const {session,direction,history}=store
  if(practiceOnly)table.put({session,direction,history},'practice')
  else{
   table.put(store,'notebook')
   table.delete('practice')
  }
  tx.onabort=()=>{$('#warning').hidden=false}
 }catch{$('#warning').hidden=false}
}
function display(){
 if(dialog.open)dialog.close()
 window.speechSynthesis?.cancel()
 $('nav').innerHTML=Object.entries(navs).map(([key,name])=>`<button data-go="${key}" aria-current="${key===tab?'page':'false'}">${icon(key)}${name}</button>`).join('')
 if(reading)reader()
 else if(tab==='library')library()
 else if(tab==='cards')review()
 else interview()
 scheduleReviewRefresh()
 window.scrollTo(0,reading?Math.round((document.documentElement.scrollHeight-innerHeight)*reading.progress):0)
}
const due=()=>store.cards.filter(c=>c.due<=now()).sort((a,b)=>a.due-b.due)
const reviewMinutes=[10,1440,4320,10080,20160,43200]
const nextLevel=c=>c.retryPending?1:Math.min(reviewMinutes.length-1,Math.max(0,Math.floor(c.level))+1)
const reviewTime=ts=>new Date(ts).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const dueLabel=n=>n?'还有 '+n+' 张待复习':''
let reviewTimer
function scheduleReviewRefresh(){
 clearTimeout(reviewTimer)
 if(!store||reading||tab==='interview'||document.hidden||dialog.open)return
 const time=now()
 let next=Infinity
 for(const card of store.cards)if(card.due>time)next=Math.min(next,card.due)
 // Timers longer than about 24 days overflow in browsers.
 if(Number.isFinite(next))reviewTimer=setTimeout(refreshDue,Math.min(next-time+50,2147483647))
}
function refreshDue(){
 if(!store||reading||tab==='interview'||document.hidden||dialog.open)return
 const n=due().length
 if(tab==='library'){
  const notice=$('#dueNotice')
  if(notice){
   notice.hidden=!n
   notice.querySelector('span').textContent=dueLabel(n)
  }
 }else if(tab==='cards'){
  // Never replace a card the student has already turned over.
  if(!activeCard&&n)review()
  else if($('#dueCount'))$('#dueCount').textContent=dueLabel(n)
 }
 scheduleReviewRefresh()
}
document.addEventListener('visibilitychange',refreshDue)
window.addEventListener('pageshow',refreshDue)
dialog.addEventListener('close',refreshDue)
function library(){
 const doc=store.docs[0],n=due().length
 main.innerHTML=`<div class="stack"><section class="hero"><small>${icon('library')}${doc?(doc.progress?'接着读 · '+Math.round(100*doc.progress)+'%':'最近阅读'):'拾页'}</small>
 <h1>${doc?clean(doc.title):'从一段文字开始'}</h1>
 ${doc?btn('read','继续阅读 '+icon('arrow'),'primary',doc.id):btn('add','添加资料','primary')}</section>
 <button id="dueNotice" class="banner" data-go="cards" ${n?'':'hidden'}>${icon('cards')}<span>${dueLabel(n)}</span>${icon('next')}</button>
 ${store.session?btn('interview',icon('interview')+'继续上次复试练习'+icon('next'),'banner'):''}</div>
 <div class="row"><h2>我的书架 <small>${store.docs.length}</small></h2>${btn('add',icon('add')+'添加资料','link')}</div>
 <div class="stack">${store.docs.map(d=>btn('read',`<span class="cover">${icon('library')}</span><span><b>${clean(d.title)}</b><small>${clean(d.source)} · ${d.body.length} 字${d.progress?' · '+Math.round(d.progress*100)+'%':''}</small></span>${icon('next')}`,'tile',d.id)).join('')}</div>`
}
function importDoc(title,body,source){
 body=body.replace(/\r\n/g,'\n').trim()
 if(body.startsWith('---\n')){
  const end=body.indexOf('\n---\n',4)
  if(end<0)throw Error('文件头不完整，请核对原文。')
  const head=body.slice(0,end)
  if(/^type:\s*"?shiye"?\s*$/m.test(head)&&!body.includes('<!-- shiye:annotations -->'))throw Error('拾页文件缺少标注分隔符。')
  const raw=head.match(/^title:[ \t]*(.+)$/m)?.[1]
  if(raw){try{title=JSON.parse(raw)}catch{title=raw}}
  body=body.slice(end+5)
 }
 body=body.split(/<!-- shiye:annotations -->|^##[ \t]+(?:我的笔记与口诀|个人笔记|个人口诀|我的标注|我的个人理解与口诀|我的理解与口诀)[ \t]*$/m)[0].trim()
 if(!body||body.length>500000)throw Error('请提供正文，单篇最多 50 万字。')
 store.docs.unshift({id:uid(),title:String(title||body.slice(0,28)).slice(0,500),body,source,progress:0})
 openDoc(store.docs[0].id)
}
$('#file').onchange=async event=>{
 const file=event.target.files[0]
 if(!file)return
 event.target.value=''
 try{
  if(file.size>5000000&&!file.name.toLowerCase().endsWith('.json'))throw Error('请先把文件拆到 5 MB 以内。')
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
  if(/\.json$/i.test(file.name)){
   const obj=JSON.parse(text),record=obj.record||obj
   if(obj.format==='yanpi-backup-v1')return restore(obj.data)
   if(typeof record.body!=='string'||typeof record.title!=='string')throw Error('请选择拾页剪藏 JSON。')
   importDoc(record.title,record.body,'拾页剪藏')
  }else if(/\.(md|markdown|txt)$/i.test(file.name))importDoc(file.name.replace(/\.[^.]+$/,''),text,'本机导入')
  else throw Error('请选择 TXT、Markdown 或拾页 JSON。')
 }catch(e){toast(e instanceof SyntaxError||e instanceof TypeError?'文件格式有误，请使用 UTF-8 文本或拾页 JSON。':e.message)}
}
function openDoc(id){
 const doc=store.docs.find(d=>d.id===id)
 if(!doc)return
 store.docs=[doc,...store.docs.filter(d=>d.id!==id)]
 reading=doc;tab='library';persist();display()
}
function reader(){
 main.innerHTML=`<div class="row">${btn('library',icon('back')+'书架','link')}${btn('deleteDoc','移除','danger')}</div>
 <section class="box reader"><h1>${clean(reading.title)}</h1><p class="sub">${clean(reading.source)} · 长按选一段，就能提问或制卡</p><article>${clean(reading.body)}</article>
 <p class="sub">全文完 · ${reading.body.length} 字</p></section>`
 $('nav').innerHTML=btn('library',icon('library')+'书架','')+btn('card',icon('cards')+'制卡','')+btn('ask',icon('interview')+'提问','')
}
document.addEventListener('selectionchange',()=>{
 if(!reading||dialog.open)return
 const s=getSelection()
 if(!s?.isCollapsed && $('article')?.contains(s.anchorNode) && $('article').contains(s.focusNode))selected=s.toString().trim().slice(0,1500)
})
let progressTimer
function savePosition(){
 if(!reading)return
 const range=document.documentElement.scrollHeight-innerHeight
 reading.progress=range>0?Math.min(1,Math.max(0,scrollY/range)):0
 persist()
}
window.addEventListener('scroll',()=>{clearTimeout(progressTimer);if(reading)progressTimer=setTimeout(savePosition,300)},{passive:true})
document.addEventListener('visibilitychange',()=>{if(document.hidden)savePosition()})
function compose(ask=false){
 const excerpt=selected||reading.body.slice(0,500)
 modal(ask?'问研pi':'新建复习卡',`<label for="excerpt">原文片段</label><textarea id="excerpt" maxlength="1500">${clean(excerpt)}</textarea>
 <label for="front">问题</label><input id="front" maxlength="250" placeholder="这段话最容易混淆的地方是？">
 <label for="back">我的理解</label><textarea id="back" maxlength="3000" placeholder="用自己的话回答"></textarea>
 <div class="row">${btn('explain','请 AI 解释','soft grow')}${btn('saveCard','存为卡片','primary grow')}</div><p class="sub">${aiHint('片段和问题')}</p>`)
}
function review(){
 const list=due()
 activeCard=list[0]
 const c=activeCard,next=store.cards.slice().sort((a,b)=>a.due-b.due)[0]
 main.innerHTML=`<div class="row"><h1>闭卷抽背</h1><small id="dueCount" role="status">${dueLabel(list.length)}</small></div>`+(c?
 `<section class="box stack"><small>${c.retryPending?'再试一次':'先用自己的话说一遍'}</small><h2>${clean(c.front)}</h2>
 <textarea id="recallDraft" maxlength="1000" rows="2" aria-label="回忆的关键词，选填" placeholder="也可以写下关键词（选填）"></textarea>
 <div id="answer" tabindex="-1" hidden><p id="ownRecall" class="pre" hidden></p><small>参考原文 · ${clean(c.title)}</small>
 ${c.back?`<p class="pre">${clean(c.back)}</p>`:''}<blockquote>${clean(c.quote)}</blockquote>
 <div class="review-rating">
  ${btn('again','没想起<small>'+(c.retryPending?'明天':'10 分钟后')+'</small>','soft',c.id)}
  ${btn('partial','有点模糊<small>明天</small>','soft',c.id)}
  ${btn('known','独立想起<small>'+(nextLevel(c)===1?'明天':reviewMinutes[nextLevel(c)]/1440+' 天后')+'</small>','primary',c.id)}
 </div></div>
 ${btn('flip','核对要点','primary wide')}</section>`:
 `<section class="box stack"><h2>${next?'这一轮复习完成了':'把读过的内容变成问题'}</h2>
 <p class="sub">${next?'下次复习 · '+reviewTime(next.due):'打开一篇资料，选中原文后点「制卡」。'}</p>${btn('library','回书架','soft')}</section>`)+
 (store.cards.length?`<div class="row"><h2>全部卡片 <small>${store.cards.length}</small></h2></div><div class="stack">${store.cards.map(c=>`<details class="box"><summary>${clean(c.front)}</summary><p class="pre">${clean(c.back)}</p><blockquote>${clean(c.quote)}</blockquote>
 <div class="row"><small>${reviewTime(c.due)} 复习</small>${btn('removeCard','删除卡片','danger',c.id)}</div></details>`).join('')}</div>`:'')
}

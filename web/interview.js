const oral={active:null,groups:[],history:[],report:null,mode:'home',focus:'',custom:'',loading:false,started:0}
let oralTimer,oralAutosave
const oralApi=(op,data={})=>api('interview',{op,...data})
const oralStep=()=>({id:oral.active.id,step:oral.active.step})
const oralButton=(op,label,style='secondary',id='')=>`<button type="button" data-oral="${op}" data-id="${esc(id)}" class="${style}">${esc(label)}</button>`
const oralElapsed=()=>oral.active.elapsed+(oral.started?Math.max(0,Math.floor((Date.now()-oral.started)/1000)):0)
const oralClock=()=>oralElapsed()+' 秒 · 建议 '+oral.active.question.seconds+' 秒'
function oralStartTimer(){
 if(!oral.started&&!document.hidden&&oral.mode==='practice'&&oral.active&&!oral.active.review){
  oral.started=Date.now()
  oralTimer=setInterval(()=>{if($('#oralClock'))$('#oralClock').textContent=oralClock()},1000)
 }
}
function oralSaveDraft(){
 clearTimeout(oralAutosave)
 if(oral.active&&!oral.active.review){
  return oralApi('draft',{...oralStep(),answer:oral.active.draft,elapsed:oralElapsed()}).catch(e=>toast(e.message))
 }
}
function oralPause(save=true){
 clearInterval(oralTimer)
 clearTimeout(oralAutosave)
 if(oral.started&&oral.active)oral.active.elapsed=oralElapsed()
 oral.started=0
 window.speechSynthesis?.cancel()
 if(save&&oral.mode==='practice'&&!oral.loading)return oralSaveDraft()
}
document.addEventListener('visibilitychange',()=>{
 if(view!==15)return
 if(document.hidden)oralPause()
 else oralStartTimer()
})
window.addEventListener('pagehide',()=>{if(view===15)oralPause()})

async function openInterview(row){
 const data=await oralApi('load')
 Object.assign(oral,data,{mode:'home'})
 if(row)oral.focus=[row.program,row.direction].filter(Boolean).join(' · ').slice(0,80)
 else if(!oral.focus)oral.focus=data.active?.focus||data.history[0]?.focus||''
 render(15)
}
function oralAnswer(t){
 const f=t.feedback
 return `<section class="oral-card"><small>我的作答 · ${t.elapsed} 秒</small><p>${esc(t.answer)}</p>
 <h3>对照要点</h3><ul>${t.question.points.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul>
 ${f?'<h3>AI 点评</h3><p>'+esc(f.keep)+'</p><p>'+esc(f.improve)+'</p>':''}</section>`
}
function oralHome(){
 const s=oral.active
 const hero=s?`<small>继续练习 · 第 ${s.step+1} / ${s.total} 题</small><strong>${esc(s.title)}</strong><span>${esc(s.question.text)}</span>`:
  '<small>模拟面试 · 3 题</small><strong>来一场复试模拟</strong><span>自我介绍 · 专业问答 · 英语口语</span>'
 const groups=[...oral.groups,'自拟题']
 return `<button type="button" data-oral="${s?'resume':'start'}" data-id="模拟面试" class="oral-hero">${hero}${icon('arrow',22)}</button>
 ${s?oralButton('discard','放弃本场','link'):`<label class="oral-focus">报考专业或研究方向（选填）<input id="oralFocus" maxlength="80" value="${esc(oral.focus)}" placeholder="例如  应用心理 · 儿童发展"></label>
 <h3>专项练习</h3><div class="oral-options">${groups.map((group,i)=>`<button type="button" data-oral="${i===5?'custom':'start'}" data-id="${group}">
 ${icon(['interview','book','globe','chart','grid','pen'][i],17)}${group}${icon('next',14)}</button>`).join('')}</div>`}
 ${oral.history.length?'<h3>最近复盘</h3>':''}
 ${oral.history.map(r=>`<div class="oral-history"><button type="button" data-oral="report" data-id="${r.id}">
 <b>${esc([r.title,r.focus].filter(Boolean).join(' · '))}</b>
 <small>${new Date(r.date).toLocaleDateString()} · ${r.count} 题 · ${r.retry} 题待重练</small></button>
 ${oralButton('remove','删除','link',r.id)}</div>`).join('')}`
}
function oralPractice(){
 const s=oral.active,q=s.question,r=s.review
 return `<div class="oral-line">${oralButton('home','‹ 返回复试','link')}<small>第 ${s.step+1} / ${s.total} 题</small></div>
 <progress value="${s.step+1}" max="${s.total}"></progress>
 <small>${q.followUp?'':'追问 · '}${esc(q.group)}</small><h2>${esc(q.text)}</h2>
 ${!r?`<div class="oral-line"><small id="oralClock">${oralClock()}</small>${window.speechSynthesis?oralButton('speak','读题','link'):''}</div>
 <textarea id="oralAnswer" rows="7" maxlength="2000" aria-label="我的作答" placeholder="写下你的回答…">${esc(s.draft)}</textarea>
 <div class="oral-line"><small id="oralLength">${s.draft.length} / 2000</small>${oralButton('submit','完成作答','primary')}</div>`:
 `${oralAnswer(r)}
 ${r.feedback?'':`<div class="oral-coach">${oralButton('critique',q.followUp?'AI 点评并定制追问':'AI 点评','on')}
 <small>仅发送方向、题型、本题与作答，可能产生费用。</small></div>`}
 <label class="oral-mark"><input id="oralMark" type="checkbox" ${r.retry?'checked':''}> 加入重练</label>
 <div class="oral-line">${q.followUp?oralButton('follow','追问一题'):''}${oralButton('advance',s.step+1===s.total?'完成复盘':'下一题','primary')}</div>`}`
}
function oralReport(){
 const r=oral.report,count=r.completed.filter(t=>t.retry).length
 return `<div class="oral-line">${oralButton('home','‹ 返回复试','link')}
 ${oral.active?'':oralButton('restart',count?'只练标记题':'再练一遍','primary',r.id)}</div>
 <h2>${esc(r.title)} · 复盘</h2><small>${r.completed.length} 题 · 共 ${r.completed.reduce((sum,t)=>sum+t.elapsed,0)} 秒 · ${count} 题待重练</small>
 ${r.completed.map(t=>'<h3>'+(t.retry?'★ ':'')+esc(t.question.text)+'</h3>'+oralAnswer(t)).join('')}`
}
function interviewPage(){
 const custom=`${oralButton('home','‹ 返回复试','link')}<h2>自拟题</h2>
 <textarea id="oralCustom" rows="6" maxlength="500" aria-label="自拟题" placeholder="输入或粘贴一道复试题">${esc(oral.custom)}</textarea>
 ${oralButton('start','开始练习','primary','自拟题')}`
 return '<section class="oral">'+(oral.mode==='practice'?oralPractice():oral.mode==='report'?oralReport():oral.mode==='custom'?custom:oralHome())+'</section>'
}
document.addEventListener('input',event=>{
 const el=event.target
 if(el.id==='oralFocus')oral.focus=el.value
 if(el.id==='oralCustom')oral.custom=el.value
 if(el.id==='oralAnswer'){
  oral.active.draft=el.value
  $('#oralLength').textContent=el.value.length+' / 2000'
  clearTimeout(oralAutosave)
  oralAutosave=setTimeout(oralSaveDraft,500)
 }
})
document.addEventListener('change',async e=>{
 if(e.target.id!=='oralMark')return
 oral.active.review.retry=e.target.checked
 await oralApi('mark',{...oralStep(),retry:e.target.checked})
})
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-oral]')
 if(!button||oral.loading)return
 const {oral:op,id}=button.dataset
 const s=oral.active
 if(op==='speak'){
  if(speechSynthesis.speaking)return speechSynthesis.cancel()
  const speech=new SpeechSynthesisUtterance(s.question.text)
  speech.lang=s.question.group==='英语口语'?'en-US':'zh-CN'
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith(speech.lang.slice(0,2)))
  if(!voice)return toast('设备尚未安装对应的本地朗读语音')
  speech.voice=voice
  speechSynthesis.speak(speech)
  return
 }
 if(op==='discard'&&!confirm('放弃这场未完成的练习？'))return
 if(op==='remove'&&!confirm('删除这场复盘？'))return
 if(op==='submit'&&!s.draft.trim())return toast('请先填写作答')
 if(op==='start'&&id==='自拟题'&&!oral.custom.trim())return toast('请先填写题目')
 oral.loading=true
 button.disabled=true
 const label=button.textContent
 if(op==='critique')button.textContent='正在点评…'
 try{
  oralPause(false)
  if(op==='home'){
   if(oral.mode==='practice')await oralSaveDraft()
   oral.mode='home'
   oral.report=null
  }else if(op==='custom')oral.mode='custom'
  else if(op==='resume')oral.mode='practice'
  else{
   let data
   if(op==='start')data=await oralApi(op,{title:id,focus:oral.focus,custom:oral.custom})
   else if(['remove','report','restart'].includes(op))data=await oralApi(op,{id})
   else if(op==='submit')data=await oralApi(op,{...oralStep(),answer:s.draft,elapsed:s.elapsed})
   else if(op==='follow'||op==='advance')data=await oralApi('advance',{...oralStep(),retry:s.review.retry,follow:op==='follow'})
   else data=await oralApi(op,oralStep())
   Object.assign(oral,data)
   if(op==='start')oral.custom=''
   oral.mode=data.report?'report':op==='remove'||!data.active?'home':'practice'
  }
  if(view===15){
   render(15)
   if(op!=='critique')$('#page').scrollTop=0
  }
 }catch(err){toast(err.message)}
 finally{
  oral.loading=false
  if(button.isConnected){button.disabled=false;if(op==='critique')button.textContent=label}
  if(view===15)oralStartTimer()
 }
})

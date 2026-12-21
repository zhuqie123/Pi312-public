// One optional question, with a stopping point before any answer is required.
let reentryTask=null,reentryBusy=false
function reentryPanel(){
 const t=reentryTask
 if(!t)return panel('今天的练习已收好。')
 const r=t.result
 const head=`<div class="step-heading"><small>${esc(t.label)}</small><span>${t.multi?'多选':'单选'}</span></div>`
 const options=t.show?`<div class="step-options">${t.options.map((option,i)=>{
  const c='ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i],chosen=t.pick.includes(c)
  return `<button type="button" data-do="step:pick:${c}" aria-pressed="${chosen}" ${r?'disabled':''}><b>${c}</b><span>${esc(option.replace(new RegExp('^'+c+'[.、．]\\s*'),''))}</span></button>`
 }).join('')}</div>`:''
 const body=`<h2 tabindex="-1" class="step-question">${esc(t.stem)}</h2>${options}`
 const ai=window.hasModelKey?.()
 if(r){
  const title=r.correct?r.assisted?'借着线索，你做对了':r.withdraw?'这次，你自己做对了':'这道题，你独立做对了':'你选了 '+t.pick+'，再看一个细节'
  const message=r.correct?(r.assisted?'下次先把提示收起来，试试自己判断。':''):''
  return panel(`<section class="step-card">${head}
   <h2 class="step-outcome" tabindex="-1">${esc(title)}</h2>
   ${message?`<p>${message}</p>`:''}
   <details class="step-original"><summary>回看题目</summary>${body}</details>
   ${t.note?box('我的思路　'+t.note):''}${box(r.solution)}
   <div class="step-tools">${btn('今天到这里','step:finish','primary')}${ai?btn('和 Pi 看这一步','step:review','link'):''}</div></section>`)
 }
 const prompt=t.show?'你依据哪个条件判断？':'题目要你判断什么？'
 const status=t.assisted?'这次练习会标记为「看过提示」。':''
 return panel(`<section class="step-card">${head}${body}
  <div class="step-pad">
   <label for="stepNote">${prompt}<small>选填</small></label>
   <textarea id="stepNote" placeholder="${t.show?'我注意到……':'这道题在问……'}" rows="2" maxlength="180">${esc(t.note)}</textarea>
  </div>
  ${t.clue?box(t.clue):''}
  <div class="step-tools step-help">
   ${t.resume?btn('看上次的思路','step:previous','link'):''}
   ${t.clue?'':btn('看一条提示','step:clue','link')}
   ${ai?btn('问 Pi 下一步','step:pi','link'):''}
  </div>
  ${t.inline?`<div class="inline-hint" role="status">${esc(t.inline)}</div>`:''}
  <small id="stepStatus" role="status">${status}</small>
  <div class="step-tools step-actions">${t.show?btn('提交作答','step:answer','primary'):btn('看看选项','step:show','primary')}${btn(t.note.trim()?'存下这句，今天到这里':'今天先到这里','step:stop','link')}</div>
 </section>`)
}
document.addEventListener('input',e=>{
 if(e.target.id!=='stepNote'||!reentryTask)return
 reentryTask.note=e.target.value
 const stop=$('[data-do="step:stop"]')
 if(stop)stop.textContent=e.target.value.trim()?'存下这句，今天到这里':'今天先到这里'
})

function reentryExercise(){
 const t=reentryTask
 if(!t||t.result)return null
 const options=t.show?t.options.join('\n'):''
 return {label:'这道题',ref:t.ref,body:[t.stem,options,t.note.trim()?'我写的第一步：'+t.note.trim():'',
  t.show?'我在找判断依据':'我在理解设问'].filter(Boolean).join('\n'),
  keepHint:text=>{
   t.inline=text
   if(t===reentryTask&&view===2&&quizTab===7&&!t.result&&!$('.step-card .inline-hint'))render(2)
  },mark:()=>{
   t.assisted=true
   if(t===reentryTask&&$('#stepStatus'))$('#stepStatus').textContent='这次练习会标记为「看过提示」。'
  }}
}
async function reentryAction(a,el){
 if(reentryBusy)return
 const [,op,c]=a.split(':')
 const f=S.learning.reentry
 const t=reentryTask
 if(op==='finish'){reentryTask=null;quizTab=3;return closeCanvas()}
 if(op==='review'&&t?.result){
  if(matchMedia('(max-width: 680px)').matches)closeCanvas()
  return window.teachWithPi('对照我的判断，只讲最关键的一步。',{...t.result.review,single:true})
 }
 if(!f||!['open','direct','skip'].includes(op)&&(!t||t.ref!==f.ref||t.result))return toast('题目已变化，请回到首页。')
 if(op==='pi')return window.askForHint(reentryExercise(),el)
 const request=(action,extra={})=>api('reentry',{op:action,ref:f.ref,day:S.today,...extra})
 reentryBusy=true
 try{
  if(op==='open'||op==='direct'){
   const same=t&&t.ref===f.ref&&t.day===S.today&&!t.result
   const task=await request('open')
   reentryTask={...task,note:same?t.note:'',pick:same?t.pick:'',clue:same?t.clue:'',inline:same?t.inline:'',show:op==='direct'||!!(same&&t.show)}
   quizTab=7
   render(2)
   $('.step-question')?.focus({preventScroll:true})
   return
  }
  if(op==='skip'||op==='stop'){
   const r=await request(op,{note:op==='stop'?t.note:''})
   S=await api('state')
   if(op==='stop'){reentryTask=null;quizTab=3;closeCanvas()}
   else if(view===12||view===2&&quizTab===3)render(view)
   window.renderHarnessWelcome?.()
   toast(r.saved?'已存到本机，下次可以从这句继续。':'今天先放下，复习记录不变。')
   return
  }
  if(op==='show')t.show=true
  if(op==='pick'){
   t.pick=t.multi?(t.pick.includes(c)?t.pick.replace(c,''):[...t.pick,c].sort().join('')):c
   for(const b of document.querySelectorAll('.step-options button'))b.setAttribute('aria-pressed',String(t.pick.includes(b.dataset.do.at(-1))))
   return
  }
  if(op==='clue'||op==='previous'){
   const r=await request('support',{previous:op==='previous'})
   t.clue=r.clue;t.assisted=true
   if(op==='previous')t.resume=false
  }
  if(op==='answer'){
   if(!t.pick)return toast('请选择答案，也可以先存下思路。')
   if(window.isHarnessStreaming?.())return toast('请等 Pi 说完这一步再提交。')
   t.result=await request('answer',{pick:t.pick,assisted:t.assisted,note:t.note})
   S=await api('state');kitCache=null
  }
  if(view===2&&quizTab===7&&t===reentryTask){
   render(2)
   if(t.result){$('#page').scrollTop=0;$('.step-outcome')?.focus({preventScroll:true})}
   else if(op==='show')$('.step-options button')?.focus()
   else if(op==='clue'||op==='previous')$('#stepStatus')?.scrollIntoView({block:'nearest'})
   else $('#stepNote')?.focus()
  }
 }finally{reentryBusy=false}
}

// All entry points use the same server recommendation. Launching never grants mastery.
let eqOnly=null,eqRequested=0,eqAssisted={},eqResult={},eqPosting=false
function launchSlot(t,day=S.today){
 if(t?.readingK!=null)return startReadingCheck(t.readingK,day)
 if(!t||t.kind==='休息')return
 const c=S.calendar.catalog[t.id]
 if(!c&&t.title)return openCanvasDirective({view:'calendar',calView:'day',day})
 if(!c)return toast('请检查日历目录')
 if(c.paper){
  const src=S.learning.sources.find(x=>x===t.id.slice(1)+'年312真题'&&t.id.startsWith('y'))
  if(src&&['单选题','多选题','简答题','综合题','整卷'].includes(t.part)){
   eqSrc=src;eqType=t.part==='整卷'?'全部':t.part.slice(0,2);eqSubj='全部';eqQuery='';eqOnly=eqTopicK=null;quizTab=1;examBankItems=null;return render(2)
  }
  if(S.calendar.local.includes(c.doc))return api('calendar',{op:'open',id:t.id})
  return toast('本机还没有这套试卷的对应内容，请先准备题本。')
 }
 const keys=S.learning.routes[t.id]||[]
 const topics=keys.map(item).filter(Boolean).sort((a,b)=>b.score-a.score)
 if(topics.length){
  const first=topics[0]
  if(topics.length>1)toast('从本章关联的 '+topics.length+' 个考点中，优先开始「'+first.name+'」')
  if(t.kind==='背诵')return begin(first.k)
  return openCanvasDirective({view:'kb',k:first.k})
 }
 const label=c.label.split(' / ').at(-1)
 window.openPiContext?.({id:'unit:'+t.id,label:c.label,draft:'我现在要'+t.kind+'「'+c.label+'」，共 '+t.min+' 分钟。请先检索本地材料「'+label+'」，找不到匹配正文就告诉我缺什么，不要把目录当教材。'+(t.kind==='背诵'?'只问一个闭卷问题，等我回答。':'先讲一个例子，然后让我自己解释。')})
 toast('该范围暂无已核对的卡片关联，已备好教材检索问题。')
}
function examQueue(){
 const l=S.learning
 const waiting=l.waiting.length?panel('<details><summary>试卷待核对 · '+l.waiting.length+' 道</summary><p>缺少有效参考答案，暂不计算对错。</p>'+l.waiting.map(r=>'<div class="line">'+esc(r.label)+' · 作答 '+esc(r.pick)+(r.id?btn('回看原题','path:retry:'+r.id,'link'):'')+'</div>').join('')+'</details>'):''
 if(!l.retries.length)return waiting
 return waiting+panel('<h3>试卷复测 · '+l.retries.length+'</h3><small>同日改对保留复测，次日独立答对结束原题复测。迁移能力另行验收。</small>'+
 l.retries.map(r=>'<div class="row line"><div><b>'+esc(r.label)+'</b><br><small>'+esc(r.subject)+' · '+(r.assisted?'看过提示':r.correct?'同日已改对':'上次答错')+' · '+r.due+'</small></div>'+(r.id?btn(r.due<=S.today?'重新作答':'提前练习','path:retry:'+r.id,'on'):'<small>需重新关联原题</small>')+'</div>').join(''))
}
function pathAction(a){
 const n=S.learning.next[0]
 if(a==='path:setup'){
  setupExpanded=true
  window.renderHarnessWelcome?.()
  $('#hMessages').scrollTop=0
  return $('[data-slot-scope="home"] button')?.focus({preventScroll:true})
 }
 if(a==='path:mistakes'){
  mbStatus=S.mistakes.stats.dueToday?'due':'active';mbVault='all';mbCause='全部';mbPage=1
  return render(12)
 }
 if(a==='path:exam')return showSettings('exam')
 if(a==='path:importNow')return openCanvasDirective({view:'kb',kbView:'files'})
 if(a==='path:importLater'){
  try{localStorage.setItem('yanpi_defer_import','1')}catch{}
  return window.renderHarnessWelcome?.()
 }
 if(a==='path:week')return openCanvasDirective({view:'calendar',calView:'week',day:S.today})
 if(a==='path:dueKb'){
  const firstDue=S.learning.dueKs[0]
  return firstDue!=null?openCanvasDirective({view:'kb',k:firstDue}):openCanvasDirective({view:'kb'})
 }
 if(a==='path:next'&&n.type==='reentry')return reentryAction('step:open')
 if(a==='path:next'&&n.type==='drill')return drillAction('dr:retry:'+n.id)
 if(a==='path:next'&&n.type==='recall')return begin(n.k)
 if(a==='path:next'&&n.type==='slot')return launchSlot(n.slot)
 if(a==='path:next'&&n.type==='retry')a='path:retry:'+n.id
 if(a.startsWith('path:retry:')){
  const id=+a.split(':')[2],record=[...S.learning.retries,...S.learning.waiting].find(x=>x.id===id)
  if(!record)return toast('复测队列已变化，请刷新')
  eqOnly=record;eqTopicK=null;eqSubj=eqSrc=eqType='全部';eqQuery=''
  delete eqPicks[id];delete eqRevealed[id];delete eqResult[id];delete eqAssisted[id]
  examBankItems=null;quizTab=1;return render(2)
 }
 return openCanvasDirective({view:'calendar',calView:'day',day:S.today})
}

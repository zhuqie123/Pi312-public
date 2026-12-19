// All entry points use the same server recommendation. Launching never grants mastery.
let eqOnly=null,eqRequested=0,eqAssisted={},eqResult={},eqPosting=false
function nextStep(){
 const l=S.learning,n=l.next[0]
 const exam=S.desk?.prefs?.exam||''
 const examLeft=exam?diffDays(S.today,exam):null
 const tp=savedPlan(S.today)
 const doneSlots=tp?tp.items.filter(x=>x.done).length:0
 const totalSlots=tp?tp.items.length:0
 const retryTotal=l.dueExams+l.drills.filter(r=>r.due<=S.today).length+wrong().length
 const recal=S.calendar?.recalibration||{}
 const curMonthPlan=(S.calendar?.roadmap||{})[S.calendar?.currentMonth||'']||null
 const monthMastered=curMonthPlan?curMonthPlan.masteryTargets.filter(t=>t.done).length:0
 const monthTotal=curMonthPlan?curMonthPlan.masteryTargets.length:0
 const upcoming=recal.upcomingExam||null
 if(l.paused){
  return '<div class="today-hub"><section class="today-card"><div class="today-kicker"><span class="today-date">今天 · '+esc(S.today)+' '+weekdayName(S.today)+'</span></div><h1>今日复习已暂停</h1><p class="today-reason">历史学习记录均已保留，随时可以在日历中恢复安排。</p><div class="today-cta-row">'+btn('打开今日日历 →','path:plan','primary')+'</div></section></div>'
 }
 const ep=S.examProfile||{}
 const shortExam=ep.shortName||'考研'
 const pages=ep.subjectPages||[]
 const needConfirm=!ep.slotsConfirmed&&typeof slotOnboardDismissed!=='undefined'&&!slotOnboardDismissed
 const userFilesCount=(S.files||[]).filter(f=>f.name!==S.pack&&!/^内置示范/.test(f.name)).length
 const deferImport=typeof localStorage!=='undefined'&&localStorage.getItem('yanpi_defer_import')==='1'
 const showImportGuide=!needConfirm&&ep.slotsConfirmed&&userFilesCount===0&&!deferImport
 const showDeferredTip=!needConfirm&&ep.slotsConfirmed&&userFilesCount===0&&deferImport&&typeof window.yanpiImportTipDismissed==='undefined'
 const importGuideHtml=showImportGuide
  ? '<section class="slot-setup is-home">'+
     '<div class="row"><div><h3 style="margin:0">导入教材或讲义</h3><small class="muted">支持 PDF / DOCX / MD / TXT，导入后自动建库并支持 @节点</small></div>'+
     '<div class="row" style="gap:8px">'+btn('导入教材','path:importNow','primary')+btn('晚点再导','path:importLater','secondary')+'</div></div>'+
    '</section>'
  : showDeferredTip
  ? '<section class="import-tip-bar"><div>后续导入入口：① 对话框左下角 <b>「导入资料」</b>；② 右侧 <b>「知识库 → 资料导入」</b>。</div><button type="button" class="link" data-do="path:hideImportTip">知道了</button></section>'
  : ''
 const primaryLabel=({plan:'排今日',recall:'去抽背',slot:'继续日程',drill:'重做模拟',retry:'刷错题'})[n.type]||'开始'
 return '<div class="today-hub">'+
  (needConfirm&&window.renderExamSlotsFormHtml?window.renderExamSlotsFormHtml('home'):importGuideHtml)+
  '<section class="today-card">'+
   '<div class="today-kicker"><span class="today-date">'+esc(S.today)+' · '+weekdayName(S.today)+'</span><div class="row" style="gap:6px">'+(exam?'<span class="today-countdown">'+(examLeft>=0?'距考日 '+examLeft+' 天':'已过')+'</span>':upcoming?'<span class="today-countdown">'+(upcoming.type==='stage'?'阶段考':'月考')+' '+esc(upcoming.date)+'</span>':'')+'<button type="button" class="today-badge" data-do="path:exam">'+esc(shortExam)+' · 改科目</button></div></div>'+
   '<h1>'+esc(n.label)+'</h1>'+
   '<p class="today-reason">'+esc(recal.needsRecalibration?recal.reason:curMonthPlan?('本月 '+curMonthPlan.phase+' · 已掌握 '+monthMastered+'/'+monthTotal):n.reason)+'</p>'+
   '<div class="today-cta-row">'+
    btn(primaryLabel,'path:next','primary')+
    (l.reading?.length?readButton('focus:'+l.reading[0].k,'研读薄弱点','secondary'):'')+
    (recal.needsRecalibration?'<button type="button" class="secondary" data-day="rmPiAdjust">校准本月</button>':n.type==='plan'?'<button type="button" class="secondary" data-starter="0">学情摸底</button>':btn('日历','path:plan','secondary'))+
   '</div>'+
   '<div class="today-metrics">'+
    '<button type="button" class="today-metric" data-day="openDay:'+S.today+'"><small>今日日程</small><b>'+(totalSlots?doneSlots+'<em> / '+totalSlots+'</em>':'<span>待排</span>')+'</b></button>'+
    '<button type="button" class="today-metric" data-do="path:dueKb"><small>到期复习</small><b>'+l.dueKs.length+'<em>项</em></b></button>'+
    '<button type="button" class="today-metric" data-canvas="mistakes"><small>错题本</small><b>'+(S.mistakes?.stats?.active??retryTotal)+'<em>题</em></b></button>'+
   '</div>'+
  '</section>'+
  (pages.length?'<section class="today-week-wrap"><div class="today-week-head"><small>科目页</small><button type="button" class="link" data-do="path:exam">改科目</button></div><div class="subj-page-strip">'+pages.map(p=>`<button type="button" class="subj-page-card" data-canvas="subject:${esc(p.id)}"><b>${esc(p.title)}</b><small>${esc(p.subtitle)}</small></button>`).join('')+'</div></section>':'')+
  '<section class="today-week-wrap"><div class="today-week-head"><small>本周节奏</small><button type="button" class="link" data-do="path:week">周视图 →</button></div>'+weekStrip()+'</section>'+
  '<div class="today-prompts">'+
   '<button type="button" class="prompt-pill" data-day="'+(recal.hasRoadmap?'rmPiAdjust':'rmPiBuild')+'">'+(recal.hasRoadmap?'校准本月':'逐月规划')+'</button>'+
   '<button type="button" class="prompt-pill" data-canvas="mistakes">错题本</button>'+
   '<button type="button" class="prompt-pill" data-starter="3">薄弱体检</button>'+
  '</div>'+
 '</div>'
}
function launchSlot(t,day=S.today){
 if(t?.readingK!=null)return startReadingCheck(t.readingK,day)
 if(!t||t.kind==='休息')return
 const c=S.calendar.catalog[t.id]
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
 if(a==='path:exam')return showSettings('exam')
 if(a==='path:importNow')return openCanvasDirective({view:'kb',kbView:'files'})
 if(a==='path:importLater'){
  try{localStorage.setItem('yanpi_defer_import','1')}catch{}
  delete window.yanpiImportTipDismissed
  window.renderHarnessWelcome?.()
  return toast('已记下：之后可点输入框左下角「导入资料」，或进「知识库 → 资料与记录」随时导入教材')
 }
 if(a==='path:hideImportTip'){window.yanpiImportTipDismissed=true;return window.renderHarnessWelcome?.()}
 if(a==='path:week')return openCanvasDirective({view:'calendar',calView:'week',day:S.today})
 if(a==='path:dueKb'){
  const firstDue=S.learning.dueKs[0]
  return firstDue!=null?openCanvasDirective({view:'kb',k:firstDue}):openCanvasDirective({view:'kb'})
 }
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
 return openCanvasDirective({view:'calendar',day:S.today})
}

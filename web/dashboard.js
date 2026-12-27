// Home shows counts from saved work only. It never needs a model call.
let practiceRange=7, setupExpanded=false
const scoredCount=d=>d.right+d.miss+d.help

function practiceChart(){
 const days=S.calendar.practiceDays.slice(-practiceRange)
 const sum=k=>days.reduce((n,d)=>n+d[k],0)
 const recovered=sum('recovered'),right=sum('right'),miss=sum('miss'),help=sum('help')
 const total=right+miss+help
 const peak=Math.max(...days.map(scoredCount),1)
 const legend=(key,label,n)=>`<span class="chart-key"><i class="bar-${key}"></i>${label} <b>${n}</b></span>`
 const dayButton=d=>{
  const n=scoredCount(d),today=d.day===S.today
  const date=today?'今天':Number(d.day.slice(5,7))+'月'+Number(d.day.slice(8))+'日'
  const label=date+'，'+(n?`独立答对 ${d.right} 次，独立答错 ${d.miss} 次，有提示 ${d.help} 次`:'无计分作答')
  const tick=practiceRange===7?(today?'今天':weekdayName(d.day)):(today?'今':Number(d.day.slice(8)))
  const parts=['help','miss','right'].filter(k=>d[k]).map(k=>`<i class="bar-${k}" style="flex:${d[k]}"></i>`).join('')
  return `<button type="button" data-day="openDay:${d.day}" class="chart-day${today?' is-today':''}"
    aria-label="${label}，打开日历" data-detail="${label}" ${today?'aria-current="date"':''}>
    <span class="bar-track"><span class="bar-stack" style="height:${100*n/peak}%">${parts}</span>
      ${n?`<b style="bottom:${100*n/peak}%">${n}</b>`:''}</span>
    <span class="bar-tick">${tick}</span>
   </button>`
 }
 const insight=recovered?`有 ${recovered} 道错题，隔天重做时你独立答对了。`:
  right?`独立作答 ${right+miss} 次，其中 ${right} 次答对。`:
  miss?`你已经独立尝试了 ${miss} 次。点选日期可以回看当天的练习。`:'看过提示的练习会单独记录。'
 return `<div class="dash-heading">
  <h2>答题记录</h2><div class="dash-range" role="group" aria-label="统计范围">
   ${[7,14].map(n=>`<button type="button" data-range="${n}" aria-pressed="${practiceRange===n}">近 ${n} 天</button>`).join('')}
  </div>
 </div>
 ${total?`<div class="dash-legend">${legend('right','独立答对',right)}${legend('miss','独立答错',miss)}${legend('help','有提示',help)}</div>
 <div class="dash-plot days-${practiceRange}" role="group" aria-label="每日计分作答，共 ${total} 次。选择日期查看详情">${days.map(dayButton).join('')}</div>
 <p class="chart-note" data-default="${insight}">${insight}</p>`:
 `<div class="dash-empty">${icon('chart',22)}<strong>近 ${practiceRange} 天还没有计分作答</strong>
 <p>独立作答和看过提示的练习会分开显示。</p>
 ${S.learning.paused?'':`<button type="button" class="link" data-canvas="quiz">去刷题 ${icon('arrow',15)}</button>`}</div>`}`
}

function todaySummary(){
 const slots=(savedPlan(S.today)?.items||[]).filter(x=>x.kind!=='休息')
 const done=slots.filter(x=>x.done).length, next=slots.find(x=>!x.done)
 const minutes=slots.filter(x=>!x.done).reduce((n,x)=>n+x.min,0)
 const line=next?shortSnippet(next):slots.length?'今天的计划已完成':'还没安排学习任务'
 const hint=next?`下一项 · ${next.min} 分钟`:slots.length?'已完成 '+done+' 项':'打开今日日历'
 const {due,weak,retryAt}=S.learning.recall
 watchRecall()
 const resume=recallRound&&!recallRound.done&&!recallRound.error&&recallRound.day===S.today
 const label=resume?'继续抽背':'今日抽背'
 const count=resume?'还剩 '+(recallRound.refs.length-recallRound.index)+' 个':due?
  due+' 个'+(weak?' · 易错 '+weak+' 个':''):retryAt?recallClock(retryAt)+' 再试':'暂无到期'
 const mistakes=S.mistakes.stats.active
 const revisit=S.mistakes.stats.dueToday
 return `<div class="dash-heading"><h2>今日进度</h2>
   <button type="button" class="link" data-do="path:week">周视图 ${icon('arrow',15)}</button>
  </div>
  <button type="button" class="dash-plan" data-day="openDay:${S.today}" aria-label="打开今日日程，已完成 ${done} 项，共 ${slots.length} 项。${esc(line)}">
   <span class="plan-dial"><svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="37"/>
   ${done?`<circle class="dial-progress" cx="42" cy="42" r="37" pathLength="100" stroke-dasharray="${100*done/slots.length} 100"/>`:''}</svg>
   <b>${slots.length?`${done}<small>/${slots.length}</small>`:icon('date',25)}</b></span>
   <span class="dash-task"><small>${hint}</small><strong>${esc(line)}</strong>
    ${minutes?`<small>计划还剩 ${minutes} 分钟</small>`:''}</span>${icon('next',15)}
  </button>
  <div class="dash-links">
   <button type="button" data-do="rec:today">${icon('book',17)}${label}<b>${count}</b>${icon('next',14)}</button>
   <button type="button" data-do="path:mistakes">${icon('stack',17)}错题本<b>${revisit?'今天回看 '+revisit+' 题':mistakes?mistakes+' 题待回看':'暂无待回看'}</b>${icon('next',14)}</button>
  </div>`
}

function subjectSummary(){
 const pages=S.examProfile?.subjectPages||[]
 if(!pages.length)return ''
 const tiles=pages.map(p=>{
  const topics=subjectTopicsFor(p)
  const subtitle=p.title===p.shortTitle?p.subtitle?.match(/^\d{3}/)?.[0]:p.shortTitle
  const seen=topics.filter(t=>t.count).length
  const detail=topics.length?`已练 ${seen} / ${topics.length} 个考点`:'查看科目页'
  return `<button type="button" class="dash-subject" data-canvas="subject:${esc(p.id)}">
    <span><b>${esc(p.title)}</b>${esc(subtitle||'')}</span>
    <span class="subject-count">${detail} ${icon('next',14)}</span>
    ${topics.length?`<span class="subject-rail"><i style="width:${100*seen/topics.length}%"></i></span>`:''}
  </button>`
 }).join('')
 return `<section class="dash-subjects"><div class="dash-heading"><h2>我的科目</h2>
   <button type="button" class="link" data-do="path:exam">改科目</button>
  </div><div class="subject-list">${tiles}</div></section>`
}

function nextStep(){
 const l=S.learning,n=l.next[0]
 const {exam}=S.desk.prefs
 const recal=S.calendar.recalibration||{}
 const upcoming=recal.upcomingExam
 const left=exam?diffDays(S.today,exam):null
 const countdown=left!=null&&left>=0?(left?'距考试 '+left+' 天':'今天考试'):
  upcoming?(upcoming.type==='stage'?'阶段考':'月考')+' '+upcoming.date:''
 const needsSetup=!S.examProfile.slotsConfirmed&&!slotOnboardDismissed
 const alreadyStudied=S.total||S.desk.history.length||S.calendar.practiceDays.some(scoredCount)||S.mistakes.stats.active||savedPlan(S.today)?.items?.length
 const firstVisit=needsSetup&&!alreadyStudied
 const smallStep=n.type==='reentry'
 const label=({reentry:'先读题',plan:'安排今天',recall:'去抽背',slot:'继续日程',drill:'重做模拟',retry:'重做原题'})[n.type]||'开始'
 let title=n.label,reason=n.reason,actions=btn(label,'path:next','primary')
 if(l.paused){
  title='今天的复习已暂停'
  reason='学习记录都在，明天再继续。'
  actions=btn('查看日历','path:plan','secondary')
 }else if(firstVisit){
  title='先选好你的考试科目'
  reason='确认科目和考期后，就可以安排今天的学习。'
  actions=btn('选择科目','path:setup','primary')+'<button type="button" class="link" data-slot-skip>暂跳过</button>'
 }else if(smallStep){
  actions+=btn('直接作答','step:direct','secondary')+btn('今天先放下','step:skip','link')
 }else{
  if(l.reading?.length)actions+=readButton('focus:'+l.reading[0].k,'研读薄弱点','secondary')
  if(recal.needsRecalibration)actions+='<button type="button" class="secondary" data-day="rmPiAdjust">校准本月</button>'
  else if(n.type==='plan')actions+='<button type="button" class="secondary" data-starter="0">学情摸底</button>'
 }
 const noFiles=!S.files.some(f=>f.name!==S.pack&&!/^内置示范/.test(f.name))
 let importGuide=S.examProfile.slotsConfirmed&&noFiles
 try{if(localStorage.getItem('yanpi_defer_import')==='1')importGuide=false}catch{}
 const intro=needsSetup&&setupExpanded&&!l.paused
 const date=`${Number(S.today.slice(5,7))} 月 ${Number(S.today.slice(8))} 日　${weekdayName(S.today)}`
 return `<div class="today-hub">
  ${intro?renderExamSlotsFormHtml('home'):`<section class="today-card">
   <div class="today-kicker">${icon('date',15)} ${date}${countdown?`<span>${esc(countdown)}</span>`:''}</div>
   <h1 tabindex="-1">${esc(title)}</h1><p class="today-reason">${esc(reason)}</p>
   <div class="today-cta-row">${actions}</div></section>`}
  <div class="dash-grid">
   <section id="practiceChart" class="dash-panel">${practiceChart()}</section>
   <section class="dash-panel dash-today">${todaySummary()}</section>
  </div>
  ${!l.paused&&importGuide?`<section class="dash-import"><span>导入自己的教材或讲义</span>${btn('导入教材','path:importNow','secondary')}${btn('晚点再导','path:importLater','link')}</section>`:''}
  ${needsSetup?'':subjectSummary()}
  ${l.paused||firstVisit?'':`<div class="today-prompts">
   ${needsSetup&&!intro?btn('确认科目','path:setup','prompt-pill'):''}
   <button type="button" class="prompt-pill" data-day="${recal.hasRoadmap?'rmPiAdjust':'rmPiBuild'}">${recal.hasRoadmap?'校准本月':'逐月规划'}</button>
   <button type="button" class="prompt-pill" data-starter="3">薄弱体检</button></div>`}
 </div>`
}

document.addEventListener('click',e=>{
 const range=e.target.closest('#practiceChart [data-range]')
 if(!range)return
 practiceRange=Number(range.dataset.range)
 const chart=$('#practiceChart')
 chart.innerHTML=practiceChart()
 chart.querySelector('[aria-pressed="true"]').focus({preventScroll:true})
})
function inspectPractice(e){
 const day=e.target.closest('.chart-day')
 if(!day)return
 const note=day.closest('#practiceChart').querySelector('.chart-note')
 const exiting=e.type==='focusout'||e.type==='pointerout'
 if(exiting&&day.contains(e.relatedTarget))return
 note.textContent=exiting?note.dataset.default:day.dataset.detail
}
for(const name of ['focusin','focusout','pointerover','pointerout'])document.addEventListener(name,inspectPractice)

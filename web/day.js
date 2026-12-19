let selectedDay='',calYear=0,calMonth=0,calView='month',dayDrafts={},kind='',sub=0,chapter=0,partId=0,paper='',scope='整卷',customTitle='',duration=30,editIndex=-1,working=false,pickerOpen=false
let rmEditing=false,rmForm=null,rmExamEdit=null
let wkEditing=false,wkForm=null,wkCheckEdit=null
let taskEditId=0,taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:'',note:''}

const TASK_ACTIONS={remind:'学习提醒',digest:'学习简报',export:'导出学习快照'}
const TASK_TARGETS={home:'首页',calendar:'日历与规划',quiz:'刷题与阅卷',brain:'互动专题',kb:'知识库'}
const TASK_REPEATS={daily:'每天',weekdays:'工作日',weekends:'周末',weekly:'指定星期',once:'仅一次'}
const TASK_PRESETS=[
 {title:'晨间考点简报',action:'digest',target:'home',time:'08:30',repeat:'daily',days:[],note:'查看今日到期 FSRS 考点与学习进度'},
 {title:'晚间安排明日计划',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[],note:'核对今天打卡，和 Pi 排好明天的学习安排'},
 {title:'周日导出学习快照',action:'export',target:'kb',time:'22:00',repeat:'weekly',days:[7],note:'每周自动导出 312 笔记与错题快照'}
]

const KIND_COLOR={'学习':'#4b74a6','背诵':'#3d8c78','做题':'#c6853c','休息':'#95a6ba'}
const WEEKDAYS=['日','一','二','三','四','五','六']

const isoOf=(y,m,d)=>y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')
const parseDay=iso=>new Date(iso+'T12:00:00')
const addDays=(iso,delta)=>{const dt=parseDay(iso);dt.setDate(dt.getDate()+delta);return isoOf(dt.getFullYear(),dt.getMonth()+1,dt.getDate())}
const diffDays=(from,to)=>Math.round((parseDay(to)-parseDay(from))/86400000)
const weekdayName=iso=>'周'+WEEKDAYS[parseDay(iso).getDay()]
const mondayOfDay=iso=>{const dt=parseDay(iso);return addDays(iso,-((dt.getDay()+6)%7))}
const relLabel=iso=>{
 const d=diffDays(S.today,iso)
 return d===0?'今天':d===1?'明天':d===-1?'昨天':d>1?d+' 天后':(-d)+' 天前'
}
function ensureDayInit(){
 if(!selectedDay)selectedDay=S.today
 if(!calYear){const [y,m]=selectedDay.split('-').map(Number);calYear=y;calMonth=m}
}
function planDate(){ensureDayInit();return selectedDay}
function viewedMonth(){ensureDayInit();return calYear+'-'+String(calMonth).padStart(2,'0')}
function viewedWeek(){ensureDayInit();return mondayOfDay(selectedDay)}
window.calViewedMonth=viewedMonth
window.calViewedWeek=viewedWeek
window.getCalView=()=>calView
window.setCalView=v=>{if(['month','week','day'].includes(v))calView=v}
const monthLastDate=ym=>{const [y,m]=ym.split('-').map(Number);return isoOf(y,m,new Date(y,m,0).getDate())}
const monthPlanOf=ym=>(S.calendar?.roadmap||{})[ym]||null
const weekPlanOf=wk=>(S.calendar?.weeklyRoadmap||{})[wk]||null

function savedPlan(day){
 const days=S.calendar.days||{}
 if(days[day])return days[day]
 if(day===S.today)return S.calendar.todayPlan||null
 if(day===S.calendar.tomorrow)return S.calendar.nextPlan||null
 return null
}
function daily(day=planDate()){
 return dayDrafts[day]??={plan:structuredClone(savedPlan(day)||{start:540,budget:120,items:[],version:0}),history:[],dirty:false,text:''}
}
function refreshDayDraft(day){
 const d=dayDrafts[day]
 if(d&&!d.dirty)d.plan=structuredClone(savedPlan(day)||{start:540,budget:120,items:[],version:0})
}
function effectivePlan(day){
 const draft=dayDrafts[day]
 if(draft?.dirty)return {...draft.plan,dirty:true}
 return savedPlan(day)
}
function syncSavedCache(day,saved){
 S.calendar.days??={}
 if(saved)S.calendar.days[day]=saved
 else delete S.calendar.days[day]
 if(day===S.today)S.calendar.todayPlan=saved
 if(day===S.calendar.tomorrow)S.calendar.nextPlan=saved
}

const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const topicName=t=>t.kind==='休息'?'休息':t.title?t.title+(t.part?' · '+t.part:''):(S.calendar.catalog[t.id]?.label||t.kind)+(t.part?' · '+t.part:'')
const shortSnippet=t=>{
 if(t.kind==='休息')return '休息'
 if(t.title)return t.title
 const c=S.calendar.catalog[t.id]
 if(!c)return t.kind
 if(c.paper)return c.label.replace(' 年 312 真题','真题').replace(' 年 考研真题','真题').replace('模拟卷 · 第 ','').replace(' 套','套')
 const slash=c.label.lastIndexOf(' / ')
 if(slash>=0)return c.label.slice(slash+3)
 const dot=c.label.indexOf(' · ')
 return dot>=0?c.label.slice(dot+3).replace(/^\d+\s*/,''):c.label
}
const act=(code,label,cls='',title='')=>'<button type="button" class="'+cls+'" data-day="'+code+'"'+(title?' title="'+esc(title)+'"':'')+'>'+label+'</button>'

function weekStrip(){
 const mon=mondayOfDay(S.today)
 const cells=[]
 for(let i=0;i<7;i++){
  const d=addDays(mon,i)
  const p=effectivePlan(d)
  const actv=S.calendar.activity?.[d]
  const total=p?.items?.length||0
  const done=total?p.items.filter(x=>x.done).length:0
  const full=total>0&&done===total
  const mins=total?p.items.reduce((a,x)=>a+x.min,0):0
  cells.push('<button type="button" data-day="jump:'+d+'" class="week-cell'+(d===S.today?' is-today':'')+(full?' is-done':'')+(total?' has-plan':'')+'">'+
   '<small>'+weekdayName(d)+'</small><b>'+Number(d.slice(8))+'</b>'+
   (total?'<em>'+(full?'✓ ':done+'/'+total+' · ')+mins+'m</em>':actv?'<em>练 '+(actv.quiz+(actv.exam||0)+(actv.extra||0)+actv.review)+'</em>':'<em>—</em>')+
   '</button>')
 }
 return '<div class="week-strip">'+cells.join('')+'</div>'
}

function dayContext(i){
 const day=planDate(),p=daily(day).plan,t=p.items[i]
 return {id:'arrange:'+day+':'+(t?t.kind+t.id+t.part:'all'),label:t?topicName(t):day+' 学习安排',body:[day+' '+weekdayName(day),clock(p.start)+' 开始，可用 '+p.budget+' 分钟',...(t?[t]:p.items).map(x=>[x.kind,topicName(x),x.min+' 分钟',x.done?'已完成':'未完成',x.goal].join(' '))].join('\n')}
}

// ---------- Notion-style Unified Calendar Header (Period Nav + 月/周/日 Switcher) ----------
function notionCalHeader(){
 ensureDayInit()
 const exam=S.desk?.prefs?.exam||''
 const examLeft=exam?diffDays(S.today,exam):null
 let title=''
 if(calView==='month')title=calYear+' 年 '+calMonth+' 月'
 else if(calView==='week'){
  const mon=viewedWeek(),sun=addDays(mon,6)
  title=Number(mon.slice(5,7))+' 月 '+Number(mon.slice(8))+' 日 – '+(mon.slice(5,7)===sun.slice(5,7)?'':Number(sun.slice(5,7))+' 月 ')+Number(sun.slice(8))+' 日'
 }else{
  title=Number(selectedDay.slice(5,7))+' 月 '+Number(selectedDay.slice(8))+' 日 · '+weekdayName(selectedDay)
 }
 return '<div class="ncal-bar">'+
  '<div class="ncal-nav">'+
   act('navPrev','‹','ncal-arrow','上一个'+(calView==='month'?'月':calView==='week'?'周':'天'))+
   '<h2>'+title+'</h2>'+
   act('navNext','›','ncal-arrow','下一个'+(calView==='month'?'月':calView==='week'?'周':'天'))+
   act('today','今天','ncal-today'+(selectedDay===S.today?' on':''),'回到今天')+
   (exam?act('pick:'+exam,'考日 '+(examLeft>=0?'剩 '+examLeft+' 天':'已过'),'ncal-exam-pill','跳转到考研日期'):'')+
  '</div>'+
  '<div class="seg-bar ncal-seg" role="tablist" aria-label="日历视图切换">'+
   act('cview:month','月',calView==='month'?'on':'','月视图与月度掌握规划')+
   act('cview:week','周',calView==='week'?'on':'','周视图与本周掌握规划')+
   act('cview:day','日',calView==='day'?'on':'','日视图与当日时间块')+
  '</div>'+
 '</div>'
}

// ---------- ① MONTH VIEW (Month Grid + Monthly Mastery Plan & Exams) ----------
function monthCalendar(){
 ensureDayInit()
 const first=new Date(calYear,calMonth-1,1)
 const daysInMonth=new Date(calYear,calMonth,0).getDate()
 const startPad=(first.getDay()+6)%7
 const totalCells=Math.ceil((startPad+daysInMonth)/7)*7
 const exam=S.desk?.prefs?.exam||''

 let plannedDays=0,fullDays=0,totalMin=0,doneItems=0,totalItems=0
 for(let d=1;d<=daysInMonth;d++){
  const iso=isoOf(calYear,calMonth,d),p=effectivePlan(iso)
  if(p?.items?.length){
   plannedDays++
   const dn=p.items.filter(x=>x.done).length
   doneItems+=dn;totalItems+=p.items.length
   if(dn===p.items.length)fullDays++
   totalMin+=p.items.reduce((a,x)=>a+x.min,0)
  }
 }

 const cells=[]
 for(let idx=0;idx<totalCells;idx++){
  const dt=new Date(calYear,calMonth-1,1-startPad+idx)
  const y=dt.getFullYear(),m=dt.getMonth()+1,dayNum=dt.getDate()
  const iso=isoOf(y,m,dayNum),inMonth=m===calMonth
  const p=effectivePlan(iso),items=p?.items||[]
  const done=items.filter(x=>x.done).length,full=items.length>0&&done===items.length
  const mins=items.reduce((a,x)=>a+x.min,0)
  const actv=S.calendar.activity?.[iso]
  const isToday=iso===S.today,isSel=iso===selectedDay,isExam=exam&&iso===exam
  const firstItem=items.find(x=>x.kind!=='休息')||items[0]
  const dayExams=S.calendar.monthExams?.[iso]||[]
  const mEx=dayExams.find(x=>x.type==='monthly'),sEx=dayExams.find(x=>x.type==='stage')

  cells.push('<button type="button" data-day="openDay:'+iso+'" class="cal-cell'+
   (inMonth?'':' is-other')+(isToday?' is-today':'')+(isSel?' is-selected':'')+(full?' is-done':'')+(isExam?' is-exam':'')+(dayExams.length?' has-milestone':'')+'" title="点击进入 '+iso+' 日视图">'+
   '<div class="cal-head"><span class="cal-num">'+dayNum+'</span>'+
   (admissionDates(iso).length?'<small class="is-alert">'+admissionDates(iso)[0].label+'</small>':'')+
   (isToday?'<i class="cal-badge today">今</i>':'')+
   (isExam?'<i class="cal-badge exam">考</i>':'')+
   (mEx?'<i class="cal-badge mexam'+(mEx.status==='done'?' done':'')+'">月考'+(mEx.status==='done'?'✓':'')+'</i>':'')+
   (sEx?'<i class="cal-badge sexam'+(sEx.status==='done'?' done':'')+'">阶段考'+(sEx.status==='done'?'✓':'')+'</i>':'')+
   (p?.dirty?'<i class="cal-badge draft">草稿</i>':full?'<i class="cal-badge ok">✓</i>':'')+
   '</div>'+
   (items.length
    ? '<div class="cal-bar">'+items.map(x=>'<i style="flex:'+x.min+';background:'+(KIND_COLOR[x.kind]||'#4b74a6')+'"></i>').join('')+'</div>'+
      '<span class="cal-snip">'+esc(shortSnippet(firstItem))+(items.length>1?' +'+ (items.length-1):'')+'</span>'+
      '<small class="cal-meta">'+(full?'全完成':done+'/'+items.length+'段')+' · '+mins+'m</small>'
    : ''
   )+((actv||dayReviews(iso).length)?'<small class="cal-act">'+(actv?'练 '+((actv.quiz||0)+(actv.exam||0)+(actv.extra||0)+actv.review):'')+(dayReviews(iso).length?' 待复 '+dayReviews(iso).length:'')+'</small>':'')+
   '</button>')
 }

 const hoursStr=totalMin>=60?(totalMin/60).toFixed(1)+' 小时':totalMin+' 分钟'
 const rmKeys=Object.keys(S.calendar.roadmap||{}).sort(),curYm=viewedMonth()
 const rmStrip=rmKeys.length?'<div class="rm-month-strip" aria-label="已规划月份快捷切换">'+rmKeys.map(ym=>{
  const mp=S.calendar.roadmap[ym]
  const doneT=mp.masteryTargets.filter(t=>t.done).length,totT=mp.masteryTargets.length
  const allDone=totT>0&&doneT===totT
  const shortLabel=(ym.slice(0,4)===String(calYear)?'':ym.slice(2,4)+'/')+Number(ym.slice(5))+'月'
  return '<button type="button" data-day="rmJump:'+ym+'" class="rm-mchip'+(ym===curYm?' on':'')+(allDone?' is-done':'')+'" title="'+esc(ym+' · '+mp.phase+'（'+doneT+'/'+totT+'）')+'">'+
   '<span>'+shortLabel+'</span>'+(mp.stageExam?'<i class="rm-dot stage" title="含个人阶段考"></i>':'')+
  '</button>'
 }).join('')+'</div>':''

 return notionCalHeader()+rmStrip+
 '<div class="cal-summary">'+
  '<span>本月已排 <b>'+plannedDays+'</b> 天</span>'+
  '<span>时长 <b>'+hoursStr+'</b></span>'+
  '<span>打卡 <b>'+doneItems+'/'+totalItems+'</b></span>'+
  '<span class="cal-legend"><i><b style="background:#4b74a6"></b>学习</i><i><b style="background:#3d8c78"></b>背诵</i><i><b style="background:#c6853c"></b>做题</i><i><b style="background:#95a6ba"></b>休息</i></span>'+
 '</div>'+
 '<div class="cal-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>'+
 '<div class="cal-grid">'+cells.join('')+'</div>'
}

function buildEmptyRmForm(ym){
 const existing=monthPlanOf(ym)
 if(existing){
  return {
   month:ym,phase:existing.phase||'基础构建',
   focusSubjects:(existing.focusSubjects||[]).join('、'),
   targets:existing.masteryTargets.map(t=>({id:t.id,subject:t.subject||'',outcome:t.outcome||'',criterion:t.criterion||'',done:!!t.done})),
   monthlyDate:existing.monthlyExam?.date||monthLastDate(ym),
   monthlyTitle:existing.monthlyExam?.title||(Number(ym.slice(5))+' 月月考'),
   monthlyScope:existing.monthlyExam?.scope||'',
   monthlyFormat:existing.monthlyExam?.format||'25 道易混选择 + 2 道 10 分辨析简答',
   hasStage:!!existing.stageExam,
   stageDate:existing.stageExam?.date||monthLastDate(ym),
   stageTitle:existing.stageExam?.title||'个人阶段验收考',
   stageScope:existing.stageExam?.scope||'',
   stageFormat:existing.stageExam?.format||'半套 312 真题结构限时模考',
   stageReason:existing.stageExam?.reason||''
  }
 }
 return {
  month:ym,phase:'基础构建',focusSubjects:'普通心理学、实验心理学',
  targets:[{id:'t1',subject:'普通心理学',outcome:'',criterion:'',done:false}],
  monthlyDate:monthLastDate(ym),monthlyTitle:Number(ym.slice(5))+' 月月考',
  monthlyScope:'本月核心概念易混辨析与实验/统计应用',monthlyFormat:'25 道易混选择 + 2 道 10 分辨析简答',
  hasStage:false,stageDate:monthLastDate(ym),stageTitle:'个人阶段验收考',stageScope:'',stageFormat:'贴合个人进度的 312 综合模拟卷',stageReason:''
 }
}

function renderTargetOutcomeHtml(t){
 const nodes=t.linkedNodes||[]
 let html=esc(t.outcome||'')
 if(nodes.length){
  html=html.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g,(_,nm)=>{
   const hit=nodes.find(n=>n.name===nm)
   if(!hit)return '[['+nm+']]'
   const cls=hit.wrongCount?'is-err':hit.status==='已通关'?'is-ok':'is-mid'
   const tag=hit.wrongCount?' · 错'+hit.wrongCount:hit.status==='已通关'?' ✓':''
   return `<button type="button" class="rm-link-pill ${cls}" data-do="read${hit.k}">${esc(hit.name)}${tag}</button>`
  })
 }
 return html+(t.allLinkedPassed&&!t.done?' <span class="rm-auto-ok">节点已全通</span>':'')
}

function monthMasterySection(){
 const ym=viewedMonth(),mp=monthPlanOf(ym)
 const recal=S.calendar.recalibration||{}
 const showRecal=ym===S.calendar.currentMonth&&recal.needsRecalibration
 const titleText=calMonth+' 月掌握规划'

 if(rmEditing){
  if(!rmForm||rmForm.month!==ym)rmForm=buildEmptyRmForm(ym)
  const f=rmForm
  return '<section class="rm-section" id="monthRoadmap">'+
   '<div class="rm-head"><div class="rm-head-l"><h3>'+titleText+'</h3><small>写「要掌握什么 + 怎么算掌握」</small></div><div class="rm-ops">'+act('rmToggleEdit','取消','link')+'</div></div>'+
   '<div class="rm-editor">'+
    '<div class="grid compact-grid">'+
     '<label>本月阶段<input id="rmPhase" value="'+esc(f.phase)+'" placeholder="基础构建 / 专题攻坚 / 真题突破"></label>'+
     '<label>主攻学科<input id="rmSubjects" value="'+esc(f.focusSubjects)+'" placeholder="普通心理学、实验心理学"></label>'+
    '</div>'+
    '<div class="rm-edit-sub"><b>本月要掌握什么</b>'+act('rmAddRow','+ 加一条','link')+'</div>'+
    f.targets.map((t,idx)=>'<div class="rm-edit-row">'+
     '<input data-rm-f="subject" data-rm-i="'+idx+'" value="'+esc(t.subject)+'" placeholder="学科">'+
     '<input data-rm-f="outcome" data-rm-i="'+idx+'" value="'+esc(t.outcome)+'" placeholder="掌握结果（例：能闭卷区分 d′ 与 β）">'+
     '<input data-rm-f="criterion" data-rm-i="'+idx+'" value="'+esc(t.criterion)+'" placeholder="验收标准（例：易混题 ≥80%）">'+
     (f.targets.length>1?act('rmDelRow:'+idx,'×','link'):'')+
    '</div>').join('')+
    '<div class="rm-edit-sub"><b>月考（每月验收）</b></div>'+
    '<div class="grid compact-grid">'+
     '<label>月考日期<input id="rmMDate" type="date" value="'+esc(f.monthlyDate)+'"></label>'+
     '<label>月考名称<input id="rmMTitle" value="'+esc(f.monthlyTitle)+'"></label>'+
     '<label>考察范围<input id="rmMScope" value="'+esc(f.monthlyScope)+'"></label>'+
     '<label>题型形式<input id="rmMFormat" value="'+esc(f.monthlyFormat)+'"></label>'+
    '</div>'+
    '<div class="rm-edit-sub"><label class="rm-check-inline"><input type="checkbox" id="rmHasStage" '+(f.hasStage?'checked':'')+'><b>本月加设个人阶段考</b><small>（按个人节奏决定）</small></label></div>'+
    (f.hasStage?'<div class="grid compact-grid">'+
     '<label>阶段考日期<input id="rmSDate" type="date" value="'+esc(f.stageDate)+'"></label>'+
     '<label>阶段考名称<input id="rmSTitle" value="'+esc(f.stageTitle)+'"></label>'+
     '<label>综合范围<input id="rmSScope" value="'+esc(f.stageScope)+'"></label>'+
     '<label>个人设定理由<input id="rmSReason" value="'+esc(f.stageReason)+'"></label>'+
    '</div>':'')+
    '<div class="row" style="margin-top:12px"><div>'+act('rmSaveEdit','保存月规划','primary')+' '+act('rmToggleEdit','取消','link')+'</div>'+(mp?act('rmDeleteMonth','清除本月','link'):'')+'</div>'+
   '</div>'+
  '</section>'
 }

 const recalBanner=showRecal
  ? '<div class="rm-recal-bar"><div class="rm-recal-copy"><b>新月校准</b><p>'+esc(recal.reason)+'</p></div><div class="rm-recal-ops">'+act('rmPiAdjust','AI 校准','primary')+act('rmConfirm','沿用','secondary')+'</div></div>'
  : ''

 if(!mp){
  return '<section class="rm-section is-empty" id="monthRoadmap">'+recalBanner+
   '<div class="rm-head"><div class="rm-head-l"><h3>'+titleText+'</h3></div>'+
   '<div class="rm-ops">'+act('rmPiBuild','AI 规划','primary')+act('rmToggleEdit','手动','secondary')+'</div></div>'+
  '</section>'
 }

 const doneT=mp.masteryTargets.filter(t=>t.done).length,totT=mp.masteryTargets.length
 const renderExamRow=(ex,type)=>{
  const isStage=type==='stage'
  const editingThis=rmExamEdit&&rmExamEdit.month===ym&&rmExamEdit.type===type
  return '<div class="rm-exam-row'+(ex.status==='done'?' is-done':'')+'">'+
   '<div class="rm-exam-main">'+
    '<div class="rm-exam-top">'+
     '<span class="rm-ex-badge '+(isStage?'stage':'monthly')+'">'+(isStage?'阶段考':'月考')+'</span>'+
     '<button type="button" class="link rm-ex-date" data-day="openDay:'+ex.date+'">'+ex.date+'</button>'+
     '<b>'+esc(ex.title)+'</b>'+
     '<span class="rm-ex-st '+(ex.status==='done'?'done':'')+'">'+(ex.status==='done'?'已完成':'待考')+'</span>'+
    '</div>'+
    '<p class="rm-ex-meta">'+esc(ex.scope)+' · '+esc(ex.format)+'</p>'+
    (isStage&&ex.reason?'<p class="rm-ex-reason">个人节点：'+esc(ex.reason)+'</p>':'')+
    (ex.scoreNote?'<p class="rm-ex-score">成绩记录：'+esc(ex.scoreNote)+'</p>':'')+
   '</div>'+
   '<div class="rm-exam-ops">'+
    act('rmPiExam:'+type,'AI 验收','secondary')+
    act('rmToggleExamForm:'+type,editingThis?'收起':'记分','link')+
   '</div>'+
   (editingThis?'<div class="rm-exam-form">'+
    '<input id="rmExNote" value="'+esc(rmExamEdit.scoreNote)+'" placeholder="记录得分与暴露出的薄弱点（用于下月校准）">'+
    '<div class="rm-exam-form-ops"><label class="rm-check-inline"><input type="checkbox" id="rmExDone" '+(rmExamEdit.status==='done'?'checked':'')+'>标记已完成</label>'+act('rmSaveExam','保存','primary')+'</div>'+
   '</div>':'')+
  '</div>'
 }

 return '<section class="rm-section" id="monthRoadmap">'+recalBanner+
  '<div class="rm-head">'+
   '<div class="rm-head-l">'+
    '<h3>'+titleText+'</h3>'+
    '<span class="rm-phase-pill">'+esc(mp.phase)+'</span>'+
    (mp.focusSubjects||[]).map(s=>'<span class="rm-subj-pill">'+esc(s)+'</span>').join('')+
    '<small class="rm-prog"><b>'+doneT+'/'+totT+'</b> 已掌握</small>'+
   '</div>'+
   '<div class="rm-ops">'+
    (showRecal?'':act('rmPiAdjust','AI 校准','secondary'))+
    act('rmToggleEdit','编辑','link')+
   '</div>'+
  '</div>'+
  (mp.calibrationNote?'<p class="rm-cal-note">校准记录（'+esc(mp.calibratedAt||'')+'）：'+esc(mp.calibrationNote)+'</p>':'')+
  '<div class="rm-targets">'+
   mp.masteryTargets.map(t=>'<div class="rm-target'+(t.done?' is-done':'')+'">'+
    '<button type="button" class="rm-chk'+(t.done?' on':'')+'" data-day="rmToggleTarget:'+ym+':'+esc(t.id)+'" aria-label="标记是否掌握">'+(t.done?'✓':'')+'</button>'+
    '<div class="rm-t-body">'+
     '<div class="rm-t-title">'+(t.subject?'<span class="rm-t-subj">'+esc(t.subject)+'</span>':'')+'<b>'+renderTargetOutcomeHtml(t)+'</b></div>'+
     '<small>验收：'+esc(t.criterion)+'</small>'+
    '</div>'+
   '</div>').join('')+
  '</div>'+
  '<div class="rm-exams">'+
   (mp.monthlyExam?renderExamRow(mp.monthlyExam,'monthly'):'')+
   (mp.stageExam?renderExamRow(mp.stageExam,'stage'):'<div class="rm-stage-empty"><span>本月未设阶段考（阶段考按你的个人节奏设置）</span>'+act('rmToggleEdit','按需加设','link')+'</div>')+
  '</div>'+
 '</section>'
}

// ---------- ② WEEK VIEW (Notion 7-Column Week Board + Weekly Mastery Plan) ----------
function buildEmptyWkForm(wk){
 const existing=weekPlanOf(wk)
 if(existing){
  return {
   week:wk,focus:existing.focus||'',
   targets:existing.masteryTargets.map(t=>({id:t.id,subject:t.subject||'',outcome:t.outcome||'',criterion:t.criterion||'',done:!!t.done})),
   checkDate:existing.weeklyCheck?.date||addDays(wk,6),
   checkScope:existing.weeklyCheck?.scope||''
  }
 }
 const mp=monthPlanOf(wk.slice(0,7))
 const firstSubj=mp?.focusSubjects?.[0]||'普通心理学'
 return {
  week:wk,focus:'',
  targets:[{id:'w1',subject:firstSubj,outcome:'',criterion:'',done:false}],
  checkDate:addDays(wk,6),checkScope:''
 }
}

function weekMasterySection(wk){
 const wp=weekPlanOf(wk),sun=addDays(wk,6)
 const rangeTxt=Number(wk.slice(5,7))+'/'+Number(wk.slice(8))+' – '+Number(sun.slice(5,7))+'/'+Number(sun.slice(8))
 if(wkEditing){
  if(!wkForm||wkForm.week!==wk)wkForm=buildEmptyWkForm(wk)
  const f=wkForm
  return '<section class="rm-section" id="weekRoadmap">'+
   '<div class="rm-head"><div class="rm-head-l"><h3>本周掌握规划（'+rangeTxt+'）</h3></div><div class="rm-ops">'+act('wkToggleEdit','取消','link')+'</div></div>'+
   '<div class="rm-editor">'+
    '<label class="ob-field" style="margin-top:0">本周主线<input id="wkFocus" value="'+esc(f.focus)+'" placeholder="一句话说清这周核心要啃下什么"></label>'+
    '<div class="rm-edit-sub"><b>本周掌握目标（掌握什么 + 验收标准）</b>'+act('wkAddRow','+ 加一条','link')+'</div>'+
    f.targets.map((t,idx)=>'<div class="rm-edit-row">'+
     '<input data-wk-f="subject" data-wk-i="'+idx+'" value="'+esc(t.subject)+'" placeholder="学科">'+
     '<input data-wk-f="outcome" data-wk-i="'+idx+'" value="'+esc(t.outcome)+'" placeholder="本周要掌握什么">'+
     '<input data-wk-f="criterion" data-wk-i="'+idx+'" value="'+esc(t.criterion)+'" placeholder="怎么算掌握">'+
     (f.targets.length>1?act('wkDelRow:'+idx,'×','link'):'')+
    '</div>').join('')+
    '<div class="grid compact-grid">'+
     '<label>周日小测日期<input id="wkCheckDate" type="date" value="'+esc(f.checkDate)+'"></label>'+
     '<label>小测范围（选填）<input id="wkCheckScope" value="'+esc(f.checkScope)+'" placeholder="验收本周最容易混的点"></label>'+
    '</div>'+
    '<div class="row" style="margin-top:12px"><div>'+act('wkSaveEdit','保存周规划','primary')+' '+act('wkToggleEdit','取消','link')+'</div>'+(wp?act('wkDelete','清除本周','link'):'')+'</div>'+
   '</div>'+
  '</section>'
 }
 if(!wp){
  const parentMp=monthPlanOf(wk.slice(0,7))
  return '<section class="rm-section is-empty" id="weekRoadmap">'+
   '<div class="rm-head"><div class="rm-head-l"><h3>本周规划（'+rangeTxt+'）</h3></div>'+
   '<div class="rm-ops">'+act('wkPiBuild','AI 拆解','primary')+act('wkToggleEdit','手动','secondary')+'</div></div>'+
  '</section>'
 }
 const doneT=wp.masteryTargets.filter(t=>t.done).length,totT=wp.masteryTargets.length
 const chk=wp.weeklyCheck
 return '<section class="rm-section" id="weekRoadmap">'+
  '<div class="rm-head"><div class="rm-head-l"><h3>本周规划</h3><span class="rm-phase-pill">'+esc(wp.focus)+'</span><small class="rm-prog"><b>'+doneT+'/'+totT+'</b></small></div>'+
  '<div class="rm-ops">'+act('wkPiBuild','AI 调整','secondary')+act('wkToggleEdit','编辑','link')+'</div></div>'+
  '<div class="rm-targets">'+
   wp.masteryTargets.map(t=>'<div class="rm-target'+(t.done?' is-done':'')+'">'+
    '<button type="button" class="rm-chk'+(t.done?' on':'')+'" data-day="wkToggleTarget:'+wk+':'+esc(t.id)+'" aria-label="标记周目标">'+(t.done?'✓':'')+'</button>'+
    '<div class="rm-t-body"><div class="rm-t-title">'+(t.subject?'<span class="rm-t-subj">'+esc(t.subject)+'</span>':'')+'<b>'+renderTargetOutcomeHtml(t)+'</b></div><small>验收：'+esc(t.criterion)+'</small></div>'+
   '</div>').join('')+
  '</div>'+
  (chk?'<div class="rm-exams"><div class="rm-exam-row'+(chk.status==='done'?' is-done':'')+'"><div class="rm-exam-main"><div class="rm-exam-top"><span class="rm-ex-badge monthly">周小测</span><button type="button" class="link rm-ex-date" data-day="openDay:'+chk.date+'">'+chk.date+'</button><b>'+esc(chk.title)+'</b><span class="rm-ex-st '+(chk.status==='done'?'done':'')+'">'+(chk.status==='done'?'已完成':'待测')+'</span></div><p class="rm-ex-meta">'+esc(chk.scope)+'</p>'+(chk.scoreNote?'<p class="rm-ex-score">记录：'+esc(chk.scoreNote)+'</p>':'')+'</div><div class="rm-exam-ops">'+act('wkPiCheck','AI 小测验收','secondary')+act('wkToggleCheck',chk.status==='done'?'改回待测':'标已完成','link')+'</div></div></div>':'')+
 '</section>'
}

function weekBoardView(){
 const wk=viewedWeek()
 const cols=[]
 for(let i=0;i<7;i++){
  const d=addDays(wk,i),p=effectivePlan(d),items=p?.items||[]
  const isToday=d===S.today,isSel=d===selectedDay
  const exams=S.calendar.monthExams?.[d]||[]
  const revCnt=dayReviews(d).length
  let curT=p?.start||540
  const blocks=items.map(t=>{
   const from=curT;curT+=t.min
   return '<button type="button" data-day="openDay:'+d+'" class="nw-evt'+(t.done?' is-done':'')+'" style="--ev-c:'+(KIND_COLOR[t.kind]||'#4b74a6')+'">'+
    '<small>'+clock(from)+' · '+t.min+'m</small>'+
    '<b>'+esc(shortSnippet(t))+'</b>'+
    (t.done?'<i>✓</i>':'')+
   '</button>'
  }).join('')
  cols.push('<div class="nw-col'+(isToday?' is-today':'')+(isSel?' is-sel':'')+'">'+
   '<button type="button" data-day="openDay:'+d+'" class="nw-col-head"><span>'+weekdayName(d)+'</span><b>'+Number(d.slice(8))+'</b>'+(isToday?'<i>今</i>':'')+'</button>'+
   '<div class="nw-col-body">'+
    exams.map(ex=>'<button type="button" data-day="openDay:'+d+'" class="nw-milestone '+(ex.type==='stage'?'stage':'monthly')+'">'+(ex.type==='stage'?'阶段考':'月考')+' · '+esc(ex.title)+'</button>').join('')+
    blocks+
    (revCnt?'<small class="nw-rev">待复测 '+revCnt+'</small>':'')+
   '</div>'+
   '<button type="button" data-day="addOnDay:'+d+'" class="nw-add" title="安排 '+d+' 时段">+ 排时段</button>'+
  '</div>')
 }
 return '<section class="panel cal-panel" id="monthCal" style="margin-top:0">'+notionCalHeader()+'<div class="nw-board">'+cols.join('')+'</div></section>'+
 weekMasterySection(wk)
}

// ---------- ③ DAY VIEW (Focused Day Time-Blocks + Linked Week/Month Targets & Reviews) ----------
function latestOtherDay(excludeDay){
 return Object.keys(S.calendar.days||{}).filter(d=>d!==excludeDay&&S.calendar.days[d]?.items?.length).sort().pop()||''
}
function dayReviews(day){return S.calendar.reviews[day]||[]}

function daySidePanel(day){
 const activity=S.calendar.log[day]||[],reviews=dayReviews(day)
 const dueCards=day===S.today?(S.learning?.dueKs||[]).slice(0,5).map(item).filter(Boolean):[]
 const activeReminders=(S.tasks?.items||[]).filter(t=>t.enabled)
 const wp=weekPlanOf(mondayOfDay(day)),mp=monthPlanOf(day.slice(0,7))

 const goalSource=wp?{label:'本周掌握目标',key:wp.week,op:'wkToggleTarget',list:wp.masteryTargets}:mp?{label:'本月掌握目标',key:mp.month,op:'rmToggleTarget',list:mp.masteryTargets}:null
 const goalBlock=goalSource?'<div class="cal-side-block"><h3><span>'+goalSource.label+'</span>'+act(wp?'cview:week':'cview:month','查看 →','link')+'</h3>'+
  goalSource.list.slice(0,4).map(t=>'<div class="cal-todo-row'+(t.done?' is-done':'')+'"><button type="button" class="rm-chk'+(t.done?' on':'')+'" data-day="'+goalSource.op+':'+goalSource.key+':'+esc(t.id)+'">'+(t.done?'✓':'')+'</button><div style="flex:1;min-width:0"><b>'+esc(t.outcome)+'</b></div></div>').join('')+
 '</div>':''

 const reviewBlock='<div class="cal-side-block"><h3><span>到期复习与复测</span><small>'+(reviews.length+dueCards.length)+' 项</small></h3>'+
  (reviews.length?reviews.map(([name,action])=>'<div class="cal-todo-row"><div><b>'+esc(name)+'</b><small>试卷/模拟复测</small></div>'+(action?btn('开始 →',action,'on'):'')+'</div>').join(''):'')+
  (dueCards.length?dueCards.map(t=>'<div class="cal-todo-row"><div><b>'+esc(t.name)+'</b><small>'+esc(t.subject)+' · 到期</small></div>'+btn('抽背 →','train'+t.k,'on')+'</div>').join(''):'')+
  (!reviews.length&&!dueCards.length?'<p class="muted" style="margin:0;font-size:13px">当天无积压复习。</p>':'')+
 '</div>'

 const logBlock='<div class="cal-side-block"><h3><span>当日练习足迹</span><small>'+activity.length+' 条</small></h3>'+
  (activity.length?'<div class="study-log">'+activity.map(x=>'<div class="fp-item"><span>'+esc(x)+'</span></div>').join('')+'</div>':'<p class="muted" style="margin:0;font-size:13px">做题或抽背后自动留痕。</p>')+
 '</div>'

 const remBlock='<div class="cal-side-block"><h3><span>定时提醒</span>'+act('openTasks','管理 →','link')+'</h3>'+
  (activeReminders.length?'<div class="cal-rem-chips">'+activeReminders.map(t=>'<button type="button" class="cal-rem-chip" data-day="openTasks">'+esc(t.time)+' '+esc(t.title)+'</button>').join('')+'</div>':'<p class="muted" style="margin:0;font-size:13px">暂无开启提醒。</p>')+
 '</div>'

 const deadlines=admissionDates(day).map(({r,label})=>'<div class="cal-todo-row"><b>'+label+' · '+esc(r.school+' '+r.program)+'</b><button class="link" data-adm="show" data-id="'+r.id+'">查看档案 →</button></div>').join('')
 return (deadlines?'<div class="cal-side-block"><h3>院校日程</h3>'+deadlines+'</div>':'')+goalBlock+reviewBlock+logBlock+remBlock
}

function targetId(){return kind==='休息'?'':kind==='做题'?paper:'c'+sub+'-'+(chapter+1)+(partId?'-'+partId:'')}
function picker(){
 const {outline,catalog,parts,local}=S.calendar
 if(!outline[sub])sub=0
 if(!outline[sub]?.chapters?.[chapter])chapter=0
 const c=outline[sub]?.chapters?.[chapter]||{name:'专题',page:1,sections:[]}
 let html='<div class="seg-bar" style="margin-bottom:10px">'+['学习','背诵','做题','休息'].map(t=>act('kind:'+t,t,kind===t?'on':'')).join('')+'</div>'
 if(!kind)return html+'<p class="muted" style="margin:0;font-size:13px">点选任务类型。</p>'
 if(kind==='做题')html+='<label>试卷<select id="paper"><option value="">选择试卷（或下方填自定义）</option>'+Object.entries(catalog).filter(([id,x])=>x.paper).map(([id,x])=>'<option value="'+id+'" '+(id===paper?'selected':'')+'>'+x.label+'</option>').join('')+'</select></label><label>题型<select id="scope">'+opts(parts,scope)+'</select></label>'
 else if(kind!=='休息')html+='<label>学科<select id="majorDay">'+opts(outline.map(x=>x.name),outline[sub].name)+'</select></label><label>章节<select id="chapter">'+outline[sub].chapters.map((x,j)=>'<option '+(chapter===j?'selected':'')+'>'+(j+1)+' · '+esc(x.name)+'</option>').join('')+'</select></label><label>范围<select id="partDay">'+['整章',...c.sections].map((x,i)=>'<option '+(partId===i?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'
 if(kind!=='休息')html+='<label>自定义内容（选填，填写后优先于目录）<input id="customSlotTitle" value="'+esc(customTitle)+'" placeholder="如 英语一阅读 2025 Text 1 / 肖1000题 / 自命题第三章"></label>'
 const target=!customTitle.trim()&&catalog[targetId()]
 return html+(target&&local.includes(target.doc)?'<small>本机已关联 PDF</small>':'')+row('<label style="font-size:13px">时长(分) <input id="durationDay" type="number" min="1" max="720" value="'+duration+'"></label><div>'+act('add',editIndex<0?'加入日程':'更新','primary')+' '+act('cancel','取消','link')+'</div>')
}

function timeline(){
 const day=planDate(),d=daily(day),p=d.plan
 let time=p.start
 const list=p.items.map((t,i)=>{
  const from=time;time+=t.min
  const c=S.calendar.catalog[t.id]
  return '<article class="slot '+(t.done?'checked':'')+'" data-daycard="'+i+'"><small>'+clock(from)+' – '+clock(time)+' · '+t.min+' 分钟</small><h3>'+t.kind+(c||t.title?' · '+esc(topicName(t)):'')+'</h3>'+(t.goal?'<p>'+esc(t.goal)+'</p>':'')+
  '<div class="slot-ops">'+(t.readingK!=null?act('start:'+i,'开始复测','on'):c?act('start:'+i,'开始 →','on'):'')+(c&&S.calendar.local.includes(c.doc)?act('open:'+i,c.paper?'开卷 ↗':'导图 P'+c.page+' ↗','link'):'')+
  act('finish:'+i,t.done?'撤销':'打卡',t.done?'':'on')+act('edit:'+i,'改')+(i?act('up:'+i,'↑'):'')+act('remove:'+i,'删','link')+'</div></article>'
 }).join('')
 const left=p.budget-time+p.start,hasSaved=!!savedPlan(day),doneCount=p.items.filter(x=>x.done).length
 const copyFrom=!p.items.length?latestOtherDay(day):''
 const dayExams=S.calendar.monthExams?.[day]||[]
 const examDayBanner=dayExams.length?'<div class="day-exam-callout">'+dayExams.map(ex=>'<div><span class="rm-ex-badge '+(ex.type==='stage'?'stage':'monthly')+'">'+(ex.type==='stage'?'阶段考':'月考')+'</span> <b>'+esc(ex.title)+'</b><small>'+esc(ex.scope)+'</small></div>'+act('rmPiExam:'+ex.type,'AI 主持验收','secondary')).join('')+'</div>':''
 return '<div class="cal-day-head"><h2>'+relLabel(day)+'安排<small>'+day+'</small></h2><small class="day-status'+(d.dirty?' dirty':'')+'">'+(d.dirty?'待保存':hasSaved?doneCount+'/'+p.items.length+' 段完成':'未排课')+'</small></div>'+
 examDayBanner+
 '<div class="cal-actions-row">'+
  act('togglePicker',pickerOpen?'收起':'+ 时段',pickerOpen?'on':'primary')+
  act('piPlanDay','AI 排课','secondary')+
  (copyFrom?act('copy:'+copyFrom,'复用 '+copyFrom.slice(5),'link'):'')+
 '</div>'+
 (pickerOpen?'<div id="picker" class="cal-picker-box">'+picker()+'</div>':'')+
 '<div class="cal-budget-row"><label>开始<input id="dayStart" type="time" value="'+clock(p.start)+'"></label><label>预算(分)<input id="dayBudget" type="number" min="5" max="1440" value="'+p.budget+'"></label><span>已排 <b>'+(time-p.start)+'</b> 分 · '+(left<0?'<em class="warn">超 '+(-left)+' 分</em>':'余 '+left+' 分')+'</span></div>'+
 '<div class="ribbon">'+p.items.map(t=>'<i style="flex:'+t.min+';background:'+(KIND_COLOR[t.kind]||'#4b74a6')+'"></i>').join('')+(left>0?'<i style="flex:'+left+'"></i>':'')+'</div>'+
 (list||'<p class="muted" style="padding:14px 0;margin:0;font-size:13.5px">暂无时段，点「+ 添加时段」或让「AI 排这一天」。</p>')+
 (d.dirty||hasSaved?'<div class="row" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--sw-line-soft)"><div>'+(d.dirty||p.items.length?act('save','保存日程','primary'):'')+(d.dirty?' '+act('reset','撤销','link'):'')+'</div>'+(hasSaved?act('clearDay','清空','link'):'')+'</div>':'')
}

function dayPage(){
 ensureDayInit()
 if(calView==='week')return weekBoardView()
 if(calView==='day'){
  return '<section class="panel cal-panel ncal-day-top" id="monthCal" style="margin-top:0">'+notionCalHeader()+'</section>'+
  '<div class="cal-hub-grid">'+
   panel('<div id="timeline">'+timeline()+'</div>')+
   panel('<div id="daySide">'+daySidePanel(planDate())+'</div>')+
  '</div>'
 }
 return '<section class="panel cal-panel" id="monthCal" style="margin-top:0">'+monthCalendar()+'</section>'+monthMasterySection()
}

// ---------- Scheduled Tasks Panel (inside Settings) ----------
function repeatLabel(t){
 if(t.repeat==='weekly')return '周'+(t.days||[]).map(n=>['','一','二','三','四','五','六','日'][n]).join('·')
 if(t.repeat==='once')return '单次 '+t.onceDay
 return TASK_REPEATS[t.repeat]||t.repeat
}
function tasksPage(){
 const tasks=S.tasks?.items||[],logs=S.tasks?.logs||[],unread=S.tasks?.unread||0
 if(!taskForm.onceDay)taskForm.onceDay=S.today
 const canNotify=typeof Notification!=='undefined'
 const notifBtn=canNotify&&Notification.permission!=='granted'?act('notifPerm','开启桌面通知','on'):canNotify?'<small class="muted">✓ 桌面通知已开启</small>':''
 return '<div class="task-quick panel">'+
  '<div class="row"><h3>常用定时与倒计时</h3>'+notifBtn+'</div>'+
  '<div class="task-presets">'+
   TASK_PRESETS.map((p,idx)=>act('tpreset:'+idx,'+ '+p.title+' ('+p.time+')','on')).join('')+
   act('tquick:25','25 分钟后提醒休息')+
   act('tquick:45','45 分钟后结束模拟')+
  '</div>'+
 '</div>'+
 '<div class="taskgrid">'+
  panel('<h3>'+(taskEditId?'编辑定时任务':'新建定时任务')+'</h3>'+
   '<label class="ob-field">任务名称<input id="tTitle" maxlength="60" placeholder="例如：每日晚间背诵 312 高频考点" value="'+esc(taskForm.title)+'"></label>'+
   '<div class="grid compact-grid">'+
    '<label>触发时间<input id="tTime" type="time" value="'+esc(taskForm.time)+'"></label>'+
    '<label>重复周期<select id="tRepeat">'+Object.entries(TASK_REPEATS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.repeat===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
   '</div>'+
   (taskForm.repeat==='weekly'?'<div class="week-pick"><small>星期：</small>'+[1,2,3,4,5,6,7].map(n=>act('tday:'+n,'周'+['','一','二','三','四','五','六','日'][n],taskForm.days.includes(n)?'on':'')).join('')+'</div>':'')+
   (taskForm.repeat==='once'?'<label class="ob-field">触发日期<input id="tOnceDay" type="date" value="'+esc(taskForm.onceDay||S.today)+'"></label>':'')+
   '<div class="grid compact-grid">'+
    '<label>执行动作<select id="tAction">'+Object.entries(TASK_ACTIONS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.action===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
    '<label>点击直达<select id="tTarget">'+Object.entries(TASK_TARGETS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.target===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
   '</div>'+
   '<label class="ob-field">备注（选填）<input id="tNote" maxlength="240" value="'+esc(taskForm.note)+'"></label>'+
   row(act('tsave',taskEditId?'保存修改':'添加定时','primary')+(taskEditId?act('tcancel','取消','link'):'')))+
  panel('<div class="row"><h3>已设定定时 <small>('+tasks.length+')</small></h3></div>'+
   (tasks.length?tasks.map(t=>'<div class="task-row'+(t.enabled?'':' is-off')+'">'+
    '<div class="task-main"><div class="task-time">'+esc(t.time)+'</div><div class="task-body"><div class="task-head"><b>'+esc(t.title)+'</b><span class="t-tag '+t.action+'">'+TASK_ACTIONS[t.action]+'</span><small>'+esc(repeatLabel(t))+'</small></div>'+(t.note?'<p>'+esc(t.note)+'</p>':'')+'</div></div>'+
    '<div class="task-ops">'+act('ttoggle:'+t.id,t.enabled?'已开启':'已暂停',t.enabled?'on':'')+act('trun:'+t.id,'执行')+act('tedit:'+t.id,'改')+act('tdel:'+t.id,'删','link')+'</div>'+
   '</div>').join(''):'<p class="muted" style="padding:14px 0">暂无定时任务。</p>')+
   '<div class="line"><div class="row"><h3>提醒记录 <small>('+logs.length+(unread?' · '+unread+' 未读':'')+')</small></h3><div>'+(unread?act('tack:0','全部已读','link'):'')+(logs.length?' '+act('tclearLogs','清空','link'):'')+'</div></div>'+
   (logs.length?logs.slice(0,12).map(l=>'<div class="log-item'+(l.read?'':' unread')+'"><div class="row"><b>'+esc(l.title)+'</b><small>'+esc(l.firedAt)+'</small></div><p>'+esc(l.summary)+'</p><div class="row"><small>'+TASK_ACTIONS[l.action]+'</small>'+act('tgo:'+l.id+':'+l.target,'前往 →','link')+'</div></div>').join(''):'<p class="muted">暂无触发记录。</p>')+'</div>')+
 '</div>'
}

function redraw(){
 if(view!==11)return
 const host=$('#page')
 if(host)host.innerHTML=dayPage()
 if($('#workSub'))$('#workSub').textContent='· '+({month:'月视图',week:'周视图',day:'日视图 · '+planDate()})[calView]
 window.renderHarnessWelcome?.()
}

document.addEventListener('input',e=>{
 const t=e.target
 if(t.id==='durationDay')duration=+t.value
 if(t.id==='customSlotTitle')customTitle=t.value
 if(t.id==='tTitle')taskForm.title=t.value
 if(t.id==='tTime')taskForm.time=t.value
 if(t.id==='tOnceDay')taskForm.onceDay=t.value
 if(t.id==='tNote')taskForm.note=t.value
 if(rmForm){
  if(t.id==='rmPhase')rmForm.phase=t.value
  if(t.id==='rmSubjects')rmForm.focusSubjects=t.value
  if(t.id==='rmMDate')rmForm.monthlyDate=t.value
  if(t.id==='rmMTitle')rmForm.monthlyTitle=t.value
  if(t.id==='rmMScope')rmForm.monthlyScope=t.value
  if(t.id==='rmMFormat')rmForm.monthlyFormat=t.value
  if(t.id==='rmSDate')rmForm.stageDate=t.value
  if(t.id==='rmSTitle')rmForm.stageTitle=t.value
  if(t.id==='rmSScope')rmForm.stageScope=t.value
  if(t.id==='rmSReason')rmForm.stageReason=t.value
  if(t.dataset.rmF&&rmForm.targets[+t.dataset.rmI])rmForm.targets[+t.dataset.rmI][t.dataset.rmF]=t.value
 }
 if(wkForm){
  if(t.id==='wkFocus')wkForm.focus=t.value
  if(t.id==='wkCheckDate')wkForm.checkDate=t.value
  if(t.id==='wkCheckScope')wkForm.checkScope=t.value
  if(t.dataset.wkF&&wkForm.targets[+t.dataset.wkI])wkForm.targets[+t.dataset.wkI][t.dataset.wkF]=t.value
 }
 if(rmExamEdit&&t.id==='rmExNote')rmExamEdit.scoreNote=t.value
})

document.addEventListener('change',e=>{
 const t=e.target
 if(t.id==='rmHasStage'&&rmForm){rmForm.hasStage=t.checked;return redraw()}
 if(t.id==='rmExDone'&&rmExamEdit){rmExamEdit.status=t.checked?'done':'planned';return}
 if(t.id==='tRepeat'){taskForm.repeat=t.value;return renderReminders()}
 if(t.id==='tAction'){taskForm.action=t.value;return}
 if(t.id==='tTarget'){taskForm.target=t.value;return}
 if(view!==11)return
 const d=daily()
 if(t.id==='majorDay'){sub=t.selectedIndex;chapter=partId=0}
 else if(t.id==='chapter'){chapter=t.selectedIndex;partId=0}
 else if(t.id==='partDay')partId=t.selectedIndex
 else if(t.id==='paper')paper=t.value
 else if(t.id==='scope')scope=t.value
 else if(t.id==='dayStart'||t.id==='dayBudget'){
  if(!t.value)return redraw()
  if(t.id==='dayStart'){let [h,m]=t.value.split(':').map(Number);d.plan.start=h*60+m}else d.plan.budget=+t.value
  d.dirty=true;return redraw()
 }else return
 if($('#picker'))$('#picker').innerHTML=picker()
})

document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-day]');if(!button)return
 if(working)return toast('请等本次操作完成')
 const raw=button.dataset.day
 const [action,n,m]=raw.split(':'),i=+n

 // Scheduled tasks
 if(action==='notifPerm'){
  if(typeof Notification==='undefined')return toast('当前浏览器不支持桌面通知')
  const perm=await Notification.requestPermission()
  toast(perm==='granted'?'已开启桌面通知':'未授予通知权限，仍会在应用内提醒')
  return renderReminders()
 }
 if(action==='tpreset'){const p=TASK_PRESETS[i];if(!p)return;S.tasks=await api('tasks',{op:'create',...p});window.updateBell?.();toast('已添加定时：'+p.title);return renderReminders()}
 if(action==='tquick'){
  const dt=new Date(Date.now()+i*60000),onceDay=isoOf(dt.getFullYear(),dt.getMonth()+1,dt.getDate()),hhmm=String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0')
  const title=i===25?'专注结束 · 起来休息':'45 分钟模拟限时提醒'
  S.tasks=await api('tasks',{op:'create',title,action:'remind',target:i===45?'quiz':'calendar',time:hhmm,repeat:'once',onceDay,note:i+' 分钟倒计时'})
  window.updateBell?.();toast('已设定 '+hhmm+' 提醒');return renderReminders()
 }
 if(action==='tday'){const idx=taskForm.days.indexOf(i);if(idx>=0)taskForm.days.splice(idx,1);else taskForm.days.push(i);taskForm.days.sort((a,b)=>a-b);return renderReminders()}
 if(action==='tsave'){
  const op=taskEditId?'update':'create'
  S.tasks=await api('tasks',{op,id:taskEditId,...taskForm});taskEditId=0
  taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:S.today,note:''}
  window.updateBell?.();toast(op==='update'?'定时已更新':'定时已添加');return renderReminders()
 }
 if(action==='tcancel'){taskEditId=0;taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:S.today,note:''};return renderReminders()}
 if(action==='ttoggle'){S.tasks=await api('tasks',{op:'toggle',id:i});window.updateBell?.();return renderReminders()}
 if(action==='tdel'){S.tasks=await api('tasks',{op:'delete',id:i});if(taskEditId===i)taskEditId=0;window.updateBell?.();toast('已删除定时');return renderReminders()}
 if(action==='tedit'){const found=(S.tasks?.items||[]).find(x=>x.id===i);if(!found)return;taskEditId=found.id;taskForm={title:found.title,action:found.action,target:found.target,time:found.time,repeat:found.repeat,days:[...(found.days||[1,3,5])],onceDay:found.onceDay||S.today,note:found.note||''};return renderReminders()}
 if(action==='trun'){const res=await api('tasks',{op:'run',id:i});S.tasks=res;window.updateBell?.();if(res.log)window.showAlarmBanner?.(res.log);return renderReminders()}
 if(action==='tack'){S.tasks=await api('tasks',{op:'ack',id:i||undefined});window.updateBell?.();return renderReminders()}
 if(action==='tclearLogs'){S.tasks=await api('tasks',{op:'clearLogs'});window.updateBell?.();return renderReminders()}
 if(action==='tgo'){S.tasks=await api('tasks',{op:'ack',id:i});window.updateBell?.();preferences.close();return window.jumpTaskTarget?.(m)}

 // Notion 3-view navigation
 if(action==='cview'){
  calView=n;rmEditing=false;wkEditing=false;rmExamEdit=null
  return redraw()
 }
 if(action==='navPrev'||action==='navNext'){
  ensureDayInit()
  const dir=action==='navNext'?1:-1
  if(calView==='month'){
   calMonth+=dir
   if(calMonth<1){calMonth=12;calYear--}
   if(calMonth>12){calMonth=1;calYear++}
  }else if(calView==='week'){
   selectedDay=addDays(selectedDay,dir*7)
   const [y,mo]=selectedDay.split('-').map(Number);calYear=y;calMonth=mo
  }else{
   selectedDay=addDays(selectedDay,dir)
   const [y,mo]=selectedDay.split('-').map(Number);calYear=y;calMonth=mo
  }
  rmEditing=false;wkEditing=false;rmExamEdit=null
  return redraw()
 }
 if(action==='today'||action==='next'||action==='pick'||action==='jump'||action==='openDay'||action==='addOnDay'){
  const target=action==='today'?S.today:action==='next'?S.calendar.tomorrow:n
  selectedDay=target
  const [y,mo]=target.split('-').map(Number);calYear=y;calMonth=mo
  kind='';editIndex=-1
  if(action==='jump'||action==='openDay'||action==='addOnDay')calView='day'
  if(action==='addOnDay'){pickerOpen=true;kind='学习'}
  if(view!==11)return render(11)
  return redraw()
 }

 // Monthly roadmap actions
 if(action==='rmJump'){
  const [y,mo]=n.split('-').map(Number)
  calYear=y;calMonth=mo;rmEditing=false;rmExamEdit=null
  selectedDay=n===S.today.slice(0,7)?S.today:(n+'-01')
  return redraw()
 }
 if(action==='rmToggleEdit'){rmEditing=!rmEditing;rmForm=rmEditing?buildEmptyRmForm(viewedMonth()):null;rmExamEdit=null;return redraw()}
 if(action==='rmAddRow'&&rmForm){rmForm.targets.push({id:'t'+(Date.now()%10000),subject:'',outcome:'',criterion:'',done:false});return redraw()}
 if(action==='rmDelRow'&&rmForm){if(rmForm.targets.length>1)rmForm.targets.splice(i,1);return redraw()}
 if(action==='rmSaveEdit'&&rmForm){
  const f=rmForm,targets=f.targets.filter(t=>t.outcome.trim())
  if(!targets.length)return toast('请至少填写一条「要掌握什么」的目标')
  working=true
  try{
   await api('calendar',{op:'saveMonth',plan:{
    month:f.month,phase:f.phase.trim()||'阶段推进',
    focusSubjects:f.focusSubjects.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean),
    masteryTargets:targets,
    monthlyExam:{date:f.monthlyDate,title:f.monthlyTitle,scope:f.monthlyScope,format:f.monthlyFormat},
    stageExam:f.hasStage?{date:f.stageDate,title:f.stageTitle,scope:f.stageScope,format:f.stageFormat,reason:f.stageReason}:null
   }})
   S=await api('state');kitCache=null;rmEditing=false;rmForm=null;toast(f.month+' 月规划已保存')
  }finally{working=false;redraw()}
  return
 }
 if(action==='rmDeleteMonth'){
  working=true
  try{await api('calendar',{op:'deleteMonth',month:viewedMonth()});S=await api('state');kitCache=null;rmEditing=false;rmForm=null;toast('已清除本月规划')}
  finally{working=false;redraw()}
  return
 }
 if(action==='rmToggleTarget'){
  working=true
  try{await api('calendar',{op:'toggleTarget',month:n,targetId:m});S=await api('state');kitCache=null}
  finally{working=false;redraw()}
  return
 }
 if(action==='rmConfirm'){
  working=true
  try{await api('calendar',{op:'confirmCalibration',month:viewedMonth(),note:'新月核对后沿用当前掌握目标'});S=await api('state');kitCache=null;toast('已确认本月目标')}
  finally{working=false;redraw()}
  return
 }
 if(action==='rmToggleExamForm'){
  const ym=viewedMonth(),mp=monthPlanOf(ym),ex=n==='stage'?mp?.stageExam:mp?.monthlyExam
  if(!ex)return
  if(rmExamEdit&&rmExamEdit.month===ym&&rmExamEdit.type===n)rmExamEdit=null
  else rmExamEdit={month:ym,type:n,status:'done',scoreNote:ex.scoreNote||''}
  return redraw()
 }
 if(action==='rmSaveExam'&&rmExamEdit){
  working=true
  try{await api('calendar',{op:'recordExamResult',month:rmExamEdit.month,examType:rmExamEdit.type,status:rmExamEdit.status,scoreNote:rmExamEdit.scoreNote});S=await api('state');kitCache=null;rmExamEdit=null;toast('成绩已记录')}
  finally{working=false;redraw()}
  return
 }
 if(action==='rmPiBuild'){
  const exam=S.desk?.prefs?.exam||'',exLabel=S.examProfile?.examName||'明年考研'
  window.openPiContext?.({id:'roadmap:build',label:'规划到考前逐月掌握目标',draft:'请帮我制定从本月（'+S.calendar.currentMonth+'）到'+(exam?('考日 '+exam):exLabel)+'的逐月掌握规划并写入日历：每月必须落到「掌握什么 + 怎么算掌握」（不要写看书刷题流水账）；每月设一次月考；阶段考按我的个人底子和节奏设在关键节点。'})
  return
 }
 if(action==='rmPiAdjust'){
  const ym=viewedMonth()
  window.openPiContext?.({id:'roadmap:adjust:'+ym,label:'按现状校准 '+ym,draft:'请先读取我的学习状况、错题与上月完成度，按现状重新校准 '+ym+'（及后续受影响月份）的掌握目标、月考和个人阶段考，并写入日历。'})
  return
 }
 if(action==='rmPiExam'){
  const ym=viewedMonth(),mp=monthPlanOf(ym),ex=n==='stage'?mp?.stageExam:mp?.monthlyExam
  if(!ex)return
  window.openPiContext?.({id:'roadmap:exam:'+ym+':'+n,label:ex.title,draft:'现在开始「'+ex.title+'」（'+ex.date+'，范围：'+ex.scope+'）。请先出第一组检验题（不泄底），我作答后按 312 规则踩点打分，最后把成绩与薄弱点记回日历。'})
  return
 }

 // Weekly roadmap actions
 if(action==='wkToggleEdit'){wkEditing=!wkEditing;wkForm=wkEditing?buildEmptyWkForm(viewedWeek()):null;return redraw()}
 if(action==='wkAddRow'&&wkForm){wkForm.targets.push({id:'w'+(Date.now()%10000),subject:'',outcome:'',criterion:'',done:false});return redraw()}
 if(action==='wkDelRow'&&wkForm){if(wkForm.targets.length>1)wkForm.targets.splice(i,1);return redraw()}
 if(action==='wkSaveEdit'&&wkForm){
  const f=wkForm,targets=f.targets.filter(t=>t.outcome.trim())
  if(!targets.length)return toast('请至少填写一条本周掌握目标')
  working=true
  try{
   await api('calendar',{op:'saveWeek',plan:{
    week:f.week,focus:f.focus.trim(),masteryTargets:targets,
    weeklyCheck:f.checkScope.trim()?{date:f.checkDate,title:'本周掌握小测',scope:f.checkScope.trim()}:null
   }})
   S=await api('state');kitCache=null;wkEditing=false;wkForm=null;toast('本周掌握规划已保存')
  }finally{working=false;redraw()}
  return
 }
 if(action==='wkDelete'){
  working=true
  try{await api('calendar',{op:'deleteWeek',week:viewedWeek()});S=await api('state');kitCache=null;wkEditing=false;wkForm=null;toast('已清除本周规划')}
  finally{working=false;redraw()}
  return
 }
 if(action==='wkToggleTarget'){
  working=true
  try{await api('calendar',{op:'toggleWeekTarget',week:n,targetId:m});S=await api('state');kitCache=null}
  finally{working=false;redraw()}
  return
 }
 if(action==='wkToggleCheck'){
  const wk=viewedWeek(),wp=weekPlanOf(wk)
  if(!wp?.weeklyCheck)return
  working=true
  try{await api('calendar',{op:'recordWeekCheck',week:wk,status:wp.weeklyCheck.status==='done'?'planned':'done'});S=await api('state');kitCache=null}
  finally{working=false;redraw()}
  return
 }
 if(action==='wkPiBuild'){
  const wk=viewedWeek()
  window.openPiContext?.({id:'week:build:'+wk,label:'拆解本周掌握规划',draft:'请承接本月未完成的掌握目标与我近期的错题/到期考点，帮我制定 '+wk+' 这一周的掌握规划（落到「掌握什么 + 怎么算掌握」并配一次周日小测），调用 save_weekly_plan 直接写入日历周视图。'})
  return
 }
 if(action==='wkPiCheck'){
  const wk=viewedWeek(),wp=weekPlanOf(wk)
  if(!wp)return
  window.openPiContext?.({id:'week:check:'+wk,label:'本周掌握小测',draft:'现在进行 '+wk+' 本周掌握小测（范围：'+(wp.weeklyCheck?.scope||wp.focus)+'）。请围绕本周掌握目标出 3 道易混辨析检验题（不泄底），等我作答后讲评。'})
  return
 }

 // Day view slot actions
 const day=planDate(),d=daily(day),p=d.plan
 if(action==='copy'){
  const src=savedPlan(n);if(!src?.items?.length)return
  d.plan={start:src.start,budget:src.budget,items:src.items.map(x=>({...x,done:false})),version:d.plan.version||0}
  d.dirty=true;toast('已复用 '+n+' 的时段，确认后保存');return redraw()
 }
 if(action==='openTasks')return showSettings('tasks')
 if(action==='togglePicker'){pickerOpen=!pickerOpen;if(pickerOpen&&!kind)kind='学习';return redraw()}
 if(action==='piPlanDay'){
  const wp=weekPlanOf(mondayOfDay(day)),mp=monthPlanOf(day.slice(0,7))
  const pending=(wp?.masteryTargets||mp?.masteryTargets||[]).filter(t=>!t.done).slice(0,2).map(t=>t.outcome).join('；')
  const goalHint=pending?'请紧扣待攻克目标（'+pending+'），':''
  window.openPiContext?.({id:'plan:'+day,label:'排 '+day+' 日程',draft:goalHint+'结合我的到期考点与薄弱科，帮我在 '+day+'（'+weekdayName(day)+'）从 '+clock(p.start)+' 开始，按 '+p.budget+' 分钟预算排一份 312 日程并写入日历。'})
  return
 }
 if(action==='select'){sub=i;chapter=+m;partId=0;kind='学习';editIndex=-1;pickerOpen=true;calView='day';redraw();return}
 if(action==='kind'){kind=n;pickerOpen=true;duration=kind==='休息'?10:kind==='背诵'?20:kind==='做题'?60:30;return redraw()}
 if(action==='start')return launchSlot(p.items[i],day)
 if(action==='open')return api('calendar',{op:'open',id:p.items[i].id})
 if(action==='clearDay'){
  working=true
  try{await api('calendar',{op:'clear',day,version:savedPlan(day)?.version||0});syncSavedCache(day,null);delete dayDrafts[day];S=await api('state');kitCache=null;toast('已清空 '+day)}
  finally{working=false;redraw()}
  return
 }
 if(action==='save'){
  working=true
  try{
   const saved=await api('calendar',{op:'save',day,version:p.version||0,plan:p})
   syncSavedCache(day,saved);d.plan=structuredClone(saved);d.dirty=false
   S=await api('state');kitCache=null;toast(day+' 日程已保存')
  }finally{working=false;redraw()}
  return
 }
 if(action==='reset'){delete dayDrafts[day];return redraw()}
 if(action==='edit'){
  const t=p.items[i];editIndex=i;kind=t.kind;duration=t.min;customTitle=t.title||'';pickerOpen=true
  if(t.id){
   if(kind==='做题'){paper=t.id;scope=t.part}
   else if(kind!=='休息'){const a=t.id.slice(1).split('-').map(Number);sub=a[0]||0;chapter=(a[1]||1)-1;partId=a[2]||0}
  }
  return redraw()
 }
 if(action==='cancel'){pickerOpen=false;editIndex=-1;customTitle='';return redraw()}
 if(action==='add'){
  const ct=customTitle.trim()
  if(!kind||(kind!=='休息'&&!ct&&!targetId()))return toast('请选择具体内容或填写自定义标题')
  if(!Number.isInteger(duration)||duration<1||duration>720)return toast('请检查时长')
  const t={id:ct?'':targetId(),title:kind==='休息'?'':ct,kind,part:kind==='做题'?scope:'',min:duration,goal:({学习:'能用自己的话解释并举反例',背诵:'合书复述并核对易混点',做题:'限时作答并归因错题'})[kind]||'',done:false}
  const old=p.items[editIndex]
  if(old?.readingK!=null&&kind==='做题'&&ct===old.title){t.readingK=old.readingK;t.goal=old.goal}
  if(editIndex<0)p.items.push(t);else p.items[editIndex]=t
  pickerOpen=false;d.dirty=true;editIndex=-1;customTitle='';return redraw()
 }
 if(action==='up'){[p.items[i-1],p.items[i]]=[p.items[i],p.items[i-1]];d.dirty=true;return redraw()}
 if(action==='remove'){p.items.splice(i,1);d.dirty=true;return redraw()}
 if(action==='finish'){p.items[i].done=!p.items[i].done;d.dirty=true;return redraw()}
})

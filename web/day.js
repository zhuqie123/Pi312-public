let selectedDay='',calYear=0,calMonth=0,dayDrafts={},kind='',sub=0,chapter=0,partId=0,paper='',scope='整卷',duration=30,editIndex=-1,working=false
let taskEditId=0,taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:'',note:''}

const TASK_ACTIONS={remind:'学习提醒',digest:'学习简报',export:'导出学习快照'}
const TASK_TARGETS={home:'今日自习',calendar:'学习日历',quiz:'刷题巩固',brain:'3D 脑模型',kb:'知识库'}
const TASK_REPEATS={daily:'每天',weekdays:'工作日',weekends:'周末',weekly:'指定星期',once:'仅一次'}
const TASK_PRESETS=[
 {title:'晨间考点简报',action:'digest',target:'home',time:'08:30',repeat:'daily',days:[],note:'查看今日到期 FSRS 考点与学习进度'},
 {title:'晚间安排明日计划',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[],note:'核对今天打卡，和 Pi 排好明天的学习安排'},
 {title:'周日导出学习快照',action:'export',target:'kb',time:'22:00',repeat:'weekly',days:[7],note:'每周自动导出 312 笔记与错题快照'}
]

const KIND_COLOR={'学习':'#8465d9','背诵':'#2e998a','做题':'#dc8456','休息':'#a5a9bb'}
const WEEKDAYS=['日','一','二','三','四','五','六']

const isoOf=(y,m,d)=>y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')
const parseDay=iso=>new Date(iso+'T12:00:00')
const addDays=(iso,delta)=>{const dt=parseDay(iso);dt.setDate(dt.getDate()+delta);return isoOf(dt.getFullYear(),dt.getMonth()+1,dt.getDate())}
const diffDays=(from,to)=>Math.round((parseDay(to)-parseDay(from))/86400000)
const weekdayName=iso=>'周'+WEEKDAYS[parseDay(iso).getDay()]
const relLabel=iso=>{
 const d=diffDays(S.today,iso)
 return d===0?'今天':d===1?'明天':d===-1?'昨天':d>1?d+' 天后':(-d)+' 天前'
}
function ensureDayInit(){
 if(!selectedDay)selectedDay=S.today
 if(!calYear){const [y,m]=selectedDay.split('-').map(Number);calYear=y;calMonth=m}
}
function planDate(){ensureDayInit();return selectedDay}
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
const topicName=t=>t.kind==='休息'?'休息':S.calendar.catalog[t.id].label+(t.part?' · '+t.part:'')
const shortSnippet=t=>{
 if(t.kind==='休息')return '休息'
 const c=S.calendar.catalog[t.id]
 if(!c)return t.kind
 if(c.paper)return c.label.replace(' 年 312 真题','真题').replace('模拟卷 · 第 ','').replace(' 套','套')
 const slash=c.label.lastIndexOf(' / ')
 if(slash>=0)return c.label.slice(slash+3)
 const dot=c.label.indexOf(' · ')
 return dot>=0?c.label.slice(dot+3).replace(/^\d+\s*/,''):c.label
}
const act=(code,label,cls='')=>'<button type="button" class="'+cls+'" data-day="'+code+'">'+label+'</button>'

function weekStrip(){
 const dt=parseDay(S.today)
 const monOffset=(dt.getDay()+6)%7
 const mon=addDays(S.today,-monOffset)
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

function dayBanner(){
 const a=savedPlan(S.today),b=savedPlan(S.calendar.tomorrow)
 const totalDays=Object.keys(S.calendar.days||{}).length
 return '<section class="dayBanner">'+
  row('<div><small>学习安排与日历　/　已记录 '+totalDays+' 天</small><h2>'+(a?'今日 '+a.items.filter(t=>t.done).length+'/'+a.items.length+' 段 · '+(b?'明日 '+b.items.length+' 段':'明日待安排'):b?'明天已安排 '+b.items.length+' 段学习':'打开日历，安排每日学习')+'</h2></div>'+
   '<div class="row">'+act('today','今日安排',a?'on':'')+act('next',b?'查看明日':'安排明天 '+icon('arrow'),'primary')+'</div>')+
  (b?'<p>明日：'+b.items.map(t=>esc(topicName(t))).join('　→　')+'</p>':'<small>在月视图日历中记录每一天的学习、背诵、做题与打卡进度。</small>')+
  weekStrip()+
 '</section>'
}

function dayContext(i){
 const day=planDate(),p=daily(day).plan,t=p.items[i]
 return {id:'arrange:'+day+':'+(t?t.kind+t.id+t.part:'all'),label:t?topicName(t):day+' 学习安排',body:[day+' '+weekdayName(day),clock(p.start)+' 开始，可用 '+p.budget+' 分钟',...(t?[t]:p.items).map(x=>[x.kind,topicName(x),x.min+' 分钟',x.done?'已完成':'未完成',x.goal].join(' '))].join('\n')}
}

function monthCalendar(){
 ensureDayInit()
 const first=new Date(calYear,calMonth-1,1)
 const daysInMonth=new Date(calYear,calMonth,0).getDate()
 const startPad=(first.getDay()+6)%7 // Monday=0 .. Sunday=6
 const totalCells=Math.ceil((startPad+daysInMonth)/7)*7
 const exam=S.desk?.prefs?.exam||''
 const examLeft=exam?diffDays(S.today,exam):null

 // Monthly aggregate stats
 let plannedDays=0,fullDays=0,totalMin=0,doneItems=0,totalItems=0
 for(let d=1;d<=daysInMonth;d++){
  const iso=isoOf(calYear,calMonth,d)
  const p=effectivePlan(iso)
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
  const iso=isoOf(y,m,dayNum)
  const inMonth=m===calMonth
  const p=effectivePlan(iso)
  const items=p?.items||[]
  const done=items.filter(x=>x.done).length
  const full=items.length>0&&done===items.length
  const mins=items.reduce((a,x)=>a+x.min,0)
  const actv=S.calendar.activity?.[iso]
  const isToday=iso===S.today,isSel=iso===selectedDay,isExam=exam&&iso===exam
  const firstItem=items.find(x=>x.kind!=='休息')||items[0]

  cells.push('<button type="button" data-day="pick:'+iso+'" class="cal-cell'+
   (inMonth?'':' is-other')+(isToday?' is-today':'')+(isSel?' is-selected':'')+(full?' is-done':'')+(isExam?' is-exam':'')+'">'+
   '<div class="cal-head"><span class="cal-num">'+dayNum+'</span>'+
   (isToday?'<i class="cal-badge today">今</i>':'')+
   (isExam?'<i class="cal-badge exam">考</i>':'')+
   (p?.dirty?'<i class="cal-badge draft">草稿</i>':full?'<i class="cal-badge ok">✓</i>':'')+
   '</div>'+
   (items.length
    ? '<div class="cal-bar">'+items.map(x=>'<i style="flex:'+x.min+';background:'+(KIND_COLOR[x.kind]||'#8465d9')+'"></i>').join('')+'</div>'+
      '<span class="cal-snip">'+esc(shortSnippet(firstItem))+(items.length>1?' +'+ (items.length-1):'')+'</span>'+
      '<small class="cal-meta">'+(full?'全完成':done+'/'+items.length+'段')+' · '+mins+'m</small>'
    : ''
   )+((actv||dayReviews(iso).length)?'<small class="cal-act">'+(actv?'练 '+((actv.quiz||0)+(actv.exam||0)+(actv.extra||0)+actv.review):'')+(dayReviews(iso).length?' 待复 '+dayReviews(iso).length:'')+'</small>':'')+
   '</button>')
 }

 const hoursStr=totalMin>=60?(totalMin/60).toFixed(1)+' 小时':totalMin+' 分钟'
 return '<div class="cal-top">'+
  '<div class="cal-nav">'+act('mprev','‹')+'<h2>'+calYear+' 年 '+calMonth+' 月</h2>'+act('mnext','›')+'</div>'+
  '<div class="cal-quick">'+
   act('today','今天',selectedDay===S.today?'on':'')+
   act('next','明天',selectedDay===S.calendar.tomorrow?'on':'')+
   (exam?act('pick:'+exam,'考日 '+(examLeft>=0?'剩 '+examLeft+' 天':'已过'),selectedDay===exam?'on':'link'):'')+
  '</div>'+
 '</div>'+
 '<div class="cal-summary">'+
  '<span>本月已排 <b>'+plannedDays+'</b> 天</span>'+
  '<span>计划时长 <b>'+hoursStr+'</b></span>'+
  '<span>打卡进度 <b>'+doneItems+' / '+totalItems+'</b> 段</span>'+
  '<span>全完成 <b>'+fullDays+'</b> 天</span>'+
  '<span class="cal-legend"><i><b style="background:#8465d9"></b>学习</i><i><b style="background:#2e998a"></b>背诵</i><i><b style="background:#dc8456"></b>做题</i><i><b style="background:#a5a9bb"></b>休息</i></span>'+
 '</div>'+
 '<div class="cal-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>'+
 '<div class="cal-grid">'+cells.join('')+'</div>'
}

function latestOtherDay(excludeDay){
 return Object.keys(S.calendar.days||{}).filter(d=>d!==excludeDay&&S.calendar.days[d]?.items?.length).sort().pop()||''
}

function dayReviews(day){return S.calendar.reviews[day]||[]}
function dayActivitySection(day){
 const activity=S.calendar.log[day]||[], reviews=dayReviews(day)
 const studied=(savedPlan(day)?.items||[]).filter(t=>t.done&&t.kind!=='休息').map(topicName)
 const a=S.calendar.activity[day]
 return '<div class="day-footprint"><h3>'+day+' · 学习记录</h3>'+
 (studied.length?'<p>已完成　'+esc(studied.join('、'))+'</p>':'')+
 (activity.length?'<details open><summary>已记录 '+activity.length+' 次练习与复习</summary><div class="study-log">'+activity.map(x=>'<div>'+esc(x)+'</div>').join('')+'</div></details>':'<small>还没有作答记录</small>')+
 (reviews.length?'<h3>待复习</h3>'+reviews.map(([name,action])=>row('<span>'+esc(name)+'</span>'+(action?btn('开始',action,'link'):''))).join(''):'')+'</div>'
}

function dayPage(){
 ensureDayInit()

 const head=title('学习日历','点选日期，查看当天的安排、练习记录和待复习内容。')
 return head+
 '<section class="panel cal-panel" id="monthCal">'+monthCalendar()+'</section>'+
 '<div class="daygrid">'+
  panel('<h3>为 '+planDate()+' 安排任务</h3><div id="picker">'+picker()+'</div><div class="line"><h3>让 Pi 帮你排这一天</h3><div id="daychat">'+messages()+'</div><textarea id="askDay" maxlength="1500" placeholder="例如：上午两小时，先学信号检测论，剩下时间做 2025 真题单选。">'+esc(daily().text)+'</textarea>'+row(act('ask',working?'思考中…':'发给 Pi 排课','primary')+act('clearChat','清空对话','link'))+'</div>')+
  panel('<div id="timeline">'+timeline()+'</div>')+
 '</div>'+
 '<details class="panel"><summary>浏览七科章节目录（96 章 / 364 节 · 点击直接排进日程）</summary>'+S.calendar.outline.map((s,i)=>'<details><summary>'+s.name+' · '+s.chapters.length+(i?' 章':' 个主题')+'</summary>'+s.chapters.map((c,j)=>'<div class="line">'+(c.block?'<small>'+c.block+'</small> ':'')+'<b>'+(j+1)+' '+esc(c.name)+'</b>'+act('select:'+i+':'+j,'安排这章','link')+'<p>'+esc(c.sections.join(' · '))+'</p></div>').join('')+'</details>').join('')+'</details>'
}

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
  '<div class="row"><h3>一键常用定时 & 快捷倒计时</h3>'+notifBtn+'</div>'+
  '<div class="task-presets">'+
   TASK_PRESETS.map((p,idx)=>act('tpreset:'+idx,'+ '+p.title+' ('+p.time+')','on')).join('')+
   act('tquick:25','⏱ 25 分钟后提醒休息')+
   act('tquick:45','⏱ 45 分钟后结束模拟')+
  '</div>'+
 '</div>'+
 '<div class="taskgrid">'+
  panel('<h3>'+(taskEditId?'编辑定时任务':'新建定时任务')+'</h3>'+
   '<label class="ob-field">任务名称<input id="tTitle" maxlength="60" placeholder="例如：每日晚间背诵 312 高频考点" value="'+esc(taskForm.title)+'"></label>'+
   '<div class="grid compact-grid">'+
    '<label>触发时间<input id="tTime" type="time" value="'+esc(taskForm.time)+'"></label>'+
    '<label>重复周期<select id="tRepeat">'+Object.entries(TASK_REPEATS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.repeat===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
   '</div>'+
   (taskForm.repeat==='weekly'?'<div class="week-pick"><small>选择星期：</small>'+[1,2,3,4,5,6,7].map(n=>act('tday:'+n,'周'+['','一','二','三','四','五','六','日'][n],taskForm.days.includes(n)?'on':'')).join('')+'</div>':'')+
   (taskForm.repeat==='once'?'<label class="ob-field">触发日期<input id="tOnceDay" type="date" value="'+esc(taskForm.onceDay||S.today)+'"></label>':'')+
   '<div class="grid compact-grid">'+
    '<label>执行动作<select id="tAction">'+Object.entries(TASK_ACTIONS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.action===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
    '<label>点击提醒直达<select id="tTarget">'+Object.entries(TASK_TARGETS).map(([k,v])=>'<option value="'+k+'" '+(taskForm.target===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
   '</div>'+
   '<label class="ob-field">提醒说明（选填）<input id="tNote" maxlength="240" placeholder="例如：先做 10 道选择题热身，再看 3D 脑区" value="'+esc(taskForm.note)+'"></label>'+
   row(act('tsave',taskEditId?'保存修改':'添加定时任务','primary')+(taskEditId?act('tcancel','取消编辑','link'):'')))+
  panel('<div class="row"><h3>已设定的定时任务 <small>('+tasks.length+')</small></h3></div>'+
   (tasks.length?tasks.map(t=>'<div class="task-row'+(t.enabled?'':' is-off')+'">'+
    '<div class="task-main"><div class="task-time">'+esc(t.time)+'</div><div class="task-body"><div class="task-head"><b>'+esc(t.title)+'</b><span class="t-tag '+t.action+'">'+TASK_ACTIONS[t.action]+'</span><small>'+esc(repeatLabel(t))+'</small></div>'+(t.note?'<p>'+esc(t.note)+'</p>':'')+'<small>直达：'+TASK_TARGETS[t.target]+(t.lastKey?' · 上次触发 '+t.lastKey:'')+'</small></div></div>'+
    '<div class="task-ops">'+act('ttoggle:'+t.id,t.enabled?'已开启':'已暂停',t.enabled?'on':'')+act('trun:'+t.id,'立即执行')+act('tedit:'+t.id,'编辑')+act('tdel:'+t.id,'删除','link')+'</div>'+
   '</div>').join(''):'<p class="muted" style="padding:14px 0">还没有定时任务。可以从上方一键添加 312 常用定时，或在左侧自定义。</p>')+
   '<div class="line"><div class="row"><h3>执行与提醒记录 <small>('+logs.length+(unread?' · '+unread+' 未读':'')+')</small></h3><div>'+(unread?act('tack:0','全部已读','link'):'')+(logs.length?' '+act('tclearLogs','清空','link'):'')+'</div></div>'+
   (logs.length?logs.slice(0,12).map(l=>'<div class="log-item'+(l.read?'':' unread')+'">'+
    '<div class="row"><b>'+esc(l.title)+'</b><small>'+esc(l.firedAt)+'</small></div>'+
    '<p>'+esc(l.summary)+'</p>'+
    '<div class="row"><small>'+TASK_ACTIONS[l.action]+'</small>'+act('tgo:'+l.id+':'+l.target,'前往'+TASK_TARGETS[l.target]+' →','link')+'</div>'+
   '</div>').join(''):'<p class="muted">定时任务到点或点击「立即执行」后，简报与提醒会记录在这里。</p>')+'</div>')+
 '</div>'
}

function messages(){
 return daily().history.map(([q,a])=>'<small>我　'+esc(q)+'</small>'+box(a)).join('')||box('想学新内容、背诵，还是做题？也可以告诉 Pi 你的时间预算，一起排好 '+planDate()+' 的计划。')
}
function targetId(){return kind==='休息'?'':kind==='做题'?paper:'c'+sub+'-'+(chapter+1)+(partId?'-'+partId:'')}
function picker(){
 const {outline,catalog,parts,local}=S.calendar,c=outline[sub].chapters[chapter]
 const copyFrom=!daily().plan.items.length?latestOtherDay(planDate()):''
 let html='<div class="tabs">'+['学习','背诵','做题','休息'].map(t=>act('kind:'+t,t,kind===t?'on':'')).join('')+'</div>'
 if(!kind)return html+'<p>从上方选择任务类型，或直接在下方和 Pi 商量。</p>'+(copyFrom?act('copy:'+copyFrom,'复用 '+copyFrom+' 的安排','on'):'')
 if(kind==='做题')html+='<label>哪套试卷？<select id="paper"><option value="">请选择试卷</option>'+Object.entries(catalog).filter(([id,x])=>x.paper).map(([id,x])=>'<option value="'+id+'" '+(id===paper?'selected':'')+'>'+x.label+'</option>').join('')+'</select></label><label>做哪部分？<select id="scope">'+opts(parts,scope)+'</select></label>'
 else if(kind!=='休息')html+='<label>学科<select id="majorDay">'+opts(outline.map(x=>x.name),outline[sub].name)+'</select></label><label>'+(sub?'章节':'主题')+'<select id="chapter">'+outline[sub].chapters.map((x,j)=>'<option '+(chapter===j?'selected':'')+'>'+(j+1)+' · '+esc(x.name)+'</option>').join('')+'</select></label><label>范围<select id="partDay">'+['整章或整个主题',...c.sections].map((x,i)=>'<option '+(partId===i?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label><small>'+esc(c.block||outline[sub].name)+' · 导图第 '+c.page+' 页</small>'
 const target=catalog[targetId()]
 return html+(target?'<small>　'+(local.includes(target.doc)?'本机可打开':'请自备资料')+'</small>':'')+row('<label>分钟<input id="durationDay" type="number" min="1" max="720" value="'+duration+'"></label>'+act('add',editIndex<0?'加入时间表':'更新这一段','on')+(editIndex<0?'':act('cancel','取消编辑','link')))
}

function timeline(){
 const day=planDate(),d=daily(day),p=d.plan
 let time=p.start
 const list=p.items.map((t,i)=>{
  const from=time;time+=t.min
  const c=S.calendar.catalog[t.id]
  return '<article class="slot '+(t.done?'checked':'')+'" data-daycard="'+i+'"><small>'+clock(from)+' – '+clock(time)+'　'+t.min+' 分钟</small><h3>'+t.kind+(c?' · '+esc(topicName(t)):'')+'</h3>'+(t.goal?'<p>'+esc(t.goal)+'</p>':'')+
  (c?act('start:'+i,'开始'+t.kind,'on'):'')+(c&&S.calendar.local.includes(c.doc)?act('open:'+i,c.paper?'打开试卷 ↗':'打开导图 · 第 '+c.page+' 页 ↗','link'):'')+
  '<div>'+act('edit:'+i,'修改')+(i?act('up:'+i,'上移'):'')+act('remove:'+i,'移出')+act('finish:'+i,t.done?'撤销完成':'完成','on')+'</div></article>'
 }).join('')
 const left=p.budget-time+p.start
 const hasSaved=!!savedPlan(day)
 const doneCount=p.items.filter(x=>x.done).length
 return row('<div><h2>'+day+' <small>'+weekdayName(day)+' · '+relLabel(day)+'</small></h2></div><small class="day-status'+(d.dirty?' dirty':'')+'">'+(d.dirty?'草稿 · 尚未保存':hasSaved?'已保存 · 完成 '+doneCount+'/'+p.items.length:'尚未安排')+'</small>')+
 dayActivitySection(day)+
 row('<label>开始时间<input id="dayStart" type="time" value="'+clock(p.start)+'"></label><label>可用分钟<input id="dayBudget" type="number" min="5" max="1440" value="'+p.budget+'"></label>')+
 '<div class="ribbon">'+p.items.map(t=>'<i style="flex:'+t.min+';background:'+(KIND_COLOR[t.kind]||'#8465d9')+'"></i>').join('')+(left>0?'<i style="flex:'+left+'"></i>':'')+'</div>'+
 '<p>已排 '+(time-p.start)+' 分钟 · '+(left<0?'超出 '+(-left):'剩余 '+left)+' 分钟'+(time>1440?' · 超出当天':'')+'</p>'+
 (list||box('这一天还没有任务。从左侧选择章节或试卷，保存后会同步到日历中。'))+
 row(act('save','确认并保存','primary')+act('reset','恢复上次保存','link')+(hasSaved?act('clearDay','清空当天','link'):''))
}

function redraw(){
 if(view!==11)return
 if($('#monthCal'))$('#monthCal').innerHTML=monthCalendar()
 if($('#timeline'))$('#timeline').innerHTML=timeline()
 if($('#picker'))$('#picker').innerHTML=picker()
 if($('#daychat'))$('#daychat').innerHTML=messages()
 const h=$('.daygrid .panel>h3')
 if(h)h.textContent='为 '+planDate()+' 安排任务'
}

document.addEventListener('input',e=>{
 const t=e.target
 if(t.id==='askDay')daily().text=t.value
 if(t.id==='durationDay')duration=+t.value
 if(t.id==='tTitle')taskForm.title=t.value
 if(t.id==='tTime')taskForm.time=t.value
 if(t.id==='tOnceDay')taskForm.onceDay=t.value
 if(t.id==='tNote')taskForm.note=t.value
})
document.addEventListener('change',e=>{
 const t=e.target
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
  d.dirty=true;const fresh=document.createElement('div');fresh.innerHTML=timeline();const parent=$('#timeline');parent.firstElementChild.replaceWith(fresh.firstElementChild);parent.querySelector('.ribbon').replaceWith(fresh.querySelector('.ribbon'));parent.querySelector('p').replaceWith(fresh.querySelector('p'));parent.querySelectorAll('.slot>small').forEach((x,j)=>x.textContent=fresh.querySelectorAll('.slot>small')[j].textContent);if($('#monthCal'))$('#monthCal').innerHTML=monthCalendar();return
 }else return
 $('#picker').innerHTML=picker()
})

document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-day]');if(!button)return
 if(working)return toast('请等本次操作完成')
 const raw=button.dataset.day
 const [action,n,m]=raw.split(':'),i=+n


 if(action==='notifPerm'){
  if(typeof Notification==='undefined')return toast('当前浏览器不支持桌面通知')
  const perm=await Notification.requestPermission()
  toast(perm==='granted'?'已开启桌面通知':'未授予通知权限，仍会在应用内提醒')
  return renderReminders()
 }
 if(action==='tpreset'){
  const p=TASK_PRESETS[i]
  if(!p)return
  S.tasks=await api('tasks',{op:'create',...p})
  window.updateBell?.();toast('已添加定时任务：'+p.title);return renderReminders()
 }
 if(action==='tquick'){
  const dt=new Date(Date.now()+i*60000)
  const onceDay=isoOf(dt.getFullYear(),dt.getMonth()+1,dt.getDate())
  const hhmm=String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0')
  const title=i===25?'专注结束 · 起来休息一下':'45 分钟模拟限时提醒'
  S.tasks=await api('tasks',{op:'create',title,action:'remind',target:i===45?'quiz':'calendar',time:hhmm,repeat:'once',onceDay,note:i+' 分钟倒计时已到'})
  window.updateBell?.();toast('已设定 '+hhmm+' 提醒：'+title);return renderReminders()
 }
 if(action==='tday'){
  const idx=taskForm.days.indexOf(i)
  if(idx>=0)taskForm.days.splice(idx,1);else taskForm.days.push(i)
  taskForm.days.sort((a,b)=>a-b)
  return renderReminders()
 }
 if(action==='tsave'){
  const op=taskEditId?'update':'create'
  const res=await api('tasks',{op,id:taskEditId,...taskForm})
  S.tasks=res;taskEditId=0;taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:S.today,note:''}
  window.updateBell?.();toast(op==='update'?'定时任务已更新':'定时任务已添加');return renderReminders()
 }
 if(action==='tcancel'){taskEditId=0;taskForm={title:'',action:'remind',target:'calendar',time:'21:00',repeat:'daily',days:[1,3,5],onceDay:S.today,note:''};return renderReminders()}
 if(action==='ttoggle'){S.tasks=await api('tasks',{op:'toggle',id:i});window.updateBell?.();return renderReminders()}
 if(action==='tdel'){S.tasks=await api('tasks',{op:'delete',id:i});if(taskEditId===i)taskEditId=0;window.updateBell?.();toast('已删除定时任务');return renderReminders()}
 if(action==='tedit'){
  const found=(S.tasks?.items||[]).find(x=>x.id===i);if(!found)return
  taskEditId=found.id;taskForm={title:found.title,action:found.action,target:found.target,time:found.time,repeat:found.repeat,days:[...(found.days||[1,3,5])],onceDay:found.onceDay||S.today,note:found.note||''}
  return renderReminders()
 }
 if(action==='trun'){
  const res=await api('tasks',{op:'run',id:i})
  S.tasks=res;window.updateBell?.()
  if(res.log)window.showAlarmBanner?.(res.log)
  return renderReminders()
 }
 if(action==='tack'){S.tasks=await api('tasks',{op:'ack',id:i||undefined});window.updateBell?.();return renderReminders()}
 if(action==='tclearLogs'){S.tasks=await api('tasks',{op:'clearLogs'});window.updateBell?.();return renderReminders()}
 if(action==='tgo'){
  S.tasks=await api('tasks',{op:'ack',id:i});window.updateBell?.()
  preferences.close();return window.jumpTaskTarget?.(m)
 }

 if(action==='mprev'||action==='mnext'){
  ensureDayInit()
  calMonth+=action==='mnext'?1:-1
  if(calMonth<1){calMonth=12;calYear--}
  if(calMonth>12){calMonth=1;calYear++}
  return redraw()
 }
 if(action==='today'||action==='next'||action==='pick'||action==='jump'){
  const target=action==='today'?S.today:action==='next'?S.calendar.tomorrow:n
  selectedDay=target
  const [y,mo]=target.split('-').map(Number);calYear=y;calMonth=mo
  kind='';editIndex=-1
  if(view!==11)return render(11)
  return redraw()
 }
 if(action==='copy'){
  const src=savedPlan(n)
  if(!src?.items?.length)return
  const d=daily()
  d.plan={start:src.start,budget:src.budget,items:src.items.map(x=>({...x,done:false})),version:d.plan.version||0}
  d.dirty=true;toast('已复制 '+n+' 的安排（未完成状态），确认后保存');return redraw()
 }

 const day=planDate(),d=daily(day),p=d.plan
 if(action==='select'){sub=i;chapter=+m;partId=0;kind='学习';editIndex=-1;redraw();$('#picker').scrollIntoView({block:'center'});return}
 if(action==='kind'){kind=n;duration=kind==='休息'?10:kind==='背诵'?20:kind==='做题'?60:30;return redraw()}
 if(action==='clearChat'){d.history=[];return redraw()}
 if(action==='ask'){
  const text=d.text.trim()
  if(!text)return toast('先告诉 Pi 你想学什么')
  if(!$('#key').value&&!S.hasKey)return showSettings()
  const before=JSON.stringify(p)
  const chosen=kind?{任务:kind,目标:targetId(),范围:kind==='做题'?scope:'',分钟:duration}:null
  working=true;button.disabled=true;button.textContent='正在安排…'
  try{
   const r=await api('calendar',{op:'chat',day,chosen,...providerConfig(),key:$('#key').value,text,history:d.history,plan:p})
   d.history.push([text,r.message])
   if(r.plan){
    if(JSON.stringify(p)!==before)return toast('时间已修改，保留当前草稿。请按新时间再问一次。')
    d.plan={...r.plan,version:p.version};d.dirty=true;editIndex=-1
   }
   if(text===d.text){d.text='';if(view===11)$('#askDay').value=''}
  }finally{working=false;button.disabled=false;button.textContent='发给 Pi';if(view===11){redraw();$('#daychat').scrollTop=$('#daychat').scrollHeight}}
  return
 }
 if(action==='start')return launchSlot(p.items[i])
 if(action==='open')return api('calendar',{op:'open',id:p.items[i].id})
 if(action==='clearDay'){
  working=true
  try{
   await api('calendar',{op:'clear',day,version:savedPlan(day)?.version||0})
   syncSavedCache(day,null)
   delete dayDrafts[day]
   S=await api("state");kitCache=null;window.renderHarnessWelcome?.()
   toast('已清空 '+day+' 的安排')
  }finally{working=false;redraw()}
  return
 }
 if(action==='save'){
  working=true;$('#dayStart').disabled=$('#dayBudget').disabled=true
  try{
   const saved=await api('calendar',{op:'save',day,version:p.version||0,plan:p})
   syncSavedCache(day,saved)
   d.plan=structuredClone(saved);d.dirty=false
   S=await api("state");kitCache=null;window.renderHarnessWelcome?.()
   toast(day+' 的安排已保存到日历')
  }finally{working=false;if(view===11){$('#dayStart').disabled=$('#dayBudget').disabled=false;redraw()}}
  return
 }else if(action==='reset'){delete dayDrafts[day];if($('#askDay'))$('#askDay').value=''}
 else if(action==='edit'){
  const t=p.items[i];editIndex=i;kind=t.kind;duration=t.min
  if(kind==='做题'){paper=t.id;scope=t.part}
  else if(kind!=='休息'){const a=t.id.slice(1).split('-').map(Number);sub=a[0];chapter=a[1]-1;partId=a[2]||0}
  redraw();$('#picker').scrollIntoView({block:'center'});return
 }else if(action!=='cancel'){
  if(action==='add'){
   if(!kind||!targetId()&&kind!=='休息')return toast('请选择具体试卷')
   if(!Number.isInteger(duration)||duration<1||duration>720)return toast('请检查分钟数')
   const t={id:targetId(),kind,part:kind==='做题'?scope:'',min:duration,goal:({学习:'能用自己的话解释，并举一个例子。',背诵:'合书复述，再对照资料标记遗漏。',做题:'限时完成，记录错题和判断依据。'})[kind]||'',done:false}
   if(editIndex<0)p.items.push(t);else p.items[editIndex]=t
  }else if(action==='up')[p.items[i-1],p.items[i]]=[p.items[i],p.items[i-1]]
  else if(action==='remove')p.items.splice(i,1)
  else if(action==='finish')p.items[i].done=!p.items[i].done
  d.dirty=true
 }
 editIndex=-1;redraw()
})

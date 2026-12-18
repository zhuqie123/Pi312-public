let requestText='',checkedSlots=[]
let kbView='card',kbId=3,kbOpen=null,kbBrowse=false
let quizTab=4,wrongFilter='wrong'
let kbQuestionsCache={},examBankItems=null,eqSubj='全部',eqSrc='全部',eqType='全部',eqQuery='',eqTopicK=null,eqPicks={},eqRevealed={},activeExamQ=null

const GRADING_RULES={
 概念简答:{full:10,brief:'满分 10 分 · 上位定义 1–2 分 · 核心分点标题 3–4 分 · 机制展开 4–5 分（按意踩点，不苛求原字；对比题须含相同点与分维度对比）'},
 案例分析:{full:25,brief:'满分 25 分 · 核心理论定位 6–8 分 · 机制阐释 6–7 分 · 紧扣材料原句逐条分析 10–12 分（只背理论不结合材料扣光材料分）'},
 实验设计:{full:25,brief:'满分 25 分 · 假设 2–3 分 · 设计类型(因素×水平/组间组内) 3–4 分 · 自/因变量与操作定义 4–5 分 · 额外变量控制 5–6 分 · 程序与统计 8 分'},
 统计测量:{full:25,brief:'满分 25 分 · 假设 H0/H1 与前提 3–4 分 · 公式与代值步骤分 8–10 分（算错小数仍给公式分） · 临界值与决策 5–6 分 · 心理学意义翻译 4–5 分'}
}

async function loadKbQuestions(kVal){
 if(!S?.qbank?.total)return
 if(kbQuestionsCache[kVal]){
  const el=$('#kbLinkedQs');if(el)el.innerHTML=kbLinkedQuestionsHtml(kVal)
  return
 }
 try{
  const list=await api('questions',{k:kVal,limit:8})
  kbQuestionsCache[kVal]=list
  const el=$('#kbLinkedQs');if(el&&view===5&&kbView==='card'&&kbId===kVal)el.innerHTML=kbLinkedQuestionsHtml(kVal)
 }catch{}
}
async function loadExamBank(){
 try{
  const seq=++eqRequested,p={limit:100}
  if(eqOnly)p.onlyId=eqOnly.id
  if(eqTopicK!=null)p.k=eqTopicK
  else{
   if(eqSubj!=='全部')p.subject=eqSubj
   if(eqSrc!=='全部')p.source=eqSrc
   if(eqType!=='全部')p.qtype=eqType
   if(eqQuery.trim())p.q=eqQuery.trim()
  }
  const found=await api('questions',p)
  if(seq!==eqRequested)return
  examBankItems=eqOnly?found.filter(q=>q.key===eqOnly.key):found
  const host=$('#eqListHost');if(host&&view===2&&quizTab===1)host.innerHTML=examBankListHtml()
 }catch{}
}
function findExamQById(id){
 const num=Number(id)
 if(examBankItems){const hit=examBankItems.find(x=>x.id===num);if(hit)return hit}
 for(const arr of Object.values(kbQuestionsCache)){const hit=arr.find(x=>x.id===num);if(hit)return hit}
 return null
}
function guessTemplateForExamQ(q){
 if(q.qtype==='简答')return '概念简答'
 if(q.subject==='实验心理学')return '实验设计'
 if(q.subject==='心理统计学'||q.subject==='心理测量学')return '统计测量'
 return '案例分析'
}
function kbLinkedQuestionsHtml(kVal){
 const mcqKs=S.qbank?.mcqForCard?.[kVal]||[]
 const exams=kbQuestionsCache[kVal]
 const expectedCnt=S.qbank?.byK?.[kVal]||0
 if(!mcqKs.length&&!expectedCnt&&(!exams||!exams.length)){
  return '<p class="muted">暂无直接关联真题，可点击上方「闭卷背诵与模拟阅卷」或「问 Pi 抽背」检验掌握度。</p>'
 }
 let html=''
 if(mcqKs.length){
  html+='<div class="kb-q-row"><small>内置交互选择题：</small>'+mcqKs.map(mk=>btn(esc(S.names[mk])+' · 立即刷题 →','q'+mk,'on')).join('')+'</div>'
 }
 if(!exams&&expectedCnt){
  html+='<p class="muted">正在加载关联的 '+expectedCnt+' 道本地真题与模考题…</p>'
 }else if(exams?.length){
  html+='<div class="kb-q-list">'+exams.slice(0,5).map(q=>'<div class="kb-q-item">'+
   '<div class="kb-q-head"><span class="mem-badge">'+esc(q.source)+' · '+esc(q.qtype)+' #'+q.qnum+'</span>'+(q.rubric?'<span class="mem-badge reason">含评分标准</span>':q.answer?'<span class="mem-badge subj">含答案</span>':'')+'</div>'+
   '<p>'+esc(q.stem.slice(0,150))+(q.stem.length>150?'…':'')+'</p>'+
   '<div class="kb-q-ops">'+
    ((q.qtype==='简答'||q.qtype==='综合')?btn('按 312 规则模拟阅卷 →','eqgrade:'+q.id,'primary'):btn('在题库中做这题 →','eqsingle:'+q.id,'on'))+
    btn(eqRevealed[q.id]?'问 Pi 讲评':'问 Pi 要提示','eqpi:'+q.id,'')+
   '</div></div>').join('')+'</div>'
  if(expectedCnt>5)html+=btn('在题库中查看全部 '+expectedCnt+' 道关联题 →','eqopen:'+kVal,'link')
 }
 return html
}

function diagnosis(e){
 const d=S.desk.diagnoses.find(x=>x.event===e.id)
 return '<div class="line" id="diag'+e.id+'">'+(d?box('错因 · '+d.cause+(d.reason?' — '+d.reason:''))+row(btn('同考点再练','q'+e.k,'on')+btn('换情境再检','deep'+e.k)):'<div class="diag-form"><select>'+opts(S.desk.categories)+'</select><input placeholder="记一句当时为什么排除正确项？">'+btn('保存错因','diagnose'+e.id,'on')+'</div>')+'</div>'
}
const energies=['精力充足 · 深度练习','精力一般 · 独立抽背','有些累 · 轻松浏览']
const rubrics={
 概念简答:['下定义，说明上位概念','分点写核心特征','用例子划清边界'],
 案例分析:['提取案例事实','指出理论和适用条件','逐项解释事实与机制','给出结论及限制'],
 实验设计:['研究问题与可检验假设','被试选择和分配','自变量、水平和设计类型','因变量及操作定义','程序与额外变量控制','统计方法、预期结果和解释'],
 统计测量:['变量类型和样本关系','方法选择与假设条件','列式或说明所需证据','结合结果解释并限定推论']
}
let focusId=0,level=2,task='',response='',feedback='',clue=false,revealed=false,template='概念简答',draft={},evidence=[],session=[],variant=null,filter='',recording,taskSource='',selectedError='',variantStyle=0
const item=id=>S.desk.list.find(t=>t.k===id)
const opts=(items,chosen)=>items.map(x=>'<option '+(x===chosen?'selected':'')+'>'+esc(x)+'</option>').join('')
const options=id=>S.desk.list.filter(t=>!t.archived||t.k===id).map(t=>'<option value="'+t.k+'" '+(id===t.k?'selected':'')+'>'+esc(t.name)+'</option>').join('')
const sourceOf=t=>t?.source||S.cards[t?.k-3]?.anchor||'内置实验设计专题'

function planEditor(){
 const d=S.desk,p=d.prefs
 return '<details class="planEdit"><summary>'+energies[p.energy]+' · '+p.minutes+' 分钟 · '+p.subject+'　·　调整偏好</summary><div class="grid compact-grid"><label>每日复习分钟<input type="number" id="budget" min="4" max="600" value="'+p.minutes+'"></label><label>当前精力<select id="energy">'+opts(energies,energies[p.energy])+'</select></label><label>优先学科<select id="major">'+opts(['全部',...d.subjects],p.subject)+'</select></label><label>目标考试日<input id="exam" type="date" value="'+esc(p.exam)+'"></label></div><details><summary>各科权重（1–5）</summary><div class="weight-grid">'+d.subjects.map((s,i)=>'<label>'+s+'<select id="weight'+i+'">'+opts([1,2,3,4,5],p.weights[s]||1)+'</select></label>').join('')+'</div></details>'+row(btn('应用偏好','replan','on')+btn('今日暂停复习','pauseDay'))+'</details>'
}
function agenda(){
 const d=S.desk
 return '<div class="panel agenda"><div class="row"><h3>今日待复习</h3>'+btn('全部考点 →','v5','link')+'</div>'+planEditor()+(d.paused?box('今日考点复习已暂停，明天自动恢复。')+btn('恢复今日复习','resumeDay','on'):d.plan.slice(0,6).map(id=>{let t=item(id);return '<button class="task" data-do="'+['deep','train','read'][d.prefs.energy]+id+'"><i class="glyph g'+id%3+'">'+icon('stack')+'</i><span>'+esc(t.name)+'<small>'+t.subject+' · 约 '+d.cost+' 分钟</small></span><em>'+t.level+' · '+t.status+'</em>'+icon('next')+'</button>'}).join('')+(d.remaining?'<small class="more-hint">队列中还有 '+d.remaining+' 项到期考点，可在「知识库」查看全部。</small>':d.plan.length?'':box('当前没有到期复习任务，去「知识库」挑新考点或去「专题」探索吧。')))+'</div>'
}

// ---------- Unified 知识库 (Obsidian-style Vertical Folder Tree + Document Pane) ----------
function ensureKbFolders(){
 if(!kbOpen){
  const activeSub=item(kbId)?.subject||S.desk.subjects[0]
  kbOpen=new Set([activeSub,'资料与记录'])
 }
}
function kbTreeHtml(){
 ensureKbFolders()
 const d=S.desk,q=filter.trim()
 const match=t=>!q||[t.subject,t.name,t.answer,t.personal].join('').includes(q)
 const activeList=d.list.filter(t=>!t.archived)
 const archivedList=d.list.filter(t=>t.archived&&match(t))
 const caret=open=>'<svg class="tree-caret'+(open?' open':'')+'" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5 8 6 4 9.5"/></svg>'
 const folderIcon='<svg class="tree-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z"/></svg>'
 const fileIcon='<svg class="tree-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6zM14 3v5h5"/></svg>'

 let html=''
 for(const sub of d.subjects){
  const items=activeList.filter(t=>t.subject===sub&&match(t)).sort((a,b)=>a.k-b.k)
  if(q&&!items.length)continue
  const open=!!q||kbOpen.has(sub)
  const passed=items.filter(t=>t.status==='已通关').length
  html+='<div class="tree-group">'+
   '<button type="button" class="tree-folder" data-do="kbfold:'+esc(sub)+'">'+caret(open)+folderIcon+'<span class="tree-name">'+esc(sub)+'</span><small class="tree-count">'+(passed?passed+'/':'')+items.length+'</small></button>'+
   (open?'<div class="tree-children">'+items.map(t=>'<button type="button" data-do="kbsel'+t.k+'" class="tree-file'+(kbView==='card'&&kbId===t.k?' on':'')+'"><i class="tree-dot st-'+({已通关:'ok',模糊:'mid',未学:'new'})[t.status]+'" title="'+t.status+'"></i><span class="tree-name">'+esc(t.name)+'</span><small class="tree-lvl">'+t.level+'</small></button>').join('')+'</div>':'')+
  '</div>'
 }

 if(!q){
  const utilOpen=kbOpen.has('资料与记录')
  html+='<div class="tree-sep"></div><div class="tree-group">'+
   '<button type="button" class="tree-folder" data-do="kbfold:资料与记录">'+caret(utilOpen)+folderIcon+'<span class="tree-name">资料与记录</span></button>'+
   (utilOpen?'<div class="tree-children">'+
    '<button type="button" data-do="kbview:files" class="tree-file'+(kbView==='files'?' on':'')+'">'+fileIcon+'<span class="tree-name">教材与导出</span><small class="tree-lvl">'+S.files.length+'</small></button>'+
    '<button type="button" data-do="kbview:journal" class="tree-file'+(kbView==='journal'?' on':'')+'">'+fileIcon+'<span class="tree-name">助教记录</span><small class="tree-lvl">'+S.journal.length+'</small></button>'+
    '<button type="button" data-do="kbview:history" class="tree-file'+(kbView==='history'?' on':'')+'">'+fileIcon+'<span class="tree-name">复习足迹</span><small class="tree-lvl">'+d.history.length+'</small></button>'+
   '</div>':'')+
  '</div>'
 }

 if(archivedList.length){
  const archOpen=!!q||kbOpen.has('已归档')
  html+='<div class="tree-group">'+
   '<button type="button" class="tree-folder muted" data-do="kbfold:已归档">'+caret(archOpen)+folderIcon+'<span class="tree-name">已归档</span><small class="tree-count">'+archivedList.length+'</small></button>'+
   (archOpen?'<div class="tree-children">'+archivedList.map(t=>'<button type="button" data-do="kbsel'+t.k+'" class="tree-file archived'+(kbView==='card'&&kbId===t.k?' on':'')+'"><i class="tree-dot st-new"></i><span class="tree-name">'+esc(t.name)+'</span><small class="tree-lvl">'+t.level+'</small></button>').join('')+'</div>':'')+
  '</div>'
 }

 return html||'<p class="muted tree-empty">没有匹配的考点</p>'
}

function kbDocumentHtml(){
 const d=S.desk
 if(kbView==='new')return kbNewCardPane()
 if(kbView==='files')return kbFilesPane()
 if(kbView==='journal')return kbJournalPane()
 if(kbView==='history')return kbHistoryPane()

 let t=item(kbId)
 if(!t){t=d.list.find(x=>!x.archived)||d.list[0];kbId=t?.k??3}
 if(!t)return '<p class="muted">从左侧目录树选择一个考点，或点击「+」新建考点。</p>'
 const c=S.cards[t.k-3]
 const linked=d.list.filter(r=>r.k!==t.k&&!r.archived&&(t.personal.includes('[['+r.name+']]')||r.personal.includes('[['+t.name+']]')))

 return '<div class="ob-crumb"><span>'+esc(t.subject)+'</span><div class="ob-meta"><span class="st-pill st-'+({已通关:'ok',模糊:'mid',未学:'new'})[t.status]+'">'+t.level+' · '+(t.archived?'已归档':t.status+(t.count?' · 下次 '+t.due:''))+'</span>'+btn(t.archived?'恢复':'归档',(t.archived?'restore':'archive')+t.k,'link')+'</div></div>'+
  '<h2 class="ob-title">'+esc(t.name)+'</h2>'+
  '<div class="kb-body">'+esc(c?.body||t.answer)+'</div>'+
  (c?.trap?'<div class="box kb-trap"><b>易混提醒</b>\n'+esc(c.trap)+'</div>':'')+
  '<div class="kb-recall"><h3>合上书，试着说一遍</h3><div class="kb-prompt">'+esc(c?.recall||t.prompt)+'</div>'+(c?.answer?'<details><summary>展开参考要点</summary>'+box(c.answer)+'</details>':'')+'</div>'+
  '<div class="row kb-cta">'+(t.k<1000?btn('练选择题','q'+t.k,'primary'):'')+btn('闭卷作答','train'+t.k,t.k<1000?'on':'primary')+btn('让 Pi 抽背','piOral'+t.k,'link')+'</div>'+
  '<div class="line kb-linked-qs"><div class="row"><h3>关联题库与真题 <small>('+((S.qbank?.mcqForCard?.[t.k]?.length||0)+(S.qbank?.byK?.[t.k]||0))+' 项)</small></h3>'+(S.qbank?.byK?.[t.k]?btn('去题库专刷本考点 →','eqopen:'+t.k,'link'):'')+'</div><div id="kbLinkedQs">'+kbLinkedQuestionsHtml(t.k)+'</div></div>'+
  '<div class="line kb-note"><h3>我的理解与口诀</h3><textarea id="personal" placeholder="记下自己的例子或口诀，可用 [[考点名]] 双向关联其他考点">'+esc(t.personal)+'</textarea>'+
  row(btn('保存笔记','personalSave','on')+(linked.length?'<span class="kb-links">反向/双向链接：'+linked.map(r=>btn(esc(r.name),'kbsel'+r.k,'link')).join(' · ')+'</span>':''))+'</div>'+
  '<div class="kb-source"><small>来源：'+esc(sourceOf(t))+'</small>'+(c?.url?' <a target="_blank" rel="noopener noreferrer" href="'+c.url+'">'+esc(c.origin)+' ↗</a>':'')+'</div>'
}

function kbNewCardPane(){
 return '<div class="ob-crumb"><span>知识库 <i>/</i> <b>新建考点</b></span>'+btn('返回','kbview:card','link')+'</div>'+
  '<h2 class="ob-title">新建自定义考点</h2>'+
  '<div class="grid compact-grid"><label>所属学科<select id="discipline">'+opts(S.desk.subjects,draft.subject)+'</select></label><label>目标层级<select id="depth">'+opts(['L1','L2','L3'],draft.level||'L2')+'</select></label></div>'+
  '<label class="ob-field">考点名称<input id="cardName" placeholder="例如：布洛卡失语与威尔尼克失语对比" value="'+esc(draft.name||'')+'"></label>'+
  '<label class="ob-field">抽背问题<textarea id="front" placeholder="合上书时要回答的问题">'+esc(draft.prompt||'')+'</textarea></label>'+
  '<label class="ob-field">参考要点<textarea id="back" placeholder="核心关键词与得分要点">'+esc(draft.answer||'')+'</textarea></label>'+
  '<label class="ob-field">来源备注<input id="origin" placeholder="教材与页码（选填）" value="'+esc(draft.source||'')+'"></label>'+
  row(btn('确认入库','storeCard','primary')+btn('取消','kbview:card'))
}

function kbFilesPane(){
 const localCnt=S.calendar?.local?.length||0
 return '<div class="ob-crumb"><span>资料与记录 <i>/</i> <b>教材与导出</b></span></div>'+
  '<h2 class="ob-title">本地资料与导出</h2>'+
  '<p class="muted">支持文字版 PDF、DOCX、TXT、Markdown（单文件最大 64 MB），导入后可在「问 Pi」中全文检索并引用。</p>'+
  (localCnt?'<div class="box">已通过本机资料索引关联 <b>'+localCnt+' 份</b> PDF（思维导图、历年真题与模拟卷），在「学习日历」中可直接点击「打开导图 / 打开试卷」一键调用系统阅读器打开（含扫描件）。</div>':'')+
  '<input id="upload" multiple type="file" accept=".md,.txt,.pdf,.docx"><div id="result"></div>'+
  '<div class="line"><h3>已入库全文检索资料 <small>('+S.files.length+' 份)</small></h3>'+
  S.files.map((f,i)=>'<div class="line">'+row('<span><b>'+esc(f.name)+'</b> <small>'+f.n+' 段</small></span>'+btn('用这份资料问 Pi','piFile'+i,'on'))+'</div>').join('')+'</div>'+
  '<div class="line"><h3>导出学习快照</h3><p class="muted">在本地生成包含资料清单、错题与复习计划的三页 Markdown 快照，可用 Markdown 阅读器打开。</p>'+btn('生成 Markdown 快照','export','primary')+'<div id="path"></div></div>'
}

function kbJournalPane(){
 return '<div class="ob-crumb"><span>资料与记录 <i>/</i> <b>助教记录</b></span></div>'+
  '<h2 class="ob-title">已保存的助教记录</h2>'+
  (S.journal.length?S.journal.map(j=>'<details class="wrong-item"><summary><b>'+esc(j.body.slice(0,42))+'</b><small>'+j.day+'</small></summary>'+box(j.body)+'</details>').join(''):'<p class="muted">在对话中点击「存到知识库」，精彩解答会整理在这里。</p>')
}

function kbHistoryPane(){
 return '<div class="ob-crumb"><span>资料与记录 <i>/</i> <b>复习足迹</b></span></div>'+
  '<h2 class="ob-title">近期复习足迹</h2>'+
  (S.desk.history.length?S.desk.history.slice(0,30).map(r=>'<details class="wrong-item"><summary><span class="w-badge '+(r.rating===3?'ok':r.rating===1?'high':'err')+'">'+['','再练','不稳','通过'][r.rating]+'</span><b>'+esc(item(r.k)?.name||'考点')+'</b><small>L'+r.level+' · '+r.day+'</small></summary>'+box([r.detail.prompt,r.detail.response||r.detail.reason,r.detail.feedback].filter(Boolean).join('\n'))+btn('换情境再检','redo'+r.id,'on')+'</details>').join(''):'<p class="muted">完成刷题或闭卷抽背后，复习轨迹会自动记录在这里。</p>')
}

function knowledgeBase(){
 ensureKbFolders()
 const d=S.desk
 const stats=[1,2,3].map(n=>{const g=d.list.filter(t=>!t.archived&&t.level==='L'+n);return '<span><b>L'+n+'</b> '+g.filter(t=>t.status==='已通关').length+'/'+g.length+'</span>'}).join('')
 const allOpen=d.subjects.every(s=>kbOpen.has(s))
 return '<div class="ob-shell">'+
   '<aside class="ob-sidebar"><button type="button" class="ob-toggle" data-do="kbBrowse" aria-expanded="'+kbBrowse+'">考点目录与资料<span>'+(kbBrowse?'收起 ↑':'展开 ↓')+'</span></button><div class="ob-browser">'+
    '<div class="ob-bar"><input id="filter" placeholder="筛选考点或笔记…" value="'+esc(filter)+'">'+
     '<button type="button" class="ob-icon-btn" data-do="newCard" title="新建考点" aria-label="新建考点">+</button>'+
     '<button type="button" class="ob-icon-btn" data-do="kbtoggleall" title="'+(allOpen?'全部收起':'全部展开')+'" aria-label="'+(allOpen?'全部收起':'全部展开')+'">'+(allOpen?'−':'≡')+'</button>'+
    '</div>'+
    '<div class="ob-tree" id="kbTreeBody">'+kbTreeHtml()+'</div>'+
    '<div class="kb-stats" title="各层级已通关考点数 / 考点总数">'+stats+'</div>'+
   '</div></aside>'+
   '<article class="ob-doc">'+kbDocumentHtml()+'</article>'+
  '</div>'
}
function cardEditor(){kbView='new';return knowledgeBase()}

// ---------- Unified 刷题 (选择题 + 闭卷背诵与批改 + 错题本) ----------
const styles=['换情境','反向设问','边界条件','跨科应用']
function begin(id,n=2,prompt='',answer=''){
 activeExamQ=null
 focusId=id;requestText='';checkedSlots=[];const t=item(id)||S.desk.list[0];focusId=t.k;level=n;template=[1,2,11,12].includes(focusId)?'实验设计':focusId>=13&&focusId<=16?'统计测量':n===3?'案例分析':'概念简答'
 task=prompt||(n===3?'以“'+t.name+'”为主题，自拟一个新情境。说明你如何用这个概念解释或检验它，再指出一个会改变判断的条件。':t.prompt)
 taskSource=answer||t.answer;variant=null;clue=revealed=false;response=feedback=selectedError='';session=[];evidence=[];quizTab=2;render(2)
}
function beginExamGrading(q){
 activeExamQ=q
 focusId=-1 // imported links are suggestions, never an automatic mastery assignment
 level=q.qtype==='简答'?2:3;template=guessTemplateForExamQ(q)
 task=`[${q.source} · ${q.qtype} #${q.qnum}（满分 ${GRADING_RULES[template].full} 分）]\n${q.stem}`
 taskSource=q.rubric||q.answer||'本题缺少原卷参考，请查证后再评。'
 variant=null;clue=revealed=false;response=feedback=selectedError='';session=[];evidence=[];checkedSlots=[];quizTab=2;render(2)
}
// Supply only the question and options. The chat must not see keys or grading notes.
function paperHint(question){
 return {label:'第 '+question.qnum+' 题',body:[question.stem,...(question.options||[])].join('\n'),mark:()=>{eqAssisted[question.id]=true}}
}
function currentExercise(){
 if(view!==2)return null
 if(quizTab===0&&!done){
  const [stem,choices]=S.bank[k][q]
  return {label:S.names[k],body:stem+'\n'+choices.split('|').map((x,i)=>'ABC'[i]+'. '+x).join('\n'),mark:()=>{hint=true}}
 }
 if(quizTab===1){
  const page=$('#page').getBoundingClientRect()
  const visible=[...document.querySelectorAll('.eq-card')].map(el=>{
   const box=el.getBoundingClientRect()
   return {id:+el.dataset.question,height:Math.min(page.bottom,box.bottom)-Math.max(page.top,box.top)}
  }).filter(x=>x.height>0&&!eqRevealed[x.id]).sort((a,b)=>b.height-a.height)
  const current=visible.length&&findExamQById(visible[0].id)
  if(current)return paperHint(current)
 }
 if(quizTab===2&&!revealed&&task.trim())return {body:task,mark:()=>{clue=true}}
 if(quizTab===6&&drill&&!verdict){
  const target=drill
  return {label:'模拟题',body:target.body,mark:()=>{target.assisted=true}}
 }
 return null
}
function examBankListHtml(){
 if(!examBankItems)return '<p class="muted" style="padding:14px 0">正在加载本地真题与模考题库…</p>'
 if(!examBankItems.length)return '<p class="muted" style="padding:14px 0">当前筛选条件下没有题目，试试切换学科、来源或清空关键词。</p>'
 return '<div class="eq-list">'+examBankItems.map(q=>{
  const isObj=q.qtype==='单选'||q.qtype==='多选'
  const picked=eqPicks[q.id]||''
  const shown=!!eqRevealed[q.id]
  const linkedCards=(q.kbKs||[]).map(id=>item(id)).filter(Boolean)
  const isCorrect=shown&&eqResult[q.id]?.correct
  return '<div class="eq-card" data-question="'+q.id+'">'+
   '<div class="eq-head"><span class="mem-badge">'+esc(q.source)+' · '+esc(q.qtype)+' #'+q.qnum+'</span><span class="mem-badge subj">'+esc(q.subject)+'</span>'+
    (q.rubric?'<span class="mem-badge reason">含评分标准</span>':q.answer?'<span class="mem-badge kind-mnemonic">含参考答案</span>':'')+
   '</div>'+
   '<div class="eq-stem">'+esc(q.stem)+'</div>'+
   (isObj&&q.options?.length?'<div class="eq-opts">'+q.options.map((op,idx)=>{
    const letter='ABCD'[idx]||''
    const on=picked.includes(letter)
    const stClass=shown&&q.answer?(q.answer.includes(letter)?' is-right':on?' is-wrong':''):''
    return '<button type="button" class="eq-opt'+(on?' on':'')+stClass+'" data-do="eqpick:'+q.id+':'+letter+'">'+esc(op)+'</button>'
   }).join('')+'</div>':'')+
   '<div class="eq-ops">'+
    (isObj?(shown?'<small>'+esc(eqResult[q.id]?.correct==null?'已保存 · 待核对':(isCorrect?'答对 · ':'参考答案 ')+q.answer)+'</small>':btn(q.answer?'核对答案':'保存作答 · 暂无答案','eqcheck:'+q.id,'on')):'')+
    (!isObj?btn('按 312 规则模拟阅卷 →','eqgrade:'+q.id,'primary'):'')+
    btn(shown?'问 Pi 解析':'问 Pi 要提示','eqpi:'+q.id,'')+
   '</div>'+
   (shown&&(q.explanation||q.answer)?'<div class="box eq-exp"><b>参考答案：</b>'+esc(q.answer)+(q.explanation?'\n<b>解析：</b>'+esc(q.explanation):'')+'</div>':'')+
   (!isObj&&q.rubric?'<details class="eq-rub"><summary>查看原卷参考答案与评分细则</summary>'+box(q.rubric)+'</details>':'')+
   (linkedCards.length?'<div class="kb-link-strip"><small>关联知识点：</small>'+linkedCards.map(c=>btn(esc(c.name),'read'+c.k,'kb-chip')).join('')+'</div>':'')+
  '</div>'
 }).join('')+'</div>'
}
function examBankPanel(){
 const srcs=['全部',...(S.qbank?.sources||[]).map(x=>x.name)]
 const topicBadge=eqOnly?btn('返回完整题库','eqclear','on'):eqTopicK!=null&&item(eqTopicK)?'<div class="eq-topic-bar"><span>当前仅看知识库卡片 <b>「'+esc(item(eqTopicK).name)+'」</b> 关联的真题与模考题</span>'+btn('查看全部题库','eqclear','on')+btn('返回该知识点','read'+eqTopicK,'link')+'</div>':''
 return topicBadge+
  '<div class="eq-filters">'+
   '<label>学科<select id="eqSubjSel" class="inline-select">'+opts(['全部',...S.desk.subjects],eqSubj)+'</select></label>'+
   '<label>试卷<select id="eqSrcSel" class="inline-select">'+opts(srcs,eqSrc)+'</select></label>'+
   '<label>题型<select id="eqTypeSel" class="inline-select">'+opts(['全部','单选','多选','简答','综合'],eqType)+'</select></label>'+
   '<input id="eqSearch" value="'+esc(eqQuery)+'" placeholder="搜索题干关键词…">'+
  '</div>'+
  '<div id="eqListHost">'+examBankListHtml()+'</div>'
}
function studioPanel(){
 const t=item(focusId)||{k:-1,name:'未关联考点',subject:activeExamQ?.subject||''}
 if(!task){task=t.prompt;taskSource=t.answer}
 const rule=GRADING_RULES[template]||GRADING_RULES.概念简答
 return '<div class="studio-wrap">'+
  panel((focusId<0?box('试卷主观题单独留档。确认关联后再写入考点复习。')+btn('保存原答','saveRaw','on')+'<label>关联考点（可选）<select id="confirmTopic"><option value="">暂不关联</option>'+options(-1)+'</select></label>':'')+(t.last?.rating===1?'<div class="box brain-err">上次失误 · '+esc(t.last.detail.cause||t.last.detail.reason||'建议再练一次')+'</div>':'')+
   (activeExamQ?'<div class="eq-topic-bar"><span>正在模拟作答：<b>'+esc(activeExamQ.source)+' · '+esc(activeExamQ.qtype)+' #'+activeExamQ.qnum+'</b>'+(activeExamQ.rubric?'（已挂载原卷评分标准）':'')+'</span>'+btn('返回题库','qtab1','on')+(focusId<0?'':btn('看关联知识点','read'+t.k,'link'))+'</div>':'')+
   (focusId<0?'':'<div class="row"><select id="focus" class="inline-select">'+options(t.k)+'</select><div class="seg">'+btn('独立抽背','train'+t.k,level===2?'on':'')+btn('迁移应用','deep'+t.k,level===3?'on':'')+btn('看原考点','read'+t.k,'link')+'</div></div>')+
   '<div class="grade-rule-bar"><div class="row"><b>312 模拟阅卷规则</b><select id="rubric" class="inline-select">'+opts(Object.keys(rubrics),template)+'</select><span class="mem-badge">满分 '+rule.full+' 分</span></div><small>'+esc(rule.brief)+'</small></div>'+
   '<div class="studio-prompt"><textarea id="task" aria-label="题目">'+esc(task)+'</textarea></div>'+
   (clue?box(level===3?'提示：尝试换一个条件，原来的结论还成立吗？':'提示：先说这个概念关注什么，再说明如何区分相邻概念。'):'')+
   '<textarea id="response" class="studio-answer" placeholder="先合上书按 312 踩点规范写出你的答案（建议分点编号、关键词放句首）…">'+esc(response)+'</textarea>'+
   row('<div class="row">'+(focusId<0?btn('交给 Pi 阅卷','piGrade','primary'):btn('模拟阅卷','coach3','primary'))+btn(revealed?'已展开参考/评分细则':'核对参考要点','reveal','')+(revealed?'':btn('看线索','clue','')+btn('问 Pi 要提示','askHint','link'))+'</div><div class="row">'+btn('语音输入','dictate')+btn('拍题 / 识图','photoAnswer')+'</div>')+
   '<input hidden id="picture" type="file" accept="image/jpeg,image/png">'+
   (revealed?box((variant?'复核答案':activeExamQ?.rubric?'原卷参考答案与评分标准':'参考要点')+'\n'+taskSource):'')+
   (feedback?'<div class="answer">'+esc(feedback)+'</div><div class="row" style="margin-top:8px">'+btn('✍️ 针对漏分点在原答后补写修正','rewriteMiss','on')+'</div>':'')+
   (focusId>=0&&!variant&&(feedback||revealed)?'<div class="rate-bar"><div class="row"><small>本次作答自评（L'+level+(clue?' · 已用线索':'')+'）：</small><select id="cause" class="inline-select">'+opts(['记录错因（选填）',...S.desk.categories],selectedError)+'</select></div><div class="row">'+btn('需要再练','rate1')+btn('还不稳','rate2','on')+btn('独立通过','rate3','primary')+'</div></div>':'')+
   '<details class="studio-more"><summary>进阶工具：答题框架自查 · 拍题纠错 · 跨资料带学与变式出题</summary>'+
    '<div class="grid compact-grid">'+
     '<div><label>主观题踩点自查清单</label><div id="slots">'+slots()+'</div>'+row(btn('朗读题目','speak')+btn('拍题干识别','photoQuestion'))+'</div>'+
     '<div><label>跨资料检索依据<div class="row"><input id="lookup" value="'+esc(t.name)+'" style="flex:1;margin:6px 0">'+btn('检索','multi','on')+'</div></label><div id="evidence">'+showEvidence()+'</div>'+
     '<div id="thread">'+session.map(h=>'<div class="answer">'+esc(h.answer)+'</div><small>'+esc(h.sources||'')+'</small>').join('')+'</div>'+
     '<textarea id="request" placeholder="给 Pi 的补充要求（如：请对比易混点，或出变式题）" style="min-height:76px">'+esc(requestText)+'</textarea>'+
     '<div class="row">'+['带学','精讲','错因','对照'].map((m,idx)=>btn(m,'coach'+[0,1,4,5][idx],'on')).join('')+btn('从资料制卡','draftAI')+'</div>'+
     '<div class="row" style="margin-top:8px"><select id="style" class="inline-select">'+opts(styles,styles[variantStyle])+'</select>'+btn('生成变式题','coach6','on')+btn('出迁移题','coach7','on')+'</div></div>'+
    '</div>'+
   '</details>')+
 '</div>'
}
function wrongBookPanel(){
 const allEv=S.events,wrongEv=wrong(),highEv=wrongEv.filter(e=>e.conf===3)
 const list=wrongFilter==='high'?highEv:wrongFilter==='all'?allEv:wrongEv
 return examQueue()+panel('<div class="row"><div class="seg">'+btn('内置错题 ('+wrongEv.length+')','wfilt:wrong',wrongFilter==='wrong'?'on':'')+btn('高信心错题 ('+highEv.length+')','wfilt:high',wrongFilter==='high'?'on':'')+btn('全部作答 ('+allEv.length+')','wfilt:all',wrongFilter==='all'?'on':'')+'</div></div>'+
  (list.length?list.map(e=>{
   const idx=S.events.indexOf(e)
   const [t,o,a,w]=S.bank[e.k][e.q],isErr=err(e)
   const linkedCards=(S.qbank?.cardsForMcq?.[e.k]||[]).map(id=>item(id)).filter(Boolean)
   return '<details class="wrong-item"><summary><span class="w-badge '+(isErr?(e.conf===3?'high':'err'):'ok')+'">'+(isErr?(e.conf===3?'高信心错':'答错'):e.hint?'提示答对':'独立答对')+'</span><b>'+esc(S.names[e.k])+'</b><small>'+e.day+'</small></summary>'+
    box(t+'\n你的选择：'+o.split('|')[e.pick]+'\n正确答案：'+o.split('|')[a]+(e.reason&&e.reason!=='直接作答'?'\n你的理由：'+e.reason:'')+'\n解析：'+w)+
    row(btn('再练这题','q'+e.k,'on')+btn('问 Pi 分析与易混区分','review'+idx)+btn('回原考点',e.k<3?'section1':'read'+e.k,'link'))+
    (linkedCards.length?'<div class="kb-link-strip"><small>关联知识库：</small>'+linkedCards.map(c=>btn(esc(c.name),'read'+c.k,'kb-chip')).join('')+'</div>':'')+
    (isErr?diagnosis(e):'')+'</details>'
  }).join(''):'<p class="muted" style="padding:18px 0">'+(wrongFilter==='all'?'还没有作答记录，先去「内置精练」做几道吧。':'目前没有这类错题，继续保持！')+'</p>'))
}

const slots=()=>rubrics[template].map(s=>'<label class="slot-check"><input type="checkbox"> '+s+'</label>').join('')
const showEvidence=()=>evidence.map((r,i)=>'<details><summary><input type="checkbox" data-eid="'+i+'" '+(r.use?'checked':'')+'> '+esc(r.name+' · '+r.loc)+'</summary>'+box(r.body)+'</details>').join('')
async function update(data){const result=await api('study',data);S=await api('state');kitCache=null;window.renderHarnessWelcome?.();return result}
async function arrange(p){await update({...p,kind:'plan'});render(0)}
async function coach(i){
 if(focusId<0)return toast('本题尚未关联考点，请使用主对话。')
 const m=['带学','精讲','抽背','批改','错因','对照','变式','迁移','制卡'][i]
 if(!$('#key').value&&!S.hasKey)return showSettings()
 if((i===3||i===4)&&!response.trim())return toast('先写下你的作答内容')
 const picked=evidence.filter(r=>r.use)
 if(picked.length>3)return toast('最多勾选三段补充依据')
 if((i===5||i===8)&&!picked.length)return toast('请先在进阶工具中检索并勾选补充材料')
 const question=i===8?'只根据勾选的材料制卡':JSON.stringify({题目:task,作答:response,参考与评分标准:taskSource.slice(0,2200),题型与规则:template+'（'+GRADING_RULES[template].brief+'）',要求:$('#request')?.value||'',答题框架:rubrics[template],变式要求:styles[variantStyle],制卡说明:i===8?'只提炼勾选的补充材料':''})
 busy=true;toast('Pi 正在阅读并批改…')
 try{
  const r=await api('ask',{...providerConfig(),key:$('#key').value,context:true,k:focusId,mode:m,question,ids:picked.map(r=>r.id),history:session.slice(-3).map(h=>[h.input,h.answer])})
  S=await api('state')
  if(i===8){
   if(!r.answer.includes('{'))return toast('未得到有效卡片，请核对所选材料。')
   const card=JSON.parse(r.answer.replace(/^```(?:json)?|```$/g,'').trim())
   draft={...card,subject:item(focusId).subject,source:picked.map(x=>x.name+' '+x.loc).join(' / ')};return render(9)
  }
  if(r.solution||i===7&&!r.answer.includes('证据不足')){
   const keep=evidence;begin(focusId,r.solution?1:3,r.answer,r.solution);evidence=keep;variant=r.solution;render(2);toast('请先作答，再核对要点');return
  }
  session.push({...r,input:question});if(i===4)selectedError=S.desk.categories.find(x=>r.answer.includes(x))||''
  requestText='';if(i===3||i===4)feedback=r.answer
  if(i===1||i===0||i===2&&response.trim())clue=true
  render(2);toast('已完成，记录已保存至知识库')
 }finally{busy=false}
}
function dictate(){
 if(recording){recording.stop();return}
 const R=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!R)return toast('当前浏览器不支持听写，请使用系统听写或键盘')
 const r=recording=new R();r.lang='zh-CN';r.continuous=true
 r.onresult=e=>{if(view!==2||quizTab!==2)return;for(let j=e.resultIndex;j<e.results.length;j++)if(e.results[j].isFinal)response+=e.results[j][0].transcript;$('#response').value=response}
 r.onend=()=>{recording=null;if($('#response'))$('[data-do=dictate]').textContent='语音输入'}
 r.onerror=()=>toast('听写失败，请检查麦克风权限')
 r.start();$('[data-do=dictate]').textContent='停止听写'
}
let pictureTarget
async function studioChange(t){
 if(t.id==='axis'){axis=t.selectedIndex;render(10)}
 if(t.id==='op'){$('#fields').innerHTML=fields(t.selectedIndex);$('#value').textContent=''}
 if(busy)return
 if(t.id==='confirmTopic'&&t.value&&activeExamQ){focusId=+t.value;render(2);return}
 if(t.id==='focus')begin(+t.value)
 if(t.closest('#slots'))checkedSlots=Array.from(document.querySelectorAll('#slots input'),x=>x.checked)
 if(t.id==='rubric'){checkedSlots=[];template=t.value;render(2)}
 if(t.id==='eqSubjSel'){eqSubj=t.value;eqOnly=eqTopicK=null;loadExamBank()}
 if(t.id==='eqSrcSel'){eqSrc=t.value;eqOnly=eqTopicK=null;loadExamBank()}
 if(t.id==='eqTypeSel'){eqType=t.value;eqOnly=eqTopicK=null;loadExamBank()}
 if(t.id==='style')variantStyle=t.selectedIndex
 if(t.id==='cause')selectedError=t.value
 if(t.dataset.eid)evidence[+t.dataset.eid].use=t.checked
 if(t.id==='picture'&&t.files[0]){
  busy=true;toast('在本机识别中文，请稍候…')
  try{const r=await api('ocr',{},t.files[0]);if(!r.body)return toast('未读到文字，请换清晰的正面照片')
  if(pictureTarget==='task'){response='';session=[];clue=false;task=r.body;variant=null;taskSource=item(focusId).answer;revealed=false;feedback='';level=3}else response=r.body
  render(2);toast('识别完成，请核对文字')}finally{busy=false}
 }
}
async function studioClick(a,i){
 const p=S.desk.prefs
 if(a==='kbBrowse'){
  kbBrowse=!kbBrowse
  const toggle=$('.ob-toggle')
  toggle.setAttribute('aria-expanded',String(kbBrowse))
  toggle.lastElementChild.textContent=kbBrowse?'收起 ↑':'展开 ↓'
  return
 }
 if(a.startsWith('kbfold:')){
  ensureKbFolders()
  const name=a.slice(7)
  if(kbOpen.has(name))kbOpen.delete(name);else kbOpen.add(name)
  if($('#kbTreeBody'))$('#kbTreeBody').innerHTML=kbTreeHtml()
  return
 }
 if(a==='kbtoggleall'){
  ensureKbFolders()
  const allOpen=S.desk.subjects.every(s=>kbOpen.has(s))
  if(allOpen){kbOpen.clear()}else{S.desk.subjects.forEach(s=>kbOpen.add(s));kbOpen.add('资料与记录')}
  $('#kbTreeBody').innerHTML=kbTreeHtml()
  const toggle=$('[data-do="kbtoggleall"]')
  toggle.textContent=allOpen?'≡':'−'
  toggle.title=allOpen?'全部展开':'全部收起'
  toggle.setAttribute('aria-label',toggle.title)
  return
 }
 if(a.startsWith('kbview:')||a.startsWith('kbsel')||a==='newCard')kbBrowse=false
 if(a.startsWith('kbview:')){kbView=a.slice(7);return render(5)}
 if(a.startsWith('kbsel')){
  kbView='card';kbId=i
  const t=item(i);if(t){ensureKbFolders();kbOpen.add(t.archived?'已归档':t.subject)}
  return render(5)
 }
 if(a.startsWith('qtab')){if(i===1){eqOnly=eqTopicK=null;eqSrc=eqSubj=eqType='全部';eqQuery='';examBankItems=null}quizTab=i;return render(2)}
 if(a==='eqclear'){eqOnly=eqTopicK=null;return render(2)}
 if(a.startsWith('eqsingle:')){
  const target=findExamQById(i)
  if(!target)return toast('请先刷新题目')
  eqOnly=target;eqTopicK=null;eqSubj=eqSrc=eqType='全部';eqQuery=''
  quizTab=1;examBankItems=null;return render(2)
 }
 if(a.startsWith('eqopen:')){eqOnly=null;eqTopicK=Number(a.slice(7));quizTab=1;examBankItems=null;return render(2)}
 if(a.startsWith('eqpick:')){
  const [,qid,letter]=a.split(':')
  if(eqRevealed[qid]||eqPosting)return
  const q=findExamQById(qid)
  if(q?.qtype==='多选'){
   const cur=new Set((eqPicks[qid]||'').split('').filter(Boolean))
   if(cur.has(letter))cur.delete(letter);else cur.add(letter)
   eqPicks[qid]=[...cur].sort().join('')
  }else eqPicks[qid]=letter
  for(const option of document.querySelectorAll('[data-question="'+qid+'"] .eq-opt')){
   option.classList.toggle('on',eqPicks[qid].includes(option.dataset.do.split(':').at(-1)))
  }
  return
 }
 if(a.startsWith('eqcheck:')){
  const qid=a.slice(8)
  if(!eqPicks[qid])return toast('请先选择你的答案')
  if(eqPosting||eqRevealed[qid])return
  const current=findExamQById(qid)
  if(!current)return toast('请重新打开题目')
  eqPosting=true
  try{
   const result=await api('exam-attempt',{id:+qid,key:current.key,pick:eqPicks[qid],request:crypto.randomUUID(),assisted:!!eqAssisted[qid]})
   eqResult[qid]=result;eqRevealed[qid]=true
   S=await api('state');kitCache=null;window.renderHarnessWelcome?.()
   toast(result.correct==null?'已保存到错题本的待核对区，不计正确率':result.pending?'已加入错题本 · '+result.due+' 再练':'已记录本次作答')
  }finally{eqPosting=false}
  const host=$('#eqListHost');if(host)host.innerHTML=examBankListHtml()
  return
 }
 if(a.startsWith('eqgrade:')){
  const q=findExamQById(a.slice(8))
  if(q){beginExamGrading(q);if(eqAssisted[q.id])clue=true;return}
  return toast('请先刷新题目')
 }
 if(a.startsWith('eqpi:')){
  const q=findExamQById(a.slice(5))
  if(!q)return
  if(!eqRevealed[q.id])return window.askForHint(paperHint(q),document.querySelector('[data-do="eqpi:'+q.id+'"]'))
  const body=[`[${q.source} · ${q.qtype} #${q.qnum} · ${q.subject}]`,q.stem,q.options?.length?q.options.join('\n'):'',eqRevealed[q.id]&&q.answer?'参考答案：'+q.answer.slice(0,400):''].filter(Boolean).join('\n')
  window.openPiContext?.({id:'eq:'+q.id,label:q.source+' #'+q.qnum,draft:'请帮我讲评这道 312 考题，先定位对应知识点，并刻意把最容易混淆的相邻概念做出边界区分：\n\n'+body})
  return
 }
 if(a==='saveRaw'){
  if(!response.trim())return toast('请先作答')
  await api('drills',{op:'raw',id:activeExamQ.id,response,request:crypto.randomUUID()});S=await api('state');return toast('原答已保存，已写入学习日历')
 }
 if(a==='piGrade'){
  if(!response.trim())return toast('请先写出你的作答内容再提交模拟阅卷')
  const rule=GRADING_RULES[template]||GRADING_RULES.概念简答
  window.openPiContext?.({
   id:'grade:'+focusId,
   label:'312 模拟阅卷',
   draft:`请加载 exam-grader 技能，严格按「${template} · 满分 ${rule.full} 分」规则为我模拟阅卷并逐条踩点打分，同时点出易混边界和 1 分钟补写任务：\n\n【题目】\n${task}\n\n【我的作答】\n${response}`+(activeExamQ?.rubric?`\n\n【参考评分细则】\n${activeExamQ.rubric.slice(0,1200)}`:'')
  })
  return
 }
 if(a==='rewriteMiss'){
  if(!response.includes('【补写修正】'))response=(response.trim()?response.trim()+'\n\n':'')+'【补写修正】\n'
  render(2)
  setTimeout(()=>{const el=$('#response');if(el){el.focus();el.selectionStart=el.selectionEnd=el.value.length}},60)
  return
 }
 if(a.startsWith('wfilt:')){wrongFilter=a.slice(6);return render(2)}
 if(a.startsWith('piOral')){
  const t=item(i),c=S.cards[i-3]
  window.openPiContext?.({id:'card:'+i,label:'抽背 · '+t.name,body:[t.subject,t.name,t.level,c?.body||t.answer,c?.trap,c?.recall||t.prompt].filter(Boolean).join('\n'),draft:'请围绕「'+t.name+'」'+(t.prompt?'（'+t.prompt+'）':'')+'先做 1 个不泄底的抽背提问，并准备在我回答后刻意帮我区分相邻易混淆概念。'})
  return
 }
 if(a.startsWith('piFile')){
  const f=S.files[i]
  window.openPiContext?.({id:'file:'+f.name,label:f.name,body:'当前资料：'+f.name+'（共 '+f.n+' 个片段）。请先在上方展开检索并勾选需要对照的原文片段。',file:f.name})
  return
 }
 if(/^diagnose/.test(a)){
  const e=S.events.find(x=>x.id===i),selector='#diag'+i
  const reason=$(selector+' input')?.value?.trim()||$(selector+' select').value
  await update({kind:'diagnose',event:i,k:e.k,cause:$(selector+' select').value,reason})
  $(selector).outerHTML=diagnosis(e);return toast('错因已记录')
 }
 if(a==='replan')return arrange({minutes:+$('#budget').value,subject:$('#major').value,energy:$('#energy').selectedIndex,exam:$('#exam').value,weights:Object.fromEntries(S.desk.subjects.map((s,j)=>[s,+$('#weight'+j).value]))})
 if(a==='pauseDay'||a==='resumeDay')return arrange({...p,pause:a==='pauseDay'})
 if(a==='newCard'){draft={};kbView='new';return render(5)}
 if(a==='storeCard'){const r=await update({kind:'card',name:$('#cardName').value,subject:$('#discipline').value,level:$('#depth').value,prompt:$('#front').value,answer:$('#back').value,source:$('#origin').value});kbView='card';kbId=r.k;ensureKbFolders();kbOpen.add($('#discipline').value);return render(5)}
 if(a==='personalSave'){await update({kind:'personal',k:kbId,body:$('#personal').value});render(5);return toast('个人笔记已保存')}
 if(/^(archive|restore)\d/.test(a)){await update({kind:'mark',k:i,value:a.startsWith('archive')});return render(5)}
 if(/^read\d/.test(a)){kbView='card';kbId=i;const t=item(i);if(t){ensureKbFolders();kbOpen.add(t.archived?'已归档':t.subject)};return render(5)}
 if(/^(train|teach|deep)\d/.test(a)){begin(i,a.startsWith('deep')?3:2);return}
 if(/^redo\d/.test(a)){const r=S.desk.history.find(x=>x.id===i);begin(r.k,3);requestText='围绕原错因换一个场景再考我。'+(r.detail.cause||'');return}
 if(a==='multi'){evidence=await api('lookup',{query:$('#lookup').value});$('#evidence').innerHTML=showEvidence()||box('没有匹配的材料');return}
 if(a==='draftAI'||a.startsWith('coach'))return coach(a==='draftAI'?8:i)
 if(a==='dictate')return dictate()
 if(a==='speak'){if(!window.speechSynthesis)return toast('当前浏览器不支持朗读');speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(task);u.lang='zh-CN';speechSynthesis.speak(u);return}
 if(a.startsWith('photo')){pictureTarget=a==='photoAnswer'?'response':'task';$('#picture').click();return}
 if(a==='clue'){
  clue=true
  const el=$('[data-do=clue]')
  el.textContent=level===3?'试着换一个条件，结论还成立吗？':'先说概念关注什么，再区分相邻概念。'
  el.disabled=true
  return
 }
 if(a==='reveal'){
  if(!response.trim())return toast('先试着写出你的要点，再核对参考答案')
  if(variant){
   const choice=response.trim().toUpperCase().match(/^[ABCD]/)?.[0]
   if(!choice)return toast('请在作答开头写 A、B、C 或 D，再写理由')
   const right=choice===variant[0]
   const r=await update({kind:'review',k:focusId,rating:right?3:1,hint:clue,level:1,response,prompt:task,feedback:variant})
   feedback=(right?'选项正确':'请再检查判断依据')+' · 已记录，下次复习 '+r.due
  }
  revealed=true;return render(2)
 }
 if(/^rate\d/.test(a)){
  const cause=S.desk.categories.includes(selectedError)?selectedError:''
  if(activeExamQ&&focusId<0)return toast('请先确认关联的考点')
  const r=await update({kind:'review',k:focusId,rating:i,hint:clue,level,response,prompt:task,feedback:feedback||taskSource,cause})
  toast('已记录，下次复习 '+r.due);return render(0)
 }
 return atlasClick(a,i)
}

// ---------- 专题 (3D 脑模型 + 混合设计图解 + 专题对照 + 统计计算) ----------
const regions=Object.fromEntries(BRAIN_STRUCTURES.map(s=>[s.id,[s.name,s.func,s.caseText,s.location,s.examTip]]))
const brainById=id=>BRAIN_STRUCTURES.find(s=>s.id===id)||BRAIN_STRUCTURES[0]
let section=0,inside=false,region=0,axis=0
let brainPreset='left',brainOpacity=100,brainSplit=0,brainCutLeft=false,brainLabels=true,brainQuiz=null
const brainGroups=[['皮层与语言',['cortex','language']],['深层与边缘',['deep']],['小脑与脑干',['hindbrain']]]
const comparisons=[
 ['认知发展 · 时间轴',['感知运动阶段','借助动作探索，逐渐形成客体永久性'],['前运算阶段','符号表征发展，容易受单一维度影响'],['具体运算阶段','思维更可逆，能处理具体守恒问题'],['形式运算阶段','可进行假设演绎推理'],[5,6]],
 ['幼儿期 · 同龄断面',['表征','能让积木代表汽车'],['守恒','可能根据水柱高度判断水量'],['观点采择','可能误以为对面的人看到和自己一样的景象'],['实验控制','避免提问措辞暗示正确答案'],[5,12]],
 ['皮亚杰 · 理论与方法',['发展心理学','用去中心化、可逆性解释判断变化'],['教育心理学','安排真实操作，让儿童说明理由'],['实验心理学','改变容器形状，保持液体总量不变'],['测量学','多个任务取样，避免一次失误代表整体能力'],[5,12,16]],
 ['提取练习 · 跨科设计',['普心','把记忆提取与再次阅读区分开'],['实验','随机分组，设置等时长学习与前后测'],['统计','比较两组的前后变化差异'],['测量','检查两次测验难度与分数解释的可比性'],[3,1,2,14,15]],
 ['实验范式 · 操作与结论',['误导信息','操纵事后问题措辞，比较后续记忆报告'],['守恒任务','改变外观，询问数量是否改变及理由'],['操作性条件作用','记录行为后果与后续行为出现频率'],['顺序平衡','让不同被试经历不同的条件次序以分散顺序影响'],[4,5,7,12]]
]
function atlas(){
 return '<div class="page-head"><div><h1>互动专题</h1><p>从脑区、人物和实验三个角度复习。</p></div></div>'+
  '<div class="tabs">'+['3D 脑模型','心理学家','实验范式'].map((s,i)=>btn(s,'section'+i,section===i?'on':'')).join('')+'</div>'+
  [brain,focusSpecial,focusSpecial,learn,compare,mathPage][section]()
}
function brainToolbarHtml(){
 const presets=[['left','左外侧'],['right','右外侧'],['sagittal','矢状切面'],['xray','透视深层'],['top','顶部俯视']]
 return '<div class="brain-bar"><div class="brain-presets">'+presets.map(([k,l])=>btn(l,'bpreset:'+k,brainPreset===k?'on':'')).join('')+'</div><div class="brain-modes">'+btn(brainLabels?'隐藏标签':'显示标签','blabels',brainLabels?'on':'')+btn(brainQuiz?'退出自测':'定位自测','bquiz',brainQuiz?'primary':'on')+'</div></div>'
}
function brainPillsHtml(){
 if(brainQuiz&&brainQuiz.pickedId<0)return '<small class="brain-quiz-hint">定位自测中已隐藏结构名称，请直接旋转、透视并点击上方 3D 脑模型作答。</small>'
 const weak=id=>!!S.desk.weak[id]
 return brainGroups.map(([label,gs])=>'<div class="brain-group"><small>'+label+'</small><div class="brain-chips">'+BRAIN_STRUCTURES.filter(s=>gs.includes(s.group)).map(s=>'<button type="button" data-do="region'+s.id+'" class="brain-chip'+(!brainQuiz&&s.id===region?' on':'')+(weak(s.id)?' weak':'')+'"><i class="dot" style="background:'+(weak(s.id)?'#f06074':s.color)+'"></i>'+esc(s.name)+'</button>').join('')+'</div></div>').join('')
}
function brainInfoHtml(){
 const weak=id=>!!S.desk.weak[id]
 if(brainQuiz){
  const q=brainQuiz,target=brainById(q.targetId),picked=q.pickedId>=0?brainById(q.pickedId):null
  const layerName=target.group==='deep'?'深层与边缘系统（试试「矢状切面」或「透视深层」）':target.group==='language'?'左半球语言功能区（切到「左外侧」）':target.group==='hindbrain'?'后脑与中枢（可看底部或矢状切面）':'大脑皮层外侧面'
  return '<div class="tag">312 定位自测　·　已答对 '+q.score+' / '+q.total+'</div>'+
   '<h2>根据症状在 3D 脑中点选脑区</h2>'+
   box(target.caseText)+
   '<p>拖动旋转 3D 模型，必要时切换「矢状切面」或拉低「皮层不透明」，直接点击对应脑区作答。</p>'+
   (q.pickedId<0
    ? (q.hint?box('分层提示：'+layerName):'')+row(btn('给一条分层提示','bquizHint','on')+btn('换一题','bquizNext'))
    : '<div class="box '+(q.ok?'brain-ok':'brain-err')+'">'+(q.ok?'✓ 定位准确！正是「'+esc(target.name)+'」':'✕ 你点选了「'+esc(picked.name)+'」，正确答案是「'+esc(target.name)+'」')+'</div>'+
      '<p><b>空间位置：</b>'+esc(target.location)+'</p>'+
      '<p><b>核心功能：</b>'+esc(target.func)+'</p>'+
      '<div class="brain-tip"><small>'+esc(target.examTip)+'</small></div>'+
      row(btn('下一题 →','bquizNext','primary')+btn(weak(target.id)?'取消薄弱':'标为薄弱','flagBrain','on')+btn('加入复习','brainCard'))
   )
 }
 const r=brainById(region)
 return '<div class="tag">L1 定位 → L2 功能 → L3 分析</div>'+
  '<h2 class="brain-title"><i class="dot" style="background:'+(weak(r.id)?'#f06074':r.color)+'"></i>'+esc(r.name)+' <small>'+esc(r.en)+'</small></h2>'+
  '<p class="brain-loc"><b>空间位置：</b>'+esc(r.location)+'</p>'+
  box(r.func)+
  '<h3>根据表现推测受影响的功能</h3><p>'+esc(r.caseText)+'</p>'+
  '<div class="brain-tip"><small>'+esc(r.examTip)+'</small></div>'+
  row(btn(weak(r.id)?'取消薄弱':'标为薄弱','flagBrain','on')+btn('加入复习','brainCard'))+
  '<a href="https://openstax.org/books/psychology-2e/pages/3-4-the-brain-and-spinal-cord" target="_blank" rel="noreferrer">OpenStax · 3.4 ↗</a>'
}
function brain(){
 return '<div class="grid brain-layout">'+
  panel('<div id="brainBar">'+brainToolbarHtml()+'</div>'+
   '<div id="brainStage" class="brain-stage"><div class="brain-canvas"></div><div class="brain-labels"></div><div class="brain-loading">正在构建 3D 脑模型…</div><div class="brain-compass">拖动 360° 旋转 · 按住 Alt / Option 滚轮缩放 · 点击脑区查看 · 双击复位</div></div>'+
   '<div class="brain-sliders"><label><span>皮层不透明 <b id="bOpVal">'+brainOpacity+'%</b></span><input id="bOpacity" type="range" min="15" max="100" value="'+brainOpacity+'"></label><label><span>半球分离 <b id="bSplitVal">'+brainSplit+'%</b></span><input id="bSplit" type="range" min="0" max="100" value="'+brainSplit+'"></label></div>'+
   '<div id="brainPills" class="brain-pills">'+brainPillsHtml()+'</div>')+
  panel('<div id="brainInfo">'+brainInfoHtml()+'</div>')+'</div>'
}
function refreshBrainUI(focus=false){
 if(view!==10||section!==0)return
 if($('#brainBar'))$('#brainBar').innerHTML=brainToolbarHtml()
 if($('#brainPills'))$('#brainPills').innerHTML=brainPillsHtml()
 if($('#brainInfo'))$('#brainInfo').innerHTML=brainInfoHtml()
 if($('#bOpacity')){$('#bOpacity').value=brainOpacity;$('#bOpVal').textContent=brainOpacity+'%'}
 if($('#bSplit')){$('#bSplit').value=brainSplit;$('#bSplitVal').textContent=brainSplit+'%'}
 syncBrain3D({
  selected:region,weak:S.desk.weak,showLabels:brainLabels,
  quizMode:!!brainQuiz,
  quizCorrectId:brainQuiz&&brainQuiz.pickedId>=0?brainQuiz.targetId:-1,
  quizWrongId:brainQuiz&&brainQuiz.pickedId>=0&&!brainQuiz.ok?brainQuiz.pickedId:-1,
  focus
 })
}
function nextBrainQuiz(){
 const asked=brainQuiz?.asked||[]
 let pool=BRAIN_STRUCTURES.filter(s=>!asked.includes(s.id))
 if(!pool.length){pool=BRAIN_STRUCTURES;asked.length=0}
 const pick=pool[Math.floor(Math.random()*pool.length)]
 asked.push(pick.id)
 brainQuiz={targetId:pick.id,pickedId:-1,ok:false,hint:false,score:brainQuiz?.score||0,total:brainQuiz?.total||0,asked}
 region=pick.id
 refreshBrainUI(false)
}
function selectBrainRegion(id){
 if(brainQuiz){
  if(brainQuiz.pickedId>=0)return
  brainQuiz.pickedId=id
  brainQuiz.ok=id===brainQuiz.targetId
  brainQuiz.total++
  if(brainQuiz.ok)brainQuiz.score++
  region=brainQuiz.targetId
  refreshBrainUI(true)
  if(!brainQuiz.ok){
   const t=brainById(brainQuiz.targetId)
   if(t.deep)setBrain3DPreset(t.preferCut?'sagittal':'xray')
  }
  return
 }
 region=id
 refreshBrainUI(true)
}
function mountBrainUI(){
 const stage=$('#brainStage')
 if(!stage)return
 mountBrain3D(stage,{
  selected:region,weak:S.desk.weak,
  opacity:brainOpacity/100,split:brainSplit/100,cutLeft:brainCutLeft,
  showLabels:brainLabels,quizMode:!!brainQuiz,preset:brainPreset,
  onSelect:selectBrainRegion,
  onViewChange:v=>{
   brainOpacity=Math.round((v.opacity??1)*100)
   brainSplit=Math.round((v.split??0)*100)
   brainCutLeft=!!v.cutLeft
   brainPreset=v.preset||brainPreset
   if($('#brainBar'))$('#brainBar').innerHTML=brainToolbarHtml()
   if($('#bOpacity')){$('#bOpacity').value=brainOpacity;$('#bOpVal').textContent=brainOpacity+'%'}
   if($('#bSplit')){$('#bSplit').value=brainSplit;$('#bSplitVal').textContent=brainSplit+'%'}
  }
 })
}
function compare(){
 const a=comparisons[axis]
 return panel('<div class="row"><select id="axis" class="inline-select">'+opts(comparisons.map(x=>x[0]),a[0])+'</select><span class="kb-links">关联考点：'+a.at(-1).map(id=>btn(esc(item(id).name),'read'+id,'link')).join(' · ')+'</span></div>'+
  a.slice(1,-1).map(([x,y])=>'<div class="line"><b>'+x+'</b><input placeholder="先合书写出对应内容"><details><summary>核对答案</summary>'+box(y)+'</details></div>').join(''))
}
const calcs=[['z','标准分','原始分','均值','标准差'],['normal','正态左尾概率','上界','均值','标准差'],['t','配对 t 值','平均差','配对数','差值标准差'],['d','信号检测 d′','击中率 (0,1)','虚报率 (0,1)','无需填写']]
function mathPage(){
 return '<div class="grid">'+panel('<h3>统计方法选型</h3><select id="design">'+opts(['两独立组','两次配对观测','三个及以上独立组','同人三个及以上条件','组别 × 前后测'])+'</select><div id="decision"></div>'+btn('查看推荐方法','chooseMethod','on')+'<p class="muted">先检查独立性、异常值与分布假设，配对设计重点关注差值分布。</p>')+
 panel('<h3>本地统计计算器</h3><select id="op">'+opts(calcs.map(x=>x[1]))+'</select><div id="fields">'+fields(0)+'</div>'+btn('计算','compute','primary')+'<div id="value"></div>')+'</div>'
}
const fields=i=>calcs[i].slice(2).map((x,j)=>i===3&&j===2?'':'<label>'+x+'<input type="number" step="any" id="num'+j+'"></label>').join('')
async function atlasClick(a,i){
 if(a.startsWith('section')){section=i;render(10)}
 if(a.startsWith('bpreset:')){brainPreset=a.slice(8);setBrain3DPreset(brainPreset);return}
 if(a==='blabels'){brainLabels=!brainLabels;setBrain3DState({showLabels:brainLabels});return refreshBrainUI(false)}
 if(a==='bquiz'){if(brainQuiz){brainQuiz=null;refreshBrainUI(false)}else{brainQuiz={targetId:0,pickedId:-1,ok:false,hint:false,score:0,total:0,asked:[]};nextBrainQuiz()};return}
 if(a==='bquizHint'&&brainQuiz){brainQuiz.hint=true;return refreshBrainUI(false)}
 if(a==='bquizNext'&&brainQuiz){return nextBrainQuiz()}
 if(a.startsWith('region')){return selectBrainRegion(i)}
 if(a==='flagBrain'){const k=brainQuiz?brainQuiz.targetId:region;await update({kind:'brain',k,value:!S.desk.weak[k]});return refreshBrainUI(false)}
 if(a==='brainCard'){const r=brainById(brainQuiz?brainQuiz.targetId:region);draft={subject:'普通心理学',name:r.name,prompt:r.caseText+' 可能涉及哪一脑结构及功能？',answer:r.name+'（'+r.en+'）· '+r.func+'\n定位：'+r.location,source:'专题地图 3D 脑模型 · OpenStax 3.4'};render(9)}
 if(a==='chooseMethod')$('#decision').innerHTML=box(['独立样本 t 检验（方差不齐时可选 Welch t）。','配对样本 t 检验（检验差值均值是否为零）。','单因素组间方差分析（方差不齐可选 Welch ANOVA）。','单因素重复测量方差分析（检查球形性并按需校正）。','混合设计方差分析（重点检验组别 × 时间的交互作用）。'][$('#design').selectedIndex])
 if(a==='compute'){
  const op=calcs[$('#op').selectedIndex][0],v=[0,1,2].map(i=>$('#num'+i)?.value??'0')
  if(v.includes(''))return toast('请先填写数据')
  const r=await api('calc',{op,x:+v[0],y:+v[1],z:+v[2]});$('#value').innerHTML=box(['(X − μ) / σ','P(X ≤ x)','平均差 / (差值标准差 / √n)','Φ⁻¹(H) − Φ⁻¹(F)'][$('#op').selectedIndex]+' = '+r.result)
 }
}

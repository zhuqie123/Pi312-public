let requestText='',checkedSlots=[]
let kbVault='major',kbView='mindmap',kbId=3,kbSubj='',kbChap='',kbOpen=null,kbChapOpen=new Set(),kbBrowse=true,kbMdEdit=false,kbEditVersion='',kbLinkForm=false
let quizTab=0,wrongFilter='wrong'
const emptyMistakeDraft=(subject='')=>({subject,sourceLabel:'',stem:'',myAnswer:'',rightAnswer:'',cause:'',topicK:'',highConf:false})
let mbVault='all',mbStatus='active',mbCause='全部',mbAdding=false,mbDraft=emptyMistakeDraft()
let kbQuestionsCache={},kbSourceAnalysis=null,kbSourceVault='',kbAutoOnUpload=true,examBankItems=null,eqSubj='全部',eqSrc='全部',eqType='全部',eqQuery='',eqTopicK=null,eqPicks={},eqRevealed={},activeExamQ=null
function kbVaultList(){
 const pages=S?.examProfile?.subjectPages||[]
 const active=S?.desk?.list?.filter(t=>!t.archived&&!t.demoOnly)||[]
 if(!pages.length)return [{id:'major',name:'专业课知识库',short:'专业课知识库',subjects:S?.desk?.subjects||[],count:active.length}]
 return pages.map(p=>{
  const subSet=new Set(p.subjects||[])
  const extraSubs=[...new Set(active.filter(t=>t.vault===p.id&&!subSet.has(t.subject)).map(t=>t.subject))]
  const allSubjs=[...(p.subjects||[]),...extraSubs]
  const count=active.filter(t=>t.vault===p.id||allSubjs.includes(t.subject)).length
  const label=p.id==='major'?'专业课知识库':p.id==='foreign'?'外语知识库 · '+p.title:'政治知识库'
  return {id:p.id,name:p.id==='major'?'专业课知识库':p.id==='foreign'?'外语知识库':'政治知识库',short:label,subtitle:p.subtitle,subjects:allSubjs,count}
 })
}
function activeKbVaultMeta(){
 const list=kbVaultList()
 const hit=list.find(v=>v.id===kbVault)||list[0]
 kbVault=hit.id
 return hit
}
function vaultForSubject(sub){
 const list=kbVaultList()
 const hit=list.find(v=>v.subjects.includes(sub))
 if(hit)return hit.id
 if(String(sub||'').includes('政治'))return 'politics'
 if(/英语|日语|俄语|法语|德语|外语/.test(String(sub||'')))return 'foreign'
 return list[0]?.id||'major'
}
async function loadSourceAnalysis(force=false){
 const v=activeKbVaultMeta().id
 if(kbSourceAnalysis&&kbSourceVault===v&&!force)return
 try{
  kbSourceAnalysis=await api('kb-compile',{op:'analyze',vault:v})
  kbSourceVault=v
  const host=$('#kbSourcePanel');if(host&&view===5&&kbView==='files')host.innerHTML=kbSourceAnalysisHtml()
 }catch{}
}
function kbSourceAnalysisHtml(){
 if(!kbSourceAnalysis)return '<p class="muted" style="margin:8px 0">正在扫描资料目录层级与主干适合度…</p>'
 const a=kbSourceAnalysis
 const recs=Object.entries(a.recommendedBySubject||{})
 const metaByName=new Map((a.sources||[]).map(s=>[s.name,s]))
 return '<div class="kb-compile-box">'+
  '<div class="rm-head"><div class="rm-head-l"><h3>资料建库</h3><span class="rm-phase-pill">主干 '+a.backboneCandidates+' · 补充 '+a.supplementSources+' · 真题 '+a.examSources+'</span></div>'+
  '<div class="rm-ops">'+btn('AI 建库','kbAiCompile','primary')+btn('本地建库','kbLocalCompile','on')+'</div></div>'+
  (recs.length?'<div class="kb-bb-list">'+recs.slice(0,7).map(([sub,r])=>'<div class="kb-bb-row"><b>'+esc(sub)+'</b><span class="mem-badge reason">主干：'+esc(r.recommendedBackbone.name)+'</span><small>'+r.recommendedBackbone.chapterCount+' 章 · '+r.recommendedBackbone.nodeCount+' 节'+(r.supplements.length?' · 补充 '+r.supplements.length:'')+'</small></div>').join('')+'</div>':'<p class="muted" style="margin:4px 0 0">上传教材或讲义后即可自动建库。</p>')+
 '</div>'+
 '<div class="line"><h3>已上传资料 <small>('+S.files.length+')</small></h3>'+
 S.files.map((f,i)=>{
  const m=metaByName.get(f.name)
  const roleBadge=m?'<span class="mem-badge '+(m.role==='backbone'?'reason':m.role==='exam_paper'?'kind-followup':'subj')+'">'+esc(m.roleLabel)+'</span>':''
  const subMeta=m&&m.chapterCount?' · '+m.chapterCount+'章/'+m.nodeCount+'节':''
  return '<div class="line">'+row('<span><b>'+esc(f.name)+'</b> '+roleBadge+' <small>'+f.n+'段'+subMeta+'</small></span><span class="kb-file-ops">'+(m&&m.role!=='exam_paper'?btn('入库','kbCompileOne:'+i,''):'')+btn('问 AI','piFile'+i,'on')+'</span>')+'</div>'
 }).join('')+'</div>'
}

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
 const mcqKs=(S.qbank?.mcqForCard?.[kVal]||[]).filter(mk=>mk!==kVal)
 const exams=kbQuestionsCache[kVal]
 const expectedCnt=S.qbank?.byK?.[kVal]||0
 if(!mcqKs.length&&!expectedCnt&&(!exams||!exams.length))return ''
 let html=''
 if(mcqKs.length){
  html+='<div class="kb-q-row"><small>延伸选择题：</small>'+mcqKs.map(mk=>btn(esc(S.names[mk])+' →','q'+mk,'on')).join('')+'</div>'
 }
 if(!exams&&expectedCnt){
  html+='<p class="muted">正在加载关联的 '+expectedCnt+' 道本地真题与模考题…</p>'
 }else if(exams?.length){
  html+='<div class="kb-q-list">'+exams.slice(0,5).map(q=>'<div class="kb-q-item">'+
   '<div class="kb-q-head"><span class="mem-badge">'+esc(q.source)+' · '+esc(q.qtype)+' #'+q.qnum+'</span>'+(q.rubric?'<span class="mem-badge reason">含评分标准</span>':q.answer?'<span class="mem-badge subj">含答案</span>':'')+'</div>'+
   '<p>'+esc(q.stem.slice(0,150))+(q.stem.length>150?'…':'')+'</p>'+
   '<div class="kb-q-ops">'+
    ((q.qtype==='简答'||q.qtype==='综合')?btn('AI 阅卷','eqgrade:'+q.id,'primary'):btn('做题','eqsingle:'+q.id,'on'))+
    btn(eqRevealed[q.id]?'讲评':'提示','eqpi:'+q.id,'')+
   '</div></div>').join('')+'</div>'
  if(expectedCnt>5)html+=btn('全部 '+expectedCnt+' 题','eqopen:'+kVal,'link')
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

// ---------- Unified 知识库 (Chapter Mind-Map + Markdown Nodes + Question-Backed Backlinks) ----------
function chapterOfTopic(t){
 if(!t)return '核心专题'
 if(t.chapter&&t.chapter.trim())return t.chapter.trim()
 const zhNum=['','一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八','十九','二十']
 const name=String(t.name||'')
 if(/^(导图框架|真题主观题|模考评分标准)/.test(name))return '总纲与真题框架'
 const m=name.match(/(第[一二三四五六七八九十百0-9]+章[\s·]*[^\s（(·]{1,14})/)
 if(m)return m[1].replace(/\s+/g,' ')
 const subOutline=(S.calendar?.outline||[]).find(o=>o.name===t.subject)
 if(subOutline){
  const hay=name+' '+(t.prompt||'')
  for(let idx=0;idx<subOutline.chapters.length;idx++){
   const c=subOutline.chapters[idx]
   const cCore=c.name.replace(/心理学|概述|的基本/g,'').trim()
   if((cCore.length>=2&&hay.includes(cCore))||c.sections.some(sec=>sec.length>=2&&hay.includes(sec))){
    return '第'+(zhNum[idx+1]||(idx+1))+'章 '+c.name
   }
  }
 }
 return '核心专题'
}
function shortNodeName(t,chap){
 let n=String(t.name||'')
 n=n.replace(/^速背\s*[·・]\s*/,'')
 if(chap&&/^第/.test(chap)&&n.startsWith(chap)){
  const rest=n.slice(chap.length).replace(/^[\s·・（(]+|[）)]+$/g,'')
  if(!rest)return n
  if(/^\d+条$/.test(rest))return '速背要点（'+rest+'）'
  return rest
 }
 return n
}
function activeGradingRules(){
 return (S?.examProfile?.rubrics&&Object.keys(S.examProfile.rubrics).length)?S.examProfile.rubrics:GRADING_RULES
}
function kbChaptersFor(subject,items){
 const explicitChaps=[]
 for(const t of items){
  const m=String(t.name||'').match(/(第[一二三四五六七八九十百0-9]+章[\s·]*[^\s（(·]{1,14})/)
  if(m){const cn=m[1].replace(/\s+/g,' ');if(!explicitChaps.includes(cn))explicitChaps.push(cn)}
 }
 const map=new Map()
 // Seed chapters from active exam profile outline when a discipline has no cards yet
 if(!items.length){
  const outSub=(S.calendar?.outline||[]).find(o=>o.name===subject)
  if(outSub)for(const c of outSub.chapters)map.set(c.name,[])
 }
 for(const t of items){
  let ch=chapterOfTopic(t)
  if(ch==='核心专题'&&explicitChaps.length){
   const hay=(t.name||'')+' '+(t.prompt||'')+' '+(t.answer||'').slice(0,120)
   const hit=explicitChaps.find(cn=>{const core=cn.replace(/^第[一二三四五六七八九十百0-9]+章\s*/,'').trim();return core.length>=2&&hay.includes(core)})
   if(hit)ch=hit
  }
  if(!map.has(ch))map.set(ch,[])
  map.get(ch).push(t)
 }
 const list=[...map.entries()].map(([name,nodes])=>({name,nodes}))
 const rank=n=>{
  if(n==='总纲与真题框架')return 998
  if(n==='核心专题')return 999
  const numMap={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,十一:11,十二:12,十三:13,十四:14,十五:15}
  const m=n.match(/第([0-9]+|[一二三四五六七八九十]+)章/)
  if(m)return Number(m[1])||numMap[m[1]]||50
  return 200
 }
 return list.sort((a,b)=>rank(a.name)-rank(b.name)||a.name.localeCompare(b.name,'zh'))
}
function ensureKbSelection(){
 const vm=activeKbVaultMeta()
 const validSubjs=vm.subjects.length?vm.subjects:(S.desk.subjects||[])
 const active=S.desk.list.filter(t=>!t.archived&&!t.demoOnly&&(t.vault===vm.id||validSubjs.includes(t.subject)))
 if(!kbSubj||!validSubjs.includes(kbSubj)){
  const t=active.find(x=>x.k===kbId)||active[0]
  kbSubj=(t&&validSubjs.includes(t.subject))?t.subject:validSubjs[0]||''
 }
 const subItems=active.filter(x=>x.subject===kbSubj)
 const chs=kbChaptersFor(kbSubj,subItems)
 if(!kbChap||!chs.some(c=>c.name===kbChap)){
  const t=subItems.find(x=>x.k===kbId)||subItems[0]
  kbChap=t?chapterOfTopic(t):(chs[0]?.name||'核心专题')
 }
}
function ensureKbFolders(){
 ensureKbSelection()
 if(!kbOpen){
  kbOpen=new Set([kbSubj])
  kbChapOpen.add(kbSubj+'::'+kbChap)
 }
}
function defaultNodeMarkdown(t){
 if(t.markdown&&t.markdown.trim())return t.markdown
 const c=S.cards[t.k-3]
 const parts=[]
 parts.push('## 核心要点\n\n'+(c?.body||t.answer||'').trim())
 if(c?.trap)parts.push('> [!warning] 易混提醒\n> '+c.trap.replace(/\n/g,'\n> '))
 const rec=(c?.recall||t.prompt||'').trim()
 if(rec)parts.push('## 闭卷抽背\n\n'+rec+(c?.answer?'\n\n**参考要点：**\n'+c.answer:''))
 if(t.personal&&t.personal.trim())parts.push('## 我的理解与口诀\n\n'+t.personal.trim())
 return parts.join('\n\n')
}
function renderKbMd(raw){
 const byName=new Map(S.desk.list.filter(x=>!x.archived).map(x=>[x.name,x.k]))
 const fmt=s=>esc(s)
  .replace(/\[\[([^\]]+)\]\]/g,(_,name)=>{
   const mb=name.match(/^MB-(\d+)(?:_|$)/)
   if(mb)return '<button type="button" class="kb-wikilink" data-do="mb:show:'+Number(mb[1])+'">错题 #'+Number(mb[1])+'</button>'
   const hitK=byName.get(name.split('|')[0].trim())
   return hitK!=null?'<button type="button" class="kb-wikilink" data-do="kbsel'+hitK+'">[['+esc(name.trim())+']]</button>':'<span class="kb-wikilink is-missing">[['+esc(name.trim())+']]</span>'
  })
  .replace(/`([^`]+)`/g,'<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
 const lines=String(raw||'').split('\n')
 let html='',inList=false,inCallout=false
 const closeList=()=>{if(inList){html+='</ul>';inList=false}}
 const closeCallout=()=>{if(inCallout){html+='</div>';inCallout=false}}
 for(const line of lines){
  const t=line.trim()
  if(!t){closeList();closeCallout();continue}
  if(/^>\s*\[!warning\]\s*/i.test(t)){
   closeList();closeCallout();inCallout=true
   html+='<div class="box kb-trap"><b>'+esc(t.replace(/^>\s*\[!warning\]\s*/i,'')||'易混提醒')+'</b>'
   continue
  }
  if(/^>\s?/.test(t)){
   closeList()
   if(!inCallout){inCallout=true;html+='<div class="box kb-trap">'}
   html+='<p>'+fmt(t.replace(/^>\s?/,''))+'</p>'
   continue
  }
  closeCallout()
  if(/^###\s+/.test(t)){closeList();html+='<h4>'+fmt(t.slice(4))+'</h4>';continue}
  if(/^##\s+/.test(t)){closeList();html+='<h3>'+fmt(t.slice(3))+'</h3>';continue}
  if(/^#\s+/.test(t)){closeList();html+='<h3>'+fmt(t.slice(2))+'</h3>';continue}
  if(/^[-*•]\s+/.test(t)){if(!inList){html+='<ul>';inList=true}html+='<li>'+fmt(t.slice(2))+'</li>';continue}
  closeList()
  html+='<p>'+fmt(t)+'</p>'
 }
 closeList();closeCallout()
 return html||'<p class="muted">暂无内容，点上方「编辑 Markdown」开始整理。</p>'
}
function allBacklinksFor(t){
 const map=new Map()
 // 1. Question-backed & manual links from qbank graph
 for(const edge of (S.qbank?.linksByK?.[t.k]||[])){
  map.set(edge.toK,{...edge})
 }
 // 2. [[Wikilinks]] from Markdown / personal notes
 const mdSelf=(t.markdown||'')+'\n'+(t.personal||'')
 for(const other of S.desk.list){
  if(other.k===t.k||other.archived)continue
  const mdOther=(other.markdown||'')+'\n'+(other.personal||'')
  const wikiHit=mdSelf.includes('[['+other.name+']]')||mdOther.includes('[['+t.name+']]')
  if(wikiHit&&!map.has(other.k)){
   map.set(other.k,{toK:other.k,name:other.name,subject:other.subject,kind:'wiki',evidence:'Markdown [[双链]] 互引',questions:[],manualIds:[]})
  }
 }
 return [...map.values()]
}

function kbTreeHtml(){
 ensureKbFolders()
 const vm=activeKbVaultMeta()
 const vaultSubjs=vm.subjects.length?vm.subjects:S.desk.subjects
 const d=S.desk,q=filter.trim()
 const match=t=>!q||[t.subject,chapterOfTopic(t),t.name,t.answer,t.personal,t.markdown].join('').includes(q)
 const inVault=t=>t.vault===vm.id||vaultSubjs.includes(t.subject)
 const activeList=d.list.filter(t=>!t.archived&&!t.demoOnly&&inVault(t))
 const archivedList=d.list.filter(t=>t.archived&&!t.demoOnly&&inVault(t)&&match(t))
 const caret=open=>'<svg class="tree-caret'+(open?' open':'')+'" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5 8 6 4 9.5"/></svg>'
 const folderIcon='<svg class="tree-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z"/></svg>'
 const mapIcon='<svg class="tree-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 11.2 16.5 7M7.5 12.8 16.5 17"/></svg>'
 const fileIcon='<svg class="tree-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6zM14 3v5h5"/></svg>'

 let html=''
 for(const sub of vaultSubjs){
  const items=activeList.filter(t=>t.subject===sub&&match(t)).sort((a,b)=>a.k-b.k)
  if(q&&!items.length)continue
  const open=!!q||kbOpen.has(sub)
  const chaps=kbChaptersFor(sub,items)
  html+='<div class="tree-group">'+
   '<button type="button" class="tree-folder" data-do="kbfold:'+esc(sub)+'">'+caret(open)+folderIcon+'<span class="tree-name">'+esc(sub)+'</span><small class="tree-count">'+items.length+'</small></button>'+
   (open?'<div class="tree-children">'+chaps.map(ch=>{
    const ck=sub+'::'+ch.name
    const cOpen=!!q||kbChapOpen.has(ck)
    const isMapOn=kbView==='mindmap'&&kbSubj===sub&&kbChap===ch.name
    return '<div class="tree-chap-group">'+
     '<div class="tree-chap-row'+(isMapOn?' on':'')+'">'+
      '<button type="button" class="tree-chap-toggle" data-do="kbchapfold:'+esc(ck)+'" title="展开/收起节点">'+caret(cOpen)+'</button>'+
      '<button type="button" class="tree-chap-btn" data-do="kbmap:'+esc(ck)+'" title="查看本章思维导图">'+mapIcon+'<span class="tree-name">'+esc(ch.name)+'</span><small class="tree-count">'+ch.nodes.length+'</small></button>'+
     '</div>'+
     (cOpen?'<div class="tree-children tree-nodes">'+ch.nodes.map(t=>'<button type="button" data-do="kbsel'+t.k+'" class="tree-file'+(kbView==='card'&&kbId===t.k?' on':'')+'" title="'+esc(t.name)+'.md"><i class="tree-dot st-'+({已通关:'ok',模糊:'mid',未学:'new'})[t.status]+'"></i><span class="tree-name">'+esc(shortNodeName(t,ch.name))+'</span><small class="tree-lvl">.md</small></button>').join('')+'</div>':'')+
    '</div>'
   }).join('')+'</div>':'')+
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
   (archOpen?'<div class="tree-children">'+archivedList.map(t=>'<button type="button" data-do="kbsel'+t.k+'" class="tree-file archived'+(kbView==='card'&&kbId===t.k?' on':'')+'"><i class="tree-dot st-new"></i><span class="tree-name">'+esc(t.name)+'</span></button>').join('')+'</div>':'')+
  '</div>'
 }
 return html||'<p class="muted tree-empty">没有匹配的节点</p>'
}

function kbMindMapPane(){
 ensureKbSelection()
 const active=S.desk.list.filter(t=>!t.archived&&t.subject===kbSubj)
 const chaps=kbChaptersFor(kbSubj,active)
 const curChap=chaps.find(c=>c.name===kbChap)||chaps[0]
 if(!curChap)return '<p class="muted">当前学科暂无章节节点，点右上角「+ 新节点」创建。</p>'
 kbChap=curChap.name
 const nodes=curChap.nodes
 const passed=nodes.filter(n=>n.status==='已通关').length

 // Collect unique question-backed links touching any node in this chapter
 const pairMap=new Map()
 for(const n of nodes){
  for(const lk of allBacklinksFor(n)){
   const key=Math.min(n.k,lk.toK)+':'+Math.max(n.k,lk.toK)
   if(!pairMap.has(key))pairMap.set(key,{from:n,toK:lk.toK,toName:lk.name,toSubj:lk.subject,kind:lk.kind,evidence:lk.evidence,questions:lk.questions||[]})
  }
 }
 const pairs=[...pairMap.values()].slice(0,8)

 const vm=activeKbVaultMeta()
 return '<div class="ob-crumb"><span>'+esc(vm.name)+' <i>/</i> '+esc(kbSubj)+' <i>/</i> <b>'+esc(curChap.name)+'</b></span><div class="ob-meta">'+
  btn('同步 .md','kbSyncDisk','link')+
  btn('+ 节点','newNodeInChap','primary')+
 '</div></div>'+
 '<div class="mm-stage">'+
  '<div class="mm-root">'+
   '<small>'+esc(kbSubj)+'</small>'+
   '<b>'+esc(curChap.name)+'</b>'+
   '<span>'+nodes.length+' 节点 · '+passed+' 通关</span>'+
  '</div>'+
  '<div class="mm-branches">'+
   nodes.map(n=>{
    const qCnt=(S.qbank?.byK?.[n.k]||0)+((S.qbank?.mcqForCard?.[n.k]||[]).filter(mk=>mk!==n.k).length)
    const lkCnt=allBacklinksFor(n).length
    const wCnt=n.wrongCount||0
    const preview=String(n.markdown||S.cards[n.k-3]?.body||n.answer||'').replace(/[#>*`]/g,'').replace(/\s+/g,' ').slice(0,48)
    return '<div class="mm-branch"><button type="button" class="mm-node'+(wCnt?' has-err':'')+'" data-do="kbsel'+n.k+'">'+
     '<div class="mm-node-top"><i class="tree-dot st-'+({已通关:'ok',模糊:'mid',未学:'new'})[n.status]+'"></i><b>'+esc(shortNodeName(n,curChap.name))+'</b><span class="mm-md-tag">.md</span></div>'+
     (preview?'<p>'+esc(preview)+'…</p>':'')+
     '<div class="mm-node-meta"><span>'+n.level+'</span>'+(wCnt?'<span class="mm-err-badge">错 '+wCnt+'</span>':'')+(qCnt?'<span>题 '+qCnt+'</span>':'')+(lkCnt?'<span class="mm-lk-badge">⇄ '+lkCnt+'</span>':'')+'</div>'+
    '</button></div>'
   }).join('')+
   '<div class="mm-branch"><button type="button" class="mm-node mm-add-node" data-do="newNodeInChap">+ 添加节点</button></div>'+
  '</div>'+
 '</div>'+
 '<div class="rm-section kb-graph-sec">'+
  '<div class="rm-head"><div class="rm-head-l"><h3>本章题目双链</h3><small>同题共现或易混选项自动连线</small></div></div>'+
  (pairs.length?'<div class="kb-pair-list">'+pairs.map(pr=>'<div class="kb-pair-row">'+
   '<div class="kb-pair-nodes">'+
    '<button type="button" class="kb-chip" data-do="kbsel'+pr.from.k+'">'+esc(shortNodeName(pr.from,curChap.name))+'</button>'+
    '<span class="kb-pair-arrow">⇄</span>'+
    '<button type="button" class="kb-chip" data-do="kbsel'+pr.toK+'">'+esc(pr.toName)+'</button>'+
   '</div>'+
   '<div class="kb-pair-ev">'+
    '<small>依据：'+esc(pr.evidence)+'</small>'+
    (pr.questions[0]?'<button type="button" class="link" data-do="eqbyid:'+pr.questions[0].id+'">看原题 →</button>':'')+
   '</div>'+
  '</div>').join('')+'</div>':'<p class="muted" style="font-size:13px;margin:4px 0">打开任意节点可手动添加以真题为依据的双链，或通过题库自动关联。</p>')+
 '</div>'
}

function kbDocumentHtml(){
 const d=S.desk
 if(kbView==='mindmap')return kbMindMapPane()
 if(kbView==='new')return kbNewCardPane()
 if(kbView==='files')return kbFilesPane()
 if(kbView==='journal')return kbJournalPane()
 if(kbView==='history')return kbHistoryPane()

 let t=item(kbId)
 if(!t){t=d.list.find(x=>!x.archived)||d.list[0];kbId=t?.k??3}
 if(!t)return '<p class="muted">从左侧章节树选择导图或 Markdown 节点。</p>'
 const chap=chapterOfTopic(t)
 kbSubj=t.subject;kbChap=chap
 const c=S.cards[t.k-3]
 const backlinks=allBacklinksFor(t)
 const extraMcqs=(S.qbank?.mcqForCard?.[t.k]||[]).filter(mk=>mk!==t.k).length
 const linkedTotal=extraMcqs+(S.qbank?.byK?.[t.k]||0)
 const mdRaw=defaultNodeMarkdown(t)
 const otherNodes=d.list.filter(x=>!x.archived&&x.k!==t.k)

 return '<div class="ob-crumb">'+
   '<span>'+esc(t.subject)+' <i>/</i> <button type="button" class="link" style="padding:0;font-size:13px" data-do="kbmap:'+esc(t.subject+'::'+chap)+'">'+esc(chap)+'（导图）</button> <i>/</i> <b>'+esc(shortNodeName(t,chap))+'.md</b></span>'+
   '<div class="ob-meta">'+(t.wrongCount?'<span class="w-badge high">错 '+t.wrongCount+'</span>':'')+'<span class="st-pill st-'+({已通关:'ok',模糊:'mid',未学:'new'})[t.status]+'">'+t.level+' · '+(t.archived?'已归档':t.status)+'</span>'+btn('同步','kbSyncDisk','link')+btn(t.archived?'恢复':'归档',(t.archived?'restore':'archive')+t.k,'link')+'</div>'+
  '</div>'+
  '<div class="kb-doc-head"><h2 class="ob-title">'+esc(t.name)+'</h2><div class="kb-doc-ops">'+
   btn(kbMdEdit?'取消':'编辑','kbMdToggle',kbMdEdit?'on':'secondary')+
   btn('抽背','rec:k'+t.k,'primary')+
   btn('测变式','kbVar:'+t.k,'on')+
   btn('按我的进度讲','piOral'+t.k,'link')+
   (!kbMdEdit&&!t.archived&&!t.demoOnly?readButton('focus:'+t.k,'研读资料','link'):'')+
  '</div></div>'+
  (kbMdEdit
   ? '<div class="kb-md-editor">'+
      '<label class="ob-field" style="margin-top:0">章节<input id="kbMdChap" value="'+esc(chap)+'" placeholder="如 第六章 记忆"></label>'+
      '<label class="ob-field">正文<textarea id="kbMdText" class="kb-md-area">'+esc(mdRaw)+'</textarea></label>'+
      '<div class="ui-actions">'+btn('取消','kbMdToggle','link')+btn('保存','kbMdSave','primary')+'</div>'+
     '</div>'
   : '<div class="kb-md-view">'+renderKbMd(mdRaw)+'</div>'
  )+
  '<div class="rm-section kb-bl-sec">'+
   '<div class="rm-head"><div class="rm-head-l"><h3>双向关联 <small>('+backlinks.length+')</small></h3></div>'+
   '<div class="rm-ops">'+btn(kbLinkForm?'收起':'+ 双链','kbLinkToggle','secondary')+'</div></div>'+
   (kbLinkForm?'<div class="rm-editor" style="margin-bottom:10px">'+
    '<label class="ob-field" style="margin-top:0">关联节点<select id="kbLinkTo">'+otherNodes.map(x=>'<option value="'+x.k+'">'+esc(x.subject+' · '+x.name)+'</option>').join('')+'</select></label>'+
    '<label class="ob-field">题目依据<input id="kbLinkEv" placeholder="如：2025年真题第12题易混对比"></label>'+
    '<div class="ui-actions">'+btn('取消','kbLinkToggle','link')+btn('添加','kbLinkAdd','primary')+'</div>'+
   '</div>':'')+
   (backlinks.length?'<div class="kb-bl-list">'+backlinks.map(lk=>'<div class="kb-bl-row">'+
    '<div class="kb-bl-main">'+
     '<div class="kb-bl-top"><button type="button" class="kb-chip" data-do="kbsel'+lk.toK+'">⇄ '+esc(lk.name)+'</button><small>'+esc(lk.subject)+'</small>'+(lk.manualIds?.[0]?btn('移除','kbLinkDel:'+lk.manualIds[0],'link'):'')+'</div>'+
     '<p class="kb-bl-ev">'+esc(lk.evidence)+'</p>'+
     (lk.questions?.length?'<div class="kb-bl-qs">'+lk.questions.slice(0,2).map(q=>'<button type="button" class="kb-q-mini" data-do="eqbyid:'+q.id+'">'+esc(q.source+' #'+q.qnum+' · '+q.stem.slice(0,34))+'…</button>').join('')+'</div>':'')+
    '</div>'+
   '</div>').join('')+'</div>':'<p class="muted" style="font-size:13px;margin:4px 0">暂无关联节点。</p>')+
  '</div>'+
  (linkedTotal?'<div class="rm-section kb-linked-qs"><div class="rm-head"><div class="rm-head-l"><h3>关联题目 <small>('+linkedTotal+')</small></h3></div>'+(S.qbank?.byK?.[t.k]?btn('去题库','eqopen:'+t.k,'link'):'')+'</div><div id="kbLinkedQs">'+kbLinkedQuestionsHtml(t.k)+'</div></div>':'')+
  '<div class="kb-source"><small>来源：'+esc(sourceOf(t))+'</small>'+(c?.url?' <a target="_blank" rel="noopener noreferrer" href="'+c.url+'">'+esc(c.origin)+' ↗</a>':'')+'</div>'
}

function kbNewCardPane(){
 ensureKbSelection()
 const vm=activeKbVaultMeta()
 const subList=vm.subjects.length?vm.subjects:S.desk.subjects
 return '<div class="ob-crumb"><span>'+esc(vm.name)+' <i>/</i> <b>新建 Markdown 节点</b></span>'+btn('返回导图','kbview:mindmap','link')+'</div>'+
  '<h2 class="ob-title">在「'+esc(vm.name)+'」新建章节节点（.md）</h2>'+
  '<div class="grid compact-grid"><label>所属学科<select id="discipline">'+opts(subList,subList.includes(draft.subject)?draft.subject:kbSubj)+'</select></label><label>所属章节<input id="cardChapter" placeholder="如 第一章 核心概念" value="'+esc(draft.chapter||kbChap||'')+'"></label></div>'+
  '<div class="grid compact-grid"><label>节点名称<input id="cardName" placeholder="例如：工作记忆四成分模型" value="'+esc(draft.name||'')+'"></label><label>目标层级<select id="depth">'+opts(['L1','L2','L3'],draft.level||'L2')+'</select></label></div>'+
  '<label class="ob-field">闭卷抽背问题<textarea id="front" placeholder="合上书时要能答出的核心问题">'+esc(draft.prompt||'')+'</textarea></label>'+
  '<label class="ob-field">Markdown 正文与要点（支持 [[节点名]] 双链）<textarea id="back" placeholder="核心要点、易混对比与自创口诀">'+esc(draft.answer||'')+'</textarea></label>'+
  '<label class="ob-field">来源备注（选填）<input id="origin" placeholder="教材/真题出处" value="'+esc(draft.source||'')+'"></label>'+
  row(btn('创建 .md 节点','storeCard','primary')+btn('取消','kbview:mindmap'))
}

function kbFilesPane(){
 const vm=activeKbVaultMeta()
 const localCnt=S.calendar?.local?.length||0
 return '<div class="ob-crumb"><span>'+esc(vm.name)+' <i>/</i> <b>资料导入</b></span><button class="link" data-canvas="reading">去拾页研读 ↗</button></div>'+
  '<h2 class="ob-title">'+esc(vm.name)+' · 资料导入</h2>'+
  '<p class="muted">支持 PDF / DOCX / MD / TXT（最大 64 MB）。'+(localCnt?'本机已索引 '+localCnt+' 份 PDF。':'')+'</p>'+
  '<div class="kb-upload-bar"><input id="upload" multiple type="file" accept=".md,.txt,.pdf,.docx"><label class="kb-auto-chk"><input id="autoCompileOnUpload" type="checkbox"'+(kbAutoOnUpload?' checked':'')+'> 上传后自动建库</label></div><div id="result"></div>'+
  '<div id="kbSourcePanel">'+kbSourceAnalysisHtml()+'</div>'+
  '<div class="line"><div class="row"><h3>导出快照</h3>'+btn('导出','export','on')+'</div><div id="path"></div></div>'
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
 const vaults=kbVaultList()
 const vm=activeKbVaultMeta()
 const inVault=t=>!t.archived&&!t.demoOnly&&(t.vault===vm.id||vm.subjects.includes(t.subject))
 const stats=[1,2,3].map(n=>{const g=d.list.filter(t=>inVault(t)&&t.level==='L'+n);return '<span><b>L'+n+'</b> '+g.filter(t=>t.status==='已通关').length+'/'+g.length+'</span>'}).join('')
 const allOpen=vm.subjects.every(s=>kbOpen.has(s))
 const vaultBar=vaults.length>1
  ? '<div class="kb-vault-bar" role="tablist" aria-label="三大知识库分区">'+
     vaults.map(v=>'<button type="button" role="tab" aria-selected="'+(v.id===vm.id)+'" class="kb-vault-tab'+(v.id===vm.id?' on':'')+'" data-do="kbvault:'+esc(v.id)+'"><span>'+esc(v.short)+'</span><small>'+v.count+'</small></button>').join('')+
    '</div>'
  : ''
 return vaultBar+'<div class="ob-shell">'+
   '<aside class="ob-sidebar"><button type="button" class="ob-toggle" data-do="kbBrowse" aria-expanded="'+kbBrowse+'">'+esc(vm.name)+'目录<span>'+(kbBrowse?'收起 ↑':'展开 ↓')+'</span></button><div class="ob-browser">'+
    '<div class="ob-bar"><input id="filter" placeholder="筛选本库考点或笔记…" value="'+esc(filter)+'">'+
     '<button type="button" class="ob-icon-btn" data-do="newCard" title="在本库新建考点" aria-label="在本库新建考点">+</button>'+
     '<button type="button" class="ob-icon-btn" data-do="kbtoggleall" title="'+(allOpen?'全部收起':'全部展开')+'" aria-label="'+(allOpen?'全部收起':'全部展开')+'">'+(allOpen?'−':'≡')+'</button>'+
    '</div>'+
    '<div class="ob-tree" id="kbTreeBody">'+kbTreeHtml()+'</div>'+
    '<div class="kb-stats" title="本库各层级已通关考点数 / 总数">'+stats+'</div>'+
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
function visibleExamQuestion(){
 const page=$('#page').getBoundingClientRect()
 const visible=[...document.querySelectorAll('.eq-card')].map(el=>{
  const box=el.getBoundingClientRect()
  return {id:+el.dataset.question,height:Math.min(page.bottom,box.bottom)-Math.max(page.top,box.top)}
 }).filter(x=>x.height>0).sort((a,b)=>b.height-a.height)
 return visible.length?findExamQById(visible[0].id):null
}
function currentReview(){
 if(view===2&&quizTab===7)return reentryTask?.result?.review||null
 if(view!==2)return null
 if(quizTab===0&&done&&builtinAttemptId)return {kind:'builtin',id:builtinAttemptId}
 if(quizTab===1){
  const id=eqResult[visibleExamQuestion()?.id]?.id
  if(id)return {kind:'exam',id}
 }
 if(quizTab===6&&verdict?.attemptId)return {kind:'drill',id:verdict.attemptId}
 return null
}
function thinkingField(id){
 return '<input class="answer-reason" id="'+id+'" maxlength="500" aria-label="判断依据（选填）" placeholder="选填：你依据哪个条件做的判断？">'
}
function currentExercise(){
 if(view===2&&quizTab===8)return recallExercise()
 if(view===2&&quizTab===7)return reentryExercise()
 if(view!==2)return null
 if(quizTab===0&&!done){
  const [stem,choices]=S.bank[k][q]
  return {label:S.names[k],body:stem+'\n'+choices.split('|').map((x,i)=>'ABC'[i]+'. '+x).join('\n'),mark:()=>{hint=true}}
 }
 if(quizTab===1){
  const current=visibleExamQuestion()
  if(current&&!eqRevealed[current.id])return paperHint(current)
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
   (isObj&&!shown?thinkingField('examWhy'+q.id):'')+
   '<div class="eq-ops">'+
    (isObj?(shown?'<small>'+esc(eqResult[q.id]?.correct==null?'已保存 · 待核对':(isCorrect?'答对 · ':'参考答案 ')+q.answer)+'</small>':btn(q.answer?'核对答案':'保存作答 · 暂无答案','eqcheck:'+q.id,'on')):'')+
    (!isObj?btn('按 312 规则模拟阅卷 →','eqgrade:'+q.id,'primary'):'')+
    btn(shown?'按我的思路讲':'问 Pi 要提示','eqpi:'+q.id,'')+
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
   '<label>题型<select id="eqTypeSel" class="inline-select">'+opts(['全部','单选','多选','简答','综合','计算','论述','辨析','案例','作文'],eqType)+'</select></label>'+
   '<input id="eqSearch" value="'+esc(eqQuery)+'" placeholder="搜索题干关键词…">'+
  '</div>'+
  '<div id="eqListHost">'+examBankListHtml()+'</div>'
}
function studioPanel(){
 const t=item(focusId)||{k:-1,name:'未关联考点',subject:activeExamQ?.subject||''}
 if(!task){task=t.prompt;taskSource=t.answer}
 const gRules=activeGradingRules()
 const ruleNames=Object.keys(gRules)
 if(!gRules[template])template=ruleNames[0]
 const rule=gRules[template]
 const examTag=S.examProfile?.shortName||'考研'
 return '<div class="studio-wrap">'+
  panel((focusId<0?box('试卷主观题单独留档。确认关联后再写入考点复习。')+btn('保存原答','saveRaw','on')+'<label>关联考点（可选）<select id="confirmTopic"><option value="">暂不关联</option>'+options(-1)+'</select></label>':'')+(t.last?.rating===1?'<div class="box brain-err">上次失误 · '+esc(t.last.detail.cause||t.last.detail.reason||'建议再练一次')+'</div>':'')+
   (activeExamQ?'<div class="eq-topic-bar"><span>正在模拟作答：<b>'+esc(activeExamQ.source)+' · '+esc(activeExamQ.qtype)+' #'+activeExamQ.qnum+'</b>'+(activeExamQ.rubric?'（已挂载原卷评分标准）':'')+'</span>'+btn('返回题库','qtab1','on')+(focusId<0?'':btn('看关联知识点','read'+t.k,'link'))+'</div>':'')+
   (focusId<0?'':'<div class="row"><select id="focus" class="inline-select">'+options(t.k)+'</select><div class="seg">'+btn('独立抽背','train'+t.k,level===2?'on':'')+btn('迁移应用','deep'+t.k,level===3?'on':'')+btn('看原考点','read'+t.k,'link')+'</div></div>')+
   '<div class="grade-rule-bar"><div class="row"><b>'+esc(examTag)+' 模拟阅卷规则</b><select id="rubric" class="inline-select">'+opts(ruleNames,template)+'</select><span class="mem-badge">满分 '+rule.full+' 分</span></div><small>'+esc(rule.brief)+'</small></div>'+
   '<div class="studio-prompt"><textarea id="task" aria-label="题目">'+esc(task)+'</textarea></div>'+
   (clue?box(level===3?'提示：尝试换一个条件，原来的结论还成立吗？':'提示：先说这个概念关注什么，再说明如何区分相邻概念。'):'')+
   '<textarea id="response" class="studio-answer" placeholder="先合上书按采分点规范写出你的答案（建议分点编号、关键词放句首）…">'+esc(response)+'</textarea>'+
   row('<div class="row">'+(focusId<0?btn('交给 Pi 阅卷','piGrade','primary'):btn('模拟阅卷','coach3','primary'))+btn('按原答讲','teachWritten','on')+btn(revealed?'已展开参考/评分细则':'核对参考要点','reveal','')+(revealed?'':btn('看线索','clue','')+btn('问 Pi 要提示','askHint','link'))+'</div><div class="row">'+btn('语音输入','dictate')+btn('拍题 / 识图','photoAnswer')+'</div>')+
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
let mbPage=1,mbFocus=null
const mbTabs={active:'待回看',due:'今天到期',high:'高信心错',mastered:'已归档'}
const mbCauses=['概念混淆','细节漏记','方法误用','审题陷阱']
const mbDefault=()=>mbStatus==='active'&&mbVault==='all'&&mbCause==='全部'
const mbDraftFields={mbSubj:'subject',mbStem:'stem',mbSrc:'sourceLabel',mbMine:'myAnswer',mbRight:'rightAnswer',mbTopicK:'topicK',mbCauseSel:'cause',mbHigh:'highConf'}
document.addEventListener('input',({target:t})=>{
 if(!mbAdding||!Object.hasOwn(mbDraftFields,t.id))return
 mbDraft[mbDraftFields[t.id]]=t.type==='checkbox'?t.checked:t.value
})

function mistakeCard(m){
 const active=m.status==='active',due=active&&m.dueDay&&m.dueDay<=S.today
 const when=!active?'已归档':due?mbStatus==='due'?'':'今天回看':m.dueDay?relLabel(m.dueDay):'待回看'
 const label=m.highConf?'高信心错':m.wrongCount>1?'答错 '+m.wrongCount+' 次':''
 const options=m.options.map((o,i)=>{
  const c='ABCDEF'[i]
  return `<li><b>${c}</b>${esc(o.replace(new RegExp('^'+c+'[.、．]\\s*'),''))}</li>`
 }).join('')
 const linked=m.topicK!=null&&item(m.topicK)
 const hasKey=window.hasModelKey?.()
 const stem=m.stem.trim()
 const answer=m.rightAnswer||'暂未填写'
 return `<details class="mb-card" id="mistake-${m.id}">
  <summary>
   <span class="mb-meta">${esc([m.subject,m.cause].filter(Boolean).join(' · ')||'错题')}
    ${label&&active?`<span class="mb-flag">${label}</span>`:''}
    <span class="mb-time ${due?'mb-today':''}">${esc(when)}</span>
   </span>
   <span class="mb-question">${esc(stem)}</span>${icon('next',16)}
  </summary>
  <div class="mb-body">
   ${options?`<ul class="mb-choices">${options}</ul>`:''}
   ${m.sourceLabel?`<small class="mb-source">来源 · ${esc(m.sourceLabel)}</small>`:''}
   ${active?`<div class="mb-think">
     <input aria-label="这次的判断，选填" placeholder="先想一想，也可以写下一句判断" autocomplete="off" maxlength="500">
     ${btn(m.rightAnswer?'核对答案':'回看记录','mb:reveal:'+m.id,'primary')}
    </div>`:''}
   <div class="mb-check" tabindex="-1" ${active?'hidden':''}>
    <div class="mb-ans-grid"><div><small>上次的答案</small><b>${esc(m.myAnswer||'未记录')}</b></div><div><small>参考答案</small><b>${esc(answer)}</b></div></div>
    ${m.reason?`<p><small>上次的判断</small> ${esc(m.reason)}</p>`:''}
    ${m.trapNote?`<div class="mb-trap"><small>容易忽略的条件</small>${esc(m.trapNote)}</div>`:''}
    ${m.analysis?`<details class="mb-ana"><summary>查看解析</summary>${box(m.analysis)}</details>`:''}
    ${active?`<div class="mb-again"><small>下次回看 · 本次不计分</small>
      ${btn('明天再想','mb:soon:'+m.id,'secondary')}${btn('3 天后再看','mb:later:'+m.id,'secondary')}</div>`:''}
   </div>
   <div class="mb-ops">
    ${active&&(linked&&!linked.archived||!linked&&m.topicK==null&&m.rightAnswer.trim())?btn('抽背','rec:'+(linked?'k'+m.topicK:'m'+m.id),'link'):''}
    ${hasKey?btn('AI 诊断','mb:diag:'+m.id,'link')+btn('变式验收','mb:var:'+m.id,'link'):''}
    ${linked?btn('查看考点','kbsel'+m.topicK,'link'):hasKey?btn('关联考点','mb:kb:'+m.id,'link'):''}
    ${active&&linked&&!linked.archived?readButton('focus:'+m.topicK+':'+m.id,'研读错因','link'):''}
    ${active?btn('归档','mb:pass:'+m.id,'link'):btn('恢复练习','mb:reopen:'+m.id,'link')}
    ${btn('删除','mb:del:'+m.id,'link mb-delete')}
   </div>
  </div>
 </details>`
}

async function loadMistakePage(){
 const host=$('#mbList'),focus=mbFocus
 mbFocus=null
 if(!host)return
 try{
  const {items,counts,page,pages}=await api('mistakes',{op:'browse',vault:mbVault,cause:mbCause,
   status:mbStatus,page:mbPage,focusId:focus?.id})
  if(!host.isConnected)return
  host.items=items
  mbPage=page
  for(const [key,value] of Object.entries(counts))$('[data-do="mb:st:'+key+'"] b').textContent=value
  const reset=mbCause!=='全部'||mbVault!=='all'
  const empty=reset?'没有符合这组筛选条件的题目。':
   mbStatus==='due'?'今天没有到期的错题。':mbStatus==='mastered'?'还没有归档的错题。':
   mbStatus==='high'?'没有高信心答错的题目。':S.mistakes.stats.total?'暂时没有待回看的错题。':'答错的练习会自动收在这里，也可以手动录入。'
  const pager=pages>1?`<div class="mb-pages">${page>1?btn('上一页','mb:page:'+(page-1),'link'):''}
   <small>第 ${page} / ${pages} 页</small>${page<pages?btn('下一页','mb:page:'+(page+1),'link'):''}</div>`:''
  host.innerHTML=items.length?items.map(mistakeCard).join('')+pager:
   `<div class="mb-empty"><p>${empty}</p>${reset?btn('清除筛选','mb:reset','link'):
    mbStatus!=='active'&&counts.active?btn('查看待回看','mb:st:active','link'):''}</div>`
  host.removeAttribute('aria-busy')
  if(focus?.id){
   const card=$('#mistake-'+focus.id)
   if(card){card.open=true;card.querySelector('summary').focus()}
  }else if(focus?.key){
   const control=focus.key==='page'?host.querySelector('summary'):$('[data-do="mb:'+focus.key+'"]')
   control?.focus({preventScroll:true})
   if(focus.key==='page')host.scrollIntoView({block:'start'})
  }
 }catch(e){
  if(host.isConnected){
   host.removeAttribute('aria-busy')
   host.innerHTML=`<div role="alert">${esc(e.message)} ${btn('重新加载','mb:reload','link')}</div>`
  }
 }
}

function mistakeBookPage(embedded=false){
 const pages=S.examProfile?.subjectPages||[]
 const vaults=[['all','全部'],...(pages.length?pages.map(p=>[p.id,p.id==='major'?'专业课':p.id==='foreign'?'外语':'政治']):[['major','专业课'],['foreign','外语'],['politics','政治']])]
 const subOpts=S.examProfile?.subjects?.length?S.examProfile.subjects:S.desk.subjects
 const filter=(name,cmd,selected)=>`<button type="button" data-do="mb:${esc(cmd)}" aria-pressed="${selected}" class="${selected?'on':''}">${name}</button>`
 const headBar=`<div class="ui-head">
  <div class="seg-bar" role="group" aria-label="科目">${vaults.map(([id,label])=>filter(esc(label),'vault:'+id,mbVault===id)).join('')}</div>
  <div class="row">${btn(mbAdding?'收起':'+ 录错题','mb:toggleAdd',mbAdding?'on':'secondary')}
   ${S.learning.recall.weak&&mbDefault()?btn('错题抽背 · '+S.learning.recall.weak,'rec:weak','on'):''}
   ${window.hasModelKey?.()&&S.mistakes.stats.active?btn('AI 复盘','mb:aiReview','link'):''}</div>
 </div>`
 const kpis=`<div class="mb-kpis" role="group" aria-label="复习状态">${Object.entries(mbTabs).map(([key,label])=>
  `<button type="button" aria-pressed="${mbStatus===key}" class="mb-kpi${mbStatus===key?' on':''}" data-do="mb:st:${key}"><small>${label}</small><b>…</b></button>`).join('')}</div>`
 const causeStrip=S.mistakes.stats.total?`<div class="mb-causes" role="group" aria-label="错因">${['全部',...mbCauses].map(c=>filter(c==='全部'?'全部错因':c,'cause:'+c,mbCause===c)).join('')}</div>`:''

 const addForm=mbAdding?panel('<div class="aig-form">'+
  '<div class="ui-head"><h3>录入错题</h3><label class="mb-ocr-btn"><input type="file" id="mbOcr" accept="image/*" hidden><span>拍照识别</span></label></div>'+
  '<div class="aig-ctrl-grid">'+
   '<label>学科<select id="mbSubj">'+subOpts.map(s=>'<option value="'+esc(s)+'"'+(mbDraft.subject===s?' selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label>'+
   '<label>来源<input id="mbSrc" value="'+esc(mbDraft.sourceLabel)+'" placeholder="如 肖1000 / 2025英语一"></label>'+
  '</div>'+
  '<label>题干与材料<textarea id="mbStem" rows="3" placeholder="粘贴错题题干、选项或拍照识别…">'+esc(mbDraft.stem)+'</textarea></label>'+
  '<div class="aig-ctrl-grid">'+
   '<label>我的错答<input id="mbMine" value="'+esc(mbDraft.myAnswer)+'" placeholder="如 选了 B / 漏了某条件"></label>'+
   '<label>正确答案<input id="mbRight" value="'+esc(mbDraft.rightAnswer)+'" placeholder="如 C / 正确要点"></label>'+
  '</div>'+
  '<div class="aig-ctrl-grid">'+
   '<label>关联知识节点（可选）<select id="mbTopicK"><option value="">自动匹配</option>'+options(mbDraft.topicK?Number(mbDraft.topicK):null)+'</select></label>'+
   '<label>错因<select id="mbCauseSel"><option value="">暂不确定</option>'+mbCauses.map(c=>'<option value="'+c+'"'+(mbDraft.cause===c?' selected':'')+'>'+c+'</option>').join('')+'</select></label>'+
  '</div>'+
  '<label class="aig-check"><input type="checkbox" id="mbHigh"'+(mbDraft.highConf?' checked':'')+'> 高信心错（当时以为肯定对）</label>'+
  '<div class="ui-actions">'+btn('取消','mb:cancel','link')+btn('保存','mb:save','primary')+'</div>'+
 '</div>'):''

 const f=S.learning?.reentry
 const invite=f&&!mbAdding&&mbDefault()&&mbPage===1?
  panel('<h3>'+esc(f.label)+'</h3><p>'+esc(f.reason)+'</p><div class="ui-actions">'+btn('先读题','step:open','primary')+btn('今天先放下','step:skip','link')+'</div>'):''
 return '<section class="mb-book">'+panel(headBar+kpis+causeStrip)+addForm+invite+
  '<div id="mbList" class="panel" aria-busy="true">正在读取错题…</div>'+
  (mbDefault()?(embedded?drillQueue():'')+examQueue():'')+'</section>'
}
function wrongBookPanel(){
 return mistakeBookPage(true)
}

const slots=()=>(rubrics[template]||['明确核心概念或原理','分点展开关键步骤与机制','结合材料/例证划清边界']).map(s=>'<label class="slot-check"><input type="checkbox"> '+s+'</label>').join('')
const showEvidence=()=>evidence.map((r,i)=>'<details><summary><input type="checkbox" data-eid="'+i+'" '+(r.use?'checked':'')+'> '+esc(r.name+' · '+r.loc)+'</summary>'+box(r.body)+'</details>').join('')
async function update(data){const result=await api('study',data);S=await api('state');kitCache=null;window.renderHarnessWelcome?.();return result}
async function arrange(p){await update({...p,kind:'plan'});render(0)}
async function coach(i){
 if(focusId<0)return toast('本题尚未关联考点，请使用主对话。')
 const m=['带学','精讲','抽背','批改','错因','对照','变式','迁移','制卡'][i]
 if(!hasModelKey())return showSettings()
 if((i===3||i===4)&&!response.trim())return toast('先写下你的作答内容')
 const picked=evidence.filter(r=>r.use)
 if(picked.length>3)return toast('最多勾选三段补充依据')
 if((i===5||i===8)&&!picked.length)return toast('请先在进阶工具中检索并勾选补充材料')
 const gRule=activeGradingRules()[template]||GRADING_RULES.概念简答
 const question=i===8?'只根据勾选的材料制卡':JSON.stringify({题目:task,作答:response,参考与评分标准:taskSource.slice(0,2200),题型与规则:template+'（'+gRule.brief+'）',要求:$('#request')?.value||'',答题框架:rubrics[template]||[],变式要求:styles[variantStyle],制卡说明:i===8?'只提炼勾选的补充材料':''})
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
 if(t.id==='mbOcr'&&t.files[0]){
  busy=true;toast('识别中…')
  try{
   const r=await api('ocr',{},t.files[0])
   if(!r.body)return toast('未识别到文字，请换清晰照片')
   mbDraft.stem=r.body
   if($('#mbStem'))$('#mbStem').value=r.body
   toast('已识别，请核对')
  }finally{busy=false}
  return
 }
 if(t.id==='picture'&&t.files[0]){
  busy=true;toast('在本机识别中文，请稍候…')
  try{const r=await api('ocr',{},t.files[0]);if(!r.body)return toast('未读到文字，请换清晰的正面照片')
  if(pictureTarget==='task'){response='';session=[];clue=false;task=r.body;variant=null;taskSource=item(focusId).answer;revealed=false;feedback='';level=3}else response=r.body
  render(2);toast('识别完成，请核对文字')}finally{busy=false}
 }
}
async function studioClick(a,i){
 const p=S.desk.prefs
 const rerenderMb=()=>{
  if(canvasOpen&&(view===12||view===2&&quizTab===3))render(view)
 }
 if(a.startsWith('mb:')){
  const parts=a.split(':'),cmd=parts[1],arg=parts.slice(2).join(':')
  if(cmd==='show'){
   const {item:m}=await api('mistakes',{op:'get',id:Number(arg)})
   if(!m)return toast('这道错题已移除')
   mbStatus=m.status;mbVault='all';mbCause='全部';mbFocus={id:m.id}
   return render(12)
  }
  if(['vault','st','cause','reset','page','reload'].includes(cmd)){
   if(cmd==='vault')mbVault=arg
   if(cmd==='st')mbStatus=arg
   if(cmd==='cause')mbCause=arg
   if(cmd==='reset'){mbVault='all';mbCause='全部'}
   mbPage=cmd==='page'?+arg:1
   mbFocus={key:cmd==='page'?'page':cmd==='reset'||cmd==='reload'?'st:'+mbStatus:cmd+':'+arg}
   return rerenderMb()
  }
  if(cmd==='toggleAdd'||cmd==='cancel'){
   if(cmd==='cancel')mbDraft=emptyMistakeDraft(mbDraft.subject)
   mbAdding=!mbAdding
   if(mbAdding&&!mbDraft.subject)mbDraft.subject=S.examProfile?.subjects?.[0]||S.desk.subjects[0]||''
   rerenderMb()
   if(mbAdding)$('#mbStem').focus()
   else $('[data-do="mb:toggleAdd"]').focus()
   return
  }
  async function writeChange(payload){
   const list=$('#mbList')
   list?.setAttribute('aria-busy','true')
   busy=true
   try{
    const result=await api('mistakes',payload)
    S=result.state;kitCache=null
    window.renderHarnessWelcome?.()
    return result
   }finally{
    busy=false
    list?.removeAttribute('aria-busy')
   }
  }
  if(cmd==='save'){
   const stem=$('#mbStem')?.value.trim()||''
   if(!stem)return toast('请先填写或识别题干')
   const tkVal=$('#mbTopicK')?.value
   const payload={
    op:'add',sourceKind:'manual',
    subject:$('#mbSubj')?.value||mbDraft.subject,
    sourceLabel:$('#mbSrc')?.value.trim()||'',
    stem,myAnswer:$('#mbMine')?.value.trim()||'',
    rightAnswer:$('#mbRight')?.value.trim()||'',
    cause:$('#mbCauseSel')?.value||'',
    topicK:tkVal!==''&&tkVal!=null?Number(tkVal):null,
    highConf:!!$('#mbHigh')?.checked
   }
   const r=await writeChange(payload)
   mbAdding=false
   mbStatus='active';mbVault='all';mbCause='全部';mbFocus={id:r.item.id}
   mbDraft=emptyMistakeDraft(payload.subject)
   toast(r.item.merged?'已合并到同类错题（错次 +1）':'已收录错题 #'+r.item.id)
   return rerenderMb()
  }
  if(cmd==='aiReview'){
   return window.sendToHarness?.('帮我复盘错题本。优先看今天推荐的那一题，没有就挑一个反复出现的错因。只告诉我第一步能做什么。')
  }
  const m=$('#mbList')?.items?.find(x=>x.id===Number(arg))
  if(!m)return toast('找不到该错题')
  if(cmd==='reveal'){
   const card=$('#mistake-'+m.id)
   const check=card.querySelector('.mb-check')
   check.hidden=false
   const think=card.querySelector('.mb-think')
   const thought=think.querySelector('input').value.trim()
   let note
   if(thought){
    note=document.createElement('p')
    note.textContent='这次的判断 · '+thought
    check.prepend(note)
   }
   think.hidden=true
   card.addEventListener('toggle',function conceal(){
    if(card.open)return
    check.hidden=true
    think.hidden=false
    note?.remove()
    const analysis=check.querySelector('.mb-ana')
    if(analysis)analysis.open=false
    card.removeEventListener('toggle',conceal)
   })
   check.focus({preventScroll:true})
   check.scrollIntoView({block:'nearest'})
   return
  }
  if(cmd==='soon'||cmd==='later'){
   const days=cmd==='soon'?1:3
   await writeChange({op:'update',id:m.id,dueDay:addDays(S.today,days)})
   mbFocus={key:'st:'+mbStatus}
   rerenderMb()
   return toast(days===1?'明天再回看，答题记录不变。':'3 天后再回看，答题记录不变。')
  }
  if(cmd==='diag'){
   return window.teachWithPi(`看看错题 #${m.id}，我在哪一步想偏了？没有判断依据的话，先问问我。`,{kind:'mistake',id:m.id,single:true})
  }
  if(cmd==='var'){
   if(typeof selectAigTrack==='function')selectAigTrack(m.vault||'major')
   drillForm.text=(m.subject?m.subject+' · ':'')+(m.cause||'错题迁移变式')
   drillForm.quote=[m.stem.slice(0,1200),m.trapNote?'避坑边界：'+m.trapNote:'',m.analysis?'原解析：'+m.analysis.slice(0,600):''].filter(Boolean).join('\n')
   drillForm.mistakeId=m.id
   drillForm.k=m.topicK!=null?m.topicK:null
   drillForm.useWeb=false
   quizTab=6;preview=null;drill=null;verdict=null
   render(2)
   return toast('已带入原错题范围，点「预览材料」即可出同错因变式题')
  }
  if(cmd==='kb'){
   return window.sendToHarness?.(`请把错题 #${m.id}（${m.subject}）暴露的易混边界${m.trapNote?'（'+m.trapNote+'）':''}通过 search_knowledge 找到对应知识库节点，调用 save_note_or_card(mode:"note") 写回该节点笔记；若涉及两个混淆考点请用 link_knowledge 建立题目双链。\n错题摘要：${m.stem.slice(0,300)}`)
  }
  if(cmd==='pass'){
   await writeChange({op:'update',id:m.id,status:'mastered'})
   toast('已归档');return rerenderMb()
  }
  if(cmd==='reopen'){
   await writeChange({op:'update',id:m.id,status:'active',dueDay:S.today})
   toast('已重新加入待回看队列');return rerenderMb()
  }
  if(cmd==='del'){
   if(!confirm('要删除这道错题吗？删除后无法恢复，原答题记录会保留。'))return
   await writeChange({op:'delete',id:m.id})
   toast('已删除');return rerenderMb()
  }
 }
 if(a==='kbSyncDisk'){
  const r=await api('vault-sync',{})
  S=r.state;kitCache=null;kbOpen=null
  render(5)
  return toast(`已同步本地 .md（扫描 ${r.scanned} · 更新 ${r.updated} · 新导入 ${r.imported}）`)
 }
 if(a.startsWith('kbVar:')){
  const tk=Number(a.slice(6)),t=item(tk)
  if(!t)return toast('找不到该节点')
  if(typeof selectAigTrack==='function')selectAigTrack(t.vault||'major')
  const relMs=(S?.mistakes?.items||[]).filter(m=>m.status==='active'&&m.topicK===t.k).slice(0,2)
  delete drillForm.mistakeId
  drillForm.k=t.k
  drillForm.text=t.name
  drillForm.quote=[t.markdown||t.answer||'',...relMs.map(m=>'易错避坑：'+(m.trapNote||m.stem.slice(0,120)))].filter(Boolean).join('\n\n').slice(0,2400)
  drillForm.useWeb=false
  quizTab=6;preview=null;drill=null;verdict=null
  render(2)
  return toast('已载入「'+t.name+'.md」，点「预览材料」即可出变式')
 }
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
 if(a.startsWith('kbvault:')){
  kbVault=a.slice(8);kbSubj='';kbChap='';kbOpen=null;kbMdEdit=false;kbLinkForm=false
  if(kbView==='card'||kbView==='new')kbView='mindmap'
  return render(5)
 }
 if(a==='kbtoggleall'){
  ensureKbFolders()
  const vm=activeKbVaultMeta()
  const allOpen=vm.subjects.every(s=>kbOpen.has(s))
  if(allOpen){kbOpen.clear()}else{vm.subjects.forEach(s=>kbOpen.add(s));kbOpen.add('资料与记录')}
  $('#kbTreeBody').innerHTML=kbTreeHtml()
  const toggle=$('[data-do="kbtoggleall"]')
  toggle.textContent=allOpen?'≡':'−'
  toggle.title=allOpen?'全部展开':'全部收起'
  toggle.setAttribute('aria-label',toggle.title)
  return
 }
 if(a.startsWith('kbchapfold:')){
  const key=a.slice(11)
  if(kbChapOpen.has(key))kbChapOpen.delete(key);else kbChapOpen.add(key)
  if($('#kbTreeBody'))$('#kbTreeBody').innerHTML=kbTreeHtml()
  return
 }
 if(a.startsWith('kbmap:')){
  const [sub,ch]=a.slice(6).split('::')
  kbSubj=sub;kbChap=ch;kbView='mindmap';kbMdEdit=false;kbLinkForm=false;kbBrowse=false
  ensureKbFolders();kbOpen.add(sub);kbChapOpen.add(sub+'::'+ch)
  return render(5)
 }
 if(a==='newNodeInChap'){
  ensureKbSelection()
  draft={subject:kbSubj,chapter:kbChap,level:'L2'}
  kbView='new';kbMdEdit=false;kbLinkForm=false;kbBrowse=false
  return render(5)
 }
 if(a==='kbMdToggle'){kbMdEdit=!kbMdEdit;kbEditVersion=item(kbId)?.version;return render(5)}
 if(a==='kbMdSave'){
  const body=$('#kbMdText')?.value||'',chap=$('#kbMdChap')?.value?.trim()||''
  await update({kind:'markdown',k:kbId,body,chapter:chap,version:kbEditVersion})
  kbMdEdit=false
  const t=item(kbId);if(t){kbSubj=t.subject;kbChap=chapterOfTopic(t);kbChapOpen.add(kbSubj+'::'+kbChap)}
  render(5);return toast('Markdown 节点已保存并同步本地 .md')
 }
 if(a==='kbLinkToggle'){kbLinkForm=!kbLinkForm;return render(5)}
 if(a==='kbLinkAdd'){
  const toK=+$('#kbLinkTo')?.value,ev=$('#kbLinkEv')?.value?.trim()||''
  if(!ev)return toast('请填写双链的题目依据')
  await api('kb-links',{op:'add',fromK:kbId,toK,evidence:ev})
  S=await api('state');kbLinkForm=false;render(5);return toast('已建立题目依据双链')
 }
 if(a.startsWith('kbLinkDel:')){
  await api('kb-links',{op:'remove',id:+a.slice(10)})
  S=await api('state');render(5);return toast('已移除该双链')
 }
 if(a.startsWith('eqbyid:')){
  const qid=+a.slice(7)
  const found=await api('questions',{onlyId:qid,limit:1})
  if(!found?.length)return toast('未找到该题目')
  eqOnly=found[0];eqTopicK=null;eqSubj=eqSrc=eqType='全部';eqQuery=''
  quizTab=1;examBankItems=null;return render(2)
 }
 if(a.startsWith('kbview:')||a.startsWith('kbsel')||a==='newCard')kbBrowse=false
 if(a.startsWith('kbview:')){kbView=a.slice(7);kbMdEdit=false;kbLinkForm=false;return render(5)}
 if(a.startsWith('kbsel')){
  kbView='card';kbId=i;kbMdEdit=false;kbLinkForm=false
  const t=item(i);if(t){kbVault=t.vault||vaultForSubject(t.subject);ensureKbFolders();kbSubj=t.subject;kbChap=chapterOfTopic(t);kbOpen.add(t.archived?'已归档':t.subject);kbChapOpen.add(t.subject+'::'+kbChap)}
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
   const result=await api('exam-attempt',{id:+qid,key:current.key,readingK:eqOnly?.key===current.key?eqOnly.readingK:undefined,pick:eqPicks[qid],reason:$('#examWhy'+qid)?.value,request:crypto.randomUUID(),assisted:!!eqAssisted[qid]})
   eqResult[qid]=result;eqRevealed[qid]=true
   S=await api('state');kitCache=null;window.renderHarnessWelcome?.()
   toast(result.reviewDue?'已记录 L1 复测 · 下次复习 '+result.reviewDue:result.correct==null?'已保存到错题本的待核对区，不计正确率':result.pending?'已加入错题本 · '+result.due+' 再练':'已记录本次作答')
  }finally{eqPosting=false}
  const card=$('[data-question="'+Number(qid)+'"]')
  if(card){
   const template=document.createElement('template')
   template.innerHTML=examBankListHtml()
   const replacement=template.content.querySelector('[data-question="'+Number(qid)+'"]')
   if(replacement)card.replaceWith(replacement)
  }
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
  const id=eqResult[q.id]?.id
  if(!id)return toast('请先提交这道题的作答')
  return window.teachWithPi('请沿着我的思路讲评「'+q.source+'」第 '+q.qnum+' 题。',{kind:'exam',id})
 }
 if(a==='saveRaw'){
  if(!response.trim())return toast('请先作答')
  await api('drills',{op:'raw',id:activeExamQ.id,response,request:crypto.randomUUID()});S=await api('state');return toast('原答已保存，已写入学习日历')
 }
 if(a==='teachWritten'){
  if(!response.trim())return toast('先写下你已经想到的一步，卡住时也可以先要线索')
  if(!window.hasModelKey?.())return showSettings()
  const prompt='请按我的原答讲这道题，从第一处需要改进的判断开始，先不打分。\n【题目】\n'+task+'\n【我的作答】\n'+response
  if(prompt.length>4000)return toast('题目与原答合计超过对话长度，请选取一小问和对应原答')
  clue=true
  return window.teachWithPi(prompt,null,focusId,'question')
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
  return window.teachWithPi('请按我的进度讲讲「'+item(i).name+'」，让我试着用它做题。',null,i)
 }
 if(a==='kbAiCompile'){
  const vm=activeKbVaultMeta()
  window.sendToHarness?.(`请加载 knowledge-curator 技能，先调用 analyze_uploaded_sources(vault="${vm.id}") 审阅我「${vm.name}」（${vm.subjects.join('、')}）已上传的全部资料，自主挑选最适合做大架构的主干教材，用 compile_kb_from_sources(mode="backbone") 搭好「章(大标题)→节(小标题 .md)」骨架，再把细分/速背资料用 mode="enrich" 增量融入已有架构，绝不覆盖我的手写口诀与复习记录。`)
  return
 }
 if(a==='kbLocalCompile'){
  const vm=activeKbVaultMeta()
  toast('正在为「'+vm.name+'」按主干教材定骨架 + 细分增量融合…')
  const r=await api('kb-compile',{op:'auto',vault:vm.id})
  S=r.state;kbSourceAnalysis=null;kitCache=null
  render(5)
  toast(vm.name+'建库完成：新建骨架 '+r.totalCreated+' 节点 · 增量更新 '+r.totalUpdated+' 节点 · 局部扩充 '+r.totalExpanded+' 节点')
  return
 }
 if(a.startsWith('kbCompileOne:')){
  const f=S.files[Number(a.slice(13))]
  if(!f)return
  const vm=activeKbVaultMeta()
  toast('正在按角色编译「'+f.name+'」到'+vm.name+'…')
  const r=await api('kb-compile',{op:'auto',vault:vm.id,sourceName:f.name})
  S=r.state;kbSourceAnalysis=null;kitCache=null
  render(5)
  if(r.message)return toast(r.message)
  const item0=r.results?.[0]
  return toast(item0?`「${f.name}」(${r.mode==='backbone'?'主干架构':'细分融入'})：新建 ${item0.createdCount} · 更新 ${item0.updatedCount} · 扩充 ${item0.expandedCount}`:'编译完成')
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
 if(a==='newCard'){const vm=activeKbVaultMeta();draft={subject:kbSubj||vm.subjects[0]||S.desk.subjects[0],chapter:kbChap||''};kbView='new';return render(5)}
 if(a==='storeCard'){const sub=$('#discipline').value,ch=$('#cardChapter')?.value?.trim()||'';const r=await update({kind:'card',name:$('#cardName').value,subject:sub,chapter:ch,level:$('#depth').value,prompt:$('#front').value,answer:$('#back').value,source:$('#origin').value});kbVault=vaultForSubject(sub);kbView='card';kbId=r.k;kbSubj=sub;kbChap=ch||'核心专题';ensureKbFolders();kbOpen.add(sub);kbChapOpen.add(sub+'::'+kbChap);return render(5)}
 if(a==='personalSave'){await update({kind:'personal',k:kbId,body:$('#personal').value});render(5);return toast('个人笔记已保存')}
 if(/^(archive|restore)\d/.test(a)){await update({kind:'mark',k:i,value:a.startsWith('archive')});return render(5)}
 if(/^read\d/.test(a)){kbView='card';kbId=i;const t=item(i);if(t){kbVault=t.vault||vaultForSubject(t.subject);ensureKbFolders();kbOpen.add(t.archived?'已归档':t.subject)};return render(5)}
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

// ---------- 动态科目专题页（先建课程基础认知 + 埋好可选预设由用户决定是否建设） ----------
const regions=Object.fromEntries(BRAIN_STRUCTURES.map(s=>[s.id,[s.name,s.func,s.caseText,s.location,s.examTip]]))
const brainById=id=>BRAIN_STRUCTURES.find(s=>s.id===id)||BRAIN_STRUCTURES[0]
let activeSubjectPage='major',subjectSubTab='overview',section=0,inside=false,region=0,axis=0
let brainPreset='left',brainOpacity=100,brainSplit=0,brainCutLeft=false,brainLabels=true,brainQuiz=null
const brainGroups=[['皮层与语言',['cortex','language']],['深层与边缘',['deep']],['小脑与脑干',['hindbrain']]]
const comparisons=[
 ['认知发展 · 时间轴',['感知运动阶段','借助动作探索，逐渐形成客体永久性'],['前运算阶段','符号表征发展，容易受单一维度影响'],['具体运算阶段','思维更可逆，能处理具体守恒问题'],['形式运算阶段','可进行假设演绎推理'],[5,6]],
 ['幼儿期 · 同龄断面',['表征','能让积木代表汽车'],['守恒','可能根据水柱高度判断水量'],['观点采择','可能误以为对面的人看到和自己一样的景象'],['实验控制','避免提问措辞暗示正确答案'],[5,12]],
 ['皮亚杰 · 理论与方法',['发展心理学','用去中心化、可逆性解释判断变化'],['教育心理学','安排真实操作，让儿童说明理由'],['实验心理学','改变容器形状，保持液体总量不变'],['测量学','多个任务取样，避免一次失误代表整体能力'],[5,12,16]],
 ['提取练习 · 跨科设计',['普心','把记忆提取与再次阅读区分开'],['实验','随机分组，设置等时长学习与前后测'],['统计','比较两组的前后变化差异'],['测量','检查两次测验难度与分数解释的可比性'],[3,1,2,14,15]],
 ['实验范式 · 操作与结论',['误导信息','操纵事后问题措辞，比较后续记忆报告'],['守恒任务','改变外观，询问数量是否改变及理由'],['操作性条件作用','记录行为后果与后续行为出现频率'],['顺序平衡','让不同被试经历不同的条件次序以分散顺序影响'],[4,5,7,12]]
]

function subjectTopicsFor(page){
 const subjs=new Set(page?.subjects||[])
 return (S?.desk?.list||[]).filter(t=>!t.archived&&!t.demoOnly&&subjs.has(t.subject))
}
function briefFor(pageId){
 return (S?.courseBriefs||{})[pageId]||{pageId,courseTitle:'',summary:'',examFormat:'',questionTypes:[],textbooks:[],pastPaperNotes:'',prepAdvice:'',suggestedModules:[],enabledModules:[],customItems:[],sources:[],updatedAt:''}
}
function presetsFor(page){
 const all=(S?.modulePresets||{})[page.id]||[]
 const inter=page.interactive||[]
 return all.filter(m=>!m.interactive||inter.includes(m.interactive))
}
function renderCourseBriefCard(page,brief){
 const hasBrief=!!(brief.updatedAt&&(brief.examFormat||brief.textbooks?.length||brief.questionTypes?.length))
 if(!hasBrief){
  return panel(
   '<div class="row"><div><h3 style="margin:0">课程档案</h3><small class="muted">尚未同步试卷结构与参考教材</small></div>'+
    btn('联网同步','subResearch:'+page.id,'primary')+
   '</div>'
  )
 }
 return panel(
  '<div class="row"><div><h3 style="margin:0">'+esc(brief.courseTitle||page.subtitle||page.title)+'</h3><small class="muted">更新于 '+esc(brief.updatedAt)+'</small></div>'+
   btn('刷新','subResearch:'+page.id,'on')+
  '</div>'+
  (brief.examFormat?'<div class="sp-format-pill" style="margin-top:10px"><b>试卷形式：</b>'+esc(brief.examFormat)+'</div>':'')+
  (brief.questionTypes?.length?'<div class="sp-brief-sec"><h4>题型与分值</h4><div class="sp-qt-grid">'+brief.questionTypes.map(q=>'<div class="sp-qt-item"><b>'+esc(q.type)+'</b>'+(q.score||q.count?'<span class="mem-badge reason">'+esc([q.count,q.score].filter(Boolean).join(' · '))+'</span>':'')+(q.note?'<small>'+esc(q.note)+'</small>':'')+'</div>').join('')+'</div></div>':'')+
  (brief.textbooks?.length?'<div class="sp-brief-sec"><h4>主流教材</h4><div class="sp-tb-list">'+brief.textbooks.map(t=>'<div class="sp-tb-row"><span class="mem-badge subj">'+esc(t.role||'参考')+'</span><b>'+esc(t.name)+'</b>'+(t.note?'<small>'+esc(t.note)+'</small>':'')+'</div>').join('')+'</div></div>':'')+
  (brief.sources?.length?'<div class="sp-sources"><small>来源：</small>'+brief.sources.map((s,i)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(s.url)+'">['+(i+1)+'] '+esc(s.title)+' ↗</a>').join(' · ')+'</div>':'')
 )
}
function renderEnabledModuleBody(page,brief,modId){
 const pm=presetsFor(page).find(x=>x.id===modId)
 const topBar='<div class="sp-mod-bar"><small>'+esc(pm?.name||modId)+'</small>'+btn('收起',`subModToggle:${page.id}:${modId}:0`,'link')+'</div>'
 if(modId==='brain3d')return topBar+brain()
 if(modId==='mixed_design'){
  const pTabs=[['2×2 混合设计',3],['心理学家',1],['实验范式',2],['跨科对照',4]]
  if(![1,2,3,4].includes(section))section=3
  return topBar+'<div class="sp-subpills">'+pTabs.map(([l,idx])=>btn(l,'section'+idx,section===idx?'on':'')).join('')+'</div>'+({1:focusSpecial,2:focusSpecial,3:learn,4:compare})[section]()
 }
 if(modId==='stats_calc')return topBar+mathPage()
 if(modId==='confusables'){
  const packs=(S.examProfile?.mountedPackDetails||[]).filter(p=>page.courseIds.includes(p.id)||p.category!=='公共课')
  const items=[...(brief.customItems||[]).map(x=>[x.title,x.detail]),...packs.flatMap(p=>p.confusables||[])]
  return topBar+panel('<div class="row"><h3>易混对照</h3>'+btn('AI 补充','subAskMod:'+page.id+':confusables','on')+'</div>'+
   (items.length?'<div class="sp-conf-list">'+items.map(([a,b])=>'<div class="sp-conf-item"><b>'+esc(a)+'</b><p>'+esc(b)+'</p></div>').join('')+'</div>':'<p class="muted">暂无条目。</p>'))
 }
 if(modId==='rubrics'){
  const packs=(S.examProfile?.mountedPackDetails||[]).filter(p=>page.courseIds.includes(p.id)||p.category!=='公共课')
  const rubrics=packs.flatMap(p=>Object.entries(p.rubrics||{}).map(([k,v])=>({name:k,full:v.full,brief:v.brief})))
  return topBar+panel('<div class="row"><h3>评分标准</h3>'+btn('AI 核实','subAskMod:'+page.id+':rubrics','on')+'</div>'+
   (rubrics.length?'<div class="sp-rub-grid">'+rubrics.map(r=>'<div class="sp-rub-card"><div class="row"><b>'+esc(r.name)+'</b><span class="mem-badge reason">'+r.full+' 分</span></div><p>'+esc(r.brief)+'</p></div>').join('')+'</div>':'<p class="muted">暂无条目。</p>'))
 }
 if(modId==='sentence_lab'){
  return topBar+panel('<h3>长难句拆解</h3><textarea id="modTextInput" class="sp-textarea" placeholder="粘贴长难句…"></textarea><div class="ui-actions">'+btn('拆解','subRunText:sentence_lab','primary')+'</div>')
 }
 if(modId==='writing_clinic'){
  return topBar+panel('<h3>写作与翻译</h3><textarea id="modTextInput" class="sp-textarea" placeholder="粘贴题目与草稿…"></textarea><div class="ui-actions">'+btn('批改','subRunText:writing_clinic','primary')+'</div>')
 }
 if(modId==='analysis_pad'){
  return topBar+panel('<h3>分析题练笔</h3><textarea id="modTextInput" class="sp-textarea" placeholder="粘贴材料与作答…"></textarea><div class="ui-actions">'+btn('阅卷','subRunText:analysis_pad','primary')+'</div>')
 }
 const prompts={
  reading_notes:['阅读复盘'],
  timeline:['史纲脉络'],
  current_affairs:['时政热点']
 }
 const [titleTxt]=prompts[modId]||[pm?.name||modId]
 return topBar+panel('<div class="row"><h3 style="margin:0">'+esc(titleTxt)+'</h3>'+btn('AI 整理','subAskMod:'+page.id+':'+modId,'primary')+'</div>')
}
function subjectNodesSection(page){
 const list=subjectTopicsFor(page)
 const firstSub=page.subjects?.[0]||S.desk.subjects[0]||'专业课一'
 const subjBars=(page.subjects||[]).length>1
  ? '<div class="subj-bars" style="margin-bottom:12px">'+(page.subjects||[]).map(sub=>{
     const grp=list.filter(t=>t.subject===sub)
     const passed=grp.filter(t=>t.status==='已通关').length
     const pct=grp.length?Math.round((passed*100)/grp.length):0
     return '<button type="button" class="sp-subj-row" data-do="subOpenKb:'+esc(sub)+'"><span class="subj-name">'+esc(sub)+'</span><div class="subj-track"><i style="width:'+pct+'%"></i></div><small>'+passed+'/'+grp.length+' →</small></button>'
    }).join('')+'</div>'
  : ''
 return panel(
  '<div class="row"><h3>知识节点 <small>('+list.length+')</small></h3>'+
   '<div class="row" style="gap:6px">'+btn('+ 节点','subNewNode:'+firstSub,'on')+btn('导入教材','kbview:files','')+'</div></div>'+
  subjBars+
  (list.length
   ? '<div class="sp-node-grid">'+list.slice(0,18).map(t=>'<button type="button" class="sp-node-chip" data-do="read'+t.k+'"><b>'+esc(t.name)+'</b><small>'+esc(t.subject)+(t.chapter?' · '+esc(t.chapter):'')+'</small></button>').join('')+'</div>'
   : '<p class="muted" style="margin-top:6px">暂无节点。</p>')
 )
}
function atlas(){
 const pages=S?.examProfile?.subjectPages||[]
 if(!pages.length){
  return panel('<div class="row"><h3 style="margin:0">尚未确认考研科目</h3>'+btn('确认科目','path:exam','primary')+'</div>')
 }
 const page=pages.find(p=>p.id===activeSubjectPage)||pages[0]
 activeSubjectPage=page.id
 const brief=briefFor(page.id)
 const presets=presetsFor(page)
 const enabledList=(brief.enabledModules||[]).filter(id=>presets.some(p=>p.id===id))
 // Allow transient direct open of brain3d via /brain or open_brain_3d tool without cluttering default tabs
 const tabIds=['overview',...enabledList]
 if(subjectSubTab!=='overview'&&!tabIds.includes(subjectSubTab)&&!(subjectSubTab==='brain3d'&&page.id==='major'))subjectSubTab='overview'

 const list=subjectTopicsFor(page)
 const passed=list.filter(t=>t.status==='已通关').length
 const due=list.filter(t=>t.count&&t.due<=S.today).length
 const firstSub=page.subjects?.[0]||''

 const header='<div class="sp-head">'+
  '<div class="sp-head-top">'+
   '<div><span class="sp-kicker">'+esc(page.title)+'</span><h2>'+esc(page.subtitle||page.title)+'</h2></div>'+
   '<div class="sp-head-ops">'+btn('AI 出题','subAig:'+page.id,'on')+(firstSub?btn('知识库','subOpenKb:'+firstSub,''):'')+btn('改科目','path:exam','link')+'</div>'+
  '</div>'+
  '<div class="sp-kpis"><span><b>'+list.length+'</b> 节点</span><span><b>'+passed+'</b> 通关</span><span><b>'+due+'</b> 待复</span><span>'+esc((page.subjects||[]).join(' · '))+'</span></div>'+
 '</div>'+
 (tabIds.length>1?'<div class="seg-bar">'+tabIds.map(id=>{
  const lbl=id==='overview'?'总览':(presets.find(p=>p.id===id)?.name||id)
  return btn(lbl,'subtab:'+id,subjectSubTab===id?'on':'')
 }).join('')+'</div>':'')

 if(subjectSubTab!=='overview'){
  return header+renderEnabledModuleBody(page,brief,subjectSubTab)
 }
 return header+renderCourseBriefCard(page,brief)+subjectNodesSection(page)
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
 window.renderHarnessWelcome?.()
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
 if(a.startsWith('subtab:')){subjectSubTab=a.slice(7);if(subjectSubTab==='brain3d')section=0;if(subjectSubTab==='mixed_design'&&![1,2,3,4].includes(section))section=3;return render(10)}
 if(a.startsWith('subAig:')){const pid=a.slice(7);if(typeof selectAigTrack==='function')selectAigTrack(pid);quizTab=6;return render(2)}
 if(a.startsWith('subOpenKb:')){const sub=a.slice(10);kbVault=vaultForSubject(sub);kbSubj=sub;kbChap='';kbOpen=null;kbView='mindmap';ensureKbFolders();kbOpen.add(kbSubj);return render(5)}
 if(a.startsWith('subNewNode:')){const sub=a.slice(11);kbVault=vaultForSubject(sub);kbSubj=sub;kbOpen=null;draft={subject:sub,chapter:''};kbView='new';return render(5)}
 if(a.startsWith('subModToggle:')){
  const [,pid,mid,en]=a.split(':')
  const enable=en==='1'
  const res=await api('course-briefs',{op:'toggleModule',pageId:pid,moduleId:mid,enable})
  S=res.state;kitCache=null
  subjectSubTab=enable?mid:'overview'
  if(enable&&mid==='brain3d')section=0
  if(enable&&mid==='mixed_design')section=3
  render(10)
  return toast(enable?'已开启该可选模块':'已收起该模块')
 }
 if(a.startsWith('subResearch:')){
  const pid=a.slice(12)
  const sp=(S?.examProfile?.subjectPages||[]).find(p=>p.id===pid)
  const cname=sp?.subtitle||sp?.title||pid
  return window.sendToHarness?.(`请使用常开联网工具 web_search 调研我的「${cname}」（pageId="${pid}"）：了解当下主流教材/教培资料、历年真题特点、试卷考试形式、题型与分值分布，然后调用 save_course_brief(pageId="${pid}", ...) 写入本页课程基础认知档案（不要写进我的个人记忆），并可通过 suggestedModules 给出适合开启的预设模块建议，由我自己决定是否开启。`)
 }
 if(a.startsWith('subAskMod:')){
  const [,pid,mid]=a.split(':')
  const sp=(S?.examProfile?.subjectPages||[]).find(p=>p.id===pid)
  const pm=presetsFor(sp||{id:pid}).find(x=>x.id===mid)
  return window.sendToHarness?.(`请结合我的「${sp?.subtitle||pid}」课程基础认知与本地资料（必要时先 web_search 核实），帮我围绕「${pm?.name||mid}」整理核心要点或给我一条可落地的练习建议。`)
 }
 if(a.startsWith('subRunText:')){
  const mid=a.slice(11)
  const txt=$('#modTextInput')?.value.trim()||''
  if(!txt)return toast('请先在输入框中粘贴内容')
  const sp=(S?.examProfile?.subjectPages||[]).find(p=>p.id===activeSubjectPage)
  const map={
   sentence_lab:`请拆解下面这句「${sp?.subtitle||'考研外语'}」长难句：划出主干、标注从句与非谓语、点出熟词僻义并给精准译文：\n\n${txt}`,
   writing_clinic:`请加载 exam-grader 技能，按「${sp?.subtitle||'考研外语'}」阅卷标准点评下面这份作文/译文，标出语法硬伤并给 2 句升格表达：\n\n${txt}`,
   analysis_pad:`请加载 exam-grader 技能，按考研政治分析题采分点核验下面这份作答（原理定位、材料映射与遗漏要点）：\n\n${txt}`
  }
  return window.sendToHarness?.(map[mid]||txt)
 }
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

const $=s=>document.querySelector(s),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let S,view=-1,timer,k=0,busy=false,canvasOpen=false,fsPane=''

function setFullscreenPane(pane){
 const page=$('#page')
 // Preserve the visible question or paragraph when the available width changes.
 const bounds=page.getBoundingClientRect()
 const anchor=(fsPane==='canvas'||pane==='canvas')&&page.scrollTop>0&&bounds.width
  ? document.elementFromPoint(bounds.left+bounds.width*.65,bounds.top+bounds.height*.4)?.closest('.eq-card,.ob-doc>*,.studio-prompt,.studio-answer')
  : null
 const top=anchor?.getBoundingClientRect().top
 const leavingWork=fsPane==='canvas'
 fsPane=fsPane===pane?'':pane
 const sh=$('#hShell')
 sh.classList.remove('fs-side','fs-chat','fs-canvas')
 if(fsPane)sh.classList.add('fs-'+fsPane)
 const full=fsPane==='canvas'
 const toggle=$('#expandWork')
 toggle.title=full?'恢复分屏 (Esc)':'学习区全屏'
 toggle.innerHTML=icon(full?'restore':'expand',16)+(full?'恢复分屏':'全屏')
 if(anchor&&page.contains(anchor)){
  const offset=anchor.getBoundingClientRect().top-top
  page.scrollTop+=offset
 }
 if(leavingWork&&$('.inline-hint'))$('#hMessages').scrollTop=$('#hMessages').scrollHeight
 if($('#fsSideBtn')){$('#fsSideBtn').textContent=fsPane==='side'?'⤡':'⤢';$('#fsSideBtn').title=fsPane==='side'?'还原分屏':'侧栏全屏'}
 const chat=$('#fsChatBtn')
 chat.innerHTML=icon(fsPane==='chat'?'restore':'expand',16)
 chat.title=fsPane==='chat'?'恢复分屏':'对话全屏'
 chat.setAttribute('aria-label',chat.title)
}
window.setFullscreenPane=setFullscreenPane
let agentTab=0,kitCache=null,memFilter='active',memKind='all',memPreviewQuery=''

function providerConfig(){
 const preset=$('#providerPreset')?.value||localStorage.piPreset||'deepseek-flash'
 if(preset==='custom'){
  if(!$('#baseUrl').value.trim()||!$('#modelId').value.trim())throw Error('请在设置中填写自定义服务地址和模型 ID')
  return {
   preset,
   model:($('#modelId')?.value||localStorage.piModel||'deepseek-chat').trim(),
   baseUrl:($('#baseUrl')?.value||localStorage.piBaseUrl||'').trim()
  }
 }
 return {preset,model:preset,baseUrl:''}
}
window.providerConfig=providerConfig

function initProviderUI(){
 const presetEl=$('#providerPreset'),urlEl=$('#baseUrl'),modEl=$('#modelId'),wrap=$('#customProviderFields')
 if(!presetEl)return
 presetEl.value=localStorage.piPreset||'deepseek-flash'
 urlEl.value=localStorage.piBaseUrl||''
 modEl.value=localStorage.piModel||''
 const syncVis=()=>{wrap.hidden=presetEl.value!=='custom'}
 syncVis()
 presetEl.onchange=()=>{if([presetEl.value,localStorage.piPreset].includes('custom'))$('#key').value='';localStorage.piPreset=presetEl.value;syncVis()}
 urlEl.oninput=()=>{$('#key').value='';localStorage.piBaseUrl=urlEl.value}
 modEl.oninput=()=>{localStorage.piModel=modEl.value}
}
initProviderUI()

function toast(t){clearTimeout(timer);if($('dialog').open){$('#prefStatus').textContent=t;timer=setTimeout(()=>$('#prefStatus').textContent='',4200);return}$('#toast').hidden=false;$('#toast').textContent=t;timer=setTimeout(()=>$('#toast').hidden=true,4200)}
async function api(route,data={},file){
 const r=await fetch('/'+route,{method:'POST',headers:{'X-Study':$('meta[name=token]').content,filename:file?encodeURIComponent(file.name):''},body:file||JSON.stringify(data)})
 const j=await r.json();if(!r.ok)throw Error(j.error);return j
}
window.onunhandledrejection=e=>toast(e.reason?.message||String(e.reason))
const preferences=$('#preferences')
$('#expandWork').onclick=()=>setFullscreenPane('canvas')
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&fsPane==='canvas'&&!e.isComposing&&!e.defaultPrevented&&!preferences.open)setFullscreenPane('')
})
$('#settings').onclick=()=>showSettings()
$('#prefDone').onclick=()=>preferences.close()
$('#prefNav').onclick=e=>{if(e.target.dataset.pref)showSettings(e.target.dataset.pref)}
function showSettings(tab='model'){
 const key=String(tab)
 if(!preferences.open){
  $('#toast').hidden=true
  preferences.showModal()
 }
 preferences.dataset.tab=key
 $('#prefStatus').textContent=''
 $('#prefNav').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.pref===key))
 $('#modelSettings').hidden=key!=='model'
 $('#prefPanel').hidden=key==='model'
 $('#prefBody').scrollTop=0
 if(key==='model')return
 if(key==='tasks')return renderReminders()
 agentTab=Number(key)
 $('#prefPanel').textContent='正在读取本机记录…'
 return loadAgentKit()
}
function renderReminders(){
 if(preferences.open&&preferences.dataset.tab==='tasks')$('#prefPanel').innerHTML=tasksPage()
}
function renderPreferences(){
 if(preferences.open&&preferences.dataset.tab===String(agentTab))$('#prefPanel').innerHTML=agentArchPage()
}
$('dialog').onclose=()=>{
 const ok=!!($('#key').value||S?.hasKey)&&($('#providerPreset').value!=='custom'||!!($('#baseUrl').value.trim()&&$('#modelId').value.trim()))
 const cfg={model:$('#providerPreset').value==='custom'?$('#modelId').value:$('#providerPreset').value}
 $('#connection').textContent=ok?(cfg.model+' · 已配置'):'本地模式'
 $('#connection').classList.toggle('ready',ok)
}
const btn=(label,action,cls='')=>'<button type="button" class="'+cls+'" data-do="'+action+'">'+label+'</button>'
const title=(t,d)=>'<div class="page-head"><div><h1>'+t+'</h1><p>'+d+'</p></div></div>'
const panel=x=>'<div class="panel">'+x+'</div>'
const box=x=>'<div class="box">'+esc(x)+'</div>'
const row=x=>'<div class="row">'+x+'</div>'
const current=()=>S.schedule.find(x=>x.k===k)||S.schedule[0]
const err=e=>S.bank[e.k][e.q][2]!==e.pick
const wrong=()=>S.events.filter(err)

const paths={
 expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 restore:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
 home:'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4M12 21h9',
 star:'M10 4Q10 13 2 13q8 0 8 9 0-9 8-9-8 0-8-9ZM19 2v6m-3-3h6',
 folder:'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2zM3 10h18',
 gear:'M4 7h8m5 0h3M4 17h3m5 0h8M12 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M7 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
 date:'M3 6h18v15H3zM3 11h18M8 3v5m8-5v5',
 bell:'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
 arrow:'M4 12h16m-7-7 7 7-7 7',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 chart:'M3 20h18M5 16v-5m7 5V4m7 12V8',stack:'m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',trend:'M3 18 10 7l5 6 6-9M3 6l18 14',
 moon:'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 check:'m5 12 5 5 9-10',next:'m9 6 6 6-6 6'
}
const icon=(name,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`

$('#expandWork').innerHTML=icon('expand',16)+'全屏'
$('#fsChatBtn').innerHTML=icon('expand',16)
$('#settings').innerHTML=icon('gear',16)+'<span>设置</span>'
const theme=dark=>{
 document.documentElement.dataset.theme=dark?'dark':'light'
 $('#theme').innerHTML=icon(dark?'sun':'moon',16)+'<span>'+(dark?'浅色':'深色')+'</span>'
}
theme(localStorage.theme==='dark')
$('#theme').onclick=()=>{theme(document.documentElement.dataset.theme!=='dark');localStorage.theme=document.documentElement.dataset.theme}

function learn(){
 return panel('<h2>2 × 2 混合实验设计 · 交互图解</h2><p>甲组做提取练习，乙组做重复阅读，两组在学习前后各测一次。拖动滑块观察折线斜率差异（交互作用）。</p><div class="grid"><div><svg class="chart" id="chart" viewBox="0 0 390 245"></svg></div><div><h3>拖动后测均分</h3>甲组 · 提取练习　<b id="va"></b><input id="a" type="range" min="40" max="95" value="80">乙组 · 重复阅读　<b id="vb"></b><input id="b" type="range" min="40" max="95" value="75"><div class="box" id="diff"></div></div></div>')+
 panel(S.notes.map((n,i)=>'<div class="line"><div class="tag">L'+(i+1)+'　'+['辨析 · 如何判断因素类型','提取 · 解释为什么是混合设计','迁移 · 如果两组提升相同呢？'][i]+'</div><p>'+n+'</p>'+btn('做一道题 →','q'+i,'on')+'</div>').join(''))
}
function graph(){
 if(!$('#a'))return
 let a=+$('#a').value,b=+$('#b').value,d=a-60-(b-65)
 $('#va').textContent=a;$('#vb').textContent=b
 $('#diff').textContent='甲组变化 '+(a-60)+' 分，乙组变化 '+(b-65)+' 分。\n变化量之差（甲 − 乙）为 '+d+' 分。'+(d?'':'两条线平行，无明显交互趋势。')
 let y=x=>210-(x-40)*3
 $('#chart').innerHTML=[40,50,60,70,80,90].map(x=>`<path stroke="#d7dfd3" d="M42 ${y(x)}H325"/><text x="10" y="${y(x)+5}">${x}</text>`).join('')+[[60,a,'#7653de','甲'],[65,b,'#d17235','乙']].map(([v,w,c,l],i)=>`<g fill="${c}"><path d="M65 ${y(v)}L305 ${y(w)}" stroke="${c}" stroke-width="3" stroke-dasharray="${i?'7 4':'none'}"/><circle cx="65" cy="${y(v)}" r="5"/><circle cx="305" cy="${y(w)}" r="5"/><text x="323" y="${y(w)+5+(Math.abs(a-b)<6?(i?10:-10):0)}">${l}</text></g>`).join('')+'<text x="46" y="239">前测</text><text x="286" y="239">后测</text>'
}

let pick=-1,hint=false,q,done=false
function questionMenu(){
 const subject=i=>i<3?'实验设计专题':S.cards[i-3].subject
 const linkedCards=(S.qbank?.cardsForMcq?.[k]||[]).map(id=>item(id)).filter(Boolean)
 return '<div class="q-menu"><select aria-label="切换练习学科" id="subject" class="inline-select">'+[...new Set(S.names.map((_,i)=>subject(i)))].map(s=>'<option '+(s===subject(k)?'selected':'')+'>'+s+'</option>').join('')+'</select><div class="q-topics">'+S.names.map((n,i)=>subject(i)===subject(k)?btn(n,'q'+i,k===i?'on':''):'').join('')+'</div>'+btn('查看考点',k<3?'section1':'read'+k,'link')+'</div>'+
  (linkedCards.length?'<div class="kb-link-strip"><small>关联知识库：</small>'+linkedCards.map(c=>btn(esc(c.name),'read'+c.k,'kb-chip')).join('')+'</div>':'')
}
function quizPanel(){
 pick=-1;hint=false;done=false;q=current().q
 const [t,o]=S.bank[k][q]
 return questionMenu()+panel('<h2>'+t+'</h2>'+o.split('|').map((x,i)=>btn('<b>'+'ABC'[i]+'</b>'+x,'p'+i,'choice')).join('')+
  '<div id="hint">'+btn('看线索','hint','on')+btn('问 Pi 要提示','askHint','link')+'</div>'+
  '<input id="why" placeholder="选填：记一句你的判断依据（答对可直接提交）">'+
  row('<select id="conf" class="inline-select"><option value="2">不太确定</option><option value="1">猜的</option><option value="3">很有把握</option></select>'+btn('提交作答','submit','primary'))+
  '<div id="feedback"></div>')
}

function closeCanvas(){
 if(typeof unmountBrain3D==='function')unmountBrain3D()
 $('#toast').hidden=true
 canvasOpen=false;view=-1
 if(fsPane==='canvas')setFullscreenPane('')
 $('#hCanvas').hidden=true
 $('#hShell').classList.remove('has-canvas')
 window.renderHarnessSidebar?.()
 window.renderHarnessWelcome?.()
}

function activeCanvasKey(){
 if(!canvasOpen)return ''
 if(view===11)return 'calendar'
 if(view===10)return 'brain'
 if(view===5||view===9)return 'kb'
 if(view===2)return 'quiz'
 return ''
}

function getUiContext(){
 if(!canvasOpen)return null
 if(view===10&&section===0){
  const r=brainById(region)
  return {canvas:'brain',regionId:r.id,summary:'3D 脑区模型（正在查看：'+r.name+'，视角：'+brainPreset+(brainQuiz?'，定位自测中':'')+'）'}
 }
 if(view===10)return {canvas:'atlas',summary:'互动专题（'+['3D 脑区模型','心理学家','实验范式','2×2 混合设计图解','专题对照','统计选型与计算'][section]+'）'}
 if(view===11)return {canvas:'calendar',day:planDate(),summary:'学习日历（当前选中日期：'+planDate()+'）'}
 if(view===5){
  const t=item(kbId)
  return {canvas:'kb',k:kbId,summary:'知识库树（当前查看：'+(kbView==='card'&&t?t.subject+' / '+t.name:kbView)+'）'}
 }
 if(view===2)return {canvas:'quiz',summary:'刷题与模拟阅卷（'+['内置精练：'+S.names[k],'真题与模考题库','闭卷与模拟阅卷：'+(typeof activeExamQ!=='undefined'&&activeExamQ?activeExamQ.source+' #'+activeExamQ.qnum:(item(focusId)?.name||'')),'错题本','选择范围','筛选真题','AI 模拟题 · '+(drill?.scope||drillForm.text||item(drillForm.k)?.name||'选择范围')][quizTab]+'）'}
 return null
}
window.getUiContext=getUiContext

function agentArchPage(){
 if(!kitCache)return title('Agent 架构与记忆系统','正在加载考生学习状况诊断、四层记忆系统与预装循环配置…')+panel('<p class="muted">加载中…</p>')
 const k=kitCache,d=k.diagnostic,ms=k.memorySystem||{items:[],activated:{pinned:[],contextual:[],allActivated:[],totalActive:0,totalResolved:0},kindLabels:{}}
 const act=ms.activated
 const loopSteps=[['1. Observe','强制注入 Tier 2 画像诊断与 Tier 3 激活记忆'],['2. Load Skill','按需加载 '+k.skills.length+' 个 312 专业业务技能'],['3. Plan','多步任务调用 set_plan 展示实时步骤'],['4. Act','调用 '+k.tools.length+' 个本地工具自动执行并联动画布'],['5. Verify','工具自纠错提示与状态校验'],['6. Auto-Memory','回合末底层记忆引擎反思更新 Tier 2/3']]
 const memTiers=[
  ['Tier 1 · 单会话工作记忆','单会话隔离','当前会话最近 8 条消息 + 超 14 条自动压缩滚动摘要。仅在本会话内生效，新建对话即清空隔离。'],
  ['Tier 2 · 全局常驻核心','每轮 100% 激活','PROFILE.md + LEARNER_STATE.md + 实时行为诊断快照。跨会话共享，支撑考期、阶段与薄弱科全局认知。'],
  ['Tier 3 · 全局按需激活','每轮 Top 8 精准召回','结构化记忆库（误区/口诀/习惯/复查/里程碑）。置顶/到期 Top 3 + 话题/画布匹配 Top 5，避免上下文膨胀。'],
  ['Tier 4 · 情景历史归档','默认休眠 · 显式召回','过往会话摘要、助教长记录与已攻克旧误区。默认零 Token 占用，仅在调用 recall_memory 时按需检索。']
 ]
 const filteredMems=(ms.items||[]).filter(m=>(memFilter==='all'||m.status===memFilter)&&(memKind==='all'||m.kind===memKind))
 const kindOpts=[['misconception','思维误区'],['mnemonic','口诀锚点'],['preference','学习习惯'],['followup','待跟进复查'],['milestone','已突破']]
 const subjOpts=['','普通心理学','发展心理学','教育心理学','社会心理学','实验心理学','心理统计学','心理测量学']
 return '<h3>'+['学习画像','长期记忆','教学技能','教学规则','Agent 架构'][agentTab]+'</h3>'+
  (agentTab===0
   ? '<div class="diag-kpis">'+
      '<div class="kpi-card"><small>考点覆盖</small><b>'+d.totalSeen+' / '+d.totalTopics+'</b><span>已通关 '+d.totalPassed+' · 待复习 '+d.dueCount+'</span></div>'+
      '<div class="kpi-card"><small>内置题近 60 次正确率</small><b>'+(d.errors.accuracyPct!=null?d.errors.accuracyPct+'%':'未作答')+'</b><span>高信心错 '+d.errors.highConfWrong+' 道</span></div>'+
      '<div class="kpi-card"><small>近 7 天日历执行</small><b>'+(d.rhythm.adherencePct!=null?d.rhythm.adherencePct+'%':'未排')+'</b><span>已排 '+d.rhythm.plannedDays7d+' 天 · '+d.rhythm.doneSlots7d+'/'+d.rhythm.totalSlots7d+' 段</span></div>'+
      '<div class="kpi-card"><small>活跃记忆</small><b>'+act.totalActive+' 条</b><span>已攻克归档 '+act.totalResolved+' 条</span></div>'+
     '</div>'+
     panel('<h3>试卷作答 · 最近 60 次</h3><p>未点解析时答对 '+S.learning.exams.right+' / '+S.learning.exams.independent+' 次，待复测 '+S.learning.retries.length+' 道。</p>')+
     (d.profileGaps.length?'<div class="panel gap-panel"><div class="row"><h3>Pi 尚未了解的关键信息（'+d.profileGaps.length+' 项）</h3>'+btn('让 Pi 主动摸底建档 →','startIntake','primary')+'</div><ul>'+d.profileGaps.map(g=>'<li>'+esc(g)+'</li>').join('')+'</ul></div>':'')+
     panel('<div class="row"><h3>七科卡片通关比例</h3>'+(!d.profileGaps.length?btn('让 Pi 重新校准画像','startIntake','on'):'')+'</div><div class="subj-bars">'+d.subjects.map(x=>'<div class="subj-row"><span class="subj-name">'+esc(x.name)+'</span><div class="subj-track"><i style="width:'+x.pct+'%"></i></div><small>'+x.passed+'通 / '+x.seen+'练 / '+x.total+'总'+(x.due?' · 到期 '+x.due:'')+'</small></div>').join('')+'</div>')+
     panel('<h3>当前学习状况</h3><p class="muted">每轮对话必激活。Pi 会在摸底、抽背和回合末反思时自动更新，你也可以直接修正。</p><textarea id="docLearnerState" class="arch-edit">'+esc(k.docs.learnerState)+'</textarea>'+btn('保存学习状况画像','asave:learnerState','primary'))+
     panel('<h3>基础画像</h3><textarea id="docProfile" class="arch-edit">'+esc(k.docs.profile)+'</textarea>'+btn('保存考生画像','asave:profile','on'))
   : agentTab===1
   ? '<details><summary>记忆如何工作</summary><div class="mem-tiers">'+memTiers.map(([t,badge,desc],idx)=>'<div class="mem-tier-card t'+(idx+1)+'"><div class="mem-tier-head"><b>'+t+'</b><span class="mem-badge">'+badge+'</span></div><p>'+desc+'</p></div>').join('')+'</div>'+
     panel('<div class="row"><h3>本轮实时激活预览（Top '+act.allActivated.length+' / 上限 8 条）</h3><small>自动按「置顶/到期 Top 3 + 话题/画布语义 Top 5」装配</small></div>'+
      '<div class="mem-test-bar"><input id="memTestQ" value="'+esc(memPreviewQuery)+'" placeholder="输入模拟提问测试精准激活，如：海马、信号检测论、方差分析…">'+btn('模拟激活预览','mtest','on')+'</div>'+
      (act.allActivated.length
       ? '<div class="mem-act-list">'+act.allActivated.map(m=>'<div class="mem-act-item"><span class="mem-badge kind-'+esc(m.kind)+'">'+esc(ms.kindLabels[m.kind]||m.kind)+'</span><span class="mem-badge reason">'+esc(m.reason||'已激活')+'</span><span class="mem-act-txt">[#'+m.id+'] '+esc(m.content)+'</span>'+(m.subject?'<small>'+esc(m.subject)+'</small>':'')+'</div>').join('')+'</div>'
       : '<p class="muted" style="margin-top:8px">当前输入下暂无激活的 Tier 3 长期记忆（添加置顶记忆或输入与记忆标签匹配的话题即可看到精准召回）。</p>'))+
     '</details>'+panel('<div class="row"><h3>记忆条目</h3><div class="mem-filters">'+
      btn('活跃 ('+act.totalActive+')','mflt:active',memFilter==='active'?'on':'')+
      btn('已攻克 ('+act.totalResolved+')','mflt:resolved',memFilter==='resolved'?'on':'')+
      btn('全部 ('+(ms.items||[]).length+')','mflt:all',memFilter==='all'?'on':'')+
      '<select id="memKindSel" class="inline-select"><option value="all">全部类型</option>'+kindOpts.map(([v,l])=>'<option value="'+v+'"'+(memKind===v?' selected':'')+'>'+l+'</option>').join('')+'</select>'+
      '</div></div>'+
      '<div class="mem-form">'+
       '<select id="memNewKind" class="inline-select">'+kindOpts.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'+
       '<select id="memNewSubj" class="inline-select"><option value="">跨学科/通用</option>'+subjOpts.slice(1).map(s=>'<option value="'+s+'">'+s+'</option>').join('')+'</select>'+
       '<select id="memNewImp" class="inline-select"><option value="2">常规激活</option><option value="3">置顶核心</option><option value="1">低优先级</option></select>'+
       '<input id="memNewTags" placeholder="标签（空格/逗号分隔，如 海马 杏仁核）">'+
       '<input id="memNewDue" type="date" title="仅待跟进复查可选填复查日期">'+
       '<input id="memNewContent" class="mem-form-wide" placeholder="记一条原子化长期记忆，例如：容易把信号检测论 d′ 和 β 的含义搞反">'+
       btn('+ 写入记忆','madd','primary')+
      '</div>'+
      (filteredMems.length
       ? '<div class="mem-list">'+filteredMems.map(m=>'<div class="mem-row'+(m.status==='resolved'?' is-res':'')+'">'+
          '<div class="mem-row-main">'+
           '<div class="mem-row-meta"><span class="mem-id">#'+m.id+'</span><span class="mem-badge kind-'+esc(m.kind)+'">'+esc(ms.kindLabels[m.kind]||m.kind)+'</span>'+
            (m.importance===3?'<span class="mem-badge pin">置顶</span>':'')+
            (m.subject?'<span class="mem-badge subj">'+esc(m.subject)+'</span>':'')+
            (m.dueDay?'<span class="mem-badge due">复查 '+esc(m.dueDay)+'</span>':'')+
            (m.tags||[]).map(tg=>'<span class="mem-tag">#'+esc(tg)+'</span>').join('')+
           '</div>'+
           '<p class="mem-row-body">'+esc(m.content)+'</p>'+
           '<small class="muted">更新 '+esc(m.updatedAt)+' · 命中激活 '+m.hits+' 次'+(m.lastUsed?' · 最近激活 '+esc(m.lastUsed):'')+'</small>'+
          '</div>'+
          '<div class="mem-row-ops">'+
           (m.status==='active'?btn(m.importance===3?'取消置顶':'置顶','mpin:'+m.id,m.importance===3?'on':''):'')+
           btn(m.status==='resolved'?'恢复活跃':'标为已攻克','mres:'+m.id,'')+
           btn('删除','mdel:'+m.id,'')+
          '</div></div>').join('')+'</div>'
       : '<p class="muted" style="padding:10px 0">当前筛选下暂无记忆条目。随着对话学习，Pi 会自动沉淀你的思维误区、自创口诀与复查计划，也可以在上方手动录入。</p>'))+
     panel('<details><summary>查看 MEMORY.md 自动同步镜像（供本地 Obsidian / 人工检阅）</summary><pre class="arch-pre">'+esc(k.docs.memory)+'</pre></details>')
   : agentTab===2
   ? '<div class="arch-loop">'+loopSteps.map(([a,b])=>'<div class="loop-node"><b>'+a+'</b><small>'+b+'</small></div>').join('')+'</div>'+
     panel('<h3>预装 312 专业技能（Progressive Disclosure）</h3><p class="muted">启动时仅注入轻量索引，遇到对应场景由 Agent 自动调用 <code>load_skill</code> 按需加载完整 SOP；你也可以在「个人数据/agent/skills/」新增自定义技能。</p>'+
     k.skills.map(s=>'<details class="skill-card"><summary><span class="t-tag remind">'+esc(s.source)+'</span><b>'+esc(s.name)+'</b><small>'+esc(s.description)+'</small></summary><pre class="arch-pre">'+esc(s.body)+'</pre></details>').join(''))
   : agentTab===3
   ? panel('<h3>教学宪法 · SOUL.md</h3><textarea id="docSoul" class="arch-edit">'+esc(k.docs.soul)+'</textarea>'+btn('保存宪法覆盖','asave:soul','primary'))+
     panel('<h3>标准循环协议 · WORKFLOW.md</h3><textarea id="docWorkflow" class="arch-edit">'+esc(k.docs.workflow)+'</textarea>'+btn('保存循环协议','asave:workflow','primary'))+
     panel('<h3>巡检清单草稿（尚未自动执行）</h3><textarea id="docHeartbeat" class="arch-edit">'+esc(k.docs.heartbeat)+'</textarea>'+btn('保存清单草稿','asave:heartbeat','on'))
   : panel('<h3>实时行为诊断快照（自动注入每轮对话）</h3><pre class="arch-pre">'+esc(k.snapshot)+'</pre>')+
     panel('<h3>已挂载本地工具（'+k.tools.length+' 个）</h3><div class="tool-reg">'+k.tools.map(t=>'<div class="tool-reg-item"><div><code>'+esc(t.name)+'</code><b>'+esc(t.label)+'</b></div><small>'+esc(t.description)+'</small></div>').join('')+'</div>')+
     panel('<details><summary>展开查看：此刻接入 AI 时实际装配的完整 System Prompt（'+k.assembledPreview.length+' 字）</summary><pre class="arch-pre">'+esc(k.assembledPreview)+'</pre></details>')
  )
}

async function loadAgentKit(queryText=memPreviewQuery){
 kitCache=await api('harness/kit',{op:'inspect',uiContext:getUiContext(),queryText})
 renderPreferences()
}
window.loadAgentKit=loadAgentKit

function render(v=view){
 if(typeof unmountBrain3D==='function')unmountBrain3D()
 if(recording)recording.stop()
 // v===0 returns focus to main chat without crashing legacy callers
 if(v===0){window.renderHarnessSidebar?.();window.renderHarnessWelcome?.();return}
 if(v===1){section=3;v=10}
 if(v===4){kbView='files';v=5}
 if(v===6||v===8){kbView='card';v=5}
 if(v===7){quizTab=2;v=2}
 if(v===9){kbView='new';v=5}
 if(v===3){$('#hInput')?.focus();return}
 if(v<0)return

 if(view!==v)$('#toast').hidden=true
 view=v;canvasOpen=true
 if(fsPane==='side'||fsPane==='chat')setFullscreenPane('')
 $('#hCanvas').hidden=false
 $('#hShell').classList.add('has-canvas')

 const previous=$('#page').className,previousTop=$('#page').scrollTop
 $('#workBack').hidden=v!==2||quizTab===4
 $('#workTitle').textContent=v===2?['内置精练','本机试卷','抽背与批改','错题本','刷题与错题','历年真题','AI 模拟题'][quizTab]:({5:'知识库',10:'互动专题',11:'学习日历'})[v]
 $('#page').className='h-canvas-body canvas-view view'+v
 const renderers={2:practiceHub,5:knowledgeBase,10:atlas,11:dayPage}
 $('#page').innerHTML=(renderers[v]||atlas)()
 const subview=String(v===2?quizTab:v===10?section:v===5?kbView+kbId:'')
 $('#page').scrollTop=previous===$('#page').className&&$('#page').dataset.subview===subview?previousTop:0
 $('#page').dataset.subview=subview

 if(v===10&&section===3)graph()
 if(v===10&&section===0)mountBrainUI()
 if(v===2&&quizTab===1)loadExamBank()
 if(v===2&&quizTab===2){
  if($('#request'))$('#request').value=requestText
  document.querySelectorAll('#slots input').forEach((x,i)=>x.checked=!!checkedSlots[i])
 }
 if(v===5&&kbView==='card')loadKbQuestions(kbId)
 if(v===5&&kbView==='files'&&$('#upload'))$('#upload').onchange=async e=>{
  const results=[];for(const f of e.target.files){try{if(f.size>64*1024*1024)throw Error('超过 64 MB');toast('正在解析 '+f.name);const r=await api('import',{},f);results.push(f.name+' 已导入 '+r.n+' 段')}catch(e){results.push(f.name+'：'+e.message)}}
  S=await api('state');if(view===5&&kbView==='files'){render(5);$('#result').textContent=results.join(' / ')}toast('解析完成')
 }
 window.renderHarnessSidebar?.()
 window.renderHarnessWelcome?.()
}

function openCanvasDirective(d){
 if(!d?.view)return
 if(d.view==='brain'){
  section=0
  if(d.regionId!=null)region=d.regionId
  if(d.preset)brainPreset=d.preset
  if(d.quiz){brainQuiz={targetId:0,pickedId:-1,ok:false,hint:false,score:0,total:0,asked:[]};nextBrainQuiz()}
  else brainQuiz=null
  render(10)
  if(d.preset)setTimeout(()=>setBrain3DPreset(d.preset),180)
  return
 }
 if(d.view==='mixed'){section=3;return render(10)}
 if(d.view==='compare'){section=4;return render(10)}
 if(d.view==='math'){section=5;return render(10)}
 if(d.view==='calendar'){
  if(d.day){selectedDay=d.day;const [y,mo]=d.day.split('-').map(Number);calYear=y;calMonth=mo}
  refreshDayDraft(planDate())
  return render(11)
 }
 if(d.view==='kb'){
  kbView=d.kbView||'card'
  if(d.k!=null){kbBrowse=false;kbId=d.k;const t=item(d.k);if(t){ensureKbFolders();kbOpen.add(t.archived?'已归档':t.subject)}}
  return render(5)
 }
 if(d.view==='quiz'){
  if(S.bank[d.k])k=d.k
  quizTab=({1:2,2:3,3:5,4:6})[d.tab]??4
  if(d.tab===1&&d.k!=null&&item(d.k))return begin(d.k)
  return render(2)
 }
 if(d.view==='tasks')return showSettings('tasks')
 if(d.view==='agent'){
  memPreviewQuery=d.queryText||''
  return showSettings(d.tab??4)
 }
}
window.openCanvasDirective=openCanvasDirective
window.closeCanvas=closeCanvas

document.oninput=e=>{
 const t=e.target
 if(t.id==='filter'){filter=t.value;if($('#kbTreeBody'))$('#kbTreeBody').innerHTML=kbTreeHtml()}
 if(t.id==='eqSearch'){eqOnly=null;eqQuery=t.value;loadExamBank()}
 if(t.id==='request')requestText=t.value
 if(t.id==='response')response=t.value
 if(t.id==='task'){task=t.value;variant=null;taskSource=item(focusId)?.answer||''}
 if(t.id==='a'||t.id==='b')graph()
 if(t.id==='bOpacity'){brainOpacity=+t.value;$('#bOpVal').textContent=brainOpacity+'%';setBrain3DState({opacity:brainOpacity/100})}
 if(t.id==='bSplit'){brainSplit=+t.value;$('#bSplitVal').textContent=brainSplit+'%';setBrain3DState({split:brainSplit/100})}
}
document.onchange=e=>{
 const t=e.target;studioChange(t)
 if(t.id==='subject'){k=t.selectedIndex===0?0:3+S.cards.findIndex(x=>x.subject===t.value);quizTab=0;render(2)}
 if(t.id==='memKindSel'){memKind=t.value;renderPreferences()}
}
document.onclick=async e=>{
 const cBtn=e.target.closest('[data-canvas]')
 if(cBtn){
  if(cBtn.dataset.canvas===activeCanvasKey()){if(fsPane)setFullscreenPane('');return}
  if(cBtn.dataset.canvas==='close')return closeCanvas()
  return openCanvasDirective({view:cBtn.dataset.canvas})
 }
 const el=e.target.closest('[data-do]');if(!el)return
 const a=el.dataset.do,i=Number(a.match(/\d+$/)?.[0])
 if(busy)return toast('Pi 正在处理，请稍候')
 if(a.startsWith('dr:topic:')){
  if(drillBusy)return
  const x=specialSets[section-1][i]
  drillForm={k:null,text:x[0],quote:x.join('。')};drill=verdict=preview=null;drillMessage='';quizTab=6;return render(2)
 }
 if(a.startsWith('dr:'))return drillAction(a)
 if(a.startsWith('path:'))return pathAction(a)

 if(a.startsWith('mflt:')){memFilter=a.slice(5);return renderPreferences()}
 if(a==='mtest'){memPreviewQuery=$('#memTestQ')?.value.trim()||'';await loadAgentKit(memPreviewQuery);return}
 if(a==='madd'){
  const content=$('#memNewContent')?.value.trim()||''
  if(!content)return toast('请先输入记忆内容')
  kitCache=await api('harness/kit',{
   op:'addMemory',
   kind:$('#memNewKind')?.value||'misconception',
   subject:$('#memNewSubj')?.value||'',
   importance:Number($('#memNewImp')?.value)||2,
   tags:$('#memNewTags')?.value||'',
   dueDay:$('#memNewDue')?.value||'',
   content,
   uiContext:getUiContext()
  })
  toast(kitCache.item?.merged?'已合并相似记忆':'已写入 Tier 3 长期记忆')
  return renderPreferences()
 }
 if(a.startsWith('mpin:')){kitCache=await api('harness/kit',{op:'pinMemory',id:Number(a.slice(5)),uiContext:getUiContext()});toast('已更新置顶状态');return renderPreferences()}
 if(a.startsWith('mres:')){kitCache=await api('harness/kit',{op:'resolveMemory',id:Number(a.slice(5)),uiContext:getUiContext()});toast('已更新记忆攻克状态');return renderPreferences()}
 if(a.startsWith('mdel:')){kitCache=await api('harness/kit',{op:'deleteMemory',id:Number(a.slice(5)),uiContext:getUiContext()});toast('已删除该条记忆');return renderPreferences()}
 if(a==='startIntake'){
  preferences.close()
  window.sendToHarness?.('请结合我目前本地的学习行为诊断与画像缺口，通过简短自然的对话摸底，帮我建立准确的 312 当前学习状况画像并同步考期与学习节奏。')
  return
 }
 if(a.startsWith('asave:')){
  const key=a.slice(6)
  const map={learnerState:'#docLearnerState',profile:'#docProfile',memory:'#docMemory',heartbeat:'#docHeartbeat',soul:'#docSoul',workflow:'#docWorkflow'}
  const content=$(map[key])?.value||''
  kitCache=await api('harness/kit',{op:'saveDoc',key,content,mode:'replace'})
  toast('已保存')
  return renderPreferences()
 }
 if(!/^(card|v|q|p|review)\d+$|^(hint|askHint|submit|export)$/.test(a))return studioClick(a,i)
 if(a.startsWith('card')){kbView='card';kbId=i+3;ensureKbFolders();if(S.cards[i])kbOpen.add(S.cards[i].subject);return render(5)}
 if(/^v\d/.test(a))return render(i)
 if(/^q\d/.test(a)){k=i;quizTab=0;return render(2)}
 if(/^p\d/.test(a)&&!done){pick=i;document.querySelectorAll('.choice').forEach((b,j)=>b.classList.toggle('on',i===j))}
 if(a==='askHint')return window.askForHint(currentExercise(),el)
 if(a==='hint'&&!done){
  hint=true
  el.replaceWith(Object.assign(document.createElement('span'),{textContent:'线索：'+S.bank[k][q][4]}))
 }
 if(a==='submit'&&!done){
  if(pick<0)return toast('请先选一个选项')
  const reason=$('#why').value.trim()||'直接作答',conf=+$('#conf').value
  el.disabled=true
  try{
   const res=await api('attempt',{k,q,pick,conf,hint,reason})
   done=true;$('#hint').hidden=true;S=await api('state');kitCache=null;window.renderHarnessWelcome?.();let [t,o,correct,why]=S.bank[k][q]
   $('#feedback').innerHTML='<div class="box '+(res.ok?'brain-ok':'brain-err')+'">'+(res.ok?(hint?'提示后答对':'✓ 独立答对'):conf===3?'✕ 高信心错误，建议重点复盘':'✕ 答错了，看下解析')+' · 正确答案 '+'ABC'[correct]+'</div>'+box(why+'\n下次复习：'+res.due)+row(btn('下一题 →','q'+k,'primary')+btn('问 Pi 解析','review0','on')+btn('闭卷迁移练','deep'+k))+(res.ok?'':diagnosis(S.events[0]))
   $('#why').disabled=true;$('#conf').disabled=true
  }catch(e){el.disabled=false;throw e}
 }
 if(a.startsWith('review')){
  const ev=S.events[i],[t,o,c,why]=S.bank[ev.k][ev.q]
  window.sendToHarness?.('请分析我这道错题（'+S.names[ev.k]+'）：\n题干：'+t+'\n我的选择：'+o.split('|')[ev.pick]+'，正确答案：'+o.split('|')[c]+'\n请指出我的错因类型并帮我区分易混概念。')
  return
 }
 if(a==='export'){const r=await api('export');$('#path').innerHTML=box('已生成三页快照，仓库位置：\n'+r.folder)}
}

$('#fsSideBtn').onclick=()=>setFullscreenPane('side')
$('#fsChatBtn').onclick=()=>setFullscreenPane('chat')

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
function showCanvasChat(){
 if(!canvasOpen)return
 if(matchMedia('(max-width:680px)').matches){
  if(fsPane!=='chat')setFullscreenPane('chat')
 }else if(fsPane==='canvas')setFullscreenPane('')
}

let agentTab=0,kitCache=null,memFilter='active',memKind='all',memPreviewQuery=''

function providerConfig(){
 const mc=S?.modelConfig
 const preset=$('#providerPreset')?.value||mc?.preset||'deepseek-flash'
 if(preset==='custom'){
  const url=($('#baseUrl')?.value||mc?.baseUrl||'').trim()
  const mod=($('#modelId')?.value||mc?.model||'').trim()
  if(!url||!mod)throw Error('请在设置中填写自定义服务地址和模型 ID')
  return {preset,model:mod,baseUrl:url}
 }
 return {preset,model:preset,baseUrl:''}
}
window.providerConfig=providerConfig

function hasModelKey(){
 if(($('#key')?.value||'').trim())return true
 const mc=S?.modelConfig
 if(!mc)return !!S?.hasKey
 const preset=$('#providerPreset')?.value||mc.preset||'deepseek-flash'
 const curBase=preset==='custom'?($('#baseUrl')?.value||'').trim():''
 const savedBase=mc.preset==='custom'?(mc.baseUrl||''):''
 if(mc.hasSavedKey&&curBase===savedBase)return true
 if(mc.hasEnvKey&&curBase===(mc.envBaseUrl||''))return true
 return false
}
window.hasModelKey=hasModelKey

function updateKeyStatusUI(){
 const st=$('#keySavedStatus'),clearBtn=$('#clearModelCfg'),keyEl=$('#key')
 if(!st)return
 const mc=S?.modelConfig
 const preset=$('#providerPreset')?.value||mc?.preset||'deepseek-flash'
 const curBase=preset==='custom'?($('#baseUrl')?.value||'').trim():''
 const savedBase=mc?.preset==='custom'?(mc.baseUrl||''):''
 if(clearBtn)clearBtn.hidden=!mc?.hasSavedKey
 if(mc?.hasSavedKey&&curBase===savedBase){
  st.className='key-status is-saved'
  st.textContent='✓ 已在本机记住密钥（'+(mc.keyHint||'已保存')+'），刷新与重启后自动生效；留空将直接沿用，填写新值可覆盖。'
  if(keyEl)keyEl.placeholder='已记住（'+(mc.keyHint||'已保存')+'），留空沿用或填新值覆盖'
 }else if(mc?.hasSavedKey&&curBase!==savedBase){
  st.className='key-status is-warn'
  st.textContent='已切换接口地址，不会自动沿用旧接口的密钥；请填写新接口的 API Key 后保存。'
  if(keyEl)keyEl.placeholder='填写新接口对应的 API Key'
 }else if(mc?.hasEnvKey&&curBase===(mc.envBaseUrl||'')){
  st.className='key-status is-saved'
  st.textContent='✓ 已通过系统环境变量配置密钥，可直接使用。'
  if(keyEl)keyEl.placeholder='已通过环境变量配置，填写此处可覆盖'
 }else{
  st.className='key-status'
  st.textContent='尚未在本机保存密钥（当前为离线本地模式）。填写后点击下方按钮即可持久记住。'
  if(keyEl)keyEl.placeholder='填写对应服务商的 API Key'
 }
}

function updateConnectionBadge(){
 const preset=$('#providerPreset')?.value||S?.modelConfig?.preset||'deepseek-flash'
 const ok=hasModelKey()&&(preset!=='custom'||!!($('#baseUrl')?.value.trim()&&$('#modelId')?.value.trim()))
 const model=preset==='custom'?($('#modelId')?.value.trim()||S?.modelConfig?.model||'custom'):preset
 const savedTag=S?.modelConfig?.hasSavedKey&&!$('#key')?.value.trim()?' · 已记住':' · 已配置'
 $('#connection').textContent=ok?(model+savedTag):'本地模式'
 $('#connection').classList.toggle('ready',ok)
}

function syncProviderUI(mc){
 const presetEl=$('#providerPreset'),urlEl=$('#baseUrl'),modEl=$('#modelId'),wrap=$('#customProviderFields')
 if(!presetEl||!mc)return
 presetEl.value=mc.preset||'deepseek-flash'
 if(mc.preset==='custom'){
  urlEl.value=mc.baseUrl||''
  modEl.value=mc.model||''
 }
 wrap.hidden=presetEl.value!=='custom'
 updateKeyStatusUI()
 updateConnectionBadge()
}
window.syncProviderUI=syncProviderUI

function isModelDirty(){
 const mc=S?.modelConfig
 if(!mc)return !!$('#key')?.value.trim()
 const preset=$('#providerPreset')?.value||'deepseek-flash'
 const curBase=preset==='custom'?($('#baseUrl')?.value||'').trim():''
 const curModel=preset==='custom'?($('#modelId')?.value||'').trim():preset
 if(($('#key')?.value||'').trim())return true
 if(preset!==mc.preset)return true
 if(preset==='custom'&&(curBase!==(mc.baseUrl||'')||curModel!==(mc.model||'')))return true
 return false
}

async function saveModelConfigUI(quiet=false){
 const preset=$('#providerPreset').value
 const baseUrl=preset==='custom'?$('#baseUrl').value.trim():''
 const model=preset==='custom'?$('#modelId').value.trim():preset
 const key=$('#key').value.trim()
 const res=await api('model-config',{op:'save',preset,model,baseUrl,key})
 if(S){S.modelConfig=res.modelConfig;S.hasKey=res.hasKey}
 $('#key').value=''
 syncProviderUI(res.modelConfig)
 if(!quiet){
  toast(res.endpointChanged?'已切换接口并清除旧密钥，请填入新接口的 API Key':res.modelConfig.hasSavedKey?'已在本机记住模型与 API 配置，重启后无需重填':'已保存模型预设（尚未保存 API Key）')
 }
 return res
}

function initProviderUI(){
 const presetEl=$('#providerPreset'),urlEl=$('#baseUrl'),modEl=$('#modelId'),wrap=$('#customProviderFields')
 if(!presetEl)return
 const syncVis=()=>{wrap.hidden=presetEl.value!=='custom';updateKeyStatusUI();updateConnectionBadge()}
 syncVis()
 presetEl.onchange=()=>{if([presetEl.value,S?.modelConfig?.preset].includes('custom'))$('#key').value='';syncVis()}
 urlEl.oninput=()=>{$('#key').value='';updateKeyStatusUI();updateConnectionBadge()}
 modEl.oninput=()=>{updateConnectionBadge()}
 $('#key').oninput=()=>{updateConnectionBadge()}
 $('#key').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveModelConfigUI(false)}})
 $('#saveModelCfg').onclick=()=>saveModelConfigUI(false)
 $('#activateStudy').onclick=async()=>{
  const field=$('#studyAccess')
  const parts=/^YP1 (https:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?) (yp_[\w-]{43})$/.exec(field.value.trim())
  if(!parts)return toast('请粘贴完整的研pi接入码')
  let origin
  try{origin=new URL(parts[1]).origin}catch{return toast('接入地址无效')}
  if(!confirm('将更换本机模型配置。提问和引用资料会通过 '+origin+' 发送给模型。确认信任该地址并保存？'))return
  const res=await api('model-config',{op:'save',preset:'custom',model:'yanpi',baseUrl:origin+'/v1',key:parts[2]})
  if(S){S.modelConfig=res.modelConfig;S.hasKey=res.hasKey}
  field.value='';$('#key').value='';$('#accessPanel').open=false
  syncProviderUI(res.modelConfig)
  toast('研pi接入码已保存')
 }
 $('#preferences').addEventListener('close',()=>{$('#studyAccess').value=''})
 $('#clearModelCfg').onclick=async()=>{
  const res=await api('model-config',{op:'clear'})
  if(S){S.modelConfig=res.modelConfig;S.hasKey=res.hasKey}
  $('#key').value='';$('#baseUrl').value='';$('#modelId').value=''
  syncProviderUI(res.modelConfig)
  toast('已清除本机保存的 API 密钥')
 }
}
initProviderUI()

function toast(t){clearTimeout(timer);if($('dialog').open){$('#prefStatus').textContent=t;timer=setTimeout(()=>$('#prefStatus').textContent='',4200);return}$('#toast').hidden=false;$('#toast').textContent=t;timer=setTimeout(()=>$('#toast').hidden=true,4200)}
async function api(route,data={},file){
 const r=await fetch('/'+route,{method:'POST',keepalive:route==='reading-progress'||(route==='interview'&&data.op==='draft'),headers:{'X-Study':$('meta[name=token]').content,filename:file?encodeURIComponent(file.name):''},body:file||JSON.stringify(data)})
 if(r.status===403)throw Error('当前连接已失效。请先复制未保存的内容，再重新打开研pi。')
 const j=await r.json();if(!r.ok)throw Error(j.error);return j
}
window.onunhandledrejection=e=>toast(e.reason?.message||String(e.reason))
const preferences=$('#preferences')
$('#expandWork').onclick=()=>setFullscreenPane('canvas')
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&fsPane==='canvas'&&!e.isComposing&&!e.defaultPrevented&&!preferences.open)setFullscreenPane('')
})
$('#settings').onclick=()=>showSettings()
$('#prefDone').onclick=async()=>{
 if(preferences.dataset.tab==='model'&&isModelDirty()){
  try{await saveModelConfigUI(true)}catch(e){toast(e.message);return}
 }
 preferences.close()
}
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
 if(key==='updates')return renderUpdates()
 if(key==='exam')return renderExamProfile()
 if(key==='tasks')return renderReminders()
 agentTab=Number(key)
 $('#prefPanel').textContent='正在读取本机记录…'
 return loadAgentKit()
}
let epDraft=null,cpNewOpen=false,slotDraft=null,slotOnboardDismissed=false
function syncBrandTag(){
 const el=$('#brandTag')
 if(el&&S?.examProfile){
  el.textContent=S.examProfile.shortName||'考研'
  el.style.cursor='pointer'
  el.onclick=()=>showSettings('exam')
 }
}
window.syncBrandTag=syncBrandTag
function ensureSlotDraft(){
 if(slotDraft)return slotDraft
 const ep=S?.examProfile||{},sl=ep.examSlots||{}
 const confirmed=!!ep.slotsConfirmed
 slotDraft={
  pol:confirmed?(sl.politics?.mode==='none'?'none':'101'):'101',
  forMode:confirmed?(sl.foreign?.mode||'en1'):'en1',
  forCustom:sl.foreign?.customName||'203 日语',
  m1Mode:sl.major1?.mode||'312-psych',
  m1Name:sl.major1?.mode==='custom'?(sl.major1.customName||''):'',
  m1Subjs:sl.major1?.mode==='custom'?(sl.major1.customSubjects||[]).join('、'):'',
  m2Mode:sl.major2?.mode||'none',
  m2Name:sl.major2?.mode==='custom'?(sl.major2.customName||''):'',
  m2Subjs:sl.major2?.mode==='custom'?(sl.major2.customSubjects||[]).join('、'):'',
  examDate:S?.desk?.prefs?.exam||''
 }
 return slotDraft
}
function slotMajorOptions(selected,includeMath=true,allowNoneLabel='无（单专业课 / 联考）'){
 const customPacks=(S?.coursePacks||[]).filter(c=>c.source==='自定义')
 const opt=(v,l)=>`<option value="${esc(v)}"${selected===v?' selected':''}>${esc(l)}</option>`
 return opt('none',allowNoneLabel)+
  (includeMath?`<optgroup label="考研数学 / 经济类联考">${opt('math1','301 数学（一）')}${opt('math2','302 数学（二）')}${opt('math3','303 数学（三）')}${opt('396','396 经济类综合能力')}</optgroup>`:'')+
  `<optgroup label="统考与热门专业课">${opt('312-psych','312 心理学专业基础综合')}${opt('347-psych','347 应用心理专硕')}${opt('408-cs','408 计算机学科专业基础')}${opt('311-edu','311 教育学专业基础')}${opt('333-edu','333 教育综合')}${opt('306-med','306 临床医学综合能力')}${opt('law-master','398/498 法律硕士联考')}${opt('431-finance','431 金融学综合')}${opt('199-mgmt','199 管理类联考综合能力')}</optgroup>`+
  (customPacks.length?`<optgroup label="我自建的课程包">${customPacks.map(c=>opt(c.id,c.name)).join('')}</optgroup>`:'')+
  `<optgroup label="高校自命题">${opt('custom','自定义自命题专业课…')}</optgroup>`
}
function slotPreviewPages(d){
 const pages=[]
 const mLabel=(mode,customName)=>{
  if(mode==='none')return ''
  const map={math1:'数学一',math2:'数学二',math3:'数学三','396':'396 经综'}
  if(map[mode])return map[mode]
  if(mode==='custom')return customName?.trim()||'自命题专业课'
  return (S?.coursePacks||[]).find(c=>c.id===mode)?.shortName||mode
 }
 const mParts=[mLabel(d.m1Mode,d.m1Name),mLabel(d.m2Mode,d.m2Name)].filter(Boolean)
 if(mParts.length)pages.push({id:'major',title:'专业课页',detail:mParts.join(' + ')})
 if(d.forMode!=='none'){
  const fMap={en1:'201 英语（一）',en2:'204 英语（二）',other:d.forCustom?.trim()||'其他语种'}
  pages.push({id:'foreign',title:'外语页',detail:fMap[d.forMode]||'外语'})
 }
 if(d.pol==='101')pages.push({id:'politics',title:'政治页',detail:'101 思想政治理论'})
 return pages
}
function renderExamSlotsFormHtml(scope='settings'){
 const d=ensureSlotDraft()
 const preview=slotPreviewPages(d)
 const isHome=scope==='home'
 return `<div class="slot-setup${isHome?' is-home':''}" data-slot-scope="${scope}">
  ${isHome?`<div class="slot-hero-head">
   <div><h2>选择考试科目</h2><p class="muted">只显示你要考的科目，之后可以在设置里修改。</p></div>
  </div>`:''}
  <div class="slot-grid">
   <div class="slot-unit">
    <label class="slot-label"><b>① 政治</b><small>思想政治理论</small></label>
    <div class="slot-pills">
     <button type="button" class="slot-pill${d.pol==='101'?' on':''}" data-slot-pol="101">101 政治</button>
     <button type="button" class="slot-pill${d.pol==='none'?' on':''}" data-slot-pol="none">不考政治</button>
    </div>
   </div>
   <div class="slot-unit">
    <label class="slot-label"><b>② 外语</b><small>英语一 / 二 / 其他 / 不考</small></label>
    <div class="slot-pills">
     <button type="button" class="slot-pill${d.forMode==='en1'?' on':''}" data-slot-for="en1">英语一</button>
     <button type="button" class="slot-pill${d.forMode==='en2'?' on':''}" data-slot-for="en2">英语二</button>
     <button type="button" class="slot-pill${d.forMode==='other'?' on':''}" data-slot-for="other">其他语种</button>
     <button type="button" class="slot-pill${d.forMode==='none'?' on':''}" data-slot-for="none">不考外语</button>
    </div>
    ${d.forMode==='other'?`<input class="slot-sub-inp" data-slot-inp="forCustom" value="${esc(d.forCustom)}" placeholder="填写具体语种，如 203 日语 / 202 俄语">`:''}
   </div>
   <div class="slot-unit">
    <label class="slot-label"><b>③ 专业课一</b><small>数学 / 统考专业课 / 自命题</small></label>
    <select class="slot-select" data-slot-sel="m1Mode">${slotMajorOptions(d.m1Mode,true,'不考 / 无')}</select>
    ${d.m1Mode==='custom'?`<div class="slot-custom-pair"><input data-slot-inp="m1Name" value="${esc(d.m1Name)}" placeholder="科目名，如 615 文学基础"><input data-slot-inp="m1Subjs" value="${esc(d.m1Subjs)}" placeholder="包含子学科（可选，顿号分隔）"></div>`:''}
   </div>
   <div class="slot-unit">
    <label class="slot-label"><b>④ 专业课二</b><small>选填 · 双专业课或数+专</small></label>
    <select class="slot-select" data-slot-sel="m2Mode">${slotMajorOptions(d.m2Mode,false,'无（单专业课 / 联考）')}</select>
    ${d.m2Mode==='custom'?`<div class="slot-custom-pair"><input data-slot-inp="m2Name" value="${esc(d.m2Name)}" placeholder="科目名，如 801 西方经济学"><input data-slot-inp="m2Subjs" value="${esc(d.m2Subjs)}" placeholder="包含子学科（可选，顿号分隔）"></div>`:''}
   </div>
  </div>
  <div class="slot-footer">
   <div class="slot-preview">
    <small>将为你建立：</small>
    ${preview.length?preview.map(p=>`<span class="slot-page-tag"><b>${esc(p.title)}</b><i>${esc(p.detail)}</i></span>`).join(''):'<span class="muted">请至少选择 1 门考试科目</span>'}
   </div>
   <div class="slot-actions">
    <label class="slot-date-inline"><small>目标考日</small><input type="date" data-slot-inp="examDate" value="${esc(d.examDate)}"></label>
    <button type="button" class="primary" data-slot-confirm="${scope}">${isHome?'确认科目，生成我的学习页 →':'保存科目并更新学习页'}</button>
    ${isHome?'<button type="button" class="link" data-slot-skip="1">暂跳过</button>':''}
   </div>
  </div>
 </div>`
}
window.renderExamSlotsFormHtml=renderExamSlotsFormHtml
function refreshSlotSetupUI(){
 if(preferences.open&&preferences.dataset.tab==='exam')renderExamProfile()
 if(!canvasOpen)window.renderHarnessWelcome?.()
}
function subjectsFromPacks(packIds){
 const packs=S?.coursePacks||[]
 const out=[]
 for(const id of (packIds||[])){
  const p=packs.find(x=>x.id===id)
  if(p)for(const sub of (p.subjects||[]))if(!out.includes(sub))out.push(sub)
 }
 return out
}
function renderExamProfile(){
 if(!preferences.open||preferences.dataset.tab!=='exam'||!S)return
 const ep=S.examProfile||{}
 if(!epDraft)epDraft={
  preset:ep.preset||'kaoyan-general',
  mountedCourses:[...(ep.mountedCourses||[])],
  examName:ep.examName||'',
  subjects:(ep.subjects||[]).join('、'),
  examDate:S.desk?.prefs?.exam||''
 }
 const packs=S.coursePacks||[]
 const groups=[['公共课',packs.filter(p=>p.category==='公共课')],['统考专业课',packs.filter(p=>p.category==='统考专业课')],['专硕 / 自命题与自定义',packs.filter(p=>p.category!=='公共课'&&p.category!=='统考专业课')]]
 const mountedSet=new Set(epDraft.mountedCourses||[])
 $('#prefPanel').innerHTML=`<h3>考研科目确认与学习页管理</h3>
  <p class="muted" style="margin-bottom:12px">先确认你的四单元考研科目，研pi 会自动为你建立对应的<strong>专业课 / 外语 / 政治</strong>学习页，并采用 O(1) 按轮次路由，挂载多科绝不膨胀上下文。</p>
  ${renderExamSlotsFormHtml('settings')}
  <details class="ep-pack-box" style="margin-top:16px">
   <summary class="ep-sec-head" style="cursor:pointer;margin:0"><b>高级：课程包多选挂载与自命题课程库（共 ${packs.length} 套 · 当前挂载 ${mountedSet.size} 套）</b></summary>
   <div style="margin-top:10px">
    <div class="row" style="margin-bottom:8px"><small class="muted">勾选任意预装或自建课程包，未挂载课程 0 上下文占用</small><button type="button" id="cpToggleNew" class="ep-pub-chip">${cpNewOpen?'收起自建表单':'+ 自建自命题课程包'}</button></div>
    ${cpNewOpen?`<div class="cp-new-form">
     <div class="grid compact-grid">
      <label>课程包名称<input id="cpNewName" placeholder="如 801 西方经济学（自命题）"></label>
      <label>科目代码（选填）<input id="cpNewCode" placeholder="如 801 / 861"></label>
     </div>
     <label class="ob-field">包含学科（顿号或逗号分隔）<input id="cpNewSubjs" placeholder="如 微观经济学、宏观经济学"></label>
     <div class="row" style="margin-top:8px"><button type="button" id="cpCreateBtn" class="primary">保存到本地课程库并挂载</button></div>
    </div>`:''}
    ${groups.filter(([,list])=>list.length).map(([gname,list])=>`<div class="cp-group"><small class="cp-gname">${esc(gname)}</small><div class="cp-grid">${list.map(c=>`<button type="button" class="cp-chip${mountedSet.has(c.id)?' on':''}" data-cp-toggle="${esc(c.id)}" title="${esc(c.tagline)}"><span class="cp-top"><i class="cp-code">${esc(c.code||c.source)}</i><b>${esc(c.shortName)}</b></span><small>${c.chapterCount} 章 · ${c.rubricCount} 规则${c.source==='自定义'?' · 自建':''}</small></button>`).join('')}</div></div>`).join('')}
    <div class="grid compact-grid" style="margin-top:12px">
     <label>自定义考试名称<input id="epName" value="${esc(epDraft.examName)}"></label>
     <label>当前生效科目（顿号分隔）<input id="epSubjects" value="${esc(epDraft.subjects)}"></label>
    </div>
    <div class="row" style="margin-top:10px"><button type="button" id="epSaveBtn" class="on">应用高级自定义科目</button></div>
   </div>
  </details>`
}
document.addEventListener('click',async e=>{
 const sp=e.target.closest('[data-slot-pol]')
 if(sp){ensureSlotDraft().pol=sp.dataset.slotPol;return refreshSlotSetupUI()}
 const sf=e.target.closest('[data-slot-for]')
 if(sf){ensureSlotDraft().forMode=sf.dataset.slotFor;return refreshSlotSetupUI()}
 if(e.target.closest('[data-slot-skip]')){slotOnboardDismissed=true;return window.renderHarnessWelcome?.()}
 const sc=e.target.closest('[data-slot-confirm]')
 if(sc&&S){
  const d=ensureSlotDraft()
  const boxEl=sc.closest('.slot-setup')
  if(boxEl){
   for(const el of boxEl.querySelectorAll('[data-slot-inp]'))d[el.dataset.slotInp]=el.value
   for(const el of boxEl.querySelectorAll('[data-slot-sel]'))d[el.dataset.slotSel]=el.value
  }
  const preview=slotPreviewPages(d)
  if(!preview.length)return toast('请至少选择 1 门考试科目')
  const splitSubjs=s=>String(s||'').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean)
  const examSlots={
   politics:{mode:d.pol},
   foreign:{mode:d.forMode,customName:d.forMode==='other'?d.forCustom.trim():''},
   major1:{mode:d.m1Mode,customName:d.m1Mode==='custom'?d.m1Name.trim():'',customSubjects:d.m1Mode==='custom'?splitSubjs(d.m1Subjs):[]},
   major2:{mode:d.m2Mode,customName:d.m2Mode==='custom'?d.m2Name.trim():'',customSubjects:d.m2Mode==='custom'?splitSubjs(d.m2Subjs):[]}
  }
  const res=await api('exam-profile',{examSlots,slotsConfirmed:true,examDate:d.examDate||''})
  S=await api('state');kitCache=null;epDraft=null;slotDraft=null;slotOnboardDismissed=false
  kbSubj='';kbChap='';kbOpen=null
  syncBrandTag()
  window.renderHarnessSidebar?.()
  window.renderHarnessWelcome?.()
  const pages=res.examProfile.subjectPages||[]
  const userFilesCnt=(S.files||[]).filter(f=>f.name!==S.pack&&!/^内置示范/.test(f.name)).length
  if(sc.dataset.slotConfirm==='home'&&userFilesCnt===0){
   try{localStorage.removeItem('yanpi_defer_import')}catch{}
   window.renderHarnessWelcome?.()
   renderExamProfile()
   return toast('已建立专属学习页：'+pages.map(p=>p.title).join(' / ')+' · 下一步请导入教材或选晚点再导')
  }
  if(sc.dataset.slotConfirm==='home'&&pages[0]){
   openCanvasDirective({view:'subject',page:pages[0].id})
  }else if(canvasOpen){
   if(view===10&&!pages.some(p=>p.id===activeSubjectPage)&&pages[0])activeSubjectPage=pages[0].id
   render(view)
  }
  renderExamProfile()
  return toast('已建立专属学习页：'+pages.map(p=>p.title).join(' / '))
 }
 const pr=e.target.closest('[data-ep-preset]')
 if(pr&&S){
  const found=(S.examPresets||[]).find(x=>x.id===pr.dataset.epPreset)
  if(found){
   epDraft={...(epDraft||{}),preset:found.id,mountedCourses:[...(found.mountedCourses||[])],examName:found.name,subjects:found.subjects.join('、')}
   renderExamProfile()
  }
  return
 }
 const cp=e.target.closest('[data-cp-toggle]')
 if(cp&&epDraft&&S){
  const cid=cp.dataset.cpToggle
  const next=new Set(epDraft.mountedCourses||[])
  if(next.has(cid))next.delete(cid);else next.add(cid)
  const arr=[...next]
  epDraft.mountedCourses=arr
  epDraft.preset='custom'
  const mergedSubjs=subjectsFromPacks(arr)
  if(mergedSubjs.length)epDraft.subjects=mergedSubjs.join('、')
  const packs=(S.coursePacks||[]).filter(x=>next.has(x.id))
  if(packs.length===1)epDraft.examName=packs[0].name
  else if(packs.length>1)epDraft.examName='考研组合 · '+packs.slice(0,3).map(x=>x.shortName).join(' + ')+(packs.length>3?' 等'+packs.length+'套':'')
  renderExamProfile()
  return
 }
 if(e.target.id==='cpToggleNew'){cpNewOpen=!cpNewOpen;return renderExamProfile()}
 if(e.target.id==='cpCreateBtn'){
  const name=$('#cpNewName')?.value.trim()||''
  const code=$('#cpNewCode')?.value.trim()||'自命题'
  const subjs=($('#cpNewSubjs')?.value||'').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean)
  if(!name||!subjs.length)return toast('请填写课程包名称和至少 1 门学科')
  const res=await api('course-packs',{op:'save',name,code,subjects:subjs,mount:true})
  S=res.state;kitCache=null;epDraft=null;slotDraft=null;cpNewOpen=false
  syncBrandTag();renderExamProfile();window.renderHarnessSidebar?.()
  return toast('已创建并挂载自定义课程包「'+res.saved.name+'」')
 }
 if(e.target.id==='epSaveBtn'&&epDraft){
  const subjects=epDraft.subjects.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean)
  if(!subjects.length)return toast('请至少保留 1 门考试科目')
  const res=await api('exam-profile',{preset:epDraft.preset,mountedCourses:epDraft.mountedCourses||[],examName:epDraft.examName.trim(),subjects,slotsConfirmed:true})
  S=await api('state');kitCache=null;epDraft=null;slotDraft=null
  kbSubj='';kbChap='';kbOpen=null
  syncBrandTag()
  window.renderHarnessSidebar?.()
  window.renderHarnessWelcome?.()
  if(canvasOpen)render(view)
  renderExamProfile()
  toast('已切换到「'+res.examProfile.examName+'」（'+res.examProfile.mountedCourses.length+' 套课程包 · '+res.examProfile.subjects.length+' 科）')
 }
})
document.addEventListener('change',e=>{
 const sel=e.target.closest('[data-slot-sel]')
 if(sel){ensureSlotDraft()[sel.dataset.slotSel]=sel.value;return refreshSlotSetupUI()}
 const inp=e.target.closest('[data-slot-inp]')
 if(inp){ensureSlotDraft()[inp.dataset.slotInp]=inp.value;return}
})
document.addEventListener('input',e=>{
 const inp=e.target.closest('[data-slot-inp]')
 if(inp){
  ensureSlotDraft()[inp.dataset.slotInp]=inp.value
  const scope=inp.closest('[data-slot-scope]')?.dataset.slotScope
  const prevEl=inp.closest('.slot-setup')?.querySelector('.slot-preview')
  if(prevEl){
   const preview=slotPreviewPages(ensureSlotDraft())
   prevEl.innerHTML='<small>将为你建立：</small>'+(preview.length?preview.map(p=>`<span class="slot-page-tag"><b>${esc(p.title)}</b><i>${esc(p.detail)}</i></span>`).join(''):'<span class="muted">请至少选择 1 门考试科目</span>')
  }
  return
 }
 if(!epDraft)return
 if(e.target.id==='epName')epDraft.examName=e.target.value
 if(e.target.id==='epSubjects')epDraft.subjects=e.target.value
 if(e.target.id==='epExamDate')epDraft.examDate=e.target.value
})
function renderReminders(){
 if(preferences.open&&preferences.dataset.tab==='tasks')$('#prefPanel').innerHTML=tasksPage()
}
function renderPreferences(){
 if(preferences.open&&preferences.dataset.tab===String(agentTab))$('#prefPanel').innerHTML=agentArchPage()
}
$('dialog').onclose=()=>{epDraft=null;slotDraft=null;updateConnectionBadge()}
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
 globe:'M21 12A9 9 0 1 1 3 12a9 9 0 1 1 18 0M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18',
 interview:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',trend:'M3 18 10 7l5 6 6-9M3 6l18 14',
 moon:'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 check:'m5 12 5 5 9-10',next:'m9 6 6 6-6 6',
 alert:'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'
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
 $('#chart').innerHTML=[40,50,60,70,80,90].map(x=>`<path stroke="#d4e0ee" d="M42 ${y(x)}H325"/><text x="10" y="${y(x)+5}">${x}</text>`).join('')+[[60,a,'#4b74a6','甲'],[65,b,'#c6853c','乙']].map(([v,w,c,l],i)=>`<g fill="${c}"><path d="M65 ${y(v)}L305 ${y(w)}" stroke="${c}" stroke-width="3" stroke-dasharray="${i?'7 4':'none'}"/><circle cx="65" cy="${y(v)}" r="5"/><circle cx="305" cy="${y(w)}" r="5"/><text x="323" y="${y(w)+5+(Math.abs(a-b)<6?(i?10:-10):0)}">${l}</text></g>`).join('')+'<text x="46" y="239">前测</text><text x="286" y="239">后测</text>'
}

let pick=-1,hint=false,q,done=false,builtinAttemptId=null
function questionMenu(){
 const subject=i=>i<3?'实验设计专题':S.cards[i-3].subject
 const linkedCards=(S.qbank?.cardsForMcq?.[k]||[]).map(id=>item(id)).filter(Boolean)
 return '<div class="q-menu"><select aria-label="切换练习学科" id="subject" class="inline-select">'+[...new Set(S.names.map((_,i)=>subject(i)))].map(s=>'<option '+(s===subject(k)?'selected':'')+'>'+s+'</option>').join('')+'</select><div class="q-topics">'+S.names.map((n,i)=>subject(i)===subject(k)?btn(n,'q'+i,k===i?'on':''):'').join('')+'</div>'+btn('查看考点',k<3?'section1':'read'+k,'link')+'</div>'+
  (linkedCards.length?'<div class="kb-link-strip"><small>关联知识库：</small>'+linkedCards.map(c=>btn(esc(c.name),'read'+c.k,'kb-chip')).join('')+'</div>':'')
}
function quizPanel(){
 pick=-1;hint=false;done=false;builtinAttemptId=null;q=current().q
 const [t,o]=S.bank[k][q]
 return questionMenu()+panel('<h2>'+t+'</h2>'+o.split('|').map((x,i)=>btn('<b>'+'ABC'[i]+'</b>'+x,'p'+i,'choice')).join('')+
  '<div id="hint">'+btn('看线索','hint','on')+btn('问 Pi 要提示','askHint','link')+'</div>'+
  '<input id="why" placeholder="选填：你依据哪个条件做的判断？">'+
  row('<select id="conf" class="inline-select"><option value="2">不太确定</option><option value="1">猜的</option><option value="3">很有把握</option></select>'+btn('提交作答','submit','primary'))+
  '<div id="feedback"></div>')
}

function closeCanvas(){
 if(view===15)oralPause()
 if(typeof unmountBrain3D==='function')unmountBrain3D()
 $('#toast').hidden=true
 canvasOpen=false;view=-1;syncReadingScope()
 if(fsPane==='canvas')setFullscreenPane('')
 $('#hCanvas').hidden=true
 $('#hShell').classList.remove('has-canvas')
 window.renderHarnessSidebar?.()
 window.renderHarnessWelcome?.()
}

function activeCanvasKey(){
 if(!canvasOpen)return ''
 if(view===11)return 'calendar'
 if(view===10)return 'subject:'+(activeSubjectPage||'major')
 if(view===5||view===9)return 'kb'
 if(view===2)return 'quiz'
 if(view===15)return 'interview'
 if(view===14)return 'reading'
 if(view===13)return 'admissions'
 if(view===12)return 'mistakes'
 return ''
}

function getUiContext(){
 if(canvasOpen&&view===14)return {canvas:"reading",selection:readingSelection(),summary:"拾页"}
 if(!canvasOpen||view===15)return null
 if(view===13){
  const r=selectedAdmission()
  return {canvas:'admissions',summary:r?'院校追踪 · '+[r.school,r.department,r.program,r.direction,r.year,r.id].join(' '):'院校追踪'}
 }
 if(view===12){
  const st=S?.mistakes?.stats||{}
  return {canvas:'mistakes',summary:`错题本（待回看 ${st.active||0} 题 · 高信心错 ${st.highConf||0} · 今日复测 ${st.dueToday||0}）`}
 }
 if(view===10){
  const sp=(S?.examProfile?.subjectPages||[]).find(p=>p.id===activeSubjectPage)||S?.examProfile?.subjectPages?.[0]
  if(activeSubjectPage==='major'&&subjectSubTab==='brain3d'){
   const r=brainById(region)
   return {canvas:'brain',regionId:r.id,summary:'专业课 · 3D 脑区模型（正在查看：'+r.name+'，视角：'+brainPreset+(brainQuiz?'，定位自测中':'')+'）'}
  }
  return {canvas:'subject',page:activeSubjectPage,summary:(sp?sp.title+'页（'+sp.subtitle+'）':'科目学习页')}
 }
 if(view===11)return {canvas:'calendar',day:planDate(),summary:'学习日历（当前选中日期：'+planDate()+'）'}
 if(view===5){
  const t=item(kbId)
  return {canvas:'kb',k:kbView==='card'?kbId:undefined,summary:'知识库树（当前查看：'+(kbView==='card'&&t?t.subject+' / '+t.name:kbView)+'）'}
 }
 if(view===2&&quizTab===7)return {canvas:'quiz',summary:'只练一步'}
 if(view===2&&quizTab===8)return {canvas:'quiz',summary:'闭卷抽背'}
 if(view===2)return {canvas:'quiz',summary:'刷题与模拟阅卷（'+['内置精练：'+S.names[k],'真题与模考题库','闭卷与模拟阅卷：'+(typeof activeExamQ!=='undefined'&&activeExamQ?activeExamQ.source+' #'+activeExamQ.qnum:(item(focusId)?.name||'')),'错题本','选择范围','筛选真题','AI 模拟题 · '+(drill?.scope||drillForm.text||item(drillForm.k)?.name||'选择范围')][quizTab]+'）'}
 return null
}
window.getUiContext=getUiContext

function agentArchPage(){
 if(!kitCache)return title('Agent 架构与记忆系统','正在加载考生学习状况诊断、四层记忆系统与预装循环配置…')+panel('<p class="muted">加载中…</p>')
 const k=kitCache,d=k.diagnostic,ms=k.memorySystem||{items:[],activated:{pinned:[],contextual:[],allActivated:[],totalActive:0,totalResolved:0},kindLabels:{}}
 const act=ms.activated
 const loopSteps=[['1. Observe','按轮次轻量路由焦点课程与 Tier 2/3 记忆'],['2. Load Pack/Skill','按需加载课程切片与 '+k.skills.length+' 项裁剪技能'],['3. Plan','多步任务调用 set_plan 展示实时步骤'],['4. Act','调用 '+k.tools.length+' 个动态裁剪工具自动执行'],['5. Verify','工具自纠错提示与状态校验'],['6. Auto-Memory','回合末底层记忆引擎反思更新 Tier 2/3']]
 const cb=k.contextBudget||null
 const memTiers=[
  ['Tier 1 · 单会话工作记忆','单会话隔离','普通对话保留最近 8 条及更早的摘要。资料问答只带同组最近两轮。'],
  ['Tier 2 · 全局常驻核心','按需使用','普通对话参考画像和当前任务，跳过空白模板。'],
  ['Tier 3 · 全局按需激活','每轮 Top 8 精准召回','结构化记忆库（误区/口诀/习惯/复查/里程碑）。按课程/学科路由召回，杜绝跨科干扰。'],
  ['Tier 4 · 情景与课程包冷库','默认 0 Token 占用','历史会话归档、全部未挂载课程大纲/阅卷细则/易混库默认休眠，按需调 load_course_pack / recall_memory 懒加载。']
 ]
 const filteredMems=(ms.items||[]).filter(m=>(memFilter==='all'||m.status===memFilter)&&(memKind==='all'||m.kind===memKind))
 const kindOpts=[['misconception','思维误区'],['mnemonic','口诀锚点'],['preference','学习习惯'],['followup','待跟进复查'],['milestone','已突破']]
 const subjOpts=['',...(S?.examProfile?.subjects||[])]
 return '<h3>'+['学习画像','长期记忆','教学技能','教学规则','Agent 架构'][agentTab]+'</h3>'+
  (agentTab===0
   ? '<div class="diag-kpis">'+
      '<div class="kpi-card"><small>考点覆盖</small><b>'+d.totalSeen+' / '+d.totalTopics+'</b><span>已通关 '+d.totalPassed+' · 待复习 '+d.dueCount+'</span></div>'+
      '<div class="kpi-card"><small>内置题近 60 次正确率</small><b>'+(d.errors.accuracyPct!=null?d.errors.accuracyPct+'%':'未作答')+'</b><span>高信心错 '+d.errors.highConfWrong+' 道</span></div>'+
      '<div class="kpi-card"><small>近 7 天日历执行</small><b>'+(d.rhythm.adherencePct!=null?d.rhythm.adherencePct+'%':'未排')+'</b><span>已排 '+d.rhythm.plannedDays7d+' 天 · '+d.rhythm.doneSlots7d+'/'+d.rhythm.totalSlots7d+' 段</span></div>'+
      '<div class="kpi-card"><small>活跃记忆</small><b>'+act.totalActive+' 条</b><span>已攻克归档 '+act.totalResolved+' 条</span></div>'+
     '</div>'+
     panel('<h3>试卷作答 · 最近 60 次</h3><p>未点解析时答对 '+S.learning.exams.right+' / '+S.learning.exams.independent+' 次，待复测 '+S.learning.retries.length+' 道。</p>')+
     (d.profileGaps.length?'<div class="panel gap-panel"><div class="row"><h3>待补画像（'+d.profileGaps.length+'）</h3>'+btn('AI 摸底','startIntake','primary')+'</div><ul>'+d.profileGaps.map(g=>'<li>'+esc(g)+'</li>').join('')+'</ul></div>':'')+
     panel('<div class="row"><h3>各科通关率</h3>'+(!d.profileGaps.length?btn('校准画像','startIntake','on'):'')+'</div><div class="subj-bars">'+d.subjects.map(x=>'<div class="subj-row"><span class="subj-name">'+esc(x.name)+'</span><div class="subj-track"><i style="width:'+x.pct+'%"></i></div><small>'+x.passed+'通 / '+x.seen+'练 / '+x.total+'总'+(x.due?' · 到期 '+x.due:'')+'</small></div>').join('')+'</div>')+
     panel('<div class="row"><h3>当前学习状况</h3>'+btn('保存','asave:learnerState','primary')+'</div><textarea id="docLearnerState" class="arch-edit">'+esc(k.docs.learnerState)+'</textarea>')+
     panel('<div class="row"><h3>基础画像</h3>'+btn('保存','asave:profile','on')+'</div><textarea id="docProfile" class="arch-edit">'+esc(k.docs.profile)+'</textarea>')
   : agentTab===1
   ? '<details><summary>记忆如何工作</summary><div class="mem-tiers">'+memTiers.map(([t,badge,desc],idx)=>'<div class="mem-tier-card t'+(idx+1)+'"><div class="mem-tier-head"><b>'+t+'</b><span class="mem-badge">'+badge+'</span></div><p>'+desc+'</p></div>').join('')+'</div>'+
     panel('<div class="row"><h3>本轮实时激活预览（Top '+act.allActivated.length+' / 上限 8 条）</h3><small>自动按「置顶/到期 Top 3 + 话题/画布语义 Top 5」装配</small></div>'+
      '<div class="mem-test-bar"><input id="memTestQ" value="'+esc(memPreviewQuery)+'" placeholder="输入关键词测试记忆召回…">'+btn('测试激活','mtest','on')+'</div>'+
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
     panel('<h3>动态裁剪的专业技能（Progressive Disclosure · 当前活跃 '+k.skills.length+' 项）</h3><p class="muted">启动时仅注入与挂载课程匹配的轻量索引（如未挂载心理/医学课程时自动隐藏 3D 脑区技能），遇到场景由 Agent 调用 <code>load_skill</code> 按需加载；你也可以在「个人数据/agent/skills/」新增自定义技能。</p>'+
     k.skills.map(s=>'<details class="skill-card"><summary><span class="t-tag remind">'+esc(s.source)+'</span><b>'+esc(s.name)+'</b><small>'+esc(s.description)+'</small></summary><pre class="arch-pre">'+esc(s.body)+'</pre></details>').join(''))
   : agentTab===3
   ? panel('<div class="row"><h3>SOUL.md</h3>'+btn('保存','asave:soul','primary')+'</div><textarea id="docSoul" class="arch-edit">'+esc(k.docs.soul)+'</textarea>')+
     panel('<div class="row"><h3>WORKFLOW.md</h3>'+btn('保存','asave:workflow','primary')+'</div><textarea id="docWorkflow" class="arch-edit">'+esc(k.docs.workflow)+'</textarea>')+
     panel('<div class="row"><h3>HEARTBEAT.md</h3>'+btn('保存','asave:heartbeat','on')+'</div><textarea id="docHeartbeat" class="arch-edit">'+esc(k.docs.heartbeat)+'</textarea>')
   : (cb?panel(
      '<div class="row"><h3>O(1) 全链路上下文预算与动态工具路由监控</h3><span class="cb-pill'+(cb.withinBudget?' is-ok':' is-warn')+'">'+(cb.withinBudget?'预算健康 · '+cb.utilizationPct+'%':'接近上限 · '+cb.utilizationPct+'%')+'</span></div>'+
      '<p class="muted">含 System Prompt 与工具 Schema 真实线上传输体积：全库 '+cb.installedCourses+' 套课程包 + '+(cb.totalEligibleTools||cb.activeTools)+' 项工具按需懒加载，本轮共省去约 <b>'+(cb.savedByLazyLoadChars+(cb.savedByToolRoutingChars||0)).toLocaleString()+' 字</b>冗余上下文（课程包省 '+cb.savedByLazyLoadChars.toLocaleString()+' 字 · 动态工具路由省 '+(cb.savedByToolRoutingChars||0).toLocaleString()+' 字）。</p>'+
      '<div class="diag-kpis" style="margin-top:10px">'+
       '<div class="kpi-card"><small>全链路固定底噪（Prompt+工具）</small><b>≈ '+(cb.totalWireTokens||cb.estTokens)+' tok</b><span>'+(cb.totalWireChars||cb.totalChars).toLocaleString()+' 字（预算上限 '+(cb.maxWireTokens||cb.maxBudgetTokens)+' tok）</span></div>'+
       '<div class="kpi-card"><small>System Prompt 体积</small><b>'+cb.totalChars+' 字</b><span>≈ '+cb.estTokens+' tok · 工具 Schema ~'+(cb.toolSchemaTokens||0)+' tok</span></div>'+
       '<div class="kpi-card"><small>本轮路由焦点</small><b>'+(cb.focusCourses.length?cb.focusCourses.map(x=>x.shortName).join(' · '):'全局精简态')+'</b><span>'+(cb.focusSubjects.length?'焦点学科：'+cb.focusSubjects.join('、'):'未命中特定学科，不展开全量明细')+'</span></div>'+
       '<div class="kpi-card"><small>按需挂载工具与技能</small><b>'+cb.activeTools+'/'+(cb.totalEligibleTools||cb.activeTools)+' 工具 · '+cb.activeSkills+' 技能</b><span>已延迟挂载 '+(cb.deferredTools||0)+' 项低频工具'+(cb.gatedSkills?' · 裁剪 '+cb.gatedSkills+' 技能':'')+'</span></div>'+
      '</div>'+
      '<div class="cb-layers">'+(cb.layers||[]).map(l=>'<div class="cb-layer-row"><span class="cb-lname">'+esc(l.name)+'</span><div class="subj-track"><i style="width:'+Math.max(4,l.pct)+'%"></i></div><small>'+l.chars+' 字 · ~'+l.estTokens+' tok ('+l.pct+'%)</small></div>').join('')+'</div>'+
      '<div class="mem-test-bar" style="margin-top:12px"><input id="routeTestQ" value="'+esc(memPreviewQuery)+'" placeholder="输入模拟提问测试路由与工具挂载…">'+btn('测试路由','rtest','on')+'</div>'
     ):'')+
     panel('<h3>实时行为诊断与焦点路由快照（受 O(1) 预算保护）</h3><pre class="arch-pre">'+esc(k.snapshot)+'</pre>')+
     panel('<h3>本轮已挂载工具（'+k.tools.length+' 个 · Schema '+(cb?.toolSchemaChars||0).toLocaleString()+' 字）</h3><div class="tool-reg">'+k.tools.map(t=>'<div class="tool-reg-item"><div><code>'+esc(t.name)+'</code><b>'+esc(t.label)+'</b>'+(t.groupLabel?'<span class="t-tag remind" style="margin-left:6px">'+esc(t.groupLabel)+'</span>':'')+'</div><small>'+esc(t.description)+'</small></div>').join('')+'</div>'+
      ((k.deferredTools||[]).length?'<details style="margin-top:10px"><summary>查看已延迟挂载的按需工具（'+k.deferredTools.length+' 个 · 命中意图或调用 activate_tools / load_skill 即时解锁）</summary><div class="tool-reg" style="margin-top:8px">'+k.deferredTools.map(t=>'<div class="tool-reg-item"><div><code>'+esc(t.name)+'</code><b>'+esc(t.label)+'</b><span class="t-tag" style="margin-left:6px">'+esc(t.groupLabel||t.group)+'</span></div><small>'+esc(t.description)+'</small></div>').join('')+'</div></details>':''))+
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

 if(view===15&&v!==15)oralPause()
 if(view!==v)$('#toast').hidden=true
 view=v;canvasOpen=true;syncReadingScope()
 if(fsPane==='side'||fsPane==='chat')setFullscreenPane('')
 $('#hCanvas').hidden=false
 $('#hShell').classList.add('has-canvas')

 const previous=$('#page').className,previousTop=$('#page').scrollTop
 if(v===5)ensureKbSelection()
 const curSp=v===10?((S?.examProfile?.subjectPages||[]).find(p=>p.id===activeSubjectPage)||S?.examProfile?.subjectPages?.[0]):null
 $('#workTitle').textContent=v===10?(curSp?curSp.title:'科目页'):({2:'刷题与阅卷',5:'知识库',11:'日历与规划',12:'错题本',13:'院校追踪',14:'拾页',15:'复试'})[v]||'学习区'
 $('#readReturn').textContent='返回'+({2:'练习',5:'知识库',10:'科目',11:'日历',12:'错题本',13:'院校',14:'拾页',15:'复试'}[v]||'学习区')
 if($('#workSub')){
  const subTxt=v===2?['内置题','真题库','阅卷','错题','','','AI 模拟','只练一步','闭卷抽背'][quizTab]:v===5?(activeKbVaultMeta().name+' · '+(kbView==='mindmap'?(kbSubj+' · '+kbChap):kbView==='card'?(item(kbId)?.subject||'')+' · .md':'资料导入')):v===10?(curSp?.subtitle||''):v===11?({month:'月视图',week:'周视图',day:planDate()})[window.getCalView?.()||'month']:v===12?('待回看 '+(S?.mistakes?.stats?.active||0)+' 题'):''
  $('#workSub').textContent=subTxt?'· '+subTxt:''
 }
 $('#page').className='h-canvas-body canvas-view view'+v
 const renderers={2:practiceHub,5:knowledgeBase,10:atlas,11:dayPage,12:mistakeBookPage,13:admissionsPage,14:readingPage,15:interviewPage}
 $('#page').innerHTML=(renderers[v]||atlas)()
 const subview=String(v===2?quizTab:v===10?(activeSubjectPage+':'+subjectSubTab+':'+section):v===5?kbView+kbId:v===14?readingViewKey():v===13?(admissionDraft?'form':admissionId):'')
 $('#page').scrollTop=previous===$('#page').className&&$('#page').dataset.subview===subview?previousTop:0
 $('#page').dataset.subview=subview

 if(v===10&&activeSubjectPage==='major'&&subjectSubTab==='mixed_design'&&section===3)graph()
 if(v===10&&activeSubjectPage==='major'&&subjectSubTab==='brain3d')mountBrainUI()
 if(v===12||v===2&&quizTab===3)loadMistakePage()
 if(v===2&&quizTab===1)loadExamBank()
 if(v===2&&quizTab===2){
  if($('#request'))$('#request').value=requestText
  document.querySelectorAll('#slots input').forEach((x,i)=>x.checked=!!checkedSlots[i])
 }
 if(v===5&&kbView==='card')loadKbQuestions(kbId)
 if(v===5&&kbView==='files'){
  loadSourceAnalysis()
  if($('#autoCompileOnUpload'))$('#autoCompileOnUpload').onchange=e=>{kbAutoOnUpload=!!e.target.checked}
  if($('#upload'))$('#upload').onchange=async e=>{
   const results=[]
   for(const f of e.target.files){
    try{
     if(f.size>64*1024*1024)throw Error('超过 64 MB')
     toast('正在解析 '+f.name)
     const r=await api('import',{},f)
     let line=f.name+' 已导入 '+r.n+' 段'
     if(kbAutoOnUpload){
      try{
       const c=await api('kb-compile',{op:'auto',vault:activeKbVaultMeta().id,sourceName:f.name})
       const r0=c.results?.[0]
       if(r0)line+=` → 自动入库(${c.mode==='backbone'?'主干骨架':'细分增量'}：新建${r0.createdCount}/更新${r0.updatedCount}/扩充${r0.expandedCount})`
       else if(c.message)line+=' → '+c.message
      }catch{}
     }
     results.push(line)
    }catch(e){results.push(f.name+'：'+e.message)}
   }
   S=await api('state');kbSourceAnalysis=null;kitCache=null
   if(view===5&&kbView==='files'){render(5);$('#result').textContent=results.join(' / ')}
   toast('资料解析与入库完成')
  }
 }
 window.renderHarnessSidebar?.()
 window.renderHarnessWelcome?.()
}

function openCanvasDirective(d){
 if(!d?.view)return
 if(d.view==='subject'){
  const pages=S?.examProfile?.subjectPages||[]
  const target=pages.find(p=>p.id===d.page)||pages[0]
  activeSubjectPage=target?.id||'major'
  subjectSubTab=d.subTab||'overview'
  return render(10)
 }
 if(d.view==='brain'){
  activeSubjectPage='major';subjectSubTab='brain3d';section=0
  if(d.regionId!=null)region=d.regionId
  if(d.preset)brainPreset=d.preset
  if(d.quiz){brainQuiz={targetId:0,pickedId:-1,ok:false,hint:false,score:0,total:0,asked:[]};nextBrainQuiz()}
  else brainQuiz=null
  render(10)
  if(d.preset)setTimeout(()=>setBrain3DPreset(d.preset),180)
  return
 }
 if(d.view==='mixed'){activeSubjectPage='major';subjectSubTab='mixed_design';section=3;return render(10)}
 if(d.view==='compare'){activeSubjectPage='major';subjectSubTab='mixed_design';section=4;return render(10)}
 if(d.view==='math'){activeSubjectPage='major';subjectSubTab='stats_calc';section=5;return render(10)}
 if(d.view==='calendar'){
  if(d.calView)window.setCalView?.(d.calView)
  if(d.day){selectedDay=d.day;const [y,mo]=d.day.split('-').map(Number);calYear=y;calMonth=mo}
  refreshDayDraft(planDate())
  return render(11)
 }
 if(d.view==='kb'){
  if(d.vault)kbVault=d.vault
  kbView=d.kbView||(d.k!=null?'card':'mindmap')
  if(d.k!=null){kbId=d.k;const t=item(d.k);if(t){kbVault=t.vault||vaultForSubject(t.subject);ensureKbFolders();kbSubj=t.subject;kbChap=chapterOfTopic(t);kbOpen.add(t.archived?'已归档':t.subject);kbChapOpen.add(t.subject+'::'+kbChap)}}
  return render(5)
 }
 if(d.view==='quiz'){
  if(S.bank[d.k])k=d.k
  quizTab=({0:0,1:2,2:3,3:1,4:6})[d.tab]??(S.qbank?.total?1:0)
  if(d.tab===4&&d.track&&typeof selectAigTrack==='function')selectAigTrack(d.track)
  if(d.tab===1&&d.k!=null&&item(d.k))return begin(d.k)
  return render(2)
 }
 if(d.view==='interview')return openInterview()
 if(d.view==='reading')return openReading()
 if(d.view==='admissions')return openAdmissions(d)
 if(d.view==='mistakes')return render(12)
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
  if(cBtn.dataset.canvas.startsWith('subject:'))return openCanvasDirective({view:'subject',page:cBtn.dataset.canvas.slice(8)})
  return openCanvasDirective({view:cBtn.dataset.canvas})
 }
 const el=e.target.closest('[data-do]');if(!el)return
 const a=el.dataset.do,i=Number(a.match(/\d+$/)?.[0])
 if(busy)return toast('Pi 正在处理，请稍候')
 if(a.startsWith('dr:topic:')){
  if(drillBusy)return
  const x=specialSets[section-1][i]
  drillForm={track:'major',subTrack:'general',style:'inference',multi:false,useWeb:false,k:null,text:x[0],quote:x.join('。')};drill=verdict=preview=null;drillMessage='';quizTab=6;return render(2)
 }
 if(a.startsWith('dr:'))return drillAction(a)
 if(a.startsWith('step:'))return reentryAction(a,el)
 if(a.startsWith('rec:'))return recallAction(a)
 if(a.startsWith('path:'))return pathAction(a)

 if(a.startsWith('mflt:')){memFilter=a.slice(5);return renderPreferences()}
 if(a==='mtest'){memPreviewQuery=$('#memTestQ')?.value.trim()||'';await loadAgentKit(memPreviewQuery);return}
 if(a==='rtest'){memPreviewQuery=$('#routeTestQ')?.value.trim()||'';await loadAgentKit(memPreviewQuery);return}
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
  window.sendToHarness?.('请结合我目前本地的学习行为诊断与画像缺口，通过简短自然的对话摸底，帮我建立准确的当前考研学习状况画像并同步目标考试、考期与学习节奏。')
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
   builtinAttemptId=res.attemptId;done=true;$('#hint').hidden=true;S=await api('state');kitCache=null;window.renderHarnessWelcome?.();let [t,o,correct,why]=S.bank[k][q]
   $('#feedback').innerHTML='<div class="box '+(res.ok?'brain-ok':'brain-err')+'">'+(res.ok?(hint?'提示后答对':'✓ 独立答对'):conf===3?'✕ 高信心错误，建议重点复盘':'✕ 答错了，看下解析')+' · 正确答案 '+'ABC'[correct]+'</div>'+box(why+'\n下次复习：'+res.due)+row(btn('下一题 →','q'+k,'primary')+btn('按我的思路讲','review0','on')+btn('闭卷迁移练','deep'+k))+(res.ok?'':diagnosis(S.events[0]))
   $('#why').disabled=true;$('#conf').disabled=true
  }catch(e){el.disabled=false;throw e}
 }
 if(a.startsWith('review')){
  return window.teachWithPi('请按照我的作答思路讲这道题。',currentReview())
 }
 if(a==='export'){const r=await api('export');$('#path').innerHTML=box('已生成三页快照，仓库位置：\n'+r.folder)}
}

if($('#fsSideBtn'))$('#fsSideBtn').onclick=()=>setFullscreenPane('side')
$('#fsChatBtn').onclick=()=>setFullscreenPane('chat')

function updateNotice(state){
 const button=$('#versionBadge')
 button.hidden=!state.asset
 if(state.asset)button.textContent='可更新至 '+state.version
}
async function renderUpdates(){
 const panel=$('#prefPanel')
 const info=await api('updates',{op:'status'})
 if(preferences.dataset.tab!=='updates')return
 panel.innerHTML=`<h3>版本与更新</h3>
   <p>研pi · 当前版本 ${esc(info.current)}</p>
   <label><input type="checkbox" id="dailyUpdates" ${info.auto?'checked':''}> 每天首次启动时检查更新</label>
   <p><small>仅查询 GitHub 正式发布页，不上传学习记录。下载后由你确认安装。</small></p>
   <div class="row key-ops"><button id="checkUpdate" class="primary">检查更新</button><a id="releasePage" target="_blank" rel="noreferrer">发布记录 ↗</a></div>
   <p id="updateStatus" role="status"></p><button id="getInstaller" class="primary" hidden></button>`
 const auto=$('#dailyUpdates'),check=$('#checkUpdate'),get=$('#getInstaller'),status=$('#updateStatus'),link=$('#releasePage')
 auto.onchange=async()=>{await api('updates',{op:'auto',enabled:auto.checked})}
 function render(state){
  updateNotice(state)
  link.href=state.page
  get.hidden=!state.asset
  get.disabled=state.downloading
  if(state.asset){
   status.textContent='发现新版本 '+state.version+' · '+(state.asset.size/1048576).toFixed(1)+' MB'
   get.textContent=state.downloading?'正在下载…':'下载并校验安装包'
   get.onclick=async()=>{
    check.disabled=get.disabled=true
    status.textContent='正在下载，完成后会核对文件大小和 SHA-256。'
    try{
     const file=await api('updates',{op:'download',version:state.version})
     status.textContent='校验通过。请退出研pi后打开安装包。\n'+file.location
     get.hidden=true
    }catch(e){status.textContent=e.message}
    finally{check.disabled=get.disabled=false}
   }
  }else if(state.version)status.textContent='已发布 '+state.version+'，暂未提供此系统的安装包。'
  else if(state.published===false)status.textContent='暂未发布正式版本，当前版本仍可继续使用。'
  else if(state.published)status.textContent='当前已是最新版本。'
 }
 check.onclick=async()=>{
  check.disabled=true;get.hidden=true;status.textContent='正在检查…'
  try{render(await api('updates',{op:'check'}))}
  catch(e){status.textContent=e.message}
  finally{check.disabled=false}
 }
 render(info)
}
$('#versionBadge').onclick=()=>showSettings('updates')
api('updates',{op:'startup'}).then(updateNotice).catch(()=>{})

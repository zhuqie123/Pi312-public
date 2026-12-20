// The reader shares the existing canvas and chat composer.
const shelf={rows:[],errors:[],query:'',tab:'收藏',mode:'list',selected:new Map(),doc:null,remote:[],ref:null}
const readingViewKey=()=>shelf.mode+':'+(shelf.doc?.id||shelf.focus?.k||shelf.tab)
const readingSelection=()=>Array.from(shelf.selected.values(),({title,...entry})=>entry)
const readingEntry=({id,title,version,range})=>({id,title,version,range})
const focusPicked=s=>{
 const entry=shelf.selected.get(s.id)
 return entry?.version===s.version&&entry.range?.start===s.range.start&&entry.range.end===s.range.end
}
const readingHasSource=()=>[...shelf.selected.keys()].some(id=>!id.startsWith('mistake:'))
const readingApi=(op,data={})=>api('reading',{...data,op})
const readButton=(action,label,cls='')=>`<button type="button" class="${cls}" data-read="${esc(action)}">${esc(label)}</button>`
function showReadingChat(){
 if(matchMedia('(max-width:680px)').matches){
  if(fsPane!=='chat')setFullscreenPane('chat')
 }else if(fsPane==='canvas')setFullscreenPane('')
}
function syncReadingScope(){
 const el=$('#readingScope'),rows=[...shelf.selected.values()]
 el.hidden=view!==14||!rows.length
 $('#readChat').textContent=rows.length?'提问 · '+rows.length:'对话'
 const input=$('#hInput')
 input.dataset.normalHint??=input.placeholder
 const chars=rows.reduce((sum,r)=>sum+(r.range?r.range.end-r.range.start:0),0)
 input.placeholder=el.hidden?input.dataset.normalHint:!readingHasSource()?'请补选一份依据':chars?'问这段，或直接回答 Pi 的问题…':'就所选资料提问…'
 $('#hSlashBtn').hidden=$('#hMentionBtn').hidden=!el.hidden
 if(!el.hidden)$('#slashPop').hidden=$('#mentionPop').hidden=true
 el.innerHTML=el.hidden?'':`<span>仅依据${chars?rows.length+' 段 · '+chars+' 字':rows.length+' 份资料'}</span>`+
  rows.map(r=>`<button data-read="remove:${esc(r.id)}" aria-label="移除 ${esc(r.title)}" title="移除 · ${esc(r.title)}"><span>${esc(r.title)}</span> ×</button>`).join('')
}
function resetReadingSelection(){
 shelf.selected.clear()
 syncReadingControls()
}
function syncReadingControls(){
 syncReadingScope()
 for(const el of document.querySelectorAll('[data-pick]'))el.checked=shelf.selected.has(el.dataset.pick)
 for(const el of document.querySelectorAll('.read-focus-list [data-source]'))el.checked=focusPicked(shelf.focus.sources[+el.dataset.source])
 const begin=$('[data-read="beginFocus"]')
 if(begin)begin.disabled=!readingHasSource()
 if($('#readStudy'))$('#readStudy').hidden=!shelf.selected.size||!['list','reader'].includes(shelf.mode)
 window.renderHarnessWelcome?.()
}
function chooseReading(row,range){
 if(range||[...shelf.selected.values()].some(r=>r.range))shelf.selected.clear()
 if(shelf.selected.size>=6&&!shelf.selected.has(row.id))throw Error('一次最多选择 6 份资料')
 shelf.selected.set(row.id,readingEntry({...row,range}))
 syncReadingControls()
}
function refreshReader(){
 if(view===14)render(14)
}
async function openReading(){
 render(14)
 if(shelf.mode==='list')await loadShelf()
 else if(shelf.mode==='reader')await viewReading(shelf.doc.id,shelf.ref)
}
async function loadShelf(){
 const query=shelf.query
 const [data,status]=await Promise.all([readingApi('list',{query}),api('reading-progress',{op:'status'})])
 shelf.relay=status.enabled
 if(query!==shelf.query)return
 shelf.rows=data.rows;shelf.errors=data.errors
 if(shelf.mode==='list')refreshReader()
}
async function viewReading(id,ref=null){
 const doc=await readingApi('read',{id})
 if(view!==14)return
 shelf.doc=doc;shelf.ref=ref;shelf.mode='reader'
 refreshReader()
 if(ref)$('#readingHit')?.scrollIntoView({block:'center'})
 else await resumePosition(doc)
}
async function resumeReading(reading,button){
 if(['edit','note','import'].includes(shelf.mode)){
  render(14)
  return toast('请先完成或取消当前的拾页操作')
 }
 button.disabled=true
 try{
  const {doc,sources}=await readingApi('resume',{selection:reading.selection})
  // A session change detaches the button. Do not apply a late response to another chat.
  if(!button.isConnected||window.isHarnessStreaming()||view===14&&shelf.selected.size)return
  const range=sources.find(s=>s.id===doc.id).range
  const ref=range?{id:doc.id,title:doc.title,version:doc.version,loc:'上次选段',start:range.start,quote:doc.body.slice(range.start,range.end)}:
   reading.refs.find(r=>r.id===doc.id)
  Object.assign(shelf,{mode:'reader',doc,ref,focus:null})
  setReadingSources(sources)
  render(14)
  $('#readingHit')?.scrollIntoView({block:'center'})
  showReadingChat()
  $('#hInput').focus()
 }catch(err){toast(err.message)}
 finally{button.disabled=false}
}
async function openReadingCitation(ref){
 if(shelf.mode==='edit'||shelf.mode==='note'){render(14);return toast('请先保存或取消拾页草稿')}
 if(view!==14||fsPane==='chat')render(14)
 try{await viewReading(ref.id,ref)}
 catch(e){
  shelf.mode='snapshot';shelf.ref=ref;shelf.doc=null
  refreshReader();toast(e.message)
 }
}
function readingHit(doc,ref){
 return ref&&doc.version===ref.version&&doc.body.startsWith(ref.quote,ref.start)
}
function markedReading(doc,ref){
 const hit=readingHit(doc,ref)
 const spans=hit?[{start:ref.start,end:ref.start+ref.quote.length}]:[...(doc.highlights||[])].sort((a,b)=>a.start-b.start)
 let html='',pos=0
 for(const {start,end} of spans){
  if(end<=pos)continue
  html+=esc(doc.body.slice(pos,start))+'<mark'+(hit?' id="readingHit"':'')+'>'+esc(doc.body.slice(Math.max(start,pos),end))+'</mark>'
  pos=end
 }
 return html+esc(doc.body.slice(pos))
}
function readingPick(row){
 return `<input type="checkbox" data-pick="${row.id}" aria-label="选择 ${esc(row.title)}" ${shelf.selected.has(row.id)?'checked':''} ${row.readable===false?'disabled':''}>`
}
function readingSuggestions(){
 const rec=S.learning.reading
 if(shelf.query||shelf.tab!=='收藏'||!rec?.length)return ''
 const index=rec.findIndex(x=>x.k===shelf.recommended)
 const pick=rec[Math.max(index,0)]
 return `<aside class="reading-suggestion"><div><small>今日研读</small><strong>${esc(pick.title)}</strong>
 <p>${esc(pick.reason)}</p></div><div class="read-line">${readButton('focus:'+pick.k,'查看材料','on')}
 ${rec.length>1?readButton('another:'+pick.k,'换一个','link'):''}</div></aside>`
}

async function openReadingFocus(k,wrongId){
 if(['edit','note'].includes(shelf.mode)){render(14);return toast('请先保存或取消拾页草稿')}
 const focus=await readingApi('focus',{k,wrongId})
 shelf.doc=null;shelf.ref=null;shelf.focus=focus;shelf.mode='focus'
 setReadingSources(focus.sources.filter(s=>!s.id.startsWith('mistake:')))
 render(14)
}
function setReadingSources(sources){
 // The preview, composer and request share one selection in stable source order.
 shelf.selected=new Map(sources.map(s=>[s.id,readingEntry(s)]))
}
function readingFocus(){
 const f=shelf.focus
 const reason=S.learning.reading?.find(t=>t.k===f.k)?.reason
 const planned=effectivePlan(S.calendar.tomorrow)?.items.some(t=>t.readingK===f.k)
 return `<div class="read-line">${readButton('back','‹ 返回资料','link')}
 <small class="read-meta">${esc(f.subject)} · ${esc(f.level)}</small></div>
 <h2>${esc(f.title)}</h2>
 <p class="read-meta">${esc(reason||'先独立判断，再对照证据。')}</p>
 <div class="read-focus-list">${f.sources.map((s,i)=>`<div><label>
 <input type="checkbox" data-source="${i}" ${focusPicked(s)?'checked':''}><strong>${esc(s.title)}</strong></label>
 <details><summary>${esc(s.platform)} · 预览 ${s.preview.length} 字</summary><div>${esc(s.preview)}</div></details></div>`).join('')}</div>
 <p class="read-meta">提问或开始研读时，只发送勾选的摘录和同组问答。</p>
 <div class="read-line"><button type="button" class="primary" data-read="beginFocus" ${readingHasSource()?'':'disabled'}>开始研读</button>
 ${readButton('schedule',planned?'查看明日复测':'安排明日复测','on')}</div>`
}
function beginReadingFocus(){
 const f=shelf.focus
 if(!readingHasSource())return toast('请至少选一份知识点、讲义或收藏作为依据')
 if(window.isHarnessStreaming())return toast('请等待当前回复结束')
 const wrong=readingSelection().some(s=>s.id.startsWith('mistake:'))
 const goal=({L1:'区分容易混淆的选项',L2:'闭卷组织得分要点',L3:'换情境判断规则是否适用'})[f.level]||'说清判断依据'
 const task=wrong?'先问我一个问题确认错因':'先给一个情境，问我怎么判断，别给答案'
 return window.sendToHarness('研读「'+f.title+'」，练习'+goal+'。'+task+'。等我答完再用原文讲解，换一个条件考我。')
}
async function planReadingCheck(){
 const f=shelf.focus
 S=await api('state')
 if(view!==14||shelf.focus!==f||shelf.mode!=='focus')return
 const day=S.calendar.tomorrow
 refreshDayDraft(day)
 const draft=daily(day)
 pickerOpen=false;editIndex=-1
 if(!draft.plan.items.some(t=>t.readingK===f.k)){
  draft.plan.items.push({kind:'做题',readingK:f.k,id:'',title:'研读复测 · '+f.title,part:'客观题',min:10,goal:'独立完成新题，说出影响判断的条件。无关联新题时用知识点生成变式。',done:false})
  draft.dirty=true
 }
 openCanvasDirective({view:'calendar',day,calView:'day'})
 if(draft.dirty)toast('已放入明日草稿，确认时间后请保存日程')
}
async function startReadingCheck(k,day){
 if(drillBusy||eqPosting)return toast('请等待当前提交完成')
 const {question,node,scheduled}=await readingApi('check',{k,day})
 if(scheduled)return toast('复测安排在 '+scheduled+'，请当天再来独立作答')
 if(question){
  eqOnly={...question,readingK:k};eqTopicK=null;eqSubj=eqSrc=eqType='全部';eqQuery=''
  delete eqPicks[question.id];delete eqRevealed[question.id];delete eqResult[question.id]
  examBankItems=null;quizTab=1;render(2)
  return toast('研读复测 · '+question.label)
 }
 if(!availableAigTracks().includes(node.track))return toast('请在设置中启用对应的考试科目')
 selectAigTrack(node.track)
 Object.assign(drillForm,{k,readingK:k,readingSelection:[{id:node.id,version:node.version}],multi:false,useWeb:false,text:node.title+' · 研读复测',quote:''})
 quizTab=6;render(2)
 toast('没有未答的关联选择题，请核对知识点后生成变式')
}
function readingList(){
 const tabs=['收藏','导入资料','知识点','星标','归档']
 const shown=shelf.rows.filter(r=>{
  if(r.id.startsWith('file:'))return shelf.tab==='导入资料'
  if(r.id.startsWith('kb:'))return shelf.tab==='知识点'
  if(shelf.tab==='归档')return r.archived
  return !r.archived&&(shelf.tab==='收藏'||(shelf.tab==='星标'&&r.starred))
 })
 return `<div class="read-line"><form id="readSearch"><input type="search" placeholder="搜标题、正文、收藏夹或标签" aria-label="查找资料" value="${esc(shelf.query)}"><button>搜索</button></form>
 ${readButton('import','导入')+readButton('new','＋ 摘录','primary')}</div>
 <details class="read-relay"><summary>接力阅读 · ${shelf.relay?'已开启':'仅本机'}</summary>
 <p>在 iPhone 选择 iCloud 云盘里的「研pi进度」。两端分别导入相同正文，打开时自动接续。只共享正文指纹、位置和时间。</p>
 ${shelf.relay?readButton('relay-off','停止同步'):readButton('relay-on','开启接力阅读')}</details>
 <nav class="read-line read-tabs">${tabs.map(t=>readButton('tab:'+t,t,shelf.tab===t?'on':'link')).join('')}</nav>
 ${readingSuggestions()}
 ${shelf.errors.map(e=>'<p>'+esc(e.file+' · '+e.error)+'</p>').join('')}
 <p class="read-meta">${shelf.query?readButton('clear','清除搜索','link')+' · ':''}${shown.length} 份 · 最多选 6 份</p>
 ${shown.map(r=>`<div class="read-row">${readingPick(r)}
 <button data-read="open:${r.id}"><strong>${r.starred?'★ ':''}${esc(r.title)}</strong>
 <span class="read-meta">${esc([r.folder,r.author||r.platform,r.tags,r.is_read?'已读':'',r.marks?r.marks+' 处划线':'',!r.readable?'仅链接，待补正文':''].filter(Boolean).join(' · '))}</span>
 ${r.preview?'<span class="read-preview">'+esc(r.preview)+'</span>':''}</button></div>`).join('')||
 `<div class="read-empty"><h3>${shelf.query?'没有匹配的资料':shelf.tab==='收藏'?'从一段想读懂的材料开始':'这里暂时没有资料'}</h3>
 <p>可以粘贴原文、导入讲义或从本机拾页挑选收藏。</p>${readButton('import','选择资料')}</div>`}`
}
// Retain unsaved text if another panel is opened.
document.addEventListener('input',e=>{
 if(e.target.closest('#readEdit,#readNote'))shelf.fields[e.target.name]=e.target.value
})
function readingPage(){
 const d=shelf.doc,ref=shelf.ref
 const back=shelf.focus&&shelf.mode!=='focus'?readButton('resume','‹ 返回研读','link'):readButton('back','‹ 返回资料','link')
 const snapshot=ref?`<aside class="read-snapshot"><strong>原文已变更或不可用 · 当时引用的摘录</strong><p>${esc(ref.title+' · '+ref.loc)}</p>${esc(ref.quote)}</aside>`:''
 let html=''
 if(shelf.mode==='focus')html=readingFocus()
 if(shelf.mode==='list')html=readingList()
 if(shelf.mode==='snapshot')html=back+snapshot
 if(shelf.mode==='import')html=`${back}<h2>导入资料</h2>
 <label>从电脑选择文件<input type="file" id="readFile" accept=".json,.txt,.md,.pdf,.docx"></label>
 <p class="read-meta">拾页剪藏 JSON 存为收藏。讲义、教材和笔记会进入「导入资料」，和知识库共用。</p>
 <h3>从拾页导入</h3><p>启动本机拾页后，可读取收藏列表，再逐篇选择。原库保持不变。</p>
 ${readButton('connect','读取本机拾页')}
 ${shelf.remote.map((r,i)=>`<div class="read-row">${readButton('pull:'+i,[r.folder,r.title||r.platform].filter(Boolean).join(' · '))}</div>`).join('')}`
 if(shelf.mode==='edit')html=`<h2>${d?'编辑收藏':'新建摘录'}</h2><form id="readEdit">
 ${[['title','标题'],['url','原文链接'],['author','作者'],['folder','收藏夹'],['tags','标签']].map(([key,label])=>`<label>${label}<input name="${key}" value="${esc(shelf.fields[key]??d?.[key]??'')}"></label>`).join('')}
 <label>正文<textarea name="body" rows="10" placeholder="粘贴要研读的内容，只有链接时无法提问">${esc(shelf.fields.body??d?.body??'')}</textarea></label>
 <div class="read-line"><button class="primary">保存收藏</button>${readButton('cancel','取消')}</div></form>`
 if(shelf.mode==='note')html=`<h3>我的标注</h3><blockquote>${esc(shelf.quote)}</blockquote>
 <form id="readNote"><textarea name="comment" placeholder="我的理解或疑问，仅保存在本机" rows="5">${esc(shelf.fields.comment||'')}</textarea>
 <div class="read-line"><button class="primary">保存标注</button>${readButton('cancel','取消')}</div></form>`
 if(shelf.mode==='reader'){
  const page=d.id.startsWith('page:')
  const portable=/^(page|file):/.test(d.id)&&d.body.trim()&&d.body.length<=500000
  html=`<div class="read-line">${d.body.trim()?'':back}
  ${page?readButton('starred',d.starred?'取消星标':'星标')+readButton('is_read',d.is_read?'标为未读':'标为已读')+readButton('archived',d.archived?'移出归档':'归档')+readButton('edit','编辑'):''}</div>
  <h2>${esc(d.title)}</h2><p class="read-meta">${esc([d.folder,d.author,d.platform,d.tags,ref?.loc].filter(Boolean).join(' · '))}
  ${d.url?`<a href="${esc(d.url)}" rel="noopener noreferrer" target="_blank">原网页 ↗</a>`:''}</p>
  ${ref&&!readingHit(d,ref)?snapshot:''}
  ${d.body.trim()?`<div class="read-line read-actions">${back}${portable?readButton('export-page','导出正文','link'):''}<label>${readingPick(d)} 加入提问</label>${readButton('ask','只问本篇','on') + '<button type="button" data-read="explain" hidden>讲这段</button>'}${page?readButton('note','写标注'):''}</div>
  <article id="readBody">${markedReading(d,ref)}</article>`:'<p>仅保存了链接，编辑补充正文后即可提问。</p>'}
  ${d.images?.length?'<details><summary>原文配图链接 · '+d.images.length+'</summary>'+d.images.map((url,i)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">图片 '+(i+1)+' ↗</a> ').join('')+'</details>':''}
  ${page&&d.notes?'<h3>我的标注</h3><div class="read-notes">'+esc(d.notes)+'</div>':''}`
 }
 return `<section class="reading">${html}
 <div id="readStudy" class="read-line" ${shelf.selected.size&&['list','reader'].includes(shelf.mode)?'':'hidden'}>${readButton('guide','学习提纲')+readButton('recall','抽背')+readButton('quiz','模拟题')+readButton('reset','清除','link')}</div></section>`
}

function readingRange(){
 const sel=window.getSelection(),article=$('#readBody')
 if(!sel.rangeCount||sel.isCollapsed||!article?.contains(sel.anchorNode)||!article.contains(sel.focusNode))return null
 const range=sel.getRangeAt(0),prefix=range.cloneRange()
 prefix.selectNodeContents(article)
 prefix.setEnd(range.startContainer,range.startOffset)
 const start=prefix.toString().length,end=start+range.toString().length
 if(end-start>6000)throw Error('单次划选不能超过 6000 字')
 if(shelf.doc.body.slice(start,end)!==range.toString())throw Error('选段与原文不符，请重新划选')
 return {start,end}
}
async function savedReading({id}){
 const wasSelected=shelf.selected.get(id)
 shelf.query='';shelf.tab='收藏'
 await viewReading(id)
 if(wasSelected&&shelf.doc?.id===id){
  shelf.selected.delete(id)
  if(!wasSelected.range&&shelf.doc.body.trim()&&!shelf.doc.archived)chooseReading(shelf.doc)
  syncReadingControls()
 }
 toast('已保存到本机拾页')
}
document.addEventListener('submit',async e=>{
 const form=e.target
 if(!['readSearch','readEdit','readNote'].includes(form.id))return
 e.preventDefault()
 if(form.id==='readSearch'){
  shelf.query=form.querySelector('input').value.trim()
  return loadShelf()
 }
 const d=shelf.doc,fields=Object.fromEntries(new FormData(form))
 const data={id:d?.id,version:d?.version,...fields}
 const button=e.submitter
 if(button)button.disabled=true
 try{
  const result=form.id==='readEdit'?await readingApi('save',data):await readingApi('note',{...data,quote:shelf.quote,start:shelf.start})
  await savedReading(result)
 }finally{if(button)button.disabled=false}
})
document.addEventListener('change',async e=>{
 const el=e.target
 if(el.dataset.source!=null&&el.closest('.read-focus-list')){
  const source=shelf.focus.sources[+el.dataset.source]
  setReadingSources(shelf.focus.sources.filter(s=>s===source?el.checked:focusPicked(s)))
  syncReadingControls()
  return
 }
 if(el.dataset.pick){
  const id=el.dataset.pick
  if(el.checked){
   try{chooseReading(shelf.doc?.id===id?shelf.doc:shelf.rows.find(x=>x.id===id))}
   catch(err){el.checked=false;toast(err.message)}
  }else{shelf.selected.delete(id);syncReadingControls()}
 }
 if(el.id!=='readFile'||!el.files.length)return
 const file=el.files[0]
 el.value=''
 if(/\.md$/i.test(file.name)){
  const header=(await file.slice(0,8192).text()).replace(/\r\n/g,'\n').split('\n---\n',1)[0]
  if(header.startsWith('---\n')&&/^type:\s*["']?shiye["']?\s*$/m.test(header)){
   if(file.size>5000000)throw Error('拾页文件超过 5 MB')
   return savedReading(await readingApi('import-page',{text:await file.text()}))
  }
 }
 if(/\.json$/i.test(file.name)){
  if(file.size>5000000)throw Error('剪藏 JSON 超过 5 MB')
  let card
  try{card=JSON.parse(await file.text())}catch{throw Error('无法解析拾页剪藏 JSON')}
  return savedReading(await readingApi('import',{card}))
 }
 await api('import',{},file)
 S=await api('state')
 shelf.tab='导入资料';shelf.mode='list';shelf.query=''
 await loadShelf()
})
document.addEventListener('selectionchange',()=>{
 if(view!==14||shelf.mode!=='reader')return
 const btn=$('[data-read="ask"]'),article=$('#readBody'),sel=window.getSelection()
 if(!btn||!article)return
 const active=!sel.isCollapsed&&article.contains(sel.anchorNode)&&article.contains(sel.focusNode)
 btn.textContent=active?'只问选段':'只问本篇'
 $('[data-read="explain"]').hidden=!active
})
document.addEventListener('mousedown',e=>{
 if(e.target.closest('[data-read="ask"],[data-read="explain"],[data-read="note"]'))e.preventDefault()
})
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-read]')
 if(!el)return
 const a=el.dataset.read,d=shelf.doc
 if(a==='relay-on'||a==='relay-off'){
  await flushPosition()
  const status=await api('reading-progress',{op:'configure',enabled:a==='relay-on'})
  shelf.relay=status.enabled
  refreshReader()
  return toast(status.enabled?'已开启接力阅读，手机端请选择同一进度文件夹':'已停止接力阅读，原有进度文件已保留')
 }
 if(a==='export-page'){
  const text=['---','type: "shiye"','id: "'+crypto.randomUUID()+'"','title: '+JSON.stringify(d.title),
   'platform: "研pi"','---',d.body,'','<!-- shiye:annotations -->','## 我的标注',''].join('\n')
  const link=document.createElement('a')
  link.download='拾页-'+d.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,60)+'.md'
  link.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  return
 }
 if(a==='chat'){showReadingChat();return $('#hInput').focus()}
 if(a==='return')return setFullscreenPane('')
 if(a.startsWith('focus:')){
  const [,k,wrongId]=a.split(':')
  return openReadingFocus(+k,wrongId?+wrongId:undefined)
 }
 if(a.startsWith('another:')){
  const choices=S.learning.reading
  shelf.recommended=choices[(choices.findIndex(t=>t.k===+a.slice(8))+1)%choices.length].k
  return refreshReader()
 }
 if(a==='resume'){
  setReadingSources(shelf.focus.sources.filter(focusPicked))
  shelf.doc=shelf.ref=null;shelf.mode='focus'
  return refreshReader()
 }
 if(a==='beginFocus')return beginReadingFocus()
 if(a==='schedule')return planReadingCheck()
 if(a.startsWith('remove:')){shelf.selected.delete(a.slice(7));return syncReadingControls()}
 if(a==='reset')return resetReadingSelection()
 if(a==='back'||a==='clear'||a.startsWith('tab:')){
  if(a==='clear')shelf.query=''
  if(a.startsWith('tab:'))shelf.tab=a.slice(4)
  shelf.focus=shelf.doc=shelf.ref=null;shelf.mode='list'
  return loadShelf()
 }
 if(a==='new'||a==='edit'||a==='import'){
  if(a!=='edit')shelf.doc=null
  shelf.fields={};shelf.remote=[];shelf.mode=a==='import'?'import':'edit'
  return refreshReader()
 }
 if(a==='cancel'){
  shelf.mode=d?'reader':'list'
  return refreshReader()
 }
 if(a==='connect'){
  shelf.remote=(await readingApi('library')).rows
  if(!shelf.remote.length)toast('拾页还没有收藏')
  return refreshReader()
 }
 if(a.startsWith('pull:'))return savedReading(await readingApi('pull',{key:shelf.remote[+a.slice(5)].id}))
 if(a.startsWith('open:'))return viewReading(a.slice(5))
 if(['starred','archived','is_read'].includes(a))return savedReading(await readingApi('save',{id:d.id,version:d.version,[a]:!d[a]}))
 if(a==='ask'||a==='explain'||a==='note'){
  let range
  try{range=readingRange()}catch(err){return toast(err.message)}
  if(a!=='note'){
   if(!range&&(a==='explain'||el.textContent==='只问选段'))return toast('请重新划选正文')
   if(a==='explain'&&window.isHarnessStreaming())return toast('请等待当前回复结束')
   shelf.selected.clear()
   chooseReading(d,range||undefined)
   if(a==='explain')return window.sendToHarness('用一个简短的例子讲清这段话，指出最容易误解的条件。')
   showReadingChat()
   return $('#hInput').focus()
  }
  shelf.start=range?.start||0;shelf.quote=range?d.body.slice(range.start,range.end):''
  shelf.fields={};shelf.mode='note';refreshReader();return $('#readNote textarea').focus()
 }
 if(a==='guide')return window.sendToHarness('根据所选摘录整理备考提纲。按问题串联核心概念、判别条件和容易丢分的地方，指出材料缺口，最后给一道迁移自测，暂不揭晓答案。')
 if(a==='recall')return window.sendToHarness('依据所选材料抽背我，一次一问。等我回答后再按得分点反馈。')
 if(a==='quiz'){
  if(drillBusy)return toast('请等待当前出题结束')
  selectAigTrack('major')
  drillForm={track:'major',subTrack:'general',style:'',multi:false,useWeb:false,k:null,readingSelection:readingSelection(),text:'依据所选材料考查关键概念的应用',quote:''}
  quizTab=6;return render(2)
 }
})

// Use UTF-16 text offsets so wrapping, font size and highlighted DOM nodes do not affect handoff.
let progressTimer,pendingPosition,restoredScroll
function flushPosition(){
 clearTimeout(progressTimer)
 const pending=pendingPosition
 pendingPosition=null
 if(!pending)return
 return api('reading-progress',pending).then(r=>{if(r.warning)toast(r.warning)}).catch(e=>toast(e.message))
}
async function resumePosition(doc){
 if(!/^(page|file):/.test(doc.id)||!doc.body.trim())return
 const page=$('#page'),initial=page.scrollTop
 restoredScroll={doc,top:initial}
 await flushPosition()
 const progress=await api('reading-progress',{op:'load',id:doc.id,version:doc.version})
 const article=$('#readBody')
 if(view!==14||shelf.doc!==doc||!article||page.scrollTop!==initial)return
 if(progress.warning)toast(progress.warning)
 if(!progress.time||!progress.offset)return
 let remaining=progress.offset
 const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 while(walker.nextNode()){
  const node=walker.currentNode
  if(remaining>=node.length){remaining-=node.length;continue}
  const range=document.createRange()
  range.setStart(node,remaining)
  range.setEnd(node,Math.min(node.length,remaining+1))
  const top=range.getBoundingClientRect().top
  const toolbar=$('.read-actions')
  page.scrollTop+=top-page.getBoundingClientRect().top-toolbar.offsetHeight-12
  page.scrollTop+=range.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-10
  restoredScroll={doc,top:page.scrollTop}
  break
 }
}
function visiblePosition(page,article){
 const box=article.getBoundingClientRect()
 const y=$('.read-actions').getBoundingClientRect().bottom+12
 if(page.scrollTop===0||box.top>=y)return 0
 if(y>=box.bottom)return null
 const x=box.left+2
 const caret=document.caretPositionFromPoint?.(x,y)
 const range=caret?null:document.caretRangeFromPoint?.(x,y)
 const node=caret?.offsetNode??range?.startContainer
 if(!node||!article.contains(node))return null
 const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 let count=0
 while(walker.nextNode()){
  if(walker.currentNode===node)return count+(caret?.offset??range.startOffset)
  count+=walker.currentNode.length
 }
 return null
}
document.addEventListener('scroll',event=>{
 const doc=shelf.doc,page=event.target
 if(page.id!=='page'||view!==14||shelf.mode!=='reader'||!/^(page|file):/.test(doc?.id))return
 if(restoredScroll?.doc===doc&&restoredScroll.top===page.scrollTop)return
 restoredScroll=null
 const article=$('#readBody')
 if(!article)return
 let offset=visiblePosition(page,article)
 if(offset==null||offset>=doc.body.length)return
 // A caret in the gap between paragraphs belongs with the following line.
 const next=doc.body.slice(offset,offset+80).search(/\S/)
 if(offset>0&&next>0)offset+=next
 if(pendingPosition&&(pendingPosition.id!==doc.id||pendingPosition.version!==doc.version))flushPosition()
 pendingPosition={op:'save',id:doc.id,version:doc.version,offset,time:Date.now()}
 clearTimeout(progressTimer)
 progressTimer=setTimeout(flushPosition,500)
},true)
window.addEventListener('pagehide',flushPosition)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushPosition()})

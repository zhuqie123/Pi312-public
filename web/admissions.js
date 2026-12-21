let admissionId='',admissionDraft=null,admissionSyncError=''
const admissionFields={
 school:'院校 *',department:'学院',program:'专业 *',code:'专业代码',direction:'方向与学习方式',year:'招生年度 *',
 line:'复试线（总分）',minimum:'拟录取初试最低分',single:'单科线与统计口径',
 interview:'复试日期',deadline:'材料截止日',details:'复试安排',subjects:'初试科目',books:'参考书目',requirements:'招生要求',
 source:'监测网页（官网 HTTPS）',sources:'补充来源、文件名及页码',verified:'人工核对日期',notes:'我的备注'
}
const admissionRows=()=>S?.admissions?.rows||[]
const selectedAdmission=()=>admissionRows().find(r=>r.id===admissionId)||admissionRows()[0]
const admissionLabel=r=>[r.school,r.department,r.code,r.program,r.direction].filter(Boolean).join(' · ')
const admissionDates=day=>admissionRows().flatMap(r=>[...(r.interview===day?[{r,label:'复试'}]:[]),...(r.deadline===day?[{r,label:'材料截止'}]:[])])
const admButton=(op,label,cls='secondary',id='')=>`<button type="button" data-adm="${op}" data-id="${esc(id)}" class="${cls}">${esc(label)}</button>`

function admissionError(e){
 if(e instanceof TypeError||e instanceof SyntaxError)return '暂时连不上研pi，请检查本机服务后重试。'
 return e.message||'院校档案读取失败，请重试。'
}

async function openAdmissions(d={}){
 if(admissionDraft&&(d.id||d.draft))return toast('请先保存或取消院校草稿')
 // /state already supplied the list. Browsing it should work even while disconnected.
 // Revalidate a suggested edit before merging it with an existing local record.
 if(d.id&&(d.draft||!admissionRows().some(r=>r.id===d.id))){
  const from=view,previous=S.admissions
  try{
   const fresh=await api('admissions',{op:'list'})
   if(view!==from||admissionDraft)return
   if(S.admissions===previous)S.admissions=fresh
   admissionSyncError=''
  }catch(e){return toast(admissionError(e))}
 }
 const row=admissionRows().find(r=>r.id===d.id)
 if(d.id&&!row)return toast('院校档案已移动或删除')
 if(row)admissionId=row.id
 if(d.draft){
  if(row&&row.version!==d.version)return toast('档案已更新，请重新生成草稿')
  admissionDraft={...row,verified:'',ai:true}
  for(const k of Object.keys(admissionFields)){
   if(!['notes','verified'].includes(k)&&typeof d.draft[k]==='string'&&d.draft[k].trim())admissionDraft[k]=d.draft[k]
  }
  if(admissionDraft.source!==row?.source)admissionDraft.monitor=false
 }
 render(13)
 if(!S.admissions&&!admissionDraft)void refreshAdmissions(true)
}

function admissionForm(d){
 const fields=Object.entries(admissionFields).map(([k,title])=>{
  const long=['details','subjects','books','requirements','sources','notes'].includes(k)
  const type=['interview','deadline','verified'].includes(k)?'date':k==='source'?'url':'text'
  const value=esc(d[k]||'')
  return `<label class="${long||['source','single'].includes(k)?'wide':''}">${title}${long?
   `<textarea name="${k}" rows="3">${value}</textarea>`:
   `<input type="${type}" name="${k}" value="${value}" ${title.includes('*')?'required':''}>`}</label>`
 }).join('')
 return `<form id="admForm"><h3>${d.ai?'核对 Pi 的建议':d.id?'编辑年度档案':'新增年度档案'}</h3>
 <p class="muted">按招生年度填报。未知留空，拟录取分数请注明批次、专项与统计范围。</p>
 <div class="adm-grid">${fields}</div>
 <label class="adm-check"><input type="checkbox" name="monitor" ${d.monitor?'checked':''}>运行期间每天检查一次官网正文</label>
 <footer>${admButton('cancel','取消','link')}<button class="primary" type="submit">保存档案</button></footer></form>`
}

function admissionsPage(){
 const r=selectedAdmission()
 const errors=(S.admissions?.errors||[]).map(e=>'<p class="adm-warning">'+esc(e.file+' · '+e.error)+'</p>').join('')
 const wrap=body=>'<div class="adm">'+errors+body+'</div>'
 if(admissionDraft)return wrap(admissionForm(admissionDraft))
 const notice=admissionSyncError?`<div class="row adm-warning" role="status"><span>${esc(admissionSyncError)}${S.admissions?' 当前显示上次读取的档案。':''}</span>${admButton('retry','重试','link')}</div>`:''
 if(!S.admissions)return wrap(notice||'<p role="status">正在读取院校档案…</p>')
 if(!r)return wrap(notice+`<section><h2>追踪目标专业</h2><p>先填院校、专业和招生年度。添加招生网公告页，就能检查更新，逐年对照分数、书目和复试安排。</p>
 <div class="row">${admButton('new','添加院校','primary')}${admButton('ask','让 Pi 帮我查')}</div></section>`)
 admissionId=r.id
 const groups=[...new Set(admissionRows().map(x=>x.group))]
 const options=groups.map(group=>{
  const first=admissionRows().find(x=>x.group===group)
  return `<option value="${first.id}" ${group===r.group?'selected':''}>${esc(admissionLabel(first))}${admissionRows().some(x=>x.group===group&&x.changed)?' · 待核对':''}</option>`
 }).join('')
 const history=admissionRows().filter(x=>x.group===r.group)
 const prev=history.find(x=>x.year<r.year)
 const table=history.map(x=>`<tr class="${x.id===r.id?'selected':''}"><td>${admButton('show',x.year+(x.changed?' *':''),'link',x.id)}</td><td>${esc(x.line||'—')}</td><td>${esc(x.minimum||'—')}</td><td>${esc(x.interview||'—')}</td></tr>`).join('')
 const detail=['single','subjects','books','requirements','deadline','details','sources','notes'].map(k=>{
  const changed=prev&&r[k]&&prev[k]&&prev[k]!==r[k]&&['subjects','books','requirements'].includes(k)
  return `<dt>${admissionFields[k]}</dt><dd>${esc(r[k]||'待补充')}${changed?`<details><summary>对照 ${prev.year} 年</summary>${esc(prev[k])}</details>`:''}</dd>`
 }).join('')
 const monitor=r.source?`<div class="row"><a href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">打开官网 ↗</a>${admButton('check','检查更新')}</div>
 <small>${r.monitor?'每日检查':'手动检查'} · ${r.checked?'上次成功 '+r.checked:'首次检查将建立对照基准'}</small>
 ${r.error?'<p class="adm-warning">'+esc(r.error)+'</p>':''}
 ${r.changed?`<p class="adm-warning">网页内容有变化，请核对专业、年份及公告原文。</p><details><summary>上次确认的摘录</summary><p>${esc(r.previous)}</p></details>`:''}
 ${r.excerpt?`<details ${r.changed?'open':''}><summary>最新网页摘录</summary><p>${esc(r.excerpt)}</p></details>`:''}
 ${r.changed?admButton('ack','已查看，以此页为新基准'):''}`:'<small>编辑档案，添加官网链接即可比较网页变化。</small>'
 return wrap(notice+`<div class="adm-toolbar"><select aria-label="目标专业" id="admSchool">${options}</select>${admButton('new','添加院校')}</div>
 <section><div class="row"><h3>历年分数</h3>${admButton('year','补充年份','link')}</div>
 <div class="adm-table"><table><thead><tr><th>年度</th><th>复试线</th><th>拟录取最低¹</th><th>复试日期</th></tr></thead><tbody>${table}</tbody></table></div>
 <small>¹ 初试总分。点击年度查看口径，空缺以 — 表示。</small></section>
 <section><div class="row"><h3>${r.year} 年招生信息</h3>${admButton('interview','练习复试')+admButton('edit','编辑')}</div>
 <div class="row"><small>${r.verified?'人工核对于 '+r.verified:'待人工核对'}</small>${admButton('ask','让 Pi 核对','link')}</div>
 ${monitor}<dl>${detail}</dl></section>`)
}

document.addEventListener('input',e=>{
 if(e.target.form?.id==='admForm')admissionDraft[e.target.name]=e.target.type==='checkbox'?e.target.checked:e.target.value
})
document.addEventListener('change',e=>{
 if(e.target.id==='admSchool'){admissionId=e.target.value;render(13)}
})
document.addEventListener('submit',async e=>{
 if(e.target.id!=='admForm')return
 e.preventDefault()
 const form=e.target,submit=form.querySelector('[type=submit]')
 if(submit.disabled)return
 submit.disabled=true
 try{
  const payload=Object.fromEntries(new FormData(form))
  const saved=await api('admissions',{op:'save',...payload,id:admissionDraft.id,version:admissionDraft.version,monitor:!!payload.monitor})
  S.admissions=saved
  admissionSyncError=''
  admissionId=saved.id
  admissionDraft=null
  if(view===13)render(13)
  window.renderHarnessSidebar?.()
  toast('已保存至本机院校追踪目录')
 }catch(e){toast(admissionError(e)+' 草稿仍在当前窗口，尚未确认保存。')}finally{submit.disabled=false}
})
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-adm]')
 if(!b)return
 const op=b.dataset.adm,r=selectedAdmission()
 if(op==='retry'){
  b.disabled=true
  b.textContent='读取中…'
  try{await refreshAdmissions(true)}finally{b.disabled=false;b.textContent='重试'}
  return
 }
 if(op==='interview')return openInterview(r)
 if(op==='ask')return window.sendToHarness(r?
  '请用 track_admissions 查阅 '+admissionLabel(r)+' '+r.year+' 年档案，ID 为 '+r.id+'。'+(r.source?'先检查登记的官网。':'')+'从招生办与学院官网核对专业、招生要求、参考书、复试时间和分数口径，逐项附原文链接并比较往年。来源不足标为待查，有依据的修改用 draft 交给我确认。':
  '请先问我报考的院校、学院、专业方向和年度，再查招生官网和学院原文，注明来源与分数口径，使用 track_admissions 的 draft 帮我建档，查不到的留空。')
 if(op==='show')return openAdmissions({id:b.dataset.id})
 if(op==='new')admissionDraft={year:String(+S.today.slice(0,4)+1)}
 if(op==='edit')admissionDraft={...r}
 if(op==='year')admissionDraft=Object.fromEntries(['school','department','program','code','direction'].map(k=>[k,r[k]]))
 if(op==='cancel'){admissionDraft=null;return openAdmissions()}
 if(op==='check'||op==='ack'){
  b.disabled=true
  b.textContent='处理中…'
  try{
   S.admissions=await api('admissions',{op:op==='ack'?'acknowledge':'check',id:r.id,checkVersion:r.checkVersion})
   admissionSyncError=''
  }catch(e){toast(admissionError(e))}finally{
   if(view===13&&!admissionDraft)render(13)
   window.renderHarnessSidebar?.()
  }
  return
 }
 render(13)
})

// Keep active views fresh without replacing an in-progress edit.
let readingAdmissions=false,nextAdmissionPoll=0
async function refreshAdmissions(retry=false){
 if(readingAdmissions||view!==13||admissionDraft||(!retry&&Date.now()<nextAdmissionPoll))return
 const previous=S.admissions
 const current=()=>view===13&&!admissionDraft&&S.admissions===previous
 readingAdmissions=true
 try{
  if(!retry&&previous){
   const diff=await api('vault-version')
   if(!current())return
   if(diff.admissions===previous.revision){
    if(admissionSyncError){admissionSyncError='';render(13)}
    return
   }
  }
  const fresh=await api('admissions',{op:'list'})
  if(!current())return
  S.admissions=fresh
  admissionSyncError=''
  nextAdmissionPoll=0
  render(13)
 }catch(e){
  if(!current())return
  nextAdmissionPoll=Date.now()+15000
  const message=admissionError(e)
  if(admissionSyncError!==message){admissionSyncError=message;render(13)}
 }finally{readingAdmissions=false}
}
let readingVault=false
setInterval(async()=>{
 if(!S||document.hidden)return
 if(view===13)return refreshAdmissions()
 if(readingVault||view!==5)return
 const ready=()=>view===5&&!kbMdEdit&&!kbLinkForm&&['mindmap','card'].includes(kbView)&&!document.activeElement?.matches('#page input,#page textarea,#page select')
 if(!ready())return
 readingVault=true
 try{
  const before=S,v=view
  const diff=await api('vault-version')
  if(diff.kb===S.vaultRevision||!ready())return
  const fresh=await api('state')
  if(view!==v||S!==before||!ready())return
  S=fresh
  render(view)
  window.renderHarnessSidebar?.()
 }finally{readingVault=false}
},2200)

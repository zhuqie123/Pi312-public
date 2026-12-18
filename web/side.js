;(()=>{
const page=$('#page'),star=icon('star',16)
document.body.insertAdjacentHTML('beforeend',`
<button id="piOpen" aria-label="向 Pi 提问">${star} 问 Pi</button>
<aside id="piSide" hidden aria-label="Pi 助教">
 <div class="row"><b>${star} Pi 助教</b><button id="piClose" aria-label="收起对话">收起 ×</button></div>
 <div id="piHead"></div>
 <div id="piScroll">
  <details id="piData"><summary>上下文与本地资料检索</summary>
   <textarea maxlength="3200" id="piBody" aria-label="发送内容"></textarea>
   <div class="row"><input id="piSearch" placeholder="检索本地教材关键词"><button id="piFind" class="on">查找</button></div>
   <div id="piRefs"></div>
  </details>
  <div id="piTalk"></div>
 </div>
 <div id="piFoot">
  <div id="piShort"></div>
  <textarea id="piQ" maxlength="2000" placeholder="直接提问，或选中页面文字后按 Option/Alt + P" aria-label="向 Pi 提问"></textarea>
  <div class="row"><label><input id="piFresh" type="checkbox"> 新会话</label><button id="piSend" class="primary">发送</button></div>
 </div>
</aside>`)

const side=$('#piSide'),open=$('#piOpen'),threads=new Map()
let active,trigger,serial=0

function cardCtx(id){
 const t=item(id),c=S.cards[id-3]
 if(!t)return {id:'general',label:'312 学习提问',body:'知返 312 心理学考研学习助手。'}
 return {id:'card:'+id,label:t.name,body:[t.subject,t.name,t.level,t.status,'下次复习 '+t.due,c?.body,c?.trap,t.prompt,t.answer,sourceOf(t)].filter(Boolean).join('\n')}
}

function here(){
 const d=S.desk
 if(view===11)return dayContext()
 if(view===0)return {id:'day:'+S.today,label:'今日学习概览',body:[S.today,d.prefs.subject,energies[d.prefs.energy],d.prefs.minutes+' 分钟',...d.plan.slice(0,6).map(id=>item(id).name+' · '+item(id).status)].join('\n')}
 if(view===5){
  if(kbView==='files')return {id:'files',label:'我的资料',body:'本地资料共 '+S.files.length+' 份：'+S.files.map(f=>f.name).join('、')+'。可在上方展开检索教材片段提问。',file:S.files[0]?.name}
  return cardCtx(kbId)
 }
 if(view===2){
  if(quizTab===0){
   const [t,o,a,w]=S.bank[k][q]
   return {id:'quiz:'+k+':'+q+':'+(done?'review':'try'),label:S.names[k]+' · '+(done?'复盘':'做题'),body:[t,o,done?'正确答案 '+o.split('|')[a]+'。'+w:'尚未提交，请先给思路提示'].join('\n'),hint:!done}
  }
  if(quizTab===1)return {id:'training:'+focusId+':'+task.slice(0,120)+':'+revealed,label:(item(focusId)?.name||'闭卷练习')+' · 闭卷',body:[task,template,revealed?taskSource:'尚未核对，先给思路提示'].join('\n'),hint:!revealed}
  return {id:'wrongbook',label:'错题本复盘',body:'近期错题 '+wrong().length+' 道：'+wrong().slice(0,5).map(e=>S.names[e.k]).join('、')}
 }
 if(view===10){
  if(section===0){const r=brainById(region);return {id:'brain:'+r.id,label:'3D 脑区 · '+r.name,body:[r.name+' ('+r.en+')',r.location,r.func,r.caseText,r.examTip].join('\n')}}
  if(section===1)return {id:'lesson',label:'2×2 混合设计图解',body:'甲组 60 → '+($('#a')?.value||80)+'，乙组 65 → '+($('#b')?.value||75)+'。'+($('#diff')?.textContent||'')+'\n'+S.notes.join('\n')}
  if(section===2)return {id:'axis:'+axis,label:comparisons[axis][0],body:comparisons[axis].slice(1,-1).flat().join('\n')}
  return {id:'math:'+($('#op')?.value||''),label:'统计选型与计算',body:[$('#design')?.value||'', $('#decision')?.textContent||'', $('#op')?.value||'', $('#value')?.textContent||''].filter(Boolean).join('\n')}
 }
 return {id:'general',label:'Pi 助教',body:'知返 312 心理学考研学习助手。'}
}

function turn(h){
 const n=document.createElement('div');n.className='turn'
 n.innerHTML=box(h.question)+'<div class="piAnswer">'+esc(h.answer)+'</div><small>'+esc(h.source)+'</small>'
 const b=document.createElement('button');b.textContent='存到知识库';b.className='link'
 b.onclick=async()=>{await api('note',{body:[h.question,h.answer,h.source].join('\n')});b.disabled=true;b.textContent='已保存';S.journal=(await api('state')).journal}
 n.append(b);return n
}
function display(t){
 if(active!==t)return
 $('#piTalk').replaceChildren(...t.log.map(turn))
 $('#piSend').disabled=t.busy||t.loading
 $('#piSend').textContent=t.busy?'思考中…':'发送'
 if(t.error)$('#piTalk').insertAdjacentHTML('beforeend',box(t.error))
 $('#piScroll').scrollTop=$('#piScroll').scrollHeight
}
function stash(){
 if(!active)return
 active.draft=$('#piQ').value
 active.fresh=$('#piFresh').checked
}
async function show(x,b){
 stash();trigger=b||open;const seq=++serial
 const selection=window.getSelection()
 const quote=selection?.anchorNode&&page.contains(selection.anchorNode)?selection.toString().trim().slice(0,1200):''
 const id=String(x.id).slice(0,300)
 const t=active=threads.get(id)||{id,log:[],draft:'',loading:true}
 threads.set(id,t);t.hint=x.hint;t.label=x.label;t.file=x.file
 side.hidden=false;open.hidden=true;document.body.classList.add('asking')
 $('#piHead').textContent=x.label+(x.hint?' · 只给思路':'')
 $('#piBody').value=(quote?'选中内容：'+quote+'\n':'')+x.body.slice(0,quote?1900:3200)
 $('#piData').open=!!quote||!!x.file
 $('#piSearch').value='';$('#piRefs').replaceChildren()
 $('#piQ').value=x.draft||t.draft
 $('#piFresh').checked=!!t.fresh
 $('#piShort').replaceChildren()
 for(const s of x.hint?['给一点思路提示','怎么区分易混选项？']:['讲得更直观','举个 312 例子','抽背我一道题']){
  const chip=document.createElement('button');chip.type='button';chip.textContent=s;chip.onclick=()=>{$('#piQ').value=s;$('#piQ').focus()};$('#piShort').append(chip)
 }
 display(t);$('#piQ').focus({preventScroll:true})
 if(t.loading){
  try{const rows=await api('thread',{thread:id});if(seq===serial)t.log=rows}
  catch(e){t.error=e.message}
  if(seq===serial){t.loading=false;display(t)}
 }
}
function close(){stash();serial++;active=null;side.hidden=true;open.hidden=false;document.body.classList.remove('asking');trigger?.focus({preventScroll:true})}
$('#piClose').onclick=close
open.onclick=()=>{if(S?.desk)show(here(),open)}
window.openPiContext=ctx=>{if(S?.desk)show(ctx||here(),open)}

$('#piFind').onclick=async()=>{
 const t=active,query=$('#piSearch').value.trim()
 if(!query&&!t.file)return toast('输入教材关键词')
 const list=await api(t.file?'search':'lookup',{query,file:t.file})
 if(active!==t)return
 $('#piRefs').innerHTML=list.map(r=>'<label><input type="checkbox" value="'+r.id+'"> '+esc(r.name+' · '+r.loc)+'</label><details><summary>查看摘录</summary>'+box(r.body)+'</details>').join('')||box('换个关键词试试')
}
$('#piSend').onclick=async()=>{
 const t=active,question=$('#piQ').value.trim(),body=$('#piBody').value.trim()
 if(!question||!body)return toast('请填写问题')
 if(!$('#key').value&&!S.hasKey)return $('dialog').showModal()
 const ids=Array.from(side.querySelectorAll('#piRefs input:checked'),n=>+n.value)
 if(ids.length>3)return toast('最多勾选三段资料')
 if(t.busy||t.loading)return
 if(t.hint){if(view===2&&quizTab===0)hint=true;if(view===2&&quizTab===1)clue=true}
 t.busy=true;t.error='';display(t)
 try{
  const r=await api('side',{thread:t.id,question,body,ids,label:t.label,hint:!!t.hint,fresh:$('#piFresh').checked})
  t.log.push(r);t.draft='';if(active===t&&$('#piQ').value.trim()===question)$('#piQ').value=''
 }catch(e){t.error=e.message}finally{t.busy=false;display(t)}
}
document.addEventListener('keydown',e=>{
 if($('dialog').open)return
 if(e.key==='Escape'&&active)close()
 if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&e.target===$('#piQ'))$('#piSend').click()
 if(e.altKey&&e.key.toLowerCase()==='p'){e.preventDefault();open.click()}
})
})()

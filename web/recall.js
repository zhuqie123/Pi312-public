// Keep unfinished wording in this window only. A completed rating is saved immediately.
let recallRound=null,recallBusy=false,recallTimer
const inRecall=()=>canvasOpen&&view===2&&quizTab===8
const recallClock=time=>new Date(time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
function watchRecall(){
 clearTimeout(recallTimer)
 const at=S.learning.recall.retryAt
 if(!at)return
 recallTimer=setTimeout(async()=>{
  try{
   const info=await api('recall',{op:'summary'})
   S.learning.recall=info
   if(inRecall()&&recallRound?.done&&fsPane!=='chat')render(2)
   else window.renderHarnessWelcome?.()
   watchRecall()
  }catch{recallTimer=setTimeout(watchRecall,60000)}
 },Math.max(1000,at-Date.now()+100))
}
function recallExercise(){
 const c=recallRound?.card
 if(!c||c.key||recallRound.done)return null
 return {label:'闭卷抽背',body:[c.prompt,...c.options].join('\n').slice(0,1500),mark:()=>{
  c.assisted=true
  if(!c.practice)api('recall',{op:'hint',ref:c.ref,version:c.version}).catch(e=>toast(e.message))
 }}
}

function recallPanel(){
 const r=recallRound,c=r?.card
 if(!r)return panel(btn('开始抽背','rec:today','primary'))
 const wrap=body=>panel(`<section class="step-card recall">${body}</section>`)
 const end=btn('先到这里','rec:end','link')
 if(r.error)return wrap(`<h2 tabindex="-1">${esc(r.error)}</h2><div class="step-tools">${btn('重新抽背','rec:today','primary')+end}</div>`)
 if(r.done){
  const n=r.log.length,d=S.learning.recall
  const firstRetry=r.log.filter(x=>x.retry).sort((a,b)=>a.retry-b.retry)[0]?.retry||r.empty?.retry
  const soon=firstRetry>Date.now()?firstRetry:0
  const next=r.log.map(x=>x.due).sort()[0]||r.empty?.next
  const heading=n?'这一轮背了 '+n+' 个考点':d.due?'有考点可以再试了':r.scope==='weak'?'这轮错题背完了':'今天没有到期的考点'
  const line=soon?'刚才没想起的，'+recallClock(soon)+' 再试一次。':d.due?'还可以再背一轮，也可以稍后继续。':next?'下次抽背 · '+relLabel(next)+'（'+next.slice(5).replace('-',' 月 ')+' 日）':
    r.empty?.hasNew?'可以从一个新考点开始。':'在知识库里添加一个有提问和参考要点的考点。'
  return wrap(`<div class="step-heading"><small>闭卷抽背</small></div>
    <h2 tabindex="-1">${heading}</h2>
    ${n?`<div class="recap">${r.log.map(x=>`<div><span>${esc(x.name)}</span><b>${x.retry?recallClock(x.retry)+' 再试':relLabel(x.due)}</b></div>`).join('')}</div>`:''}
    <p>${line}</p>
    <div class="step-tools">${btn('完成','rec:end','primary')}
    ${d.due?btn('再背一轮 · '+Math.min(5,d.due)+' 个','rec:today','secondary'):
      r.empty?.hasNew?btn('试背新考点','rec:new','secondary'):!n&&!next?btn('打开知识库','rec:kb','link'):''}</div>`)
 }
 const key=c.key,example=key?.example
 const heading=r.scope==='weak'?'错题抽背':r.scope==='new'?'新考点':'闭卷抽背'
 const choices=c.options.map((x,i)=>`<li>${esc(x.replace(/^[A-F][.、．]\s*/,''))}</li>`).join('')
 const header=`<div class="step-heading"><small>${heading} · ${esc(c.subject)}</small><span>${r.index+1} / ${r.refs.length}</span></div>
  <div class="rec-steps" aria-hidden="true">${r.refs.map((_,i)=>`<i class="${i<r.index?'complete':i===r.index?'current':''}"></i>`).join('')}</div>
  <div class="rec-why">${esc(c.reason)}</div>
  <h2 tabindex="-1">${esc(c.prompt)}</h2>${choices?`<ol type="A">${choices}</ol>`:''}`
 if(!key)return wrap(header+`<div class="step-pad">
   <label for="recDraft">先说一遍，或写下关键词<small>选填</small></label>
   <textarea id="recDraft" rows="3" maxlength="1000" placeholder="我记得……">${esc(c.draft)}</textarea>
  </div>
  ${c.hint?`<div class="rec-hint" tabindex="-1">${esc(c.hint)}</div>`:''}
  <div class="step-tools">${btn('核对要点','rec:reveal','primary')+(!c.hint?btn('给点提示','rec:hint','secondary'):'')+end}</div>`)
 const detail=example?[example.stem,example.answer,example.analysis].filter(Boolean).join('\n'):''
 return wrap(header+`${c.draft.trim()?`<div class="rec-draft">${esc(c.draft)}</div>`:''}
  <div class="rec-key" tabindex="-1"><small>参考要点</small><p>${esc(key.answer)}</p></div>
  ${detail?`<details><summary>${example.stem?'对照上次的错题':'查看解析'}</summary><p>${esc(detail)}</p></details>`:''}
  ${c.practice?`<small>提前练习，原复习日期不变。</small>${btn('完成','rec:end','primary')}`:
    `<div class="rec-vote"><small>${key.grades.length===2?'这次借助了提示，明天再独立试一次。':'这次回想得怎么样？'}</small>
    <div>${key.grades.map(x=>btn(['','没想起','有点模糊','独立想起'][x.rating]+
     '<small>'+(x.retry?'10 分钟后':relLabel(x.due))+'</small>','rec:rate:'+x.rating,x.rating===3?'primary':'secondary')).join('')}</div></div>
    <div class="step-tools">${end}</div>`}`)
}
document.addEventListener('input',e=>{
 if(e.target.id==='recDraft'&&recallRound?.card)recallRound.card.draft=e.target.value
})
async function recallAction(action){
 if(recallBusy)return
 const [,op,value]=action.split(':')
 const old=recallRound
 const inside=inRecall()
 const origin=inside&&old?old.origin:{view,tab:quizTab}
 const show=focus=>{
  quizTab=8
  render(2)
  if(!focus)$('#page').scrollTop=0
  $('.recall '+(focus||'h2'))?.focus()
 }
 if(op==='end'||op==='kb'){
  recallRound=null
  quizTab=origin.tab===8?0:origin.tab
  if(op==='kb')return openCanvasDirective({view:'kb'})
  return origin.view<0?closeCanvas():render(origin.view)
 }
 recallBusy=true
 const initial=$('#page').firstElementChild,initialView=view
 const away=()=>initialView!==view||initial!==$('#page').firstElementChild
 const start=ref=>api('recall',{op:'start',scope:op,ref})
 try{
  if(['today','new','weak'].includes(op)||/^[km]\d+$/.test(op)){
   if(op==='today'&&old&&!old.done&&!old.error&&old.day===S.today&&!inside)return show()
   const card=await start(/^[km]\d+$/.test(op)?op:undefined)
   if(away())return
   recallRound={origin,scope:op,day:S.today,log:[],refs:card.refs,index:0,card:{...card,draft:''},
    done:!card.ref,empty:!card.ref?card:null}
   return show()
  }
  if(!inside||!old||old.done)return
  const c=old.card
  const result=await api('recall',{op,version:c.version,ref:c.ref,assisted:c.assisted,
   ...(op==='rate'?{rating:+value,response:c.draft}:{})})
  if(op==='hint'){c.hint=result.hint;if(!away())show('.rec-hint');return}
  if(op==='reveal'){c.key=result;if(!away())show('.rec-key');return}
  old.log.push({...result,name:c.ref[0]==='k'?item(+c.ref.slice(1))?.name||c.subject:c.prompt})
  old.index++
  old.done=old.index>=old.refs.length
  S=await api('state')
  kitCache=null
  watchRecall()
  if(!old.done)old.card={...await start(old.refs[old.index]),draft:''}
  if(!away())show()
 }catch(e){
  if(!inside||away())return toast(e.message)
  old.error=e.message
  show()
 }finally{recallBusy=false}
}

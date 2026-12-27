let drillForm={track:'major',subTrack:'general',style:'inference',multi:false,useWeb:false,k:null,text:'',quote:''},preview=null,drill=null,verdict=null,drillBusy=false,drillMessage='',multiPicks=new Set()

const AIG_UI_META={
 major:{
  name:'专业课',
  topicPh:'考查范围或知识点，如：守恒实验、死锁条件…',
  quotePh:'可选：粘贴教材段落或引用上方对话'
 },
 foreign:{
  name:'英语',
  topicPh:'主题关键词，如：AI 版权、远程办公、隐私监管…',
  quotePh:'可选：粘贴外刊段落，或勾选「联网找素材」',
  subs:[['en1','英语一'],['en2','英语二']],
  styles:[['inference','推理引申'],['attitude','作者态度'],['example','例证作用'],['meaning','词义句意'],['main','主旨观点']]
 },
 politics:{
  name:'政治',
  topicPh:'主题关键词，如：新质生产力、绿色转型、法治案例…',
  quotePh:'可选：粘贴时政/文献片段，或勾选「联网找素材」',
  subs:[['mayuan','马原'],['xinsixiang','毛中特 / 习思想'],['shigang','史纲'],['sifa','思法']]
 }
}

function defaultForeignSub(){
 return S?.examProfile?.examSlots?.foreign?.mode==='en2'?'en2':'en1'
}
function availableAigTracks(){
 const pages=S?.examProfile?.subjectPages||[]
 if(!pages.length)return ['major','foreign','politics']
 const out=['major']
 if(pages.some(p=>p.id==='foreign'))out.push('foreign')
 if(pages.some(p=>p.id==='politics'))out.push('politics')
 return out
}
function selectAigTrack(tr){
 const allowed=availableAigTracks()
 const next=allowed.includes(tr)?tr:allowed[0]
 delete drillForm.mistakeId
 if(drillForm.readingK!=null){delete drillForm.readingK;drillForm.k=null;drillForm.text=''}
 delete drillForm.readingSelection
 drillForm.track=next
 drillForm.subTrack=next==='foreign'?defaultForeignSub():next==='politics'?'mayuan':'general'
 if(next!=='politics')drillForm.multi=false
 if(next==='major')drillForm.useWeb=false
 else if(!drillForm.quote&&!drillForm.k)drillForm.useWeb=true
 preview=null;drill=null;verdict=null;multiPicks.clear();drillMessage=''
}
window.selectAigTrack=selectAigTrack

function practiceHub(){
 if(quizTab===4||quizTab===5)quizTab=S.qbank?.total?1:0
 const retryCnt=wrong().length+(S.learning?.retries?.length||0)+(S.learning?.drills?.length||0)
 const isPractice=quizTab===0||quizTab===1
 const nav='<div class="seg-bar">'+
  btn('刷题','qtab'+(S.qbank?.total&&quizTab!==0?1:0),isPractice?'on':'')+
  btn('抽背','rec:today')+
  btn('AI 模拟','qtab6',quizTab===6?'on':'')+
  btn('阅卷','qtab2',quizTab===2?'on':'')+
  btn('错题'+(retryCnt?' <small class="is-alert">'+retryCnt+'</small>':''),'qtab3',quizTab===3?'on':'')+
 '</div>'
 if(quizTab===7)return reentryPanel()
 if(quizTab===8)return recallPanel()
 if(quizTab===6)return nav+drillPanel()
 if(isPractice){
  const eqTotal=S.qbank?.total||0
  const sourceBar='<div class="source-strip">'+
   btn('内置题 ('+S.bank.reduce((a,b)=>a+b.length,0)+')','qtab0',quizTab===0?'on':'')+
   btn('真题库'+(eqTotal?' ('+eqTotal+')':''),'qtab1',quizTab===1?'on':'')+
  '</div>'
  const importDrawer=quizTab===1?'<details class="panel" style="margin-top:0;margin-bottom:14px"><summary>+ 导入真题（表格粘贴）</summary>'+
   '<small>10 列制表符：题号 / 学科 / 题型 / 题干 / A / B / C / D / 答案 / 解析</small><input id="paperYear" placeholder="年份或卷名，如 2025"><textarea id="paperRows" placeholder="粘贴表格行…"></textarea><div class="ui-actions">'+btn('导入','dr:import','primary')+'</div></details>':''
  return nav+sourceBar+importDrawer+(quizTab===0?quizPanel():examBankPanel())
 }
 return nav+[quizPanel,examBankPanel,studioPanel,wrongBookPanel][quizTab]()
}
function drillQueue(){
 if(!S.learning.drills.length)return ''
 return panel('<h3>模拟题复测</h3>'+S.learning.drills.map(r=>row('<span>'+esc(r.scope)+' · '+r.due+'</span>'+btn('重做','dr:retry:'+r.id,'on'))).join(''))
}
function formatDrillBodyHtml(body){
 const m=String(body||'').match(/^【阅读材料】\n([\s\S]*?)\n\n([\s\S]*)$/)
 if(!m)return box(body)
 return '<div class="aig-passage"><div class="aig-passage-hd">材料</div><div class="aig-passage-txt">'+esc(m[1]).replace(/\n/g,'<br>')+'</div></div>'+box(m[2])
}
function drillPanel(){
 if(drill){
  const isMulti=!!drill.meta?.multi
  const answerOps=verdict
   ? box('已选 '+verdict.pick+' · '+(verdict.correct?(verdict.assisted?'提示后对':'正确'):'错误')+(verdict.reviewMessage?' · '+verdict.reviewMessage:'')+'\n'+verdict.solution+(verdict.due?'\n复测 '+verdict.due:''))+
     '<div class="ui-actions">'+btn('按我的思路讲','dr:teach','on')+btn('重选范围','dr:reset','link')+btn('再来一题','dr:again','primary')+'</div>'
   : isMulti
    ? '<div class="aig-ans-bar">'+
       '<div class="aig-pick-group">'+['A','B','C','D'].map(x=>btn((multiPicks.has(x)?'✓ ':'')+x,'dr:mtog:'+x,multiPicks.has(x)?'primary':'on')).join('')+'</div>'+
       '<div class="aig-pick-ops">'+btn('提示','askHint','link')+btn('提交'+([...multiPicks].length?' ('+[...multiPicks].sort().join('')+')':''),'dr:mpick','primary')+'</div>'+
      '</div>'
    : '<div class="aig-ans-bar">'+
       '<div class="aig-pick-group">'+['A','B','C','D'].map(x=>btn(x,'dr:pick:'+x,'on')).join('')+'</div>'+
       '<div class="aig-pick-ops">'+btn('提示','askHint','link')+btn('换范围','dr:reset','link')+'</div>'+
      '</div>'
  return panel(
   '<div class="ui-head"><h3>'+esc(verdict?drill.scope:(isMulti?'多选（2–3 项）':'单选'))+'</h3>'+(verdict?'':btn('重选','dr:reset','link'))+'</div>'+
   formatDrillBodyHtml(drill.body)+(verdict?'':thinkingField('drillWhy'))+answerOps+
   (verdict?'<p class="muted" style="margin:8px 0 0;font-size:12px">材料：'+esc(drill.refs)+'</p>':'')+boxStatus()
  )
 }
 const tracks=availableAigTracks()
 if(!tracks.includes(drillForm.track))selectAigTrack(tracks[0])
 const cur=AIG_UI_META[drillForm.track]||AIG_UI_META.major
 const messages=window.practiceMessages()
 const trackBar=tracks.length>1
  ? '<div class="seg-bar" style="margin-bottom:12px">'+tracks.map(id=>btn(AIG_UI_META[id].name,'dr:track:'+id,drillForm.track===id?'on':'')).join('')+'</div>'
  : ''
 const selected=drillForm.readingSelection
 const trackControls=drillForm.track==='foreign'
  ? '<div class="aig-ctrl-grid">'+
     '<label>级别<select id="drSub">'+cur.subs.map(([v,l])=>'<option value="'+v+'"'+(drillForm.subTrack===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
     '<label>题型<select id="drStyle">'+cur.styles.map(([v,l])=>'<option value="'+v+'"'+(drillForm.style===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
    '</div>'+
    '<label class="aig-check"><input type="checkbox" id="drUseWeb"'+(drillForm.useWeb?' checked':'')+'> 联网找素材</label>'
  : drillForm.track==='politics'
  ? '<div class="aig-ctrl-grid">'+
     '<label>模块<select id="drSub">'+cur.subs.map(([v,l])=>'<option value="'+v+'"'+(drillForm.subTrack===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
     '<label>题型<select id="drMulti"><option value="0"'+(!drillForm.multi?' selected':'')+'>单选</option><option value="1"'+(drillForm.multi?' selected':'')+'>多选（2–3 项）</option></select></label>'+
    '</div>'+
    '<label class="aig-check"><input type="checkbox" id="drUseWeb"'+(drillForm.useWeb?' checked':'')+'> 联网找素材</label>'
  : ''

 const auxGrid='<div class="aig-ctrl-grid">'+
  '<label>'+(drillForm.track==='major'?'考点':'知识库节点')+'<select id="drTopic"><option value="">不限</option>'+options(drillForm.k)+'</select></label>'+
  '<label>引用对话<select id="drMsg"><option value="">不引用</option>'+messages.map((m,i)=>'<option value="'+i+'">'+esc(m.role==='user'?'我':'Pi')+' · '+esc(m.content.slice(0,40))+'</option>').join('')+'</select></label>'+
 '</div>'

 return panel('<div class="aig-form">'+
  (selected?'<div class="ui-head">仅依据拾页所选 '+selected.length+' 份材料 · '+esc(cur.name)+btn('取消限定','dr:unselect','link')+'</div>':trackBar+trackControls)+
  '<label>范围<textarea id="drText" '+(drillForm.readingK!=null?'readonly ':'')+'maxlength="300" rows="2" placeholder="'+esc(cur.topicPh)+'">'+esc(drillForm.text)+'</textarea></label>'+
  (selected?'':auxGrid+
  '<label>材料<textarea id="drQuote" maxlength="2400" rows="3" placeholder="'+esc(cur.quotePh)+'">'+esc(drillForm.quote)+'</textarea></label>')+
  (preview
   ? '<div class="aig-prev-list"><h4>已选材料（'+preview.refs.length+'）</h4>'+
     preview.refs.map(r=>'<details><summary>'+esc(r.name)+'</summary>'+box(r.body)+'</details>').join('')+
     '</div><div class="ui-actions">'+btn('重新预览','dr:preview','link')+btn('生成题目','dr:create','primary')+'</div>'
   : '<div class="ui-actions">'+btn('预览材料','dr:preview','primary')+'</div>')+
  boxStatus()+'</div>'
 )
}
function boxStatus(){return drillBusy||drillMessage?'<p role="status" class="muted" style="margin:6px 0 0;font-size:12.5px">'+esc(drillBusy?'处理中…':drillMessage)+'</p>':''}
function clearDrillPreview(){
 if(!preview)return
 preview=null
 if(view===2&&quizTab===6)render(2)
}
document.addEventListener('input',e=>{
 const id=e.target.id
 const field={drTopic:'k',drText:'text',drQuote:'quote',drMsg:'quote',drSub:'subTrack',drStyle:'style'}[id]
 if(field){
  const v=e.target.value
  if(['k','text','quote'].includes(field))delete drillForm.mistakeId
  drillForm[field]=field==='k'?(v===''?null:+v):id==='drMsg'?(v===''?'':window.practiceMessages()[+v]?.content.slice(0,2400)||''):v
  if(id==='drMsg'&&$('#drQuote'))$('#drQuote').value=drillForm.quote
  if(preview){preview=null;const b=$('[data-do="dr:create"]');if(b){b.dataset.do='dr:preview';b.textContent='预览材料';b.closest('.aig-form')?.querySelector('.aig-prev-list')?.remove()}}
 }
})
document.addEventListener('change',e=>{
 const id=e.target.id
 if(id==='drUseWeb'){drillForm.useWeb=!!e.target.checked;clearDrillPreview()}
 if(id==='drMulti'){drillForm.multi=e.target.value==='1';clearDrillPreview()}
 if(id==='drSub'){drillForm.subTrack=e.target.value;clearDrillPreview()}
 if(id==='drStyle'){drillForm.style=e.target.value;clearDrillPreview()}
})
async function drillAction(a){
 if(drillBusy)return
 if(a==='dr:teach')return window.teachWithPi('请按我的思路讲这道 AI 模拟题。',currentReview())
 if(a==='dr:import'){
  const r=await api('paper-import',{year:$('#paperYear').value.trim(),rows:$('#paperRows').value})
  S=await api('state');kbQuestionsCache={};toast('已导入 '+r.n+' 道题');return render(2)
 }
 if(a==='dr:start'){
  eqSrc=$('#realYear').value;eqType=$('#realType').value;eqSubj=$('#realSubject').value;eqQuery=$('#realText').value;eqOnly=eqTopicK=null
  quizTab=1;examBankItems=null;return render(2)
 }
 if(a.startsWith('dr:track:')){
  selectAigTrack(a.slice(9))
  return render(2)
 }
 if(a.startsWith('dr:mtog:')){
  const why=$('#drillWhy')?.value||''
  const ch=a.slice(8)
  if(multiPicks.has(ch))multiPicks.delete(ch);else multiPicks.add(ch)
  render(2);if($('#drillWhy'))$('#drillWhy').value=why
  return
 }
 if(a==='dr:unselect'){delete drillForm.readingSelection;delete drillForm.readingK;drillForm.k=null;drillForm.text='';clearDrillPreview();return render(2)}
 if(a==='dr:reset'){delete drillForm.mistakeId;drill=verdict=preview=null;multiPicks.clear();drillMessage='';return render(2)}
 drillBusy=true;drillMessage=''
 const reason=$('#drillWhy')?.value||''
 const original=JSON.stringify(drillForm)
 try{
  if(a.startsWith('dr:retry:')){
   drill=await api('drills',{op:'get',id:a.split(':')[2]});verdict=preview=null;multiPicks.clear();quizTab=6;return render(2)
  }
  if(quizTab===6)render(2)
  if(a==='dr:preview'){
   const r=await api('drills',{...drillForm,op:'preview'})
   if(original===JSON.stringify(drillForm))preview=r
  }
  if(a==='dr:create'||a==='dr:again'){
   if(!preview){drillForm={...drillForm,k:null,text:drill.scope,quote:''};drill=verdict=null;multiPicks.clear();return}
   if(!hasModelKey()){showSettings();toast('请先填写模型 API Key');return}
   const cfg=providerConfig()
   const q=await api('drills',{...drillForm,op:'create',key:$('#key').value,model:cfg.model,baseUrl:cfg.baseUrl,approved:preview.refs,previewToken:preview.previewToken||''})
   drill=q;verdict=null;multiPicks.clear()
  }
  if((a.startsWith('dr:pick:')||a==='dr:mpick')&&!verdict){
   const pick=a==='dr:mpick'?[...multiPicks].sort().join(''):a.split(':')[2]
   if(a==='dr:mpick'&&(pick.length<2||pick.length>3)){drillMessage='请选 2–3 项';toast(drillMessage);return}
   verdict=await api('drills',{op:'answer',id:drill.id,assisted:!!drill.assisted,pick,reason,request:crypto.randomUUID()})
   S=await api('state');kitCache=null;window.renderHarnessWelcome?.()
  }
 }catch(e){drillMessage=e.message;toast(e.message)}
 finally{drillBusy=false;if(view===2&&quizTab===6){render(2);if(reason&&$('#drillWhy'))$('#drillWhy').value=reason}}
}
const specialSets=[
 [['皮亚杰','守恒任务','判断儿童能否理解外观变化前后的数量关系。','追问理由，区分猜对与理解可逆性。'],['斯金纳','操作性条件作用','考察行为后果如何影响后续行为频率。','负强化与惩罚如何区分？'],['洛夫特斯','误导信息效应','考察事后信息如何影响记忆报告。','报告变化能否直接证明原记忆消失？']],
 [['误导信息范式','事件发生后，给不同组不同措辞的提问。','比较随后记忆测验中的错误报告率。','控制原事件、测验间隔和测试问题。'],['守恒任务','将等量的水从相同容器倒入不同形状的容器。','记录数量判断及其理由。','排除重复提问产生的暗示。'],['斯特鲁普任务','操纵词义与墨色是否一致，要求报告墨色。','比较正确反应时和错误率。','检查速度与准确率之间的权衡。']]
]
function focusSpecial(){
 return specialSets[section-1].map(([name,...lines],i)=>panel('<div class="ui-head"><h3>'+name+'</h3>'+btn('出题','dr:topic:'+i,'link')+'</div><p>'+lines[0]+'</p><details><summary>要点</summary>'+box(lines.slice(1).join('\n'))+'</details>')).join('')
}

let drillForm={k:null,text:'',quote:''},preview=null,drill=null,verdict=null,drillBusy=false,drillMessage=''
function practiceHub(){
 if(quizTab===4)return title('今天想怎么练？','先选范围，再开始作答。交卷后可在学习日历查看记录。')+
 '<div class="study-choices">'+[['历年真题','按年份、学科和题型筛选','qtab5'],['AI 模拟题','选考点、写要求，或引用对话','qtab6']].map(([name,desc,a])=>'<button data-do="'+a+'"><b>'+name+'　→</b><small>'+desc+'</small></button>').join('')+'</div>'+
 row(btn('错题本','qtab3','link')+btn('抽背与批改','qtab2','link'))+
 '<details class="panel"><summary>其他练习</summary>'+btn('内置精练','qtab0','link')+btn('全部本机试卷','qtab1','link')+'</details>'
 if(quizTab===5){
  const years=S.learning.sources.filter(x=>/真题/.test(x))
  return panel(years.length?
  '<label>试卷<select id="realYear">'+opts(years,years[0])+'</select></label><label>学科<select id="realSubject">'+opts(['全部',...S.desk.subjects],'全部')+'</select></label><label>题型<select id="realType">'+opts(['全部','单选','多选','简答','综合'],'全部')+'</select></label><input id="realText" placeholder="题干关键词（可选）">'+btn('开始练习','dr:start','primary'):
  '<p>尚未导入结构化真题。请按随附说明导入自备题本。普通 PDF 上传仅供检索。</p>'+btn('先练内置题','qtab0','link'))+
  '<details class="panel"><summary>从表格粘贴自备真题</summary><p>复制表格数据行，不含表头。每行按以下顺序排列，空列保留。只导入你有权使用的材料。</p>'+
  box('题号　学科　题型　题干　A　B　C　D　答案　解析')+
  '<small>题型填单选、多选、简答或综合。主观题的 A 到 D 列留空。学科使用 '+esc(S.desk.subjects.join('、'))+'</small><input id="paperYear" placeholder="年份，如 2025"><textarea id="paperRows" placeholder="从 Excel 或 Numbers 复制，列之间为制表符"></textarea>'+btn('导入本机题库','dr:import','on')+'</details>'
 }
 if(quizTab===6)return drillPanel()
 return (quizTab===3?drillQueue():'')+[quizPanel,examBankPanel,studioPanel,wrongBookPanel][quizTab]()
}
function drillQueue(){
 if(!S.learning.drills.length)return ''
 return panel('<h3>AI 模拟题复测</h3>'+S.learning.drills.map(r=>row('<span>'+esc(r.scope)+' · '+r.due+'</span>'+btn('重做','dr:retry:'+r.id,'on'))).join(''))
}
function drillPanel(){
 if(drill)return title(verdict?esc(drill.scope):'请选择一项','')+panel(box(drill.body)+
 (verdict?box('你选了 '+verdict.pick+' · '+(verdict.correct?(verdict.assisted?'提示后答对':'答对'):'再想一想')+'\n'+verdict.solution+(verdict.due?'\n复测日期 '+verdict.due:''))+btn('同范围再出一道','dr:again','on'):
 row(['A','B','C','D'].map(x=>btn('提交 '+x,'dr:pick:'+x,'on')).join('')+btn('问 Pi 要提示','askHint','link')))+
 (verdict?'<p><small>依据 '+esc(drill.refs)+' · 模型复核，需对照原文。</small></p>':'')+btn('调整范围','dr:reset','link')+boxStatus())
 const messages=window.practiceMessages()
 return title('选择出题范围','可组合考点、文字要求和对话摘录。每次生成一道单选题。')+
 panel('<label>选择考点<select id="drTopic"><option value="">不限考点</option>'+options(drillForm.k)+'</select></label>'+
 '<label>写下范围或要求<textarea id="drText" maxlength="300" placeholder="例如，只考皮亚杰的守恒实验，用新情境考我。">'+esc(drillForm.text)+'</textarea></label>'+
 '<label>引用当前对话<select id="drMsg"><option value="">选择一条消息</option>'+messages.map((m,i)=>'<option value="'+i+'">'+esc(m.role==='user'?'我':'Pi')+' · '+esc(m.content.slice(0,52))+'</option>').join('')+'</select></label>'+
 '<textarea id="drQuote" maxlength="1500" placeholder="也可以粘贴讨论片段，保留想考的部分。">'+esc(drillForm.quote)+'</textarea>'+
 (preview?'<h3>将发送给模型的材料</h3>'+preview.refs.map(r=>'<details><summary>'+esc(r.name)+'</summary>'+box(r.body)+'</details>').join('')+'<p>出题和复核各调用一次模型。</p>'+btn('确认并生成','dr:create','primary'):
 btn('核对出题范围','dr:preview','primary'))+boxStatus())
}
function boxStatus(){return '<p role="status">'+esc(drillBusy?'正在处理，请稍候…':drillMessage)+'</p>'}
document.addEventListener('input',e=>{
 const field={drTopic:'k',drText:'text',drQuote:'quote',drMsg:'quote'}[e.target.id]
 if(!field)return
 const v=e.target.value
 drillForm[field]=field==='k'?(v===''?null:+v):e.target.id==='drMsg'?(v===''?'':window.practiceMessages()[+v]?.content.slice(0,1500)||''):v
 if(e.target.id==='drMsg')$('#drQuote').value=drillForm.quote
 if(preview){preview=null;const b=$('[data-do="dr:create"]');if(b){b.dataset.do='dr:preview';b.textContent='重新核对范围';b.closest('.panel').querySelectorAll('details,h3,p').forEach(x=>x.remove())}}
})
async function drillAction(a){
 if(drillBusy)return
 if(a==='dr:import'){
  const r=await api('paper-import',{year:$('#paperYear').value.trim(),rows:$('#paperRows').value})
  S=await api('state');kbQuestionsCache={};toast('已导入 '+r.n+' 道题');return render(2)
 }
 if(a==='dr:start'){
  eqSrc=$('#realYear').value;eqType=$('#realType').value;eqSubj=$('#realSubject').value;eqQuery=$('#realText').value;eqOnly=eqTopicK=null
  quizTab=1;examBankItems=null;return render(2)
 }
 if(a==='dr:reset'){drill=verdict=preview=null;drillMessage='';return render(2)}
 drillBusy=true;drillMessage=''
 const original=JSON.stringify(drillForm)
 try{
  if(a.startsWith('dr:retry:')){
   drill=await api('drills',{op:'get',id:a.split(':')[2]});verdict=preview=null;quizTab=6;return render(2)
  }
  if(quizTab===6)render(2)
  if(a==='dr:preview'){
   const r=await api('drills',{...drillForm,op:'preview'})
   if(original===JSON.stringify(drillForm))preview=r
  }
  if(a==='dr:create'||a==='dr:again'){
   if(!preview){drillForm={k:null,text:drill.scope,quote:''};drill=verdict=null;return}
   const cfg=providerConfig()
   const q=await api('drills',{...drillForm,op:'create',key:$('#key').value,model:cfg.model,baseUrl:cfg.baseUrl,approved:preview.refs})
   drill=q;verdict=null
  }
  if(a.startsWith('dr:pick:')&&!verdict){
   verdict=await api('drills',{op:'answer',id:drill.id,assisted:!!drill.assisted,pick:a.split(':')[2],request:crypto.randomUUID()})
   S=await api('state');kitCache=null;window.renderHarnessWelcome?.()
  }
 }catch(e){drillMessage=e.message;toast(e.message)}
 finally{drillBusy=false;if(view===2&&quizTab===6)render(2)}
}
const specialSets=[
 [['皮亚杰','守恒任务','判断儿童能否理解外观变化前后的数量关系。','追问理由，区分猜对与理解可逆性。'],['斯金纳','操作性条件作用','考察行为后果如何影响后续行为频率。','负强化与惩罚如何区分？'],['洛夫特斯','误导信息效应','考察事后信息如何影响记忆报告。','报告变化能否直接证明原记忆消失？']],
 [['误导信息范式','事件发生后，给不同组不同措辞的提问。','比较随后记忆测验中的错误报告率。','控制原事件、测验间隔和测试问题。'],['守恒任务','将等量的水从相同容器倒入不同形状的容器。','记录数量判断及其理由。','排除重复提问产生的暗示。'],['斯特鲁普任务','操纵词义与墨色是否一致，要求报告墨色。','比较正确反应时和错误率。','检查速度与准确率之间的权衡。']]
]
function focusSpecial(){
 return specialSets[section-1].map(([name,...lines],i)=>panel('<h3>'+name+'</h3><p>'+lines[0]+'</p><details><summary>'+(section===1?'回忆核心观点，再展开':'想一想因变量与控制方法')+'</summary>'+box(lines.slice(1).join('\n'))+'</details>'+btn('用这个范围出题','dr:topic:'+i,'link'))).join('')
}

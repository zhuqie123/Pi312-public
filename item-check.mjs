import {readFileSync} from 'node:fs'
export const specification=readFileSync(new URL('./agent-kit/skills/item-writer/SKILL.md',import.meta.url),'utf8')
const letters='ABCD'
const meaningful=x=>typeof x==='string'&&x.trim().length>=4&&!/^(无|没有|略|同上|不适用|暂无|未知|不确定|待补充|原文直接说了|直接写出|N\/A)[。！.]*$/.test(x.trim())
const stripFence=raw=>String(raw||'').trim().replace(/^```(?:json)?\s*|\s*```$/g,'').trim()

export const AIG_TRACKS={
 major:{
  id:'major',name:'专业课 AIG',
  hint:'基于本地知识库节点、教材讲义或对话，命制强调概念边界、新情境迁移与易混辨析的高质量单选。',
  defaultSub:'general',
  subTracks:[{id:'general',name:'通用专业课单选'}]
 },
 foreign:{
  id:'foreign',name:'英语外刊 AIG',
  hint:'参照往年真题外刊出处（The Economist / The Guardian / The Atlantic / NYT / FT 等）与推理、态度、例证、词义题特征命题；正确项须经同义转述与逻辑推导，严禁原句照抄。',
  defaultSub:'en1',
  subTracks:[
   {id:'en1',name:'英语（一）外刊阅读',sources:'The Economist / The Guardian / The New York Times / The Atlantic / Time / HBR / Nature 评论专栏（社会现象、科技伦理、政策文化评论）'},
   {id:'en2',name:'英语（二）外刊阅读',sources:'The Economist（商业职场）/ Financial Times / The Guardian / MIT Technology Review / Psychology Today / Washington Post（经济消费、职场管理、教育科技）'}
  ],
  styles:[
   {id:'inference',name:'推理引申题',rule:'考查由文本细节、转折或因果关系推导出隐含结论，严禁把原文整句原词照抄作为正确项'},
   {id:'attitude',name:'作者态度/语气题',rule:'考查识别作者克制赞许、审慎质疑、温和批评等真实立场，干扰项用过度极端或相反态度迷惑'},
   {id:'example',name:'例证作用题',rule:'考查某个具体案例/研究在段落中论证的上位论点，干扰项用例子表面细节或张冠李戴迷惑'},
   {id:'meaning',name:'语境词义/句意推断',rule:'考查结合上下文逻辑关系而非字面直译推断短语或句子含义'},
   {id:'main',name:'主旨与观点对比题',rule:'考查归纳段落核心观点或对比双方立场，干扰项用以偏概全或无中生有迷惑'}
  ]
 },
 politics:{
  id:'politics',name:'政治时政 AIG',
  hint:'参照往年政治真题时政与史料出处（《求是》、新华社/人民日报述评、科技与法治案例、重要会议文件）命题；支持单选与多选（4选2–3），重点防“原理正确但与材料无关”陷阱。',
  defaultSub:'mayuan',
  subTracks:[
   {id:'mayuan',name:'马原（科技/社会案例→哲学政经原理）',sources:'科技前沿突破（AI/航天/绿色转型）、生态治理、经济生活现象或历史典故案例'},
   {id:'xinsixiang',name:'毛中特与习思想（时政政策与战略定位）',sources:'《求是》评论、新华社/人民日报权威时政述评、中央经济工作会议/两会/重要全会精神'},
   {id:'shigang',name:'史纲（重要史料与历史转折辨析）',sources:'重要历史文献引文、纪念节点史料与党史重要会议决议对比'},
   {id:'sifa',name:'思法（社会法治案例与道德边界）',sources:'典型司法/社会法治案例、时代楷模事迹与新修法律条文适用情境'}
  ]
 }
}

export function buildTrackDirective({track='major',subTrack='',style='inference',multi=false}={}){
 const lines=[
  '【本轮强制四维质量红线】',
  '1. 题目质量过关：单题只测一个清晰判断，四选项语法平行、长度相近、无答案泄露，严禁捏造真题年份/刊号/文号。',
  '2. 干扰项确定错误且有迷惑性：每项错在具体材料矛盾并指向真实高频误解，绝不凑数。',
  '3. 语言必须清晰易懂：表述自然平实、一眼读懂句意，严禁堆砌生僻词、拗口翻译腔、超长绕口令或双重否定障眼法。',
  '4. 正确答案必须严格由材料得出，且须经过至少一步思考推导（归纳/推理/同义转述/原理映射），严禁原句照搬让考生扫一眼就选对。'
 ]
 if(track==='foreign'){
  const sub=AIG_TRACKS.foreign.subTracks.find(x=>x.id===subTrack)||AIG_TRACKS.foreign.subTracks[0]
  const st=AIG_TRACKS.foreign.styles.find(x=>x.id===style)||AIG_TRACKS.foreign.styles[0]
  lines.push(
   `【英语外刊 AIG 专项规格 · ${sub.name} · ${st.name}】`,
   `- 参考真题出处语域：${sub.sources}（基于给定已核对素材忠实编写，不得假冒具体某年真题）。`,
   `- 必须输出 JSON 字段 "passage"：120–210 词清晰地道的英文阅读短文（若给定材料本身已是英文原文段落，可忠实截取或微调衔接而不篡改事实；若材料为公开摘要，忠实依据该摘要写成外刊风格清晰段落，用词自然易懂不堆生僻词）。`,
   `- 题干(stem)与四个选项(options)使用清晰自然的英文；${st.rule}。`,
   '- 正确项必须通过同义转述 + 隐含逻辑推演得出，严禁照抄 passage 中的连续原句；干扰项覆盖张冠李戴、过度推断、正反混淆、无中生有、以偏概全。',
   '- 复核解析（reason/reasoningChain/trap/evidence）使用直白易懂的中文说明。'
  )
 }else if(track==='politics'){
  const sub=AIG_TRACKS.politics.subTracks.find(x=>x.id===subTrack)||AIG_TRACKS.politics.subTracks[0]
  lines.push(
   `【政治时政 AIG 专项规格 · ${sub.name} · ${multi?'多选题（4选2–3项）':'单选题（4选1项）'}】`,
   `- 参考真题材料出处特征：${sub.sources}（忠实依据给定素材，严禁伪造文件编号或领导人原话）。`,
   '- 可输出 JSON 字段 "passage"（80–180 字清晰平实的中文时政/案例背景材料，忠实于给定参考材料，读起来顺畅好懂），再在 stem 中精准发问。',
   '- 正确项必须由给定材料现象经过思考分析（抽象哲学原理、匹配政策逻辑或提炼深层历史动因）才能推出，不能脱离材料死背套选，也不能直接照抄材料原话。',
   '- 重点构造真题高频迷惑干扰项：如“原理/说法本身正确但与本材料无关”、偷换战略定位（首要任务/根本保证/必然要求等）、阶段/主体错位、绝对化表述。',
   multi
    ? '- 本题为考研政治多选题：key 必须为 2 个或 3 个大写字母按顺序拼接（如 "AC" 或 "BCD"），必须保留 1–2 个确定错误且具强迷惑性的干扰项，每个正确项都必须与给定材料有直接推导链。'
    : '- 本题为考研政治单选题：key 为单个大写字母 A/B/C/D，唯一正确。'
  )
 }
 return lines.join('\n')
}

export function normalizeKey(key,multi=false){
 const s=String(key||'').toUpperCase().replace(/[^ABCD]/g,'')
 if(!multi)return /^[ABCD]$/.test(s)?s:''
 const uniq=[...new Set(s)].sort().join('')
 return uniq.length>=2&&uniq.length<=3?uniq:''
}

const DOUBLE_NEG_RE=/(不是不|非不能不|并非毫不|无不非|不能不否认|不是没有不|not\s+un[a-z]+\s+not\s+to|never\s+fail\s+not\s+to)/i

function isVerbatimCopy(optText,materialText){
 if(!optText||!materialText)return false
 const normZh=s=>String(s).replace(/[^\u4e00-\u9fff0-9]/g,'')
 const oz=normZh(optText),mz=normZh(materialText)
 if(oz.length>=18&&mz.includes(oz))return true
 const normEn=s=>String(s).toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim()
 const oe=normEn(optText),me=normEn(materialText)
 if(oe.split(' ').filter(Boolean).length>=8&&me.includes(oe))return true
 return false
}

export function draftItem(raw,opts={}){
 const multi=!!opts.multi
 const parsed=JSON.parse(stripFence(raw))
 const {stem,options,key,passage=''}=parsed
 const normKey=normalizeKey(key,multi)
 const cleanPassage=typeof passage==='string'?passage.trim():''
 if(!meaningful(stem)||!Array.isArray(options)||options.length!==4||!options.every(x=>typeof x==='string'&&x.trim()&&!/[\r\n]/.test(x))||
  new Set(options.map(x=>x.replace(/[\s，。,.]/g,''))).size!==4||!normKey||/正确答案|答案是|解析[：:]|以上皆|以上均|[✅❌]/.test([stem,...options].join('')))throw Error('题面格式或唯一性检查失败')
 if(DOUBLE_NEG_RE.test([stem,...options].join(' ')))throw Error('题面包含晦涩双重否定，未通过语言易懂性检查')
 if(opts.requirePassage&&cleanPassage.length<60)throw Error('缺少足够清晰的阅读材料段落')
 const matPool=[cleanPassage,...(opts.refs||[]).map(r=>r?.body||'')].join('\n')
 if(matPool.trim()){
  for(const ch of normKey){
   const optTxt=options[letters.indexOf(ch)]
   if(isVerbatimCopy(optTxt,matPool))throw Error('正确选项照搬了材料原句，不符合需经过思考推导得出要求')
  }
 }
 const head=cleanPassage?`【阅读材料】\n${cleanPassage}\n\n${stem.trim()}`:stem.trim()
 return {
  key:normKey,
  multi,
  passage:cleanPassage,
  stem:stem.trim(),
  options:options.map(x=>x.trim()),
  body:[head,...options.map((x,i)=>letters[i]+'. '+x.trim())].join('\n')
 }
}

export function assessItem(draft,raw,count){
 const r=JSON.parse(stripFence(raw))
 const isMulti=!!draft.multi
 const revKey=normalizeKey(r.key,isMulti)
 if(r.pass!==true||!revKey||revKey!==draft.key||r.unique!==true||r.noLeak!==true||!meaningful(r.reason))throw Error('复核未通过')
 if(r.readable!==true)throw Error('语言易懂性未通过复核')
 if(r.groundedInMaterial!==true)throw Error('答案材料依据性未通过复核')
 if(r.requiresReasoning!==true||!meaningful(r.reasoningChain))throw Error('答案未通过思考推导深度复核（疑似一眼照抄）')
 const keySet=new Set(draft.key.split(''))
 if(isMulti&&(keySet.size<2||keySet.size>3))throw Error('多选题答案数量应为 2–3 项')
 const seen=new Set(),lines=[]
 for(const l of letters){
  const x=r.options?.[l]
  if(!Number.isInteger(x?.source)||x.source<1||x.source>count||!meaningful(x.evidence))throw Error('缺少逐项依据')
  const isRight=keySet.has(l)
  if(!isRight){
   if(x.wrong!==true||x.plausible!==true||!meaningful(x.trap)||seen.has(x.trap.trim()))throw Error('干扰项不合格')
   seen.add(x.trap.trim())
  }else if(x.wrong!==false)throw Error('答案冲突')
  lines.push(l+' · '+(isRight?'正确：':x.trap+'。')+' '+x.evidence+' ['+x.source+']')
 }
 return draft.key+' · '+r.reason+'\n推导链：'+r.reasoningChain.trim()+'\n'+lines.join('\n')
}

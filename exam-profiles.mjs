import {UNIVERSAL_RUBRICS,createCourseRegistry} from './course-registry.mjs'

export {UNIVERSAL_RUBRICS}

const makePreset=(id,name,shortName,tagline,mountedCourses,extraSubjects=[])=>({
 id,name,shortName,tagline,mountedCourses,extraSubjects
})

export const EXAM_PRESETS={
 'kaoyan-general':makePreset(
  'kaoyan-general','考研通用（公共课 + 专业课）','考研通用',
  '适配所有统考与自命题考研，自由组合公共课与专业课',
  ['pub-politics','pub-english','pub-math'],['专业课一','专业课二']
 ),
 '408-cs':makePreset(
  '408-cs','408 计算机学科专业基础','408 计算机',
  '数据结构 · 组成原理 · 操作系统 · 计算机网络',
  ['408-cs']
 ),
 '312-psych':makePreset(
  '312-psych','312 心理学专业基础综合','312 心理学',
  '普心 · 发心 · 教心 · 社心 · 实心 · 统计 · 测量（含 3D 脑模型）',
  ['312-psych']
 ),
 '311-edu':makePreset(
  '311-edu','311 教育学专业基础','311 教育学',
  '教原 · 中教史 · 外教史 · 教心 · 教研方法',
  ['311-edu']
 ),
 '306-med':makePreset(
  '306-med','306 临床医学综合能力','306 临床医学',
  '生理 · 生化 · 病理 · 内科 · 外科 · 临床人文',
  ['306-med']
 ),
 'law-master':makePreset(
  'law-master','法律硕士联考','法律硕士',
  '刑法 · 民法 · 法理学 · 宪法学 · 中国法制史',
  ['law-master']
 ),
 'custom':makePreset(
  'custom','自定义考研目标','自定义考研',
  '自由勾选多门课程包，或填写自命题科目与考纲',
  ['pub-politics','pub-english'],['专业课一','专业课二']
 )
}

export const PUBLIC_SUBJECTS=['政治','英语一','英语二','数学一','数学二','数学三']

const MATH_SLOTS={
 math1:{label:'301 数学（一）',short:'数学一',subjects:['数学一'],courseId:'pub-math'},
 math2:{label:'302 数学（二）',short:'数学二',subjects:['数学二'],courseId:'pub-math'},
 math3:{label:'303 数学（三）',short:'数学三',subjects:['数学三'],courseId:'pub-math'},
 '396':{label:'396 经济类综合能力',short:'396 经综',subjects:['396 经济类联考'],courseId:'pub-math'}
}

function normalizeMajorSlot(raw,reg,fallbackLabel){
 if(!raw||raw.mode==='none')return {mode:'none',customName:'',customSubjects:[],label:'无',short:'',subjects:[],courseId:''}
 const mode=String(raw.mode||'custom').trim()
 if(MATH_SLOTS[mode]){
  const m=MATH_SLOTS[mode]
  return {mode,customName:'',customSubjects:[],label:m.label,short:m.short,subjects:[...m.subjects],courseId:m.courseId}
 }
 const pack=mode!=='custom'?reg.get(mode):null
 if(pack){
  const extra=Array.isArray(raw.customSubjects)&&raw.customSubjects.length
   ? [...new Set(raw.customSubjects.map(x=>String(x||'').trim().slice(0,24)).filter(Boolean))]
   : [...pack.subjects]
  return {mode:pack.id,customName:pack.name,customSubjects:extra,label:pack.name,short:pack.shortName,subjects:extra,courseId:pack.id}
 }
 const customName=String(raw.customName||fallbackLabel).trim().slice(0,36)||fallbackLabel
 const customSubjects=Array.isArray(raw.customSubjects)&&raw.customSubjects.length
  ? [...new Set(raw.customSubjects.map(x=>String(x||'').trim().slice(0,24)).filter(Boolean))].slice(0,12)
  : [customName.slice(0,24)]
 return {mode:'custom',customName,customSubjects,label:customName,short:customName.slice(0,10),subjects:customSubjects,courseId:''}
}

export function normalizeExamSlots(input,reg){
 const pMode=input?.politics?.mode==='none'?'none':'101'
 const politics={
  mode:pMode,
  label:pMode==='101'?'101 思想政治理论':'不考政治',
  subjects:pMode==='101'?['政治']:[],
  courseId:pMode==='101'?'pub-politics':''
 }
 const rawF=input?.foreign||{}
 const fMode=['en1','en2','other','none'].includes(rawF.mode)?rawF.mode:'en1'
 const fCustom=String(rawF.customName||'').trim().slice(0,24)
 const foreign=fMode==='en1'
  ? {mode:'en1',customName:'',label:'201 英语（一）',short:'英语一',subjectName:'英语一',subjects:['英语一'],courseId:'pub-english'}
  : fMode==='en2'
  ? {mode:'en2',customName:'',label:'204 英语（二）',short:'英语二',subjectName:'英语二',subjects:['英语二'],courseId:'pub-english'}
  : fMode==='other'
  ? {mode:'other',customName:fCustom||'日语（203）',label:fCustom||'其他语种',short:(fCustom||'外语').slice(0,10),subjectName:fCustom||'其他外语',subjects:[fCustom||'其他外语'],courseId:''}
  : {mode:'none',customName:'',label:'不考外语',short:'',subjectName:'',subjects:[],courseId:''}

 const major1=normalizeMajorSlot(input?.major1,reg,'专业课一')
 const major2=normalizeMajorSlot(input?.major2,reg,'专业课二')
 return {politics,foreign,major1,major2}
}

function inferSlotsFromProfile(mountedPacks,subjects,reg){
 const subjs=subjects||[]
 const hasPol=subjs.some(s=>s.includes('政治'))||mountedPacks.some(c=>c.id==='pub-politics')
 const engSub=subjs.find(s=>s.includes('英语'))
 const hasEngPack=mountedPacks.some(c=>c.id==='pub-english')
 const otherLang=subjs.find(s=>/日语|俄语|法语|德语|外语/.test(s))
 const foreign=engSub
  ? {mode:engSub.includes('二')?'en2':'en1'}
  : hasEngPack
  ? {mode:'en1'}
  : otherLang
  ? {mode:'other',customName:otherLang}
  : {mode:'none'}

 const mathSub=subjs.find(s=>s.includes('数学')&&!s.includes('管综'))
 const majorPacks=mountedPacks.filter(c=>c.category!=='公共课')
 let major1={mode:'none'},major2={mode:'none'}
 if(mathSub){
  const mm=mathSub.includes('二')?'math2':mathSub.includes('三')?'math3':'math1'
  major1={mode:mm}
  if(majorPacks[0])major2={mode:majorPacks[0].id}
  else{
   const rem=subjs.filter(s=>!s.includes('政治')&&!s.includes('英语')&&!s.includes('数学'))
   if(rem.length)major2={mode:'custom',customName:rem[0],customSubjects:rem}
  }
 }else if(majorPacks.length>=2){
  major1={mode:majorPacks[0].id}
  major2={mode:majorPacks[1].id}
 }else if(majorPacks.length===1){
  major1={mode:majorPacks[0].id}
 }else{
  const rem=subjs.filter(s=>!s.includes('政治')&&!s.includes('英语')&&!s.includes('数学')&&!/日语|俄语|法语|德语|外语/.test(s))
  if(rem.length)major1={mode:'custom',customName:rem[0],customSubjects:rem}
 }
 return normalizeExamSlots({politics:{mode:hasPol?'101':'none'},foreign,major1,major2},reg)
}

function buildSubjectPages(slots,mountedPacks){
 const pages=[]
 const majorSlots=[slots.major1,slots.major2].filter(s=>s&&s.mode!=='none')
 if(majorSlots.length){
  const mSubjs=[...new Set(majorSlots.flatMap(s=>s.subjects))]
  const mCourseIds=[...new Set(majorSlots.map(s=>s.courseId).filter(Boolean))]
  const mPacks=mountedPacks.filter(c=>mCourseIds.includes(c.id)||c.category!=='公共课')
  const interactive=[...new Set(mPacks.flatMap(c=>c.interactive||[]))]
  pages.push({
   id:'major',
   title:'专业课',
   shortTitle:majorSlots.map(s=>s.short||s.label).join(' + '),
   subtitle:majorSlots.map(s=>s.label).join(' · '),
   subjects:mSubjs,
   courseIds:mCourseIds,
   interactive,
   slots:majorSlots.map(s=>({mode:s.mode,label:s.label,short:s.short,subjects:s.subjects,courseId:s.courseId}))
  })
 }
 if(slots.foreign&&slots.foreign.mode!=='none'){
  pages.push({
   id:'foreign',
   title:slots.foreign.short||'外语',
   shortTitle:slots.foreign.short||'外语',
   subtitle:slots.foreign.label,
   mode:slots.foreign.mode,
   subjects:[...slots.foreign.subjects],
   courseIds:slots.foreign.courseId?[slots.foreign.courseId]:[]
  })
 }
 if(slots.politics&&slots.politics.mode!=='none'){
  pages.push({
   id:'politics',
   title:'政治',
   shortTitle:'政治',
   subtitle:slots.politics.label,
   subjects:[...slots.politics.subjects],
   courseIds:['pub-politics']
  })
 }
 return pages
}

function deriveFromSlots(slots,reg){
 const mountedIds=[]
 for(const s of [slots.politics,slots.foreign,slots.major1,slots.major2]){
  if(s?.courseId&&!mountedIds.includes(s.courseId))mountedIds.push(s.courseId)
 }
 const subjects=[...new Set([
  ...slots.major1.subjects,
  ...slots.major2.subjects,
  ...slots.foreign.subjects,
  ...slots.politics.subjects
 ])].slice(0,24)
 const parts=[]
 if(slots.major1.mode!=='none')parts.push(slots.major1.short||slots.major1.label)
 if(slots.major2.mode!=='none')parts.push(slots.major2.short||slots.major2.label)
 if(slots.foreign.mode!=='none')parts.push(slots.foreign.short||slots.foreign.label)
 if(slots.politics.mode!=='none')parts.push('政治')
 const examName=parts.length?('考研 · '+parts.join(' + ')):'考研自定义组合'
 const shortName=slots.major2.mode!=='none'&&slots.major1.mode!=='none'
  ? `${slots.major1.short}+${slots.major2.short}`.slice(0,16)
  : (parts[0]||'考研').slice(0,16)
 return {mountedIds,subjects,examName,shortName}
}

function inferPublicPacksFromSubjects(subjects){
 const out=[]
 if(subjects.some(s=>s.includes('政治')))out.push('pub-politics')
 if(subjects.some(s=>s.includes('英语')))out.push('pub-english')
 if(subjects.some(s=>s.includes('数学')&&!s.includes('管综')))out.push('pub-math')
 return out
}

function buildOutlineForProfile(registry,mountedPacks,subjects,customOutline){
 if(Array.isArray(customOutline)&&customOutline.length)return customOutline
 const byName=new Map()
 // Prioritize outlines from mounted packs first, then fallback to full registry
 for(const c of mountedPacks)for(const o of (c.outline||[]))if(!byName.has(o.name))byName.set(o.name,o)
 for(const c of registry.listAll())for(const o of (c.outline||[]))if(!byName.has(o.name))byName.set(o.name,o)
 const eng=byName.get('英语'),math=byName.get('数学')
 if(eng){byName.set('英语一',{...eng,name:'英语一'});byName.set('英语二',{...eng,name:'英语二'})}
 if(math){byName.set('数学一',{...math,name:'数学一'});byName.set('数学二',{...math,name:'数学二'});byName.set('数学三',{...math,name:'数学三'})}
 return subjects.map(sub=>{
  if(byName.has(sub))return byName.get(sub)
  return {
   name:sub,
   chapters:[
    {name:'核心概念与易混辨析',page:1,sections:['基础定义','易混概念边界']},
    {name:'核心理论与方法应用',page:1,sections:['经典模型','综合应用']},
    {name:'真题专题与主观题突破',page:1,sections:['高频考点','采分点答题']}
   ]
  }
 })
}

function mergePackMeta(packs){
 const interactive=[...new Set(packs.flatMap(c=>c.interactive||[]))]
 const includePsychDemo=packs.some(c=>!!c.includePsychDemo)
 const rubrics={}
 for(const c of packs)Object.assign(rubrics,c.rubrics||{})
 return {
  interactive,
  includePsychDemo,
  rubrics:Object.keys(rubrics).length?rubrics:UNIVERSAL_RUBRICS
 }
}

function defaultNameForPacks(packs){
 if(!packs.length)return {examName:'自定义考研目标',shortName:'自定义考研'}
 if(packs.length===1)return {examName:packs[0].name,shortName:packs[0].shortName||packs[0].name.slice(0,10)}
 const major=packs.filter(c=>c.category!=='公共课')
 const pub=packs.filter(c=>c.category==='公共课')
 if(major.length===1&&pub.length){
  const pubStr=pub.map(c=>c.shortName).join('/')
  return {examName:`${major[0].name} + ${pubStr}`,shortName:`${major[0].shortName}+${pub.length}公共`}
 }
 const names=packs.slice(0,3).map(c=>c.shortName).join(' + ')+(packs.length>3?` 等${packs.length}套`:'')
 return {examName:`考研联考组合 · ${names}`,shortName:`${packs[0].shortName}等${packs.length}科包`}
}

export function createExamProfiles({db,all,run,date,registry=null}){
 const reg=registry||createCourseRegistry()
 db.exec(`CREATE TABLE IF NOT EXISTS exam_profile(
  id INTEGER PRIMARY KEY CHECK(id=1),
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL
 )`)

 const subjectsForPreset=presetObj=>{
  const packs=(presetObj.mountedCourses||[]).map(id=>reg.get(id)).filter(Boolean)
  return [...new Set([...packs.flatMap(c=>c.subjects),...(presetObj.extraSubjects||[])])]
 }

 const defaultForExisting=()=>{
  const hasPsychData=
   (all("select name from sqlite_master where type='table' and name='exam_questions'").length&&
    all("select count(*) as n from exam_questions where subject like '%心理%'")[0]?.n>0)||
   (all("select name from sqlite_master where type='table' and name='records'").length&&
    all("select count(*) as n from records where kind='card' and data like '%心理%'")[0]?.n>0)
  const p312=reg.get('312-psych')
  return {
   preset:'312-psych',
   mountedCourses:['312-psych'],
   configured:!!hasPsychData,
   examName:hasPsychData?p312.name:'全国硕士研究生招生考试',
   shortName:hasPsychData?p312.shortName:'考研学习',
   subjects:[...p312.subjects],
   interactive:[...p312.interactive],
   includePsychDemo:true,
   rubrics:p312.rubrics
  }
 }

 function resolvePacks(ids){
  const seen=new Set(),out=[]
  for(const rawId of (ids||[])){
   const c=reg.get(rawId)
   if(c&&!seen.has(c.id)){seen.add(c.id);out.push(c)}
  }
  return out.slice(0,12)
 }

 function get(){
  const row=all('select body,updated_at from exam_profile where id=1')[0]
  const raw=row?JSON.parse(row.body):defaultForExisting()
  const presetObj=EXAM_PRESETS[raw.preset]||EXAM_PRESETS['kaoyan-general']
  const mountedIds=Array.isArray(raw.mountedCourses)
   ? raw.mountedCourses
   : [...new Set([...(presetObj.mountedCourses||[]),...inferPublicPacksFromSubjects(raw.subjects||[])])]
  const mountedPacks=resolvePacks(mountedIds)
  const packMeta=mergePackMeta(mountedPacks)
  const subjects=Array.isArray(raw.subjects)&&raw.subjects.length
   ? raw.subjects
   : (mountedPacks.length?[...new Set(mountedPacks.flatMap(c=>c.subjects))]:subjectsForPreset(presetObj))
  const rubrics=raw.rubrics&&Object.keys(raw.rubrics).length?raw.rubrics:packMeta.rubrics
  const interactive=Array.isArray(raw.interactive)?raw.interactive:packMeta.interactive
  const outline=buildOutlineForProfile(reg,mountedPacks,subjects,raw.customOutline)
  const examSlots=raw.examSlots
   ? normalizeExamSlots(raw.examSlots,reg)
   : inferSlotsFromProfile(mountedPacks,subjects,reg)
  const subjectPages=buildSubjectPages(examSlots,mountedPacks)
  const mountedPackDetails=mountedPacks.map(c=>({
   id:c.id,code:c.code,name:c.name,shortName:c.shortName,category:c.category,
   subjects:c.subjects,interactive:c.interactive||[],strategy:c.strategy||'',
   confusables:c.confusables||[],rubrics:c.rubrics||{}
  }))
  return {
   preset:raw.preset||'kaoyan-general',
   mountedCourses:mountedPacks.map(c=>c.id),
   mountedPackDetails,
   examSlots,
   subjectPages,
   slotsConfirmed:!!raw.slotsConfirmed,
   configured:row?true:!!raw.configured,
   examName:raw.examName||presetObj.name,
   shortName:raw.shortName||presetObj.shortName,
   subjects,
   interactive,
   includePsychDemo:raw.includePsychDemo??packMeta.includePsychDemo??false,
   rubrics,
   outline,
   updatedAt:row?.updated_at||''
  }
 }

 function save(input={}){
  const cur=get()
  const hasExamSlots=!!(input.examSlots&&typeof input.examSlots==='object')
  const normalizedSlots=hasExamSlots?normalizeExamSlots(input.examSlots,reg):null
  const slotDerived=normalizedSlots?deriveFromSlots(normalizedSlots,reg):null

  const hasExplicitMounted=Array.isArray(input.mountedCourses)
  const presetId=EXAM_PRESETS[input.preset]?input.preset:((hasExamSlots||hasExplicitMounted)&&!input.preset?'custom':cur.preset)
  const base=EXAM_PRESETS[presetId]||EXAM_PRESETS['kaoyan-general']
  const switchingPreset=!!input.preset&&input.preset!==cur.preset

  let mountedIds
  if(hasExplicitMounted){
   mountedIds=resolvePacks(input.mountedCourses).map(c=>c.id)
  }else if(slotDerived){
   mountedIds=resolvePacks(slotDerived.mountedIds).map(c=>c.id)
  }else if(switchingPreset){
   const baseIds=[...(base.mountedCourses||[])]
   if(Array.isArray(input.subjects))baseIds.push(...inferPublicPacksFromSubjects(input.subjects))
   mountedIds=resolvePacks(baseIds).map(c=>c.id)
  }else{
   const curIds=[...(cur.mountedCourses||[])]
   if(Array.isArray(input.subjects))curIds.push(...inferPublicPacksFromSubjects(input.subjects))
   mountedIds=resolvePacks(curIds).map(c=>c.id)
  }
  const mountedPacks=resolvePacks(mountedIds)
  const packMeta=mergePackMeta(mountedPacks)

  let subjects
  if(Array.isArray(input.subjects)&&input.subjects.length){
   subjects=[...new Set(input.subjects.map(x=>String(x||'').trim().slice(0,24)).filter(Boolean))].slice(0,24)
  }else if(slotDerived&&slotDerived.subjects.length){
   subjects=slotDerived.subjects
  }else if(hasExplicitMounted){
   subjects=[...new Set(mountedPacks.flatMap(c=>c.subjects))].slice(0,24)
  }else if(switchingPreset){
   subjects=subjectsForPreset(base)
  }else{
   subjects=cur.subjects
  }
  if(!subjects.length)subjects=subjectsForPreset(base)

  const autoNames=slotDerived
   ? {examName:slotDerived.examName,shortName:slotDerived.shortName}
   : hasExplicitMounted
   ? defaultNameForPacks(mountedPacks)
   : {examName:base.name,shortName:base.shortName}
  const examName=String(input.examName||(hasExamSlots||hasExplicitMounted||switchingPreset?autoNames.examName:cur.examName)||autoNames.examName).trim().slice(0,48)
  const shortName=String(input.shortName||(hasExamSlots||hasExplicitMounted||switchingPreset?autoNames.shortName:examName.slice(0,12))).trim().slice(0,18)
  const interactive=Array.isArray(input.interactive)
   ? input.interactive
   : (hasExamSlots||hasExplicitMounted||switchingPreset?packMeta.interactive:cur.interactive)
  const includePsychDemo=typeof input.includePsychDemo==='boolean'
   ? input.includePsychDemo
   : (hasExamSlots||hasExplicitMounted||switchingPreset?packMeta.includePsychDemo:cur.includePsychDemo)
  const rubrics=input.rubrics&&typeof input.rubrics==='object'&&Object.keys(input.rubrics).length
   ? input.rubrics
   : (hasExamSlots||hasExplicitMounted||switchingPreset?packMeta.rubrics:cur.rubrics)

  const finalSlots=normalizedSlots||inferSlotsFromProfile(mountedPacks,subjects,reg)
  const body={
   preset:presetId,mountedCourses:mountedIds,examSlots:finalSlots,
   slotsConfirmed:hasExamSlots?true:(input.slotsConfirmed??cur.slotsConfirmed??true),
   configured:true,examName,shortName,subjects,interactive,includePsychDemo,rubrics
  }
  run('insert or replace into exam_profile(id,body,updated_at) values(1,?,?)',JSON.stringify(body),date())
  return get()
 }

 function listPresets(){
  return Object.values(EXAM_PRESETS).map(p=>{
   const packs=resolvePacks(p.mountedCourses)
   return {
    id:p.id,name:p.name,shortName:p.shortName,tagline:p.tagline,
    mountedCourses:packs.map(c=>c.id),
    subjects:subjectsForPreset(p),
    interactive:mergePackMeta(packs).interactive
   }
  })
 }

 function listCoursePacks(){
  return reg.listAll().map(c=>({
   id:c.id,code:c.code,name:c.name,shortName:c.shortName,category:c.category,
   tagline:c.tagline,subjects:c.subjects,interactive:c.interactive||[],source:c.source,
   chapterCount:(c.outline||[]).reduce((a,s)=>a+(s.chapters?.length||0),0),
   rubricCount:Object.keys(c.rubrics||{}).length,
   confusableCount:(c.confusables||[]).length
  }))
 }

 return {get,save,listPresets,listCoursePacks,registry:reg}
}

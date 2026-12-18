import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Clean opt-in module presets buried per subject page — AI may suggest them, USER decides whether to build/enable them!
export const SUBJECT_MODULE_PRESETS={
 major:[
  {id:'confusables',name:'易混概念对照区',desc:'集中展示由研pi 或你整理的高频易混分界线（默认留空，按需沉淀）'},
  {id:'rubrics',name:'主观题评分框架',desc:'呈现本专业课各类主观题的分值结构与采分点参考'},
  {id:'brain3d',name:'3D 脑区模型',desc:'交互式 3D 脑解剖模型与脑区定位自测（适合心理/医学等含神经解剖科目）',interactive:'brain'},
  {id:'mixed_design',name:'实验与混合设计图解',desc:'2×2 混合设计交互作用图解、实验范式与跨科对照（适合心理/社科研究方法）',interactive:'psych'},
  {id:'stats_calc',name:'统计选型与本地计算器',desc:'统计检验方法选型与 z / 正态概率 / t / d′ 本地精确计算',interactive:'stats'}
 ],
 foreign:[
  {id:'sentence_lab',name:'长难句拆解区',desc:'粘贴卡壳的阅读或翻译原句，请研pi 拆主干、标从句并辨熟词僻义'},
  {id:'writing_clinic',name:'写作与翻译练习区',desc:'粘贴作文或译文草稿，请研pi 按对应语种标准模拟点评与升格'},
  {id:'reading_notes',name:'阅读题型与错因复盘',desc:'记录个人阅读高频失分题型，请研pi 归纳定位与排除规律'}
 ],
 politics:[
  {id:'timeline',name:'史纲与会议脉络区',desc:'按时间轴梳理重要会议、历史事件与政策演变，按需联动研pi 查漏'},
  {id:'analysis_pad',name:'分析题练习与核验区',desc:'粘贴材料与个人作答，请研pi 按政治采分点核验原理与材料结合度'},
  {id:'current_affairs',name:'年度时政热点摘录',desc:'结合研pi 联网检索整理年度重大会议与时政热点考点'}
 ]
}

const VALID_PAGES=new Set(['major','foreign','politics'])

export function createCourseBriefs({dir='',date=()=>new Date().toISOString().slice(0,10)}={}){
 const briefDir=dir?join(dir,'agent','course-briefs'):''
 if(briefDir)mkdirSync(briefDir,{recursive:true,mode:0o700})

 const pathOf=pageId=>briefDir?join(briefDir,pageId+'.json'):''
 const presetIds=pageId=>new Set((SUBJECT_MODULE_PRESETS[pageId]||[]).map(m=>m.id))

 function emptyBrief(pageId){
  return {
   pageId,
   courseTitle:'',
   summary:'',
   examFormat:'',
   questionTypes:[],
   textbooks:[],
   pastPaperNotes:'',
   prepAdvice:'',
   suggestedModules:[],
   enabledModules:[],
   customItems:[],
   sources:[],
   updatedAt:''
  }
 }

 function get(pageId){
  const pid=VALID_PAGES.has(pageId)?pageId:'major'
  const p=pathOf(pid)
  if(p&&existsSync(p)){
   try{
    const parsed=JSON.parse(readFileSync(p,'utf8'))
    return {...emptyBrief(pid),...parsed,pageId:pid}
   }catch{}
  }
  return emptyBrief(pid)
 }

 function getAll(){
  return {
   major:get('major'),
   foreign:get('foreign'),
   politics:get('politics')
  }
 }

 function save(pageId,input={}){
  const pid=VALID_PAGES.has(pageId)?pageId:'major'
  const cur=get(pid)
  const allowed=presetIds(pid)
  const cleanStr=(v,max=400)=>typeof v==='string'?v.trim().slice(0,max):''

  const next={
   ...cur,
   pageId:pid,
   courseTitle:input.courseTitle!==undefined?cleanStr(input.courseTitle,80):cur.courseTitle,
   summary:input.summary!==undefined?cleanStr(input.summary,360):cur.summary,
   examFormat:input.examFormat!==undefined?cleanStr(input.examFormat,240):cur.examFormat,
   questionTypes:Array.isArray(input.questionTypes)
    ? input.questionTypes.slice(0,12).map(q=>({
       type:cleanStr(q?.type,36),
       count:cleanStr(q?.count,24),
       score:cleanStr(q?.score,24),
       note:cleanStr(q?.note,120)
      })).filter(q=>q.type)
    : cur.questionTypes,
   textbooks:Array.isArray(input.textbooks)
    ? input.textbooks.slice(0,12).map(t=>({
       name:cleanStr(t?.name,64),
       role:cleanStr(t?.role||'参考资料',20),
       note:cleanStr(t?.note,140)
      })).filter(t=>t.name)
    : cur.textbooks,
   pastPaperNotes:input.pastPaperNotes!==undefined?cleanStr(input.pastPaperNotes,480):cur.pastPaperNotes,
   prepAdvice:input.prepAdvice!==undefined?cleanStr(input.prepAdvice,480):cur.prepAdvice,
   suggestedModules:Array.isArray(input.suggestedModules)
    ? input.suggestedModules.slice(0,6).map(m=>({
       id:String(m?.id||'').trim(),
       reason:cleanStr(m?.reason,140)
      })).filter(m=>allowed.has(m.id))
    : cur.suggestedModules,
   // NEVER auto-enable modules unless explicitly requested in input.enabledModules
   enabledModules:Array.isArray(input.enabledModules)
    ? [...new Set(input.enabledModules.map(x=>String(x||'').trim()).filter(x=>allowed.has(x)))]
    : cur.enabledModules,
   customItems:Array.isArray(input.customItems)
    ? input.customItems.slice(0,20).map(x=>({
       title:cleanStr(x?.title,64),
       detail:cleanStr(x?.detail,240)
      })).filter(x=>x.title)
    : cur.customItems,
   sources:Array.isArray(input.sources)
    ? input.sources.slice(0,8).map(s=>({
       title:cleanStr(s?.title,100),
       url:cleanStr(s?.url,240)
      })).filter(s=>s.title&&/^https?:\/\//i.test(s.url))
    : cur.sources,
   updatedAt:date()
  }

  const p=pathOf(pid)
  if(p)writeFileSync(p,JSON.stringify(next,null,2)+'\n','utf8')
  return next
 }

 function toggleModule(pageId,moduleId,enable){
  const pid=VALID_PAGES.has(pageId)?pageId:'major'
  const allowed=presetIds(pid)
  if(!allowed.has(moduleId))throw Error('该科目页不支持模块预设「'+moduleId+'」')
  const cur=get(pid)
  const set=new Set(cur.enabledModules||[])
  const nextVal=typeof enable==='boolean'?enable:!set.has(moduleId)
  if(nextVal)set.add(moduleId);else set.delete(moduleId)
  return save(pid,{enabledModules:[...set]})
 }

 function clearBrief(pageId){
  const pid=VALID_PAGES.has(pageId)?pageId:'major'
  const cur=get(pid)
  return save(pid,{
   courseTitle:'',summary:'',examFormat:'',questionTypes:[],textbooks:[],
   pastPaperNotes:'',prepAdvice:'',suggestedModules:[],customItems:[],sources:[],
   enabledModules:cur.enabledModules
  })
 }

 return {get,getAll,save,toggleModule,clearBrief,presets:SUBJECT_MODULE_PRESETS}
}

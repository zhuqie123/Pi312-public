import {parseSections,patchMarkdownSection} from './vault-sync.mjs'
const SUBJ_ALIASES={
 普通心理学:['普通心理学','普心','心理学导论'],
 发展心理学:['发展心理学','发心'],
 教育心理学:['教育心理学','教心'],
 社会心理学:['社会心理学','社心'],
 实验心理学:['实验心理学','实心'],
 心理统计学:['心理统计学','心理统计','统计学'],
 心理测量学:['心理测量学','心理测量','测量学'],
 数据结构:['数据结构','链表','二叉树'],
 计算机组成原理:['计算机组成原理','组成原理','组原'],
 操作系统:['操作系统','OS'],
 计算机网络:['计算机网络','计网'],
 政治:['政治','马原','毛中特','史纲','思法'],
 英语:['英语','英语一','英语二','考研英语'],
 英语一:['英语一','考研英语'],
 英语二:['英语二','考研英语'],
 数学:['数学','高等数学','高数','线性代数','线代','概率论'],
 数学一:['数学一','高等数学','线性代数','概率论'],
 数学二:['数学二','高等数学','线性代数'],
 数学三:['数学三','微积分','线性代数','概率论'],
 刑法学:['刑法学','刑法'],
 民法学:['民法学','民法'],
 法理学:['法理学','法理'],
 中国宪法学:['中国宪法学','宪法学','宪法'],
 中国法制史:['中国法制史','法制史']
}

const EXAM_NAME_RE=/真题|模考|押题|试题|试卷|题本|题解|评分标准|模拟卷|答案解析|真题解析|模拟题/
const SUPP_NAME_RE=/速背|口诀|背诵|易混|错题|笔记|补充|冲刺|专题|汇总|高频|300题|必背|总结/
const BACKBONE_TEXTBOOK_RE=/教材|讲义|全科|整体|强化|精讲|核心教程|大纲解析|指南|统编|系统|完整|基础班|复习全书|核心考点|全书/
const BACKBONE_MAP_RE=/思维导图|导图|大纲|框架|目录|体系/
const SKIP_HEADING_RE=/口诀|下列|以下|哪项|正确|错误|答案|解析|选择|属于|不是|什么|为什么|如何|？|\?/

const cleanTitle=s=>String(s||'')
 .replace(/^[\s#*•·—–\-:：]+|[\s:：;；，,。.]+$/g,'')
 .replace(/\s+/g,' ')
 .replace(/[（(]\s*\d+\s*[）)]$/,'')
 .trim()

const normKey=s=>String(s||'')
 .toLowerCase()
 .replace(/^第[一二三四五六七八九十百0-9]+[章节]\s*/,'')
 .replace(/^([一二三四五六七八九十]+、|[0-9]+(\.[0-9]+)*[、.\s]*|（[一二三四五六七八九十0-9]+）)/,'')
 .replace(/[\s·・:：\-—–()（）【】[\]《》,，.。、]+/g,'')
 .trim()

export function extractSourceHierarchy(rows){
 const rawText=(rows||[]).map(r=>String(r.body||'')).join('\n')
 const lines=rawText.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)

 const explicitChaps=lines.filter(l=>/^第[一二三四五六七八九十百0-9]{1,3}章[\s·:：、]*.{1,34}$/.test(l)&&!/[。？！?]/.test(l))
 const mdH1=lines.filter(l=>/^#\s+.{2,40}$/.test(l))
 const useExplicitChap=explicitChaps.length>=2
 const useMdH1=!useExplicitChap&&mdH1.length>=2

 const chapters=[]
 let curChap=null,curNode=null
 const ensureChap=name=>{
  const cn=cleanTitle(name).slice(0,36)
  if(!cn)return null
  let found=chapters.find(c=>c.name===cn)
  if(!found){found={name:cn,nodes:[],intro:[]};chapters.push(found)}
  curChap=found;curNode=null
  return found
 }
 const ensureNode=name=>{
  const nn=cleanTitle(name).slice(0,34)
  if(!nn||nn.length<2||SKIP_HEADING_RE.test(nn))return null
  if(!curChap)ensureChap('核心架构')
  let found=curChap.nodes.find(n=>normKey(n.name)===normKey(nn))
  if(!found){found={name:nn,bullets:[],body:[]};curChap.nodes.push(found)}
  curNode=found
  return found
 }

 for(const line of lines){
  if(line.length>120){
   if(curNode&&curNode.body.join('').length<900)curNode.body.push(line.slice(0,260))
   else if(curChap&&curChap.intro.join('').length<400)curChap.intro.push(line.slice(0,220))
   continue
  }

  let m
  // Level 1: Chapters (大标题)
  if(useExplicitChap&&(m=line.match(/^(第[一二三四五六七八九十百0-9]{1,3}章[\s·:：、]*.{1,32})$/))&&!/[。？！?]/.test(line)){
   ensureChap(m[1]);continue
  }
  if(useMdH1&&(m=line.match(/^#\s+(.{2,38})$/))){
   ensureChap(m[1]);continue
  }
  if(!useExplicitChap&&!useMdH1&&(m=line.match(/^([一二三四五六七八九十]{1,2})、\s*(.{2,28})$/))&&!/[。？！?]/.test(line)&&!SKIP_HEADING_RE.test(m[2])){
   ensureChap(m[1]+'、'+m[2]);continue
  }
  if(!useExplicitChap&&(m=line.match(/^(第[一二三四五六七八九十百0-9]{1,3}章[\s·:：、]*.{1,32})$/))&&!/[。？！?]/.test(line)){
   ensureChap(m[1]);continue
  }

  // Level 2: Section / Node headings (小标题)
  if((m=line.match(/^(?:第[一二三四五六七八九十百0-9]{1,3}节[\s·:：、]*)(.{2,30})$/))&&!/[。？！?]/.test(line)){
   ensureNode(m[1]);continue
  }
  if((m=line.match(/^##\s+(.{2,36})$/))){
   ensureNode(m[1]);continue
  }
  if((m=line.match(/^[0-9]{1,2}\.[0-9]{1,2}[\s.、]*(.{2,30})$/))&&!/[。？！?]/.test(line)){
   ensureNode(m[1]);continue
  }
  if(useExplicitChap&&(m=line.match(/^[一二三四五六七八九十]{1,2}、\s*(.{2,28})$/))&&!/[。？！?]/.test(line)){
   ensureNode(m[1]);continue
  }
  if((m=line.match(/^（[一二三四五六七八九十]{1,2}）\s*(.{2,28})$/))&&!/[。？！?]/.test(line)){
   ensureNode(m[1]);continue
  }
  if((m=line.match(/^[0-9]{1,2}[、.]\s*([^0-9\s].{1,24})$/))&&!/[。？！?：:]/.test(m[1])&&!SKIP_HEADING_RE.test(m[1])){
   ensureNode(m[1]);continue
  }

  // Level 3: Sub-bullets or body prose
  if((m=line.match(/^(?:[①②③④⑤⑥⑦⑧⑨⑩]|###\s+|[-*•]\s+)(.{2,64})$/))){
   if(curNode&&curNode.bullets.length<12)curNode.bullets.push(cleanTitle(m[1]))
   else if(curChap&&curChap.intro.length<8)curChap.intro.push(cleanTitle(m[1]))
   continue
  }
  if(curNode&&curNode.body.join('').length<900)curNode.body.push(line)
  else if(curChap&&curChap.intro.join('').length<400)curChap.intro.push(line)
 }

 const cleaned=chapters.filter(c=>c.nodes.length>0||c.intro.length>0).map(c=>({
  name:c.name,
  intro:c.intro.join('\n').slice(0,320),
  nodes:c.nodes.map(n=>({
   name:n.name,
   bullets:n.bullets.slice(0,10),
   snippet:[...n.bullets.slice(0,6).map(b=>'- '+b),...n.body.slice(0,4)].join('\n').slice(0,600)
  }))
 }))
 return {
  style:useExplicitChap?'第X章体系':useMdH1?'Markdown层级':'一二三条目体系',
  chapters:cleaned,
  chapterCount:cleaned.length,
  nodeCount:cleaned.reduce((a,c)=>a+c.nodes.length,0)
 }
}

function detectSubjects(name,rows,activeSubjects,outline=[]){
 const isMultiPack=/全七科|全科|综合|全套|联考/.test(name)
 const sample=(isMultiPack?rows:rows.slice(0,12)).map(r=>r.body||'').join('\n')
 const outlineBySubj=new Map((outline||[]).map(o=>[o.name,o]))
 const hits=[]
 for(const sub of (activeSubjects||[])){
  const aliases=SUBJ_ALIASES[sub]||[sub,sub.replace(/心理学|学科|综合|基础|原理/g,'').trim()].filter(x=>x.length>=2)
  const inName=aliases.some(a=>name.includes(a))
  let bodyHits=0
  for(const a of aliases){
   const m=sample.match(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))
   if(m)bodyHits+=m.length*2
  }
  // Also match chapter/section keywords from examProfile.outline so sub-topic files like "记忆与神经补充.md" auto-detect their discipline!
  const subOut=outlineBySubj.get(sub)
  let outlineHits=0
  if(subOut){
   const kws=new Set()
   for(const ch of (subOut.chapters||[])){
    const cn=String(ch.name||'').replace(/^第[一二三四五六七八九十百0-9]+章\s*|心理学|概述|的基本/g,'').trim()
    for(const part of cn.split(/[与和及、/·\s]+/))if(part.length>=2)kws.add(part)
    for(const sec of (ch.sections||[]))for(const part of String(sec).split(/[与和及、/·\s]+/))if(part.length>=2)kws.add(part)
   }
   for(const kw of kws){
    if(name.includes(kw))outlineHits+=3
    else if(sample.includes(kw))outlineHits+=1
   }
  }
  const score=(inName?100:0)+bodyHits+Math.min(30,outlineHits*2)
  if(inName||bodyHits>=2||outlineHits>=2||(isMultiPack&&bodyHits>=1))hits.push({subject:sub,score})
 }
 hits.sort((a,b)=>b.score-a.score)
 if(!hits.length)return []
 if(hits[0].score>=100&&!isMultiPack)return [hits[0].subject]
 if(!isMultiPack&&hits[0].score>=hits[1]?.score*1.6)return [hits[0].subject]
 return hits.slice(0,12).map(h=>h.subject)
}

export function classifySource({name,rows,activeSubjects,outline=[]}){
 const chars=rows.reduce((a,r)=>a+String(r.body||'').length,0)
 const sample=rows.slice(0,8).map(r=>r.body||'').join('\n')
 const hier=extractSourceHierarchy(rows)
 const matchedSubjects=detectSubjects(name,rows,activeSubjects,outline)

 const mcqChoices=(sample.match(/(?:^|\n|\s)[ABCD][.、．]\s*\S/g)||[]).length
 const isExam=EXAM_NAME_RE.test(name)||mcqChoices>=8
 const isSuppHint=SUPP_NAME_RE.test(name)
 const isTextbookHint=BACKBONE_TEXTBOOK_RE.test(name)
 const isMapHint=BACKBONE_MAP_RE.test(name)

 const avgNodeChars=hier.nodeCount?Math.round(chars/Math.max(1,hier.nodeCount)):0
 let role='supplement',backboneScore=0,reason=''

 if(isExam){
  role='exam_paper'
  backboneScore=0
  reason='真题/模考或评分标准，适合入题库并建立题目双链，不作为大架构主干'
 }else{
  let sc=0
  if(isTextbookHint)sc+=28
  else if(isMapHint)sc+=16
  else sc+=10
  sc+=Math.min(26,hier.chapterCount*4)
  sc+=Math.min(20,Math.round(hier.nodeCount*1.0))
  sc+=avgNodeChars>=180?18:avgNodeChars>=70?11:5
  sc+=Math.min(10,Math.round(chars/4000))
  if(isSuppHint)sc-=26
  if(hier.chapterCount<=1&&hier.nodeCount<5)sc-=18
  backboneScore=Math.max(5,Math.min(100,sc))

  if(!isSuppHint&&(hier.chapterCount>=2||hier.nodeCount>=6||isTextbookHint||isMapHint)){
   role='backbone'
   const traits=[]
   if(isTextbookHint)traits.push('系统讲义/教材形态')
   else if(isMapHint)traits.push('完整章节导图结构')
   if(hier.chapterCount)traits.push(`覆盖 ${hier.chapterCount} 章`)
   if(hier.nodeCount)traits.push(`${hier.nodeCount} 个小标题节点`)
   if(avgNodeChars>=180)traits.push('概念阐释较详尽')
   reason='适合做大架构主干（'+traits.join(' · ')+'）'
  }else{
   role='supplement'
   reason=isSuppHint
    ? '速背/专题/补充形态，适合增量写入已有架构节点或局部补充考点'
    : '覆盖范围较聚焦，适合作为已有主干架构的细分补充资料'
  }
 }

 return {
  name,
  segments:rows.length,
  chars,
  role,
  roleLabel:role==='backbone'?'主干大架构候选':role==='exam_paper'?'真题/模考双链源':'细分/专题补充',
  backboneScore,
  reason,
  subjects:matchedSubjects,
  hierarchyStyle:hier.style,
  chapterCount:hier.chapterCount,
  nodeCount:hier.nodeCount,
  chapterPreview:hier.chapters.slice(0,8).map(c=>c.name+(c.nodes.length?`（${c.nodes.length}节）`:''))
 }
}

function vaultSubjectsFor(examProfile,vault=''){
 if(!vault)return examProfile?.subjects||[]
 const page=(examProfile?.subjectPages||[]).find(p=>p.id===vault)
 if(page?.subjects?.length)return page.subjects
 const all=examProfile?.subjects||[]
 if(vault==='politics')return all.filter(s=>s.includes('政治'))
 if(vault==='foreign')return all.filter(s=>/英语|日语|俄语|法语|德语|外语/.test(s))
 return all.filter(s=>!s.includes('政治')&&!/英语|日语|俄语|法语|德语|外语/.test(s))
}

export function analyzeUploadedSources({all,examProfile,vault='',subject='',sourceName=''}){
 const activeSubjects=examProfile?.subjects||[]
 const vaultSubjs=vault?vaultSubjectsFor(examProfile,vault):null
 const outline=examProfile?.outline||[]
 const names=all('select name from sources group by name order by min(id)').map(r=>r.name).filter(n=>!/^内置示范/.test(n))

 if(sourceName){
  const exact=names.find(n=>n===sourceName)||names.find(n=>n.includes(sourceName))
  if(!exact)throw Error('未找到已上传资料「'+sourceName+'」')
  const rows=all('select id,loc,body from sources where name=? order by id asc',exact)
  const meta=classifySource({name:exact,rows,activeSubjects,outline})
  const hier=extractSourceHierarchy(rows)
  return {
   source:meta,
   chapters:hier.chapters.slice(0,20).map(c=>({
    name:c.name,
    intro:c.intro.slice(0,180),
    nodes:c.nodes.slice(0,16).map(n=>({name:n.name,bullets:n.bullets.slice(0,6),preview:n.snippet.slice(0,160)}))
   }))
  }
 }

 const items=[]
 for(const name of names){
  const rows=all('select id,loc,body from sources where name=? order by id asc',name)
  const info=classifySource({name,rows,activeSubjects,outline})
  if(subject&&!info.subjects.includes(subject)&&!name.includes(subject))continue
  if(vaultSubjs&&!subject){
   const hitVault=vaultSubjs.some(vs=>info.subjects.includes(vs)||name.includes(vs))
   if(!hitVault)continue
  }
  items.push(info)
 }

 // Recommend the #1 best backbone per subject
 const bySubject={}
 const scopeSubjs=subject?[subject]:vaultSubjs?[...vaultSubjs]:[...new Set([...activeSubjects,...items.flatMap(x=>x.subjects)])]
 for(const sub of scopeSubjs){
  const cands=items.filter(x=>x.role!=='exam_paper'&&(x.subjects.includes(sub)||x.name.includes(sub)))
   .sort((a,b)=>(Number(b.role==='backbone')-Number(a.role==='backbone'))||(b.backboneScore-a.backboneScore))
  if(!cands.length)continue
  const best=cands[0]
  const supplements=cands.slice(1).map(x=>({name:x.name,role:x.role,backboneScore:x.backboneScore,reason:x.reason}))
  const exams=items.filter(x=>x.role==='exam_paper'&&(x.subjects.includes(sub)||x.subjects.length===0)).map(x=>x.name)
  bySubject[sub]={
   recommendedBackbone:{name:best.name,score:best.backboneScore,role:best.role,chapterCount:best.chapterCount,nodeCount:best.nodeCount,reason:best.reason},
   supplements,
   examsCount:exams.length
  }
 }

 items.sort((a,b)=>(b.backboneScore-a.backboneScore)||(b.chars-a.chars))
 return {
  totalSources:items.length,
  backboneCandidates:items.filter(x=>x.role==='backbone').length,
  supplementSources:items.filter(x=>x.role==='supplement').length,
  examSources:items.filter(x=>x.role==='exam_paper').length,
  recommendedBySubject:bySubject,
  sources:items
 }
}

function findMatchingTopic(existingList,subject,name){
 const targetNorm=normKey(name)
 if(!targetNorm)return null
 const sameSubj=existingList.filter(t=>!t.archived&&!t.demoOnly&&t.subject===subject)
 // 1. Exact normalized match
 let hit=sameSubj.find(t=>normKey(t.name)===targetNorm)
 if(hit)return hit
 // 2. Strong substring match when both are >= 3 chars
 if(targetNorm.length>=3){
  hit=sameSubj.find(t=>{
   const tn=normKey(t.name)
   return tn.length>=3&&(tn.includes(targetNorm)||targetNorm.includes(tn))&&Math.min(tn.length,targetNorm.length)/Math.max(tn.length,targetNorm.length)>=0.58
  })
 }
 return hit||null
}

function buildNodeMarkdown({mode,sourceName,node,existingMd='',existingAnswer=''}){
 const headerTag=`> 来源：${mode==='backbone'?'主干大架构':'补充深化'} · ${sourceName}`
 const coreParts=[]
 if(node.body&&String(node.body).trim()){
  coreParts.push(String(node.body).trim())
 }else{
  if(node.answer)coreParts.push('## 核心要点\n\n'+String(node.answer).trim())
  if(node.confusable)coreParts.push('> [!warning] 易混区分\n> '+String(node.confusable).trim().replace(/\n/g,'\n> '))
  if(node.prompt)coreParts.push('## 闭卷抽背\n\n'+String(node.prompt).trim())
  if(Array.isArray(node.wikilinks)&&node.wikilinks.length){
   coreParts.push('## 关联考点\n\n'+node.wikilinks.map(w=>`[[${String(w).trim()}]]`).join(' · '))
  }
 }
 const freshBlock=coreParts.join('\n\n').trim()

 if(!existingMd&&!existingAnswer){
  return [headerTag,freshBlock].filter(Boolean).join('\n\n')
 }

 const base=(existingMd&&existingMd.trim())||('## 核心要点\n\n'+String(existingAnswer||'').trim())

 if(mode==='backbone'){
  // Replace only teaching sections. Handwritten text and mistake history stay in place.
  let merged=base
  const {preamble,sections}=parseSections(freshBlock)
  if(preamble)merged=patchMarkdownSection(merged,{section:'教材摘录',content:preamble,mode:'replace'})
  for(const part of sections){
   if(!['核心要点','闭卷抽背','关联考点','易混边界'].includes(part.title))continue
   merged=patchMarkdownSection(merged,{section:part.title,content:part.content,mode:'replace'})
  }
  return patchMarkdownSection(merged,{section:'教材来源',content:headerTag})
 }

 // mode === 'enrich': idempotently replace or append "## 补充深化 · <sourceName>" WITHOUT touching backbone core or personal notes!
 const secTitle=`## 补充深化 · ${sourceName}`
 const enrichContent=[node.answer||'',node.confusable?'> [!warning] 补充易混区分\n> '+String(node.confusable).trim().replace(/\n/g,'\n> '):'',node.body||''].filter(Boolean).join('\n\n').trim()
 return patchMarkdownSection(base,{section:secTitle.slice(3),mode:'replace',content:enrichContent.replace(/^## /gm,'### ')})
}

export function compileNodesBatch({book,getState,qb,mode='backbone',sourceName='',subject='',nodes=[],dryRun=false}){
 const m=mode==='enrich'?'enrich':'backbone'
 const src=String(sourceName||'上传资料').trim().slice(0,80)
 const subj=String(subject||getState().examProfile?.subjects?.[0]||'专业课一').trim().slice(0,24)
 if(!Array.isArray(nodes)||!nodes.length)throw Error('请提供至少 1 个待写入的知识节点')

 const state0=getState()
 const existingList=[...(state0.desk?.list||[])]
 const created=[],updated=[],expanded=[],skipped=[]

 for(const raw of nodes.slice(0,40)){
  const name=cleanTitle(raw?.name||'').slice(0,64)
  if(!name||name.length<2){skipped.push(raw?.name||'空标题');continue}
  const chapter=cleanTitle(raw?.chapter||'核心专题').slice(0,56)||'核心专题'
  const level=['L1','L2','L3'].includes(raw?.level)?raw.level:'L2'
  const answer=String(raw?.answer||raw?.body||'').trim().slice(0,4000)
  const prompt=String(raw?.prompt||`请闭卷说出「${name}」的核心概念、机制及与相邻易混概念的分界线。`).trim().slice(0,1200)
  if(!answer){skipped.push(name);continue}

  const hit=findMatchingTopic(existingList,subj,name)
  if(hit){
   const mergedMd=buildNodeMarkdown({mode:m,sourceName:src,node:{...raw,answer,prompt},existingMd:hit.markdown,existingAnswer:hit.answer})
   const nextChapter=m==='backbone'?chapter:(hit.chapter||chapter)
   if(!dryRun){
    book.action({kind:'markdown',k:hit.k,chapter:nextChapter,body:mergedMd,version:hit.version})
    hit.markdown=mergedMd;hit.chapter=nextChapter
   }
   updated.push({k:hit.k,name:hit.name,chapter:nextChapter,preservedPersonal:!!hit.personal})
  }else{
   const fullMd=buildNodeMarkdown({mode:m,sourceName:src,node:{...raw,answer,prompt}})
   let newK=null
   if(!dryRun){
    const r=book.action({
     kind:'card',subject:subj,chapter,level,name,prompt,answer,markdown:fullMd,
     source:(m==='backbone'?'主干架构 · ':'局部扩充 · ')+src
    })
    newK=r.k
    existingList.push({k:newK,subject:subj,chapter,level,name,prompt,answer,markdown:fullMd,personal:'',archived:false,demoOnly:false})
   }
   const entry={k:newK,name,chapter,level}
   if(m==='enrich')expanded.push(entry)
   else created.push(entry)
  }
 }

 let linkedQuestions=0
 if(!dryRun&&qb){
  const fresh=getState()
  const sum=qb.summary(fresh.desk.list)
  for(const item of [...created,...updated,...expanded]){
   if(item.k!=null&&sum.byK?.[item.k])linkedQuestions+=sum.byK[item.k]
  }
 }

 return {
  dryRun:!!dryRun,
  mode:m,
  sourceName:src,
  subject:subj,
  createdCount:created.length,
  updatedCount:updated.length,
  expandedCount:expanded.length,
  skippedCount:skipped.length,
  preservedPersonalCount:updated.filter(x=>x.preservedPersonal).length,
  linkedQuestions,
  created:created.slice(0,15),
  updated:updated.slice(0,15),
  expanded:expanded.slice(0,15)
 }
}

// Local zero-token auto-compiler: picks #1 backbone per subject -> builds chapter/node tree -> enriches from supplements
export function autoCompileFromSources({all,book,getState,qb,examProfile,vault='',subject='',sourceName='',dryRun=false}){
 const analysis=analyzeUploadedSources({all,examProfile,vault,subject})
 const results=[]
 const targetSubjs=subject?[subject]:Object.keys(analysis.recommendedBySubject)

 // Case 1: User specified a single newly uploaded source -> classify its role and apply appropriately!
 if(sourceName){
  const detail=analyzeUploadedSources({all,examProfile,sourceName})
  const src=detail.source
  if(src.role==='exam_paper'){
   return {source:src,skippedExamPaper:true,message:`「${src.name}」识别为真题/模考类资料，不作为大架构主干，建议导入题库建立题目双链。`,results:[]}
  }
  const vaultSubjs=vault?vaultSubjectsFor(examProfile,vault):[]
  const subj=subject||src.subjects.find(s=>!vaultSubjs.length||vaultSubjs.includes(s))||vaultSubjs[0]||src.subjects[0]||examProfile?.subjects?.[0]||'专业课一'
  const rec=analysis.recommendedBySubject[subj]?.recommendedBackbone
  // Use backbone mode if this source IS the best backbone for the subject; otherwise enrich existing architecture!
  const mode=(src.role==='backbone'&&(!rec||rec.name===src.name||src.backboneScore>=rec.score))?'backbone':'enrich'
  const nodes=[]
  for(const ch of detail.chapters){
   for(const n of ch.nodes){
    nodes.push({
     chapter:ch.name,
     name:n.name,
     level:'L2',
     prompt:`请闭卷阐述「${n.name}」的核心要点与易混边界（${ch.name}）。`,
     answer:n.preview||n.bullets.join('；')||`${ch.name} · ${n.name}`
    })
   }
  }
  if(!nodes.length){
   return {source:src,mode,message:`「${src.name}」未提取到明确章节小标题，建议在对话中让 Pi 按内容智能提炼并增量写入。`,results:[]}
  }
  const r=compileNodesBatch({book,getState,qb,mode,sourceName:src.name,subject:subj,nodes:nodes.slice(0,40),dryRun})
  return {source:src,mode,results:[r]}
 }

 // Case 2: Whole-library auto-compile: for each subject, backbone first -> then supplements
 for(const sub of targetSubjs.slice(0,6)){
  const rec=analysis.recommendedBySubject[sub]
  if(!rec?.recommendedBackbone)continue
  const bbName=rec.recommendedBackbone.name
  const bbDetail=analyzeUploadedSources({all,examProfile,sourceName:bbName})
  const bbNodes=[]
  for(const ch of bbDetail.chapters){
   for(const n of ch.nodes){
    bbNodes.push({
     chapter:ch.name,name:n.name,level:'L2',
     prompt:`请闭卷阐述「${n.name}」的核心要点与相邻易混概念区别（${ch.name}）。`,
     answer:n.preview||n.bullets.join('；')||`${ch.name} · ${n.name}`
    })
   }
  }
  if(bbNodes.length){
   results.push(compileNodesBatch({book,getState,qb,mode:'backbone',sourceName:bbName,subject:sub,nodes:bbNodes.slice(0,40),dryRun}))
  }
  for(const sup of (rec.supplements||[]).slice(0,3)){
   const sDetail=analyzeUploadedSources({all,examProfile,sourceName:sup.name})
   const sNodes=[]
   for(const ch of sDetail.chapters){
    for(const n of ch.nodes){
     if(n.preview&&n.preview.length>=12){
      sNodes.push({chapter:ch.name,name:n.name,level:'L2',answer:n.preview})
     }
    }
   }
   if(sNodes.length){
    results.push(compileNodesBatch({book,getState,qb,mode:'enrich',sourceName:sup.name,subject:sub,nodes:sNodes.slice(0,25),dryRun}))
   }
  }
 }

 return {
  recommendedBySubject:analysis.recommendedBySubject,
  totalCreated:results.reduce((a,r)=>a+r.createdCount,0),
  totalUpdated:results.reduce((a,r)=>a+r.updatedCount,0),
  totalExpanded:results.reduce((a,r)=>a+r.expandedCount,0),
  results
 }
}

import {readFileSync} from 'node:fs'
export const specification=readFileSync(new URL('./agent-kit/skills/item-writer/SKILL.md',import.meta.url),'utf8')
const letters='ABCD'
const meaningful=x=>typeof x==='string'&&x.trim().length>=4&&!/^(无|没有|略|同上|不适用|暂无|未知|不确定|待补充|N\/A)[。！.]*$/.test(x.trim())
export function draftItem(raw){
 const {stem,options,key}=JSON.parse(raw)
 if(!meaningful(stem)||!Array.isArray(options)||options.length!==4||!options.every(x=>typeof x==='string'&&x.trim()&&!/[\r\n]/.test(x))||
 new Set(options.map(x=>x.replace(/[\s，。,.]/g,''))).size!==4||!(/^[ABCD]$/).test(key)||/正确答案|答案是|解析[：:]|以上皆|以上均|[✅❌]/.test([stem,...options].join('')))throw Error('题面格式或唯一性检查失败')
 return {key,body:[stem,...options.map((x,i)=>letters[i]+'. '+x)].join('\n')}
}
export function assessItem(draft,raw,count){
 const r=JSON.parse(raw)
 if(r.pass!==true||r.key!==draft.key||r.unique!==true||r.noLeak!==true||!meaningful(r.reason))throw Error('复核未通过')
 const seen=new Set(),lines=[]
 for(const l of letters){
  const x=r.options?.[l]
  if(!Number.isInteger(x?.source)||x.source<1||x.source>count||!meaningful(x.evidence))throw Error('缺少逐项依据')
  if(l!==r.key){
   if(x.wrong!==true||x.plausible!==true||!meaningful(x.trap)||seen.has(x.trap.trim()))throw Error('干扰项不合格')
   seen.add(x.trap.trim())
  }else if(x.wrong!==false)throw Error('答案冲突')
  lines.push(l+' · '+(l===r.key?'正确':x.trap+'。')+' '+x.evidence+' ['+x.source+']')
 }
 return r.key+' · '+r.reason+'\n'+lines.join('\n')
}

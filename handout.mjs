import {cards} from './course.mjs'
import {writeFileSync} from 'node:fs'
let text='# 312 心理学 · 七科考点练习册\n\n每科两张卡。先说出自己的答案，再核对文末解析。题号按本地题本标注，只作关联和延伸，不代表原题、官方答案或命题预测。L1 辨析、L2 提取、L3 应用是建议目标。\n',key='\n## 答案与解析\n'
for(const [i,c] of cards.entries()){
 if(i%2===0)text+='\n## '+c.subject+'\n'
 text+='\n### '+(i+1)+'　'+c.name+' · '+c.level+'\n\n'+c.body+'\n\n**易错点**　'+c.trap+'\n\n**抽背**　'+c.recall+'\n\n'
 key+='\n### '+(i+1)+'　'+c.name+'\n\n'+c.answer+'\n\n'
 c.questions.forEach(([t,opts,a,why],j)=>{
 const n=i*2+j+1
 text+='**第 '+n+' 题**　'+t+'\n\n'+opts.split('|').map((o,k)=>'- '+'ABC'[k]+'. '+o).join('\n')+'\n\n'
 key+='- 第 '+n+' 题　'+'ABC'[a]+'　'+why+'\n'
 })
 text+='本地线索　'+c.anchor+'　·　[公开参考 · '+c.origin+']('+c.url+')\n'
}
writeFileSync('312七科考点练习册.md',text+key)

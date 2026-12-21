import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
import {createAdmissions,getNotice} from './admissions.mjs'
import {createVaultSync} from './vault-sync.mjs'

const dir=mkdtempSync(join(tmpdir(),'pi-admission-'))
const date=()=>'2026-12-01'
const source='https://example.edu.cn/news/'

// Exercise the actual sidebar entry and its background timer without a running server.
async function testAdmissionsView(snapshot){
 const requests=[]
 let poll,html=''
 const ui={
  S:{admissions:snapshot},view:-1,TypeError,esc:String,
  document:{addEventListener(){}},setInterval(fn){poll=fn},
  render(v){ui.view=v;html=ui.admissionsPage()},
  api:async route=>{requests.push(route);throw new TypeError('Load failed')}
 }
 runInNewContext(readFileSync(new URL('./web/admissions.js',import.meta.url),'utf8'),ui)
 await ui.openAdmissions()
 assert.equal(ui.view,13)
 assert.match(html,/手写记录/)
 await ui.openAdmissions({id:snapshot.rows.find(r=>r.year==='2026').id})
 assert.match(html,/2026 年招生信息/)
 assert.deepEqual(requests,[],'opening and switching years must work from the initial state')
 await poll()
 await poll()
 assert.deepEqual(requests,['vault-version'],'back off when the service is down')
 assert.match(html,/data-adm="retry"/)
 assert.match(html,/手写记录/)
 assert.doesNotMatch(html,/Load failed/)
 const fresh={...snapshot,revision:snapshot.revision+1,rows:snapshot.rows.map(r=>({...r,notes:'同步后的笔记'}))}
 ui.api=async(route,p)=>{assert.equal(route,'admissions');assert.equal(p.op,'list');return fresh}
 await ui.refreshAdmissions(true)
 assert.doesNotMatch(html,/data-adm="retry"/)
 assert.match(html,/同步后的笔记/)
 let resolveList
 ui.api=()=>new Promise(resolve=>{resolveList=resolve})
 const delayed=ui.refreshAdmissions(true)
 await ui.openAdmissions({draft:{school:'新草稿'}})
 resolveList(snapshot)
 await delayed
 assert.equal(ui.S.admissions,fresh)
 assert.match(html,/新草稿/)
}

try{
 let calls=0,text='招生公告第一版'
 const store=createAdmissions({dir,date,notice:async url=>{assert.equal(url,source);calls++;return text}})
 const input={school:'测试大学',department:'心理学院',program:'心理学',code:'040200',direction:'全日制',year:'2027',
  line:'330',minimum:'360.5',interview:'2027-03-28',books:'第一册\n第二册',requirements:'测试要求',source,monitor:true,notes:'手写记录'}
 const id=store.save(input)
 const get=()=>store.list().rows.find(x=>x.id===id)
 assert.throws(()=>store.save(input),/已存在/)
 assert.throws(()=>store.save({...input,year:'2026',interview:'2026-02-30'}),/日期/)
 assert.throws(()=>store.save({...input,source:'https://example.edu.cn.invalid/'}),/HTTPS/)
 assert.throws(()=>store.save({...input,source:'http://127.0.0.1'}),/HTTPS/)
 store.save({...input,monitor:false,year:'2026'})
 store.save({...input,monitor:false,direction:'非全日制'})
 assert.equal(store.list().rows.filter(x=>x.group===get().group).length,2)
 assert.equal(get().code,'040200')
 assert.equal(get().books,input.books)
 await testAdmissionsView(store.list())
 await store.poll()
 await store.poll()
 assert.equal(calls,1)
 assert.equal(get().changed,false)
 text='招生公告第二版'
 await store.check(id)
 const changed=get()
 assert(changed.changed)
 assert.equal(changed.previous,'招生公告第一版')
 assert.equal(changed.requirements,input.requirements)
 assert.equal(changed.verified,'')
 text='招生公告第三版'
 await store.check(id)
 assert.throws(()=>store.acknowledge(id,changed.checkVersion),/刷新/)
 store.acknowledge(id,get().checkVersion)
 assert(!get().changed)
 const root=join(dir,'院校追踪')
 const file=join(root,readdirSync(root).find(x=>x.endsWith(id.slice(2,10)+'.md')))
 const old=get()
 writeFileSync(file,readFileSync(file,'utf8').replace('手写记录','外部笔记'))
 assert.throws(()=>store.save(old),/已修改/)
 assert.equal(get().notes,'外部笔记')
 store.save({...get(),line:'366'})
 assert.equal(createAdmissions({dir,date}).list().rows.find(x=>x.id===id).line,'366')
 const notice=await getNotice(source,async(url,options)=>{
  assert.equal(options.redirect,'error')
  return new Response('<script>alert(1)</script><p>'+'招生条件'.repeat(20)+'</p>')
 })
 assert.equal(notice,'招生条件'.repeat(20))
 await assert.rejects(getNotice(source,async()=>new Response('pdf',{headers:{'content-type':'application/pdf'}})),/PDF/)
 const vault=createVaultSync({dir,date})
 const plan={month:'2027-01',masteryTargets:[{subject:'学习',outcome:'辨析 [[概念]]',criterion:'举例'}]}
 const path=vault.syncMonthlyPlanToDisk(plan)
 const edited=readFileSync(path,'utf8')+'\n手写追加\n'
 writeFileSync(path,edited)
 plan.masteryTargets[0].done=true
 vault.syncMonthlyPlanToDisk(plan)
 assert.equal(readFileSync(path,'utf8'),edited)
 assert.match(readFileSync(join(dir,'.待合并','规划','2027-01.md'),'utf8'),/\[x\]/)
 console.log('院校分年档案、来源校验、官网变化确认、冲突保护与规划留存通过')
}finally{rmSync(dir,{recursive:true,force:true})}

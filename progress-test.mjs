import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createReadingRoom} from './shiye.mjs'
import {createReadingProgress} from './reading-progress.mjs'

const dir=mkdtempSync(join(tmpdir(),'yanpi-handoff-')),folder=join(dir,'shared')
const db=new DatabaseSync(':memory:')
try{
 const room=createReadingRoom({dir,date:()=> '2026-12-20',topics:()=>[],all:()=>[]})
 const progress=createReadingProgress({db,room,folder})
 const body='📚工作记忆\n加工信息'
 const key='3563a00e3a16ef41b8874fef6c76411a26d0fca6a38a7b68ce4b93190969d286'
 const text='---\ntype: "shiye"\ntitle: "我的资料"\n---\n'+body+'\n\n<!-- shiye:annotations -->\n## 我的标注\n私人内容'
 const {id}=await room.handle({op:'import-page',text})
 const doc=await room.handle({op:'read',id})
 assert.equal(doc.body,body)
 assert.equal(doc.notes,'')
 assert.equal((await room.handle({op:'import-page',text})).id,id)
 await assert.rejects(room.handle({op:'import-page',text:text.replace('<!-- shiye:annotations -->','')}),/不完整/)
 const load=()=>progress({op:'load',id,version:doc.version})
 const save=(offset,time)=>progress({op:'save',id,version:doc.version,offset,time})
 const toggle=enabled=>progress({op:'configure',enabled})
 assert.equal((await save(2,100)).offset,2)
 assert(!existsSync(folder))
 await assert.rejects(save(1,120),/无效/)
 await assert.rejects(save(body.length,200),/无效/)
 await toggle(true)
 await load()
 const desktop=join(folder,key+'.desktop.json'),phone=join(folder,key+'.ios.json')
 const own=JSON.parse(readFileSync(desktop,'utf8'))
 assert.deepEqual(own,{version:1,key,offset:2,time:100})
 writeFileSync(phone,JSON.stringify({...own,offset:4,time:200}))
 assert.equal((await load()).offset,4)
 assert.equal((await save(0,150)).offset,4)
 assert.equal(JSON.parse(readFileSync(desktop,'utf8')).time,100)
 assert.equal((await save(0,300)).offset,0)
 for(const bad of [{offset:999},{key:'other'},{time:Date.now()+999999},{version:2}]){
  writeFileSync(phone,JSON.stringify({...own,time:400,...bad}))
  const position=await load()
  assert(position.warning)
  assert.equal(position.offset,0)
 }
 if(process.platform!=='win32'){
  unlinkSync(phone)
  symlinkSync(desktop,phone)
  assert((await load()).warning)
  unlinkSync(phone)
 }
 await toggle(false)
 writeFileSync(phone,JSON.stringify({...own,time:500}))
 assert.equal((await load()).offset,0)
 await room.handle({op:'save',id,version:doc.version,title:doc.title,body:body+'!'})
 await assert.rejects(save(2,600),/已更新/)
 const changed=await room.handle({op:'read',id})
 assert.equal((await progress({op:'load',id,version:changed.version})).time,0)
 console.log('阅读接力开关、正文指纹、版本隔离、冲突处理和拾页导入通过')
}finally{db.close();rmSync(dir,{recursive:true,force:true})}

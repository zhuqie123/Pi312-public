import {latestRelease} from '../release.js'
const labels={
  'win32-x64':['Windows','Windows 10 / 11 · x64'],
  'darwin-arm64':['Mac','Apple 芯片 · macOS 14 及以上'],
  'darwin-x64':['Mac','Intel · macOS 14 及以上'],
  'android':['Android','Android 8 及以上'],
  'linux-x64':['Linux','Ubuntu / Debian · x86-64']
}
const check=document.querySelector('#check')
const status=document.querySelector('#status')
const list=document.querySelector('#platforms')
function element(tag,text){
 const el=document.createElement(tag)
 el.textContent=text
 return el
}
async function load(){
 check.disabled=true
 list.replaceChildren()
 status.textContent='正在查询正式版本…'
 try{
  const result=await latestRelease()
  if(!result||!Object.keys(result.assets).length){
   status.textContent='首个正式安装包尚未发布。现在可以使用网页版。'
   return
  }
  status.textContent='最新正式版 '+result.version
  for(const [platform,asset] of Object.entries(result.assets)){
   const [name,description]=labels[platform]
   const item=document.createElement('li')
   const title=element('strong',name)
   title.append(element('small',description))
   const link=element('a','下载 '+asset.name.split('.').pop().toUpperCase())
   link.href=asset.url
   link.rel='noreferrer'
   const info=document.createElement('details')
   info.append(element('summary',(asset.size/1048576).toFixed(1)+' MB · 核对 SHA-256'),element('code',asset.sha256))
   item.append(title,link,info)
   list.append(item)
  }
 }catch{status.textContent='暂时无法查询正式版本。请稍后重试，或直接查看发布记录。'}
 finally{check.disabled=false}
}
check.addEventListener('click',load)
load()

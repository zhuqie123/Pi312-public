// Installed web clients stay on their current code until the user accepts an update.
let registration, applying=false
function announceVersion(){
 const link=document.querySelector('#newVersion')
 if(link)link.hidden=!registration?.waiting || !navigator.serviceWorker.controller
}
async function registerOffline(){
 if(!('serviceWorker' in navigator))return
 registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
 function watch(){
  const worker=registration.installing
  worker?.addEventListener('statechange',()=>{if(worker.state==='installed')setTimeout(announceVersion,0)})
 }
 registration.addEventListener('updatefound',watch)
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(applying)location.reload()
 })
 watch()
 announceVersion()
}
function activateVersion(){
 if(!registration?.waiting)return
 if(!confirm('更新会重新打开研pi。请先保存正在填写的内容。本机资料会保留。'))return
 applying=true
 registration.waiting.postMessage('activate-yanpi')
}
async function checkVersion(button){
 button.disabled=true
 try{
  if(native){
   const { latestRelease,newer }=await import('./release.js')
   const release=await latestRelease()
   if(!release)return toast('暂未发布正式版本。')
   if(!release.assets.android||!newer(release.version,yanPiVersion))return toast('暂无可用的 Android 更新。')
   const notice=window.YanPiSave?.preview()?'内测版请先导出备份，正式版需单独安装。':'请按系统提示确认安装。'
   if(confirm('发现研pi '+release.version+'。'+notice+'前往官方发布页？'))window.YanPiSave?.releases()
   return
  }
  if(!registration)return toast('请联网重新打开研pi，再检查更新。')
  await registration.update()
  const worker=registration.installing
  if(worker)await new Promise((resolve,reject)=>{
   const timeout=setTimeout(reject,20000)
   const done=()=>{
    if(['installed','activated','redundant'].includes(worker.state)){
     clearTimeout(timeout)
     worker.state==='redundant'?reject():resolve()
    }
   }
   worker.addEventListener('statechange',done)
   done()
  })
  announceVersion()
  if(registration.waiting)activateVersion()
  else toast('已是最新版本。')
 }catch{toast('无法检查更新，请稍后再试。')}
 finally{button.disabled=false}
}


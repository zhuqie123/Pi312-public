// Shared by the download page, the desktop service and the Android web view.
// No URL, filename or executable command is accepted from a student or a model.
export const project = 'zhuqie123/Pi312-public'
export const latest = 'https://api.github.com/repos/'+project+'/releases/latest'
export const releases = 'https://github.com/'+project+'/releases'
export const files = Object.freeze({
  'win32-x64':'YanPi-Windows-x64.exe',
  'darwin-arm64':'YanPi-macOS-arm64.dmg',
  'darwin-x64':'YanPi-macOS-x86_64.pkg',
  'linux-x64':'YanPi-Linux-amd64.deb',
  'android':'YanPi-Android.apk'
})
const versionPattern=/^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/
export function newer(a,b){
  if(!versionPattern.test(a)||!versionPattern.test(b))throw Error('版本号无效')
  const right=b.split('.').map(Number)
  for(const [i,value] of a.split('.').entries())if(Number(value)!==right[i])return Number(value)>right[i]
  return false
}
export function parseRelease(data){
  const tag=data?.tag_name
  if(typeof tag!=='string'||tag[0]!=='v'||!versionPattern.test(tag.slice(1))||
     data.draft!==false||data.prerelease!==false||!Array.isArray(data.assets))throw Error('正式版本信息无效。')
  const assets={}
  for(const [platform,name] of Object.entries(files)){
    const candidates=data.assets.filter(a=>a?.name===name)
    if(!candidates.length)continue
    const [a]=candidates
    const url=releases+'/download/'+tag+'/'+name
    if(candidates.length!==1 || a.state!=='uploaded' || a.browser_download_url!==url ||
       !Number.isSafeInteger(a.size)||a.size<1||a.size>600*1024*1024||!/^sha256:[a-f0-9]{64}$/.test(a.digest))
      throw Error('安装包信息不完整，请稍后再试。')
    assets[platform]={name,url,size:a.size,sha256:a.digest.slice(7)}
  }
  return {version:tag.slice(1),page:releases+'/tag/'+tag,assets}
}
export async function latestRelease(request=fetch){
  const r=await request(latest,{credentials:'omit',redirect:'error',cache:'no-store',
    headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(12000)})
  if(r.status===404)return null
  if(!r.ok)throw Error('暂时无法连接发布服务。')
  return parseRelease(await r.json())
}

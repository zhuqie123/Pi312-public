import { existsSync,readFileSync } from 'node:fs'
import { join,extname } from 'node:path'

const publicPaths = [
  'index.html','app.js','app.webmanifest','bank.js','hills.svg','reader.js',
  'icon-180.png','icon-192.png','icon-512.png','release.js','style.css','theme.css','sw.js','version.js',
  'account/index.html','account/account.js','account/ui.js','account/console.css',
  'download/index.html','download/site.css','download/site.js'
]
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.webmanifest':'application/manifest+json','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'}

// Serve only the built, known client resources. Operator settings and SQLite
// remain outside the static root even if a server path is configured incorrectly.
export function website(folder){
  const entries=new Map()
  if(existsSync(folder)){
    for(const path of publicPaths)entries.set('/'+path,readFileSync(join(folder,path)))
  }
  return (req,res)=>{
    if(!['GET','HEAD'].includes(req.method))return false
    const path=req.url==='/'?'/index.html':req.url==='/download/'?'/download/index.html':req.url==='/account/'?'/account/index.html':req.url
    const body=entries.get(path)
    if(!body)return false
    res.writeHead(200,{'Content-Type':types[extname(path)],'Content-Length':body.length,
      'Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"frame-ancestors "+(path==='/account/index.html'?"'self'":"'none'")+"; base-uri 'none'; object-src 'none'"})
    res.end(req.method==='HEAD'?undefined:body)
    return true
  }
}

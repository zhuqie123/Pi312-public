import { fileURLToPath } from 'node:url'
import { website } from './site.mjs'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { Meter,integer } from './meter.mjs'
import { configFrom,publicURL } from './protocol.mjs'
import { gateway } from './server.mjs'

process.umask(0o077)
const [command,id,limit]=process.argv.slice(2)
const env=process.env
const file=resolve(env.YANPI_LEDGER||resolve(homedir(),'.yanpi-gateway','usage.sqlite'))
const meter=new Meter(file)
try {
  switch (command) {
    case 'admin': {
      const {adminServer}=await import('./admin.mjs')
      const port=integer(env.YANPI_ADMIN_PORT||8788,'管理端口',65535)
      const {server,login}=adminServer(meter,{
        publicURL:publicURL(env.YANPI_PUBLIC_URL),
        provider:env.YANPI_PROVIDER,model:env.YANPI_MODEL,
        budget:Math.floor(Number(env.YANPI_DAY_CNY)*1e6)||null
      })
      server.listen(port,'127.0.0.1',()=>{
        console.log('研pi运营后台 http://127.0.0.1:'+port)
        console.log('本次管理口令（关闭进程后失效，请勿分享）')
        console.log(login)
      })
      server.on('close',()=>meter.close())
      for(const event of ['SIGTERM','SIGINT'])process.once(event,()=>server.close())
      break
    }
    case 'serve': {
      const config=configFrom(env)
      const port=integer(env.YANPI_PORT||8787,'端口',65535)
      const server=gateway(config,meter,fetch,website(fileURLToPath(new URL('./public/',import.meta.url))))
      server.listen(port,'127.0.0.1',()=>console.log('研pi 网关已启动 http://127.0.0.1:'+port))
      server.on('close',()=>meter.close())
      for (const event of ['SIGTERM','SIGINT']) process.once(event,()=>server.close())
      break
    }
    case 'issue':
    case 'rotate': {
      const origin=publicURL(env.YANPI_PUBLIC_URL)
      const key=meter.issue(id,limit,command==='rotate')
      // Only the issuing operator sees this value. Never print it from the HTTP service.
      console.log('研pi 接入码（仅本次显示，请私下交付）')
      console.log('YP1 '+origin+' '+key)
      break
    }
    case 'revoke': meter.update(id,null); console.log('已停用'); break
    case 'limit': meter.update(id,limit); console.log('已更新每日额度'); break
    case 'report':
      if (id && !/^\d{4}-\d\d-\d\d$/.test(id)) throw Error('日期格式应为 YYYY-MM-DD')
      console.table(meter.report(id))
      break
    default: throw Error('命令包括 serve、admin、issue 学号 每日Token数、rotate 学号、revoke 学号、limit 学号 每日Token数、report [日期]')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode=1
} finally {
  if (!['serve','admin'].includes(command) || process.exitCode) meter.close()
}

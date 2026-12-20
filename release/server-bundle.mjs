import { execFileSync } from 'node:child_process'
import { mkdirSync,copyFileSync,existsSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if(!process.argv[2])throw Error('请指定新的输出目录')
const target=resolve(process.argv[2])
if(existsSync(target))throw Error('请使用空的新目录，以免带入历史文件。')
mkdirSync(target,{recursive:true})
const root=fileURLToPath(new URL('../',import.meta.url))
for(const name of ['cli.mjs','site.mjs','server.mjs','protocol.mjs','meter.mjs','settings.example',
                   'Caddyfile.example','yanpi.service','README.md']){
  copyFileSync(join(root,'gateway',name),join(target,name))
}
execFileSync(process.execPath,[join(root,'release/build-site.mjs'),join(target,'public')],{cwd:root})
console.log('已生成网页版、下载中心与 AI 网关。未打包任何运行密钥。')

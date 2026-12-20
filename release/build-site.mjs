import '../mobile/build.mjs'
import { cpSync,existsSync } from 'node:fs'
import { join,resolve } from 'node:path'
const target=resolve(process.argv[2]||'mobile/dist')
if(!existsSync(join(target,'sw.js')))throw Error('Run from the repository root or pass a destination')
cpSync(new URL('./portal/',import.meta.url),join(target,'download'),{recursive:true})

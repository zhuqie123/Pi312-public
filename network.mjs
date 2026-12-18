const clean=x=>String(x||'').replace(/<[^>]*>/g,' ').replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&lt;','＜').replaceAll('&gt;','＞').replace(/\s+/g,' ').trim()
export const onlineQuery=text=>String(text).match(/^(?:请|帮我|请帮我)?(?:联网搜索|联网查一下|联网查|上网搜一下|上网搜索|网上查一下)[：: \t]*(.+)$/u)?.[1]?.trim()
export async function searchWeb(input,request=fetch){
 const q=String(input||'').trim()
 if(!q||q.length>100||/[\r\n@]|\d{9}|sk-|[\\/]/i.test(q))throw Error('请只输入简短公开关键词，去掉个人信息、路径或密钥。')
 const term=encodeURIComponent(q), get=async url=>{
  const r=await request(url,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{'User-Agent':'Pi312/0.8 (educational reference search)'}})
  if(!r.ok)throw Error('检索服务不可用')
  return r
 }
 const pages=async()=>{
  const xml=await (await get('https://www.bing.com/search?format=rss&q='+term)).text()
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0,4).map(([,item])=>{
   const tag=t=>clean(item.split('<'+t+'>')[1]?.split('</'+t+'>')[0])
   return ['网页',tag('title'),tag('link'),tag('description')]
  })
 }
 const papers=async()=>{
  const j=await (await get('https://api.crossref.org/works?query='+term+'&rows=1')).json()
  return j.message.items.map(x=>['学术索引',x.title?.[0],x.URL,[x['container-title']?.[0],x.published?.['date-parts']?.[0]?.[0]].filter(Boolean).join(' · ')])
 }
 const wiki=async()=>{
  const j=await (await get('https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch='+term+'&format=json')).json()
  return j.query.search.slice(0,2).map(x=>['百科',x.title,'https://zh.wikipedia.org/?curid='+x.pageid,x.snippet])
 }
 const groups=await Promise.allSettled([pages(),wiki(),papers()])
 const results=groups.flatMap(x=>x.value||[]).filter(([,title,url])=>title&&/^https?:\/\/[^\s"<>]+$/.test(url)).map(([kind,title,url,snippet])=>({kind,title:clean(title).slice(0,130),url,snippet:clean(snippet).slice(0,230)}))
 if(!results.length)throw Error('联网检索没有可用结果，请检查连接或换关键词。')
 return results
}
export const bibliography=rows=>'### 联网检索 · 摘要与索引，未核对全文\n'+rows.map((r,i)=>'['+(i+1)+'] '+r.kind+' · '+r.title+'\n'+r.snippet+'\n'+r.url).join('\n\n')

export const $=s=>document.querySelector(s)
export const esc=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const number=n=>Number(n).toLocaleString('zh-CN')
export const money=m=>'¥'+(m/1e6).toFixed(m>0&&m<10000?4:2)
export const time=ts=>new Date(ts).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
export const percent=(value,total)=>total?Math.min(100,100*value/total):0
const paths={
 book:'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14M16 4v6l2-1 2 1V5',
 overview:'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z',
 students:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8M18 15q4 1 4 6',
 plans:'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
 usage:'M3 3v18h18M7 16v-4m5 4V6m5 10V9',
 inbox:'M3 6q0-2 2-2h14q2 0 2 2v10q0 2-2 2H9l-5 4v-4q-1 0-1-2zM8 9h8m-8 4h5',
 release:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
 audit:'M3 12a9 9 0 1 0 3-6L3 9m0-5v5h5m4-2v5l3 2',
 add:'M4 12h16M12 4v16',
 refresh:'M20 9A8.4 8.4 0 0 0 5 7L3 9m0-5v5h5M4 15a8.4 8.4 0 0 0 15 2l2-2m0 5v-5h-5',
 arrow:'M4 12h16M14 6l6 6-6 6',
 open:'M6 18 18 6M7 6h11v11',
 exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
 close:'M6 6l12 12M6 18 18 6',
 cost:'M4 5h14v3H5Q2 8 4 5ZM3 7v11q0 2 2 2h16V8H5m16 5h-6v3h6',
 spark:'M10 3Q9 11 2 12q7 1 8 9 2-8 9-9-7-1-9-9m8-1v6m-3-3h6'
}
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`
export const brand=`<div class="brand"><i>${icon('book')}</i>研pi</div>`
export const button=(cmd,label,cls='',id='')=>`<button type="button" data-cmd="${cmd}" data-id="${esc(id)}" class="${cls}">${label}</button>`
export const pill=(text,style='')=>`<span class="pill ${style}">${esc(text)}</span>`
export const flag=state=>pill(state,state==='待处理'?'amber':state==='已回复'?'neutral':'')
export const empty=message=>`<p class="empty">${esc(message)}</p>`
export function chart(week,key='tokens'){
 const values=week.map(d=>d[key])
 const value=n=>key==='micro'?money(n):number(n)
 const top=Math.max(...values,1)
 const pts=values.map((n,i)=>[10+100*i,145-125*n/top])
 const d=pts.map(p=>p.join(',')).join(' L')
 return `<div class="plot" aria-label="近七日用量"><svg viewBox="0 0 620 160" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="shade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#309676" stop-opacity=".22"/><stop offset="1" stop-color="#309676" stop-opacity=".01"/></linearGradient></defs>
 ${[20,62,103,145].map(y=>`<path d="M0 ${y}H620" stroke="#e3eae6" stroke-dasharray="4 5"/>`).join('')}
 <path d="M${d} V155H10Z" fill="url(#shade)"/><path d="M${d}" stroke="#238265" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/></svg>
 ${pts.map(([x,y],i)=>`<span class="point" tabindex="0" style="left:${x/6.2}%;top:${y/1.6}%" aria-label="${week[i].day} ${value(values[i])}"><b>${value(values[i])}</b></span>`).join('')}</div>
 <div class="axis">${week.map((r,i)=>`<span>${i===6?'今天':r.day.slice(5).replace('-','/')}</span>`).join('')}</div>`
}
export function shell(body){
 document.body.innerHTML=body+'<dialog></dialog><div class="toast" hidden role="status"></div>'
 $('dialog').addEventListener('close',event=>{if(!event.target.open)event.target.replaceChildren()})
}
export function modal(title,html){
 const dialog=$('dialog')
 dialog.innerHTML=`<div class="row"><h2>${esc(title)}</h2><button type="button" class="ghost" aria-label="关闭" data-cmd="close">${icon('close')}</button></div>${html}<div id="error" role="alert"></div>`
 if(!dialog.open)dialog.showModal()
}
let timer
export function toast(message){
 const el=$('.toast')
 el.textContent=message;el.hidden=false
 clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,3500)
}
export function actions(run){
 async function handle(cmd,el,id,values){
  if(cmd==='close')return $('dialog').close()
  const b=el.matches('form')?el.querySelector('[type=submit]'):el
  if(b)b.disabled=true
  try{await run(cmd,id,values,el)}
  catch(e){
   if($('dialog').open)$('#error').textContent=e.message
   else toast(e.message)
  }finally{if(b)b.disabled=false}
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-cmd]')
  if(b)handle(b.dataset.cmd,b,b.dataset.id)
 })
 document.addEventListener('submit',e=>{
  e.preventDefault()
  const f=e.target
  handle(f.dataset.cmd,f,f.dataset.id,Object.fromEntries(new FormData(f)))
 })
}
export async function request(path,init={}){
 let response
 try{response=await fetch(path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),...init})}
 catch{throw Error('无法连接服务，请检查网络后重试。')}
 const data=await response.json()
 if(!response.ok){
   const err=Error(data.error?.message||data.error||'请求失败，请重试。')
   err.status=response.status
   throw err
 }
 return data
}

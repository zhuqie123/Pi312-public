const f=globalThis.fetch
globalThis.fetch=async(input,opts)=>{
 if(String(input).includes('127.0.0.1'))return f(input,opts)
 const data=JSON.parse(opts.body)
 const task=JSON.parse(data.messages.at(-1).content[0].text).任务
 const content=data.messages[0].content.includes('排课任务')?JSON.stringify(task.history.length?{message:'已生成草稿',plan:{start:540,budget:90,items:[{kind:'做题',id:'y2025',part:'单选题',min:60,done:true}]}}:{message:'想做哪一套？',plan:null}):'模拟回答 '+task.history.length
 return new Response([{role:'assistant',content},{}].map((delta,i)=>'data: '+JSON.stringify({id:'t',object:'chat.completion.chunk',model:'deepseek-flash',choices:[{index:0,delta,finish_reason:i?'stop':null}]})+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
}

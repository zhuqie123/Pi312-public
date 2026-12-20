import { Fault } from './meter.mjs'

const providers = {
  deepseek:{ url:'https://api.deepseek.com/chat/completions', env:'DEEPSEEK_API_KEY' },
  bailian:{ url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', env:'DASHSCOPE_API_KEY' }
}
export function publicURL(value) {
  if (!value || !/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/.test(value)) throw Error('请配置 YANPI_PUBLIC_URL，例如 https://ai.example.com')
  return new URL(value).origin
}
export function configFrom(env) {
  const provider = env.YANPI_PROVIDER
  if (!Object.hasOwn(providers,provider)) throw Error('YANPI_PROVIDER 需为 deepseek 或 bailian')
  const {url,env:keyName} = providers[provider]
  const key = env[keyName]?.trim()
  if (!key || /[\s]/.test(key)) throw Error('请配置 ' + keyName)
  const model = env.YANPI_MODEL?.trim()
  if (!model || !/^[\w.-]{1,120}$/.test(model)) throw Error('请配置 YANPI_MODEL')
  function rate(name, max=10000) {
    const n = Number(env[name])
    if (!Number.isFinite(n) || n <= 0 || n > max) throw Error('请配置正数 ' + name)
    return n
  }
  const origins = new Set((env.YANPI_ORIGINS || '').split(',').map(s=>s.trim()).filter(Boolean).map(publicURL))
  if (env.YANPI_PUBLIC_URL) origins.add(publicURL(env.YANPI_PUBLIC_URL))
  return {provider,url,model,key,origins,
    input:rate('YANPI_INPUT_CNY'), output:rate('YANPI_OUTPUT_CNY'),
    budget:Math.floor(rate('YANPI_DAY_CNY',1000000)*1e6), rpm:12, parallel:48}
}

function check(condition) {
  if (!condition) throw new Fault(400,'仅支持研pi文字问答和学习工具。')
}
const object = v => v && typeof v === 'object' && !Array.isArray(v)
// Only forward tool definitions registered by the local study agent.
const toolNames = new Set([
  'statistics','study_record','load_skill','activate_tools',
  'web_search','load_course_pack','set_plan','update_learner_model',
  'save_memory','record_review','get_study_overview','search_knowledge',
  'save_note_or_card','open_canvas','configure_exam_profile','load_course_brief',
  'save_course_brief','toggle_subject_module','save_course_pack','recall_memory',
  'resolve_memory','update_memory','get_calendar','save_monthly_roadmap',
  'save_weekly_plan','update_exam_checkpoint','save_calendar_plan','toggle_calendar_item',
  'get_teaching_context','track_admissions','query_kb_graph','read_kb_node',
  'patch_kb_section','analyze_uploaded_sources','compile_kb_from_sources','link_knowledge',
  'export_obsidian','manage_mistakes','manage_scheduled_task','open_brain_3d',
  'statistics_calc'
])
function message(m) {
  check(object(m) && ['system','user','assistant','tool'].includes(m.role))
  let content = m.content
  if (Array.isArray(content)) {
    check(content.every(p=>p?.type==='text' && typeof p.text==='string'))
    content = content.map(p=>p.text).join('\n')
  }
  const result = {role:m.role,content}
  if (m.role === 'tool') {
    check(typeof m.tool_call_id==='string')
    result.tool_call_id=m.tool_call_id
  }
  if (m.role==='assistant' && m.tool_calls) {
    check(Array.isArray(m.tool_calls) && m.tool_calls.length>0 && m.tool_calls.length<=8)
    result.tool_calls=m.tool_calls.map(t=>{
      check(typeof t?.id==='string' && t.type==='function' && toolNames.has(t.function?.name)
        && typeof t.function.arguments==='string')
      return {id:t.id,type:'function',function:{name:t.function.name,arguments:t.function.arguments}}
    })
    if (content==null) result.content=null
  }
  check(typeof result.content==='string' || (result.tool_calls && result.content===null))
  return result
}

// Construct a fresh request. No upstream URL, extra headers, pricing or user id
// supplied by the client can influence routing or accounting.
export function prepare(body, config) {
  check(object(body) && body.model==='yanpi' && Array.isArray(body.messages)
    && body.messages.length && body.messages.length<=32 && body.messages.some(m=>m?.role==='user'))
  const max = body.max_tokens ?? body.max_completion_tokens ?? 1200
  check(Number.isSafeInteger(max) && max>0 && max<=3500)
  const stream = body.stream===true
  const data = {model:config.model,messages:body.messages.map(message),max_tokens:max,stream}
  if (stream) data.stream_options={include_usage:true}
  if (config.provider==='deepseek') data.thinking={type:'disabled'}
  else data.enable_thinking=false
  if (body.tools!=null) {
    check(Array.isArray(body.tools) && body.tools.length<=toolNames.size)
    if (body.tools.length) data.tools=body.tools.map(t=>{
      const fn=t?.function
      check(t?.type==='function' && toolNames.has(fn?.name) && object(fn.parameters) && typeof fn.description==='string')
      return {type:'function',function:{name:fn.name,description:fn.description,parameters:fn.parameters}}
    })
  }
  const json=JSON.stringify(data)
  // Use UTF-8 bytes plus framing as a conservative reservation, not as billing data.
  return {json,stream,input:Buffer.byteLength(json)+256+data.messages.length*16,output:max}
}

function countUsage(usage) {
  const input=usage?.prompt_tokens, output=usage?.completion_tokens
  if (![input,output].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000) || input+output===0) return
  if (usage.total_tokens!=null && usage.total_tokens!==input+output) return
  return {input,output}
}
const upstreamError=()=>new Fault(502,'模型服务暂时不可用，请稍后再试。')
const maxReply=1024*1024
async function* blocks(response) {
  let size=0
  const decoder=new TextDecoder()
  for await (const bytes of response.body) {
    size+=bytes.length
    if (size>maxReply) throw upstreamError()
    yield decoder.decode(bytes,{stream:true})
  }
  yield decoder.decode()
}
function choice(c,stream) {
  const field=stream?'delta':'message'
  const message=c?.[field]
  if (!object(message)) throw upstreamError()
  const part={}
  if (message.role==='assistant') part.role='assistant'
  if (typeof message.content==='string') part.content=message.content
  if (Array.isArray(message.tool_calls)) {
    part.tool_calls=message.tool_calls.map(t=>{
      const fn=t.function
      if (fn?.name && !toolNames.has(fn.name)) throw upstreamError()
      return {index:t.index,id:t.id,type:'function',function:{name:fn?.name,arguments:fn?.arguments}}
    })
  }
  return {index:0,[field]:part,finish_reason:c.finish_reason??null}
}

export async function relay(response,stream,id,send,metering) {
  const head={id,model:'yanpi',created:Math.floor(Date.now()/1000)}
  function decode(text) {
    const event=JSON.parse(text)
    if (event?.error || !Array.isArray(event?.choices)) throw upstreamError()
    const usage=countUsage(event.usage)
    const data={...head,object:stream?'chat.completion.chunk':'chat.completion',choices:[]}
    if (usage) {
      metering.usage=usage
      data.usage={prompt_tokens:usage.input,completion_tokens:usage.output,total_tokens:usage.input+usage.output}
    }
    if (event.choices.length) data.choices=[choice(event.choices[0],stream)]
    return data
  }
  if (!stream) {
    let text=''
    for await (const block of blocks(response)) text+=block
    const reply=decode(text)
    if (!reply.choices[0]?.message?.content && !reply.choices[0]?.message?.tool_calls?.length) throw upstreamError()
    return reply
  }
  let rest='',done=false,complete=false
  for await (const block of blocks(response)) {
    rest+=block
    const lines=rest.split('\n')
    rest=lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const value=line.slice(5).trim()
      if (!value) continue
      if (value==='[DONE]') { done=true; break }
      const frame=decode(value)
      if (frame.choices[0]?.finish_reason!=null) complete=true
      await send(frame)
    }
    if (done) break
  }
  if (!complete || (!done && rest.trim()!=='data: [DONE]')) throw upstreamError()
}

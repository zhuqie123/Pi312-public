;(() => {
  let currentSessionId = ''
  let chatMessages = []
  let streaming = false
  let activeRunId = ''
  let lastSeenLogId = 0
  let voiceRec = null
  let mentionedNodes = []
  let mentionItems = []
  let mentionIdx = 0
  let mentionRange = null

  const SLASH_CMDS = [
    {cmd:'/search',desc:'联网查网页、百科与论文索引，仅发送公开关键词',sample:'/search ' },
    { cmd: '/diagnose', desc: '查看学习概况和画像缺口', sample: '/diagnose' },
    { cmd: '/memory', desc: '在设置中管理长期记忆', sample: '/memory ' },
    { cmd: '/agent', desc: '查看设置中的 Agent 架构', sample: '/agent' },
    { cmd: '/brain', desc: '打开 3D 脑区模型（可加脑区名，如 /brain 海马）', sample: '/brain ' },
    { cmd: '/calendar', desc: '打开月视图学习日历与每日打卡', sample: '/calendar' },
    { cmd: '/kb', desc: '打开知识库（可加关键词）', sample: '/kb ' },
    { cmd: '/quiz', desc: '打开刷题与 AI 模拟', sample: '/quiz' },
    { cmd: '/mistakes', desc: '打开错题本与 AI 错因复盘', sample: '/mistakes' },
    { cmd: '/tasks', desc: '管理定时任务', sample: '/tasks' },
    { cmd: '/mixed', desc: '打开 2×2 混合实验设计交互图解', sample: '/mixed' },
    { cmd: '/status', desc: '查看今日 312 学习概况与到期考点', sample: '/status' },
    { cmd: '/compact', desc: '压缩当前长会话的早期上下文为摘要', sample: '/compact' },
    { cmd: '/export', desc: '立即导出学习快照', sample: '/export' }
  ]

  const WORKSPACE_TOOLS = [
    ['calendar', '日历', 'date', '月 / 周 / 日视图与掌握规划'],
    ['quiz', '刷题', 'pen', '真题、AI 模拟题与阅卷'],
    ['interview', '复试', 'interview', '模拟面试、专项练习与追问复盘'],
    ['admissions', '院校追踪', 'grid', '对照往年分数与招生要求'],
    ['mistakes', '错题本', 'alert', '错题收录、AI 归因与变式验收'],
    ['reading', '拾页', 'stack', '剪藏、标注与资料问答'],
    ['kb', '知识库', 'book', '三库导图、Markdown 节点与双链']
  ]

  const STARTER_CARDS = [
    {
      tag: '主动摸底建档',
      title: '3 分钟摸底，配置我的考研方向与学习状况画像',
      prompt: '请结合我目前本地的学习状况，通过简短自然的对话摸底，帮我配置目标考研专业、考试科目与考期，并建立准确的学习状况画像。'
    },
    {
      tag: '3D 解剖联动',
      title: '用 3D 脑模型带我区分海马和杏仁核',
      prompt: '请帮我在右侧打开 3D 脑模型透视视图聚焦到海马，结合 H.M. 病例讲清海马与杏仁核的高频区别，然后考我一道题。'
    },
    {
      tag: '智能排日历 + 定时',
      title: '帮我安排明天 2 小时计划并设晚间复盘提醒',
      prompt: '先查看我目前的学习概况与待掌握目标，帮我在明天上午 9:00 安排 2 小时学习计划写入日历，并设一个每天 21:00 的晚间复盘提醒。'
    },
    {
      tag: '本地体检 · 离线可用',
      title: '体检我目前的各科薄弱项与画像缺口',
      prompt: '/diagnose'
    }
  ]

  // Safe lightweight Markdown renderer (escapes HTML first!)
  function renderMd(raw,m) {
    const safe = esc(String(raw || ''))
    const lines = safe.split('\n')
    let html = '', inUl = false, inOl = false
    const inline = s => s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[(\d+)\]/g, (label,n)=>{
        if(!m.reading)return '<sup class="cite">'+label+'</sup>'
        const ref=m.reading.refs.find(r=>r.n===+n)
        return ref?'<button class="reading-cite" data-cite="'+ref.n+'" data-mid="'+m.id+'" title="'+esc(ref.title+' · '+ref.loc)+'">'+label+'</button>':'<small class="muted">'+label+' 无对应来源</small>'
      })
    const closeLists = () => {
      if (inUl) { html += '</ul>'; inUl = false }
      if (inOl) { html += '</ol>'; inOl = false }
    }
    for (const line of lines) {
      if (/^https?:\/\/[^\s"<>]+$/.test(line)) {closeLists();html+='<a target="_blank" rel="noopener noreferrer" href="'+line+'">打开来源 ↗</a>';continue}
      if (/^###\s+/.test(line)) { closeLists(); html += '<h4>' + inline(line.replace(/^###\s+/, '')) + '</h4>'; continue }
      if (/^##\s+/.test(line)) { closeLists(); html += '<h3>' + inline(line.replace(/^##\s+/, '')) + '</h3>'; continue }
      if (/^>\s*/.test(line)) { closeLists(); html += '<blockquote>' + inline(line.replace(/^>\s*/, '')) + '</blockquote>'; continue }
      if (/^[-•*]\s+/.test(line)) {
        if (inOl) { html += '</ol>'; inOl = false }
        if (!inUl) { html += '<ul>'; inUl = true }
        html += '<li>' + inline(line.replace(/^[-•*]\s+/, '')) + '</li>'
        continue
      }
      if (/^\d+\.\s+/.test(line)) {
        if (inUl) { html += '</ul>'; inUl = false }
        if (!inOl) { html += '<ol>'; inOl = true }
        html += '<li>' + inline(line.replace(/^\d+\.\s+/, '')) + '</li>'
        continue
      }
      closeLists()
      if (!line.trim()) html += '<div class="md-gap"></div>'
      else html += '<p>' + inline(line) + '</p>'
    }
    closeLists()
    return html
  }

  function renderSidebar() {
    if (!S) return
    const curKey = activeCanvasKey()
    const tp = savedPlan(S.today)
    const leftToday = tp ? tp.items.filter(x => !x.done&&x.kind!=='休息').length : 0
    const retryCnt = wrong().length + (S.learning?.retries?.length || 0) + (S.learning?.drills?.length || 0)
    const kbCnt = (S.desk?.list || []).filter(t => !t.archived).length
    const needsRecal = !!S.calendar?.recalibration?.needsRecalibration
    const mbActive = S.mistakes?.stats?.active || 0
    const badgeFor = ck => {
      if (ck === 'calendar' && needsRecal) return `<small class="is-alert">校准</small>`
      if (ck === 'calendar' && leftToday) return `<small>${leftToday}</small>`
      if (ck === 'mistakes' && mbActive) return `<small class="is-alert">${mbActive}</small>`
      if (ck === 'admissions' && S.admissions?.rows.some(r=>r.changed)) return '<small class="is-alert">待核对</small>'
      if (ck === 'kb' && kbCnt) return `<small>${kbCnt}</small>`
      return ''
    }
    const menu=([ck,label,ic,tip,subBadge])=>`<button type="button" class="h-tool-btn${curKey===ck?' on':''}" data-canvas="${ck}" title="${esc(tip||label)}">${icon(ic,16)}<span>${esc(label)}</span>${subBadge!==undefined?(subBadge?`<small>${esc(subBadge)}</small>`:''):badgeFor(ck)}</button>`
    const spPages=(S.examProfile?.subjectPages||[]).map(p=>{
      const ic=p.id==='major'?'grid':p.id==='foreign'?'star':'stack'
      const badge=p.id==='major'?(p.slots?.length>1?p.slots.length+' 门':p.shortTitle.replace(/\s+/g,'')):p.id==='politics'?'101':''
      return ['subject:'+p.id,p.title,ic,p.subtitle,badge]
    })
    const spHead=`<div class="h-subsec-row"><span>我的科目页</span><button type="button" class="h-subsec-edit" data-do="path:exam" title="修改考研科目">改科目</button></div>`
    const home = !canvasOpen&&!chatMessages.length
    const dashboard=`<button type="button" id="openDashboard" class="h-tool-btn${home?' on':''}" ${home?'aria-current="page"':''}>${icon('chart',16)}<span>仪表盘</span></button>`
    $('#hTools').innerHTML=dashboard+WORKSPACE_TOOLS.map(menu).join('')+spHead+(spPages.length?spPages.map(menu).join(''):'<button type="button" class="h-tool-btn" data-do="path:exam">'+icon('grid',16)+'<span>确认考研科目…</span></button>')
    $('#hQuickCanvas').innerHTML=''
    const sessions = S.sessions || []
    $('#hSessions').innerHTML = sessions.length
      ? sessions.map(s => `<div class="h-sess-row${s.id === currentSessionId ? ' on' : ''}"><button type="button" class="h-sess-btn" data-sess="${esc(s.id)}"><span>${esc(s.title)}</span></button><button type="button" class="h-sess-del" data-del-sess="${esc(s.id)}" title="删除会话" aria-label="删除会话">×</button></div>`).join('')
      : '<small class="h-empty-sess">还没有历史会话</small>'
  }

  function renderToolCard(t) {
    const isRunning = t.status === 'running'
    const stateIcon = isRunning ? '<i class="t-spin"></i>' : t.isError ? '<i class="t-st err">✕</i>' : '<i class="t-st ok">✓</i>'
    const canvasData = t.canvas ? esc(JSON.stringify(t.canvas)) : ''
    return `<details class="tool-step${t.isError ? ' is-err' : ''}${isRunning ? ' is-run' : ''}">
      <summary>${stateIcon}<b>${esc(t.label || t.name)}</b><span class="tool-sum">${esc(t.summary || (isRunning ? '执行中…' : '已完成'))}</span>${t.canvas ? '<button type="button" class="tool-open" data-open-canvas="' + canvasData + '">查看 ↗</button>' : ''}</summary>
      ${t.args && Object.keys(t.args).length ? '<pre class="tool-args">' + esc(JSON.stringify(t.args, null, 2)) + '</pre>' : ''}
    </details>`
  }

  function renderWelcome() {
    if(canvasOpen){
      const curDay=typeof planDate==='function'?planDate():S.today
      const curYm=typeof window.calViewedMonth==='function'?window.calViewedMonth():curDay.slice(0,7)
      const curWk=typeof window.calViewedWeek==='function'?window.calViewedWeek():curDay
      const cv=window.getCalView?.()||'month'
      const rmPlan=(S.calendar?.roadmap||{})[curYm]||null
      const recal=S.calendar?.recalibration||{}
      const curCard=view===5&&kbView==='card'?item(kbId):null
      const curBrain=view===10&&section===0&&typeof brainById==='function'?brainById(region):null
      const calChips=[]
      if(cv==='month'){
        if(recal.needsRecalibration)calChips.push(['新月校准 '+recal.currentMonth+' 目标','请结合当前掌握度、错题与上月遗留，重新校准 '+recal.currentMonth+' 的掌握目标与月考并写入日历。'])
        else if(!recal.hasRoadmap)calChips.push(['规划考前逐月掌握目标','请为我制定从本月到明年 312 考研的逐月掌握规划并写入日历：落到掌握什么与验收标准，每月配月考，阶段考因人而异。'])
        else calChips.push(['按现状调整 '+curYm+' 月规划','请结合近期错题与完成度，评估并调整 '+curYm+' 及后续月份的掌握目标和考试节点。'])
        if(rmPlan)calChips.push(['主持 '+Number(curYm.slice(5))+' 月掌握度月考','现在开始 '+curYm+' 月考，请围绕本月掌握目标先出检验题（不泄底），答完按 312 规则批改并记录成绩。'])
        calChips.push(['把本月拆解到本周规划','请把 '+curYm+' 未完成掌握目标拆解为本周（'+curWk+'）的周掌握目标并写入周视图。'])
      }else if(cv==='week'){
        calChips.push(['拆解本周掌握目标','请承接本月规划，帮我制定 '+curWk+' 这一周的掌握目标与周小测，直接写入周视图。'])
        calChips.push(['为明天排 2 小时日程','请围绕本周未掌握目标，帮我为明天排 2 小时学习时段并写入日历。'])
        calChips.push(['复盘本周执行与薄弱项','请查看本周日历打卡与错题，指出最需要补强的一个掌握点。'])
      }else{
        calChips.push(['排 '+curDay.slice(5)+' 的 2 小时日程','请紧扣本周/本月待掌握目标与到期考点，帮我为 '+curDay+' 排 2 小时日程并写入日历。'])
        calChips.push(['设 21:00 晚间复盘提醒','请创建一个每天 21:00 的晚间排课与复盘定时提醒。'])
      }
      const calTitle=cv==='month'?(recal.needsRecalibration?'新月校准':'月度规划'):cv==='week'?'本周规划':'今日安排'
      const cards={
        15:{tag:'复试',title:'准备好开口了吗？',body:'练习记录留在本机。',chips:[]},
        14:readingHasSource()?{
          tag:'拾页 · 仅依据所选资料',title:readingSelection().length>1?'从哪里看出区别？':'这段会怎么考？',
          chips:[['找判断依据','哪条条件会改变判断？请引用原文。'],['辨析易混点','对照易混概念，给一个最小对比例，注明出处。']]
        }:{
          tag:'拾页',title:'想读哪一段？',body:'勾选资料或划选正文。',chips:[]
        },
        11:{
          tag:({month:'月视图 '+curYm,week:'周视图 '+curWk.slice(5),day:'日视图 '+curDay.slice(5)})[cv],
          title:calTitle,body:'',chips:calChips.slice(0,3).map(([l,p])=>[l.slice(0,10),p])
        },
        5:(()=>{
          const vm=typeof activeKbVaultMeta==='function'?activeKbVaultMeta():{id:'major',name:'知识库'}
          return {
            tag:vm.name+(curCard?' · '+curCard.subject:''),
            title:curCard?curCard.name:vm.name,
            body:'',
            chips:curCard?[
              ['按我的进度讲','请讲讲「'+curCard.name+'」，从我最可能卡住的一步开始，讲完让我自己试。'],
              ['闭卷抽背','围绕「'+curCard.name+'」先提 1 个闭卷开放问题，不要剧透答案。'],
              ['找关联真题','请检索与「'+curCard.name+'」最相关的真题与易混知识点，并用 link_knowledge 建立题目双链。']
            ]:[
              ['AI 智能建库',`请调用 analyze_uploaded_sources(vault="${vm.id}") 为我的「${vm.name}」挑选主干教材并构建或更新章节架构。`],
              ['补齐核心节点','请检查「'+kbSubj+' · '+kbChap+'」缺少的高频考点，帮我新建 Markdown 节点并建立题目双链。']
            ]
          }
        })(),
        2:quizTab===8?{
          tag:'闭卷抽背',title:'用自己的话说一遍',body:'',chips:[]
        }:quizTab===7?{
          tag:'只练一步',title:reentryTask?.result?'回看你的判断':'把题目拆小一点',
          body:reentryTask?.result?'':window.hasModelKey?.()?'想聊聊你的思路，随时问我。':'写一句你能确定的条件就可以。',
          chips:[]
        }:{
          tag:'刷题与模拟',
          title:'解题协同',
          body:'',
          chips:[
            ['给一条线索','针对右侧当前题目，只给一条审题思路线索，不要剧透答案。'],
            ['易混边界','帮我梳理这道题背后最容易混淆的两个概念，给一句判别口诀。'],
            ['复盘错因','查看我近期的错题本与高频错因，归纳薄弱点并写入长期记忆。']
          ]
        },
        13:{
          tag:'院校追踪',title:'报考信息核对',body:'',
          chips:[['对照历年分数','请读取当前院校档案，对照各年的复试线和拟录取初试最低分，标明口径差异和缺失项。'],['检查招生变化','检查当前院校公告，逐条对照招生要求和参考书目。年份与专业未核实的内容保留待查。']]
        },
        12:{
          tag:'错题本',
          title:'先回想，再核对',
          body:'',
          chips:[
            ['高频错因复盘','我最近重复出现的错因有哪些？挑一个说说下次怎么判断。'],
            ['按错因出变式','请读取我错题本里重复出错的题，针对同一错因引导我用 AI 模拟题做一次迁移验收。'],
            ['写进本周目标','请结合我错题本的高频错因，把攻克这些薄弱点写进本周掌握规划。']
          ]
        },
        10:(()=>{
          const sp=(S?.examProfile?.subjectPages||[]).find(p=>p.id===activeSubjectPage)||S?.examProfile?.subjectPages?.[0]
          const br=(S?.courseBriefs||{})[sp?.id||'major']||{}
          const cname=sp?.subtitle||sp?.title||'本门课程'
          const hasBrief=!!br.updatedAt
          const isBrain=subjectSubTab==='brain3d'&&curBrain
          if(isBrain){
            return {
              tag:'3D 脑区 · '+curBrain.name,
              title:curBrain.name,
              body:'',
              chips:[
                ['病例精讲','结合经典病例讲透「'+curBrain.name+'」功能，并刻意对比易混相邻脑区。'],
                ['定位自测','请帮我在右侧开启 3D 脑区定位自测模式。']
              ]
            }
          }
          return {
            tag:sp?.title||'科目页',
            title:cname,
            body:'',
            chips:[
              [hasBrief?'刷新课程档案':'联网建课程档案',`请调用 web_search 联网调研「${cname}」（pageId="${sp?.id||'major'}"）当下主流教材、历年真题特点、试卷考试形式与题型分值，然后调用 save_course_brief(pageId="${sp?.id||'major'}", ...) 写入本页档案（不放进个人记忆），并在对话里简要建议可选模块由我决定是否开启。`],
              ['建本科知识库',`请调用 analyze_uploaded_sources 检查我上传的「${cname}」资料，挑出最适合做大架构的主干教材帮我整理知识库。`],
              ['出本科模拟题',`我想练习「${cname}」的 AI 模拟题，请加载 item-writer 并打开对应轨道的 AI 模拟题面板。`]
            ]
          }
        })()
      }
      const c=cards[view]||cards[11]
      return '<div class="ctx-copilot"><span class="ctx-tag">'+esc(c.tag)+'</span><h2>'+esc(c.title)+'</h2>'+(c.body?'<p>'+esc(c.body)+'</p>':'')+'<div class="ctx-chips">'+
        c.chips.map(([label,prompt])=>`<button type="button" class="ctx-chip" data-ctx-prompt="${esc(prompt)}"><span>${esc(label)}</span><i>↗</i></button>`).join('')+
      '</div></div>'
    }
    return nextStep()
  }

  function renderPlanCard(steps) {
    if (!steps?.length) return ''
    const done = steps.filter(s => s.status === 'done').length
    return `<div class="plan-card"><div class="plan-head"><b>执行计划</b><small>${done}/${steps.length}</small></div><div class="plan-steps">${steps.map(s => `<div class="plan-step st-${s.status}"><i class="p-dot"></i><span>${esc(s.title)}</span></div>`).join('')}</div></div>`
  }

  function renderMessages() {
    const host = $('#hMessages')
    const oldTop=host.scrollTop,follow=host.scrollHeight-host.clientHeight-oldTop<48||host.dataset.sid!==currentSessionId
    host.dataset.sid=currentSessionId
    if (!chatMessages.length) {
      $('#chatTitle').textContent=canvasOpen?'新对话':'学习仪表盘'
      host.innerHTML = renderWelcome()
      return
    }
    host.innerHTML = '<div class="h-thread">' + chatMessages.map(m => {
      if (m.role === 'user') {
        return `<div class="msg msg-user"><div class="msg-bubble">${renderUserText(m.content)}</div></div>`
      }
      const tools=(m.tools||[]).filter(t=>t.name!=='memory_engine')
      return `<div class="msg msg-ai">
        <div class="msg-avatar">${icon('star', 15)}</div>
        <div class="msg-body">
          ${m.loopStatus && m.streaming ? '<div class="loop-status"><i class="t-spin"></i><span>' + esc(m.loopStatus) + '</span></div>' : ''}
          ${m.plan?.length ? renderPlanCard(m.plan) : ''}
          ${tools.length ? '<div class="tool-list">' + tools.map(renderToolCard).join('') + '</div>' : ''}
          <div class="msg-md">${m.content ? renderMd(m.content,m) : (m.streaming && !m.loopStatus ? '<span class="typing">正在思考…</span>' : '')}</div>
          ${m.reading&&!m.reading.refs.length?'<small class="muted">本次回复没有可定位的引文</small>':''}
          ${!m.streaming && m.content ? `<div class="msg-actions">
            ${m===chatMessages.at(-1)&&m.invite&&m.invite===S.learning.reentry?.ref&&!(view===2&&quizTab===7)?btn('一起读这道题','step:open','on'):''}
            ${m.canvas ? '<button type="button" class="link" data-open-canvas="' + esc(JSON.stringify(m.canvas)) + '">查看详情 ↗</button>' : ''}
            ${m===chatMessages.at(-1)&&m.reading?.selection?.length?`<button type="button" class="link" data-resume-reading>继续研读${m.reading.selection.some(s=>s.id.startsWith('mistake:'))?'（含错答）':''}</button>`:''}
            <button type="button" class="link" data-save-msg="${m.id || 0}">存到知识库</button>
          </div>` : ''}
        </div>
      </div>`
    }).join('') + '</div>'
    host.scrollTop = follow ? host.scrollHeight : oldTop
  }

  // Streaming text should not rebuild the entire history or close earlier tool details.
  function updateReply(message) {
    const host=$('#hMessages'), body=host.querySelector('.msg-ai:last-child .msg-body')
    if (!body||chatMessages.at(-1)!==message) return renderMessages()
    const follow=host.scrollHeight-host.clientHeight-host.scrollTop<48
    body.querySelector('.loop-status')?.remove()
    body.querySelector('.msg-md').innerHTML=renderMd(message.content,message)
    if (follow) host.scrollTop=host.scrollHeight
  }

  function updateBell() {
    if (!S) return
    const unread = S.tasks?.unread || 0
    $('#bell').innerHTML = icon('bell', 16) + '<span>提醒</span>' + (unread ? '<i class="bell-badge">' + unread + '</i>' : '')
    renderNotifPopover()
  }

  function renderNotifPopover() {
    const pop = $('#notifPop')
    if (!pop || pop.hidden || !S) return
    const logs = S.tasks?.logs || [], unread = S.tasks?.unread || 0
    pop.innerHTML = `<div class="notif-head"><b>定时提醒与执行记录</b><div>${unread ? '<button type="button" class="link" data-notif="ackall">全部已读</button>' : ''}<button type="button" class="link" data-notif="manage">管理定时 →</button></div></div>
      <div class="notif-list">${logs.length ? logs.slice(0, 10).map(l => `<button type="button" class="notif-item${l.read ? '' : ' unread'}" data-notif="go:${l.id}:${l.target}"><div class="row"><b>${esc(l.title)}</b><small>${esc(l.firedAt)}</small></div><p>${esc(l.summary)}</p></button>`).join('') : '<p class="muted" style="padding:14px;text-align:center">暂无触发记录</p>'}</div>`
  }

  function showAlarmBanner(log) {
    const b = $('#alarmBanner')
    if (!b || !log) return
    b.hidden = false
    b.innerHTML = `<div class="alarm-inner"><div class="alarm-dot"></div><div class="alarm-copy"><b>⏰ ${esc(log.title)}</b><p>${esc(log.summary)}</p></div><div class="alarm-ops"><button type="button" class="primary" data-alarm="go:${log.id}:${log.target}">前往查看</button><button type="button" data-alarm="close:${log.id}">知道了</button></div></div>`
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try { new Notification('研pi · ' + log.title, { body: log.summary }) } catch {}
    }
  }

  function jumpTaskTarget(target) {
    $('#notifPop').hidden = true
    $('#alarmBanner').hidden = true
    if (target === 'home') return closeCanvas()
    const map = { calendar: { view: 'calendar' }, quiz: { view: 'quiz', tab: 0 }, brain: { view: 'brain' }, kb: { view: 'kb' } }
    openCanvasDirective(map[target] || { view: 'calendar' })
  }

  async function runLocalSlash(raw) {
    const parts = raw.trim().split(/\s+/)
    const cmd = parts[0].toLowerCase()
    const arg = parts.slice(1).join(' ').trim()

    let reply = '', toolLabel = '', summary = '', canvas = null

    if (cmd === '/search') {
      if(!arg){toast('输入 /search 加公开关键词');return true}
      toast('正在联网检索…')
      const result=await api('web-search',{query:arg})
      reply=result.reply;toolLabel='联网搜索';summary=arg
    } else if (cmd === '/memory' || cmd === '/agent' || cmd === '/tasks' && !arg) {
      if (cmd === '/memory') memPreviewQuery=arg
      await showSettings(cmd === '/memory' ? 1 : cmd === '/agent' ? 4 : 'tasks')
      return true
    } else if (cmd === '/diagnose') {
      const k = await api('harness/kit', { op: 'inspect', uiContext: window.getUiContext?.() })
      const d = k.diagnostic
      toolLabel = '考生学习状况体检'
      summary = `覆盖 ${d.totalSeen}/${d.totalTopics} · 待补画像 ${d.profileGaps.length} 项`
      reply = `### 312 考生当前学习状况体检（${d.today}）\n` +
        `- **整体覆盖**：已练 ${d.totalSeen}/${d.totalTopics} 考点（已通关 ${d.totalPassed}），当前到期复习 **${d.dueCount}** 项\n` +
        `- **答题与错因**：${d.errors.accuracyPct != null ? `选择题正确率 **${d.errors.accuracyPct}%**，高信心错 ${d.errors.highConfWrong} 道` : '暂无选择题记录'}${d.errors.weakBrains.length ? `；薄弱脑区：${d.errors.weakBrains.join('、')}` : ''}\n` +
        `- **近 7 天执行节奏**：${d.rhythm.adherencePct != null ? `已排 ${d.rhythm.plannedDays7d} 天，完成率 **${d.rhythm.adherencePct}%**（${d.rhythm.doneSlots7d}/${d.rhythm.totalSlots7d} 段）` : '近 7 天尚未在日历排课'}\n` +
        (d.profileGaps.length ? `\n**还需了解的画像缺口（${d.profileGaps.length} 项）**：\n` + d.profileGaps.map(g => `- ${g}`).join('\n') + `\n\n接入模型后，直接告诉我你的目标考期、备考阶段和最头疼的学科，我会自动调用 \`update_learner_model\` 为你建档并同步倒计时！` : '\n基础画像已完善，可在「设置 → 学习画像」中调整。')
    } else if (cmd === '/compact') {
      if (!currentSessionId) { toast('当前还没有可压缩的会话'); return true }
      const r = await api('sessions', { op: 'compact', sessionId: currentSessionId })
      toast(r.summary ? '已压缩早期对话为上下文摘要' : '当前会话较短，无需压缩')
      return true
    } else if (cmd === '/brain') {
      const hit = arg ? BRAIN_STRUCTURES.find(b => b.name.includes(arg) || b.en.toLowerCase().includes(arg.toLowerCase())) : null
      canvas = { view: 'brain', regionId: hit ? hit.id : region, preset: hit?.preferCut ? 'sagittal' : hit?.preferXray ? 'xray' : '' }
      toolLabel = '打开 3D 脑区模型'
      summary = hit ? '已聚焦 3D 脑区：' + hit.name : '已打开 3D 脑区模型'
      reply = hit
        ? `已在右侧 3D 脑模型中聚焦 **${hit.name}（${hit.en}）**：\n- **位置**：${hit.location}\n- **功能**：${hit.func}\n- **312 提示**：${hit.examTip}`
        : '已在右侧打开 **3D 解剖脑模型**，可 360° 拖拽旋转、切换矢状切面或透视深层，也可以点「定位自测」做 312 病例定位挑战。'
    } else if (cmd === '/calendar') {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : S.today
      canvas = { view: 'calendar', day }
      const p = savedPlan(day)
      toolLabel = '打开学习日历'
      summary = p ? `${day} 已有 ${p.items.length} 段安排` : `已打开 ${day} 学习日历`
      reply = p
        ? `已在右侧打开 **${day}** 的学习日历（已完成 ${p.items.filter(x => x.done).length}/${p.items.length} 段）：\n` + p.items.map((x, idx) => `${idx + 1}. **${x.kind}** · ${topicName(x)}（${x.min} 分钟）${x.done ? ' ✓' : ''}`).join('\n')
        : `已在右侧打开学习日历（定位到 **${day}**），你可以直接在右侧点击任意日期编排，或直接告诉我「帮我明天上午安排两小时复习发展心理学」。`
    } else if (cmd === '/kb') {
      filter = arg;kbBrowse=true
      canvas = { view: 'kb', kbView: 'card' }
      toolLabel = '打开知识库树'
      summary = arg ? `按「${arg}」筛选知识库` : '已打开知识库'
      reply = arg ? `已在右侧知识库树中按关键词 **「${arg}」** 筛选相关考点与笔记。` : '已在右侧打开 **知识库树**（按 312 七科折叠目录组织，支持个人笔记、`[[双向链接]]` 和本地资料导入）。'
    } else if (cmd === '/quiz') {
      canvas = { view: 'quiz', tab: 0 }
      toolLabel = '打开刷题工作区'
      summary = '已打开刷题与 AI 模拟'
      reply = '已在右侧打开 **刷题与阅卷**。'
    } else if (cmd === '/mistakes') {
      canvas = { view: 'mistakes' }
      const st = S.mistakes?.stats || {}
      toolLabel = '打开错题本'
      summary = `待回看 ${st.active || 0} 题 · 高信心错 ${st.highConf || 0}`
      reply = `已在右侧打开 **错题本**（待回看 **${st.active || 0}** 题，今日复测 **${st.dueToday || 0}** 题）。点击任意错题的「AI 诊断」「变式验收」或直接把错题发给我，我帮你归因并同步沉淀。`
    } else if (cmd === '/mixed') {
      canvas = { view: 'mixed' }
      toolLabel = '打开 2×2 混合设计图解'
      summary = '已打开交互式折线图'
      reply = '已在右侧打开 **2 × 2 混合实验设计交互图解**，拖动甲乙两组后测均分滑块即可直观观察交互作用（两条折线是否平行）。'
    } else if (cmd === '/tasks') {
      const mins = Number(arg)
      if (Number.isInteger(mins) && mins >= 1 && mins <= 360) {
        const dt = new Date(Date.now() + mins * 60000)
        const onceDay = [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, '0'), String(dt.getDate()).padStart(2, '0')].join('-')
        const hhmm = String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0')
        S.tasks = await api('tasks', { op: 'create', title: mins + ' 分钟专注倒计时提醒', action: 'remind', target: 'calendar', time: hhmm, repeat: 'once', onceDay, note: '专注时段结束，起来活动一下' })
        updateBell()
        toolLabel = '创建快捷定时提醒'
        summary = `已设定 ${hhmm} 提醒（${mins} 分钟后）`
        reply = `已为你设定 **${mins} 分钟后（${hhmm}）** 的单次提醒，到点会弹出提醒通知。`
      } else {
        toast('请输入 1 至 360 的整数分钟数，例如 /tasks 25')
        return true
      }
    } else if (cmd === '/export') {
      const r = await api('export')
      canvas = { view: 'kb', kbView: 'files' }
      toolLabel = '导出 Obsidian 快照'
      summary = '已导出三页 Markdown 到 312-Vault'
      reply = `已将当前资料、七科考点、错题和复习计划导出为 Obsidian 三页快照：\n\`${r.folder}\``
    } else if (cmd === '/status') {
      S = await api('state')
      const seen = S.desk.list.filter(x => x.count).length
      const due = S.learning.dueKs.length
      const wr = wrong().length
      const tp = savedPlan(S.today)
      toolLabel = '读取学习概况'
      summary = `考点 ${seen}/${S.desk.list.length} · 待复习 ${due}`
      reply = `### 今日 312 学习概况（${S.today}）\n- **今日日程**：${tp ? `已完成 ${tp.items.filter(x => x.done).length}/${tp.items.length} 段` : '尚未安排（可说「帮我安排今天学习」或输入 `/calendar`）'}\n- **考点进度**：已练 ${seen} / ${S.desk.list.length}，当前到期复习 **${due}** 项\n- **刷题与错题**：累计内置选择题 ${S.total} 次，近期错题 ${wr} 道\n- **定时任务**：开启 ${(S.tasks?.items || []).filter(x => x.enabled).length} 个`
    } else {
      return false
    }

    const toolEntry = { id: 'local-' + Date.now(), name: cmd.slice(1), label: toolLabel, args: arg ? { arg } : {}, status: 'done', summary, isError: false, canvas }
    const saved = await api('sessions', { op: 'local', sessionId: currentSessionId, title: raw.slice(0, 26), userText: raw, reply, tools: [toolEntry], canvas })
    currentSessionId = saved.sessionId
    S.sessions = saved.sessions
    $('#chatTitle').textContent = (S.sessions.find(s => s.id === currentSessionId)?.title) || raw.slice(0, 26)
    chatMessages.push({ role: 'user', content: raw }, saved.message)
    renderMessages()
    renderSidebar()
    if (canvas && !(view===2 && cmd==='/export')) openCanvasDirective(canvas)
    return true
  }

  async function sendMessage(textOverride, help=null, teaching=null) {
    if (streaming) {
      if(textOverride!==undefined)return toast('请等待当前回复结束')
      if (activeRunId) {
        api('harness/abort', { runId: activeRunId }).catch(() => {})
        toast('正在停止当前 Agent 循环…')
      }
      return
    }
    const input = $('#hInput')
    const raw = String(textOverride ?? input.value).trim()
    if (!raw) return
    $('#slashPop').hidden = true
    const restoreDraft=()=>{
      if(textOverride===undefined&&!input.value){input.value=raw;autoResizeInput()}
    }
    const clearDraft=()=>{if(textOverride===undefined){input.value='';autoResizeInput()}}

    const search=raw.match(/^(?:请|帮我|请帮我)?(?:联网搜索|联网查一下|联网查|上网搜一下|上网搜索|网上查一下)[：: \t]*(.+)$/u)
    const scoped=view===14&&readingSelection().length
    if(!scoped&&!mentionedNodes.length&&/^(?:请|帮我|开始|来一轮)?(?:今日|今天|错题|易错点)?抽背[！!。]?$/.test(raw)){
      clearDraft()
      return recallAction(/错题|易错点/.test(raw)?'rec:weak':'rec:today')
    }
    if(scoped&&!readingHasSource())return toast('请再选一份知识点、讲义或收藏作为依据')
    if(scoped&&(search||raw.startsWith("/")||mentionedNodes.length))return toast("请先清除拾页选区，再使用搜索、指令或 @ 节点")
    if(search&&!window.hasModelKey?.()){clearDraft();return runLocalSlash('/search '+search[1])}
    if (raw.startsWith('/')) {
      const handled = await runLocalSlash(raw)
      if (handled){clearDraft();return}
    }

    if (!window.hasModelKey?.()) {
      showSettings()
      toast('填写密钥后即可继续对话')
      return
    }

    const stop=/别.{0,6}(?:出题|练|做题|劝|推题)|不想.{0,4}(?:做(?!错)|练|刷)|想休息|只想聊|今天到这|先停/.test(raw)
    const elsewhere=mentionedNodes.length||/模拟阅卷|批改|复盘错题|打开|安排|制定|计划|导入|换个话题|换一题|查一下|保存|设置/.test(raw)
    const followsStep=view===2&&quizTab===7&&/不敢|怕.{0,5}错|^我(?:觉得|认为|选|看到|想的|理解|注意到)|^因为|^所以|^是不是|^先看|条件|依据|对吗|怎么办|下一步/.test(raw)
    if(!scoped&&!help&&!teaching&&!search&&!stop&&!elsewhere&&(followsStep||/提示|线索|第\s*\d+\s*题|这(?:道|个)?题|怎么做|怎么选|思路|卡住|不敢做|怕做错|怕再错|怕又错|无从下手|不知.{0,4}下手|不会做|讲题|选项|解析|我选|为什么|答案|帮我做|怎么解|选[Ａ-ＦA-F]|讲一下|讲解一下|怎么判断|给我讲讲/.test(raw))){
      help=currentExercise()
    }
    // While focused, mirror this answer beside the exercise without leaving full screen.
    let inline
    if(help?.button&&(fsPane==='canvas'||matchMedia('(max-width: 680px)').matches)){
      const row=help.button.closest('#hint,.eq-ops,.kb-q-ops,.row,.aig-ans-bar,.step-tools')||help.button
      inline=row?.nextElementSibling
      if(!inline?.matches('.inline-hint')){
        inline=document.createElement('div')
        inline.className='inline-hint'
        inline.setAttribute('role','status')
        row.after(inline)
      }
      inline.textContent='正在准备线索…'
    }
    clearDraft()
    const initialPage=$('#page').firstElementChild
    let receivedHint=false
    function markHint(){
      if(!help||receivedHint)return
      receivedHint=true
      if(help.ref||initialPage===$('#page').firstElementChild)help.mark()
    }
    streaming = true
    activeRunId = 'run-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
    $('#hSendBtn').disabled = false
    $('#hSendBtn').textContent = '⏹ 停止'
    $('#hSendBtn').classList.add('is-stop')

    const sendMentionKs = mentionedNodes.map(n => n.k)
    mentionedNodes = []
    renderMentionStrip()
    if ($('#mentionPop')) $('#mentionPop').hidden = true
    const userMsg = { role: 'user', content: raw }
    const aiMsg = { role: 'assistant', content: '', tools: [], plan: null, canvas: null, loopStatus: scoped?'正在研读所选资料…':'正在思考…', streaming: true }
    chatMessages.push(userMsg, aiMsg)
    $('#hMessages').scrollTop=$('#hMessages').scrollHeight
    renderMessages()

    try {
      const cfg = window.providerConfig?.() || { model: 'deepseek-flash', baseUrl: '' }
      const res = await fetch('/harness/stream', {
        method: 'POST',
        headers: { 'X-Study': $('meta[name=token]').content, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: activeRunId,
          sessionId: currentSessionId,
          message: raw,
          key: $('#key').value,
          model: cfg.model,
          baseUrl: cfg.baseUrl,
          mentionedKs: sendMentionKs,
          uiContext: help ? {canvas:'quiz',hintBody:help.body,reentryRef:help.ref} : teaching || (view===2?{...window.getUiContext(),review:currentReview()}:window.getUiContext?.()||null)
        })
      })
      if (!res.ok) throw new Error('请求失败 (' + res.status + ')')

      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const blocks = buf.split('\n\n')
        buf = blocks.pop() || ''
        for (const blk of blocks) {
          let ev = 'message', dataStr = ''
          for (const line of blk.split('\n')) {
            if (line.startsWith('event: ')) ev = line.slice(7).trim()
            else if (line.startsWith('data: ')) dataStr += line.slice(6)
          }
          if (!dataStr) continue
          const data = JSON.parse(dataStr)
          if (ev === 'session') {
            if (data.runId) activeRunId = data.runId
            currentSessionId = data.session.id
            S.sessions = data.sessions
            $('#chatTitle').textContent = data.session.title
            renderSidebar()
          } else if (ev === 'reentry_offer') {
            aiMsg.invite=data.ref
          } else if (ev === 'loop_phase') {
            aiMsg.loopStatus = data.phase === 'reflecting'
              ? '正在整理学习记录…'
              : scoped?'正在研读所选资料…':data.phase==='acting'?'正在查阅…':data.turn===1?'正在思考…':'正在整理回答…'
            renderMessages()
          } else if (ev === 'memory_updated') {
            kitCache=null
            renderMessages()
          } else if (ev === 'plan') {
            aiMsg.plan = data.steps || []
            renderMessages()
          } else if (ev === 'tool_start') {
            aiMsg.tools.push(data)
            renderMessages()
          } else if (ev === 'tool_end') {
            const t = aiMsg.tools.find(x => x.id === data.id)
            if (t) Object.assign(t, { status: data.isError ? 'error' : 'done', summary: data.summary, isError: data.isError, canvas: data.canvas })
            if (data.canvas && !['agent','tasks'].includes(data.canvas.view)) {
              aiMsg.canvas = data.canvas
              // A tool may suggest a destination, but never take over a student's work.
              if(view===13&&data.canvas.view==='admissions'&&data.canvas.draft&&!admissionDraft)openAdmissions(data.canvas)
              if (!help && !preferences.open && view!==2 && view!==5 && view!==13 && view!==14 && initialPage===$('#page').firstElementChild) {
                S = await api('state')
                if(initialPage===$('#page').firstElementChild && !preferences.open){
                  if(data.canvas.view==='calendar')refreshDayDraft(data.canvas.day)
                  openCanvasDirective(data.canvas)
                }
              }
            }
            renderMessages()
          } else if (ev === 'delta') {
            aiMsg.loopStatus = ''
            if(data.text?.trim())markHint()
            aiMsg.content += data.text || ''
            updateReply(aiMsg)
          } else if (ev === 'done') {
            aiMsg.streaming = false
            aiMsg.loopStatus = ''
            if(!data.aborted&&data.message?.content)markHint()
            aiMsg.id = data.message?.id
            aiMsg.reading = data.message?.reading
            if(data.message?.content)aiMsg.content=data.message.content
            if (data.message?.plan) aiMsg.plan = data.message.plan
            if (data.state) S = data.state
            if (data.sessions) S.sessions = data.sessions
            updateBell()
            renderSidebar()
            renderMessages()
            if(aiMsg.tools.some(t=>t.name==='configure_exam_profile')){
              window.syncBrandTag?.()
              kbSubj='';kbChap='';kbOpen=null
              if(canvasOpen&&view!==13&&!(view===5&&(kbMdEdit||kbView==='new')))render(view)
            }
            if(view===13&&!admissionDraft&&aiMsg.tools.some(t=>t.name==='track_admissions'))render(13)
            if(view===11 && aiMsg.tools.some(t=>['toggle_calendar_item','save_calendar_plan','save_monthly_roadmap','save_weekly_plan','update_exam_checkpoint'].includes(t.name))){
              refreshDayDraft(planDate())
              redraw()
            }
            if(view===5 && !kbMdEdit && kbView!=='new' && aiMsg.tools.some(t=>['patch_kb_section','save_note_or_card','link_knowledge'].includes(t.name))){
              render(5)
            }
          } else if (ev === 'error') {
            restoreDraft()
            aiMsg.streaming = false
            aiMsg.loopStatus = ''
            aiMsg.content = (aiMsg.content ? aiMsg.content + '\n\n' : '') + '⚠️ ' + (data.error || '执行出错')
            renderMessages()
          }
        }
      }
      if(aiMsg.streaming)throw Error('连接中断，请重试')
    } catch (e) {
      restoreDraft()
      aiMsg.streaming = false
      aiMsg.loopStatus = ''
      aiMsg.content += '\n⚠️ ' + (e.message || '连接失败')
      renderMessages()
    } finally {
      aiMsg.streaming = false
      aiMsg.loopStatus = ''
      if(inline){
        inline.textContent=aiMsg.content||'未收到提示，请重试'
        if(receivedHint)help.keepHint?.(aiMsg.content)
      }
      streaming = false
      activeRunId = ''
      $('#hSendBtn').disabled = false
      $('#hSendBtn').textContent = '发送 ↑'
      $('#hSendBtn').classList.remove('is-stop')
      renderMessages()
    }
  }

  function autoResizeInput() {
    const el = $('#hInput')
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(180, el.scrollHeight) + 'px'
  }

  function renderUserText(raw) {
    const safe = esc(String(raw || ''))
    const pool = (S?.desk?.list || []).filter(t => !t.archived)
    if (!pool.length) return safe
    const byName = new Map(pool.map(t => [t.name, t]))
    return safe.replace(/@([^\s@，。！？、,.;:?!（）()&lt;&gt;]{2,36})/g, (full, q) => {
      const hit = byName.get(q) || pool.find(t => t.name.includes(q) || q.includes(t.name))
      if (!hit) return full
      const cv = esc(JSON.stringify({ view: 'kb', k: hit.k }))
      return `<button type="button" class="chat-mention-pill" data-open-canvas="${cv}" title="点击打开「${esc(hit.name)}.md」">@${esc(q)}</button>`
    })
  }

  function renderMentionStrip() {
    const strip = $('#mentionStrip')
    if (!strip) return
    if (!mentionedNodes.length) { strip.hidden = true; strip.innerHTML = ''; return }
    strip.hidden = false
    strip.innerHTML = '<small class="m-strip-lbl">已引用节点：</small>' + mentionedNodes.map(n =>
      `<span class="m-chip"><b>@${esc(n.name)}</b><i>${esc(n.subject)}</i><button type="button" data-rm-mention="${n.k}" aria-label="移除引用">×</button></span>`
    ).join('')
  }

  function vaultLabelOf(v) {
    return ({ major: '专业课', foreign: '外语', politics: '政治' })[v] || '专业课'
  }

  function updateMentionMenu() {
    const inp = $('#hInput'), pop = $('#mentionPop')
    if (!inp || !pop || !S) return
    if(view===14&&readingSelection().length){pop.hidden=true;return}
    const pos = inp.selectionStart ?? inp.value.length
    const before = inp.value.slice(0, pos)
    const m = before.match(/(?:^|[\s，。！？、,.;:?!（）()【】])@([^\s@]{0,28})$/)
    if (!m) { pop.hidden = true; mentionRange = null; mentionItems = []; return }
    const q = m[1].trim().toLowerCase()
    const atPos = before.lastIndexOf('@')
    mentionRange = [atPos, pos]
    const pool = (S.desk?.list || []).filter(t => !t.archived && !t.demoOnly)
    const filtered = pool.filter(t => !q || [t.name, t.subject, t.chapter || ''].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || b.count - a.count)
      .slice(0, 8)
    mentionItems = filtered
    mentionIdx = 0
    if (!filtered.length) {
      pop.hidden = false
      pop.innerHTML = '<div class="mention-empty">知识库中暂无匹配节点（输入关键词筛选，或先去知识库新建/上传教材建库）</div>'
      return
    }
    $('#slashPop').hidden = true
    pop.hidden = false
    renderMentionPopHtml()
  }

  function renderMentionPopHtml() {
    const pop = $('#mentionPop')
    if (!pop) return
    pop.innerHTML = '<div class="mention-head"><span>引用知识库节点（↑↓ 选择 · Enter 确认）</span></div>' +
      mentionItems.map((t, idx) =>
        `<button type="button" class="mention-item${idx === mentionIdx ? ' on' : ''}" data-pick-mention="${t.k}">` +
        `<span class="mention-vtag">${esc(vaultLabelOf(t.vault))}</span>` +
        `<span class="mention-main"><b>${esc(t.name)}</b><small>${esc(t.subject)}${t.chapter ? ' · ' + esc(t.chapter) : ''}</small></span>` +
        `<span class="mm-md-tag">.md</span></button>`
      ).join('')
  }

  function pickMentionNode(kVal) {
    const t = (S?.desk?.list || []).find(x => x.k === Number(kVal))
    const inp = $('#hInput'), pop = $('#mentionPop')
    if (!t || !inp) return
    const [start, end] = mentionRange || [inp.value.length, inp.value.length]
    const inserted = '@' + t.name + ' '
    inp.value = inp.value.slice(0, start) + inserted + inp.value.slice(end)
    const nextPos = start + inserted.length
    inp.setSelectionRange(nextPos, nextPos)
    if (!mentionedNodes.some(x => x.k === t.k)) {
      if (mentionedNodes.length >= 4) mentionedNodes.shift()
      mentionedNodes.push({ k: t.k, name: t.name, subject: t.subject, chapter: t.chapter || '', vault: t.vault || 'major' })
    }
    if (pop) pop.hidden = true
    mentionRange = null; mentionItems = []
    renderMentionStrip()
    autoResizeInput()
    inp.focus()
  }

  function updateSlashMenu() {
    const val = $('#hInput').value
    const pop = $('#slashPop')
    if(view===14&&readingSelection().length){pop.hidden=true;return}
    if (!val.startsWith('/') || val.includes('\n')) { pop.hidden = true; return }
    const q = val.split(/\s+/)[0].toLowerCase()
    const matches = SLASH_CMDS.filter(c => c.cmd.startsWith(q))
    if (!matches.length) { pop.hidden = true; return }
    if ($('#mentionPop')) $('#mentionPop').hidden = true
    pop.hidden = false
    pop.innerHTML = matches.map(c => `<button type="button" class="slash-item" data-slash="${esc(c.sample)}"><b>${c.cmd}</b><span>${esc(c.desc)}</span></button>`).join('')
  }

  async function selectSession(sid) {
    if (streaming) return
    const r = await api('sessions', { op: 'get', sessionId: sid })
    resetReadingSelection()
    currentSessionId = sid
    chatMessages = r.messages || []
    $('#chatTitle').textContent = r.session.title
    if (fsPane==='side') setFullscreenPane('')
    if(canvasOpen&&matchMedia('(max-width:680px)').matches)showCanvasChat()
    renderSidebar()
    renderMessages()
  }

  function startNewChat() {
    if (streaming) return
    resetReadingSelection()
    currentSessionId = ''
    chatMessages = []
    $('#chatTitle').textContent = '新对话'
    if (fsPane==='side') setFullscreenPane('')
    if(canvasOpen&&matchMedia('(max-width:680px)').matches)showCanvasChat()
    renderSidebar()
    renderMessages()
    $('#hInput')?.focus()
  }

  // Events
  $('#newChatBtn').onclick = startNewChat
  $('#hTools').addEventListener('click',e=>{
    if(!e.target.closest('#openDashboard'))return
    if(streaming)return toast('请等 Pi 说完再回到仪表盘。')
    if(fsPane)setFullscreenPane('')
    if(canvasOpen)closeCanvas()
    if(chatMessages.length)startNewChat()
    $('#hInput').blur()
    $('#hMessages').scrollTop=0
    $('.today-hub h1')?.focus({preventScroll:true})
  })
  $('#hSendBtn').onclick = () => sendMessage()
  $('#hSlashBtn').onclick = () => {
    const inp = $('#hInput')
    if (!inp.value.startsWith('/')) inp.value = '/'
    inp.focus(); updateSlashMenu()
  }
  $('#hMentionBtn').onclick = () => {
    const inp = $('#hInput')
    const pos = inp.selectionStart ?? inp.value.length
    const prefix = pos > 0 && !/\s/.test(inp.value[pos - 1]) ? ' @' : '@'
    inp.value = inp.value.slice(0, pos) + prefix + inp.value.slice(pos)
    const np = pos + prefix.length
    inp.setSelectionRange(np, np)
    inp.focus(); updateMentionMenu()
  }
  $('#hImportBtn').onclick = () => $('#hFileInput').click()
  $('#hOcrBtn').onclick = () => $('#hImgInput').click()

  $('#hFileInput').onchange = async e => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    const lines = []
    for (const f of files) {
      try {
        if (f.size > 64 * 1024 * 1024) throw Error('超过 64 MB')
        toast('正在解析 ' + f.name)
        const r = await api('import', {}, f)
        lines.push(`- **${f.name}**：已入库 ${r.n} 个片段`)
      } catch (err) {
        lines.push(`- **${f.name}**：导入失败（${err.message}）`)
      }
    }
    S = await api('state')
    const canvas = { view: 'kb', kbView: 'files' }
    const tool = { id: 'imp-' + Date.now(), name: 'import', label: '导入本地资料', args: { count: files.length }, status: 'done', summary: `处理完成 ${files.length} 个文件`, isError: false, canvas }
    const saved = await api('sessions', { op: 'local', sessionId: currentSessionId, title: '导入资料：' + files[0].name.slice(0, 14), userText: '导入本地资料：' + files.map(f => f.name).join('、'), reply: '资料解析完成：\n' + lines.join('\n') + '\n\n现在可以直接在对话里让我检索这些资料并出题或总结！', tools: [tool], canvas })
    currentSessionId = saved.sessionId
    S.sessions = saved.sessions
    chatMessages.push({ role: 'user', content: '导入本地资料：' + files.map(f => f.name).join('、') }, saved.message)
    renderSidebar(); renderMessages(); if(view!==2 && view!==5 && view!==13 && view!==14)openCanvasDirective(canvas)
  }

  $('#hImgInput').onchange = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    toast('本机 OCR 识别中，请稍候…')
    try {
      const r = await api('ocr', {}, file)
      if (!r.body) return toast('未识别到文字，请换清晰的正面照片')
      const inp = $('#hInput')
      inp.value = (inp.value ? inp.value + '\n' : '') + r.body
      autoResizeInput(); inp.focus()
      toast('识别完成，可编辑后发送给 Pi')
    } catch (err) { toast(err.message) }
  }

  $('#hVoiceBtn').onclick = () => {
    if (voiceRec) { voiceRec.stop(); return }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!R) return toast('当前浏览器不支持语音听写')
    const r = voiceRec = new R()
    r.lang = 'zh-CN'; r.continuous = true
    r.onresult = ev => {
      const inp = $('#hInput')
      for (let j = ev.resultIndex; j < ev.results.length; j++) {
        if (ev.results[j].isFinal) inp.value += ev.results[j][0].transcript
      }
      autoResizeInput()
    }
    r.onend = () => { voiceRec = null; $('#hVoiceBtn').textContent = '🎤 语音' }
    r.onerror = () => toast('语音听写失败，请检查麦克风权限')
    r.start(); $('#hVoiceBtn').textContent = '⏹ 停止'
  }

  $('#hInput').addEventListener('input', () => { autoResizeInput(); updateSlashMenu(); updateMentionMenu() })
  $('#hInput').addEventListener('click', () => updateMentionMenu())
  $('#hInput').addEventListener('keydown', e => {
    const mPop = $('#mentionPop')
    if (mPop && !mPop.hidden && mentionItems.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); mentionIdx = (mentionIdx + 1) % mentionItems.length; renderMentionPopHtml(); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); mentionIdx = (mentionIdx - 1 + mentionItems.length) % mentionItems.length; renderMentionPopHtml(); return }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); pickMentionNode(mentionItems[mentionIdx].k); return }
      if (e.key === 'Escape') { e.preventDefault(); mPop.hidden = true; return }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault(); sendMessage()
    }
    if (e.key === 'Escape') { $('#slashPop').hidden = true; if (mPop) mPop.hidden = true }
  })

  // Collapsible left sidebar
  const setSideCollapsed = col => {
    $('#hShell').classList.toggle('side-collapsed', col)
    $('#openSideBtn').hidden = !col
  }
  $('#toggleSide').onclick = () => setSideCollapsed(true)
  $('#openSideBtn').onclick = () => {setSideCollapsed(false);if(innerWidth<=680||innerWidth<=1060&&canvasOpen)setFullscreenPane('side')}

  // Bell popover toggle
  $('#bell').onclick = e => {
    e.stopPropagation()
    const pop = $('#notifPop')
    pop.hidden = !pop.hidden
    renderNotifPopover()
  }

  // Delegated clicks for Harness elements
  document.addEventListener('click', async e => {
    const pickM = e.target.closest('[data-pick-mention]')
    if (pickM) { pickMentionNode(pickM.dataset.pickMention); return }
    const rmM = e.target.closest('[data-rm-mention]')
    if (rmM) {
      mentionedNodes = mentionedNodes.filter(x => x.k !== Number(rmM.dataset.rmMention))
      renderMentionStrip(); return
    }
    const slashBtn = e.target.closest('[data-slash]')
    if (slashBtn) {
      const val = slashBtn.dataset.slash
      $('#slashPop').hidden = true
      if (!val.endsWith(' ')) return sendMessage(val)
      $('#hInput').value = val; $('#hInput').focus(); return
    }
    const starter = e.target.closest('[data-starter]')
    if (starter) {
      const card = STARTER_CARDS[+starter.dataset.starter]
      if (card) sendMessage(card.prompt)
      return
    }
    const ctxPrompt = e.target.closest('[data-ctx-prompt]')
    if (ctxPrompt) {
      sendMessage(ctxPrompt.dataset.ctxPrompt)
      return
    }
    const sessBtn = e.target.closest('[data-sess]')
    if (sessBtn) return selectSession(sessBtn.dataset.sess)
    const delBtn = e.target.closest('[data-del-sess]')
    if (delBtn) {
      const sid = delBtn.dataset.delSess
      const r = await api('sessions', { op: 'delete', sessionId: sid })
      S.sessions = r.sessions
      if (sid === currentSessionId) startNewChat()
      else renderSidebar()
      return
    }
    const openCanvasBtn = e.target.closest('[data-open-canvas]')
    if (openCanvasBtn) {
      e.preventDefault(); e.stopPropagation()
      try { openCanvasDirective(JSON.parse(openCanvasBtn.dataset.openCanvas)) } catch {}
      return
    }
    const resume=e.target.closest('[data-resume-reading]')
    if(resume&&!streaming)return resumeReading(chatMessages.at(-1).reading,resume)
    const cite=e.target.closest('[data-cite]')
    if(cite){
      const ref=chatMessages.find(x=>x.id===+cite.dataset.mid)?.reading?.refs.find(r=>r.n===+cite.dataset.cite)
      if(ref)return openReadingCitation(ref)
    }
    const saveMsgBtn = e.target.closest('[data-save-msg]')
    if (saveMsgBtn) {
      const id = +saveMsgBtn.dataset.saveMsg
      const m = chatMessages.find(x => x.id === id) || chatMessages.at(-1)
      if (!m?.content) return
      if(m.reading){
        const refs=m.reading.refs.map(r=>'['+r.n+'] '+r.title+' · '+r.loc)
        draft={subject:kbSubj,chapter:kbChap,answer:m.content,source:refs.join(' / ')||'拾页 · 待核实'}
        kbBrowse=false;kbView='new';return render(5)
      }
      await api('note', { body: m.content })
      S = await api('state')
      saveMsgBtn.textContent = '已存到知识库'
      saveMsgBtn.disabled = true
      toast('已保存到知识库 → 资料与记录')
      return
    }
    const notif = e.target.closest('[data-notif]')
    if (notif) {
      const [op, id, target] = notif.dataset.notif.split(':')
      if (op === 'ackall') { S.tasks = await api('tasks', { op: 'ack' }); updateBell(); return }
      if (op === 'manage') { $('#notifPop').hidden = true; openCanvasDirective({ view: 'tasks' }); return }
      if (op === 'go') { S.tasks = await api('tasks', { op: 'ack', id: +id }); updateBell(); jumpTaskTarget(target); return }
    }
    const alarm = e.target.closest('[data-alarm]')
    if (alarm) {
      const [op, id, target] = alarm.dataset.alarm.split(':')
      S.tasks = await api('tasks', { op: 'ack', id: +id }); updateBell()
      if (op === 'go') jumpTaskTarget(target)
      else $('#alarmBanner').hidden = true
      return
    }
    // Close popovers on outside click
    if (!e.target.closest('#notifPop') && !e.target.closest('#bell')) $('#notifPop').hidden = true
    if (!e.target.closest('#slashPop') && !e.target.closest('#hInput') && !e.target.closest('#hSlashBtn')) $('#slashPop').hidden = true
  })

  // Bridge hooks called from canvas modules (studio.js, day.js, app.js)
  window.practiceMessages=()=>chatMessages.filter(m=>m.content&&!m.streaming).slice().reverse()
  window.renderHarnessSidebar = renderSidebar
  window.renderHarnessWelcome = () => { if (!chatMessages.length||chatMessages.at(-1)?.invite) renderMessages() }
  window.updateBell = updateBell
  window.showAlarmBanner = showAlarmBanner
  window.jumpTaskTarget = jumpTaskTarget
  window.askForHint = (exercise,button) => {
    if(!exercise)return
    const label=exercise.label||exercise.body.split('\n')[0].slice(0,22)
    return sendMessage('「'+label+'」请给我一条线索，先不揭晓答案。',{...exercise,button})
  }
  window.teachWithPi = (prompt,review,k,mode=review?'question':'concept') => {
    if(!review&&k==null)return toast('请先完成作答')
    if(!window.hasModelKey?.()){showSettings();return toast('请先在设置中填写模型密钥')}
    showCanvasChat()
    return sendMessage(prompt,null,{...window.getUiContext(),teach:mode,review,k})
  }
  window.isHarnessStreaming=()=>streaming
  window.sendToHarness = prompt => {
    showCanvasChat()
    if (!window.hasModelKey?.()) {
      if(!$('#hInput').value){$('#hInput').value=prompt;autoResizeInput()}
      showSettings()
      return
    }
    sendMessage(prompt)
  }
  window.openPiContext = ctx => {
    showCanvasChat()
    if (!ctx) { $('#hInput')?.focus(); return }
    const prompt = ctx.draft || ('围绕「' + ctx.label + '」帮我梳理要点或出题抽背。')
    if (window.hasModelKey?.()) return sendMessage(prompt)
    if (!$('#hInput').value) { $('#hInput').value=prompt; autoResizeInput() }
    showSettings()
  }

  // Background 20s poller for live scheduled tasks
  setInterval(async () => {
    if (!S) return
    try {
      const latest = await api('tasks', { op: 'poll' })
      S.tasks = latest
      updateBell()
      const newest = (latest.logs || []).find(l => !l.read && l.id > lastSeenLogId)
      if (newest) {
        lastSeenLogId = newest.id
        showAlarmBanner(newest)
        renderReminders()
      }
    } catch {}
  }, 20000)

  // Boot!
  api('state').then(async s => {
    if (!s.calendar) { $('#hMessages').innerHTML = box('请重新启动研pi 服务。'); return }
    S = s
    lastSeenLogId = (S.tasks?.logs || [])[0]?.id || 0
    window.syncProviderUI?.(S.modelConfig)
    window.syncBrandTag?.()
    $('dialog').onclose()
    updateBell()
    renderSidebar()
    renderMessages()
  })
})()

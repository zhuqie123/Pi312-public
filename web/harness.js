;(() => {
  let currentSessionId = ''
  let chatMessages = []
  let streaming = false
  let activeRunId = ''
  let lastSeenLogId = 0
  let voiceRec = null

  const SLASH_CMDS = [
    {cmd:'/search',desc:'联网查网页、百科与论文索引，仅发送公开关键词',sample:'/search ' },
    { cmd: '/diagnose', desc: '查看学习概况和画像缺口', sample: '/diagnose' },
    { cmd: '/memory', desc: '在设置中管理长期记忆', sample: '/memory ' },
    { cmd: '/agent', desc: '查看设置中的 Agent 架构', sample: '/agent' },
    { cmd: '/brain', desc: '打开 3D 脑区模型（可加脑区名，如 /brain 海马）', sample: '/brain ' },
    { cmd: '/calendar', desc: '打开月视图学习日历与每日打卡', sample: '/calendar' },
    { cmd: '/kb', desc: '打开知识库（可加关键词）', sample: '/kb ' },
    { cmd: '/quiz', desc: '打开刷题中心（选择题 / 闭卷抽背 / 错题本）', sample: '/quiz' },
    { cmd: '/tasks', desc: '管理定时任务（输入 /tasks 25 快捷设 25 分钟提醒）', sample: '/tasks' },
    { cmd: '/mixed', desc: '打开 2×2 混合实验设计交互图解', sample: '/mixed' },
    { cmd: '/status', desc: '查看今日 312 学习概况与到期考点', sample: '/status' },
    { cmd: '/compact', desc: '压缩当前长会话的早期上下文为摘要', sample: '/compact' },
    { cmd: '/export', desc: '立即导出学习快照', sample: '/export' }
  ]

  const WORKSPACE_TOOLS = [
    ['kb', '知识库', 'book'],
    ['quiz', '刷题与错题', 'pen'],
    ['calendar', '学习日历', 'date'],
    ['brain', '专题', 'grid']
  ]

  const STARTER_CARDS = [
    {
      tag: '主动摸底建档',
      title: '3 分钟摸底，帮我建立 312 当前学习状况画像',
      prompt: '请结合我目前本地的学习行为诊断与画像缺口，通过简短自然的对话摸底，帮我建立准确的 312 当前学习状况画像并同步考期与学习节奏。'
    },
    {
      tag: '3D 解剖联动',
      title: '用 3D 脑模型带我区分海马和杏仁核',
      prompt: '请帮我在右侧打开 3D 脑模型透视视图聚焦到海马，结合 H.M. 病例讲清海马与杏仁核在 312 中的高频区别，然后考我一道题。'
    },
    {
      tag: '智能排日历 + 定时',
      title: '帮我安排明天 2 小时计划并设晚间复盘提醒',
      prompt: '先查看我目前的学习概况和目录，帮我在明天上午 9:00 安排 2 小时 312 学习计划写入日历，并设一个每天 21:00 的晚间复盘提醒。'
    },
    {
      tag: '本地体检 · 离线可用',
      title: '先看我目前的 312 学习状况诊断与画像缺口',
      prompt: '/diagnose'
    }
  ]

  // Safe lightweight Markdown renderer (escapes HTML first!)
  function renderMd(raw) {
    const safe = esc(String(raw || ''))
    const lines = safe.split('\n')
    let html = '', inUl = false, inOl = false
    const inline = s => s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[(\d+)\]/g, '<sup class="cite">[$1]</sup>')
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
    const menu=([ck,label,ic])=>`<button type="button" class="h-tool-btn${curKey===ck?' on':''}" data-canvas="${ck}">${icon(ic,16)}<span>${label}</span></button>`
    $('#hTools').innerHTML=WORKSPACE_TOOLS.map(menu).join('')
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
      const tips={2:['卡在哪一步？','做题时点「问 Pi 要提示」，我会先给线索。'],5:['一起读这页','告诉我哪一步没读懂，或让我抽背当前考点。'],10:['一起看专题','可以问我概念之间的联系。'],11:['一起安排学习','说说今天有多少时间、想复习哪些内容。']}
      const [title,body]=tips[view]
      return '<div class="h-welcome"><h2>'+title+'</h2><p class="muted">'+body+'</p></div>'
    }
    return '<div class="h-welcome">'+nextStep()+'<div class="path-more">'+
      (S.learning.next[0].type==='plan'?'<button data-starter="0">先做一次学情摸底</button>':'')+
      '<button data-do="qtab3">查看错题</button></div></div>'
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
      host.innerHTML = renderWelcome()
      return
    }
    host.innerHTML = '<div class="h-thread">' + chatMessages.map(m => {
      if (m.role === 'user') {
        return `<div class="msg msg-user"><div class="msg-bubble">${esc(m.content)}</div></div>`
      }
      const tools=(m.tools||[]).filter(t=>t.name!=='memory_engine')
      return `<div class="msg msg-ai">
        <div class="msg-avatar">${icon('star', 15)}</div>
        <div class="msg-body">
          ${m.loopStatus && m.streaming ? '<div class="loop-status"><i class="t-spin"></i><span>' + esc(m.loopStatus) + '</span></div>' : ''}
          ${m.plan?.length ? renderPlanCard(m.plan) : ''}
          ${tools.length ? '<div class="tool-list">' + tools.map(renderToolCard).join('') + '</div>' : ''}
          <div class="msg-md">${m.content ? renderMd(m.content) : (m.streaming ? '<span class="typing">正在装配上下文并推理…</span>' : '')}</div>
          ${!m.streaming && m.content ? `<div class="msg-actions">
            ${m.canvas ? '<button type="button" class="link" data-open-canvas="' + esc(JSON.stringify(m.canvas)) + '">查看详情 ↗</button>' : ''}
            <button type="button" class="link" data-save-msg="${m.id || 0}">存到知识库</button>
          </div>` : ''}
        </div>
      </div>`
    }).join('') + '</div>'
    host.scrollTop = follow ? host.scrollHeight : oldTop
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
      try { new Notification('知返 · ' + log.title, { body: log.summary }) } catch {}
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
      summary = '已打开选择题 / 闭卷抽背 / 错题本'
      reply = '已在右侧打开 **刷题与巩固**，包含选择题、闭卷背诵与批改、以及错题本。遇到拿不准的题随时在这里问我。'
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

  async function sendMessage(textOverride, help=null) {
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
    const clearDraft=()=>{if(textOverride===undefined){input.value='';autoResizeInput()}}

    const search=raw.match(/^(?:请|帮我|请帮我)?(?:联网搜索|联网查一下|联网查|上网搜一下|上网搜索|网上查一下)[：: \t]*(.+)$/u)
    if(search&&!$('#key').value&&!S.hasKey){clearDraft();return runLocalSlash('/search '+search[1])}
    if (raw.startsWith('/')) {
      const handled = await runLocalSlash(raw)
      if (handled){clearDraft();return}
    }

    if (!$('#key').value && !S.hasKey) {
      showSettings()
      toast('填写密钥后即可继续对话')
      return
    }

    if(!help&&textOverride===undefined&&!search&&/提示|线索|这道?题怎么|怎么做|思路|卡住|不会做/.test(raw)){
      help=currentExercise()
    }
    // While focused, mirror this answer beside the exercise without leaving full screen.
    let inline
    if(help?.button&&fsPane==='canvas'){
      const row=help.button.closest('#hint,.eq-ops,.kb-q-ops,.row')
      inline=row.nextElementSibling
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
      if(initialPage===$('#page').firstElementChild)help.mark()
    }
    streaming = true
    activeRunId = 'run-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
    $('#hSendBtn').disabled = false
    $('#hSendBtn').textContent = '⏹ 停止'
    $('#hSendBtn').classList.add('is-stop')

    const userMsg = { role: 'user', content: raw }
    const aiMsg = { role: 'assistant', content: '', tools: [], plan: null, canvas: null, loopStatus: '第 1 轮 · 正在装配上下文与预装技能索引…', streaming: true }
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
          uiContext: help ? {canvas:'quiz',hintBody:help.body} : window.getUiContext?.() || null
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
          } else if (ev === 'loop_phase') {
            aiMsg.loopStatus = data.phase === 'reflecting'
              ? '正在整理学习记录…'
              : `第 ${data.turn}/${data.maxTurns} 轮 · ` + (data.phase === 'acting' ? `调用工具 ${data.tool}…` : data.turn === 1 ? '思考规划中…' : '核验结果并继续推进…')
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
              if (!help && !preferences.open && view!==2 && view!==5 && initialPage===$('#page').firstElementChild) {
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
            renderMessages()
          } else if (ev === 'done') {
            aiMsg.streaming = false
            aiMsg.loopStatus = ''
            if(!data.aborted&&data.message?.content)markHint()
            aiMsg.id = data.message?.id
            if(data.message?.content)aiMsg.content=data.message.content
            if (data.message?.plan) aiMsg.plan = data.message.plan
            if (data.state) S = data.state
            if (data.sessions) S.sessions = data.sessions
            updateBell()
            renderSidebar()
            renderMessages()
            if(view===11 && aiMsg.tools.some(t=>['toggle_calendar_item','save_calendar_plan'].includes(t.name))){
              refreshDayDraft(planDate())
              redraw()
            }
          } else if (ev === 'error') {
            aiMsg.streaming = false
            aiMsg.loopStatus = ''
            aiMsg.content = (aiMsg.content ? aiMsg.content + '\n\n' : '') + '⚠️ ' + (data.error || '执行出错')
            renderMessages()
          }
        }
      }
    } catch (e) {
      aiMsg.streaming = false
      aiMsg.loopStatus = ''
      aiMsg.content = '⚠️ ' + (e.message || '连接失败')
      renderMessages()
    } finally {
      aiMsg.streaming = false
      aiMsg.loopStatus = ''
      if(inline)inline.textContent=aiMsg.content||'未收到提示，请重试'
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

  function updateSlashMenu() {
    const val = $('#hInput').value
    const pop = $('#slashPop')
    if (!val.startsWith('/') || val.includes('\n')) { pop.hidden = true; return }
    const q = val.split(/\s+/)[0].toLowerCase()
    const matches = SLASH_CMDS.filter(c => c.cmd.startsWith(q))
    if (!matches.length) { pop.hidden = true; return }
    pop.hidden = false
    pop.innerHTML = matches.map(c => `<button type="button" class="slash-item" data-slash="${esc(c.sample)}"><b>${c.cmd}</b><span>${esc(c.desc)}</span></button>`).join('')
  }

  async function selectSession(sid) {
    if (streaming) return
    const r = await api('sessions', { op: 'get', sessionId: sid })
    currentSessionId = sid
    chatMessages = r.messages || []
    $('#chatTitle').textContent = r.session.title
    if ($('#hShell').classList.contains('fs-side')) window.setFullscreenPane?.('')
    renderSidebar()
    renderMessages()
  }

  function startNewChat() {
    if (streaming) return
    currentSessionId = ''
    chatMessages = []
    $('#chatTitle').textContent = '新对话'
    if ($('#hShell').classList.contains('fs-side')) window.setFullscreenPane?.('')
    renderSidebar()
    renderMessages()
    $('#hInput')?.focus()
  }

  // Events
  $('#newChatBtn').onclick = startNewChat
  $('#hSendBtn').onclick = () => sendMessage()
  $('#hSlashBtn').onclick = () => {
    const inp = $('#hInput')
    if (!inp.value.startsWith('/')) inp.value = '/'
    inp.focus(); updateSlashMenu()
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
    renderSidebar(); renderMessages(); if(view!==2 && view!==5)openCanvasDirective(canvas)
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

  $('#hInput').addEventListener('input', () => { autoResizeInput(); updateSlashMenu() })
  $('#hInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault(); sendMessage()
    }
    if (e.key === 'Escape') $('#slashPop').hidden = true
  })

  // Collapsible left sidebar
  const setSideCollapsed = col => {
    $('#hShell').classList.toggle('side-collapsed', col)
    $('#openSideBtn').hidden = !col
  }
  $('#toggleSide').onclick = () => setSideCollapsed(true)
  $('#openSideBtn').onclick = () => {setSideCollapsed(false);if(innerWidth<=1060&&canvasOpen)setFullscreenPane('side')}

  // Bell popover toggle
  $('#bell').onclick = e => {
    e.stopPropagation()
    const pop = $('#notifPop')
    pop.hidden = !pop.hidden
    renderNotifPopover()
  }

  // Delegated clicks for Harness elements
  document.addEventListener('click', async e => {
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
    const saveMsgBtn = e.target.closest('[data-save-msg]')
    if (saveMsgBtn) {
      const id = +saveMsgBtn.dataset.saveMsg
      const m = chatMessages.find(x => x.id === id) || chatMessages.at(-1)
      if (!m?.content) return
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
  window.renderHarnessWelcome = () => { if (!chatMessages.length) renderMessages() }
  window.updateBell = updateBell
  window.showAlarmBanner = showAlarmBanner
  window.jumpTaskTarget = jumpTaskTarget
  window.askForHint = (exercise,button) => {
    if(!exercise)return
    const label=exercise.label||exercise.body.split('\n')[0].slice(0,22)
    return sendMessage('「'+label+'」请给我一条线索，先不揭晓答案。',{...exercise,button})
  }
  window.sendToHarness = prompt => {
    if ($('#hShell').classList.contains('fs-canvas')) window.setFullscreenPane?.('')
    if (!$('#key').value && !S.hasKey) {
      $('#hInput').value = prompt; autoResizeInput(); $('#hInput').focus()
      showSettings()
      return
    }
    sendMessage(prompt)
  }
  window.openPiContext = ctx => {
    if ($('#hShell').classList.contains('fs-canvas')) window.setFullscreenPane?.('')
    if (!ctx) { $('#hInput')?.focus(); return }
    const prompt = ctx.draft || ('围绕「' + ctx.label + '」帮我梳理要点或出题抽背。')
    if ($('#key').value || S.hasKey) return sendMessage(prompt)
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
    if (!s.calendar) { $('#hMessages').innerHTML = box('请重新启动知返服务。'); return }
    S = s
    lastSeenLogId = (S.tasks?.logs || [])[0]?.id || 0
    $('dialog').onclose()
    updateBell()
    renderSidebar()
    renderMessages()
  })
})()
